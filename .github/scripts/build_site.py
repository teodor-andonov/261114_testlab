#!/usr/bin/env python3
"""Assemble the Testlab gallery and inject the shared prototype shell."""
import argparse
import json
from html import escape
from html.parser import HTMLParser
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "dist"
PATTERN = re.compile(r"^(\d{6})_([a-z0-9][a-z0-9-]*)$")


def git_dates(folder):
    """Earliest/latest committed change to this prototype, in ISO-8601."""
    result = subprocess.run(
        ["git", "log", "--format=%cI", "--", folder],
        cwd=ROOT, capture_output=True, text=True, check=False
    )
    times = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    return (times[-1], times[0]) if times else (None, None)


def version_of(folder, metadata):
    package_file = folder / "package.json"
    if package_file.is_file():
        try:
            value = json.loads(package_file.read_text(encoding="utf-8")).get("version")
            if isinstance(value, str) and value.strip():
                return value.strip()
        except (OSError, ValueError):
            pass
    value = metadata.get("version")
    return value.strip() if isinstance(value, str) and value.strip() else None


class ManifestLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.found = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and "manifest" in (attrs.get("rel") or "").lower().split():
            self.found.append(attrs.get("href"))


def assert_no_manifest(markup, path):
    parser = ManifestLinks()
    parser.feed(markup)
    if parser.found:
        raise ValueError(f"{path}: only Testlab may link a web app manifest")


def inject_shell(index_file, folder_name, has_theme, version, commit):
    """Inject shared controls and the identity of the actual built release."""
    markup = index_file.read_text(encoding="utf-8")
    assert_no_manifest(markup, index_file)
    if "</head>" not in markup or "</body>" not in markup:
        raise ValueError(f"Prototype {folder_name} must have closing head and body tags")
    boot = """<script>
(() => {
  let preference = null;
  try { preference = localStorage.getItem('testlab-theme'); } catch {}
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme =
    preference === 'light' || preference === 'dark'
      ? preference : (systemDark ? 'dark' : 'light');
})();
</script>"""
    def relative(path):
        return os.path.relpath(path, index_file.parent).replace(os.sep, "/")
    css = f'<link rel="stylesheet" href="{relative(OUTPUT / "prototype-shell.css")}">'
    if has_theme:
        css += f'<link rel="stylesheet" href="{relative(OUTPUT / folder_name / "testlab-theme.css")}">'
    markup = markup.replace("</head>", boot + "\n" + css + "\n</head>", 1)
    version_label = escape(version or "unversioned", quote=True)
    sha = escape(commit, quote=True)
    badge = (f'<span class="testlab-release-id" data-version="{version_label}" data-commit="{sha}" '
             f'title="App version {version_label}; prototype source/build commit {sha}">'
             f'v{version_label} · {sha[:7]}</span>')
    markup = markup.replace("</body>", badge + f'\n<script defer src="{relative(OUTPUT / "prototype-shell.js")}"></script>\n</body>', 1)
    index_file.write_text(markup, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", action="store_true", help="Require incremental preparation for every prototype")
    parser.add_argument("--skip-migration-checks", action="store_true", help="Checks already run separately")
    args = parser.parse_args()
    if not (args.prepared or args.skip_migration_checks):
        subprocess.run([sys.executable, str(ROOT / '.github/scripts/check_migrated_apps.py')], cwd=ROOT, check=True)
    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    OUTPUT.mkdir()
    for name in ("index.html", "site.css", "site.js", "manifest.webmanifest", "sw.js",
                 "prototype-shell.css", "prototype-shell.js"):
        shutil.copy2(ROOT / name, OUTPUT / name)
    shutil.copytree(ROOT / "icons", OUTPUT / "icons")
    (OUTPUT / ".nojekyll").touch()
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    prepared = None
    if args.prepared:
        prepared = json.loads((ROOT / ".testlab-cache/prepared.json").read_text())
        if prepared["commit"] != commit:
            raise ValueError("Preparation manifest is not for the checked-out commit")
        prepared = prepared["projects"]
    projects = []
    for folder in sorted(ROOT.iterdir(), reverse=True):
        match = PATTERN.fullmatch(folder.name)
        if not folder.is_dir() or not match or not (folder / "index.html").is_file():
            continue
        info_file = folder / "prototype.json"
        info = json.loads(info_file.read_text(encoding="utf-8")) if info_file.is_file() else {}
        title = str(info.get("title") or match.group(2).replace("-", " ").title())[:100]
        created, updated = git_dates(folder.name)
        # Migrated apps retain their original repository creation date.
        created = info.get('createdAt') or created
        version = version_of(folder, info)
        if not version or not re.fullmatch(r"\d+\.\d+\.\d+", version):
            raise ValueError(f"{folder.name}: expected plain MAJOR.MINOR.PATCH version, got {version}")
        icon = info.get("icon", "box")
        if not re.fullmatch(r"[a-z0-9-]+", icon) or not (ROOT / "icons" / "lucide" / (icon + ".svg")).is_file():
            raise ValueError(f"{folder.name}: unknown local Lucide icon {icon}")
        app_commit = commit
        if prepared is not None:
            record = prepared[folder.name]
            app_commit = record["commit"]
            if not re.fullmatch(r"[0-9a-f]{40}", app_commit):
                raise ValueError(f"{folder.name}: invalid build commit")
            if record["compiled"] and not (folder / "build" / "index.html").is_file():
                raise ValueError(f"{folder.name}: missing required compiled output")
        projects.append({
            "folder": folder.name,
            "date": match.group(1),
            "title": title,
            "description": str(info.get("description") or "Standalone prototype")[:360],
            "category": str(info.get("category") or "Web app")[:40],
            "status": str(info.get("status") or "Prototype")[:40],
            "icon": icon,
            "tags": [str(tag)[:45] for tag in info.get("tags", []) if isinstance(tag, str)][:8],
            "createdAt": created,
            "updatedAt": updated,
            "version": version,
            "commit": app_commit,
            "deploymentCommit": commit,
        })
        # Built prototypes publish compiled assets; plain prototypes publish source.
        source = folder / "build" if (prepared[folder.name]["compiled"] if prepared is not None else (folder / "build" / "index.html").is_file()) else folder
        target = OUTPUT / folder.name
        shutil.copytree(source, target, ignore=shutil.ignore_patterns(
            "node_modules", ".git", ".DS_Store", "tests", "__pycache__"))
        for manifest_file in target.rglob("*.webmanifest"):
            raise ValueError(f"{manifest_file}: prototype web app manifests are forbidden")
        app_theme = folder / "testlab-theme.css"
        if app_theme.is_file():
            shutil.copy2(app_theme, target / "testlab-theme.css")
        # Some prototypes ship HTML documents as data, not app pages.
        # An explicit shellPages allowlist keeps those documents byte-for-byte intact.
        shell_pages = info.get("shellPages")
        if shell_pages is not None:
            if (not isinstance(shell_pages, list) or "index.html" not in shell_pages
                    or any(not isinstance(p, str) for p in shell_pages)):
                raise ValueError(f"{folder.name}: shellPages must list HTML paths including index.html")
            for name in shell_pages:
                path = Path(name)
                if (path.is_absolute() or ".." in path.parts or path.suffix != ".html"
                        or not (target / path).is_file()):
                    raise ValueError(f"{folder.name}: invalid shell page {name}")
        for page in target.rglob("*.html"):
            relative = page.relative_to(target)
            if "assets" not in relative.parts and (shell_pages is None or relative.as_posix() in shell_pages):
                inject_shell(page, folder.name, app_theme.is_file(), version, app_commit)

    if prepared is not None and set(prepared) != {p["folder"] for p in projects}:
        raise ValueError("Prepared and assembled prototype sets differ")
    projects.sort(key=lambda p: (p["date"], p["createdAt"] or "", p["folder"]), reverse=True)
    (OUTPUT / "catalog.json").write_text(
        json.dumps({"commit": commit, "projects": projects}, indent=2) + "\n", encoding="utf-8"
    )
    (OUTPUT / "release.json").write_text(
        json.dumps({"commit": commit, "projects": {p["folder"]: p["version"] for p in projects},
                    "projectCommits": {p["folder"]: p["commit"] for p in projects}}, indent=2) + "\n", encoding="utf-8")
    print("Built Testlab:", len(projects), "prototype(s)")
    for project in projects:
        print(" -", project["folder"], project["version"],
              project["createdAt"], project["updatedAt"])


if __name__ == "__main__":
    main()

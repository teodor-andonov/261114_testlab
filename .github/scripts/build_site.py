#!/usr/bin/env python3
"""Assemble the Testlab gallery and inject the shared prototype shell."""
import argparse
import hashlib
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
GALLERY = "apps"
PUBLIC_ROOT = "/261114_testlab/"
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
        raise ValueError(f"{path}: ordinary prototypes may not link a web app manifest")


def inject_shell(index_file, folder_name, target, has_theme, version, commit, standalone=False):
    """Inject shared controls and the identity of the actual built release."""
    markup = index_file.read_text(encoding="utf-8")
    if standalone and index_file == target / 'index.html':
        parser = ManifestLinks()
        parser.feed(markup)
        if parser.found not in ([], ['./manifest.webmanifest']):
            raise ValueError(f'{index_file}: invalid standalone manifest link')
    else:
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
    css = f'<link rel="stylesheet" href="{relative(OUTPUT / GALLERY / "prototype-shell.css")}">'
    if has_theme:
        css += f'<link rel="stylesheet" href="{relative(target / "testlab-theme.css")}">'
    markup = markup.replace("</head>", boot + "\n" + css + "\n</head>", 1)
    version_label = escape(version or "unversioned", quote=True)
    sha = escape(commit, quote=True)
    badge = (f'<span class="testlab-release-id" data-version="{version_label}" data-commit="{sha}" '
             f'title="App version {version_label}; prototype source/build commit {sha}">'
             f'v{version_label} · {sha[:7]}</span>')
    markup = markup.replace("</body>", badge + f'\n<script defer src="{relative(OUTPUT / GALLERY / "prototype-shell.js")}"></script>\n</body>', 1)
    index_file.write_text(markup, encoding="utf-8")


def redirect_page(path, target, manifest=False):
    """Relative redirect, preserving query/fragment and supporting local preview."""
    path.parent.mkdir(parents=True, exist_ok=True)
    relative = os.path.relpath(target, path.parent).replace(os.sep, "/")
    if target.is_dir():
        relative += "/"
    href = escape(relative, quote=True)
    link = '<link rel="manifest" href="./manifest.webmanifest">' if manifest else ''
    path.write_text(
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        + link + '<title>Testlab — moved</title></head><body>'
        + f'<a id="destination" href="{href}">Continue to the new location</a>'
        + '<script>const u=new URL(document.getElementById("destination").href);'
        'u.search=location.search;u.hash=location.hash;location.replace(u.href);</script>'
        '</body></html>\n', encoding="utf-8")


# Kept at legacy worker URLs so existing registrations update and unregister.
# No skipWaiting/clients.claim or reload: let old clients finish naturally.
RETIRE_WORKER = """self.addEventListener('activate', event => {
  event.waitUntil(self.registration.unregister());
});
"""


def validate_routes(projects):
    """Validate publication routes and installation ownership, not source-folder names."""
    scopes = [PUBLIC_ROOT + GALLERY + "/"]
    paths = set()
    ids = {PUBLIC_ROOT}
    for p in projects:
        route = p["path"]
        if route in paths:
            raise ValueError("Duplicate publication route: " + route)
        paths.add(route)
        target = OUTPUT / route
        markup = (target / "index.html").read_text(encoding="utf-8")
        parser = ManifestLinks()
        parser.feed(markup)
        manifests = list(target.rglob("*.webmanifest"))
        if not p["standalone"]:
            if parser.found or manifests:
                raise ValueError("Ordinary prototype owns a manifest: " + route)
            continue
        scope = PUBLIC_ROOT + route + "/"
        if any(scope.startswith(s) or s.startswith(scope) for s in scopes):
            raise ValueError("Overlapping PWA scopes: " + scope)
        scopes.append(scope)
        if manifests != [target / "manifest.webmanifest"] or parser.found != ["./manifest.webmanifest"]:
            raise ValueError("Standalone app must own exactly one root manifest: " + route)
        manifest = json.loads(manifests[0].read_text())
        if manifest.get("scope") != "./" or manifest.get("start_url") != "./" or manifest.get("id") != scope or scope in ids:
            raise ValueError("Invalid standalone identity or scope: " + route)
        ids.add(scope)


def finalize_offline(target):
    """Cache assembled bytes, including the injected shared shell, with a content identity."""
    worker = target / "sw.js"
    if not worker.is_file():
        raise ValueError(f"{target}: standalone worker missing")
    template = worker.read_text(encoding="utf-8")
    if "__TESTLAB_OFFLINE_VERSION__" not in template:
        raise ValueError(f"{target}: missing offline shell placeholders")
    assets = sorted(p for p in target.rglob("*") if p.is_file() and p != worker)
    assets += [OUTPUT / GALLERY / name for name in ("prototype-shell.js", "prototype-shell.css")]
    assets += [OUTPUT / GALLERY / "icons/lucide" / (name + ".svg") for name in ("house", "moon", "sun", "github")]
    digest = hashlib.sha256()
    paths = []
    for path in assets:
        relative = os.path.relpath(path, target).replace(os.sep, "/")
        paths.append(relative)
        digest.update(relative.encode())
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    worker.write_text(template.replace("__TESTLAB_OFFLINE_VERSION__", digest.hexdigest()[:24])
                      .replace("/*__TESTLAB_OFFLINE_ASSETS__*/ []", json.dumps(paths)), encoding="utf-8")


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
    gallery = OUTPUT / GALLERY
    gallery.mkdir()
    for name in ("index.html", "site.css", "site.js", "manifest.webmanifest", "sw.js",
                 "prototype-shell.css", "prototype-shell.js"):
        shutil.copy2(ROOT / name, gallery / name)
    shutil.copytree(ROOT / "icons", gallery / "icons")
    # Keep original manifest URL for installed gallery identity updates.
    legacy_manifest = json.loads((gallery / "manifest.webmanifest").read_text())
    legacy_manifest.update(start_url="./apps/", scope="./apps/")
    for icon in legacy_manifest["icons"]:
        icon["src"] = "./apps/" + icon["src"].removeprefix("./")
    (OUTPUT / "manifest.webmanifest").write_text(json.dumps(legacy_manifest, indent=2) + "\n")
    redirect_page(OUTPUT / "index.html", gallery, manifest=True)
    # Only delete the old gallery cache family, never prototype or new gallery caches.
    legacy_worker = RETIRE_WORKER.replace("self.registration.unregister()", """(async () => {
    for (const key of await caches.keys()) {
      if (/^testlab-gallery-v\\d+$/.test(key)) await caches.delete(key);
    }
    await self.registration.unregister();
  })()""")
    (OUTPUT / "sw.js").write_text(legacy_worker, encoding="utf-8")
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
        standalone_path = info.get("standalonePath")
        if standalone_path is not None and (not isinstance(standalone_path, str) or not re.fullmatch(r"[a-z][a-z0-9-]*", standalone_path) or standalone_path == GALLERY):
            raise ValueError(f"{folder.name}: invalid standalonePath")
        route = standalone_path or f"{GALLERY}/{folder.name}"
        projects.append({
            "path": route,
            "standalone": standalone_path is not None,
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
        target = OUTPUT / route
        if target.exists():
            raise ValueError(f"{folder.name}: publication path already exists: {route}")
        shutil.copytree(source, target, ignore=shutil.ignore_patterns(
            "node_modules", ".git", ".DS_Store", "tests", "__pycache__"))
        if standalone_path is None:
            for manifest_file in target.rglob("*.webmanifest"):
                raise ValueError(f"{manifest_file}: ordinary prototype web app manifests are forbidden")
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
                inject_shell(page, folder.name, target, app_theme.is_file(), version, app_commit, standalone_path is not None)
            legacy = OUTPUT / folder.name / relative
            redirect_page(legacy, target if relative == Path("index.html") else page)
        if standalone_path is not None:
            finalize_offline(target)
        for worker in target.rglob("sw.js"):
            legacy = OUTPUT / folder.name / worker.relative_to(target)
            legacy.parent.mkdir(parents=True, exist_ok=True)
            legacy.write_text(RETIRE_WORKER, encoding="utf-8")

    if prepared is not None and set(prepared) != {p["folder"] for p in projects}:
        raise ValueError("Prepared and assembled prototype sets differ")
    projects.sort(key=lambda p: (p["date"], p["createdAt"] or "", p["folder"]), reverse=True)
    validate_routes(projects)
    (gallery / "catalog.json").write_text(
        json.dumps({"commit": commit, "projects": projects}, indent=2) + "\n", encoding="utf-8"
    )
    (OUTPUT / "release.json").write_text(
        json.dumps({"commit": commit, "projects": {p["folder"]: p["version"] for p in projects},
                    "projectCommits": {p["folder"]: p["commit"] for p in projects},
                    "projectPaths": {p["folder"]: p["path"] + "/" for p in projects},
                    "standaloneApps": [p["folder"] for p in projects if p["standalone"]]}, indent=2) + "\n", encoding="utf-8")
    print("Built Testlab:", len(projects), "prototype(s)")
    for project in projects:
        print(" -", project["folder"], project["version"],
              project["createdAt"], project["updatedAt"])


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Prepare independent Testlab apps, reusing tested raw builds by source fingerprint."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".testlab-cache"
PATTERN = re.compile(r"\d{6}_[a-z0-9][a-z0-9-]*")
SHA = re.compile(r"[0-9a-f]{40}")
MIGRATED = {"261013_file-explorer", "261012_cad-graph", "261019_mindmap", "261012_svg-viewer"}
# These files define the build/test contract. Changing them invalidates all receipts.
SHARED_INPUTS = (
    ".github/scripts/prepare_prototypes.py",
    ".github/scripts/check_migrated_apps.py",
    ".github/workflows/deploy.yml",
)


def run(args, cwd=ROOT):
    subprocess.run(args, cwd=cwd, check=True)


def output(args, cwd=ROOT):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def discover(root=ROOT):
    return sorted(p for p in root.iterdir()
                  if p.is_dir() and PATTERN.fullmatch(p.name) and (p / "index.html").is_file())


def scripts(folder):
    package = folder / "package.json"
    return json.loads(package.read_text()).get("scripts", {}) if package.is_file() else {}


def has_build(folder):
    return bool(scripts(folder).get("build"))


def fingerprints(root=ROOT):
    shared = {name: output(["git", "rev-parse", "HEAD:" + name], root) for name in SHARED_INPUTS}
    runtime = [output(["node", "--version"], root), output(["npm", "--version"], root),
               sys.platform, os.uname().machine, sys.version.split()[0]]
    result = {}
    for p in discover(root):
        metadata_path = p / "prototype.json"
        metadata = json.loads(metadata_path.read_text()) if metadata_path.is_file() else {}
        dependencies = metadata.get("sharedInputs", [])
        if not isinstance(dependencies, list) or any(not isinstance(name, str) or not name.startswith("shared/") or ".." in Path(name).parts for name in dependencies):
            raise ValueError(f"{p.name}: invalid sharedInputs")
        extra = {name: output(["git", "rev-parse", "HEAD:" + name], root) for name in dependencies}
        result[p.name] = digest([shared, runtime, output(["git", "rev-parse", "HEAD:" + p.name], root), extra]) if extra else digest([shared, runtime, output(["git", "rev-parse", "HEAD:" + p.name], root)])
    return result


def receipt(entry):
    try:
        data = json.loads((entry / "receipt.json").read_text())
        if not isinstance(data, dict) or not SHA.fullmatch(str(data.get("commit", ""))):
            return {}
        return data
    except (OSError, ValueError):
        return {}


def hit(entry, fingerprint, compiled):
    record = receipt(entry)
    return (record.get("fingerprint") == fingerprint
            and record.get("compiled") is compiled
            and (not compiled or (entry / "build" / "index.html").is_file()))


def remove(path):
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path)


def execute(folder, root=ROOT):
    commands = scripts(folder)
    package_file = folder / "package.json"
    if package_file.is_file():
        package = json.loads(package_file.read_text())
        if any(package.get(k) for k in ("dependencies", "devDependencies", "optionalDependencies")):
            install = "ci" if (folder / "package-lock.json").is_file() else "install"
            run(["npm", install, "--no-audit", "--no-fund"], folder)
    # Migrated apps have their original tests and PWA checks in a shared script.
    if folder.name in MIGRATED:
        run([sys.executable, str(root / ".github/scripts/check_migrated_apps.py"),
             "--folders", folder.name], root)
    elif commands.get("test"):
        run(["npm", "test"], folder)
    if commands.get("test:cad"):
        run(["npm", "run", "test:cad"], folder)
    if commands.get("build"):
        remove(folder / "build")
        run(["npm", "run", "build"], folder)
        if not (folder / "build" / "index.html").is_file():
            raise RuntimeError(f"{folder.name}: build must produce build/index.html")


def prepare(fps, root=ROOT, cache=CACHE, force=False, builder=execute):
    cache.mkdir(parents=True, exist_ok=True)
    manifest = cache / "prepared.json"
    manifest.unlink(missing_ok=True)
    head = output(["git", "rev-parse", "HEAD"], root)
    projects, rebuilt, reused = {}, [], []
    for folder in discover(root):
        name = folder.name
        entry = cache / name
        compiled = has_build(folder)
        if not force and hit(entry, fps[name], compiled):
            record = receipt(entry)
            reused.append(name)
            print(f"REUSE {name} ({record['commit'][:7]})", flush=True)
        else:
            print(f"PREPARE {name}", flush=True)
            # Do not leave a success receipt after an interrupted or failed rebuild.
            remove(entry)
            builder(folder, root)
            entry.mkdir()
            if compiled:
                if not (folder / "build" / "index.html").is_file():
                    raise RuntimeError(f"{name}: missing compiled output")
                shutil.copytree(folder / "build", entry / "build")
            record = {"fingerprint": fps[name], "compiled": compiled, "commit": head}
            (entry / "receipt.json").write_text(json.dumps(record) + "\n")
            rebuilt.append(name)
        if compiled:
            # Restore raw build, never previously shell-injected site HTML.
            remove(folder / "build")
            shutil.copytree(entry / "build", folder / "build")
            app_commit = record["commit"]
        else:
            app_commit = output(["git", "log", "-1", "--format=%H", "--", name], root)
        if not SHA.fullmatch(app_commit):
            raise RuntimeError(f"{name}: missing source/build commit")
        projects[name] = {"commit": app_commit, "compiled": compiled}
    # Deleted/renamed apps cannot leak into the new release or cache snapshot.
    for entry in cache.iterdir():
        if entry.is_dir() and entry.name not in projects:
            remove(entry)
    manifest.write_text(json.dumps({"commit": head, "projects": projects}, indent=2) + "\n")
    return rebuilt, reused


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["plan", "prepare"])
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    fps = fingerprints()
    if args.mode == "plan":
        key = digest(fps)
        print(f"Snapshot {key}: {len(fps)} prototypes")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
                stream.write(f"key={key}\n")
        return
    rebuilt, reused = prepare(fps, force=args.force or os.environ.get("FORCE_REBUILD") == "true")
    summary = (f"Prepared {len(rebuilt)}, reused {len(reused)} prototypes.\n\n"
               + "Prepared: " + (", ".join(rebuilt) or "none") + "\n\n"
               + "Reused: " + (", ".join(reused) or "none") + "\n")
    print(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as stream:
            stream.write("### Testlab incremental preparation\n\n" + summary)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Select expensive CI checks from a push/PR diff; unknown base means all checks."""
import os
import subprocess
from pathlib import Path

MIGRATED = ("261013_file-explorer", "261012_cad-graph", "261019_mindmap", "261012_svg-viewer")


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def changed_paths(base):
    try:
        if not base or set(base) == {"0"}:
            base = git("merge-base", "HEAD", "origin/main").decode().strip()
        return set(os.fsdecode(p) for p in git("diff", "--name-only", "-z", "--no-renames", base, "HEAD").split(b"\0") if p)
    except subprocess.CalledProcessError:
        return None


def selection(paths):
    common = {".github/workflows/linkbook-tests.yml", ".github/scripts/changed_paths.py"}
    all_checks = paths is None or bool(common & paths)
    def affected(folder):
        return all_checks or any(p.startswith(folder + "/") for p in paths)
    migrations = [p for p in MIGRATED if affected(p) or ".github/scripts/check_migrated_apps.py" in (paths or set())]
    return {"linkbook": str(affected("261114_linkbook")).lower(),
            "transcribe": str(affected("261114_transcribe")).lower(),
            "replicad": str(affected("261115_replicad-studio")).lower(),
            "migrations": " ".join(migrations)}


if __name__ == "__main__":
    values = selection(changed_paths(os.environ.get("DIFF_BASE")))
    print(values)
    with Path(os.environ["GITHUB_OUTPUT"]).open("a") as stream:
        for key, value in values.items():
            stream.write(f"{key}={value}\n")

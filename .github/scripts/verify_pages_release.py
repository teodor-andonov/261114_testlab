#!/usr/bin/env python3
"""Check the actual public Pages response, not just the deployment result."""
import json
import os
import time
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

expected = json.loads(Path("dist/release.json").read_text())
base = os.environ["PAGES_URL"].rstrip("/") + "/"
if not base.startswith("https://"):
    raise SystemExit("Missing HTTPS Pages URL")

class Identity(HTMLParser):
    def __init__(self):
        super().__init__()
        self.found = []
        self.manifests = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and "manifest" in (a.get("rel") or "").lower().split():
            self.manifests.append(a.get("href"))
        if "testlab-release-id" in (a.get("class") or "").split():
            self.found.append((a.get("data-version"), a.get("data-commit")))

def get(path):
    url = base + path + "?v=" + expected["commit"] + "&check=" + str(time.time_ns())
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "Testlab-release-verifier"})
    with urllib.request.urlopen(req, timeout=15) as response:
        return response.read().decode("utf-8")

for i in range(24):
    try:
        actual = json.loads(get("release.json"))
        if actual != expected:
            raise ValueError("Public manifest has a different release SHA or versions")
        gallery = Identity()
        gallery.feed(get("apps/"))
        if len(gallery.manifests) != 1:
            raise ValueError("Gallery must link exactly one web app manifest")
        manifest = json.loads(get("apps/manifest.webmanifest"))
        if manifest.get("id") != "/261114_testlab/" or manifest.get("scope") != "./":
            raise ValueError("Gallery manifest identity or scope is incorrect")
        alias = json.loads(get("manifest.webmanifest"))
        if alias.get("id") != manifest.get("id") or alias.get("scope") != "./apps/" or alias.get("start_url") != "./apps/":
            raise ValueError("Legacy gallery manifest identity/scope migration incorrect")
        if 'location.replace' not in get(""):
            raise ValueError("Missing legacy root redirect")
        scopes = ["/261114_testlab/apps/"]
        for folder, version in expected["projects"].items():
            parser = Identity()
            route = expected["projectPaths"][folder]
            parser.feed(get(route))
            if "location.replace" not in get(folder + "/"):
                raise ValueError(folder + " missing legacy redirect")
            if folder in expected["standaloneApps"]:
                if parser.manifests != ["./manifest.webmanifest"]:
                    raise ValueError(folder + " missing standalone manifest")
                m = json.loads(get(route + "manifest.webmanifest"))
                scope = "/261114_testlab/" + route
                if m.get("id") != scope or m.get("scope") != "./" or m.get("start_url") != "./" or any(scope.startswith(s) or s.startswith(scope) for s in scopes):
                    raise ValueError(folder + " incorrect standalone identity/scope")
                scopes.append(scope)
            elif parser.manifests:
                raise ValueError(folder + " unexpectedly links an independent manifest")
            if parser.found != [(version or "unversioned", expected["projectCommits"][folder])]:
                raise ValueError(folder + " has a missing or stale release label: " + repr(parser.found))
        print("Verified public deployment:", expected["commit"], "|", len(expected["projects"]), "prototypes", flush=True)
        break
    except (OSError, ValueError) as error:
        print(f"Public release not verified ({i+1}/24): {error}", flush=True)
        time.sleep(5)
else:
    raise SystemExit("Live Pages release did not match the deployed commit.")

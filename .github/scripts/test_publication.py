"""Verify real assembled publication and reject scope/manifest mistakes."""
import json
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urljoin
from html.parser import HTMLParser
import build_site

DIST = build_site.OUTPUT

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.destination = None
        self.badges = []
        self.assets = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id") == "destination":
            self.destination = a.get("href")
        if "testlab-release-id" in (a.get("class") or "").split():
            self.badges.append((a["data-version"], a["data-commit"]))
        if tag == "link" and a.get("rel") == "stylesheet":
            self.assets.append(a["href"])
        if tag == "script" and a.get("src"):
            self.assets.append(a["src"])

def parse(path):
    p = Links()
    p.feed(path.read_text())
    return p

class Routes(unittest.TestCase):
    def test_assembled(self):
        release = json.loads((DIST / "release.json").read_text())
        catalog = json.loads((DIST / "apps/catalog.json").read_text())
        self.assertEqual(release["commit"], catalog["commit"])
        self.assertEqual(parse(DIST / "index.html").destination, "apps/")
        m = json.loads((DIST / "apps/manifest.webmanifest").read_text())
        alias = json.loads((DIST / "manifest.webmanifest").read_text())
        self.assertEqual(m["id"], "/261114_testlab/")
        for key in ("start_url", "scope"):
            self.assertEqual(urljoin("https://example.org/261114_testlab/apps/manifest.webmanifest", m[key]),
                             urljoin("https://example.org/261114_testlab/manifest.webmanifest", alias[key]))
        self.assertEqual(alias["id"], m["id"])
        self.assertEqual(release["projectPaths"]["261211_docx-editor"], "docx-editor/")
        for p in catalog["projects"]:
            route = release["projectPaths"][p["folder"]]
            self.assertEqual(route, p["path"] + "/")
            target = DIST / route
            page = parse(target / "index.html")
            self.assertEqual(page.badges, [(p["version"], release["projectCommits"][p["folder"]])])
            old = DIST / p["folder"] / "index.html"
            self.assertEqual((old.parent / parse(old).destination).resolve(), target.resolve())
            for asset in page.assets:
                if "prototype-shell" in asset or "testlab-theme.css" in asset:
                    self.assertTrue((target / asset).exists(), (route, asset))
        build_site.validate_routes(catalog["projects"])
        editor = DIST / "docx-editor"
        m = json.loads((editor / "manifest.webmanifest").read_text())
        self.assertEqual(m["launch_handler"]["client_mode"], "navigate-new")
        self.assertEqual(m["file_handlers"][0]["launch_type"], "multiple-clients")
        accept = m["file_handlers"][0]["accept"]
        self.assertIn(".docx", accept["application/vnd.openxmlformats-officedocument.wordprocessingml.document"])
        self.assertIn(".md", accept["text/markdown"])
        self.assertIn(".txt", accept["text/plain"])
        self.assertEqual(m["name"], "Doc Editor")
        for icon in m["file_handlers"][0]["icons"]:
            self.assertTrue((editor / icon["src"]).is_file())
        for icon in m["icons"]:
            self.assertTrue((editor / icon["src"]).is_file())
        worker = (editor / "sw.js").read_text()
        self.assertNotIn("__TESTLAB_OFFLINE_", worker)
        self.assertIn("../apps/prototype-shell.js", worker)
        self.assertIn('"app.js"', worker)

    def test_reject_manifest_and_overlap(self):
        old = build_site.OUTPUT
        with TemporaryDirectory() as d:
            try:
                build_site.OUTPUT = Path(d)
                p = build_site.OUTPUT / "apps/ordinary"
                p.mkdir(parents=True)
                (p / "index.html").write_text('<link rel="manifest" href="./manifest.webmanifest">')
                with self.assertRaisesRegex(ValueError, "Ordinary"):
                    build_site.validate_routes([{"path":"apps/ordinary","standalone":False}])
                with self.assertRaisesRegex(ValueError, "Overlapping"):
                    build_site.validate_routes([{"path":"apps/ordinary","standalone":True}])
                q = build_site.OUTPUT / "editor"
                q.mkdir()
                (q / "index.html").write_text('<link rel="manifest" href="./manifest.webmanifest">')
                (q / "manifest.webmanifest").write_text(json.dumps({"id":"/261114_testlab/","scope":"./","start_url":"./"}))
                with self.assertRaisesRegex(ValueError, "Invalid standalone"):
                    build_site.validate_routes([{"path":"editor","standalone":True}])
            finally:
                build_site.OUTPUT = old

if __name__ == "__main__":
    unittest.main()

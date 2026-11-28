"""Regression tests for source-based cache reuse and CI change selection."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from prepare_prototypes import prepare, fingerprints, SHARED_INPUTS
from changed_paths import selection


class IncrementalTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cache = self.root / ".cache"
        self.git("init", "-q")
        self.git("config", "user.email", "test@example.org")
        self.git("config", "user.name", "Test")
        for name in SHARED_INPUTS:
            self.write(name, "shared")
        self.write("261101_first/index.html", "first")
        self.write("261101_first/package.json", json.dumps({"scripts": {"build": "fake"}}))
        self.write("261102_second/index.html", "second")
        self.commit()
        self.calls = []

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True).strip()

    def write(self, path, text):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)

    def commit(self):
        self.git("add", "--", ".github", *[p.name for p in self.root.glob("26*")])
        self.git("commit", "-qm", "fixture")

    def build(self, folder, root):
        self.calls.append(folder.name)
        if (folder / "package.json").exists():
            self.write(folder.name + "/build/index.html", "compiled " + (folder / "index.html").read_text())

    def prepare(self, force=False, builder=None):
        return prepare(fingerprints(self.root), self.root, self.cache, force, builder or self.build)

    def test_cold_warm_one_change_and_missing_output(self):
        self.assertEqual(self.prepare(), (["261101_first", "261102_second"], []))
        self.assertEqual(self.prepare(), ([], ["261101_first", "261102_second"]))
        old = json.loads((self.cache / "prepared.json").read_text())["projects"]["261101_first"]["commit"]
        self.write("261102_second/index.html", "changed")
        self.git("add", "261102_second")
        self.git("commit", "-qm", "second update")
        self.assertEqual(self.prepare(), (["261102_second"], ["261101_first"]))
        manifest = json.loads((self.cache / "prepared.json").read_text())
        self.assertEqual(manifest["projects"]["261101_first"]["commit"], old)
        self.assertEqual(manifest["projects"]["261102_second"]["commit"], self.git("rev-parse", "HEAD"))
        (self.cache / "261101_first/build/index.html").unlink()
        self.assertEqual(self.prepare(), (["261101_first"], ["261102_second"]))
        self.assertEqual((self.root / "261101_first/build/index.html").read_text(), "compiled first")
        self.assertEqual(self.prepare(force=True), (["261101_first", "261102_second"], []))

    def test_failed_build_has_no_valid_receipt_or_manifest(self):
        self.prepare()
        def fail(*args):
            raise RuntimeError("failed")
        with self.assertRaises(RuntimeError):
            self.prepare(force=True, builder=fail)
        self.assertFalse((self.cache / "prepared.json").exists())
        self.assertFalse((self.cache / "261101_first/receipt.json").exists())

    def test_shared_change_and_deletion(self):
        self.prepare()
        self.write(SHARED_INPUTS[0], "changed contract")
        self.git("add", SHARED_INPUTS[0])
        self.git("commit", "-qm", "shared update")
        self.assertEqual(self.prepare(), (["261101_first", "261102_second"], []))
        self.git("rm", "-r", "261102_second")
        self.git("commit", "-qm", "delete second")
        self.assertEqual(self.prepare(), ([], ["261101_first"]))
        self.assertFalse((self.cache / "261102_second").exists())

    def test_selective_ci(self):
        self.assertEqual(selection({"261128_penbook-01/src/main.js"}),
                         {"linkbook": "false", "transcribe": "false", "replicad": "false", "migrations": ""})
        self.assertEqual(selection({"261115_replicad-studio/src/main.js"})["replicad"], "true")
        self.assertEqual(selection({"261019_mindmap/index.html"})["migrations"], "261019_mindmap")
        self.assertEqual(selection(None)["linkbook"], "true")


if __name__ == "__main__":
    unittest.main()

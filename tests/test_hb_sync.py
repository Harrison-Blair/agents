import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/hb_sync.py"
SPEC = importlib.util.spec_from_file_location("hb_sync", SCRIPT)
sync = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(sync)


def source_snapshot(files):
    entries = []
    for path, content in files.items():
        data = content.encode("utf-8")
        entries.append({
            "path": path, "type": "blob", "mode": "100644", "size": len(data),
            "sha": hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest(),
        })
    return {"commit": "a" * 40, "tree": {"truncated": False, "tree": entries},
            "contents": files}


def destination_snapshot(files, version="1.2.3", release="old-release"):
    return {
        "plugin": {"plugin_id": sync.PLUGIN_ID, "name": "hb", "scope": "USER",
                   "discoverability": "PRIVATE", "version": version,
                   "current_release_id": release, "description": "Keep this description"},
        "files": [{"path": path, "size_bytes": len(content.encode("utf-8"))}
                  for path, content in files.items()],
        "contents": files, "next_offset": None,
        "missing_paths": [], "size_limited_paths": [],
    }


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="hb sync fixture ")
        self.addCleanup(self.temp.cleanup)
        self.output = Path(self.temp.name) / "output"
        self.source = source_snapshot({
            "LICENSE": "license\n",
            "plugins/hb/skills/demo/SKILL.md": "new instructions\n",
            "plugins/hb/skills/demo/reference.txt": "café\r\n",
        })
        self.manifest = {"name": "hb", "version": "1.2.3", "author": {"name": "Keep me"}}
        self.overlay = {**self.manifest, "interface": {"defaultPrompt": ["First", "Second"]}}
        self.before = destination_snapshot({
            "plugin.json": json.dumps(self.manifest),
            ".codex-plugin/plugin.json": json.dumps(self.overlay),
            "LICENSE": "license\n",
            "skills/demo/SKILL.md": "old instructions\n",
            "skills/removed/SKILL.md": "obsolete instructions\n",
            "logo.svg": "<svg>preserve this</svg>\n",
        })

    def publish_fixture(self):
        """Apply the ZIP as the external overlay service would, without its network API."""
        report = sync.prepare(self.source, self.before, self.output)
        contents = dict(self.before["contents"])
        with zipfile.ZipFile(self.output / "update.zip") as package:
            for path in package.namelist():
                contents[path] = package.read(path).decode("utf-8")
        for path in json.loads((self.output / "request.json").read_text())["delete_paths"]:
            del contents[path]
        return report, destination_snapshot(contents, version="1.2.4", release="new-release")

    def test_archive_adds_edits_removes_and_preserves_configuration(self):
        report, after = self.publish_fixture()
        self.assertEqual(report["changed_paths"], ["skills/demo/SKILL.md", "skills/demo/reference.txt"])
        self.assertEqual(report["delete_paths"], ["skills/removed/SKILL.md"])
        request = json.loads((self.output / "request.json").read_text())
        self.assertEqual(request["expected_release_id"], "old-release")
        self.assertEqual(request["plugin_id"], sync.PLUGIN_ID)
        self.assertEqual(request["archive"], str((self.output / "update.zip").resolve()))
        with zipfile.ZipFile(self.output / "update.zip") as package:
            self.assertEqual(set(package.namelist()), {
                "plugin.json", ".codex-plugin/plugin.json", "skills/demo/SKILL.md",
                "skills/demo/reference.txt",
            })
            self.assertEqual(package.read("skills/demo/reference.txt"), b"caf\xc3\xa9\r\n")
            self.assertEqual(json.loads(package.read("plugin.json")),
                             {**self.manifest, "version": "1.2.4"})
            self.assertEqual(json.loads(package.read(".codex-plugin/plugin.json")),
                             {**self.overlay, "version": "1.2.4"})
        self.assertNotIn("skills/removed/SKILL.md", after["contents"])
        self.assertEqual(after["contents"]["skills/demo/SKILL.md"], "new instructions\n")
        self.assertEqual(after["contents"]["logo.svg"], "<svg>preserve this</svg>\n")
        verified = sync.verify(self.source, self.before, after, report, "new-release")
        self.assertEqual(verified["status"], "verified")

    def test_second_run_creates_no_archive_or_version(self):
        _, after = self.publish_fixture()
        second = self.output.parent / "second"
        report = sync.prepare(self.source, after, second)
        self.assertEqual(report["status"], "unchanged")
        self.assertEqual(report["version"], "1.2.4")
        self.assertEqual(report["changed_paths"], [])
        self.assertEqual(report["delete_paths"], [])
        self.assertEqual({path.name for path in second.iterdir()}, {"report.json"})

    def test_rejects_incomplete_or_inexact_source_before_packaging(self):
        cases = []
        source = copy.deepcopy(self.source)
        source["tree"]["truncated"] = True
        cases.append(source)
        source = copy.deepcopy(self.source)
        source["contents"]["plugins/hb/skills/demo/reference.txt"] = "café\n"
        cases.append(source)
        source = copy.deepcopy(self.source)
        source["tree"]["tree"][1]["sha"] = "0" * 40
        cases.append(source)
        for source in cases:
            with self.subTest(source=source), self.assertRaises(ValueError):
                sync.prepare(source, self.before, self.output)
            self.assertFalse(self.output.exists())

    def test_rejects_wrong_destination_or_incomplete_reads(self):
        for key, value in (("scope", "WORKSPACE"), ("name", "other"),
                           ("discoverability", "LISTED"), ("plugin_id", "other-id")):
            before = copy.deepcopy(self.before)
            before["plugin"][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                sync.prepare(self.source, before, self.output)
        for key, value in (("next_offset", 20), ("missing_paths", ["LICENSE"]),
                           ("size_limited_paths", ["LICENSE"])):
            before = copy.deepcopy(self.before)
            before[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                sync.prepare(self.source, before, self.output)

    def test_verify_rejects_missing_removal_content_loss_and_metadata_changes(self):
        report, after = self.publish_fixture()
        corruptions = (
            ("skills/demo/SKILL.md", "wrong instructions\n"),
            ("skills/removed/SKILL.md", "obsolete instructions\n"),
            ("logo.svg", "changed logo\n"),
        )
        for path, content in corruptions:
            contents = {**after["contents"], path: content}
            broken = destination_snapshot(contents, "1.2.4", "new-release")
            with self.subTest(path=path), self.assertRaises(ValueError):
                sync.verify(self.source, self.before, broken, report, "new-release")
        after["plugin"]["description"] = "unexpected description"
        with self.assertRaisesRegex(ValueError, "metadata changed"):
            sync.verify(self.source, self.before, after, report, "new-release")

    def test_verify_rejects_a_concurrent_release(self):
        report, after = self.publish_fixture()
        with self.assertRaisesRegex(ValueError, "Release changed"):
            sync.verify(self.source, self.before, after, report, "different-release")

    def test_executable_support_file_keeps_its_mode(self):
        self.source["tree"]["tree"][2]["mode"] = "100755"
        sync.prepare(self.source, self.before, self.output)
        with zipfile.ZipFile(self.output / "update.zip") as package:
            self.assertEqual(package.getinfo("skills/demo/reference.txt").external_attr >> 16, 0o100755)

    def test_cli_prepares_a_real_fixture_archive(self):
        source = self.output.parent / "source.json"
        before = self.output.parent / "before.json"
        source.write_text(json.dumps(self.source), encoding="utf-8")
        before.write_text(json.dumps(self.before), encoding="utf-8")
        result = subprocess.run([sys.executable, "-B", str(SCRIPT), "prepare", str(source),
                                 str(before), str(self.output)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["version"], "1.2.4")
        self.assertTrue((self.output / "update.zip").is_file())

    def test_task_prompt_embeds_a_standalone_working_helper(self):
        prompt = subprocess.run([sys.executable, "-B", str(SCRIPT), "task-prompt"],
                                check=True, capture_output=True, text=True).stdout
        header, embedded = prompt.split("```python\n", 1)
        self.assertNotIn("<!-- SYNC_HELPER -->", header)
        helper = self.output.parent / "standalone.py"
        helper.write_text(embedded.split("\n```", 1)[0], encoding="utf-8")
        source = self.output.parent / "source.json"
        before = self.output.parent / "before.json"
        source.write_text(json.dumps(self.source), encoding="utf-8")
        before.write_text(json.dumps(self.before), encoding="utf-8")
        result = subprocess.run([sys.executable, "-B", str(helper), "prepare", str(source),
                                 str(before), str(self.output)], cwd=self.output.parent,
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["version"], "1.2.4")
        self.assertTrue((self.output / "update.zip").is_file())


if __name__ == "__main__":
    unittest.main()

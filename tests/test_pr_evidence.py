import contextlib
import copy
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock


SCRIPT = Path(__file__).resolve().parents[1] / "plugins/hb/skills/gh-summarize-pr/scripts/pr_evidence.py"
SPEC = importlib.util.spec_from_file_location("pr_evidence", SCRIPT)
EVIDENCE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EVIDENCE)
SHA = "a" * 40
OLD_SHA = "b" * 40


def snapshot(files=None, checks=None):
    return {"repository": "owner/project", "base": OLD_SHA, "head": SHA,
            "merge_base": OLD_SHA, "files": [] if files is None else files,
            "checks": [] if checks is None else checks}


class GitEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="pr evidence ")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git("init", "-q")
        self.git("config", "user.name", "Test User")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "core.autocrlf", "false")
        self.git("config", "core.filemode", "true")
        self.write("src/app.py", "alpha\nbeta\n")
        self.write("tests/test_app.py", "old\n")
        self.write("docs/guide.md", "intro\n")
        self.write("deleted.txt", "gone\n")
        self.write("move old.txt", "same\n" * 20)
        self.write("mode.txt", "mode\n")
        self.write("image.bin", b"old\0image")
        self.commit()
        self.base = self.git("rev-parse", "HEAD")
        self.write("src/app.py", "alpha\ngamma\nextra\n")
        self.write("tests/test_app.py", "old\nnew\n")
        self.write("README.md", "docs\n")
        (self.root / "deleted.txt").unlink()
        self.git("mv", "move old.txt", "move new.txt")
        self.write("image.bin", b"new\0image")
        self.git("add", "-A")
        self.git("update-index", "--chmod=+x", "mode.txt")
        self.git("commit", "-qm", "change")
        self.head = self.git("rev-parse", "HEAD")
        self.git("config", "core.filemode", "false")

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.root), *args], check=True,
                              capture_output=True, text=True).stdout.strip()

    def write(self, name, data):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data.encode() if isinstance(data, str) else data)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "fixture")

    def collect(self, base=None, head=None):
        with mock.patch.object(EVIDENCE, "api_pages", return_value=[{"check_runs": [], "statuses": []}]):
            return EVIDENCE.collect(self.root, "owner/project", base or self.base, head or self.head)

    def test_git_statistics_and_category_totals(self):
        data = self.collect()
        files = {file["path"]: file for file in data["files"]}
        self.assertEqual(len(files), 7)
        self.assertEqual((files["src/app.py"]["added"], files["src/app.py"]["removed"]), (2, 1))
        self.assertEqual(files["deleted.txt"]["status"], "D")
        self.assertEqual(files["move new.txt"]["status"], "R100")
        self.assertEqual((files["move new.txt"]["added"], files["move new.txt"]["removed"]), (0, 0))
        self.assertEqual((files["mode.txt"]["added"], files["mode.txt"]["removed"]), (0, 0))
        self.assertEqual((files["image.bin"]["binary"], files["image.bin"]["added"]), (True, None))
        categories = {"src/app.py": "Code", "mode.txt": "Code", "move new.txt": "Code",
                      "tests/test_app.py": "Tests", "README.md": "Docs",
                      "image.bin": "Other", "deleted.txt": "Other"}
        result = EVIDENCE.report(data, categories)
        for row in ("| Code | 3 | 2 | 1 |", "| Tests | 1 | 1 | 0 |",
                    "| Docs | 1 | 1 | 0 |", "| Other | 2 | 0 | 1 |"):
            self.assertIn(row, result)
        self.assertIn("Other: 1 binary file(s) excluded", result)
        self.assertEqual(result.count("<details>"), 2)
        self.assertEqual(result.count("</details>"), 2)
        self.assertNotIn("<details open", result)

    def test_diff_uses_merge_base_and_ignores_working_tree(self):
        self.git("checkout", "-qb", "base-side", self.base)
        self.write("base-only.txt", "base branch change\n")
        self.commit()
        divergent_base = self.git("rev-parse", "HEAD")
        self.write("src/app.py", "uncommitted\n" * 100)
        data = self.collect(base=divergent_base)
        self.assertEqual(data["merge_base"], self.base)
        self.assertNotIn("base-only.txt", {file["path"] for file in data["files"]})
        app = next(file for file in data["files"] if file["path"] == "src/app.py")
        self.assertEqual((app["added"], app["removed"]), (2, 1))

    def test_git_settings_do_not_hide_files(self):
        self.git("update-index", "--add", "--cacheinfo", f"160000,{self.head},lib")
        self.git("commit", "-qm", "submodule")
        self.git("config", "diff.ignoreSubmodules", "all")
        self.git("config", "diff.relative", "true")
        _, files = EVIDENCE.changed_files(self.root / "docs", self.base, self.git("rev-parse", "HEAD"))
        paths = {file["path"] for file in files}
        self.assertEqual(len(paths), 8)
        self.assertLessEqual({"lib", "src/app.py"}, paths)

    def test_no_changes(self):
        result = EVIDENCE.report(self.collect(head=self.base), {})
        self.assertIn("No changed files.", result)
        self.assertNotIn("| Category", result)
        self.assertIn("No verification evidence available for the reviewed commit.", result)

    @unittest.skipIf(os.name == "nt", "Windows filenames cannot contain newlines")
    def test_filename_with_newline_and_tabs(self):
        self.write("odd\nname\tfile.txt", "line\n")
        self.commit()
        data = self.collect(head=self.git("rev-parse", "HEAD"))
        file = next(file for file in data["files"] if file["path"] == "odd\nname\tfile.txt")
        self.assertEqual((file["added"], file["removed"]), (1, 0))

    def test_collect_cli_outputs_snapshot(self):
        args = [str(SCRIPT), "collect", "--repo-dir", str(self.root), "--repo", "owner/project",
                "--base", self.base, "--head", self.head]
        output = io.StringIO()
        with mock.patch.object(sys, "argv", args), contextlib.redirect_stdout(output):
            with mock.patch.object(EVIDENCE, "api_pages", return_value=[{"check_runs": [], "statuses": []}]):
                EVIDENCE.main()
        self.assertEqual(json.loads(output.getvalue())["head"], self.head)
        self.assertEqual(len(json.loads(output.getvalue())["files"]), 7)

    def test_rejects_noncommit_and_abbreviated_sha(self):
        with self.assertRaises(ValueError):
            self.collect(head=self.head[:8])
        blob = self.git("rev-parse", "HEAD:src/app.py")
        with self.assertRaises(subprocess.CalledProcessError):
            self.collect(head=blob)


class VerificationTests(unittest.TestCase):
    def test_collects_all_pages_and_preserves_results(self):
        pages = [[{"check_runs": [{"name": "lint", "status": "completed", "conclusion": "success",
                                  "html_url": "https://example.invalid/lint", "head_sha": SHA}]},
                  {"check_runs": [{"name": "test", "status": "in_progress", "conclusion": None,
                                  "html_url": "https://example.invalid/test", "head_sha": SHA}]}],
                 [{"sha": SHA, "statuses": [{"context": "external", "state": "failure", "target_url": None}]},
                  {"sha": SHA, "statuses": [{"context": "deploy", "state": "pending", "target_url": None},
                                            {"context": "external", "state": "success", "target_url": None}]}]]
        with mock.patch.object(EVIDENCE, "changed_files", return_value=(OLD_SHA, [])):
            with mock.patch.object(EVIDENCE, "api_pages", side_effect=pages) as api:
                data = EVIDENCE.collect(Path("."), "owner/project", OLD_SHA, SHA)
        self.assertEqual([(item["name"], item["status"]) for item in data["checks"]],
                         [("lint", "success"), ("test", "in_progress"), ("external", "failure"), ("deploy", "pending")])
        self.assertIn(f"commits/{SHA}/check-runs?filter=latest", api.call_args_list[0].args[0])
        self.assertIn(f"commits/{SHA}/status?", api.call_args_list[1].args[0])
        result = EVIDENCE.report(data, {})
        self.assertIn("- CI success (1): [lint](https://example.invalid/lint).", result)
        self.assertIn("- CI in\\_progress (1): ", result)
        self.assertIn("- CI failure (1): external.", result)
        self.assertIn("- CI pending (1): deploy.", result)

    def test_api_uses_read_only_paginated_get(self):
        completed = subprocess.CompletedProcess([], 0, stdout=b'[{"check_runs": []}, {"check_runs": []}]')
        with mock.patch.object(EVIDENCE.subprocess, "run", return_value=completed) as command:
            self.assertEqual(len(EVIDENCE.api_pages("repos/owner/project/checks")), 2)
        self.assertEqual(command.call_args.args[0],
                         ["gh", "api", "--method", "GET", "--paginate", "--slurp", "repos/owner/project/checks"])
        self.assertTrue(command.call_args.kwargs["check"])

    def test_grouping_keeps_skipped_cancelled_and_older_evidence(self):
        checks = [{"name": "one", "status": "skipped", "url": None, "sha": SHA},
                  {"name": "two", "status": "skipped", "url": None, "sha": SHA},
                  {"name": "old", "status": "success", "url": None, "sha": OLD_SHA},
                  {"name": "stop", "status": "cancelled", "url": None, "sha": SHA}]
        result = EVIDENCE.report(snapshot(checks=checks), {})
        self.assertIn("- CI skipped (2): one, two.", result)
        self.assertIn("- CI cancelled (1): stop.", result)
        self.assertIn(f"- CI at `{OLD_SHA}` (outside reviewed commit) success (1): old.", result)
        self.assertNotIn("- CI success", result)

    def test_all_green_checks_give_one_plain_bullet(self):
        checks = [{"name": "build", "status": "success", "url": None, "sha": SHA},
                  {"name": "test", "status": "success", "url": None, "sha": SHA}]
        result = EVIDENCE.report(snapshot(checks=checks), {})
        bullets = [line for line in result.splitlines() if line.startswith("- ")]
        self.assertEqual(bullets, ["- CI success (2): build, test."])
        self.assertNotIn("**", result)

    def test_only_stale_evidence_does_not_imply_current_pass(self):
        result = EVIDENCE.report(snapshot(checks=[{"name": "test", "status": "success", "url": None,
                                                  "sha": OLD_SHA}]), {})
        self.assertIn("No verification evidence available for the reviewed commit.", result)

    def test_escapes_external_markdown_and_html(self):
        result = EVIDENCE.report(snapshot(checks=[{"name": "[run] </details> *oops*", "status": "success",
                                                  "url": "https://example.invalid/a(b)", "sha": SHA}]), {})
        self.assertIn(r"\[run\] &lt;/details&gt; \*oops\*", result)
        self.assertIn("https://example.invalid/a%28b%29", result)
        self.assertEqual(result.count("</details>"), 2)


class BoundaryTests(unittest.TestCase):
    def setUp(self):
        self.data = snapshot(files=[{"path": "src/app.py", "status": "A", "added": 4,
                                    "removed": 0, "binary": False}])

    def test_category_map_must_be_complete_and_exact(self):
        for categories in ({}, {"src/app.py": "Code", "extra": "Docs"}, {"src/app.py": "Source"}, []):
            with self.subTest(categories=categories), self.assertRaises(ValueError):
                EVIDENCE.report(self.data, categories)

    def test_rejects_invalid_snapshot_boundary_data(self):
        cases = [lambda row: row.update(head="short"),
                 lambda row: row.update(repository="owner/repo/extra"),
                 lambda row: row["files"][0].update(added=-1),
                 lambda row: row["files"][0].update(added=True),
                 lambda row: row["files"][0].update(binary=True),
                 lambda row: row["files"].append(dict(row["files"][0])),
                 lambda row: row.update(checks=[{"name": "bad", "status": "success", "url": "javascript:alert(1)", "sha": SHA}])]
        for mutate in cases:
            data = copy.deepcopy(self.data)
            mutate(data)
            with self.subTest(data=data), self.assertRaises(ValueError):
                EVIDENCE.report(data, {"src/app.py": "Code"})

    def test_report_cli_accepts_file_paths_with_spaces(self):
        with tempfile.TemporaryDirectory(prefix="pr report ") as temp:
            root = Path(temp)
            source = root / "snapshot data.json"
            categories = root / "category map.json"
            source.write_text(json.dumps(self.data), encoding="utf-8")
            categories.write_text(json.dumps({"src/app.py": "Code"}), encoding="utf-8")
            result = subprocess.run([sys.executable, "-B", str(SCRIPT), "report", "--snapshot", str(source),
                                     "--categories", str(categories)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("| Code | 1 | 4 | 0 |", result.stdout)
            categories.write_text("{}", encoding="utf-8")
            failed = subprocess.run([sys.executable, "-B", str(SCRIPT), "report", "--snapshot", str(source),
                                     "--categories", str(categories)], capture_output=True, text=True)
            self.assertNotEqual(failed.returncode, 0)
            self.assertEqual(failed.stdout, "")


if __name__ == "__main__":
    unittest.main()

import contextlib
import copy
import importlib.util
import io
import json
import os
from pathlib import Path
import re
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


def ci(name, status="success", sha=SHA, url=None):
    return {"name": name, "status": status, "url": url, "sha": sha}


def local(check="Unit tests", result="passed", evidence="12 passed", commit=SHA):
    return {"result": result, "check": check, "evidence": evidence, "commit": commit}


def table(result):
    """Return the cells of each row of the Verification table."""
    section = result.split("## Verification", 1)[1].split("<details>", 1)[0]
    lines = [line for line in section.splitlines() if line.startswith("|")]
    return [[cell.strip() for cell in re.split(r"(?<!\\)\|", line)[1:-1]] for line in lines[2:]]


def total(result):
    """Return the text between the heading and the table of Verification."""
    return result.split("## Verification", 1)[1].split("<details>", 1)[0].split("\n|", 1)[0].strip()


def shown_code(cell):
    """Return the code spans that a reader sees. The table removes the backslash before each pipe."""
    return [match[2] for match in re.finditer(r"(`+)(.+?)\1", cell.replace(r"\|", "|"))]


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
        self.assertEqual(result.count("<details>"), 1)
        self.assertEqual(result.count("</details>"), 1)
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
        self.assertEqual(table(result), [
            ["✅ Passed", "CI, 1 job", "[lint](https://example.invalid/lint), `aaaaaaa`"],
            ["⏳ Pending", "CI, 2 jobs", "[test](https://example.invalid/test), deploy, `aaaaaaa`"],
            ["❌ Failed", "CI, 1 job", "external, `aaaaaaa`"]])
        self.assertEqual(total(result), "**1 check failed. 1 pending. 1 passed.**")

    def test_api_uses_read_only_paginated_get(self):
        completed = subprocess.CompletedProcess([], 0, stdout=b'[{"check_runs": []}, {"check_runs": []}]')
        with mock.patch.object(EVIDENCE.subprocess, "run", return_value=completed) as command:
            self.assertEqual(len(EVIDENCE.api_pages("repos/owner/project/checks")), 2)
        self.assertEqual(command.call_args.args[0],
                         ["gh", "api", "--method", "GET", "--paginate", "--slurp", "repos/owner/project/checks"])
        self.assertTrue(command.call_args.kwargs["check"])

    def test_verification_is_open_and_stands_before_loc(self):
        result = EVIDENCE.report(snapshot(checks=[ci("build")]), {}, [local()])
        self.assertTrue(result.startswith("## Verification\n\n**2 checks passed.**\n\n"
                                          "| Result | Check | Evidence |\n| --- | --- | --- |\n| ✅ Passed |"))
        self.assertLess(result.index("| ✅ Passed | Unit tests |"), result.index("<details>"))
        self.assertIn("<summary>LOC by category</summary>", result)
        self.assertEqual(result.count("<details>"), 1)
        self.assertTrue(result.endswith("</details>\n"))

    def test_each_result_differs_from_passed(self):
        checks = [ci("one", "skipped"), ci("two", "skipped"), ci("stop", "cancelled"), ci("maybe", "neutral"),
                  ci("bad", "failure"), ci("slow", "timed_out"), ci("run", "queued"), ci("gate", "waiting"),
                  ci("new", "requested"), ci("ask", "action_required"), ci("lost", "stale"), ci("good")]
        result = EVIDENCE.report(snapshot(checks=checks), {})
        self.assertEqual([(row[0], row[2]) for row in table(result)], [
            ("⏭️ Skipped", "one, two, `aaaaaaa`"), ("🚫 Canceled", "stop, `aaaaaaa`"),
            ("➖ Neutral", "maybe, `aaaaaaa`"), ("❌ Failed", "bad, `aaaaaaa`"),
            ("❌ Timed out", "slow, `aaaaaaa`"), ("⏳ Pending", "run, gate, new, `aaaaaaa`"),
            ("⚠️ Waiting for action", "ask, `aaaaaaa`"), ("⚠️ Stale", "lost, `aaaaaaa`"),
            ("✅ Passed", "good, `aaaaaaa`")])
        self.assertEqual(total(result), "**1 check failed. 1 timed out. 1 waiting for action. 1 canceled. 1 stale. "
                                        "1 pending. 1 skipped. 1 neutral. 1 passed.**")

    def test_ci_errors_count_as_one_failed_row(self):
        checks = [ci("test", "failure"), ci("deploy", "error"), ci("lint", "startup_failure"), ci("build")]
        result = EVIDENCE.report(snapshot(checks=checks), {})
        self.assertEqual(table(result), [["❌ Failed", "CI, 3 jobs", "test, deploy, lint, `aaaaaaa`"],
                                         ["✅ Passed", "CI, 1 job", "build, `aaaaaaa`"]])
        self.assertEqual(total(result), "**1 check failed. 1 passed.**")

    def test_passed_ci_with_an_unverified_row(self):
        gap = local("Restart of the app", "not verified", "Covered by tests only", None)
        result = EVIDENCE.report(snapshot(checks=[ci("build"), ci("test")]), {}, [gap])
        self.assertEqual(total(result), "**1 check not verified. 1 passed.**")
        self.assertEqual(table(result), [["✅ Passed", "CI, 2 jobs", "build, test, `aaaaaaa`"],
                                         ["⚠️ Not verified", "Restart of the app", "Covered by tests only"]])

    def test_failed_local_check_leads_the_total(self):
        result = EVIDENCE.report(snapshot(checks=[ci("build")]), {}, [local(), local("Lint", "failed", "2 errors")])
        self.assertEqual(total(result), "**1 check failed. 2 passed.**")
        self.assertEqual(table(result)[2], ["❌ Failed", "Lint", "2 errors, `aaaaaaa`"])

    def test_skipped_local_check_is_not_passed(self):
        result = EVIDENCE.report(snapshot(checks=[ci("build")]), {}, [local("Windows tests", "skipped", "No Windows here")])
        self.assertEqual(total(result), "**1 check skipped. 1 passed.**")
        self.assertEqual(table(result)[1], ["⏭️ Skipped", "Windows tests", "No Windows here, `aaaaaaa`"])

    def test_no_ci_with_one_local_check(self):
        result = EVIDENCE.report(snapshot(), {}, [local()], no_ci=True)
        self.assertEqual(total(result), "**No CI in this repository. 1 check passed.**")
        self.assertEqual(table(result), [["✅ Passed", "Unit tests", "12 passed, `aaaaaaa`"]])
        self.assertNotIn("No verification evidence", result)

    def test_no_ci_without_a_check(self):
        result = EVIDENCE.report(snapshot(), {}, no_ci=True)
        self.assertEqual(total(result), "**No CI in this repository. "
                                        "No verification evidence available for the reviewed commit.**")
        self.assertEqual(table(result), [])

    def test_missing_ci_result_is_named(self):
        result = EVIDENCE.report(snapshot(), {}, [local()])
        self.assertEqual(total(result), "**No CI result for the reviewed commit. 1 check passed.**")

    def test_older_results_are_named_as_older(self):
        result = EVIDENCE.report(snapshot(checks=[ci("test", sha=OLD_SHA)]), {},
                                 [local(), local("Live check", evidence="Live", commit=OLD_SHA)])
        self.assertEqual(total(result), "**No CI result for the reviewed commit. "
                                        "3 checks passed (2 on an older commit).**")
        self.assertEqual([row[2] for row in table(result)], [
            "test, on the older commit `bbbbbbb`", "12 passed, `aaaaaaa`", "Live, on the older commit `bbbbbbb`"])

    def test_escapes_external_markdown_and_html(self):
        result = EVIDENCE.report(snapshot(checks=[ci("[run] </details> *oops*", url="https://example.invalid/a(b)")]), {})
        self.assertIn(r"\[run\] &lt;/details&gt; \*oops\*", result)
        self.assertIn("https://example.invalid/a%28b%29", result)
        self.assertEqual(result.count("</details>"), 1)

    def test_pipes_and_line_breaks_stay_in_one_cell(self):
        result = EVIDENCE.report(snapshot(checks=[ci("lint | types\nfast", url="https://example.invalid/a|b")]), {},
                                 [local("Run `a | b`\nthen </details>", evidence=r"see [log](https://example.invalid) \| ok")])
        self.assertEqual(table(result), [
            ["✅ Passed", "CI, 1 job", r"[lint \| types fast](https://example.invalid/a%7Cb), `aaaaaaa`"],
            ["✅ Passed", r"Run `a \| b` then &lt;/details&gt;", r"see [log](https://example.invalid) \| ok, `aaaaaaa`"]])
        self.assertEqual(result.count("</details>"), 1)

    def test_commands_in_code_spans_stay_the_same(self):
        for command in (r'grep "a\|b"', "ps | wc", r'grep "a\\|b" <in && x', r"end\|",
                        'grep "^  - " task.md', "printf 'a\tb'"):
            with self.subTest(command=command):
                result = EVIDENCE.report(snapshot(), {}, [local(f"Run `{command}`", evidence=f"``{command}`` | ok")])
                [[_, check, evidence]] = table(result)
                self.assertEqual(shown_code(check), [command])
                self.assertEqual(shown_code(evidence), [command, "aaaaaaa"])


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

    def test_rejects_invalid_local_checks(self):
        missing = local()
        del missing["evidence"]
        cases = [{}, ["text"], [missing], [dict(local(), note="extra")], [local(result="success")],
                 [local(result=["passed"])], [local(check=" ")], [local(evidence=None)], [local(commit=None)],
                 [local(commit="a" * 7)], [local(result="not verified")]]
        for checks in cases:
            with self.subTest(checks=checks), self.assertRaises(ValueError):
                EVIDENCE.report(snapshot(), {}, checks)

    def test_rejects_no_ci_with_a_ci_check_and_an_unknown_ci_status(self):
        with self.assertRaises(ValueError):
            EVIDENCE.report(snapshot(checks=[ci("build")]), {}, no_ci=True)
        with self.assertRaises(ValueError):
            EVIDENCE.report(snapshot(checks=[ci("build", "surprise")]), {})

    def test_report_cli_reads_local_checks_and_writes_utf8(self):
        with tempfile.TemporaryDirectory(prefix="pr report ") as temp:
            root = Path(temp)
            for name, data in (("snapshot", snapshot()), ("categories", {}), ("checks", [local("Größe")])):
                (root / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            result = subprocess.run([sys.executable, "-B", str(SCRIPT), "report",
                                     "--snapshot", str(root / "snapshot.json"),
                                     "--categories", str(root / "categories.json"),
                                     "--checks", str(root / "checks.json"), "--no-ci"],
                                    capture_output=True, env={**os.environ, "PYTHONIOENCODING": "cp1252"})
            self.assertEqual(result.returncode, 0, result.stderr)
            text = result.stdout.decode("utf-8")
            self.assertEqual(total(text.replace("\r\n", "\n")), "**No CI in this repository. 1 check passed.**")
            self.assertIn("| ✅ Passed | Größe |", text)

    def test_report_cli_rejects_null_as_local_checks(self):
        with tempfile.TemporaryDirectory(prefix="pr report ") as temp:
            root = Path(temp)
            for name, data in (("snapshot", snapshot(checks=[ci("build")])), ("categories", {}), ("checks", None)):
                (root / f"{name}.json").write_text(json.dumps(data), encoding="utf-8")
            result = subprocess.run([sys.executable, "-B", str(SCRIPT), "report",
                                     "--snapshot", str(root / "snapshot.json"),
                                     "--categories", str(root / "categories.json"),
                                     "--checks", str(root / "checks.json")], capture_output=True, encoding="utf-8")
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, "")
            self.assertIn("Expected a list of local checks", result.stderr)

    def test_report_cli_accepts_file_paths_with_spaces(self):
        with tempfile.TemporaryDirectory(prefix="pr report ") as temp:
            root = Path(temp)
            source = root / "snapshot data.json"
            categories = root / "category map.json"
            source.write_text(json.dumps(self.data), encoding="utf-8")
            categories.write_text(json.dumps({"src/app.py": "Code"}), encoding="utf-8")
            result = subprocess.run([sys.executable, "-B", str(SCRIPT), "report", "--snapshot", str(source),
                                     "--categories", str(categories)], capture_output=True, encoding="utf-8")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("| Code | 1 | 4 | 0 |", result.stdout)
            categories.write_text("{}", encoding="utf-8")
            failed = subprocess.run([sys.executable, "-B", str(SCRIPT), "report", "--snapshot", str(source),
                                     "--categories", str(categories)], capture_output=True, encoding="utf-8")
            self.assertNotEqual(failed.returncode, 0)
            self.assertEqual(failed.stdout, "")


if __name__ == "__main__":
    unittest.main()

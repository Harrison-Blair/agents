"""Exercise the bundled renderer through the plugin's MessageDisplay command."""
import hashlib
import json
import os
import shutil
from pathlib import Path
import subprocess
import tempfile
import unittest
import uuid


MOD = Path(__file__).resolve().parents[1] / "mods/mermaid-render"
HOOK = json.loads((MOD / "hooks/hooks.json").read_text())["hooks"]["MessageDisplay"][0]["hooks"][0]
CLASS = """classDiagram
 class ExportJob {
   -Path destination
   +run(Source input, bool overwrite) ExportResult
 }
 Renderer <|.. TextRenderer
 ExportJob ..> Renderer : uses"""


class MermaidDisplayTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.env = dict(os.environ, CLAUDE_PLUGIN_ROOT=MOD.as_posix(), COLUMNS="80",
                        TMPDIR=scratch.name, TEMP=scratch.name, TMP=scratch.name)
        self.message = str(uuid.uuid4())
        self.bash = shutil.which("bash")

    def batch(self, delta, index=0, final=True):
        event = dict(hook_event_name="MessageDisplay", message_id=self.message,
                     delta=delta, index=index, final=final)
        result = subprocess.run([self.bash, "-c", HOOK["command"]], input=json.dumps(event),
                                capture_output=True, text=True, env=self.env, check=True)
        if not result.stdout:
            return delta
        return json.loads(result.stdout)["hookSpecificOutput"]["displayContent"]

    def test_bundled_release(self):
        wheel = MOD / "vendor/termaid-0.14.1-py3-none-any.whl"
        self.assertEqual(hashlib.sha256(wheel.read_bytes()).hexdigest(),
                         "53a8a2f26c2f439ef5a155fb63a24868f4766b839624029270f63f9c3cee0a68")

    def test_class_draws_before_later_prose(self):
        self.assertEqual(self.batch("Before.\n```mermaid\n" + CLASS + "\n", final=False),
                         "Before.\n")
        art = self.batch("```\n", 1, final=False)
        self.assertNotIn("classDiagram", art)
        for label in ("ExportJob", "-Path destination", "+run(Source input, bool overwrite) ExportResult",
                      "Renderer", "TextRenderer", "uses", "△", "▼"):
            self.assertIn(label, art)
        self.assertEqual(self.batch("After.", 2), "After.")

    def test_supported_diagrams(self):
        examples = [
            ("flowchart LR\n subgraph A[First]\n A1[Plan] --> A2[Build]\n end\n"
             " subgraph B[Second]\n B1[Test] --> B2[Ship]\n end\n A2 --> B1",
             ("First", "Second", "Plan", "Build", "Test", "Ship", "►")),
            ("sequenceDiagram\n Alice->>Bob: Request\n Bob-->>Alice: Reply",
             ("Alice", "Bob", "Request", "Reply", "►", "◄")),
            ("erDiagram\n CUSTOMER ||--o{ ORDER : places", ("CUSTOMER", "ORDER", "places", "0..*")),
            ("stateDiagram-v2\n Failed --> Running : retry\n Running --> Done : finish",
             ("Failed", "Running", "Done", "retry", "finish", "▼")),
            ('gitGraph\n commit id: "Base"\n branch feature\n commit id: "Work"\n'
             ' checkout main\n merge feature id: "Merge"', ("main", "feature", "Base", "Work", "Merge", "●")),
        ]
        for source, labels in examples:
            with self.subTest(kind=source.splitlines()[0]):
                art = self.batch("```mermaid\n" + source + "\n```")
                self.assertNotIn("```mermaid", art)
                for label in labels:
                    self.assertIn(label, art)

    def test_more_diagram_types_in_a_wide_pane(self):
        self.env["COLUMNS"] = "104"
        examples = [
            ("block-beta\n columns 3\n A[\"Tasks\"] B[\"Details\"] C[\"Journal\"]", ("Tasks", "Details", "Journal")),
            ("gantt\n title Migration\n dateFormat YYYY-MM-DD\n section Build\n Schema :a1, 2026-01-05, 3d\n Backfill :after a1, 4d", ("Migration", "Schema", "Backfill")),
            ("pie title Review time\n \"Kernel\" : 60\n \"Fixtures\" : 30\n \"Manual\" : 10", ("Kernel", "Fixtures", "Manual")),
            ("treemap-beta\n \"Repo\"\n  \"Kernel\": 60\n  \"Fixtures\": 30", ("Kernel", "Fixtures")),
            ("mindmap\n Sync\n  Timing\n  Storage", ("Sync", "Timing", "Storage")),
            ("xychart-beta\n title \"Build time\"\n x-axis [Mon, Tue, Wed]\n bar [30, 45, 20]", ("Build time", "Mon", "Wed")),
            ("journey\n title First run\n section Install\n  Download: 5: User\n  Configure: 2: User", ("Download", "Configure")),
            ("packet\n 0-15: \"Origin\"\n 16-31: \"Target\"", ("Origin", "Target")),
            ("timeline\n title Release\n Monday : Freeze\n Tuesday : Verify\n Friday : Ship", ("Monday", "Freeze", "Friday", "Ship")),
            ("kanban\n todo[Todo]\n  t1[Write spec]\n doing[Doing]\n  t2[Build parser]\n done[Done]\n  t3[Fix login]", ("Todo", "Doing", "Write spec", "Fix login")),
            ("quadrantChart\n title Effort and value\n x-axis Low effort --> High effort\n y-axis Low value --> High value\n quadrant-1 Plan\n quadrant-2 Do now\n quadrant-3 Skip\n quadrant-4 Delegate\n Cache: [0.3, 0.8]\n Rewrite: [0.8, 0.4]", ("Cache", "Rewrite", "Delegate")),
            ("architecture-beta\n group api(cloud)[API]\n service db(database)[Database] in api\n service server(server)[Server] in api\n db:L -- R:server", ("Database", "Server")),
        ]
        for source, labels in examples:
            with self.subTest(kind=source.splitlines()[0]):
                art = self.batch("```mermaid\n" + source + "\n```")
                self.assertNotIn("```mermaid", art)
                for label in labels:
                    self.assertIn(label, art)

    def test_hook_without_python_preserves_source(self):
        self.env["PATH"] = self.env["TMPDIR"]
        source = "```mermaid\n" + CLASS + "\n```"
        self.assertEqual(self.batch(source), source)

    def test_unclosed_and_oversize_source(self):
        self.assertEqual(self.batch("Plain prose."), "Plain prose.")
        source = "```mermaid\n" + CLASS
        self.assertEqual(self.batch(source), source)
        self.env["COLUMNS"] = "30"
        self.assertEqual(self.batch(source + "\n```"), source + "\n```")


if __name__ == "__main__":
    unittest.main()

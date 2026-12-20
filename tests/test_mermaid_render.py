"""Exercise the bundled renderer through the script that the mod runs."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest


MOD = Path(__file__).resolve().parents[1] / "mods/mermaid-render"
SCRIPT = MOD / "scripts/display.py"
CLASS = """classDiagram
 class ExportJob {
   -Path destination
   +run(Source input, bool overwrite) ExportResult
 }
 Renderer <|.. TextRenderer
 ExportJob ..> Renderer : uses"""


def display(source, columns=80):
    result = subprocess.run([sys.executable, "-I", "-B", str(SCRIPT)], input=json.dumps({"source": source, "columns": columns}),
                            capture_output=True, text=True, check=True, encoding="utf-8")
    return json.loads(result.stdout)


def text_of(drawing):
    return "\n".join("".join(chunk["text"] for chunk in line) for line in drawing["lines"])


class MermaidDisplayTests(unittest.TestCase):
    def art(self, source, columns=80):
        drawing = display(source, columns)
        self.assertIn("lines", drawing, drawing.get("reason"))
        art = text_of(drawing)
        self.assertLessEqual(max(len(line) for line in art.splitlines()), columns)
        return art

    def test_bundled_release(self):
        wheel = MOD / "vendor/termaid-0.16.0-py3-none-any.whl"
        self.assertEqual(hashlib.sha256(wheel.read_bytes()).hexdigest(),
                         "514badbdbb9e7dbc4b984fd4df057a8a47c7714a22e63b1afb390a3982beb84e")
        self.assertEqual([path.name for path in (MOD / "vendor").glob("*.whl")], [wheel.name])

    def test_class_draws_its_members(self):
        art = self.art(CLASS)
        self.assertNotIn("classDiagram", art)
        for label in ("ExportJob", "-Path destination", "+run(Source input, bool overwrite) ExportResult",
                      "Renderer", "TextRenderer", "uses", "△", "▼"):
            self.assertIn(label, art)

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
                art = self.art(source)
                for label in labels:
                    self.assertIn(label, art)

    def test_more_diagram_types_in_a_wide_pane(self):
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
                art = self.art(source, 104)
                for label in labels:
                    self.assertIn(label, art)

    def test_boxes_have_one_row_between_them(self):
        self.assertEqual(self.art("flowchart TD\n A[Plan] --> B[Build]").splitlines(),
                         ["┌────────┐", "│  Plan  │", "└────┬───┘", "     ▼", "┌─────────┐", "│  Build  │", "└─────────┘"])

    def test_a_wide_left_to_right_flowchart_is_drawn_top_down(self):
        source = "flowchart LR\n A[Plan] --> B[Build] --> C[Test] --> D[Ship] --> E[Watch]"
        self.assertEqual(len(self.art(source, 40).splitlines()), 3)
        for keyword in ("flowchart LR", "Graph lr"):
            self.assertGreater(len(self.art(source.replace("flowchart LR", keyword), 30).splitlines()), 3)
        rows = self.art(source, 30).splitlines()
        self.assertLess(next(at for at, row in enumerate(rows) if "Plan" in row),
                        next(at for at, row in enumerate(rows) if "Watch" in row))

    def test_a_diagram_that_cannot_fit_gives_the_width_it_needs(self):
        self.assertEqual(display(CLASS, 40), {"reason": "the drawing needs 51 columns and 40 are available"})

    def test_a_diagram_that_draws_nothing_gives_a_reason(self):
        self.assertEqual(display("flowchart TD"), {"reason": "the diagram has no content"})
        self.assertEqual(display("sankey-beta\n a,b,1"), {"reason": "termaid does not draw sankey diagrams."})
        self.assertEqual(display("classDiagram\n class {"), {"reason": "Unrecognized line: 'class {'"})

    def test_each_chunk_has_a_role(self):
        drawing = display("flowchart LR\n A[Plan] -->|ok| B[Build]")
        styles = {chunk["style"] for line in drawing["lines"] for chunk in line}
        self.assertLessEqual({"node", "label", "edge", "arrow", "edge_label"}, styles)


if __name__ == "__main__":
    unittest.main()

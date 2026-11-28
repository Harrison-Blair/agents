"""Check real visible mistakes against a small, independently drawn terminal grid."""

import unittest

from scripts.visual_mermaid.cases import CASES
from scripts.visual_mermaid.checks import evaluate


class FrameChecksTests(unittest.TestCase):
    def check(self, name, text, status, stage="normal"):
        case = next(case for case in CASES if case.id == name)
        result, reason = evaluate(case, text, "claude", stage)
        self.assertEqual(status, result, reason)

    def test_raw_source_and_clipped_labels_are_not_rendered_diagrams(self):
        self.check("flow", "flowchart LR\n A[Mint] --> B[Olive]", "failed")
        self.check("flow", "[Mint]---->[Oliv", "failed")
        self.check("flow", "[Mint]---->[Olive]", "passed")

    def test_narrow_claude_source_fallback_requires_intact_field_and_signature(self):
        case = next(case for case in CASES if case.id == "class")
        source = case.source.replace(") ExportResult", ")\n   ExportResult")
        self.assertEqual(evaluate(case, source, "claude", "narrow", 48)[0], "passed")
        for text, width in [(source, 96), (source.replace("bool overwrite", "overwrite"), 48),
                            (source.replace("Path destination", "destination"), 48),
                            (source + "\n ┌──────", 48)]:
            self.assertEqual(evaluate(case, text, "claude", "narrow", width)[0], "failed")

    def test_dangling_border_with_all_labels_present(self):
        drawing = "┌──────┐   ┌───────┐\n│ Mint ├──►│ Olive │\n└──────┘   └───────┘"
        self.check("flow", drawing, "passed")
        self.check("flow", drawing[:-1], "failed")
        self.check("flow", drawing.replace("Olive │", "Olive  "), "failed")

    def test_reversed_arrow_and_duplicate_drawing(self):
        self.check("flow", "[Mint]<----[Olive]", "failed")
        self.check("flow", "[Mint]--->[Olive]\n[Mint]--->[Olive]", "failed")

    def test_routed_edge_must_reach_the_target(self):
        art = ("┌──────┐  ┌───────┐\n│ Mint │  │ Olive │\n└┬─────┘  └┬──────┘\n"
               " │         ▲\n │         │\n └─────────┘")
        self.check("flow", art, "passed")
        self.check("flow", art.replace("│         ▲", "▲         │"), "failed")
        self.check("flow", art.replace("└─────────┘", "└──── ────┘"), "failed")

    def test_er_cardinalities_remain_at_correct_ends(self):
        self.check("er", "READER\n │1\n │checks\n │0..*\nBOOK", "passed")
        self.check("er", "READER\n │0..*\n │checks\n │1\nBOOK", "failed")

    def test_pi_star_on_connector_means_zero_to_many(self):
        self.check("er", "READER\n │1\n │checks\n │*\nBOOK", "passed")
        self.check("er", "READER\n │*\n │checks\n │1\nBOOK", "failed")
        self.check("er", "READER\n │1\n │checks\n │1..*\nBOOK", "failed")

    def test_cardinality_annotation_can_leave_the_side_of_each_box(self):
        art = "│ READER │\n│        ├──(1) checks──┐\n│ BOOK   │              │\n│        ├──(0..many)───┘"
        self.check("er", art, "passed")
        incorrect = art.replace("(1)", "(0..*)").replace("(0..many)", "(1)")
        self.check("er", incorrect, "failed")

    def test_vertical_git_graph_preserves_main_and_feature_lanes(self):
        art = "●   Merge (main) ⇐ feature\n├─┐\n│ ● Work (feature)\n├─┘\n●   Base"
        self.check("git", art, "passed")
        self.check("git", art.replace("├─┘", "├ ┘"), "failed")
        self.check("git", art.replace("⇐", "⇒"), "failed")

    def test_visible_signature_is_complete_in_its_row(self):
        signature = "run(Source input, bool overwrite) ExportResult"
        screen = "│ ExportJob │\n│ -Path destination │\n│ " + signature + " │"
        self.check("class", screen, "passed")
        self.check("class", screen.replace("overwrite", "overwr�te"), "failed")
        self.check("class", screen.replace("bool overwrite", "overwrite bool"), "failed")

    def test_stream_requires_early_frame_and_final_requires_both(self):
        first = "[Sprocket]---->[Pinion]"
        second = "[Rafter]---->[Joist]"
        self.check("stream", first, "passed", "stream")
        self.check("stream", first + "\n" + second, "unverified", "stream")
        self.check("stream", first, "failed")
        self.check("stream", first + "\n" + second, "passed")
        self.check("stream", "", "unverified")

    def test_pr_mixed_connector_points_from_security_approval_to_merge(self):
        pr = "security approval ──> merge (blocked)\ndocs ──> proceeds in parallel"
        self.check("pr-question", pr, "passed")
        self.check("pr-question", pr.replace("security approval ──> merge", "merge ──> security approval"), "failed")
        self.check("pr-question", pr.replace("approval ──> merge", "approval <── merge"), "failed")
        self.check("pr-question", pr.replace("approval ──> merge", "approval    merge"), "unverified")

    def test_independent_docs_work_cannot_feed_approval(self):
        self.check("pr-question", "tests ──┐\n        ├─► security approval ──► merge\ndocs ───┘", "failed")
        self.check("pr-question", "security approval ──► merge\ndocs can proceed independently", "passed")

    def test_prose_api_signature_does_not_pass_as_an_illustration(self):
        self.check("api-question",
                   "ExportJob stores destination: Path. run(input: Source, overwrite: bool) -> ExportResult.",
                   "unverified")

    def test_agent_authored_class_box_cannot_wrap_its_lid(self):
        text = "ExportJob\n┌─────\n ───┐\n destination: Path\n run(input: Source, overwrite: bool) -> ExportResult"
        self.check("api-question", text, "failed")

    def test_unboxed_plain_text_class_with_wrapped_arguments(self):
        self.check("api-question", "ExportJob\n  destination: Path\n  run(\n    input: Source,"
                   "\n    overwrite: bool\n  ) -> ExportResult", "passed")

    def test_prompt_does_not_echo_capture_markers(self):
        for case in CASES:
            with self.subTest(case=case.id):
                self.assertNotIn("MVA_BEGIN", case.prompt)
                self.assertNotIn("MVA_END", case.prompt)

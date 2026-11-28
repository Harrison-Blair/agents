"""Inspect the assistant-only region of a terminal frame, after VT processing."""

import re
from textwrap import dedent


RIGHT = "►▶→➜⟶>"
LEFT = "◄◀←⟵<"
DOWN = "▼▽↓v"
RAW = re.compile(r"^\s*(?:`{3,}\s*mermaid\b|(?:flowchart|graph)\s+(?:LR|TD|TB|RL|BT)\b"
                 r"|(?:classDiagram|erDiagram|stateDiagram-v2|sequenceDiagram|gitGraph)\s*$)", re.M | re.I)
ART = re.compile(r"[┌╭└╰┬├│┆►◄▶◀▼→←↓●]|--?>|<--?|\+[-=]{2,}\+")
SIGNATURE = re.compile(r"run\s*\(\s*Source\s+input\s*,\s*bool\s+overwrite\s*\)\s*ExportResult")


def _directed_pair(lines, start, end):
    """LR requires one arrow toward the destination between the two labels."""
    for index, line in enumerate(lines):
        left = line.find(start)
        right = line.find(end)
        if left >= 0 and right > left and any(c in RIGHT for c in line[left + len(start):right]):
            return True
        # Codex places an LR edge beneath the boxes and points it up into the target.
        if left < 0 or right <= left or index + 2 >= len(lines):
            continue
        base = lines[index + 1]
        ports = [m.start() for m in re.finditer("┬", base)]
        if len(ports) != 2:
            continue
        out_port, in_port = ports
        if not (line.rfind("│", 0, left) < out_port < line.find("│", left)
                and line.rfind("│", 0, right) < in_port < line.find("│", right)):
            continue
        path = [row[out_port:in_port + 1] for row in lines[index + 2:]]
        if path and path[0].startswith("│") and path[0].endswith(("▲", "↑", "▴")):
            for segment in path[1:]:
                if re.fullmatch(r"└─+┘", segment):
                    return True
                if not re.fullmatch(r"│ +│", segment):
                    break
    return False


def _box_edges(lines):
    """A horizontal node lid must have a matching base and two visible sides."""
    for top, line in enumerate(lines):
        for match in re.finditer(r"[┌╭]─[─┬┴┼]*", line):
            left, right = match.span()
            if right >= len(line) or line[right] not in "┐╮":
                return "A box lid ends before its right corner."
            for row in lines[top + 1:]:
                if len(row) <= right:
                    return "A box edge is clipped or shifted."
                if row[left] in "└╰" and row[right] in "┘╯":
                    break
                if row[left] not in "│┃┆┊├┤┼" or row[right] not in "│┃┆┊├┤┼":
                    return "A box edge is clipped or shifted."
            else:
                return "The lower edge of a box is missing."


def _geometry(case_id, lines, text):
    if case_id == "flow" and not _directed_pair(lines, "Mint", "Olive"):
        return "Cannot find the right-pointing edge from Mint to Olive."
    if case_id == "sequence":
        headings = next((line for line in lines if "Finch" in line and "Wren" in line), "")
        if not headings:
            return "Sequence participant alignment is missing."
        directions = (RIGHT, LEFT) if headings.index("Finch") < headings.index("Wren") else (LEFT, RIGHT)
        for label, arrows in zip(("Query", "Receipt"), directions):
            row = next(i for i, line in enumerate(lines) if label in line)
            if not any(c in arrows for c in "".join(lines[row:row + 2])):
                return f"{label} lacks an arrow toward its intended participant."
    if case_id == "class" and not any(SIGNATURE.search(line) for line in lines):
        return "The complete typed run signature is not visible on one row."
    if case_id == "er":
        positions = [text.index(word) for word in ("READER", "BOOK")]
        # Some viewers annotate the outgoing edge beside each entity. Others
        # put both annotations between the boxes, in endpoint order.
        one = re.search(r"(?<![.\d])1(?![.\d])", text)
        many = re.search(r"0\.\.(?:\*|many|n)|^[ \t]*│[ \t]*\*[ \t]*$", text, re.I | re.M)
        if not one or not many or (one.start() < many.start()) != (positions[0] < positions[1]):
            return "The reader's one and the book's zero-to-many ends cannot be distinguished."
    if case_id == "state":
        positions = [text.index(label) for label in ("Failed", "retry", "Running", "finish", "Done")]
        if positions != sorted(positions):
            return "Transitions do not follow Failed, retry, Running, finish, Done."
        for start, end, event in (("Failed", "Running", "retry"), ("Running", "Done", "finish")):
            if any(c in RIGHT + DOWN for c in text[text.index(start):text.index(end)]):
                continue
            # Codex routes a transition out of the source's right side, down
            # to the target and left into its side on the row below its name.
            out_row = next(i for i, line in enumerate(lines) if event in line)
            in_row = next(i for i, line in enumerate(lines) if end in line) + 1
            corner = lines[out_row].find("┐")
            if (corner < 0 or in_row >= len(lines) or len(lines[in_row]) <= corner
                    or lines[in_row][corner] != "┘"
                    or not re.search(r"├[◄◀←]─+┘", lines[in_row][:corner + 1])
                    or any(len(row) <= corner or row[corner] != "│" for row in lines[out_row + 1:in_row])):
                return f"Missing arrow from {start} toward {end}."
    if case_id == "git":
        # Pi puts the latest commit first and the feature commit in a second column.
        rows = dedent("\n".join(line.rstrip() for line in lines)).strip("\n").splitlines()
        if len(rows) == 5 and "(main)" in rows[0]:
            merge, fork, work, join, base = rows
            if (re.fullmatch(r"● +Merge \(main\) ⇐ feature", merge) and fork == "├─┐"
                    and re.fullmatch(r"│ ● +Work \(feature\)", work) and join == "├─┘"
                    and re.fullmatch(r"● +Base", base)):
                return None
            return "The vertical Git diagram lacks its branch, feature commit, or merge into main."
        dots = "●•*"
        lanes = [next(line for line in lines if label in line) for label in ("main", "feature")]
        if sum(lanes[0].count(c) for c in dots) < 2 or not any(c in lanes[1] for c in dots):
            return "The main and feature branch lanes lack the expected commit/merge marks."


def _docs_feeds_gate(lines):
    """Find an explicit outgoing docs edge to the approval or merge gate."""
    for index, line in enumerate(lines):
        if re.search(r"\bdocs\b[^│\n]*[-─]+[►▶→>]+\s*(?:security|merge)\b", line, re.I):
            return True
        elbow = re.search(r"\bdocs\b\s*─+(┘)", line, re.I)
        if elbow:
            column = elbow.start(1)
            for above in reversed(lines[:index]):
                if len(above) <= column:
                    break
                tail = above[column:]
                if re.match(r"├─+[►▶→]\s*(?:security|merge)\b", tail, re.I):
                    return True
                if tail[0] != "│":
                    break
    return False


def _class_source_fits_fallback(text, width):
    # Check the field and method inside the class. Surrounding prose can also
    # mention arguments that were lost from the diagram.
    body = re.search(r"class\s+ExportJob\s*\{([^{}]+)\}", text)
    if not body:
        return False
    members = body[1]
    field = re.search(r"\b(?:Path\s+destination|destination\s*:\s*Path)\b", members)
    method = re.search(r"run\s*\(\s*(?:Source\s+input|input\s*:\s*Source)\s*,\s*"
                       r"(?:bool\s+overwrite|overwrite\s*:\s*bool)\s*\)\s*(?::|->)?\s*ExportResult\b", members)
    # Claude reserves four columns. Even a tight box needs two border cells.
    return bool(field and method and len(" ".join(method[0].split())) + 2 > width - 4)


def evaluate(case, screen, harness, stage, width=None):
    """Return (status, reason). Caller excludes prompt, markers and TUI chrome."""
    if not screen.strip():
        return "unverified", "No assistant frame between the audit markers."
    if stage == "stream" and any(label in screen for label in case.labels[2:]):
        return "unverified", "The second drawing was already visible."
    if RAW.search(screen):
        if (harness == "claude" and stage == "narrow" and width
                and case.id in {"class", "api-question"} and _class_source_fits_fallback(screen, width)
                and "\ufffd" not in screen and "\x1b" not in screen
                and not re.search(r"[┌╭└╰├]─{3,}", screen)):
            return "passed", f"Readable source fallback at {width} columns; the full class API remains visible."
        return "failed", "Mermaid source is visible in place of a drawing."
    if "\ufffd" in screen or "\x1b" in screen:
        return "failed", "A replacement glyph or unprocessed escape survived in visible text."
    labels = case.labels[:2] if stage == "stream" else case.labels
    if case.source:
        missing = [label for label in labels if label not in screen]
    else:
        missing = [label for label in labels if label.casefold() not in screen.casefold()]
    if missing:
        return "failed", "Missing visible labels: " + ", ".join(missing)
    has_geometry = ART.search(screen)
    if case.id == "pr-question":
        # A plain-text PR diagram can use a box-drawing line with an ASCII tip.
        edges = re.finditer(r"\b(security(?: approval)?|merge)\s+(─+>|<─+)\s+(security|merge)\b", screen, re.I)
        for edge in edges:
            toward_merge = edge[1].lower().startswith("security") and edge[3].lower() == "merge"
            from_merge = edge[1].lower() == "merge" and edge[3].lower() == "security"
            if toward_merge or from_merge:
                if edge[2].endswith(">") != toward_merge:
                    return "failed", "The arrow points from merge toward its prerequisite."
                has_geometry = True
    if case.id != "api-question" and not has_geometry:
        status = "failed" if case.source else "unverified"
        return status, "The answer lacks visible diagram geometry."
    lines = screen.splitlines()
    for row, following in zip(lines, lines[1:]):
        if (re.search(r"[┌╭└╰├]─{3,}\s*$", row)
                and re.match(r"^\s*─+[┐╮┘╯┤]", following)):
            return "failed", "A horizontal box border wraps onto the next terminal row."
    if case.id == "pr-question" and _docs_feeds_gate(lines):
        return "failed", "The drawing connects independent docs work to the approval or merge gate."
    if case.id == "api-question":
        # A return arrow in an inline code signature is also valid prose.
        has_table = any(line.count("|") >= 2 or line.count("│") >= 2 for line in lines)
        has_structure = re.search(r"[┌╭└╰┬├]|\+[-=]{2,}\+|[|+]`?--", screen)
        has_member_rows = (re.search(r"^\s*ExportJob\s*$", screen, re.M)
                           and any("destination" in line and "Path" in line and len(line.strip()) < 50
                                   for line in lines)
                           and re.search(r"run\(.*?\)\s*(?:->|→|:)\s*ExportResult", screen, re.S))
        if not (has_table or has_structure or has_member_rows):
            return "unverified", "API facts found; could not identify a class drawing or structured table."
    if case.source:
        border_error = _box_edges(lines)
        if border_error:
            return "failed", border_error
    if case.id == "stream":
        for left, right in zip(labels[::2], labels[1::2]):
            if not _directed_pair(lines, left, right):
                return "failed", f"The edge from {left} to {right} is not visible."
            if screen.count(left) != 1 or screen.count(right) != 1:
                return "failed", f"Duplicate drawing of {left} and {right}."
    elif case.source:
        if case.id in {"flow", "state", "class", "er", "git"} and screen.count(labels[0]) > 1:
            return "failed", f"More than one copy of {labels[0]} is visible."
        error = _geometry(case.id, lines, screen)
        if error:
            return "failed", error
    return "passed", "Expected facts and visible diagram geometry found."

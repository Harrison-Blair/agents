"""Draw one Mermaid diagram with the bundled termaid, for the mod.

Reads ``{"source": ..., "columns": ...}`` on stdin. Writes ``{"lines": ...}``, the
styled lines of the drawing (see ``termaid.render_styled``), or ``{"reason": ...}``
when the diagram cannot be drawn in that many columns.
"""
import json
import re
import sys
from pathlib import Path

if sys.version_info < (3, 9):
    sys.exit(1)

wheel = Path(__file__).resolve().parents[1] / "vendor" / "termaid-0.16.0-py3-none-any.whl"
sys.path.insert(0, str(wheel))
from termaid import _layout_width, _warnings, render_styled, type_problem
from termaid.utils import fit_to_width, max_line_width

# Space between boxes. termaid's default of 4 leaves two empty rows between the boxes of a chain.
GAP = 2
# The first `flowchart LR` or `graph LR` line. A drawing in a row is wide, and the same chart in a column often fits.
LEFT_TO_RIGHT = re.compile(r"^([ \t]*(?:flowchart|graph))[ \t]+LR\b", re.M | re.I)


def text_of(drawing):
    return "\n".join("".join(chunk["text"] for chunk in line) for line in drawing["lines"])


# The drawing at its own width, else with less spacing, else with wrapped labels, as near to `columns` as termaid gets.
def fitted(source, columns):
    def draw(**overrides):
        return render_styled(source, **{"gap": GAP, **overrides})

    def measure(**overrides):
        return _layout_width(source, **{"gap": GAP, **overrides})

    return fit_to_width(draw, draw(), columns, gap=GAP, plain=text_of, measure=measure)


def display(source, columns):
    problem = type_problem(source)
    if problem:
        return {"reason": problem}
    drawing = fitted(source, columns)
    width = max_line_width(text_of(drawing))
    if width > columns and LEFT_TO_RIGHT.search(source):
        column = fitted(LEFT_TO_RIGHT.sub(r"\1 TD", source, count=1), columns)
        if max_line_width(text_of(column)) < width:
            drawing, width = column, max_line_width(text_of(column))
    if not any(drawing["lines"]):
        # A line that the parser did not understand, else no statement at all.
        return {"reason": next(iter(_warnings(source)), "the diagram has no content")}
    if width > columns:
        return {"reason": f"the drawing needs {width} columns and {columns} are available"}
    return {"lines": drawing["lines"]}


if __name__ == "__main__":
    request = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    result = json.dumps(display(request["source"], int(request["columns"])), ensure_ascii=False)
    sys.stdout.buffer.write(result.encode("utf-8"))

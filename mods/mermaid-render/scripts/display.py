"""Draw one Mermaid diagram with the bundled termaid, for the mod.

Reads ``{"source": ..., "columns": ...}`` on stdin. Writes ``{"lines": ..., "styles": ...}``,
the styled lines of the drawing (see ``termaid.render_styled``) and the colors that the
diagram sets for their style keys, or ``{"reason": ...}`` when the diagram cannot be
drawn in that many columns.
"""
import json
import re
import sys
from pathlib import Path

if sys.version_info < (3, 9):
    sys.exit("the renderer needs Python 3.9 or later")

wheel = Path(__file__).resolve().parents[1] / "vendor" / "termaid-0.16.0-py3-none-any.whl"
sys.path.insert(0, str(wheel))
from termaid import _layout_width, _warnings, parse, render_styled, type_problem
from termaid.output.css_colors import CSS_COLORS
from termaid.output.rich import _node_props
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


HEX = re.compile(r"#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})")


# A CSS color as `#rrggbb`: hex or a CSS color name. Anything else, and a transparent hex color, is no color.
def hex_of(value):
    value = (value or "").replace("!important", "").strip().lower()
    digits = HEX.fullmatch(value)
    if digits:
        digits = digits.group(1)
        if len(digits) in (4, 8) and set(digits[len(digits) // 4 * 3:]) == {"0"}:
            return None
        return "#" + ("".join(c * 2 for c in digits[:3]) if len(digits) <= 4 else digits[:6])
    return "#" + CSS_COLORS[value] if value in CSS_COLORS else None


# What the diagram's `classDef`, `class`, `:::`, `style` and `linkStyle` lines set for a style key of its drawing, as
# termaid's own color output reads them: a box or a line takes `stroke`, its label `color`, a node box `fill`.
def style_of(graph, key):
    base, _, part = key.rpartition(":") if key.endswith(":text") else (key, "", "")
    kind, _, name = base.partition(":")
    if kind == "linkstyle":
        props = graph.link_styles.get(int(name)) or graph.link_styles.get(-1) or {}
    elif kind in ("class", "nodestyle", "subgraphstyle"):
        props = _node_props(graph, base)
    else:
        return None
    if part:
        style = {"color": hex_of(props.get("color"))}
    else:
        style = {"color": hex_of(props.get("stroke"))}
        width = (props.get("stroke-width") or "").replace("px", "").strip()
        style["bold"] = width not in ("", "0", "1")
    if kind != "subgraphstyle" and kind != "linkstyle":
        style["background"] = hex_of(props.get("fill") or props.get("background-color") or props.get("background"))
    return {name: value for name, value in style.items() if value}


def styles_of(source, lines):
    keys = {chunk["style"] for line in lines for chunk in line}
    own = sorted(key for key in keys if key.startswith(("class:", "nodestyle:", "subgraphstyle:", "linkstyle:")))
    if not own:
        return {}
    graph = parse(source)
    return {key: style for key in own if (style := style_of(graph, key))}


def display(source, columns):
    problem = type_problem(source)
    if problem:
        return {"reason": problem}
    drawing = fitted(source, columns)
    width = max_line_width(text_of(drawing))
    if width > columns and LEFT_TO_RIGHT.search(source):
        turned = LEFT_TO_RIGHT.sub(r"\1 TD", source, count=1)
        column = fitted(turned, columns)
        if max_line_width(text_of(column)) < width:
            source, drawing, width = turned, column, max_line_width(text_of(column))
    if not any(drawing["lines"]):
        # A line that the parser did not understand, else no statement at all.
        return {"reason": next(iter(_warnings(source)), "the diagram has no content")}
    if width > columns:
        return {"reason": f"the drawing needs {width} columns and {columns} are available"}
    return {"lines": drawing["lines"], "styles": styles_of(source, drawing["lines"])}


if __name__ == "__main__":
    request = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    result = json.dumps(display(request["source"], int(request["columns"])), ensure_ascii=False)
    sys.stdout.buffer.write(result.encode("utf-8"))

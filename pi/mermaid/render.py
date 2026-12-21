"""Return display Markdown for a closed Pi class or Git diagram."""
import re
import sys
from pathlib import Path

# The script of the Claude Code mod draws the diagram, so that both harnesses draw it alike.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "mods/mermaid-render/scripts"))

import display as shared
from termaid import render
from termaid.utils import display_width


def code_span(text):
    delimiter = "`" * (1 + max((len(run) for run in re.findall(r"`+", text)), default=0))
    return f"{delimiter} {text} {delimiter}"


def display(source, width):
    drawing = shared.display(source, width - 2)
    if "lines" in drawing:
        art = shared.text_of(drawing).strip("\n")
        fence = "`" * max(3, 1 + max((len(run) for run in re.findall(r"`+", art)), default=0))
        return f"{fence}text\n{art}\n{fence}"

    # Open the sides of a single class box to give long signatures the full row.
    # Keep multi-class layouts with relationship arrows in Pi's native renderer.
    rows = [line.strip() for line in render(source, gap=shared.GAP).splitlines() if line.strip()]
    if not (source.lstrip().startswith("classDiagram") and len(rows) >= 3
            and re.fullmatch("┌─+┐", rows[0]) and re.fullmatch("└─+┘", rows[-1])
            and all(re.fullmatch("│[^│]*│|├─+┤", row) for row in rows[1:-1])):
        return ""
    content = []
    for index, row in enumerate(rows[1:-1], 1):
        if row.startswith("├"):
            following = rows[index + 1][1:-1].strip()
            content.append("├ Methods" if "(" in following else "├ Fields")
            continue
        member = row[1:-1].strip()
        if member.startswith(("+", "-", "#", "~")) and display_width(member) > width:
            visibility = {"+": "public", "-": "private", "#": "protected", "~": "package"}
            content.append(code_span(visibility[member[0]]))
            member = member[1:]
        content.append(code_span(member))
    return "  \n".join(content)


if __name__ == "__main__":
    result = display(sys.stdin.buffer.read().decode("utf-8"), int(sys.argv[1]))
    sys.stdout.buffer.write(result.encode("utf-8"))

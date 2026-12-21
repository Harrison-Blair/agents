# Parity of mermaid-render in Claude Code and Pi

The mod `mods/mermaid-render` runs in Claude Code. The Pi extension `pi/mermaid-render` gives its features in Pi.
This table lists each feature with its form in Claude Code, its form in Pi, and its test.
A row with a difference gives the reason for the difference.

Rules:

1. Change the two harnesses in one pull request.
2. If a feature cannot have the same form in a harness, record the difference and its reason in this table.
3. Put the parsing and the layout that need no harness API in `mods/mermaid-render/hooks/model.ts`. This module imports nothing.

"Planned in PR n" names the pull request of the stack that adds the Pi form.

## Shared code

| Part | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Fences, parts, headings and their text, table widths or a list for each row, the colors of a diagram | `hooks/model.ts` | `pi/mermaid-render/document.ts` imports the same module by a relative path | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| Drawing of a diagram | `scripts/display.py` with the bundled termaid | The same script. The extension runs it from the clone. | `tests/test_mermaid_render.py`, `tests/test_pi_mermaid_render.ts` |

## Chat

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| A Mermaid fence of a reply | The mod draws each fence in color with `display.py`. An open fence shows one dim line. | Pi draws its own diagrams (setting `markdown.mermaid`). The extension draws a closed `classDiagram` or `gitGraph` fence that the drawer of Pi leaves as source, as text with no colors, with `pi/mermaid-render/render.py`. Pi leaves a fence as source when the diagram does not fit, when `markdown.mermaid` is `off`, and while a reply streams with the setting `final`. Difference: an extension cannot replace the drawer of Pi. USER decided to keep the chat of Pi as it is (decision Q3.8). | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| A note for the model when a fence does not draw | Yes, once for each fence in a turn | No. Difference: Pi draws the chat diagrams and shows its own notice. | `tests/mermaid-render.test.tsx` |

## Documents

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Document drawer | The component `document`: another mod gives the text and the width | `drawDocument(text, width, theme)` of `pi/mermaid-render/index.ts` gives the lines of the terminal. Planned in PR 4: `pi/sidecar` draws its documents with it. | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| Look of a heading of each level | `headingLook` of `model.ts` | The same look, in the Pi colors of the table below | The tests C22, `tests/test_pi_mermaid_render.ts` |
| Text of a heading with no inline marks | `headingTextOf` of `model.ts` | The same function. A long heading breaks at the spaces. | The tests C24, `tests/test_pi_mermaid_render.ts` |
| One empty line between the parts, none above a heading directly below text | Yes | Yes | The tests C25, `tests/test_pi_mermaid_render.ts` |
| A table that fits: the column widths, the rules and the borders | `widthsOf`, `ruleOf` and `linesOf` of `model.ts` | The same widths, rules, borders and cell lines. The Markdown of Pi draws each cell for the width of its column. Each cell ends its styles and its links. Difference: the Markdown of Pi can break a line of a cell again. It does this when a character is wider than one column, for example a Korean character. When the terminal has no links, it also does this after a link whose text it breaks. It then adds the target of the link after the text. | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| A table that cannot fit becomes one list for each row | `partsOf` of `model.ts` | The same text | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| Text parts | The Markdown of Claude Code | The Markdown of Pi | Live check |
| A Mermaid fence as a diagram in the colors of its roles and its styles | `runsOf` and `lookOf` of `model.ts` | The same runs and looks. A theme color of Claude Code becomes the Pi theme color of the table below. A color of the diagram stays the same. | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| A diagram that `display.py` cannot draw shows its fence | Yes | Yes. The drawer tries again at a new width. | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| Width of each line | The layout of Claude Code | The drawer cuts each line to the width with `visibleWidth` of Pi. When the cut of a styled line is still too wide, the line loses its styles. A diagram that Pi measures wider than the width shows its fence. Difference: termaid and Pi can measure a character differently, for example a Burmese character. Pi stops when a line is wider than the terminal. | `tests/test_pi_mermaid_render.ts` |
| Run of `display.py` | It runs in the background. Each interpreter (`python3`, then `python`) has at most 10 seconds. A draw that Claude Code abandons keeps no drawing. | It runs before the draw. All interpreters together have at most 10 seconds. A run that takes that time stops the draw, and the fence shows. The drawer keeps the last 128 drawings. Difference: Pi waits for a widget, so a run stops the screen of Pi. | `tests/mermaid-render.test.tsx`, `tests/test_pi_mermaid_render.ts` |
| A surface that is not the terminal gets the text with no change | Yes | Not applicable: Pi has only the terminal | `tests/mermaid-render.test.tsx` |
| The prop `id` starts the key of each part | Yes | Not applicable: the drawer gives lines, with no keys | `tests/mermaid-render.test.tsx` |

## Colors

The shared model gives the theme colors of Claude Code. The drawer of Pi uses these theme colors of Pi (`THEME_COLORS` of `pi/mermaid-render/document.ts`):

| Claude Code | Pi |
| --- | --- |
| `suggestion` | `accent` |
| `claude` | `syntaxString` |
| `subtle` | `dim` |
| `inactive` | `muted` |
| `remember` | `mdLink` |
| `success` | `success` |
| `warning` | `warning` |
| `merged` | `thinkingMedium` |

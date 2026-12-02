# Claude Code rendering

When Claude Code loads this skill from the `hb` plugin, use a fenced `mermaid` block for all 18 diagram types.
The Claude Code manifest for `hb` declares `mermaid-render` as a dependency. Treat that dependency as available by default.

For a standalone skill installation, use Mermaid if the viewer supports it. Otherwise use the shared skill's plain-text format.

Close each fence before continuing the explanation. The plugin uses the closing fence to draw a complete diagram.
The saved transcript keeps the Mermaid source.

When the user sees source in place of a drawing, use the plain-text format from the shared skill for the affected diagram.

## Width

Claude Code shows the Mermaid source when the drawing is wider than the pane.
The bundled renderer, termaid 0.14.1, drew these types only when the pane had this width or more:

| Diagram | Minimum pane width in columns |
| --- | --- |
| `packet` | 102 |
| `gantt` | 85 |
| `quadrantChart` | 66 |
| `treemap-beta` | 64 |

The width of the other types increases with the labels and the number of boxes.
Examples of `pie` and `kanban` with three parts needed 55 columns.
A flowchart box uses five rows. A top-down chain of five boxes used 39 rows.
When the pane width is unknown, use one of the four types in the table only when no narrower type answers the question.

# Claude Code rendering

When Claude Code loads this skill from the `hb` plugin, use a fenced `mermaid` block for all the Mermaid types of the skill.
The Claude Code manifest for `hb` declares `mermaid-render` as a dependency. Treat that dependency as available by default.

For a standalone skill installation, use Mermaid if the viewer supports it. Otherwise use the shared skill's plain-text format.

The plugin draws a fence at the top level of a reply when the fence closes. It does not draw a fence in a list item or in a quote.
The saved transcript keeps the Mermaid source.
In a flowchart, the plugin draws the colors of `classDef`, `class`, `:::`, `style`, and `linkStyle`. In the other types, it uses only the colors of the theme.

When a diagram in a reply does not draw, USER sees its source, and a note from `mermaid-render` gives the reason at your next request.
A diagram in a document of the pane of `sidecar` that does not draw also shows its source, but gives no note.
Then use the plain-text format from the shared skill for the affected diagram, or split the diagram.

## Width

The bundled renderer, termaid 0.16.0, fits a wide drawing to the pane. It reduces the space between boxes and wraps long labels.
It draws a `flowchart LR` that does not fit as `flowchart TD`.
Claude Code shows the Mermaid source when the drawing is still wider than the pane.

The examples in the renderer tests needed these widths for the drawing.
A reply needs 2 more columns. The body of the pane of `sidecar` needs 3 more columns.

| Diagram | Minimum drawing width in columns |
| --- | --- |
| `treemap-beta` | 60 |
| `classDiagram` with one signature of 46 characters | 51 |
| `block-beta`, `gantt` | 40 |
| `kanban` | 32 |
| `treeView-beta` | 30 |
| `gitGraph`, `journey` | 29 |
| `architecture-beta` | 24 |
| The other types | 19 or less |

The width of each type increases with the labels and the number of boxes.
53 diagrams from earlier sessions all drew in 76 columns.
A flowchart box uses three rows, and one row is between two boxes. A top-down chain of five boxes used 19 rows.

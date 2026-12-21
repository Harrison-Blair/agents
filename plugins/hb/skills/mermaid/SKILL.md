---
name: mermaid
description: Use when USER asks to "show me" or "sketch" something, and for any PR blocker or class API explanation, including brief answers. Draw comparisons (before and after, one option against another), plans with parts, the files that a change touches, and screen layouts. Also draw diagrams proactively for dependencies, calls, data relationships, state changes, Git history, event order, schedules, and shares of a total.
---

# Mermaid

Include the visual in the first answer. Put it beside the conclusion it explains.
For a brief answer, use a small diagram and a short caption.
Use the question to choose what to draw.

`USER` is the person who directs the session.

## Choose the form

| Question | Form | Details to show |
| --- | --- | --- |
| What blocks this PR? | `flowchart` | Mark the current blocker, parallel work, and the next decision. |
| What changes from the old version to the new one? | Two `flowchart` blocks | Draw the old version, then the new version below it. Use the same names in both. Mark the changed parts. |
| Which files does this change touch? | `treeView-beta` | Put each file under its folder. Add the change to the label, for example `"display.py (new)"`. |
| How do the options compare on several attributes? | Markdown table | Use one row for each attribute and one column for each option. |
| How does this screen look? | Sketch in a `text` fence | Draw each region with box characters. Name each region. |
| Who calls whom? | `sequenceDiagram` | Put calls and replies in order. Label each participant. |
| How do these records relate? | `erDiagram` | Name the entities and show how many records each relationship permits. |
| What does this class expose? | `classDiagram` | Show fields, their types, methods, and relationships that explain the API. |
| When can a job retry? | `stateDiagram-v2` | Label each transition with the event or condition that causes it. |
| Which branch merged? | `gitGraph` | Show the branch point, relevant commits, and merge destination. |
| In what order do events occur? | `timeline` | Put each period on its own row. Put the events of the period beside it. |
| When does each task run? | `gantt` | Give each task a start date and a duration. Put related tasks in one section. |
| Which parts make this system? | `block-beta` | Set the number of columns. Name each block. |
| Which services connect to each other? | `architecture-beta` | Name each group and each service. Draw one line for each connection. |
| What belongs to this subject? | `mindmap` | Put the subject at the root. Show a maximum of three levels. |
| Which task is in which stage? | `kanban` | Use one column for each stage. Put each task in its stage. |
| How do the items compare on two scales? | `quadrantChart` | Label the two axes and the four areas. Put each item at its position. |
| How does a value change? | `xychart-beta` | Label the two axes. Show the values as bars or as a line. |
| What share does each part have? | `pie` | Give the title and the value of each part. |
| Which parts of a hierarchy are largest? | `treemap-beta` | Give each lowest part a value. |
| How good is each step for the person? | `journey` | Give each step a score from 1 to 5. Name the person. |
| Which bits contain each field? | `packet` | Give the bit range and the name of each field. |

For a plan with parts, use a `flowchart` of the parts and their order, or a `gantt` when the parts have dates.

In a blocker diagram, draw an arrow only for a dependency. Draw independent work with no arrow to or from the blocked chain, and give it no color.
For a class diagram, use the identifiers from the code. Include each relevant method's argument names, argument types, and return type when declared.
When explaining one class's API, keep parameter and return types in the signature. Draw another class box only when its relationship is part of the question.
Distinguish implementation, inheritance, ownership, and use when the code establishes those relationships.
When USER asks for the full API, include all its declared members.

## Readable diagrams

Choose the smallest diagram that answers the question.

- For event order, use a `sequenceDiagram` or a `timeline` before a `flowchart`. They use fewer rows.
- Use a maximum of five boxes in one chain. Split a larger diagram into related views.
- Split a diagram before its lines cross.
- Use `flowchart LR` for a chain of three boxes or fewer. Use `flowchart TD` for a longer chain or for branches.
- Write each label in one to three words. Put longer explanations in the surrounding prose.
- Put each label on its edge or in its node. Do not explain a box or an arrow in a legend.
- Give each shape one meaning. Use `([text])` for a start or an end, `{text}` for a decision, `[(text)]` for stored data, and `[text]` for a step.
- Give each arrow one meaning. Use `-->` for the usual path, `==>` for the path that the answer is about, and `-.->` for a failure or an optional path.
- To compare alternatives, draw one diagram for each alternative, one below the other. Put a caption above each diagram. Use the same names in each diagram.
- Do not put alternatives in adjacent subgraphs. The result is frequently wider than the terminal.
- Put each diagram at the top level of the reply. Do not put it in a list item or a quote.

## Color

In a `flowchart`, color the elements that the answer is about. Leave the other elements in the colors of the theme.

- Use only these colors. Each one is readable on dark and on light themes.

  | Color | Hex | Use |
  | --- | --- | --- |
  | Red | `#e5534b` | A blocker, a failure, or a removed part |
  | Green | `#3f9a45` | A done step, or a new part |
  | Blue | `#4184e4` | The subject of the answer |
  | Orange | `#d97b2b` | A step that waits on a blocker |
  | Purple | `#986ee2` | The main path |

- Set only `stroke`: the border of a node or a subgraph, or the line of an edge. Do not set `color` or `fill`. A label in the theme color is readable on every theme.
- For a group of nodes, write `classDef name stroke:#e5534b` and `class A,B name`, or add `:::name` to a node.
- For one node or one subgraph, write `style A stroke:#4184e4`. Style a subgraph with `style`, not `class`. Give each subgraph its own title.
- For one edge, write `linkStyle 2 stroke:#986ee2,stroke-width:3px`. Edges count from 0 in the order of the source.
- Mark the main path with `==>`, with `linkStyle` on its edges, and with a class on its nodes. A short top-down edge draws only its arrowhead, so `==>` can look like `-->`. Also name the main path in a label or in the caption.
- An edge label keeps the color of the theme.
- Use color only together with a shape, a label, or `==>`. Codex, Pi, and some viewers do not draw color.

## Where to show a visual

- In chat: answers and explanations of any length, as the `pane` skill of `sidecar` requires.
- In the pane: a plan, a review, or a report that the `pane` skill sends to the pane. Put the diagrams in that document. The pane draws them.
- An HTML page or artifact: only when USER asks for a rich page or a page to share.

## Terminal output

Claude Code with the `hb` plugin draws all the Mermaid types above. Use fenced `mermaid` blocks there. See [Claude Code rendering](references/claude-code.md) for the width that each type needs.
For Codex and Pi, check the [terminal rendering notes](references/codex-pi.md) before choosing a fence.
Use a fenced `mermaid` block when the viewer can render the selected type.
When support is unknown or unavailable, draw the same information with aligned characters in a fenced `text` block.
Use box-drawing characters for the boxes and the lines, such as `┌─┐`, `│`, `└─┘`, `►`, and `▼`.
Keep labels and arrow directions readable in either format.
In plain text, place long signatures beneath the class name. Omit box borders if a signature would cross them.

Aim for 76 columns when the terminal width is unknown.
Split a crowded diagram into related views before abbreviating a signature or dropping relevant detail.

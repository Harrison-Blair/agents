---
name: mermaid
description: Use for any PR blocker or class API explanation, including brief answers. Show the blocker and independent work, or draw the class with its fields and full method signatures. Also draw diagrams proactively for dependencies, calls, data relationships, state changes, Git history, event order, schedules, and shares of a total.
---

# Mermaid

Include the diagram in the first answer. Put it beside the conclusion it explains.
For a brief answer, use a small diagram and a short caption.
Use the question to choose what to draw.

`USER` is the person who directs the session.

| Question | Diagram | Details to show |
| --- | --- | --- |
| What blocks this PR? | `flowchart` | Mark the current blocker, parallel work, and the next decision. |
| Who calls whom? | `sequenceDiagram` | Put calls and replies in order. Label each participant. |
| How do these records relate? | `erDiagram` | Name the entities and show how many records each relationship permits. |
| What does this class expose? | `classDiagram` | Show fields, their types, methods, and relationships that explain the API. |
| When can a job retry? | `stateDiagram-v2` | Label each transition with the event or condition that causes it. |
| Which branch merged? | `gitGraph` | Show the branch point, relevant commits, and merge destination. |
| In what order do events occur? | `timeline` | Put each period on its own row. Put the events of the period beside it. |
| When does each task run? | `gantt` | Give each task a start date and a duration. Put related tasks in one section. |
| Which parts make this screen or system? | `block-beta` | Set the number of columns. Name each block. |
| Which services connect to each other? | `architecture-beta` | Name each group and each service. Draw one line for each connection. |
| What belongs to this subject? | `mindmap` | Put the subject at the root. Show a maximum of three levels. |
| Which task is in which stage? | `kanban` | Use one column for each stage. Put each task in its stage. |
| How do the items compare on two scales? | `quadrantChart` | Label the two axes and the four areas. Put each item at its position. |
| How does a value change? | `xychart-beta` | Label the two axes. Show the values as bars or as a line. |
| What share does each part have? | `pie` | Give the title and the value of each part. |
| Which parts of a hierarchy are largest? | `treemap-beta` | Give each lowest part a value. |
| How good is each step for the person? | `journey` | Give each step a score from 1 to 5. Name the person. |
| Which bits contain each field? | `packet` | Give the bit range and the name of each field. |

In a blocker diagram, draw an arrow only for a dependency. Put independent work on a separate line.
For a class diagram, use the identifiers from the code. Include each relevant method's argument names, argument types, and return type when declared.
When explaining one class's API, keep parameter and return types in the signature. Draw another class box only when its relationship is part of the question.
Distinguish implementation, inheritance, ownership, and use when the code establishes those relationships.
When USER asks for the full API, include all its declared members.

## Readable diagrams

Choose the smallest diagram that answers the question.

- For event order, use a `sequenceDiagram` or a `timeline` before a `flowchart`. They use fewer rows.
- Use a maximum of five boxes in one chain. Split a larger diagram into related views.
- Use `flowchart LR` for a chain of three boxes or fewer. Use `flowchart TD` for a longer chain or for branches.
- Write each label in one to three words. Put longer explanations in the surrounding prose.
- Give each shape one meaning. Use `([text])` for a start or an end, `{text}` for a decision, `[(text)]` for stored data, and `[text]` for a step.
- Give each arrow one meaning. Use `-->` for the usual path, `==>` for the path that the answer is about, and `-.->` for a failure or an optional path.
- To compare alternatives, draw one diagram for each alternative. Put a caption above each diagram. Use the same names in each diagram.
- Do not put alternatives in adjacent subgraphs. The result is frequently wider than the terminal.
- Do not use color to give a meaning. Some terminal renderers do not draw color.

## Terminal output

Claude Code with the `hb` plugin supports all 18 types. Use fenced `mermaid` blocks there. See [Claude Code rendering](references/claude-code.md) for the width that each type needs.
For Codex and Pi, check the [terminal rendering notes](references/codex-pi.md) before choosing a fence.
Use a fenced `mermaid` block when the viewer can render the selected type.
When support is unknown or unavailable, draw the same information with aligned characters in a fenced `text` block.
Use box-drawing characters for the boxes and the lines, such as `┌─┐`, `│`, `└─┘`, `►`, and `▼`.
Keep labels and arrow directions readable in either format.
In plain text, place long signatures beneath the class name. Omit box borders if a signature would cross them.

Aim for 76 columns when the terminal width is unknown.
Split a crowded diagram into related views before abbreviating a signature or dropping relevant detail.

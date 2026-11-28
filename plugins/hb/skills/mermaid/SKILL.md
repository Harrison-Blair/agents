---
name: mermaid
description: Use for any PR blocker or class API explanation, including brief answers. Show the blocker and independent work, or draw the class with its fields and full method signatures. Also draw diagrams proactively for dependencies, calls, data relationships, state changes, and Git history.
---

# Mermaid

Include the diagram in the first answer. Put it beside the conclusion it explains.
For a brief answer, use a small diagram and a short caption.
Use the question to choose what to draw.

| Question | Diagram | Details to show |
| --- | --- | --- |
| What blocks this PR? | `flowchart` | Mark the current blocker, parallel work, and the next decision. |
| Who calls whom? | `sequenceDiagram` | Put calls and replies in order. Label each participant. |
| How do these records relate? | `erDiagram` | Name the entities and show how many records each relationship permits. |
| What does this class expose? | `classDiagram` | Show fields, their types, methods, and relationships that explain the API. |
| When can a job retry? | `stateDiagram-v2` | Label each transition with the event or condition that causes it. |
| Which branch merged? | `gitGraph` | Show the branch point, relevant commits, and merge destination. |

In a blocker diagram, draw an arrow only for a dependency. Put independent work on a separate line.
For a class diagram, use the identifiers from the code. Include each relevant method's argument names, argument types, and return type when declared.
When explaining one class's API, keep parameter and return types in the signature. Draw another class box only when its relationship is part of the question.
Distinguish implementation, inheritance, ownership, and use when the code establishes those relationships.
When the user asks for the full API, include all its declared members.

## Terminal output

Claude Code with the `hb` plugin supports all six types. Use fenced `mermaid` blocks there. See [Claude Code rendering](references/claude-code.md).
For Codex and Pi, check the [terminal rendering notes](references/codex-pi.md) before choosing a fence.
Use a fenced `mermaid` block when the viewer can render the selected type.
When support is unknown or unavailable, draw the same information with aligned characters in a fenced `text` block.
Keep labels and arrow directions readable in either format.
In plain text, place long signatures beneath the class name. Omit box borders if a signature would cross them.

Aim for 76 columns when the terminal width is unknown. Use top-down flow for long chains.
Split a crowded diagram into related views before abbreviating a signature or dropping relevant detail.
Use short labels for actions. Put longer explanations in the surrounding prose.

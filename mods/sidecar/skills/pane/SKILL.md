---
name: pane
description: Show documents in the pane beside the chat. Load this skill before an answer that is a document, or other text that is longer than about 15 lines. Also load it before a call of mcp__sidecar__show or mcp__sidecar__tabs.
---

# Pane

The mod `sidecar` has a pane beside the chat. The pane shows each Markdown document in a tab.

`USER` is the person who directs the session.

## When to use the pane

- Show each answer that is a document in the pane. Examples are a plan, a design, a report, a review, a comparison, a reference, and the summary of completed work.
- Also show other text that is longer than about 15 lines in the pane. This includes an explanation that USER asked for.
- Keep short answers and progress notes in chat.
- Put each question and its tradeoffs in the question dialog, or in chat when no dialog is available.
- Make the question answerable with the pane closed. Do not create a document for each group of questions.

## Documents

- Write each document as a Markdown file. You can also show a Markdown file that exists.
- In the chat, write one line that names the document. Do not repeat its content.
- Edit the same file to revise a document. The pane refreshes the visible document automatically.
- Do not call `mcp__sidecar__show` to refresh a plan after a task edit. It can interrupt reading or search.
- A Mermaid block in a document shows as a diagram.
- A plan gets the title `Plan: <plan name>`. The skill `tasks` gives the form of the section `## Tasks` of a plan.

## Tabs

- When a newer document replaces a document, close the tab of the old document.
- After the completion report of a piece of work, close the tabs of that work. Do not close the tab of the report. Do not close the tab of the plan.
- Do not close a tab that you did not open in this conversation.

## Claude Code: procedure

1. Write the document as a Markdown file. The description of `mcp__sidecar__show` gives the folder for a new document.
2. Call `mcp__sidecar__show` with the absolute `path` of the file and a short `title`.
3. In the chat, write one line that names the document.

For plan approval, leave the pane scrollable if the plan needs scrolling or its fit is unknown.
Give the approval actions in chat. Open the dialog only on request in this case.

## Claude Code: the place

A place opens a document at a section. `mcp__sidecar__show` and the action `view` of `mcp__sidecar__tabs` take a place.

- Give `heading` or `line`. Do not give the two in one call.
- `heading` is the text of a heading line in the file, with no `#` marks and no spaces at its ends. For the line `## Checks`, give `Checks`. For the line `## Checks ##`, also give `Checks`.
- A heading line starts with at most 3 spaces and 1 to 6 `#` marks. A space or the end of the line follows the marks. A line in a code block is not a heading.
- Copy the marks in the text of a heading. For the line ``## The `show` tool``, give ``The `show` tool``.
- When two headings have the same text, the first heading is the target.
- `line` is a line number of the file, from 1 to the last line. The target is the heading of the section that has the line. For a line above the first heading, the target is the top of the document.
- The target heading is the first row of the view. When the document is too short below the heading, the view is at the end of the document.
- The reply names the target heading, or the top of the document.
- When the pane is not on the screen, the reply says so. The view starts at the target when the pane shows the document.
- The tool refuses a heading that the document does not have, and a line outside the document. The error gives the headings, or the range of the lines.
- A call with no place keeps the position of USER in an open tab.
- The pane keeps the target until one of these events:
  - USER scrolls.
  - USER selects a different tab.
  - USER opens the list of closed documents.
  - A new call of `mcp__sidecar__show`, or of the action `view`, names that tab. A rename or a move of the tab keeps the target.
  - The text of the file changes.
- For the tab in view, the action `list` gives the headings on the screen, in quotes. It also says when the view cuts a section at the top or at the bottom. Give the text in the quotes to `heading`.
- When the pane did not measure the document, `list` says that the part on the screen is not known.

## Claude Code: tabs

- `mcp__sidecar__tabs` controls the tabs. Its description gives each action.
- The action `list` gives the open tabs.
- The action `close` with a `path` closes one tab. The file stays on disk.

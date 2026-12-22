---
name: pane
description: Show plans and their overviews, reviews and reports in the pane automatically, even without Interrogate or Dispatch. Load this skill for these documents or when USER requests the pane. Length alone never requires the pane. Also load it before a call to mcp__sidecar__show or mcp__sidecar__tabs (Claude Code), or to sidecar_show or sidecar_tabs (Pi).
---

# Pane

In Claude Code, the mod `sidecar` has a pane beside the chat. The pane shows each Markdown document in a tab. Pi has a pane beside the chat only in fullscreen mode from 110 columns. Else the band above the prompt shows the documents. The section "Pi" gives the rules for Pi.

This skill names the tools as Claude Code names them. In Pi, `mcp__sidecar__show` is `sidecar_show`, and `mcp__sidecar__tabs` is `sidecar_tabs`.

## Claude Code: where a document shows

- The pane shows the documents while Claude Code puts the pane in the dock beside the chat, or in the seat that `/sidecar` asked for.
- In each other state, the band above the prompt shows the documents. An example is a terminal narrower than the dock.
- When USER or `close_pane` closes the pane beside the chat, the band does not take the documents. `/sidecar`, `open_pane` or a new call of `mcp__sidecar__show` brings them back.
- In the band, the documents are tabs in the top line, before the task lists. The tab in view is bold.
- The reply of `mcp__sidecar__show` says if the pane or the band shows the document. It also says when USER cannot see the band now.
- USER scrolls the band with the mouse wheel over the band. USER can also press Ctrl+X Tab or click the band, and then use PageDown, PageUp and the arrows. The top line scrolls with the document.
- USER closes the document in view with the mark ✕ after its title. A press on a tab shows that document at the top of the band.

`USER` is the person who directs the session.

## When to use the pane

When `mcp__sidecar__show` is available, show these documents for USER automatically, even without `interrogate` or `dispatch`:

- A plan.
- An overview of plans.
- A review or report about a plan or its results.

Show other material in the pane only when USER explicitly requests it. Otherwise:

- Keep research findings, explanations and other answers in chat, regardless of length.
- Keep progress notes in chat.
- Ask questions in a permitted dialog or in chat. Explain the tradeoffs in chat before the dialog. Make each question answerable with the pane closed.

If `mcp__sidecar__show` is unavailable, give the answer in chat. Include the Markdown path of each saved document. If USER requested the pane, explain why it did not open.

## Documents

- Edit the same file to revise a document. The pane and the band refresh the visible document automatically.
- Do not call `mcp__sidecar__show` to refresh a plan after a task edit. It can interrupt reading or search.
- A Mermaid block in a document shows as a diagram.
- A plan gets the title `Plan: <plan name>`. The skill `tasks` gives the form of the section `## Tasks` of a plan.

## Tabs

- When a newer document replaces a document, close the tab of the old document.
- After the completion report, close the tabs for that work except the plan, its report and the shared overview.
- Do not close a tab that you did not open in this conversation.

## Claude Code: procedure

1. Use the existing Markdown file. For a new document, write a Markdown file in the folder from the description of `mcp__sidecar__show`.
2. Call `mcp__sidecar__show` with the absolute `path` of the file and a short `title`.
3. Name the document in one chat line. Do not copy the document into chat. If USER cannot see the document, give USER the instructions from the tool reply.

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
- In the band, the target heading is the first row of the band.
- When USER cannot see the document, the reply says so. The view starts at the target when the pane or the band shows the document.
- The tool refuses a heading that the document does not have, and a line outside the document. The error gives the headings, or the range of the lines.
- In the pane, a call with no place keeps the position of USER in an open tab. In the band, a call with no place shows the document at the top of the band.
- The pane and the band keep the target until one of these events:
  - USER scrolls.
  - USER selects a different tab. In the band, USER selects a task list and then a document.
  - USER opens the list of closed documents.
  - In the band, a tab closes. In the pane, the close of a different tab keeps the target.
  - A new call of `mcp__sidecar__show` or of the action `view`, for any tab. A call with a place keeps its own target. A rename or a move of the tab keeps the target.
  - The text of the file changes.
- For the tab in view, the action `list` gives the headings on the screen, in quotes. It also says when the view cuts a section at the top or at the bottom. Give the text in the quotes to `heading`.
- When the pane did not measure the document, `list` says that the part on the screen is not known. While the band shows the documents, `list` does not give the part on the screen.

## Claude Code: tabs

- `mcp__sidecar__tabs` controls the tabs. Its description gives each action.
- The action `list` gives the open tabs.
- The action `close` with a `path` closes one tab. The file stays on disk.

## Pi

- In fullscreen mode from 110 columns, the pane beside the chat shows the documents while it is open. `sidecar_show` and `open_pane` open it. `/sidecar` opens it and closes it. After a close by `/sidecar` or `close_pane`, the band does not take the documents: `/sidecar`, `open_pane` or a new call of `sidecar_show` brings them back. The close of the last document closes the pane. While the pane shows the documents, the band above the prompt shows only the task lists.
- Below 110 columns and in regular mode, the band above the prompt shows the documents, except after such a close. The documents are tabs in the top line, before the task lists.
- Below 110 columns and in regular mode, `/sidecar` opens the full window over the screen. It is the band at full height. Escape closes the full window.
- The "+" name before the documents in the pane and in the full window shows the list of closed documents.
- `sidecar_show` and `sidecar_tabs` take the same inputs as the tools of Claude Code. The replies are the same, except the reply of `list`, the replies of the pane actions, and the note of a closed pane in the replies of `move` and `view`.
- `open_pane` opens the pane. When the pane has no room, it opens the full window. `close_pane` closes the pane or the full window. The replies say what the pane or the full window shows.
- Put a new document in the document folder that the system prompt gives.
- A place puts the target heading at the first row of the document. The top line of the band stays above it.
- After a draw, the action `list` gives the headings on the screen and the cuts, as the pane does. A change of the document, of its place or of its text makes the measure old. Until the next draw, `list` says that the part on the screen is not known. When USER cannot see the document, `list` gives no tab in view and no headings.
- USER scrolls the document with Shift+PageUp and Shift+PageDown. In fullscreen mode, the mouse wheel over the pane or over the band also scrolls it.
- Alt+[ and Alt+] show the tab before or after the tab in view.
- In fullscreen mode, a click on ✕ closes the document in view, and a click on a tab shows that document.
- In the full window, and in the pane after a click in it, Left and Right select a tab or "+". In the pane, Escape gives the keys back to the prompt. Shift+Left and Shift+Right move the document in view. `x` closes it. `c` turns "Show completed" on or off. Up, Down, PageUp and PageDown scroll.
- In the list of closed documents, USER types to search, chooses a row with Up and Down, and opens it with Enter. In fullscreen mode, a click on a row also opens it.
- The close of the last document leaves the full window open. It shows a task list when the band has one, else "+".
- The band reads the file of each tab each second, and after each call of `write` or `edit`.
- A resume and `/tree` bring back the tabs of the active branch of the session.

---
name: pane
description: Show plans, overviews, reviews, reports, and explanations that USER needs for a decision or the work in the pane automatically. Do this even without Interrogate or Dispatch. Load this skill for these documents or when USER requests the pane. Length alone never requires the pane. Also load it before a call to mcp__sidecar__show or mcp__sidecar__tabs (Claude Code), or to sidecar_show or sidecar_tabs (Pi).
---

# Pane

In Claude Code, the mod `sidecar` has a pane beside the chat. The pane shows each Markdown document in a tab. Pi has a pane beside the chat only in fullscreen mode from 110 columns. A document shows only in the pane, or in the full window of `/sidecar`. The section "Pi" gives the rules for Pi.

This skill names the tools as Claude Code names them. In Pi, `mcp__sidecar__show` is `sidecar_show`, and `mcp__sidecar__tabs` is `sidecar_tabs`.

## Claude Code: where a document shows

- The pane shows the documents while Claude Code puts the pane in the dock beside the chat, or in the seat that `/sidecar` asked for.
- While a document is unread and not on the screen, the band above the prompt has the line "New to read" with its title. The band never shows the text of a document.
- A press on that line, or `/sidecar`, opens the document. A terminal that is narrower than the dock opens it in the full window. There, a press with a draft in the prompt opens nothing, and a notice says why.
- A press on a row of a task list that names a plan opens the plan.
- A document is unread after `mcp__sidecar__show` and after the action `view`. It is read when USER opens it. It is also read when it is on the screen and USER scrolls, presses, drags, uses a key of Sidecar, or types in the prompt.
- The reply of `mcp__sidecar__show` says what USER sees.

`USER` is the person who directs the session.

## When to use the pane

When `mcp__sidecar__show` is available, show these documents for USER automatically, even without `interrogate` or `dispatch`:

- A plan.
- An overview of plans.
- A review.
- A report.
- An explanation that USER needs as context for a decision or for the work.

Show other material in the pane only when USER explicitly requests it. Otherwise:

- Keep short answers and progress notes in chat.
- Ask questions in a permitted dialog or in chat. Explain the tradeoffs in chat before the dialog. Make each question answerable with the pane closed.

If `mcp__sidecar__show` is unavailable, give the answer in chat. Include the Markdown path of each saved document. If USER requested the pane, explain why it did not open.

## Documents

- For a small edit, change the same file. The pane refreshes the document automatically. Do not call `mcp__sidecar__show` for the edit.
- For a new round of a document, write a new file. Call `mcp__sidecar__show` with `replaces`, the path of the version before it. The new version takes that tab, and a line above the text opens the version before when its file can be read. Do not close the old tab first.
- After a new round of a plan, put the new path in the `plan:` line of the row that names the plan.
- A call of `mcp__sidecar__show` after a rewrite of the same file makes the document unread again, with no link to the old text.
- Do not call `mcp__sidecar__show` to refresh a plan after a task edit. It can interrupt reading or search.
- A Mermaid block in a document shows as a diagram.
- Give a title of at most 24 characters. A plan gets `Plan: ` before its title, which does not count, for example `Plan: Q4 Shop cart`. The skill `tasks` gives the form of the section `## Tasks` of a plan.

## Tabs

- When the row that names a plan is `[x]`, do not close the tab of the plan. The tab leaves after USER reads it and looks at a different tab. The "+" list keeps the document.
- After the completion report, close the other tabs for that work that USER read. Keep the plan, the report, the shared overview, and each unread tab. The action `list` says which tabs are unread.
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
- When USER cannot see the document, the reply says so. The view starts at the target when the pane shows the document.
- The tool refuses a heading that the document does not have, and a line outside the document. The error gives the headings, or the range of the lines.
- A call with no place keeps the position of USER in an open tab.
- The pane keeps the target until one of these events:
  - USER scrolls.
  - USER selects a different tab.
  - USER opens the "+" list.
  - The tab of the target closes.
  - A new call of `mcp__sidecar__show` or of the action `view`, for any tab. A call with a place keeps its own target. A rename or a move of the tab keeps the target.
  - The text of the file changes.
- For the tab in view, the action `list` gives the headings on the screen, in quotes. It also says when the view cuts a section at the top or at the bottom. Give the text in the quotes to `heading`.
- When the pane did not measure the document, `list` says that the part on the screen is not known.

## Claude Code: tabs

- `mcp__sidecar__tabs` controls the tabs. Its description gives each action.
- The action `list` gives the open tabs.
- The action `close` with a `path` closes one tab. The file stays on disk.

## Pi

- In fullscreen mode from 110 columns, the pane beside the chat shows the documents while it is open. `sidecar_show` and `open_pane` open it. `/sidecar` opens it and closes it. After a close by `/sidecar` or `close_pane`, the pane stays closed until `/sidecar`, a press in the band, `open_pane`, or a new call of `sidecar_show`. The close of the last document closes the pane.
- While a document is unread and not on the screen, the band above the prompt has the line "New to read". A press on that line, or `/sidecar`, opens the document.
- Below 110 columns and in regular mode, `/sidecar` opens the full window over the screen. Escape closes the full window.
- The "+" name before the documents in the pane and in the full window shows the list of the documents of the project. The open tabs come first, then the finished and closed documents.
- `sidecar_show` and `sidecar_tabs` take the same inputs as the tools of Claude Code. The replies are the same, except the replies of the pane actions. The note of a closed pane in the replies of `list`, `move`, and `view` is also different.
- `open_pane` opens the pane. When the pane has no room, it opens the full window. `close_pane` closes the pane or the full window. The replies say what the pane or the full window shows.
- Put a new document in the document folder that the system prompt gives.
- A place puts the target heading at the first row of the document. The tab row stays above it.
- After a draw, the action `list` gives the headings on the screen and the cuts, as the pane does. A change of the document, of its place or of its text makes the measure old. Until the next draw, `list` says that the part on the screen is not known. When USER cannot see the document, `list` gives no tab in view and no headings.
- In the pane, USER scrolls the document with Shift+PageUp and Shift+PageDown. In the full window, USER uses PageUp and PageDown. In fullscreen mode, the mouse wheel over the document also scrolls it.
- While the pane shows the documents, Alt+[ and Alt+] show the tab before or after the tab in view.
- In fullscreen mode, a click on ✕ closes the document in view, and a click on a tab shows that document.
- In the full window, and in the pane after a click in it, Left and Right select a tab or "+". In the pane, Escape gives the keys back to the prompt. Shift+Left and Shift+Right move the document in view. `x` closes it. `v` opens the version before the document in view. Up, Down, PageUp and PageDown scroll.
- In the "+" list, USER types to search, chooses a row with Up and Down, and opens it with Enter. In fullscreen mode, a click on a row also opens it.
- The close of the last document leaves the full window open with "+".
- Sidecar reads the file of each tab each second, and after each call of `write` or `edit`.
- A resume and `/tree` bring back the tabs of the active branch of the session.

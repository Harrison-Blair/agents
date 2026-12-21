# Parity of sidecar in Claude Code and Pi

The mod `mods/sidecar` runs in Claude Code. The Pi extension `pi/sidecar` gives the same features in Pi.
This table lists each feature with its form in Claude Code, its form in Pi, and its test.
A row with a difference gives the reason for the difference.

Rules:

1. Change the two harnesses in one pull request.
2. If a feature cannot have the same form in a harness, record the difference and its reason in this table.
3. Put the logic that needs no harness API in the shared library of `mods/sidecar/hooks`: `helpers.ts`, `replies.ts`, and `list.ts`.
4. Add a case to `mods/sidecar/tests/cases.ts` for each check and each reply of the tools.

The Pi extension does not exist yet. "Planned in PR n" names the pull request of the stack that adds the Pi form.

## Shared code

| Part | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Rules, checks, reply texts, tab state, scroll and target math, layout | `helpers.ts`, `replies.ts`, `list.ts` | Planned in PR 2: imports the same modules | The mod tests |
| Cases of the tools `show` and `tabs` | `tests/cases.test.tsx` runs `tests/cases.ts` | Planned in PR 4: the Node suite runs `tests/cases.ts` | `tests/cases.test.tsx` |
| Skills `tasks` and `pane` | `skills/tasks`, `skills/pane` | Planned in PR 2 (`tasks`) and PR 4 (`pane`): Pi loads the same files | Live check |

## Band of task lists

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Task lists of the band folder, read each second | The band above the prompt | Planned in PR 2: a widget above the prompt | `band.test.tsx` |
| Band folder | `band` in the scratchpad directory of the session | Planned in PR 2: `<Pi agent folder>/sidecar/<project key>/<session id>/band`. Difference: Pi has no scratchpad directory. | `band.test.tsx` |
| Top line: names with counts, the name in view in bold, `+n` | `topCellsOf` of `list.ts` | Planned in PR 2 | `band.test.tsx` |
| "Show completed" | A press on the control | Planned in PR 2 | `band.test.tsx` |
| `/band` hides and shows the band | Yes | Planned in PR 2 | `band.test.tsx` |
| Collapse key | Ctrl+X Ctrl+A of Claude Code | Difference: Pi has no collapse key. | None |
| Band above a question dialog | Claude Code hides the band. The mod draws a frame with one task list above the dialog. | Planned in PR 2. Difference: Pi keeps the whole band above the dialog, with fewer rows, so that each row of the dialog shows. | `band.test.tsx` |

## Documents

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Tools `show` and `tabs` | `mcp__sidecar__show`, `mcp__sidecar__tabs` | Planned in PR 4: `sidecar_show`, `sidecar_tabs`, with the same inputs, checks, and replies | `tests/cases.test.tsx`, `tool.test.tsx` |
| Where the documents show | The pane beside the chat from 110 columns in fullscreen, else the band | Planned in PR 4. Difference: Pi has no docked pane. The band shows the documents at each width. | `inband.test.tsx` |
| Document drawing: headings, tables, Mermaid diagrams | The component `document` of `mermaid-render` | Planned in PR 3 and PR 4: the document drawer of `pi/mermaid-render` | `document.test.tsx` |
| Plan table of a document whose title starts with "Plan: " | `planTableOf` of `list.ts` | Planned in PR 4 | `band.test.tsx`, `document.test.tsx` |
| Places: `heading` and `line`, the kept target | Yes | Planned in PR 4 | `place.test.tsx` |
| Live text: a read of the file each second, and after a write or an edit | Yes | Planned in PR 4 | `document.test.tsx`, `inband.test.tsx` |
| Replies say what the person sees | `replies.ts` | Planned in PR 4: the same texts | `tests/cases.test.tsx`, `tool.test.tsx` |
| Tabs come back after a resume | The kept values of the conversation | Planned in PR 4: entries of the active branch of the session | `conversation.test.tsx` |

## Scroll

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Scroll of a document in the band | Claude Code scrolls the whole band. The top line scrolls away. | Planned in PR 2 and PR 4. Difference: Pi draws the widget, so the top line stays and the document scrolls below it. | `inband.test.tsx` |
| Mouse wheel over the band | Claude Code scrolls the band | Planned in PR 2: the wheel over the band scrolls it in fullscreen mode. Difference: in regular mode, the terminal keeps the mouse, so only the keys scroll the band. | `inband.test.tsx` |
| Keys of the band | The scroll keys of Claude Code | Planned in PR 2: `shift+pageUp` and `shift+pageDown` scroll, `alt+[` and `alt+]` select a tab | None yet |
| A change of the tab goes to the top | Yes | Planned in PR 2 | `inband.test.tsx` |

## Full window

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| `/sidecar` | Opens the pane, or the full window below 110 columns | Planned in PR 5: a full-window overlay | `selector.test.tsx` |
| List of closed documents, with search | The "+" tab of the pane | Planned in PR 5 | `search.test.tsx`, `selector.test.tsx` |
| Store of the documents of a project | One list in the store of the mod | Planned in PR 5. Difference: one file for each document, so that two sessions do not write the same file. | `selector.test.tsx` |
| Move of a tab | A drag in the tab row | Planned in PR 5. Difference: keys in the full window. Pi has no drag. | `tab-row.test.tsx` |
| Keys of the pane | The focus ring of Claude Code (`focus.ts`) | Planned in PR 5: the keys of the overlay | `keys.test.tsx` |

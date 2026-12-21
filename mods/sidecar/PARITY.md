# Parity of sidecar in Claude Code and Pi

The mod `mods/sidecar` runs in Claude Code. The Pi extension `pi/sidecar` gives the same features in Pi.
This table lists each feature with its form in Claude Code, its form in Pi, and its test.
A row with a difference gives the reason for the difference.

Rules:

1. Change the two harnesses in one pull request.
2. If a feature cannot have the same form in a harness, record the difference and its reason in this table.
3. Put the logic that needs no harness API in the shared library of `mods/sidecar/hooks`: `helpers.ts`, `replies.ts`, and `list.ts`.
4. Add a case to `mods/sidecar/tests/cases.ts` for each check and each reply of the tools.

PR 2 to PR 5 of the stack add the Pi extension.

## Shared code

| Part | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Rules, checks, reply texts, tab state, scroll and target math, layout, the place procedure of `show` and `view` (`placeTargetOf`) | `helpers.ts`, `replies.ts`, `list.ts` | `pi/sidecar` imports the same modules by a relative path | The mod tests, `tests/test_pi_sidecar.ts` |
| Cases of the tools `show` and `tabs` | `tests/cases.test.tsx` runs `tests/cases.ts` | The Node suite runs each band case of `tests/cases.ts` through the steps of Pi. The steps are the preparation of the arguments, the check against the schema of the installed Pi, and the run. CI installs no Pi package, so in CI the check against the schema does not run. A case for one harness has the field `harness`. | `tests/cases.test.tsx`, `tests/test_pi_sidecar.ts` |
| Skills `tasks` and `pane` | `skills/tasks`, `skills/pane` | Pi loads the same files `skills/tasks` and `skills/pane` through `resources_discover`. The section "Pi" of each skill gives the rules for Pi. | `tests/test_pi_sidecar.ts`, live check |

## Band of task lists

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Task lists of the band folder, read each second | The band above the prompt | A widget above the prompt. It reads the band folder each second, also while `/band` hides it. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| A list file with a `plan:` line shows the task rows of that plan, and each read reads the plan again | Yes | Yes | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| Band folder | `band` in the scratchpad directory of the session | `<Pi agent folder>/sidecar/<project key>/<session id>/band`. The project key is the last name of the working directory and a hash of the whole working directory. The system prompt gives the band folder. A session with no session file (`pi --no-session`) has no band folder. Difference: Pi has no scratchpad directory. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| Top line: names with counts, the name in view in bold, `+n` | `topCellsOf` of `list.ts` | The same cells. A click on a name or on `+n` puts that list in view. The test compares the frames with the frames of the Claude Code band at 88 and 60 columns. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| "Show completed" | A press on the control | A click on the control in fullscreen mode. In the full window of `/sidecar`, the key `c` turns it on or off, also in regular mode. Difference: regular mode has no mouse. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| `/band` hides and shows the band | Yes | Yes, with the same lines. Pi shows the line as a notice. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| The list in view, the hide and "Show completed" stay over a reload | Claude Code keeps the values of the mod over a reload of the mod | Pi keeps them for the band folder over `/reload` in the same process | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| Collapse key | Ctrl+X Ctrl+A of Claude Code | Difference: Pi has no collapse key. | None |
| Band above a question dialog | Claude Code hides the band. The mod draws a frame with one task list above the dialog. | Difference: Pi keeps the whole band above the dialog. The band then takes at most a third of the terminal rows. It takes fewer rows when the dialog and the other widgets need them. In a short terminal it has no rows, and its keys go to the dialog. The dialog of `pi/ask-user-question` counts the rows of the band, so that each row of the dialog shows. | `band.test.tsx`, `tests/test_pi_sidecar.ts`, `tests/test_ask_user_question.ts`, live check |

## Documents

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Tools `show` and `tabs` | `mcp__sidecar__show`, `mcp__sidecar__tabs` | `sidecar_show`, `sidecar_tabs`, with the same inputs and checks. The checks run in `prepareArguments`, before Pi turns `"3"` into 3 for a whole number. The check of `sidecar_tabs` runs again at the run, because the person can change the tabs between the two. The tools run one at a time (`executionMode: "sequential"`). The descriptions share their text, and `PI_FACTS` of `replies.ts` gives the facts of Pi. The replies are the same, except the reply of `list` in the band and the replies of the pane actions. Each has its row. While the full window of `/sidecar` is open, the replies of `show`, `view`, `move` and `list` say what the full window shows. It can show the tab in view, a task list, the list of closed documents, or nothing for lack of room (`WindowState` of `replies.ts`). A failed write of the store fails `show` and `rename`, and the tabs do not change. | `tests/cases.test.tsx`, `tool.test.tsx`, `tests/test_pi_sidecar.ts` |
| Document folder | The folder of the project in the store of the mod | `<Pi agent folder>/sidecar/<project key>/documents`. The project key comes from the directory of the session, as for the band folder. The system prompt gives the folder. | `tests/cases.test.tsx`, `tests/test_pi_sidecar.ts` |
| `open_pane` and `close_pane` | Open and close the pane | `open_pane` opens the full window of `/sidecar`, and `close_pane` closes it. The tabs stay. The reply of `close_pane` gives the state of the band: hidden, a task list in view, or no screen. With no screen, `open_pane` says that no person sees the session. Difference: Pi has no pane. | `tests/cases.test.tsx`, `tests/test_pi_sidecar.ts` |
| Where the documents show | The pane beside the chat while the pane has a seat. Claude Code gives the pane a seat in the dock of a fullscreen terminal from 110 columns, for a pane that the person opened. A pane that nobody asked for can wait also at 120 columns. While the pane has no seat, the band shows the documents. Examples: the person closed the pane, or the pane waits for room. A third example: Claude Code moved the pane above the prompt of a narrow fullscreen terminal, and the mod did not seat it again yet. On the main screen, `/sidecar` seats the pane above the prompt. That pane has a seat and shows the documents, and the band shows only the task lists. | Difference: Pi has no docked pane. The band shows the documents at each width, also with no session file. While the full window of `/sidecar` is open, the full window shows them. | `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Documents and task lists are tabs of one top line. The document in view has a close mark. | Yes | Yes, with the cells of `topCellsOf`. A press on a task list covers the document. A click on ✕ or on a tab works in fullscreen mode. In regular mode, `alt+[` and `alt+]` select a tab. | `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Document drawing: headings, tables, Mermaid diagrams | The component `document` of `mermaid-render` | `drawDocument` of `pi/mermaid-render`. `mods/mermaid-render/PARITY.md` compares the two drawers. | `document.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Plan table of a document whose title starts with "Plan: " | `planTableOf` of `list.ts` | The same table, from `documentParts` and `planTableOf` | `band.test.tsx`, `document.test.tsx`, `tests/test_pi_sidecar.ts` |
| Places: `heading` and `line`, the kept target | Yes | Yes, with `targetAfter` of `helpers.ts`. The target heading is the first row below the top line. | `place.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Live text: a read of the file each second, and after a write or an edit | Yes | Yes: each second, and after each result of the tools `write` and `edit` | `document.test.tsx`, `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Replies say what the person sees | `replies.ts` | The same texts, except the reply of `list` in the band | `tests/cases.test.tsx`, `tool.test.tsx`, `tests/test_pi_sidecar.ts` |
| The reply of `list` in the band | The band does not say which part of the document is on the screen. Claude Code scrolls the band, and the mod does not measure the view. | Difference: Pi draws the band and measures the view. So after a draw, `list` gives the headings on the screen and the cuts, as the pane does. A change of the document, of its place or of its text makes the measure old. Until the next draw, the reply says that the part on the screen is not known. When the person cannot see the document, the reply gives no tab in view and no headings. | `tests/cases.test.tsx`, `tests/test_pi_sidecar.ts` |
| Tabs come back after a resume | The kept values of the conversation | Entries of the active branch of the session. `/tree` brings back the tabs of the new branch. | `conversation.test.tsx`, `tests/test_pi_sidecar.ts`, live check |

## Scroll

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Scroll of a long task list | The band shows the part around the task in focus, with the lines `↑ n more` and `↓ n more`. | The same part. Difference: Pi draws the band and gets the wheel, so the wheel and the keys move that part (`partFrom` of `list.ts`). | `tests/test_pi_sidecar.ts` |
| Scroll of a document in the band | Claude Code scrolls the whole band. The top line scrolls away. | Difference: Pi draws the widget, so the top line stays and the document scrolls below it. | `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Mouse wheel over the band | Claude Code scrolls the band | The wheel over the band scrolls it in fullscreen mode, also during a question dialog. The transcript stays. Difference: in regular mode, the terminal keeps the mouse, so only the keys scroll the band. | `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Keys of the band | The scroll keys of Claude Code | `shift+pageUp` and `shift+pageDown` scroll one page, `alt+[` and `alt+]` select a tab. The keys work at the prompt and during a question dialog. | `tests/test_pi_sidecar.ts`, live check |
| A change of the tab goes to the top | Yes | Yes. A task list shows the part around the task in focus again. | `inband.test.tsx`, `tests/test_pi_sidecar.ts` |

## Full window

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| `/sidecar` | Opens the pane in the dock of a fullscreen terminal from 110 columns. Below 110 columns, or on the main screen, it asks for the full placement. | Opens the full window over the screen, at each width and in the two modes. It is the band at full height, with a line of the keys at the bottom. Escape closes it. While it is open, the band above the prompt draws nothing. The close of the last document leaves the full window open. It shows a task list when the band has one, else "+". Difference: Pi has no docked pane. Claude Code closes the pane at the close of its last tab. The full window stays, because it also shows the task lists and the list of closed documents, and Escape closes it. | `selector.test.tsx`, `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Tab row | A row of boxed tabs, with a "+" tab and a slide bar (`tabs.tsx`) | The one-line top line of the band, with a "+" name before the documents. Difference: the tabs of the full window look like the band, not like the tab row of the pane. The full window uses the shared top line of the band (`topCellsOf`). `tabs.tsx` is a surface module of Claude Code. Claude Code does not change. | `tab-row.test.tsx`, `tests/test_pi_sidecar.ts` |
| List of closed documents, with search | The "+" tab of the pane. When the list opens, a row whose file is not there leaves the list and the store. The error of `$.fs.read` ends with the code of the system: `ENOENT` or `ENOTDIR` is a missing file. Each other error keeps the row, as in Pi. | The "+" name of the full window. The rows, the search, the empty texts and the 3 lines of each row are the same: `closedOf`, `closedRowsOf`, `LABELS`, `ROW_LINES`. Type to search. Up and Down choose a row, and Enter opens it. A change of the search text chooses the first row. Each visit to "+" starts at the top with no search text, and ends the kept target. A row whose file is gone opens no tab. It leaves the list and the store, and a notice gives its title. When the list opens, only a missing file (`ENOENT` or `ENOTDIR`) removes a row. Each other error of the system keeps the row, as in Claude Code. In fullscreen mode, the wheel scrolls the list and a click on a row opens it. A control character of a path shows as its escape, in the two harnesses (`shownCell`). | `search.test.tsx`, `selector.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Store of the documents of a project | One list in the store of the mod | `<Pi agent folder>/sidecar/<project key>/store`, beside the document folder. Each show and each open from the list writes the entry of the document: its path, title and time of the show. `rename` changes the title. A write goes to a temporary file in the same folder, and a rename puts the complete record in place. The store reads at most 16 files at the same time. A failed write changes no tab and shows the error. Difference: one JSON file for each document, so two sessions that show different documents write different files. | `selector.test.tsx`, `tests/test_pi_sidecar.ts` (two processes), live check |
| Move of a tab | A drag in the tab row | Shift+Left and Shift+Right in the full window move the document in view one position. Difference: Pi has no drag. | `tab-row.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
| Keys of the pane | The focus ring of Claude Code (`focus.ts`) | The keys of the full window, in regular and fullscreen mode. Left and Right select a name of the top line, also "+". Up, Down, PageUp and PageDown scroll. `x` closes the document in view. `c` turns "Show completed" on or off. Escape closes the full window. In the list of closed documents, a typed character goes to the search, and Backspace deletes one. The printable keys of the keyboard protocol of the terminal also work. Difference: Pi has no focus ring. In fullscreen mode, the wheel, a click on the top line and a click on a row of the list also work. | `keys.test.tsx`, `tests/test_pi_sidecar.ts`, live check |

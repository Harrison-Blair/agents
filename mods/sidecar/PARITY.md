# Parity of sidecar in Claude Code and Pi

The mod `mods/sidecar` runs in Claude Code. The Pi extension `pi/sidecar` gives the same features in Pi.
This table lists each feature with its form in Claude Code, its form in Pi, and its test.
A row with a difference gives the reason for the difference.

Rules:

1. Change the two harnesses in one pull request.
2. If a feature cannot have the same form in a harness, record the difference and its reason in this table.
3. Put the logic that needs no harness API in the shared library of `mods/sidecar/hooks`: `helpers.ts`, `replies.ts`, and `list.ts`.
4. Add a case to `mods/sidecar/tests/cases.ts` for each check and each reply of the tools.

PR 2 of the stack adds the Pi extension. "Planned in PR n" names the pull request of the stack that adds the Pi form.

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
| "Show completed" | A press on the control | A click on the control in fullscreen mode. Difference: regular mode has no mouse. Planned in PR 5: a key in the window of `/sidecar`. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| `/band` hides and shows the band | Yes | Yes, with the same lines. Pi shows the line as a notice. | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| The list in view, the hide and "Show completed" stay over a reload | Claude Code keeps the values of the mod over a reload of the mod | Pi keeps them for the band folder over `/reload` in the same process | `band.test.tsx`, `tests/test_pi_sidecar.ts` |
| Collapse key | Ctrl+X Ctrl+A of Claude Code | Difference: Pi has no collapse key. | None |
| Band above a question dialog | Claude Code hides the band. The mod draws a frame with one task list above the dialog. | Difference: Pi keeps the whole band above the dialog. The band then takes at most a third of the terminal rows. It takes fewer rows when the dialog and the other widgets need them. In a short terminal it has no rows, and its keys go to the dialog. The dialog of `pi/ask-user-question` counts the rows of the band, so that each row of the dialog shows. | `band.test.tsx`, `tests/test_pi_sidecar.ts`, `tests/test_ask_user_question.ts`, live check |

## Documents

| Feature | Claude Code | Pi | Test |
| --- | --- | --- | --- |
| Tools `show` and `tabs` | `mcp__sidecar__show`, `mcp__sidecar__tabs` | `sidecar_show`, `sidecar_tabs`, with the same inputs and checks. The checks run in `prepareArguments`, before Pi turns `"3"` into 3 for a whole number. The check of `sidecar_tabs` runs again at the run, because the person can change the tabs between the two. The tools run one at a time (`executionMode: "sequential"`). The descriptions share their text, and `PI_FACTS` of `replies.ts` gives the facts of Pi. The replies are the same, except the reply of `list` in the band (see that row) and of `open_pane` and `close_pane` (see that row). | `tests/cases.test.tsx`, `tool.test.tsx`, `tests/test_pi_sidecar.ts` |
| Document folder | The folder of the project in the store of the mod | `<Pi agent folder>/sidecar/<project key>/documents`. The project key comes from the directory of the session, as for the band folder. The system prompt gives the folder. | `tests/cases.test.tsx`, `tests/test_pi_sidecar.ts` |
| `open_pane` and `close_pane` | Open and close the pane | Difference: Pi has no pane. The reply says that the band shows the documents. The tabs stay. | `tests/cases.test.tsx`, `tests/test_pi_sidecar.ts` |
| Where the documents show | The pane beside the chat while the pane has a seat. Claude Code gives the pane a seat in the dock of a fullscreen terminal from 110 columns, for a pane that the person opened. A pane that nobody asked for can wait also at 120 columns. While the pane has no seat, the band shows the documents. Examples: the person closed the pane, or the pane waits for room. A third example: Claude Code moved the pane above the prompt of a narrow fullscreen terminal, and the mod did not seat it again yet. On the main screen, `/sidecar` seats the pane above the prompt. That pane has a seat and shows the documents, and the band shows only the task lists. | Difference: Pi has no docked pane. The band shows the documents at each width, also with no session file. | `inband.test.tsx`, `tests/test_pi_sidecar.ts`, live check |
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
| `/sidecar` | Opens the pane in the dock of a fullscreen terminal from 110 columns. Below 110 columns, or on the main screen, it asks for the full placement. | Planned in PR 5: a full-window overlay | `selector.test.tsx`, `inband.test.tsx` |
| List of closed documents, with search | The "+" tab of the pane | Planned in PR 5 | `search.test.tsx`, `selector.test.tsx` |
| Store of the documents of a project | One list in the store of the mod | Planned in PR 5. Difference: one file for each document, so that two sessions do not write the same file. | `selector.test.tsx` |
| Move of a tab | A drag in the tab row | Planned in PR 5. Difference: keys in the full window. Pi has no drag. | `tab-row.test.tsx` |
| Keys of the pane | The focus ring of Claude Code (`focus.ts`) | Planned in PR 5: the keys of the overlay | `keys.test.tsx` |

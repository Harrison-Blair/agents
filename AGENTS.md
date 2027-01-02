# Repository Guidelines

These instructions apply only to work in this repository.

## Project Structure

This repository distributes agent configuration across machines and harnesses.
`global/AGENTS.md` contains global instructions. The root `AGENTS.md` contains project instructions.
Never distribute the root file as global instructions.

- `scripts/setup.sh` installs, synchronizes, and removes managed configuration.
  It installs the plugin `hb` for Claude Code from the clone.
- `plugins/hb/` is the plugin `hb`. This folder is the plugin root.
  `plugins/hb/plugin.json` and `plugins/hb/.claude-plugin/plugin.json` are the manifests of the plugin.
- Do not put a second plugin in `plugins/hb/`.
  claude.ai skips a plugin when its folder contains the manifest of a second plugin.
- `.claude-plugin/marketplace.json` is the Claude Code catalog.
  `.agents/plugins/marketplace.json` is the Codex catalog. The catalog name is `harrison-blair`.
- `plugins/hb/skills/<name>/SKILL.md` defines each portable skill.
- `plugins/hb/themes/` contains the Claude Code color themes of the plugin.
- `hooks/` contains session-start templates for Claude Code, Codex, and Cursor.
- `pi/` contains Pi extensions.
- `mods/<name>/` contains each Claude Code mod and its tests.
  Each mod is a plugin in the Claude Code catalog.
- `mods/<name>/scripts/` contains the scripts that a mod runs.
  Do not name this directory `bin`, because Claude Code puts a plugin `bin/` directory on the `PATH`.
- `statusline/` contains the Python renderer and shared configuration.
- `tests/` contains Python regression tests and Node tests for Pi extensions.

## Development Commands

Use Python 3.11 or later for the statusline. Use Node.js 22.18 or later for the Pi extension tests.
Use Claude Code 2.1.337 for the mod checks. CI uses the same version.
Install the pinned check dependencies:

```sh
python3 -m pip install -r requirements-ci.txt
```

Run these checks before committing relevant changes:

```sh
python3 -B -m unittest discover -s tests -v
node --test tests/test_ask_user_question.ts tests/test_pi_statusline.ts tests/test_pi_mermaid_render.ts tests/test_pi_autopull.ts tests/test_pi_quiet.ts tests/test_pi_sidecar.ts tests/test_sidecar_rules.ts
python3 -B scripts/validate_repo.py
bash -n scripts/setup.sh
sh -n scripts/setup.sh
shellcheck scripts/setup.sh
claude plugin validate .
claude plugin validate plugins/hb
claude plugin validate mods/mermaid-render
claude plugin test mods/mermaid-render
claude plugin validate mods/quiet
claude plugin test mods/quiet
claude plugin validate mods/sidecar
claude plugin test mods/sidecar
git diff --check
```

The tests check behavior. The repository checker checks skills, metadata, and local Markdown links.
It also checks the plugin manifests, the catalogs, and the reserved names of the plugin root.
`claude plugin validate .` checks the catalog. It passes with one accepted warning for each plugin: no `version`.
`claude plugin validate plugins/hb` checks the plugin `hb`.
It passes with two accepted warnings: no `version` and no icon.
Do not use `--strict` with these commands.
There is no separate build command.

A change to a list or to the procedure of `deslop-writing` or `deslop-visual` also needs a sample run.
Start a new agent that loads only the changed skill. It runs the skill on each sample in the `examples/` folder of the skill.
Compare each result with the expected file of the sample.
A sign gets a row in a list of these skills only with 3 or more independent sources or with a study.
A study is a paper or a benchmark that describes its sample and measures the sign.
Two documents of one author or of one organization are one source.
A source is independent, unless it says that it takes its list from the other source.

## Plugin Manifests and Catalogs

`scripts/validate_repo.py` checks these rules. `tests/test_validate_repo.py` tests them.

- Change the two manifests together.
  Each key of `plugins/hb/plugin.json`, other than `$schema`, must be in `plugins/hb/.claude-plugin/plugin.json` with an equal value.
- Only the key `dependencies` can be in the Claude Code manifest alone.
- Do not add a `version` key to a manifest, to an entry of the Claude Code catalog, or to the manifest of such an entry.
  Each pushed commit is a release. A `version` stops updates until it changes.
- Each entry of the Claude Code catalog needs a `source` that starts with `./` and is a directory.
  That directory must contain `.claude-plugin/plugin.json` with the same `name`.
  It must not contain a second `.claude-plugin/plugin.json` below it.
- Each name in `dependencies` of a manifest must be an entry name of the Claude Code catalog.
- The Codex catalog must have the same catalog `name` as the Claude Code catalog.
  It can contain only entry names that the Claude Code catalog has.
- A local Markdown link in a file of `plugins/hb/` must have its target in `plugins/hb/`.
  A harness can install that folder without the other files of the repository.

The harnesses load some names from the plugin root with no manifest entry. These are the reserved names:
`agents`, `commands`, `bin`, `output-styles`, `themes`, `workflows`, `monitors`, `.mcp.json`, `mcp.json`,
`.lsp.json`, `.app.json`, `package.json`, and `hooks/hooks.json`.
The repository checker fails when a reserved name is at the top level of `plugins/hb/`.
The repository checker permits a reserved name below `plugins/hb/skills/`.
It does not check the reserved names at the repository root.
To ship a reserved name on purpose, add it to `APPROVED_ROOT_NAMES` in `scripts/validate_repo.py`.
`themes` is the only approved name. The repository checker permits the `hooks/` directory itself.

## Style and Skills

Use four spaces for Python indentation. Use two spaces for shell and TypeScript indentation.
Use `snake_case` for Python functions. Name test files `test_*.py` or `test_*.ts`.
Keep portable skill instructions independent of a harness. Put harness-specific notes in provider references.
Use the `asd-ste100` skill when changing this guide.

## Testing and Sync Safeguards

Test setup behavior with temporary fixtures. Keep tests separate from installed harness configuration.
Use a stub `claude` command in each test of `scripts/setup.sh`.
A test must not run the real `claude` command against the installed configuration.
The CI job `mods` runs `scripts/setup.sh` with the real `claude` command in a temporary home directory.
The `mermaid-render` plugin bundles its renderer. Keep renderer downloads out of setup.
`mods/mermaid-render/hooks/model.ts` holds the parsing and the layout of `mermaid-render`: the fences, the parts, the headings, the table widths, and the colors of a diagram.
This module imports nothing. `register.tsx` keeps the glue to Claude Code.
The Pi extension `pi/mermaid-render` gives the features of `mermaid-render` in Pi. `mods/mermaid-render/PARITY.md` lists each feature in the two harnesses, with its test.
`pi/mermaid-render/document.ts` draws a document for a width with `model.ts`. It imports no Pi package.
`pi/mermaid-render/index.ts` gives it the measure, the Markdown, and the colors of Pi (`drawDocument`).
In the chat, Pi draws its own diagrams. `pi/mermaid-render/render.py` draws a closed `classDiagram` or `gitGraph` fence that Pi leaves as source.
`tests/test_pi_mermaid_render.ts` tests the extension.
Change the two harnesses in one pull request, or record the difference and its reason in `mods/mermaid-render/PARITY.md`.
The `sidecar` plugin draws each document with the component `document` of `mermaid-render`.
The component `document` also gives each heading level its style.
The prop `id` of the component `document` starts the key of each part. Give each document in one pane its own `id`.
Do not add a Mermaid renderer to `sidecar`.
The document pane of `sidecar` is in these modules of `mods/sidecar/hooks/`:

- `register.tsx`: the handlers. `hooks/hooks.json` names only this module.
- `helpers.ts`: pure functions, also the heading rule of a place and the split of a document at its headings.
  It also holds the tab state and the scroll and target math. Each tab-state function takes the state and gives the state after one change.
  It also holds the changes of the kept target of a place (`targetAfter`) and the rows of the "+" list.
  It also holds the changes of the marks of a tab: unread, finished, and the versions before a document.
  It also holds the place procedure of the tools `show` and `view` (`placeTargetOf`) and the fence rule of a code block (`codeLinesOf`).
  It also holds the width from which a fullscreen terminal docks the pane beside the chat (`DOCK_COLUMNS`, `hasDockRoom`).
  This module imports nothing.
- `replies.ts`: the tool contract. It holds the descriptions and the schemas of the tools, the check of each input, and the text of each reply and notice.
  The descriptions share their text. The facts of each harness in them are in `CLAUDE_TOOL_FACTS` and `PI_TOOL_FACTS`.
  This module imports only `helpers.ts`.
- `state.ts`: the atoms, one read function and one write function for each atom, and the state of the drawing and of the keys.
  It also holds the search text of the selector, the rows of each part of a document, and the kept target of a place.
  It also holds what a press in the band needs (`band`) and the layout of the terminal (`screen`).
- `store.ts`: the list of the documents of the project in the store of the mod.
- `actions.ts`: the tab actions, and the move of the view to the kept target.
  It also holds the read mark of the document in view and the open of a press in the band.
  It also holds the close of the pane beside the chat (`dismiss`).
  It also holds the work after a press in the band that opens nothing (`leaveBand`).
- `focus.ts`: the keyboard focus of the pane.
- `tool.ts`: the tools `show` and `tabs`: the glue between Claude Code and `replies.ts`, the check of a place, and the headings on the screen.
- `pane.tsx`: the drawing of the pane, the plan table, one ruler for each heading section, and the posts of its `Client` elements.
- `table.tsx`: the row of the plan table: the mark, the task, the status, the agent, the model, and the harness.
  It imports only types from `claude-code`. It also imports `./list`. `pane.tsx` draws its rows with it.
- `bar.tsx`, `icon.tsx`, `keys.tsx`, `pick.tsx`, `ruler.tsx`, and `tabs.tsx`: the surface modules. A surface module imports only types from `claude-code`.
  After `/reload-plugins`, Claude Code first draws a new surface module with the props of the old drawing. If the module throws, it does not draw again until the pane closes.
  When you change the props of a surface module, let the module draw nothing for the old props. Add a test with the old props.

A module imports only the modules that are before it in this sequence:
`helpers.ts`, `list.ts`, `replies.ts`, `state.ts`, `store.ts`, `actions.ts`, `focus.ts`, `tool.ts` or `pane.tsx`, `register.tsx`.
`tool.ts` and `pane.tsx` do not import each other. `pane.tsx` also imports `./table`.
Claude Code reads and writes an atom only in the file that declares the atom. Declare each atom of the document pane in `state.ts`.
`helpers.ts`, `replies.ts`, and `list.ts` are the shared library of `sidecar`.
Put each rule, check, reply text, tab-state change, scroll or target math, and layout that needs no harness API in the library.
A module of the library imports only the library modules before it in that sequence. It imports no harness package, so Node imports it without Claude Code.
An import between two modules of the library gives the file name with `.ts`, because Node needs the extension.
The other modules keep only the glue to Claude Code.
The shared cases of the tools `show` and `tabs` are in `mods/sidecar/tests/cases.ts`. This module imports nothing.
`mods/sidecar/tests/cases.test.tsx` runs them in `claude plugin test`. Change a check or a reply text and its cases together.
`cases.ts` also holds the example list of the band and its drawing at 107 and 60 columns (`BAND_EXAMPLE`).
The tests of the two harnesses compare their band with that drawing.
The Pi extension `pi/sidecar` gives the features of `sidecar` in Pi. `mods/sidecar/PARITY.md` lists each feature in the two harnesses, with its test.
`pi/sidecar/band.ts` holds the band of task lists and the window of the documents in Pi. It imports the library of `sidecar` by a relative path. It imports no Pi package, because CI installs no Pi package.
The band draws on two surfaces: the band above the prompt, and the window. The window is the full window of `/sidecar` or the pane beside the chat. Each surface has its own press targets, because the band and the pane draw in one frame.
`pi/sidecar/documents.ts` holds the documents of the window in Pi: the tabs, the kept target, the scroll, and the lines of the document in view. It imports the library of `sidecar` by a relative path. It imports no Pi package.
`pi/sidecar/picker.ts` holds the "+" list of the pane and of the full window in Pi: the search text, the chosen row, and the lines. It imports the library of `sidecar` by a relative path. It imports no Pi package.
`pi/sidecar/store.ts` holds the documents of a project for that list: one JSON file for each document. It imports no Pi package.
It also holds the choice of "Show completed" in one file for all sessions and projects.
`pi/sidecar/index.ts` connects `band.ts` to Pi. It gives Pi the tools `sidecar_show` and `sidecar_tabs`, the command `/sidecar`, and the skills `tasks` and `pane` from `mods/sidecar/skills`. `tests/test_pi_sidecar.ts` tests the extension.
`pi/sidecar/index.ts` also holds the pane beside the chat in Pi fullscreen mode from 110 columns. It puts the transcript and the pane side by side in the layout tree of Pi with `setLayoutRoot`. At the close of the pane and at the end of the session, it puts back the tree of Pi.
Only `rootOf` reads the private field `layoutRoot` of the screen of Pi. A test with the installed Pi checks that field and the shape of the tree.
Change the two harnesses in one pull request.
If a feature cannot have the same form in a harness, record the difference and its reason in `mods/sidecar/PARITY.md`.
The band part of `sidecar` is in `mods/sidecar/hooks/band.tsx` and `mods/sidecar/hooks/list.ts`.
`list.ts` contains the task-line rules of the band, also `[!]`, and the count of the tasks of a plan.
It also contains the `plan:` line of a list file, the `## Tasks` section of a plan, and the column widths of the plan table.
An indented `plan:` line belongs to the row above it. While that row is in progress or needs the person, the band shows the tasks of its plan below it.
A row with more than one agent has one line for each agent while the agents show. The added lines are not tasks.
It also contains the mark, the status text, and the style of each row state.
`readBand` keeps the sequence of the list file and of the plan. Do not sort the rows by state.
A done row with no open row below it shows only after a press on "Show completed".
Each row of the band is one line at each width. `bandLinesOf` cuts the name and leaves out the model, then the status, then the agent.
A row has the arrow only while a press on it opens its plan.
The icon of a row in progress moves. The icon of a row that needs the person flashes. Each other icon of the band stands still.
`list.ts` contains the frames of these icons and their times (`framesOf`). The clock alone gives the frame.
The timer of an icon ends at the next frame of the clock, so all icons are in step.
`WORK_ICON` of `list.ts` is a copy of `SPINNER` of `mods/quiet/hooks/rules.ts`, because Claude Code installs the two mods apart.
Change the two together. `tests/test_sidecar_rules.ts` compares them.
The box above a question dialog and the plan table draw no moving icon.
In Claude Code, `band.tsx` draws each moving icon as a `Client` with the module `icon.tsx`, below the button of the row.
A `Button` refuses a `Client` inside it. So the button has a gap that shows the icon, and it takes each press on the icon.
With reduced motion, `icon.tsx` runs no timer.
In the terminal and the desktop app, each row that a press opens has the same form of button: a `Button` that holds a `Box`.
In VS Code and the mobile app, the button of such a row is plain text with no `Box`.
Under the pointer and with the keyboard focus, the terminal draws a bar before such a button. It draws no reverse video.
"Show completed" and "New to read" are buttons with no `Box`, so they turn to reverse video.
Do not open a document from a post of a `Client` in the band. Claude Code does not count a post as a press, and then refuses the full window.
In Pi, each draw of the band starts one timer for the next frame. A draw with no moving icon on the screen starts no timer.
Pi can have no room for some rows of the band when the prompt is long. In regular mode, these rows go above the screen into the scrollback.
When a row above the screen changes, Pi clears the scrollback and writes the whole transcript again. So the icon of a hidden row stands still in each draw.
After each draw with a moving icon, `nextFrame` of `pi/sidecar/band.ts` finds the place of the band in the last paint of Pi.
A dialog or a selection of text can change a part of a row. So the place is where the most complete rows and icons of the band are.
An icon shows when its sign, with its color, is in its row at that place. Without the colors, pasted text can look like a row of the band.
`list.ts` also contains the color of each model family (`FAMILIES`). Do not write these colors in a different module.
It also contains these layouts, as cells with style names: the band (`bandLinesOf`), the line "New to read", the tab row, and the plan table.
It also contains the decisions of the band: the hide and the answer of /band.
It also contains the parts of a document (`documentParts`): the sections, and the plan table of a plan.
It also contains the lines and the description of the command /band.
The band, the plan table of the pane, and the count of the tool `show` use the one task-line rule of `list.ts`.
They also use the one section rule of `list.ts`.
`list.ts` imports only `helpers.ts`. `band.tsx` imports only `claude-code` and `./list`.
Only `register.tsx` imports `band.tsx`.
`register.tsx` gives the unread document and the open of a press to the band draw of `band.tsx`.
So `band.tsx` imports no module of the document pane.
The module of the show handler imports the count of the tasks of a plan from `./list`.
The band part of `sidecar` reads the list files and the plans that they name. It does not write or delete a file.
It starts no process. The store of the mod keeps the choice of "Show completed" under one key for all sessions and projects.
The band shows no text of a document. While an unread document is not on the screen, its last line is "New to read".
`band.tsx` draws each row that shows, and Claude Code scrolls the band. When the line "New to read" comes, `band.tsx` moves the band to its end with `$.ui.scroll`.
In Pi, the band shows a part of long lists, and `pi/sidecar/band.ts` moves that part.
The skill `tasks` of `sidecar` is in `mods/sidecar/skills/tasks/SKILL.md`. It gives the agent the rules of the band.
The skill has the name `tasks`, not `band`. Claude Code refuses a command of a mod that has the name of a skill of the same mod. The test kit does not show that refusal.
The skill `pane` of `sidecar` is in `mods/sidecar/skills/pane/SKILL.md`. It gives the agent the rules of the pane.
Change the form of a list file or of a plan row in the skill and in `list.ts` together.
Do not add a `prompt.compose` hook to `sidecar`. Managed settings can make Claude Code skip that hook of a plugin.
The `quiet` plugin and the Pi extension `pi/quiet` use the rules in `mods/quiet/hooks/rules.ts`. This module imports nothing.
`pi/quiet/logic.ts` imports the rules by a relative path. It imports no Pi package, because CI installs no Pi package.
`pi/quiet/index.ts` connects `logic.ts` to Pi.
The shared cases are in `mods/quiet/tests/cases.ts`. `claude plugin test` and `tests/test_pi_quiet.ts` run them.
Change a rule and its cases together.
The `quiet` plugin changes only the drawing. Do not add a `tool.call` or `tool.run` hook to `quiet`.
Such a hook stops the move of a `WebFetch` or `WebSearch` call to the background. It also stops the live output of a tool.
Change the colors in `plugins/hb/themes/urple.json` only together with the tests in `tests/test_theme.py`.
Those tests keep the contrast limits and the color distances of the theme.
Preserve local skills, unrelated configuration, and other live clones' installations.
Keep setup, sync, and uninstall behavior consistent. Check repeated runs and ownership conflicts.
Make all files work on Linux, macOS, and Windows.
Do not use a feature that only some operating systems support.
For example, Python `strftime` on Windows does not support `%-I`.
Run native Windows tests for changes to symlinks, junctions, or instruction copies.
Record unavailable platform checks as pending.

## Commits and Pull Requests

Use short, action-oriented commit subjects. Add an area prefix when useful, such as `setup:` or `statusline:`.
Keep independent changes in separate commits.
Describe behavior changes and test results in pull requests. State platform limits.

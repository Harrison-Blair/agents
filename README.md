# agents

The one synced source for what coding agents read from the home directory:
portable skills, the shared `global/AGENTS.md` instructions, the session-start hooks
that keep both updated, and a shared [statusline](statusline/README.md). Setup
installs them for Claude Code, Codex, Cursor, and Pi on Linux, macOS, and
Windows (Git Bash). One clone per machine is the source of truth. Machine-local
skills can live alongside its links.

The folder `plugins/hb` is a plugin named `hb`, in a catalog named
`harrison-blair`. Claude Code gets the skills, the mods `mermaid-render` and
`sidecar`, and the Urple color theme from it, and a machine with no clone can install it on
its own; see [The hb plugin](#the-hb-plugin).

## Layout

```
AGENTS.md                contributor instructions for this repository only
global/AGENTS.md         shared instructions, linked into ~/.agents and each harness
.claude-plugin/          the Claude Code catalog (marketplace.json)
.agents/plugins/         the Codex catalog (marketplace.json)
plugins/hb/              the plugin hb; no other plugin is in this folder
  plugin.json            manifest of the plugin hb
  .claude-plugin/        the same manifest for Claude Code (plugin.json)
  skills/<name>/SKILL.md one skill per directory (see plugins/hb/skills/agnostic-skill for conventions)
  themes/urple.json      the Claude Code color theme Urple, part of the plugin
hooks/claude.json        SessionStart entry merged into ~/.claude/settings.json
hooks/codex.json         SessionStart entry merged into ~/.codex/hooks.json
hooks/cursor.json        sessionStart entry merged into ~/.cursor/hooks.json
pi/<name>/               Pi extensions (agents-autopull, ask-user-question, mermaid, statusline), linked into ~/.pi/agent/extensions
mods/<name>/             Claude Code mods (mermaid-render, sidecar), each one a plugin in the Claude Code catalog
statusline/              statusline renderer and its shared config.json
scripts/setup.sh         one-time setup, and the --sync command the hooks run
```

## The hb plugin

The plugin `hb` is the folder `plugins/hb`. The catalog `harrison-blair` lists
it for Claude Code and for Codex.

| Harness | What the plugin gives |
| --- | --- |
| Claude Code | The 11 skills in `plugins/hb/skills/`, the color theme [Urple](#theme), and its dependencies: `mermaid-render`, the mod that draws [Mermaid diagrams](#mermaid-diagrams), and `sidecar`, the mod that shows documents in a [display area](#sidecar) and [task lists](#band) above the prompt. |
| Codex | The skills. Codex shows 8 of them to the model. It does not show `hb:dispatch`, `hb:guru-patterns`, and `hb:guru-refactor`. |

A skill from the plugin has the prefix `hb:`, for example `hb:interrogate`.
Codex gives the same prefix to a skill that it reads from a link in
`~/.agents/skills` into the clone, because the folder `plugins/hb` of the
clone has the manifest `.claude-plugin/plugin.json`: codex-cli 0.170.0 lists
`hb:interrogate` there. Before the clone had that manifest, it listed
`interrogate`. A machine-local skill in `~/.agents/skills` keeps its bare
name. The skill names in Cursor and Pi are not measured.

On a machine with a clone, `scripts/setup.sh` installs the plugin for Claude
Code from the clone; see [Setup and updating](#setup-and-updating). Codex,
Cursor, and Pi read the skill links in `~/.agents/skills` there, and setup does
not install the Codex plugin. Codex shows the same 8 skills from the links. If
the Codex plugin is also installed on such a machine, codex-cli 0.170.0 lists
each of the 8 skills two times, with the same name.

On a machine with no clone, install the plugin from GitHub. That gives the
skills and, in Claude Code, the mods and the theme. The global instructions, the
hooks, the statusline, and the Pi extensions need a clone and setup.

Claude Code 2.1.275 or later, from a shell:

```sh
claude plugin install hb --marketplace Harrison-Blair/agents
```

Or in a session:

```
/plugin install hb --marketplace Harrison-Blair/agents
```

The one command adds the catalog and installs `hb` and its dependencies
`mermaid-render` and `sidecar`.

Codex:

```sh
codex plugin marketplace add Harrison-Blair/agents && codex plugin add hb@harrison-blair
```

Limits:

- The install from GitHub is tested on Linux: Claude Code 2.1.328 installed
  `hb` and `mermaid-render`, and codex-cli 0.170.0 added the catalog and
  installed `hb`. Not tested: a session with those installs, macOS and
  Windows, and whether a Codex install gets a later commit.
  The install from a local path is tested, with Claude Code 2.1.311 and 2.1.328
  and with codex-cli 0.170.0.
- Codex shows 8 skills to the model. It does not show `hb:dispatch`, `hb:guru-patterns`,
  and `hb:guru-refactor`.
- Claude Code loads a plugin in place when its catalog is a local path, so a
  pull of the clone updates the plugin. Codex copies the plugin to its cache.
- The manifests and the catalog entries have no `version`, so each pushed
  commit is a release.

### Mermaid diagrams

Pi setup links an extension that renders Git graphs and class diagrams with the same bundled Python renderer. Pi keeps the original Mermaid in the transcript.

The `mermaid-render` plugin draws Mermaid blocks in Claude Code's terminal.
In an interactive reply, each closing fence displays its diagram while Claude
continues writing. The saved transcript keeps the original Markdown. When you
reopen a session, Claude draws the diagrams again at the terminal width.
The plugin also draws a Markdown document for a second mod: its component
`document` takes the text, a width, and an optional `id`. The key of each part
of the document starts with the `id`, so that a mod can draw two documents in
one pane. [Sidecar](#sidecar) uses it.
Claude Code draws a table for the width of the terminal, also in a pane that is
narrower. So in the terminal, the component draws each table itself, with line
breaks in its cells. The least width of a column is the length of its longest
word, but not more than 8 and not less than 3 columns. A word that is longer
than its column breaks after a `/`, `-`, `.`, or `_`, else at the edge of the
cell. A table that does not fit in the width with its least widths shows as
one list for each row. The widths count
characters, so a wide character, such as a Chinese character or an emoji,
counts as one column.
The component also gives each heading level its own style: level 1 is bold and
underlined in the accent color of the theme, level 2 is bold in the accent
color, level 3 is bold, and levels 4 to 6 are bold and dim. A heading shows its
text with no inline marks, and the empty rows around it stay as Claude Code
draws them. A heading has 1 to 6 `#` after at most 3 spaces, then a space or
the end of the line. A `#` line in a code block is not a heading. Headings in
the chat do not change.

The plugin bundles Termaid 0.14.1 and its MIT license. It needs Python 3.9 or
later (`python3` or `python` on PATH). On Windows the streaming hook also
needs Git Bash. Rendering works offline without pip.
Without a suitable interpreter, Claude shows the original source. An unfinished
fence also shows its source when the message ends.

Flowcharts, sequence diagrams, and ER diagrams show dependencies, calls, and
data relationships. UML class diagrams retain fields and method signatures.
State diagrams show transitions. Git graphs show branches and merges.

#### Automated visual pass

Run the local visual audit with signed-in Claude Code, Codex, and Pi installations.
It sends synthetic prompts to the configured providers and uses their normal model allowance.
The default run sends nine prompts per harness, 27 total. Each case starts an
interactive session in a temporary workspace.

```sh
npm ci --prefix scripts/visual_mermaid
node scripts/visual_mermaid/node_modules/playwright/cli.js install chromium --only-shell --no-remove
python3 scripts/visual_mermaid/run.py
```

The audit uses Python 3.11+, Node.js 22.18+, and Chromium. On platforms without a prebuilt
node-pty binary, npm needs a C++ build toolchain. On Linux, Playwright may also need
its native browser dependencies. The audit runs locally outside CI.

Open the timestamped `report.md` under `test-results/mermaid-visual/`.
Each row links the actual terminal cell dump and a Chromium screenshot of the
xterm.js viewport. Fixed cases check six graph families, and two natural questions
exercise the skill. A two-diagram reply checks streaming. The audit captures
final output at 96 columns, resizes to 48 and back, and reopens the same session.
It checks diagram labels, geometry, and visible ink in diagram text and connectors.
It compares the saved assistant reply with each requested fixed fixture. A different
fixture or a missing capture is unverified. Natural replies can vary between runs.
The screenshots use a reference font and palette. They do not measure a host
terminal's font substitution or display hardware.

A nonzero exit means at least one observation failed or could not be verified.
Use `--harness claude --case class` to repeat one case. Use `--help` for the other
harness and case names. The report preserves each run separately.

### Sidecar

The `sidecar` plugin gives Claude Code a display area: a pane beside the chat
that shows a Markdown document. The chat keeps a short note that names the
document. You can also ask Claude to show a document there.

The mod has one skill for each part. The skill `sidecar:pane` gives the rules
of the pane: when to use it, the procedure, the edit rule, the title of a plan,
the place of a document, and the rules for the tabs. The skill `sidecar:tasks`
gives the rules of the [band](#band) and the form of a task line. The section
"Sidecar" of `global/AGENTS.md` tells Claude to load `sidecar:pane` before an
answer that is a document, such as a plan, a review, or a comparison, or other
text that is longer than about 15 lines. It also tells Claude to load
`sidecar:tasks` when you ask for a list or the work has at least two
substantial results to track. The description of each skill
also says when to load it, so Claude can find the skills without the global
instructions. The description of the tool gives the document folder of the
project and tells Claude to load `sidecar:pane`. The mod adds no text to the
system prompt. The skills `interrogate` and `dispatch` keep the plan in one tab.
They edit the same file as decisions and tasks change. Progress updates leave
the current document, search, or closed pane alone.

#### Planning questions

The skill `interrogate` starts research agents and the first questions together. The
first questions are about your request, your goal, your priorities, and the limits. A
question that depends on a fact waits for the research and shows the finding. If a
finding contradicts one of your answers, Claude asks only that question again. Before you
see the plan, a new agent looks for gaps in the draft. A plan that changes only one value
or label has no such check.

Claude groups up to three related choices when each can be answered independently.
If one answer could change the next question, Claude waits. Each question in the
built-in dialog includes the relevant facts and the tradeoffs. No extra tab or
copy in chat is needed. Routine assumptions appear in the plan.

Use the text field to suggest an alternative, ask for an example, or challenge
the premise. Review a group before submitting it. Claude keeps settled answers
and revisits only the choices that still apply. Claude asks for the approval of a
plan in the dialog, also when the plan is long. Close the dialog to read and scroll the
plan. Then reply with a number in chat, or ask for the dialog again.

#### Reading a document

The tool `show` and the action `view` of the tool `tabs` take a place as an
option. The place is `heading`, the text of a heading of the file with no `#`
marks, or `line`, a line number of the file. The view then starts at that
heading, or at the heading of the section that has the line. A line above the
first heading gives the top of the document. Of two equal headings, the first
heading is the target. The tool refuses a heading that the document does not
have, and a line outside the document. The error names the headings, or the
range of the lines. The pane keeps the target until you scroll, select a
different tab, or open the list of closed documents. A new `show` or `view`
of that tab and a change of the text of the file also end it. A rename or a
move of the tab keeps it. So a place also works when
the pane draws the document later, for example after `/sidecar`. For the tab in
view, the action `list` names the headings on the screen, for example
`On the screen: "Section 10", "Section 11". Cut at the bottom: a section
continues below the view.` To find the row of each heading, the pane draws each
heading section as its own part and measures it.

A plan gets the title `Plan: <plan name>` and a section `## Tasks` with one
task line for each step of the work, in the row form of the skill
`sidecar:tasks`. When a title starts with `Plan: `, the reply of the tool tells
Claude the number of open tasks, or that each task is done. For a plan with no
task list, the reply names the skill `sidecar:tasks`. The count uses the task
lines of the section `## Tasks`, with the row form of the [band](#band). A
row in progress counts as open. A task line in a fenced code block does not
count, and the tool refuses no document because of these rules.

In the pane, a tab whose title starts with `Plan: ` shows the section
`## Tasks` as a table with no borders, below its heading. The table has a dim
header row (Task, Agent, Model) and one row for each task line, with the marks,
indents, columns, colors, and strikethrough of the expanded [band](#band). The widths of the columns come from all task lines of the
section. The other lines of the section show as Markdown below the table, in
their order. One empty row is above the table, one is between the table and
these lines, and one is above the next section. A tab with another title shows
its document as Markdown.

- Claude writes each new document as a file in `~/.claude/sidecar/<project>/`.
  `<project>` is the name that Claude Code gives the project in
  `~/.claude/projects/`. Claude can also show a Markdown file that exists.
- Each document of a conversation has a tab, also when the conversation has
  only one document. The tab row stays at the top of the pane while you scroll.
  Each tab keeps its own scroll position while Claude Code runs, and a new tab
  starts at its top. When
  Claude writes or edits the file, the pane shows the new text. While a tab is
  in view, the pane also reads its file each second, so a change by a different
  program or session shows within 1 second. A file that cannot be read keeps
  its last text.
- The tabs look like the tabs of a browser, in 3 lines: the top border of each
  tab, the titles between their side borders, and a line below the tabs. The
  line is open below the tab in view, or below `+` while the selector is in
  view. With no open tab, the 3 lines show `+` alone. A click on a title or a
  border of a tab shows that tab. The current title is bright, bold and
  underlined. Other titles, each border, each close mark, and the line below the
  tabs are dim. The pointer highlights the title of a tab. The tabs in the row
  share the row in equal parts, and the row shows at most 4 tabs. A title has
  room for at least 12 columns: when 4 tabs give less, the row shows 3 tabs,
  then 2, then 1. A pane of 94 columns gives a title room of 77 columns to 1
  tab, 35 to 2 tabs, 21 to 3 tabs, and 14 to 4 tabs. A pane of 71 columns shows
  at most 3 tabs. A title that fits is in the center of its room. A title that
  does not fit ends with `…`. A Chinese, Japanese, or Korean character and most
  emoji use two columns.
- When more tabs are open than the row shows, a scroll bar above the tabs
  shows which part of the row is in view: a thin line, with a heavy line for
  the part in view. The row always shows one tab. In a pane that is too narrow
  for a title room of 12 columns, that tab gets the room that is left.
  A click on an arrow of the bar moves the row by one tab. A click on the track,
  or a drag of the thumb, moves the row to that position. The `+` tab stays in
  its place. These tabs come into the row by themselves: a new tab, the tab
  that the keys choose (also the first one, at the first Tab), the tab that
  comes into view after a close, and the tab in view after a continue, a
  resume, `/sidecar`, or a change of the terminal width. The bar is a 4th line,
  above the 3 lines of the tabs. It takes no space when all tabs fit.
- When more tabs are open than the row shows, the wheel over the 3 lines of the
  tabs or over their bar moves one tab per step. It stops at the first and the
  last tab. When all tabs fit, the wheel there moves the document. Below the tab
  area, the wheel and the scroll keys move the document.
- Each tab has a close mark `✕` after its title. The pointer highlights the mark
  and the title separately. A click on the mark, or in its column on the top
  border or the line below, closes only that tab, and the file stays on disk.
  When the tab in view closes, the tab on its right comes into view, else the
  tab on its left. The close of the last tab closes the pane. While the selector
  is in view, a close keeps the selector in view: the closed document joins the
  list at its place, and the pane stays open also after the close of the last
  tab.
- A drag of a title moves its tab. The press shows the tab, and the tabs change
  places while the pointer moves, so the row shows the order that you get. The
  column of the pointer chooses the place, also when the pointer is above or
  below the row. The tab stops after `+` and at the last tab in view: the row
  does not slide during a drag. To move a tab further, drop it at the edge,
  move the bar, and drag again. The conversation keeps the order, so it comes
  back after a continue or a resume. A tab that opens again from the selector
  comes in at the right end. The mobile app and VS Code have no drag.
- The first tab is always a `+` tab. A click on it shows the selector in the
  place of the document: a table of the documents of the project that are not
  open as tabs, with the columns Document, Path, and Last shown. The document
  that was shown last is first. Each second row has a tinted background, and
  the pointer highlights the row. Each document uses 3 lines. A text that needs
  more lines ends with `…` on line 3. A click anywhere on a row opens the
  document as a tab at the right end, in view. A long list scrolls like a
  document, and the selector opens at its top.
- When the project has documents that are not open, the selector has the field
  `Search` above its table. The field is empty at each open of the selector.
  Each change of the text keeps the rows whose title, path as shown, or date as
  shown contains the text, with no difference between upper and lower case.
  Spaces count, and the text is not a pattern. With no row that matches, "No
  documents match your search" is dim in the center below the field. Enter in
  the field opens the first row that shows. With no row, or when the file of
  that row is gone, Enter opens nothing and the text stays.
- The Path column shows `~` for a file below the home folder (`HOME`, or
  `USERPROFILE` for a path with a drive), and else the complete path, with its
  own separators. A long path continues on the next lines of its row.
- The mod keeps the list of each project in its store, which all sessions
  share: the path, the tab title, and the time of the last show of each
  document. A file outside the project folder is in the list too. When the
  selector opens, a document whose file cannot be read leaves the list. A
  click on a row whose file went away opens no tab, removes the row, and gives
  one line on the notification bar.
- When a document does not fit in the pane, the pane has a scroll bar at its
  right edge, beside the document, below the tabs. A click on an arrow moves
  one page. A click on the track, or a drag of the thumb, moves the document to
  that position.
- When the pane takes the keyboard (`Ctrl+X Tab`, or a click on a tab or on a
  row of the selector), the keys are in the tab row at once, on the tab in
  view (`+` while the selector is in view). The mark is the title (or `+`) of
  the tab that the keys are on, in the accent color of the theme. `Ctrl+X Tab`
  shows the mark at once, also after a click that did not get the keyboard.
  After a click that got the keyboard, the mark shows at the first key that the
  pane uses: Left and Right move it to the next tab, and Enter shows the tab.
  Up and Down on a document that scrolls scroll it and show no mark. On a
  document that fits, Up and Down show the mark. From the tab row, Tab goes
  to the search field of the selector when it shows, else to the close mark of
  the pane; from the field, Tab goes to the rows when they show; from the rows,
  Tab goes to the close mark; and from the close mark, Tab goes to the tab row
  again. A click on `+`, or Enter on `+`, opens the selector with the keys in
  the search field. Each other open of the selector (`/clear`, `/sidecar`, a
  call of Claude) leaves the keys where they are. In the tab row, Down goes to
  the search field. In the field, Down goes to the first row. In the rows, Up
  and Down choose a row that shows, the list moves so that the row is in view,
  and Enter opens it. Up on the first row goes back to the field. Left and Right
  do nothing there. After a scroll of the list, the chosen row is a row that is
  completely in view. When the selector goes (a row opens, Claude shows a
  document, a click on a tab), the keys go to the tab row, on the tab in view.
  One mark shows at a time. A click on a tab or on a row of the selector gives the pane the keyboard only
  when the prompt is empty and no dialog is open. A click on the body of the
  pane gives it the keyboard also with text in the prompt, and the mark then
  shows. In the full window the pane has the keyboard, with the keys in the tab
  row: the keys work the same way there, and Escape closes the window.
- While a question dialog is open, Claude Code sends no wheel and no keys to
  the pane. The scroll bars and the tabs work then, because clicks and drags
  reach the pane.
- The mobile app and VS Code draw each tab as two buttons, its title and its
  close mark, with no bar above them.
- `mermaid-render` draws each document, so a Mermaid block shows as a diagram
  at the width of the pane. `sidecar` has no renderer of its own.
- A table shows as a table, with line breaks in its cells. A table that does
  not fit in the pane with the least widths of its columns shows as one list
  for each row.
- In the fullscreen layout, the pane docks beside the chat from 110 columns.
  On a narrower terminal, an open pane shows one line above the prompt that
  names the command `/sidecar`, and a pane that Claude opens waits for room.
  Claude then names `/sidecar` in the chat. That command opens the document in
  the full window, and Esc closes it. A click on the line, or Enter on it,
  opens the full window too. Claude Code hides the line while a dialog is open.
- When Claude shows a document and the pane is closed, the pane opens beside
  the chat from 110 columns, also after you closed the pane. Claude Code keeps
  a list of the panes that you opened yourself, in the file `.claude.json` of
  its configuration folder. A pane on the list opens by itself from 110
  columns, and a pane that is not on the list from 144 columns. Your close of
  a pane takes it off the list. So the mod stops your close and closes the
  pane itself, and the pane stays on the list. These limits remain:
  - Until your first `/sidecar` with a configuration folder, a pane that
    Claude opens needs 144 columns.
  - Below 110 columns, a pane that Claude opens always waits. Claude Code
    gives the full window only to an open that you ask for.
  - Claude Code does not promise that a close by a mod keeps the pane on the
    list. A later version of Claude Code can change this.
- `/sidecar` always opens the pane: the document in view when the
  conversation has tabs, else the selector. A selector with no documents says
  "No documents" in the center of the area below the tabs. The command runs at
  once, also while Claude works, and adds no text to the conversation.
- Ask Claude to change the tabs or the pane, for example "close the report
  tab", "put the plan first", "name that tab Design", or "close Sidecar".
  Claude uses the tool `tabs`, which makes one change for each call. It names
  a tab by the path of its file. Its actions:
  - `list`: the open tabs in the order of the row, with path and title, the
    tab in view, and what you see of the pane. The `+` tab is not in it.
  - `close`: close a tab, as a click on its close mark does. The file stays,
    and the close of the last tab closes the pane.
  - `rename`: give a tab a new title. The selector shows the new title too. A
    later show of the file with a different title changes it again.
  - `move`: put a tab at a place in the order that `list` gives. Place 1 is
    the first tab. The tab in view does not change.
  - `view`: show the document of a tab. The row slides to it.
  - `open_pane`: open the pane, as `/sidecar` does. When Claude Code does not
    let Claude open the pane (a narrow terminal), or the pane waits for room
    or shows one line above the prompt, Claude tells you to use `/sidecar`.
    When the pane is behind the pane of another mod, Claude tells you to
    click its tab.
  - `close_pane`: close the pane. The tabs stay.

  An action takes no keyboard. `move` and `view` do not open a closed pane. A
  wrong input changes nothing: Claude gets an error that says what to send.
  Claude finds the tool with its tool search, so only the name of the tool is
  in the list of tools until Claude needs it.
- To change the width of the pane, drag the line between the chat and the pane
  with the mouse. When the pane has the keyboard (`Ctrl+X Tab`), `Ctrl+X Left`
  makes the pane wider and `Ctrl+X Right` makes it narrower. The pane uses at
  most 45% of the terminal width. Claude Code keeps the width that you set.
- The tabs belong to the conversation. Claude Code keeps the path and the
  title of each tab, the tab in view, and whether the pane is open. A continue
  or a resume of the conversation brings them back. Each tab shows the text of
  its file as it is then. A tab whose file cannot be read does not come back.
- At the start of a continued conversation with tabs, the pane opens by itself
  if it was open and the terminal has room for it. Otherwise one line on the
  notification bar names `/sidecar` and says that the pane is closed or that
  the terminal has no room. Esc in the full window counts as a close.
- A new conversation starts with no tabs. The selector is not kept over a
  restart: a continued conversation shows the tab that was in view. The files
  stay, and uninstall does not remove `~/.claude/sidecar/` or the list.

Limits:

- The mod needs the event `tool.run`. Claude Code 2.1.334 has it, and 2.1.311
  does not. The document pane is tested on Linux with Claude Code 2.1.334 and
  2.1.335.
- The display area accepts a `.md` file of at most 100,000 characters.
  Claude Code draws at most 100,000 characters of text in one pane, and the
  borders and rules of a table count, so a document with long tables can pass
  that bound sooner. Then Claude Code cuts the pane and writes a line in the
  transcript. In a test, a table of 3 columns and 500 rows (49,030 characters)
  showed whole at a width of 46 columns, and one of 600 rows (58,850 characters)
  was cut.
- Claude Code decides the width from which it docks a pane that you did not
  open. Its documentation gives 144 columns, and 110 columns after you opened
  the pane one time. In a test, the pane docked at 119 columns.
- Claude Code writes the kept tabs into the conversation at the end of each
  turn and when it stops. In a test, a stop with Ctrl+C or a closed terminal
  kept a tab close that came after the last turn.
- Claude Code shows the notification line after its own startup notices, about
  10 seconds after the start in a test.
- `/resume` of a different conversation inside a running Claude Code brings
  its tabs back. An open pane shows the tab in view, or the selector when the
  conversation has no tab. A closed pane stays closed, with no notice:
  `/sidecar` opens it. After `/clear`, an open pane shows the selector.
- A double click on a row whose file went away opens the row below it: the
  first click removes the row, and the second lands on the next one.
- In tmux, Claude Code draws 256 colors unless `CLAUDE_CODE_TMUX_TRUECOLOR` is
  set, so the tint is the nearest color of that palette.
- In a docked pane, a wheel scroll of the document can leave the first letter
  of an earlier line in the first column of an empty line. The cause is in the
  renderer of Claude Code, and the mod does not repair it. In a test with
  Claude Code 2.1.346 in tmux at 160 x 45, 3 runs of 20 wheel steps on a
  document of 121 lines gave 5 wrong frames of 20. The version with 5 tab lines,
  before the one-line tab row, gave 3 of 20 in the same runs.
- Not handled: edits and comments in the pane, document history, a button that
  removes a document from the list, a limit on the size of the list, an open
  selector that changes when a different session shows a document, and the
  desktop app, VS Code, and mobile.
- Not handled: the Markdown of Claude Code closes a fence at a line that has
  both fence characters, for example `` ```~~~ ``. The pane and the plan
  table do not close a fence at such a line, so a code sample with such a line
  can draw wrong.
- Not handled: keys that you type in the 0.1 seconds after an Enter in the
  search field that opens nothing can be lost.

### Band

Sidecar shows unfinished tasks in a frame above the Claude Code prompt, in plan
order. Each agent updates a Markdown file. Sidecar reads the files each second.

```text
╭─ Tasks 1/3 ── Review notes 0/2 ──── ▸ Show completed ─╮
│ ● Draw the task list             builder-1 sonnet-5-5 │
│   ● Indented rows                builder-1 sonnet-5-5 │
│ □ Review the mod                                      │
╰───────────────────────────────────────────────────────╯
```

Both views show the agent and model when the task includes them.
**Show completed** is at the right end of the top line. Choose it to see the
full list in its original order. **Hide completed** returns to unfinished work.
A different list in view shows its unfinished work again. In a frame narrower
than 34 columns, when the top line with the whole control is wider than the
frame, and when the whole control leaves no character of the name in view, the
arrow alone switches views. When all tasks are done, the
frame keeps its top line with the count and its bottom line until the agent
reports completion and clears the list.

- The folder of the lists is `band` in the scratchpad directory of the
  session. Each session has its own folder, so a session shows only its own
  lists. After `/clear` or `/resume` of a different session, the band shows
  the lists of that session.
- A list file is a file `<name>.md` directly in that folder. The first line of
  the form `# <name>` in the file gives the name of the list. With no such line,
  the name is the file name without `.md`. Put that line first in the file. Each
  row is one line `- [ ] text`: `[~]` is in progress and `[x]` is done. Two
  spaces before a row put it one level lower. ` :: agent (model)` at the end of
  a line gives the note. A row whose text is blank is no row. The band
  ignores each other line. A file with no row is no list, so an agent removes a
  list when it writes the file with no content. The band part only reads: it
  writes and deletes no file.
- A row in progress is yellow (the theme color `warning`) and bold. A done row
  is green (`success`, teal in Urple). Its text, agent, and model are struck
  through, and its mark is not. An open row is plain.
- A note that ends with a group `(model)` with text in it gives the agent (the text
  before the last group) and the model. Each other note is the agent. Each
  column starts at the same cell in each row of the list. The longest value in
  each column sets its width across all rows in the current view, including
  rows outside the part that the frame shows. The two columns use at most half
  of the width between the side borders.
  The agent column keeps its width up to half of that part, and it also gets
  the cells that the model column does not use. The model column gets the rest.
  A longer value ends with `…`.
- A list file can name a plan with a line `plan: <path>`. The path is absolute
  (`/…`, `C:\…`, or `C:/…`) and ends with `.md`. The word `plan` can be in any
  case, and only the first such line counts. Then the band draws the task lines
  of the section `## Tasks` of the plan, and ignores the rows of the list file.
  The name of the list is still the heading of the list file. The section starts
  at the first line `## Tasks` outside a code block, and ends at the next
  heading of level 1 or 2 outside a code block. A plan that cannot be read, or
  that has no task line in that section, gives no list.
- The skill `sidecar:tasks` asks Claude to show a list when you request one
  or the work has at least two substantial results you can check separately.
  This applies to research and implementation. Claude Code plan mode and
  sessions without a scratchpad directory skip the list.
- Questions, approvals, and handoffs get no rows. In a plan, a review gets a
  nested row below its task, with the reviewer and its model. A task such as
  “Build the six boards” stays in progress through review and fixes. The
  coordinator marks it complete after verification.
- A plan can have a single task without opening the band. When an approved
  plan needs a list, the agent reuses the planning list or creates one with
  just the heading and the `plan:` line. Workers update the plan directly.
- The command `/band` hides the band and the box above a dialog. It runs at
  once, also during a turn. Only you see its line: the agent does not get it.
  `/band` again shows the band. A list that the last read of the folder did not
  have also shows the band again: a new file, a file that gets its first task
  line, or a file that was emptied and gets rows again. A new or changed row in
  a list does not show it. The hide stays over a reload of the mod. After
  `/clear` and in a new session, each list is new, so the band shows. With no
  task list, or with an argument, `/band` changes nothing.
- `Ctrl+X Ctrl+A` of Claude Code collapses the band of each mod. A mod cannot
  expand it. While the band is collapsed in that way, `/band` changes nothing,
  and its line names the key.
- The top line has the name of each list and its count: the done rows and all
  rows of the first level. The list in view has a bold name. A click on a name,
  or `Ctrl+X Tab`, an arrow key, and Enter, puts that list in view. Escape gives
  the keys back to the prompt. A name that is longer than 24 characters shows
  its first 24 characters and `…`. With two or more lists, the top line can have
  no room for each name. Then it shows the first names that fit and `+n`. When
  the name in view is a hidden name, it takes the place of the last name that
  shows. `n` is the number of hidden lists. A press on `+n` puts the next hidden
  list in view. In a narrow frame, the name in view is cut more, so that the top
  line fits.
- A list that is longer than the frame shows a part of its rows that are not
  hidden. The row in focus is the first row in progress. With no row in
  progress, it is the first row that is not done. When each row is done, it is
  the last row. When the frame has room, the part starts at most two rows above
  the row in focus. A part that shows the last row and has lines left starts at
  an earlier row. The line `↑ n more` shows when rows above are out of the part.
  The line `↓ n more` shows when rows below are out of the part. It ends with
  `, m in progress` when `m` of those rows are in progress. The two counts
  count only rows that are not hidden. A small frame drops first the rows above
  the row in focus, then `↑ n more`, then `↓ n more`, but it shows the row in
  focus. The part follows the row in focus at each update of the list and at
  each change of the list in view. Sidecar does not scroll the list, so the top
  line with its names and **Show completed** stays on the screen. With **Show
  completed**, a long list shows the part around the row in focus, and the done
  rows out of the part are only in the counts. When Claude Code gives the band
  fewer than 3 rows, the band draws no frame.

```text
╭─ Tasks 0/40 ─────────────────────── ▸ Show completed ─╮
│ ↑ 22 more                                             │
│ □ Task 23                                             │
│ □ Task 24                                             │
│ ● Task 25                          builder-1 opus-5-5 │
│ □ Task 26                                             │
│ ↓ 14 more                                             │
╰───────────────────────────────────────────────────────╯
```
- With a docked document, the band stays in the chat column.
- While a question dialog (the tool `AskUserQuestion`) or a permission prompt
  is open, the frame above the prompt is not on screen. Then Sidecar shows the
  list in view in a box above the dialog. Claude Code draws the rounded border
  and sets the width. The box also lists the done rows. The box has no
  buttons, and it uses at most 12 rows: the 2 lines of the border, the line of
  the names, and 9 lines for the body. The rows have the colors and styles of
  the band. A row shows its text, two spaces, and its whole note, in place of
  the columns. A line is at most 39 cells. A row with a note is at most 79
  cells and uses 2 lines. The note shows whole, and the task text is cut with
  `…`. Only a note that is too long for the row is cut. The indent stops at 8
  levels. The part of the rows follows the same rule as in the frame. Hiding or
  collapsing the band also hides this box. Above a question dialog that is taller
  than the room above the prompt, Claude Code cuts the box from its top line, and
  each option of the dialog shows.

```text
╭──────────────────────────────────────────────────────────╮
│ Tasks 9/30 ── Review notes 0/2                           │
│ ↑ 7 more                                                 │
│ ✔ Task 8                                                 │
│ ✔ Task 9                                                 │
│ ● Draw the task list and its  builder-1 (sonnet-5-5)     │
│ □ Task 11                                                │
│ □ Task 12                                                │
│ □ Task 13                                                │
│ ↓ 17 more                                                │
╰──────────────────────────────────────────────────────────╯
```

Limits:

- A session with no scratchpad directory has no band, with no message. The
  skill tells the agent to make no list in that session. Claude Code gives a
  scratchpad directory only to some accounts, for example not to a session with
  an API key.
- An agent makes a list only after it loads the skill. The agent decides when
  to load it from the description of the skill.
- A run with `-p` shows no band. The skill is also available in that run, so
  an agent can write a list that is never visible. The file stays in the
  scratchpad directory.
- The band is tested on Linux with Claude Code 2.1.334 and 2.1.337. The box
  above a dialog is tested on Linux with Claude Code 2.1.339. The tests of the
  mod also run on Windows in CI.
- An emptied file stays in the scratchpad directory. The operating system can
  clear that directory after a restart.
- Above a permission prompt on the normal screen, Claude Code keeps the first
  box: it does not change while the prompt is open, and it stays in the
  scroll history after you answer. A list that an agent wrote less than 1 second
  before the prompt is not in it.
- In fullscreen, a permission prompt shows the box only in the rows that the
  view leaves blank. With no blank row, no box shows.
- A terminal that is shorter than the box and the dialog, or narrower than 39
  columns, can cut the box. In a narrow terminal the note can be cut at the
  edge.
- Plan approval and the other dialogs of Claude Code, for example trust and MCP
  approval, are not tested. A confirmation that Claude Code draws as a question
  dialog shows the box too.
- When another plugin also draws above the same dialog, Claude Code refuses
  both trees, and no box shows.
- Not handled: the desktop app, VS Code, and mobile; a symbolic link as a list
  file; a list file larger than 4 MiB; a task text or a list name that starts
  with a combining mark: Claude Code refuses the band and the box
  above a dialog.

In older versions of this repository, the ledger was a separate plugin
`ledger`. A machine that installed it, from a clone or from GitHub, keeps that
install after the update. `claude plugin list` then shows it as failed to load.
Remove it with this command:

```sh
claude plugin uninstall ledger@harrison-blair
```

### Theme

The plugin ships one Claude Code color theme, Urple, in
`plugins/hb/themes/urple.json`.
Select it by hand: `/theme`, then the entry "Urple from hb". The setting value
is `custom:hb:urple`. No script of this repository changes the `theme` setting.

- It is one dark theme: the base `dark-daltonized` with 30 color overrides.
  There is no light variant, and Codex does not use it.
- Its purpose is high contrast for low vision, and status colors that stay
  distinct for protanopia, deuteranopia, and tritanopia.
- The contrast values hold for the terminal background `#201d2a` (WCAG 2
  contrast ratio): `text` and `inactive` at least 7:1; accent, status, and
  border colors at least 4.5:1; `subtle` at least 3:1; `text` on the message
  and selection backgrounds at least 7:1.
- `claude`, `success`, `error`, and `warning` are at least 0.15 apart in OKLab
  for normal vision and for each simulated deficiency (Machado, Oliveira,
  Fernandes 2009, severity 1.0).
- `tests/test_theme.py` keeps these properties: a color change that breaks a
  limit fails the test.
- A plugin theme is read-only for the user. According to the Claude Code
  documentation, an edit in `/theme` saves a copy in the user's own themes
  directory; this is not tested here.
- The logo of the welcome header has the accent color, from the override
  `clawd_body`. Claude Code 2.1.328 showed the logo in RGB 202, 128, 255, also
  after a redraw.
- Claude Code 2.1.328 drew the first frame of a session with its default
  colors. The theme colors came with the next frame, about 0.1 seconds later.

## Setup and updating

One line, on Linux, macOS, or Windows in Git Bash:

```sh
curl -fsSL https://raw.githubusercontent.com/Harrison-Blair/agents/main/scripts/setup.sh | sh
```

In PowerShell on Windows, run that line in Git Bash:

```powershell
& "$env:ProgramFiles\Git\bin\bash.exe" -c "curl -fsSL https://raw.githubusercontent.com/Harrison-Blair/agents/main/scripts/setup.sh | sh"
```

Run with no clone around it, the script clones the repo to `~/source/agents`
(set `AGENTS_HOME` for another path) and hands the rest of the run to that
copy, so the hook it installs names a path that keeps working. It refuses to
touch a directory that is already there and is not this repo.

To choose the location yourself, clone anywhere and run setup from it:

```sh
git clone https://github.com/Harrison-Blair/agents.git ~/source/agents
~/source/agents/scripts/setup.sh
```

In PowerShell on Windows, start the script with Git Bash:

```powershell
& "$env:ProgramFiles\Git\bin\bash.exe" "$HOME\source\agents\scripts\setup.sh"
```

This command does not use the `PATH`. Two shorter commands work only on some
machines:

- `bash scripts/setup.sh` works when the `bin` folder of Git is on the `PATH`.
  The installer of Git puts only its `cmd` folder there. Then `bash` is the
  WSL command, or PowerShell does not find it.
- `./scripts/setup.sh` works when Git for Windows registered the `.sh` file
  type. Windows then opens the script in a new Git Bash window. The window
  closes after the key press at the end of the run.

On Windows the directory links are created as junctions, so no admin rights are
needed.

That run installs one session-start hook per harness (Pi gets an extension
instead), and the hook runs `scripts/setup.sh --sync` from this clone at each
session start. Sync does everything setup does, except that it installs the
Claude Code plugin only in two cases (see below). So later changes arrive on
their own: new skills, a new dependency of the plugin, an edited
`global/AGENTS.md` or hook template. Run setup again only after you move or
re-clone the repo. After you
move the clone, run
`scripts/setup.sh` from the new path: it also replaces the Claude Code catalog
that still names the old path. To sync by hand:

```sh
~/source/agents/scripts/setup.sh --sync
```

Both modes do the following, skipping any harness whose config directory is
absent:

- Fast-forwards the clone. If the pull moved `HEAD`, the script re-executes
  itself once so the rest of the run comes from the new copy rather than a
  half-read old one. A failed pull still links the current checkout and never
  fails a session.
- Links each `plugins/hb/skills/<name>` into `~/.agents/skills/<name>`. Codex,
  Cursor, and Pi read that directory directly. A link that an older setup made
  to `skills/<name>` of the clone, the place of the skills before
  `plugins/hb`, is stale. It is replaced and reported as `relinked`, or
  reported as `pruned` when the skill is gone. That is also done when the old
  folder `skills/<name>` stays in the clone, because it has a file that git
  does not track. Setup does not delete that folder.
- Installs the plugin `hb` for Claude Code when the `claude` command is on the
  `PATH`: `claude plugin install hb --marketplace <clone>`, which needs Claude
  Code 2.1.275 or later. The one command adds the catalog `harrison-blair` from
  the clone and installs `hb` and its dependencies `mermaid-render` and
  `sidecar`. Claude Code loads them in place from the clone, so a pull is enough
  to update them.
  - Setup runs the command at each run. Sync runs it in two cases only. In all
    other cases, sync does not start `claude`.
    - A link that an older setup made remains in `~/.claude/skills`.
    - The dependency list of `hb` differs from the list in `.plugin-deps`.
  - A pull does not install a new dependency of `hb`. Claude Code does not
    load `hb` when one of its dependencies is absent. Thus sync runs the
    install command one time after a pull adds a dependency.
  - After each successful install, setup and sync write the dependency list of
    `hb` to `.plugin-deps` in the clone. Git ignores that file. With no file,
    the recorded list is empty. A setup from before this record wrote no file.
    Thus the first sync on such a machine runs the install command one time.
  - After a successful install, the links that an older setup made are removed
    and reported as `removed`: each link in `~/.claude/skills` to a skill of
    this clone, and the `mermaid-render` mod link. An older whole-directory
    link from `~/.claude/skills` to `~/.agents/skills` is replaced with a real
    directory that holds only the machine-local links, without changing the
    shared contents.
  - Without `claude` on the `PATH`, the step prints one `skip:` line and the
    old links stay.
  - When the install fails, setup warns with the reason that `claude` gave and
    the old links stay, so Claude Code loses no skill. A failed install does
    not fail a sync, and it does not change `.plugin-deps`.
  - Until an install succeeds, each sync tries the install again and prints the
    warning again. That is also true on a machine that has no old link,
    because `hb` has a dependency. Until then Claude Code has no skill, mod, or
    theme of this repository.
  - Claude Code refuses a catalog named `harrison-blair` that it already has
    from a different source: a second clone that still exists, or GitHub. Setup
    then warns and changes nothing. To use this clone in its place, run
    `claude plugin marketplace remove harrison-blair`, then run setup. That
    command also uninstalls each plugin of the catalog and deletes its saved
    data.
  - A catalog whose directory is gone, because the clone moved or was deleted,
    is removed and added again from this clone.
- Keeps `~/.claude/skills` as a real directory and links each machine-local
  skill of `~/.agents/skills` into it: a skill there that is not from this
  clone, for example `hf-cli`. The skills of this clone are not linked there,
  because Claude Code gets them from the plugin. A link into the
  `plugins/hb/skills/` of another clone of this repository is not linked there
  either. This step needs
  only the directory `~/.claude`; it does not depend on the plugin step.
  Existing local folders are preserved. Unrelated directory links are left untouched
  with a warning, except a dangling one in a skill's place, which a clone that
  moved or was deleted left behind: that is replaced and reported as `relinked`.
  An older whole-directory link to `~/.agents/skills` already shows each
  machine-local skill, and it stays until the plugin is installed.
- Links each Pi extension in `pi/` into `~/.pi/agent/extensions/<name>`, and
  prunes a link there that points into this clone's `pi/` at something gone,
  such as an extension that was renamed.
- Links no Claude Code mod and downloads no renderer. The `mermaid-render` mod
  bundles its renderer; see
  [Mermaid diagrams](#mermaid-diagrams).
- Links `global/AGENTS.md` into `~/.agents` and each harness; see
  [AGENTS.md](#agentsmd).
- Writes a small wrapper into `~/.local/bin` for every command a skill ships in
  `plugins/hb/skills/<name>/bin/`, so agents in any harness run it by its bare
  name.
  A file there that is not one of these wrappers, or a
  wrapper for another clone that still exists, is left alone with a warning;
  wrappers for commands removed from this clone are deleted. Setup warns when
  `~/.local/bin` is not on `PATH`.
- Merges one session-start hook into `~/.claude/settings.json`,
  `~/.codex/hooks.json`, and `~/.cursor/hooks.json`, next to whatever hooks are
  already there. Cursor's file uses its own flat shape (`version: 1`, a
  `sessionStart` list of entries with `command` and `timeout`) and is created
  when missing. The entries this repo manages are the ones running
  `scripts/setup.sh --sync`: the entry for this clone is rewritten in place when
  the template changes, an entry for a clone that no longer exists on disk is
  dropped, and an entry for a second clone that does exist is kept with a
  warning. Every other hook and key is left alone, and the file is replaced
  atomically with its mode kept. A file that is not usable JSON of the expected
  shape is left exactly as it is and the entry is printed for you to add by
  hand. The merge uses `python3`, or `python` when `python3` does not run,
  or `powershell` when no Python runs; if none is found,
  the entry is printed for you to paste.
- Prunes the links it made for skills that are gone: broken symlinks on
  Linux/macOS, and on Windows junctions that point into this clone's
  `plugins/hb/skills/` at
  something no longer there. In `~/.claude/skills` the rule is the same on each
  system: a broken link goes when it points at its own name in
  `~/.agents/skills`, and it is reported as `pruned: claude/<name>`. A link
  into this clone's old `skills/` folder is
  pruned also when its target is there. A junction pointing anywhere else is left alone, and removal is
  `rmdir` without `/S`, which unlinks the junction and never its target.
- Sets up the [statusline](#statusline).

After the steps, setup prints the list `mods:` with one line for each mod in
`mods/`. The line says `installed` when Claude Code has the mod from the
catalog `harrison-blair`, and `not installed` when it does not. For this list,
setup runs `claude plugin list --json` one time. Sync does not print the list.

In a terminal, setup and uninstall end with the line
`Press any button to continue...` and wait for one key. Thus a window that
closes with the script stays open. Without a terminal, for example in CI or
with the output in a file, they do not wait. Sync never waits.

When the shell that reads the script is interactive, the script starts itself
again in a plain shell before it does other work. Examples are `bash -i` and
the Git Bash window of the `.sh` file type on Windows. Thus the aliases, the
functions, and the history of that shell have no effect on the run.

Setup reports each step; sync is quiet on stdout and prints only warnings. One
run happens at a time: each holds `.sync.lock` in the clone, a directory
reclaimed only once it is older than ten minutes. A sync that finds the lock
held exits straight away without doing anything, so it never delays a session;
a setup run waits a few seconds and then says so. Pulls are throttled with
`.sync-stamp` to about one a minute, so a burst of session starts fetches once.

One manual step remains: **Codex** does not run new hooks until you trust
them. Open Codex and run `/hooks` to review the entry.

## AGENTS.md

`global/AGENTS.md` holds the global instructions distributed to each harness.
The root `AGENTS.md` is the contributor guide for this repository and is never
installed as global instructions.
Setup and sync link it in two steps, so one shared entry decides what all
harnesses see:

| Path | Links to | When |
| --- | --- | --- |
| `~/.agents/AGENTS.md` | `<clone>/global/AGENTS.md` | always |
| `~/.claude/CLAUDE.md` | `~/.agents/AGENTS.md` | `~/.claude` exists |
| `~/.codex/AGENTS.md` | `~/.agents/AGENTS.md` | `~/.codex` exists |
| `~/.pi/agent/AGENTS.md` | `~/.agents/AGENTS.md` | `~/.pi/agent` exists |

Cursor has no file for global rules; its User Rules live in its own settings,
so it gets no link here.

The harness files are linked only while `~/.agents/AGENTS.md` belongs to this
clone: a link into it, or a managed copy naming it. When it is anything else --
a real file, a link elsewhere, a directory, another clone's copy -- setup warns
once and links none of the harness files, so it never spreads content it does
not own. For each path, a link that already resolves to its target stays, and a
dangling one is replaced and reported as `relinked`. A link to anything else and
a real file without the managed marker are left alone with a warning; user
content is never overwritten, and `--force` does not change that.

On Windows setup asks for a real symlink. Without Developer Mode or admin rights
it cannot make one, so it writes a copy instead and warns. The copy's first line
is the managed marker, naming the clone it came from:

```
<!-- Managed by the agents repository: <clone>/global/AGENTS.md. Edit it there; this copy is rewritten at sync. -->
```

Sync rewrites a copy naming this clone when the content changes (warning only
when it writes), and replaces it with a link once a link can be made. A copy
naming a clone that no longer exists is treated the same way; one naming
another clone that still exists is left with a warning. Edit `global/AGENTS.md`
in the clone, never an installed copy.

Existing installations migrate automatically during setup or sync: links to
this clone's former root `AGENTS.md` change to the new source, and managed
copies with the old marker are recognized and refreshed. Unrelated files and
other live clones' installations remain untouched. Uninstall recognizes both
old and new installations. After an update, run `scripts/setup.sh --sync`
before starting agents, then restart existing sessions. Until migration runs,
a legacy link still reads the root file, which now contains project guidance.

## Statusline

Setup and sync also point Claude Code, Cursor, Codex, and Pi at `statusline/`, run straight from
the clone, so a pushed change to its `config.json` or `statusline.py` arrives
on its own. This part needs Python 3.11 or newer: `python3`, or `python` when
`python3` does not run. Without it the
statusline is skipped with a warning and everything else still runs. The
commands below name `python` on a machine where only `python` runs.

- Sets Claude's `statusLine` in `~/.claude/settings.json` to
  `python3 "<clone>/statusline/statusline.py" render claude`.
- Sets Cursor's `statusLine` in `~/.cursor/cli-config.json` to
  `python3 "<clone>/statusline/statusline.py" render cursor`, keeping every
  other key, or creates the file with only that entry. `render cursor` takes
  the project label from the current directory (`workspace.current_dir`, else
  `cwd`), because Cursor's `workspace.project_dir` names its transcripts
  directory. Restart Cursor to pick up a changed `cli-config.json`.
- Runs `statusline.py sync codex`, which writes `[tui].status_line` in
  `~/.codex/config.toml` and leaves the rest of that file alone.
- Links the `pi/statusline` extension, which replaces Pi's footer and reads
  `config.json` from the clone it links to. It needs no Python.
- Drops the `SessionStart` entries installed by the retired `statuslines` repo
  (`setup.sh" --sync --hook=statuslines`) from both hook files, so a machine
  that used it moves over at its next session start.

Claude's and Cursor's `statusLine` is replaced only when it is missing, already
a `statusline.py ... render` from any clone (so a moved clone is picked up), or
the legacy `~/.claude/statusline-command.sh` wrapper. Any other statusLine is
custom: it is left alone with a warning. A file that is not valid JSON is left
alone too, and the entry is printed for you to add; an empty file counts as
missing. A dangling link or an unreadable file is left alone too, with the entry
printed. To replace a custom one
anyway:

```sh
~/source/agents/scripts/setup.sh --force
```

`--force` is for setup only; a sync never overwrites a custom statusLine.
Codex's `[tui].status_line` is always managed.

## Uninstalling

```sh
~/source/agents/scripts/setup.sh --uninstall
```

This reverses what setup installed for that clone and prints each removal: the
Claude Code plugin `hb` and the catalog `harrison-blair` when the catalog
points at that clone, the
skill links in `~/.agents/skills` that point into it, the links in
`~/.claude/skills` that an older setup made to those skills and to the
`mermaid-render` mod, every Pi extension link into its `pi/`,
the `~/.cache/mermaid-render` renderer cache when it has the marker and nothing
uses it any more,
the `AGENTS.md` links and managed copies (the harness files only while
`~/.agents/AGENTS.md` is this clone's), the command wrappers in `~/.local/bin`
that run its skills' commands, the hook entries running that clone's `--sync`,
and Claude's and Cursor's `statusLine` when it runs that clone's statusline.
It also deletes the record `.plugin-deps` in that clone.
Codex's `[tui].status_line` is kept. It never removes a real directory, a
link pointing anywhere else, a hook this repo did not write, or an entry for a
different clone -- including a dead one, which belongs to whoever owns it. The
clone itself stays; delete it afterwards if you want it gone.

For the plugin, uninstall runs `claude plugin uninstall hb@harrison-blair
--prune -y`, which also removes the dependencies `mermaid-render` and
`sidecar`, and then
`claude plugin marketplace remove harrison-blair`. A catalog `harrison-blair`
from a different source is not from that clone: it stays with its plugins and
is reported as `kept`. Without `claude` on the `PATH`, uninstall prints one
`skip:` line and the plugin stays; run the two commands later to remove it.
When uninstall cannot read the catalogs of Claude Code, for example because
Python does not start, it warns and keeps the plugin, the catalog, and the
renderer cache.

The renderer cache stays while something can still use it: an entry
`~/.claude/skills/mermaid-render`, which is the link of another clone, or a
catalog `harrison-blair` that Claude Code still lists after the plugin step.
Without `claude` on the `PATH`, only the first of these is checked. If the mod
is still installed after the cache is removed, it installs the renderer again;
see [Mermaid diagrams](#mermaid-diagrams).

## Machine-local skills

Choose the location based on what you want to share. Each skill is a directory
containing `SKILL.md`.

| Purpose | Location | Synced by this repo? |
| --- | --- | --- |
| Shared collection across machines | `plugins/hb/skills/<name>/` in this clone | Yes, after commit and push |
| Shared across harnesses on this machine | `~/.agents/skills/<name>/` as a plain directory | No |
| Local extras for Claude Code | `~/.claude/skills/<name>/` as a plain directory | No |
| Local extras for Codex | `~/.codex/skills/<name>/` | No |
| Local extras for Cursor | `~/.cursor/skills/<name>/` | No |
| Local extras for Pi | `~/.pi/agent/skills/<name>/` | No |

Setup and sync preserve ordinary local folders and unrelated links. If a shared
skill's name conflicts with an existing local entry, they warn and skip that
link; they do not overwrite the local entry. Use distinct names to keep both.
Shared machine-local skills added to `~/.agents/skills` become linked into
Claude's directory on the next setup or sync. The skills of this repository are
not linked there: Claude Code gets them from the plugin, with the prefix `hb:`.

These locations separate storage, not visibility: [Cursor reads
`~/.agents/skills` and also discovers Claude and Codex
skills](https://cursor.com/docs/skills). This setup leaves that compatibility
behavior unchanged.

Sync only pulls repo changes; it never imports installed skills, commits, or
pushes local edits. Editing a linked repo skill changes the file in this clone,
so commit and push it to distribute the edit. To share a standalone local skill
between machines, move its contents into `plugins/hb/skills/<name>/` in the clone, remove
the old local entry so setup can create its link, then commit and push.

## Adding hooks later

Add entries to `hooks/claude.json`, `hooks/codex.json`, or `hooks/cursor.json` and push. Every machine
picks them up at its next session start, because sync re-merges the templates
and rewrites the entry it manages for that clone.

## Moving from the skills repo

This repository used to be `Harrison-Blair/skills`, cloned to
`~/source/skills`. To move a machine over:

1. Move the clone: `mv ~/source/skills ~/source/agents`, and point its remote
   at `https://github.com/Harrison-Blair/agents.git` (the old URL redirects).
2. Rerun setup from the new path: `~/source/agents/scripts/setup.sh`.

The hook entries follow on their own: the old path no longer exists, so its
entries are dropped and the new clone's are added. Command wrappers written
with the old `# skills repo command:` marker are recognised and rewritten. The
dangling skill and Pi links left by the old path are replaced. If
`~/.agents/AGENTS.md` is a link you made by hand, remove it first so setup can
link it into the clone. Restart Cursor to pick up its new `cli-config.json`.

## Publishing edits

Commit and push from the clone. Other machines pick the change up at their next
session start.

## Testing setup changes

Install the CI-only parsers and reference validator, then run the checks locally:

```sh
python3 -m pip install -r requirements-ci.txt
python3 -B -m unittest discover -s tests -v
python3 scripts/validate_repo.py
shellcheck scripts/setup.sh
claude plugin validate .
claude plugin validate plugins/hb
```

`claude plugin validate .` checks the catalog. It passes with one warning for
each plugin of the catalog: a missing `version`. `claude plugin validate
plugins/hb` checks the plugin `hb`. It passes with two warnings: a missing
`version` and a missing icon. These warnings are accepted, so do not add
`--strict`.

Tests use temporary fixtures and do not change your installed skills or hooks.
They cover setup, sync, hook merging for all three hook files, `AGENTS.md`
linking and its ownership rules, the post-pull re-exec, the sync lock,
bootstrap, uninstall, migration, conflicts, pruning, the statusline install,
its renderer and Codex adapter, metadata, and Markdown links. They also cover
the Claude Code plugin step with a stub `claude` command, the plugin manifests
and catalogs, the reserved names at the top level of the plugin folder, and the
theme colors. In CI, the job
`mods` runs the real `setup.sh` and `setup.sh --uninstall` with the real
`claude` command (Claude Code 2.1.334) in a temporary home directory on Linux
and Windows. The Windows job
runs the junction, `AGENTS.md` symlink and copy, and PowerShell merge tests
with Git for Windows Bash. It also tests the interactive start, each start from
PowerShell, the hook command, the Pi links, the lock, the hand-over after a
pull, and the first install; native Windows testing is required before a junction
or symlink change -- pruning included -- is considered verified.

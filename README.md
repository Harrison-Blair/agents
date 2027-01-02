# agents

This repository gives your coding agents a shared set of skills, instructions, and terminal tools.
It works with Claude Code, Codex, Cursor, and Pi on Linux, macOS, and Windows.
One setup command installs it, and each machine then keeps itself up to date.

## Install

Setup and each update replace a custom statusline in Codex (`[tui].status_line` in `~/.codex/config.toml`).
They also replace one in Claude Code or Cursor that runs `~/.claude/statusline-command.sh`. Save a copy first if it is yours.

You need Git. On Linux, macOS, or Windows in Git Bash, run:

```sh
curl -fsSL https://raw.githubusercontent.com/Harrison-Blair/agents/main/scripts/setup.sh | sh
```

In PowerShell, with [Git for Windows](https://gitforwindows.org) installed, run:

```powershell
& "$env:ProgramFiles\Git\bin\bash.exe" -c "curl -fsSL https://raw.githubusercontent.com/Harrison-Blair/agents/main/scripts/setup.sh | sh"
```

The command clones this repository to `~/source/agents` and connects your agents to that clone.
To use a different folder, clone the repository there and run its `scripts/setup.sh`.
The command also links [global/AGENTS.md](global/AGENTS.md), the owner's rules for agents, unless you have your own file. Read these rules first.

Before you run it:

- Start each agent once. Setup skips most steps for an agent that has no settings folder yet.
- Update Claude Code to 2.1.337 or later. The display area and the task list are tested from that version.
- Install Python 3.11 or later for the statusline. The diagrams and the removal of the Claude Code plugin need Python too.

After setup, restart the agents that are open.
In Codex, also run `/hooks` and trust the new hooks: `SessionStart` and `Stop`. Until you do this, Codex does not start an update. Do this again after an update adds a hook.

## Install only the plugin

The plugin `hb` needs no clone. It has the skills and, in Claude Code, the display area, the task list, the diagrams, and the theme.
The instructions, the statusline, and the Pi extensions need the full setup.

For Claude Code 2.1.337 or later:

```sh
claude plugin install hb --marketplace Harrison-Blair/agents
```

For Codex:

```sh
codex plugin marketplace add Harrison-Blair/agents && codex plugin add hb@harrison-blair
```

Do not add the Codex plugin on a machine that has the full setup. Codex would list each skill two times.

## What you get

Describe your task, and the agent picks a skill that fits. You can also name one: `/hb:interrogate` in Claude Code, or `$hb:interrogate` in Codex.
In Codex, automatic skill selection skips `dispatch`, `guru-patterns`, and `guru-refactor`.

| Skill | Use it when |
| --- | --- |
| `agnostic-skill` | You write or change a skill that must work in more than one agent. |
| `asd-ste100` | A text must have only one possible meaning, such as an error message or an instruction for an agent. |
| `deslop-visual` | A page, slide, chart, or diagram looks like AI output and you want to correct that. |
| `deslop-writing` | An English text reads like AI output and you want to correct that. |
| `dispatch` | You want to give several requests in any sequence. Each request gets its own agent. You approve each plan separately, and a build that breaks your plan stops and asks you. |
| `gh-fix-ci` | You want the agent to wait for the checks of a GitHub pull request and to fix what its change broke. |
| `gh-issue` | You want to save an idea, a bug, or a task as a GitHub issue that an agent can start from later. |
| `gh-summarize-pr` | You open a GitHub pull request, or its title and description are out of date. |
| `guru-patterns` | You want to choose a design pattern for a design problem, or learn that you need none. |
| `guru-refactor` | You want to find weak spots in the structure of your code and refactor them. |
| `herdr-use` | You want the agent to control terminal panes and other agents in Herdr. |
| `interrogate` | You want to explore an idea, get advice, or decide the design and the behavior of a change before work starts. |
| `mermaid` | A diagram explains the answer better than text. |

You also get these parts:

| Part | What it does | How to turn it on |
| --- | --- | --- |
| Display area | In Claude Code, Sidecar automatically opens plans, overviews, reviews, reports, and explanations that you need for a decision or the work beside the chat. When the pane is not on the screen, a line above the prompt says "New to read". | Run `/sidecar` to open the pane yourself. Ask Claude to put other material there. |
| Task list | In Claude Code, open tasks appear above the prompt unless the session uses an API key. New lists need a scratchpad directory and are unavailable in plan mode. | Ask for a list. Claude also starts one for two or more substantial results with separate checks. Each such plan gets its own list. `/band` hides or reveals it. |
| Diagrams | Draws Mermaid diagrams in the terminal in Claude Code. In Pi, it draws Git graphs and class diagrams. | It is on when Python 3.9 or later is installed. |
| [Statusline](statusline/README.md) | Shows facts about the session, such as the model, the context, and the branch. | Setup turns it on. |
| Theme | Adds Urple, a dark Claude Code theme with high contrast. | Run `/theme` and choose "Urple from hb". |
| Instructions | Gives Claude Code, Codex, and Pi the rules in [global/AGENTS.md](global/AGENTS.md). | Setup turns them on. |
| Questions in Pi | Lets Pi ask you a question with options to choose from. | Setup turns it on. |
| Quiet mode | In Claude Code and Pi, each run of tool calls shows as one line, such as "Read 2 files, edited 1 file, ran 2 commands". A call that has not ended shows on a line under it, after an animated icon, such as "⠋ Running 1 command…". In Claude Code that line also shows the hint to run the command in the background. While a Code Mode script runs, Claude Code shows its own line. A text of the agent ends a run. Press ctrl+o to see every row. | Run `/quiet`. Run it again to turn it off. Each agent remembers the choice. |

In Pi, quiet mode does not hide images. Pi draws the images of a tool result, such as a read of a PNG file, outside the tool row.

## Plan and delegate

Start `interrogate` with your goal, your limits, a rough shape of the design, and one real use: who uses it, when, how often, and what comes out. If only the real use is missing, it is the first question. A small change and advice need no real use. The agent tells you what it assumed, names a weakness in your sketch if it finds one, and asks its questions. If you have no idea yet, you get several ways to see the problem.
You decide about technology, structure, stored data, tools, defaults, and each thing that moves or disappears. The agent does not ask about what your request, an earlier answer, or the project already settles.
Choices that are cheap to undo and have low risk come in one list for each round, except technology, structure, stored data, and tools. Each line has the pick of the agent and the other way: you accept all, or you give the numbers of the lines to change.
A thing that the change removes, hides, or makes worse is never in that list. These losses come in a question of their own: you drop all, keep all, or answer for each line. When you compare options for a choice that is costly to undo, each option names what you lose with it.
In each round, what you get and see comes before the technology and the structure. Only a choice that decides if your goal is possible comes earlier.
Each other question about the design or the behavior shows its risk. When a technology, structure, or stored-data choice is costly to undo, you first compare the options and say what matters to you. The recommendation comes after that, with the strongest case against it.
You can stop with findings or advice.

The plan is one page that grows during the interview and stays current during the build. The tasks are at the top. Below them you find the parts of the system, your decisions, each behavior, what goes away, the risks, and the assumptions.
A small change has one visible result and is easy to undo. It gets a short plan and no extra checks, and you can say that it is not small.
Before you approve any other change, separate agents look for hidden assumptions, attack the design, and compare the plan with your own words. The page shows the assumptions and the issues that they found. No assumption is open when you get the approval question. A fact that nobody could check is named there as not proven, and your approval accepts that risk. These checks take more agents and more time. In a session that cannot start agents, the page names the checks that nobody independent did.

Start `dispatch` to give requests in any sequence. It is a front desk: it gives each request to its own agent at once and brings you only questions, blockers, and results. In a session that cannot start agents, it works on one request at a time itself. The mode stays on until you stop it.
Nothing gets built before you approve the plan of that request. On large work, up to three agents can build independent parts at the same time.
If the build needs a choice that is yours, or cannot keep something that you decided, the affected work stops and you get a question. Other work continues.
The result lists each change since your approval and says who decided it. It also names what nobody could check. If a check that must run has no result, the step that depends on it waits for your answer.
If the interview missed a question that it should have asked, or asked one that was unclear or started from a wrong premise, the agent keeps a note about it on your machine, in `~/.agents/missed-questions/`.

When the session can start agents, a separate agent reviews the finished work against the plan that you approved, from a different model family when one is available. A small change that is prose alone, or one line of code with its tests, gets no separate reviewer.
One question before the approval settles the delivery: a pull request with or without a merge, a push, or a local commit. If the branch already has an open pull request, the choices are to update it, with or without a merge, or a local commit.
A merge includes the pull and the installation, when the project has them, the pull request goes to the default branch, and your clone is on that branch with no changes.
After the approval, a chosen merge runs without a new question, unless the result differs from the plan or a check that the merge depends on has no result.

Sidecar opens plans, overviews, reviews, reports, and explanations that you need for a decision or the work, even without either skill. Short answers, progress notes, and questions stay in the conversation unless you ask for the pane.
Without the pane, the agent answers in chat and gives the path to any saved document.

## Update

With the full setup, each agent updates the clone when a session starts and at the end of each turn. An agent loads its skills and extensions before the update at its start ends. So a new session gets the commits that the clone had at the last turn end of an open agent.
When an update gets new commits, Claude Code and Pi show a notice: run `/reload-plugins` in Claude Code or `/reload` in Pi, or restart Codex or Cursor, to load them.
To update by hand, run the command below. It pulls at most about once a minute, so it can skip the pull right after another update.

```sh
~/source/agents/scripts/setup.sh --sync
```

After you move the clone or add another agent, run `scripts/setup.sh` from the clone again.
In PowerShell, start the script this way, and add `--sync` or `--uninstall` at the end when you need it:

```powershell
& "$env:ProgramFiles\Git\bin\bash.exe" "$HOME\source\agents\scripts\setup.sh"
```

If you have only the plugin, update it yourself:

- In Claude Code, run `/plugin`, open the Marketplaces tab, select `harrison-blair`, and choose "Update marketplace". You can turn on auto-update in the same menu.
- For Codex, run `codex plugin marketplace upgrade harrison-blair` in a shell.

## Add your own skills

A skill is a folder with a `SKILL.md` file. The file starts with a `name` and a `description`, as in [this example](plugins/hb/skills/guru-patterns/SKILL.md).

- For all agents on one machine, put the folder in `~/.agents/skills/`. Run the update command above to add it to Claude Code at once.
- For one agent, use `~/.claude/skills/`, `~/.codex/skills/`, `~/.cursor/skills/`, or `~/.pi/agent/skills/`. Other agents can also read these folders.
- For all your machines, fork this repository before you install, and run setup from a clone of your fork. If you already have a clone, run `git remote set-url origin <URL of your fork>` in it. Put the folder in `plugins/hb/skills/`, then commit and push.

[AGENTS.md](AGENTS.md) has the rules and the checks for a change to this repository.

## Uninstall

Close the agents first. An open agent updates the clone at the end of a turn, and that update installs the setup again.

```sh
~/source/agents/scripts/setup.sh --uninstall
```

With Claude Code, the output can say that the plugin stays or is left as it is. Then run the command again in a shell where `claude` and Python work.

The uninstall keeps the clone, your own skills, the documents in `~/.claude/sidecar/`, and the statusline setting in `~/.codex/config.toml`. Put your own setting back there by hand.

If you never ran setup and have only the plugin, run `claude plugin marketplace remove harrison-blair` or `codex plugin remove hb@harrison-blair`.
The first command removes each plugin of that catalog and its saved data.

## Problems

| Problem | Fix |
| --- | --- |
| Updates stopped, with no message. | The clone probably has local changes or commits that block the pull. Run `git pull` in the clone and read the error. |
| Setup says that `harrison-blair` is already added from a different source. | If the source is another clone, run `scripts/setup.sh --uninstall` in that clone. If it is GitHub, run `claude plugin marketplace remove harrison-blair`, which removes each plugin of that catalog and its saved data. Then run setup again. |
| Setup says `claude not on PATH`. | Open a shell in which the command `claude` works, then run setup again. If you do not use Claude Code, ignore the line. |
| Setup leaves your `AGENTS.md` or `CLAUDE.md` untouched. | Setup never replaces your own file. To use the shared instructions, move your file away and run setup again. |
| Setup keeps your custom statusline in Claude Code or Cursor. | Save a copy if you want it back later. Then run `scripts/setup.sh --force` from the clone to replace it. |
| The display area does not open beside the chat. | Make the terminal at least 110 columns wide and run `/sidecar`. On a narrower terminal, `/sidecar` opens it in the full window. |

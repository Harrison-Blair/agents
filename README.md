# agents

This repository gives your coding agents a shared set of skills, instructions, and terminal tools.
It works with Claude Code, Codex, Cursor, and Pi on Linux, macOS, and Windows.
One setup command installs it, and each machine then keeps itself up to date.

## Install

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

- Start each agent once. Setup skips an agent that has no settings folder yet.
- Update Claude Code to 2.1.334 or later. The display area and the task list are tested from that version.
- Install Python 3.11 or later if you want the statusline.

After setup, restart the agents that are open.
In Codex, also run `/hooks` and trust the new hook. Until you do this, a Codex session does not start an update.

## Install only the plugin

The plugin `hb` needs no clone. It has the skills and, in Claude Code, the display area, the task list, the diagrams, and the theme.
The instructions, the statusline, and the Pi extensions need the full setup.

For Claude Code 2.1.334 or later:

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
Codex uses `dispatch`, `guru-patterns`, and `guru-refactor` only when you name them.

| Skill | Use it when |
| --- | --- |
| `agnostic-skill` | You write or change a skill that must work in more than one agent. |
| `asd-ste100` | A text must have only one possible meaning, such as an error message or an instruction for an agent. |
| `deslop-visual` | A page, slide, chart, or diagram looks like AI output and you want to correct that. |
| `deslop-writing` | An English text reads like AI output and you want to correct that. |
| `dispatch` | You want to plan a large goal and have several agents build it. |
| `gh-summarize-pr` | You open a GitHub pull request, or its title and description are out of date. |
| `guru-patterns` | You want to choose a design pattern for a design problem, or learn that you need none. |
| `guru-refactor` | You want to find weak spots in the structure of your code and refactor them. |
| `herdr-use` | You want the agent to control terminal panes and other agents in Herdr. |
| `interrogate` | You want to talk through a plan or a decision before the work starts. |
| `mermaid` | A diagram explains the answer better than text. |

You also get these parts:

| Part | What it does | How to turn it on |
| --- | --- | --- |
| Display area | Shows plans and long documents beside the chat in Claude Code. | Run `/sidecar`, or ask Claude to show a document. |
| Task list | Shows open tasks above the prompt in Claude Code. A session with an API key shows no task list. | Ask for a task list. Claude also starts one for work with several results. `/band` hides or shows it. |
| Diagrams | Draws Mermaid diagrams in the terminal in Claude Code. In Pi, it draws Git graphs and class diagrams. | It is on when Python 3.9 or later is installed. |
| [Statusline](statusline/README.md) | Shows facts about the session, such as the model, the context, and the branch. | Setup turns it on. |
| Theme | Adds Urple, a dark Claude Code theme with high contrast. | Run `/theme` and choose "Urple from hb". |
| Instructions | Gives Claude Code, Codex, and Pi the rules in [global/AGENTS.md](global/AGENTS.md). | Setup turns them on. |
| Questions in Pi | Lets Pi ask you a question with options to choose from. | Setup turns it on. |

## Update

With the full setup, each agent updates the clone when a session starts. To update by hand, run this command, which prints only warnings:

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

A skill is a folder with a `SKILL.md` file.

- For all agents on one machine, put the folder in `~/.agents/skills/`. Run the update command above to add it to Claude Code at once.
- For one agent, use `~/.claude/skills/`, `~/.codex/skills/`, `~/.cursor/skills/`, or `~/.pi/agent/skills/`.
- For all your machines, fork this repository and run setup from a clone of your fork. Put the folder in `plugins/hb/skills/`, then commit and push.

[AGENTS.md](AGENTS.md) has the rules and the checks for a change to this repository.

## Uninstall

```sh
~/source/agents/scripts/setup.sh --uninstall
```

This keeps the clone, your own skills, the documents in `~/.claude/sidecar/`, and the statusline setting in `~/.codex/config.toml`.

If you installed only the plugin, run `claude plugin marketplace remove harrison-blair` or `codex plugin remove hb@harrison-blair`.
Run the first of these also when the uninstall says `claude not on PATH`.

## Problems

| Problem | Fix |
| --- | --- |
| Updates stopped, with no message. | The clone probably has local changes or commits that block the pull. Run `git pull` in the clone and read the error. |
| Setup says that `harrison-blair` is already added from a different source. | Run `claude plugin marketplace remove harrison-blair`, then run setup again. The command uninstalls the plugins of that catalog and deletes their saved data. |
| Setup says `claude not on PATH`. | Open a shell in which the command `claude` works, then run setup again. If you do not use Claude Code, ignore the line. |
| Setup leaves your `AGENTS.md` or `CLAUDE.md` untouched. | Setup never replaces your own file. To use the shared instructions, move your file away and run setup again. |
| Setup keeps your custom statusline. | Run `scripts/setup.sh --force` from the clone to replace it. |
| The display area does not open beside the chat. | Make the terminal at least 110 columns wide and run `/sidecar`. On a narrower terminal, `/sidecar` opens it in the full window. |

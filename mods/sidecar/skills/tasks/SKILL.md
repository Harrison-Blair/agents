---
name: tasks
description: Show task lists above the prompt of USER. Load this skill before work of 3 or more steps, or when USER or a skill asks for a task list.
---

# Tasks

The mod `sidecar` shows task lists in the band above the prompt of USER. Each list is a Markdown file in the folder `band` in the scratchpad directory of the session. The system prompt gives the scratchpad directory.

`USER` is the person who directs the session.

- When the session has no scratchpad directory, make no list.
- Make a list when USER or a skill tells you to. Also make a list for work of 3 or more steps.
- In plan mode, make no list.
- When an agent gave you the path of a list file, change your rows in that file. When that file has a `plan:` line, change your rows in the plan. Make no other list.
- One file is one list. The file name ends with `.md`. The first line is the name of the list, for example `# Tasks`.
- One line is one row: `- [ ] text`. Use `[~]` for a row in progress and `[x]` for a done row.
- Put 2 spaces before a row for each level below the first level.
- To show who does a row, add ` :: agent (model)` at the end of its line. The band shows the agent and the model in two columns.
- A list file can name a plan. Write the line `plan: <path>` below the first line. `<path>` is the absolute path of the plan file and ends with `.md`. Then the band shows the task lines of the section `## Tasks` of the plan. It ignores the rows of the list file.
- In a plan, a row has the same form: `- [ ] text`, `[~]` for a row in progress, `[x]` for a done row, and ` :: agent (model)` at the end.
- For work from an approved plan, the list file has only its first line and the `plan:` line. This rule applies also when this session builds the plan. Each agent changes its rows in the plan. Do not copy the rows of the plan into the list file.
- A row with subrows becomes `[x]` only after its last subrow is `[x]`. Only the agent that made the list makes that change.
- Change a row with an edit of that one line. Do not write the full file again.
- Give the path of the list file to each agent that changes rows in it.
- When the work is complete and reported, write the file with no content. Only the agent that made the list does this.

## Claude Code

- To write a list file with no content, use the Write tool. Do not use a shell command.
- USER can hide the band with the command `/band`. A new list file shows the band again.

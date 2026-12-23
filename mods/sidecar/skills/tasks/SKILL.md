---
name: tasks
description: Show task lists above the prompt of USER. Load for two or more substantial results, a task list that USER requests, or work on an existing list or plan task section.
---

# Tasks

Sidecar shows task lists in the band above the prompt of USER. Each list is a Markdown file in the band folder of the session.

- In Claude Code, the mod `sidecar` shows the band. The band folder is the folder `band` in the scratchpad directory of the session. The system prompt gives the scratchpad directory.
- In Pi, the extension `sidecar` shows the band. The system prompt gives the band folder.

`USER` is the person who directs the session.

## When to show a list

- In Claude Code plan mode or without a band folder, make no list.
- When an agent gave you the path of a list file, change your rows in that file. When that file has a `plan:` line, change your rows in the plan. Make no other list.
- Otherwise, make a list only when USER asks for one or the work has at least two substantial results. Each result must be worth tracking and have its own check for completion. Apply this rule to planning work and again to the work in an approved plan.
- Name the result in each row. Keep questions, decisions, approvals, handoffs, and routine checks out of the list. Keep the row in progress through review and fixes. Add a row only for a separate result. In a plan, a task can have a nested review row with the reviewer and its model. The last row of a plan can be “Integration review”. A review row is not a separate result, so it does not open a list.
- For example, an investigation and a design can each give a useful result. Use “Find why agents open in the wrong workspace” and “Design the workspace placement fix”. Omit “Decision cards 1 to 3”, “Gap finder”, and “Ask USER for approval”.
- Building six boards, reviewing them, and fixing them gives one result. Keep “Build the six boards” as one task in the plan. That task alone opens no list unless USER asks for one.

## List files

- One file is one list. The file name ends with `.md`. The first line is the name of the list, for example `# Tasks`.
- One line is one row: `- [ ] text`. Use `[~]` for a row in progress, `[x]` for a done row, and `[-]` for a row on hold.
- The band sorts the rows of each level by state: in progress, to do, done, on hold. Write the rows in the sequence of the work. Do not move a row when its state changes.
- Put 2 spaces before a row for each level below the first level.
- To show who does a row, add ` :: agent (model, harness)` at the end of its line, for example ` :: reviewer (gpt-6.3-astra, Codex)`. Write the model name without its provider. The band and the plan table show the status, the agent, the model, and the harness in columns. A narrow view leaves out the harness first, then the status.
- When more than one agent does a row, divide their names with a comma and a space, for example ` :: builder-1, builder-2 (opus-5-5, Codex)`. The band and the plan table show one line for each agent. The lines after the first have no mark. They are not tasks.
- A list file can name a plan. Write the line `plan: <path>` below the first line. `<path>` is the absolute path of the plan file and ends with `.md`. Then the band shows the task lines of the section `## Tasks` of the plan. It ignores the rows of the list file.
- A row of a list file can also name a plan. Write the line `plan: <path>` below that row, with 4 spaces before it. While the row is `[~]`, the band shows the tasks of that plan below the row, one level deeper. The count of the list does not include these tasks. A `plan:` line at the start of a line has priority over these lines.
- In a plan, a row has the same form, with the same marks and with ` :: agent (model, harness)` at the end. The plan table keeps the sequence of the plan.
- For work from an approved plan, each agent changes its rows in the plan. Only the coordinator changes a review row. If the work needs a list, reuse the planning list for that work when one exists. Keep only the heading and the `plan:` line. If the work needs no list, clear the finished planning list.
- A row with subrows becomes `[x]` only after its last subrow is `[x]`. Only the agent that made the list makes that change.
- Change a row with an edit of that one line. Do not write the full file again.
- The band reads task changes automatically. Do not reopen a plan to show progress.
- Give the path of the list file to each agent that changes rows in it.
- When the work is complete and reported, write the file with no content. Only the agent that made the list does this.

## Claude Code

- To write a list file with no content, use the Write tool. Do not use a shell command.
- The band shares its top line with the documents of `mcp__sidecar__show` while the pane does not show them. A new list or a change of a list does not take the view from a document.
- USER hides the band with `/band`, documents included. A new list file or a new document shows it again.
- **Show completed** adds finished tasks to all lists for the session. A done task also shows while a task below it at a deeper level is open. A list with all tasks done does not show. The band contains each row of a long list. USER scrolls it with the mouse wheel. A different list starts at its first row.
- Question dialogs and permission prompts show the list in a box above them. The box does not show the tasks of a plan that a row names. A tall question dialog cuts the box top.

## Pi

- With no band folder in the system prompt, make no list. Example: `pi --no-session`.
- To write a list file with no content, use the `write` tool. Do not use a shell command.
- USER hides the band with `/band`. A new list file shows it again.
- **Show completed** adds finished tasks to all lists for the session. A done task also shows while a task below it at a deeper level is open. A list with all tasks done does not show. A long list shows the part around the task in focus.
- USER scrolls a long list with Shift+PageUp and Shift+PageDown. In fullscreen mode, the mouse wheel over the band also scrolls it. Alt+[ and Alt+] show the list before or after the list in view.
- A question dialog shows the band above it. The band then takes at most a third of the terminal rows. In a short terminal, the dialog can take all rows. Then the band does not show, and its keys go to the dialog until the dialog closes.

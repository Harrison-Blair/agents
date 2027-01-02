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
- One line is one row: `- [ ] text`. Use `[~]` for a row in progress, `[x]` for a done row, `[-]` for a row on hold, and `[!]` for a row that needs USER.
- Use `[ ]` for a row that waits for an event, and `[-]` for a row that is stopped for now. When USER must act or a row waits, say what for in the text of the row, for example `- [!] Choose the date format` or `- [ ] Publish the notes after the review`.
- The band keeps the sequence of the file. Write the rows in the sequence of the work. Do not move a row when its state changes: the band marks the change in its place. The name of a row that needs USER is yellow and bold.
- The band shows each row in one line, and cuts a long name. So put the important words first. A done row does not show until USER presses “Show completed”. Exception: it shows while a row nested below it, at a deeper level, is not done. A later row at the same level does not keep it.
- Put 2 spaces before a row for each level below the first level.
- To show who does a row, add ` :: agent (model, harness)` at the end of its line, for example ` :: reviewer (GPT-6.3 Astra, Codex)`. Write the name of the model as a person reads it, for example `Opus 5.6` or `GPT-6.3 Astra`, without its provider. Write no other text after ` :: `. Put a note about the agent in the text of the row.
- The band shows the name, the status, the agent, and the model. A narrow band leaves out the model first, then the status, then the agent. The band does not show the harness. The plan table of the pane also shows the harness.
- When more than one agent does a row, divide their names with a comma and a space, for example ` :: builder-1, builder-2 (Opus 5.6, Claude Code)`. The band and the plan table show one line for each agent. The lines after the first have no mark. They are not tasks. A band with no room for the agents shows one line for the row.
- A list file can name a plan. Write the line `plan: <path>` below the first line. `<path>` is the absolute path of the plan file and ends with `.md`. Then the band shows the task lines of the section `## Tasks` of the plan. The rule for done rows above also applies to these tasks. It ignores the rows of the list file. The list does not show while a row of a different list names the same plan.
- A row of a list file can also name a plan. Write the line `plan: <path>` below that row, with 4 spaces before it. While the row is `[~]` or `[!]`, the band shows the tasks of that plan below it, in the sequence of the plan. The rule for done rows above also applies to these tasks. A row with the arrow `›` opens its plan when USER presses it. A `plan:` line at the start of a line has priority over these lines.
- In a plan, a row has the same form, with the same marks and with ` :: agent (model, harness)` at the end. The plan table keeps the sequence of the plan.
- For work from an approved plan, each agent changes its rows in the plan. Only the coordinator changes a review row. If the work needs a list, reuse the planning list for that work when one exists. Keep only the heading and the `plan:` line. If the work needs no list, clear the finished planning list.
- A row with subrows becomes `[x]` only after its last subrow is `[x]`. Only the agent that made the list makes that change.
- Change a row with an edit of that one line. Do not write the full file again.
- The band reads task changes automatically. Do not reopen a plan to show progress.
- Give the path of the list file to each agent that changes rows in it.
- When the work is complete and reported, write the file with no content. Only the agent that made the list does this.

## Claude Code

- To write a list file with no content, use the Write tool. Do not use a shell command.
- The lists stand below each other, each with its name. A list with all rows done does not show. The first line has the control “Show completed”. It shows or hides the done rows of all lists, and the choice stays for each session and project.
- USER hides the band with `/band`. A new list file, or a new document that is not on the screen, shows it again.
- The band contains each row of a long list. USER scrolls it with the mouse wheel.
- Question dialogs and permission prompts show the lists in a box above them. The box has the first 4 lines of the band without the done rows and the rows below the first level, then a count of the other rows. While the prompt of USER has text, the band shows and the box does not. A tall dialog cuts the box.

## Pi

- With no band folder in the system prompt, make no list. Example: `pi --no-session`.
- To write a list file with no content, use the `write` tool. Do not use a shell command.
- The lists stand below each other, each with its name. A list with all rows done does not show.
- In fullscreen mode, the first line has the control “Show completed”. It shows or hides the done rows of all lists, and the choice stays for each session and project. Regular mode has no control and follows the last choice from fullscreen mode.
- USER hides the band with `/band`. A new list file, or a new document that is not on the screen, shows it again.
- A long band starts at its first row, with `↑ n more` and `↓ n more`. USER scrolls it with Shift+PageUp and Shift+PageDown. While the pane beside the chat shows, these keys scroll the pane. In fullscreen mode, the mouse wheel over the band also scrolls the band.
- A question dialog shows the band above it. The band then takes at most a third of the terminal rows. In a short terminal, the dialog can take all rows. Then the band does not show, and its keys go to the dialog until the dialog closes.

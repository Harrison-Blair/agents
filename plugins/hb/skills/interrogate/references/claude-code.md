# Claude Code document pane

In Claude Code, the pane of the mod `sidecar` shows a document beside the chat. The Claude Code manifest of `hb` declares `sidecar` as a dependency. Use this file when the tool `mcp__sidecar__show` is available. The skills `interrogate` and `coordinate` use it.

## Tools

- Before the first call of `mcp__sidecar__show` or `mcp__sidecar__tabs`, load the skill `sidecar:pane` and follow it. It gives the procedure, the edit rule, the place, and the rules for the tabs.
- `mcp__sidecar__show` puts a Markdown file in a tab of the pane. `mcp__sidecar__tabs` controls the tabs.

## Questions

Use the built-in `AskUserQuestion` dialog when [Ask in rounds](../SKILL.md#ask-in-rounds) permits it. Put related, independent questions in the same call. Claude Code controls navigation and submission. Keep questions, planning rounds, and approval out of the task list.

- Give each question a short header. Put the relevant situation, evidence, and question together in the question text.
- Use two to four short option labels. Mark the recommendation. Describe each consequence and cost in the option's `description`. Explain the recommendation there.
- When an option has a visual comparison, use its `preview` if available. Include the essential difference in the description.
- Leave custom answers, questions, and objections to the built-in text field. Read notes and typed answers before accepting any selection.
- Keep the current document in place. Do not use a new file, tab, or chat copy for a round.

The dialog takes the keyboard and mouse wheel from the pane. A narrow terminal can hide the document. Check that each question makes sense with the pane closed.

For example, suppose setup found two files with local edits. This is one question in a group.

| Field | Text |
| --- | --- |
| Header | Local edits |
| Question | 4. How should setup handle the two files with local edits from the last scan? |
| Label | 1. Keep both (Recommended) |
| Description | Preserves local work without interruption. Setup lists the files to update later. |
| Label | 2. Review each file |
| Description | You choose which changes to keep. Setup pauses twice. |

If USER types "Why replace either file?", explain the reason. Keep the other answers. Revisit this question only if it still matters.

## Plan approval

Follow [Ask for approval](feature-spec.md#ask-for-approval). If the plan needs scrolling, leave the dialog closed. Do the same if the pane is unavailable or the plan's fit is unknown. In chat, give the approval actions and mention `/sidecar` if USER needs it to read the plan. Open the dialog only on request when the tool permits it.

For action 1, load `hb:coordinate` with the Skill tool. Do not read its file with a shell command in its place.

## Plans

- Claude Code can add a prompt text that asks for the plan in `plan-for-review.md`. Unless USER asks for the built-in sidebar, do not write that file. Show the plan in Sidecar.
- The skill `sidecar:pane` gives the title of a plan. Show the plan once. Revise the same file in place.
- A plan has the section `## Tasks` with one line per substantial result. Load `sidecar:tasks` before writing the section. It gives the row format and determines whether the work also needs a list above the prompt. A one-task plan still has this section.
- For a title that starts with `Plan: `, the reply of `mcp__sidecar__show` gives the state of the task list. It gives the number of open tasks, or it says that no task is open, or that the plan has no task list. It counts only the task lines of the section `## Tasks`. A task line in progress (`[~]`) counts as open.
- Edit a task in the plan file. Sidecar refreshes the visible document and the task list automatically. Do not call `mcp__sidecar__show` to refresh the count. That call can reopen the pane or interrupt a search.
- A task line in a fenced code block does not count.

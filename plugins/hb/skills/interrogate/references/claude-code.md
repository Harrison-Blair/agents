# Claude Code

Use this file in Claude Code. The mod `sidecar` shows a document in a pane beside the chat. Use the rules about the pane when the tool `mcp__sidecar__show` is available.

## Tools

- Before the first call of `mcp__sidecar__show` or `mcp__sidecar__tabs`, load the skill `sidecar:pane` and follow it.

## Questions

Use the built-in `AskUserQuestion` dialog when [Ask in rounds](../SKILL.md#ask-in-rounds) permits it. Put related, independent questions in the same call.

- Give each question a short header. Put the situation, the evidence, and the question together in the question text.
- Use short option labels. Mark the recommendation. Give the benefit, the cost, and the reason for the recommendation in the `description`.
- When an option has a visual comparison, use its `preview` if available. Include the essential difference in the description.
- Read notes and typed answers before you accept a selection.

The dialog takes the keyboard and mouse wheel from the pane. A narrow terminal can hide the document. Check that each question makes sense with the pane closed.

## Plan approval

Follow [Ask for approval](feature-spec.md#ask-for-approval). If the plan needs scrolling, leave the dialog closed. Do the same if the pane is unavailable or the plan's fit is unknown. In chat, give the approval actions. Mention `/sidecar` if USER needs it to read the plan.

For action 1, load `hb:dispatch` with the Skill tool. Do not read its file with a shell command in its place.

## Plans

- Claude Code can add a prompt text that asks for the plan in `plan-for-review.md`. Unless USER asks for the built-in sidebar, do not write that file. Show the plan in Sidecar.
- The skill `sidecar:pane` gives the title of a plan. Show the plan once. Revise the same file in place.
- A plan has the section `## Tasks`, also with one task. Load `sidecar:tasks` before you write it. That skill gives the row format and says when the work also needs a list above the prompt. Keep questions, planning rounds, and approval out of the list.
- The reply of `mcp__sidecar__show` gives the number of open tasks of a plan. It counts only the task lines of the section `## Tasks`. A row in progress (`[~]`) and a review row count as open.
- After an edit of a task, do not call `mcp__sidecar__show` again. Sidecar refreshes the document automatically. The call can reopen the pane or interrupt a search.

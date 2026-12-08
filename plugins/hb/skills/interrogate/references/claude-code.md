# Claude Code document pane

In Claude Code, the pane of the mod `sidecar` shows a document beside the chat. The Claude Code manifest of `hb` declares `sidecar` as a dependency. Use this file when the tool `mcp__sidecar__show` is available. The skills `interrogate` and `orchestrate` use it.

## Tools

- `mcp__sidecar__show` puts a Markdown file in a tab of the pane. Give it the absolute `path` of the file and a short `title`. Its description gives the folder for new documents.
- `mcp__sidecar__tabs` controls the tabs. The action `list` gives the open tabs. The action `close` with a `path` closes one tab. The file stays on disk.
- When you edit the file of a tab, the tab gets the new text.

## Replace the document of a round

1. Write the new background document as a new file.
2. Show it with `mcp__sidecar__show`.
3. Close the tab of the old background document with `mcp__sidecar__tabs`, action `close`.

Do not close the tab of a plan.

## One screen

While a question dialog is open, Claude Code sends no wheel and no keys to the pane. The user cannot scroll a long document then. Clicks and drags still reach the pane. Thus a background document fits one screen. For a longer document, the question dialog opens too, when you can call the question tool. [Ask in rounds](../SKILL.md#ask-in-rounds) says when you can call it. Before the dialog opens, tell the user that Esc closes it. After that, the pane scrolls and the command `/sidecar` works. Then the user answers in chat, or says "ask" to open the dialog again.

The tab row uses 5 rows at the top of the pane. In a pane of 92 columns and 45 rows, documents of 33 to 38 source lines fitted. A table row that wraps uses 2 to 4 rows. A flowchart box uses 5 rows.

## Plans

- A plan gets the title `Plan: <plan name>`.
- A plan has the section `## Tasks` with one line `- [ ] <task> :: <agent> (<model>)` for each task. When a task starts, change its line to `- [~] <task>`. When you mark a task as done, change its line to `- [x] <task>`.
- For a title that starts with `Plan: `, the reply of `mcp__sidecar__show` gives the state of the task list. It gives the number of open tasks, or it says that no task is open, or that the plan has no task list. It counts only the task lines of the section `## Tasks`. A task line in progress (`[~]`) counts as open.
- After you mark a task, call `mcp__sidecar__show` again with the same path and title. Its reply gives the new number of open tasks.
- A task line in a fenced code block does not count.

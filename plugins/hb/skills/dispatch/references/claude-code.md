# Claude Code

Read this file only in Claude Code. If the session instructions require a different agent tool, they have priority.

- Start each owner as a background subagent with the Agent tool. Use the ID as its name.
- An owner sends its message with SendMessage to `main`, or as the result at the end of its turn. Send the answer to that same agent with SendMessage, so it keeps its context.
- A subagent cannot open a question dialog. Only the front desk uses `AskUserQuestion`.
- When an owner cannot start a builder, a reviewer or a gap finder, start that agent for it. Give the owner the report.
- For a builder that works alone, get the absolute path of its checkout and the current commit there from the owner. Put both in the brief. The builder checks both before its first change and works only there.
- Start each parallel builder in its own Git worktree. A worktree of the Agent tool can start from the default branch. So get the full commit of the owner's branch from the owner, and put it in the brief. The builder first makes its branch from that commit. It reports the name of its branch.
- When `sidecar:tasks` is available, load it. Its rules decide each list in the band. Keep the backlog in the band, in the list file `0-dispatch.md` in the band folder. Its first line is `# Dispatch`. The band shows its lists in the sequence of the file names, so this list comes first.
  - Each request is one row: `- [~] <ID> <short name>: <state> :: <owner> (<model>, <harness>)`. Write the model name without its provider. Put the words of USER on the next line, after 4 spaces and `> `. The band does not show that line.
  - Use `[ ]` for a request that starts after a named event, and `[-]` for a request on hold. Use `[x]` for a request that is done or stopped, and `[~]` for each other state.
  - When you start an owner, also write the list file `<ID>.md` in the band folder: the line `# <ID> <short name>`, then the line `plan: <plan path>`. The band shows the tasks of that plan.
  - Also write the line `plan: <plan path>` in `0-dispatch.md`, below the row of the request and the words of USER. Put 4 spaces before it. While the row is `[~]`, the list `Dispatch` shows the open tasks of that plan below the row.
  - When a request is done or stopped, write its file `<ID>.md` with no content. When USER ends Dispatch, also write `0-dispatch.md` with no content.
- When `mcp__sidecar__show` is available, load `sidecar:pane` before you show a plan. Show the plan once in the pane. The pane refreshes the same file after edits. Do not reopen it for a task change.
- If the pane is out of view, give USER the instructions from the tool reply. Use your own words for the [full plan in chat](../SKILL.md#questions).
- Write `plan-for-review.md` only if USER asks for the built-in sidebar.

# Claude Code

Read this file only in Claude Code. If the session instructions require a different agent tool, they have priority.

- Start each owner as a background subagent with the Agent tool. Use the ID as its name.
- An owner sends its message with SendMessage to `main`, or as the result at the end of its turn. Send the answer to that same agent with SendMessage, so it keeps its context.
- A subagent cannot open a question dialog. Only the front desk uses `AskUserQuestion`.
- When an owner cannot start a reviewer or a gap finder, start that agent for it. Give the owner the report.
- When `sidecar:tasks` is available, load it. Its rules decide each list in the band. Keep the backlog in one scratch file, not in the band.
- When `mcp__sidecar__show` is available, load `sidecar:pane` before you show a plan. Show the plan once in the pane. The pane refreshes the same file after edits. Do not reopen it for a task change.
- If the pane is out of view, give USER the instructions from the tool reply. Use your own words for the [full plan in chat](../SKILL.md#questions).
- Write `plan-for-review.md` only if USER asks for the built-in sidebar.

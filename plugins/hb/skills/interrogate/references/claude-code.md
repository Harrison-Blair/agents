# Claude Code

## Questions

Follow [Ask in rounds](../SKILL.md#ask-in-rounds). Explain the situation, evidence, consequences and recommendation in chat before `AskUserQuestion`. Keep research and explanations in chat unless USER requests the pane.

- Use a short header and a direct question. Include the situation in a few words.
- Use short labels. Mark the recommendation. Give the essential effect of each choice in its `description`.
- Use `preview` for a helpful comparison when available. Keep the question answerable without it.

The dialog takes the keyboard and mouse wheel from the pane. A narrow terminal can hide the document. Check that USER can answer without the pane or earlier chat.

## Plans

When `mcp__sidecar__show` is available, load `sidecar:pane` for plans, overviews and related reports. Follow it before any call to `mcp__sidecar__show` or `mcp__sidecar__tabs`. Otherwise use the Markdown path and chat. Claude Code can request `plan-for-review.md` in a prompt. Write that file only if USER asks for the built-in sidebar.

- Show the plan once with the title `Plan: <plan name>`. Edit the same file for changes. Do not call `mcp__sidecar__show` for a task edit. It can reopen the pane or interrupt a search.
- When available, load `sidecar:tasks` before you write `## Tasks`. Follow its rules for a separate list for each plan that qualifies. The planner creates and clears each list. Leave questions, rounds and approval out of it.
- For a plan title, `mcp__sidecar__show` counts open rows in `## Tasks` outside code blocks. `[ ]` and `[~]` count as open, including on review rows. `[x]` does not.

## Plan approval

When the harness permits a dialog, give the numbered [approval actions](feature-spec.md#ask-for-approval) in one `AskUserQuestion`. If Sidecar has the plan outside the current view, say that `/sidecar` opens it.

For an approved handoff to agents, load `hb:dispatch` with the Skill tool. Do not read its file with a shell command.

# Claude Code

Read this file only in Claude Code. If the session instructions require a different agent tool, they have priority.

- Start each owner as a background subagent with the Agent tool. Use the name of the owner as the name of the agent.
- An owner sends its message with SendMessage to `main`, or as the result at the end of its turn. Send the answer to that same agent with SendMessage, so it keeps its context.
- A subagent cannot open a question dialog. Only the front desk uses `AskUserQuestion`.
- When an owner cannot start an agent, start it for the owner. Use the brief that the owner wrote. Give the owner the full report. The agents are:
  - Two agents for the [assumption check](../../interrogate/references/design-checks.md#assumption-check).
  - Two agents for the [blind designs](../../interrogate/references/design-checks.md#blind-designs). Do not tell one about the other.
  - The [critic](../../interrogate/references/design-checks.md#critic).
  - A different, fresh agent for the [answer check](../../interrogate/references/design-checks.md#answer-check).
  - Each builder and each reviewer.
- The Agent tool starts only Claude models. So without Hive, tell the owner that only one model family is available. [Missing agents](../../interrogate/references/design-checks.md#missing-agents) says what changes.
- For a builder that works alone, get the absolute path of its checkout and the current commit there from the owner. Put both in the brief. The builder checks both before its first change and works only there.
- Start each parallel builder in its own Git worktree. A worktree of the Agent tool can start from the default branch. So get the full commit of the owner's branch from the owner, and put it in the brief. The builder first makes its branch from that commit. It reports the name of its branch.
- When `sidecar:tasks` is available, load it. Its rules decide each list in the band. Keep the backlog in the band, in one list file: `0-dispatch.md` in the band folder. Its first line is `# Dispatch`. The band shows its lists in the sequence of the file names, so this list comes first. Make no list file for a request.
  - Each request is one row: `- [~] <name> :: <owner> (<model>, <harness>)`. Write the model name without its provider. Write no state after a colon in the name.
  - Below the row, put the words of USER after 4 spaces and `> `. The band does not show that line.
  - When the request has a plan, then put the line `plan: <plan path>`, with 4 spaces before it. Below a row `[~]` or `[!]`, the band shows the tasks of that plan by the rule of `sidecar:tasks` for done rows.
  - `[!]`: USER must answer or act. Say what in brackets after the name: `- [!] Shop cart (approve the plan) :: shop-cart (Opus 5.6, claude)`.
  - `[~]`: an agent works on the request. Use it only then.
  - `[ ]`: the request waits for an event. Say which in brackets after the name: `- [ ] Recipe export (after the merge of Shop cart) :: recipe-export (Opus 5.6, claude)`.
  - `[-]`: the request is on hold. `[x]`: the request is done or stopped.
  - When USER ends Dispatch, write `0-dispatch.md` with no content.
- When `mcp__sidecar__show` is available, load `sidecar:pane` before you show a plan. Show the plan one time for each approval round. The pane refreshes the same file after edits. Do not reopen it for a task change.
- The plan page keeps its path after feedback. This page is the one exception to the rule of `sidecar:pane` for a new round. For the new approval round, call `mcp__sidecar__show` again with the same path and without `replaces`. The page then counts as unread again.
- If the pane is out of view, give USER the instructions from the tool reply. Use your own words for the [full plan in chat](../SKILL.md#questions).
- Write `plan-for-review.md` only if USER asks for the built-in sidebar.

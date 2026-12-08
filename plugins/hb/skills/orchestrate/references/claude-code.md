# Claude Code ledger

In Claude Code, the mod `sidecar` shows task lists above the prompt. Use this file when the skill `sidecar:ledger` is available. Load that skill first. It gives the ledger folder of the session and the form of a list file.

## The list of a plan

Each plan has its own list file. Two plans can be active at the same time.

1. When the user approves a plan, write the list file of that plan in the ledger folder. The file name is `tasks-<subject>.md`. `<subject>` is the subject of the plan in 1 to 3 words, in lower case, with hyphens. The first line is `# Tasks: <subject>`. The second line is `plan: <path>`, with the absolute path of the plan file. For example, `tasks-ledger.md` has the first line `# Tasks: ledger`. Write no rows in the list file. The band shows the rows of the section `## Tasks` of the plan.
2. In **Known facts** of each task spec, give the path of the plan and the path of the list file. Also give the rows of the worker in the plan. Also give the two rules for a shared file of [task-spec.md](task-spec.md). The two rules apply to the plan.
3. Each review round and each fix round is a subrow under its task: `  - [ ] Review round 1 :: <agent name> (<model>)`. Add the subrow of a round before the round starts.
4. Builders mark their own rows in the plan. A builder changes its row to `[~]` when its work starts, and to `[x]` when its work is done. You mark the review rows: `[~]` when the reviewer starts, and `[x]` when the round ends.
5. A task row becomes `[x]` after its last subrow is done. You mark it when the task is done, as the orchestrate skill says.
6. Each row ends with ` :: <agent name> (<model>)`. When a different agent or model does the row, change the note.
7. After the completion report of the plan, write the list file of that plan with no content. Use the Write tool. Do not use `rm`. Do not change the list file of a different plan.

## The plan and the list

- The plan holds the rows. The list file of the plan has only its first line and the `plan:` line.
- In the section `## Tasks` of the plan, use `- [ ]`, `- [~]`, and `- [x]`. The reply of `mcp__sidecar__show` counts `[~]` as an open task.

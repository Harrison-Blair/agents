# Claude Code band

In Claude Code, the mod `sidecar` shows task lists above the prompt. Use this file when the skill `sidecar:tasks` is available. Load that skill first. It gives the band folder of the session and the form of a list file.

## The list of a plan

Each plan has its own list file. Two plans can be active at the same time.

1. When the user approves a plan, write the list file of that plan in the band folder. The file name is `tasks-<subject>.md`. `<subject>` is the subject of the plan in 1 to 3 words, in lower case, with hyphens. The first line is `# Tasks: <subject>`. The second line is `plan: <path>`, with the absolute path of the plan file. For example, `tasks-band.md` has the first line `# Tasks: band`. Write no rows in the list file. The band shows the rows of the section `## Tasks` of the plan.
2. In **Known facts** of each task spec, give the path of the plan and the path of the list file. Also give the rows of the worker in the plan. Also give the two rules for a shared file of [task-spec.md](task-spec.md). The two rules apply to the plan.
3. Each review round and each fix round is a subrow under its task, for example `Review round 1`. Write it in the row form of the skill `sidecar:tasks`, with the agent name and the model. Add the subrow of a round before the round starts.
4. Each change of a row has one writer and one time. In the sequence of the work:
   1. The builder changes its task row to `[~]` when its work starts. A builder does not change its task row to `[x]`.
   2. You change the subrow of a review round to `[~]` when the reviewer starts, and to `[x]` when the round ends.
   3. The builder changes the subrow of a fix round to `[~]` when the round starts, and to `[x]` when it sends the report of the round.
   4. You change the task row to `[x]` when the task is done, as the orchestrate skill says. Do this only after its last subrow is `[x]`.
5. Each row names its agent and its model, as the skill `sidecar:tasks` says. When a different agent or model does the row, change the note.
6. After the completion report of the plan, write the list file of that plan with no content. Use the Write tool. Do not use `rm`. Do not change the list file of a different plan.

## The plan and the list

- The plan holds the rows. The list file of the plan has only its first line and the `plan:` line.
- The rows of the section `## Tasks` of the plan have the row form of the skill `sidecar:tasks`. The reply of `mcp__sidecar__show` counts a row in progress as an open task.

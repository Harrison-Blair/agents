# Claude Code ledger

In Claude Code, the mod `sidecar` shows task lists above the prompt. Use this file when the instructions of the session have the section "Ledger". That section gives the ledger folder of the session and the form of a list file.

## The list of a plan

Each plan has its own list file. Two plans can be active at the same time.

1. When the user approves a plan, write the list file of that plan in the ledger folder. The file name is `tasks-<subject>.md`. `<subject>` is the subject of the plan in 1 to 3 words, in lower case, with hyphens. The first line is `# Tasks: <subject>`. For example, `tasks-ledger.md` has the first line `# Tasks: ledger`. Write one row for each task of the plan, in the sequence of the plan.
2. In each task spec, put the path of the list file of the plan and the rows of the worker in **Known facts**. Also give the two rules for a shared file of [task-spec.md](task-spec.md).
3. When a task starts, change its row in the list file of the plan to `[~]`. Add ` :: <agent name> (<model>)` at the end of the row.
4. When a task is done, change its row to `[x]`. Also mark the task in the plan.
5. After the completion report of the plan, write the list file of that plan with no content. Use the Write tool. Do not use `rm`. Do not change the list file of a different plan.

## The plan and the list

- In the plan, use only `- [ ]` and `- [x]`. Sidecar does not count `[~]` as a task.
- A task in progress has `[~]` only in the list file of its plan. Its line in the plan keeps `- [ ]` until the task is done.

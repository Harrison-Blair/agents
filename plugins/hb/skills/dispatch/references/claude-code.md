# Claude Code task lists

Use the [plan rules](../../interrogate/references/claude-code.md#plans) of interrogate.
When `sidecar:tasks` is available, load it first. It gives the band folder, list format and task rules.
Without it, keep the plan rows and ordinary task tracking.

## One list per qualifying plan

The planner applies the list rule separately to each approved plan:

- In Claude Code plan mode or without a scratchpad directory, make no list.
- Otherwise, use a list if USER asks or the plan has at least two substantial results with separate checks.
- Do not count questions, approvals, reviews or fixes as separate results. Clear a finished planning list if the plan needs none.

Only the planner creates, reuses or clears a list. Reuse the planning list for the same work when possible.
Otherwise create `tasks-<subject>.md` in the band folder. Use a distinct subject of one to three lowercase words with hyphens.
Write only `# Tasks: <subject>` and `plan: <path>` on separate lines. Use the absolute Markdown path of that plan.
Never combine plans in one list.

## Task rows

Give workers the plan path, their row and the list path if one exists. Workers make no lists.
Edit only the assigned line in `## Tasks` of the plan. Follow the [row handoff](coordinator.md#task-rows):

1. The builder marks the task `[~]` at the start. Keep it open through checks, review and fixes.
2. Only the coordinator changes review rows. The planner does this when it acts as coordinator.
3. For each parent row, the planner waits for the coordinator to report success for that task.
   When the planner acts as coordinator, it checks success directly.
   Only the planner marks the parent `[x]`, and only after all its review rows show `[x]`.

The open count includes `[ ]` and `[~]` rows, also review rows.
A completed review with its parent still `[~]` leaves one open row for that task.
Check that the last completion leaves zero open rows. Do not reopen the pane for progress.

After completion and its report, or on a [stop](../SKILL.md#stop), clear only that plan's list if one exists.
Use the Write tool to give the list file empty content. Keep the plan.

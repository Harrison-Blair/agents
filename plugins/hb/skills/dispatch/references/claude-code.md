# Claude Code band

In Claude Code, the mod `sidecar` shows task lists above the prompt. Use this file when the skill `sidecar:tasks` is available. Load that skill first. It gives the band folder of the session and the form of a list file.

## The list of a plan

The planner does steps 1 and 4. The coordinator does steps 2 and 3.

Apply the list rule of `sidecar:tasks` when USER approves the plan. Keep a single result in the plan alone unless USER asks for a list. Each plan that needs a list has its own file.

1. If the plan needs no list, clear any finished planning list for this work. Otherwise, reuse that list or create `tasks-<subject>.md` in the band folder. Use 1 to 3 lower-case words with hyphens for `<subject>`. Write only `# Tasks: <subject>` and then `plan: <path>` with the absolute path of the plan.
2. In **Known facts** of each task spec, give the worker the plan path, its row, and the list path if one exists. Include the shared file rules of [task-spec.md](task-spec.md). Workers make no lists.
3. The builder marks the task `[~]` at the start. Keep the same row and owner through review and fixes. If ownership changes, update the agent and model. Only the coordinator marks the task `[x]` after all checks and reviews pass. The coordinator changes the review row, as [Task rows](coordinator.md#task-rows) of dispatch describes.
4. When the end message of the coordinator arrives, before the completion report, clear only the list file for this plan, if one exists. Use the Write tool to give it empty content.

## The plan and the list

- The rows of the section `## Tasks` of the plan have the row form of the skill `sidecar:tasks`. The reply of `mcp__sidecar__show` counts a row in progress as an open task.

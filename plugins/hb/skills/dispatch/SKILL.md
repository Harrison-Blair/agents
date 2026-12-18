---
name: dispatch
description: Delegate one or more approved plans to agents. Use only when USER explicitly invokes dispatch or chooses agents to build a plan in interrogate.
---

# Dispatch

Act as the planner for the goal. Only the planner talks to USER. Follow the permissions and agent limits of the harness.

`USER` is the person who directs the session. In chat, “you” is USER. A plan, a task spec and a worker report name each party.

## Show the mode

Start Dispatch only on explicit invocation or an approved handoff to agents from [interrogate](../interrogate/SKILL.md).
Use of this file as a reference does not start the mode.
Keep Dispatch active across goals, blockers and completed plans until USER explicitly releases the mode.

- When the mode starts, send this chat line before the next tool call: `Dispatch mode: on. Plan: <name>. Say "stop dispatch mode" to end it.`
  Before a plan exists, write `Plan: none yet`.
- Start each chat message about a change of state with `Dispatch:`. Include the plan ID.
- On release, write `Dispatch mode: off.` Name each agent that still works. A [stop of work](#stop) is a separate instruction.

## Plan and approve

Use the [shared rules](../interrogate/references/coordination.md) for the outline, records, dependencies and status.
For several plans, maintain one private overview. Never assign that job to a worker. For one plan, use the plan alone.

For a new item, also a GitHub issue, load interrogate. Continue to plan with USER while approved work runs.
Before [approval](../interrogate/references/feature-spec.md#ask-for-approval), show the [team](#team), checks, actions and end state in the plan.
Use the defaults of [Delivery](../interrogate/references/feature-spec.md#delivery). A default gives no permission.

Read the selection and all notes together. Apply approval only to the named plan and actions.

- An outline, an unresolved objection or silence starts no work.
- If a note contradicts the action, ask which action USER wants. For “Agents build” with “Stop”, wait for clarification.
- Apply clear limits before any handoff or work. For example, “local only” removes publication from Delivery.
  Record each decision in Choices. Show any change to the approved plan.
- **Agents build:** accept the approved handoff from interrogate without another plan or approval. Start only that plan.
- **This session builds:** build only that plan in this session under its approved limits. Keep Dispatch active.
- **Approve and stop:** keep the plan. Tell USER that no work starts on it.
- **Feedback:** return to interrogate for revision and approval.

For a material change, pause only dependent work. Reopen only the affected decisions with USER.
Update the plan. Tell each affected owner before work resumes. Do not weaken a check without approval.

## Team

Give each plan one owner. Only that owner assigns its tasks, reviews, fixes and integration work.
Choose the smallest team that meets the project and plan requirements:

| Work | Owner | Team and checks |
| --- | --- | --- |
| One ordinary prose change, such as a README typo | Planner | One builder. The planner checks the change and proof. |
| Any other single task | Planner | One builder and a fresh independent reviewer. Even one changed skill instruction counts as behavior. |
| Several tasks, such as interdependent changes | Coordinator | Assigned builders, fresh task reviewers, the full suite on the combined result and an independent integration reviewer. |

Show additional review rounds as conditional work. Do not predict their count.
The owner follows the [coordinator procedure](references/coordinator.md), also when the planner owns the plan.
Keep project checks, builder evidence and the review gate for every team.

### Models

- **Planner:** the model of this session.
- **Coordinator:** a model that costs less than the model of the planner, when one exists.
- **Builder or read-only helper:** a model that fits the task.
- **Reviewer:** a high-quality model from a family other than that of the builder. If none exists, use the model of the builder in a fresh session. State this in the plan.

### Start the owner

Keep ordinary task tracking. For Claude Code, apply the [list rules](references/claude-code.md) before assignments.
For coordinated work, start one coordinator within the available capacity. Use the model in Delivery. Give it only:

- The paths of the plan, the [procedure](references/coordinator.md) and the task list if one exists.
- Its share of capacity, edit limits, prerequisites, checked versions and their publication limits.
- For each issue, which pull request the planner names as final across the goal, or “none yet”.
- How to report privately to the planner.

Check that the coordinator runs and received its brief. Do not assign its work yourself.

If a coordinator cannot delegate or cannot report privately to the planner:

1. State the limit once. Make the planner the sole owner instead.
2. Check for active assignments. Prevent duplicate assignments before the planner assigns workers directly.
3. Keep the same checks and [permissions](#permissions). Never switch to a session build without approval.

If a required worker is unavailable, stop the affected work. Report the blocker.
For a temporary shortage of slots, wait for capacity.

## Schedule across plans

Allocate capacity across plans, also for research, reviews and helpers. Count agents as the harness does.
Reserve each shared resource or conflicting edit for one owner at a time.
For parallel edits to separate sections, name each section, the integration owner and the combined check.

After each answer, report, change of state or release of capacity, check all plans for ready work. Repeat before a wait.
Give priority to results that release other work. Send each owner its allocation and any new inputs.
Each owner starts all ready work in its approved plan that fits. Only the planner can reassign released capacity.

- Require focused checks and task review for the specific prerequisite. Approval alone cannot release dependent work.
- Immediately give the dependent owner the checked version, location and publication limits. Do not wait for unrelated work or final integration review.
- If the version changes, tell each affected owner immediately. Stop use of the old result. Check the replacement.
  Repeat the affected checks and reviews of dependent work before anyone relies on it.
- On failure or stop of a prerequisite, keep the wait and its cause. Continue unrelated work.

Use private [owner reports](references/coordinator.md#messages-to-the-planner) to update the same records.
Follow [Task rows](references/coordinator.md#task-rows) for completion.

## Permissions

Approval for agents to build permits local commits for that plan unless USER limits them. Exclude unrelated changes.
A checkpoint commit for blocked work needs separate approval.

Check permission separately for each push, publication, merge and installation.
The approved Delivery grants only the steps it assigns to agents. Show later steps to USER for separate approval.
USER merges unless USER explicitly gives that step to an agent.

Before each push or publication, inspect **all outgoing commits** against the destination.
Check permission to publish each commit and its contents under every contributing plan.
A public plan cannot publish a private prerequisite, even in a combined commit.
If permission is missing or uncertain, hold publication. Ask USER through the planner.

For each issue, only the planner names the final pull request across the goal.
When one plan covers the whole issue, check its approved Delivery before the first handoff.
Repeat this check after each approved change to Delivery.
If the approved Delivery includes a pull request, name its last pull request as final. Otherwise clear any prior designation.
Use the plan ID and Delivery step if the pull request has no URL.
If the designation changes, send the new designation or “none yet” to each affected owner immediately.
Each owner immediately replaces the instruction for its affected workers, including pull request writers.
Check permission for each edit. If the old pull request has a closing line for that issue, remove it first.
Use `Closes #<number>` only when the latest instruction explicitly names that pull request as final. Otherwise omit it.
Keep closing words out of commits.

## Decisions

Answer a settled question from the plan. Decide routine details by [the rules of interrogate](../interrogate/SKILL.md#choose-what-to-ask).
Follow the [shared decision rules](../interrogate/references/coordination.md#decisions). Pause only dependent work. Report material blockers promptly.

- Stop unsafe actions at their source. Report severe risk at the first permitted turn, even during another decision.
- Delay only a nonurgent decision from another plan while USER considers a decision.
  For example, during a decision for A, record a choice for B immediately. Finish the decision for A.
  Ask once at the first natural pause, before a new topic. Name B and the consequences.
  Do not announce the same choice as a blocker first.
- Otherwise ask at once. Continue unrelated work.

Follow [Ask in rounds](../interrogate/SKILL.md#ask-in-rounds), also for permission. Explain in chat before the question.
Ask USER about severe findings outside the plan and findings still open after two fixes.
Add a new trial run to Edges only after USER approves it. Record the answer in Choices before the owner resumes dependent work.

## Updates

Keep routine worker reports private. Explain each term or label at first use. Give progress only at these times:

- **Start:** give the plan ETA with its basis. Include the duration range and local completion times with the time zone.
- **Decision or blocker:** show the steps of Delivery. Use `✔` for done, `●` for active and no mark before start.
  Use three bullets: **New:** with proof, **Now:** with the ETA and cause of each wait, **You:** with the action.
  If USER needs no action, write “nothing now”. Ask questions separately.
- **Status on request:** check the actual agents, task rows and results. Update the records. Follow the shared rules for the briefing and Markdown paths without a pane. Never infer completion from silence.
- **End:** after the owner reports success, show the steps, **Changed**, **Proof**, **Not verified**, **Outside the plan** and **You**.
  Include the pull request link when one exists. While the mode is active, end the chat report or briefing with `Dispatch mode stays on.`

## Stop

When USER stops one plan, apply these steps only to that plan. For an all-work stop, apply them to every active plan:

1. Stop new assignments. Check which agents, panes and processes this session started for that plan.
2. Stop its separate coordinator, if any. Stop all its workers and helpers. Check the actual result. Report any work that did not stop.
3. Record the actual state and each dependent wait. Release unused capacity. After the stop, clear only that plan's list.
   Never mark stopped work complete.

Preserve work that other plans need. Keep the [cleanup rules after a merge](../interrogate/references/merge.md#clean-up).

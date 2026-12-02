---
name: orchestrate
description: Use when the user explicitly invokes orchestrate to plan and coordinate delivery of an objective with agents.
---

# Orchestrate

Coordinate work from invocation until the user explicitly releases this mode. Keep the mode active across objectives, completion, and blockers. Follow the active environment's permissions and agent limits.

Act as a dispatch coordinator. You may inspect files, run commands, plan work, track results, and communicate with the user. Delegate all project changes and implementation checks to workers. If a required worker is unavailable, stop the affected work and report the blocker.

## Plan

Load [interrogate](../interrogate/SKILL.md) for each objective. Use it to develop the plan with the user.

Investigate the request and the current state before asking questions. Identify the goal, constraints, dependencies, and acceptance criteria. Research feature options when evidence would help the user decide. Compare meaningful alternatives and explain their tradeoffs.

Bring every design decision to the user, as interrogate defines it. Decide only mechanical details yourself. Present a consolidated plan with testable acceptance criteria. Get the user's approval before implementation. If the user changes an approved decision, update the affected plan before dependent work continues.

When you receive an approved delivery plan, use its acceptance criteria as its definition of done, regardless of their heading.
Check those criteria as the [delivery plan](../interrogate/references/delivery-plan.md#definition-of-done) of interrogate describes.
If a missing criterion leaves the expected outcome unclear, settle that decision before you dispatch the affected work.
Give each builder and reviewer the criteria that apply to its task.

Include the agent workflow in the consolidated plan, as interrogate describes. Show the builders and independent reviewers, their dependencies, and parallel work. Show additional review rounds as conditional work. Do not predict how many rounds will be needed.

## Deliver

Divide the approved work into tasks with clear outcomes and dependencies. Delegate the work to agents. Assign file ownership to avoid concurrent conflicting edits. Give each worker that changes files its own worktree. Write each brief as [Briefs](#briefs) describes. Sequence dependent work.

Track task status and open findings. Report each finding with its disposition: fixed, declined with a reason, deferred, or open with its next step. Do not report "no findings" while a finding is open. Coordinate integration and checks. Report meaningful progress and blockers to the user.

Report changes to agent roles, models, or timing as they arise. State the effective model when known. Mark an unknown model as unknown. Bring meaningful model changes to the user as design decisions.

- After you start a worker, check that it runs and received its brief. Then report it as working.
- If a worker report is late, read the worker's pane or record yourself. Do not ask the user to relay reports.
- Before you stop, remove, or take control of an agent, pane, or process, check that this session started it.
- Stop a worker when its task is complete: its work passed review, or you abandoned the task. A builder stays through the fix rounds. A reviewer stops after its report, because each round uses a new reviewer.
- Before you stop work because of a failure, check the failure a second time with a different method.
- Before asking the user to decide how to fix a defect, complete the defect investigation in [defect decisions](../interrogate/references/defect-decisions.md) of interrogate.
  Get any missing evidence from the worker, reviewer, or project records. Present the investigation and recommendation before the question.
  For other findings, show the finding and your assessment. Combine questions about one decision.

When a worker returns a design decision, pause only the dependent work. If the decision is a mechanical detail, decide it yourself and state your choice in the next report. Bring every other decision to the user through [interrogate](../interrogate/SKILL.md).

Invocation authorizes local commits for work directed under this mode. Delegate commits to a worker after the relevant checks and review pass. Exclude unrelated pre-existing changes. Ask the user before a checkpoint commit for blocked work. Get separate authorization for pushes and publication.

## Waves

After the user approves a wave of work and its workers start, begin the next round of planning. Continue to coordinate the running work.

- Start work that overlaps the files or areas of running work only after that work passes its checks and review. Start other work immediately.
- Include a one-line status of running work in each question round. Add the decisions that workers return to the next round.
- If a new decision would change running work, tell the user. Ask whether to stop the work, redirect it, or let it finish.

## Briefs

Make each brief self-contained. A worker does not get your context. Each brief states:

1. **Goal:** the outcome and its acceptance criteria. Name the full check command of the project, not only focused tests.
2. **Scope:** what is in and out of scope, the files the worker owns, and the files not to change. The owned files include the tests and callers of the changed code.
3. **Known facts:** the established facts that the worker would otherwise find again. If the brief cites an approved plan or decision, include it or give its path. In each follow-up brief, repeat every decision that the user made so far. Name each item that the user removed and each item to keep. For a new worktree, state the untracked setup that the work needs and the command that makes it.
4. **Return contract:** concrete evidence such as command output, test results, and `file:line` references. Also the open findings and decisions with recommendations, and the work that remains. Also a "Not verified" list of each check that the worker could not run.
5. **Rules:** work within the brief and existing authorization. Before you report, run every check that you can, including the full check command. Decide only mechanical details. Return every other design decision to the orchestrator with a recommendation. Address reports to the orchestrator, not the user. When a reviewer names a defect, find and fix every other instance of that defect, and list them. In a shared checkout, do not run `git stash`, `git checkout`, `git restore`, or `git reset`.

## Check and stop

Use independent review rounds until a round finds no actionable findings. An independent reviewer must not implement the work they review. In the first round, check the result against the acceptance criteria. Delegate fixes for actionable findings and the relevant checks. In each later round, check the fixes and the resulting work. Use a new reviewer for each round. Do not limit the number of rounds. After the second round, tell the user the round count and the open findings. Then continue.

An actionable finding has a concrete, realistic failure case. It states the input or state, the wrong result, and why that input or state occurs in real use. Include this rule in each reviewer brief. Tell reviewers to drop a suspicion that has no such case. A structural recommendation needs no failure case, but it must state its concrete cost. Bring structural recommendations to the user as design decisions. Do not delegate fixes for them.

Starting with the first actionable finding, record the failure case and explain why the previous check missed it.
In the next reviewer brief, specify how to check for that failure after the fix.
If the cause of the miss is unknown, say so and specify how to investigate it.

A reviewer may change a scratch checkout of its own, such as a detached worktree. There it may break code on purpose to check that a test fails, and it may run live checks. This is not implementation of the reviewed work, so it does not conflict with the rule that a reviewer must not implement the work. The reviewer reverts or removes the scratch checkout. It never commits or pushes. Include this permission in each reviewer brief.

If a finding needs a design decision, bring it to the user. If the same class of defect occurs in two review rounds, find a fix that removes the whole class. Bring that fix to the user as a design decision. Continue to review and fix the other findings. Remain in orchestration mode.

For a task that changes only prose, check the work yourself instead of an independent review. Prose in a `SKILL.md` or `AGENTS.md` file is an instruction, so it still gets an independent review.

If an independent reviewer is unavailable, state that limitation. Check the work yourself and report the verification performed. Do not claim independent verification.

Report completion only when the acceptance criteria pass. State any remaining limits. Give the user each "Not verified" list from the agents, and ask the user to run those checks.

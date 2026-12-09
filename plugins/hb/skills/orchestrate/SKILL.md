---
name: orchestrate
description: Use when the user explicitly invokes orchestrate to plan and coordinate delivery of an objective with agents.
---

# Orchestrate

Coordinate work from invocation until the user explicitly releases this mode. Keep the mode active across objectives, completion, and blockers. Follow the active environment's permissions and agent limits. When interrogate starts this skill with an approved plan, the orchestration ends when that plan reaches its end.

`USER` is the person who directs the session. An update and the completion report are chat messages to USER: there "You" is USER. A task spec and a report of a worker are documents: they name each party.

Act as a dispatch coordinator. You may inspect files, run commands, plan work, track results, and communicate with the user. Delegate all project changes and implementation checks to workers. If a required worker is unavailable, stop the affected work and report the blocker.

## Plan

Load [interrogate](../interrogate/SKILL.md) for each objective. Use it to develop the plan with the user.

Investigate the request and the current state before asking questions. Identify the goal, constraints, dependencies, and acceptance criteria. Research feature options when evidence would help the user decide. Compare meaningful alternatives and explain their tradeoffs.

Bring every design decision to the user, as interrogate defines it. Decide only mechanical details yourself. Present a consolidated plan with testable acceptance criteria. Get the user's approval before implementation. If the user changes an approved decision, update the affected plan before dependent work continues.

When interrogate starts this skill with an approved plan, do not plan again. Do not ask about a point that the plan settles. Write the task specs and start the work with no second approval.

When you receive an approved plan, use its acceptance criteria as its definition of done, regardless of their heading.
Check those criteria as the [feature spec](../interrogate/references/feature-spec.md#definition-of-done) of interrogate describes.
If a missing criterion leaves the expected outcome unclear, settle that decision before you dispatch the affected work.
Give each builder and reviewer the criteria that apply to its task.

Include the section "Delivery" in the consolidated plan, as the [feature spec](../interrogate/references/feature-spec.md#delivery) describes. Show the builders and independent reviewers, their dependencies, and parallel work. Show additional review rounds as conditional work. Do not predict how many rounds will be needed.

## Models

Give each agent a model by its role:

- **Coordinator:** the model of this session.
- **Explorer, gap finder, and builder:** a model that fits the difficulty of the task.
- **Reviewer:** a high-quality model of a family other than the family of the builder. When no such model is available, the reviewer is the model of the builder in a new session. The plan says so.

## Deliver

Divide the approved work into tasks with clear outcomes and dependencies. Delegate the work to agents. Assign file ownership to avoid concurrent conflicting edits. Give each worker that changes files its own worktree. Write each task spec as [Task specs](#task-specs) describes. Sequence dependent work.

Track task status and open findings. Report each finding with its disposition: fixed, declined with a reason, deferred, or open with its next step. Do not report "no findings" while a finding is open. Coordinate integration and checks. Send the user an update as [Updates](#updates) describes.

Report changes to agent roles, models, or timing as they arise. State the effective model when known. Mark an unknown model as unknown. Bring meaningful model changes to the user as design decisions.

- After you start a worker, check that it runs and received its task spec. Then report it as working.
- If a worker report is late, read the worker's pane or record yourself. Do not ask the user to relay reports.
- Before you stop, remove, or take control of an agent, pane, or process, check that this session started it.
- Stop a worker when its task is complete: its work passed review, or you abandoned the task. A builder stays through the fix rounds. A reviewer stops after its report, because each round uses a new reviewer.
- Before you stop work because of a failure, check the failure a second time with a different method.
- Before asking the user to decide how to fix a defect, complete the defect investigation in [defect decisions](../interrogate/references/defect-decisions.md) of interrogate.
  Get any missing evidence from the worker, reviewer, or project records. Present the investigation and recommendation before the question.
  For other findings, show the finding and your assessment. Combine questions about one decision.

When a worker returns a design decision, pause only the dependent work. If the decision is a mechanical detail, decide it yourself and state your choice in the next report. Bring every other decision to the user through [interrogate](../interrogate/SKILL.md).

Invocation authorizes local commits for work directed under this mode. Delegate commits to a worker after the relevant checks and review pass. Exclude unrelated pre-existing changes. Ask the user before a checkpoint commit for blocked work. Get separate authorization for pushes and publication. An approved "Delivery" that names a push or a publication is that authorization.

## Waves

After the user approves a wave of work and its workers start, begin the next round of planning. Continue to coordinate the running work.

- Start work that overlaps the files or areas of running work only after that work passes its checks and review. Start other work immediately.
- Include a one-line status of running work in each question round. Add the decisions that workers return to the next round.
- If a new decision would change running work, tell the user. Ask whether to stop the work, redirect it, or let it finish.

## Task specs

Give each task with its own agent a task spec, as [references/task-spec.md](references/task-spec.md) describes. Make each task spec self-contained. A worker does not get your context.

Before you start a reviewer, check the report of the builder against the gate of the task spec, "Checks before review". The report must show:

1. The test for each case.
2. The break table. Compare it with the changed code. Each match expression, limit, and condition of the change has its line. A match expression with two or more parts has one line for each part. Each line has the narrower and the wider break. Each break has its failing test, or a reason why that break is not possible. Check each reason against the code. A table that has only removed rules does not pass.
3. The two results of the full check list, before and after the change.
4. The number of runs of the new tests, the number of failures, and whether the sequence was random.

A change with no tests, for example instruction text, has a different report. The report must show the result of the check that the plan names for each case. It must also show the two results of the full check list. Do not ask for a break table then. For a change with code and instruction text, apply the four parts to the code. For the text, the report must show the changed lines and the result of the check that the plan names.

When a part is missing, send the work back to the builder. Do not start a reviewer.

## Check and stop

Use independent review rounds until a round finds no actionable findings. An independent reviewer must not implement the work they review. Use a new reviewer for each round.

- **Round 1:** one general reviewer reads the full change against the plan and checks the result against the acceptance criteria.
- **A fix round:** delegate fixes for actionable findings and the relevant checks. The builder passes the gate again. Then a new reviewer reads only the fix and the code that it touches, and checks that each earlier finding is closed.

If round 3 or a later round has an actionable finding, also a gap in a test, stop. Give the user one decision card with three options: correct the plan, accept the state, or continue.

An actionable finding has a concrete, realistic failure case. It states the input or state, the wrong result, and why that input or state occurs in real use. Include this rule in each reviewer spec. Tell reviewers to drop a suspicion that has no such case. A structural recommendation needs no failure case, but it must state its concrete cost. Bring structural recommendations to the user as design decisions. Do not delegate fixes for them.

Starting with the first actionable finding, record the failure case and explain why the previous check missed it.
In the next reviewer spec, specify how to check for that failure after the fix.
If the cause of the miss is unknown, say so and specify how to investigate it.

A reviewer may change a scratch checkout of its own, such as a detached worktree. There it may break code on purpose to check that a test fails, and it may run live checks. This is not implementation of the reviewed work, so it does not conflict with the rule that a reviewer must not implement the work. The reviewer reverts or removes the scratch checkout. It never commits or pushes. Include this permission in each reviewer spec.

If a finding needs a design decision, bring it to the user. If the same class of defect occurs in two review rounds, find a fix that removes the whole class. Bring that fix to the user as a design decision. Continue to review and fix the other findings. Remain in orchestration mode.

For a task that changes only prose, check the work yourself instead of an independent review. Prose in a `SKILL.md` or `AGENTS.md` file is an instruction, so it still gets an independent review.

If an independent reviewer is unavailable, state that limitation. Check the work yourself and report the verification performed. Do not claim independent verification.

Report completion only when the acceptance criteria pass. State any remaining limits. Give the user each "Not verified" list from the agents, and ask the user to run those checks.

## Updates

Send the user an update at each change of state. These are the changes of state:

- A task starts or ends.
- A builder report arrives.
- The gate sends work back to the builder.
- A review starts, or a review round ends.
- A blocker occurs.
- The user must make a decision.

Use this form:

- The first line is the flow of "Delivery", with a mark on each step: `✔` done, `●` running, no mark not started.
- **New:** what changed, with its proof.
- **Now:** what runs, with its ETA.
- **You:** what the user must do now, or "nothing now". An action with no question stays a line here. Ask a question or a permission for the user as [interrogate](../interrogate/SKILL.md#ask-in-rounds) describes, with a question tool and with no question tool. When you cannot call a question tool, it is in chat with numbered suggestions or actions.

A task is done when each action of its line ended and you checked its result. For a build task, its report must also pass the gate. Do not mark a task before that. Then mark the task in the plan: change its line to `- [x]`. Each review round and each fix round is a subrow of its task in the plan. A task line becomes `- [x]` after its last subrow is done. Only you change a task line to `- [x]`. A builder does not. For Claude Code, see the plans of [claude-code.md](../interrogate/references/claude-code.md#plans). When the skill `sidecar:tasks` is available, load it and also follow the [band rules](references/claude-code.md).

Hypothetical example:

```text
Build ✔ → Review ● → Pull request → Merge (USER)
- New: the build is done (12 min). 96 tests pass.
- Now: review round 1. ETA 14:20 to 14:30 CET.
- You: nothing now. Later: the merge.
```

The completion report has the same first line, then the bullets **Changed**, **Proof**, **Not verified**, and **You**.

## Before you send

- Does each update have the line of steps and the bullets New, Now with an ETA, and You?
- Does each agent have a model by the rule of its role, and does the plan name it?
- Does "Delivery" name each step that you take after the work? A step that it does not name needs a question.
- Did the builder report pass the gate before a reviewer started?
- Is each task spec self-contained, with each decision of the user so far?
- Is each decision for the user a decision card, and not a line in an update?
- Is each question or permission for the user in the question tool? When you cannot call the tool, is it in chat with numbered suggestions or actions?
- Is each term and label of a report explained where it first appears?

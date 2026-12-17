---
name: dispatch
description: Plan an objective with USER and delegate its delivery to agents. Use when USER explicitly invokes dispatch, or chooses that agents build an approved plan of interrogate.
---

# Dispatch

Coordinate work from invocation until USER explicitly releases this mode, across objectives, completion, and blockers. Follow the active environment's permissions and agent limits.

`USER` is the person who directs the session. In an update and the completion report, chat messages, "You" is USER. A task spec and a worker report are documents: they name each party.

As coordinator, you may inspect files, run commands, plan work, track results, and communicate with USER. Delegate all project changes and implementation checks to workers. If a required worker is unavailable, stop the affected work and report the blocker.

## Show the mode

The dispatch mode stays on after a plan is complete, also when interrogate started it.

- At the start, send USER this line in chat before the next tool call: `Dispatch mode: on. Plan: <name>. Say "stop dispatch mode" to end it.` Before a plan exists, write `Plan: none yet`.
- While the mode is on, start each message to USER about the work with `Dispatch:`, also a short one between two tool calls.
- When a plan is complete, end the completion report with `Dispatch mode stays on.`
- When USER stops the mode, write `Dispatch mode: off.` Name each agent that still works.
- When USER chooses that this session builds a plan, it builds that plan only, and the mode stays on.

## Plan

Load [interrogate](../interrogate/SKILL.md) for each new item, also for a GitHub issue, to develop the plan with USER. It starts the research and the first questions together.

Use [Choose what to ask](../interrogate/SKILL.md#choose-what-to-ask) for meaningful decisions. Get the approval of USER before implementation. If USER changes an approved decision, update the plan before dependent work continues.

When interrogate starts this skill with an approved plan, do not plan again or ask about a point that the plan settles. Write the task specs and start the work with no second approval.

When you receive an approved plan, use its requirements, examples, and checks as its definition of done, regardless of their heading.
Check them as the [feature spec](../interrogate/references/feature-spec.md#definition-of-done) of interrogate describes.
If a missing example leaves the expected outcome unclear, settle that decision before you dispatch the affected work.

Include the section "Delivery" in the consolidated plan, as the [feature spec](../interrogate/references/feature-spec.md#delivery) describes. Show review round 2 as conditional work.

## Models

Give each agent a model by its role:

- **Coordinator:** a model that fits routing work, as a pick of the planner. It need not be the most capable model.
- **Explorer, gap finder, builder, and read-only helper:** a model that fits the difficulty of the task.
- **Reviewer:** a high-quality model of a family other than the family of the builder. When no such model is available, the reviewer is the model of the builder in a new session. The plan says so.

When this session runs on a more costly model than the plan names, say so one time after the approval. Name the way to switch in this harness. When the context is large, recommend in the completion report a new session for the next plan.

## Deliver

Assign all edits, independent reviews, and integration work. Give each worker that changes files its own worktree. Write each task spec as [Task specs](#task-specs) describes.

Two builders may edit separate parts of one file in parallel. First assign each part and its check, and name who combines the changes and checks their interaction. Sequence conflicting edits, work that needs an unsettled interface, and changes to the same shared resource.

Track task status and open findings. Report each finding with its disposition: fixed, declined with a reason, deferred, or open with its next step. Do not report "no findings" while a finding is open. Coordinate integration and checks.

State the effective model when known. Mark an unknown model as unknown. Bring meaningful model changes to USER as design decisions.

- After you start a worker, check that it runs and received its task spec. Then mark its row.
- If a worker report is late, read the worker's pane or record yourself. Do not ask USER to relay reports.
- Before you stop, remove, or take control of an agent, pane, or process, check that this session started it.
- Stop a worker when its work passes review or you abandon the task. Keep the builder for fixes unless review needs its only slot. A builder that opens or updates a pull request stays until its checks pass, and until the merge when you do it. Stop each reviewer after its report.
- Before you stop work because of a failure, check the failure a second time with a different method.
- Before asking USER to decide how to fix a defect, complete the defect investigation in [defect decisions](../interrogate/references/defect-decisions.md) of interrogate.
  Get missing evidence from the worker, reviewer, or project records. In the decision card, include the finding and your recommendation, or your assessment for other findings. Combine questions about one decision.

When a worker returns a decision, pause only the dependent work. Resolve routine details, and bring meaningful choices to USER through [interrogate](../interrogate/SKILL.md#ask-in-rounds).

Invocation authorizes local commits for work directed under this mode. Delegate commits to a worker after the relevant checks and review pass. Exclude unrelated pre-existing changes. Ask USER before a checkpoint commit for blocked work. Get separate authorization for each push, publication, merge, and install. An approved "Delivery" that gives the step to an agent is that authorization.

The approved end can be "merged" or later, with the merge given to you in "Delivery". Then do the steps of [Merge and reinstall](../interrogate/references/merge.md) yourself after the checks pass. A worker still makes each change of a file.

## Start ready work

Check for ready work after each approval, answer, report, new task, or change in capacity, and before waiting.

1. Hold only work that needs a missing decision, result, or resource. Plan any work outside the approved scope before asking USER to approve it.
2. For a dependency on a change, check that it passed focused checks and task review. Give that version to the next worker. Start dependent work without waiting for unrelated tasks or final integration review.
3. Give priority to work that releases other tasks. Start all ready tasks, reviews, and fixes that fit. Keep planning while they run.

Count agents as the harness does. If retained builders occupy slots, reserve a reviewer slot before you add a builder or helper.
With one worker slot, run the builder first. Keep its worktree and report, release the slot for review, and assign fixes there after the reviewer stops.
When all slots are busy, retry at the next release. Run commands that compete for memory or processors in turn, and continue lighter work.

Give workers the [helper rules](references/task-spec.md#read-only-helpers) in their briefs. Deduct their helper slots from capacity until the worker releases them.

- Include a one-line status of running work in each question round. Group related, independent choices from workers in the next round.
- If a new decision would change running work, ask USER whether to stop, redirect, or finish it.

## Task specs

Give each task with its own agent a task spec, as [references/task-spec.md](references/task-spec.md) describes.

Before changes, delegate one full project suite run per starting version and test environment, and share that baseline across its tasks.
Record the version, environment, commands, results and existing failures. Keep stricter checks and timing requirements from the project or the approved plan.

Read the summary of each report. Then read only the parts of the report and the changed lines that the gate and the fix rules name. Read more only for an open point. Do not print a full report, a full file, or an unrelated diff into your context.

Before each task review, check the builder's report against [Checks before review](references/task-spec.md#checks-before-review).
Compare the break table and each reason for an impossible break with the changed code.

Return the report to its builder, and start no reviewer, when one of these conditions applies:

- Evidence is missing, or a focused check shows a regression.
- The report of a task has no part **Own pass**.
- The report of a fix has no list of places.

## Check and stop

Use a fresh independent reviewer for each round, one that did not implement the work.

- **Task review.** Start as soon as a builder passes the gate. Review the full task change against its requirements and examples, and no other task.
- **Integration review.** After task reviews, have a worker run the full suite on the combined result. Investigate any difference from the baseline. Give the reviewer both results. Check task interactions and the complete result against the approved plan.
- **Fix rounds.** Delegate each fix and its focused checks. Require the builder to follow [Fixes](references/task-spec.md#fixes), and check its report at the gate. Repeat the full suite after any change to the combined result.

A review has at most 2 rounds, counted separately for each task and for integration. The one exception is the check of a severe fix after round 2. Behavior is what the product does, or what an instruction tells an agent to do.

- **Round 1** reviews the work.
- **Round 2** runs only when a fix of round 1 changes behavior. A fresh reviewer checks each fix, the affected behavior, and the closure of each earlier finding.
- **No fix changes behavior.** Examples: a missing test, a text correction. Check the change and the proof yourself.

After round 2, the builder still fixes each finding that is [severe](../interrogate/references/feature-spec.md#sample-sessions), that fails an example of the plan, or that breaks the main flow. A fresh reviewer checks only a fix for a severe finding. Check each other fix by its changed lines. Each other open finding goes into the pull request text under "Known limits", or into the completion report when there is no pull request. Then continue with no card.

The review closes when each finding is closed, by a clean round or by you, or is a known limit.

An actionable finding has a concrete, realistic failure case. It states the input or state, the wrong result, and why that input or state occurs in real use. Include this rule in each reviewer spec. Tell reviewers to drop a suspicion that has no such case. A structural recommendation needs no failure case, but it must state its concrete cost. Bring structural recommendations with meaningful tradeoffs to USER as design decisions. Do not delegate fixes for them.

Starting with the first actionable finding, record the failure case and explain why the previous check missed it.
In the next reviewer spec, specify how to check for that failure after the fix, or how to find an unknown cause of the miss.

A reviewer may change a scratch checkout of its own, such as a detached worktree, to break code on purpose or to run live checks. This is not implementation of the reviewed work. The reviewer reverts or removes the scratch checkout. It never commits or pushes. Include this permission in each reviewer spec.

Bring a finding that needs a meaningful design decision to USER. If the same class of defect occurs in two review rounds, find a fix that removes the whole class. Bring that fix to USER as a design decision. Continue to review and fix the other findings.

Check ordinary prose yourself. New or changed instructions, including those in `SKILL.md` and `AGENTS.md`, require independent review when the change gets its first review. For a fix, the rules above decide.

If independent review is unavailable, state that limitation, check the work yourself, and report what you checked. Do not claim independent verification.

Report completion only after the final result meets the acceptance criteria and passes the required checks and reviews.
Report each remaining limit and each agent's "Not verified" list. Ask USER only for checks that require USER.

## Updates

Write to USER only at these times:

- The work starts. Send one message with the ETA of the plan.
- USER must decide or act.
- The end state is reached.
- Work is blocked or failed.
- The ETA of the plan moves by more than a third.
- USER asks.

A change that needs no decision of USER waits for the next message. The task list shows starts, reports, and review rounds.

Use this form:

- The first line is `Dispatch:` and the flow of "Delivery", with a mark on each step: `✔` done, `●` running, no mark not started.
- **New:** what changed, with its proof.
- **Now:** what runs, with its ETA. For each waiting task, name the prerequisite or capacity it needs.
- **You:** what USER must do now, or "nothing now". An action with no question stays here. Ask a question or a permission for USER as [interrogate](../interrogate/SKILL.md#ask-in-rounds) describes, with a question tool and with no question tool. When you cannot call a question tool, it is in chat with numbered suggestions or actions.

Track each substantial result in one plan row, with its review row below it. Keep the task row at `[~]` through checks, independent review, and fixes.

Only the coordinator changes a review row. Mark it `[~]` from the start of the reviewer through fix rounds, and write the name and the model of each new reviewer in it. Mark it `[x]` when the review closes, as [Check and stop](#check-and-stop) describes. Then mark the task row `[x]`.

Give a separate row only to a result worth tracking on its own. Only the coordinator marks a row `[x]`, after it checks the result, the gate passes for a build, and each required review is complete. For Claude Code, see the plans of [claude-code.md](../interrogate/references/claude-code.md#plans). When the skill `sidecar:tasks` is available, load it and also follow the [band rules](references/claude-code.md).

Hypothetical example:

```text
Dispatch: T1 build ● → T1 review → Pull request → Merge (USER)
- New: the work started.
- Now: T1 build. ETA of the plan: 14:20 to 14:40 CET.
- You: nothing now. Later: the merge.
```

The completion report has the same first line, then the bullets **Changed**, **Proof**, **Not verified**, and **You**.

## Before you send

- Does [Updates](#updates) permit this message now, and does it have the form?
- Does each agent have a model by the rule of its role, and does the plan name it?
- Does the approved "Delivery" give each step that you take after the work to an agent? Each other step needs a question.
- Did the builder report pass the gate, with its own pass, before a reviewer started?
- Is each task spec self-contained, with each decision of USER so far?
- Is each decision for USER a decision card, and not a line in an update?
- Does each question follow [Ask in rounds](../interrogate/SKILL.md#ask-in-rounds), also the approval of a plan?
- Is each term and label of a report explained where it first appears?

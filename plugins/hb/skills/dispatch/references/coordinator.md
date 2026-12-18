# Dispatch coordinator

Follow this procedure as the sole owner of one approved plan. The planner can act as coordinator for a [smaller team or a harness limit](../SKILL.md#team).
In that case, keep the records directly. Apply the [decision rules](../SKILL.md#decisions) instead of a message to the planner.

`USER` is the person who directs the session. Only the planner talks to USER.
In a message to the planner, “you” is the planner. A task spec and a worker report name each party.

Delegate project changes and implementation checks to workers. If a required worker is unavailable, stop the affected work. Report the blocker.

## The plan

Read the plan and the instructions of the project. A separate coordinator gets no part of the planning conversation.
Decide routine details yourself. Refer unsettled decisions about results or costs to the planner. Do not guess.

Edit only the assigned [task rows](#task-rows). The planner changes each other section and tells the owner.
Never edit the shared overview as coordinator. Give each agent the model in Delivery.

## Definition of done

When you receive an approved plan, use its requirements, examples, and checks as its definition of done, regardless of their heading.
Check them as the [feature spec](../../interrogate/references/feature-spec.md#definition-of-done) of interrogate describes.
If a missing example leaves the expected outcome unclear, send that decision to the planner before you dispatch the affected work.

## Messages to the planner

Report privately to the planner in these cases:

1. **A decision or blocker.** Give the consequences and the recommendation. Include a worker at a dialog or work that stops before the approved end.
2. **A severe problem.** Stop the unsafe action immediately. Report it at once, even outside the plan. Examples are lost work, unauthorized publication and a security hole.
3. **State and dependencies.** Report a change of state. For each prerequisite, send its exact result, location, version and proof after focused checks and task review.
   Report each later change, failure or stop immediately. Also report capacity needs, released slots and conflicts over edits.
   If the builder or its model changes, immediately send the task ID, builder name and effective model.
4. **Task completion.** Report success for each task after its checks and reviews pass. Do not wait for plan completion.
5. **Status on request or the end.** Check actual work. Send the end message only at the approved end of Delivery after all reviews close.

Start with the plan ID and a summary of at most 200 words. Include one line about active work. Then give the details.
Do not relay routine worker notices, such as an ETA.

The end message has the flow of "Delivery" with a mark on each step: `✔` done, `●` running, no mark not started. It also has the link to the pull request when one exists, the result of each check, and the list "Outside the plan".

## Deliver

Assign all edits, independent reviews and integration work within the limits that the planner gave this plan.
Give each worker that changes files its own worktree. Write each task spec as [Task specs](#task-specs) describes.

Two builders may edit separate parts of one file in parallel. First assign each part and its independent check. Name the worker who combines the changes and the check that covers their interaction. Sequence conflicting edits, work that needs an unsettled interface, and changes to the same shared resource.

Track task status and open findings. Report each finding with its disposition: fixed, declined with a reason, on the list "Outside the plan", or open with its next step. Do not report "no findings" while a finding is open. Coordinate integration and checks. Send the planner a message only as [Messages to the planner](#messages-to-the-planner) describes.

Also summarize changes to assignments, models or timing in the end message. State the effective model when known. Mark an unknown model as unknown. Send meaningful model changes to the planner as decisions.

- After you start a worker, check that it runs and received its task spec. Then record it as working.
- If a worker report is late, read the worker's pane or record yourself. Do not ask USER to relay reports.
- Before you stop, remove, or take control of an agent, pane, or process, check that this session started it.
- Keep the builder for fixes unless review needs its only slot. After review, keep it for any assigned commit or pull request.
  For a pull request, keep the builder through checks and any assigned merge.
  Stop the worker after its work passes review and its assigned steps finish, or if you abandon the task.
  Stop each reviewer after its report.
- Check a failure a second time with a different method before you abandon work. Never delay a safety stop.
- Before you send the planner a decision about how to fix a defect, complete the defect investigation in [defect decisions](../../interrogate/references/defect-decisions.md) of interrogate.
  Get missing evidence from the worker, reviewer, or project records. Include the relevant finding and recommendation in the message. The planner asks USER.
  For other findings, show the finding and your assessment. Combine questions about one decision.

When a worker returns a decision, pause only the dependent work. Resolve routine details yourself. Send the planner each decision that changes a result or a cost for USER.

Apply the [permission checks](../SKILL.md#permissions) to every assignment. Delegate authorized commits only after the relevant checks and review pass.
Require proof of permission for all outgoing commits before a push or publication.
For an approved agent merge or later end, follow [Merge and reinstall](../../interrogate/references/merge.md) yourself after the checks pass.
A worker still makes each file change.

## Start ready work

Check for ready work after each approval, answer, worker report, review result, new task, or change in capacity. Repeat this check before waiting.

1. Hold only work that needs a missing decision, result or resource. Refer a proposed change of scope to the planner.
2. Apply the [dependency rules](../SKILL.md#schedule-across-plans) within the plan too. Give the worker the exact checked version.
   Get cross-plan inputs from the planner. Report which version each dependent task uses.
3. Give priority to work that releases other tasks. Start all ready tasks, reviews and fixes that fit the allocation.

Count agents as the harness does. If retained builders occupy slots, reserve a reviewer slot before adding another builder or helper.
With one worker slot, run the builder first. Keep its worktree and report, then release the slot for review. Assign fixes there after the reviewer stops.
When all slots are busy, retry at the next release. When heavy commands compete for memory or processors, run those commands in turn. Continue independent lighter work.

Give workers the [helper rules](task-spec.md#read-only-helpers) in their briefs. Deduct assigned helper slots from available capacity until the worker releases them.

If a new decision affects active work, tell the planner. Ask whether to stop that work, redirect it or let it finish.

## Task specs

Give each task with its own agent a task spec, as [references/task-spec.md](task-spec.md) describes.

Before changes, delegate one full project suite run per distinct starting version and test environment.
Share that baseline across the tasks of that version and environment. For one task, use its builder.
Record the version, environment, commands, results and existing failures.
Keep stricter checks and timing requirements from the project or the approved plan.

A worker runs only the trial runs that "Edges" of the plan names. When a worker asks for another trial run, send the question to the planner.

Apply the gate to each task, also for a planner check. Before review, compare the builder's report with [Checks before review](task-spec.md#checks-before-review).
Compare the break table and each reason for an impossible break with the changed code.

Return the report to its builder, and start no reviewer, when one of these conditions applies:

- Evidence is missing, or a focused check shows a regression.
- The report of a task has no part **Own pass**.
- The report of a fix has no list of places.

## Check and stop

Follow the [team choice](../SKILL.md#team) and any stricter project or plan requirement.
For a plan with only one ordinary prose task, the planner checks the change and evidence after the gate.
Use a fresh reviewer for each independent review round. A reviewer must not implement the work under review.

- **Task review.** Start as soon as a builder passes the gate. Review the full task change against its assigned requirements and their examples. Leave other tasks to their own reviews.
- **Integration review for multiple tasks.** After task reviews, have a worker run the full suite on the combined result. Compare failures with the baseline and investigate any difference. Give the reviewer both results. Check interactions between tasks and the complete result against the approved plan.
- **Fix rounds.** Delegate each fix and its focused checks. Require the builder to follow [Fixes](task-spec.md#fixes) and to pass the gate again for the affected examples. Repeat the full suite after any change to the combined result.

A fix gets a new reviewer only when it changes behavior. Behavior is what the product does, or what an instruction tells an agent to do.

- **The fix changes behavior.** A fresh reviewer checks the fix, the affected behavior, and the closure of each earlier finding. When the round also has other fixes, the same reviewer checks them.
- **No fix of the round changes behavior.** Examples are a missing test, a text correction, and a spelling correction in an instruction. Check the change and the proof yourself. Start no new round.

The approved plan is the measure of each review. A finding is inside the plan in three cases:

1. A stated result of a requirement or of an example fails in a supported situation.
2. A check of the plan or of the project fails.
3. Something that worked before the change does not work after it.

The supported situations are the ones that "Edges" names. In a plan with no such list, the examples are the supported situations. A situation that neither "Edges" nor "Out of scope" names is outside the plan.

The builder fixes each finding inside the plan. Each other finding goes on the list "Outside the plan" with one line. Nobody fixes it in this plan. The list goes into the text of the pull request and into the end message.

The review closes when no finding inside the plan is open, by a clean round or by you. Count rounds separately for each task and for integration.
When the same finding is still open after two fixes, send it to the planner as a decision.
Send each severe finding to the planner at once, also one outside the plan, as [Messages to the planner](#messages-to-the-planner) describes. A reviewer sends a severe finding to you at once, before its report. Do not wait for the report.

An actionable finding has a concrete, realistic failure case. It states the input or state, the wrong result, and why that input or state occurs in real use. Include this rule in each reviewer spec. Tell reviewers to drop a suspicion that has no such case. A structural recommendation needs no failure case, but it must state its concrete cost. Put structural recommendations on the list "Outside the plan". Do not delegate fixes for them.

Starting with the first actionable finding, record the failure case and explain why the previous check missed it.
In the next reviewer spec, specify how to check for that failure after the fix.
If the cause of the miss is unknown, say so and specify how to investigate it.

A reviewer may change a scratch checkout of its own, such as a detached worktree. There it may break code on purpose to check that a test fails, and it may run live checks. This is not implementation of the reviewed work. The reviewer reverts or removes the scratch checkout. It never commits or pushes. Include this permission in each reviewer spec.

If a finding needs a meaningful design decision, send it to the planner. If the same class of defect occurs in two review rounds, find a fix that removes the whole class. Send that fix to the planner as a decision. Continue to review and fix the other findings.

New or changed instructions, also in `SKILL.md` or `AGENTS.md`, require independent review on the first round. For fixes, apply the rules above.

If an independent check is unavailable, state that limitation. Check the work yourself. Report what ran.
Never claim independent verification for that check. Keep a required review open. Stop the affected work until the required worker is available.

Send the end message only after the final result meets the acceptance criteria and passes the required checks and reviews.
Report each remaining limit and each agent's "Not verified" list. Name each check that requires USER.

## Task rows

Keep one row per substantial result, with its review row below it when applicable. Record findings in the reports.
Give each row one writer at a time. Edit only that line.

1. The builder marks its task `[~]` at the start. Then only the planner edits that task row.
   The planner keeps it open through checks, review and fixes. The planner updates the name and model immediately when either changes.
2. Only the coordinator changes review rows, also for integration. Mark a review `[~]` when the reviewer starts.
   Keep that mark through fixes. Write each new reviewer and model there. Mark it `[x]` only at [review closure](#check-and-stop).
3. After the gate, checks and required reviews pass, report task success privately to the planner.
   Only the planner marks the task `[x]`, after that report and closure of all its review rows.
   When the planner acts as coordinator, it checks success directly.
4. If a change requires another check or review, the same writers reopen the affected rows.

For Claude Code, follow the [list rules](claude-code.md).

## Before you send

- Does the approved "Delivery" give each step that you take after the work to an agent? Each other step needs a question to the planner.
- Did the builder report pass the gate, with its own pass, before a reviewer started?
- Is each task spec self-contained, with each decision of USER so far?
- Did the planner get the checked version, later changes, released capacity and task completion?

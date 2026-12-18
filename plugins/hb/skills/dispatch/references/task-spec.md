# Task spec

A task spec is the brief of one task that has its own agent. Make each task spec self-contained. A worker does not get your context.
Name the [plan owner](../SKILL.md#team) as coordinator in each brief. This can be the planner. Workers report only to that owner.

## One task

A feature with one task has no separate task spec. Give its builder the approved plan, or its path, and these four fixed parts: **Known facts**, **Checks before review**, **Return**, and **Rules**.

## Read-only helpers

Tell each worker to report newly available independent work immediately and continue its own assignment.
Within the scope and slots assigned in Delivery, a worker may start helpers for independent research or read-only checks.
If the harness prevents this, refer the work to the coordinator.

Give each helper its question, relevant decisions, sources, required evidence, and these rules in its brief:

> Work read-only. Change no files or plan rows. Start no agents. Report only to the parent worker. Do not act as the independent reviewer.

The parent immediately relays starts, decisions needed, and results to the coordinator.
The parent releases each helper slot after use or as soon as it is unnecessary. Tell the coordinator immediately.
The parent keeps responsibility for the task and its evidence.

## Form

Write the sections in this sequence. Give each section one or two lines, or a table.

```markdown
# Task <T1>: <the task as a short action>

Feature spec: <the path of the approved plan>. This task covers <R1 to R5>.

## Overview
<The outcome, in a few sentences. What the worker does, and what it does not do, for example a commit.>

## Files
<A table: file, change (new, edit, move, or delete), description. Then the files not to change.>

## Detailed requirements
<Numbered. Each requirement names the requirement of the plan that it comes from.>

## Examples to prove
<The numbers of the requirements that this task covers. For an older plan, a copy of its cases.>

## Known facts
<Bullets.>

## Interfaces
<Only for a plan with two or more builders.>

## Checks before review
<The gate with the own pass, focused checks, and any additional required checks.>

## Return
<The report file and its parts, with the part "Own pass".>

## Rules
<Bullets.>
```

## Sections

- **Overview.** The outcome and its acceptance criteria.
- **Files.** Name the files or sections the worker owns, including tests and callers. Name what to leave unchanged. For shared files, include the integration owner and combined check.
- **Detailed requirements.** The details that the plan does not give. Say that the worker writes no code for the items in "Out of scope" of the plan.
- **Examples to prove.** The worker gives evidence for each example of its requirements. An older plan can have a section "Cases". Then copy the lines of that section that this task covers, and the worker gives evidence for each case.
- **Known facts.** Give the established facts, plan ID and path, assigned row and list path if one exists.
  The builder marks only that row `[~]` at the start. Then leave it to the planner, also for fixes.
  Do not rewrite or empty the shared file. Do not make a separate list. Never edit the overview.
  Name the required inputs, their exact checked versions and locations, also for work from another plan.
  If the task spec cites an approved plan or decision, include it or give its path.
  In each later message or task spec, repeat every decision that USER made so far for this plan.
  Name each item that USER removed and each item to keep.
  For a new worktree, state the untracked setup that the work needs and the command that makes it.
- **Interfaces.** Name the prerequisites from Delivery and where to find each required result. Name the tasks that use this worker's result. Give the names, the signatures, the file formats, and the task that owns each one.
- **Checks before review.** Name the focused checks for this task and any stricter project or plan requirements. Include the text of [Own pass](#own-pass) for each builder. Give the baseline and integration workers the full suite commands.
- **Return.** Give each input version used and the version and location of the result. Include command output, test results and `file:line` references.
  Give open findings and decisions with recommendations, and the work that remains. List each missing check under “Not verified”.
- **Rules.** Work within the task spec and existing authorization. Run the assigned checks before the report.
  Stop any unsafe action at its source. Report severe risks, changes to shared results, failures and stops immediately.
  Decide only mechanical details. Return every other design decision to the coordinator with a recommendation.
  Name the trial runs from Edges. The worker runs no other trial run. For another trial run, it asks the coordinator first.
  For a fix, include the text of [Fixes](#fixes).
  Include the [permission checks](../SKILL.md#permissions) and all limits on commits and publication, also for prerequisites.
  Tell each worker that opens or updates a pull request which request the planner names as final for each issue.
  Without that explicit choice for this request, omit the closing line.
  A builder that opens a pull request or pushes to one follows [gh-fix-ci](../../gh-fix-ci/SKILL.md) until the checks end.
  Before it pushes a fix that changes behavior, it reports the fix and waits for review.
  Apply the same publication limits to fixes.
  In a shared checkout, do not run `git stash`, `git checkout`, `git restore`, or `git reset`.

## Checks before review

Before task review, run focused checks for every assigned example and affected behavior. Then do the [own pass](#own-pass).
After a fix, check the affected examples again. Repeat a trial run of "Edges" when the fix changes what that run shows. Include these results in the report:

1. **Examples.** Give one line for each example: its test or planned check, and the result. For a regression, show the test failing before the fix and passing after it.
2. **Code.** Include the [break table](#break-table). For complex or consequential new behavior, break it deliberately and show that the test fails. Restore the behavior and show that the test passes.
3. **Instructions.** Show the changed lines and the result of each check the plan names. Omit the break table for text alone. For mixed changes, give both kinds of evidence.
4. **Repeated runs.** Repeat the relevant checks if evidence suggests intermittent failures, timing sensitivity or dependence on test order. Investigate the cause even if a retry passes. Record the reason, scope, order, run count, results and failure count.

### Own pass

The builder checks and improves its own work before a reviewer starts:

1. Reread the full change against the plan.
2. Try the smallest and the largest case.
3. Remove text and code of your change that the plan does not need. In the functions that you changed, report older code that has no use.
4. Search for sentences elsewhere that the change made false, for example in a README. Correct them within scope. Report the others.
5. Run the checks again after the last edit.

The report has a part **Own pass**. It lists what this pass changed, or says "changed nothing".

### Fixes

A fix covers each place that has the same problem:

1. Before the fix, name the cause of the finding.
2. Search for each other place, path, and input with that cause.
3. Fix the places in your scope. Report the others to the coordinator, who assigns them.
4. In the report, list each place with its result: fixed, already correct, or out of scope.

### Break table

The table has one line for each match expression, limit, and condition that the change adds or changes. A match expression with two or more parts has one line for each part. Examples of parts are a prefix, a count of digits, and the start of the line. Use these columns:

- The expression, limit, or condition.
- The narrower break, and the test that fails.
- The wider break, and the test that fails.

Each removed rule has its own line: the rule, and the test that fails. An empty cell is a gap: add a test, or report why no test can see the change. When a break in one direction is not possible, write the reason in that cell. For example, the start of the line has no narrower form.

A removed rule shows that a test sees the rule. A narrower or wider break shows that a test sees the limit. Hypothetical example:

| Expression, limit, or condition | Narrower break: test that fails | Wider break: test that fails |
| --- | --- | --- |
| A user name has 3 to 20 characters | 3 to 19 characters: `test_name_of_20` | 3 to 21 characters: `test_name_of_21_refused` |
| Order number `^ORD-\d{4}$`, part: 4 digits | Digits 0 to 8 only: `test_order_with_9` | 4 or 5 digits: `test_order_of_5_digits_refused` |
| Order number, part: the start `^` | Not possible: `^` already permits no text before the number | No `^`: `test_order_inside_text_refused` |
| Removed rule: the length check | `test_name_too_long` | |

## Reviewer spec

The spec of a reviewer has the same form, with these differences:

- **Overview.** Specify task review, integration review or a fix round. Include the corresponding scope from [Check and stop](coordinator.md#check-and-stop). The approved plan is the measure of the review.
- **Files.** The commit range or the diff to review, and the scratch checkout of the reviewer.
- **Known facts.** The report of the builder. For integration, include the baseline and the full suite results for the combined version. The reviewer reads the task row and leaves it unchanged. The reviewer creates no list. In a fix round, add each earlier finding with its failure case. Add why the earlier check missed it, and how to check for that failure after the fix.
- **Checks before review.** None. The reviewer checks the examples and the gate of the builder.
- **Return.** Each actionable finding inside the plan with its failure case, the most severe first. Then the list "Outside the plan": one line for each other finding and each structural recommendation. For each earlier finding: closed or open, with the evidence.
- **Rules.** The rule for an actionable finding, the rule for a finding inside the plan, and the permission for a scratch checkout. Copy them from [Check and stop](coordinator.md#check-and-stop). The reviewer sends a severe finding to the coordinator at once, before the report. Examples are lost work, a publication, and a security hole. The reviewer does not implement the work.

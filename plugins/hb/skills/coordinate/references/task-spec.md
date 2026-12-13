# Task spec

A task spec is the brief of one task that has its own agent. Make each task spec self-contained. A worker does not get your context.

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

Feature spec: <the path of the approved plan>. This task covers <R1 to R5> and <C1 to C8>.

## Overview
<The outcome, in a few sentences. What the worker does, and what it does not do, for example a commit.>

## Files
<A table: file, change (new, edit, move, or delete), description. Then the files not to change.>

## Detailed requirements
<Numbered. Each requirement names the requirement of the plan that it comes from.>

## Cases to prove
<A copy of the lines of the table "Cases" of the plan that this task covers.>

## Known facts
<Bullets.>

## Interfaces
<Only for a plan with two or more builders.>

## Checks before review
<The gate, and the full check command of the project.>

## Return
<The report file and its parts.>

## Rules
<Bullets.>
```

## Sections

- **Overview.** The outcome and its acceptance criteria.
- **Files.** Name the files or sections the worker owns, including tests and callers. Name what to leave unchanged. For shared files, include the integration owner and combined check.
- **Detailed requirements.** The details that the plan does not give. Say that the worker writes no code for the items in "Out of scope" of the plan.
- **Cases to prove.** The worker gives the evidence for each case.
- **Known facts.** The established facts that the worker would otherwise find again. Give the worker the plan path, its task row, and the list path if one exists. The worker starts its task with `[~]` and keeps that mark through fixes. Only the coordinator marks it `[x]`. Edit only the assigned line. Do not rewrite or empty the shared file. Do not make a separate list. If the task spec cites an approved plan or decision, include it or give its path. In each follow-up message or task spec, repeat every decision that USER made so far. Name each item that USER removed and each item to keep. For a new worktree, state the untracked setup that the work needs and the command that makes it.
- **Interfaces.** Name the prerequisites from Delivery and where to find each required result. Name the tasks that use this worker's result. Give the names, the signatures, the file formats, and the task that owns each one.
- **Checks before review.** The gate below. Name the full check command of the project, not only focused tests.
- **Return.** Concrete evidence such as command output, test results, and `file:line` references. Also the open findings and decisions with recommendations, and the work that remains. Also a "Not verified" list of each check that the worker could not run.
- **Rules.** Work within the task spec and existing authorization. Before the report, run every check that is possible, including the full check command. Decide only mechanical details. Return every other design decision to the coordinator with a recommendation. Address reports to the coordinator, not USER. When a reviewer names a defect, find and fix every other instance of that defect, and list them. In a shared checkout, do not run `git stash`, `git checkout`, `git restore`, or `git reset`.

## Checks before review

This part does not change from task to task. The builder passes this gate before each review, also after each fix. The report of the builder shows each part.

1. **Cases.** One test for each case of the plan. The report names the test of each case.
2. **Break table.** The table that [Break table](#break-table) describes.
3. **Full check list.** Run the full check list of the project before the change and after it. Show the two results side by side.
4. **Repeated runs.** Run the new tests 30 times or more in the full suite, in a random sequence when the test tool can do that. Report the number of runs and the number of failures. Say whether the sequence was random. If it was not, say why.

For a change with no tests, for example instruction text, the plan names the check for each case. The report gives the result of each such check.

For a change with code and instruction text, the four parts apply to the code. For the text, the report gives the changed lines and the result of the check that the plan names.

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

- **Overview.** In round 1, review the full change against the plan. In a fix round, review only the fix and the code that it touches, and check that each earlier finding is closed.
- **Files.** The commit range or the diff to review, and the scratch checkout of the reviewer.
- **Known facts.** The report of the builder. The reviewer reads the task row and leaves it unchanged. The reviewer creates no list. In a fix round, add each earlier finding with its failure case. Add why the earlier check missed it, and how to check for that failure after the fix.
- **Checks before review.** None. The reviewer checks the cases and the gate of the builder.
- **Return.** Each actionable finding with its failure case, the most severe first. For each earlier finding: closed or open, with the evidence.
- **Rules.** The rule for an actionable finding and the permission for a scratch checkout, as [coordinate](../SKILL.md#check-and-stop) gives them. The reviewer does not implement the work.

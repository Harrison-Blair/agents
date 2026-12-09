# Task spec

A task spec is the brief of one task that has its own agent. Make each task spec self-contained. A worker does not get your context.

## One task

A feature with one task has no separate task spec. Give its builder the approved plan, or its path, and these four fixed parts: **Known facts**, **Checks before review**, **Return**, and **Rules**.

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
- **Files.** The files that the worker owns, and the files not to change. The owned files include the tests and callers of the changed code.
- **Detailed requirements.** The details that the plan does not give. Say that the worker writes no code for the items in "Out of scope" of the plan.
- **Cases to prove.** The worker gives the evidence for each case.
- **Known facts.** The established facts that the worker would otherwise find again. When the plan has a list file in the band, give the path of the plan and the path of its list file. Also give the rows of the worker in the plan. The worker changes its task row to `[~]` when its work starts, and does not change it to `[x]`. In a fix round, the worker changes the subrow of the round to `[~]` when the round starts, and to `[x]` when it sends its report. Also give the two rules for a shared file. The two rules apply to the plan. Rule 1: change a row with an edit of that one line, and do not write the full file again. Rule 2: do not make the file empty. If the task spec cites an approved plan or decision, include it or give its path. In each follow-up message or task spec, repeat every decision that the user made so far. Name each item that the user removed and each item to keep. For a new worktree, state the untracked setup that the work needs and the command that makes it.
- **Interfaces.** What the task uses from a different task, and what it gives to a different task. Give the names, the signatures, the file formats, and the task that owns each one.
- **Checks before review.** The gate below. Name the full check command of the project, not only focused tests.
- **Return.** Concrete evidence such as command output, test results, and `file:line` references. Also the open findings and decisions with recommendations, and the work that remains. Also a "Not verified" list of each check that the worker could not run.
- **Rules.** Work within the task spec and existing authorization. Before the report, run every check that is possible, including the full check command. Decide only mechanical details. Return every other design decision to the orchestrator with a recommendation. Address reports to the orchestrator, not the user. When a reviewer names a defect, find and fix every other instance of that defect, and list them. In a shared checkout, do not run `git stash`, `git checkout`, `git restore`, or `git reset`.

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
- **Known facts.** The report of the builder. In a fix round, add each earlier finding with its failure case. Add why the earlier check missed it, and how to check for that failure after the fix.
- **Checks before review.** None. The reviewer checks the cases and the gate of the builder.
- **Return.** Each actionable finding with its failure case, the most severe first. For each earlier finding: closed or open, with the evidence.
- **Rules.** The rule for an actionable finding and the permission for a scratch checkout, as [orchestrate](../SKILL.md#check-and-stop) gives them. The reviewer does not implement the work.

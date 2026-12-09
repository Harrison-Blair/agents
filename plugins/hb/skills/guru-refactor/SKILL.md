---
name: guru-refactor
description: Use when USER explicitly invokes guru-refactor to find code smells, plan refactoring steps, or refactor code with the smell and technique catalogs.
---

# Guru Refactor

Find smells in code. Remove them with named techniques. Keep the behavior of the code.

`USER` is the person who directs the session.

The catalogs paraphrase [Refactoring.Guru](https://refactoring.guru/refactoring). Each entry has a link to its source page.

## Terms

- A **smell** is a sign in code that shows a possible design problem.
- A **technique** is one named change to the structure of code, with fixed steps.
- To **refactor** is to change the structure of code and keep its behavior.

## Catalogs

- [references/smells.md](references/smells.md) has the 23 smells in 5 groups. Read the full file when you look for smells.
- [references/techniques.md](references/techniques.md) is the index of the 66 techniques. It gives the group file of each technique.
- `references/techniques/<group>.md` has the entries of one group. Each entry is one `##` section that has the name of the technique. Read only the entries that you need.

Cite an entry by its file and anchor, for example `smells.md#long-method` or `techniques/composing-methods.md#extract-method`.

## Phases

Do only the phase that USER requests.

| Phase | Steps | Result |
| --- | --- | --- |
| Diagnose | 1 to 3 | A list of smells. No code changes. |
| Plan | 1 to 5 | A list of smells and an ordered list of techniques. No code changes. |
| Refactor | 1 to 8 | Changed code, test results, and a report. |

If the request does not name a phase, do the Plan phase. Then ask USER before you change code.

## Procedure

1. **Set the scope.** Identify the files, functions, or change that USER named. Do not examine code outside the scope.
2. **Find the smells.** Read [references/smells.md](references/smells.md). Compare the code in scope with the **Signs** of each smell.
   - Record each smell with its file, its line, its entry, and the sign that you found.
   - Do not report a smell without a sign in the code.
   - Do not report a smell when its **Ignore when** condition applies. Record the condition instead.
3. **Sort the smells.** Recommend action on a smell only when one of these conditions is true:
   - USER asked for cleanup of this code.
   - The current task must change this code to add a feature or to fix a bug.
   - The same structure occurs for the third time.

   List the other smells as "found, no action recommended".
4. **Select the techniques.** For each smell with recommended action, read its **Treatment** list. Find each technique in [references/techniques.md](references/techniques.md). Read its entry in the group file.
   - Select the technique whose **Problem** agrees with the code.
   - Read the **Drawbacks** of the technique before you select it.
   - If a technique names a pattern, read the entry of that pattern in [guru-patterns](../guru-patterns/SKILL.md).
5. **Put the steps in order.** Write one step for each use of a technique. Keep each step small. Put a step first when a later step needs its result.
6. **Run the tests before the first change.** Run the tests that cover the code in scope.
   - If a test fails, stop. Tell USER.
   - If no test covers the code, stop. Tell USER, and ask if you must write tests first.
7. **Apply one step at a time.** Follow the **Steps** of the technique. Then run the tests.
   - If a test fails because of your change, correct the change or revert it.
   - If a test fails because it tests private details of the old structure, stop. Tell USER. Do not change the test without approval.
   - Do not add a feature or fix a bug in the same step. Record it for USER instead.
8. **Check the result.** All three conditions must be true:
   - The code is cleaner. The sign of each treated smell does not occur now.
   - The behavior is the same. You added no feature.
   - All tests pass.

   If the code is not cleaner after the planned steps, stop and tell USER. Do not start a larger change without approval.

## Report

Give these items in the report:

- Each smell: its location, its citation, and the sign.
- Each technique: its citation and the code that it changed.
- The test command and its result, before the first step and after the last step.
- Each smell that stays in the code, and the reason.

## Requirements

This skill links to the pattern entries of [guru-patterns](../guru-patterns/SKILL.md). Install that skill together with this skill.

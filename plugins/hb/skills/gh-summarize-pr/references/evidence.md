# Automated Evidence

Use the bundled [helper](../scripts/pr_evidence.py) for full-PR statistics and GitHub verification evidence.
It requires Python 3.11+, Git, and authenticated `gh` access. It does not run tests or publish changes.
Run it from the resolved skill directory, or use its absolute path.
For the GitHub server of a company, set `GH_HOST` to its host. Give `--repo` without the host.
Without Python 3.11+, follow [Without Python](#without-python).

## Collect

```sh
python3 scripts/pr_evidence.py collect --repo-dir <checkout> --repo <OWNER/REPO> --base <full-base-sha> --head <full-head-sha> > <snapshot.json>
```

The snapshot contains the captured commits, merge base, complete changed-file inventory, and GitHub checks with their commit coverage.
The helper reads the merge-base-to-head diff. It does not read the working tree.
It uses consistent rename detection and gets all API pages.
Collection errors must remain visible. Do not substitute zero counts or passing results.

For an existing PR, reconcile file counts and summed additions and deletions against its captured metadata.
Investigate discrepancies before presenting the table as complete. Report unavailable statistics explicitly.

## Classify and report

Read the inventory and relevant repository conventions. Assign every changed file to exactly one category:

- `Code`: implementation code.
- `Tests`: tests and dedicated fixtures, snapshots, and helpers. Test purpose takes precedence over extension.
- `Docs`: documentation.
- `Other`: configuration, lockfiles, CI workflows, generated assets, and other remaining files.

Write a JSON object mapping each inventory path to its category:

```json
{
  "src/example.py": "Code",
  "tests/test_example.py": "Tests",
  "docs/example.md": "Docs",
  "pyproject.toml": "Other"
}
```

Use destination paths for renames and original paths for deletions. Include binary and mode-only changes.
The report command rejects missing paths, extra paths, and unknown categories.

```sh
python3 scripts/pr_evidence.py report --snapshot <snapshot.json> --categories <categories.json> --checks <checks.json> > <sections.md>
```

[Verification](#verification) describes `--checks` and `--no-ci`.
Insert the generated Verification section and LOC block after Changes. The helper calculates the LOC table, including zero categories.
Binary files count as files. Their content contributes no text lines, and the report discloses exclusions by category.
Pure renames and mode-only changes contribute zero text lines. For an empty diff, the report states `No changed files.`
Briefly explain a nonempty Other category below the LOC table, without listing individual files.

## Verification

The helper writes the table and the total. The total counts each row and names failed and missing checks first.
CI jobs with the same result share one row. The collector reads the check runs and the commit statuses of GitHub for the captured head.
If the repository has no CI, add `--no-ci`. [Next step](../SKILL.md#next-step) has the test for this state.

Write each check outside CI in the file for `--checks`. Get the checks from these sources:

- The plan of the work and its log.
- An earlier report, or the present PR body.
- This session.

Include trials, live checks, reviews, and tests that failed before the fix. The file is a JSON list with one object for each check:

```json
[
  {"result": "passed", "check": "Unit tests", "evidence": "295 tests, 28 skipped", "commit": "<full-sha>"},
  {"result": "not verified", "check": "`close` in the app", "evidence": "Covered by tests only", "commit": null}
]
```

- `result`: `passed`, `failed`, `pending`, `skipped`, `neutral`, `canceled`, or `not verified`. Use the newest result of each check.
- `check` and `evidence`: one line of Markdown without an end period. The evidence can contain links. Write each command in a code span without a change. The helper escapes each `|`.
- `commit`: the full SHA of the commit that the check used. Only `not verified` has `null`. The helper adds the commit to the row and names an older commit as older.

If the plan names a check but no source has its result, write `not verified`.
If a source reports a result but no source gives its commit, also write `not verified`, with `commit` as `null`. In the evidence, keep the reported result and its scope. Say that the commit is unknown. Do not use the commit of the footer.
Derive other relevant gaps from affected behavior and repository practices. Avoid unrelated generic checklists.
Do not write a private path in a row, such as the path of the plan.
Do not claim that this skill executed the reported checks.

Do not run checks or wait for pending CI to populate the body. Visual capture follows its separate workflow.
The evidence is a snapshot when this skill runs. It does not update continuously as CI progresses.
Remove temporary snapshots, category maps, check files, and reports after publishing or returning the requested draft.

## Without Python

Read the statistics with Git. This works before and after the creation of the PR. Then write the Verification section and the closed LOC block yourself, in the format of [the body](../SKILL.md#prepare-the-body):

```sh
git merge-base <full-base-sha> <full-head-sha>
git diff-tree -r -M --numstat <merge-base> <full-head-sha>
```

- Assign each file to one category, as [Classify and report](#classify-and-report) describes. A `-` in place of a number marks a binary file.
- For an existing PR, read the checks with `gh pr view <PR> --repo <OWNER/REPO> --json statusCheckRollup`. For a new PR, do this after you create it.
- Give each result a mark and a word. Count each row in the total, and name failed and missing checks first.
- Under Verification, write that the helper did not run because Python is not available.
- Publish as for each other PR: `gh pr create` for a new PR, `gh pr edit` for an existing PR.

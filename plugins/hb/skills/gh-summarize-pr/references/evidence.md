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
python3 scripts/pr_evidence.py report --snapshot <snapshot.json> --categories <categories.json> > <details.md>
```

Insert both generated expandable sections into the PR body. The helper calculates the table, including zero categories.
Binary files count as files. Their content contributes no text lines, and the report discloses exclusions by category.
Pure renames and mode-only changes contribute zero text lines. For an empty diff, the report states `No changed files.`
Briefly explain a nonempty Other category below the table, without listing individual files.

## Verification

The report groups CI evidence by actual status and preserves its commit coverage.
GitHub check runs and commit statuses are separate evidence sources. The collector reads both for the captured head.
Add available local results and specific evidence gaps before the Verification block's closing `</details>`.

- Report results as current only when evidence covers the captured head.
- Label older results with their commit or scope. Disclose uncertain coverage.
- Keep failed, pending, skipped, cancelled, neutral, and other reported states distinct from success.
- Preserve useful evidence links. Do not claim that this skill executed the reported checks.
- Derive relevant gaps from affected behavior and repository practices. Avoid unrelated generic checklists.
- Without usable evidence, state `No verification evidence available for the reviewed commit.`

Do not run checks or wait for pending CI to populate the body. Visual capture follows its separate workflow.
The evidence is a snapshot when this skill runs. It does not update continuously as CI progresses.
Remove temporary snapshots, category maps, and reports after publishing or returning the requested draft.

## Without Python

Read the statistics with Git. This works before and after the creation of the PR. Then write the two expandable sections yourself:

```sh
git merge-base <full-base-sha> <full-head-sha>
git diff-tree -r -M --numstat <merge-base> <full-head-sha>
```

- Assign each file to one category, as [Classify and report](#classify-and-report) describes. A `-` in place of a number marks a binary file.
- For an existing PR, read the checks with `gh pr view <PR> --repo <OWNER/REPO> --json statusCheckRollup`. For a new PR, do this after you create it.
- Under Verification, write that the helper did not run because Python is not available.
- Publish as for each other PR: `gh pr create` for a new PR, `gh pr edit` for an existing PR.

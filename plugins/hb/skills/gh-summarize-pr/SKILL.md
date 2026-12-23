---
name: gh-summarize-pr
description: Create GitHub pull requests and refresh their titles, bodies, visuals, LOC totals, and verification evidence. Use before opening a PR, after pushing changes to an existing PR, or when asked to summarize, retitle, or update one. Do not open a PR for an ordinary coding request alone.
---

# Create and Update GitHub PRs

Load this skill before creating a PR. Apply it again after pushing changes to a branch with an existing PR.
Use the GitHub CLI. Keep the current skill name, including its namespace when the harness supplies one.

`USER` is the person who directs the session.

## Resolve the task

1. Identify the repository and requested operation. Use an explicit PR number or URL when supplied.
2. Otherwise, resolve the current branch's PR with `gh pr view`. Ask for a target only when resolution fails or is ambiguous.
3. For creation, resolve the requested head and base branches. Use repository instructions or its default branch when USER omits the base.
4. Determine the requested fields. A title-only request changes only the title. A body-only request changes only the body.
5. A general creation or summary request covers both fields. Apply the requested changes without another approval step.

Honor explicit read-only or draft-only requests. Return their draft without publishing.
For those requests, do not push asset branches. Use existing image URLs. Otherwise save the captures as local files, and name each file in the draft without its directory.
Treat “add photos” or “add screenshots” as a body requirement, not a PR identifier.
Do not create a PR merely because an existing target cannot be resolved.
Do not merge or wait for CI through this skill. See [Next step](#next-step).

## Capture and review

For an existing PR, read its metadata:

```sh
gh pr view <PR> --repo <OWNER/REPO> --json number,title,body,url,baseRefName,baseRefOid,headRefName,headRefOid,additions,deletions,changedFiles
```

For creation, capture the pushed head and current remote base as full commit SHAs.
Do not summarize the working tree or unpushed changes.
Read repository instructions, the PR template, manifests, and CI configuration.
For title-only requests, skip accounting, visual capture, and verification collection.

Select the review range before reading the patch:

- Read `Reviewed commit` and `Base commit` from the existing footer.
- Reuse the checkpoint only when both full SHAs resolve and the previous body contains a usable summary.
- Require an unchanged base and an ancestor reviewed commit. Check ancestry with `git merge-base --is-ancestor <reviewed-sha> <head-sha>`.
- With a valid checkpoint, review `git diff <reviewed-sha> <head-sha>`. Reuse relevant prior context.
- Otherwise, review the full PR diff with `git diff <base-sha>...<head-sha>`. Explain briefly why the full review was necessary.
- Get missing commits without changing the working tree. Do not advance the checkpoint without reviewing the required diff completely.

Base claims on the selected diff. Use commit messages only as supporting context.
Keep the title and body cumulative for the whole PR. Remove claims that reversals or changed scope make stale.
Preserve relevant rationale, issue links, user context, and evidence. An update must refresh affected content, not merely preserve it.
Replace the whole body when explicitly requested. Preserve repository templates and the sections that USER wrote otherwise.

## Prepare the body

Write a single-line title about the overall outcome.
Use a flat list of material changes under `Changes`. Group related edits instead of narrating paths.
Write each bullet as a sentence that starts with the thing that changed. Do not start a bullet with a bold term.
Use inline code where helpful.

Before writing accounting and verification, follow [automated evidence](references/evidence.md).
Always recompute totals for the full captured PR, even after an incremental review.
Before adding or refreshing visuals, follow [visual capture and storage](references/visuals.md).

Use this format for new bodies, placeholders, and existing generated summaries:

````markdown
## Visuals

<caption stating what the capture shows and how it was produced>

![<meaningful alt text>](<verified image URL pinned to an asset commit>)

## Changes

- <The behavior or feature that changed> <material change and outcome>.

## Verification

**1 check not verified. 2 passed (1 on an older commit).**

| Result | Check | Evidence |
| --- | --- | --- |
| ✅ Passed | CI, 2 jobs | [<job name>](<evidence URL>), [<job name>](<evidence URL>), `<short-head-sha>` |
| ✅ Passed | <check from the plan> | <result>, on the older commit `<short-sha>` |
| ⚠️ Not verified | <affected behavior> | <specific evidence gap> |

<details>
<summary>LOC by category</summary>

| Category | Files | Added | Removed |
| --- | ---: | ---: | ---: |
| Code | 7 | 55 | 12 |
| Tests | 3 | 20 | 5 |
| Docs | 1 | 8 | 2 |
| Other | 0 | 0 | 0 |

*Files counts changed files. Added and Removed count text lines. Binary content is excluded from line counts.*

</details>

*Generated by <Harness> (<Model>) on YYYY-MM-DD at HH:MM UTC±HH:MM. Reviewed commit: `<full-head-sha>`. Base commit: `<full-base-sha>`.*
````

- Keep this order. When you refresh an older body, move its sections to this order. A repository template that requires another order has priority.
- Omit Visuals when the PR needs none.
- If useful captures are unavailable, state the capture limit instead of inserting an empty visual section.
- Insert the output of the helper. Do not change a row or the total. The output contains the full Verification section and the closed LOC block.
- Never put Verification in a `details` block. This rule also applies to a repository template.
- Remove an earlier Summary section from generated bodies. Preserve relevant rationale under Changes.
- Replace earlier file lists, LOC tables, and Verification blocks with the output of the helper.
- Do not include substantive-code, boilerplate, or comment subcategories, percentages, net counts, or a total row.
- Preserve repository-required headings. Verification keeps its own heading beside them.

## Remove the signs of AI writing

This skill requires [deslop-writing](../deslop-writing/SKILL.md). Install it alongside this skill.
Before you publish or return a draft, apply it to the title and the body.
Do not change the Verification section, the `details` blocks, the tables, the links, the footer, the required headings of a repository template, or the sections that USER wrote.
At a publish, do not ask about a marked sentence. Find its fact in the diff, or remove the sentence and name it in your report.

## Footer

Italicize the entire generation footer. Replace its previous version instead of accumulating checkpoints.
Use the local system date and 24-hour time with its numeric UTC offset.
Record the full captured head as `Reviewed commit` and the full captured base as `Base commit`.
These fields identify summary coverage. They do not establish code approval or test success.

Use the exact active model identifier from runtime metadata. Do not shorten it or infer a model family.
In Codex, use the active configuration's `model` value only when runtime metadata supplies no identifier.
Add `(from config)` when using that value. Use `model identifier unavailable` when neither source supplies an exact identifier.

## Publish and check

Before publishing, re-read the remote head and base. For edits, also re-read the title and body.
Reconcile concurrent edits. Review new changes and refresh evidence when the captured commits change.
If the PR keeps changing, stop with the latest draft and explain the conflict.

Write the complete body to a temporary file. Pass titles as safely quoted arguments.
For creation, use `gh pr create --repo <OWNER/REPO> --base <base> --head <head> --title <title> --body-file <file>`.
Publish the complete description initially, without a placeholder body.
For edits, use `gh pr edit <PR> --repo <OWNER/REPO> --title <title> --body-file <file>`.
Omit `--title` for body-only edits. Omit `--body-file` and its temporary file for title-only edits.
Remove temporary files after the attempt. Preserve published assets and pre-existing user data.

After success, read the published fields and PR commits again. Check the intended fields and reviewed snapshot against the published result.
For a newly created PR, collect its initial CI evidence again. Apply the test for no CI in [Next step](#next-step) again.
Refresh the body if check results appeared, or if the body does not agree with the result of that test.
Inspect the rendered images, Verification table, and LOC block when a viewer is available.
Report the PR URL and fields changed. State any render check that remains unavailable.
If publishing fails, report the error without claiming success or changing the target.

## Next step

After you create a PR or push to one in a repository with CI, follow [gh-fix-ci](../gh-fix-ci/SKILL.md) until its checks end. Install it alongside this skill.
Skip this step when USER limits the task, or when `gh-fix-ci` started this refresh.

A repository has no CI only when both statements are true:

- `.github/workflows/` has no workflow file in the PR head and none on the default branch.
- The PR has no check.

Without CI, do not start `gh-fix-ci`. Do not report a pass of CI. If CI exists but no check started, `gh-fix-ci` still runs and reports that.

# Merge and reinstall

For delegated work, the [plan owner](../../dispatch/SKILL.md#team) does these steps. Otherwise the session that builds the plan does them.
These steps require [gh-fix-ci](../../gh-fix-ci/SKILL.md). Install it alongside this skill. Read its [GitHub access](../../gh-fix-ci/references/github-access.md) first: the project, the login, and the places in a command.

Do only the steps that the approved Delivery gives to you. A merge includes its [cleanup](#clean-up).
If a step fails, or if you cannot read a state, stop there. Report the completed steps, the error and the next step.
Do not bypass a refusal of Git or GitHub.

## Merge

Read the state directly before each merge. `<base>` is `baseRefName`:

```sh
gh pr view <number> --repo <owner>/<repo> --json state,isDraft,baseRefName,headRefName,headRefOid,headRepository,mergeStateStatus,reviewDecision
gh api 'repos/<owner>/<repo>/compare/<base>...<headRefOid>' --jq .behind_by
gh api graphql -f owner=<owner> -f name=<repo> -F number=<number> -f 'query=query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){isMergeQueueEnabled}}}' --jq .data.repository.pullRequest.isMergeQueueEnabled
gh repo view <owner>/<repo> --json viewerPermission,mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed
```

Merge only when each line is true:

| Condition | If not |
| --- | --- |
| Each review that the plan has for this change is closed for `headRefOid`. A later commit that changes behavior has its own review, also a commit of a different person. | Get the review. |
| `gh-fix-ci` reports a pass for `headRefOid`. When no check ran, the checks of the plan pass on this machine for that commit. | The builder follows `gh-fix-ci`. |
| `behind_by` is `0`, and `mergeStateStatus` is not `DIRTY`. | The builder merges the base branch into the branch. It resolves each conflict. Do not rebase. Before a push, check permission to publish every outgoing commit, also from other plans. Without permission, stop. Otherwise the builder pushes. Start again at the first line. |
| `state` is `OPEN`, `isDraft` is `false`, and the base is the branch of the plan. | Stop. |
| `isMergeQueueEnabled` is `false`. | Stop. The queue of the project does the merge. |
| `viewerPermission` is `WRITE`, `MAINTAIN`, or `ADMIN`. | Stop. A person with this permission must merge. |
| `reviewDecision` is not `REVIEW_REQUIRED` or `CHANGES_REQUESTED`. | Stop. Name the approval that is necessary. |
| `mergeStateStatus` is `CLEAN` or `HAS_HOOKS`. | For `UNKNOWN`, read again every 10 seconds, for at most 60 seconds. For all others, stop and name the rule or the check. |

Then merge this exact commit, and read the result:

```sh
gh pr merge <number> --repo <owner>/<repo> --match-head-commit <headRefOid> --<method>
gh pr view <number> --repo <owner>/<repo> --json state,mergeCommit
```

- `<method>` is the method of the plan. If the project no longer permits it, stop. The planner asks USER for the choice.
- Never use `--admin`, `--auto`, or `--delete-branch`. The last one can change the checkout of USER.
- The merge is done only when `state` is `MERGED`. After an error, read the state before you do anything else.

## Pull

Do this step only when the install uses a clone. `<clone>` is the folder from the plan, `<default>` is the default branch, and `<remote>` is the remote of the project with the merge.

```sh
git -C <clone> branch --show-current
git -C <clone> status --porcelain
git -C <clone> fetch --no-recurse-submodules <remote> refs/heads/<default>
git -C <clone> merge --ff-only --no-autostash --no-overwrite-ignore FETCH_HEAD
git -C <clone> rev-list --count HEAD <mergeCommit> --not FETCH_HEAD
```

1. The clone must be on the default branch. If it is on a different branch, leave it as it is. Only when this session switched it for the plan, go back with `git -C <clone> switch --no-overwrite-ignore <default>`.
2. The last command shows `0` only when the clone is at the commit from `<remote>`, and that commit has the merge. If Git refuses the merge, or the command shows a different number, leave the clone as it is and install nothing. Name the files or the commits. Do not stash, reset, or commit.

## Install

1. If the install needs a release that the merge makes, read the workflow of the release. If it makes no release for this change, install nothing and say so. Otherwise, wait for the run of `<mergeCommit>` with the limits of [Checks](../../gh-fix-ci/references/checks.md#wait-with-a-limit).
2. Run the commands of the plan. Then run its command that shows the version. The result must be the new version.
3. If the install fails, restart nothing. Read which version is there now. Report the error, that version, and that the merge is done.
4. Restart only what the plan names. Name each process that still uses the old version.

Report the merged commit, the output of the version command, and each changed file that the clone already had.

## Clean up

Do this after the merge, also when a later step fails. It applies only to local branches and worktrees that the agents of this plan made.
Keep each item that an open task of any plan still needs. Before removal, stop the agents of this plan that use the item.

```sh
git fetch --refmap= --no-tags --no-prune --no-recurse-submodules <remote> refs/pull/<number>/head
git rev-list --count <headRefOid>..refs/heads/<branch>
git -C <path> rev-list --count <headRefOid>..HEAD
git -C <path> status --porcelain --untracked-files=normal --ignored
```

An item can go only when these are true. If not, it stays, and the report names it with the reason:

- The second command shows `0` for a branch, and the third one for a worktree: the merged pull request has each commit.
- The fourth command shows no file. `!!` marks an ignored file, which Git deletes without a message. Only an ignored file that a command of the project makes again can go, such as a dependency, a cache, or a build output.

Remove in this sequence. `<commit>` is the full commit of the branch:

```sh
git -c status.showUntrackedFiles=normal worktree remove <path>
git branch --no-track --force <branch> refs/heads/<branch>
git update-ref --no-deref -d refs/heads/<branch> <commit>
```

1. If a tool made the worktree, use its command to remove it.
2. The second command changes nothing. Git refuses it when a worktree still uses the branch. Then the branch stays.

Use no other form of force. If a command refuses, the item stays.

GitHub removes the merged branch when the project has the setting to delete head branches. The report names each branch of the plan that stays on GitHub.

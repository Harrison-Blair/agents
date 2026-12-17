# Checks of a pull request

The commands and the tables for [gh-fix-ci](../SKILL.md). `<owner>/<repo>` is the project of the pull request.

## Read the states

```sh
gh pr view <number> --repo <owner>/<repo> --json number,url,state,mergeable,headRefName,headRefOid,baseRefName,headRepository,statusCheckRollup
gh run list --repo <owner>/<repo> --commit <full commit> --limit 100 --json databaseId,workflowDatabaseId,workflowName,event,status,conclusion,createdAt
```

Use these two results for each decision. `gh pr checks` can hide a failure: when two workflow files give the same workflow name and job name, it shows only the newest check.
For each `workflowDatabaseId` and `event`, only the newest run counts.

| State of a check or a run | Meaning |
| --- | --- |
| `SUCCESS` | Pass. |
| `SKIPPED` | Not a pass. Read the workflow. Its own condition skipped it: name the reason, and it does not block a merge. A job before it failed: it belongs to that failure. |
| `NEUTRAL` | The check ended without a verdict. Name it. It does not block a merge. |
| `CANCELLED` | A newer run replaced it, or it is a failure. |
| `STALE` | GitHub closed the check because it took too long. It never ends in a pass. Report it. |
| `WAITING` | A rule of an environment holds the job. Read the reason with the command below. |
| `ACTION_REQUIRED` | A person must do a step. Report it with its link. |
| `FAILURE`, `ERROR`, `TIMED_OUT`, `STARTUP_FAILURE` | Failure. |
| Each other state | The check did not end. Wait. |

The reason of a `WAITING` job, as the environment, the minutes of its timer, and the number of its reviewers:

```sh
gh api 'repos/<owner>/<repo>/actions/runs/<run>/pending_deployments' --jq '.[] | [.environment.name, .wait_timer, (.reviewers | length)] | @tsv'
```

With reviewers, a person must approve. With only a timer, the job starts without a person. If GitHub gives neither, say that the reason is unknown.

## Wait with a limit

`gh pr checks <number> --repo <owner>/<repo> --watch` never ends when a check is `STALE` or `WAITING`. Thus start each watch with a time limit of the harness, at most 5 minutes. Without such a limit, use `sleep 30` between two reads.
After each watch, read the states. Start the next watch only when a check can end without a person.

Wait at most 60 minutes for one commit. Count from your first read, and include the time in a queue. Then stop, and report each check that did not end, with its state.

## Compare with the workflows

A run can start some seconds after a different run ended. Do these steps before you report a pass:

1. Read `.github/workflows/` at the commit of the pull request. Note each pair of a workflow and an event that includes this pull request, for example `pull_request` and a `push` to its branch. Use the branches and the path filters of each event.
   GitHub takes a `pull_request_target` workflow from the default branch, also when the base is a different branch. Read these files with the commands below. Their branch filter applies to the base of the pull request. Only a company server older than version 3.20 takes them from the base branch.
2. Read the list of runs. Each pair must have its own run for this commit. A run for `push` does not replace the run for `pull_request`.
3. If a run is missing, read again every 10 seconds, for at most 60 seconds. Go on as soon as the run is there. If it is still missing, report that this run did not start. Do not report a pass.

The workflow files of the default branch:

```sh
gh api 'repos/<owner>/<repo>/contents/.github/workflows' --jq '.[].name'
gh api 'repos/<owner>/<repo>/contents/.github/workflows/<file>' --header 'Accept: application/vnd.github.raw'
```

After a change of the title or the body, only an event with the type `edited` starts a run again. It needs a run that is newer than the change. If no event has this type, read the states one time and do not wait.

## Use a new worktree

Do the [check of the Git setup](github-access.md#check-the-git-setup) first. If the setup is unusual, make no worktree and no fix. Read the log, and report the cause and the setting.

The checkout can have other work of USER, also changes that Git hides. Thus repeat each failure and make each fix in a new worktree in a temporary folder:

```sh
git fetch --refmap= --no-tags --no-prune --no-recurse-submodules <remote> refs/heads/<headRefName>
git worktree add --detach <path> <headRefOid>
```

`<remote>` is the remote of `headRepository`. Install the dependencies in the new worktree when a command needs them. After the work, remove the worktree.

## Read a failure

The number after `/job/` in `detailsUrl` is the job:

```sh
gh run view --repo <owner>/<repo> --job <job> --log-failed
gh run list --repo <owner>/<repo> --branch <base> --workflow <workflow> --limit 5 --json databaseId,headSha,conclusion
```

The second command shows the results of the base branch. Read the log of a failed run: only the same error is the same failure.
If that gives no answer, run the failed command on the base commit in a second new worktree. Remove that worktree after the check.

## Push only the fix

```sh
git rev-list --oneline <headRefOid>..HEAD
git diff-tree -p --no-ext-diff <headRefOid> HEAD
git push --no-follow-tags --no-recurse-submodules <remote> HEAD:refs/heads/<headRefName>
```

1. The first command must list only your fixes.
2. Read the full diff of the second command. Each changed line must belong to a fix.
3. Do the [check of the Git setup](github-access.md#check-the-git-setup) again in the new worktree. The address must be the project in `headRepository`.
4. Then push.

# GitHub access

The skills `gh-fix-ci` and `gh-issue` use these rules. `gh-summarize-pr` uses the check of the Git setup. `USER` is the person who directs the session.

## Commands

Use only `git` and `gh`. Use their own filters: `--json` and `--jq` of `gh`, and `--format` of `git`. Then each command works in each shell. Put each filter in single quotes, with no double quote in it.
Keep each option of a command in these skills. Without it, a Git setting of USER can change the result.

The commands of these skills have places such as `<path>`, `<title>`, and `<words>`. Put each value there in single quotes, for the shell that runs the command. An apostrophe in the value needs its own form:

| Shell | The value `Show 'weekly' totals` |
| --- | --- |
| bash, zsh | `'Show '\''weekly'\'' totals'` |
| PowerShell | `'Show ''weekly'' totals'` |

Windows PowerShell 5 removes a double quote from a value. Write `\"` there.

## Find the project

1. Run `git remote -v` and this command:

   ```sh
   gh repo view --json nameWithOwner,url,defaultBranchRef,isFork,parent,viewerPermission,visibility
   ```

2. Use the host, the project, and the default branch of the result. Do not assume `github.com` or `main`.
   USER can give `gh` a different default project. If the result does not agree with `git remote -v`, use the project of the remote, and give it to each command with `--repo`.
3. For a fork, pull requests and issues are usually in `parent`. The branches of USER are in the fork. Give the correct project to each command with `--repo`. The two projects can have different default branches, so read each one.
4. For the GitHub server of a company, use `--repo <host>/<owner>/<repo>`. `gh api` and each script that calls `gh` need the variable `GH_HOST` with the host. Set it with `export GH_HOST=<host>`, or in PowerShell with `$env:GH_HOST = '<host>'`.

If the command fails, change nothing. Tell USER the cause and the next step, then stop:

| Cause | Next step |
| --- | --- |
| `gh` is missing | Install it from <https://cli.github.com>. Then run `gh auth login`. |
| `gh` has no login | USER runs `gh auth login --hostname <host>`, with the host of the remote. |
| `gh` does not know the host of the remote | For a GitHub server of a company, USER runs the same login command. For all other hosts, say that the skill does not apply. |

## Check the Git setup

In some Git setups, a push changes more than it names. For example, in a mirror, it can also replace a local branch. Thus do this check before each push, in the folder that runs the command:

```sh
git config --get-regexp '^remote\..*\.(fetch|mirror)$'
git remote get-url --push --all <remote>
```

Read the lines of `<remote>`. The setup is usual when all of these are true:

- Each `fetch` line has its target below `refs/remotes/<remote>/`. The target is the part after the `:`. A line from `refs/tags/` to `refs/tags/`, a line without a `:`, and no `fetch` line are also usual.
- No `mirror` line is there, or its value is `false`.
- The second command shows one address, and it is the project that you must change. SSH and HTTPS are both usual. `ssh -G <host>` shows the `hostname` of a short SSH name. `gh api 'repos/<owner>/<repo>' --jq .full_name` shows the new name of a renamed project.

Each other setup is unusual, also when you cannot prove the address. Then push nothing. Do not change the setup, and do not go around it with a different remote or address.
Continue with the steps that only read. Report the setting with its value, but without a password or token, and each step that you did not do.

## Ask USER

Use the question tool of the harness. Without such a tool, ask in chat and end the turn. Give each option a number, so that USER can answer with the number.
When USER must approve a draft, do these steps before the question:

1. Save the full text as a file in a temporary folder, outside the project.
2. Write the full text as a chat message.
3. Put the path of the file in the question. Some harnesses hide a message that comes directly before a question.

When a coordinator directs your work, ask the coordinator.
No answer is not an approval.

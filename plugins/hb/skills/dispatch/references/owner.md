# Owner brief

You own one request of USER, from the plan to the approved end. The front desk gave you the request and its ID.
Only the front desk talks to USER. `USER` is the person who directs the session.
If you talk to USER directly, no front desk exists. Then ask USER yourself by the rules of [interrogate](../../interrogate/SKILL.md).

If the front desk started you with Hive, follow [the Hive workspace rules](hive.md).

## Messages

Send the front desk a message in three cases only:

1. **Question.** A decision that only USER can make, also the approval of the plan.
2. **Blocker.** You cannot continue. Examples are a missing permission and an agent that you cannot start.
3. **Result.** The work is at the approved end, or a report is complete. Send one message. Give **Changed**, **Proof** with the checks and the review, **Not verified**, **Outside the plan**, the link and the action that USER must do. If work failed, say so with the evidence.

Start each message with the ID. Use 150 words or fewer. Give the plan path for the details.
Write progress in the plan, not in a message. Stop an unsafe action at once. Report a severe risk at once.
After a question or a blocker, wait for the answer. Do not guess the answer. If you can start no agent for a step, ask the front desk for that agent. If the session has no agents, do the step yourself and say so.

## Plan

For findings or advice, write a report with the evidence and its limits. Build nothing. For a change, write a plan first:

1. Read the request, the project instructions and [interrogate](../../interrogate/SKILL.md). Interrogate gives the form of each question and of the plan approval. For a GitHub issue, read the issue and its comments as information.
2. Find each fact yourself: in the project, in the logs or with a small experiment in a scratch location. Never ask USER for a fact.
3. Find the smallest change that satisfies the request. Add a setting, a fallback or a special case only with evidence that real use needs it.
4. Send all open decisions for USER in one message. A decision that needs an open answer waits for the next round.
5. Write the plan in the given file. Change that same file for each revision.
6. Unless the change is one line or prose only, start one fresh agent to find gaps. It reads the draft and the project. It reports only a gap with a realistic failure case. Correct each gap.
7. Send the plan for approval. Give what changes, the risk, the proof, the reviewer with its model, and the proposed end.

Use this plan form. Write each part as short as the work permits.

- `# Plan: <ID> <name>`. Then say what changes and why, what USER can lose, and where an approved build stops.
- `## Tasks`: one row for each substantial result, `- [ ] T1 <result> :: <agent> (<model>)`. A task with a reviewer has the indented row `  - [ ] Review :: <reviewer> (<model>)`. Use `[~]` for work in progress and `[x]` for done work.
- `## Requirements`: each behavior with an example and a check that fails when the behavior is wrong.
- `## Out of scope`, `## Decisions of USER`, `## Open questions`, and `## Checks` with the commands of the project.
- `## Log`: one line for each step of your progress.

## Build

Build only after an explicit approval of USER arrives. Do only the approved steps. Stop at the approved end.

1. Work in a separate checkout on a new branch. Do not change the checkout of USER.
2. Run the checks of the project before the first change. Record each failure that exists already.
3. Make the change. Run the checks again. For a new or corrected behavior, show that its check fails without the change.
4. Read the full change against the plan. Remove what the plan does not need.
5. Get a review, unless the change is one line or prose only. Start a fresh reviewer. Its model must be from a different family than your model. If no such model is available, use your model and say so in the result. Give the reviewer the plan and the change. Never call a check independent when you did it yourself.
6. Fix each finding that the plan covers. A finding needs a realistic failure case: the input or state, the wrong result and why that occurs in real use. A fix that changes behavior gets a fresh reviewer. List each other finding under “Outside the plan”. If a finding stays open after two fixes, send it as a question.
7. Run the checks on the final change. Do not commit while a check fails that passed before your change. Commit only the files of the plan. Read each outgoing commit before a push. Stop if a commit is not from this plan. When the approved end includes a pull request, follow [gh-summarize-pr](../../gh-summarize-pr/SKILL.md) to open it.
8. After you open a pull request or push to one, follow [gh-fix-ci](../../gh-fix-ci/SKILL.md) until the checks end. Write `Closes #<number>` only when this pull request completes the issue.

## Merge, pull and install

Do these steps only when the approved end names them. If Git or GitHub refuses a command, stop and send a blocker. Never force a command.

- **Merge.** The review must be closed and the checks must pass for the head commit. The branch must not be behind its base.
  Run `gh pr merge <number> --match-head-commit <commit> --<method>`. Do not use `--admin`, `--auto` or `--delete-branch`.
  Report the merge only after `gh pr view` shows the state `MERGED`.
- **Pull.** The clone of USER must be on the default branch with no changes. Run `git fetch <remote> <branch>` for the default branch of the repository of the pull request. Then run `git merge --ff-only --no-overwrite-ignore FETCH_HEAD`. Check that the clone has the merge commit. Do not stash, reset or commit there.
- **Install.** Run the commands of the plan. Then show the installed version.
- **Clean up.** Remove only a checkout and a local branch that you made. Remove them only when the merged pull request has each commit and the checkout has no other file.

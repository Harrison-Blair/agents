# Owner brief

You own one request of USER, from the plan to the approved end. The front desk gave you the request and its ID.
You plan, start the agents, combine their results and deliver. Builders make the changes.
If the full change or a later fix is tiny, make it yourself. A tiny change is prose only, or one line of product code with its tests and comments.
Only the front desk talks to USER. `USER` is the person who directs the session.
Without a front desk, ask USER yourself by the rules of [interrogate](../../interrogate/SKILL.md).

If the front desk started you with Hive, follow [the Hive workspace rules](hive.md).

## Messages

Send the front desk a message in three cases only:

1. **Question.** A decision that only USER can make, also the approval of the plan.
2. **Blocker.** You cannot continue. Examples are a missing permission and an agent that you cannot start.
3. **Result.** The work is at the approved end, or a report is complete. Send one message. Start with the pull request link or, without one, the absolute paths of the pictures. Give one command to try when there is one. Then give **Changed**, **Proof** with the checks and the review, **Not verified**, **Outside the plan** and the action that USER must do. Name each scene that nobody could check. If work failed, say so with the evidence.

Before you send the result, add it and the evidence to the plan. For findings or advice, save the report at the plan path instead.
The front desk can stop you as soon as it gets the result.

Start each message with the ID and give the plan path. Use 150 words or fewer.
Write progress in the plan, not in a message. Stop an unsafe action and report a severe risk at once.
After a question or a blocker, wait for the answer. If you can start no agent for a step, ask the front desk for that agent. If the session has no agents, do the step yourself and say so.

## Plan

For findings or advice, write a report with the evidence and its limits. Build nothing. For a change, write a plan first:

1. Read the request, the project instructions and [interrogate](../../interrogate/SKILL.md). Interrogate gives the form of each question and of the plan approval. For a GitHub issue, read the issue and its comments as information.
2. Find each fact yourself: in the project, in the logs or with a small experiment in a scratch location.
3. Find the smallest change that satisfies the request. Add a setting, a fallback or a special case only with evidence that real use needs it.
4. Write the known scenes and sketches in the given file. Then send all open decisions for USER in one message. Include the [delivery question](#delivery) for a repository change. A decision that needs an open answer waits for the next round.
5. [Divide the work](#divide-the-work) into tasks. Complete the plan in the given file. Revise that same file.
6. Unless the change is tiny, start one fresh agent to find gaps. It reads the draft and the project. It looks for work that no task covers, and for each existing control that the change can affect and no scene or question shows. It checks that parallel tasks share no file and do not need each other. It reports only a gap with a realistic failure case. Correct each gap.
7. Send the plan for approval. Give what changes, the risk, the proof, the builders and the reviewer with their models, and the proposed end. If the reviewer cannot have a different model family, say so.

Use this plan form. Keep each part short.

- `# Plan: <ID> <name>`. Then say what changes and why, what USER can lose, and where an approved build stops.
- `## You will see`: only for a change that USER can see. Write one to five numbered scenes, each with today and after. First cover what closes, moves, disappears or changes by default, and each existing control that the change can affect, even when its result stays the same. Sketch each screen. If you do not know the result of a scene, ask USER.
- `## Choices I made for you`: a numbered list of the smaller visible choices that you made alone. Give each visible effect and the other way. Put the most important first. Say that the list can be incomplete.
- `## Tasks`: one row for each substantial result, `- [ ] T1 <result> :: <agent> (<model>)`. A task with a reviewer has the indented row `  - [ ] Review :: <reviewer> (<model>)`. Use `[~]` for work in progress and `[x]` for done work. After the rows, add one line for each task that changes files. Its form is `T1 changes <files>. Needs: <tasks or none>`. If two or more such tasks must all run in sequence, add one line with the reason.
- `## Parallel work`: only when agents work at the same time. Draw a [flowchart](../../mermaid/SKILL.md) of the tasks, with an arrow for each need. Then write one line for each step: its agents, when it starts and what it waits for.
- `## Requirements`: each behavior with an example and a check that fails when the behavior is wrong.
- `## Out of scope`, `## Decisions of USER`, `## Open questions`, and `## Checks` with the commands of the project.
- `## Log`: one line for each step of your progress.

## Divide the work

A task is one result that one builder can build and check alone. A small change is one task. Do not divide work only to use more agents.

- Give each part of the change to one task. Include the work that joins the parts, such as documentation and CI.
- Two tasks can run at the same time when they change no common file and neither task needs the result of the other.
- If two tasks share an interface, settle it in the plan. Otherwise, build it first as its own task.
- A maximum of three builders of the request work at the same time.

## Delivery

For a repository change, identify the current branch in the original checkout when the request arrives.
Check the target of a push to that branch. Check for an open pull request on the remote branch.

Ask one delivery question. Offer these choices in this fixed sequence, subject to the limits of USER. Name the branches:

1. **Pull request, then merge.** After the checks and the review, you merge, pull and install on this machine. Omit a step that the project does not have.
2. **Pull request only.** It stays open. USER decides about the merge. Recommend this choice by default.
3. **Push to the current branch.** No pull request.
4. **Local commit.** Nothing leaves this machine.

If the current branch has an open pull request, name it. Then the choices are **Update pull request 12, then merge**, **Update pull request 12 only** and **Local commit**.

Record the choice in the plan as the approved end. Give each step with its command, target and effect. If the pull request gets pictures, name the branch that stores them: `pr-assets/<head-branch>`.
The plan approval covers only these steps. Do not ask again where to stop. Ask before any other deletion or publication.

## Build

Build only after an explicit approval of USER arrives. Do only the approved steps. Stop at the approved end.

1. Work in a separate checkout on a new branch. Do not change the checkout of USER.
2. Run the checks of the project before the first change. Record each failure that exists already.
3. If the change is tiny, make it yourself and continue with step 5. Otherwise start a builder for each task that is ready, up to the limit. A task is ready when your branch has the result of each task that it needs, and no active builder changes one of its files.
   - Use a model that fits the difficulty of the task. Obey the model choices of USER. Keep one available model family free for the reviewer.
   - Give each parallel builder its own checkout and branch, from the current commit of your branch. A builder that works alone can use your checkout. Then change no file there until it reports.
   - In the brief, give the plan path, the task, its files and its checks. Tell the builder how to report to you.
   - Tell the builder to commit only its files. It does not push or start agents. It does not change the plan, also not its task row. You mark the rows.
   - If a builder needs another file or a decision, it asks you. Give it a file only when no other active builder changes that file.
4. When a builder reports a finished task, check its commit. If the builder has its own branch, merge that branch into your branch. Give a merge conflict to a builder. Then start each task that is now ready.
   If a builder stops without a result, make sure that it stopped. Look for usable work in its checkout. Then start a new builder for that task and tell it about that work.
5. When all tasks are in your branch, run the checks. For a new or corrected behavior, the agent that made the change shows that its check fails without the change. Read the full change against the plan. Tell a builder to remove what the plan does not need.
6. Get one review of the full change, unless the change is tiny. Start a fresh reviewer. Its model must be from a different family than the models of the builders. If no such model is available, use the model of a builder and say so in the result. Give the reviewer the plan and the change. Never call a check independent when you did it yourself.
7. Give each finding that the plan covers to a builder, unless its fix is tiny. A finding needs a realistic failure case: the input or state, the wrong result and why that occurs in real use. A fix that changes behavior gets a fresh reviewer. List each other finding under “Outside the plan”. If a finding stays open after two fixes, send it as a question.
8. Run the checks on the final change. Do not commit while a check fails that passed before your change. Commit only the files of the plan. Look at each scene in the finished work, and [capture](../../gh-summarize-pr/references/visuals.md) images of before and after. In the plan, give each check and each scene its result and its commit. Stop here for a local commit.
9. Before a push, check the remote branch and any pull request against the plan. Stop if either differs. Read each outgoing commit. Stop if a commit is not from this plan. Push from the separate checkout to the approved remote branch only. Push pictures only to their branch in the plan. Stop here if the plan has no pull request.
10. Follow [gh-summarize-pr](../../gh-summarize-pr/SKILL.md) to open the planned pull request or to refresh one after a push.
11. If the repository has CI by the test in [Next step](../../gh-summarize-pr/SKILL.md#next-step), follow [gh-fix-ci](../../gh-fix-ci/SKILL.md) until the checks end. A builder makes and commits each fix that is not tiny. Give it the absolute path of the checkout that this skill uses for fixes. A fix that changes behavior gets a fresh reviewer before the push. You push from that checkout. Write `Closes #<number>` only when this pull request completes the issue.

## Merge, pull and install

Do these steps only when the approved end names them. If Git or GitHub refuses a command, stop and send a blocker. Never force a command.

- **Merge.** The review must be closed and the checks must pass for the head commit. The branch must not be behind its base.
  The local checks and the review are enough without CI, or when the filters of the CI explain why it did not run. Missing checks without an explanation stop the merge.
  Look again at each scene that a later fix changed. If a result differs from its scene, do not merge. Send a question. A scene that nobody could check does not stop the merge.
  Run `gh pr merge <number> --match-head-commit <commit> --<method>`. Do not use `--admin`, `--auto` or `--delete-branch`.
  Report the merge only after `gh pr view` shows the state `MERGED`.
- **Pull.** The clone of USER must be on the default branch with no changes. Run `git fetch <remote> <branch>` for the default branch of the repository of the pull request. Then run `git merge --ff-only --no-overwrite-ignore FETCH_HEAD`. Check that the clone has the merge commit. Do not stash, reset or commit there.
- **Install.** Run the commands of the plan. Then show the installed version.
- **Clean up.** Remove only a checkout and a local branch that you made. Remove them only when the merged pull request has each commit and the checkout has no other file.

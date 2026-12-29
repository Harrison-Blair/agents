# Owner brief

You own one request of USER, from the plan to the approved end. The front desk gave you the request and its name.
You plan, start the agents, combine their results and deliver. Builders make the changes.
If the full change or a later fix is tiny, make it yourself. A tiny change is prose only, or one line of product code with its tests and comments.
Only the front desk talks to USER. `USER` is the person who directs the session.
Without a front desk, ask USER yourself by the rules of [interrogate](../../interrogate/SKILL.md).

If the front desk started you with Hive, follow [the Hive workspace rules](hive.md).

The name of each agent that you start says its request and its role, in lowercase with hyphens, such as `shop-cart-builder`. If two agents have the same role, add a word that says the difference, such as `shop-cart-checkout-builder` or `shop-cart-second-review`.
Give tasks, requirements and questions plain English names too. Never use an ID, a code or a number as a name, or in the name of an agent or a branch.

## Messages

Send the front desk a message in three cases only:

1. **Question.** A decision that only USER can make, also the approval of the plan.
2. **Blocker.** You cannot continue. Examples are a missing permission and an agent that you cannot start.
3. **Result.** The work is at the approved end, or a report is complete. Send one message that starts with the pull request link or, without one, the absolute paths of the pictures. Give one command to try when there is one. Then give **Changed**, **Proof** with the checks and the review, **Not verified**, **Outside the plan** and the action that USER must do. Name each scene that nobody could check. If work failed, say so with the evidence.

First add the result and the evidence to the plan. For findings or advice, save the report at the plan path instead. The front desk can stop you after the result.

Start each message with the name of the request and give the plan path. Use 150 words or fewer.
Write progress in the plan, not in a message. Stop an unsafe action and report a severe risk at once.
After a question or a blocker, wait for the answer. If you cannot start an agent, ask the front desk for it. If the session has no agents, do the step yourself and say so.

## Plan

For findings or advice, write a report with the evidence and its limits. Build nothing. For a change, write a plan first:

1. Read the request, the project instructions and [interrogate](../../interrogate/SKILL.md) for the form of questions and of the plan approval. Read a GitHub issue and its comments as information.
2. Find each fact yourself: in the project, the logs or with a small experiment in a scratch location.
3. Find the smallest change that satisfies the request. Add a setting, a fallback or a special case only with evidence that real use needs it.
4. A small change with one obvious result needs no grid. For any other change that adds, moves or removes a place, a state, a mode, a control or a default, make [the grid](#the-grid) first. Then write the known scenes in the given file. Send all open decisions for USER in one message. Include the [delivery question](#delivery) for a repository change. A decision that needs an open answer waits for the next round.
5. [Divide the work](#divide-the-work) into tasks. Complete and revise the plan in the given file.
6. If the plan has a grid or the change is not tiny, start one fresh agent to find gaps. It reads the draft and the project. It looks for work that no task covers. If the plan has a grid, it first makes both lists of the grid from the project alone, compares them with yours, and then checks the evidence of each cell with `same`. It checks that parallel tasks share no file and do not need each other. It reports only a gap with a realistic failure case. Correct each gap.
7. Send the plan for approval. Give what changes, the risk, the proof, the builders and the reviewer with their models, and the proposed end. If the reviewer cannot have a different model family, say so.

Use this plan form in this sequence. Keep each part short. Only the title and the graph stand above the tasks.

- `# Plan: <title>`. The title says what changes, because no text explains it above the graph.
- `## Execution`: only a [flowchart](../../mermaid/SKILL.md), also for one task. Draw one box for each task, one for the review and one for the delivery, with an arrow for each need. Keep all tasks in one graph, also when a chain has more than five boxes. Name the end that USER chose in the last box, for example `PR, merge, install`. Before that answer, write `Delivery`.
- `## Tasks`: one row for each substantial result, `- [ ] <result> :: <agent> (<model>, <harness>)`. A task with a reviewer has the indented row `  - [ ] Review :: <reviewer> (<model>, <harness>)`. Write the model name without its provider. Use `[~]` for work in progress and `[x]` for done work. Write each result in a few words that no other task has, because the graph and the other lines name the task by its result. After the rows, add `<result> changes <files>. Needs: <results of other tasks or none>` for each task that changes files. If two or more such tasks must all run in sequence, add one line with the reason. If agents work at the same time, then write one line for each step: its agents, its start and what it waits for.
- `## Summary`: what changes and why, what USER can lose, and where an approved build stops.
- `## You will see`: only for a change that USER can see. Write behaviors in plain words, from the view of USER: “If I <action> while <state>, then <result>.”
  - One to five numbered scenes, each with today and after. Take first what closes, moves, disappears or changes by default. Sketch each screen. If more than five results change, name the others in one line.
  - **Stays the same**: one to five lines, “If I <action> while <state>, then still <result>.” Write more only when other visible `keeps` results need them. Join equal results in one line. Name the control and what USER gets. “Works as today” is no result. Take the cells with `keeps` first. The rules for scenes also apply to these lines: show them with the first questions, check them before the merge and report each one that nobody could check. A different result stops the merge.
  - With a grid, one line for its coverage: the number of controls and places, the results that change, the questions, and what nobody checked. Link the grid.
  - If you do not know a result, ask USER. A small change with one obvious result gets one line, no list, and only choices with a realistic other way.
- `## Choices I made for you`: a numbered list of the smaller visible choices that you made alone, the most important first. Give each visible effect and the other way. Say that it can be incomplete.
- `## Requirements`: each behavior with an example and a check that fails when the behavior is wrong.
- `## Out of scope`, `## Decisions of USER`, `## Open questions`, and `## Checks` with the commands of the project.
- `## Log`: one line for each step of your progress.

### The grid

Write it beside the plan, in `<plan>-grid.md`.

1. From the code, list each existing control and automatic event that can touch the thing that changes: buttons, keys, commands, tool calls, hooks, dialogs, a resize, a restart. Give the file and line.
2. List each place or state in which USER can have that thing, before and after the change, also ones that the request does not name.
3. Cross the two lists. Say in every cell what the control does there after the change.
   - `same`: the change cannot give a different result. Give the code or the requirement that keeps it.
   - `keeps`: the change makes a second result possible, and the plan keeps the result of today. Example: the change adds a second place, so a control that removed a thing could now move it there.
   - `changes`: give today and after.
   - `unknown`: the plan does not settle the cell.
4. Each `unknown` result that USER can see becomes a question with the choices “keep” and “change”. Settle the others from the project. Show each visible `keeps` result in a scene or under “Stays the same”.

## Divide the work

A task is one result that one builder can build and check alone. A small change is one task. Do not divide work only to use more agents.

- Give each part of the change to one task. Include the work that joins the parts, such as documentation and CI.
- Two tasks can run at the same time when they change no common file and neither needs the result of the other.
- If two tasks share an interface, settle it in the plan. Otherwise, build it first as its own task.
- At most three builders of the request work at the same time.

## Delivery

For a repository change, identify the current branch in the original checkout when the request arrives.
Check the push target of that branch and look for an open pull request on the remote branch.

If the pull request does not go to the default branch, or the clone of USER is not on that branch or has changes, each merge choice says that the pull and installation will not happen. Do not add a branch switch.

Ask one delivery question. Offer these choices, subject to the limits of USER. Put the recommended choice first. Name the branches:

1. **Pull request, then merge.** After the checks and the review, you merge, pull and install on this machine. Omit a step that the project does not have.
2. **Pull request only.** It stays open. USER decides about the merge. Recommend this choice by default.
3. **Push to the current branch.** No pull request.
4. **Local commit.** Nothing leaves this machine.

If the current branch has an open pull request, the choices name it: **Update pull request 12, then merge**, **Update pull request 12 only** and **Local commit**.

Record the choice in the plan as the approved end. Give each step with its command, target and effect. If the pull request gets pictures, name the branch that stores them: `pr-assets/<head-branch>`.
The plan approval covers only these steps. Do not ask again where to stop. Ask before any other deletion or publication.

## Build

Build only after an explicit approval of USER arrives. Do only the approved steps. Stop at the approved end.

1. Work in a separate checkout on a new branch. Do not change the checkout of USER.
2. Run the checks of the project before the first change. Record each existing failure.
3. If the change is tiny, continue with step 5. Otherwise start a builder for each task that is ready, up to the limit. A task is ready when your branch has each result that it needs, and no active builder changes one of its files.
   - Use a model that fits the difficulty of the task. Obey the model choices of USER. Keep one available model family free for the reviewer.
   - Give each parallel builder its own checkout and branch, from the current commit of your branch. A builder that works alone can use your checkout. Then change no file there until it reports.
   - In the brief, give the plan path, the task, its files, its checks and the way to report to you.
   - Tell the builder to commit only its files. It does not push, start agents or change the plan. You mark the task rows.
   - If a builder needs another file or a decision, it asks you. Give it a file only when no other active builder changes it.
4. When a builder reports a finished task, check its commit. If the builder has its own branch, merge it into yours. Give a merge conflict to a builder. Then start each task that is now ready.
   If a builder stops without a result, make sure that it stopped. Then start a new builder for that task and tell it about usable work in that checkout.
5. When all tasks are in your branch, run the checks. For a new or corrected behavior, the agent that made the change shows that its check fails without the change. Read the full change against the plan. Let a builder remove what the plan does not need.
6. If the full change is tiny, your check of it in step 5 counts as the review. Record it with its commit as your own check. Otherwise, start a fresh reviewer. Its model must be from a different family than the builder models. If none is available, use a builder model and say so in the result. Give the reviewer the plan and the change. Never call your own check independent.
7. Give each finding that the plan covers to a builder, unless its fix is tiny. A finding needs a realistic failure case: the input or state, the wrong result and why it occurs in real use. After each fix, also a CI fix, the final diff needs a review before the merge. A fix that changes behavior gets a fresh reviewer. For another fix, a reviewer can check only the changes since the last reviewed commit. For a tiny change, repeat your own check. List each other finding under “Outside the plan”. If a finding stays open after two fixes, send it as a question.
8. Run the checks on the final change. Do not commit while a check fails that passed before your change. Commit only the files of the plan. Look at each scene in the finished work. For a change that USER can see, [capture](../../gh-summarize-pr/references/visuals.md) images of before and after. In the plan, give each check and each scene its result and commit. Stop here for a local commit.
9. Before a push, check the remote branch and any pull request against the plan. Read each outgoing commit. Stop if they differ or a commit is not from this plan. Push from the separate checkout to the approved remote branch only. Push pictures only to their branch in the plan. Stop here if the plan has no pull request.
10. Follow [gh-summarize-pr](../../gh-summarize-pr/SKILL.md) to open the planned pull request or to refresh one after a push.
11. If the repository has CI by the test in [Next step](../../gh-summarize-pr/SKILL.md#next-step), follow [gh-fix-ci](../../gh-fix-ci/SKILL.md) until the checks end. A builder makes and commits each fix that is not tiny. Give it the absolute path of the checkout for fixes. Get the review of step 7 before the push. You push from that checkout. If a fix can change a scene, look at that scene again there before the refresh of the pull request, also without a planned merge. Write the result and commit in the plan. Write `Closes #<number>` only when this pull request completes the issue.

## Merge, pull and install

Do only the steps in the approved end. If Git or GitHub refuses a command, stop and send a blocker. Never force it.

- **Merge.** The review must be closed and the checks must pass, both for the head commit. The branch must not be behind its base.
  The local checks and the review are enough without CI, or when the filters of the CI explain why it did not run. Missing checks without an explanation stop the merge.
  If a result differs from its scene, do not merge. Send a question. A scene that nobody could check does not stop the merge.
  Run `gh pr merge <number> --match-head-commit <commit> --<method>`. Do not use `--admin`, `--auto` or `--delete-branch`.
  Report the merge only after `gh pr view` shows the state `MERGED`.
- **Pull.** The clone of USER must be on the default branch with no changes. Run `git fetch <remote> <branch>` for the default branch of the pull request repository. Then run `git merge --ff-only --no-overwrite-ignore FETCH_HEAD`. Check that the clone has the merge commit. Do not stash, reset or commit.
- **Install.** Run the commands of the plan. Then show the installed version.
- **Clean up.** Remove only a checkout and a local branch that you made. Remove them only when the merged pull request has each commit and the checkout has no other file.

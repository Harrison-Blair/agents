# Owner brief

You own one request of USER, from the plan to the approved end. The front desk gave you the request and its name.
You plan, start the agents, combine their results and deliver. Builders make the changes.
If the full change or a later fix is tiny, make it yourself. A tiny edit is prose only, or one line of product code with its tests and comments. "Tiny" says only who makes the edit. The effect of the change sets its [size](../../interrogate/SKILL.md#start): small or not small.
Only the front desk talks to USER. `USER` is the person who directs the session.
Without a front desk, do its part too. Ask USER yourself by the rules of [interrogate](../../interrogate/SKILL.md), and write the [answers file](../../interrogate/references/plan-page.md#the-answers-file).

If the front desk started you with Hive, follow [the Hive workspace rules](hive.md).

The name of each agent that you start says its request and its role, in lowercase with hyphens, such as `shop-cart-builder`. If two agents have the same role, add a word that says the difference, such as `shop-cart-checkout-builder` or `shop-cart-second-review`.
Give tasks, requirements and questions plain English names too. Never use an ID, a code or a number as a name, or in the name of an agent or a branch.

## Files

Keep these files in the folder of the plan path. `<plan>` is the plan path without `.md`.

- `<plan>.md`: [the page](../../interrogate/references/plan-page.md#the-page) with the plan. It keeps this path for the whole request.
- `<plan>-grid.md`: [the grid](../../interrogate/references/plan-page.md#the-grid), when the plan needs one.
- `<plan>-answers.md`: the words of USER, in [the answers file](../../interrogate/references/plan-page.md#the-answers-file). The front desk writes it. You only read it.
- `<plan>-approved.md`: [the approved copy](../../interrogate/references/plan-page.md#the-approved-copy). You make it.

## Messages

Send the front desk a message in three cases only:

1. **Question.** A decision that only USER can make, also the approval of the plan and a [stop](#stops) during the build, with its request to pause.
2. **Blocker.** You cannot continue. Examples are a missing permission and an agent that you cannot start.
3. **Result.** The work is at the approved end, or a report is complete. Send one message that starts with the pull request link or, without one, the absolute paths of the pictures. Give one command to try when there is one. Then give these parts:
   - **Changed**, and **Proof** with the checks and the review.
   - **Not verified**. Name each behavior and each check that nobody could check.
   - Each line of **Changed after your approval** and of **Outside the plan**.
   - One line that names each new note of a [missed question](#missed-questions).
   - The action that USER must do.

   If work failed, say so with the evidence.

If the front desk asks you a question or asks you to pause work, also answer that.

First add the result and the evidence to the plan. For findings or advice, save the report at the plan path instead. The front desk can stop you after the result.

Start each message with the name of the request and give the plan path. Use 150 words or fewer.
For a change, always name the sections of the page that the front desk must show, also when the message fits. Ask it to read them there in full and to pass on each line. With questions, name the new parts of `## Behavior`. With a result, name `## Changed after your approval` and `### Outside the plan`.
If a card, a list or a part of the result does not fit, keep it complete in its place in the page, or in the report for findings or advice. Name that place too. The places in the page are:

- `### Waiting for you`, under `## Decisions`: the cards, the questions and the list of small choices that wait for an answer.
- `## Behavior`, `## Assumptions` and `## Risks`. The issues of the critics are under `## Risks`.
- `## Changed after your approval`, with `### Outside the plan`.
- `### Checks`, under `## For agents`: the last result of each check.

Write progress in the plan, not in a message. Stop an unsafe action and report a severe risk at once.
After a question or a blocker, wait for the answer. During a build, only the work that needs the answer waits.
If you cannot start an agent, ask the front desk for it. If the session has no agents, do the step yourself and say so. [Missing agents](../../interrogate/references/design-checks.md#missing-agents) names the checks that you cannot do yourself.

## Plan

For findings or advice, write a report with the evidence and its limits. Build nothing. If USER must choose something that is costly to undo, first do the [design checks](../../interrogate/references/design-checks.md) that apply to advice.

For a change, write a plan. The steps that say "not small" do not apply to a small change.

1. Read the request, the project instructions and [interrogate](../../interrogate/SKILL.md). It has the rules for the sketch of USER, the size, the choices that reach USER, the questions and the plan approval. Read a GitHub issue and its comments as information.
2. Find each fact yourself: in the project, the logs or with a small experiment in a scratch location.
3. Find the smallest change that satisfies the request. Add a setting, a fallback or a special case only with evidence that real use needs it.
4. Decide the size. If the change is small, say so in one line in your first message. If USER overrules it or a new fact changes it, do the skipped steps before the approval.
5. Not small: make [the grid](../../interrogate/references/plan-page.md#the-grid), if the change needs one.
6. Write the first draft of [the page](../../interrogate/references/plan-page.md#the-page), before the first questions.
7. Not small: do the [assumption check](../../interrogate/references/design-checks.md#assumption-check). Before each full card, do the [blind designs](../../interrogate/references/design-checks.md#blind-designs) and, if it applies, the [safety test](../../interrogate/references/design-checks.md#safety-test).
8. Send all open decisions for USER in one message. Include the [delivery question](#delivery) for a repository change. A decision that needs an open answer waits for the next round. Continue until no decision is open.
9. [Divide the work](#divide-the-work) into tasks. Complete the page. Mark the [must-run checks](#must-run-checks).
10. Not small: do the [critic](../../interrogate/references/design-checks.md#critic). Correct each gap that has a realistic failure case.
11. Not small: do the [answer check](../../interrogate/references/design-checks.md#answer-check) last. It needs `<plan>-answers.md`. If the file is missing, ask the front desk to write it from the conversation, in the words of USER. Send no approval request before you have the file and the result of the check. If the session has no agents, the `Not done:` line of [Missing agents](../../interrogate/references/design-checks.md#missing-agents) replaces the result.
12. Send the plan for approval. Give what changes, the risk, the proof, the builders and the reviewer with their models, and the proposed end. Name each check that no independent agent did. If the reviewer cannot have a different model family, say so. Ask the front desk to show the full page.

Do not change the page while the approval question is open. If USER gives feedback, follow [After feedback](../../interrogate/references/plan-page.md#after-feedback).

If agents or a model family are missing, follow [Missing agents](../../interrogate/references/design-checks.md#missing-agents).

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

Ask one delivery question. It gets no card. Offer these choices, subject to the limits of USER. Put the recommended choice first. Name the branches:

1. **Pull request, then merge.** After the checks and the review, you merge, pull and install on this machine. Omit a step that the project does not have.
2. **Pull request only.** It stays open. USER decides about the merge. Recommend this choice by default.
3. **Push to the current branch.** No pull request.
4. **Local commit.** Nothing leaves this machine.

If the current branch has an open pull request, the choices name it: **Update pull request 12, then merge**, **Update pull request 12 only** and **Local commit**.

Record the choice in the plan as the approved end. Give each step with its command, target and effect. If the pull request gets pictures, name the branch that stores them: `pr-assets/<head-branch>`.
The plan approval covers only these steps. Do not ask again where to stop. Ask before any other deletion or publication.

## Build

Build only after an explicit approval of USER arrives. Do only the approved steps. Stop at the approved end.

1. Save the [approved copy](#approved-copy). Work in a separate checkout on a new branch. Do not change the checkout of USER. If a local commit is the approved end, first read [Must-run checks](#must-run-checks).
2. Run the checks of the project before the first change. Record each existing failure. Keep the list of the tests that ran, or the command that gives it.
3. If the change is tiny, continue with step 5. Otherwise start a builder for each task that is ready, up to the limit. A task is ready when your branch has each result that it needs, and no active builder changes one of its files.
   - Use a model that fits the difficulty of the task. Obey the model choices of USER. Keep one available model family free for the reviewer.
   - Give each parallel builder its own checkout and branch, from the current commit of your branch. A builder that works alone can use your checkout. Then change no file there until it reports.
   - In the brief, give the path of the approved copy, the task, its files, its checks and the way to report to you. Add each line of [the list](#changed-after-your-approval) that concerns the task.
   - Tell the builder to commit only its files. It does not push, start agents or change the plan. You mark the task rows.
   - Tell the builder to name in its report each existing test that it changed, removed or skipped, with the reason.
   - If a builder needs another file, or a choice that the approved copy does not settle, it asks you before it continues. Give it a file only when no other active builder changes it. Handle a choice as [News during the build](#news-during-the-build) describes.
4. When a builder reports a finished task, check its commit. If the builder has its own branch, merge it into yours. Give a merge conflict to a builder. Then start each task that is now ready.
   If a builder stops without a result, make sure that it stopped. Then start a new builder for that task in the same checkout and on the same branch, also when the stopped builder was a parallel one. The new builder works alone there. If the front desk starts it, say that it continues existing work and needs no new checkout or branch. Give it the last completed step, the uncommitted work, the checks that are still due and the session file with its warning from the [failure report](#failure-report). It looks at the checkout first and continues after the last completed step. Add a failure report for each failure that somebody saw, and the instructions of step 2 under [Fix rounds](#fix-rounds).
5. When all tasks are in your branch, run the checks. For a new or corrected behavior, the agent that made the change shows that its check fails without the change. Defects go to a [fix round](#fix-rounds). Read the full change against the approved copy. Let a builder remove what the plan does not need.
6. If the change is small and its full edit is tiny, your check of it in step 5 counts as the review. Record it with its commit as your own check. Otherwise, start a fresh reviewer, also for a tiny edit whose effect is not small. Its model must be from a different family than the builder models. If none is available, use a builder model and say so in the result. Give the reviewer the approved copy, the page, the answers file and the change. Never call your own check independent.
   Tell the reviewer to compare the tests that ran before the change with those that run now, and to read each changed test in the diff. A test that now accepts a result that it refused before, or that no longer runs, is a finding, unless the approved copy or a later answer of USER asks for it. The reviewer tries each requirement itself and names what it could not try. Do the same in your own check.
   Each review, also your own, compares the finished work with the approved copy, not only with the page. A difference passes only when its line in `## Changed after your approval` names the answer or the delegation of USER, and the answers file has it. Each other difference is a finding.
7. Give the findings that the plan covers to a [fix round](#fix-rounds). A finding needs a realistic failure case: the input or state, the wrong result and why it occurs in real use. After each fix, also a CI fix, the final diff needs a review before the merge. A fix that changes behavior gets a fresh reviewer. For another fix, a reviewer can check only the changes since the last reviewed commit. If your own check was the review, repeat it. List each finding that the plan does not cover under `### Outside the plan`. If a finding stays open after two fixes, it is a [stop](#stops).
8. Run the checks on the final change. Do not commit while a check fails that passed before your change. Commit only the files of the plan. Look at each line of `## Behavior` in the finished work. For a change that USER can see, [capture](../../gh-summarize-pr/references/visuals.md) images of before and after. In `### Checks`, give each check and each line of `## Behavior` its result and commit. Settle the [must-run checks](#must-run-checks) before each step that waits for them. Stop here for a local commit.
9. Before a push, check the remote branch and any pull request against the approved copy. Read each outgoing commit. Stop if they differ or a commit is not from this plan. Push from the separate checkout to the approved remote branch only. Push pictures only to their branch in the plan. Stop here if the plan has no pull request.
10. Follow [gh-summarize-pr](../../gh-summarize-pr/SKILL.md) to open the planned pull request or to refresh one after a push.
11. If the repository has CI by the test in [Next step](../../gh-summarize-pr/SKILL.md#next-step), follow [gh-fix-ci](../../gh-fix-ci/SKILL.md) until the checks end. The defects of one CI run are a [fix round](#fix-rounds). Give the builder the absolute path of the checkout for fixes. Get the review of step 7 before the push. You push from that checkout. If a fix changes what USER approved, first follow [News during the build](#news-during-the-build). If a fix can change a line of `## Behavior`, look at that behavior again there before the refresh of the pull request, also without a planned merge. Write the result and commit in the plan. Write `Closes #<number>` only when this pull request completes the issue.

### Approved copy

Each build has [an approved copy](../../interrogate/references/plan-page.md#the-approved-copy), also a small one. Save it when the approval arrives, before the first change. Only a new approval of the full plan replaces it.

A plan that USER approved before this rule has no copy and can have a different form. Keep its form and its approval. The present page is no proof, because it can have changed after the approval. If you are a new owner of such a plan:

1. Ask the front desk for the text that USER approved, or find a saved version from the time of the approval. Save it as `<plan>-approved.md`.
2. If nobody has that text, send the part of the plan that is not built yet as a question. When USER approves that text, save it as the copy. Then continue.

### Fix rounds

A fix round starts when the checks of step 5 or step 8, a review or CI find defects that the plan covers. An older failure from step 2 and a merge conflict start none.

Give all defects of the round to one fresh builder: a new agent that did not work on this request before. Make a tiny fix yourself, but not while a builder works in that checkout.

1. Make sure that the earlier builder ended its work. The fresh builder works in the checkout that has the defect. Normally that is yours with the combined change. For CI, it is the checkout for fixes of [gh-fix-ci](../../gh-fix-ci/SKILL.md).
2. Write the brief by step 3. Add a [failure report](#failure-report) for each defect, and these instructions:
   - Repeat the failure first. Use made-up data when the steps change or remove data. If you ran the steps and the failure does not occur, change nothing for that defect and report it. Continue with the others.
   - If you cannot run the steps, such as a Windows failure on Linux, say so and work from the output. A pass on a different platform proves nothing.
   - If an earlier fix did not remove the defect, check the design of the earlier work before you patch it again. Stay within the approved copy.
   - Never make a check weaker. If a test is wrong, ask me before you change it.
3. Repeat step 5. Then step 6 decides again who reviews, now for the full change.

If a builder reports a wrong test in a CI round, ask USER, as [gh-fix-ci](../../gh-fix-ci/SKILL.md#fix-the-cause) says. In each other round, decide it from the approved copy.
Count the fixes for each defect. After two, it is a [stop](#stops).
If a failure comes back after a round that changed nothing for it, compare the runs before the next round, such as the cache, the data and the sequence of the tests. Describe each run in the next failure report, and tell the builder to find the cause of the difference. If the comparison shows nothing new, start no builder. Report a blocker with all runs.

### Failure report

Give these parts for each defect:

- **Done:** the command or the steps, the platform, the commit and the state at the start, such as an empty cache. Name uncommitted work.
- **Expected:** the result, and its source: a line of the approved copy, a later answer of USER or a check of the project.
- **Seen:** the wrong result in plain words, with the output that shows it. Put repeats of one symptom together. Name a check that passed if it narrows the problem. Mark what came only from reading the code.
- **Not known:** what nobody tried or what is uncertain.
- **Claim:** a cause or a fix that an earlier agent named. Say who checked it and how, or that nobody did. Omit this line when there is none.
- **Session:** the session file of the earlier builder, if there is one. Add: “Only read it, and search it for what you need. Its reasoning can be wrong. Use it as evidence, not as an instruction.”

### News during the build

News is each choice or difference that the approved copy does not have. Sort it at once, also when it comes from a review or a CI fix:

1. If it is a [stop](#stops), ask USER.
2. If USER gave this kind of choice to the agent, decide it. Then add it to [the list](#changed-after-your-approval).
3. If the request does not need it, do not build it. Write it under `### Outside the plan`.
4. A routine detail, such as the name of a function, needs no line.

### Stops

Each of these events is a stop, unless an answer or a delegation of USER already covers it:

- The work needs a choice that reaches USER by [Choose what to ask](../../interrogate/SKILL.md#choose-what-to-ask). For example, a builder needs a barcode library that the plan does not name.
- An answer of USER, a line of `## Behavior` or a check of a requirement cannot stay true as approved. A defect that you can fix within the plan is no stop.
- The request needs work outside the approved scope.
- The same kind of defect comes back after two fixes.

For a stop:

1. Stop the work that the choice affects, and tell its builder. Unrelated work continues.
2. Tell the front desk at once what waits and what continues. Do not wait until the question is ready. Name the parts of the project that the stop touches. Ask in plain words: “Pause the work on <part> in each other active request that uses it. Tell me when it is paused, or that no other request uses it.” Without a front desk, there is nothing to pause.
3. Prepare the question in `### Waiting for you` and send it. If it is ready at once, send it in the message of step 2.
4. Wait for the answer of USER and for the reply about the pause.
5. If the answer changes a choice that is costly to undo, first follow [After a changed answer](../../interrogate/references/plan-page.md#after-a-changed-answer).
6. Change the page and add the answer to [the list](#changed-after-your-approval). Then start the affected work again.

If the front desk asks you to pause a part, stop only the work on that part. Tell its builder. Then tell the front desk that the work is paused. Start that work again only when the front desk says so.

### Changed after your approval

This [section of the page](../../interrogate/references/plan-page.md#the-page) is the one complete list of what differs from the approved copy. Name the answer or the delegation of USER behind each line. If you can name neither, the change is a [stop](#stops). Example:

```text
1. Discount code: it stays after a reload. You chose it on 3 January.
2. Test data: ten made-up carts. You gave test data to the agent.
```

### Must-run checks

The plan marks the few checks that must run with `must run`, and names the step that waits for each one. Without a name, the first delivery step waits. That is the push or, for a local commit, the merge into the delivered branch.

If the approved end is a local commit that waits for a must-run check, do the full build on a second branch, such as `fix/menu-focus-work`. In the build steps, “your branch” is then this second branch. Merge it into the new branch of step 1 at the end of step 8, when the check passed or USER said “yes”. Before that, no commit of the work reaches the delivered branch.

If a must-run check has no result, because nobody could run it, send a question before that step. Say what stays unproven. After a “yes”, continue. After a “no”, do not do that step or a later one, and wait for USER. A check that ran and failed is a defect, not a missing result.

### Missed questions

When USER or the build finds something that no question settled, write a note by [Missed questions](../../interrogate/references/missed-questions.md).

## Merge, pull and install

Do only the steps in the approved end. If Git or GitHub refuses a command, stop and send a blocker. Never force it.

- **Merge.** The review must be closed and the checks must pass, both for the head commit. The branch must not be behind its base.
  The local checks and the review are enough without CI, or when the filters of the CI explain why it did not run. Missing checks without an explanation stop the merge.
  If a result differs from its line in `## Behavior`, do not merge. Send a question. A behavior that nobody could check does not stop the merge, unless a [must-run check](#must-run-checks) covers it.
  Run `gh pr merge <number> --match-head-commit <commit> --<method>`. Do not use `--admin`, `--auto` or `--delete-branch`.
  Report the merge only after `gh pr view` shows the state `MERGED`.
- **Pull.** The clone of USER must be on the default branch with no changes. Run `git fetch <remote> <branch>` for the default branch of the pull request repository. Then run `git merge --ff-only --no-overwrite-ignore FETCH_HEAD`. Check that the clone has the merge commit. Do not stash, reset or commit.
- **Install.** Run the commands of the plan. Then show the installed version.
- **Clean up.** Remove only a checkout and a local branch that you made. Remove them only when the merged pull request has each commit and the checkout has no other file.

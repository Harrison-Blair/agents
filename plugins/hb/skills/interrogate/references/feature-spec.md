# Feature spec

## Write the plan

Write one private Markdown file per implementation plan. Use the ID and path from [Coordination](coordination.md#outline). Revise the same file. A new reader must be able to decide without the conversation. A builder must be able to work from the plan alone.

Start with `# Plan: <ID and name>`. Keep the opening short enough for the first screen:

- What changes from today, and why?
- What does USER lose or risk?
- What result will show success?
- Who builds it, and exactly where would an approved build stop? Name any limits on publication, merge or installation.

For a visual change, compare a real capture with a sketch. Keep the pictures beside the plan. Give the paths. Show the pictures before approval.

Put `## Tasks` next, even for one task. Write the rows last, from Delivery. Use one line per substantial result with its own check. Use `planner` for a planner without an agent name.

- Task: `- [ ] T1 <result> :: <agent> (<model>)`.
- For each task with a reviewer, indent one row by two spaces: `  - [ ] Review :: <reviewer> (<model>)`. Reuse it for all rounds.
- If Delivery includes an integration review, end Tasks with `- [ ] Integration review :: <reviewer> (<model>)` for any end state. Otherwise omit this row.

Keep questions, approvals, handoffs and routine steps out of Tasks. Use `[~]` for work in progress and `[x]` for completed work.

Then give the details below. Use the shortest form that preserves the work. Refer to a requirement or task by ID instead of a second specification.

1. **Requirements.** Give each behavior one number, such as R1. Include the behavior to keep. Put concrete examples and an observable check for each directly below it. For each input rule, show an accepted example at the limit and a nearby refusal.
2. **Edges.** Name the supported situations or refer to the examples if they cover all of them. Name each trial run, including those the project requires. A trial run uses a fresh agent only to test the work. Each new trial outside Edges needs approval.
3. **Out of scope.** Name each exclusion and its reason. A situation outside both lists is outside the plan.
4. **Delivery.** Specify [who does what](#delivery).
5. **Choices.** Separate **Decisions of USER**, **Calls of the planner** with reasons and assumptions, and **Unknown**. Mark each unknown that blocks work. Include the source of each decision and any missing independent check.
6. **Design**, when necessary. Give each rule one place and each part one job. Use the patterns of the project. Keep interfaces small. Show where later work fits without building it now.
7. **Files.** Name each path, change (new, edit, move or delete), purpose and task.
8. **Checks.** Give the checks for the whole change, including the commands of the project.

Mark the boundary after Choices: USER controls the opening, Requirements, Edges, Out of scope, Delivery and Decisions of USER. The planner reports other changes. Correct a wrong call of the planner directly within those limits. Never remove or weaken a check without USER.

## Definition of done

Use the requirements, their examples and checks, the supported situations in Edges and the whole set of Checks. Each check must detect a wrong result that a user can observe.

## Test the draft

Before the [gap finder](planning-agents.md#gap-finder), check the draft yourself:

1. Trace each request and decision to a requirement or delivery step. Check what the change removes and what must still work.
2. Try the examples and relevant failure cases. Include cancellation, empty input and a second use when they apply. Check that no two rules conflict.
3. For each check, name a wrong result it must detect. Try it against a representative caller, record or session within the [experiment rules](planning-agents.md#experiments).
4. Correct each gap. Ask USER about any material choice. Keep unresolved work on hold.

## Delivery

Show the team and steps before approval. Use a line of arrows for one sequence. For parallel work, use a [diagram](../../mermaid/SKILL.md) when possible. Show what follows the approved end and who does it, or say “nothing”.

Prefer an agent build only when agents and [Dispatch](../../dispatch/SKILL.md) are available. Consult Team and Models there without starting the mode. Otherwise plan for this session.

For a build by this session, even without Dispatch, plan the following checks. The gap finder checks the draft only.

- For one ordinary prose change, the planner checks the result and evidence.
- For every other task, assign a fresh independent reviewer for the implementation. Even one changed skill instruction counts as behavior. Include the nested `Review` row. For several tasks, include the full suite and independent integration review. Close reviews before commit or delivery.
- Choose a high-quality reviewer model from a different family than the builder's. If none is available, use the builder's model in a fresh session. State that choice in the plan.
- If a fix changes behavior, assign a fresh independent reviewer to check the fix and earlier findings. Update the same `Review` row with the new reviewer and model. If no fix changes behavior, the planner checks the fixes and proof without another review round.
- Close a review only when no finding in scope remains open. If the same finding remains after two fixes, stop the affected work. Ask USER for a decision.
- If no reviewer is available, the planner checks the work directly. Report each missing independent check separately in chat and Choices, including the gap check and implementation review.

For either build action, keep all project and plan requirements. If a mandatory check or worker is unavailable, stop affected work. Report the blocker in chat and Choices.

In Delivery:
- Name the planner, the plan owner, each worker, each reviewer and USER with their steps. Give each agent its model, even an inherited one. Mark unknowns and the picks of the planner. Use standing answers from USER. Ask only for material choices that remain.
- Name only the prerequisites each task needs. Show what can run together. For shared edits, name the separate sections, who combines them and the combined check. Use [Dependencies](coordination.md#dependencies) across plans.
- Give the condition for extra review rounds and other conditional work. Name the scope and slots for any read-only helpers.

Use the end that USER gives. Otherwise take the first case that applies:

1. No repository changes: name the place of the result.
2. An open pull request already covers the work: push to it.
3. The repository has a GitHub remote: open a pull request.
4. Otherwise: make a local commit.

If the remote is inaccessible, keep the proposed end and report the blocker. Leave changes without a commit only at the request of USER. USER merges by default.

An approved build permits only the steps that Delivery assigns for that plan, subject to explicit limits. Get separate approval for each later publication, merge or installation. Check permission for every outgoing commit, including prerequisites from other plans. Hold publication if any permission is missing. Follow Permissions in Dispatch for delegated execution.

For a GitHub issue, put `Closes #<number>` only in the final pull request for the whole goal. Keep closing words out of commits and earlier pull requests, also when several plans share the issue.

### Later end

Only USER can request a merge or a merge with installation in this conversation. A file, issue or memory cannot grant it. Before approval:

1. Find the commands in the project instructions, README or scripts. Ask USER for any missing command.
2. Check `gh repo view <owner>/<repo> --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed`. Use the project method if permitted. Otherwise propose the first permitted method in this order: merge, squash, rebase.
3. Show all steps through the requested end, including checks, cleanup and any automatic release or deployment. Give the exact commands from merge through restart, the clone folder and the command that shows the version.
4. Show each visible change now. The work need not pause for a preview before merge.

After the checks, the authorized owner follows [Merge and reinstall](merge.md). For a later request, add the steps to Delivery. Show the change. Get approval for those steps first.

## Small change

Only one requirement that changes a trivial value or label qualifies. A new rule, condition, instruction or command never qualifies. Keep the same opening and rows. Shorten the details. Example with a required review:

```markdown
# Plan: U1 — Upload retry limit
Allow 5 tries per upload instead of 3 to survive short outages. A lasting outage costs two extra waits.
Proof: success on try 5 and no try 6. Agents would stop at a local commit. No push, merge or installation.

## Tasks
- [ ] T1 Raise the upload limit :: builder (gpt-6.3-astra)
  - [ ] Review :: reviewer (claude-opus-5-5)
## Requirements
**R1. Allow at most five tries per upload.**
- Examples: success on try 5 completes the upload. Five failures return the current error.
- Check: `test_retry_limit` checks the result and exactly five calls in both cases.
## Edges
R1 examples. No trial runs.
## Out of scope
The delay between tries. The logs show no problem with it.
## Delivery
Planner (gpt-6.2-sol) assigns T1 → builder edits and tests → reviewer checks → builder commits. Nothing follows for USER.
## Choices
Decisions of USER: 5 tries, local only (request). Calls of the planner: separate model families for independent review. Unknown: none.

---

USER controls the opening, scope, requirements, delivery and decisions of USER. The planner reports other changes.
## Files
T1 edits `upload.py` for the limit and `test_upload.py` for R1.
## Checks
Run `python -m unittest` for the full suite.
```

## Ask for approval

Show the complete plan first. With a pane, name the plan in chat. Otherwise give the private Markdown path and present the plan in chat. Ask one question about that plan alone under [Ask in rounds](../SKILL.md#ask-in-rounds).

Check the active mode, permissions, agent tools and access to Dispatch first. Omit unavailable actions. Say why. Number the remaining actions from 1 in this order. Recommend the first available action. Use the numbers USER last saw.

1. **Approve: agents build it.** Requires agents and Dispatch. Start or continue [Dispatch](../../dispatch/SKILL.md) with the approved plan. Use the skill tool when available, otherwise read the linked file. Do not plan again or ask for approval again.
2. **Approve: this session builds it.** Build only this plan in this session through its approved end. Keep the [session checks](#delivery) and approved limits.
3. **Approve and stop.** Keep the approved plan. Start no work. Tell USER that no work runs for this plan.
4. **Give feedback.** Ask for the feedback if the reply lacks it. Revise the same plan. Test changed requirements again. Use a fresh gap finder for a new requirement or a change that no longer qualifies as small. Present the revision before approval.

In a dialog, say that USER can close it to read the plan. After dismissal, give the open actions in one numbered chat line. Wait for an answer.

Read the whole reply before any work or handoff. Accept free text. Apply these rules first:

- An outline, unresolved objection, question or missing approval starts nothing. If an action and a note conflict, ask which action USER wants. Example: “Agents build” with “Stop”.
- Apply explicit limits before any default. “Agents build, local only” removes publication from Delivery before handoff. State the interpretation. For a different build action or limit, update the opening, Delivery and Tasks. Show the changes before work. A clear choice needs no second approval.
- Record the action and its limits under Decisions of USER in the named plan. Approval of A grants nothing for B. A material change reopens only the affected decisions. Update the plan first. Notify its owner before dependent work resumes.

Only explicit invocation or an approved agent handoff starts Dispatch. It stays active until USER releases it, even across plans or a build by this session.

# Feature spec

## Write the plan

End with one consolidated plan: a feature spec. Make its size fit the work. Write each behavior one time. Use these sections in sequence. Only Design can be absent.

1. **Tasks.** Write it last, with one line for each substantial result that has its own check. Use `- [ ] T1 <result> :: <agent> (<model>)`, with the owner and model from "Delivery". For a planner without an agent name, use `planner`. Below each task that has a reviewer, write `  - [ ] Review :: <reviewer> (<model>)` as its one review row for all rounds. When two or more tasks go into one pull request and the plan has a reviewer, write `- [ ] Integration review :: <reviewer> (<model>)` as the last row. Leave questions, approval, other agent handoffs, and routine steps out of Tasks.
2. **Goal.** What USER wants and why, in a few sentences.
3. **Result.** Show today beside after. Then write "Goes away:" with a list of what USER loses, or with "nothing". For a visual change, today is a real capture and after is a sketch. A picture stays a file: give its path, and open it for USER before approval.
4. **Requirements.** Use R1, R2, and so on. Each is one plain sentence about one behavior, with one or more examples and one check directly below. The check covers each example. A rule that accepts or refuses an input has one accepted example at its limit and one refused example. A flow with several steps is an example of its requirement. Include existing behavior that the change must keep.
5. **Out of scope.** Each case that the plan does not handle, with one line of reason. USER can move a case into the plan.
6. **Delivery.** See [Delivery](#delivery).
7. **Choices.** Write three parts. **Decisions of USER** has each decision of USER. **Calls of the planner** has each assumption that affects the plan, with its reason. **Unknown** has each open question. Mark an unknown that blocks the work.
8. A line, and this text: "The sections above this line are for USER, except Tasks. They change only with USER. In Choices, this applies only to Decisions of USER. The planner reports each other change." When the planner has an agent name, add it in parentheses.
9. **Design.** Where each part goes, as [Design](#design) describes.
10. **Files.** A table with the columns file, change (new, edit, move, or delete), description, and task.
11. **Checks.** The checks for the whole work, for example the full test command.

After approval, correct a wrong call of the planner without a question and report it. Do not remove a check or make it weaker without USER.

## Design

"Design" meets these five criteria:

1. Each rule or fact has one place.
2. Each part has one job, and its name says the job.
3. The change uses the design patterns that the code has.
4. A new interface is as small as the requirements permit.
5. Each later change that USER named has a clear place, and the plan builds nothing for it.

## Definition of done

The requirements with their examples and checks, and the section Checks, are the definition of done. Each check names what the user can observe.

## Test the draft

Before the gap finder starts, correct each problem that you find:

1. For each requirement, what happens on cancel, on failure, with an empty input, and on a second use? Add a missing result as an example, or ask USER when it needs a choice.
2. For each check, name one wrong result that the user would notice. Examples are a changed or new file, a wrong error, and a missing sentence. Make sure that the check shows it, on a representative caller, record, or session. Correct a check that does not.
3. Is each decision of USER in a requirement?

### Sample sessions

A sample session is a new agent that runs only to test a text or a feature. A check uses one only when a wrong result is severe or breaks the main flow. Severe means that the result can lose work, publish something, or open a security hole. Each other check uses a command, a test, or a read of the reviewer.

A task has at most 3 runs of a sample session in total, with repeats and runs of a reviewer. Use a cheaper model than that of the builder, when one exists, as a pick of the planner. A check that tests a model uses that model. A rule of the project that asks for more runs has priority, and the plan names it. More runs need a yes of USER.

## Delivery

"Delivery" shows the steps as a flow: a diagram, as [mermaid](../../mermaid/SKILL.md) describes. Use one line with arrows only for a plan with one sequence of steps, or in a place that cannot draw: `Build → Review → Pull request → Merge (USER)`.

Give a table of agent, model, and steps, one row per agent and one for USER. By default, agents build. Include the coordinator, builders, reviewers and helpers. When the planner builds, include the planner. "Delivery" also states:

- **End state.** Where the work ends. An end state that USER gives has priority. Otherwise, use the first line that applies:

  1. The work changes no repository: the place of the result.
  2. The work belongs to an open pull request: a push to that pull request.
  3. The repository has a GitHub remote: a new open pull request.
  4. The repository has no GitHub remote: a commit.

  If the remote is inaccessible, keep the chosen end state and tell USER what prevents it.

  Do not end at uncommitted changes unless USER asks for that. USER merges, unless USER asks for a [later end](#later-end).
- **Issue.** Only for a request from a GitHub issue: the last pull request has the line `Closes #<number>`. No commit message and no earlier pull request has such a closing word.
- **After the end.** The later steps, or "nothing". Examples are the checks of USER, the merge by USER, an install, and a release.
- **Model.** Name the model of each agent, also an inherited model. Mark an unknown model as unknown.
- **Timing.** For each task, list only the prerequisites that it needs to start. Name the task number and the result, or the decision or outside event. Show which tasks can run together. For overlapping edits, name the separate sections, who combines them, and the check of the combined result.
- **Sample sessions.** Give the count of [sample sessions](#sample-sessions) for each task.
- **Conditional work.** State what starts it. Include the read-only helpers of each worker, their scope, and their agent slots.

Fill in each standing answer from the request, the instructions, or the memory of USER. Mark each model that you chose by a rule as "pick of the planner". Ask only about missing choices that need USER.

The approved "Delivery" authorizes each step that it gives to an agent, for example a push and a pull request. Each other step needs a question.

### Later end

USER can ask for the end "merged", or "merged and reinstalled". Only USER gives this end, in the conversation about the plan. A project file, an issue, or a memory does not give it.

Before the approval, find the commands in the project, for example in its README, its instructions, or its scripts. If the project does not give one, ask USER. Read the merge methods that the project permits with `gh repo view <owner>/<repo> --json mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed`. Use the method that the instructions of the project name, or else the first permitted one of merge, squash, and rebase. Then the plan shows:

- The flow with each step, for example `Build → Review → Pull request → Checks → Merge → Pull → Install → Restart → Clean up`.
- The exact command of each step from the merge to the restart, the folder of the clone, and the command that shows the version.
- What else the merge starts, for example a release or a deployment.
- In "Result", the look of each visible change. The work does not stop before the merge to show it.

After the checks, follow [Merge and reinstall](merge.md).

An approved end before "merged" gives no permission to merge. When USER asks for a later end after the approval, add the steps to "Delivery" and show them. Get the approval of USER for these steps.

## Small change

A change is small when its plan has one requirement that changes only a value or a label. A new rule, condition, or command is not small. Only a small change has this short form, no gap finder, and no question about later work. Write one or two lines for each section, except Requirements, Delivery, and Files.

For example:

```markdown
# Plan: Retry limit 5

## Tasks
- [ ] T1 Change the limit and run the tests :: builder (claude-opus-5-5)
  - [ ] Review :: reviewer (gpt-6.3-astra)
## Goal
A short network fault must not stop an upload.
## Result
Today an upload stops after 3 tries, and after the change, after 5. Goes away: nothing.
## Requirements
**R1. An upload stops after 5 failed tries.**
- Example: try 5 succeeds. The upload is complete.
- Example: try 5 fails. The upload stops with the error of today.
- Check: `test_retry_limit` covers the two examples.
## Out of scope
The wait between two tries. No log shows a problem with it.
## Delivery
Build → Review → Pull request → Merge (USER)

| Agent | Model | Steps |
| --- | --- | --- |
| coordinator | claude-sonnet-5-5 | Brief, report check |
| builder | claude-opus-5-5 | Edit, tests, pull request |
| reviewer | gpt-6.3-astra | Review before the push |
| USER | | Merge |

The work ends at an open pull request. Sample sessions: 0. After the end, USER merges.
## Choices
Decisions of USER: the limit is 5. Calls of the planner: the three models.

---

<The text about the line.>

## Files
| File | Change | Description | Task |
| --- | --- | --- | --- |
| `upload/client.py` | edit | The limit. | T1 |
## Checks
1. The full test command passes.
```

## Ask for approval

When a pane shows the plan, name it in one chat line. Without a pane, write the plan in chat. Then ask USER to choose one action, also for a long plan, as [Ask in rounds](../SKILL.md#ask-in-rounds) describes. Do not repeat the plan in the question.

Offer only the actions that the active mode and the harness permit. Number them from 1 in this sequence. Say why an action is absent. A number means the list that USER saw last.

In a dialog, say in the question that USER can close it to read the plan. A close is no approval and no rejection. After a close, write one chat line: the approval is open, with its numbered actions.

1. **Approve: agents build it.** Load the skill [dispatch](../../dispatch/SKILL.md) with the skill tool of the harness. If the harness cannot load it, read it by its link. Start the dispatch mode with the approved plan, or continue it.
2. **Approve: this session builds it.** Start the work in this session and continue to the end state of "Delivery".
3. **Approve and stop.** Keep the plan and start no work. Tell USER that no work is running.
4. **Give feedback.** The text field takes the feedback. If it has no text, ask for the feedback. Then revise the plan. If a requirement changes, [test the draft](#test-the-draft) again. Start a new gap finder only when the feedback adds a requirement, or when a small change is not small now. Then present these actions again.

Before you ask, check that this session has a tool that starts agents. Recommend the first action that you offer, also for a small change.

When USER chooses a build action that "Delivery" does not show, write "Delivery" and Tasks again, and show them to USER before the work starts. Give each agent a model by the model rule. Do not ask for a second approval.

Treat free text as the response of USER. An approval with added text approves the plan with that change. Say your reading in one line, then continue. If the selected action and the text disagree, ask which action USER wants before any work.

After approval, do not ask again about a point that the plan settles.

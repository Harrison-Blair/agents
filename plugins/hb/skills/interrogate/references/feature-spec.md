# Feature spec

Use this file when no meaningful choice remains.

## Write the plan

End with one consolidated plan: a feature spec. Make its size fit the work. Write each behavior one time. Use these sections in this sequence. Only Design can be absent.

1. **Tasks.** Write this section last. Write one line for each substantial result that has its own check. Use `- [ ] T1 <result> :: <agent> (<model>)`, with the owner and model from "Delivery". For a planner without an agent name, use `planner`. Below each task that has a reviewer, write `  - [ ] Review :: <reviewer> (<model>)` as its one review row for all rounds. Two or more tasks can go into one pull request. When that plan has a reviewer, write `- [ ] Integration review :: <reviewer> (<model>)` as the last row. Leave questions, approval, other agent handoffs, and routine steps out of Tasks.
2. **Goal.** What USER wants and why, in a few sentences.
3. **Result.** Show today beside after. Then write "Goes away:" with a list of what USER loses, or with "nothing". For a visual change, today is a real capture and after is a sketch. A picture stays a file: give its path, and open it for USER before approval.
4. **Requirements.** Use R1, R2, and so on. Each requirement is one plain sentence about one behavior, with one or more examples and one check directly below. The check covers each example. A rule that accepts or refuses an input has one accepted example at its limit and one refused example. A flow with several steps is an example of its requirement. Include existing behavior that the change must keep.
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

Test your own draft before the gap finder starts. Correct each problem that you find:

1. For each requirement, what happens on cancel, on failure, with an empty input, and on a second use? Add a missing result as an example. If it needs a choice of USER, ask.
2. Does each check fail when the behavior is wrong? Try it on a representative caller, record, or session.
3. Is each decision of USER in a requirement?

## Delivery

"Delivery" shows the steps as a flow. Draw a diagram as [mermaid](../../mermaid/SKILL.md) describes, or write one line with arrows: `Build → Review → Pull request → Merge (USER)`.

Then give a table with one line for each agent: agent, model, and steps. USER is one line, with the steps of USER. By default, agents build: the table has the coordinator, each builder, each reviewer, and USER. When the planner builds, the table has the planner and USER. "Delivery" also states:

- **End state.** Where the work ends. An end state that USER gives has priority. Otherwise, use the first line that applies:

  1. The work changes no repository: the place of the result.
  2. The work belongs to an open pull request: a push to that pull request.
  3. The repository has a GitHub remote: a new open pull request.
  4. The repository has no GitHub remote: a commit.

  A remote that the session cannot access does not change the end state. Keep the pull request as the end state, and tell USER what prevents it.

  Do not end at uncommitted changes unless USER asks for that. USER merges.
- **After the end.** The steps after the end of the work, for example an install or a release. If there are none, say so.
- **Model.** Name the model of each agent, also an inherited model. Mark an unknown model as unknown.
- **Timing.** For each task, list only the prerequisites that it needs to start, by task number and result. Show which tasks can run together. For overlapping edits, name the separate sections, who combines them, and the check of the combined result.
- **Conditional work.** State what starts it. Include the read-only helpers that a worker can start, their scope, and their agent slots.

Fill in each standing answer from the request, the instructions, or the memory of USER. Mark each model that you chose by a rule as "pick of the planner". Ask only about missing choices that need USER.

The approved "Delivery" authorizes each step that it names, for example a push and a pull request. A step that it does not name needs a question.

## Small change

A change is small when its plan has one requirement that changes only a value or a label. A new rule, condition, or command is not small. Only a small change has this short form, no gap finder, and no question about later work. Write one or two lines for each section.

Hypothetical example:

```markdown
# Plan: Retry limit 5

## Tasks
- [ ] T1 Change the limit and run the tests :: builder (claude-opus-5-5)
  - [ ] Review :: reviewer (gpt-6.3-astra)
## Goal
A short network fault must not stop an upload.
## Result
Today an upload stops after 3 tries. After the change, it stops after 5 tries. Goes away: nothing.
## Requirements
**R1. An upload stops after 5 failed tries.**
- Example: try 5 succeeds. The upload is complete.
- Example: try 5 fails. The upload stops with the error of today.
- Check: `test_retry_limit` covers the two examples.
## Out of scope
The wait between two tries. No log shows a problem with it.
## Delivery
Build → Review → Pull request → Merge (USER). A builder (claude-opus-5-5) edits, tests, and opens the pull request. A reviewer (gpt-6.3-astra) checks the change before the push. The work ends at an open pull request. After the end, USER merges.
## Choices
Decisions of USER: the limit is 5. Calls of the planner: the two models.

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

Show the plan, and give a short summary of it in chat. Then ask USER to choose one action, also for a long plan. Use the question tool as [Ask in rounds](../SKILL.md#ask-in-rounds) describes. Keep these numbers and this sequence. Do not repeat the plan in the question.

Say in the question that USER can close the dialog to read the plan. A close is no approval and no rejection: the approval stays open. Accept a number in chat, or open the dialog again when USER asks.

1. **Approve: agents build it.** Load the skill [dispatch](../../dispatch/SKILL.md) with the skill tool of the harness. If the harness cannot load it, read it by its link. Start the dispatch mode with the approved plan, or continue it.
2. **Approve: this session builds it.** Start the approved work in this session and continue to the end state of "Delivery".
3. **Approve and stop.** Keep the plan and start no work. Tell USER that no work is running.
4. **Give feedback.** The text field takes the feedback. Revise the plan and present these actions again.

Mark action 1 as recommended, also for a small change. If the harness cannot start agents, recommend action 2.

Do not offer an action that the active mode or the harness does not permit. Say why it is not offered.

USER can choose a build action that differs from the executor that "Delivery" shows. Then write "Delivery" and Tasks again for that choice, and show them to USER before the work starts. Give each agent a model by the model rule. Do not ask for a second approval.

Treat free text as the response of USER. An approval with added text approves the plan with that change. Say your reading in one line, then continue. If the number and the text disagree, ask which action USER wants.

After approval, do not ask again about a point that the plan settles.

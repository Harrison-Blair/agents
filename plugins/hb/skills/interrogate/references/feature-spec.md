# Feature spec

Use this file when the frontier is empty. The frontier is empty when each meaningful decision has an answer, an explicit delegation, or an explicit deferral. Use this sequence, as [planning agents](planning-agents.md) describes: the sweep, the draft plan, the gap finder, the last round, and then the plan.

## Write the consolidated plan

End with one consolidated plan: a feature spec. Make its size fit the work.

A plan always has Tasks, Overview, Result, Requirements, Files, Checks, and Delivery. It has User flows, Cases, Out of scope, Design, and Decisions only when they have content. Put the sections in this sequence. Write the section Tasks last.

1. **Tasks.** Write one line for each substantial result that can be checked separately. Use `- [ ] T1 <result> :: <agent> (<model>)`. Take the owner and model from "Delivery". For a planner without an agent name, use `planner`. Below each task that has a reviewer, write one review row: `  - [ ] Review :: <reviewer> (<model>)`. When two or more tasks go into one pull request and the plan has a reviewer, the last row is `- [ ] Integration review :: <reviewer> (<model>)`. Use the same review row for each round. Leave questions, approval, other agent handoffs, and routine steps out of Tasks. Keep the full sequence in "Delivery" and the verification in "Checks".
2. **Overview.** The goal and the change, in a few sentences.
3. **Result.** What the user gets: the output, a sketch, or a capture. Show it before approval.
4. **User flows.** Each flow as numbered steps, from what the user does to what the user sees.
5. **Requirements.** Each requirement is one plain numbered sentence: R1, R2. Include existing behavior that the change must keep.
6. **Cases.** A table with the columns number, state or input, expected result, and requirement. For each requirement that accepts or refuses an input by its form, give two cases. One case is at the limit that it accepts. One near case is a case that it refuses. For a case from a [case table](planning-agents.md#case-table), name its line or lines, for example `(S4, G2)`.
7. **Out of scope.** Each case that the plan does not handle, with one line of reason. For a case from a case table, name its line or lines. USER can move a case from this list into the plan.
8. **Delivery.** The steps, the agents, and the end of the work, as [Delivery](#delivery) describes.
9. A line, and this sentence: "The sections above this line are the sections of USER, except Tasks. Tasks and the sections below this line are the sections of the planner, and the planner reports each change." The agent that writes the plan is "the planner". When the planner has an agent name, write that name in parentheses after the first "the planner", for example "the planner (`agents-coordinator`)".
10. **Design.** Where each part goes, and where each later change that USER named goes.
11. **Files.** A table with the columns file, change (new, edit, move, or delete), description, and task.
12. **Checks.** How to check each case and each requirement.
13. **Decisions.** Three parts: **Decisions of USER**, the decisions of USER. **Calls of the planner**, each assumption that affects the plan and its reason. **Unknown**, each open question, with each deferred decision that blocks implementation marked.

The line divides the plan. Overview, Result, User flows, Requirements, Cases, Out of scope, and Delivery are the sections of USER. After approval, they change only with USER. Tasks is above the line, but it is your section. Design, Files, Tasks, Checks, and Decisions are your sections. Report each change to them. Do not remove a check or make it weaker without USER.

## Design

"Design" says where each later change that USER named goes. The plan builds nothing for a later change. "Design" meets these five criteria:

1. Each rule or fact has one place.
2. Each part has one job, and its name says the job.
3. The change uses the design patterns that the code has.
4. A new interface is as small as the requirements permit.
5. Each later change that USER named has a clear place, and the plan builds nothing for it.

## Definition of done

The sections **Cases** and **Checks** are the definition of done of the plan.
For each consequential outcome, state what the user can observe and how to check it.
Include existing behavior that the change must preserve.
Use a representative caller, record, or session to test the proposed criteria during planning.
Could a check pass for that example while the user still gets the wrong result?
If so, revise the check. If the expected result needs a decision of USER, show the example in the next question round.

## Delivery

"Delivery" shows the steps as a flow. Draw a diagram as [mermaid](../../mermaid/SKILL.md) describes. When the harness cannot draw, write one line with arrows, for example `Build → Review → Pull request → Merge (USER)`.

Then give a table with one line for each agent: agent, model, and steps. USER is one line, with the steps of USER. By default, agents build: the table has the coordinator, each builder, each reviewer, and USER. When the planner builds, the table has the planner and USER. "Delivery" also states:

- **End state.** Where the work ends. An end state that USER gives has priority. Otherwise, use the first line that applies:

  1. The work changes no repository: the place of the result.
  2. The work belongs to an open pull request: a push to that pull request.
  3. The repository has a GitHub remote: a new open pull request.
  4. The repository has no GitHub remote: a commit.

  A remote that the session cannot access does not change the end state. Keep the pull request as the end state, and tell USER what prevents it.

  Do not end at uncommitted changes unless USER asks for that. USER merges.
- **After the end.** The steps after the end of the work, for example an install or a release. If there are none, say so.
- **Effective model.** Name the model of each agent. Name the inherited model when known. Mark unknown models as unknown. Bring meaningful model changes to USER as design decisions.
- **Timing.** For each task, name its owner, expected result, and check. List only the prerequisites it needs to start. Identify each by task number and required result, or name the decision or external event. Show which tasks can run together. For overlapping edits, name the separate sections, who combines them, and the check of the combined result.
- **Conditional work.** State what starts it. Include any read-only helpers a worker may start, their scope, and their share of the available agent slots.

Fill in each standing answer from the request, the instructions, or the memory of USER. Mark each model that you chose by a rule as "pick of the planner". Ask only about missing choices that need USER in the last round.

The approved "Delivery" authorizes each step that it names, for example a push and a pull request. A step that it does not name needs a question.

## Small change

A small change, as [planning agents](planning-agents.md#small-change) defines it, gets the seven fixed sections in short form. Write one or two lines for each section. The plan has one task. The cases that the sweep names go in the sections "Cases" and "Out of scope" of the plan. USER moves a case with the action "Give feedback".

Hypothetical example:

```markdown
# Plan: Retry limit 5

## Tasks
- [ ] T1 Change the limit and run the tests :: builder (claude-opus-5-5)
  - [ ] Review :: reviewer (gpt-6.3-astra)
## Overview
The upload retries a failed request 3 times. Change the limit to 5.
## Result
A failed upload stops after 5 tries in place of 3.
## Requirements
- R1. `MAX_RETRIES` in `upload/client.py` is 5.
## Delivery
Build → Review → Pull request → Merge (USER). A builder (claude-opus-5-5) edits, tests, and opens the pull request. A reviewer of another model family checks the change before the push. The work ends at an open pull request. After the end, USER merges.

---

## Files
| File | Change | Description | Task |
| --- | --- | --- | --- |
| `upload/client.py` | edit | The limit. | T1 |
## Checks
1. `test_retry_limit` expects 5 tries. The full test command passes.
```

## Ask for approval

After the consolidated plan, ask USER to choose one action. Keep these numbers.

- If the plan needs scrolling, give the actions in chat. Wait for a reply. Open the dialog only if USER requests it.
- For a short plan, use [Ask in rounds](../SKILL.md#ask-in-rounds). Present the actions once.
- For a document pane, see [Plan approval](claude-code.md#plan-approval).

1. **Approve: agents build it.** Load the skill [coordinate](../../coordinate/SKILL.md) with the skill tool of the harness. If the harness cannot load it, read it by its link. Start the dispatch mode with the approved plan, or continue it.
2. **Approve: this session builds it.** Start the approved work in this session and continue to the end state of "Delivery".
3. **Approve and stop.** Keep the plan and start no work. Tell USER that no work is running.
4. **Give feedback.** Get the feedback of USER. Revise the plan and present these actions again.

Mark action 1 as recommended, also for a small change. If the harness cannot start agents, recommend action 2.

Do not offer an action that the active mode or the harness does not permit. Say why it is not offered.

USER can choose a build action that differs from the executor that "Delivery" shows. Then write "Delivery" and Tasks again for that choice, and show them to USER before the work starts. Give each agent a model by the model rule, and mark it "pick of the planner". Do not ask for a second approval.

Treat free text as the response of USER. An approval with added text approves the plan with that change. Say your reading in one line, then continue. If the number and the text disagree, ask which action USER wants.

After approval, do not ask again about a point that the plan settles.

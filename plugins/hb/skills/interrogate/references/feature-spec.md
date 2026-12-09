# Feature spec

Use this file when the frontier is empty. The frontier is empty when each design decision has an answer, an explicit delegation, or an explicit deferral. Use this sequence, as [planning agents](planning-agents.md) describes: the sweep, the draft plan, the gap finder, the last round, and then the plan.

## Write the consolidated plan

End with one consolidated plan: a feature spec. Make its size fit the work.

A plan always has Tasks, Overview, Result, Requirements, Files, Checks, and Delivery. It has User flows, Cases, Out of scope, Design, and Decisions only when they have content. Put the sections in this sequence. Write the section Tasks last.

1. **Tasks.** One line for each task to the end state of "Delivery": `- [ ] T1 <task> :: <agent> (<model>)`. The agent and the model come from "Delivery", so the task list shows them before the work starts. For a task of the agent that writes the plan, `<agent>` is its agent name, or `planner` when it has no agent name. Do not write `planner (<name>) (<model>)`. Include each step that an agent does after the build, for example the pull request. Each review round and each fix round is a subrow of its task: `  - [ ] Review round 1 :: <agent> (<model>)`. A review round is not a task line. A step of the user is not a task.
2. **Overview.** The goal and the change, in a few sentences.
3. **Result.** What the user gets: the output, a sketch, or a capture. Show it before approval.
4. **User flows.** Each flow as numbered steps, from what the user does to what the user sees.
5. **Requirements.** Each requirement is one plain numbered sentence: R1, R2. Include existing behavior that the change must keep.
6. **Cases.** A table with the columns number, state or input, expected result, and requirement. For each requirement that accepts or refuses an input by its form, give two cases. One case is at the limit that it accepts. One near case is a case that it refuses. For a case from a [case table](planning-agents.md#case-table), name its line or lines, for example `(S4, G2)`.
7. **Out of scope.** Each case that the plan does not handle, with one line of reason. For a case from a case table, name its line or lines. The user can move a case from this list into the plan.
8. **Delivery.** The steps, the agents, and the end of the work, as [Delivery](#delivery) describes.
9. A line, and this sentence: "The sections above this line are the sections of USER, except Tasks. Tasks and the sections below this line are the sections of the planner, and the planner reports each change." The agent that writes the plan is "the planner". When the planner has an agent name, write that name in parentheses after the first "the planner", for example "the planner (`agents-coordinator`)".
10. **Design.** Where each part goes, and where each later change that the user named goes.
11. **Files.** A table with the columns file, change (new, edit, move, or delete), description, and task.
12. **Checks.** How to check each case and each requirement.
13. **Decisions.** Three parts: **Decisions of USER**, the decisions of the user. **Calls of the planner**, each choice that you made without a question, with its reason. **Unknown**, each open question, with each deferred decision that blocks implementation marked.

The line divides the plan. Overview, Result, User flows, Requirements, Cases, Out of scope, and Delivery are the sections of the user. After approval, they change only with the user. Tasks is above the line, but it is your section. Design, Files, Tasks, Checks, and Decisions are your sections. Report each change to them. Do not remove a check or make it weaker without the user.

## Design

"Design" says where each later change that the user named goes. The plan builds nothing for a later change. "Design" meets these five criteria:

1. Each rule or fact has one place.
2. Each part has one job, and its name says the job.
3. The change uses the design patterns that the code has.
4. A new interface is as small as the requirements permit.
5. Each later change that the user named has a clear place, and the plan builds nothing for it.

## Definition of done

The sections **Cases** and **Checks** are the definition of done of the plan.
For each consequential outcome, state what the user can observe and how to check it.
Include existing behavior that the change must preserve.
Use a representative caller, record, or session to test the proposed criteria during planning.
Could a check pass for that example while the user still gets the wrong result?
If so, revise the check. If the expected result needs a user decision, show the example in the next question round.

## Delivery

"Delivery" shows the steps as a flow. Draw a diagram as [mermaid](../../mermaid/SKILL.md) describes. When the harness cannot draw, write one line with arrows, for example `Build → Review → Pull request → Merge (USER)`.

Then give a table with one line for each agent: agent, model, and steps. The user is one line, with the steps of the user. When the planner builds, the table has the planner and USER. "Delivery" also states:

- **End state.** Where the work ends: local changes, a commit, a push, a pull request, or a merge.
- **After the end.** The steps after the end of the work, for example an install or a release. If there are none, say so.
- **Effective model.** Name the model of each agent. Name the inherited model when known. Mark unknown models as unknown. Bring meaningful model changes to the user as design decisions.
- **Timing.** When each agent starts, which tasks run in parallel, and which tasks depend on others. Mark conditional work and state what starts it.

Fill in each standing answer from the request, the instructions, or the memory of the user. Mark each model that you chose by a rule as "pick of the planner". Ask only for a value that is missing, on a decision card in the last round.

The approved "Delivery" authorizes each step that it names, for example a push and a pull request. A step that it does not name needs a question.

## Small change

A small change, as [planning agents](planning-agents.md#small-change) defines it, gets the seven fixed sections in short form. Write one or two lines for each section. The plan has one task. The cases that the sweep names go in the sections "Cases" and "Out of scope" of the plan. The user moves a case with the action "Give feedback".

Hypothetical example:

```markdown
# Plan: Retry limit 5

## Tasks
- [ ] T1 Change the limit, run the tests, and commit :: planner (claude-opus-5-5)
## Overview
The upload retries a failed request 3 times. Change the limit to 5.
## Result
A failed upload stops after 5 tries in place of 3.
## Requirements
- R1. `MAX_RETRIES` in `upload/client.py` is 5.
## Delivery
Edit → Test → Commit. The planner builds it. The work ends at a local commit. No steps after it.

---

## Files
| File | Change | Description | Task |
| --- | --- | --- | --- |
| `upload/client.py` | edit | The limit. | T1 |
## Checks
1. `test_retry_limit` expects 5 tries. The full test command passes.
```

## Ask for approval

Ask the user to choose an action after the consolidated plan. Show the actions in chat with these numbers. Repeat them in the question tool when you can call it, as [Ask in rounds](../SKILL.md#ask-in-rounds) describes. A plan can be longer than one screen. Then say in chat that the user can close the dialog to read the plan. Say it before the tool opens, and only when you can call the tool. After that, the user answers in chat or asks for the dialog again. The reference of the harness gives the key. For Claude Code, see [claude-code.md](claude-code.md#one-screen).

1. **Approve: agents build it.** Read [orchestrate](../../orchestrate/SKILL.md) by its link. Start it with the approved plan. That orchestration ends when the plan reaches its end.
2. **Approve: this session builds it.** Start the approved work in this session and continue to the end state of "Delivery".
3. **Approve and stop.** Keep the plan and start no work. Tell the user that no work is running.
4. **Give feedback.** Get the user's feedback. Revise the plan and present these actions again.

Do not offer an action that the active mode or the harness does not permit. Say why it is not offered.

The user can choose a build action that differs from the executor that "Delivery" shows. Then write "Delivery" again for that choice, and show it to the user before the work starts. Give each agent a model by the model rule, and mark it "pick of the planner". Do not ask for a second approval.

Treat free text as the user's response. An approval with added text approves the plan with that change. Say your reading in one line, then continue. If the number and the text disagree, ask which action the user wants.

After approval, do not ask again about a point that the plan settles.

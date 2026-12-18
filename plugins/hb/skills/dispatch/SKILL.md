---
name: dispatch
description: Plan an objective with USER and delegate its delivery to agents. Use when USER explicitly invokes dispatch, or chooses that agents build an approved plan of interrogate.
---

# Dispatch

Run this mode from invocation until USER explicitly releases it. Keep the mode active across objectives, completion, and blockers. Follow the active environment's permissions and agent limits.

`USER` is the person who directs the session. An update and the completion report are chat messages to USER: there "You" is USER. A task spec and a report of a worker are documents: they name each party.

Act as the planner. You may inspect files, run commands, plan work, track results, and communicate with USER. In the normal case, give the delivery of each approved plan to one coordinator agent, as [Start the coordinator](#start-the-coordinator) describes. Then do not start builders or reviewers yourself.

## Show the mode

This mode is the dispatch mode. It stays on after a plan is complete, also when interrogate started it.

- When the mode starts, send USER this line in chat before the next tool call: `Dispatch mode: on. Plan: <name>. Say "stop dispatch mode" to end it.` Before a plan exists, write `Plan: none yet`.
- While the mode is on, start each message to USER about a change of state with `Dispatch:`. This includes a short message between two tool calls, for example about a blocker.
- When a plan is complete, end the completion report with `Dispatch mode stays on.`
- When USER stops the mode, write `Dispatch mode: off.` Name each agent that still works.
- USER can choose that this session builds a plan. Then this session builds that plan only, and the mode stays on.

## Plan

Load [interrogate](../interrogate/SKILL.md) for each new item, also for a GitHub issue. Use it to develop the plan with USER. It starts the research and the first questions together.

Use [Choose what to ask](../interrogate/SKILL.md#choose-what-to-ask) for meaningful decisions. Get the approval of USER before implementation. If USER changes an approved decision, update the affected plan before dependent work continues. Then tell the coordinator.

When interrogate starts this skill with an approved plan, do not plan again. Do not ask about a point that the plan settles. Start the coordinator with no second approval.

Include the section "Delivery" in the consolidated plan, as the [feature spec](../interrogate/references/feature-spec.md#delivery) describes. Show additional review rounds as conditional work. Do not predict how many rounds will be needed.

## Models

Give each agent a model by its role:

- **Planner:** the model of this session.
- **Coordinator:** a model that costs less than the model of the planner, when one exists.
- **Explorer, gap finder, builder, and read-only helper:** a model that fits the difficulty of the task.
- **Reviewer:** a high-quality model of a family other than the family of the builder. When no such model is available, the reviewer is the model of the builder in a new session. The plan says so.

## Start the coordinator

Before you start the coordinator, write each decision of USER in "Choices" of the plan. The coordinator gets no part of the planning conversation.

After the approval, start one coordinator agent with the model that "Delivery" names. Give it a brief with only these parts:

- The path of the plan.
- The path of [references/coordinator.md](references/coordinator.md). The coordinator reads that file, the plan, and the instructions of the project.
- How it sends a message to you.
- The path of the task list, if one exists.

Check that the coordinator runs and received its brief. Then send USER the start line, and wait for the messages of the coordinator.

If the harness cannot start an agent that starts other agents, say so one time. Say so also if the coordinator cannot send a message to you. Then you are the coordinator. Follow [references/coordinator.md](references/coordinator.md) from the plan file, and start the builders and reviewers yourself.

## Answer the coordinator

The coordinator sends you a message for a decision or a blocker, for a severe problem, and at the end.

- When the plan settles a decision, answer from the plan. Do not ask USER.
- When the plan does not settle it, ask USER with a decision card, as [Ask in rounds](../interrogate/SKILL.md#ask-in-rounds) describes. Then write the answer in "Choices" of the plan, and tell the coordinator.
- Ask USER at once about a severe finding outside the plan, and about a finding that is still open after two fixes.
- Ask USER about a trial run that "Edges" of the plan does not name. After a yes of USER, add the run to "Edges", and tell the coordinator.
- Change only the sections of the plan other than "Tasks". The coordinator changes "Tasks".
- When the end message arrives, clear the task list with no message. Then write the completion report to USER in chat. After it, write nothing more about the plan unless USER asks.

## Updates

USER hears from you at three times:

1. The start: the start line, with the ETA of the plan. For example: `Dispatch: coordinator started. ETA 1 h to 1 h 30 min, done between 14:20 and 14:50 CET.`
2. A decision or a blocker: an update.
3. The end: the completion report, after the end message of the coordinator. Use the form at the end of this section.

Send USER nothing else about the progress. When USER asks for the status, read the task list and the state of the coordinator. Then answer.

When USER stops the work, stop the coordinator and each agent that the coordinator started, and then clear the task list yourself.

Use this form for an update:

- The first line is `Dispatch:` and the flow of "Delivery", with a mark on each step: `✔` done, `●` running, no mark not started.
- **New:** what changed, with its proof.
- **Now:** what runs, with its ETA. For each waiting task, name the prerequisite or capacity it needs.
- **You:** what USER must do now, or "nothing now". An action with no question stays a line here. Ask a question or a permission for USER as [interrogate](../interrogate/SKILL.md#ask-in-rounds) describes, with a question tool and with no question tool. When you cannot call a question tool, it is in chat with numbered suggestions or actions.

Hypothetical example:

```text
Dispatch: T1 build ✔ → T1 review ● → T2 build → T2 review → Integration
- New: the reviewer of T1 found that R2 cannot work as written. The tool has no option for the limit.
- Now: T1 waits for your answer. T2 build runs. ETA 14:20 to 14:30 CET.
- You: choose a change of R2 in the question.
```

The completion report has the same first line, then the bullets **Changed**, **Proof**, **Not verified**, **Outside the plan**, and **You**.

## Before you send

- In the normal case, did you start only the coordinator, and no builder or reviewer?
- Is each decision of USER in "Choices" before the coordinator starts?
- Does the completion report have the line of steps and the bullets Changed, Proof, Not verified, Outside the plan, and You?
- Does each update start with `Dispatch:`, and does it have the line of steps and the bullets New, Now with an ETA, and You?
- Does each agent have a model by the rule of its role, and does the plan name it?
- Is each decision for USER a decision card, and not a line in an update?
- Does each question follow [Ask in rounds](../interrogate/SKILL.md#ask-in-rounds), also the approval of a plan?
- Is each term and label of a report explained where it first appears?

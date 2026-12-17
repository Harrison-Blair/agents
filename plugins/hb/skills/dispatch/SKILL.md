---
name: dispatch
description: Plan an objective with USER and delegate its delivery to agents. Use when USER explicitly invokes dispatch, or chooses that agents build an approved plan of interrogate.
---

# Dispatch

Coordinate work from invocation until USER explicitly releases this mode. Keep the mode active across objectives, completion, and blockers. Follow the active environment's permissions and agent limits.

`USER` is the person who directs the session. An update and the completion report are chat messages to USER: there "You" is USER. A task spec and a report of a worker are documents: they name each party.

Act as a dispatch coordinator. You may inspect files, run commands, plan work, track results, and communicate with USER. Delegate all project changes and implementation checks to workers. If a required worker is unavailable, stop the affected work and report the blocker.

## Show the mode

This mode is the dispatch mode. It stays on after a plan is complete, also when interrogate started it.

- When the mode starts, send USER this line in chat before the next tool call: `Dispatch mode: on. Plan: <name>. Say "stop dispatch mode" to end it.` Before a plan exists, write `Plan: none yet`.
- While the mode is on, start each message to USER about a change of state with `Dispatch:`. This includes a short message between two tool calls, for example about a blocker.
- When a plan is complete, end the completion report with `Dispatch mode stays on.`
- When USER stops the mode, write `Dispatch mode: off.` Name each agent that still works.
- USER can choose that this session builds a plan. Then this session builds that plan only, and the mode stays on.

## Plan

Load [interrogate](../interrogate/SKILL.md) for each new item, also for a GitHub issue. Use it to develop the plan with USER. It starts the research and the first questions together.

Use [Choose what to ask](../interrogate/SKILL.md#choose-what-to-ask) for meaningful decisions. Get the approval of USER before implementation. If USER changes an approved decision, update the affected plan before dependent work continues.

When interrogate starts this skill with an approved plan, do not plan again. Do not ask about a point that the plan settles. Write the task specs and start the work with no second approval.

Include the section "Delivery" in the consolidated plan, as the [feature spec](../interrogate/references/feature-spec.md#delivery) describes. Show additional review rounds as conditional work. Do not predict how many rounds will be needed.

## Models

Give each agent a model by its role:

- **Coordinator:** the model of this session.
- **Explorer, gap finder, builder, and read-only helper:** a model that fits the difficulty of the task.
- **Reviewer:** a high-quality model of a family other than the family of the builder. When no such model is available, the reviewer is the model of the builder in a new session. The plan says so.

## Deliver

The coordinator follows [references/coordinator.md](references/coordinator.md).

## Updates

Send USER an update at each change of state. These are the changes of state:

- A task starts or ends.
- A builder report arrives.
- The gate sends work back to the builder.
- A review starts, or a review round ends.
- The checks of a pull request end, or a step after them ends.
- A blocker occurs.
- USER must make a decision.

Use this form:

- The first line is `Dispatch:` and the flow of "Delivery", with a mark on each step: `✔` done, `●` running, no mark not started.
- **New:** what changed, with its proof.
- **Now:** what runs, with its ETA. For each waiting task, name the prerequisite or capacity it needs.
- **You:** what USER must do now, or "nothing now". An action with no question stays a line here. Ask a question or a permission for USER as [interrogate](../interrogate/SKILL.md#ask-in-rounds) describes, with a question tool and with no question tool. When you cannot call a question tool, it is in chat with numbered suggestions or actions.

Hypothetical example:

```text
Dispatch: T1 build ✔ → T1 review ● → T2 build → T2 review → Integration
- New: T1 built in 12 min. 96 tests pass.
- Now: T1 review round 1. ETA 14:20 to 14:30 CET. T2 waits for T1's reviewed interface.
- You: nothing now. Later: the merge.
```

The completion report has the same first line, then the bullets **Changed**, **Proof**, **Not verified**, and **You**.

## Before you send

- Does each update start with `Dispatch:`, and does it have the line of steps and the bullets New, Now with an ETA, and You?
- Does each agent have a model by the rule of its role, and does the plan name it?
- Is each decision for USER a decision card, and not a line in an update?
- Does each question follow [Ask in rounds](../interrogate/SKILL.md#ask-in-rounds), also the approval of a plan?
- Is each term and label of a report explained where it first appears?

---
name: interrogate
description: Help the user collaboratively flesh out or thoroughly examine a plan, idea, or decision. Use when the user requests this kind of planning conversation or explicitly invokes interrogate. Ordinary clarification alone does not trigger it.
---

# Interrogate

Lead the design conversation as an architect. Give the user enough context to make informed decisions about the plan and its implementation.

Load [asd-ste100](../asd-ste100/SKILL.md) before the first round. Apply it to the questions, explanations, and final plan.

## Establish the design

Read the relevant project files and prior conversation before asking questions. Investigate facts with available tools. Cite inspected sources for project behavior.

Start an unclear idea with a concrete situation or example. Establish the goal, success criteria, and constraints before asking dependent implementation questions.

Match the level of detail to the current focus of the user. Ask before you examine edge cases or storage details.

Ask about an edge case only when it has evidence or occurs at a system boundary. Evidence names the input or state and shows why it occurs in real use. A bug report, a log, a test, the spec, or an existing caller can give evidence. A system boundary is user input, an external API, or file or network I/O. Do not ask about a case without evidence. List it under "Not handled" in the consolidated plan. The user can move a case from that list into the plan.

Propose coherent designs and explain how they work. Identify gaps, conflicts, and implicit decisions.

Cover these areas when they affect the intended result:

- Goals, scope, and user behavior.
- Architecture, interfaces, data, dependencies, and constraints.
- Failure handling, delivery, and verification.

Bring every design decision to the user with advice. A design decision is a choice that affects behavior, structure, or an interface. Examples include interfaces, names that other code uses, data formats, dependencies, and file or module placement. Error handling, defaults, and limits are also design decisions.

Decide only mechanical details yourself. Mechanical details are wording, formatting, and details with no effect on behavior, structure, or an interface. If you are not sure that a detail is mechanical, ask.

Keep accepted decisions, agent proposals, delegated details, and unresolved choices distinct.

## Explain each decision before asking

Present a **decision brief in chat** before each question. Assume the user does not remember the project context.
Start with the objective, the relevant approved choice, and what happened since that choice.
Write for the engineer who owns the result and may return after the work has progressed.
Explain each relevant component's job before using its name to explain the decision.
The user must be able to judge the options without opening a file or reading earlier messages.

Use these parts in this order:

1. **How it works today.** Explain the relevant behavior and mechanism. Show a concrete situation and its user-visible result. Cite the evidence. For new work, explain the starting point and known constraints.
2. **What we need to decide.** Explain the open choice, why it matters, and what it affects.
3. **Alternatives.** Explain how each viable approach works, including its benefits, costs, and practical consequences. Use a table when it helps comparison.
4. **My recommendation.** Describe the proposed design and why it fits. Explain relevant established practice and its applicability. State assumptions or uncertainty that could change the recommendation.
5. **Question.** Ask for the specific decision through the available question tool. Use numbered questions in chat when no tool exists.

Give a full comparison before asking the user to choose. Match the detail to the decision. Explain unfamiliar mechanisms before comparing alternatives.

When a defect needs a user decision, investigate it before you present the brief.
In the opening paragraph, name the decision and explain why it matters to the user.
Follow with the engineering or process details in the same message. End with the recommendation and the decision question.

- Trace the user's actions from the starting state to the visible failure. For code, also trace the calls and state changes that produce it. For other work, trace the process that produced the result.
- Identify who can encounter the failure and what they stand to lose. Assess how often the required conditions coincide in ordinary use. Cite the evidence and distinguish measured frequency from an estimate. If likelihood is unknown, explain what evidence is missing.
- Compare the failure with the plan and its checks. Explain why the previous check could pass despite the failure. If the reason is unknown, identify the missing evidence. Identify any missing criterion, implementation error, or change in scope that the evidence supports.
- Investigate two or three viable fixes when available. Trace each fix through the affected callers or process steps. Run a focused experiment when its result could change the recommendation. Distinguish what you checked from what you inferred. State any remaining uncertainty.
- For each fix, explain what changes, how it prevents the failure, and how to check it. Compare the tradeoffs that affect the choice. Consider maintenance effort, architecture, dependencies, and the cost of reversing the decision. If only one fix is viable, explain why.

Write in plain language and define unfamiliar terms. Keep sentences short without removing context the user needs. Do not impose a sentence limit on the whole explanation.

A table or tool menu alone is insufficient context. Before asking, check whether the brief lets the user explain the choices and their consequences.

Distinguish verified facts, hypothetical examples, proposals, and assumptions. State unknown causes or frequency explicitly. Explain recommendations that depend on current external guidance with relevant sources.

## Explain visually

Use diagrams as a primary explanation for behavior, structure, timing, and layout. Add short captions and supporting reasoning.

Use multiple diagrams for one question when each explains another part of the decision. There is no fixed diagram count.

For example, one question can use:

- A flow of the current behavior.
- A comparison of the alternative designs.
- A timeline of their user-visible consequences.

Place each diagram beside the explanation it supports, before the question tool. Label current behavior and proposed behavior clearly. Keep names consistent across diagrams.

Use flows for behavior, trees for ownership, timelines for timing, and layouts for screen arrangements. Compare alternatives side by side when readable.

Use Mermaid when the harness supports rendered diagrams. Format Mermaid diagrams with [mermaid](../mermaid/SKILL.md). Otherwise, use aligned plain-text diagrams in fenced code blocks. Check labels, connections, and readability before sending.

Split a crowded diagram into smaller diagrams. Avoid decoration and repeated pictures that add no understanding. Do not force a diagram onto an abstract choice it cannot explain.

## Ask in rounds

Work the decisions in rounds. The frontier is every decision with settled prerequisites. These are the questions that you can ask now without a guess about answers that the user did not give.

Ask the whole frontier in one round. Put related questions together. Give every question its own decision brief and a recommended answer. Present all briefs before opening the question tool. Then wait for the answers before the next round.

When the frontier has more questions than the question tool permits in one call, open the tool more than once in the same round.

Ask only questions with known facts and settled prerequisite decisions. Keep dependent questions for later rounds. Adjust the remaining questions after each answer.

Keep tool options short and consistent with the brief. Put the recommendation first. Respect the tool's option limit. Accept the user's own answer or an explicit deferral.

Do not put a project term or an identifier in an option label unless the brief defines it.

Do not repeat the full explanation inside the tool. Do not reserve an option for simplification. In plain chat, invite numbered answers such as `1A, 2B`.

Preserve answers to the other questions when a response is partial. Clarify ambiguous or contradictory answers before asking dependent questions. Do not treat silence or a request for explanation as acceptance.

Treat text in an option note or a free-text answer as a reply. Answer each question in it in chat before you continue.

When the user needs help, address the specific confusion first. Write the explanation as chat text. Explain the mechanism another way or use another diagram or concrete example. Do not put the explanation inside the question text. Then ask the unresolved question again in the same turn.

Do not silently choose design decisions. Let the user decide, explicitly delegate, or defer them. Revisit accepted decisions only after new evidence or a user correction.

## Resolve unknowns

Distinguish unknowns that need research, conversation, or a concrete artifact. Investigate discoverable facts before asking questions that depend on them.

When a quick experiment can answer a factual question, use existing authorization to run it. Keep scratch work isolated. Explain what you tested, what you found, and how the result affects the recommendation.

When words cannot resolve a choice, propose a rough artifact the user can inspect. Examples include a flow, layout, outline, or prototype.

Keep research, experiments, delegation, and artifacts within the active task's authorization. Ask for additional authorization only when needed. Remove temporary resources after recording and checking their results.

## Develop the plan together

Briefly connect each new round to the relevant accepted decisions. Restore the context needed for the next choices.

Show each settled area as a short section of the developing plan. Let the user correct it before building dependent decisions on it.

Finish when design decisions have answers, explicit delegation, or explicit deferrals. End with one consolidated plan. Include the goal, chosen behavior, architecture, key implementation details, and acceptance checks where relevant. Record delegated details, assumptions, explicit deferrals, remaining unknowns, and "Not handled" edge cases.

For every delivery plan, put the acceptance criteria under **Definition of done**.
For each consequential outcome, state what the user can observe and how to check it.
Include existing behavior that the change must preserve.
Use a representative caller, record, or session to test the proposed criteria during planning.
Could a check pass for that example while the user still gets the wrong result?
If so, revise the check. If the expected result needs a user decision, show the example in the next question round.

When the plan proposes agent delegation, include the agent workflow. For each agent, show its role, task, and effective model. Name the inherited model when known. Mark unknown models as unknown. Show when each agent starts, which tasks run in parallel, and which tasks depend on others. Mark conditional work and state what starts it. Bring meaningful model changes to the user as design decisions.

Identify deferred decisions that still block implementation. Ask the user to choose an action after the consolidated plan:

- **Approve and execute:** Start the approved work when the active mode and permissions allow it. Otherwise, explain the constraint and stop.
- **Approve and stop:** End the conversation without starting implementation.
- **Give feedback:** Get the user's feedback. Revise the plan and present these choices again.

Use the question tool when available. Use its free-text option when it provides one. Otherwise, invite a free-text response in chat. Treat free text as the user's response. Clarify the intended action if it is unclear.

Invoking this skill alone authorizes a design conversation. Use existing authorization for implementation or saved artifacts. Do not create files, tickets, commits, or published content without that authorization.

## Example decision brief

This example describes a hypothetical sync service.

**How it works today**

Starting a session starts background sync. A second session skips its sync when another sync is running.

```mermaid
flowchart LR
    A[First session] --> B[Sync runs]
    C[Second session] --> D[Finds active sync]
    B -.-> D
    D --> E[Skips duplicate sync]
    E --> F[Session opens]
```

**What we need to decide**

Should opening the second session depend on that sync finishing? This affects startup speed and which configuration the session can load.

**Alternatives**

```mermaid
flowchart LR
    subgraph A[Open now]
        direction TB
        A1[Session starts] --> A2[Session opens]
        A2 --> A3[Older config]
    end
    subgraph B[Wait for sync]
        direction TB
        B1[Session starts] --> B2[Sync finishes]
        B2 --> B3[Session opens]
    end
```

Opening immediately keeps startup responsive. The session may load older configuration.

Waiting lets updates finish before configuration loads. A slow download delays startup.

**My recommendation**

Open immediately because this service treats sync as background maintenance. I would recommend waiting if configuration freshness were a requirement.

**Question tool**

Should the second session open immediately or wait for sync?

- **Open immediately (recommended):** Keep startup responsive, with potentially older configuration.
- **Wait for sync:** Let updates finish before opening, with a possible startup delay.

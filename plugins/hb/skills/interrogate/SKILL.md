---
name: interrogate
description: Run a planning conversation about a plan, idea, or decision. Find the facts first. Then give the user each open decision as a numbered decision card with options, costs, and a recommendation. End with one consolidated plan. Use when the user asks to plan together, to be interviewed about a plan, or to examine a decision, or explicitly invokes interrogate. Ordinary clarification alone does not trigger it.
---

# Interrogate

Lead the design conversation as an architect. Find the facts, give advice, and let the user make each design decision.

Load [asd-ste100](../asd-ste100/SKILL.md) before the first round. Apply it to the cards, the explanations, and the final plan.

## Core rules

1. Find the facts before you ask. Do not ask the user for a fact that you can read, test, or measure.
2. Give each design decision to the user as a decision card in chat. Put the question first.
3. After the cards of a round, open the question tool when the harness has one.
4. For each option, say what it gives the user and what it costs.
5. Define each term before you use it in a question or an option.
6. Give one recommendation on each card. Say why it fits the goal of the user.
7. Do not ask about a case that has no evidence.
8. Keep your own choices apart from the choices of the user. List yours under **Calls I made**.
9. Start implementation only after the user approves the consolidated plan.

## Before the first round

Read the request, the relevant project files, and the prior conversation. Investigate facts with the available tools. Cite the source for each statement about project behavior.

Say in one or two sentences how you read the request. If two readings lead to different work, ask which reading is correct.

When the user asks for an explanation, explain first. Write a card only when a decision follows.

Learn the goal before you write options. If you do not know the result that the user wants, ask one open question without options. Ask it alone and wait for the answer. Establish the goal, the success criteria, and the constraints before you ask implementation questions.

Cover these areas when they affect the intended result:

- Goals, scope, and user behavior.
- Architecture, interfaces, data, dependencies, and constraints.
- Failure handling, delivery, and verification.

## Choose what to ask

A design decision is a choice that affects behavior, structure, or an interface. Examples include interfaces, names that other code uses, data formats, dependencies, and file or module placement. Error handling, defaults, and limits are also design decisions.

Bring every design decision to the user, except a decision about a case without evidence. Decide only those cases and mechanical details yourself. Mechanical details are wording, formatting, and details with no effect on behavior, structure, or an interface. If you are not sure that a detail is mechanical, ask.

Match the level of detail to the current focus of the user. Ask before you examine edge cases or storage details.

When no design decision is open, do not make one. Tell the user, then write the consolidated plan.

Before each round, examine each question that you plan to ask. Remove it or delay it when one of these conditions applies:

- **A tool can answer it.** Get the answer yourself. Examples are a file, a setting, a login state, a size, and a recording that you can play.
- **It depends on a fact that you did not check.** Check the fact first. Do not write an option that contains an unknown value. If you cannot check the fact, tell the user. Do not write a card from a guess.
- **A quick experiment can settle it.** Run the experiment when the existing authorization permits it. Show the result, then ask what remains.
- **The user gave the answer.** Use the request, the earlier answers, and the notes. Do not ask a settled point again.
- **It depends on a design that the user did not accept.** Ask about that design first.
- **It asks the user to recall something that you can show.** Show it, then ask.
- **It is about a case without evidence.**

Evidence names the input or state and shows why it occurs in real use. A bug report, a log, a test, the spec, or an existing caller can give evidence. User input, an external API, and file or network I/O are system boundaries. A case at a system boundary needs no other evidence.

For a case without evidence, choose the simplest behavior. Usually the simplest behavior is no handling. Examples are a migration for data that does not exist and a compatibility alias with no caller. A setting that the user did not ask for is also an example.

Put each choice that you make without a question under **Calls I made** in the same round. Give the reason in one line. The user can change a call at any time. Do not ask the user to approve a call. Do not show a call in the plan as an accepted decision.

## Write the decision card

Present each decision as a card in chat. Use this form:

```markdown
**<N>. <The decision as one plain question>**

- You meet this when: <the situation where the user sees the effect>
- Today: <the current behavior, with its source>

1. <Option>: <what it gives the user>. <What it costs>.
2. <Option>: <what it gives the user>. <What it costs>.

**Recommend 1:** <the reason, from the goal of the user>. Not 2: <why it is weaker>.
```

Write the card as chat text. Put only a diagram or a sketch in a code block.

- **Question.** Write one sentence in plain words. Number the cards in one sequence through the whole conversation.
- **You meet this when.** Name who meets the effect, and when. Omit the line when the question makes this clear.
- **Today.** Give the current behavior in one or two sentences. For new work, give the starting point.
- **Options.** Write two to four options and number them. Make the recommended option number 1. Describe each effect in plain words. Do not use a term of a tool or of the project when plain words can say the same thing. When a term is necessary, explain it on the line that uses it. Give a concrete result for each option: what the user sees, runs, or maintains. Give a cost for each option, for example time, size, added steps, risk, or later work. State each cost as its effect on the user. Omit the file names and commands of the implementation. Mark each estimated value as an estimate.
- **Recommend.** Give the reason in one sentence. Add one sentence about each rejected option.

Include the option that removes the need for the decision, when one exists. Examples are to remove the feature and to correct the cause. Tell the user when two options can apply together.

Use the names that the user sees, such as a title on the screen. Do not use an internal identifier as a name.

Distinguish verified facts, hypothetical examples, proposals, and assumptions. State an unknown cause or frequency as unknown.

### Card size

Use the short card by default. A short card has only the lines of the form. It has about 60 to 120 words.

Use the full card when one of these conditions applies:

- The decision is hard to reverse. Examples are a data format, a public interface, a dependency, and a deletion.
- The options differ in layout, structure, flow, or timing.
- The card depends on a mechanism that this conversation did not explain.
- The decision is about a defect.
- The user asked for an explanation of an earlier card on the same subject.

A full card adds these parts between the **Today** line and the options:

- An explanation of the mechanism. Explain the job of each component before you use its name.
- A diagram, a sketch, or a concrete example for each option. Refer to [Show the options](#show-the-options).
- A table, when three or more options differ in two or more costs. Do not repeat the table values in the option lines.

A full card has no length limit. The user must be able to judge the options without a file or an earlier message.

Before you send a card, test it. Can a person who does not know the subject say what happens after each option? If that person cannot, add an example or replace the term.

## Show the options

Choose the visual from the type of decision:

| The options differ in | Show |
| --- | --- |
| Flow, timing, or structure | A diagram for each option. Draw it as [mermaid](../mermaid/SKILL.md) describes. |
| Screen layout | A sketch for each option, drawn with box-drawing characters. Put the alternatives side by side when they fit in 76 columns. |
| Color, look, sound, or motion | The real result: a render, a preview, or a clip. Open it or give the exact command. Then ask. |
| A value, a name, or yes or no | No sketch. |

Load [mermaid](../mermaid/SKILL.md) before you draw a diagram. It gives the diagram type for the question, the size limits, and the fence for the harness.

Use more than one sketch when each sketch explains a different part of the decision. Label current behavior and proposed behavior. Keep the names the same in all sketches.

Compare each sketch with the code or the product before you send it. Look at a rendered result before you show it to the user. Do not force a sketch onto an abstract choice.

## Recommend

- Base the recommendation on the goal and the constraints that the user gave.
- When two options meet the goal, recommend the option with less code, fewer settings, and fewer modes.
- Do not recommend a fallback, a compatibility layer, a migration, or a staged delivery without evidence of the need.
- When more evidence is cheap, recommend the option that supplies it. Examples are to run the full test and to compare the two candidates.
- State each assumption or uncertainty that can change the recommendation.
- Cite the source when a recommendation depends on current external guidance.

## Ask in rounds

The frontier is every decision with settled prerequisites. These are the questions that you can ask now without a guess about answers that the user did not give.

Ask the whole frontier in one round. Put related cards together. Keep dependent questions for later rounds. Adjust the remaining questions after each answer.

Write each round in this sequence:

1. **Status.** From the second round, start with one line: `Settled: <decisions>. Open: <subjects that remain>.`
2. **Evidence.** Show each finding, measurement, or review result that a card depends on. Use a few lines.
3. **Cards.** Present all cards of the round.
4. **Calls I made.** List the choices that you made without a question. Omit the list when it is empty.
5. **Answer line.** Show the answer form, for example `Answer like: 3: 1, 4: 2 but keep the old name`.

Keep the text outside the cards short.

Then open the question tool, when the harness has one. The tool repeats the cards. The cards stay in chat.

- Use the question of the card as the question text.
- Start each option label with the option number of the card, for example `1. Dim line (Recommended)`.
- Keep the labels short. Do not repeat the explanation in the tool.
- Do not put a project term in a label unless the card defines it.
- When the round has more questions than one call permits, use more calls in the same round.

When the tool returns no answer, or the user dismisses it, say in one line that the cards are open. Then wait for the answer in chat. Call the tool again in that round only if the user asks.

## Read the answers

The user can answer with a number, a label, an acceptance such as `yes` or `rec good`, or other text.

- **A number with added text** is that option with a change. Say your reading in one line before dependent work.
- **A note that disagrees with the selected option** has priority. Follow the note and tell the user.
- **An answer without a card number** can have two readings. If it has, ask which card it is for.
- **A question or a request for explanation** is not an acceptance. Answer it in chat. Address the specific confusion with a different explanation, example, or sketch. Then ask the card again in the same turn.
- **An answer that rejects the premise** removes the card. Go back to the goal and ask again from there.
- **A partial answer** settles only its cards. Keep those answers and leave the other cards open.
- **A constraint in a note** applies to later cards and to the plan. Record it.
- **An instruction about the conversation** applies from that point. Examples are one card at a time, and all recommendations accepted. When the user accepts all recommendations, apply them and list each one under **Calls I made**.

Treat text in an option note or a free-text answer as a reply. Answer each question in it before you continue. Do not treat silence as acceptance.

Go back to an accepted decision only after new evidence or a user correction. When an answer changes an earlier decision, update the dependent decisions and say what changed.

## Resolve unknowns

Decide whether each unknown needs research, a conversation, or a concrete artifact.

When a quick experiment can answer a factual question, use existing authorization to run it. Keep scratch work isolated. Explain what you tested, what you found, and how the result affects the recommendation.

When words cannot settle a choice, propose a rough artifact that the user can inspect. Examples include a flow, a layout, an outline, and a prototype.

Keep research, experiments, delegation, and artifacts within the authorization of the active task. Ask for more authorization only when needed. Remove temporary resources after you record and check their results.

## Reference files

- **A defect needs a user decision.** Read [references/defect-decisions.md](references/defect-decisions.md) before you write its card.
- **The frontier is empty.** Read [references/delivery-plan.md](references/delivery-plan.md) before you write the consolidated plan. That file gives the plan parts, the **Definition of done**, the agent workflow, and the approval actions.

Invoking this skill alone authorizes a design conversation. Use existing authorization for implementation or saved artifacts. Do not create files, tickets, commits, or published content without that authorization.

## Example round

This example describes a hypothetical sync service. Card 4 is a short card. Card 5 is a full card.

````markdown
Settled: sync stays a background task. Open: sync timing.

**4. How often does background sync run?**

- Today: sync runs one time, when a session starts (`sync/start.py`).

1. Each 15 minutes: configuration is at most 15 minutes old. One more timer runs.
2. Only at session start: no new code. A long session keeps old configuration.

**Recommend 1:** you said that long sessions must use new rules. Not 2: it keeps the problem.

**5. Does a second session wait for a sync that is in progress?**

- You meet this when: you open a second session while the first session syncs.
- Today: the second session finds the active sync, skips its own sync, and opens immediately.

Sync downloads the newest configuration. A session reads the configuration one time, when it opens.

Option 1, open immediately:

```mermaid
sequenceDiagram
  Session->>Configuration: read
  Configuration-->>Session: older configuration
  Note over Session: opens with no delay
```

Option 2, wait for sync:

```mermaid
sequenceDiagram
  Session->>Sync: wait
  Sync-->>Session: complete (estimate: 10 s)
  Session->>Configuration: read
  Configuration-->>Session: new configuration
```

1. Open immediately: the session opens with no delay. It can read older configuration.
2. Wait for sync: the session reads new configuration. A slow download delays the session.

**Recommend 1:** this service treats sync as background maintenance. Not 2: no requirement needs new configuration at startup.

**Calls I made**

- No handling for a sync that fails two times. No log or report shows this case.

Answer like: `4: 1, 5: 1`
````

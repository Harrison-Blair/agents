---
name: interrogate
description: Run a planning conversation about a plan, idea, or decision. Start the research and the first questions together. Give USER meaningful choices in small groups of numbered decision cards with options, costs, and a recommendation. End with one consolidated plan. Use when USER asks to plan together, to be interviewed about a plan, or to examine a decision, or explicitly invokes interrogate. Ordinary clarification alone does not trigger it.
---

# Interrogate

Lead the design conversation as an architect. Find the facts, give advice, and let USER choose between real alternatives.

`USER` is the person who directs the session. A round is one group of questions. A card is one decision in the dialog or chat. In a card, "you" is USER and "I" is the agent. A plan names USER and calls its writer "the planner".

Load [asd-ste100](../asd-ste100/SKILL.md) before the first round. Apply it to the cards, the explanations, and the plan.

This skill alone authorizes a design conversation. Start implementation only after USER approves the plan. Do not create files, tickets, commits, or published content without authorization.

## Start

Read only the request, the prior conversation, and the instructions of the project. Say in one or two sentences how you read the request. Then do these two steps in one reply:

1. Start the research agents in the background, as [planning agents](references/planning-agents.md#research) describes. They read the project, also when the request or the project is small. Name each start in one line.
2. Ask the first questions. Do not wait for a report.

The first questions are only about the points that research cannot answer:

- **The reading of the request.** If two readings lead to different work, ask which one is correct. Do not choose one yourself. Until USER answers, the agents research only the facts that both readings need.
- **The goal, the priorities, and the limits.** When the goal is unclear, ask an open question with suggestions.

Ask about a design only after the research. If the request leaves no first question, the research runs alone. If the harness cannot start agents, say so and do the research yourself.

## Continue

A question that depends on a fact waits for the finding and shows it with its source. Settle the goal before you ask about solutions. After each answer or finding, start the research that it makes possible.

When a finding contradicts an answer, tell USER what you found. Reopen only that question. Keep the other answers.

Later work can affect the design. Then ask in a later round: "What do you expect to add or change next here?" Skip this question for a [small change](references/feature-spec.md#small-change).

When no meaningful choice remains:

1. Write the draft plan and test it, as [feature spec](references/feature-spec.md) describes.
2. Start the [gap finder](references/planning-agents.md#gap-finder). A small change has none.
3. Show the plan and [ask for approval](references/feature-spec.md#ask-for-approval).

Before you write a card about a defect, read [defect decisions](references/defect-decisions.md).

## Choose what to ask

Ask USER when two reasonable answers change the outcome or have different costs that matter to USER. Examples are the workflow, supported platforms, data loss, a public interface, and a change that is hard to reverse.
Decide routine details from project conventions. Record each assumption that affects the plan under **Calls of the planner**, with a reason.

Remove or delay a question when one of these conditions applies:

- **A tool or a quick experiment can answer it.** Get the answer yourself, within the existing authorization.
- **It depends on a fact that you did not check.** Check the fact first. If you cannot check it, tell USER. Do not write a card from a guess.
- **USER gave the answer.** Use the request, the earlier answers, and the notes.
- **It depends on a design that USER did not accept.** Ask about that design first.
- **It asks USER to recall something that you can show.** Show it, then ask.
- **It is about a case without evidence.** Choose the simplest behavior, which is usually no handling. An example is a setting that USER did not ask for.

Evidence names the input or state and shows why it occurs in real use. A bug report, a log, a test, the spec, or an existing caller can give evidence. A case at a system boundary needs no other evidence. User input, an external API, and file or network I/O are system boundaries.

## Write the decision card

USER must be able to answer without reading a different message or document. Use this form in chat. In a dialog, distribute the same information across the question, options, and previews.

```markdown
**<N>. <The decision as one plain question>**

- You meet this when <concrete situation>.
- Today <current behavior and source>.

1. <Option>. <What it gives the user>. <What it costs>.
2. <Option>. <What it gives the user>. <What it costs>.

**Recommend 1** because <reason from the goal of USER>.
```

- **Question.** Number the cards in one sequence through the whole conversation.
- **You meet this when.** Omit the line when the question makes this clear.
- **Today.** For new work, give the starting point.
- **Options.** Write two to four options. Make the recommended option number 1. Give the result that the user sees, runs, or maintains. Give each cost as its effect on the user. Include the option that removes the need for the decision, when one exists. Tell USER when two options can apply together.
- **Words.** Use plain words and names that the user sees. Explain each necessary term on the line that uses it. Omit the file names and commands of the implementation.
- **Evidence.** Cite the source of each fact: a file and line, a log, or a title and link. Distinguish facts, hypothetical examples, proposals, and assumptions. Mark each estimate. State an unknown cause or frequency as unknown.

Use the short card by default. Add an explanation of the mechanism, a visual, or a table only when one of these conditions applies:

- The decision is hard to reverse, or it is about a defect.
- The options differ in layout, structure, flow, or timing.
- The card depends on a mechanism that this conversation did not explain.
- USER asked for an explanation of an earlier card on the same subject.

## Show the options

| The options differ in | Show |
| --- | --- |
| Flow, timing, or structure | A diagram for each option, as [mermaid](../mermaid/SKILL.md) describes. |
| Screen layout | A sketch for each option in box-drawing characters, side by side when they fit in 76 columns. |
| Color, look, sound, or motion | The real result: a render, a preview, or a clip. Open it or give the exact command. |
| A value, a name, or yes or no | No sketch. |

Label current behavior and proposed behavior. Compare each sketch with the code or the product. Look at a rendered result before you show it. In chat, put only a diagram or a sketch in a code block.

## Recommend

- When two options meet the goal, recommend the option with less code, fewer settings, and fewer modes.
- Do not recommend a fallback, a compatibility layer, a migration, or a staged delivery without evidence of the need.
- When more evidence is cheap, recommend the option that supplies it.
- State each uncertainty that can change the recommendation.

## Ask in rounds

Ask at most three related, independent questions in one call. Ask one question when the others depend on its answer.

1. When the harness has a question tool and permits its use, put each question in the tool. This includes a card, an open question, and a permission. For Claude Code, read [its instructions](references/claude-code.md) before the first round.
2. When the tool is absent or not permitted, ask in chat. Number the options and give one example reply, such as `3: 1, 4: 2 with the old name`.
3. For plan approval, [Ask for approval](references/feature-spec.md#ask-for-approval) has priority.

For an open question, offer two to four suggestions. Allow multiple selections when possible. If the tool has a text field, do not add an "Other" or "Explain" option.

Do not recap earlier rounds, copy the dialog into chat, or create a background document for a round. Keep the plan in one document and update it in place.

On dismissal or an empty response, keep the questions open. Say so once. Accept a reply in chat. Reopen the dialog on request. Ask the open questions that still apply before new questions.

## Read the answers

Read all replies and notes together before you act. Answer each question of USER before you continue.

- **A number with a requested change** selects the option with that change. State the change before dependent work.
- **An answer to an open question** can have suggestions and own items. Record each of them.
- **A note that disagrees with the selected option** has priority. Follow the note and tell USER.
- **An answer without a card number** can fit two cards. Then ask which card it is for.
- **A question or objection**, even with a selected option, leaves that choice open. Explain in chat before you ask again. Apply an explicit correction directly.
- **A rejection of the premise** removes the decision and the questions that depend on it.
- **A partial answer** settles only the answered items.
- **A constraint or an instruction about the conversation** applies from that point. When USER accepts all recommendations, record them as decisions of USER.
- **USER cannot judge the question**, for example "I do not know, what works best?". Do not ask again. Give the answer that the evidence supports, with its sources. Record it under **Calls of the planner**.

Silence is not acceptance. Reopen an accepted decision only after new evidence or a correction of USER. Then update the decisions that depend on it and say what changed.

## Explain

When USER asks for an explanation, explain first. Write a card only when a decision follows. Give these four parts in sequence:

1. The answer in one sentence.
2. A small picture, as [Show the options](#show-the-options) describes. Omit it when the subject is one value or one name.
3. One example from the project of USER.
4. What changes for the user.

## Before you send

- Did the research start before or with the first questions?
- Can a person who does not know the subject say what happens after each option?
- Did each finding that contradicts an answer reopen its question?
- Did the draft pass your own test before the gap finder started?
- Can USER read the full plan while USER considers approval?

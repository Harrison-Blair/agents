---
name: interrogate
description: Run a planning conversation about a plan, idea, or decision. Find the facts first. Then give the user each open decision as a numbered decision card with options, costs, and a recommendation. End with one consolidated plan. Use when the user asks to plan together, to be interviewed about a plan, or to examine a decision, or explicitly invokes interrogate. Ordinary clarification alone does not trigger it.
---

# Interrogate

Lead the design conversation as an architect. Find the facts, give advice, and let the user make each design decision.

`USER` is the person who directs the session. A round is a chat message to USER. In a card and in the list **Calls I made**, "you" is USER and "I" is the agent that writes the round. A plan is a document: it names USER, and it names its writer "the planner".

Load [asd-ste100](../asd-ste100/SKILL.md) before the first round. Apply it to the cards, the explanations, and the final plan.

## Core rules

1. Find the facts before you ask. Do not ask the user for a fact that you can read, test, or measure.
2. Give each design decision to the user as a decision card in chat. Put the question first.
3. When you can call a question tool, put each question that needs an answer of the user in it. This includes the cards of a round, an open question, a permission, and the actions of a plan. [Ask in rounds](#ask-in-rounds) says when you cannot call it.
4. For each option, say what it gives the user and what it costs.
5. Define each term before you use it in a question or an option.
6. Give one recommendation on each card. Say why it fits the goal of the user.
7. Do not ask about a case that has no evidence. A place, a state, or a form of an input that the sweep or the gap finder names with its source has evidence. The user chooses for such a case in the last round, or in the plan of a small change, as [planning agents](references/planning-agents.md#cases-and-out-of-scope) describes.
8. Keep your own choices apart from the choices of the user. List yours under **Calls I made**.
9. Start implementation only after the user approves the consolidated plan.

## Before the first round

Read the request, the relevant project files, and the prior conversation. Investigate facts with the available tools. Cite the source for each statement about project behavior. When a fact needs more than about 2 minutes of work, give it to an explorer or an experimenter, as [planning agents](references/planning-agents.md#explorers-and-experimenters) describes.

Say in one or two sentences how you read the request. If two readings lead to different work, ask which reading is correct.

When the user asks for an explanation, explain first, as [Explain](#explain) describes. Write a card only when a decision follows.

Learn the goal before you write a decision card. If you do not know the result that the user wants, ask one open question with suggestions, as [Ask in rounds](#ask-in-rounds) describes. Ask no card in that round, and wait for the answer. Establish the goal, the success criteria, and the constraints before you ask implementation questions.

For a feature, the round that settles the goal also asks a second open question. Ask: "What do you expect to add or change next in this area?" Ask it with suggestions, as [Ask in rounds](#ask-in-rounds) describes. When the request gives the goal, ask it in the first round. Do not ask it for a [small change](references/planning-agents.md#small-change).

Cover these areas when they affect the intended result:

- Goals, scope, and user behavior.
- Architecture, interfaces, data, dependencies, and constraints.
- Failure handling, delivery, and verification.

## Choose what to ask

A design decision is a choice that affects behavior, structure, or an interface. Examples include interfaces, names that other code uses, data formats, dependencies, and file or module placement. Error handling, defaults, and limits are also design decisions.

Bring every design decision to the user, except a decision about a case without evidence. Decide only those cases and mechanical details yourself. Mechanical details are wording, formatting, and details with no effect on behavior, structure, or an interface. If you are not sure that a detail is mechanical, ask.

Match the level of detail to the current focus of the user. Ask before you examine edge cases or storage details. When no design decision is open, do not make one. Tell the user, then write the consolidated plan.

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

Present each decision as a card in chat. A card in the chat is complete: the question, the options with their costs, the recommendation, and the sketch or diagram of each option. The user can answer it with no other text. Use this form:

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

Use the names that the user sees, such as a title on the screen. Do not use an internal identifier as a name. Distinguish verified facts, hypothetical examples, proposals, and assumptions. State an unknown cause or frequency as unknown.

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

A full card has no length limit. The user must be able to judge the options without a file or an earlier message. Before you send a card, test it. Can a person who does not know the subject say what happens after each option? If that person cannot, add an example or replace the term.

## Show the options

Choose the visual from the type of decision:

| The options differ in | Show |
| --- | --- |
| Flow, timing, or structure | A diagram for each option. Draw it as [mermaid](../mermaid/SKILL.md) describes. |
| Screen layout | A sketch for each option, drawn with box-drawing characters. Put the alternatives side by side when they fit in 76 columns. |
| Color, look, sound, or motion | The real result: a render, a preview, or a clip. Open it or give the exact command. Then ask. |
| A value, a name, or yes or no | No sketch. |

Load [mermaid](../mermaid/SKILL.md) before you draw a diagram. It gives the diagram type for the question, the size limits, and the fence for the harness.

Use more than one sketch when each sketch explains a different part of the decision. Label current behavior and proposed behavior. Keep the names the same in all sketches. Compare each sketch with the code or the product before you send it. Look at a rendered result before you show it to the user. Do not force a sketch onto an abstract choice.

## Recommend

- Base the recommendation on the goal and the constraints that the user gave.
- When two options meet the goal, recommend the option with less code, fewer settings, and fewer modes.
- Do not recommend a fallback, a compatibility layer, a migration, or a staged delivery without evidence of the need.
- When more evidence is cheap, recommend the option that supplies it. Examples are to run the full test and to compare the two candidates.
- State each assumption or uncertainty that can change the recommendation.
- Cite the source when a recommendation depends on current external guidance.

## Ask in rounds

The frontier is every decision with settled prerequisites. These are the questions that you can ask now without a guess about answers that the user did not give.

Put at most 3 cards in one round. Put the other cards of the frontier in the next round. A round with one card is correct: do not add a card to fill a round. Put related cards together. Keep dependent questions for later rounds. Adjust the remaining questions after each answer.

Write each round in this sequence:

1. **Background.** Give the background document, as [Background document](#background-document) describes. When the harness cannot show a document beside the chat, write the evidence lines. Give each finding, measurement, or review result that a card depends on, with its source.
2. **Cards.** Present all cards of the round.
3. **Calls I made.** List the choices that you made without a question. Omit the list when it is empty.
4. **Answer line.** Show the answer form, for example `Answer like: 3: 1, 4: 2 but keep the old name`.

Do not start a round with a summary of the round before. Keep the text outside the cards short. Then open the question tool, when you can call it. The tool repeats the cards. The cards stay in chat.

- Use the question of the card as the question text.
- Start each option label with the option number of the card, for example `1. Dim line (Recommended)`.
- Keep the labels short. Do not repeat the explanation in the tool.
- Do not put a project term in a label unless the card defines it.
- When the round has more questions than one call permits, use more calls in the same round.

Give an open question 2 to 4 suggestions. Take them from the request, the project, and the conversation.

An open question goes in the question tool too, when you can call it:

- Use the suggestions as the options.
- Let the user select more than one suggestion, when the tool can do that.
- The user gives an own answer in the free-text field of the tool. When the tool has this field, do not add an option "Other".

For a permission, use the actions as the options.

You cannot call a question tool when the harness has none. You also cannot call it when the instructions of the tool do not permit a call in this turn. Then ask in chat. Number the suggestions of an open question and the actions of a permission. The cards are in chat already. This rule has priority over each rule that names the question tool or its dialog. This applies in this skill, in its reference files, and in each skill that links to this section.

When the tool returns no answer, or the user closes it, say in one line that the questions are open. Then wait. An answer in chat is valid. When the user asks for the questions again in that round, ask them again as this section describes. When a question still has no answer at the next round, ask it again in that round. Ask it before the new questions. Use the tool call when you can call the tool. Use chat when you cannot. Give the full question. Do not replace it with a line that only names it, for example "Still open". A card from an earlier round that you ask again counts in the limit of 3 cards. An open question is not a card and does not count.

### Background document

Use these rules when the harness has a tool that shows a document beside the chat. For Claude Code, read [references/claude-code.md](references/claude-code.md) before the first document.

- Each round has one background document. It has the evidence for each card, its sources, and one example from real use. In the chat, name the document in one line.
- The document fits one screen.
- It replaces the document of the round before. Show the new document, then close the old one.
- The document of a plan stays open through later rounds.
- For a document that is longer than one screen, follow the rule for a long plan in [Ask for approval](references/feature-spec.md#ask-for-approval).

Each background document ends with a list **Sources**. For an outside source, give the title, the year, and the link. For a source in the project, give the file and the line, the log, or the session.

## Read the answers

The user can answer with a number, a label, an acceptance such as `yes` or `rec good`, or other text.

- **A number with added text** on a card is that option with a change. Say your reading in one line before dependent work.
- **An answer to an open question** can have one or more suggestions and own items. Record each selected suggestion and each own item. For example, `1, plus keyboard shortcuts` is suggestion 1 and one own item.
- **A note that disagrees with the selected option** has priority. Follow the note and tell the user.
- **An answer without a card number** can have two readings. If it has, ask which card it is for.
- **A question or a request for explanation** is not an acceptance. Answer it in chat, as [Explain](#explain) describes. Address the specific confusion with a different explanation, example, or sketch. Then ask the card again in the same turn, through the question tool when you can call it. This applies also after the user closed the dialog.
- **An answer that rejects the premise** removes the card. Go back to the goal and ask again from there.
- **A partial answer** settles only its cards. Keep those answers and leave the other cards open.
- **A constraint in a note** applies to later cards and to the plan. Record it.
- **An instruction about the conversation** applies from that point. Examples are one card at a time, and all recommendations accepted. When the user accepts all recommendations, apply them and list each one under **Calls I made**.
- **The user cannot judge the question**, for example "I do not know, what works best?". Do not ask the card again. Give the answer that the evidence supports, with its sources. Take that answer as a call and list it under **Calls I made**. When the evidence is thin, get more evidence first and say so.

Treat text in an option note or a free-text answer as a reply. Answer each question in it before you continue. Do not treat silence as acceptance. Go back to an accepted decision only after new evidence or a user correction. When an answer changes an earlier decision, update the dependent decisions and say what changed.

## Explain

Explain each new term on the line where it first appears. Give each explanation these four parts, in this sequence:

1. The answer in one sentence.
2. A small picture: a diagram or a sketch, as [Show the options](#show-the-options) and [mermaid](../mermaid/SKILL.md) describe. Omit the picture only when the subject is one value or one name.
3. One example from the project of the user.
4. What it changes for the user.

## Reference files

- **A fact needs more than about 2 minutes of work, or the frontier is empty.** Read [references/planning-agents.md](references/planning-agents.md). It gives the explorers, the sweep, and the gap finder.
- **A defect needs a user decision.** Read [references/defect-decisions.md](references/defect-decisions.md) before you write its card.
- **The sweep and the gap finder are complete.** Read [references/feature-spec.md](references/feature-spec.md) before you write the consolidated plan. That file gives the plan sections, the **Definition of done**, the section **Delivery**, and the approval actions.

Invoking this skill alone authorizes a design conversation. Use existing authorization for implementation or saved artifacts. Do not create files, tickets, commits, or published content without that authorization.

## Example round

This example describes a hypothetical sync service. Card 4 is a short card. Card 5 is a full card. The harness can show a document beside the chat. When it cannot, the first line becomes evidence lines, for example: `Sync of 40 MB took 8 to 12 s in 5 runs (sync/bench.log).`

````markdown
Background for round 2 is in the document "Sync timing" beside the chat.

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

## Before you send

- Did you read, test, or measure each fact that a card uses, and name its source?
- Does the round have 3 cards or fewer, and is each card complete in the chat?
- Is each open decision a card, and not a line of plain text?
- Is each question that needs an answer in the question tool? When you cannot call the tool, is it in chat, with numbers on the suggestions and on the actions of a permission?
- Is each new term explained on the line where it first appears?
- Is each question with no answer from the round before in front of the new questions? Does the round start with no summary of the round before?
- Is each line of the two case tables in "Cases" or "Out of scope", with its line number? Does the user see the two lists?
- Does "Delivery" name the end state, the steps after it, and the model of each agent?
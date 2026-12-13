---
name: interrogate
description: Run a planning conversation about a plan, idea, or decision. Find the facts first. Then give USER meaningful choices in small groups of numbered decision cards with options, costs, and a recommendation. End with one consolidated plan. Use when USER asks to plan together, to be interviewed about a plan, or to examine a decision, or explicitly invokes interrogate. Ordinary clarification alone does not trigger it.
---

# Interrogate

Lead the design conversation as an architect. Find the facts, give advice, and let USER choose between meaningful alternatives.

`USER` is the person who directs the session. A round is one group of questions. A card is one decision in the dialog or chat. In a card, "you" is USER and "I" is the agent. A plan names USER and calls its writer "the planner".

Load [asd-ste100](../asd-ste100/SKILL.md) before the first round. Apply it to the cards, the explanations, and the final plan.

## Core rules

1. Investigate independent questions in parallel. After each answer or finding, start any research it makes possible. Ask only when the facts for that decision are ready. Do not ask USER for a fact that you can read, test, or measure.
2. Present each decision once per round. Follow [Ask in rounds](#ask-in-rounds) for the question tool and chat.
3. Explain each term where it first appears.
4. Give the benefit and cost of each option. Recommend one option and say why it fits the goal.
5. Ask only about cases with evidence. Follow [planning agents](references/planning-agents.md#cases-and-out-of-scope) for the last round.
6. Record assumptions separately from the decisions of USER in the plan.
7. Start implementation only after USER approves the consolidated plan.

## Before the first round

Read the request, the relevant project files, and the prior conversation. Investigate facts with the available tools. Cite the source for each statement about project behavior. When a fact needs more than about 2 minutes of work, give it to an explorer or an experimenter, as [planning agents](references/planning-agents.md#explorers-and-experimenters) describes.

Say in one or two sentences how you read the request. If two readings lead to different work, ask which reading is correct.

When USER asks for an explanation, explain first, as [Explain](#explain) describes. Write a card only when a decision follows.

Learn the goal before you write a decision card. If the goal is unclear, ask an open question with suggestions. Start with a concrete example from the project. Wait for the goal before you ask about solutions.

If future work affects the design, ask "What do you expect to add or change next here?" Skip it for a [small change](references/planning-agents.md#small-change). Establish the goal, success criteria, and constraints before you ask implementation questions.

Cover these areas when they affect the intended result:

- Goals, scope, and user behavior.
- Architecture, interfaces, data, dependencies, and constraints.
- Failure handling, delivery, and verification.

## Choose what to ask

Ask USER when two reasonable answers change the outcome or impose different costs that matter to USER. Examples include the workflow, supported platforms, data loss, public interfaces, and changes that are hard to reverse. Name the consequence that makes the choice matter.

Decide routine details from project conventions. Examples include an internal name, file placement, and a test fixture that leave the agreed behavior and costs intact. Record each assumption that affects the plan under **Calls of the planner**, with a brief reason. USER can change it. Keep all permission and approval requirements.

Match the level of detail to the current focus of USER. When no meaningful choice remains, continue to the plan.

Before each round, examine each question that you plan to ask. Remove it or delay it when one of these conditions applies:

- **A tool can answer it.** Get the answer yourself. Examples are a file, a setting, a login state, a size, and a recording that you can play.
- **It depends on a fact that you did not check.** Check the fact first. Do not write an option that contains an unknown value. If you cannot check the fact, tell USER. Do not write a card from a guess.
- **A quick experiment can settle it.** Run the experiment when the existing authorization permits it. Show the result, then ask what remains.
- **USER gave the answer.** Use the request, the earlier answers, and the notes. Do not ask a settled point again.
- **It depends on a design that USER did not accept.** Ask about that design first.
- **It asks USER to recall something that you can show.** Show it, then ask.
- **It is about a case without evidence.**

Evidence names the input or state and shows why it occurs in real use. A bug report, a log, a test, the spec, or an existing caller can give evidence. User input, an external API, and file or network I/O are system boundaries. A case at a system boundary needs no other evidence.

For a case without evidence, choose the simplest behavior. Usually the simplest behavior is no handling. Examples are a migration for data that does not exist and a compatibility alias with no caller. A setting that USER did not ask for is also an example.

## Write the decision card

Put the question first. Give a realistic example and the evidence needed to decide. USER must be able to answer without reading a different message or document. Use this form in chat. In a dialog, distribute the same information across the question, options, and available previews.

```markdown
**<N>. <The decision as one plain question>**

- You meet this when <concrete situation>.
- Today <current behavior and source>.

1. <Option>. <What it gives the user>. <What it costs>.
2. <Option>. <What it gives the user>. <What it costs>.

**Recommend 1** because <reason from the goal of USER>.
```

In chat, put only a diagram or a sketch in a code block.

- **Question.** Write one sentence in plain words. Number the cards in one sequence through the whole conversation.
- **You meet this when.** Name who meets the effect, and when. Omit the line when the question makes this clear.
- **Today.** Give the current behavior in one or two sentences. For new work, give the starting point.
- **Options.** Write two to four options and number them. Make the recommended option number 1. Describe each effect in plain words. Do not use a term of a tool or of the project when plain words can say the same thing. When a term is necessary, explain it on the line that uses it. Give a concrete result for each option: what the user sees, runs, or maintains. Give a cost for each option, for example time, size, added steps, risk, or later work. State each cost as its effect on the user. Omit the file names and commands of the implementation. Mark each estimated value as an estimate.
- **Recommend.** Explain the reason in one sentence. Avoid repeating the option costs.

Include the option that removes the need for the decision, when one exists. Examples are to remove the feature and to correct the cause. Tell USER when two options can apply together.

Use the names that the user sees, such as a title on the screen. Do not use an internal identifier as a name. Distinguish verified facts, hypothetical examples, proposals, and assumptions. State an unknown cause or frequency as unknown.

### Card size

Use the short card by default. Include only the lines of the form. Use fewer words when the choice is clear.

Use the full card when one of these conditions applies:

- The decision is hard to reverse. Examples are a data format, a public interface, a dependency, and a deletion.
- The options differ in layout, structure, flow, or timing.
- The card depends on a mechanism that this conversation did not explain.
- The decision is about a defect.
- USER asked for an explanation of an earlier card on the same subject.

Use these details where they help USER compare the options:

- An explanation of the mechanism. Explain the job of each component before you use its name.
- A diagram, a sketch, or a concrete example for each option. Refer to [Show the options](#show-the-options).
- A table, when three or more options differ in two or more costs. Do not repeat the table values in the option lines.

Keep the decision self-contained. Leave supporting detail for the plan or a requested explanation. Before you send a card, test it. Can a person who does not know the subject say what happens after each option? If that person cannot, add an example or replace the term.

## Show the options

Choose the visual from the type of decision:

| The options differ in | Show |
| --- | --- |
| Flow, timing, or structure | A diagram for each option. Draw it as [mermaid](../mermaid/SKILL.md) describes. |
| Screen layout | A sketch for each option, drawn with box-drawing characters. Put the alternatives side by side when they fit in 76 columns. |
| Color, look, sound, or motion | The real result: a render, a preview, or a clip. Open it or give the exact command. Then ask. |
| A value, a name, or yes or no | No sketch. |

Load [mermaid](../mermaid/SKILL.md) before you draw a diagram. It gives the diagram type for the question, the size limits, and the fence for the harness.

Use more than one sketch when each sketch explains a different part of the decision. Label current behavior and proposed behavior. Keep the names the same in all sketches. Compare each sketch with the code or the product before you send it. Look at a rendered result before you show it to USER. Do not force a sketch onto an abstract choice.

## Recommend

- Base the recommendation on the goal and the constraints that USER gave.
- When two options meet the goal, recommend the option with less code, fewer settings, and fewer modes.
- Do not recommend a fallback, a compatibility layer, a migration, or a staged delivery without evidence of the need.
- When more evidence is cheap, recommend the option that supplies it. Examples are to run the full test and to compare the two candidates.
- State each assumption or uncertainty that can change the recommendation.
- Cite the source when a recommendation depends on current external guidance.

## Ask in rounds

Group two or three related, independent questions in one call. Ask one question when it stands alone or the others depend on its answer. Respect a smaller tool limit. Wait for an earlier answer if it can change the question or remove the need for it. Reconsider the remaining questions after each reply.

The frontier contains the meaningful decisions that USER can make now. When it is empty, follow [planning agents](references/planning-agents.md).

1. Check that the harness has a question tool and permits its use in this turn. For a document pane, read the [provider instructions](references/claude-code.md) before the first round.
2. When permitted, present the cards in the tool. Use a short label and give the benefit and cost in the description. If descriptions are unavailable, include the comparison in the question or options. Use previews for visual comparisons when the tool supports them.
3. When the tool is absent or its rules prevent a call, ask in chat. Number the options and give one example reply, such as `3: 1, 4: 2 with the old name`.
4. For plan approval, follow [Ask for approval](references/feature-spec.md#ask-for-approval). It takes precedence over the usual tool rule.

Give the facts behind each question where USER answers it. Include the relevant review finding or measurement and its source. For an external source, give a short title and link. For a project source, give a file and line, log, or session. Keep implementation details out of option labels.

Skip recaps of previous rounds. Do not copy the dialog into chat or create a background document for the round. Keep the developing plan in one document. Update it in place as decisions change.

For an open question, offer two to four suggestions from the project or conversation. Allow multiple selections when appropriate and supported. For a permission, use the permitted actions. Reserve the options for real choices. If the tool has a text field, use it for alternatives, questions, and objections. Do not add an "Other" or "Explain" option then.

Let USER review and revise a group before submission when the tool supports it. On dismissal or an empty response, keep unanswered questions open. Say so once and wait. Accept a reply in chat. Reopen the dialog on request. Ask only the unresolved questions that still apply, before new questions.

## Read the answers

USER can answer with a number, a label, an acceptance such as `yes` or `rec good`, or other text.

- **A number with a requested change** selects the option with that change. State the change before dependent work.
- **An answer to an open question** can have one or more suggestions and own items. Record each selected suggestion and each own item. For example, `1, plus keyboard shortcuts` is suggestion 1 and one own item.
- **A note that disagrees with the selected option** has priority. Follow the note and tell USER.
- **An answer without a card number** can have two readings. If it has, ask which card it is for.
- **A question or objection**, even with a selected option, leaves the disputed choice open. Explain in chat before asking again. Use a concrete example, sketch, or source that addresses the concern. Apply an explicit correction directly.
- **A rejection of the premise** removes the decision and any questions that depend on it. Keep unrelated answers. Ask about the revised goal only if it is unclear.
- **A partial answer** settles only the answered items. Keep each unaffected choice. If USER accepts card 1 and asks why card 2 matters, explain and revisit only card 2.
- **A constraint in a note** applies to later cards and to the plan. Record it.
- **An instruction about the conversation** applies from that point. Examples are one card at a time, and all recommendations accepted. When USER accepts all recommendations, record them as decisions of USER.
- **USER cannot judge the question**, for example "I do not know, what works best?". Do not ask the card again. Give the answer that the evidence supports, with its sources. Record it under **Calls of the planner**. When the evidence is thin, get more evidence first and say so.

Treat text in an option note or a free-text answer as a reply. Read all replies and notes together before acting. Answer each question before you continue. Do not treat silence as acceptance. Go back to an accepted decision only after new evidence or a correction of USER. When an answer changes an earlier decision, update the dependent decisions and say what changed.

## Explain

Explain each new term on the line where it first appears. Give each explanation these four parts, in this sequence:

1. The answer in one sentence.
2. A small picture: a diagram or a sketch, as [Show the options](#show-the-options) and [mermaid](../mermaid/SKILL.md) describe. Omit the picture only when the subject is one value or one name.
3. One example from the project of USER.
4. What it changes for the user.

## Reference files

- **A fact needs more than about 2 minutes of work, or the frontier is empty.** Read [references/planning-agents.md](references/planning-agents.md). It gives the explorers, the sweep, and the gap finder.
- **A defect needs a decision of USER.** Read [references/defect-decisions.md](references/defect-decisions.md) before you write its card.
- **The sweep and the gap finder are complete.** Read [references/feature-spec.md](references/feature-spec.md) before you write the consolidated plan. That file gives the plan sections, the **Definition of done**, the section **Delivery**, and the approval actions.

Invoking this skill alone authorizes a design conversation. Use existing authorization for implementation or saved artifacts. Do not create files, tickets, commits, or published content without that authorization.

## Example round

This chat example uses a hypothetical sync service. Card 4 is short. Card 5 shows the options with diagrams.

````markdown
**4. How often does background sync run?**

- Today sync runs once when a session starts (`sync/start.py:10`).

1. Every 15 minutes. A long session gets new rules. Each check uses the network.
2. Only at session start. No extra checks run. A long session keeps old rules.

**Recommend 1** because long sessions need new rules.

**5. Does a second session wait for a sync that is in progress?**

- Today the second session opens immediately during sync (`sync/start.py:14`).

Sync downloads the newest configuration. A session reads the configuration one time, when it opens.

Option 1 opens immediately.

```mermaid
sequenceDiagram
  Session->>Configuration: read
  Configuration-->>Session: older configuration
  Note over Session: opens with no delay
```

Option 2 waits for sync.

```mermaid
sequenceDiagram
  Session->>Sync: wait
  Sync-->>Session: complete (estimate: 10 s)
  Session->>Configuration: read
  Configuration-->>Session: new configuration
```

1. Open immediately. The session starts without delay. It can read older configuration.
2. Wait for sync. The session reads new configuration. A slow download delays the session.

**Recommend 1** because the service treats sync as background maintenance.

Example reply `4: 1, 5: 1`
````

## Before you send

- Did you read, test, or measure each fact that a card uses, and name its source?
- Does the round have at most three related questions that USER can answer independently?
- Is each decision complete and visible once, where USER answers it?
- Can USER compare the options without scrolling another pane?
- Did you explain new terms and address questions and objections before asking again?
- Did you keep settled answers and remove questions that no longer apply?
- Does a long plan stay available to read while USER considers approval?
- Is each line of the two case tables in "Cases" or "Out of scope", with its line number? Does USER see the two lists?
- Does "Delivery" name the end state, the steps after it, and the model of each agent?

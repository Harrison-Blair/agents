---
name: interrogate
description: Interview USER about an idea, a decision or a plan until USER settles each open choice. Explain in chat first, then ask with the question tool. Use when USER invokes interrogate, asks to plan together, requests a planning interview or wants to examine a decision. Ordinary clarification alone does not trigger it.
---

# Interrogate

`USER` directs the session and decides the design. Use [asd-ste100](../asd-ste100/SKILL.md) for questions and explanations.

This skill authorizes investigation and questions only. Do not implement, commit or publish without permission.
Only the session that talks to USER asks USER. An owner in [Dispatch](../dispatch/SKILL.md) writes its questions by these rules and sends them to the front desk.
Without Dispatch, you are also the owner. Write the plan page and the answers file, and start the helper agents yourself.

## Start

State the goal as you understand it in a sentence or two. If two readings lead to different work, ask which one USER means.
Then find the kind of the request. The effect decides, not the number of lines.

- **Advice:** USER wants findings or examines a decision, and no build follows. Answer in chat with the evidence and stop. If USER must choose, ask by the rules below first. Write no plan page and no answers file.
- **Small change:** it has one visible result and is easy to undo. It has no choice of architecture, stored data or default. Say so in one line: “Small change: one visible result, easy to undo.”
  These changes are not small: a new form of stored data, one line of code that turns a default on, and a prose change with several results.
- **Other change:** each change that is not small.

If USER says “not small”, or a fact shows it, say so and do the steps of the other change.

Do the steps in this sequence:

| Step | Small change | Other change | Advice |
|---|---|---|---|
| 1. [Sketch of USER](#the-sketch-of-user) | skip | do | skip |
| 2. Facts | do | do | do |
| 3. First draft of [the plan page](references/plan-page.md) | do | do | skip |
| 4. [Assumption check](references/design-checks.md#assumption-check), with the attack on the sketch | skip | do | skip |
| 5. [Rounds](#ask-in-rounds) | do | do | only for a choice of USER |
| 6. [Critic](references/design-checks.md#critic) of the finished plan | skip | do | skip |
| 7. [Answer check](references/design-checks.md#answer-check) | skip | do | skip |
| 8. [Approval](#approval) | do | do | skip |

For a small change, show one example of the result and your assumptions. Ask only what is still open. Do not read `design-checks.md`.
For a repository change, ask the [delivery question](../dispatch/references/owner.md#delivery) in a round before the approval.

### The sketch of USER

USER gives the goal, the limits, a rough shape and one real use first. One real use says who uses the result, when, how often and what comes out. When the number can change the design, it also says how many at a time. If nobody uses the change directly, it says which work becomes possible or easier.
If the request already has these parts, that is the sketch. Otherwise ask for the missing parts in chat, without the question tool, options or a design of your own. Rough words are fine.
If only the real use is missing, do not wait for it. Ask for it as the first question of the first round, by the [rules of a round](#ask-in-rounds). Ask for each part of it that the request does not give.

- If USER has no idea yet, show several ways to see the problem. Then ask again.
- Answer the sketch in the first round. Give what you assumed, your questions, and at least one real weakness or “I found none”.
- Offer complete other designs only when USER asks for them or is stuck. The questions about single choices still come.

## Choose what to ask

Facts are your job. Decisions belong to USER. Ask USER about each of these choices, unless USER or the project already settled it:

- The technology, the structure, the stored data and the tools, also when the choice is not visible in the product.
- Each default, and each thing that moves or disappears.
- Each open behavior. A behavior is settled only when the request, an earlier answer or the present product settles it.
- A public interface, a possible loss of data, the platform support and a step that is hard to reverse.

Judge behavior for the user first. Judge code and structure for the maintainer first.

1. Check facts first, within current permissions. Use the project, logs, tools or a small experiment in a scratch location. Show the result instead of a question USER must answer from memory. If a fact is unavailable, say so. Never base an option on a guess.
2. Check the premise of each choice, including premises that several questions share. For example, ask whether sessions should resume before you ask which saved tab to open.
3. Use answers that USER already gave, including notes. If the project already uses a framework, state it and ask nothing. Decide routine details from project conventions. In a plan, list each assumption that affects the result, with its source, by the rules of [the plan page](references/plan-page.md#the-page) under `## Assumptions`.

Require evidence for a case: the input or state and why it occurs in real use. Without it, prefer no special handling.

## Explain in chat

Start with the situation and why the choice matters now. For a defect, first investigate it under [Defect decisions](references/defect-decisions.md).
The cost to undo the choice and its risk set the form. Take the first row that fits:

| Choice | Form |
|---|---|
| The sketch, a permission, the delivery question or the plan approval | No card and no risk bar |
| Technology, structure or stored data, costly to undo | [Full card](references/decision-cards.md) in two steps |
| Another choice that is costly to undo, such as a public default | [Full card](references/decision-cards.md) in one step |
| A [loss](#what-goes-away) that is cheap to undo | One line in the question [What goes away](#what-goes-away) |
| Technology, structure, stored data or a tool, cheap to undo | Short question: two or three lines, the options and one risk bar |
| Another choice with medium or high risk | Short question |
| Each other choice: cheap to undo, with low risk | One line in [the list of small choices](#the-list-of-small-choices) |

A risk bar is one line with the level and the reason: `▰▱▱ low`, `▰▰▱ medium` or `▰▰▰ high`.

For each card and each short question:

- Show what happens today and what the user would see or do after each choice. Say what stays the same when it matters. Use plain words and visible names. Explain necessary terms where they occur. Give an example for a difficult comparison.
- Cite each fact with a file and line, a log or a source title and link. Distinguish facts from examples, proposals, assumptions and estimates. Name uncertainties that could change the choice.
- Compare the benefits and costs in steps, time, risk or later work. Include a real way to avoid the decision when one exists. Offer only alternatives that can work.
- Recommend one choice with a reason from the goal and limits. The exception is step 1 of a full card in two steps. Prefer fewer changes, settings and modes when they meet the same need. Prefer cheap evidence when it could settle the choice.

Show a picture when it helps USER compare outcomes:

- For flow, timing or structure, use [mermaid](../mermaid/SKILL.md).
- For screen layout, sketch each screen, side by side when both fit. Label current and proposed behavior.
- For an open layout or behavior, show two or three versions that differ in structure. Give the effect of each control. A settled design or a small fix gets no versions.
- For a risky rule, give an example with real values.
- Make a preview that runs only for what a picture cannot show, such as feel, sound, motion or typing during a save. Inspect it first. Give USER the exact command or link.

Show each card and each short question in chat with its own numbered list of options. Include any relevant condition in the question itself. Give the effect of each option. This is a short question:

> **Closed pane.** You closed the document pane, and a new plan needs your review. Should a new plan reopen the pane after you close it?
>
> 1. **Reopen automatically.** The plan appears beside a narrower chat.
> 2. **Leave closed.** Chat stays at full width. You open the plan yourself.
>
> Risk ▰▰▱ medium: with 2, work can wait for you while you do not see it. I recommend 1 so you can see the plan before approval.

### The list of small choices

Put all small choices of a round in one numbered list, also when there is only one. A choice that is costly to undo never has low risk. Each line has the choice, your pick and the other way. If a line needs a picture, show it above the list. Leave out a choice that you can settle without USER. The list is one question with one name, such as `Small choices`, in chat and in the dialog:

> **Small choices.** Each one is cheap to undo and has low risk.
>
> 1. **Recipe order:** newest first. Other way: by name.
> 2. **Empty cookbook:** a hint to add a recipe. Other way: an empty page.
> 3. **Long recipe name:** two lines. Other way: cut after one line.
>
> Accept all, or give the numbers of the lines to change.

- Offer **Accept all** and **Change some**. Only that selection or those words accept all.
- A number is always a line, never an option. `2` takes the other way of line 2. `2: a sample recipe` takes the words of USER instead. A reply with a number, also in a note to “Change some”, accepts each line that it does not number.
- “Change some” without a number, silence or a dismissed dialog accepts nothing. Ask for the numbers in chat only after “Change some” without a number.

### What goes away

A loss is a thing that USER has today and that the change removes, hides or makes worse. It never stands in the list of small choices, and **Accept all** of that list never answers it. Put all losses of a round in one question, `What goes away`, also when there is only one. Each numbered line has one loss and what USER can still do after it:

> **What goes away.** The delete button needs space in the row of a recipe.
>
> 1. **Cooking time:** it leaves the row. You still see it in the open recipe.
> 2. **Hint “Drag to sort”:** it disappears. You can still drag a row.
>
> Drop all, keep all, or answer for each line, such as “1 keep, 2 drop”. If you keep all, each row needs a second line.

- Offer **Drop all**, **Keep all** and **Choose for each line**. A line that the answer does not name stays open. Ask about it again.
- If the change cannot work when USER keeps all lines, **Keep all** says what gives way, such as sideways scrolling. If nothing can give way, it says that the change does not come.
- If the change cannot work with the lines that USER keeps, say so and ask which limit can give way.
- If a short question would only ask whether USER accepts a loss, ask `What goes away` in its place. **Keep all** then says what the other way costs.
- An option of a full card names each loss that it brings. If the chosen option brings several losses that USER can decide one by one, ask `What goes away` about them in the next round. Otherwise the choice of the option settles them.
- A loss that the request or an earlier answer settles needs no question.

## Ask in rounds

A round has every open question that needs no answer from a different open question. Give each question a short name in plain English that no other question has, such as `Closed pane`. Do not number the questions.
Ask the questions of a round in this sequence, in chat and in the dialog:

1. A missing [real use](#the-sketch-of-user).
2. A choice that decides if the goal is possible. If the only way to the goal needs a permission, such as to send private data away, ask for that permission first. A comparison that depends on it waits for the answer.
3. What USER gets, sees and loses. `What goes away` and the list of small choices belong here.
4. The technology, the structure, the stored data and the tools.

Within each of these groups, ask first the question that changes the plan most.

Finish the fact checks of a round, also those of other agents, before you ask.
With the questions of a round, show in full in chat each part of `## Behavior` of the plan page that USER did not see yet.

In Claude Code, read [the provider rules](references/claude-code.md) first. Safety stops take priority. Follow any required escalation path instead of a direct question to USER.

- Give two to four real options or, for an open question, relevant suggestions. If you recommend an option, put it first. Say when options can apply together. Allow multiple selections when appropriate. For permission, offer only available actions.
- [Explain the round in chat](#explain-in-chat). If a new fact changes a choice, correct the explanation and options before you ask.
- When the harness permits a question tool, use it immediately after the explanation, also for open questions and approvals. Do not ask whether USER is ready. Do not insert another tool call or a report.
- If the tool takes fewer questions than the round has, open the next dialog immediately after each answer. Keep the names.
- Without a question tool, wait for an answer to the questions in chat. Do not repeat the list. Accept free text. Example: `Closed pane: 1, Small choices: 2`.
- Use the same question, option labels, order and recommendation in chat and the dialog. In the dialog, do not repeat numbers or recommendation marks that the tool supplies.
- Keep the dialog short. Include the situation and each effect so USER can answer without chat or the pane. For a card or a short question, include the risk. For the list of small choices and `What goes away`, include each line.
- Respect the submission rules of the tool. Never require a partial submission. Do not assume that the tool sent any draft answers.

## Read the answers

Read the whole reply and all notes before you act. Accept numbers, labels, free text and explicit acceptance of a recommendation. Record each clear answer, constraint, delegation or deferral.
For a change, the agent that talks to USER first adds the words of USER to [the answers file](references/plan-page.md#the-answers-file).

- **Question or objection.** Leave that choice open even with a selection. Answer fully in chat before another dialog. Explain what happens with a concrete example. A rephrased question gives no answer. If USER did not understand the question, the owner also writes a note at once by [Unclear questions](references/missed-questions.md#unclear-questions).
- **Delegation.** If USER says “you decide”, name the kind of choice and when the delegation ends, such as “small test tools, for this plan”. Ask about each choice of a different kind.
- **Correction.** Apply a clear correction first. Remove a rejected premise and every question or answer that depends on it. Keep unrelated answers. If USER corrected the premise of a question, the owner also writes a note at once by [Unclear questions](references/missed-questions.md#unclear-questions). If the correction changes a choice that is costly to undo in a plan, do the check [After a changed answer](references/plan-page.md#after-a-changed-answer).
- **Conflict.** A clear note can change a selection. State the change before dependent work. Ask if an answer could fit two questions or if an approval conflicts with a note.
- **Partial reply.** Keep only the answers USER gave. Silence, missing answers and dismissal give no consent. Compare the reply with each part of each question. A part without an answer stays open. If it is still open by the other rules here, ask it in the next round.
- **Decline or dismissal.** If USER declines or the tool says to stop, wait silently for USER. Otherwise, after dismissal or an empty reply, name the open choice once in chat. Wait for a chat reply. Reopen the dialog only if USER asks.
- **Insufficient evidence.** If USER cannot judge, do not repeat the question. Seek better evidence. Report the supported conclusion and its sources. Do not infer permission.

Ask the questions that the answers opened in the next round. Reopen a settled choice only for a correction, new evidence or the event under “Open again when” of that decision.
The interview ends when no question is open.

## Approval

Finish the plan page. For a change that is not small, do the critic and then the answer check. Ask USER about each open choice that they find. Before the approval question, settle each row under `## Assumptions` by the rules of [the plan page](references/plan-page.md#the-page), also in a small change.
In the approval question, in chat and in the dialog, name each check that [was not done](references/design-checks.md#missing-agents). Also give each line `Not proven` of `## Risks` with its exact claim, and say that an approval accepts this risk.

Show the plan before the approval question. State where the work would stop in chat and the dialog. Do not edit the page while the question is open. Offer these actions in this sequence:

1. **Approve.** The work starts and stops at the stated end.
2. **Approve and stop.** The plan stays. No work starts.
3. **Give feedback.** The same plan gets a revision and a new approval round. Follow [After feedback](references/plan-page.md#after-feedback).

Wait for USER to agree before any work starts. After 1 or 2, the owner saves [the approved copy](references/plan-page.md#the-approved-copy). After 1 without Dispatch, follow [the build rules](../dispatch/references/owner.md#build) yourself.

If USER later finds something that no question settled, the owner writes a note by [Missed questions](references/missed-questions.md).

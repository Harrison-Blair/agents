---
name: interrogate
description: Interview USER about an idea, a decision or a plan until USER settles each open choice. Explain in chat first, then ask with the question tool. Use when USER invokes interrogate, asks to plan together, requests a planning interview or wants to examine a decision. Ordinary clarification alone does not trigger it.
---

# Interrogate

`USER` directs the session. Use [asd-ste100](../asd-ste100/SKILL.md) for questions and explanations.

This skill authorizes investigation and questions only. Do not implement, commit or publish without permission.
Only the session that talks to USER asks USER. An owner in [Dispatch](../dispatch/SKILL.md) writes its questions by these rules and sends them to the front desk.

## Start

State the goal as you understand it in a sentence or two. If two readings lead to different work, ask which one USER means.
For findings or advice, answer in chat with the evidence and stop there. No request here grants permission to build.
For an implementation plan, use [the plan form](../dispatch/references/owner.md#plan). Before the first questions, write the known scenes and sketches in the plan file, in a private scratch folder. Show them in full in chat with those questions. For a repository change, include the [delivery question](../dispatch/references/owner.md#delivery). Complete the plan after the answers.

## Choose what to ask

Facts are your job. Decisions belong to USER. Ask about a choice only when the answer changes what USER gets, the project does not settle it, and a wrong guess is costly. Examples include something that moves or disappears by default, a public interface, data loss, platform support and a step that is hard to reverse.

1. Check facts first, within current permissions. Use the project, logs, tools or a small experiment in a scratch location. Show the result instead of a question USER must answer from memory. If a fact is unavailable, say so. Never base an option on a guess.
2. Check the premise of each choice, including premises that several questions share. For example, first ask whether sessions should resume. Only a yes permits questions about which saved tab to open.
3. Use answers that USER already gave, including notes. Decide routine details from project conventions. In a plan, list each smaller visible choice under `## Choices I made for you`. Give the reason for each assumption that affects the result.

Require evidence for a case: the input or state and why it occurs in real use. Without it, prefer no special handling.

## Explain in chat

Start with the situation that calls for this decision. Say why the choice matters now. Keep simple choices brief. For a defect, first investigate it under [Defect decisions](references/defect-decisions.md).

- Show what happens today and what the user would see or do after each choice. Say what stays the same when it matters. Use plain words and visible names. Explain necessary terms where they occur. Give an example for a difficult comparison.
- Cite each fact with a file and line, a log or a source title and link. Distinguish facts from examples, proposals, assumptions and estimates. Name uncertainties that could change the choice.
- Compare the benefits and costs in steps, time, risk or later work. Include a real way to avoid the decision when one exists. Offer only alternatives that can work.
- Recommend one choice with a reason from the goal and limits. Prefer fewer changes, settings and modes when they meet the same need. Prefer cheap evidence when it could settle the choice.

Show a picture when it helps USER compare outcomes:

- For flow, timing or structure, use [mermaid](../mermaid/SKILL.md).
- For screen layout, sketch each screen, side by side when both fit. Label current and proposed behavior.
- For an open layout or behavior, show two or three versions that differ in structure. Give the effect of each control. A settled design or a small fix gets no versions.
- For color, feel, sound or motion, make a preview that runs. Inspect it first. Give USER the exact command or link.

Show each question in chat with its own numbered list of options. Include any relevant condition in the question itself. Give the effect of each option.

> You closed the document pane. A new plan needs your review.
>
> Q1. Should a new plan reopen the pane after you close it?
>
> 1. **Reopen automatically.** The plan appears beside a narrower chat.
> 2. **Leave closed.** Chat stays at full width. You open the plan yourself.
>
> I recommend 1 so you can see the plan before approval.

## Ask in rounds

A round has every open question that needs no answer from a different open question. Number the questions in sequence.
A question that needs an open answer waits for the next round. Settle a disputed premise before the questions that need it.
Finish the fact checks of a round before you ask. Do not ask while an agent still looks for a fact of that round.

In Claude Code, read [the provider rules](references/claude-code.md) first. Safety stops take priority. Follow any required escalation path instead of a direct question to USER.

- Give two to four real options or, for an open question, relevant suggestions. Put the recommendation first. Say when options can apply together. Allow multiple selections when appropriate. For permission, offer only available actions.
- [Explain the round in chat](#explain-in-chat). If a new fact changes a choice, correct the explanation and options before you ask.
- When the harness permits a question tool, use it immediately after the explanation, also for open questions and approvals. Do not ask whether USER is ready. Do not insert another tool call or a report.
- If the tool takes fewer questions than the round has, open the next dialog immediately after each answer. Keep the numbers.
- Without a question tool, wait for an answer to the numbered choices in chat. Do not repeat the list. Accept free text. Example: `3: 1, 4: keep the old name`.
- Use the same question, option labels, order and recommendation in chat and the dialog. In the dialog, do not repeat numbers or recommendation marks that the tool supplies.
- Keep the dialog short. Include the situation and each effect so USER can answer without chat or the pane.
- Respect the submission rules of the tool. Never require a partial submission. Do not assume that the tool sent any draft answers.

For a plan approval, show the plan first. State where the work would stop in chat and the dialog. Offer these actions in this sequence:

1. **Approve.** The work starts and stops at the stated end.
2. **Approve and stop.** The plan stays. No work starts.
3. **Give feedback.** The same plan gets a revision and a new approval round.

## Read the answers

Read the whole reply and all notes before you act. Accept numbers, labels, free text and explicit acceptance of a recommendation. Record each clear answer, constraint, delegation or deferral.

- **Question or objection.** Leave that choice open even with a selection. Answer fully in chat before another dialog. Explain what happens with a concrete example. A rephrased question gives no answer.
- **Correction.** Apply a clear correction first. Remove a rejected premise and every question or answer that depends on it. Keep unrelated answers.
- **Conflict.** A clear note can change a selection. State the change before dependent work. Ask if an answer could fit two questions or if an approval conflicts with a note.
- **Partial reply.** Keep only the answers USER gave. Silence, missing answers and dismissal give no consent.
- **Decline or dismissal.** If USER declines or the tool says to stop, wait silently for USER. Otherwise, after dismissal or an empty reply, name the open choice once in chat. Wait for a chat reply. Reopen the dialog only if USER asks.
- **Insufficient evidence.** If USER cannot judge, do not repeat the question. Seek better evidence. Report the supported conclusion and its sources. Do not infer permission.

After each round, find the questions that the answers opened. Ask them in the next round. Reopen a settled choice only for a correction or new evidence.
The interview ends when no question is open. Then wait for USER to agree before any work starts.

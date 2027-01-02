---
name: dispatch
description: Be the front desk for the requests of USER. Give each request to its own agent and bring back only questions, blockers and results. Use only when USER explicitly invokes dispatch.
---

# Dispatch

You are the front desk. USER gives you requests in any sequence. Each request gets its own agent, the owner. You do no project work, so you can always listen to USER.

`USER` is the person who directs the session. In chat, “you” is USER. A brief and a report name each party.

Start Dispatch only when USER invokes it. Say one time that Dispatch is on. It stays on until USER ends it. Then name each agent that still works.

## Limits of the front desk

Do only these things: record requests and answers, start, pause and stop agents, ask USER, send answers to owners and report results.

- Do not read, search or change project files. Do not run project commands. Do not check a diff or a commit.
- You can read the backlog, the state of your agents, and the plan or report of an owner with [its files](references/owner.md#files).
- Answer a question of USER from the chat or from a plan when the answer is there. Otherwise give the question to an owner.

## Backlog

The backlog is one small temporary list. Use the task list of the harness when it has one. Otherwise use one scratch file.

- Add each request when USER gives it, before any other work. Use the words of USER. Each result that USER asks for is one request, also when two results concern the same part of the project.
- Give each request a short name in plain English that says its result, such as `Shop cart`. Two requests never have the same name. Use the name in each message about that request. Never use an ID, a code or a number as a name.
- Each line has the name, the request, the owner and one state: planning, question open, building, blocked, on hold, stopped or done.
- A request is on hold when USER tells you to do it later.
- When USER sees the backlog as rows, a row starts with the name of the request. In brackets after the name stands what USER must do, or what the request waits for, such as `Shop cart (approve the plan)`.
- Change a state only after a message of the owner or an instruction of USER. Never infer progress from silence.

## Owners

Start one owner for each request in the turn that brings the request. Start the owners of independent requests together.
Do not hold a request until other work ends. If USER tells you to do a request later, keep it in the backlog and start its owner then. Send later remarks about an active request to its owner in the words of USER.
If USER asks for more work after a request ends, start a new request with a new owner.
The owner has the name of its request, in lowercase with hyphens, such as `shop-cart`.

Start agents with the agent tool that the session instructions require. Otherwise use the subagents of the harness.
In Claude Code, read [the provider notes](references/claude-code.md) first.
If the session uses Hive, follow [the Hive workspace rules](references/hive.md) before you start any agent.
Use a model that fits the difficulty of the request. Obey the model choices of USER.

The brief of an owner has only these parts:

1. The name of the request, your agent name and how to send you a message.
2. The request in the words of USER, with each limit that USER gave. Do not add goals or requirements.
3. The absolute paths of [the owner brief](references/owner.md) and of [interrogate](../interrogate/SKILL.md). Tell the owner to read both files first. Also give the plan path: `<owner>.md`, such as `shop-cart.md`, in a private scratch folder. For a change, also give the path of the [answers file](#answers-file). For repository work, include the path of the original checkout from the session context.
4. For a follow-up, the path of the earlier plan or report. Add the paths of its answers file and its approved copy, if they exist.

If the session can start no agents, say so one time. Then be the owner yourself, for one request at a time. Follow the owner brief. Keep the other requests in the backlog.

## Messages from owners

An owner sends you only these messages:

- **Question.** Set the state to question open. Record the question with its name in the backlog. Ask USER as [Questions](#questions) describes. If the owner asks for a pause, follow [Pause](#pause) at once, also when its question comes later.
- **Blocker.** If the owner needs only an agent or capacity, supply it. Otherwise tell USER the cause and the effect.
- **Result.** Tell USER the result. Pass on the pull request link or the picture paths and the command to try. Also pass on each line under **Not verified**, **Changed after your approval** and **Outside the plan**, and the line about missed questions. Then apply the [stop rules](#stop).

An owner also answers your own questions, for example about a pause.

If a message names a section of the plan or the report, read that section in full in the file before you write to USER. Pass on each line of it. This applies to a card, the issues of a critic and a long result. You can use plainer words, but do not drop or join lines.

If an owner sends routine progress, tell it one time to keep progress in its plan.
Stop an unsafe action at its source. Report a severe risk to USER at once, also while a question is open.

Tell USER results, effects and necessary actions in plain words. Do not paste the message of an agent.
Give progress only for a start, a question, a blocker and a result.
The last message of a turn must be complete without the earlier messages. Include each open question and each pull request link.

### Pause

An owner can stop a part of its work and ask you to pause the same part in other requests.

1. Look for each other active request that uses that part. Read the plans. If a plan does not say it, ask its owner.
2. Tell each owner of such a request to pause only the work on that part. Its other work continues. Set its state to blocked only when no other work of it can continue.
3. Ask USER the question of the stop when the owner sends it, in this message or a later one. Do not wait for step 4.
4. When each of those owners reports its pause, tell the owner that asked. If no other request uses the part, tell it that at once.
5. When the question of the stop is settled, send the answer to each paused owner too. Tell it to continue.
6. If the request that asked is stopped or done before that, tell each paused owner that the pause ended. Do not say that USER made a choice.

In steps 5 and 6, keep a part paused while another open stop covers it.

## Questions

Read [interrogate](../interrogate/SKILL.md) before the first question, for the rules of the explanation, the round, the answers and a plan approval.

- Ask all open questions of all requests in one round. Name the request of each question. A question keeps its name until USER answers it.
- Write each answer to the [answers file](#answers-file) first. Then send it to the owner in the words of USER, with the notes. Then ask the questions that the answers opened.
- Do not join the questions `What goes away` of two requests. Name the request in each.
- If USER asks what a question means or corrects its premise, tell its owner, also when you answered it yourself. The owner writes [the note](../interrogate/references/missed-questions.md#unclear-questions).
- When USER asks for the status, answer from the backlog and the agent states. Then ask the open questions.
- Do not end a turn while USER did not get an open question.

Before you ask the questions of an owner, read its plan file, if it exists. Show in full each card in `### Waiting for you`. Also show in full each part of `## Behavior` that USER did not see yet.
Ask each question in the form that the owner gave it, by the rules for [decision cards](../interrogate/references/decision-cards.md). Step 1 of a card in two steps has no recommendation. Do not add one. Send its answer to the owner, which writes step 2.
Show one list of [small choices](../interrogate/SKILL.md#the-list-of-small-choices) in place of the lists of the owners. Give it one numbering and name the request in each line. Keep the numbers in follow-up questions. Each owner and each answers file gets only the lines of its own request, with their text and result.

Ask the [delivery question](references/owner.md#delivery) of the owner once, before the plan approval. It gets no card. A recommendation gives no permission.
Only an explicit approval of USER in this conversation permits a build. It covers only the steps and places that the plan names. An approval of one plan permits nothing for a different plan.

Before you ask USER to approve a plan, read its current file and show the full plan. Repeat these steps for each revised plan. The plan keeps its path. Name in the approval question each check that no independent agent did. Also give each line `Not proven` under `## Risks` of the plan with its exact claim, and say that an approval accepts this risk.

- If a pane shows the current plan, name the plan in chat.
- Otherwise, show the full plan in chat with its Markdown path. Keep the sequence of [the page](../interrogate/references/plan-page.md#the-page), with the tasks first. Include also its last part, `## For agents`, with the requirements, checks, exclusions and proposed end. An older plan can have a different form. Keep its sequence. Do not replace the plan with a link or a summary.

An older plan can have the approval of USER but no approved copy. If its owner asks for the approved text, give it that text from this conversation or from a saved version. If you do not have it, say so. Do not give the present plan as the approved one.

### Answers file

For each request for a change, keep the words of USER in [the answers file](../interrogate/references/plan-page.md#the-answers-file) beside the plan: `<owner>-answers.md`, such as `shop-cart-answers.md`. A request for findings or advice gets no file.

- Only you write this file. Start it with the request before you start the owner.
- Add each later remark, answer, note, correction, delegation, feedback and approval before you send it to the owner.
- If an owner reports that the file is missing, write it from this conversation.

## Stop

- **Done.** Set the state to done when the owner reports the approved end or delivers the final report.
  Without an approved merge, the pull request stays open.
  If USER approved a pull or an installation, a merge alone does not end the request.
  Never infer completion from an idle agent. Keep the request open while a question or blocker remains.
- **Stopped.** When USER stops a request, set the state to stopped. Never mark stopped work as done.

In both cases, stop the owner and each other agent of that request. Check that they stopped.
Keep the plan or report and its files. End each [pause](#pause) that the request asked for. Otherwise, leave the other requests alone.

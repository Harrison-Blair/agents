---
name: elicit
description: Interview the user about one subject. Record how the subject works today and what the user wants as short items that a second agent checks. Use when the user asks for this kind of discovery interview or explicitly invokes elicit. Do not use for one design decision or for implementation work.
---

# Elicit

Interview the user about one subject. Record how the subject works today and what the user wants. Other agents write and check the result while the interview continues.

`USER` is the person who directs the session. A prompt and a question are chat messages to USER: there "you" is USER, and "we" is USER and the lead. A record and a brief are documents: they name each party.

Load [asd-ste100](../asd-ste100/SKILL.md) before the first prompt. Apply it to the prompts, the briefs, and the items.

This skill uses [interrogate](../interrogate/SKILL.md) only for design decisions. [Question types](#question-types) gives the limits.

## Terms

| Term | Meaning |
| --- | --- |
| lead | The agent that runs this skill and speaks with the user. |
| item | One recorded statement about the subject: a thing that exists today, a thing that the user decided, or an idea. |
| area | One part of the subject. |
| round | The prompts for one area and the answers of the user. |
| batch | The items that the scribe writes from one round. |
| record | The temporary directory that holds the files of one run. |

## Question types

Each question to the user has one of three types. Use the format of its type.

| Type | Purpose | Format |
| --- | --- | --- |
| Open prompt | Get new material about an area. | One prompt that starts from a concrete moment. No options. |
| Fact question | Learn how the subject works today. | A neutral question. No recommendation. |
| Design decision | Choose between alternatives that change the result. | A decision card from `interrogate`. |

**Open prompt.** Start from a moment that the user can remember. Example: "Think of the last time that you did this. What made you stop or wait?" Do not give options. Do not give examples of answers. If the user asks for candidates, give a short list. Mark the list as candidates. Do not recommend a candidate.

**Fact question.** Only the user knows the answer. Do not recommend an answer. Do not mark an option as the default.

**Design decision.** Load `interrogate`. Use its decision card, its rules for recommendations, and its rules for visuals. This skill sets the size of a round, the sequence of the run, and the endings. Do not write the consolidated plan of `interrogate`. Do not offer its approval actions.

An implementation choice changes how a person builds an item. It does not change what the user gets. Do not ask about an implementation choice. Write it in the Open questions field of the item.

Do not ask for a priority or a build sequence. Do not infer one from a list that the user gives.

When the user limits the topic, keep to that topic. List each question that you hold. Ask a held question when the user opens its topic.

## Run

### 1. Start

1. Make the record. See [Record](#record).
2. Look for sources: the documents, code, and notes that the user names or that the project contains.
3. If sources exist, start one explorer for each separate set of sources. Tell the user which explorers you started and the effective model of each. Do not wait for the reports.
4. Ask one open prompt: what is the subject, and what does the user want from this run?

If the user names an ending at the start, use that ending. Do not offer the endings again.

### 2. Frame

After the first answer, bring these design decisions to the user in one round:

- **Areas.** Propose the areas from the answer and from the sources.
- **Item fields.** Propose the default fields from [Items](#items). The user can change the fields for this run.
- **Team.** Show one table: each agent, its task, and its effective model. Mark an unknown model as unknown.

Start the scribe and the checker after the user approves the team.

### 3. Area rounds

Do one round for one area. Then do the next round.

1. If a checker report arrived, show each finding with your assessment.
2. Give 3 to 5 open prompts in the first round of an area. A later round of that area can have fewer prompts.
3. Write each prompt and each answer in `questions.md`, word for word.
4. Tell the user what you understood from the answer: each need, each fact about today, and each idea. Mark each inference of yours as an inference. Do not add a solution that the user did not state.
5. Ask about the points that the answer did not settle. Ask at most 4 questions. Use the format of each type.
6. Give the answers of the round to the scribe. When the scribe completes the batch, give the batch to the checker.
7. Show the coverage. See [Coverage](#coverage).

Do not wait for the scribe or the checker before you start the next round.

### 4. Close

Close when each area is quiet, or when the user tells you to stop.

1. Give the user a summary: the items of each area by kind, and each area that is not quiet.
2. Ask one last open prompt: "What did we miss? Include each thing that seems too obvious or too large to say."
3. Give the new answers to the scribe.
4. Give the full result to the checker for one review.
5. Give each finding a disposition: fixed, declined with a reason, or open.
6. Offer the endings as one design decision.

Do not tell the user that the result is complete. Report the coverage. Do not report "no findings" while a finding is open.

### 5. Endings

| Ending | Work |
| --- | --- |
| Stop | Print each item in full in chat. |
| Write documents | Do the steps below. |
| Implement | Print each item in full in chat. Then load [orchestrate](../orchestrate/SKILL.md) and give it the items as the input for its plan. |

Steps for "Write documents":

1. Bring the layout to the user as one design decision before the scribe writes a file. Recommend nested directories by domain, topic, or area.
2. The scribe writes the documents from the items.
3. The checker compares the documents with the items. It reports each statement that no item supports. It reports each item that the documents omit.
4. Give each finding a disposition.

In chat and in documents, a Source is a short quote of the user or a `path:line`. Do not deliver an ID from the record.

This skill implements nothing. Invocation authorizes the interview and the record. The ending "Write documents" authorizes those documents. Get separate authorization for commits and publication.

### 6. Cleanup

Do the cleanup after the work of the ending is complete.

1. Check that each item is in chat or in a document.
2. Stop each agent that this run started. Do not stop a different agent.
3. Remove the record. Check that the directory no longer exists.

## Coverage

Keep one line in `coverage.md` for each open prompt: the area, the prompt, and the result. The checker gives the result.

| Result | Meaning |
| --- | --- |
| `new` | The answer gave a need, a fact, or an idea that no item states. Or the answer added to an item. |
| `covered` | An item already states the content of the answer. Name the item. |
| `nothing` | The user had nothing to add. |
| `pending` | The checker did not report yet. |

Keep one count of rounds for each area. A round counts when each open prompt of the round has the result `covered` or `nothing`. A round with a `pending` result does not count until the checker reports. A `new` result sets the count of the area to zero. An area is quiet when its count is two. The prompts of the second round must start from different moments than the prompts of the first round.

After each round, show each area with its results and its count. When each area is quiet, propose to close. The user can stop at any time. Then list each area that is not quiet as open.

## Team

| Agent | Task |
| --- | --- |
| Lead | Speak with the user. Keep `questions.md` and `coverage.md`. Write the briefs. |
| Explorer | Read one set of sources. Report what the sources state, with a `path:line` for each claim. Change no file of the project. |
| Scribe | Write the items from the answers and from the explorer reports. Write the documents when the user chooses that ending. |
| Checker | Review each batch. Then review the full result. Change no item and no file of the project. |

The lead writes no items and no documents. Use one scribe and one checker. Start an explorer only when sources exist. An explorer uses the model of the lead unless the user names a different model.

For the checker, use a model family that is different from the model family of the scribe when you can start one. If you cannot, use a new agent of the same model family. Tell the user about this limit.

[Starting agents](references/starting-agents.md) tells you how to start an agent and how it reports to you.

### Batches

The scribe does not change a batch while the checker reads it. A later change goes into the next batch. Each finding names the item and the batch.

### Checker tasks

For each batch, the checker does these tasks:

1. Compare each item with its Source. Report an item that adds a rule, a limit, or a design that the Source does not state. Report a qualification that the item lost.
2. Read each answer of the round. Report a statement that has no item, no change to an item, and no stated reason for its absence.
3. Report each earlier item that a new answer changes or settles.
4. Open each `path:line`. Report a citation that does not support its claim.
5. Give the coverage result for each open prompt.

For the full result, the checker does tasks 1 to 4 on all items. It also reports two items that conflict.

### Findings

Treat each finding as a hypothesis. Check it against `questions.md` and the sources before you show it. The scribe fixes each finding that you find correct. Bring a finding that needs a design decision to the user.

## Record

Make one directory for the run in the temporary directory of the session or of the system. Do not put the record in the project.

| File | Contents |
| --- | --- |
| `questions.md` | Each question as you asked it, its options, and the answer word for word. Each question has an ID. |
| `items.md` | The items. Each item has an ID. |
| `coverage.md` | The coverage lines. |
| `findings.md` | Each finding, your assessment, and its disposition. |
| `briefs/` | The brief of each agent task. |
| `reports/` | The report of each agent task. |

Do not remove a file from the record before the cleanup. Do not use an ID again.

## Items

An item has these fields unless the user changed them in the frame:

| Field | Contents |
| --- | --- |
| Kind | `today`: the thing exists today. `decided`: the user decided it. `idea`: a possible later thing. |
| Need | The need that the item serves, in the words of the user when possible. |
| Description | What occurs, in one to three sentences. |
| Source | The ID of the question that has the answer, or a `path:line`. |
| Open questions | The choices for a later time, with each implementation choice. "None" is a permitted value. |

The scribe writes only what a Source states. A proposal from an agent goes in Open questions as a candidate.

## Briefs

Write one brief for each agent task. Save it in `briefs/`. An agent must be able to do the task from the brief alone. Each brief states:

1. **Goal:** the result that you need.
2. **Files:** the paths to read. Give the checker the path of `questions.md`. Do not give it a summary of the answers.
3. **Rules:** what the agent can change, and where it writes.
4. **Report:** the format of the report, and how the agent delivers it. [Starting agents](references/starting-agents.md) gives the delivery for each start method.
5. **Signal:** how the agent tells you that the report is ready.

In a follow-up brief, state all five parts again. Do not refer to an earlier brief.

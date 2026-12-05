# Planning agents

Use this file when a fact needs more than about 2 minutes of work, and when the frontier is empty. Agents find the facts, so that you can talk with the user about the goal and the decisions.

Planning has this sequence:

1. Explorers and experimenters get the facts that cards need.
2. The frontier is empty. The sweep answers its six questions.
3. You write the draft plan, as [feature spec](feature-spec.md) describes.
4. The gap finder tries to break the draft plan.
5. The last round shows the lists "Cases" and "Out of scope", and each new decision.
6. You write the plan and ask for approval.

Give each agent a model by the difficulty of its task, as the model rule of [orchestrate](../../orchestrate/SKILL.md#models) describes.

## Explorers and experimenters

Decide whether each unknown needs research, a conversation, or a concrete artifact.

When a fact needs more than about 2 minutes of work, start an explorer or an experimenter. An explorer reads code, logs, documents, and sources. An experimenter runs a quick experiment in a scratch place. Start it with no question to the user. Name each start in one line in the chat. Continue the conversation while it works.

Give each explorer and experimenter a brief with these parts:

- The question, and the decision or card that needs the answer.
- The paths, the sources, and the facts that you know.
- The rule that each answer names its source. A source is a file and line, a log, a command and its output, or the title, year, and link of an outside source.
- The scratch place for an experiment. The agent changes no project file, and it removes its scratch files before it reports.
- The return: the answer, its sources, and a list "Not verified".

When a quick experiment can answer a factual question, use existing authorization to run it. Keep scratch work isolated. Explain what you tested, what you found, and how the result affects the recommendation.

When words cannot settle a choice, propose a rough artifact that the user can inspect. Examples include a flow, a layout, an outline, and a prototype.

Keep research, experiments, delegation, and artifacts within the authorization of the active task. Ask for more authorization only when needed. Remove temporary resources after you record and check their results.

## Sweep

Before you write the draft plan, the sweep answers six questions from the code, the logs, and the project files:

1. Where does the result run? Examples are harnesses, operating systems, machines, and web apps.
2. In which states does it run? Examples are a restart, a second session, an empty list, and no network.
3. Which forms can each input take? Examples are spaces at the start of a line, a long value, and an empty value. For each rule that accepts or refuses an input by its form, name two forms. One form is at the limit that the rule accepts. One near form is a form that the rule refuses.
4. Who else uses the changed thing? Examples are callers, other skills, tests, and documents.
5. What exists already? Examples are a script, a scheduled job, and a setting that does part of the work.
6. What does the result look like? Get the output, a sketch, or a capture for the section "Result" of the plan.

Each answer names its source. An answer with no source is not evidence. The report of the sweep ends with the [case table](#case-table).

An explorer does the sweep. For a [small change](#small-change), do the sweep yourself.

## Gap finder

After the draft plan, start one gap finder. It is a new agent that did not write the plan. It can run tests.

Give it:

- The draft plan, the request of the user, and each decision of the user.
- The paths of the code, the logs, and the earlier plans that it needs.
- A scratch place for its tests. It changes no project file and no plan file.

It looks for these kinds of gap:

1. A request or a decision of the user that no requirement carries, or that a requirement contradicts.
2. A rule of today that the plan changes and does not say so.
3. A place, a state, or a form of an input that no requirement covers. Include a near form that a rule must refuse.
4. A state in which a requirement gives no result, or in which two requirements conflict.
5. A case that no check can prove, or a check that can pass while the user gets the wrong result.
6. A user of the changed files that breaks.
7. A requirement that a person who did not see the conversation can read in two ways.

Give it these rules:

- Report a gap only with a concrete, realistic situation and its evidence: a `file:line`, a quote, or the output of a test. Drop a suspicion that has no such situation.
- Do not report wording, style, or length. Do not propose a new feature.
- For each gap, propose the smallest change: a new case, a changed requirement, or a line in "Out of scope".
- Rank the gaps, the most important first.
- End the report with the [case table](#case-table).

## Case table

The sweep report and the gap report each end with a case table. Give each of the two agents this form in its brief.

| Line | Case | Source | Proposed list | Reason |
| --- | --- | --- | --- | --- |
| S1 | A place, a state, or a form of an input | A `file:line`, a log, or the output of a test | "Cases" or "Out of scope" | One line |

- The table has one line for each place, state, and form of an input that the report names with its source.
- The sweep numbers its lines S1, S2, and so on. The gap finder numbers its lines G1, G2, and so on.
- One line can contain all the places and states in which the change behaves as today. Start that line with "No difference:". Its reason says why the change makes no difference there.

## Cases and out of scope

A place, a state, or a form of an input that the sweep or the gap finder names with its source has evidence. Put each such case in one of two lists:

- **Cases:** the plan handles it. Give one line of reason.
- **Out of scope:** the plan does not handle it. Give one line of reason.

Before the last round, compare the two case tables with the two lists, line by line. Each line of a table is in one list. In each entry of the two lists, name its line or lines, for example `(S4, G2)`. You can put a line in a list other than the proposed list. Give the reason.

The last round before the plan shows the two lists. The user can move a case from one list to the other. A case that the user does not move stays in its list. A small change has no separate last round, as [Small change](#small-change) describes.

## Small change

A change is small when it has one task and you can check its result in about 2 minutes. A small change gets no gap finder, and you do the sweep yourself. Do not ask the open question about later work. A small change has no separate last round for the two lists. It has no helper report, so it has no case table and no line numbers. Its cases go in the sections "Cases" and "Out of scope" of the short plan. The user moves a case with the action "Give feedback". The plan has the short form that [feature spec](feature-spec.md#small-change) describes.

## No agents

When the harness cannot start an agent, do the work of each agent yourself. Write the two case tables yourself. Search for the gaps with the seven kinds and the rules of [Gap finder](#gap-finder). In the plan, under **Decisions**, write that no independent gap finder ran.

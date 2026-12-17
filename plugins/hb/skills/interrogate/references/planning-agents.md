# Planning agents

This file gives the briefs of the research agents and of the gap finder. Give each agent a model by the difficulty of its task, as the model rule of [dispatch](../../dispatch/SKILL.md#models) describes.

## Research

Start one to three read-only agents by the size of the request. A small request gets one. Give each agent a different part, for example the code, the past work, or outside sources.

Before the draft plan, the research answers these six questions. Divide them between the agents:

1. Where does the result run? Examples are harnesses, operating systems, machines, and web apps.
2. In which states does it run? Examples are a restart, a second session, an empty list, and no network.
3. Which forms can each input take? For each rule that accepts or refuses an input, name one form at the limit that the rule accepts. Also name one near form that the rule refuses.
4. Who else uses the changed thing? Examples are callers, other skills, tests, and documents.
5. What exists already? Examples are a script, a scheduled job, and a setting that does part of the work.
6. What does the result look like? Get the output or a capture of today for the section "Result" of the plan.

Give each agent a brief with these parts:

- The question, and the decision that needs the answer.
- The paths, the sources, and the facts that you know.
- The permission for a quick experiment in a scratch place. The agent changes no project file, and it removes its scratch files before it reports.
- The return: examples with their sources, and a list "Not verified". An example gives the input or the state, and what happens. A source is a file and line, a log, a command with its output, or the title, year, and link of an outside source.

An answer with no source is not evidence. When a later fact needs more than about 2 minutes of work, start one more agent. Explain what an experiment tested, what it found, and how that affects the recommendation.

## Gap finder

After [your own test of the draft](feature-spec.md#test-the-draft), start one gap finder. It is a new agent that did not write the plan. A [small change](feature-spec.md#small-change) has no gap finder.

Give it:

- The draft plan, the request of USER, and each decision of USER.
- The paths of the project files, the logs, and the earlier plans that it needs.
- A scratch place. It changes no project file and no plan file.

It looks for these kinds of gap:

1. A request or a decision of USER that no requirement carries, or that a requirement contradicts.
2. A rule of today that the plan changes or removes and does not say so.
3. A place, a state, or a form of an input that no example covers. Include a near form that a rule must refuse.
4. A state in which a requirement gives no result, or in which two requirements conflict.
5. An example that no check can prove, or a check that can pass while the user gets the wrong result.
6. A user of the changed files that breaks.
7. A requirement that a person who did not see the conversation can read in two ways.

Give it these rules:

- Read the project files, not only the draft. Run the risky parts of the plan in the scratch place.
- Report a gap only with a concrete, realistic situation and its evidence: a `file:line`, a quote, or the output of a test.
- Do not report wording, style, or length. Do not propose a new feature.
- For each gap, propose the smallest change: a new example, a changed requirement, or a line in "Out of scope".
- Rank the gaps by what the user would notice, the most important first.

Put each gap in the plan: in a requirement or in "Out of scope". When the answer is obvious, decide it, and report it under **Calls of the planner**. Ask USER only when a gap needs a choice of USER.

## No agents

When the harness cannot start an agent, do the research and the search for gaps yourself, with the same questions, kinds, and rules. In "Choices", write that no independent gap finder ran.

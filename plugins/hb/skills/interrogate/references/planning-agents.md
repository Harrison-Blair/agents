# Planning agents

Use the session model for the planner. For research and gap checks, choose an available model that fits the task. Honor the model choices and limits of USER. Disclose any necessary substitution. These choices need no Dispatch skill.

## Research

Check a simple fact yourself. For substantial independent questions, use up to three read-only agents when useful. Stay within permission and available capacity. Give each agent a different question. Name each start in one chat line. Continue with unrelated questions while the agents work.

Investigate what matters to the decision:

1. Where does the result run? Check the relevant harnesses, systems and machines.
2. In which states? Examples are a restart, a second session, an empty list and no network.
3. What forms can each input take? Check both sides of each limit, including a nearby input the rule must refuse.
4. Which callers, skills, tests or documents depend on the result?
5. Which scripts, jobs or settings already do some of the work?
6. What happens today? Get the output or a real capture for a visual change.

Give each agent its question, the decision it informs, known facts, sources, paths and [experiment limits](#experiments). Request concrete examples with the input or state, result and source. Request a list of unverified points. Require a source: a file and line, a log, command output or an external title, year and link.

## Experiments

The planner, researchers and gap finder must stay within current permissions. Ask for more only if necessary. Propose a rough example or prototype when words cannot settle the choice.

- Use a private scratch location. Change no project file.
- Record what the experiment tested, what happened and how it affects the recommendation.
- Remove scratch files after the record is complete. Keep pictures that the plan needs.

## Gap finder

After [the draft test](feature-spec.md#test-the-draft), use one fresh independent agent for each plan except a [small change](feature-spec.md#small-change). Give it the draft, request, decisions of USER, relevant sources and a scratch location. Apply the [experiment rules](#experiments). The agent must leave the plan unchanged.

Ask the agent to read the project files. Include tests of risky parts within permission. Look for these gaps:

1. A missing or contradicted request, decision or existing rule.
2. A relevant state or input with no example or expected result, including an input just outside a limit.
3. A conflict between requirements, a broken caller or two readings of one rule.
4. An example with no useful check or a check that passes with a wrong result.

Require a realistic failure case with a `file:line`, quote or test result. Omit unsupported suspicions, style comments and new features. Put the greatest effect on the user first. Propose the smallest correction for each gap.

Resolve each gap in the plan. Record routine calls with reasons. Ask USER about material choices. Do not remove a requirement without permission.

## No agents

If agents are unavailable, do the research and gap checks directly under the same rules. Report each missing independent check in chat and in Choices. Omit unavailable build actions. Never claim independence. Never waive a required check.

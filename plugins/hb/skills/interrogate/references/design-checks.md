# Design checks

These checks are for a change that is not small. For advice, only the blind designs and the safety test apply, and only for a choice that is costly to undo. A small change skips this file.

For each helper agent:

- Give it the absolute paths of the files that it needs. Tell it what it must report.
- It changes no project file and does not ask USER.
- It reports findings and reasons. It never votes on a design choice. Do not use the number of agents as an argument.

## Assumption check

Do this check after the first draft of the page and before the first round. Start two agents, one Claude and one OpenAI. They do not see the work of each other. Give both the request and the sketch in the words of USER, the page and the project. Each agent answers all four questions:

1. What does the plan assume?
2. What existing behavior changes or disappears?
3. Why would the plan fail at the handoff to a builder?
4. Where could two builders build different things from it?

One of the two also attacks the sketch of USER. Use the agent of your own model family, because the critic has the other family. It reports each issue with a concrete failure, the harm, the reason and a possible fix. If it finds none, it says so. Give USER these issues in the first round, ranked by harm.

Then clean the two lists yourself:

- Join two rows only when one answer settles both. Name each joined row. For example, “Do drafts count as recipes?” and “Does a copy count as a new recipe?” stay two rows. Both concern the number of recipes, but they need two answers.
- Settle a row from the project when you can, and keep the row with its source.
- Ask USER about each other row that [is a choice of USER](../SKILL.md#choose-what-to-ask).
- Put every row under `## Assumptions` of the page. Exception: a fact that nobody can check before the build and that can change the plan goes under `## Risks` as `Not proven`, by the rules of [the page](plan-page.md#the-page). Never drop a row in silence.

## Blind designs

Do this before each full card. Start two new agents, one Claude and one OpenAI. One pair can make the designs for all costly choices that are open at that time.

- Give them the goal and the limits of USER, the choice and the project. Do not give them the sketch, the page or the work of each other.
- Each agent makes one design for the choice and lists what it assumes.
- Put on the card only where the designs differ and what both assume. If they do not differ, say that only with the recommendation. In step 1, it would give the advice away.

## Safety test

Do this when a costly choice rests on a claim about safety or the order of data, such as “no change can get lost”. Test the claim before the card.

1. List each kind of operation that can touch the same data: create, change, move and remove.
2. Choose the pair of operations whose wrong order does the most harm. Often that is a removal that ends while a save of the same thing still runs. Many overlapping saves do not test that pair.
3. Write the bad sequence of events for that pair. Example: one browser tab removes an item while a slower save of that item from a second tab still runs.
4. In a scratch copy, build the design of the option that rests on the claim, as far as the test needs it. Do not test the present design in its place.
5. Run the sequence. The proof must show that the events did overlap, and the data after it, such as the stored cart. A run without both is no pass.
6. Put the result in the card under `Tested`, also when the claim is wrong. Name there each other pair that you did not test.

If you cannot run the test, say `Not tested` in the card and under `## Risks`.

## Critic

Do this one time, when the page is complete and no question is open. A later change of the page needs no second critic. Start one new agent. Its model family is not that of the owner. Give it the page, the grid and the project. It attacks the finished plan and does these checks:

- It looks for work that no task covers.
- It checks that parallel tasks share no file and do not need each other.
- If the plan has [a grid](plan-page.md#the-grid), it first makes both lists of the grid from the project alone. Then it compares them with yours and checks the evidence of each cell with `same`.

It reports only an issue with a concrete failure: the input or state, the wrong result and why it occurs in real use. It gives the harm and a possible fix. If it finds none, it says so.

Put each issue under `## Risks` of the page, ranked by harm, with what you did about it. Correct the plan when no choice of USER is necessary. Otherwise ask USER in a new round.

## Answer check

Do this after the critic, as the last check before the approval. It needs [the answers file](plan-page.md#the-answers-file). If the file does not exist, ask the agent that talks to USER to write it from the conversation. Send no approval request before that.

Start one new agent, not the critic. Give it the page, the answers file and the project. A later correction in the answers file replaces the older answer that it corrects. The file keeps both. The checker compares the page with each answer that is still valid, including each exception and note. It reports only these findings:

- A conflict between the page and a valid answer.
- A valid answer that the page does not have.
- A choice of technology, structure, stored data or tool with no source. A source is an answer of USER, a delegation of USER or present use in the project.

Correct each conflict and each missing answer. Ask USER about each choice with no source.
If you change the page after this check, also after feedback, the page needs the check again. First collect all changes of the page. Then let the same checker do the full check once. Results and log lines under `## For agents` need no new check.

## Missing agents

Apply these rules only to a check that the request needs. If you cannot start an agent in Dispatch, first ask the front desk to start it.

- **One model family.** Use two agents of that family for the assumption check and for the blind designs. Use a new agent of that family as the critic. Say so under `## Risks` of the page.
- **No agents.** Ask the four assumption questions yourself. Attack the sketch and the finished plan yourself. Run the safety test yourself. You cannot do the blind designs or the answer check yourself.

Without agents, write `Not done:` under `## Risks` of the page and in the approval question. Name the blind designs, if the plan has a full card, and each check that no new agent did. For advice, say it in chat.
Never call your own check blind, fresh or independent.

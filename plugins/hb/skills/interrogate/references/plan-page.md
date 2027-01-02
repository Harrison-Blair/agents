# Plan page

One page shows USER the whole plan. The owner writes it. It starts as a draft before the first round, grows with each answer and stays current during the build.
Use the plan path that you got. Otherwise use a private scratch folder. The other files stand beside it: `<plan>-grid.md`, `<plan>-answers.md` and `<plan>-approved.md`. `<plan>` is the file name of the page without `.md`.

A plan that USER approved in an older form, with `## You will see`, keeps that form. In each rule, `## You will see` with its “Stays the same” then counts as `## Behavior`. Its `## Checks` takes the results of the checks.

## The page

Use these headings in this sequence. Keep each part short. The title says what changes: `# Plan: <title>`. No text stands between the title and the first heading.
In a small change, omit a heading that has no content. In each other change, write `None` below it. Always keep `## Changed after your approval`.

### `## Tasks`

Write one row for each substantial result, and only rows. A row has this exact form, because a harness can read it:

```markdown
- [ ] Cart survives a sign-out :: shop-cart-builder (Opus 5.6, claude)
  - [ ] Review :: shop-cart-reviewer (GPT-6.3 Astra, pi)
```

- The form is `- [ ] <result> :: <agent> (<model>, <harness>)`. Write the model name without its provider. Use `[~]` for work in progress and `[x]` for done work.
- Write each result in a few words that no other task has. The graph and the other lines name the task by its result.
- [Divide the work](../../dispatch/references/owner.md#divide-the-work) into tasks when the answers settle it. Before the plan has tasks, `## Decided and open` stands in this place. It has one line for each decided choice and one for each open choice.

### `## The system`

Start with the goal and the limits of USER in one or two sentences. Then draw the parts and their connections with [mermaid](../../mermaid/SKILL.md). Give each part one clear job. Do not add a layer for a change that may never come. State the technology that the project already uses.

### `## Decisions`

Write one entry for each choice that USER made or gave to an agent. Name the choice and each rejected option with its reason. For a choice that is costly to undo, also say how hard it is to leave and when to open it again. For a delegation, name the kind of choice and its end. Example:

> - **Cart store:** browser, then server after sign-in. Rejected: server only, because it needs an account. Hard to leave: the cart table has the data of buyers. Open again when: two buyers share one cart.

Also give the approved end with each step of the [delivery](../../dispatch/references/owner.md#delivery), and what is out of scope.
`### Waiting for you` is the last part of this section. It has each card, each question and the list of small choices, while they wait for an answer.

### `## Behavior`

Cover each behavior that USER can meet. Write it in plain words, from the view of USER: “If I <action> while <state>, then <result>.” If the change is not visible, say so in one line.

- **Scenes:** the main changes, numbered, at most five, each with today and after. Take first what closes, moves, disappears or changes by default. Sketch each main new screen. Give each risky rule an example with real values. Use a [preview](../SKILL.md#explain-in-chat) only for a risk that a picture cannot show.
- **Other results that change:** one line for each.
- **Stays the same:** one to five lines, “If I <action> while <state>, then still <result>.” Write more only when other visible `keeps` results of the grid need them. Join equal results in one line. Name the control and what USER gets. “Works as today” is no result. The same checks apply to these lines as to the scenes.
- For an obvious behavior, name what settles it: the request, an earlier answer or the present product. USER can overrule it. An open behavior is a question under `### Waiting for you`.
- With a grid, add one line for its coverage and link the grid. Give the number of controls and places, the results that change, the questions and what nobody checked.

A small change has one example of the result, no lists.

### `## What goes away`

Name each thing that moves, disappears or changes by default, and what USER can lose.

### `## Risks`

Give the [risk map](decision-cards.md#the-risk-map) of the plan. Then give each issue from the attack on the sketch and from the critic, ranked by harm. Give its concrete failure, the possible fix and what you did about it. Name each claim without a test and each check that was not done. In a small change, one risk bar and each line `Not proven` are enough.

### `## Assumptions`

Write a numbered list. Give each assumption, its effect, its source and its state: open or settled. For a choice that an agent made for USER, also give the other way. Name joined rows. Say that the list can be incomplete and that USER can overrule each line.
Before the approval question, each row is settled by USER, by a delegation, by a file, a log or a test, or because it changes nothing:

- A file, a log or a test settles only a fact. A row that is [a choice of USER](../SKILL.md#choose-what-to-ask) gets its question, in the form that [the table](../SKILL.md#explain-in-chat) gives.
- If a fact can be checked before the build, check it.
- If nobody can check a fact before the build, but the plan is the same with each realistic value, keep its row, call the fact unknown and give the reason. The row counts as settled. Ask no question about it. It is no risk and does not come into the approval question. Look at it again after each round. This never applies to a choice of USER.
- Each other fact that nobody can check before the build is no row. Write it under `## Risks` as `Not proven: <exact claim>`, with what was tried. A trial of a part of the claim does not remove this line.

### `## Changed after your approval`

Write `None` until the build changes something. Then write one numbered line for each change. The line itself says who decided it. For USER, it names the answer with its date. For an agent, it names the delegation that permits the change. A line never replaces a question to USER.
`### Outside the plan` is the last part of this section. It has the findings that the plan does not cover.

### `## For agents`

- `### Work graph`: only a [flowchart](../../mermaid/SKILL.md), also for one task. Draw one box for each task, one for the review and one for the delivery, with an arrow for each need. Keep all tasks in one graph, also when a chain has more than five boxes. Name the end that USER chose in the last box, for example `PR, merge, install`. Before that answer, write `Delivery`.
- `### Files and order`: `<result> changes <files>. Needs: <results of other tasks or none>` for each task that changes files. If two or more such tasks must all run in sequence, add one line with the reason. If agents work at the same time, write one line for each step: its agents, its start and what it waits for.
- `### Requirements`: each behavior with an example and a check that fails when the behavior is wrong.
- `### Checks`: the commands of the project and the last result of each check. Mark the few checks that must run with `must run`. Name the step that waits for each of them. Without a name, the first delivery step waits.
- `### Log`: one line for each step of the progress.

## The grid

A small change needs no grid. Each other change needs one if it adds, moves or removes a place, a state, a mode, a control or a default. Make it before the first draft of `## Behavior`, in `<plan>-grid.md`.

1. From the code, list each existing control and automatic event that can touch the thing that changes: buttons, keys, commands, tool calls, hooks, dialogs, a resize, a restart. Give the file and line.
2. List each place or state in which USER can have that thing, before and after the change, also ones that the request does not name.
3. Cross the two lists. Say in every cell what the control does there after the change.
   - `same`: the change cannot give a different result. Give the code or the requirement that keeps it.
   - `keeps`: the change makes a second result possible, and the plan keeps the result of today. Example: the change adds a second place, so a control that removed a thing could now move it there.
   - `changes`: give today and after.
   - `unknown`: the plan does not settle the cell.
4. Each `unknown` result that USER can see becomes a question with the choices “keep” and “change”. Exception: a [loss](../SKILL.md#what-goes-away) follows the rules for losses. Settle the others from the project, unless they are [a choice of USER](../SKILL.md#choose-what-to-ask). Show each visible `keeps` result in a scene or under “Stays the same”.

## The answers file

`<plan>-answers.md` has the words of USER for the whole request. Each change has this file, also a small one. Only the agent that talks to USER writes it. In Dispatch, that is the front desk. All other agents only read it.

- Start with the request and the sketch. Add each reply before other agents act on it, also corrections, delegations and feedback.
- For each answer, give the name of the question, the options that USER saw and the selection. Then quote each note and exception in full. Do not summarize or correct the words.
- For the list of small choices, give each line with its pick, its other way and its result. “Accept all” alone says nothing later. For `What goes away`, give each line with its result: drop, keep or open.
- Never change an older entry. A correction is a new entry below it.

```markdown
## Cart store, step 2 (4 March)
Options: 1 Mix, 2 Browser, 3 Server. USER chose 1.
USER wrote: "but never ask for an account before checkout"
```

## The approved copy

Each build has an approved copy, also a small one. Directly after USER approves, the owner copies the page to `<plan>-approved.md`. The owner does this before any other edit of the page and before the first change. Nobody edits the copy.
After that, the owner edits only the task marks, `## Changed after your approval` and `## For agents`. The owner can also add and remove questions under `### Waiting for you`. If an answer of USER changes another part, edit that part too, and add its line under `## Changed after your approval`.

## After feedback

The page keeps its path during the whole request. The skill `sidecar:pane` asks for a new file for each new round of a document. This page is the one exception.

1. The agent that talks to USER adds the feedback to the answers file.
2. The owner changes the same page. An older approval does not cover the new text.
3. If the change is not small, do the [answer check](design-checks.md#answer-check) again.
4. Show the new page and ask for a new approval. With a pane, open the same path again, so that the page is unread again. Name no version before it. Without a pane, show the full page in chat with its path.

## After a changed answer

Do this check when a new answer changes a choice that is costly to undo, during the interview and during the build.

1. Read the answers file and the page from the start.
2. List each older promise that the change touches, also from before that choice.
3. List each later decision that depends on the choice.
4. Show USER both lists with the effect of the change. Ask again only about the promises and decisions that no longer fit. Keep each other answer.

Example: USER said “no account before checkout”. Then USER chose the mix for the cart store, a link to share a cart, and blue buttons. Now USER wants the cart only on the server. The older promise about the account and the later link both need a look. The blue buttons stay.

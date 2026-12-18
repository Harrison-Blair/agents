# Coordination

Use these rules in Interrogate and Dispatch for one goal in the current project. Only the planner talks to USER. [Dispatch](../../dispatch/SKILL.md) gives the rules for delegated work, schedules and publication.

## Outline

Keep one plan when the results need one approval. Use separate plans for parts that USER can approve separately, even when one needs a result from another.

For several plans, show a short outline first. Name each result, the major risks and the dependencies. Expand a part when a decision needs detail or USER asks. An outline authorizes no work.

Give each plan a stable ID and a private Markdown path. Use the ID in messages and dependencies, even if the title changes. Keep the requirements, decisions of USER, approval with its limits and task rows in that plan. Give each row one writer at a time.

## Overview

For one plan, use the plan alone. For several, keep the outline in one private Markdown overview. Only the planner writes it. Link each ID to its plan at the same path throughout the work. Mark a future plan as an outline until its file exists.

Keep the following facts current:

- Each plan: result, owner, actual state, next step and any wait with its cause.
- Across plans: dependencies, risks, decisions for USER, available and assigned capacity, and conflicts over files or other resources.

The planner controls shared capacity and conflicting edits. One owner assigns work within each plan: its coordinator or the planner when the planner runs that plan.

On each change, update the same records from actual work and private reports. Owners report results and versions, changes, failures, stops, free capacity and task completion privately to the planner. Do not start a background service.

For status, check the task rows, active work and results with each owner. Correct the records before the briefing. Mark missing evidence as unknown. Never infer progress or completion from silence.

Use the existing overview or single plan for the briefing. Show that document in the pane when available. Otherwise give its path and a short chat briefing: progress, waits, next steps and decisions for USER.

## Dependencies

Record the producer, the exact result, the check it needs and the task that needs it. Record the checked version and evidence when available. Approval alone proves no result. Record which version the dependent task uses.

If that version changes, mark the affected work for a new check against the replacement before anyone relies on it. If a prerequisite fails or stops, keep the wait and its cause. Leave unrelated work alone.

## Decisions

Answer settled questions from the named plan. Otherwise immediately record the plan, open decision, consequences, affected work and when to ask. Raise each decision with USER once:

- Stop an unsafe action at its source. Report severe risk at the first permitted turn, even during another decision. Examples are lost work and publication without permission.
- Only a nonurgent decision from another plan can wait during an active decision. Ask at the next pause, before a new topic.
- Otherwise ask at once.

Keep unrelated work in progress. Write the answer in the plan before dependent work continues. Update the overview if one exists. Tell the affected owners.

## Example

Outline: A Questions separates independent choices. B Plans defines the task rows. C Sidecar shows them. Risk: a different row format can hide an open task. C needs the format from B.

```markdown
| Plan | Owner and state | Next step or wait |
| --- | --- | --- |
| [A Questions](a.md) | Planner, draft | USER: group easy choices or ask each alone? Separate questions take more rounds. |
| [B Plans](b.md) | Coordinator B, in review | B/T1: check the row format and close task review. |
| [C Sidecar](c.md) | Coordinator C, approved | C/T2 waits for B/T1. Other tasks can run. |
```

Update in place: B reports that the row tests and review passed at commit `a13b9ef`. Record that evidence and the version for C/T2. C reports that C/T2 uses `a13b9ef`. If B changes the format, C must check C/T2 again. A keeps its open question.

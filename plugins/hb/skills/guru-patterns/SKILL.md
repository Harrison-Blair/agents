---
name: guru-patterns
description: Use when USER explicitly invokes guru-patterns to select, compare, or apply a design pattern for a design problem. The skill has a catalog of 22 patterns.
---

# Guru Patterns

Select a design pattern for a design problem, or show that the problem needs no pattern.

`USER` is the person who directs the session.

The catalog paraphrases [Refactoring.Guru](https://refactoring.guru/design-patterns). Each entry has a link to its source page.

## Terms

- A **pattern** is one named design solution from the catalog of 22 design patterns.
- A **role** is a class or an interface that has one task in a pattern.
- The **client** is the code that calls a class or an interface.

## Catalog

- [references/index.md](references/index.md) lists the 22 patterns in 3 categories. Each row gives the problem that the pattern solves.
- `references/<pattern>.md` is the entry of one pattern. Read only the entries on your shortlist.

Cite an entry by its file, for example `factory-method.md`.

## Phases

Do only the phase that USER requests.

| Phase | Steps | Result |
| --- | --- | --- |
| Advise | 1 to 5 | A recommendation with a comparison. No code changes. |
| Implement | 1 to 6 | The recommendation and the changed code. |

If the request does not name a phase, do the Advise phase.

## Procedure

1. **State the design problem.** Write one or two sentences that answer these questions:
   - What changes or has more than one variant?
   - What must stay the same?
   - Which code is the client?

   If you cannot answer a question from the code or the request, ask USER.
2. **Make a shortlist.** Read [references/index.md](references/index.md). Select a maximum of 3 patterns whose problem agrees with the design problem. If no pattern agrees, recommend no pattern and stop.
3. **Read the entries.** Read the entry of each pattern on the shortlist. Remove a pattern when no condition in its **Use it when** section is true.
4. **Compare the candidates.** Always include the candidate "no pattern". This candidate is the simplest code that solves the design problem. For each candidate, write these items:
   - The classes and interfaces that it adds.
   - The benefits from the entry that apply to this design problem.
   - The costs from the entry.

   Then make these three checks:
   - If a feature of the language does the same work, prefer the feature. For example, one function can replace the Strategy pattern.
   - Adapt the structure of the pattern to the project. Do not copy all roles when the project needs only some of them.
   - If simpler code solves the design problem, prefer the simpler code.
5. **Recommend one candidate.** Give the reason. If the candidate is a pattern, give these items too:
   - Each role and the name of the class or interface in the project that gets that role.
   - The steps from **How to implement**, adapted to the project.
6. **Implement the pattern.** Do this step only when USER asks for it. Follow the adapted steps. If the change moves existing code into the new structure, use the procedure of [guru-refactor](../guru-refactor/SKILL.md).

## Requirements

This skill links to [guru-refactor](../guru-refactor/SKILL.md). Install that skill together with this skill.

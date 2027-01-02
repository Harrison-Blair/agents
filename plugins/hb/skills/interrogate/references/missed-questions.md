# Missed questions

A note records something that USER finds in a plan, a build or a result and that no question settled. It can also record [an unclear question](#unclear-questions). The notes help USER to improve the planning later. They apply to each kind of request.

The owner of the request writes the note. Without Dispatch, that is the interviewer. Other agents send their evidence to the owner.
Write one Markdown file for each note in `~/.agents/missed-questions/`, such as `2026-03-04-empty-cart.md`. Make the folder if it does not exist. The notes stay on this machine.

```markdown
# Empty cart after a sign-out

- Date: 2026-03-04
- Found: the cart was empty after a sign-out.
- Missing question: What happens to the cart after a sign-out?
- Why nobody asked: the plan listed the sign-in, but not the sign-out.
- Kind: missed
```

Give each note one kind:

- `missed`: the choice was open before the approval, the rules in [Choose what to ask](../SKILL.md#choose-what-to-ask) cover it, and USER did not get the question.
- `new wish`: USER wants something new or different after a look at the result. The plan did not hide a choice.
- `not clear`: the evidence does not show which of the two it is.
- `unclear question`: USER did not understand a question or corrected its premise. See [Unclear questions](#unclear-questions).

Write no project secret and no private path in a note. Do not quote USER.
Name each new note in one line of the result of the request.
USER looks at the notes only on request. Do not offer a review. Do not propose a change of the rules from the notes by yourself. A change of the planning procedure needs the approval of USER.

## Unclear questions

Write a note when USER did not understand a question or corrected its premise. Examples of causes are an unknown word, an earlier result that the question left out, or an unclear “it”. This applies to advice too.
Write the note at once, in the same turn as the explanation. In Dispatch, the owner writes it as soon as the front desk tells it. The note has this form:

```markdown
# Unclear question about the save delay

- Date: 2026-03-04
- Question: Save delay. Should the editor debounce the autosave at 300 ms or 2 s?
- Unclear: the word “debounce”.
- Kind: unclear question
```

# Claude Code

Follow [Ask in rounds](../SKILL.md#ask-in-rounds). Explain the situation, evidence, consequences and any recommendation in chat before `AskUserQuestion`.

- Use a short header and a direct question. Include the situation in a few words.
- Use short labels. Give the essential effect of each choice in its `description`.
- If you recommend an option, put it first and add `(Recommended)` to its label.
- Use `preview` for a helpful comparison when available. Keep the question answerable without it.
- One dialog takes four questions at most. For a larger round, open the next dialog immediately after the answers.

For a [full card in two steps](decision-cards.md#two-steps):

- **Step 1:** no option has a recommendation mark, and no text of the dialog recommends one. The options are the things that can matter to USER. Say in the question that a free answer is fine. The dialog adds the field for it, so do not add an option “Other”.
- **Step 2:** the recommended option is first and has the mark. Open this dialog in a later round, after the answer of step 1.

For [the list of small choices](../SKILL.md#the-list-of-small-choices), put each line in the text of the question. Say there that USER can type the numbers of the lines to change in the free-text field.

For [What goes away](../SKILL.md#what-goes-away), put each line in the text of the question too. The options are “Drop all”, “Keep all” and “Choose for each line”. Say in the question that USER can type the answer for each line in the free-text field, such as “1 keep, 2 drop”.

The dialog takes the keyboard and mouse wheel from the pane. A narrow terminal can hide the document. Check that USER can answer without the pane or earlier chat.

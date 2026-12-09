---
name: deslop-writing
description: Remove the signs of AI writing from an English text or file, and keep each fact, number, name, and link. Use when USER asks to remove the signs of AI writing from a text, or to deslop it. Also use before an agent publishes text to a pull request, an issue, a comment, or a release. A chat reply gets a check only when USER asks for it.
---

# Deslop writing

This skill removes the signs of AI writing from an English text.
It does not say who or what wrote the text. It has no goal to pass a detector tool.

`USER` is the person who directs the session. In a line `Marked:` in chat, "I" is the agent that runs this skill. In a document, the line names that agent by its role or its name.

## Lists

Each sign has one row in one list. A row gives an example, a search, the case where the sign stays, the fix, and the sources.

- [Sentences and words](references/prose.md): each text type.
- [Agent text](references/agent-text.md): pull request bodies, issues, comments, READMEs, and reports.
- [Markdown formatting](references/formatting.md): headings, bullets, bold text, emoji, and special characters.

The skill [deslop-visual](../deslop-visual/SKILL.md) owns the layout, the colors, the images, the charts, and the diagrams.

The section "Style choices" at the end of a list gives the decided signs. It also gives the items that are not signs. Do not change an item that is not a sign.

## When to run

- Run when USER asks for it.
- Run before an agent publishes text. To publish is to send text to a pull request, an issue, a comment, or a release on a service where other people read it.
- Do not check a chat reply, unless USER asks for it.

## Parts that do not change

Do not change these parts of the input:

- A code block and inline code.
- A quote of another person.
- A link. This includes the link text and the target.
- A file path and a name.
- A table cell that contains only a dash.
- A form that a skill, a template of the repository, or an instruction of USER prescribes. Examples are a decision card of `interrogate` with `**Recommend 1:**`, an update of `orchestrate` with `**New:**`, and a required heading of a pull request template.

Text that an agent reads as instructions follows [asd-ste100](../asd-ste100/SKILL.md) first. Examples are a skill, an instruction file of an agent, a task brief, and a tool description.
When a fix from a list and a rule of `asd-ste100` do not agree, use the rule of `asd-ste100`.

## Procedure

1. Read the full input. If the input is a file, read the file.
2. If the input is empty, do not change it. Give the line `No sign found: the input is empty.` Then stop.
3. Find the language of each part. Do not change a part in a language other than English. For that part, give the line `No list for <language>: the lists cover only English.`
4. Read the three lists. For each row, search the text as the column "How to find it" tells. Then read the full text for the signs that no search finds.
5. For each sign, read the column "Leave it when". If its case applies, leave the sign, and give a line `Left:`.
6. If a sign is in a form that a skill, a template, or USER prescribes, leave the sign, and give a line `Left:`.
7. Fix each other sign as the column "Fix" tells. Fix a sign also when it is the only sign in the text.
8. Keep each fact, number, name, link, and hedge of the input. A fact that is in the input stays.
9. Add a fact only when you read it in this session. You can read a fact in a file, in a diff, or in the output of a command.
10. If a sentence has no content after its sign goes, remove the sentence.
11. If a fix needs a fact that you did not read, do not change the sentence. Give a line `Marked:` with one question.
12. Do not write ` -- ` or a spaced en dash in a fix.
13. Read the result again with the lists. A fix can make a new sign. Fix the new sign.

When a skill uses this skill and gives a different rule for a marked sentence, use the rule of that skill.

## Output

- For a text, give the clean text. After the text, give the lines.
- For a file, change the file in place. Then give the lines.
- For a file that you cannot change with your tools, such as a Word, PDF, or slide file, do not change the file. For each sign, give the line `Sign: <the sign and its place>. Fix: <the fix>.`
- If the input has no sign, do not change it. Give the line `No sign found.`
- Give the full list of changes only when USER asks for it.

Use these forms for the lines:

```text
Marked: <the sentence>. <what you did not read>. <the one question>
Left: <the sign and its place>. <the reason>
```

Examples:

```text
Marked: "Studies show a 40% gain." I did not read a study. Which study gives the 40% gain?
Left: "not a cache, but a queue" (line 12). The text corrects a belief of the reader.
```

## Examples

The folder [examples](examples/README.md) has samples, each with its expected result.

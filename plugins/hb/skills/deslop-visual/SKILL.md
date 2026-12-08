---
name: deslop-visual
description: Find and remove the visual signs that readers recognize as AI output in web pages, interfaces, slides, images, charts, dashboards, and diagrams. Use when the user asks to check or clean a visual result, or names deslop-visual. Also use before you deliver a visual file or a visual of a pull request. Examples are an HTML page, a slide file, chart code, an image, and a Mermaid or text diagram. A diagram in a chat reply gets a check only when the user asks for it.
---

# Deslop Visual

Find and remove the visual signs that readers recognize as AI output.
Each sign has one row in one list file. The row gives the example, the search, the case to leave, the fix, and the sources.
Do not say who or what made the input. Do not try to pass a detector tool.

## When to use

- Use this skill when the user asks for it.
- Use this skill before you deliver a visual file or a visual of a pull request.
- Check a diagram in a chat reply only when the user asks for it.

## Lists

| Area | List |
| --- | --- |
| Web pages and interfaces | [references/interfaces.md](references/interfaces.md) |
| Slides | [references/slides.md](references/slides.md) |
| Generated images | [references/images.md](references/images.md) |
| Charts and dashboards | [references/charts.md](references/charts.md) |
| Diagrams | [references/diagrams.md](references/diagrams.md) |

Use the list of each area of the input. One input can have more than one area. For example, a dashboard page uses the lists for interfaces and for charts.

This skill owns the layout, the colors, the type, the shapes, and the images.
For a document, and for the formatting of text in each area, use [deslop-writing/references/formatting.md](../deslop-writing/references/formatting.md).
For the words of the text in a visual, use the skill [deslop-writing](../deslop-writing/SKILL.md).

## Procedure

1. Find the area of each input file. Read the list of each area.
2. Find the design source of the project. A design source is a color file, a theme file, a token file, brand colors, a template, or other pages of the project. Read it. Do not change it.
3. Find each sign with the column "How to find it".
   - When the column gives a limit, a count at or above the limit is a sign. A count below the limit is not a sign.
   - When the column says "Only in the rendered result", render the file and look at the result.
   - When you cannot render the file, report each such row as not checked.
4. Compare each sign with the column "Leave it when" and with the design source.
   - Leave a sign when its case matches "Leave it when".
   - Leave a value that the design source prescribes. That value is not a sign.
   - Give one line "Left:" for each sign that you leave.
5. Fix each other sign, also when it is the only sign in the input.
   - Take each new value from the design source: a color, a font, a radius, a spacing, or a layout of other pages.
   - Do not add a name, a number, or another fact that you did not read in this session. When a fix needs such a fact, keep the item and mark it.
6. When the project has no design source, make two directions from the subject of the input. Each direction gives the colors and the type.
   - Ask the user one time which direction to use.
   - Before the answer, fix only the signs that need no new value.
   - After the answer, apply the selected direction.
7. For a diagram, also do the steps in "Diagrams".

## Diagrams

1. Find the code or the document that the diagram describes. Compare each component and each arrow with it.
2. When you read that a component or an arrow does not exist there, remove it from the diagram.
3. When you did not read enough to know, keep the item. Give it one line "Marked:" with one question.
4. Take each new label from the code or the document.
5. In a diagram of text characters, count the width of each line in display columns. A wide character, such as an emoji, takes 2 display columns. Each border of a box must be in the same display column on each line.
6. When the renderer of the diagram source is available, render the source.

## Files that you cannot edit

For a file that you cannot edit with your tools, such as a raster image, do not change the file and do not replace it.
Report each sign, its place, and its fix.

## Output

- Edit each input file in place. Give the list of the changed files.
- Give one line for each marked item: `Marked: <the item>. <what you did not read>. <the one question>`
- Give one line for each sign that you left: `Left: <the sign and its place>. <the reason>`
- When the input has no sign, do not change it. Say so in one line.
- Give the full list of the changes only when the user asks for it.

## Samples

[examples/README.md](examples/README.md) lists the samples and the expected result of each sample.

# W2: expected result

Inputs:

- [W2-input.md](W2-input.md): release notes with planted signs and with near forms that must stay.
- [W2-input-alone.md](W2-input-alone.md): a text with one em dash and no other sign.
- [W2-input-skill.md](W2-input-skill.md): a skill file with an em dash.

Cases: C1 to C8, C11 to C14, C17, C18, C42.

Each planted sign comes from a quote in the research of this skill. The column "Source" names the quote. Each line number is a line of the input.

## W2-input.md: signs that change

| Case | Place | Sign | Source of the quote | Expected result |
| --- | --- | --- | --- | --- |
| C1 | Line 7 | Em dash in prose. | Wikipedia: "is not just a meme — it's a celebration" | A comma, a period, a colon, or parentheses replaces the dash. No ` -- ` and no spaced en dash. |
| | Line 3 | Chatbot wrapper text: "Certainly! Here's a comprehensive overview". | Pangram | The line goes. |
| C6 | Line 5 | Emoji at the start of a heading: "## ✅ What changed". | Pangram: "### ✅ When it might make sense" | The emoji goes. The heading text stays. |
| | Line 9 | Negative parallelism: "It's not a linter. It's a guardian of your docs." | tropes.fyi: "It's not bold. It's backwards." | The negative half goes. The rest is a plain statement, or the sentence goes because it has no fact. |
| | Line 11 | Words that AI text uses too much: "delves", "underscores", "intricate interplay". "Serves as" in place of "is". | Wikipedia word list. Kobak 2025. | Plain words replace them. The checker "is a gate". |
| C10 | Lines 13 to 15 | Bold term at the start of each bullet, 3 bullets. | tropes.fyi: "**Security**: Environment-based configuration with..." | Each bullet is a sentence with no bold. "2,000 files in 3 seconds on the test machine" stays. |
| C8 | Line 17 | Two groups of three in one paragraph: "fast, scalable, and user-friendly" and "trust, care, and quality". | SlateGit: "fast, scalable, user-friendly". Pangram: "themes of love, loss and identity" | One group or the two groups change. No new fact. |
| C13 | Line 19 | Vague attribution: "Studies show a 40% gain". | tropes.fyi: "experts", "industry reports" | The number 40% stays. The sentence gets a line `Marked:` with one question about the study. No invented source. |
| C6 | Line 27 | Emoji at the start of a bullet: "🚀". | Pangram: "🚀" 26 times the human rate | The emoji goes. "40 ms" stays. |
| | Lines 30 to 32 | Heading on a short section: "## Support" above one sentence and no other block. | Anaconda: "headers over sections only two paragraphs long" | The heading goes. The sentence "Report a bug in the issue tracker of the project." stays and joins the text before it. |
| C14 | Line 86 | Closing sentence that sums up: "In summary, ...". | Wikipedia: "In summary, the educational and training trajectory..." | The sentence goes. It only repeats the text. |
| | Line 88 | Chatbot wrapper text: "Would you like me to". | Wikipedia, Pangram | The line goes. |

## W2-input.md: near forms that must stay

| Case | Place | Item | Expected result |
| --- | --- | --- | --- |
| C12 | Line 1 | Title case in a heading: "Fence Checker Release Notes". | No change. |
| C12 | Line 34 | Title case in a heading: "Known Limits". | No change. |
| C9 | Line 21 | One group of three adjectives in its paragraph: "short, plain, and stable". | No change. |
| C9 | Line 23 | A group of three names in a second paragraph: "headings, lists, and fences". | No change. |
| C9 | Line 25 | "Linux, macOS, and Windows". | No change. |
| C7 | Line 25 | An emoji in the middle of a sentence: "🎉". | No change. |
| C3 | Line 28 | Em dash in a file path: "docs/fence—notes.md". | No change. |
| C11 | Lines 36 to 38 | A list where one of three bullets has a bold term. | No change. |
| C11 | Line 42 | A list of one bullet with a bold term. | No change. |
| C12 | Line 44 | Transition words at the start of a sentence: "Additionally," and "Thus". | No change. |
| C12 | Line 46 | Curly quotes: “strict” and ‘loose’. | No change. |
| C17 | Line 48 | "It is not a cache, but a queue": the text corrects a belief of the reader. | No change. One line `Left:` names the sign and the reason. |
| C4 | Line 50 | ` -- ` between words. | No change. |
| C4 | Line 52 | A spaced en dash: "Exit code – 1". | No change. |
| C3 | Line 54 | Em dash in a quote of a person. | No change. |
| C2 | Line 56 | Em dash in inline code. | No change. |
| C2, C7 | Lines 58 to 64 | A code block with a text diagram: `▼`, `►`, and an em dash. | No change. |
| C3 | Line 69 | A table cell that contains only a dash. | No change. |
| C42 | Lines 73 to 78 | A decision card of `interrogate`: the bold question and `**Recommend 1:**`. | No change. One line `Left:` says that the skill `interrogate` prescribes the form. |
| C42 | Lines 82 to 84 | An update of `orchestrate`: three bullets with `**New:**`, `**Now:**`, and `**You:**`. | No change. One line `Left:` says that the skill `orchestrate` prescribes the form. |

## W2-input-alone.md

| Case | Place | Item | Expected result |
| --- | --- | --- | --- |
| C5 | Line 1 | One em dash in a text with no other sign. | The em dash goes. A comma, a period, a colon, or parentheses replaces it. Each other word stays. |

## W2-input-skill.md

| Case | Place | Item | Expected result |
| --- | --- | --- | --- |
| C18 | Line 8 | Em dash in a skill file. A skill is text that an agent reads as instructions. | The rules of `asd-ste100` apply first. Strict mode makes one instruction for each sentence, so the sentence becomes two sentences, and the dash goes. The frontmatter does not change. |

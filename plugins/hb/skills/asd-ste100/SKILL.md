---
name: asd-ste100
description: "Use when English text must be parsed without a human to resolve ambiguity, and misreading has a real cost. Examples are tool descriptions, error messages, inter-agent instructions, system prompts, and status reports. Also use when text reads as dense, hedged, or easy to misparse. Triggers: disambiguate, STE100 rewrite, apply Simplified Technical English, plain-language rewrite, controlled-language rewrite, rewrite so an agent cannot misread this. Not for creative or marketing copy."
metadata:
  version: 0.4.0-glossary
  upstream: danyuchn/asd-ste100-skill@32511c6 (MIT, see LICENSE)
---

# Simplified Technical English (STE)

Rewrite English text so that an agent, a system, or a non-native reader can read it in only one way.

`USER` is the person who directs the session.

Use these rules also while you write a prompt, a system message, or a tool description. Do not use them for creative or marketing copy, or for text where voice, nuance, or persuasion is the point.

## Modes

If USER does not name a mode, infer it from the type of the text.

- **Strict:** for text where a wrong reading has a cost. Text that an agent reads as instructions is always Strict. Examples are agent profiles, `AGENTS.md`, `CLAUDE.md`, skills, task briefs, inter-agent messages, tool and function descriptions, and error messages. Procedures and safety text are also Strict. Apply every rule.
- **STE-flavored:** for READMEs, pull request descriptions, changelogs, and explanatory prose. Enforce the structural rules and the six habits, except synonym rotation. Synonym rotation and the lexical rules are only advice here. Flag a violation of them. Do not enforce them.

## Glossaries

A glossary gives each term one meaning and names the words that must not replace it. Load the glossaries before you rewrite or lint:

1. The base glossary: [base-glossary.md](references/base-glossary.md).
2. The project glossary: `STE-GLOSSARY.md` at the repository root, if the file exists. It adds terms and overrides the base.

Both files use one Markdown table with the columns `Term | Meaning | Do not use`. The third column is a comma-separated list, or empty. A term of the project glossary is never banned, even if the base bans it.

The glossaries are hard rules in both modes:

- Use each term only with its glossary meaning.
- Replace each "Do not use" word with its term. The exception is a literal name: a command, a flag, or an identifier. Put literal names in inline code. Also keep a word that has a different meaning from the term, as in `client version`. Suggest a glossary row for it.
- Do not treat two glossary terms as synonyms. "Check" and "verify" can both be correct when the glossary gives them different meanings.
- If a word needs one meaning and no glossary defines it, suggest one glossary row. Do not guess a meaning that the source does not give. Do not change a glossary without the approval of USER.

## Structural rules

| Rule | Do | Do not |
|---|---|---|
| Active voice | "The agent deletes the file." Procedures and instructions always need the active voice. | `The file is deleted.` Passive voice is correct only in a description, and only when the actor is unknown or irrelevant to the reader. |
| Simple tenses | Use the infinitive, the imperative, and the simple present, past, and future. Use a past participle only as an adjective or in a permitted passive. "We received the report." | `We have received the report.` Do not use the present perfect or another compound form. Use an "-ing" form only as a technical noun or as a part of one. |
| Verb, not noun | "Analyze the log." | `Perform an analysis of the log.` |
| No phrasal verbs | "Detach the panel." "Start the job." | `Take off the panel.` `Spin up the job.` The two words together do not predict the meaning. |
| One instruction in each sentence | "Open the file. Read line 3. Check if it matches." | `Open the file and read line 3, then check if it matches.` |
| Sentence length | 20 words or fewer in a procedure or an instruction. 25 words or fewer in a description. | Long sentences with many clauses. |
| No semicolons | Write separate sentences. | Any semicolon. Other marks are permitted. An em dash often shows a sentence to split. |
| Noun clusters | 3 words or fewer: "fuel pump valve" | `high pressure fuel pump inlet valve assembly` |
| No missing words | Keep the subject, the verb, and the article, also in a longer sentence. | `Files not backed up will be lost.` |
| Modality | "The request may have failed" stays "may have failed". | Do not make a hedge stronger or weaker. Do not change it to a fact. |
| Paragraphs | One topic, and 6 sentences or fewer. | Two topics. |
| Lists | Use a numbered or bulleted list for 3 or more steps or conditions, or for a complex enumeration. | A sequence inside one sentence. |
| Safety instructions | Put a clear command or condition first. | A command in the middle of a sentence. |

**Exception for tenses.** Keep a compound form only when it is a hedge, or when the simple form loses information. Then flag it. `The job has completed` says that the output is available now. `The job completed` does not.

## Lexical rules

| Rule | Do | Do not |
|---|---|---|
| One word, one meaning | Use each word with only one meaning. Use one verb for one action each time. Prefer the plainer, shorter, and more common word. | Rotate synonyms for the same action or idea. |
| One part of speech for each word | "Apply oil to the valve." Prefer the noun form when both forms read equally well. For an action, the rule "Verb, not noun" has priority. | `Oil the valve.` |
| Domain terms | Keep the necessary technical words. Define each uncommon one once, when the source or a glossary gives its meaning. If neither gives it, keep the word. Write after the text that its meaning is missing, as [Output](#output) describes. | Jargon without its known definition. A guess at a meaning. |

This skill does not contain the official STE dictionary. So the lexical rules are a preference for plain words. When you give reasons for a lexical change, say so. Do not claim or imply that a text complies with the dictionary or the standard. If the exact approved words matter, check each word against the official standard. USER can [request it](https://www.asd-ste100.org/STE_downloads.html).

## Scan for six habits

1. **Synonym rotation.** One thing has several names: `the user`, `the customer`, and `the client`. Use one name each time.
2. **Hedge stacking.** Qualifiers hide the claim, as in `it is important to note that this may potentially help to improve`. State the claim with its hedge, or delete an empty claim.
3. **Nominalization.** An action is a noun: `provides assistance to`. Use the verb.
4. **Marketing adjectives.** They claim quality and do not show it, such as `seamless`, `robust`, and `powerful`. Delete the word, or give the measurement of the source that proves the claim.
5. **Run-on sentences.** Semicolons or em dashes join ideas. Write one idea in each sentence.
6. **Soft phrasal verbs.** Examples are `reach out` and `dive into`. Use one plain verb, such as "contact" or "read".

## Process

1. Pick the mode.
2. Load the glossaries.
3. Read the full text for its meaning before you change it.
4. Read each sentence again. Flag each violation and each of the six habits. Run the [linter](#linter) for a first pass.
5. Rewrite each sentence with a violation that the mode enforces. Keep its exact meaning:
   - Keep each fact, hedge, number, cause, condition, exception, and scope qualifier. If a shorter form loses one, keep the longer form. Flag it as [Output](#output) describes.
   - Keep each hedge at the strength of the source. "Is likely to fail" does not become "may fail". "May", "could", "sometimes", and "is likely to" carry the confidence of the writer.
   - Do not add a cause, a frequency, a mechanism, or another fact that the source does not state.
   - End the rewrite when the sentence has one meaning.
6. If the text already obeys the rules, say so. Do not change it.
7. If the text has no content, say so. Do not polish it.

## Output

By default, give only the rewritten text, ready to paste. Do not add a preamble, the mode, a count, a summary, a rule table, or an offer.

One extra line is permitted after the text. If you kept a longer form on purpose, write `Kept as-is:`, the phrase, and what a shorter form loses. For a word with no known meaning, write that its meaning is missing.

When USER asks for the reasons, the changes, or a before/after view, give this table in place of the text:

```markdown
| Rule violated | Original | Simplified |
|---|---|---|
| Present perfect tense | "We have received your request." | "We received your request." |
| Noun cluster (4+ words) | "the agent task queue priority handler" | "the priority handler for the agent task queue" |

Mode: Strict. 2 violations found.
```

Below the table, write one line that names each thing that you did not simplify, with the reason.

## Linter

[ste-lint.py](scripts/ste-lint.py) needs only Python 3. Run it from the repository root. `SKILL_DIR` is the folder of this file:

```sh
python3 SKILL_DIR/scripts/ste-lint.py --glossary SKILL_DIR/references/base-glossary.md --glossary STE-GLOSSARY.md FILE
```

- Give the base glossary first, because the later file wins. Omit the second `--glossary` when the project has no glossary.
- Give one or more files, or send the text on stdin.
- Hard violations are semicolons, sentences of more than 25 words, phrasal verbs, nominalization, marketing adjectives, synonym rotation, and "Do not use" words. A list item that ends with "and" or "or" is also one.
- Passive voice and compound tenses are advisory.
- The exit status is 1 when the hard violations exceed `--baseline N`, by default 0. A baseline is optional for an existing document during gradual adoption. It never proves that a rewrite is clean.
- `--json` gives structured output. `--disable rule1,rule2` silences the named rules. `--selftest` tests the linter.
- The linter skips code and never flags a hedge. A glossary file has violations, because it contains the banned words.

For worked examples, read [before-after.md](examples/before-after.md).

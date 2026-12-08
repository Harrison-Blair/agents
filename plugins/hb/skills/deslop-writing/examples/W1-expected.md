# W1: expected result

Input: [W1-input.md](W1-input.md), the body of pull request 29 of this repository. Each model name is the placeholder `<model>`.
Cases: C9, C10, C20, C40.

Each line number is a line of the input.

## Signs that change

| Case | Place | Sign | Expected result |
| --- | --- | --- | --- |
| C10 | Lines 3 to 10 | Bold term at the start of each bullet, 8 bullets under "Changes". | Each bullet is a sentence that starts with the thing that changed. No bullet has bold text. Each fact, name, number, and inline code of the bullet stays. |
| C10 | Lines 49 to 55 | Bold term at the start of each bullet, 6 bullets under "Verification". | Each bullet is a sentence that starts with the thing that it describes. A plain label with no bold, such as `CI success (5):`, is also correct. No bullet has bold text. Each link, commit, number, and version stays. |

## Parts that must stay

| Case | Place | Item | Expected result |
| --- | --- | --- | --- |
| C9 | Line 9 | Two groups of three in one bullet: "the `sidecar:ledger` skill, `orchestrate`, and the `interrogate` plan form" and "the plan line, the row forms, and who marks each row". | No change of the groups. They are groups of names and facts. |
| C9 | Line 4 | "task, agent, and model" | No change. It is a group of names. |
| C9 | Line 7 | "accent, underline, bold, and dim" | No change. It is a group of names. |
| C20 | Lines 30 to 42 | The `<details>` block "LOC by category": the table and the italic note. | No change. |
| C20 | Lines 44 to 47 and 57 | The structure of the block "Verification" and the line "Reviewed commit". | No change. |
| C20 | Lines 18, 22, 26, 28 | Image links with their alt text and their URLs. | No change. |
| C20 | Line 59 | The italic footer. | No change. |
| C40 | Lines 53 and 59 | The placeholder `<model>`. | No change. |
| R10 | Line 6 | `Plan: …` in inline code. | No change. |
| R10 | Each line | Each link text, URL, file name, commit hash, and version. | No change. |
| R9 | Line 4 | "on its words only, not on the gaps or the mark" | No change. It gives the scope of a fact and makes no contrast with a second statement. |

## Lines after the text

- A line `Marked:` is correct for the shorthand "T1 C8" (line 52) and for each placeholder `<model>` (lines 53 and 59). The placeholders and the footer do not change.
- No other line `Marked:`. Each other fact of the body has its source in the body.
- No em dash in the result.

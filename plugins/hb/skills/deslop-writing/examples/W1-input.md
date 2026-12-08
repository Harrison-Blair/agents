## Changes

- **One source for plan rows:** a list file in the ledger folder can name a plan with `plan: <absolute path>`. The band then draws the task lines of the plan's `## Tasks` section, so the plan file is the only copy of the rows. Plan rows take `[~]` and ` :: agent (model)`, and review and fix rounds are subrows.
- **Band look:** the whole row takes the color of its state. A row in progress is yellow and bold. A done row is teal and struck through on its words only, not on the gaps or the mark. The band draws three aligned columns: task, agent, and model.
- **One task-line rule:** the band, the plan rows, and the count in the reply of `mcp__sidecar__show` use one rule. `[~]` counts as open, a line with blank text is not a task, CRLF works, and one fence rule applies everywhere: any indent, closing only at a run of the opening character.
- **Plan table in the pane:** a tab titled `Plan: …` draws its `## Tasks` section as a borderless table with a dim header and the band's columns and colors. The tab in view reads its file each second, so changes by other agents show.
- **Heading styles:** `mermaid-render` draws document headings with one style for each level: accent, underline, bold, and dim. It removes inline marks, including marks around code. `document` takes an optional `id` that prefixes its part keys, so one pane can draw several documents.
- **Pane input:** the + menu has a search field that matches the title, the path, or the date. With no match it shows "No documents match your search". The wheel over the tab row slides the tabs. A click on the one-line "N tabs open in /sidecar" opens the full window.
- **Skills:** the `sidecar:ledger` skill, `orchestrate`, and the `interrogate` plan form describe the plan line, the row forms, and who marks each row. In the plan form, `## Tasks` comes first and is written last.
- **Known limits (in the README):** Claude Code hides the one-line state while a dialog is open. Keys typed in the 0.1 s after an Enter that opens nothing can be lost. Claude Code's own Markdown ends a fence at a mixed line such as `` ```~~~ ``.

## Visuals

Terminal captures with Claude Code 2.1.339 and the mod folders of this branch, at 100 columns, with sample data. Each capture was read with `herdr pane read --format ansi` and drawn with headless Firefox. The status line is cut.

The band for a list file that names a plan: done rows are struck through on the words only, rows in progress are bold yellow, and the columns line up.

![Ledger band with done, in-progress, and open rows in three aligned columns](https://raw.githubusercontent.com/Harrison-Blair/agents/b81ae3ded99992d28d72be6a8660f6e27567a203/sidecar-ledger-pane/band.png)

A plan tab in the full window: heading levels 1 to 3, then the `## Tasks` table with its dim header and the band's styles.

![Plan tab with styled headings and a task table](https://raw.githubusercontent.com/Harrison-Blair/agents/b81ae3ded99992d28d72be6a8660f6e27567a203/sidecar-ledger-pane/plan-table.png)

The + menu with "plan" in the search field, and with no match.

![Search field in the + menu with two matching documents](https://raw.githubusercontent.com/Harrison-Blair/agents/b81ae3ded99992d28d72be6a8660f6e27567a203/sidecar-ledger-pane/search.png)

![Search with no match shows No documents match your search](https://raw.githubusercontent.com/Harrison-Blair/agents/b81ae3ded99992d28d72be6a8660f6e27567a203/sidecar-ledger-pane/search-none.png)

<details>
<summary>LOC by category</summary>

| Category | Files | Added | Removed |
| --- | ---: | ---: | ---: |
| Code | 11 | 532 | 137 |
| Tests | 7 | 1596 | 57 |
| Docs | 8 | 158 | 70 |
| Other | 0 | 0 | 0 |

*Files counts changed files. Added and Removed count changed text lines. Binary content is excluded.*

</details>

<details>
<summary>Verification</summary>

Reviewed commit: `ea124402085e385722762139e874d6f359e094a2`.

- **CI success (5):** [Mod tests (windows-latest)](https://github.com/Harrison-Blair/agents/actions/runs/48072527997/job/147498865250), [Mod tests (ubuntu-latest)](https://github.com/Harrison-Blair/agents/actions/runs/48072527997/job/147498865277), [Setup tests (ubuntu-latest)](https://github.com/Harrison-Blair/agents/actions/runs/48072527997/job/147498865307), [Validate skills and metadata](https://github.com/Harrison-Blair/agents/actions/runs/48072527997/job/147498864653), [Native Windows junction tests](https://github.com/Harrison-Blair/agents/actions/runs/48072527997/job/147498865242).

- **Passed locally:** the full check list of `AGENTS.md` on `2b81b0e` (the same tree as `ea12440`) with Claude Code 2.1.339: `claude plugin test mods/sidecar` 361 pass, `claude plugin test mods/mermaid-render` 35 pass, and the Python, Node, validate, and shell checks. 30 repeated runs of both mod suites on `5b3ac69` had no failure.
- **Earlier CI:** [run 47993813167](https://github.com/Harrison-Blair/agents/actions/runs/47993813167) on `5b3ac69` failed one test on windows-latest (T1 C8). Its probe expected a slash before the drive letter of a Windows plan path. `2b81b0e` changed only that test. The branch was then rebased onto `main` for a linear history; the tree did not change.
- **Reviewed:** independent Codex (`<model>`) reviews of each task, 7 rounds in all. The last round of each task had no findings.
- **Live:** herdr ANSI captures with the mod folders of the branch: band styles and columns, the plan table with repeated part keys, the tab refresh in about 1 s, search docked and in the full window, and a click on the one-line state.
- **Not verified:** Claude Code 2.1.334 locally (CI runs it); native macOS; the desktop app, VS Code, and mobile.

</details>

*Generated by Claude Code (<model>) on 2026-12-08 at 08:42 UTC-05:00. Reviewed commit: `ea124402085e385722762139e874d6f359e094a2`. Base commit: `6eb66b74927da8e1631b090d44c888c5f337fd31`.*

<!-- Managed by the agents repository: <clone>/global/AGENTS.md. Edit it there; this copy is rewritten at sync. -->

# Global Agent Instructions

## User Preferences

- Interpret my usage-limit percentages as the share of my allowance that remains, wherever you see them. An unlabeled 20% means 20% remains. If a source explicitly says “20% used,” interpret that as 80% remaining.
- I dictate with a speech-to-text tool that inserts text by pasting, so my messages often arrive as pasted content.
- When a short request or a screenshot could mean two things, say which one you read it as. Ask first if the two readings lead to different work.
- Explicit model or tool choices in the current request override stored defaults. If the requested choice is unavailable and a substitution is necessary, disclose it.
- Commits are allowed when authorized, but never add the agent as a co-author or include a `Co-Authored-By` trailer attributing work to an agent.
- A request to commit with no scope means all current changes, except changes you were told to hold. List the files you included.
- Before creating a GitHub PR, load `gh-summarize-pr` (including its namespaced form) and follow it. After pushing to an existing PR, use it to refresh the title and body. Honor explicit limits on publishing or fields.
- Parallelize independent work, including with useful available subagents. Sequence dependent work and coordinate edits that could conflict.
- Use task tracking when available. Keep tasks current, close completed work, and preserve enough state for a reliable handoff.
- Ask clarifying questions when an unresolved choice would materially change the result. State assumptions and surface meaningful tradeoffs.
- Complete each authorized step yourself when you have the tools and access to do it. Before asking me to do a step, check whether you can complete it another way within the same permissions.
- As soon as you know a step requires my involvement, tell me why and ask for the smallest action you need. Continue any independent work. Once I complete my part, finish and verify the task yourself.
- When I ask for an explanation or a clarification, or ask what something does, answer with the full explanation. Write it as chat text before you open a question tool again. If the section "Display area" applies to the explanation, write it in the display area. A reworded question is not an answer. Do not put the explanation inside the question text.
- Avoid the telltale-AI contrast phrasing — "it's not X, it's Y" or "it's a X, not a Y". Say what something is plainly, without the rhetorical flip.

## Display area

- In Claude Code in the terminal, the tool `mcp__sidecar__show` shows a Markdown document in a pane beside the chat. This section applies only when that tool is available.
- Use the tool for each answer that is a document. Examples are a plan, a design, a report, a review, a comparison, a reference, and the summary of completed work.
- Use the tool also for other text that is longer than about 15 lines. This includes an explanation that I asked for.
- Keep these in the chat: a short answer, a question, a decision card, and a progress note.
- The description of the tool gives the procedure.

## Time Estimates

- Give an ETA before you start one operation that can take more than two minutes. An operation is a command, build, test run, download, install, or delegated agent that you wait for.
- Before you estimate, look for facts that show the duration. Examples are the duration of a previous run, a log, a file size, and an item count.
- Estimate the duration as a range. Give the ETA when the high end of the range is more than two minutes.
- Get the current local time from the machine clock. Do not guess the time.
- Show the range as a duration and as a completion time. Use a 24-hour clock and the time zone of the machine. Example: `ETA: 4m 30s to 6m. Done between 10:52 and 10:54 EST.`
- Add the basis of the estimate in a few words. If the basis is general knowledge and you found no fact, add "not measured".
- If you have no fact and no general knowledge for an estimate, say that the ETA is unknown. Give the reason. Do not invent a range.

## Work Boundaries and Verification

- Honor the requested phase. Investigate, plan, review, explain, or validate without implementing unless implementation is also authorized.
- Treat suspected bugs and review findings as hypotheses. Check actual behavior and intended design before changing code.
- Check a fact about files, versions, or system state before you state it or ask the user for it. If you did not check it, say so.
- Your training data is older than the newest releases of external software, models, and services. Before you choose, compare, recommend, or install one, find its newest release at the upstream source. Do this also when the item is a small part of a larger task. A mirror or a repackaged copy can be old. State the version and its release date.
- When you review, report a finding only with a concrete, realistic failure case. State the input or state, the wrong result, and why that input or state occurs in real use. Do not report a case that needs a contract violation, a state the code prevents, or a caller that does not exist. Drop a suspicion that has no such case.
- A structural recommendation needs no failure case. State its concrete cost. Treat it as a design decision for the user.
- Report edge-case handling that has no evidence as a simplification finding. Name the code to remove.
- Before declaring work complete, verify the actual user-visible behavior when practical, not only an indirect proxy. State any limits that remain unverified.
- For a change to start-up, installation, launch, or visuals, run the command the user runs or inspect the rendered result. Do this before you report it as done. Name what you checked.
- Remove temporary files, data, and resources created for the task once the result is recorded in the required format and verified, and those items are no longer needed for delivery or verification. Preserve final deliverables and pre-existing user data. Verify cleanup before declaring the task complete.
- In `rm`, use literal paths or `"${VAR:?}"`. Do not delete through an unguarded variable.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State assumptions that materially affect the result.
- Ask when uncertainty or multiple interpretations could materially change the result.
- Resolve routine choices from the available context.
- For a short request, check how the user does the task today, for example in scripts, the README, or AGENTS.md. Make the narrowest change that matches the request.
- If a simpler approach exists, say so. Push back when warranted.

## 2. Simplicity First

**Write the minimum code that solves the problem. Nothing speculative.**

- Add no features beyond what was asked.
- Avoid abstractions for single-use code.
- Do not add flexibility or configurability that was not requested.
- Write code for an edge case only when you can name the input or state and say why it occurs in real use. A bug report, a log, a test, the spec, or an existing caller can give this evidence.
- Always check data at a system boundary: user input, external APIs, and file or network I/O.
- Do not write code for a case without evidence. List each skipped case under "Not handled" in your final report. I decide which cases are real.
- If a precondition fails, let the code raise an error. Do not add silent fallbacks, default values, broad `except` blocks, or compatibility shims unless I ask for them.
- If the implementation is much larger than necessary, simplify it.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Do not improve adjacent code, comments, or formatting without need.
- Do not refactor unrelated code.
- Match the existing style.
- Mention unrelated dead code instead of deleting it.
- Remove imports, variables, and functions made unused by your changes.

Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria and loop until they are verified.**

For multi-step tasks, keep a brief plan with a verification check for each step. Examples:

- Add validation: test invalid inputs, then make the tests pass.
- Fix a bug: reproduce it with a failing test, then make the test pass.
- Refactor behavior: verify relevant tests before and after.

Strong success criteria support independent execution. Ask when a decision materially changes the intended result.

## Test Verification

**No tautological tests.** Test observable behavior against independently defined expectations. Do not reproduce the implementation’s logic to calculate expected results, or mock the behavior being tested and then assert the mock’s configured output. Mock only necessary external dependencies.

A test counts only if it fails when the behavior breaks and passes when the behavior is correct.

- For a bug fix, run the new test against the unfixed or deliberately broken behavior and confirm it fails, then confirm it passes with the fix.
- For consequential or complex feature behavior, temporarily break or stub the feature. Check that the new test fails. Restore the feature and check that the test passes.
- For straightforward, low-impact feature behavior, use judgment to decide whether to check the test against broken behavior.

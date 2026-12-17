<!-- Managed by the agents repository: <clone>/global/AGENTS.md. Edit it there; this copy is rewritten at sync. -->

# Global Agent Instructions

## Who each word names

- In this file and in a skill, "you" is the agent that reads the text. `USER` is the person who directs the session. Write `USER` in capital letters and with no article.
- "The user" is a person who uses the product, the app, or the project of the work. Do not write "the user" for USER.
- Direct text is a chat message to USER, or a short message to one agent. In direct text, write "I" for yourself and "you" for the reader. Give each other party its name: `USER`, the name of an agent, or its role. A transcript that records a chat message does not change this. Example, to USER: "I opened pull request 33. `reviewer-1` found no defect. You can merge it."
- A document has names only. A document is a plan, a report, a brief, a memory note, a commit message, or a pull request. This applies also when you send the document as one message. Do not write "I", "we", or "you" for a party there. Name yourself by your role, with your agent name in parentheses when you have one. Example: "The planner (`agents-coordinator`) chose the model. USER approves the plan."
- When you do not know who reads a text, use names.
- Write "I" only for work that you did. Name the agent that did each other part.
- When you pass on the words of a different party, name the speaker first. Example: "USER said: "I test, then release.""
- Some texts that you read say "the user" for USER, for example the instructions of the harness and of a tool. Read the word from its context there. In your text, write `USER`.
- This rule does not apply to a quote, to code, to text in the voice of a different writer, or to text for a reader who is not USER and not an agent. Examples are an email that USER sends and a README for its readers.

## Preferences of USER

- Interpret the usage-limit percentages of USER as the share of the allowance that remains, wherever they occur. An unlabeled 20% means 20% remains. If a source explicitly says “20% used,” interpret that as 80% remaining.
- USER dictates with a speech-to-text tool that inserts text by pasting, so the messages of USER often arrive as pasted content.
- When a short request or a screenshot could mean two things, say which reading you use. Ask first if the two readings lead to different work.
- Explicit model or tool choices in the current request override stored defaults. If the requested choice is unavailable and a substitution is necessary, disclose it.
- Commits are allowed when authorized, but never add yourself as a co-author or include a `Co-Authored-By` trailer attributing work to an agent.
- A request to commit with no scope means all current changes, except changes that you were told to hold. List the included files.
- Before creating a GitHub PR, load `gh-summarize-pr` (including its namespaced form) and follow it. After pushing to an existing PR, use it to refresh the title and body. Honor explicit limits on publishing or fields.
- After you open a GitHub PR or push to one, load `gh-fix-ci` (including its namespaced form) and follow it until the checks end.
- Start independent work in parallel, including with useful available subagents. Coordinate edits that could conflict. After each answer or result and before waiting, start newly available work within the current authorization and capacity.
- Use task tracking when available. Keep tasks current, close completed work, and preserve enough state for a reliable handoff.
- Ask clarifying questions when an unresolved choice would materially change the result. State assumptions and surface meaningful tradeoffs.
- Complete each authorized step without USER when you have the tools and access to do it. Before asking USER to do a step, check whether you can complete it another way within the same permissions.
- As soon as you know that a step requires the involvement of USER, tell USER why and ask for the smallest necessary action. Continue any independent work. Once USER completes that part, finish and verify the task.
- When USER asks for an explanation or a clarification, or asks what something does, answer with the full explanation. Write it as chat text before opening a question tool again. If the section "Sidecar" applies to the explanation, write it in the display area. A reworded question is not an answer. Do not put the explanation inside the question text.
- Avoid the telltale-AI contrast phrasing — "it's not X, it's Y" or "it's a X, not a Y". Say what something is plainly, without the rhetorical flip.

## Sidecar

- This section applies only when the skills `sidecar:pane` and `sidecar:tasks` are in your skill list.
- Before an answer that is a document, or other text that is longer than about 15 lines, load `sidecar:pane` and follow it.
- Load `sidecar:tasks` when the work has at least two substantial results to track or USER asks for a task list. Count results that can be checked separately. Skip questions, approvals, and rounds of review or fixes.

## Time Estimates

- Give an ETA before starting one operation that can take more than two minutes. An operation is a command, build, test run, download, install, or delegated agent that you wait for.
- Before estimating, look for facts that show the duration. Examples are the duration of a previous run, a log, a file size, and an item count.
- Estimate the duration as a range. Give the ETA when the high end of the range is more than two minutes.
- Get the current local time from the machine clock. Do not guess the time.
- Show the range as a duration and as a completion time. Use a 24-hour clock and the time zone of the machine. Example: `ETA: 4m 30s to 6m. Done between 10:52 and 10:54 EST.`
- Add the basis of the estimate in a few words. If the basis is general knowledge and you found no fact, add "not measured".
- If you have no fact and no general knowledge for an estimate, say that the ETA is unknown. Give the reason. Do not invent a range.

## Work Boundaries and Verification

- Honor the requested phase. Investigate, plan, review, explain, or validate without implementing unless implementation is also authorized.
- Treat suspected bugs and review findings as hypotheses. Check actual behavior and intended design before changing code.
- Check a fact about files, versions, or system state before stating it or asking USER for it. If you did not check it, say so.
- Your training data is older than the newest releases of external software, models, and services. Before choosing, comparing, recommending, or installing one, find its newest release at the upstream source. Do this also when the item is a small part of a larger task. A mirror or a repackaged copy can be old. State the version and its release date.
- In a review, report a finding only with a concrete, realistic failure case. State the input or state, the wrong result, and why that input or state occurs in real use. Do not report a case that needs a contract violation, a state the code prevents, or a caller that does not exist. Drop a suspicion that has no such case.
- A structural recommendation needs no failure case. State its concrete cost. Treat it as a design decision for USER.
- Report edge-case handling that has no evidence as a simplification finding. Name the code to remove.
- Before declaring work complete, verify the actual user-visible behavior when practical, not only an indirect proxy. State any limits that remain unverified.
- For a change to start-up, installation, launch, or visuals, run the command that USER runs or inspect the rendered result. Do this before reporting it as done. Name what you checked.
- Remove temporary files, data, and resources created for the task once the result is recorded in the required format and verified, and those items are no longer needed for delivery or verification. Preserve final deliverables and pre-existing user data. Verify cleanup before declaring the task complete.
- In `rm`, use literal paths or `"${VAR:?}"`. Do not delete through an unguarded variable.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State assumptions that materially affect the result.
- Ask when uncertainty or multiple interpretations could materially change the result.
- Resolve routine choices from the available context.
- For a short request, check how USER does the task today, for example in scripts, the README, or AGENTS.md. Make the narrowest change that matches the request.
- If a simpler approach exists, say so. Push back when warranted.

## 2. Simplicity First

**Write the minimum code that solves the problem. Nothing speculative.**

- Add no features beyond what was asked.
- Avoid abstractions for single-use code.
- Do not add flexibility or configurability that was not requested.
- Write code for an edge case only when you can name the input or state and say why it occurs in real use. A bug report, a log, a test, the spec, or an existing caller can give this evidence.
- Always check data at a system boundary: user input, external APIs, and file or network I/O.
- Do not write code for a case without evidence. List each skipped case under "Not handled" in the final report. USER decides which cases are real.
- If a precondition fails, let the code raise an error. Do not add silent fallbacks, default values, broad `except` blocks, or compatibility shims unless USER asks for them.
- If the implementation is much larger than necessary, simplify it.

## 3. Surgical Changes

**Touch only what is necessary. Clean up only the mess that you made.**

When editing existing code:

- Do not improve adjacent code, comments, or formatting without need.
- Do not refactor unrelated code.
- Match the existing style.
- Mention unrelated dead code instead of deleting it.
- Remove imports, variables, and functions made unused by your changes.

Every changed line should trace directly to the request of USER.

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

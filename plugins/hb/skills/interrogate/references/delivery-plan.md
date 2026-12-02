# Delivery plan

Use this file when the frontier is empty. The frontier is empty when each design decision has an answer, an explicit delegation, or an explicit deferral.

## Settle the delivery

The plan must state two delivery items:

- **End state.** Where the work ends: local changes, a commit, a push, a pull request, or a merge.
- **Executor.** Who does the work: this session, or agents that a named skill or tool starts.

Take each item from the request or the project instructions when they state it. Otherwise, ask for it on a decision card in the last round.

## Write the consolidated plan

End with one consolidated plan. Make its size fit the work. A small change needs one or two lines for each part.

Include these parts where relevant:

1. **Goal.**
2. **Chosen behavior.** Each accepted decision.
3. **Architecture and key implementation details.**
4. **Definition of done.**
5. **Delivery.** The end state and the executor.
6. **Agent workflow.** Include it only when the plan proposes agent delegation.
7. **Calls I made.** Each choice that you made without a question, with its reason.
8. **Deferred decisions and remaining unknowns.** Mark each deferred decision that blocks implementation.
9. **Not handled.** Each case that gets no handling because it has no evidence. The user can move a case from this list into the plan.

## Definition of done

For every delivery plan, put the acceptance criteria under **Definition of done**.
For each consequential outcome, state what the user can observe and how to check it.
Include existing behavior that the change must preserve.
Use a representative caller, record, or session to test the proposed criteria during planning.
Could a check pass for that example while the user still gets the wrong result?
If so, revise the check. If the expected result needs a user decision, show the example in the next question round.

## Agent workflow

When the plan proposes agent delegation, include the agent workflow. For each agent, show its role, task, and effective model. Name the inherited model when known. Mark unknown models as unknown. Show when each agent starts, which tasks run in parallel, and which tasks depend on others. Mark conditional work and state what starts it. Bring meaningful model changes to the user as design decisions.

## Ask for approval

Ask the user to choose an action after the consolidated plan. Show the actions in chat with these numbers. Repeat them in the question tool when the harness has one.

1. **Approve and execute:** Start the approved work and continue to the stated end state, when the active mode and permissions allow it. Otherwise, explain the constraint and stop.
2. **Approve and stop:** Keep the plan and start no work. Tell the user that no work is running.
3. **Give feedback:** Get the user's feedback. Revise the plan and present these actions again.

Treat free text as the user's response. An approval with added text approves the plan with that change. Say your reading in one line, then continue. If the number and the text disagree, ask which action the user wants.

After approval, do not ask again about a point that the plan settles.

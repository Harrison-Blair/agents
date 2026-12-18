# Defect decisions

Investigate a suspected defect before a decision about the fix. In chat, start with the visible failure and why it matters. Give the evidence, viable fixes and recommendation before the question.

- **Path to the failure.** Trace the actions of the user from the initial state to the failure. For code, trace calls and state changes. For other work, trace the process.
- **Effect.** Identify who can encounter the failure and what they risk. Check how often the conditions occur together in ordinary use. Cite the evidence. Distinguish measurements from estimates. Name missing evidence when the likelihood is unknown.
- **Earlier checks.** Compare the failure with the plan and its checks. Explain why a check could pass despite the failure. Name each missing criterion, error or scope change that the evidence supports. If the cause is unknown, identify the missing evidence.
- **Possible fixes.** Investigate two or three viable fixes when available. Trace each through affected callers or steps. Run a permitted [experiment](planning-agents.md#experiments) when the result could change the recommendation. Separate findings from assumptions. Name any uncertainty.
- **Comparison.** Explain how each fix prevents the failure, what changes and how to check it. Compare maintenance, design, dependencies and the cost of reversal where they matter. If only one fix works, explain why.

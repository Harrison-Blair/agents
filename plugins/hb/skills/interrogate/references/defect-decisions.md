# Defect decisions

Use this file when a defect needs a user decision. Investigate the defect before you write its decision card. Use the full card.

In the first lines of the card, name the decision and say why it matters to the user. Put the engineering or process details after those lines. End with the options and the recommendation.

Investigate these points:

- **Path to the failure.** Trace the actions of the user from the starting state to the visible failure. For code, also trace the calls and state changes that produce it. For other work, trace the process that produced the result.
- **Who it affects.** Identify who can encounter the failure and what they stand to lose. Assess how often the required conditions coincide in ordinary use. Cite the evidence and distinguish measured frequency from an estimate. If likelihood is unknown, explain what evidence is missing.
- **Why the checks passed.** Compare the failure with the plan and its checks. Explain why the previous check could pass despite the failure. If the reason is unknown, identify the missing evidence. Identify any missing criterion, implementation error, or change in scope that the evidence supports.
- **Possible fixes.** Investigate two or three viable fixes when available. Trace each fix through the affected callers or process steps. Run a focused experiment when its result could change the recommendation. Distinguish what you checked from what you inferred. State any remaining uncertainty.
- **Comparison.** For each fix, explain what changes, how it prevents the failure, and how to check it. Compare the tradeoffs that affect the choice. Consider maintenance effort, architecture, dependencies, and the cost of reversing the decision. If only one fix is viable, explain why.

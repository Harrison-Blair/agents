# Hive workspaces

## Names and models

An agent name has at most 32 characters. Hive permits 64, but Herdr refuses more than 32. If the request name is long, shorten that part of the name.
The names below are examples for the request `shop-cart`:

- Assumption check: `shop-cart-claude-assumptions` and `shop-cart-openai-assumptions`.
- Blind designs: `shop-cart-claude-design` and `shop-cart-openai-design`.
- Critic: `shop-cart-critic`. Answer check: `shop-cart-answer-check`.
- Builder: `shop-cart-builder`. Reviewer: `shop-cart-reviewer`.

Start a Claude model with `--harness claude`. Start an OpenAI model with `--harness pi`. If USER names a different harness, use that one.

## Front desk

Start each owner in a new Git worktree. Hive opens a separate Herdr workspace for that worktree.
Add these options to `hive agent spawn`:

- For an investigation or advice, use `--branch scratch/NAME --base HEAD`. Replace `NAME` with the name of the owner.
- For a change or its plan, use `--branch BRANCH --base HEAD`. Choose a new branch for the request, such as `fix/menu-focus`.

`--base HEAD` makes Hive reject a branch that already exists. If Hive cannot create the worktree, report a blocker. Do not start the owner in the workspace of the front desk.

When the [stop rules](../SKILL.md#stop) apply, use `hive agent list` to find the agents of the request.
Include the builders, helpers and reviewers of the owner. Also include each agent that you started for the owner.
Run `hive agent stop NAME` for each of those agents. Check with `hive agent list` that they stopped.
Keep the worktree and the branch.

## Owner

Wait for approval before the build starts. Combine the change in the worktree that Hive gave you. The branch of this worktree does not select a push target.

## Builders

- **One builder at a time.** Run `hive agent spawn` from your worktree without `--branch` or `--directory`. The builder works in your worktree.
- **Parallel builders.** Commit your work first. Then run `hive agent spawn --branch BRANCH-TASK --base HEAD` from your worktree for each builder. Replace `BRANCH` with your branch and `TASK` with a short name of the task, such as `fix/menu-focus-keyboard`. Hive makes a worktree for each branch.

When a parallel builder reports, run `git merge BRANCH-TASK` in your worktree. A builder that worked in your worktree has no branch to merge.
If you start a task again, use a new branch name, such as `fix/menu-focus-keyboard-again`. Hive refuses `--base` for a branch that exists.
To continue the work of a stopped builder, also a parallel one, run `hive agent spawn --directory PATH` with its checkout. Do not use `--branch` or `--base`.
`hive --json agent list` gives `harness_session_id`: the path of the session file, or an ID in the name of that file. Read it before you stop the agent. Without it, omit the line **Session** of the [failure report](owner.md#failure-report).
For a CI fix, run `hive agent spawn --directory PATH` with the checkout that `gh-fix-ci` uses for fixes.
If the front desk starts a builder instead, give it the values for the command. A builder that works alone, that makes a CI fix or that continues the work of a stopped builder gets `--directory PATH` with the absolute path of its checkout. Each other parallel builder gets `--branch BRANCH-TASK` and `--base` with the full commit of your branch.

## Reviewers and helpers

The helpers are the agents of the assumption check, the blind designs, the critic and the answer check.
Start each reviewer or helper in a new tab in the owner's workspace.
The owner runs `hive agent spawn` from that worktree without `--branch` or `--directory`.
If the front desk starts the agent instead, use `--branch BRANCH` with the branch of the owner. Omit `--base`.

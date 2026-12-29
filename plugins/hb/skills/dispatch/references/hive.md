# Hive workspaces

## Front desk

Start each owner in a new Git worktree. Hive opens a separate Herdr workspace for that worktree.
Add these options to `hive agent spawn`:

- For an investigation or advice, use `--branch scratch/NAME --base HEAD`. Replace `NAME` with the name of the owner.
- For a change or its plan, use `--branch BRANCH --base HEAD`. Choose a new branch for the request, such as `fix/menu-focus`.

`--base HEAD` makes Hive reject a branch that already exists. If Hive cannot create the worktree, report a blocker. Do not start the owner in the workspace of the front desk.

When the [stop rules](../SKILL.md#stop) apply, use `hive agent list` to find the agents of the request.
Include the builders of the owner. Also include each agent that you started for the owner.
Run `hive agent stop NAME` for each of those agents. Check with `hive agent list` that they stopped.
Keep the worktree and the branch.

## Owner

Wait for approval before the build starts. Combine the change in the worktree that Hive gave you. The branch of this worktree does not select a push target.

## Builders

- **One builder at a time.** Run `hive agent spawn` from your worktree without `--branch` or `--directory`. The builder works in your worktree.
- **Parallel builders.** Commit your work first. Then run `hive agent spawn --branch BRANCH-TASK --base HEAD` from your worktree for each builder. Replace `BRANCH` with your branch and `TASK` with a short name of the task, such as `fix/menu-focus-keyboard`. Hive makes a worktree for each branch.

When a parallel builder reports, run `git merge BRANCH-TASK` in your worktree. A builder that worked in your worktree has no branch to merge.
If you start a task again, use a new branch name, such as `fix/menu-focus-keyboard-again`. Hive refuses `--base` for a branch that exists.
For a CI fix, run `hive agent spawn --directory PATH` with the checkout that `gh-fix-ci` uses for fixes.
If the front desk starts a builder instead, give it the values for the command. A builder that works alone, also for a CI fix, gets `--directory PATH` with the absolute path of its checkout. A parallel builder gets `--branch BRANCH-TASK` and `--base` with the full commit of your branch.

## Reviewers and gap finders

Start each reviewer or gap finder in a new tab in the owner's workspace.
The owner runs `hive agent spawn` from that worktree without `--branch` or `--directory`.
If the front desk starts the agent instead, use `--branch BRANCH` with the branch of the owner. Omit `--base`.

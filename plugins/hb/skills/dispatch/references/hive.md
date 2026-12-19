# Hive workspaces

## Front desk

Start each owner in a new Git worktree. Hive opens a separate Herdr workspace for that worktree.
Add these options to `hive agent spawn`:

- For an investigation or advice, use `--branch scratch/NAME --base HEAD`. Replace `NAME` with the name of the owner.
- For a change or its plan, use `--branch BRANCH --base HEAD`. Choose a new branch for the request, such as `fix/menu-focus`.

`--base HEAD` makes Hive reject a branch that already exists. If Hive cannot create the worktree, report a blocker. Do not start the owner in the workspace of the front desk.

After a report, keep the owner and the worktree for follow-up until USER requests cleanup.

## Owner

Wait for approval before you build. Build in the worktree that Hive gave you. The branch of this worktree does not select a push target.

## Reviewers and gap finders

Start each reviewer or gap finder in a new tab in the owner's workspace.
The owner runs `hive agent spawn` from that worktree without `--branch` or `--directory`.
If the front desk starts the agent instead, use `--branch BRANCH` with the branch of the owner. Omit `--base`.

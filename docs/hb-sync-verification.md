# hb cloud sync handoff

Recorded on December 1, 2026, at 19:13 EST.

## Delivered

- [Sync helper](../scripts/hb_sync.py): checks tool snapshots, prepares a guarded
  update archive, and verifies the saved release. It uses no network access.
- [Task template](hb-sync-task.md): creates a fresh cloud task for 08:00 daily in
  `America/New_York`. Generate the complete setup prompt with:

  ```sh
  python3 -B scripts/hb_sync.py task-prompt > /tmp/hb-sync-setup.txt
  ```

- [Regression tests](../tests/test_hb_sync.py): isolated fixtures for additions,
  edits, removals, exact contents, metadata preservation, concurrent releases,
  unchanged runs, and the exported standalone helper.

The setup prompt embeds the helper. Cloud runs do not need this local checkout.

## Live publication verified

Source: [Harrison-Blair/agents at 4f259a0](https://github.com/Harrison-Blair/agents/commit/4f259a014c5efc9f641fb4476f38ea86a83503e1).

Destination: [private personal hb plugin](https://chatgpt.com/plugins/plugins_6b036036e3d48191bd12c9ea925a9380).

- Plugin ID: `plugins_6b036036e3d48191bd12c9ea925a9380`.
- Version: `1.0.2` → `1.0.3`.
- Saved release: `pluginrel_6b0f626c34448191a9f308f2030d24b4`.
- Compared 69 managed source files using their exact bytes and Git blob hashes.
- Published three edits and four additions. No removals were needed.
- Read all 71 destination files after publishing. Managed contents matched the
  source. Plugin identity, privacy, and other metadata remained unchanged.
- A second preparation returned `unchanged`, with no archive or version change.

The sync used connected GitHub and Plugin Creator tools in this interactive
session. It did not use shell networking. It excluded uncommitted working files.

## Checks

- Nine focused tests passed:
  `python3 -B -m unittest discover -s tests -p 'test_hb_sync.py' -v`.
- The removal test rejected deliberately broken deletion behavior.
- Independent review found no concrete correctness issue and exercised the
  exported helper from an isolated directory.
- The task template passed the STE linter with no hard violations.
- Repository validation could not start because `markdown_it` is unavailable.
  `skills_ref`, another required checker dependency, is also unavailable.
- Native macOS and Windows checks were not run.

## Remaining setup

This session has no general cloud-task creation tool and no connected document
session. No new task was created. No old task was inspected, paused, or removed.

Paste the generated setup prompt into a new ChatGPT Work cloud conversation
with GitHub and Plugin Creator available. The setup checks Python and archive
upload access before enabling the schedule. Inspect its creation receipt and
the first unattended run before considering recurring operation verified.

Task creation, full prompt persistence, unattended publication, and skill use in
a fresh ChatGPT conversation remain unverified.

## Not handled automatically

The helper stops on non-UTF-8 files, source symlinks, or a hosted version outside
numeric `major.minor.patch`. It also stops on incomplete reads or concurrent
releases. It preserves the current release and reports the failure.

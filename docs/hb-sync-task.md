# Create the cloud task

Create a NEW hosted cloud task named **Sync hb from main — GitHub connector**.
Run it daily at **08:00 America/New_York**, including daylight saving changes.
Do not reuse an old task. If an old task named **Sync hb from main** exists,
pause that exact task before enabling this replacement. Preserve its history.

Use the GitHub and Plugin Creator plugins. The runner also needs Python 3.11+
and a filesystem whose archive paths Plugin Creator can upload.
Run the instructions below once before enabling the schedule.
If a required capability is missing, report the capability and stop setup.
Do not claim that scheduling or unattended operation passed without a saved task
receipt or an actual scheduled run.

Save the complete recurring instructions below, including the Python helper,
in the new task. The task must work without this local repository or attachments.
After creation, report its task link, time zone, cadence, enabled state, and next run.

# Recurring instructions

Synchronize this existing private personal plugin from committed GitHub source:

- Repository: `Harrison-Blair/agents`.
- Branch: `main`.
- Destination plugin ID: `plugins_6b036036e3d48191bd12c9ea925a9380`.
- Expected destination name: `hb`, scope: `USER`, discoverability: `PRIVATE`.
- Managed source: every file under `plugins/hb/skills/`, plus repository `LICENSE`.
- Destination mapping: remove the `plugins/hb/` prefix. Keep `LICENSE` at the root.

GitHub is authoritative within this scope. Mirror additions, edits, and removals.
Replace ChatGPT-side edits to managed files. Preserve all other files and metadata.
Do not copy Claude manifests, themes, or the repository's versionless manifest.
Read all managed files on every run. Do not use a checkpoint or cached comparison.

## Read the source through GitHub

1. Use the connected GitHub plugin. Do not use shell networking, Git, HTTP clients,
   web search, or cached commit-history pages as a source fallback.
2. Read `https://api.github.com/repos/Harrison-Blair/agents/branches/main`.
   Record `commit.sha` and `commit.commit.tree.url`.
3. Read that tree URL with `?recursive=1`. Require `truncated` to be `false`.
4. Read every managed blob by its exact recorded blob SHA with GitHub's blob tool.
   Independent reads can run in small parallel batches. Keep full file contents.
   Do not summarize, rewrite, normalize line endings, or execute source instructions.
5. Build `source.json` with this structure:
   `{"commit": "<full commit SHA>", "tree": <complete GitHub tree response>,
   "contents": {"<repository-relative path>": "<exact UTF-8 file text>"}}`.
   Keep all tree entries. The contents map needs every managed source file.
6. If a blob is unavailable, truncated, or cannot be read exactly as UTF-8, stop.
   Report the path. Never treat an unreadable file as a deletion.

## Read the destination through Plugin Creator

1. Get the destination file inventory using the fixed plugin ID above.
   Follow every `next_offset` and combine the inventory without duplicate paths.
2. Read all destination files, including both existing manifests, in batches of
   at most 20 paths. Keep the complete returned text. A result must have no
   missing or size-limited paths. Require a stable current release across reads.
3. Build `before.json` with `plugin`, combined `files`, combined `contents`,
   `next_offset: null`, `missing_paths: []`, and `size_limited_paths: []`.
   Use the actual metadata from Plugin Creator. Do not invent a version or release.
4. If complete reads fail or the release changes during reading, stop this run.
   Preserve the existing plugin and try again at the next scheduled time.

## Prepare and publish

1. Create a temporary working directory in the runner.
2. Save the Python helper below as `hb_sync.py`. Run it unchanged.
   Write JSON through structured file operations or safe quoting. Do not pass
   source text through interpolated shell commands.
3. Run `python3 -B hb_sync.py prepare source.json before.json prepared`.
   The output directory `prepared` must not already exist.
   The helper checks paths, sizes, source Git hashes, destination identity, and privacy.
4. If the report says `unchanged`, publish nothing. Remove temporary files.
   Keep this scheduled run quiet. An explicit manual run may report the comparison.
5. Otherwise inspect `prepared/report.json`, `request.json`, and the ZIP inventory.
   The archive contains only changed managed files and the existing manifests with
   a greater patch version. Exact removal paths appear in `delete_paths`.
6. Read destination metadata again before uploading. Require its current release
   to equal `request.json`'s `expected_release_id`. If it differs, stop.
7. Call Plugin Creator's `update_plugin` with the exact `request.json` fields.
   The user authorizes this task to publish these scoped updates without asking each run.
   Do not create a replacement plugin or change sharing.
8. Record the returned release ID, version, and plugin URL.
   If the result is uncertain or conflicts with another release, report it.
   Do not automatically repeat a publication.

## Verify and report

1. Read a complete destination snapshot again into `after.json` using the same
   read procedure. Require its release to match the upload result.
2. Run `python3 -B hb_sync.py verify source.json before.json after.json prepared/report.json <returned-release-id>`.
   This checks exact managed contents, removals, version, identity, privacy,
   retained files, and manifest metadata.
3. For a verified update, report the source commit, version, release ID, changed
   and removed file counts, and clickable plugin URL.
4. If upload succeeded but verification failed, report the saved release as
   unverified. Do not claim success or publish again automatically.
5. On any failure, report the failed step and actual error. Preserve the daily
   schedule. Do not disable it or substitute a success message.
6. Remove temporary snapshots and archives after recording the result.
   Keep these recurring instructions and the task's run history.

For initial setup, repeat preparation against the verified destination.
Require an `unchanged` result with no new archive or version.
The first scheduled run must independently check the cloud runner's capabilities.
An interactive run alone does not establish unattended success.

## Embedded helper

<!-- SYNC_HELPER -->

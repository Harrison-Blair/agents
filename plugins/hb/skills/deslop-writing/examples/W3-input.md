# Release 0.4

The checker now reads files with Windows line endings. Before this release, it reported a false open fence at the end of such a file.

To update, run `npm install fence-checker@0.4`.

The checker does not read fences inside HTML blocks. Issue 12 tracks this limit.

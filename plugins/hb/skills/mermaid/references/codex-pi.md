# Codex and Pi terminal rendering

For a Codex PR blocker at narrow or unknown width, use a compact `text` diagram.
For example, write `Security approval → Merge` on one line and `Docs (parallel)` on another.
Put status details in the caption so the dependencies still fit after a resize.

Use a `text` fence for Git graphs in Codex 0.172.0 and Pi 1.4.0.
Both terminals showed the Mermaid source in a branch-and-merge example.

In Codex 0.172.0, draw classes with full signatures in a `text` fence.
The native renderer showed source for a single class with a 46-character method signature at 96 columns.
Pi 1.4.0 rendered that class at 96 columns and showed source at 48 columns.
If the width is narrow or unknown, use short member rows. Break the signature across lines when needed.

For example, a narrow plain-text class can keep each argument visible:

```text
ExportJob
  destination: Path
  run(
    input: Source,
    overwrite: bool
  ) -> ExportResult
```

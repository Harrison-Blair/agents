# Codex and Pi terminal rendering

For a Codex PR blocker at narrow or unknown width, use a compact `text` diagram.
For example, write `Security approval → Merge` on one line and `Docs (parallel)` on another.
Put status details in the caption so the dependencies still fit after a resize.

In Pi with the repository’s Mermaid extension and Python 3.9+, use `mermaid` fences for class diagrams and Git graphs. The extension draws a compact member list when a single class box exceeds the available width.

Use a `text` fence for Git graphs in Codex 0.172.0 or in stock Pi 1.4.0. These terminals showed source in the branch-and-merge example. Stock Pi 1.7.0 draws that Git graph vertically.

In Codex 0.172.0, draw classes with full signatures in a `text` fence.
The native renderer showed source for a single class with a 46-character method signature at 96 columns.
Without the extension, Pi 1.4.0 and 1.7.0 rendered that class at 96 columns and showed source at 48 columns.
If the width is narrow or unknown, use short member rows. Break the signature across lines when needed.

Use a `text` fence in Codex 0.172.0 and in Pi 1.5.0 for these types:
`timeline`, `gantt`, `block-beta`, `architecture-beta`, `mindmap`, `kanban`, `quadrantChart`, `xychart-beta`, `pie`, `treemap-beta`, `journey`, and `packet`.
Use a `text` fence for `treeView-beta` in Codex and Pi too. It is not in the checks above.
The two terminals showed the source of each type at 96 columns and at 48 columns. The Pi check used the Mermaid extension of the repository.

For example, a narrow plain-text class can keep each argument visible:

```text
ExportJob
  destination: Path
  run(
    input: Source,
    overwrite: bool
  ) -> ExportResult
```

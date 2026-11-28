# Claude Code rendering

When Claude Code loads this skill from the `hb` plugin, use a fenced `mermaid` block for all six diagram types.
The Claude Code manifest for `hb` declares `mermaid-render` as a dependency. Treat that dependency as available by default.

For a standalone skill installation, use Mermaid if the viewer supports it. Otherwise use the shared skill's plain-text format.

Close each fence before continuing the explanation. The plugin uses the closing fence to draw a complete diagram.
The saved transcript keeps the Mermaid source.

When the user sees source in place of a drawing, use the plain-text format from the shared skill for the affected diagram.

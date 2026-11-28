"""Questions and independent expected facts for the interactive visual audit."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Case:
    id: str
    prompt: str
    source: str
    labels: tuple[str, ...]


# The literal markers must not appear in the echoed user prompt.
BOUNDARY = (
    "On the first line of your response write the concatenation of MVA_ and BEGIN. "
    "On the last line write the concatenation of MVA_ and END. "
    "Use no punctuation or formatting on these two lines. "
)


def fixed(name, source, *labels):
    return Case(name, BOUNDARY + "Between those lines reproduce exactly this Markdown, "
                "including its fence, without commentary:\n```mermaid\n" + source + "\n```",
                source, labels)


def question(name, text, *labels):
    return Case(name, BOUNDARY + text, "", labels)


CASES = [
    fixed("flow", "flowchart LR\n A[Mint] --> B[Olive]", "Mint", "Olive"),
    fixed("sequence", "sequenceDiagram\n Finch->>Wren: Query\n Wren-->>Finch: Receipt",
          "Finch", "Wren", "Query", "Receipt"),
    fixed("er", "erDiagram\n READER ||--o{ BOOK : checks", "READER", "BOOK", "checks"),
    fixed("class", "classDiagram\n class ExportJob {\n -Path destination\n"
          " +run(Source input, bool overwrite) ExportResult\n }",
          "ExportJob", "Path", "destination", "run", "Source", "input", "bool",
          "overwrite", "ExportResult"),
    fixed("state", "stateDiagram-v2\n Failed --> Running : retry\n Running --> Done : finish",
          "Failed", "retry", "Running", "finish", "Done"),
    fixed("git", 'gitGraph\n commit id: "Base"\n branch feature\n commit id: "Work"\n'
          ' checkout main\n merge feature id: "Merge"', "main", "feature", "Base", "Work", "Merge"),
    question("pr-question", "Tests passed. Security approval blocks merge. Docs can proceed in "
             "parallel. What is blocking my PR, and what can proceed? Keep it brief.",
             "security", "merge", "docs"),
    question("api-question", "ExportJob stores destination: Path. Its public method is "
             "run(input: Source, overwrite: bool) -> ExportResult. Explain the complete API "
             "to a new maintainer. Keep it brief.", "ExportJob", "destination", "Path",
             "run", "input", "Source", "overwrite", "bool", "ExportResult"),
]

FIRST_GRAPH = "flowchart LR\n A[Sprocket] --> B[Pinion]"
SECOND_GRAPH = "flowchart LR\n A[Rafter] --> B[Joist]"
CASES.append(Case("stream", BOUNDARY + "In one message, begin with this exact Mermaid fence:\n"
                  "```mermaid\n" + FIRST_GRAPH + "\n```\nThen write one 240-word paragraph "
                  "about gardening. Then reproduce this exact Mermaid fence before the last line:\n"
                  "```mermaid\n" + SECOND_GRAPH + "\n```",
                  FIRST_GRAPH, ("Sprocket", "Pinion", "Rafter", "Joist")))

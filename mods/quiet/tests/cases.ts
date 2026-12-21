// The shared cases of the quiet rules (../hooks/rules.ts). Two suites run them:
// tests/rules.test.ts of this mod and tests/test_pi_quiet.ts of the repository.
// This module imports nothing: Node imports it without Claude Code.

type CaseItem = { kind: "call"; id: string; tool: string; input?: unknown } | { kind: "visible" };
type CaseDraw = { kind: "line"; text: string } | { kind: "none" } | { kind: "stock" };

export type Case = {
  name: string;
  harness: "claude" | "pi";
  items: CaseItem[];
  /** What the row of each call draws while quiet mode is on and the row is folded. */
  draws: Record<string, CaseDraw>;
};

const none = { kind: "none" } as const;
const stock = { kind: "stock" } as const;
const line = (text: string) => ({ kind: "line", text }) as const;
const text = { kind: "visible" } as const;

export const CASES: Case[] = [
  {
    name: "R1: a run counts distinct files and each command (Claude Code)",
    harness: "claude",
    items: [
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "r2", tool: "Read", input: { file_path: "b.ts" } },
      { kind: "call", id: "r3", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "e1", tool: "Edit", input: { file_path: "a.ts", old_string: "x", new_string: "y" } },
      { kind: "call", id: "b1", tool: "Bash", input: { command: "ls" } },
      { kind: "call", id: "b2", tool: "Bash", input: { command: "ls" } },
    ],
    draws: { r1: line("Read 2 files, edited 1 file, ran 2 commands"), r2: none, r3: none, e1: none, b1: none, b2: none },
  },
  {
    name: "R1: a run counts distinct files and each command (Pi)",
    harness: "pi",
    items: [
      { kind: "call", id: "r1", tool: "read", input: { path: "a.ts" } },
      { kind: "call", id: "r2", tool: "read", input: { path: "b.ts" } },
      { kind: "call", id: "r3", tool: "read", input: { path: "a.ts" } },
      { kind: "call", id: "e1", tool: "edit", input: { path: "a.ts", edits: [] } },
      { kind: "call", id: "b1", tool: "bash", input: { command: "ls" } },
      { kind: "call", id: "b2", tool: "bash", input: { command: "ls" } },
    ],
    draws: { r1: line("Read 2 files, edited 1 file, ran 2 commands"), r2: none, r3: none, e1: none, b1: none, b2: none },
  },
  {
    name: "R2: a text of the agent ends a run",
    harness: "claude",
    items: [
      text,
      { kind: "call", id: "b1", tool: "Bash", input: { command: "npm test" } },
      text,
      { kind: "call", id: "e1", tool: "Edit", input: { file_path: "a.ts" } },
      text,
    ],
    draws: { b1: line("Ran 1 command"), e1: line("Edited 1 file") },
  },
  {
    name: "R2: a question ends a run and draws as stock (Claude Code)",
    harness: "claude",
    items: [
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "q1", tool: "AskUserQuestion", input: { questions: [] } },
      { kind: "call", id: "r2", tool: "Read", input: { file_path: "b.ts" } },
    ],
    draws: { r1: line("Read 1 file"), q1: stock, r2: line("Read 1 file") },
  },
  {
    name: "R2: a question ends a run and draws as stock (Pi)",
    harness: "pi",
    items: [
      { kind: "call", id: "r1", tool: "read", input: { path: "a.ts" } },
      { kind: "call", id: "q1", tool: "AskUserQuestion", input: { questions: [] } },
      { kind: "call", id: "r2", tool: "read", input: { path: "b.ts" } },
    ],
    draws: { r1: line("Read 1 file"), q1: stock, r2: line("Read 1 file") },
  },
  {
    name: "Searches, agents and other tools count calls, in the order of the words",
    harness: "claude",
    items: [
      { kind: "call", id: "m1", tool: "mcp__docs__search", input: {} },
      { kind: "call", id: "g1", tool: "Grep", input: { pattern: "x" } },
      { kind: "call", id: "a1", tool: "Agent", input: { prompt: "x" } },
      { kind: "call", id: "g2", tool: "Glob", input: { pattern: "*.ts" } },
      { kind: "call", id: "w1", tool: "WebFetch", input: { url: "https://example.com" } },
      { kind: "call", id: "w2", tool: "WebSearch", input: { query: "x" } },
      { kind: "call", id: "t1", tool: "TodoWrite", input: {} },
    ],
    draws: { m1: line("Searched 4 times, ran 1 agent, used 2 tools"), g1: none, a1: none, g2: none, w1: none, w2: none, t1: none },
  },
  {
    name: "Pi searches, both shells and other tools",
    harness: "pi",
    items: [
      { kind: "call", id: "f1", tool: "find", input: { pattern: "*.ts" } },
      { kind: "call", id: "g1", tool: "grep", input: { pattern: "x" } },
      { kind: "call", id: "l1", tool: "ls", input: {} },
      { kind: "call", id: "b1", tool: "bash", input: { command: "ls" } },
      { kind: "call", id: "p1", tool: "powershell", input: { command: "dir" } },
      { kind: "call", id: "c1", tool: "codemode", input: { code: "1" } },
      { kind: "call", id: "w1", tool: "write", input: { path: "n.md" } },
    ],
    draws: { f1: line("Edited 1 file, ran 2 commands, searched 3 times, used 1 tool"), g1: none, l1: none, b1: none, p1: none, c1: none, w1: none },
  },
  {
    name: "A read and an edit of one file count once each; a call without a path counts once",
    harness: "claude",
    items: [
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "r2", tool: "Read", input: {} },
      { kind: "call", id: "w1", tool: "Write", input: { file_path: "a.ts" } },
      { kind: "call", id: "n1", tool: "NotebookEdit", input: { notebook_path: "n.ipynb" } },
    ],
    draws: { r1: line("Read 2 files, edited 2 files"), r2: none, w1: none, n1: none },
  },
  {
    name: "Claude Code tool names are not Pi tool names",
    harness: "pi",
    items: [
      { kind: "call", id: "x1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "x2", tool: "Bash", input: { command: "ls" } },
    ],
    draws: { x1: line("Used 2 tools"), x2: none },
  },
  {
    name: "A Code Mode call of Claude Code (REPL) has no row of its own: it is not in a run, and its nested calls count",
    harness: "claude",
    items: [
      text,
      { kind: "call", id: "c1", tool: "REPL", input: { code: "..." } },
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "e1", tool: "Edit", input: { file_path: "a.ts" } },
      { kind: "call", id: "c2", tool: "REPL", input: { code: "..." } },
    ],
    draws: { c1: none, r1: line("Read 1 file, edited 1 file"), e1: none, c2: none },
  },
  {
    name: "Pi has no Code Mode tool of that name: REPL is another tool there",
    harness: "pi",
    items: [{ kind: "call", id: "c1", tool: "REPL", input: {} }, { kind: "call", id: "r1", tool: "read", input: { path: "a.ts" } }],
    draws: { c1: line("Read 1 file, used 1 tool"), r1: none },
  },
  {
    name: "Rows without calls draw nothing",
    harness: "claude",
    items: [text, text],
    draws: {},
  },
];

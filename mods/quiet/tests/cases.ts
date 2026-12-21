// The shared cases of the quiet rules (../hooks/rules.ts). Two suites run them:
// tests/rules.test.ts of this mod and tests/test_pi_quiet.ts of the repository.
// This module imports nothing: Node imports it without Claude Code.

type CaseItem = { kind: "call"; id: string; tool: string; input?: unknown } | { kind: "visible" };
type CaseDraw = { kind: "line"; count?: string; running?: string } | { kind: "none" } | { kind: "stock" };

export type Case = {
  name: string;
  harness: "claude" | "pi";
  items: CaseItem[];
  /** The calls that have not ended; each other call has ended. */
  open?: string[];
  /** What the row of each call draws while quiet mode is on and the row is folded. */
  draws: Record<string, CaseDraw>;
};

const none = { kind: "none" } as const;
const stock = { kind: "stock" } as const;
/** The lines of a run: the count line of its ended calls and the running line of its open calls. */
const line = (count: string, running?: string) => ({ kind: "line", count, ...(running === undefined ? {} : { running }) }) as const;
const running = (text: string) => ({ kind: "line", running: text }) as const;
const text = { kind: "visible" } as const;

/**
 * One step of a Runs case: set the stored rows, clear the pending rows, add pending rows, add the calls in `calls`
 * with addCall (`joined` is what each answers), end the calls in `ended`
 * (a call is open until it ends), then recompute with the
 * calls in `visible` as visible rows. `changed` is the sorted ids that recompute answers; `draws` every drawing;
 * `firsts` the first call of the run of each call that is in a run.
 */
export type RunsStep = {
  stored?: CaseItem[];
  clear?: true;
  add?: CaseItem[];
  calls?: { id: string; tool: string; input?: unknown }[];
  joined?: boolean[];
  ended?: string[];
  visible?: string[];
  changed: string[];
  draws: Record<string, CaseDraw>;
  firsts?: Record<string, string>;
};

export type RunsCase = { name: string; harness: "claude" | "pi"; steps: RunsStep[] };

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
  {
    name: "Q8 R1: the running line of the open calls goes under the count line of the ended calls (Claude Code)",
    harness: "claude",
    items: [
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "r2", tool: "Read", input: { file_path: "b.ts" } },
      { kind: "call", id: "b1", tool: "Bash", input: { command: "sleep 15" } },
    ],
    open: ["b1"],
    draws: { r1: line("Read 2 files", "Running 1 command…"), r2: none, b1: none },
  },
  {
    name: "Q8 R1: a run with only open calls draws the running line alone (Pi)",
    harness: "pi",
    items: [
      { kind: "call", id: "r1", tool: "read", input: { path: "a.ts" } },
      { kind: "call", id: "b1", tool: "bash", input: { command: "sleep 10" } },
      { kind: "call", id: "b2", tool: "bash", input: { command: "sleep 10" } },
    ],
    open: ["r1", "b1", "b2"],
    draws: { r1: running("Reading 1 file, running 2 commands…"), b1: none, b2: none },
  },
  {
    name: "Q8 R1: the running line counts as the count line: distinct paths for reads and edits, calls for the rest",
    harness: "claude",
    items: [
      { kind: "call", id: "b1", tool: "Bash", input: { command: "ls" } },
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "r2", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "w1", tool: "Write", input: { file_path: "n.md" } },
      { kind: "call", id: "e1", tool: "Edit", input: { file_path: "a.ts" } },
      { kind: "call", id: "g1", tool: "Grep", input: { pattern: "x" } },
      { kind: "call", id: "f1", tool: "WebFetch", input: { url: "https://example.com" } },
      { kind: "call", id: "s1", tool: "Glob", input: { pattern: "*" } },
    ],
    open: ["r1", "r2", "w1", "e1", "g1", "f1"],
    draws: { b1: line("Ran 1 command, searched 1 time", "Reading 1 file, editing 2 files, running 2 searches…"), r1: none, r2: none, w1: none, e1: none, g1: none, f1: none, s1: none },
  },
  {
    name: "Q8 R5: every tool gets the running line: an agent and an MCP tool; one search takes the singular",
    harness: "claude",
    items: [
      { kind: "call", id: "a1", tool: "Agent", input: { prompt: "x" } },
      { kind: "call", id: "m1", tool: "mcp__docs__search", input: {} },
      { kind: "call", id: "g1", tool: "Grep", input: { pattern: "x" } },
    ],
    open: ["a1", "m1", "g1"],
    draws: { a1: running("Running 1 search, running 1 agent, using 1 tool…"), m1: none, g1: none },
  },
  {
    name: "Q8 R5: Poll of Claude Code (it waits for a dispatched script) has no row of its own and does not count, open or ended",
    harness: "claude",
    items: [
      { kind: "call", id: "x1", tool: "REPL", input: { code: "..." } },
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "x2", tool: "REPL", input: { code: "..." } },
      { kind: "call", id: "p1", tool: "Poll", input: {} },
      { kind: "call", id: "p2", tool: "Poll", input: {} },
      { kind: "call", id: "b1", tool: "Bash", input: { command: "sleep 10" } },
    ],
    open: ["p2"],
    draws: { x1: none, r1: line("Read 1 file, ran 1 command"), x2: none, p1: none, p2: none, b1: none },
  },
  {
    name: "Q8 R5: an open question draws as stock, and an open REPL call has no line of its own",
    harness: "claude",
    items: [
      { kind: "call", id: "c1", tool: "REPL", input: { code: "..." } },
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "q1", tool: "AskUserQuestion", input: { questions: [] } },
    ],
    open: ["c1", "q1"],
    draws: { c1: none, r1: line("Read 1 file"), q1: stock },
  },
  {
    name: "Q11: a tool with the name of an Object member counts as a tool (Claude Code)",
    harness: "claude",
    items: [
      { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } },
      { kind: "call", id: "t1", tool: "toString", input: {} },
      { kind: "call", id: "t2", tool: "constructor", input: {} },
    ],
    draws: { r1: line("Read 1 file, used 2 tools"), t1: none, t2: none },
  },
  {
    name: "Q11: a tool with the name of an Object member counts as a tool, ended or open (Pi)",
    harness: "pi",
    items: [
      { kind: "call", id: "t1", tool: "toString", input: {} },
      { kind: "call", id: "t2", tool: "__proto__", input: {} },
    ],
    open: ["t2"],
    draws: { t1: line("Used 1 tool", "Using 1 tool…"), t2: none },
  },
];

const bash = (id: string): CaseItem => ({ kind: "call", id, tool: "Bash", input: { command: "ls" } });

export const RUNS_CASES: RunsCase[] = [
  {
    name: "A call that the transcript does not hold yet joins the end; once stored, it counts once",
    harness: "claude",
    steps: [
      { stored: [text, bash("b1")], ended: ["b1"], changed: ["b1"], draws: { b1: line("Ran 1 command") } },
      { add: [bash("b2")], ended: ["b2"], changed: ["b1", "b2"], draws: { b1: line("Ran 2 commands"), b2: none } },
      { stored: [text, bash("b1"), bash("b2"), text], changed: [], draws: { b1: line("Ran 2 commands"), b2: none } },
    ],
  },
  {
    name: "A pending text ends the run, and a cleared pending call stops counting",
    harness: "claude",
    steps: [
      { stored: [text, bash("b1")], add: [text, bash("b2")], ended: ["b1", "b2"], changed: ["b1", "b2"], draws: { b1: line("Ran 1 command"), b2: line("Ran 1 command") } },
      { clear: true, changed: ["b2"], draws: { b1: line("Ran 1 command") } },
    ],
  },
  {
    name: "Calls that draw as a visible row (a group that is not calls-only) end the run and draw nothing of their own",
    harness: "claude",
    steps: [
      {
        stored: [text, { kind: "call", id: "r1", tool: "Read", input: { file_path: "a" } }, { kind: "call", id: "e1", tool: "Edit", input: { file_path: "a" } }],
        ended: ["r1", "e1"],
        changed: ["e1", "r1"],
        draws: { r1: line("Read 1 file, edited 1 file"), e1: none },
      },
      { visible: ["r1"], changed: ["e1", "r1"], draws: { e1: line("Edited 1 file") } },
    ],
  },
  {
    name: "A call without a row of its own is not the first call of a run",
    harness: "claude",
    steps: [
      {
        stored: [text, { kind: "call", id: "x1", tool: "REPL" }, { kind: "call", id: "r1", tool: "Read", input: { file_path: "a" } }, { kind: "call", id: "e1", tool: "Edit", input: { file_path: "a" } }],
        ended: ["x1", "r1", "e1"],
        changed: ["e1", "r1", "x1"],
        draws: { x1: none, r1: line("Read 1 file, edited 1 file"), e1: none },
        firsts: { r1: "r1", e1: "r1" },
      },
    ],
  },
  {
    name: "Pi: a row that Pi draws before its message joins the end of the run",
    harness: "pi",
    steps: [
      { stored: [text, { kind: "call", id: "b1", tool: "bash" }], ended: ["b1"], changed: ["b1"], draws: { b1: line("Ran 1 command") } },
      { add: [{ kind: "call", id: "r1", tool: "read", input: { path: "a" } }], ended: ["r1"], changed: ["b1", "r1"], draws: { b1: line("Read 1 file, ran 1 command"), r1: none } },
    ],
  },
  {
    name: "Q8 R3: the end of a call moves it from the running line to the count line, and only the first row changes",
    harness: "claude",
    steps: [
      {
        stored: [text, { kind: "call", id: "r1", tool: "Read", input: { file_path: "a.ts" } }, { kind: "call", id: "r2", tool: "Read", input: { file_path: "b.ts" } }, bash("b1")],
        ended: ["r1", "r2"],
        changed: ["b1", "r1", "r2"],
        draws: { r1: line("Read 2 files", "Running 1 command…"), r2: none, b1: none },
      },
      { ended: ["b1"], changed: ["r1"], draws: { r1: line("Read 2 files, ran 1 command"), r2: none, b1: none } },
      { ended: ["b1"], changed: [], draws: { r1: line("Read 2 files, ran 1 command"), r2: none, b1: none } },
    ],
  },
  {
    name: "Q8 R1a: a call is open from its first row: a pending call whose input streams counts in the running line",
    harness: "claude",
    steps: [
      { stored: [text, bash("b1")], ended: ["b1"], changed: ["b1"], draws: { b1: line("Ran 1 command") } },
      { add: [{ kind: "call", id: "w1", tool: "Write" }], changed: ["b1", "w1"], draws: { b1: line("Ran 1 command", "Editing 1 file…"), w1: none } },
    ],
  },
  {
    name: "Q8 R1a: the open first call of a run keeps the lines of the run (Pi sequential batch)",
    harness: "pi",
    steps: [
      {
        add: [{ kind: "call", id: "b1", tool: "bash" }, { kind: "call", id: "t1", tool: "sidecar_tabs" }, { kind: "call", id: "b2", tool: "bash" }],
        changed: ["b1", "b2", "t1"],
        draws: { b1: running("Running 2 commands, using 1 tool…"), t1: none, b2: none },
      },
      { ended: ["b1"], changed: ["b1"], draws: { b1: line("Ran 1 command", "Running 1 command, using 1 tool…"), t1: none, b2: none } },
    ],
  },
  {
    name: "addCall: a call without a drawing joins the end; a call with a drawing does not join again",
    harness: "claude",
    steps: [
      { stored: [text, bash("b1")], ended: ["b1"], changed: ["b1"], draws: { b1: line("Ran 1 command") } },
      { calls: [{ id: "b1", tool: "Bash" }, { id: "b2", tool: "Bash" }], joined: [false, true], changed: ["b1", "b2"], draws: { b1: line("Ran 1 command", "Running 1 command…"), b2: none } },
      { calls: [{ id: "b2", tool: "Bash" }], joined: [false], changed: [], draws: { b1: line("Ran 1 command", "Running 1 command…"), b2: none } },
    ],
  },
];

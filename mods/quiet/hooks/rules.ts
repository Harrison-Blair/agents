// The rules of quiet mode, shared by the Claude Code mod and the Pi extension (pi/quiet).
// This module imports nothing, so Node runs it in the Pi tests without Claude Code or Pi.

/** The harness that draws the rows: the tool names differ. */
export type Harness = "claude" | "pi";

/** The kind of action of a tool call, in the order of the words of a count line. */
export type Category = "read" | "edit" | "command" | "search" | "agent" | "other";

/**
 * One row of the transcript in the order of the screen: a tool call, or a row
 * that stays visible (a text of the agent, a prompt or other user row, or a
 * Claude Code group that is not calls-only).
 */
export type Item =
  | { kind: "call"; id: string; tool: string; input?: unknown }
  | { kind: "visible" };

/**
 * What the row of one call draws: the lines of its run, nothing, or the stock row. The lines of a run are
 * the count line of its ended calls, then the running line of its open calls; a run draws one or both.
 * The harness draws the count line dim and the running line in its working color.
 */
export type Draw = { kind: "line"; count?: string; running?: string } | { kind: "none" } | { kind: "stock" };

const CATEGORIES: Record<Harness, Record<string, Category>> = {
  claude: {
    Read: "read",
    Edit: "edit",
    Write: "edit",
    NotebookEdit: "edit",
    Bash: "command",
    PowerShell: "command",
    Grep: "search",
    Glob: "search",
    WebSearch: "search",
    WebFetch: "search",
    Agent: "agent",
  },
  pi: {
    read: "read",
    edit: "edit",
    write: "edit",
    bash: "command",
    powershell: "command",
    grep: "search",
    find: "search",
    ls: "search",
  },
};

/** The input key that holds the path of a file, for the tools whose count is of distinct files. */
const PATH_KEYS: Record<Harness, Record<string, string>> = {
  claude: { Read: "file_path", Edit: "file_path", Write: "file_path", NotebookEdit: "notebook_path" },
  pi: { read: "path", edit: "path", write: "path" },
};

/**
 * Tools whose call has no row of its own while the rows are folded: the Code Mode tool of Claude Code (REPL) runs
 * other tools, and those nested calls draw and count as their own rows; Poll waits for a script that REPL
 * dispatched. Such a call is not in a run and does not count (the stock line of Claude Code does not count Poll).
 */
const NO_ROW: Record<Harness, ReadonlySet<string>> = { claude: new Set(["REPL", "Poll"]), pi: new Set() };

/**
 * Code Mode of Claude Code: the nested calls of a script reach the live group only when the script ends.
 * So a live group whose last call has no row of its own (REPL, or Poll that waits for a dispatched script)
 * holds a script that runs.
 */
export function holdsRunningScript(harness: Harness, calls: ReadonlyArray<{ tool: string }>, isActive: boolean): boolean {
  const last = calls[calls.length - 1];
  return isActive && last !== undefined && NO_ROW[harness].has(last.tool);
}

/**
 * The animated icon before a running line: the frames of the working spinner of each harness, and the time of one
 * frame. Claude Code: the glyphs of its turn spinner without ✳, which Windows draws as a color emoji, and the glyph
 * that stays while the viewer asks for less motion.
 * Pi: the braille frames of its Working loader (pi-tui Loader).
 */
export const SPINNER = {
  claude: { frames: ["·", "✢", "✶", "✻", "✽", "✻", "✶", "✢"], ms: 120, still: "✻" },
  pi: { frames: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], ms: 80 },
};

/** The description of the command /quiet in both harnesses. */
export const COMMAND_DESCRIPTION = "Fold each run of tool rows into one count line (toggle; ctrl+o shows all)";

/** The notice of the command /quiet after a toggle: the new state of quiet mode. */
export const toggleNotice = (quiet: boolean) => (quiet ? "Quiet on" : "Quiet off");

/** The question tool has this name in both harnesses (Pi: pi/ask-user-question). */
const QUESTION_TOOL = "AskUserQuestion";

const ORDER: readonly Category[] = ["read", "edit", "command", "search", "agent", "other"];

type Words = Record<Category, [verb: string, one: string, many: string]>;

const WORDS: Words = {
  read: ["read", "file", "files"],
  edit: ["edited", "file", "files"],
  command: ["ran", "command", "commands"],
  search: ["searched", "time", "times"],
  agent: ["ran", "agent", "agents"],
  other: ["used", "tool", "tools"],
};

const RUNNING_WORDS: Words = {
  read: ["reading", "file", "files"],
  edit: ["editing", "file", "files"],
  command: ["running", "command", "commands"],
  search: ["running", "search", "searches"],
  agent: ["running", "agent", "agents"],
  other: ["using", "tool", "tools"],
};

// Only an own key counts: a tool can have the name of a member of Object ("toString").
function categoryOf(harness: Harness, tool: string): Category {
  return Object.hasOwn(CATEGORIES[harness], tool) ? CATEGORIES[harness][tool]! : "other";
}

/** True for a call that never joins a run: its row draws as stock. */
export function isQuestion(tool: string): boolean {
  return tool === QUESTION_TOOL;
}

/** The file path of a read or an edit, or undefined when the input has none. */
function pathOf(harness: Harness, tool: string, input: unknown): string | undefined {
  const key = PATH_KEYS[harness][tool];
  if (key === undefined || typeof input !== "object" || input === null) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" && value !== "" ? value : undefined;
}

type Call = { id: string; tool: string; input?: unknown };

/**
 * The count line of the ended calls of a run: "Read 2 files, edited 1 file, ran 2 commands".
 * Reads and edits count distinct paths (a call without a path counts once);
 * the other categories count calls.
 */
function countLine(harness: Harness, calls: readonly Call[]): string {
  return phrase(harness, calls, WORDS);
}

/**
 * The running line of the open calls of a run, counted as the count line counts, with an ellipsis (one character,
 * as the spinner words of Claude Code): "Reading 1 file, running 2 commands…".
 */
function runningLine(harness: Harness, calls: readonly Call[]): string {
  return `${phrase(harness, calls, RUNNING_WORDS)}…`;
}

function phrase(harness: Harness, calls: readonly Call[], words: Words): string {
  const keys = new Map<Category, Set<string>>();
  for (const call of calls) {
    const category = categoryOf(harness, call.tool);
    const path = category === "read" || category === "edit" ? pathOf(harness, call.tool, call.input) : undefined;
    let set = keys.get(category);
    if (set === undefined) keys.set(category, (set = new Set()));
    set.add(path === undefined ? `call:${call.id}` : `path:${path}`);
  }
  const parts: string[] = [];
  for (const category of ORDER) {
    const count = keys.get(category)?.size ?? 0;
    if (count === 0) continue;
    const [verb, one, many] = words[category];
    parts.push(`${verb} ${count} ${count === 1 ? one : many}`);
  }
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A key of a drawing: two drawings with one key draw the same. */
export const keyOf = (draw: Draw | undefined) => (draw === undefined ? "" : draw.kind === "line" ? `line:${draw.count ?? ""}\n${draw.running ?? ""}` : draw.kind);
// A call without a row of its own (NO_ROW) is not in a run.
const hasRow = (harness: Harness, item: Item) => item.kind !== "call" || !NO_ROW[harness].has(item.tool);
/** The ids of the calls of the items. */
export const callIds = (items: readonly Item[]) => new Set(items.flatMap((item) => (item.kind === "call" ? [item.id] : [])));

/**
 * The rows of one conversation in the order of the screen, and what each call draws.
 * Both harnesses keep one: each converts its own messages to items.
 */
export class Runs {
  private stored: Item[] = [];
  private pending: Item[] = [];
  private draws = new Map<string, Draw>();
  private firsts = new Map<string, string>();
  private ended = new Set<string>();

  private readonly harness: Harness;

  constructor(harness: Harness) {
    this.harness = harness;
  }

  /** The rows that the transcript holds. */
  setStored(items: readonly Item[]): void {
    this.stored = [...items];
  }

  /** A row that the transcript does not hold yet: it joins the end. A call that the transcript holds later counts once. */
  add(item: Item): void {
    this.pending.push(item);
  }

  /**
   * A call that has no drawing yet joins the end (see add). Returns true when it joined; the caller then recomputes.
   * A call that has a drawing does not join again.
   */
  addCall(call: Call): boolean {
    if (this.draw(call.id) !== undefined) return false;
    this.add({ kind: "call", ...call });
    return true;
  }

  /** True when the harness reported the end of the call. */
  hasEnded(id: string): boolean {
    return this.ended.has(id);
  }

  /**
   * The harness reports the end of a call (a result, an error, an interrupt or an abort). A call is open until then.
   * Returns false when the call had ended before.
   */
  end(id: string): boolean {
    if (this.ended.has(id)) return false;
    this.ended.add(id);
    return true;
  }

  clearPending(): void {
    this.pending = [];
  }

  /** The calls that the transcript does not hold yet; a harness can complete their input. */
  pendingCalls(): Extract<Item, { kind: "call" }>[] {
    return this.pending.flatMap((item) => (item.kind === "call" ? [item] : []));
  }

  /** Every row in the order of the screen. */
  items(): Item[] {
    const ids = callIds(this.stored);
    return [...this.stored, ...this.pending.filter((item) => item.kind === "visible" || !ids.has(item.id))];
  }

  /** What the call draws while quiet mode is on and its row is folded; undefined for an unknown call. */
  draw(id: string): Draw | undefined {
    return this.draws.get(id);
  }

  /** The first call of the run of the call. */
  first(id: string): string | undefined {
    return this.firsts.get(id);
  }

  /**
   * Recompute the runs. The calls in `visible` draw as a visible row (a Claude Code group that is not
   * calls-only). Returns the ids of the calls whose drawing changed since the last recompute:
   * the end of a call changes the drawing of the first call of its run.
   */
  recompute(visible: ReadonlySet<string> = new Set()): string[] {
    const items = this.items().map((item): Item => (item.kind === "call" && visible.has(item.id) ? { kind: "visible" } : item));
    const open = new Set(items.flatMap((item) => (item.kind === "call" && !this.ended.has(item.id) ? [item.id] : [])));
    const firsts = new Map<string, string>();
    const next = layout(this.harness, items, open, firsts);
    const changed = [...new Set([...this.draws.keys(), ...next.keys()])].filter((id) => keyOf(this.draws.get(id)) !== keyOf(next.get(id)));
    this.draws = next;
    this.firsts = firsts;
    return changed;
  }
}

/** The ids of the calls of each run, in order. A visible row or a question ends a run. */
function runsOf(items: readonly Item[]): string[][] {
  const runs: string[][] = [];
  let open: string[] | undefined;
  for (const item of items) {
    if (item.kind === "visible" || isQuestion(item.tool)) {
      open = undefined;
      continue;
    }
    if (open === undefined) runs.push((open = []));
    open.push(item.id);
  }
  return runs;
}

/**
 * What the row of each call draws while quiet mode is on and the row is folded:
 * the first call of a run draws the lines of the run (the count line of its ended calls,
 * then the running line of the calls in `open`), each other call of the run draws nothing,
 * a question draws as stock, and a call without a row of its own (NO_ROW) draws nothing and
 * is not in a run. `firsts` gets the first call of the run of each call in a run.
 */
export function layout(harness: Harness, items: readonly Item[], open: ReadonlySet<string> = new Set(), firsts?: Map<string, string>): Map<string, Draw> {
  const calls = new Map<string, Call>();
  const draws = new Map<string, Draw>();
  const rows: Item[] = [];
  for (const item of items) {
    if (!hasRow(harness, item)) {
      draws.set((item as Extract<Item, { kind: "call" }>).id, { kind: "none" });
      continue;
    }
    rows.push(item);
    if (item.kind !== "call") continue;
    calls.set(item.id, item);
    if (isQuestion(item.tool)) draws.set(item.id, { kind: "stock" });
  }
  for (const run of runsOf(rows)) {
    const ended = run.filter((id) => !open.has(id)).map((id) => calls.get(id)!);
    const running = run.filter((id) => open.has(id)).map((id) => calls.get(id)!);
    const first: Draw = { kind: "line" };
    if (ended.length > 0) first.count = countLine(harness, ended);
    if (running.length > 0) first.running = runningLine(harness, running);
    run.forEach((id, index) => {
      draws.set(id, index === 0 ? first : { kind: "none" });
      firsts?.set(id, run[0]!);
    });
  }
  return draws;
}

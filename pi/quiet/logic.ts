// Pi quiet mode: the run tracker, the stored choice and the command /quiet, free of Pi imports so CI tests them with Node alone.
// index.ts connects the tracker to the session events and to the tool rows.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { callIds, COMMAND_DESCRIPTION, type Draw, type Item, keyOf, Runs, SPINNER, toggleNotice } from "../../mods/quiet/hooks/rules.ts";


// The parts of Pi's messages and entries that the tracker reads.
type Content = { type: string; text?: string; id?: string; name?: string; arguments?: unknown };
export type PiMessage = { role: string; content?: string | Content[]; display?: boolean; toolCallId?: string; stopReason?: string };
export type PiEntry = { type: string; message?: PiMessage; display?: boolean };
export type ToolStart = { toolCallId: string; toolName: string; args: unknown; parentToolCallId?: string };
export type ToolEnd = { toolCallId: string; parentToolCallId?: string };

/** The rows of one message in the order of the screen: Pi draws the text of an assistant message above its tool rows. */
function itemsOfMessage(message: PiMessage): Item[] {
  switch (message.role) {
    case "assistant": {
      const content = Array.isArray(message.content) ? message.content : [];
      const items: Item[] = [];
      if (content.some((part) => part.type === "text" && (part.text ?? "").trim() !== "")) items.push({ kind: "visible" });
      for (const part of content) {
        if (part.type === "toolCall" && part.id !== undefined && part.name !== undefined) {
          items.push({ kind: "call", id: part.id, tool: part.name, input: part.arguments });
        }
      }
      return items;
    }
    case "toolResult":
    case "system":
      return [];
    case "custom":
      return message.display ? [{ kind: "visible" }] : [];
    default:
      // user, bashExecution, compactionSummary, branchSummary
      return [{ kind: "visible" }];
  }
}

/**
 * The calls that a message ends: the call of a tool result, and each call of an assistant message that stopped
 * with an abort or an error (Pi then draws an error result for each of its calls).
 */
function endedOfMessage(message: PiMessage): string[] {
  if (message.role === "toolResult") return message.toolCallId === undefined ? [] : [message.toolCallId];
  if (message.role !== "assistant" || (message.stopReason !== "aborted" && message.stopReason !== "error")) return [];
  return [...callIds(itemsOfMessage(message))];
}

/**
 * The entries in the order of the screen after a compaction (session_compact). The model context starts with
 * the summary, but Pi draws the summary below the rows that the compaction keeps.
 */
export function compactedEntries(entries: readonly PiEntry[]): PiEntry[] {
  return entries[0]?.type === "compaction" ? [...entries.slice(1), entries[0]] : [...entries];
}

/** The rows of the entries that Pi draws for a session (sessionManager.buildContextEntries()). */
export function itemsOfEntries(entries: readonly PiEntry[]): Item[] {
  const items: Item[] = [];
  for (const entry of entries) {
    if (entry.type === "message" && entry.message) items.push(...itemsOfMessage(entry.message));
    else if (entry.type === "custom_message" && entry.display) items.push({ kind: "visible" });
    else if (entry.type === "compaction" || entry.type === "branch_summary") items.push({ kind: "visible" });
  }
  return items;
}

// A live row on the screen: the row state object of Pi (context.state) is its key.
type Row = { id: string; invalidate: () => void; expanded: boolean; shown?: string };

/** A clock: calls `fn` every `ms` milliseconds until the returned function is called. */
export type Every = (ms: number, fn: () => void) => () => void;

// The clock of Node. It does not keep the process alive.
const every: Every = (ms, fn) => {
  const timer = setInterval(fn, ms);
  timer.unref();
  return () => clearInterval(timer);
};

/** The flags of a render context that tell a row of the screen from a row of the HTML export. */
export type RenderFlags = { executionStarted: boolean; argsComplete: boolean };

/**
 * The runs of the session and the tool rows on the screen. Each tool row asks the
 * tracker what to draw; when an answer changes (a run grows, a toggle, a click),
 * the tracker calls the invalidate function of that row.
 *
 * Pi gives each row one state object (context.state) for all its renders. The tracker
 * reads the flags of the first render of each new state object. Pi 1.10.0 creates a row
 * of the screen with executionStarted and argsComplete false, and renders a row of the
 * HTML export with both true. A new row of the screen owns its call, also when another
 * row owned it before (Pi rebuilds the chat with new rows). A row of the export, and a
 * row that lost its call, draw as stock and do not change the tracker.
 */
export class Tracker {
  quiet: boolean;
  private committed: Item[] = [];
  private streaming: Item[] = [];
  private runs = new Runs("pi");
  private rows = new Map<object, Row>();
  private owners = new Map<string, object>();
  // State objects of export rows and of rows that lost their call.
  private others = new WeakSet<object>();
  // The icon of the running lines: the frame in view, and the clock that runs while a row draws a running line.
  private frame = 0;
  // Calls that no message held at the end of their turn (a call id that changed while the call streamed): their rows draw nothing.
  private orphans = new Set<string>();
  private stopClock: (() => void) | undefined;
  private readonly every: Every;
  /** True while a tick of the icon redraws the rows: only the icon changed, so a row need not draw its stock parts again. */
  ticking = false;

  constructor(quiet = false, clock: Every = every) {
    this.quiet = quiet;
    this.every = clock;
  }

  /** The frame of the icon before each running line. */
  icon(): string {
    return SPINNER.pi.frames[this.frame]!;
  }

  /**
   * A session starts, or the branch changes, or a compaction ends: the rows on the screen are these entries.
   * Rows of calls that the entries do not hold stop counting. Each call of the entries has ended, also one
   * without its result on this branch: Pi blocks /tree while a batch runs, and compacts only between batches
   * (a manual compaction aborts the run first).
   */
  reset(entries: readonly PiEntry[]): void {
    this.committed = itemsOfEntries(entries);
    this.streaming = [];
    this.runs.clearPending();
    for (const item of this.committed) if (item.kind === "call") this.runs.end(item.id);
    const ids = callIds(this.committed);
    for (const [id, state] of [...this.owners]) {
      if (!ids.has(id)) this.retire(id, state);
    }
    this.update();
  }

  /** An assistant message streams: its text and its tool calls so far. */
  messageUpdate(message: PiMessage): void {
    if (message.role !== "assistant") return;
    this.streaming = itemsOfMessage(message);
    this.update();
  }

  messageEnd(message: PiMessage): void {
    this.committed.push(...itemsOfMessage(message));
    for (const id of endedOfMessage(message)) this.runs.end(id);
    if (message.role === "assistant") this.streaming = [];
    this.update();
  }

  /** A tool starts. A call that another tool made (a codemode script) has no row of its own. */
  toolStart(event: ToolStart): void {
    if (event.parentToolCallId !== undefined) return;
    if (this.runs.addCall({ id: event.toolCallId, tool: event.toolName, input: event.args })) this.update();
  }

  /** A tool ends (a result, an error, a block or an abort): its call leaves the running line. */
  toolEnd(event: ToolEnd): void {
    if (event.parentToolCallId !== undefined) return;
    if (this.runs.end(event.toolCallId)) this.update();
  }

  /**
   * The turn ends (agent_end): each call has ended. A call that no message holds is the row of a call id that changed
   * while the call streamed (it gets no tool_execution_end; Pi clears its own pending tools here): it leaves the runs.
   */
  agentEnd(): void {
    const held = callIds(this.committed);
    for (const call of this.runs.pendingCalls()) if (!held.has(call.id)) this.orphans.add(call.id);
    this.runs.clearPending();
    for (const item of this.runs.items()) if (item.kind === "call") this.runs.end(item.id);
    this.update();
  }

  setQuiet(quiet: boolean): void {
    this.quiet = quiet;
    this.update();
  }

  /**
   * True when the render belongs to the row of the call on the screen; false for a row of the export
   * and for a row that lost its call. `flags` matter only at the first render of a state object.
   */
  claim(state: object, id: string, flags: RenderFlags): boolean {
    if (this.owners.get(id) === state) return true;
    if (this.others.has(state)) return false;
    if (flags.executionStarted && flags.argsComplete) {
      this.others.add(state);
      return false;
    }
    const owner = this.owners.get(id);
    if (owner !== undefined) this.retire(id, owner);
    this.owners.set(id, state);
    return true;
  }

  owns(state: object, id: string): boolean {
    return this.owners.get(id) === state;
  }

  private retire(id: string, state: object): void {
    this.owners.delete(id);
    this.rows.delete(state);
    this.others.add(state);
  }

  /**
   * What the live row draws: called by the call renderer of the row each time Pi draws it.
   * A row that the tracker does not know yet joins the end of the session.
   */
  row(state: object, id: string, tool: string, args: unknown, expanded: boolean, invalidate: () => void): Draw {
    const row = this.rows.get(state);
    const clicked = row !== undefined && row.expanded !== expanded;
    this.rows.set(state, { id, invalidate, expanded, shown: row?.shown });
    // An orphan joins no run.
    if (!this.orphans.has(id) && this.runs.addCall({ id, tool, input: args })) {
      this.update(state);
    } else if (clicked && this.runs.first(id) === id) {
      // A click on the count line unfolds the run, a second click folds it.
      this.update(state);
    }
    const draw = this.drawOf(id);
    this.rows.get(state)!.shown = keyOf(draw);
    // Only this row can start the clock here; update() stops it.
    if (draw.kind === "line" && draw.running !== undefined) this.animate();
    return draw;
  }

  /** Whether the result of the live row draws: only when the row draws as stock. */
  showsResult(id: string): boolean {
    return this.drawOf(id).kind === "stock";
  }

  private expanded(id: string | undefined): boolean {
    const state = id === undefined ? undefined : this.owners.get(id);
    return state !== undefined && (this.rows.get(state)?.expanded ?? false);
  }

  /**
   * The first row of a run draws as stock while it is expanded (ctrl+o or a click).
   * Each other row of the run follows the first row: the fold of the run wins over its own click.
   */
  private drawOf(id: string): Draw {
    if (!this.quiet) return { kind: "stock" };
    if (this.orphans.has(id)) return { kind: "none" };
    const draw = this.runs.draw(id) ?? { kind: "stock" };
    if (draw.kind === "stock") return draw;
    return this.expanded(this.runs.first(id)) ? { kind: "stock" } : draw;
  }

  /** Recompute the runs, then invalidate each live row whose drawing changed (not the row that asks). */
  private update(asking?: object): void {
    this.runs.setStored([...this.committed, ...this.streaming]);
    this.runs.recompute();
    for (const [state, row] of [...this.rows]) {
      if (state === asking) continue;
      const draw = keyOf(this.drawOf(row.id));
      if (row.shown === undefined || row.shown === draw) continue;
      row.shown = draw;
      row.invalidate();
    }
    this.animate();
  }

  /** The live rows that draw a running line. */
  private animated(): Row[] {
    return [...this.rows.values()].filter((row) => {
      const draw = this.drawOf(row.id);
      return draw.kind === "line" && draw.running !== undefined;
    });
  }

  /** Run the clock of the icon while a live row draws a running line, and stop it when none does. */
  private animate(): void {
    const isAnimated = this.animated().length > 0;
    if (isAnimated && this.stopClock === undefined) {
      this.stopClock = this.every(SPINNER.pi.ms, () => this.tick());
    } else if (!isAnimated && this.stopClock !== undefined) {
      this.stopClock();
      this.stopClock = undefined;
    }
  }

  /** The next frame of the icon: redraw only the rows that draw a running line. */
  private tick(): void {
    this.frame = (this.frame + 1) % SPINNER.pi.frames.length;
    this.ticking = true;
    try {
      for (const row of this.animated()) row.invalidate();
    } finally {
      this.ticking = false;
    }
  }
}

/**
 * The text of the lines of a run: the count line dim, then the running line directly under it, after the frame
 * `icon` of the icon, in the accent color (the working color of Pi). `fg` is theme.fg of Pi.
 */
export function lineText(draw: Extract<Draw, { kind: "line" }>, fg: (color: "dim" | "accent", text: string) => string, icon: string): string {
  return [...(draw.count === undefined ? [] : [fg("dim", draw.count)]), ...(draw.running === undefined ? [] : [fg("accent", `${icon} ${draw.running}`)])].join("\n");
}

/** The file of the choice in the Pi agent folder (getAgentDir()). */
const quietPath = (agentDir: string) => join(agentDir, "quiet.json");

/** The stored choice: off when the file is missing. A file of another form is an error. */
export function readQuiet(agentDir: string): boolean {
  const path = quietPath(agentDir);
  if (!existsSync(path)) return false;
  const value = JSON.parse(readFileSync(path, "utf-8")) as { quiet?: unknown };
  if (typeof value?.quiet !== "boolean") throw new Error(`${path}: expected {"quiet": true} or {"quiet": false}`);
  return value.quiet;
}

export function writeQuiet(agentDir: string, quiet: boolean): void {
  mkdirSync(agentDir, { recursive: true });
  const path = quietPath(agentDir);
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify({ quiet })}\n`);
  renameSync(temp, path);
}

/**
 * The options of the command /quiet of Pi: the toggle stores the choice, redraws the rows and shows a notice.
 * `agentDir` gives the Pi agent folder (getAgentDir()).
 */
export function quietCommand(tracker: Tracker, agentDir: () => string) {
  return {
    description: COMMAND_DESCRIPTION,
    handler: async (_args: string, ctx: { ui: { notify(message: string, type: "info"): void } }) => {
      const quiet = !tracker.quiet;
      writeQuiet(agentDir(), quiet);
      tracker.setQuiet(quiet);
      ctx.ui.notify(toggleNotice(quiet), "info");
    },
  };
}

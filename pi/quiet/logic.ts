// Pi quiet mode: the run tracker and the stored choice, free of Pi imports so CI tests them with Node alone.
// index.ts connects the tracker to the session events and to the tool rows.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Draw, type Item, layout, runsOf } from "../../mods/quiet/hooks/rules.ts";


// The parts of Pi's messages and entries that the tracker reads.
type Content = { type: string; text?: string; id?: string; name?: string; arguments?: unknown };
export type PiMessage = { role: string; content?: string | Content[]; display?: boolean };
export type PiEntry = { type: string; message?: PiMessage; display?: boolean };
export type ToolStart = { toolCallId: string; toolName: string; args: unknown; parentToolCallId?: string };

/** The rows of one message in the order of the screen: Pi draws the text of an assistant message above its tool rows. */
export function itemsOfMessage(message: PiMessage): Item[] {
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

const key = (draw: Draw) => (draw.kind === "line" ? `line:${draw.text}` : draw.kind);

/**
 * The runs of the session and the tool rows on the screen. Each tool row asks the
 * tracker what to draw; when an answer changes (a run grows, a toggle, a click),
 * the tracker calls the invalidate function of that row.
 *
 * Pi gives each live row one state object (context.state) for all its renders. The
 * tracker owns a row through the state object of the first render it sees for that call
 * id. A render with another state object for a known id is a secondary render (the HTML
 * export): it draws as stock and does not change the tracker. After a session event, a
 * rebuilt row with a new state object takes the row over.
 */
export class Tracker {
  quiet: boolean;
  private committed: Item[] = [];
  private streaming: Item[] = [];
  private started: Item[] = [];
  private rows = new Map<object, Row>();
  private owners = new Map<string, object>();
  // Ids whose row the next render with a new state object takes over (after a session event).
  private open = new Set<string>();
  // Secondary renders by state object, to wake a rebuilt row after a session event.
  private others = new Map<object, { id: string; invalidate: () => void }>();
  private retired = new WeakSet<object>();
  private draws = new Map<string, Draw>();
  private firsts = new Map<string, string>();

  constructor(quiet = false) {
    this.quiet = quiet;
  }

  /**
   * A session starts, or the branch changes: the rows on the screen are these entries.
   * Rows of calls that the entries do not hold stop counting.
   */
  reset(entries: readonly PiEntry[]): void {
    this.committed = itemsOfEntries(entries);
    this.streaming = [];
    this.started = [];
    const ids = new Set(this.committed.flatMap((item) => (item.kind === "call" ? [item.id] : [])));
    for (const [id, state] of [...this.owners]) {
      if (ids.has(id)) {
        this.open.add(id);
        continue;
      }
      this.owners.delete(id);
      this.rows.delete(state);
      this.retired.add(state);
    }
    const others = [...this.others.values()].filter((other) => ids.has(other.id)).reverse();
    this.others.clear();
    this.update();
    // A row that Pi rebuilt before the event renders again and takes its id over.
    for (const other of others) other.invalidate();
  }

  /** An assistant message streams: its text and its tool calls so far. */
  messageUpdate(message: PiMessage): void {
    if (message.role !== "assistant") return;
    this.streaming = itemsOfMessage(message);
    this.update();
  }

  messageEnd(message: PiMessage): void {
    this.committed.push(...itemsOfMessage(message));
    if (message.role === "assistant") this.streaming = [];
    this.update();
  }

  /** A tool starts. A call that another tool made (a codemode script) has no row of its own. */
  toolStart(event: ToolStart): void {
    if (event.parentToolCallId !== undefined) return;
    if (this.items().some((item) => item.kind === "call" && item.id === event.toolCallId)) return;
    this.started.push({ kind: "call", id: event.toolCallId, tool: event.toolName, input: event.args });
    this.update();
  }

  setQuiet(quiet: boolean): void {
    this.quiet = quiet;
    this.update();
  }

  /** True when the render belongs to the live row of the call; false for a secondary render. */
  claim(state: object, id: string, invalidate: () => void): boolean {
    if (this.retired.has(state)) return false;
    const owner = this.owners.get(id);
    if (owner === state) {
      this.open.delete(id);
      return true;
    }
    if (owner === undefined || this.open.has(id)) {
      if (owner !== undefined) {
        this.rows.delete(owner);
        this.retired.add(owner);
      }
      this.owners.set(id, state);
      this.open.delete(id);
      this.others.delete(state);
      return true;
    }
    this.others.set(state, { id, invalidate });
    return false;
  }

  owns(state: object, id: string): boolean {
    return this.owners.get(id) === state;
  }

  /**
   * What the live row draws: called by the call renderer of the row each time Pi draws it.
   * A row that the tracker does not know yet joins the end of the session.
   */
  row(state: object, id: string, tool: string, args: unknown, expanded: boolean, invalidate: () => void): Draw {
    const row = this.rows.get(state);
    const clicked = row !== undefined && row.expanded !== expanded;
    this.rows.set(state, { id, invalidate, expanded, shown: row?.shown });
    if (!this.draws.has(id)) {
      this.started.push({ kind: "call", id, tool, input: args });
      this.update(state);
    } else if (clicked && this.firsts.get(id) === id) {
      // A click on the count line unfolds the run, a second click folds it.
      this.update(state);
    }
    const draw = this.drawOf(id);
    this.rows.get(state)!.shown = key(draw);
    return draw;
  }

  /** Whether the result of the live row draws: only when the row draws as stock. */
  showsResult(id: string): boolean {
    return this.drawOf(id).kind === "stock";
  }

  /** Every item in the order of the screen. */
  items(): Item[] {
    const items = [...this.committed, ...this.streaming];
    const known = new Set(items.flatMap((item) => (item.kind === "call" ? [item.id] : [])));
    this.started = this.started.filter((item) => item.kind === "call" && !known.has(item.id));
    return [...items, ...this.started];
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
    const draw = this.draws.get(id) ?? { kind: "stock" };
    if (draw.kind === "stock") return draw;
    return this.expanded(this.firsts.get(id)) ? { kind: "stock" } : draw;
  }

  /** Recompute the runs, then invalidate each live row whose drawing changed (not the row that asks). */
  private update(asking?: object): void {
    const items = this.items();
    this.draws = layout("pi", items);
    this.firsts = new Map(runsOf(items).flatMap((run) => run.map((id) => [id, run[0]!] as const)));
    for (const [state, row] of [...this.rows]) {
      if (state === asking) continue;
      const draw = key(this.drawOf(row.id));
      if (row.shown === undefined || row.shown === draw) continue;
      row.shown = draw;
      row.invalidate();
    }
  }
}

/** The file of the choice in the Pi agent folder (getAgentDir()). */
export const quietPath = (agentDir: string) => join(agentDir, "quiet.json");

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

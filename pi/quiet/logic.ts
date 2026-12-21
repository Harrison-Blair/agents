// Pi quiet mode: the run tracker and the stored choice, free of Pi imports so CI tests them with Node alone.
// index.ts connects the tracker to the session events and to the tool rows.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Draw, type Item, layout, runsOf } from "../../mods/quiet/hooks/rules.ts";

export { type Draw, type Item } from "../../mods/quiet/hooks/rules.ts";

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

type Row = { invalidate: () => void; expanded: boolean; shown?: string };

const key = (draw: Draw) => (draw.kind === "line" ? `line:${draw.text}` : draw.kind);

/**
 * The runs of the session and the tool rows on the screen. Each tool row asks the
 * tracker what to draw; when an answer changes (a run grows, a toggle, a click),
 * the tracker calls the invalidate function of that row.
 */
export class Tracker {
  quiet: boolean;
  private committed: Item[] = [];
  private streaming: Item[] = [];
  private started: Item[] = [];
  private rows = new Map<string, Row>();
  private draws = new Map<string, Draw>();
  private firsts = new Map<string, string>();

  constructor(quiet = false) {
    this.quiet = quiet;
  }

  /** A session starts, or the branch changes: the rows on the screen are these entries. */
  reset(entries: readonly PiEntry[]): void {
    this.committed = itemsOfEntries(entries);
    this.streaming = [];
    this.started = [];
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

  /**
   * What the row draws: called by the call renderer of the row each time Pi draws it.
   * A row that the tracker does not know yet joins the end of the session.
   */
  row(id: string, tool: string, args: unknown, expanded: boolean, invalidate: () => void): Draw {
    const row = this.rows.get(id);
    const clicked = row !== undefined && row.expanded !== expanded;
    this.rows.set(id, { invalidate, expanded, shown: row?.shown });
    if (!this.draws.has(id)) {
      this.started.push({ kind: "call", id, tool, input: args });
      this.update(id);
    } else if (clicked && this.firsts.get(id) === id) {
      // A click on the count line unfolds the run, a second click folds it.
      this.update(id);
    }
    const draw = this.drawOf(id);
    this.rows.get(id)!.shown = key(draw);
    return draw;
  }

  /** Whether the result of the row draws: only when the row draws as stock. */
  showsResult(id: string, expanded: boolean): boolean {
    const row = this.rows.get(id);
    if (row !== undefined) row.expanded = expanded;
    return this.drawOf(id).kind === "stock";
  }

  /** Every item in the order of the screen. */
  items(): Item[] {
    const items = [...this.committed, ...this.streaming];
    const known = new Set(items.flatMap((item) => (item.kind === "call" ? [item.id] : [])));
    this.started = this.started.filter((item) => item.kind === "call" && !known.has(item.id));
    return [...items, ...this.started];
  }

  private drawOf(id: string): Draw {
    if (!this.quiet || this.rows.get(id)?.expanded) return { kind: "stock" };
    const draw = this.draws.get(id) ?? { kind: "stock" };
    if (draw.kind !== "none") return draw;
    const first = this.firsts.get(id);
    return first !== undefined && this.rows.get(first)?.expanded ? { kind: "stock" } : draw;
  }

  /** Recompute the runs, then invalidate each row whose drawing changed (not the row that asks). */
  private update(asking?: string): void {
    const items = this.items();
    this.draws = layout("pi", items);
    this.firsts = new Map(runsOf(items).flatMap((run) => run.map((id) => [id, run[0]!] as const)));
    for (const [id, row] of [...this.rows]) {
      if (id === asking) continue;
      const draw = key(this.drawOf(id));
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

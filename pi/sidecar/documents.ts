// The documents of the Pi extension sidecar: the tabs, their texts, the tab in view, the kept target of a place, the
// scroll of each document, and the lines of the document in view. It imports no Pi package: index.ts gives the drawing of
// the text (drawDocument of pi/mermaid-render) and the styles. The rules come from the shared library of the mod.
import { readFile } from "node:fs/promises";
import {
  closedIn,
  isTabShape,
  isTargetOf,
  lastTopOf,
  movedIn,
  movedTop,
  type Place,
  placeTargetOf,
  renamedIn,
  restoredIn,
  screenOf,
  shownIn,
  startsOf,
  type Target,
  type TargetEvent,
  targetAfter,
} from "../../mods/sidecar/hooks/helpers.ts";
import { documentParts, type Row } from "../../mods/sidecar/hooks/list.ts";
import { placeWords } from "../../mods/sidecar/hooks/replies.ts";

// A tab: the path of its file and its title.
export type Doc = { path: string; title: string };

// The state of the documents that the session keeps (index.ts writes it as an entry of the session). `pane` is true while
// the pane beside the chat is open, and `picking` while the pane shows the list of closed documents ("+"). `dismissed` is
// true after a close of the pane beside the chat: the band does not take the documents.
export type KeptDocs = { tabs: Doc[]; shown: string; pane?: boolean; picking?: boolean; dismissed?: boolean };

// The drawing of a text for a width (drawDocument of pi/mermaid-render), and the lines of the plan table.
type Drawer = {
  text(text: string, width: number): string[];
  table(rows: Row[], width: number): string[];
};

// What the last draw of the document in view measured: the parts with their rows, the first row in view, and the rows of
// the view. `list` gives the headings on the screen from it.
type Measure = { path: string; parts: { gap: number; rows: number; heading?: string }[]; top: number; rows: number; contentRows: number };

export class Docs {
  tabs: Doc[] = [];
  shown = "";
  texts: Record<string, string> = {};
  target: Target = { path: "", line: 0, text: "", call: 0 };
  // A press on a task list covers the document in view. A show or a press on a document ends it.
  covered = false;
  // The first row in view of the document in view: the row of the last draw, after each scroll of the person. The band
  // shows one document, and a change of the tab puts the document at its top.
  private row = 0;
  private measure: Measure | undefined;
  // Whether the last draw shows the document and the place of now. A change of the tab in view, of its place, of its text,
  // or of its row makes the measure old until the next draw. A scroll still uses the bounds of the old measure.
  private isMeasured = false;

  // The full window opens or closes: the next draw measures a different surface.
  unmeasure() {
    this.isMeasured = false;
  }

  // A visit to the list of closed documents ends the kept target of a place.
  endTarget() {
    this.target = targetAfter(this.target, { kind: "end" });
  }

  keep(): KeptDocs {
    return { tabs: this.tabs, shown: this.shown };
  }

  // The tabs of a resumed session: the kept tabs whose file can be read, and the tab in view or its neighbor. The entries
  // are in the session file, and a person can edit that file: only an entry with the shape of a tab counts.
  async restore(kept: KeptDocs | undefined) {
    const tabs = Array.isArray(kept?.tabs) ? kept.tabs.filter((one) => isTabShape(one)) : [];
    const shown = typeof kept?.shown === "string" ? kept.shown : "";
    const texts: Record<string, string> = {};
    for (const one of tabs) {
      const text = await readFile(one.path, "utf8").catch(() => undefined);
      if (text !== undefined) texts[one.path] = text;
    }
    const after = restoredIn(tabs, tabs.filter((one) => texts[one.path] !== undefined), shown);
    this.tabs = after.list;
    this.shown = after.shown;
    this.texts = texts;
    this.target = targetAfter(this.target, { kind: "end" });
    this.row = 0;
    this.measure = undefined;
    // The document in view of the kept tabs is in view, also after a press on a task list.
    this.covered = false;
  }

  // A new text of a tab that is not in view leaves the measure of the tab in view.
  private change(event: TargetEvent) {
    this.target = targetAfter(this.target, event);
    if (event.kind !== "text" || event.path === this.shown) this.isMeasured = false;
  }

  // The words of a reply for a place, and the kept target. With no place, the kept target ends.
  private keepTarget(path: string, text: string, place: Place | undefined) {
    if (!place) {
      this.change({ kind: "end" });
      return "";
    }
    const { event, section } = placeTargetOf(path, text, place);
    this.change(event);
    return placeWords(section);
  }

  // A show: the tab of `doc.path` gets the title of `doc`, or a new tab comes at the right end, at its top. The document
  // comes into view. It gives the words of the reply for the place.
  show(doc: Doc, text: string, place: Place | undefined) {
    this.tabs = shownIn(this.tabs, doc);
    this.texts[doc.path] = text;
    this.select(doc.path);
    return this.keepTarget(doc.path, text, place);
  }

  // The action `view`: the tab comes into view, at its place. It gives the words of the reply for the place.
  view(path: string, place: Place | undefined) {
    this.select(path);
    return this.keepTarget(path, this.texts[path] ?? "", place);
  }

  // A tab comes into view. A different tab ends the kept target.
  // In the band, the document comes into view at its top. A kept target moves it to the target.
  select(path: string) {
    this.change({ kind: "select", path, wasTarget: this.target.path === path, shown: this.shown });
    this.shown = path;
    this.covered = false;
    this.row = 0;
  }

  // A press on a tab: the document comes into view at its top.
  press(path: string) {
    this.change({ kind: "end" });
    this.select(path);
  }

  // A close of a tab: the tab in view goes to its neighbor. In the band, each close ends the kept target, and the band goes
  // to its top, as in Claude Code. In the pane (`isInBand` false), the close of a different tab keeps the view and the
  // kept target of the tab in view.
  close(path: string, isInBand = true) {
    // A close mark of a tab that closed before the release changes nothing.
    if (!this.has(path)) return;
    const isEnd = isInBand || path === this.shown;
    const after = closedIn(this.tabs, this.shown, path);
    this.tabs = after.list;
    this.shown = after.shown;
    delete this.texts[path];
    if (isEnd) this.row = 0;
    this.change({ kind: "close", isInBand: isEnd });
  }

  // Whether the tab of `path` is open.
  has(path: string) {
    return this.tabs.some((one) => one.path === path);
  }

  // A title that starts with "Plan: " draws a plan table, so a rename of the tab in view makes the measure old.
  rename(path: string, title: string) {
    this.tabs = renamedIn(this.tabs, path, title);
    if (path === this.shown) this.isMeasured = false;
  }

  // A tab that closed during the call does not move.
  move(path: string, position: number) {
    this.tabs = movedIn(this.tabs, path, position - 1, (at) => at >= 0);
  }

  // Read the file of each tab. A file that changed gets its new text, and its kept target ends. A file that cannot be
  // read keeps its text. It gives whether a text changed.
  async read() {
    let isChanged = false;
    for (const { path } of this.tabs) {
      const text = await readFile(path, "utf8").catch(() => undefined);
      if (text === undefined || text === this.texts[path] || !this.has(path)) continue;
      this.texts[path] = text;
      this.change({ kind: "text", path, text });
      isChanged = true;
    }
    return isChanged;
  }

  // A scroll of `by` rows of the document in view by the person. The kept target ends. The bounds of the last draw apply
  // to each scroll, so the scrolls before a draw add up. It gives whether the band took the scroll.
  scroll(by: number) {
    const measure = this.measureInView();
    if (!measure) return false;
    this.change({ kind: "end" });
    this.row = movedTop(this.row, measure.contentRows, measure.rows, by);
    return true;
  }

  // The rows of the view at the last draw, or 0.
  viewRows() {
    return this.measureInView()?.rows ?? 0;
  }

  // The measure of the last draw when it is the measure of the tab in view, else undefined.
  private measureInView() {
    return this.measure?.path === this.shown ? this.measure : undefined;
  }

  // The headings on the screen and the cuts of the view, from the last draw. Undefined before the first draw of the
  // document in view.
  screen() {
    const measure = this.measureInView();
    if (!measure || !this.isMeasured) return undefined;
    return screenOf(measure.parts, measure.top, measure.rows);
  }

  // The lines of the document in view, `width` columns and `rows` rows: the parts of `documentParts` (a plan table for a
  // plan), with the empty rows above each part. The view starts at the kept target until the person scrolls, else at the
  // scroll of the person. A target near the end stops at the end. `fill` pads a line to a width.
  lines(width: number, rows: number, drawer: Drawer, fill: (line: string, width: number) => string) {
    const path = this.shown;
    const doc = this.tabs.find((one) => one.path === path);
    const text = this.texts[path];
    if (!doc || text === undefined || rows < 1 || width < 1) {
      this.measure = undefined;
      return [];
    }
    // The document has 1 empty column on each side, as in Claude Code. A band of less than 3 columns has no room for the
    // two columns: the document takes each column.
    const margin = width >= 3 ? " " : "";
    const inner = width - 2 * margin.length;
    const parts = documentParts(doc.title, text);
    const drawn = parts.map((part) => (part.kind === "table" ? drawer.table(part.rows, inner) : drawer.text(part.text, inner)));
    const gaps = parts.map((part) => part.gap);
    const starts = startsOf(gaps, drawn.map((one) => one.length)) as number[];
    const contentRows = (starts.at(-1) ?? 0) + (drawn.at(-1)?.length ?? 0);
    const last = lastTopOf(contentRows, rows);
    let top = Math.min(this.row, last);
    if (isTargetOf(this.target, path, text)) {
      const at = parts.findIndex((part) => part.kind === "text" && part.line === this.target.line);
      const part = parts[at];
      top = part && part.kind === "text" && part.heading !== undefined ? Math.min(starts[at] as number, last) : 0;
    }
    // A change of the text ends the target: the view then stays at the row of this draw.
    this.row = top;
    this.isMeasured = true;
    this.measure = {
      path,
      parts: parts.map((part, at) => ({ gap: part.gap, rows: (drawn[at] as string[]).length, ...(part.kind === "text" && part.heading !== undefined ? { heading: part.heading } : {}) })),
      top,
      rows,
      contentRows,
    };
    const all: string[] = [];
    drawn.forEach((lines, at) => {
      for (let gap = 0; gap < (gaps[at] as number); gap++) all.push("");
      all.push(...lines);
    });
    return all.slice(top, top + rows).map((line) => margin + fill(line, inner) + margin);
  }
}

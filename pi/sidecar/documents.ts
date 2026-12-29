// The documents of the Pi extension sidecar: the tabs, their texts, the tab in view, the kept target of a place, the
// scroll of each document, and the lines of the document in view. It imports no Pi package: index.ts gives the drawing of
// the text (drawDocument of pi/mermaid-render) and the styles. The rules come from the shared library of the mod.
import { readFile } from "node:fs/promises";
import {
  closedIn,
  fileOf,
  finishedIn,
  isReadTab,
  isTargetOf,
  lastTopOf,
  movedIn,
  movedTop,
  openedIn,
  type Place,
  placeTargetOf,
  type ReadTab,
  renamedIn,
  type Replaced,
  restoredIn,
  screenOf,
  seenIn,
  shownTabIn,
  startsOf,
  stayingIn,
  type Target,
  type TargetEvent,
  targetAfter,
  unreadIn,
  versionIn,
  withoutVersion,
} from "../../mods/sidecar/hooks/helpers.ts";
import { documentParts, type Row } from "../../mods/sidecar/hooks/list.ts";
import { placeWords } from "../../mods/sidecar/hooks/replies.ts";

// A document: the path of its file and its title. A tab also has the marks of the person (`ReadTab`).
export type Doc = { path: string; title: string };

// The state of the documents that the session keeps (index.ts writes it as an entry of the session). `pane` is true while
// the pane beside the chat is open, and `picking` while the pane shows the list of the documents ("+").
export type KeptDocs = { tabs: ReadTab[]; shown: string; pane?: boolean; picking?: boolean };

// The drawing of a text for a width (drawDocument of pi/mermaid-render), and the lines of the plan table.
type Drawer = {
  text(text: string, width: number): string[];
  table(rows: Row[], width: number): string[];
};

// The end of the session or of its branch: the work that waited stops there.
export class SessionEnd extends Error {}

// The life of the session on its branch: /tree starts a new one. Each wait of the extension goes through `wait`: a wait that
// ends after the life does not go on, so no late read, tick or answer changes a tab, writes an entry, or starts a program.
export class Life {
  isEnded = false;

  async wait<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } finally {
      if (this.isEnded) throw new SessionEnd("The session or its branch ended.");
    }
  }
}

// What the last draw of the document in view measured: the parts with their rows, the first row in view, and the rows of
// the view. `list` gives the headings on the screen from it.
type Measure = { path: string; parts: { gap: number; rows: number; heading?: string }[]; top: number; rows: number; contentRows: number };

export class Docs {
  tabs: ReadTab[] = [];
  shown = "";
  // The text of each file that a tab shows (`fileOf`), by its path.
  texts: Record<string, string> = {};
  target: Target = { path: "", line: 0, text: "" };
  // The first row in view of the document in view: the row of the last draw, after each scroll of the person. A change of the
  // tab puts the document at its top.
  private row = 0;
  // The row of each document at the time when it left the view: an open tab that the person chooses in "+" gets it back.
  private rows: Record<string, number> = {};
  // The count of the closes of each tab.
  private closes: Record<string, number> = {};
  private measure: Measure | undefined;
  // Whether the last draw shows the document and the place of now. A change of the tab in view, of its place, of its text,
  // or of its row makes the measure old until the next draw. A scroll still uses the bounds of the old measure.
  private isMeasured = false;
  life: Life;

  constructor(life = new Life()) {
    this.life = life;
  }

  // The full window opens or closes: the next draw measures a different surface.
  unmeasure() {
    this.isMeasured = false;
  }

  // The tab in view, or undefined with no tab.
  tabInView() {
    return this.tabs.find((one) => one.path === this.shown);
  }

  // The file of the tab in view, or "" with no tab.
  private fileInView() {
    const tab = this.tabInView();
    return tab ? fileOf(tab) : "";
  }

  // A visit to the list of the documents, or a close of the tab in view, ends the kept target of a place.
  endTarget() {
    this.target = targetAfter(this.target, { kind: "end" });
  }

  keep(): KeptDocs {
    return { tabs: this.tabs, shown: this.shown };
  }

  // The text of a file, or undefined when it cannot be read.
  private textOf(path: string) {
    return this.life.wait(readFile(path, "utf8").catch(() => undefined));
  }

  // The tabs of a resumed session with their marks: the kept tabs whose document can be read, and the tab in view or its
  // neighbor. A tab whose version in view cannot be read shows its document. The entries are in the session file, and a
  // person can edit that file: only an entry with the shape of a tab counts.
  async restore(kept: KeptDocs | undefined) {
    const tabs = Array.isArray(kept?.tabs) ? kept.tabs.filter((one) => isReadTab(one)) : [];
    const shown = typeof kept?.shown === "string" ? kept.shown : "";
    const texts: Record<string, string> = {};
    const found: ReadTab[] = [];
    for (const one of tabs) {
      const text = await this.textOf(one.path);
      if (text === undefined) continue;
      const old = one.old === undefined ? undefined : await this.textOf(one.old);
      const tab = old === undefined ? (versionIn([one], one.path, one.path)[0] as ReadTab) : one;
      texts[fileOf(tab)] = old ?? text;
      found.push(tab);
    }
    const after = restoredIn(tabs, found, shown);
    this.tabs = after.list;
    this.shown = after.shown;
    this.texts = texts;
    this.target = targetAfter(this.target, { kind: "end" });
    this.row = 0;
    this.rows = {};
    this.measure = undefined;
  }

  // A new text of a tab that is not in view leaves the measure of the tab in view.
  private change(event: TargetEvent) {
    this.target = targetAfter(this.target, event);
    if (event.kind !== "text" || event.path === this.fileInView()) this.isMeasured = false;
  }

  // A finished tab leaves when it is read and not in view: the check after each change of a tab or of the tab in view.
  private stay() {
    this.tabs = stayingIn(this.tabs, this.shown);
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

  // A show: the tab of `doc.path` gets the title of `doc`, or a new tab comes at the right end, at its top. With
  // `replaces`, the document takes the tab of that version. The document comes into view, unread. It gives the words of the
  // reply for the place.
  show(doc: Doc, text: string, place: Place | undefined, replaces?: Replaced) {
    this.tabs = shownTabIn(this.tabs, doc, replaces);
    this.texts[doc.path] = text;
    this.select(doc.path);
    return this.keepTarget(doc.path, text, place);
  }

  // The action `view`: the tab comes into view, unread, at its place. It gives the words of the reply for the place.
  view(path: string, place: Place | undefined) {
    this.tabs = unreadIn(this.tabs, path);
    this.select(path);
    return this.keepTarget(path, this.texts[path] ?? "", place);
  }

  // A tab comes into view, at its top or at the row `row`. A kept target moves it to the target. A different tab ends the
  // kept target.
  select(path: string, row = 0) {
    this.change({ kind: "select", path, wasTarget: this.target.path === path, shown: this.shown });
    this.rows[this.shown] = this.row;
    this.shown = path;
    this.row = row;
    this.stay();
  }

  // The person opens a document: it comes into view as its tab, or as a new tab. The document in view keeps its place. A
  // different one is at its top, or with `keepsRow` at the row where it left the view.
  open(doc: Doc, keepsRow = false) {
    if (!this.has(doc.path)) this.tabs = openedIn(this.tabs, doc);
    if (doc.path === this.shown) return;
    this.change({ kind: "end" });
    this.select(doc.path, keepsRow ? this.rows[doc.path] : 0);
  }

  // The person opened the document in view where it has a row: it is read.
  sight() {
    this.tabs = seenIn(this.tabs, this.shown, true);
  }

  // The person does something while the document in view is on the screen (`isOnScreen`): it is read when the last draw had
  // a row of its present text. A draw before a change of the text, or before a close of the window, does not count. It gives
  // whether a mark changed.
  seen(isOnScreen: boolean) {
    const before = this.tabs;
    const measure = this.isMeasured ? this.measureInView() : undefined;
    this.tabs = seenIn(this.tabs, this.shown, isOnScreen && measure !== undefined && measure.contentRows > 0);
    return this.tabs !== before;
  }

  // The plans of the lists after a read (`readBand`): their tabs get or lose the mark "finished". It gives whether a tab
  // changed.
  finish(plans: { finished: string[]; open: string[] }) {
    const before = this.tabs;
    this.tabs = finishedIn(this.tabs, plans);
    this.stay();
    return this.tabs !== before;
  }

  // The tab `path` shows the version `version`, with the text `text`, at its top.
  showVersion(path: string, version: string, text: string) {
    // The tab closed during the read of the file.
    if (!this.has(path)) return;
    this.tabs = versionIn(this.tabs, path, version);
    this.texts[version] = text;
    // A different tab came into view during the read: it keeps its place.
    if (path !== this.shown) {
      this.rows[path] = 0;
      return;
    }
    this.change({ kind: "end" });
    this.row = 0;
  }

  // A close of a tab: the tab in view goes to its neighbor. The close of a different tab keeps the view and the kept target
  // of the tab in view.
  close(path: string) {
    // A close mark of a tab that closed before the release changes nothing.
    if (!this.has(path)) return;
    this.closes[path] = this.closesOf(path) + 1;
    const isEnd = path === this.shown;
    const after = closedIn(this.tabs, this.shown, path);
    this.tabs = after.list;
    this.shown = after.shown;
    delete this.texts[path];
    this.stay();
    if (isEnd) {
      this.row = 0;
      this.endTarget();
    }
    this.isMeasured = false;
  }

  // The version `version` of the tab `path` is gone: the tab names it no more.
  dropVersion(path: string, version: string) {
    this.tabs = withoutVersion(this.tabs, path, version);
  }

  // The count of the closes of the tab `path`: an open that waits compares it.
  closesOf(path: string) {
    return this.closes[path] ?? 0;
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
    for (const path of this.tabs.map(fileOf)) {
      const text = await this.textOf(path);
      if (text === undefined || text === this.texts[path] || !this.tabs.some((one) => fileOf(one) === path)) continue;
      this.texts[path] = text;
      this.change({ kind: "text", path, text });
      isChanged = true;
    }
    return isChanged;
  }

  // A scroll of `by` rows of the document in view by the person. The kept target ends. The bounds of the last draw apply
  // to each scroll, so the scrolls before a draw add up.
  scroll(by: number) {
    const measure = this.measureInView();
    if (!measure) return;
    this.change({ kind: "end" });
    this.row = movedTop(this.row, measure.contentRows, measure.rows, by);
  }

  // The rows of the view at the last draw, or 0.
  viewRows() {
    return this.measureInView()?.rows ?? 0;
  }

  // The measure of the last draw when it is the measure of the tab in view, else undefined.
  private measureInView() {
    return this.measure?.path === this.fileInView() ? this.measure : undefined;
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
    const doc = this.tabInView();
    const path = this.fileInView();
    const text = this.texts[path];
    if (!doc || text === undefined || rows < 1 || width < 1) {
      this.measure = undefined;
      return [];
    }
    // The document has 1 empty column on each side, as in Claude Code. A window of less than 3 columns has no room for the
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

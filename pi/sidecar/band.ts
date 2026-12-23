// The band of task lists of the Pi extension sidecar: the read of the band folder, the state of the band, and its lines.
// It imports no Pi package, because CI installs no Pi package: index.ts connects it to Pi. The rules, the decisions and
// the layout come from the shared library of the Claude Code mod (mods/sidecar/hooks). This file only draws them.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import { firstOf, listTopAfter, pageOf } from "../../mods/sidecar/hooks/helpers.ts";
import { Docs } from "./documents.ts";
import { type Homes, Picker, type PickStyle } from "./picker.ts";
import {
  bandCommandOf,
  bandViewOf,
  type Cell,
  type Color,
  COLUMN_GAP,
  columnsOf,
  cutTo,
  GRAPHEMES,
  hideAfterRead,
  hideLineOf,
  indentIn,
  labelOf,
  type List,
  listInViewOf,
  moreTexts,
  padTo,
  partFrom,
  partOf,
  planTableOf,
  readLists,
  type Row,
  rowsInBand,
  type TableLine,
  taskLineOf,
  toggledHide,
  topCellsOf,
  type Widths,
} from "../../mods/sidecar/hooks/list.ts";

// The styles of the band. The frame has the style of the frame of the Claude Code band ("subtle").
export type Style = {
  frame(text: string): string;
  dim(text: string): string;
  bold(text: string): string;
  strikethrough(text: string): string;
  // A color of the theme, or the hex color of a company.
  color(color: Color, text: string): string;
  // The columns of a text with no style on the terminal. Pi gives visibleWidth: it can differ from cellsOf of the
  // library, so the band cuts each value to its column, and cuts and pads each line, with the measure of Pi.
  widthOf(text: string): number;
  // Pi accepts the line in `width` columns: the width of the line, and the width of the line that the overlay of Pi puts
  // over the screen, are `width` at most and agree.
  fits(line: string, width: number): boolean;
  // The lines of a Markdown document for a width: drawDocument of pi/mermaid-render. Each line is at most the width.
  document(text: string, width: number): string[];
};

// The characters of the readable part of a project key.
const NAME_CHARACTERS = 40;

// The key of a project: the last name of the working directory, with each character that is not a letter, a digit, ".",
// "_" or "-" replaced by "-" and cut after 40 characters, then "-" and 16 hex digits of the SHA-256 of the whole working
// directory. Two working directories get two keys, and a key is short enough to be one folder name.
export function projectKeyOf(cwd: string) {
  const name = [...basename(cwd).replace(/[^A-Za-z0-9._-]/g, "-")].slice(0, NAME_CHARACTERS).join("");
  return `${name}-${createHash("sha256").update(cwd).digest("hex").slice(0, 16)}`;
}

// The folder of a project: `<Pi agent folder>/sidecar/<project key>`.
export function projectFolderOf(agentDir: string, cwd: string) {
  return join(agentDir, "sidecar", projectKeyOf(cwd));
}

// The band folder of a session: `<project folder>/<session id>/band`.
export function bandFolderOf(agentDir: string, cwd: string, sessionId: string) {
  return join(projectFolderOf(agentDir, cwd), sessionId, "band");
}

// The rows that stay free of the band while a dialog has the keyboard: the 6 rows that pi/ask-user-question keeps for Pi
// (HOST_ROWS) and 10 rows of the dialog, which give a question body of 4 rows.
const DIALOG_ROWS = 16;

// The rows of the band: at most half of the terminal rows, as in Claude Code. While the pane beside the chat shows the
// documents (`isSplit`), the band takes at most a third of the rows, so the pane keeps rows for the document. While a
// dialog has the keyboard, the band takes at most a third of the rows, and less when the dialog and the other widgets
// above the prompt (`otherRows`) need the rows. Then the band can have no rows.
export function bandRowsOf(terminalRows: number, isDialog: boolean, otherRows: number, isSplit = false) {
  if (!isDialog) return Math.floor(terminalRows / (isSplit ? 3 : 2));
  return Math.max(0, Math.min(Math.floor(terminalRows / 3), terminalRows - DIALOG_ROWS - otherRows));
}

// The lists of the band folder (`readLists` of list.ts), read with the file access of Node.
function listsIn(folder: string) {
  return readLists(
    folder,
    sep,
    (one) => readdir(one, { withFileTypes: true }).then((entries) => entries.map((entry) => ({ name: entry.name, isFile: entry.isFile() }))).catch(() => []),
    (path) => readFile(path, "utf8").catch(() => undefined),
  );
}

// A piece of a line: its text, its style, and the work of a press on it.
type Piece = [text: string, paint: (text: string) => string, work?: () => void];
const asIs = (text: string) => text;

// The pieces cut to `width` columns of `widthOf`: the first characters that fit. A cut piece keeps its style and its work.
function fit(pieces: Piece[], width: number, widthOf: (text: string) => number) {
  const out: Piece[] = [];
  let room = Math.max(0, width);
  for (const [text, paint, work] of pieces) {
    if (widthOf(text) <= room) {
      out.push([text, paint, work]);
      room -= widthOf(text);
      continue;
    }
    let cut = "";
    for (const { segment } of GRAPHEMES.segment(text)) {
      if (widthOf(cut + segment) > room) break;
      cut += segment;
    }
    if (cut !== "") out.push([cut, paint, work]);
    break;
  }
  return out;
}

const paintOf = (pieces: Piece[]) => pieces.map(([text, paint]) => paint(text)).join("");

// A press target of the top line: the columns from `from` to `to`, and its work. The work keeps the path of the list
// that the band drew: a read can change the lists before the click.
type Target = { from: number; to: number; press: () => void };

// A surface that draws the band: the band above the prompt, or the window. The window is the full window of /sidecar, or
// the pane beside the chat while it shows the documents. The band and the pane draw in one frame, so each surface has its
// own press targets.
type Where = "band" | "window";

// The state of the band that Pi keeps over /reload (see index.ts).
export type Kept = { view: string; hidden: string[] | null; isExpanded: boolean };

// Escape codes for a style or a link.
const CODES = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

// A line with no escape codes.
export function plainOf(line: string) {
  return line.replace(CODES, "");
}

// A line with each escape code at a boundary between two graphemes. A code inside a grapheme moves to the end of that
// grapheme. The text and the order of the codes stay. Pi measures a full line with no codes (`visibleWidth`), but it puts
// an overlay over the screen (`compositeTuiLine`) one run between two codes at a time. A grapheme in two runs has two
// widths: for example "#", a code, U+FE0F, a code and U+20E3, or "👩", U+200D, a code and "🔬".
export function alignedToGraphemes(line: string) {
  const codes: { at: number; code: string }[] = [];
  let plain = "";
  let from = 0;
  for (const match of line.matchAll(CODES)) {
    plain += line.slice(from, match.index);
    codes.push({ at: plain.length, code: match[0] });
    from = (match.index as number) + match[0].length;
  }
  if (codes.length === 0) return line;
  plain += line.slice(from);
  let out = "";
  let next = 0;
  for (const { segment, index } of GRAPHEMES.segment(plain)) {
    while (next < codes.length && (codes[next] as { at: number }).at <= index) out += (codes[next++] as { code: string }).code;
    out += segment;
    while (next < codes.length && (codes[next] as { at: number }).at < index + segment.length) out += (codes[next++] as { code: string }).code;
  }
  while (next < codes.length) out += (codes[next++] as { code: string }).code;
  return out;
}

// The line that Pi gets: the line with its codes at grapheme boundaries, when the measure of Pi (`fits`) accepts it.
// Else the text of the line with no style, cut and padded to `width` columns.
export function finishedLine(line: string, width: number, style: { widthOf(text: string): number; fits(line: string, width: number): boolean }) {
  const aligned = alignedToGraphemes(line);
  if (style.fits(aligned, width)) return aligned;
  const plain = cutTo(plainOf(aligned), width, style.widthOf);
  return padTo(plain, width, style.widthOf);
}

// The band. `folder` is the band folder, or '' when the session has no band folder (no session file).
export class Band {
  lists: List[] = [];
  // The documents of the tool `sidecar_show`. They are tabs of the top line before the task lists.
  readonly docs = new Docs();
  // The path of the list in view.
  view = "";
  // While the band is hidden (/band), the paths of the lists at the last read, else null.
  hidden: string[] | null = null;
  // "Show completed" is on.
  isExpanded = false;
  // The first row after a scroll by the person, or null: the part around the task in focus (`partOf`), as in Claude Code.
  start: number | null = null;
  // The full window of /sidecar is open: it draws the band, and the band above the prompt draws nothing.
  isInWindow = false;
  // Whether the pane beside the chat shows the documents now: then the window is the pane. The pane shows the documents
  // and "+", and the band above the prompt shows only the task lists. index.ts gives the rule.
  isSplit: () => boolean = () => false;
  // The person or `close_pane` closed the pane beside the chat: the band shows only the task lists until a show, /sidecar or
  // `open_pane`. index.ts sets it and keeps it in the session.
  isDismissed = false;
  // The person or a call put the list of closed documents ("+") in view in the full window.
  private wantsPicker = false;
  readonly picker = new Picker();
  // A notice of the full window: it is in the place of the line of the keys until the next key.
  notice = "";
  // The press targets of the top line of each surface, the target of the last press on each surface, the lines of the
  // body, and the first row of the body at the last draw.
  private targets: Record<Where, Target[]> = { band: [], window: [] };
  private pressed: Partial<Record<Where, Target>> = {};
  private bodyLines = 0;
  private drawnStart = 0;
  // The last draw showed the band. A band that a dialog took all rows from does not take the keys.
  private isDrawn = false;

  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  keep(): Kept {
    return { view: this.view, hidden: this.hidden, isExpanded: this.isExpanded };
  }

  restore(kept: Kept) {
    ({ view: this.view, hidden: this.hidden, isExpanded: this.isExpanded } = kept);
  }

  // Whether the band shows: it has lists or documents, and /band did not hide it.
  isShown() {
    return this.hidden === null && (this.lists.length > 0 || this.bandDocs().length > 0);
  }

  // The documents of the band above the prompt: none while the pane shows them, and none after a close of that pane.
  private bandDocs() {
    return this.isSplit() || this.isDismissed ? [] : this.docs.tabs;
  }

  // The task lists of the window: the pane has none.
  private windowLists() {
    return this.isSplit() ? [] : this.lists;
  }

  // The documents and the task lists of a surface.
  private docsOf(where: Where) {
    return where === "band" ? this.bandDocs() : this.docs.tabs;
  }
  private listsOf(where: Where) {
    return where === "band" ? this.lists : this.windowLists();
  }

  // Whether the band had no row for a document at its last draw.
  isTooShort = false;

  // Read the lists and keep the view. It gives whether the band changed. While the band is hidden, a new list shows it.
  async read() {
    const isText = await this.docs.read();
    if (this.folder === "") return isText;
    const found = await listsIn(this.folder);
    const before = JSON.stringify([this.lists, this.view, this.hidden]);
    const view = listInViewOf(found, this.view, this.folder + sep);
    // A different list in view starts at the part around its task in focus.
    if (view !== this.view) this.start = null;
    this.view = view;
    if (this.hidden !== null) this.hidden = hideAfterRead(this.hidden, found.map((one) => one.path));
    this.lists = found;
    // With no task list, no list covers the document: a new list does not take the view.
    if (found.length === 0) this.docs.covered = false;
    return isText || JSON.stringify([this.lists, this.view, this.hidden]) !== before;
  }

  // What a surface shows: the document in view, else the list in view, of the documents and the lists of that surface.
  // `index` is the name in view in the top line. The pane has no lists, so no list covers its document.
  private shownView(where: Where) {
    return bandViewOf(this.docsOf(where), this.docs.shown, this.listsOf(where), this.view, this.docs.covered);
  }

  // The index of the list in view.
  private index(where: Where) {
    return Math.max(0, this.shownView(where).index - this.docsOf(where).length);
  }

  // A show puts its document in view, and shows the band again after /band hid it.
  showDocument() {
    this.hidden = null;
  }

  // The name before (`by` -1) or after (`by` 1) the name in view of the top line comes into view: a document or a list.
  step(by: number) {
    if (!this.isShown() || !this.isDrawn) return false;
    const next = this.nextName(this.shownView("band").index, by, 0, "band");
    if (next !== undefined) this.pressAt(next, "band");
    return true;
  }

  // The name before (`by` -1) or after (`by` 1) the name `index` of a top line with `shift` names before the documents.
  // At the first or the last name, it gives undefined: the key changes nothing, and the document or the list keeps its
  // scroll.
  private nextName(index: number, by: number, shift: number, where: Where) {
    const next = firstOf(index + by, shift + this.docsOf(where).length + this.listsOf(where).length, 1);
    return next === index ? undefined : next;
  }

  // A press on the name `at` of the documents and the lists: a document, else a task list.
  private pressAt(at: number, where: Where) {
    const docs = this.docsOf(where);
    if (at < docs.length) this.pressDocument((docs[at] as { path: string }).path);
    else this.pressList((this.listsOf(where)[at - docs.length] as List).path);
  }

  // A press on the tab of a document: the document comes into view at its top. A press on the document in view, or on a
  // tab that closed, changes nothing.
  private pressDocument(path: string) {
    if (!this.docs.has(path) || (path === this.docs.shown && !this.docs.covered)) return;
    this.docs.press(path);
  }

  // A press on the tab of a task list: the list comes into view, at the part around its task in focus. With documents in
  // the band, the list covers the document in view. A list that a read removed changes nothing.
  private pressList(path: string) {
    if (!this.lists.some((one) => one.path === path)) return;
    this.view = path;
    this.start = null;
    if (this.bandDocs().length > 0) this.docs.covered = true;
  }

  // A scroll of `by` rows, within the rows of the document or the list in view and the body of the last draw.
  scroll(by: number) {
    if (!this.isShown() || !this.isDrawn) return false;
    return this.scrollBody(by, "band");
  }

  private scrollBody(by: number, where: Where) {
    if (this.shownView(where).isDocument) return this.docs.scroll(by);
    const rows = rowsInBand(this.lists[this.index(where)] as List, this.isExpanded).length;
    this.start = listTopAfter(this.start ?? this.drawnStart, rows, this.bodyLines, by);
    return true;
  }

  // A scroll of one page. One page keeps two rows of the page before it.
  page(by: number) {
    return this.scroll(by * pageOf(this.pageRows("band")));
  }

  // The rows of a page of a surface: the rows of the view of the document in view, else the lines of the body of the task
  // list.
  private pageRows(where: Where) {
    return this.shownView(where).isDocument ? this.docs.viewRows() : this.bodyLines;
  }

  // A press at the column `x` and the row `y` of a surface. It gives whether the press hit a target of the top line (row
  // 0). The click after it does the work. A press on a different row forgets the target of an older press, so that a
  // drag (Pi sends no click after it) leaves no target for a later click.
  down(x: number, y: number, where: Where) {
    this.pressed[where] = y === 0 ? this.targets[where].find((one) => one.from <= x && x < one.to) : undefined;
    return this.pressed[where] !== undefined;
  }

  // The click after a press: a name puts its list in view, `+n` the next hidden list, and the control turns "Show
  // completed" on or off. The target is the target of the press, also after a redraw. It gives whether it did the work.
  click(x: number, y: number, where: Where) {
    const target = this.pressed[where];
    this.pressed[where] = undefined;
    if (target === undefined || y !== 0 || x < target.from || x >= target.to) return false;
    target.press();
    return true;
  }

  // The command /band: the line for the person.
  command(args: string) {
    const answer = bandCommandOf(args, this.lists.length, this.bandDocs().length, false);
    if (answer !== "toggle") return answer;
    this.hidden = toggledHide(this.hidden, this.lists.map((one) => one.path));
    return hideLineOf(this.hidden);
  }

  // The lines of the band, at most `width` columns wide and at most `rows` rows: the top line, the body and the bottom line.
  // While the full window is open, the band above the prompt draws nothing.
  lines(width: number, rows: number, style: Style) {
    // The pane shows the documents: the band forgets a press on a task list, so the document in view is in view again when
    // the documents come back to the band.
    if (this.isSplit()) this.docs.covered = false;
    if (this.isInWindow) return [];
    this.targets.band = [];
    const body = rows - 2;
    this.isTooShort = body < 1;
    this.isDrawn = this.isShown() && body >= 1;
    if (!this.isDrawn) return [];
    const lines = [this.topLine(this.shownView("band").index, width, style, "band"), ...this.bodyOf(width, body, style, "band"), this.bottomOf(width, style)];
    return lines.map((line) => finishedLine(line, width, style));
  }

  private bottomOf(width: number, style: Style) {
    return paintOf(fit([[`╰${"─".repeat(Math.max(0, width - 2))}╯`, style.frame]], width, style.widthOf));
  }

  // The `body` lines of the document or of the task list in view of a surface.
  private bodyOf(width: number, body: number, style: Style, where: Where) {
    if (this.shownView(where).isDocument) {
      const fill = (line: string, columns: number) => padTo(line, columns, style.widthOf);
      const drawer = { text: (text: string, columns: number) => style.document(text, columns), table: (rows: Row[], columns: number) => tableLines(rows, columns, style) };
      return this.docs.lines(width, body, drawer, fill);
    }
    const index = this.index(where);
    const list = this.lists[index] as List;
    const shown = rowsInBand(list, this.isExpanded);
    const marks = shown.map((row) => row.mark);
    const part = this.start === null ? partOf(marks, body) : partFrom(marks, body, this.start);
    if (this.start !== null) this.start = part.start;
    this.bodyLines = body;
    this.drawnStart = part.start;
    const more = moreTexts(part);
    // 4 columns are the borders.
    const inner = width - 4;
    const widths = columnsOf(shown, inner);
    const { widthOf } = style;
    const frame = (text: string): Piece => [text, style.frame];
    // The content is cut and padded to the inner width with the measure of Pi, so the right border stays in its column.
    const side = (content: Piece[]) => {
      const cut = fit(content, inner, widthOf);
      const room = Math.max(0, inner - cut.reduce((sum, [text]) => sum + widthOf(text), 0));
      return paintOf(fit([frame("│ "), ...cut, [" ".repeat(room), asIs], frame(" │")], width, widthOf));
    };
    const plain = (text: string) => side([[cutTo(text, inner, widthOf), asIs]]);
    return [
      ...(more.up === "" ? [] : [plain(more.up)]),
      ...shown.slice(part.start, part.end).map((row) => side(rowPieces(taskLineOf(row), widths, inner, style))),
      ...(more.down === "" ? [] : [plain(more.down)]),
    ];
  }

  // The full window of /sidecar: the band at full height. The top line has a "+" name before the documents: it shows
  // the list of closed documents. With no document and no task list, the list is in view.
  // The list of closed documents is in view: the person or a call put it in view, or the window has no document and no
  // task list left. The state of each event gives it, also before the next draw.
  get isPicking() {
    return this.wantsPicker || (this.docs.tabs.length === 0 && this.windowLists().length === 0);
  }

  set isPicking(isPicking: boolean) {
    this.wantsPicker = isPicking;
  }

  // The index of the name in view in the top line of the full window: 0 is "+".
  private windowIndex() {
    return this.isPicking ? 0 : this.shownView("window").index + 1;
  }

  // The list of closed documents comes into view.
  pick() {
    this.isPicking = true;
  }

  // After each event: a new visit to "+" starts the list at its top with no search text, and ends the kept target of a
  // place, as in Claude Code. It gives true for a new visit: the list then reads the store again.
  settle(wasPicking: boolean) {
    if (wasPicking || !this.hasWindow() || !this.isPicking) return false;
    this.picker.reset();
    this.docs.endTarget();
    return true;
  }

  // Whether the person sees the window: the full window is open, or the pane shows the documents.
  hasWindow() {
    return this.isInWindow || this.isSplit();
  }

  // The rows of the body of the full window in a terminal of `rows` rows: the top line, the bottom line and the line of
  // the keys take 3 rows.
  static windowBodyOf(rows: number) {
    return Math.max(0, rows - 3);
  }

  // The state of the full window for the replies of the tools, in a terminal of `rows` rows.
  windowState(rows: number) {
    const isPicking = this.isPicking;
    return { isTooShort: Band.windowBodyOf(rows) < 1, isPicking, isListInView: !isPicking && !this.shownView("window").isDocument };
  }

  // The name before (`by` -1) or after (`by` 1) the name in view of the top line of the full window comes into view.
  windowStep(by: number) {
    const next = this.nextName(this.windowIndex(), by, 1, "window");
    if (next === undefined) return;
    if (next === 0) return this.pick();
    this.isPicking = false;
    this.pressAt(next - 1, "window");
  }

  // A scroll of `by` rows in the full window, or of `by` pages (`isPage`), in a terminal of `rows` rows.
  windowScroll(by: number, isPage: boolean, homes: Homes, rows: number) {
    if (this.isPicking) return this.picker.scroll(by, isPage, this.picker.rows(this.docs.tabs, homes).length, Band.windowBodyOf(rows));
    this.scrollBody(isPage ? by * pageOf(this.pageRows("window")) : by, "window");
  }

  // The document in view, or undefined while the list of closed documents or a task list is in view.
  private documentInView() {
    return this.isPicking || !this.shownView("window").isDocument ? undefined : this.docs.shown;
  }

  // Close the document in view: its neighbor comes into view.
  closeInView() {
    const path = this.documentInView();
    if (path !== undefined) this.docs.close(path);
  }

  // Move the document in view one place to the left (`by` -1) or to the right (`by` 1).
  moveInView(by: number) {
    const path = this.documentInView();
    if (path === undefined) return;
    const at = this.docs.tabs.findIndex((one) => one.path === path);
    this.docs.move(path, Math.max(1, Math.min(this.docs.tabs.length, at + 1 + by)));
  }

  // "Show completed" turns on or off.
  toggleCompleted() {
    if (this.lists.length === 0) return;
    this.isExpanded = !this.isExpanded;
    this.start = null;
  }

  // A document of the list of closed documents comes into view as a tab.
  openChosen(doc: { path: string; title: string }, text: string) {
    this.docs.show(doc, text, undefined);
    this.isPicking = false;
  }

  // The lines of the window (the full window or the pane), `width` columns and `rows` rows: the top line, the body, the
  // bottom line, and the line of the keys.
  windowLines(width: number, rows: number, style: Style & PickStyle, homes: Homes) {
    this.targets.window = [];
    if (width < 1 || rows < 1) return [];
    const index = this.windowIndex();
    const body = Band.windowBodyOf(rows);
    // The pane draws in the same frame as the band: the band keeps its own state of the draw.
    if (!this.isSplit()) this.isDrawn = body >= 1;
    const keys = this.isPicking
      ? "Type to search · ↑↓ choose · Enter open · ←→ tab · Esc back"
      : `←→ tab · ⇧←→ move · ↑↓ PgUp PgDn scroll · x close${this.windowLists().length > 0 ? " · c completed" : ""} · Esc back`;
    const keyLine = this.notice === "" ? style.dim(cutTo(keys, width, style.widthOf)) : style.color("warning", cutTo(this.notice, width, style.widthOf));
    const top = this.topLine(index, width, style, "window");
    if (body < 1) return [top, keyLine].slice(0, rows).map((line) => finishedLine(line, width, style));
    const drawn = this.isPicking ? this.picker.lines(this.docs.tabs, homes, width, body, style) : this.bodyOf(width, body, style, "window");
    const blank = " ".repeat(width);
    const lines = [top, ...drawn, ...Array.from({ length: body - drawn.length }, () => blank), this.bottomOf(width, style), keyLine];
    return lines.map((line) => finishedLine(line, width, style));
  }

  // The top line from the cells of `topCellsOf`: the names of the lists, `+n`, the line, the control, and the corners.
  // A top line that is wider than `width` loses its last columns before the end corner. A press target is a piece that
  // the cut keeps, at the columns where it shows.
  // In the window, the first name is "+": the list of closed documents, with no close mark.
  private topLine(index: number, width: number, style: Style, where: Where) {
    const { widthOf } = style;
    const hasPlus = where === "window";
    const docs = this.docsOf(where);
    const lists = this.listsOf(where);
    const shift = hasPlus ? 1 : 0;
    const plain = docs.length + shift;
    const names = [...(hasPlus ? ["+"] : []), ...docs.map((one) => one.title), ...lists.map(labelOf)];
    const all = topCellsOf(names, plain, index, width, lists.length > 0 ? { isExpanded: this.isExpanded } : undefined);
    const cells = all.filter((cell) => !(hasPlus && cell.kind === "close" && cell.at === 0));
    const cellText = (cell: (typeof cells)[number]) =>
      cell.kind === "frame" ? cell.text : cell.kind === "close" ? " ✕" : cell.kind === "name" || cell.kind === "more" || cell.kind === "control" ? cell.label : "";
    const fill = Math.max(0, width - cells.reduce((sum, cell) => sum + widthOf(cellText(cell)), 0));
    const pieces: Piece[] = cells.map((cell) => {
      const text = cell.kind === "fill" ? "─".repeat(fill) : cellText(cell);
      if ((cell.kind === "name" || cell.kind === "more") && hasPlus && cell.at === 0) return [text, cell.kind === "name" && cell.isView ? style.bold : style.dim, () => this.pick()];
      if (cell.kind === "name" || cell.kind === "more") {
        // The press keeps the path and the kind of the name that the band drew: a read or a call can change the tabs and the
        // lists before the click.
        const isDocument = cell.at < plain;
        const path = isDocument ? (docs[cell.at - shift] as { path: string }).path : (lists[cell.at - plain] as List).path;
        const press = isDocument ? () => this.pressDocument(path) : () => this.pressList(path);
        // In the full window, a press on a name also takes the list of closed documents out of view.
        return [text, cell.kind === "name" && cell.isView ? style.bold : style.dim, hasPlus ? () => { this.isPicking = false; press(); } : press];
      }
      if (cell.kind === "close") {
        const path = (docs[cell.at - shift] as { path: string }).path;
        return [text, style.dim, () => this.docs.close(path)];
      }
      if (cell.kind === "control") return [text, style.dim, () => this.toggleCompleted()];
      return [text, style.frame];
    });
    const end = pieces.at(-1) as Piece;
    const kept = fit([...fit(pieces.slice(0, -1), width - widthOf(end[0]), widthOf), end], width, widthOf);
    let x = 0;
    for (const [text, , work] of kept) {
      if (work) this.targets[where].push({ from: x, to: x + widthOf(text), press: work });
      x += widthOf(text);
    }
    return paintOf(kept);
  }

}

// The pieces of a row of a task list between the side borders, `inner` columns: the mark, the task, the status, the
// agent, the model and the harness, as the Claude Code band draws it. Each column starts at the same column in each row,
// after `COLUMN_GAP` blank columns. A value that is too long ends with "…". The style is only on the values.
function rowPieces({ indent: whole, mark, task, columns }: TableLine, widths: Widths, inner: number, style: Style): Piece[] {
  const indent = indentIn(whole, widths, inner);
  const painted = ({ text, style: { color, bold, strikethrough, dimColor }, groups }: Cell, width: number): Piece[] => {
    const paint = (one: string) => {
      let out = dimColor ? style.dim(one) : one;
      if (strikethrough) out = style.strikethrough(out);
      if (bold) out = style.bold(out);
      return color ? style.color(color, out) : out;
    };
    const cut = cutTo(text, width, style.widthOf);
    // The groups come from the whole text: a letter keeps its color in a cut text, and "…" gets the color of the letter in
    // whose place it is.
    let at = 0;
    const values = groups?.map((one): Piece => [cut.slice(at, (at += one.text.length)), (part) => style.color(one.color, part)]) ?? [[cut, paint] as Piece];
    return [...values.filter(([part]) => part !== ""), [" ".repeat(Math.max(0, width - style.widthOf(cut))), asIs]];
  };
  const taken = widths.reduce((sum, width) => sum + (width > 0 ? width + COLUMN_GAP : 0), 0);
  const markWidth = style.widthOf(mark.text);
  const room = Math.max(0, inner - style.widthOf(indent) - markWidth - 1 - taken);
  return [
    [indent, asIs], ...painted(mark, markWidth), [" ", asIs], ...painted(task, room),
    ...columns.flatMap((cell, at): Piece[] => {
      const width = widths[at] as number;
      return width === 0 ? [] : [[" ".repeat(COLUMN_GAP), asIs], ...painted(cell, width)];
    }),
  ];
}

// The plan table of a plan document, `width` columns: a dim header row, then one row for each task line, with the marks
// and the styles of the band (`planTableOf` of list.ts).
function tableLines(rows: Row[], width: number, style: Style) {
  const { widths, header, lines } = planTableOf(rows, width);
  return [header, ...lines].map((one) => {
    const cut = fit(rowPieces(one, widths, width, style), width, style.widthOf);
    const room = Math.max(0, width - cut.reduce((sum, [text]) => sum + style.widthOf(text), 0));
    return paintOf([...cut, [" ".repeat(room), asIs]]);
  });
}

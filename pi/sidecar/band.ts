// The band of the requests above the prompt and the window of the documents of the Pi extension sidecar: the read of the band
// folder, the state, and the lines. It imports no Pi package, because CI installs no Pi package: index.ts connects it to
// Pi. The rules, the decisions and the layout come from the shared library of the Claude Code mod (mods/sidecar/hooks).
// This file only draws them.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import { listTopAfter, pageOf } from "../../mods/sidecar/hooks/helpers.ts";
import { type Doc, Docs, Life } from "./documents.ts";
import { type Homes, Picker, type PickStyle } from "./picker.ts";
import {
  bandCommandOf,
  bandLinesOf,
  type BandList,
  type BandPress,
  bandTitleOf,
  type Cell,
  cellsOf,
  type Color,
  COLUMN_GAP,
  cutTo,
  frameAt,
  framesOf,
  GRAPHEMES,
  hideAfterRead,
  hideLineOf,
  indentIn,
  type Mark,
  markAfter,
  moreTexts,
  newToRead,
  newToReadLine,
  NOTICE_BAND_LINES,
  padTo,
  partFrom,
  planTableOf,
  PLUS,
  readBand,
  type Row,
  type TableLine,
  tabLinesOf,
  toggledHide,
  UNREAD_COLOR,
  versionLineOf,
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
  // A text in the color `color` on a block of the color `background`.
  block(color: Color, background: Color, text: string): string;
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

// The lists of the band folder (`readBand` of list.ts), read with the file access of Node.
function listsIn(folder: string) {
  return readBand(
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

// A press target of a surface: the columns from `from` to `to` of the line `y`, and its work. The work keeps the path that
// the surface drew: a read can change the rows and the tabs before the click.
type Target = { y: number; from: number; to: number; press: () => void };

// A surface: the band above the prompt, or the window. The window is the full window of /sidecar, or the pane beside the
// chat while it shows the documents. The band and the pane draw in one frame, so each surface has its own press targets.
type Where = "band" | "window";

// The state of the band that Pi keeps over /reload (see index.ts).
export type Kept = { hidden: string[] | null };

// A draw of the band: its lines, and each moving icon with the row of the draw, the line of the lists, the time of the frame that
// it shows, and the time of one frame.
type Draw = { lines: string[]; icons: { row: number; line: number; at: number; ms: number }[] };

// The place of each line of `draw` in the rows `rows` of the last paint of Pi, for each line that is there. The lines follow the
// first line of the band, and each has its colors: so a text that looks like a row of the band has no place. Pi paints a tab as
// 3 spaces, and two Thai and Lao letters as their parts (NFKD).
function placesOf({ lines }: Draw, rows: readonly string[]) {
  const paintedOf = (text: string) => text.normalize("NFKD").replaceAll("\t", "   ");
  const isAt = (place: number, line: string) => paintedOf(rows[place] ?? "").startsWith(paintedOf(line));
  const places = new Map<number, number>();
  const [top] = lines;
  if (top === undefined) return places;
  let first = rows.length - 1;
  while (first >= 0 && !isAt(first, top)) first -= 1;
  if (first < 0) return places;
  for (const [row, line] of lines.entries()) if (isAt(first + row, line)) places.set(row, first + row);
  return places;
}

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

// The band and the window. `folder` is the band folder, or '' when the session has no band folder (no session file).
export class Band {
  lists: BandList[] = [];
  // The life of the session of this band on its branch: each wait of the extension goes through it.
  life = new Life();
  // The documents of the tool `sidecar_show`: the tabs of the window.
  readonly docs = new Docs(this.life);
  // The choice of "Show completed", for all lists. index.ts reads it at the start of a session and keeps it.
  isCompletedShown = false;
  // While the band is hidden (/band), the paths of the lists at the last read, else null.
  hidden: string[] | null = null;
  // The first line of the lists in view, after a scroll by the person.
  private start = 0;
  // The full window of /sidecar is open: the band above the prompt draws nothing.
  isInWindow = false;
  // Whether the pane beside the chat shows the documents now: then the window is the pane. index.ts gives the rule.
  isSplit: () => boolean = () => false;
  // Whether the window has a row for its body, by the size of the terminal of now. index.ts gives the rule.
  hasRoom: () => boolean = () => true;
  // A press in the band opens this document. index.ts brings the window on the screen.
  onOpen: (doc: Doc) => void = () => {};
  // A press on "Show completed": index.ts keeps the choice.
  onCompleted: (isCompletedShown: boolean) => void = () => {};
  // A press on a link of the version line: the tab in view shows this version. index.ts reads its file.
  onVersion: (path: string, version: string) => void = () => {};
  // The person or a call put the list of the documents ("+") in view.
  private wantsPicker = false;
  readonly picker = new Picker();
  // A notice of the full window: it is in the place of the line of the keys until the next key.
  notice = "";
  // The press targets of each surface, and the target of the last press on each surface.
  private targets: Record<Where, Target[]> = { band: [], window: [] };
  private pressed: Partial<Record<Where, Target>> = {};
  // The lines of the lists and the lines of the body of the band at the last draw. With no line, the band does not take the
  // keys.
  private lineCount = 0;
  private bodyLines = 0;
  // The columns of the window and the measure at its last draw: they give the lines above the body.
  private drawnFor: { width: number; widthOf: Style["widthOf"] } = { width: Number.MAX_SAFE_INTEGER, widthOf: cellsOf };

  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  keep(): Kept {
    return { hidden: this.hidden };
  }

  restore(kept: Kept) {
    this.hidden = kept.hidden;
  }

  // The session goes to a different branch: the work of the branch before stops at its wait.
  renew() {
    this.life.isEnded = true;
    this.life = new Life();
    this.docs.life = this.life;
  }

  // The document of the line "New to read", or undefined with no such line. A window with no row for the document does not
  // show it.
  newDocument() {
    const doc = newToRead(this.docs.tabs, this.docs.shown, false);
    return doc && this.hasWindow() && this.hasRoom() ? undefined : doc;
  }

  // The document that an open of the window brings into view: the document of the line "New to read". While /band hides the
  // band, no line names a document, and the tab in view stays.
  documentToOpen() {
    return this.hidden === null ? this.newDocument() : undefined;
  }

  // Whether the terminal had no row for the line "New to read" at the last draw of the band.
  isTooShort = false;

  // The last draw of the band, and the last draw that Pi painted: Pi also draws the band only to count its rows.
  drawn: Draw = { lines: [], icons: [] };
  private painted = this.drawn;

  // The lines of the lists with a moving icon that the terminal does not show, each with the time of its last frame. Such an
  // icon stands still: when a row above the screen changes in regular mode, Pi clears the scrollback and writes the whole
  // transcript again.
  private still = new Map<number, number>();

  // The time in milliseconds to the end of the first frame that ends on the screen, or undefined with no moving icon there. Pi
  // can have no room for some rows of the band. `draw` is the draw before this call. `screenOf` gives the rows of the last
  // paint of Pi, and the first of them that the terminal shows.
  nextFrame(draw: Draw, screenOf: () => { rows: readonly string[]; top: number }) {
    this.still.clear();
    if (draw.icons.length === 0) {
      this.painted = draw;
      return undefined;
    }
    const { rows, top } = screenOf();
    const [now, before] = [placesOf(draw, rows), placesOf(this.painted, rows)];
    if (now.size >= before.size) this.painted = draw;
    const places = now.size >= before.size ? now : before;
    const ends: number[] = [];
    for (const { row, line, at, ms } of this.painted.icons) {
      if ((places.get(row) ?? -1) >= top) ends.push(at - (at % ms) + ms);
      else this.still.set(line, at);
    }
    return ends.length > 0 ? Math.max(0, Math.min(...ends) - Date.now()) : undefined;
  }

  // Read the lists and the documents. It gives whether the band or a tab changed. While the band is hidden, a new list shows
  // it.
  async read() {
    const isText = await this.docs.read();
    if (this.folder === "") return isText;
    const { lists, finished, open } = await this.life.wait(listsIn(this.folder));
    const before = JSON.stringify([this.lists, this.hidden]);
    if (this.hidden !== null) this.hidden = hideAfterRead(this.hidden, lists.map((one) => one.path));
    this.lists = lists;
    // The next list starts at its first line.
    if (lists.length === 0) this.start = 0;
    const isFinished = this.docs.finish({ finished, open });
    return isText || isFinished || JSON.stringify([this.lists, this.hidden]) !== before;
  }

  // A show brings the band back after /band hid it.
  showDocument() {
    this.hidden = null;
  }

  // The person does something in Sidecar or types in the prompt: a document on the screen is read. It gives whether a mark
  // changed.
  seen() {
    return this.docs.seen(this.hasWindow() && !this.isPicking);
  }

  // A scroll of `by` lines of the lists, within the body of the last draw. It gives whether the band took the scroll.
  scroll(by: number) {
    if (this.bodyLines === 0) return false;
    this.start = listTopAfter(this.start, this.lineCount, this.bodyLines, by);
    return true;
  }

  // A scroll of one page. One page keeps two lines of the page before it.
  page(by: number) {
    return this.scroll(by * pageOf(this.bodyLines));
  }

  // A press at the column `x` and the row `y` of a surface. It gives whether the press hit a target. The click after it does
  // the work. Each press forgets the target of an older press, so that a drag (Pi sends no click after it) leaves no target
  // for a later click.
  down(x: number, y: number, where: Where) {
    this.pressed[where] = this.targets[where].find((one) => one.y === y && one.from <= x && x < one.to);
    return this.pressed[where] !== undefined;
  }

  // The click after a press. The target is the target of the press, also after a redraw. It gives whether it did the work.
  click(x: number, y: number, where: Where) {
    const target = this.pressed[where];
    this.pressed[where] = undefined;
    if (target === undefined || y !== target.y || x < target.from || x >= target.to) return false;
    target.press();
    return true;
  }

  // The command /band: the line for the person.
  command(args: string) {
    const answer = bandCommandOf(args, this.lists.length, this.newDocument() ? 1 : 0, false, NOTICE_BAND_LINES);
    if (answer !== "toggle") return answer;
    this.hidden = toggledHide(this.hidden, this.lists.map((one) => one.path));
    return hideLineOf(this.hidden, NOTICE_BAND_LINES);
  }

  // The lines of the band, at most `width` columns wide and at most `rows` rows: a frame with the lists, one below the
  // other, and the line "New to read" as the last line. The lists scroll, and that line stays. With no list, or with no
  // row for one, that line has no frame. While the full window is open, the band draws nothing. Without a mouse
  // (`hasMouse` false), no press works: the rows have no arrow, and the top line has no control.
  lines(width: number, rows: number, style: Style, hasMouse = true) {
    this.targets.band = [];
    this.lineCount = 0;
    this.bodyLines = 0;
    this.isTooShort = rows < 1;
    this.drawn = { lines: [], icons: [] };
    if (this.isInWindow || this.hidden !== null || rows < 1) return [];
    const doc = this.newDocument();
    const body = rows - 2 - (doc ? 1 : 0);
    const finished = (lines: string[]) => lines.map((line) => finishedLine(line, width, style));
    if (this.lists.length === 0 || body < 1) return doc ? finished([paintOf(this.noticeOf(doc, width, 0, 0, style))]) : [];

    // 4 columns are the borders.
    const inner = width - 4;
    const now = Date.now();
    const all = this.listLines(inner, style, hasMouse, (line) => this.still.get(line) ?? now);
    const part = partFrom(all.map((one) => one.mark ?? "open"), body, this.start);
    this.start = part.start;
    this.lineCount = all.length;
    this.bodyLines = body;
    const more = moreTexts(part);
    const out = [this.topLine(this.lists[0]!.name, width, style, hasMouse)];
    const side = (content: Piece[]) => paintOf(sideOf(content, width, style));
    if (more.up !== "") out.push(side([[cutTo(more.up, inner, style.widthOf), style.dim]]));
    const shown = all.slice(part.start, part.end);
    const icons: Draw["icons"] = [];
    for (const [index, { title, pieces, press, ms }] of shown.entries()) {
      const line = part.start + index;
      if (ms !== undefined) icons.push({ row: out.length, line, at: this.still.get(line) ?? now, ms });
      if (press) this.targets.band.push({ y: out.length, from: 2, to: width - 2, press: () => this.onOpen(press) });
      out.push(title === undefined ? side(pieces) : paintOf(fit(titlePieces(title, width, false, undefined, style), width, style.widthOf)));
    }
    if (more.down !== "") out.push(side([[cutTo(more.down, inner, style.widthOf), style.dim]]));
    if (doc) out.push(side(this.noticeOf(doc, inner, out.length, 2, style)));
    out.push(paintOf(fit([[`╰${"─".repeat(Math.max(0, width - 2))}╯`, style.frame]], width, style.widthOf)));
    this.drawn = { lines: finished(out), icons };
    return this.drawn.lines;
  }

  // The lines of all lists, `inner` columns, with the frame of each icon at the time that `timeOf` gives for its line. `ms` is
  // the time of one frame of the icon of a line that moves.
  private listLines(inner: number, style: Style, hasMouse: boolean, timeOf: (line: number) => number) {
    const lines = this.lists.flatMap((list, at) => [
      ...(at > 0 ? [list.name] : []),
      ...bandLinesOf(list, { width: inner, isCompletedShown: this.isCompletedShown, tabs: this.docs.tabs, hasMouse, widthOf: style.widthOf }),
    ]);
    return lines.map((one, line): { title?: string; pieces: Piece[]; mark?: Mark; press?: BandPress; ms?: number } => {
      if (typeof one === "string") return { title: one, pieces: [] };
      let ms: number | undefined;
      const pieces = one.cells.map((cell): Piece => {
        const moving = framesOf(cell, "pi");
        if (moving) ms = moving.ms;
        const now = moving ? frameAt(moving, timeOf(line)) : cell;
        return [now.text, paintIn(now, style)];
      });
      return { pieces, mark: one.mark, press: one.press, ms };
    });
  }

  // The count of the lines of the band with no line "New to read", for the rows that the pane can have.
  countWithoutNotice(width: number, rows: number, style: Style, hasMouse: boolean) {
    if (this.hidden !== null || this.lists.length === 0 || rows < 3) return 0;
    return Math.min(rows, this.listLines(width - 4, style, hasMouse, () => 0).length + 2);
  }

  // The top line of the band: the name of the first list, and the control "Show completed" with its press target.
  private topLine(name: string, width: number, style: Style, hasMouse: boolean) {
    const pieces = titlePieces(name, width, true, hasMouse ? this.isCompletedShown : undefined, style, () => this.toggleCompleted());
    return this.targetLine(pieces, 0, width, style, "band");
  }

  // The finished rows of all lists show or hide.
  toggleCompleted() {
    this.isCompletedShown = !this.isCompletedShown;
    this.onCompleted(this.isCompletedShown);
  }

  // The line "New to read" for `doc`, `width` columns from the column `x` of the line `y`: a press opens the document. A
  // document that has no tab at the release changes nothing.
  private noticeOf(doc: Doc, width: number, y: number, x: number, style: Style): Piece[] {
    const { path, title } = doc;
    this.targets.band.push({ y, from: x, to: x + width, press: () => { if (this.docs.has(path)) this.onOpen({ path, title }); } });
    const line = newToReadLine(this.docs.tabs, doc, width, style.widthOf);
    return [[line.text, unreadIn(style)], [line.command, style.dim]];
  }

  // The list of the documents ("+") is in view: the person or a call put it in view, or the window has no document left.
  // The state of each event gives it, also before the next draw.
  get isPicking() {
    return this.wantsPicker || this.docs.tabs.length === 0;
  }

  set isPicking(isPicking: boolean) {
    this.wantsPicker = isPicking;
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

  // The line above the text of a document with versions before it (`versionLineOf`), or undefined.
  private versionLine() {
    const tab = this.isPicking ? undefined : this.docs.tabInView();
    return tab && versionLineOf(tab);
  }

  // The key `v`: the version before the one in view comes into view, and from version 1 the document again.
  versionBefore() {
    const link = this.versionLine()?.links[0];
    if (link) this.onVersion(this.docs.shown, link.path);
  }

  // The lines above the body of the window for a width, by default the width of the last draw: the tab row, and the version
  // line. A link that does not fit after the piece before it starts a new line.
  private tabRow({ width, widthOf } = this.drawnFor) {
    return tabLinesOf(this.docs.tabs, this.isPicking ? PLUS : this.docs.shown, width, widthOf);
  }
  private versionLines({ width, widthOf } = this.drawnFor) {
    const version = this.versionLine();
    if (!version) return [];
    type Part = { text: string; path?: string };
    const lines: Part[][] = [[{ text: ` ${version.text}` }]];
    for (const { label, path } of version.links) {
      const line = lines.at(-1) as Part[];
      const taken = line.reduce((sum, one) => sum + widthOf(one.text), 0);
      if (taken + widthOf(`  ${label}`) <= width) line.push({ text: "  " }, { text: label, path });
      else lines.push([{ text: " " }, { text: label, path }]);
    }
    return lines;
  }
  private headLines(size = this.drawnFor) {
    return this.tabRow(size).length + this.versionLines(size).length;
  }

  // The rows of the body of the window in `rows` rows: the lines above it, the bottom line and the line of the keys take the
  // others.
  private windowBody(rows: number, size = this.drawnFor) {
    return Math.max(0, rows - this.headLines(size) - 2);
  }

  // Whether a window of `width` columns and `rows` rows has a row for its body.
  fits(width: number, rows: number, widthOf: Style["widthOf"]) {
    return this.windowBody(rows, { width, widthOf }) > 0;
  }

  // The path of the row of the list of the documents on the line `y` of a window of `rows` rows. A smaller window (also with
  // no body) leaves no row of an older draw under a line.
  pathAt(y: number, rows: number) {
    const line = y - this.headLines();
    return this.isPicking && line >= 0 && line < this.windowBody(rows) ? this.picker.pathAt(line) : undefined;
  }

  // The tab before (`by` -1) or after (`by` 1) the one in view comes into view: "+", or a document that the person opens. At
  // the first or the last one, the document or the list keeps its scroll.
  windowStep(by: number) {
    const mark = this.isPicking ? PLUS : this.docs.shown;
    const next = markAfter(this.docs.tabs, mark, by);
    if (next !== mark) this.pressTab(next);
  }

  // A press on a tab, or on "+".
  private pressTab(path: string) {
    if (path === PLUS) {
      this.isPicking = true;
      return;
    }
    if (this.bring(path)) this.sight();
  }

  // An open tab comes into view, and keeps its mark. A tab that closed before the release changes nothing. `keepsRow`: see
  // `Docs.open`. It gives whether the tab is in view.
  bring(path: string, keepsRow = false) {
    const tab = this.docs.tabs.find((one) => one.path === path);
    if (!tab) return false;
    this.isPicking = false;
    this.docs.open(tab, keepsRow);
    return true;
  }

  // The person opened the document in view: it is read when the window has a row for it.
  sight() {
    if (this.hasWindow() && !this.isPicking && this.hasRoom()) this.docs.sight();
  }

  // A scroll of `by` rows in the window, or of `by` pages (`isPage`), in `rows` rows.
  windowScroll(by: number, isPage: boolean, homes: Homes, rows: number) {
    if (this.isPicking) this.picker.scroll(by, isPage, this.picker.rows(this.docs.tabs, homes), this.windowBody(rows));
    else this.docs.scroll(isPage ? by * pageOf(this.docs.viewRows()) : by);
  }

  // Close the document in view: its neighbor comes into view.
  closeInView() {
    if (!this.isPicking) this.docs.close(this.docs.shown);
  }

  // Move the document in view one place to the left (`by` -1) or to the right (`by` 1).
  moveInView(by: number) {
    if (this.isPicking) return;
    const at = this.docs.tabs.findIndex((one) => one.path === this.docs.shown);
    this.docs.move(this.docs.shown, Math.max(1, Math.min(this.docs.tabs.length, at + 1 + by)));
  }

  // The person opens a document with the text `text` of its file: its tab comes into view, or a new tab.
  open(doc: Doc, text: string) {
    this.docs.texts[doc.path] = text;
    this.docs.open(doc);
    this.isPicking = false;
  }

  // The lines of the window (the full window or the pane), `width` columns and `rows` rows: the tab row, the line of the
  // versions, the body, the bottom line, and the line of the keys.
  windowLines(width: number, rows: number, style: Style & PickStyle, homes: Homes) {
    this.targets.window = [];
    if (width < 1 || rows < 1) return [];
    this.drawnFor = { width, widthOf: style.widthOf };
    const body = this.windowBody(rows);
    const keys = this.isPicking
      ? "Type to search · ↑↓ choose · Enter open · ←→ tab · Esc back"
      // With the key `v`, the line is shorter, so the key Escape stays in view in the pane of a terminal of 120 columns.
      : `←→ tab · ⇧←→ move · ${this.versionLine() ? "↑↓ scroll · v version" : "↑↓ PgUp PgDn scroll"} · x close · Esc back`;
    const keyLine = this.notice === "" ? style.dim(cutTo(keys, width, style.widthOf)) : style.color("warning", cutTo(this.notice, width, style.widthOf));
    const head = this.headOf(width, style);
    const finished = (lines: string[]) => lines.map((line) => finishedLine(line, width, style));
    const drawn = this.isPicking ? this.picker.lines(this.docs.tabs, homes, width, body, style) : this.documentOf(width, body, style);
    // With no row for a body, the first lines of the tab row show above the line of the keys. A line that does not show takes
    // no press.
    if (body < 1) {
      const top = head.slice(0, Math.max(1, rows - 1));
      this.targets.window = this.targets.window.filter((one) => one.y < top.length);
      return finished([...top, keyLine].slice(0, rows));
    }
    const blank = " ".repeat(width);
    return finished([...head, ...drawn, ...Array.from({ length: body - drawn.length }, () => blank), style.frame("─".repeat(width)), keyLine]);
  }

  // The `body` lines of the document in view. With no row for the body, the documents forget the draw before it: no row of
  // the text is on the screen.
  private documentOf(width: number, body: number, style: Style) {
    const fill = (line: string, columns: number) => padTo(line, columns, style.widthOf);
    const drawer = { text: (text: string, columns: number) => style.document(text, columns), table: (rows: Row[], columns: number) => tableLines(rows, columns, style) };
    return this.docs.lines(width, body, drawer, fill);
  }

  // The lines above the body: the tab row (`tabLinesOf`) and the line of the versions, with their press targets. The title of
  // an unread document is bold in its color, the title in view is bold, and the others are dim.
  private headOf(width: number, style: Style) {
    const lines = this.tabRow().map((cells, y) => {
      const pieces: Piece[] = [[" ".repeat(cells[0]!.at), asIs]];
      for (const cell of cells) {
        const { path } = cell;
        for (const { kind, text } of cell.pieces) {
          if (kind === "line") pieces.push([text, style.frame, () => this.pressTab(path)]);
          else if (kind === "close") pieces.push([text, style.dim, () => this.docs.close(path)]);
          else pieces.push([text, cell.isUnread ? unreadIn(style) : cell.isView ? style.bold : style.dim, () => this.pressTab(path)]);
        }
      }
      return this.targetLine(pieces, y, width, style);
    });
    const { shown } = this.docs;
    const versions = this.versionLines().map((line, at) => {
      const pieces = line.map(({ text, path }): Piece => (path === undefined ? [text, style.dim] : [text, style.bold, () => this.onVersion(shown, path)]));
      return this.targetLine(pieces, lines.length + at, width, style);
    });
    return [...lines, ...versions];
  }

  // The line `y` of a surface from its pieces. Each piece with work that the cut keeps is a press target.
  private targetLine(pieces: Piece[], y: number, width: number, style: Style, where: Where = "window") {
    const kept = fit(pieces, width, style.widthOf);
    let x = 0;
    for (const [text, , work] of kept) {
      const to = x + style.widthOf(text);
      if (work) this.targets[where].push({ y, from: x, to, press: work });
      x = to;
    }
    return paintOf(kept);
  }
}

// The style of the title of an unread document.
const unreadIn = (style: Pick<Style, "bold" | "color">) => (text: string) => style.color(UNREAD_COLOR.pi, style.bold(text));

// The pieces of the line with the name of a list (`bandTitleOf`). `onControl` is the work of a press on the control.
function titlePieces(name: string, width: number, isFirst: boolean, isCompletedShown: boolean | undefined, style: Style, onControl?: () => void) {
  const cells = bandTitleOf(name, width, isFirst, isCompletedShown, style.widthOf);
  const textIn = (cell: (typeof cells)[number]) => (cell.kind === "fill" ? "" : cell.kind === "frame" ? cell.text : cell.label);
  const room = Math.max(0, width - cells.reduce((sum, cell) => sum + style.widthOf(textIn(cell)), 0));
  return cells.map((cell): Piece => {
    if (cell.kind === "fill") return ["─".repeat(room), style.frame];
    if (cell.kind === "control") return [cell.label, style.dim, onControl];
    return [textIn(cell), cell.kind === "name" ? style.bold : style.frame];
  });
}

// A line of the band between the side borders, `width` columns. The content is cut and padded with the measure of Pi, so the
// right border stays in its column.
function sideOf(content: Piece[], width: number, { widthOf, frame }: Style) {
  const inner = width - 4;
  const cut = fit(content, inner, widthOf);
  const room = Math.max(0, inner - cut.reduce((sum, [text]) => sum + widthOf(text), 0));
  return fit([["│ ", frame], ...cut, [" ".repeat(room), asIs], [" │", frame]], width, widthOf);
}

// The style of a cell of the library.
function paintIn({ style: { color, backgroundColor, bold, strikethrough, dimColor } }: Cell, style: Style) {
  return (one: string) => {
    let out = dimColor ? style.dim(one) : one;
    if (strikethrough) out = style.strikethrough(out);
    if (bold) out = style.bold(out);
    if (color && backgroundColor) return style.block(color, backgroundColor, out);
    return color ? style.color(color, out) : out;
  };
}

// The pieces of a row of the plan table, `inner` columns: the mark, the task, the status, the
// agent, the model and the harness, as the Claude Code pane draws it. Each column starts at the same column in each row,
// after `COLUMN_GAP` blank columns. A value that is too long ends with "…". The style is only on the values.
function rowPieces({ indent: whole, mark, task, columns }: TableLine, widths: Widths, inner: number, style: Style): Piece[] {
  const indent = indentIn(whole, widths, inner);
  const painted = (cell: Cell, width: number): Piece[] => {
    const cut = cutTo(cell.text, width, style.widthOf);
    // The groups come from the whole text: a letter keeps its color in a cut text, and "…" gets the color of the letter in
    // whose place it is.
    let at = 0;
    const values = cell.groups?.map((one): Piece => [cut.slice(at, (at += one.text.length)), (part) => style.color(one.color, part)]) ?? [[cut, paintIn(cell, style)] as Piece];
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

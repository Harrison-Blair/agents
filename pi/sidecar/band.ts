// The band of task lists of the Pi extension sidecar: the read of the band folder, the state of the band, and its lines.
// It imports no Pi package, because CI installs no Pi package: index.ts connects it to Pi. The rules, the decisions and
// the layout come from the shared library of the Claude Code mod (mods/sidecar/hooks). This file only draws them.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import { firstOf, listTopAfter, pageOf } from "../../mods/sidecar/hooks/helpers.ts";
import {
  bandCommandOf,
  bandViewOf,
  columnsOf,
  cutTo,
  hideAfterRead,
  hideLineOf,
  labelOf,
  type List,
  listInViewOf,
  moreTexts,
  partFrom,
  partOf,
  readLists,
  type Row,
  rowsInBand,
  taskLineOf,
  toggledHide,
  topCellsOf,
} from "../../mods/sidecar/hooks/list.ts";

// The styles of the band. The frame has the style of the frame of the Claude Code band ("subtle").
export type Style = {
  frame(text: string): string;
  dim(text: string): string;
  bold(text: string): string;
  strikethrough(text: string): string;
  color(name: "success" | "warning", text: string): string;
  // The columns of a text with no style on the terminal. Pi gives visibleWidth: it can differ from cellsOf of the
  // library, so the band cuts each value to its column, and cuts and pads each line, with the measure of Pi.
  widthOf(text: string): number;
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

// The band folder of a session: `<Pi agent folder>/sidecar/<project key>/<session id>/band`.
export function bandFolderOf(agentDir: string, cwd: string, sessionId: string) {
  return join(agentDir, "sidecar", projectKeyOf(cwd), sessionId, "band");
}

// The rows that stay free of the band while a dialog has the keyboard: the 6 rows that pi/ask-user-question keeps for Pi
// (HOST_ROWS) and 10 rows of the dialog, which give a question body of 4 rows.
const DIALOG_ROWS = 16;

// The rows of the band: at most half of the terminal rows, as in Claude Code. While a dialog has the keyboard, the band
// takes at most a third of the rows, and less when the dialog and the other widgets above the prompt (`otherRows`) need
// the rows. Then the band can have no rows.
export function bandRowsOf(terminalRows: number, isDialog: boolean, otherRows: number) {
  if (!isDialog) return Math.floor(terminalRows / 2);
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
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });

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

// The state of the band that Pi keeps over /reload (see index.ts).
export type Kept = { view: string; hidden: string[] | null; isExpanded: boolean };

// The band. `folder` is the band folder, or '' when the session has no band folder (no session file).
export class Band {
  lists: List[] = [];
  // The path of the list in view.
  view = "";
  // While the band is hidden (/band), the paths of the lists at the last read, else null.
  hidden: string[] | null = null;
  // "Show completed" is on.
  isExpanded = false;
  // The first row after a scroll by the person, or null: the part around the task in focus (`partOf`), as in Claude Code.
  start: number | null = null;
  // The press targets of the top line, the target of the last press, the lines of the body, and the first row of the
  // body at the last draw.
  private targets: Target[] = [];
  private pressed: Target | undefined;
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

  // Whether the band shows: it has lists, and /band did not hide it.
  isShown() {
    return this.hidden === null && this.lists.length > 0;
  }

  // Read the lists and keep the view. It gives whether the band changed. While the band is hidden, a new list shows it.
  async read() {
    if (this.folder === "") return false;
    const found = await listsIn(this.folder);
    const before = JSON.stringify([this.lists, this.view, this.hidden]);
    const view = listInViewOf(found, this.view, this.folder + sep);
    // A different list in view starts at the part around its task in focus.
    if (view !== this.view) this.start = null;
    this.view = view;
    if (this.hidden !== null) this.hidden = hideAfterRead(this.hidden, found.map((one) => one.path));
    this.lists = found;
    return JSON.stringify([this.lists, this.view, this.hidden]) !== before;
  }

  // The index of the list in view.
  private index() {
    return bandViewOf([], "", this.lists, this.view, false).index;
  }

  // Put the list `path` in view, at the part around its task in focus. A list that a read removed is skipped.
  private select(path: string) {
    if (!this.lists.some((one) => one.path === path)) return;
    this.view = path;
    this.start = null;
  }

  // The list before (`by` -1) or after (`by` 1) the list in view comes into view.
  step(by: number) {
    if (!this.isShown() || !this.isDrawn) return false;
    const index = this.index();
    const next = firstOf(index + by, this.lists.length, 1);
    // At the first or the last list, the key changes nothing: the list keeps its scroll.
    if (next !== index) this.select((this.lists[next] as List).path);
    return true;
  }

  // A scroll of `by` rows, within the rows of the list in view and the body of the last draw.
  scroll(by: number) {
    if (!this.isShown() || !this.isDrawn) return false;
    const rows = rowsInBand(this.lists[this.index()] as List, this.isExpanded).length;
    this.start = listTopAfter(this.start ?? this.drawnStart, rows, this.bodyLines, by);
    return true;
  }

  // A scroll of one page. One page keeps two rows of the page before it.
  page(by: number) {
    return this.scroll(by * pageOf(this.bodyLines));
  }

  // A press at the column `x` of the top line. It gives whether the press hit a target. The click after it does the work.
  down(x: number) {
    this.pressed = this.targets.find((one) => one.from <= x && x < one.to);
    return this.pressed !== undefined;
  }

  // The click after a press: a name puts its list in view, `+n` the next hidden list, and the control turns "Show
  // completed" on or off. The target is the target of the press, also after a redraw. It gives whether it did the work.
  click(x: number) {
    const target = this.pressed;
    this.pressed = undefined;
    if (target === undefined || x < target.from || x >= target.to) return false;
    target.press();
    return true;
  }

  // The command /band: the line for the person.
  command(args: string) {
    const answer = bandCommandOf(args, this.lists.length, 0, false);
    if (answer !== "toggle") return answer;
    this.hidden = toggledHide(this.hidden, this.lists.map((one) => one.path));
    return hideLineOf(this.hidden);
  }

  // The lines of the band, at most `width` columns wide and at most `rows` rows: the top line, the body and the bottom line.
  lines(width: number, rows: number, style: Style) {
    this.targets = [];
    const body = rows - 2;
    this.isDrawn = this.isShown() && body >= 1;
    if (!this.isDrawn) return [];
    const index = this.index();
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
      this.topLine(index, width, style),
      ...(more.up === "" ? [] : [plain(more.up)]),
      ...shown.slice(part.start, part.end).map((row) => side(rowPieces(row, widths, inner, style))),
      ...(more.down === "" ? [] : [plain(more.down)]),
      paintOf(fit([frame(`╰${"─".repeat(Math.max(0, width - 2))}╯`)], width, widthOf)),
    ];
  }

  // The top line from the cells of `topCellsOf`: the names of the lists, `+n`, the line, the control, and the corners.
  // A top line that is wider than `width` loses its last columns before the end corner. A press target is a piece that
  // the cut keeps, at the columns where it shows.
  private topLine(index: number, width: number, style: Style) {
    const { widthOf } = style;
    const cells = topCellsOf(this.lists.map(labelOf), 0, index, width, { isExpanded: this.isExpanded });
    const cellText = (cell: (typeof cells)[number]) =>
      cell.kind === "frame" ? cell.text : cell.kind === "name" || cell.kind === "more" || cell.kind === "control" ? cell.label : "";
    const fill = Math.max(0, width - cells.reduce((sum, cell) => sum + widthOf(cellText(cell)), 0));
    const pieces: Piece[] = cells.map((cell) => {
      const text = cell.kind === "fill" ? "─".repeat(fill) : cellText(cell);
      if (cell.kind === "name" || cell.kind === "more") {
        const path = (this.lists[cell.at] as List).path;
        return [text, cell.kind === "name" && cell.isView ? style.bold : style.dim, () => this.select(path)];
      }
      if (cell.kind === "control") {
        const toggle = () => {
          this.isExpanded = !this.isExpanded;
          this.start = null;
        };
        return [text, style.dim, toggle];
      }
      return [text, style.frame];
    });
    const end = pieces.at(-1) as Piece;
    const kept = fit([...fit(pieces.slice(0, -1), width - widthOf(end[0]), widthOf), end], width, widthOf);
    let x = 0;
    for (const [text, , work] of kept) {
      if (work) this.targets.push({ from: x, to: x + widthOf(text), press: work });
      x += widthOf(text);
    }
    return paintOf(kept);
  }

}

// The pieces of a row of a task list between the side borders, `inner` columns: the mark, the task, the agent and the
// model, as the Claude Code band draws it. Each column starts at the same column in each row. 1 column is before the
// agent column and before the model column. A value that is too long ends with "…". The style is only on the values.
function rowPieces(row: Row, widths: { agent: number; model: number }, inner: number, style: Style): Piece[] {
  const { indent, glyph, style: rowStyle, values } = taskLineOf(row);
  const paint = (text: string) => {
    let out = text;
    if (rowStyle.strikethrough) out = style.strikethrough(out);
    if (rowStyle.bold) out = style.bold(out);
    return rowStyle.color ? style.color(rowStyle.color, out) : out;
  };
  const mark = (text: string) => {
    const bold = rowStyle.bold ? style.bold(text) : text;
    return rowStyle.color ? style.color(rowStyle.color, bold) : bold;
  };
  const value = (text: string, width: number): Piece[] => {
    const cut = cutTo(text, width, style.widthOf);
    return [[cut, paint], [" ".repeat(Math.max(0, width - style.widthOf(cut))), asIs]];
  };
  const column = (text: string, width: number): Piece[] => (width === 0 ? [] : [[" ", asIs], ...value(text, width)]);
  const room = Math.max(0, inner - style.widthOf(indent + glyph) - 1 - (widths.agent > 0 ? widths.agent + 1 : 0) - (widths.model > 0 ? widths.model + 1 : 0));
  return [[indent, asIs], [glyph, mark], [" ", asIs], ...value(values[0], room), ...column(values[1], widths.agent), ...column(values[2], widths.model)];
}

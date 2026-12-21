// The band of task lists of the Pi extension sidecar: the read of the band folder, the state of the band, and its lines.
// It imports no Pi package, because CI installs no Pi package: index.ts connects it to Pi. The rules, the decisions and
// the layout come from the shared library of the Claude Code mod (mods/sidecar/hooks). This file only draws them.
import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { pageOf } from "../../mods/sidecar/hooks/helpers.ts";
import {
  bandCommandOf,
  bandViewOf,
  cellsOf,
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
};

// The band folder of a session: `<Pi agent folder>/sidecar/<project key>/<session id>/band`. The project key is the
// working directory with each character that is not a letter or a digit replaced by "-", as Claude Code names the folder
// of a project.
export function bandFolderOf(agentDir: string, cwd: string, sessionId: string) {
  return join(agentDir, "sidecar", cwd.replace(/[^A-Za-z0-9]/g, "-"), sessionId, "band");
}

// The rows of the band: at most half of the terminal rows, as in Claude Code. While a dialog has the keyboard, the band
// takes at most a third of the rows, so that the dialog below it keeps its rows.
export function bandRowsOf(terminalRows: number, isDialog: boolean) {
  return Math.floor(terminalRows / (isDialog ? 3 : 2));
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

// A press target of the top line: the columns from `from` to `to`, and its work.
type Target = { from: number; to: number; press: () => void };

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
  // The press targets of the top line, the lines of the body, and the first row of the body at the last draw.
  private targets: Target[] = [];
  private bodyLines = 0;
  private drawnStart = 0;

  readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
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

  // Put the list `path` in view, at the part around its task in focus.
  private select(path: string) {
    this.view = path;
    this.start = null;
  }

  // The list before (`by` -1) or after (`by` 1) the list in view comes into view.
  step(by: number) {
    if (!this.isShown()) return false;
    const { index } = bandViewOf([], "", this.lists, this.view, false);
    const next = Math.max(0, Math.min(this.lists.length - 1, index + by));
    // At the first or the last list, the key changes nothing: the list keeps its scroll.
    if (next !== index) this.select((this.lists[next] as List).path);
    return true;
  }

  // A scroll of `by` rows. The next draw keeps the rows in the list.
  scroll(by: number) {
    if (!this.isShown()) return false;
    this.start = Math.max(0, (this.start ?? this.drawnStart) + by);
    return true;
  }

  // A scroll of one page. One page keeps two rows of the page before it.
  page(by: number) {
    return this.scroll(by * pageOf(this.bodyLines));
  }

  // A press at the column `x` of the top line: a name puts its list in view, `+n` the next hidden list, and the control
  // turns "Show completed" on or off. It gives whether the press hit a target.
  press(x: number) {
    const target = this.targets.find((one) => one.from <= x && x < one.to);
    target?.press();
    return target !== undefined;
  }

  // Whether the column `x` of the top line has a press target.
  isTargetAt(x: number) {
    return this.targets.some((one) => one.from <= x && x < one.to);
  }

  // The command /band: the line for the person.
  command(args: string) {
    const answer = bandCommandOf(args, this.lists.length, 0, false);
    if (answer !== "toggle") return answer;
    this.hidden = toggledHide(this.hidden, this.lists.map((one) => one.path));
    return hideLineOf(this.hidden);
  }

  // The lines of the band, `width` columns wide and at most `rows` rows: the top line, the body and the bottom line.
  lines(width: number, rows: number, style: Style) {
    this.targets = [];
    const body = rows - 2;
    if (!this.isShown() || body < 1) return [];
    const { index } = bandViewOf([], "", this.lists, this.view, false);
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
    const side = (content: string) => style.frame("│ ") + content + style.frame(" │");
    const plain = (text: string) => side(pad(cutTo(text, inner), inner));
    return [
      this.topLine(index, width, style),
      ...(more.up === "" ? [] : [plain(more.up)]),
      ...shown.slice(part.start, part.end).map((row) => side(rowLine(row, widths, inner, style))),
      ...(more.down === "" ? [] : [plain(more.down)]),
      style.frame(`╰${"─".repeat(Math.max(0, width - 2))}╯`),
    ];
  }

  // The top line from the cells of `topCellsOf`: the names of the lists, `+n`, the line, the control, and the corners.
  private topLine(index: number, width: number, style: Style) {
    const cells = topCellsOf(this.lists.map(labelOf), 0, index, width, { isExpanded: this.isExpanded });
    const textOf = (cell: (typeof cells)[number]) =>
      cell.kind === "frame" ? cell.text : cell.kind === "name" || cell.kind === "more" || cell.kind === "control" ? cell.label : "";
    const fill = Math.max(0, width - cells.reduce((sum, cell) => sum + cellsOf(textOf(cell)), 0));
    let x = 0;
    let line = "";
    for (const cell of cells) {
      const text = cell.kind === "fill" ? "─".repeat(fill) : textOf(cell);
      const at = x;
      x += cellsOf(text);
      const target = (press: () => void) => this.targets.push({ from: at, to: x, press });
      if (cell.kind === "name") {
        line += cell.isView ? style.bold(text) : style.dim(text);
        target(() => this.select((this.lists[cell.at] as List).path));
      } else if (cell.kind === "more") {
        line += style.dim(text);
        target(() => this.select((this.lists[cell.at] as List).path));
      } else if (cell.kind === "control") {
        line += style.dim(text);
        target(() => {
          this.isExpanded = !this.isExpanded;
          this.start = null;
        });
      } else line += style.frame(text);
    }
    return line;
  }
}

// Spaces after a text up to `width` columns.
function pad(text: string, width: number) {
  return text + " ".repeat(Math.max(0, width - cellsOf(text)));
}

// A row of a task list between the side borders, `inner` columns: the mark, the task, the agent and the model, as the
// Claude Code band draws it. Each column starts at the same column in each row. 1 column is before the agent column and
// before the model column. A value that is too long ends with "…". The style is only on the values.
function rowLine(row: Row, widths: { agent: number; model: number }, inner: number, style: Style) {
  const { indent, glyph, style: rowStyle, values } = taskLineOf(row);
  const paint = (text: string) => {
    let out = text;
    if (rowStyle.strikethrough) out = style.strikethrough(out);
    if (rowStyle.bold) out = style.bold(out);
    return rowStyle.color ? style.color(rowStyle.color, out) : out;
  };
  const mark = indent + (rowStyle.color ? style.color(rowStyle.color, rowStyle.bold ? style.bold(glyph) : glyph) : rowStyle.bold ? style.bold(glyph) : glyph) + " ";
  const column = (value: string, width: number) => (width === 0 ? "" : " " + valueIn(value, width));
  const valueIn = (value: string, width: number) => {
    const cut = cutTo(value, width);
    return paint(cut) + " ".repeat(Math.max(0, width - cellsOf(cut)));
  };
  const room = Math.max(0, inner - cellsOf(indent + glyph) - 1 - (widths.agent > 0 ? widths.agent + 1 : 0) - (widths.model > 0 ? widths.model + 1 : 0));
  return mark + valueIn(values[0], room) + column(values[1], widths.agent) + column(values[2], widths.model);
}

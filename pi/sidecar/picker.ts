// The list of closed documents of the Pi view of /sidecar: the search text, the chosen row, and the lines, as the
// selector of the Claude Code pane draws them. The rules come from the shared library: the documents that are not open
// (`closedOf`), the rows that the search keeps (`closedRowsOf`), and the scroll to the chosen row (`rowTopOf`,
// `rowInViewOf`, `ROW_LINES`). It imports no Pi package.
import { closedOf, closedRowsOf, lastTopOf, ROW_LINES, rowInViewOf, rowStartOf, rowTopOf } from "../../mods/sidecar/hooks/helpers.ts";
import { cutTo } from "../../mods/sidecar/hooks/list.ts";
import { LABELS } from "../../mods/sidecar/hooks/replies.ts";
import type { Entry } from "./store.ts";

// The home folder of Unix and of Windows, for the Path column (`~`).
export type Homes = { unix: string | undefined; windows: string | undefined };

// The styles of the lines: the measure of Pi, the dim text, and the chosen row.
export type PickStyle = { widthOf(text: string): number; dim(text: string): string; chosen(text: string): string };

// The columns of a row: the title takes 30% of the width, the date 16 columns, and the path the rest. 2 columns are
// between two columns.
const DATE = 16;
const GAP = 2;
function columnsOf(width: number) {
  const title = Math.max(1, Math.floor(width * 0.3));
  return [title, Math.max(1, width - title - DATE - 2 * GAP), DATE];
}

// The lines of a text in a column of `width` columns: at most `count` lines, and the last line ends with "…" when the
// text continues. A line breaks between two characters as the person sees them (graphemes).
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
function wrapTo(text: string, width: number, count: number, widthOf: (text: string) => number) {
  const lines: string[] = [];
  let line = "";
  let rest = [...graphemes.segment(text)].map((one) => one.segment);
  while (rest.length > 0 && lines.length < count) {
    const next = rest[0] as string;
    if (line !== "" && widthOf(line + next) > width) {
      lines.push(line);
      line = "";
      continue;
    }
    line += next;
    rest = rest.slice(1);
  }
  if (lines.length < count) lines.push(line);
  else if (rest.length > 0) lines[count - 1] = cutTo(`${lines[count - 1]}${rest.join("")}`, width, widthOf);
  return lines.map((one) => cutTo(one, width, widthOf));
}

export class Picker {
  // The search text, the chosen row, and the first line in view.
  text = "";
  row = 0;
  top = 0;
  // The documents of the project, newest first, from the store.
  entries: Entry[] = [];
  // A move of the chosen row by the keys puts the row in view at the next draw.
  private isRowWanted = false;
  // The lines in view at the last draw.
  private viewRows = 0;

  // The rows that the list shows: each document that is not an open tab, and that the search keeps.
  rows(tabs: { path: string }[], homes: Homes) {
    return closedRowsOf(closedOf(this.entries, tabs), homes, this.text);
  }

  // A new search text starts at the first row: Enter opens the first row that the search keeps.
  type(text: string) {
    this.text += text;
    this.row = 0;
    this.top = 0;
  }

  erase() {
    this.text = [...graphemes.segment(this.text)].map((one) => one.segment).slice(0, -1).join("");
    this.row = 0;
    this.top = 0;
  }

  // The row before (`by` -1) or after (`by` 1) the chosen row, of `count` rows.
  choose(by: number, count: number) {
    this.row = Math.max(0, Math.min(count - 1, this.row + by));
    this.isRowWanted = true;
  }

  // A scroll of one page (`by` -1 or 1). The chosen row is then a row that is completely in view.
  page(by: number) {
    this.top = Math.max(0, this.top + by * Math.max(1, this.viewRows - ROW_LINES));
  }

  // The lines of the list, `width` columns and `viewRows` lines: the search field, the header and its line, then
  // `ROW_LINES` lines for each row. With no document of the project, "No documents" is in the center, with no field.
  lines(tabs: { path: string }[], homes: Homes, width: number, viewRows: number, style: PickStyle) {
    const { widthOf } = style;
    const pad = (line: string) => line + " ".repeat(Math.max(0, width - widthOf(line)));
    const center = (text: string, count: number) => {
      const cut = cutTo(text, width, widthOf);
      const line = pad(" ".repeat(Math.max(0, Math.floor((width - widthOf(cut)) / 2))) + style.dim(cut));
      return Array.from({ length: count }, (_, at) => (at === Math.floor((count - 1) / 2) ? line : " ".repeat(width)));
    };
    this.viewRows = viewRows;
    if (closedOf(this.entries, tabs).length === 0) return center(LABELS.noDocuments, viewRows);
    const field = pad(cutTo(`${LABELS.search}: ${this.text}▏`, width, widthOf));
    const rows = this.rows(tabs, homes);
    if (rows.length === 0) return [field, ...center(LABELS.noMatch, viewRows - 1)];
    const widths = columnsOf(width);
    const cellsLine = (cells: string[]) => cells.map((cell, at) => cell + " ".repeat(Math.max(0, (widths[at] as number) - widthOf(cell)))).join(" ".repeat(GAP));
    const header = pad(cutTo(cellsLine(LABELS.columns.map((one, at) => cutTo(one, widths[at] as number, widthOf))), width, widthOf));
    // The keys keep the chosen row in view. After a page key, the chosen row is a row that is completely in view.
    const last = lastTopOf(rowStartOf(rows.length), viewRows);
    this.row = Math.min(this.row, rows.length - 1);
    if (this.isRowWanted) this.top = rowTopOf(this.top, this.row, viewRows);
    this.isRowWanted = false;
    this.top = Math.min(this.top, last);
    this.row = rowInViewOf(rows.length, this.top, viewRows, this.row);
    const all = [field, style.dim(header), style.dim("─".repeat(width))];
    rows.forEach((one, index) => {
      const cells = one.cells.map((cell, at) => wrapTo(cell, widths[at] as number, ROW_LINES, widthOf));
      for (let line = 0; line < ROW_LINES; line++) {
        const text = pad(cutTo(cellsLine(cells.map((lines) => lines[line] ?? "")), width, widthOf));
        all.push(index === this.row ? style.chosen(text) : text);
      }
    });
    return all.slice(this.top, this.top + viewRows);
  }

  // The entry of the chosen row, or undefined with no row.
  chosen(tabs: { path: string }[], homes: Homes) {
    const path = this.rows(tabs, homes)[this.row]?.path;
    return this.entries.find((one) => one.path === path);
  }
}

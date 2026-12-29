// The list of the documents ("+") of the Pi view of /sidecar: the search text, the chosen row, and the lines, as the
// selector of the Claude Code pane draws them. The rules come from the shared library: the rows of the open and of the
// documents that the search keeps (`documentRowsOf`), the columns (`selectorWidthsOf`), the move of the chosen
// row (`rowAfter`), and the scroll (`rowTopOf`, `rowInViewOf`, `pageOf`, `lastTopOf`, `listLinesOf`). It imports no Pi
// package.
import { documentRowsOf, lastTopOf, listLinesOf, pageOf, type ReadTab, ROW_LINES, rowAfter, rowInViewOf, rowStartOf, rowTopOf, SELECTOR_COLUMNS, selectorWidthsOf } from "../../mods/sidecar/hooks/helpers.ts";
import { cutTo, graphemesOf, padTo, UNREAD_COLOR } from "../../mods/sidecar/hooks/list.ts";
import { GROUP_LABELS, LABELS } from "../../mods/sidecar/hooks/replies.ts";
import type { Entry } from "./store.ts";

// The home folder of Unix and of Windows, for the Path column (`~`).
export type Homes = { unix: string | undefined; windows: string | undefined };

// The styles of the lines: the measure of Pi, the dim text, the title of an unread document, and the chosen row.
export type PickStyle = { widthOf(text: string): number; dim(text: string): string; bold(text: string): string; color(color: `#${string}`, text: string): string; chosen(text: string): string };

// The lines of a text in a column of `width` columns: at most `count` lines, and the last line ends with "…" when the
// text continues. A line breaks between two characters as the person sees them (graphemes).
function wrapTo(text: string, width: number, count: number, widthOf: (text: string) => number) {
  const lines: string[] = [];
  let line = "";
  let rest = graphemesOf(text);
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
  // The path of the row on each line of the last draw, or "" for a line with no row. A press and its release use the
  // rows that the person saw.
  private drawn: string[] = [];

  // The list has the result of the first read of this visit to "+". Until then, Enter waits for the read.
  isLoaded = false;
  // Each visit to "+" has its own number: an Enter held for one visit does nothing in a later one.
  visit = 0;
  // The changes of this session, with their versions, while a read is in progress: a read that started before a change
  // does not undo it. With no read in progress, the list keeps no change.
  version = 0;
  private changes: { version: number; apply(entries: Entry[]): Entry[] }[] = [];
  private reads = 0;

  // The changes that the list keeps for the reads in progress.
  get changeCount() {
    return this.changes.length;
  }

  // A read of the store starts: it gives the version of the list at its start.
  beginRead() {
    this.reads++;
    return this.version;
  }

  // A read ends, with or without a result. After the last read in progress, the list keeps no change.
  endRead() {
    this.reads = Math.max(0, this.reads - 1);
    if (this.reads === 0) this.changes = [];
  }

  // A show, a rename or an open of this session changes the entry at once: the list shows no old title, and an open
  // does not write an old title back.
  upsert(entry: Entry) {
    this.change((entries) => [entry, ...entries.filter((one) => one.path !== entry.path)].sort((a, b) => b.shown - a.shown));
  }

  retitle(path: string, title: string) {
    this.change((entries) => entries.map((one) => (one.path === path ? { ...one, title } : one)));
  }

  private change(apply: (entries: Entry[]) => Entry[]) {
    this.version++;
    if (this.reads > 0) this.changes.push({ version: this.version, apply });
    this.entries = apply(this.entries);
  }

  // The entries of a read that started at the version `since`, with each later change of this session.
  landed(entries: Entry[], since: number) {
    this.entries = this.changes.filter((one) => one.version > since).reduce((all, one) => one.apply(all), entries);
    this.isLoaded = true;
  }

  // The path of the row on the line `line` of the last draw, or undefined for the field, the header, an empty line or
  // a line out of the list.
  pathAt(line: number) {
    return this.drawn[line] || undefined;
  }

  // Each visit to the list starts at its top, with no search text, as in Claude Code.
  reset() {
    this.text = "";
    this.toTop();
    this.isRowWanted = false;
    this.isLoaded = false;
    this.visit++;
  }

  // The rows that the list shows: each document that the search keeps, the open tabs first.
  rows(tabs: ReadTab[], homes: Homes) {
    return documentRowsOf(this.entries, tabs, homes, this.text);
  }

  // A new search text starts at the first row: Enter opens the first row that the search keeps.
  type(text: string) {
    this.text += text;
    this.toTop();
  }

  erase() {
    this.text = graphemesOf(this.text).slice(0, -1).join("");
    this.toTop();
  }

  // The first row is the chosen row, at the top of the view.
  private toTop() {
    this.row = 0;
    this.top = 0;
  }

  // The row before (`by` -1) or after (`by` 1) the chosen row, of `count` rows.
  choose(by: number, count: number) {
    this.row = rowAfter(this.row, by, count);
    this.isRowWanted = true;
  }

  // A scroll of `by` lines (the wheel), or of `by` pages, of the rows `rows` in `viewRows` lines. The bounds apply at the
  // event. The chosen row is then a row that is completely in view.
  scroll(by: number, isPage: boolean, rows: { isOpen: boolean }[], viewRows: number) {
    const openCount = rows.filter((one) => one.isOpen).length;
    const last = lastTopOf(listLinesOf(rows.length, openCount), viewRows);
    this.top = Math.max(0, Math.min(last, this.top + (isPage ? by * pageOf(viewRows) : by)));
    this.row = rowInViewOf(rows.length, this.top, viewRows, this.row, openCount);
    this.isRowWanted = false;
  }

  // The lines of the list, `width` columns and `viewRows` lines: the search field, the header and its line, then
  // `ROW_LINES` lines for each row, with the name of each group above its first row. With no document of the project,
  // "No documents" is in the center, with no field.
  lines(tabs: ReadTab[], homes: Homes, width: number, viewRows: number, style: PickStyle) {
    const { widthOf } = style;
    const pad = (line: string) => padTo(line, width, widthOf);
    const center = (text: string, count: number) => {
      const cut = cutTo(text, width, widthOf);
      const line = pad(" ".repeat(Math.max(0, Math.floor((width - widthOf(cut)) / 2))) + style.dim(cut));
      return Array.from({ length: count }, (_, at) => (at === Math.floor((count - 1) / 2) ? line : " ".repeat(width)));
    };
    this.drawn = [];
    if (this.entries.length === 0) return center(LABELS.noDocuments, viewRows);
    const field = pad(cutTo(`${LABELS.search}: ${this.text}▏`, width, widthOf));
    const rows = this.rows(tabs, homes);
    if (rows.length === 0) return [field, ...center(LABELS.noMatch, viewRows - 1)];
    const widths = selectorWidthsOf(width);
    const gap = " ".repeat(SELECTOR_COLUMNS.gap);
    const cellsLine = (cells: string[]) => cells.map((cell, at) => padTo(cell, widths[at] as number, widthOf)).join(gap);
    const header = pad(cutTo(cellsLine(LABELS.columns.map((one, at) => cutTo(one, widths[at] as number, widthOf))), width, widthOf));
    // The keys keep the chosen row in view. After a scroll, the chosen row is a row that is completely in view. When a
    // complete row cannot fit, the first line of the chosen row, with its title, is in view.
    const openCount = rows.filter((one) => one.isOpen).length;
    const last = lastTopOf(listLinesOf(rows.length, openCount), viewRows);
    this.row = Math.min(this.row, rows.length - 1);
    if (this.isRowWanted) this.top = viewRows < ROW_LINES ? rowStartOf(this.row, openCount) : rowTopOf(this.top, this.row, viewRows, openCount);
    this.isRowWanted = false;
    this.top = Math.min(this.top, last);
    this.row = rowInViewOf(rows.length, this.top, viewRows, this.row, openCount);
    const all = [field, style.dim(header), style.dim("─".repeat(width))];
    const paths = ["", "", ""];
    rows.forEach((one, index) => {
      if (index === 0 || index === openCount) {
        all.push(style.dim(pad(cutTo(one.isOpen ? GROUP_LABELS.open : GROUP_LABELS.closed, width, widthOf))));
        paths.push("");
      }
      const cells = one.cells.map((cell, at) => wrapTo(cell, widths[at] as number, ROW_LINES, widthOf));
      for (let line = 0; line < ROW_LINES; line++) {
        const text = pad(cutTo(cellsLine(cells.map((lines) => lines[line] ?? "")), width, widthOf));
        // The title of an unread document has the style of its tab. It is the first column.
        const title = cells[0]?.[line] ?? "";
        const painted = one.isUnread && title !== "" ? style.color(UNREAD_COLOR.pi, style.bold(title)) + text.slice(title.length) : text;
        all.push(index === this.row ? style.chosen(painted) : painted);
        paths.push(one.path);
      }
    });
    this.drawn = paths.slice(this.top, this.top + viewRows);
    return all.slice(this.top, this.top + viewRows);
  }

  // The entry of the chosen row, or undefined with no row.
  chosen(tabs: ReadTab[], homes: Homes) {
    const path = this.rows(tabs, homes)[this.row]?.path;
    return this.entries.find((one) => one.path === path);
  }
}

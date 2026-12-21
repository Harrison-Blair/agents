// The document drawer of Pi: a Markdown document and a width to the lines of the terminal. It draws with the shared
// model of mods/mermaid-render (hooks/model.ts), as the component `document` of the mod does in Claude Code: headings
// in the look of their level, tables that fit or a list for each row, and each Mermaid fence as a colored diagram from
// the script of the mod. This module imports no Pi package: index.ts gives it the measure, the Markdown and the colors
// of Pi (`Kit`).
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { errorLine, headingLook, headingTextOf, linesOf, partsOf, ruleOf, runsOf } from "../../mods/mermaid-render/hooks/model.ts";
import type { Drawing, Look, Part } from "../../mods/mermaid-render/hooks/model.ts";

const SCRIPT = join(realpathSync(dirname(fileURLToPath(import.meta.url))), "..", "..", "mods", "mermaid-render", "scripts", "display.py");

// What the drawer needs from Pi.
export type Kit = {
  // The columns of a text on the terminal, with no count for its styles.
  widthOf(text: string): number;
  // The first columns of a styled text, at most `width`.
  cut(text: string, width: number): string;
  // The lines of a plain text broken at the spaces, each at most `width` columns.
  wrap(text: string, width: number): string[];
  // The lines of Markdown drawn for `width` columns.
  markdown(text: string, width: number): string[];
  // A text in a look of the shared model.
  paint(text: string, look: Look): string;
};

// The Pi theme color of each theme color of Claude Code that the shared model uses.
export const THEME_COLORS: Record<string, string> = {
  suggestion: "accent",
  claude: "syntaxString",
  subtle: "dim",
  inactive: "muted",
  remember: "mdLink",
  success: "success",
  warning: "warning",
  merged: "thinkingMedium",
};

type Rgb = { kind: "rgb"; r: number; g: number; b: number };

// A color `#rrggbb` of a diagram as a Pi color.
function rgbOf(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return { kind: "rgb", r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

// The Pi style (`Theme.style`) of a look: a theme color of Claude Code becomes its Pi theme color, a hex color an RGB
// color.
export function styleOf(look: Look) {
  const color = look.color === undefined ? undefined : look.color.startsWith("#") ? rgbOf(look.color) : THEME_COLORS[look.color];
  return {
    ...(color === undefined ? {} : { fg: color }),
    ...(look.backgroundColor ? { bg: rgbOf(look.backgroundColor) } : {}),
    ...(look.bold ? { bold: true } : {}),
    ...(look.italic ? { italic: true } : {}),
    ...(look.underline ? { underline: true } : {}),
    ...(look.dimColor ? { dim: true } : {}),
  };
}

// The drawing of `source` in `columns` columns from the script of the mod, or why it cannot be drawn. Python 3 can be
// `python3` or `python`. The reason is the error of the first interpreter that failed.
function run(source: string, columns: number): Drawing {
  const input = JSON.stringify({ source, columns });
  let error: string | undefined;
  for (const python of ["python3", "python"]) {
    const done = spawnSync(python, ["-I", "-B", SCRIPT], { input, encoding: "utf8", timeout: 10_000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (done.error) {
      error ??= errorLine(`${python}: ${done.error.message}`);
      continue;
    }
    if (done.status === 0) return JSON.parse(done.stdout) as Drawing;
    error ??= errorLine(done.stderr) || `${python} stopped with exit code ${done.status}`;
  }
  return { reason: error ?? "no Python ran the renderer" };
}

// Each source and width is drawn once: Pi draws a widget again at each change of the screen.
const drawings = new Map<string, Drawing>();

export function drawingOf(source: string, columns: number) {
  const key = JSON.stringify([columns, source]);
  let drawing = drawings.get(key);
  if (drawing === undefined) {
    drawing = run(source, columns);
    if (drawings.size >= 128) drawings.delete(drawings.keys().next().value as string);
    drawings.set(key, drawing);
  }
  return drawing;
}

// A line with no text that shows: only spaces and styles.
const isBlank = (line: string) => line.replace(/\x1b\[[0-9;:]*m|\x1b\]8;[^\x07\x1b]*(?:\x07|\x1b\\)/g, "").trim() === "";

// The lines of a part with no empty lines at their start and end.
function trimmed(lines: string[]) {
  const start = lines.findIndex((line) => !isBlank(line));
  if (start < 0) return [];
  return lines.slice(start, lines.findLastIndex((line) => !isBlank(line)) + 1);
}

// The lines of `text` drawn for `width` columns. The parts are those of `partsOf` of the shared model, with one empty
// line between them, and none above a tight heading. Each line is at most `width` columns of `kit.widthOf`.
export function documentLines(text: string, width: number, kit: Kit) {
  // A text cut and then filled with spaces to `width` columns.
  const fill = (line: string, width: number) => {
    const cut = kit.cut(line, width);
    return cut + " ".repeat(Math.max(0, width - kit.widthOf(cut)));
  };
  // Each border is a `│` between the cells, on each line of the tallest cell of the row.
  const table = ({ names, rows, widths }: Extract<Part, { names: string[] }>) => {
    const row = (cells: string[], isHead: boolean) => {
      const columns = widths.map((width, at) => {
        const shown = linesOf(cells[at] ?? "", width).join("\n");
        const lines = shown.trim() ? kit.markdown(isHead ? `**${shown}**` : shown, width) : [];
        return lines.length > 0 ? lines : [""];
      });
      const height = Math.max(...columns.map((lines) => lines.length));
      return Array.from({ length: height }, (_, line) =>
        `│${columns.map((lines, at) => ` ${fill(lines[line] ?? "", widths[at] as number)} `).join("│")}│`);
    };
    return [
      ruleOf(widths, "┌─┬┐"),
      ...row(names, true),
      rows.length ? ruleOf(widths, "╞═╪╡") : ruleOf(widths, "└─┴┘"),
      ...rows.flatMap((cells, nth) => [...row(cells, false), ruleOf(widths, nth < rows.length - 1 ? "├─┼┤" : "└─┴┘")]),
    ];
  };
  const blocks = partsOf(text, width).map((part) => {
    if ("level" in part) {
      const look = headingLook(part.level);
      const lines = kit.wrap(headingTextOf(part.title), width).map((line) => kit.paint(line, look));
      return { lines: lines.length > 0 ? lines : [""], isTight: part.isTight };
    }
    if ("source" in part) {
      const drawing = drawingOf(part.source, width - part.indent);
      if ("reason" in drawing) return { lines: trimmed(kit.markdown(part.fenced, width)), isTight: false };
      const indent = " ".repeat(part.indent);
      const lines = drawing.lines.map((line) =>
        indent + line.flatMap((chunk) => runsOf(chunk, drawing.styles)).map(([text, look]) => kit.paint(text, look)).join(""));
      return { lines, isTight: false };
    }
    if ("names" in part) return { lines: table(part), isTight: false };
    return { lines: trimmed(kit.markdown(part.text, width)), isTight: false };
  });
  const out: string[] = [];
  for (const [at, { lines, isTight }] of blocks.entries()) {
    if (at > 0 && !isTight) out.push("");
    out.push(...lines);
  }
  return out.map((line) => kit.cut(line, width));
}

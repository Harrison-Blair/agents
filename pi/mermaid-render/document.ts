// The document drawer of Pi: a Markdown document and a width to the lines of the terminal. It draws with the shared
// model of mods/mermaid-render (hooks/model.ts), as the component `document` of the mod does in Claude Code: headings
// in the look of their level, tables that fit or a list for each row, and each Mermaid fence as a colored diagram from
// the script of the mod. This module imports no Pi package: index.ts gives it the measure, the Markdown and the colors
// of Pi (`Kit`).
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { errorLine, headingLook, headingTextOf, partsOf, runsOf, tableLinesOf, unknownPart } from "../../mods/mermaid-render/hooks/model.ts";
import type { Drawing, Look, TablePart } from "../../mods/mermaid-render/hooks/model.ts";

const SCRIPT = join(realpathSync(dirname(fileURLToPath(import.meta.url))), "..", "..", "mods", "mermaid-render", "scripts", "display.py");

// What the drawer needs from Pi.
export type Kit = {
  // The columns of a text on the terminal, with no count for its styles.
  widthOf(text: string): number;
  // The first columns of a styled text, at most `width`. Pi can measure the result wider than `width`: the drawer checks it.
  cut(text: string, width: number): string;
  // The text with no styles and no links.
  plain(text: string): string;
  // The text that ends each style and each link that a line of Markdown leaves open.
  close: string;
  // The lines of a plain text broken at the spaces, each at most `width` columns.
  wrap(text: string, width: number): string[];
  // The lines of Markdown drawn for `width` columns.
  markdown(text: string, width: number): string[];
  // A text in a look of the shared model.
  paint(text: string, look: Look): string;
};

// The Pi theme color of each theme color of Claude Code that the shared model uses.
const THEME_COLORS: Record<string, string> = {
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

// The time of one draw of the script, for all interpreters together. Pi waits for the script before it draws.
const BUDGET_MS = 10_000;

// The drawing of `source` in `columns` columns from the script of the mod, or why it cannot be drawn. Python 3 can be
// `python3` or `python`. The reason is the error of the first interpreter that failed. A run that takes the rest of
// the time stops the draw: the next interpreter does not start.
function run(source: string, columns: number): Drawing {
  const input = JSON.stringify({ source, columns });
  const end = Date.now() + BUDGET_MS;
  let error: string | undefined;
  for (const python of ["python3", "python"]) {
    const timeout = end - Date.now();
    if (timeout <= 0) break;
    const done = spawnSync(python, ["-I", "-B", SCRIPT], { input, encoding: "utf8", timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (done.error) {
      error ??= errorLine(`${python}: ${done.error.message}`);
      if ((done.error as NodeJS.ErrnoException).code === "ETIMEDOUT") break;
      continue;
    }
    if (done.status === 0) return JSON.parse(done.stdout) as Drawing;
    error ??= errorLine(done.stderr) || `${python} stopped with exit code ${done.status}`;
  }
  return { reason: error ?? "no Python ran the renderer" };
}

// Each source and width is drawn once: Pi draws a widget again at each change of the screen.
const drawings = new Map<string, Drawing>();

function drawingOf(source: string, columns: number) {
  const key = JSON.stringify([columns, source]);
  let drawing = drawings.get(key);
  if (drawing === undefined) {
    drawing = run(source, columns);
    if (drawings.size >= 128) drawings.delete(drawings.keys().next().value as string);
    drawings.set(key, drawing);
  }
  return drawing;
}

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// A line at most `width` columns of `kit.widthOf`. When the cut of the styled line is still wider, as for an emoji
// whose two code points have a style change between them, the line loses its styles and keeps the whole characters
// that fit.
function boundTo(line: string, width: number, kit: Kit) {
  const cut = kit.cut(line, width);
  if (kit.widthOf(cut) <= width) return cut;
  let plain = "";
  for (const { segment } of GRAPHEMES.segment(kit.plain(line))) {
    if (kit.widthOf(plain + segment) > width) break;
    plain += segment;
  }
  return plain;
}

// The lines of a part with no empty lines at their start and end.
function trimmed(lines: string[], kit: Kit) {
  const isBlank = (line: string) => kit.plain(line).trim() === "";
  const start = lines.findIndex((line) => !isBlank(line));
  if (start < 0) return [];
  return lines.slice(start, lines.findLastIndex((line) => !isBlank(line)) + 1);
}

// The lines of `text` drawn for `width` columns. The parts are those of `partsOf` of the shared model, with one empty
// line between them, and none above a tight heading. Each line is at most `width` columns of `kit.widthOf`.
export function documentLines(text: string, width: number, kit: Kit) {
  // A styled text cut, closed, and then filled with spaces to `width` columns.
  const fill = (line: string, width: number) => {
    const cut = boundTo(line, width, kit);
    return cut + kit.close + " ".repeat(Math.max(0, width - kit.widthOf(cut)));
  };
  // The Markdown of Pi draws each cell for the width of its column. It can break a line again, so the height of a row
  // is the count of the lines of its tallest drawn cell. Each border is a `│` on each of those lines.
  const table = (part: TablePart) =>
    tableLinesOf(part).flatMap((line) => {
      if ("rule" in line) return [line.rule];
      const columns = line.cells.map((cell, at) => {
        const lines = cell.trim() ? kit.markdown(cell, part.widths[at] as number) : [];
        return lines.length > 0 ? lines : [""];
      });
      const height = Math.max(...columns.map((lines) => lines.length));
      return Array.from({ length: height }, (_, row) =>
        `│${columns.map((lines, at) => ` ${fill(lines[row] ?? "", part.widths[at] as number)} `).join("│")}│`);
    });
  const blocks = partsOf(text, width).map((part) => {
    switch (part.kind) {
      case "heading": {
        const look = headingLook(part.level);
        const lines = kit.wrap(headingTextOf(part.title), width).map((line) => kit.paint(line, look));
        return { lines: lines.length > 0 ? lines : [""], isTight: part.isTight };
      }
      case "diagram": {
        const fence = () => ({ lines: trimmed(kit.markdown(part.fenced, width), kit), isTight: false });
        const drawing = drawingOf(part.source, width - part.indent);
        if ("reason" in drawing) return fence();
        const indent = " ".repeat(part.indent);
        const lines = drawing.lines.map((line) =>
          indent + line.flatMap((chunk) => runsOf(chunk, drawing.styles)).map(([text, look]) => kit.paint(text, look)).join(""));
        // The script and Pi can measure a character differently, for example a Burmese letter. A drawing that Pi
        // measures wider than the width shows its fence.
        return lines.some((line) => kit.widthOf(line) > width) ? fence() : { lines, isTight: false };
      }
      case "table":
        return { lines: table(part), isTight: false };
      case "text":
        return { lines: trimmed(kit.markdown(part.text, width), kit), isTight: false };
      default:
        return unknownPart(part);
    }
  });
  const out: string[] = [];
  for (const [at, { lines, isTight }] of blocks.entries()) {
    if (at > 0 && !isTight) out.push("");
    out.push(...lines);
  }
  return out.map((line) => boundTo(line, width, kit));
}

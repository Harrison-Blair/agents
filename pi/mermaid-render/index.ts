// Draw the Mermaid families that Pi cannot consistently fit in its native TUI. Also export the document drawer
// (`drawDocument`) for the other extensions of this clone, such as pi/sidecar.
import { type ExtensionAPI, getMarkdownTheme, type Theme } from "@earendil-works/pi-coding-agent";
import { Markdown, stripTerminalSequences, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { documentLines, styleOf } from "./document.ts";

const script = join(realpathSync(dirname(fileURLToPath(import.meta.url))), "render.py");

// The lines of a Markdown document for `width` columns, with the measure, the Markdown and the colors of Pi. Each line
// is at most `width` columns of visibleWidth.
export function drawDocument(text: string, width: number, theme: Theme) {
  const markdownTheme = getMarkdownTheme();
  return documentLines(text, width, {
    widthOf: visibleWidth,
    cut: (line, columns) => truncateToWidth(line, columns, ""),
    plain: stripTerminalSequences,
    // The end of an OSC 8 link, and the reset of all styles.
    close: "\x1b]8;;\x1b\\\x1b[0m",
    wrap: wrapTextWithAnsi,
    markdown: (markdown, columns) => [...new Markdown(markdown, 0, 0, markdownTheme).render(columns)],
    paint: (line, look) => theme.style(line, styleOf(look) as Parameters<Theme["style"]>[1]),
  });
}

export default function mermaid(pi: ExtensionAPI) {
  const cache = new Map<string, string>();
  pi.registerMarkdownTransformer((markdown, ctx) => {
    if (ctx.messageType !== "assistant" || !markdown.includes("mermaid")) return markdown;
    const lines = markdown.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const open = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (!open) continue;
      const end = new RegExp("^ {0,3}" + open[2][0] + "{" + open[2].length + ",}\\s*$");
      const start = i;
      while (++i < lines.length && !end.test(lines[i])) {}
      if (i === lines.length || open[3].trim() !== "mermaid") continue;
      const source = lines.slice(start + 1, i).join("\n");
      if (!/^\s*(?:classDiagram|gitGraph)\b/.test(source)) continue;
      const width = ctx.availableWidth - open[1].length;
      const key = JSON.stringify([width, source]);
      let result = cache.get(key);
      if (result === undefined) {
        for (const python of ["python3", "python"]) {
          const run = spawnSync(python, ["-I", "-B", script, String(width)], {
            input: source, encoding: "utf8", timeout: 3000, windowsHide: true,
          });
          if (run.status !== 0) continue;
          result = run.stdout.trimEnd();
          break;
        }
        result ??= "";
        if (cache.size >= 128) cache.delete(cache.keys().next().value!);
        cache.set(key, result);
      }
      if (result) {
        const replacement = result.split("\n").map(line => open[1] + line);
        // Pi's native transformer precedes this one. Discard its generated
        // size warning only when the fallback successfully drew this block.
        let after = i + 1;
        while (after < lines.length && !lines[after].trim()) after++;
        const warning = lines[after]?.replace(/\x1b\[[0-9;]*m/g, "");
        if (warning && /^`Mermaid diagram not rendered: needs \d+ columns, \d+ available`  $/.test(warning)) {
          i = after;
        }
        lines.splice(start, i - start + 1, ...replacement);
        i = start + replacement.length - 1;
      }
    }
    return lines.join("\n");
  });
}

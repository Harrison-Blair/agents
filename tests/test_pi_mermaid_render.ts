// Run: node --test tests/test_pi_mermaid_render.ts
// The Pi extension pi/mermaid-render: the Mermaid fallback of the chat, and the document drawer. Only the Pi packages
// are stubbed. The diagrams come from the script of the mod, mods/mermaid-render/scripts/display.py.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { documentLines, styleOf, type Kit } from "../pi/mermaid-render/document.ts";
import type { Look } from "../mods/mermaid-render/hooks/model.ts";

// The stubs of the Pi packages: a width of code points, and a Markdown that gives the lines of its text.
const modules = new Map([
  ["@earendil-works/pi-coding-agent", "export const getMarkdownTheme = () => ({});"],
  ["@earendil-works/pi-tui", `
    export const visibleWidth = (text) => [...text].length;
    export const truncateToWidth = (text, width) => [...text].slice(0, width).join("");
    export const stripTerminalSequences = (text) => text;
    export const wrapTextWithAnsi = (text) => [text];
    export class Markdown {
      constructor(text) { this.text = text; }
      render() { return this.text.split("\\n"); }
    }
  `],
]);
const stubs = registerHooks({
  resolve(specifier, context, next) {
    const source = modules.get(specifier);
    if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
    return next(specifier, context);
  },
});
const { default: mermaid, drawDocument } = await import("../pi/mermaid-render/index.ts");
stubs.deregister();

let transform;
mermaid({ registerMarkdownTransformer: fn => { transform = fn; } });
const klass = "```mermaid\nclassDiagram\n class Catalog {\n -Path file\n +load(Reader input, bool replace) ReadResult\n }\n```";
const git = "```mermaid\ngitGraph\n commit id: \"Start\"\n branch next\n commit id: \"Work\"\n checkout main\n merge next\n```";
const screen = (text, availableWidth, messageType = "assistant") =>
  transform(text, { availableWidth, messageType, isStreaming: false });

test("Git draws two branch lanes and preserves surrounding prose", () => {
  const displayed = screen("Before\n" + git + "\nAfter", 90);
  assert.match(displayed, /^Before\n/);
  assert.match(displayed, /main[^\n]*●/);
  assert.match(displayed, /next[^\n]*●/);
  assert.match(displayed, /\nAfter$/);
  assert.doesNotMatch(displayed, /gitGraph/);
});

test("resize keeps members and visibility, and removes Pi's resolved width warning", () => {
  const warning = "\n\n`\x1b[33mMermaid diagram not rendered: needs 55 columns, 42 available\x1b[0m`  ";
  const narrow = screen(klass + warning, 42);
  assert.match(narrow, /Catalog/);
  assert.match(narrow, /-Path file/);
  assert.match(narrow, /public/);
  assert.match(narrow, /load\(Reader input, bool replace\) ReadResult/);
  assert.doesNotMatch(narrow, /not rendered|classDiagram/);
  assert.match(screen(klass, 96), /┌─+┐/);
});

test("incomplete input, literal Markdown examples and user messages pass through", () => {
  const partial = git.slice(0, -3);
  assert.equal(screen(partial, 80), partial);
  const example = "````markdown\n" + git + "\n````";
  assert.equal(screen(example, 80), example);
  assert.equal(screen(git, 80, "user"), git);
});

test("a class diagram that draws nothing keeps its source, and boxes have one row between them", () => {
  const broken = "```mermaid\nclassDiagram\n class {\n```";
  assert.equal(screen(broken, 80), broken);
  const pair = screen("```mermaid\nclassDiagram\n User --> Account\n```", 80).split("\n");
  assert.deepEqual(pair.slice(pair.findIndex(line => line.includes("User")) + 2, -1).map(line => line.trim()).slice(0, 3), ["│", "▼", "┌──────────────┐"]);
});

// A kit of the drawer for the tests: a width of code points, a Markdown that removes the marks of bold text and gives
// the lines of its text, and a paint that keeps the text and records its look.
function kit() {
  const looks: [string, Look][] = [];
  const markdowns: string[] = [];
  const own: Kit = {
    widthOf: (text) => [...text].length,
    cut: (text, width) => [...text].slice(0, Math.max(0, width)).join(""),
    plain: (text) => text,
    close: "",
    wrap: (text) => [text],
    markdown: (text) => {
      markdowns.push(text);
      return text.replace(/\*\*/g, "").split("\n");
    },
    paint: (text, look) => {
      looks.push([text, look]);
      return text;
    },
  };
  return { own, looks, markdowns };
}

// The same tables as mods/mermaid-render/tests/mermaid-render.test.tsx.
const TABLE = [
  "| Setting | What it changes |",
  "| --- | :-- |",
  "| Dock width | The width for the pane \\| chat split |",
  "| Limit | 45 percent |",
].join("\n");
const NARROW = [
  "| A | B |",
  "| --- | --- |",
  "| a b | abcdefghi and more words that make the cell long |",
].join("\n");

test("drawer: each heading level has the look of the mod, in the Pi colors; a heading below text has no empty line above it", () => {
  const { own, looks } = kit();
  assert.deepEqual(documentLines("# One\n## Two\n### Three\n#### Four\n##### Five\n###### Six", 60, own), [
    "One", "", "Two", "", "Three", "", "Four", "", "Five", "", "Six",
  ]);
  assert.deepEqual(looks.map(([text, look]) => [text, styleOf(look)]), [
    ["One", { fg: "accent", bold: true, underline: true }],
    ["Two", { fg: "accent", bold: true }],
    ["Three", { bold: true }],
    ["Four", { bold: true, dim: true }],
    ["Five", { bold: true, dim: true }],
    ["Six", { bold: true, dim: true }],
  ]);
  assert.deepEqual(documentLines("# H\nText below.\n## H2\n### H3", 60, kit().own), ["H", "", "Text below.", "H2", "", "H3"]);
  assert.deepEqual(documentLines("## Use `code` and **bold**\n\n#### A [link](https://x.y) here", 60, kit().own), [
    "Use code and bold", "", "A link here",
  ]);
});

test("drawer: a table whose cells fit has columns as wide as their longest cells, and the rules of the mod", () => {
  const { own, markdowns } = kit();
  assert.deepEqual(documentLines(TABLE, 60, own), [
    "┌────────────┬─────────────────────────────────────┐",
    "│ Setting    │ What it changes                     │",
    "╞════════════╪═════════════════════════════════════╡",
    "│ Dock width │ The width for the pane | chat split │",
    "├────────────┼─────────────────────────────────────┤",
    "│ Limit      │ 45 percent                          │",
    "└────────────┴─────────────────────────────────────┘",
  ]);
  assert.deepEqual(markdowns.slice(0, 2), ["**Setting**", "**What it changes**"]);
  // A table with no body row ends with the bottom rule after its head.
  assert.deepEqual(documentLines("| A |\n| - |", 60, kit().own), ["┌─────┐", "│ A   │", "└─────┘"]);
});

test("drawer: a table fits from its least widths, and a cell has the lines of the mod", () => {
  const lines = documentLines(NARROW, 18, kit().own);
  assert.equal(lines[0], "┌─────┬──────────┐");
  assert.deepEqual(lines.slice(3, 11), [
    "│ a b │ abcdefgh │",
    "│     │ i and    │",
    "│     │ more     │",
    "│     │ words    │",
    "│     │ that     │",
    "│     │ make the │",
    "│     │ cell     │",
    "│     │ long     │",
  ]);
  assert.equal(lines.at(-1), "└─────┴──────────┘");
});

test("drawer: a table that cannot fit becomes one list for each row in its text part", () => {
  const { own, markdowns } = kit();
  documentLines(`Before.\n\n${TABLE}\n\nAfter.`, 20, own);
  assert.deepEqual(markdowns, [[
    "Before.",
    "",
    "- **Setting:** Dock width",
    "- **What it changes:** The width for the pane | chat split",
    "",
    "* **Setting:** Limit",
    "* **What it changes:** 45 percent",
    "",
    "After.",
  ].join("\n")]);
});

test("drawer: a diagram draws with the script of the mod, in the colors of its roles and of its styles", () => {
  const { own, looks, markdowns } = kit();
  const lines = documentLines("Before.\n\n```mermaid\nflowchart LR\n A --> B\n style B stroke:#ff0000\n```\n\nAfter.", 60, own);
  assert.equal(lines[0], "Before.");
  assert.equal(lines.at(-1), "After.");
  assert.ok(lines.some((line) => /│ +A +├─►│ +B +│/.test(line)), lines.join("\n"));
  assert.deepEqual(markdowns, ["Before.\n", "\nAfter."]);
  const styles = looks.map(([, look]) => styleOf(look));
  // The box of A has the color of a node, the arrow the color of an arrowhead, and the box of B the color of its style.
  assert.ok(styles.some((style) => style.fg === "accent"));
  assert.ok(styles.some((style) => style.fg === "syntaxString"));
  assert.ok(styles.some((style) => JSON.stringify(style.fg) === JSON.stringify({ kind: "rgb", r: 255, g: 0, b: 0 })));
});

test("drawer: a diagram that is too wide shows its fence text, and draws at a wider width", () => {
  // The drawing needs 39 columns.
  const names = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel"];
  const fenced = ["```mermaid", "sequenceDiagram", ...names.map((name) => ` participant ${name}`), " Alpha->>Hotel: hello", "```"].join("\n");
  const narrow = kit();
  assert.deepEqual(documentLines(fenced, 30, narrow.own), fenced.split("\n"));
  assert.deepEqual(narrow.markdowns, [fenced]);
  const wide = kit();
  const lines = documentLines(fenced, 120, wide.own);
  assert.deepEqual(wide.markdowns, []);
  assert.ok(lines.some((line) => /Alpha.*Hotel/.test(line)), lines.join("\n"));
  assert.ok(lines.every((line) => !line.includes("sequenceDiagram") && [...line].length <= 120));
});

test("drawer: an indented diagram keeps its indent, and each line is at most the width", () => {
  const lines = documentLines("- Item.\n\n  ~~~mermaid\n  flowchart TD\n  A --> B\n  ~~~", 20, kit().own);
  const art = lines.slice(lines.indexOf("") + 1);
  assert.ok(art.length > 2);
  for (const line of art) assert.match(line, /^ {2}/);
  for (const line of lines) assert.ok([...line].length <= 20, line);
});

test("drawer: a diagram that the script fits but Pi measures wider shows its whole fence, and draws at a wider width", () => {
  // The script counts each Burmese word 1 column narrower than Pi and the width of the kit do. The drawing fits 56
  // columns for the script, and its label row needs 59 for Pi.
  const fenced = "```mermaid\nflowchart LR\n A[မြန်မာနိုင်ငံ] --> B[မြန်မာစာ] --> C[စာရင်း] --> D[Archive] --> E[Done]\n```";
  const narrow = kit();
  const shown = documentLines(fenced, 56, narrow.own);
  assert.deepEqual(narrow.markdowns, [fenced]);
  assert.equal(shown[0], "```mermaid");
  assert.ok(shown.every((line) => !line.includes("┌")), shown.join("\n"));
  const wide = kit();
  const lines = documentLines(fenced, 80, wide.own);
  assert.deepEqual(wide.markdowns, []);
  assert.ok(lines.some((line) => /│ +Done +│/.test(line)), lines.join("\n"));
});

test("drawer: a line that the cut of a styled text leaves too wide loses its styles and keeps the whole characters that fit", () => {
  // A cut that measures each run of a style alone, as truncateToWidth of Pi does, keeps the two halves of a styled emoji.
  const own: Kit = { ...kit().own, cut: (text) => text, plain: (text) => text.replace(/<\/?b>/g, ""), widthOf: (text) => [...text.replace(/<\/?b>/g, "").replace(/\uFE0F/g, "")].length + (text.includes("\uFE0F") ? 1 : 0) };
  const lines = documentLines("x".repeat(9) + "<b>❤</b>\uFE0F", 10, own);
  assert.deepEqual(lines, ["x".repeat(9)]);
});

test("drawDocument draws with the Markdown, the measure and the theme of Pi", () => {
  const styles: unknown[] = [];
  const theme = { style: (text: string, style: unknown) => (styles.push(style), text) };
  assert.deepEqual(drawDocument("# Title\nBody **text**.", 40, theme as never), ["Title", "", "Body **text**."]);
  assert.deepEqual(styles, [{ fg: "accent", bold: true, underline: true }]);
});

// The document drawer with a stub of spawnSync: each call gives the next answer of `answers`, and `calls` records it.
type Answer = { status: number | null; stdout?: string; stderr?: string; error?: Error & { code?: string }; delay?: number };
const spawn = { calls: [] as { python: string; timeout: number }[], answers: [] as Answer[] };
(globalThis as Record<string, unknown>).spawnStub = (python: string, _args: string[], options: { timeout: number }) => {
  spawn.calls.push({ python, timeout: options.timeout });
  const answer = spawn.answers.shift();
  // A run that takes time: the stub waits that long.
  if (answer?.delay) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, answer.delay);
  return { stdout: "", stderr: "", ...(answer ?? { status: 0, stdout: JSON.stringify({ lines: [[{ text: "[A]", style: "node" }]], styles: {} }) }) };
};
const spawning = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "node:child_process") return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent("export const spawnSync = (...args) => globalThis.spawnStub(...args);")}` };
    return next(specifier, context);
  },
});
const { documentLines: withStub } = await import("../pi/mermaid-render/document.ts?spawn-stub");
spawning.deregister();
const fence = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``;
const timedOut = () => Object.assign(new Error("spawnSync python3 ETIMEDOUT"), { code: "ETIMEDOUT" });
const missing = () => Object.assign(new Error("spawnSync python3 ENOENT"), { code: "ENOENT" });

test("drawer: a run that takes the time of the draw stops it: no second interpreter, and the fence shows", () => {
  spawn.calls = [];
  spawn.answers = [{ status: null, error: timedOut() }];
  const { own, markdowns } = kit();
  withStub(fence("flowchart TD\n slow"), 40, own);
  assert.deepEqual(spawn.calls.map(({ python }) => python), ["python3"]);
  assert.ok(spawn.calls[0]!.timeout > 9_000 && spawn.calls[0]!.timeout <= 10_000);
  assert.deepEqual(markdowns, [fence("flowchart TD\n slow")]);
});

test("drawer: without python3 the drawer runs python, in the rest of the same time", () => {
  spawn.calls = [];
  spawn.answers = [{ status: null, error: missing(), delay: 300 }];
  const lines = withStub(fence("flowchart TD\n other"), 40, kit().own);
  assert.deepEqual(spawn.calls.map(({ python }) => python), ["python3", "python"]);
  assert.ok(spawn.calls[1]!.timeout <= spawn.calls[0]!.timeout - 300, JSON.stringify(spawn.calls));
  assert.deepEqual(lines, ["[A]"]);
});

test("drawer: the drawer keeps the last 128 drawings: a kept drawing runs no script, the oldest runs it again", () => {
  spawn.answers = [];
  const draw = (nth: number) => withStub(fence(`flowchart TD\n kept${nth}`), 40, kit().own);
  for (let nth = 0; nth <= 128; nth++) draw(nth);
  spawn.calls = [];
  draw(128);
  draw(1);
  assert.equal(spawn.calls.length, 0);
  draw(0);
  assert.equal(spawn.calls.length, 1);
});

// The pi-tui and the pi-coding-agent of the installed Pi, when this machine has one: the release that the Pi launcher
// names in install/current-version. CI installs no Pi package.
const install = join(homedir(), ".pi", "agent", "install");
const version = existsSync(join(install, "current-version")) ? readFileSync(join(install, "current-version"), "utf8").trim() : "";
const packages = join(install, "releases", version, "node_modules", "@earendil-works");
const installed = version !== "" && existsSync(join(packages, "pi-tui", "dist", "index.js"));

test("with the installed Pi, each line of a document with Burmese text, a table and a diagram is at most the width", { skip: installed ? false : "no installed Pi" }, async () => {
  const url = (name: string) => pathToFileURL(join(packages, name, "dist", "index.js")).href;
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: url("pi-tui") };
      if (specifier === "@earendil-works/pi-coding-agent") return { shortCircuit: true, url: url("pi-coding-agent") };
      return next(specifier, context);
    },
  });
  const { drawDocument: withPi } = await import("../pi/mermaid-render/index.ts?installed-pi");
  const { initTheme } = await import(url("pi-coding-agent"));
  const { theme } = await import(pathToFileURL(join(packages, "pi-coding-agent", "dist", "modes", "interactive", "theme", "theme.js")).href);
  const { getOsc8LinkAtColumn, resetCapabilitiesCache, setCapabilities, stripTerminalSequences, visibleWidth } = await import(url("pi-tui"));
  real.deregister();
  initTheme("dark");
  setCapabilities({ images: null, trueColor: true, hyperlinks: true });
  // An emoji whose inline code mark is between its two code points ends a line of 88 columns.
  for (const line of withPi("x".repeat(87) + "`❤`\uFE0F", 88, theme)) assert.ok(visibleWidth(line) <= 88, line);
  // A link that breaks in a cell ends in that cell: the next cell has no link and no style of the link.
  const linked = "| Reference | Status |\n|-|-|\n| [Import and export instructions](https://example.com/docs) | Pending |";
  for (const columns of [40, 60]) {
    const row = withPi(linked, columns, theme).find((line: string) => stripTerminalSequences(line).includes("Pending")) as string;
    const at = stripTerminalSequences(row).indexOf("Pending");
    assert.equal(getOsc8LinkAtColumn(row, at), undefined, `${columns}: ${JSON.stringify(row)}`);
    assert.ok(getOsc8LinkAtColumn(row, 3), `${columns}`);
  }
  // The Markdown of Pi breaks the fence of a diagram that Pi measures wider than the width: the last label shows.
  const burmese = "```mermaid\nflowchart LR\n A[မြန်မာနိုင်ငံ] --> B[မြန်မာစာ] --> C[စာရင်း] --> D[Archive] --> E[Done]\n```";
  const fenceLines = withPi(burmese, 56, theme).map((line: string) => stripTerminalSequences(line).trim());
  assert.ok(fenceLines.join("").includes("E[Done]"), fenceLines.join("\n"));
  assert.ok(withPi(burmese, 80, theme).some((line: string) => /│ +Done +│/.test(stripTerminalSequences(line))));
  resetCapabilitiesCache();
  const text = [
    "# မြန်မာ စာရင်း and a long heading that needs more than one line",
    "မြန်မာ language support and testing for labels in the plan table and dialog. 한국어 텍스트.",
    "",
    "| Name | မြန်မာ |",
    "| --- | --- |",
    "| 한국어 | မြန်မာ language support and testing |",
    "",
    "```mermaid",
    "flowchart LR",
    " A[မြန်မာ] --> B[English]",
    "```",
  ].join("\n");
  for (const columns of [88, 40, 20]) {
    const lines = withPi(text, columns, theme as never);
    assert.ok(lines.length > 5);
    for (const line of lines) assert.ok(visibleWidth(line) <= columns, `${columns}: ${line}`);
  }
  // The script counts မြန်မာ as 5 columns, Pi as 6.
  for (const columns of [14, 20]) {
    const lines = withPi("```mermaid\nflowchart TD\n A[မြန်မာ မြန်မာ မြန်မာ] --> B[မြန်မာ]\n```", columns, theme as never);
    assert.ok(lines.length > 3);
    for (const line of lines) assert.ok(visibleWidth(line) <= columns, `${columns}: ${line}`);
  }
});

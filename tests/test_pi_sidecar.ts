// Run: node --test tests/test_pi_sidecar.ts
// The band of the Pi extension pi/sidecar, through the registered extension: its events, its widget, its keys and its
// command. Only the Pi packages are stubbed. The lists are real files in a temporary Pi agent folder.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { BAND_EXAMPLE, READ_CASES } from "../mods/sidecar/tests/cases.ts";
import { CLAUDE_TOOL_FACTS } from "../mods/sidecar/hooks/replies.ts";
import { test } from "node:test";

// The width of a text is its code points: it differs from cellsOf of the library for a combining mark, as the
// visibleWidth of Pi does. A test below also loads the visibleWidth of an installed Pi.
// The key events of the tests: a key name, a key name with ":repeat" for a held key, and with ":release" for the release
// that a terminal with the Kitty keyboard protocol reports.
// The files of a test that are not on disk (`piFiles`, by path): the stub of node:fs gives them to the extension.
const FS = (name: string, sync: boolean) => `
  import * as real from "${name}";
  export * from "${name}";
  export default real;
  // A test can make an operation of the file system fail: globalThis.piFail(operation, path) throws the error.
  const fail = (operation, path) => globalThis.piFail?.(operation, String(path));
  export ${sync ? "function readFileSync" : "async function readFile"}(path, ...rest) {
    fail("readFile", path);
    const text = globalThis.piFiles?.[path];
    ${sync ? "" : `const hold = globalThis.piHold?.("readFile", String(path));
    if (hold) await hold;`}
    if (text !== undefined) return text;
    return real.${sync ? "readFileSync" : "readFile"}(path, ...rest);
  }
  ${sync ? "" : `export async function access(path, ...rest) {
    fail("access", path);
    if (globalThis.piFiles?.[path] !== undefined) return;
    return real.access(path, ...rest);
  }
  export async function writeFile(path, ...rest) {
    fail("writeFile", path);
    return real.writeFile(path, ...rest);
  }
  export async function rename(from, to) {
    fail("rename", to);
    const hold = globalThis.piHold?.("rename", String(to));
    if (hold) await hold;
    return real.rename(from, to);
  }
  export async function rm(path, ...rest) {
    const hold = globalThis.piHold?.("rm", String(path));
    if (hold) await hold;
    return real.rm(path, ...rest);
  }
  export async function readdir(path, ...rest) {
    fail("readdir", path);
    // A test can hold a read: globalThis.piHold(operation, path), at the call, gives a promise. The read gives its names or
    // its text after the promise.
    const hold = globalThis.piHold?.("readdir", String(path));
    const names = await real.readdir(path, ...rest);
    await hold;
    return names;
  }`}
`;
// The processes that the extension starts: the band needs none.
let processes = 0;
Object.defineProperty(globalThis, "piProcesses", { get: () => processes, set: (count: number) => { processes = count; } });
const CHILD = "const start = () => { globalThis.piProcesses++; return { on() {}, kill() {} }; }; export { start as execFile, start as exec, start as spawn };";
const modules = new Map([
  ["@earendil-works/pi-coding-agent", "export const getAgentDir = () => globalThis.piAgentDir; export const getMarkdownTheme = () => ({});"],
  ["@earendil-works/pi-tui", `
    export const truncateToWidth = (text, width) => [...text].slice(0, width).join("");
    export const stripTerminalSequences = (text) => text;
    export const wrapTextWithAnsi = (text) => [text];
    export class Markdown {
      constructor(text) { this.text = text; }
      // Each line breaks at the width, as the Markdown of Pi does.
      render(width) {
        return this.text.split("\\n").flatMap((line) => line.length <= width ? [line] : Array.from({ length: Math.ceil(line.length / width) }, (_, at) => line.slice(at * width, at * width + width)));
      }
    }
    export const matchesKey = (data, key) => data.replace(/:(repeat|release)$/, "") === key;
    // A key of the keyboard protocol of the terminal: a printable key (CSI u), and its release (event type 3).
    export const isKeyRelease = (data) => data.endsWith(":release") || /:3u$/.test(data);
    export const decodePrintableKey = (data) => {
      const key = /^\\x1b\\[(\\d+)(?:;\\d+)?(?::\\d)?u$/.exec(data);
      return key ? String.fromCodePoint(Number(key[1])) : undefined;
    };
    // The styles of the test themes are tags as <b> and </>: as the codes of a terminal, they have no width.
    export const visibleWidth = (text) => [...text.replace(/<\\/>|<#?[a-zA-Z0-9]+(?: [a-zA-Z]+)?>/g, "")].length;
    // A color of a hex text: only style of a theme takes it.
    export const parseColor = (hex) => ({ hex });
    // The overlay of Pi: the line over the screen, padded to the width.
    export const compositeTuiLine = (_base, line, _start, width) => line + " ".repeat(Math.max(0, width - visibleWidth(line)));
    // The stacks and the scroll view of the layout tree of Pi in fullscreen mode. A stack keeps its children and their
    // entries. A VStack draws its visible entries one below the other.
    class Stack {
      constructor(children = [], options = {}) {
        this.children = [];
        this.entries = [];
        this.gap = options.gap ?? 0;
        for (const child of children) {
          const entry = "render" in child ? { component: child } : child;
          this.children.push(entry.component);
          this.entries.push(entry);
        }
      }
      addChild(component, options = {}) {
        this.children.push(component);
        this.entries.push({ component, ...options });
      }
      clear() {
        this.children.length = 0;
        this.entries.length = 0;
      }
      handleMouse() { return undefined; }
    }
    export class VStack extends Stack {
      render(width) {
        return this.entries.filter((entry) => entry.visible?.({ width, height: 1e9 }) ?? true).flatMap((entry) => entry.component.render(width));
      }
    }
    // An HStack draws its visible entries one below the other too: the tests read their lines, not their columns.
    export class HStack extends Stack {
      render(width) {
        return this.entries.filter((entry) => entry.visible?.({ width, height: 1e9 }) ?? true).flatMap((entry) => entry.component.render(typeof entry.basis === "number" ? entry.basis : width));
      }
    }
    export class ScrollView {
      constructor(child, options = {}) { this.child = child; this.primary = options.primary === true; }
      render(width) { return this.child.render(width); }
    }
  `],
]);
// The stubbed Pi TUI package: the test builds the layout tree of Pi in fullscreen mode with its classes.
const TUI_STUB = `data:text/javascript,${encodeURIComponent(modules.get("@earendil-works/pi-tui") as string)}`;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    // Only the modules of the extension read the files of a test.
    if ((specifier === "node:fs" || specifier === "node:fs/promises") && context.parentURL?.includes("/pi/sidecar/")) {
      return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(FS(specifier, specifier === "node:fs"))}` };
    }
    if (specifier === "node:child_process" && context.parentURL?.includes("/pi/sidecar/")) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(CHILD)}` };
    const source = modules.get(specifier);
    if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
    return next(specifier, context);
  },
});
const { default: register, piTreeOf } = await import("../pi/sidecar/index.ts");
hooks.deregister();
const stub = await import(TUI_STUB);

// The check of the arguments of a tool against its schema: validateToolArguments of the installed Pi, which also turns
// "3" into 3 for a whole number. CI installs no Pi package: there the check gives the arguments as they are.
// The packages of the installed Pi, when this machine has one: the release that the Pi launcher names in
// install/current-version.
const install = join(homedir(), ".pi", "agent", "install");
const version = existsSync(join(install, "current-version")) ? readFileSync(join(install, "current-version"), "utf8").trim() : "";
const packages = join(install, "releases", version, "node_modules", "@earendil-works");
const piAi = join(packages, "pi-ai", "dist", "index.js");
const validate: (tool: unknown, call: { name: string; arguments: unknown }) => unknown = version !== "" && existsSync(piAi)
  ? (await import(pathToFileURL(piAi).href)).validateToolArguments
  : (_tool, call) => call.arguments;

// The files of the documents of a test, by path. They are not on disk.
let piFiles: Record<string, string> = {};
Object.defineProperty(globalThis, "piFiles", { get: () => piFiles });

const AGENT = mkdtempSync(join(tmpdir(), "pi-sidecar-"));
(globalThis as Record<string, unknown>).piAgentDir = AGENT;
// The installed Pi gets its agent folder from this variable. With no value, it writes to the real folder of the person.
process.env.PI_CODING_AGENT_DIR = AGENT;
process.on("exit", () => rmSync(AGENT, { recursive: true, force: true }));
// The choice of "Show completed" is one file for all sessions of the Pi agent folder.
const COMPLETED = join(AGENT, "sidecar", "completed.json");
const CWD = "/home/u/app";
let sessions = 0;

// The same fixtures as mods/sidecar/tests/band.test.tsx.
const TASKS = [
  "# Tasks",
  "",
  "- [x] Read the band API :: explorer-1 (haiku-5-5)",
  "  - [x] Find the row limits :: explorer-1 (haiku-5-5)",
  "- [~] Draw the task list :: builder-1 (sonnet-5-5)",
  "  - [x] Frame with names :: builder-1 (sonnet-5-5)",
  "  - [~] Indented rows :: builder-1 (sonnet-5-5)",
  "- [ ] Review the mod",
  "",
].join("\n");
const REVIEW = "# Review notes\n\n- [ ] Check the names\n- [ ] Check the colors\n";
const THREE = {
  "a.md": "# Review notes for PR 1234\n- [ ] Check the names :: review-1 (gpt-6.2-astra)\n",
  "b.md": "# Questions to the builder\n- [x] One\n- [ ] Two\n- [ ] Three\n",
  "c.md": "# Answers from the builder\n- [ ] Wait\n",
};
function thirty(done: number, notes: Record<number, string> = {}) {
  const lines = ["# Tasks"];
  for (let n = 1; n <= 30; n++) lines.push(`- [${n <= done ? "x" : " "}] Task ${n}${notes[n] ? ` :: ${notes[n]}` : ""}`);
  return lines.join("\n");
}
const PLAN_TEXT = [
  "# Plan: demo", "", "## Overview", "", "- [ ] Not a row: before the section", "",
  "## Tasks", "",
  "- [x] T1 Band :: builder-band (opus-5-5)",
  "  - [x] Review round 1 :: review-band-1 (gpt-6.1-sol)",
  "- [~] T2 Pane :: builder-pane (opus-5-5)",
  "- [ ] T3 Table :: builder-pane (opus-5-5)",
  "", "## Delivery", "", "- [ ] Not a row: after the section", "",
].join("\n");
// The top line of the band with the name of the first list, the line with the name of each other list, a line between the
// side borders, and the bottom line.
const frameTop = (name: string, columns: number) => `╭─ ${name} ${"─".repeat(columns - 5 - name.length)}╮`;
const nextTop = (name: string, columns: number) => `├─ ${name} ${"─".repeat(columns - 5 - name.length)}┤`;
const sideOf = (text: string, columns: number) => `│ ${text}${" ".repeat(columns - 4 - text.length)} │`;
const bottomOf = (columns: number) => `╰${"─".repeat(columns - 2)}╯`;
// The line of a row whose columns after the name have the texts `values`, each as wide as its column: 2 cells are before each
// column, and the arrow is at the right border after a space.
const columnsAt = (text: string, columns: number, values: string[], arrow = " ") => {
  const end = `${values.map((value) => `  ${value}`).join("")} ${arrow}`;
  return sideOf(`${text.padEnd(columns - 4 - end.length)}${end}`, columns);
};
// The status of a row by its mark, as wide as its column. A line with no mark has no status.
const WORDS: Record<string, string> = { "▲": "needs-you", "●": "in-progress", "□": "to-do", "–": "on-hold", "✓": "done" };
const wordOf = (text: string) => (WORDS[text.trimStart()[0] ?? ""] ?? "").padEnd(11);
// The line of a row in a list with no agent and no model: the status shows from 43 columns.
const taskOf = (text: string, columns: number, arrow = " ") => columnsAt(text, columns, columns < 43 ? [] : [wordOf(text)], arrow);
// The line of a row with its status and its agent, in a band with no room for the model. The agent column has `width` cells.
const agentOf = (text: string, agent: string, columns: number, width = agent.length, arrow = " ") => columnsAt(text, columns, [wordOf(text), agent.padEnd(width)], arrow);

// As the theme of Pi, `fg` refuses a hex color.
const named = (color: string) => {
  if (color.startsWith("#")) throw new Error(`Unknown theme color: ${color}`);
  return color;
};
const colors = { success: { hex: "success" }, warning: { hex: "warning" } };
const plain = { colors, fg: (color: string, text: string) => (named(color), text), bg: (_color: string, text: string) => text, bold: (text: string) => text, strikethrough: (text: string) => text, style: (text: string) => text };
const marked = {
  colors,
  fg: (color: string, text: string) => `<${named(color)}>${text}</>`,
  bold: (text: string) => `<b>${text}</>`,
  strikethrough: (text: string) => `<s>${text}</>`,
  bg: (color: string, text: string) => `<bg ${color}>${text}</>`,
  style: (text: string, { fg, bg }: { fg?: { hex?: string }; bg?: { hex?: string } } = {}) => {
    const out = fg?.hex ? `<${fg.hex}>${text}</>` : text;
    return bg?.hex ? `<bg ${bg.hex}>${out}</>` : out;
  },
};

type Options = {
  rows?: number;
  columns?: number;
  files?: Record<string, string>;
  session?: boolean;
  mode?: string;
  theme?: typeof plain;
  cwd?: string;
  id?: string;
  // The rows of other widgets above the prompt.
  others?: number[];
  // The extension, by default with the stubs of the Pi packages.
  extension?: typeof register;
  // The session starts with the choice of "Show completed" of a session before it. By default, no session made a choice.
  keepsChoice?: boolean;
  // The band shows the frames of its moving icons at the time `now`. By default, each moving icon shows as the sign of its state.
  isMoving?: boolean;
  // The entries of the session before the start: a resume.
  entries?: unknown[];
  // Pi in fullscreen mode: the screen draws the layout tree of Pi, with the rows of the footer.
  fullscreen?: boolean;
  footer?: number;
  // The classes of the tree of Pi: by default the stubs, else the classes of the installed Pi.
  classes?: { VStack: typeof stub.VStack; ScrollView: typeof stub.ScrollView };
};
type Handler = (event: unknown, ctx: unknown) => unknown;
type Tool = {
  name: string;
  description: string;
  executionMode?: string;
  parameters: unknown;
  prepareArguments?(args: unknown): unknown;
  execute(id: string, params: unknown, signal: unknown, onUpdate: unknown, ctx: unknown): Promise<{ content: { text: string }[] }>;
};
type Widget = { render(width: number): string[]; handleMouse(event: object): unknown };

// A Pi session with the extension. The test gets the band folder from the system prompt, as the agent does, and writes
// `files` there. The test runs the read of each second itself: it awaits the callback of the interval.
async function start(options: Options = {}) {
  const { rows = 30, columns = 88, files = {}, session = true, mode = "tui", theme = plain, cwd = CWD, id = `session-${++sessions}`, others = [], extension = register, entries = [], fullscreen = false, footer = 4, classes = stub, keepsChoice = false, isMoving = false } = options;
  if (!keepsChoice) rmSync(COMPLETED, { recursive: true, force: true });
  const handlers = new Map<string, Handler[]>();
  const commands = new Map<string, { description: string; handler: (args: string, ctx: unknown) => Promise<void> }>();
  const tools = new Map<string, Tool>();
  // The entries of the session. The active branch is all of them.
  const branch: unknown[] = [...entries];
  extension({
    on(name: string, handler: Handler) { handlers.set(name, [...(handlers.get(name) ?? []), handler]); },
    registerCommand(name: string, command: never) { commands.set(name, command); },
    registerTool(tool: Tool) { tools.set(tool.name, tool); },
    appendEntry(customType: string, data: unknown) { branch.push({ type: "custom", customType, data }); },
  } as never);
  const emit = async (name: string, event: unknown = {}) => {
    const results = [];
    for (const handler of handlers.get(name) ?? []) results.push(await handler(event, ctx));
    return results;
  };
  let factory: ((tui: unknown, theme: unknown) => Widget) | undefined;
  let input: ((data: string) => unknown) | undefined;
  let reader: (() => Promise<void>) | undefined;
  let interval: number | undefined;
  const cleared: unknown[] = [];
  const notes: string[] = [];
  // The prompt: 3 rows, and the text that the person typed.
  const editor = { text: "", getText() { return this.text; }, handleInput(data: string) { this.text += data; }, render: (width: number) => ["─".repeat(width), `> ${editor.text}`, "─".repeat(width)] };
  let focus: object | null = editor;
  // Each section of the dock draws its children one below the other.
  const section = (children: { render(width: number): string[] }[]) => ({ children, render: (width: number) => children.flatMap((one) => one.render(width)) });
  // Pi puts 1 spacer row before the widgets above the prompt.
  const above = section([{ render: () => [""] }]);
  const children = [section([]), section([]), section([]), above, section([editor]), section([]), section([{ render: () => Array(footer).fill("footer") }])];
  // In fullscreen mode, the tree of Pi: the transcript (the primary scroll view) above the dock of the other sections.
  const transcript = new classes.ScrollView({ render: () => ["chat"], invalidate() {} }, { primary: true });
  const tree = new classes.VStack([
    { component: transcript, basis: 0, grow: 1, shrink: 1, minSize: 1 },
    { component: new classes.VStack(children.slice(1)), basis: "auto", grow: 0, shrink: 1, minSize: 1 },
  ]);
  const tui = {
    terminal: { rows, columns },
    mode: fullscreen ? "fullscreen" : "regular",
    layoutRoot: fullscreen ? tree : undefined,
    renders: 0,
    requestRender() { this.renders++; },
    getFocusedComponent: () => focus,
    setFocus(component: object | null) { focus = component; },
    setLayoutRoot(root: unknown) { this.layoutRoot = root; this.renders++; },
    children,
    // The rows of the last paint. In regular mode, Pi gives them with the rows above the screen.
    painted: { rows: [] as string[], top: 0 },
    getScreenLines() { moves.reads++; return [...this.painted.rows]; },
    captureRenderState() { moves.reads++; return { previousLines: [...this.painted.rows], previousViewportTop: this.painted.top }; },
  };
  // The full window of /sidecar: Pi shows the component of `custom` over the screen until `done`. `resize` changes its rows.
  const windowTerminal = { rows };
  let windowed: { component: Widget & { handleInput(data: string): void }; closed: Promise<unknown> } | undefined;
  const ui = {
    // Pi calls the factory at once, as the session starts.
    setWidget(_key: string, value: typeof factory) { factory = value; value?.(tui, theme); },
    onTerminalInput(handler: typeof input) { input = handler; return () => { input = undefined; }; },
    notify(text: string) { notes.push(text); },
    custom(make: (tui: unknown, theme: unknown, keys: unknown, done: (value: unknown) => void) => Widget & { handleInput(data: string): void }) {
      let done: (value: unknown) => void = () => {};
      const closed = new Promise((resolve) => { done = resolve; });
      const component = make({ terminal: windowTerminal, requestRender() {} }, theme, {}, (value) => { windowed = undefined; done(value); });
      windowed = { component, closed };
      return closed;
    },
  };
  const ctx = { mode, cwd, ui, sessionManager: { getSessionFile: () => (session ? join(AGENT, `${id}.jsonl`) : undefined), getSessionId: () => id, getBranch: () => branch } };
  const realSet = globalThis.setInterval;
  globalThis.setInterval = ((callback: () => Promise<void>, ms: number) => {
    reader = callback;
    interval = ms;
    return "timer";
  }) as never;
  try {
    await emit("session_start", { reason: "startup" });
  } finally {
    globalThis.setInterval = realSet;
  }
  const prompt = { sections: {} as Record<string, string> };
  await emit("before_agent_start", { systemPromptOptions: prompt });
  const folder = /The band folder of this session: (.+?)\. Each/.exec(prompt.sections.sidecar ?? "")?.[1];
  const write = (name: string, text: string) => {
    assert.ok(folder, "no band folder");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), text);
  };
  for (const [name, text] of Object.entries(files)) write(name, text);
  await reader?.();
  const widget = factory?.(tui, theme);
  // The wait of the band for its next frame. The test holds it, so no frame comes at a time that the test does not choose.
  // `waits` has each timer that runs, and `wait` is the last one. `rows` is the count of the lines of the band that the terminal
  // shows: the first lines in fullscreen mode, and the last lines in regular mode. `below` is the text of the prompt. A draw and
  // its paint take `cost` milliseconds. `reads` counts the reads of the screen.
  type Wait = { callback: () => void; ms: number };
  const moves: { now: number; rows: number; below: string[]; cost: number; reads: number; isHeld: boolean; waits: Wait[]; readonly wait?: Wait } = {
    now: 600, rows: Number.MAX_SAFE_INTEGER, below: [], cost: 0, reads: 0, isHeld: true, waits: [], get wait() { return this.waits.at(-1); },
  };
  const later: (() => void)[] = [];
  let isMeasure = false;
  const held = <T>(work: () => T): T => {
    if (!moves.isHeld) return work();
    const { setTimeout, clearTimeout, queueMicrotask } = globalThis;
    const { now } = Date;
    globalThis.setTimeout = ((callback: () => void, ms: number) => {
      const wait = { callback, ms };
      moves.waits.push(wait);
      return wait;
    }) as never;
    globalThis.clearTimeout = ((one: unknown) => { moves.waits = moves.waits.filter((wait) => wait !== one); }) as never;
    globalThis.queueMicrotask = (callback) => void later.push(callback);
    Date.now = () => moves.now;
    try {
      return work();
    } finally {
      Object.assign(globalThis, { setTimeout, clearTimeout, queueMicrotask });
      Date.now = now;
    }
  };
  if (widget) {
    const render = widget.render.bind(widget);
    // Pi draws the band, puts its lines on the screen, and then runs the microtasks. A measure paints nothing.
    widget.render = (width) => {
      const lines = held(() => render(width));
      if (isMeasure) {
        held(() => { for (const callback of later.splice(0)) callback(); });
        return lines;
      }
      const hidden = Math.max(0, lines.length - moves.rows);
      tui.painted = { rows: [...Array(5).fill("chat"), ...(fullscreen ? lines.slice(0, moves.rows) : lines), ...moves.below], top: 5 + hidden };
      moves.now += moves.cost;
      held(() => { for (const callback of later.splice(0)) callback(); });
      return lines.map((line) => (isMoving ? line : line.replace(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/g, "●")));
    };
  }
  if (widget) above.children.push(widget, ...others.map((count) => ({ render: () => Array(count).fill("other") })));
  const stop = async (reason = "quit") => {
    const realClear = globalThis.clearInterval;
    globalThis.clearInterval = ((one: unknown) => cleared.push(one)) as never;
    try {
      await held(() => emit("session_shutdown", { reason }));
    } finally {
      globalThis.clearInterval = realClear;
    }
  };
  return {
    folder, prompt, notes, tui, emit, cleared, stop, write, interval, cwd,
    moves,
    hasWidget: () => widget !== undefined, hasInput: () => input !== undefined, hasReader: () => reader !== undefined,
    tree, transcript, editor, focused: () => focus,
    lines: () => widget?.render(columns) ?? [],
    measure() {
      isMeasure = true;
      widget?.render(columns);
      isMeasure = false;
    },
    remove: (name: string) => rmSync(join(folder as string, name)),
    // The read of the band folder of the next second.
    tick: async () => reader?.(),
    // A click on the top line at the first column of `text`. Pi sends the click only to the component that took the press.
    press(text: string) {
      const x = (widget?.render(columns)[0] ?? "").indexOf(text);
      assert.ok(x >= 0, `no "${text}" in the top line`);
      assert.deepEqual(widget?.handleMouse({ type: "press", button: "left", x, y: 0 }), { handled: true, render: false });
      return widget?.handleMouse({ type: "click", button: "left", x, y: 0 });
    },
    mouse: (event: object) => widget?.handleMouse(event),
    wheel: (delta: number, y = 2) => widget?.handleMouse({ type: "wheel", button: "none", x: 4, y, wheelDelta: delta }),
    key: (data: string) => input?.(data),
    // A frame of Pi: it draws the tree of the screen, also the dock with the band.
    frame: () => (tui.layoutRoot ? (tui.layoutRoot as { render(width: number): string[] }).render(tui.terminal.columns) : children.flatMap((one) => one.render(tui.terminal.columns))),
    // A key as Pi gives it: first to the listener of the extension, then to the component with the keys. PageUp and
    // PageDown go to the chat when that component does not take them (`capturesViewportInput`).
    chatKeys: [] as string[],
    type(data: string) {
      if ((input?.(data) as { consume?: boolean } | undefined)?.consume) return;
      const target = focus as { capturesViewportInput?: boolean; handleInput?(data: string): void } | null;
      if ((data === "pageUp" || data === "pageDown") && !target?.capturesViewportInput) this.chatKeys.push(data);
      else target?.handleInput?.(data);
    },
    dialog() { focus = {}; },
    prompt_() { focus = editor; },
    async command(args = "", name = "band") {
      await commands.get(name)?.handler(args, ctx);
      return notes.at(-1);
    },
    // The full window: its lines at the width of the terminal, its keys, and whether it is open.
    window: {
      isOpen: () => windowed !== undefined,
      lines: (width = columns) => windowed?.component.render(width) ?? [],
      key: (data: string) => windowed?.component.handleInput(data),
      mouse: (event: object) => windowed?.component.handleMouse(event),
      closed: () => windowed?.closed,
      resize: (count: number) => { windowTerminal.rows = count; },
    },
    tools,
    branch,
    // A call of a tool through the steps of Pi: the preparation of the arguments, the check against the schema, and the
    // run. An error of a step is the error result of the call.
    async call(name: string, args: Record<string, unknown>) {
      return this.prepare(name, args).run();
    },
    // The preparation and the check of a call now, and its run later: the person can act between the two.
    prepare(name: string, args: Record<string, unknown>) {
      const tool = tools.get(name) as Tool;
      const outcome = (step: () => unknown) => {
        try {
          return { checked: step() };
        } catch (error) {
          return { error: { isError: true, text: (error as Error).message } };
        }
      };
      const prepared = outcome(() => validate(tool, { name, arguments: tool.prepareArguments ? tool.prepareArguments(args) : args }));
      return {
        async run() {
          if ("error" in prepared) return prepared.error as { isError: boolean; text: string };
          try {
            const result = await tool.execute("call", prepared.checked, undefined, undefined, ctx);
            return { isError: false, text: result.content.map((one) => one.text).join("") };
          } catch (error) {
            return { isError: true, text: (error as Error).message };
          }
        },
      };
    },
    // The tabs and the tab in view of the last entry of the extension.
    kept() {
      const last = branch.findLast((one) => (one as { customType?: string }).customType === "sidecar-docs") as { data: { tabs: unknown[]; shown: string } } | undefined;
      return last?.data;
    },
    redraw: (width = columns) => widget?.render(width) ?? [],
  };
}

test("the band draws the lists below each other, each with its name; in regular mode no press works, so there is no control and no arrow, at 88 and 60 columns", async () => {
  for (const columns of [88, 60]) {
    // At 60 columns there is no room for the model.
    const row = (text: string, agent: string, model: string) => columnsAt(text, columns, [wordOf(text), agent, ...(columns === 88 ? [model] : [])]);
    const builder = (text: string) => row(text, "builder-1", "sonnet-5-5");
    const none = (text: string) => row(text, " ".repeat(9), " ".repeat(10));
    const two = await start({ files: { "tasks.md": TASKS, "x-review.md": REVIEW }, columns });
    assert.deepEqual(two.lines(), [
      frameTop("Tasks", columns),
      builder("● Draw the task list"),
      builder("  ● Indented rows"),
      none("□ Review the mod"),
      nextTop("Review notes", columns),
      taskOf("□ Check the names", columns),
      taskOf("□ Check the colors", columns),
      bottomOf(columns),
    ]);
    const three = await start({ files: THREE, columns });
    assert.deepEqual(three.lines(), [
      frameTop("Review notes for PR 1234", columns),
      row("□ Check the names", "review-1", "gpt-6.2-astra"),
      nextTop("Questions to the builder", columns),
      taskOf("□ Two", columns),
      taskOf("□ Three", columns),
      nextTop("Answers from the builder", columns),
      taskOf("□ Wait", columns),
      bottomOf(columns),
    ]);
    const long = await start({ files: { "tasks.md": thirty(9, { 10: "builder-1 (sonnet-5-5)" }) }, rows: 14, columns });
    assert.deepEqual(long.lines(), [
      frameTop("Tasks", columns),
      builder("□ Task 10"),
      ...["□ Task 11", "□ Task 12", "□ Task 13", "↓ 17 more"].map(none),
      bottomOf(columns),
    ]);
  }
});

test("the name of each list is bold; a press on a name, on the frame or on a row with no plan goes on to Pi", async () => {
  const styled = await start({ files: { "tasks.md": TASKS, "x-review.md": REVIEW }, columns: 57, theme: marked });
  assert.match(styled.lines()[0]!, /<b>Tasks<\/>/);
  assert.match(styled.lines()[1]!, /<#ca80ff>●<\/> Draw the task list/);
  assert.match(styled.lines()[4]!, /<b>Review notes<\/>/);
  const band = await start({ files: { "tasks.md": TASKS, "x-review.md": REVIEW }, fullscreen: true });
  for (const [x, y] of [[3, 0], [1, 0], [4, 1], [4, 4]] as const) assert.equal(band.mouse({ type: "press", button: "left", x, y }), undefined);
});

test("a list file that names a plan draws the open rows of the plan section; a change of the plan shows at the next read", async () => {
  const plan = join(AGENT, "plan-demo.md");
  writeFileSync(plan, PLAN_TEXT);
  const band = await start({ files: { "tasks-demo.md": `# Band demo\nplan: ${plan}\n- [ ] Own row of the list file\n` }, columns: 60 });
  assert.deepEqual(band.lines(), [frameTop("Band demo", 60), agentOf("● T2 Pane", "builder-pane", 60), agentOf("□ T3 Table", "builder-pane", 60), bottomOf(60)]);
  writeFileSync(plan, PLAN_TEXT.replace("- [~] T2 Pane", "- [x] T2 Pane"));
  const renders = band.tui.renders;
  // The read runs each second.
  assert.equal(band.interval, 1000);
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("Band demo", 60), agentOf("□ T3 Table", "builder-pane", 60), bottomOf(60)]);
  assert.equal(band.tui.renders, renders + 1);
});

test("/band hides the band and shows it again; with an argument or with no list it changes nothing", async () => {
  const band = await start({ files: { "tasks.md": REVIEW }, columns: 60 });
  assert.equal(await band.command("now"), "sidecar: the command /band takes no argument.");
  assert.equal(band.lines().length, 4);
  assert.equal(await band.command(), "sidecar: the band is hidden. A new list, a new document that is not on the screen, or /band shows it again.");
  assert.deepEqual(band.lines(), []);
  assert.equal(band.wheel(1), undefined);
  assert.equal(band.key("shift+pageDown"), undefined);
  assert.equal(await band.command(), "sidecar: the band is shown.");
  assert.equal(band.lines().length, 4);
  const empty = await start({ columns: 60 });
  assert.equal(await empty.command(), "sidecar: there is no task list and nothing new to read.");
  assert.deepEqual(empty.lines(), []);
});

test("hidden, and a row of that list changes: the band stays hidden", async () => {
  const band = await start({ files: { "tasks.md": REVIEW }, columns: 60 });
  await band.command();
  band.write("tasks.md", REVIEW.replace("- [ ] Check the names", "- [x] Check the names") + "- [ ] A new row\n");
  await band.tick();
  assert.deepEqual(band.lines(), []);
});

test("hidden, and a new list file appears: the band shows each list", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a\n" }, columns: 60 });
  await band.command();
  await band.tick();
  assert.deepEqual(band.lines(), []);
  band.write("b.md", "# B\n- [ ] b\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("A", 60), taskOf("□ a", 60), nextTop("B", 60), taskOf("□ b", 60), bottomOf(60)]);
});

test("hidden, and a file with only its title gets its first task line: the band shows", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a\n", "b.md": "# B\n" }, columns: 60 });
  await band.command();
  await band.tick();
  assert.deepEqual(band.lines(), []);
  band.write("b.md", "# B\n- [ ] b\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("A", 60), taskOf("□ a", 60), nextTop("B", 60), taskOf("□ b", 60), bottomOf(60)]);
});

test("a list leaves the band when its last task is done, and the next list shows", async () => {
  const band = await start({ files: { "a.md": "# A\n- [x] a1\n- [ ] a2\n", "b.md": "# B\n- [ ] b1\n" }, columns: 40 });
  band.write("a.md", "# A\n- [x] a1\n- [x] a2\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("B", 40), taskOf("□ b1", 40), bottomOf(40)]);
});

test("with the only list finished there is no band and no list for /band; an added open task shows the list again", async () => {
  const band = await start({ files: { "a.md": "# A\n- [x] a1\n" }, columns: 40 });
  assert.deepEqual(band.lines(), []);
  assert.equal(await band.command(), "sidecar: there is no task list and nothing new to read.");
  band.write("a.md", "# A\n- [x] a1\n- [ ] a2\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("A", 40), taskOf("□ a2", 40), bottomOf(40)]);
});

test("a removed list file leaves the band at the next read, and the list after it comes into view", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a1\n", "b.md": "# B\n- [ ] b1\n" }, columns: 40 });
  band.remove("a.md");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("B", 40), taskOf("□ b1", 40), bottomOf(40)]);
});

// 21 open tasks in a body of 5 lines (band of 7 rows): Task 10 to Task 30.
const OPEN_21 = { "tasks.md": thirty(9) };
const PART_START = ["□ Task 10", "□ Task 11", "□ Task 12", "□ Task 13", "↓ 17 more"];
const body = (texts: string[]) => texts.map((text) => taskOf(text, 60));

test("the wheel over the band scrolls the band by its lines; the top line stays; the wheel stops at each end", async () => {
  const band = await start({ files: OPEN_21, rows: 14, columns: 60 });
  const top = band.lines()[0];
  assert.deepEqual(band.lines().slice(1, -1), body(PART_START));
  assert.deepEqual(band.wheel(3), { handled: true, render: true });
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 3 more", "□ Task 13", "□ Task 14", "□ Task 15", "↓ 15 more"]));
  assert.equal(band.lines()[0], top);
  band.wheel(100);
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 17 more", "□ Task 27", "□ Task 28", "□ Task 29", "□ Task 30"]));
  // The scroll stopped at the last start: one wheel step up moves at once.
  band.wheel(-1);
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 16 more", "□ Task 26", "□ Task 27", "□ Task 28", "↓ 2 more"]));
  band.wheel(-100);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 10", "□ Task 11", "□ Task 12", "□ Task 13", "↓ 17 more"]));
  // With no band, the wheel goes on to the transcript.
  const empty = await start({ rows: 14, columns: 60 });
  assert.equal(empty.wheel(3), undefined);
});

test("shift+pageDown and shift+pageUp page the band, at the prompt and in a dialog; other keys go on", async () => {
  // 24 rows: in a dialog the band has 8 rows (a body of 6 lines), at the prompt 12 rows (a body of 10 lines).
  const band = await start({ files: OPEN_21, rows: 24, columns: 60 });
  band.dialog();
  const first = body(["□ Task 10", "□ Task 11", "□ Task 12", "□ Task 13", "□ Task 14", "↓ 16 more"]);
  assert.deepEqual(band.lines().slice(1, -1), first);
  assert.equal(band.key("x"), undefined);
  // One page keeps two rows of the page before it.
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 4 more", "□ Task 14", "□ Task 15", "□ Task 16", "□ Task 17", "↓ 13 more"]));
  assert.deepEqual(band.key("shift+pageUp"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), first);
  band.prompt_();
  assert.equal(band.lines().length, 12);
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 8 more", ...[18, 19, 20, 21, 22, 23, 24, 25].map((n) => `□ Task ${n}`), "↓ 5 more"]));
});

test("a key release does nothing, and a repeat of a held key moves again", async () => {
  const band = await start({ files: OPEN_21, rows: 14, columns: 60 });
  band.lines();
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.equal(band.key("shift+pageDown:release"), undefined);
  assert.match(band.lines()[1]!, /↑ 3 more/);
  assert.deepEqual(band.key("shift+pageDown:repeat"), { consume: true });
  assert.match(band.lines()[1]!, /↑ 6 more/);
});

test("a page down and a page up before the next draw: the scroll stops at the end at each key", async () => {
  const band = await start({ files: OPEN_21, rows: 14, columns: 60 });
  band.lines();
  band.wheel(100);
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 17 more", "□ Task 27", "□ Task 28", "□ Task 29", "□ Task 30"]));
  band.key("shift+pageDown");
  band.key("shift+pageUp");
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 14 more", "□ Task 24", "□ Task 25", "□ Task 26", "↓ 4 more"]));
  band.wheel(-100);
  band.wheel(2);
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 2 more", "□ Task 12", "□ Task 13", "□ Task 14", "↓ 16 more"]));
});
test("alt+] and alt+[ go on while no document is on the screen, and the band keeps its scroll", async () => {
  piFiles = DOCS;
  const band = await start({ files: { ...OPEN_21, "x-review.md": REVIEW }, rows: 14, columns: 60 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  band.lines();
  band.wheel(5);
  const before = band.lines();
  for (const key of ["alt+]", "alt+["]) assert.equal(band.key(key), undefined);
  assert.deepEqual(band.lines(), before);
  assert.equal(band.kept()?.shown, PLAN_DOC);
});

test("after a scroll, a list that comes to an empty band starts at its first row", async () => {
  const band = await start({ files: OPEN_21, rows: 14, columns: 60 });
  band.lines();
  band.wheel(100);
  band.remove("tasks.md");
  await band.tick();
  assert.deepEqual(band.lines(), []);
  band.write("tasks.md", OPEN_21["tasks.md"]);
  await band.tick();
  assert.deepEqual(band.lines().slice(1, -1), body(PART_START));
});

test("in a dialog the band takes at most a third of the terminal rows, and leaves rows for the dialog and other widgets", async () => {
  const band = await start({ files: OPEN_21, rows: 30, columns: 60 });
  assert.equal(band.lines().length, 15);
  band.dialog();
  assert.equal(band.lines().length, 10);
  band.prompt_();
  assert.equal(band.lines().length, 15);
  // Two widgets of 4 rows above the prompt: the dialog keeps 16 rows, so the band has 6.
  const crowded = await start({ files: OPEN_21, rows: 30, columns: 60, others: [4, 4] });
  assert.equal(crowded.lines().length, 15);
  crowded.dialog();
  assert.equal(crowded.lines().length, 6);
  // 18 rows: the dialog takes the rows, and the band has no room.
  const small = await start({ files: OPEN_21, rows: 18, columns: 60 });
  assert.equal(small.lines().length, 9);
  small.dialog();
  assert.deepEqual(small.lines(), []);
});
test("the band folder is in the Pi agent folder, by project and session, and the system prompt names it", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a\n" }, id: "named" });
  const folder = band.folder as string;
  assert.equal(join(folder, "..", ".."), join(AGENT, "sidecar", basename(join(folder, "..", ".."))));
  assert.equal(basename(join(folder, "..")), "named");
  assert.equal(basename(folder), "band");
  assert.match(basename(join(folder, "..", "..")), /^app-[0-9a-f]{16}$/);
  assert.equal(band.lines().length, 3);
});

test("two projects with one session id have two band folders; a long or non-Latin working directory has a short key", async () => {
  const dotted = await start({ cwd: "/x/repo.app", id: "release", files: { "only.md": "# Only for repo.app\n- [ ] a\n" } });
  const dashed = await start({ cwd: "/x/repo-app", id: "release" });
  assert.notEqual(dashed.folder, dotted.folder);
  assert.match(dotted.lines()[0]!, /Only for repo\.app/);
  assert.deepEqual(dashed.lines(), []);
  const one = await start({ cwd: "C:\\开发\\仓库", id: "release" });
  const two = await start({ cwd: "C:\\开发\\测试", id: "release" });
  assert.notEqual(one.folder, two.folder);
  // A working directory of 300 characters in one name: the key is one folder name of at most 57 characters.
  const long = await start({ cwd: `/x/${"a".repeat(300)}`, id: "release", files: { "a.md": "# A\n- [ ] a\n" } });
  const key = basename(join(long.folder as string, "..", ".."));
  assert.ok(key.length <= 57, key);
  assert.equal(long.lines().length, 3);
});
test("with no session file (pi --no-session) there is no band folder and no prompt line, and the band shows only documents; in print mode there is no band", async () => {
  const none = await start({ session: false });
  assert.equal(none.folder, undefined);
  assert.deepEqual(none.lines(), []);
  piFiles = { "/d/notes.md": "# Notes\n\nText." };
  assert.equal((await none.call("sidecar_show", { path: "/d/notes.md", title: "Notes" })).isError, false);
  assert.match(none.lines()[0] ?? "", /Notes/);
  const print = await start({ mode: "print", files: { "a.md": "# A\n- [ ] a\n" } });
  assert.ok(print.folder);
  assert.equal(print.hasWidget(), false);
  assert.equal(print.hasInput(), false);
  assert.equal(print.hasReader(), false);
});
test("the end of the session stops the reads and the keys", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a\n" }, columns: 40 });
  assert.equal(band.hasInput(), true);
  await band.stop();
  assert.deepEqual(band.cleared, ["timer"]);
  assert.equal(band.hasInput(), false);
});
test("Pi gets the skills tasks and pane from the one copy in the mod", async () => {
  const band = await start();
  const [found] = (await band.emit("resources_discover", { cwd: CWD, reason: "startup" })) as { skillPaths: string[] }[];
  assert.equal(found?.skillPaths.length, 2);
  for (const [at, name] of ["tasks", "pane"].entries()) {
    const skill = join(found!.skillPaths[at]!, "SKILL.md");
    assert.equal(skill, join(import.meta.dirname, "..", "mods", "sidecar", "skills", name, "SKILL.md"));
    // A checkout with CRLF line ends gives the same text.
    const text = readFileSync(skill, "utf8").replace(/\r\n/g, "\n");
    assert.match(text, new RegExp(`^---\nname: ${name}\n`));
    assert.match(text, /\n## Pi\n/);
  }
});

// A list of 30 tasks; `doing` are the tasks in progress.
const inProgress = (doing: number[]) => ["# Tasks", ...Array.from({ length: 30 }, (_, at) => `- [${doing.includes(at + 1) ? "~" : " "}] Task ${at + 1}`)].join("\n");
const cells = (line: string) => [...line].length;

test("in a band of 24 and of 18 columns each line keeps its borders (C30)", async () => {
  const wide = await start({ files: { "list.md": inProgress([1, 2, 30]).replace("[ ] Task 9", "[!] Task 9") }, rows: 10, columns: 24 });
  assert.deepEqual(wide.lines(), [frameTop("Tasks", 24), taskOf("● Task 1", 24), taskOf("● Task 2", 24), sideOf("↓ 28 more, 1 needs-…", 24), bottomOf(24)]);
  const narrow = await start({ files: { "list.md": inProgress([30]) }, rows: 10, columns: 18 });
  assert.deepEqual(narrow.lines(), [frameTop("Tasks", 18), taskOf("□ Task 1", 18), taskOf("□ Task 2", 18), taskOf("↓ 28 more", 18), bottomOf(18)]);
});

test("at 18 columns a second list and a deep row keep each line in the terminal width, also at a redraw", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] Alpha\n" }, columns: 18 });
  assert.ok(band.lines().every((line) => cells(line) <= 18));
  band.write("b.md", `# B\n- [ ] Beta\n${"  ".repeat(12)}- [~] Deep row :: agent (model)\n`);
  await band.tick();
  for (const line of band.lines()) assert.ok(cells(line) <= 18, line);
  assert.match(band.lines()[0]!, /^╭─ .*─╮$/);
  assert.ok(band.lines().some((line) => line.includes("●")));
  for (const width of [1, 3, 5, 6, 7, 9]) {
    const tiny = await start({ files: { "a.md": "# A\n- [ ] Alpha\n", "b.md": "# B\n- [ ] Beta\n" }, columns: width, fullscreen: true });
    for (const line of tiny.lines()) assert.ok(cells(line) <= width, `${width}: ${line}`);
  }
  // The cut of a line keeps its styles.
  const styled = await start({ files: { "a.md": "# A\n- [ ] Alpha\n", "b.md": "# B\n- [ ] Beta\n" }, columns: 6, theme: marked });
  assert.match(styled.lines()[2]!, /<b>B<\/>/);
});

test("redesign R11: a press on a request opens its plan, in the pane or in the full window; a list that changes its order before the click changes nothing", async () => {
  piFiles = { "/d/a.md": "# Plan A", "/d/b.md": "# Plan B", "/d/c.md": "# Plan C" };
  const row = (name: string, mark = " ") => `- [${mark}] Q${name} Request ${name}\n    plan: /d/${name.toLowerCase()}.md\n`;
  const files = { "0.md": `# Dispatch\n${row("A")}${row("B")}${row("C")}- [ ] Q9 With no plan\n` };
  const band = await start({ files, fullscreen: true, columns: 120 });
  const y = band.lines().findIndex((line) => line.includes("QC Request C"));
  assert.equal(y, 3);
  assert.deepEqual(band.mouse({ type: "press", button: "left", x: 9, y }), { handled: true, render: false });
  // A row moves between the draw and the click: the press opens the plan of the row that was drawn.
  band.write("0.md", `# Dispatch\n${row("C", "!")}${row("A")}${row("B")}`);
  await band.tick();
  assert.match(band.lines()[1]!, /QC Request C/);
  assert.deepEqual(band.mouse({ type: "click", button: "left", x: 9, y }), { handled: true, render: true });
  await settled();
  // The tab has the title of the request, and is read.
  assert.deepEqual(band.kept(), { tabs: [{ path: "/d/c.md", title: "Plan: QC Request C" }], shown: "/d/c.md", pane: true });
  assert.ok(band.frame().some((line) => line.includes("Plan C")));
  // A plan with a title in the list of the project opens with that title. A press on the plan of an open tab adds no tab.
  await band.call("sidecar_show", { path: "/d/a.md", title: "Shown A" });
  await band.call("sidecar_tabs", { action: "close", path: "/d/a.md" });
  for (const name of ["A", "C", "A"]) {
    clickBand(band, `Q${name} Request`);
    await settled();
  }
  assert.deepEqual(band.kept()?.tabs, [{ path: "/d/c.md", title: "Plan: QC Request C" }, { path: "/d/a.md", title: "Shown A" }]);
  assert.equal(band.kept()?.shown, "/d/a.md");
  // At 90 columns the full window opens. A row with no plan does nothing.
  const narrow = await start({ files, fullscreen: true, columns: 90 });
  const at = narrow.lines().findIndex((line) => line.includes("Q9"));
  assert.equal(narrow.mouse({ type: "press", button: "left", x: 9, y: at }), undefined);
  clickBand(narrow, "QB Request");
  await settled();
  assert.equal(narrow.window.isOpen(), true);
  assert.ok(narrow.window.lines().some((line) => line.includes("Plan B")));
});

test("redesign R11, R8: a press on a request that still names round 1 has the arrow and opens the tab of round 2, also when the file of round 1 is gone, and adds no tab", async () => {
  piFiles = { ...DOCS, "/d/r1.md": "# Round one", "/d/r2.md": "# Round two" };
  const files = { "0.md": "# Dispatch\n- [~] Q1 Pitch\n    plan: /d/r1.md\n" };
  const band = await start({ files, fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: "/d/r1.md", title: "Plan: Q1" });
  await band.call("sidecar_show", { path: "/d/r2.md", title: "Plan: Q1", replaces: "/d/r1.md" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  for (const isGone of [false, true]) {
    if (isGone) {
      delete piFiles["/d/r1.md"];
      // The read of the next second finds no file.
      await band.tick();
    }
    await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC });
    assert.match(band.lines()[1]!, /Q1 Pitch.* › │$/);
    clickBand(band, "Q1 Pitch");
    await settled();
    assert.equal(band.kept()?.shown, "/d/r2.md");
    assert.deepEqual(band.kept()?.tabs.map((one) => (one as { path: string }).path), ["/d/r2.md", NOTES_DOC]);
    assert.ok(band.frame().some((line) => line.includes("Round two")));
  }
});

test("redesign R11: a press on a request whose plan is gone has no arrow, opens nothing and gives a notice", async () => {
  piFiles = {};
  const band = await start({ files: { "0.md": "# Dispatch\n- [ ] Q1 Gone\n    plan: /d/gone.md\n" }, fullscreen: true, columns: 90 });
  assert.match(band.lines()[1]!, /Q1 Gone.* {3}│$/);
  clickBand(band, "Q1 Gone");
  await settled();
  assert.equal(band.window.isOpen(), false);
  assert.equal(band.kept(), undefined);
  assert.equal(band.notes.at(-1), 'Sidecar: the file of "Plan: Q1 Gone" is gone.');
});

test("/reload keeps the hide of the same session", async () => {
  const files = { "a.md": "# A\n- [x] a1\n- [ ] a2\n" };
  const first = await start({ files, id: "reloaded", columns: 40 });
  await first.command();
  await first.stop("reload");
  const second = await start({ id: "reloaded", columns: 40 });
  assert.deepEqual(second.lines(), []);
  assert.equal(await second.command(), "sidecar: the band is shown.");
  // Another session starts with the band.
  const other = await start({ files, columns: 40 });
  assert.deepEqual(other.lines(), [frameTop("A", 40), taskOf("□ a2", 40), bottomOf(40)]);
});


// A long Burmese task and a long English task, each with an agent and a model.
const LONG = [
  "# A",
  "- [ ] မြန်မာ language support and testing for labels in the plan table and dialog :: builder (opus-5-5)",
  "- [ ] English language support and testing for labels in the plan table and dialog :: builder (opus-5-5)",
  "",
].join("\n");

// The lines with the agent, and the column where the agent of each starts, with the measure `widthOf`.
function agentColumns(lines: string[], widthOf: (text: string) => number) {
  return lines.filter((line) => line.includes("builder")).map((line) => widthOf(line.slice(0, line.lastIndexOf("builder"))));
}

const BURMESE = "# မြန်မာ စာရင်း\n- [ ] မြန်မာ\n- [~] မြန်မာ စာ :: agent (model)\n";

test("a Burmese name and task keep each line at the terminal width of Pi, also at a redraw", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] English\n" } });
  band.write("a.md", BURMESE);
  await band.tick();
  const lines = band.lines();
  assert.equal(lines.length, 4);
  for (const line of lines) assert.equal(cells(line), 88, line);
  assert.match(lines[1]!, /^│ □ မြန်မာ +to-do +│$/);
});

test("a long Burmese task is cut in one line with the measure of Pi, and the agent keeps its column", async () => {
  for (const columns of [88, 60, 40, 30]) {
    const band = await start({ files: { "a.md": LONG }, columns, rows: 60 });
    const lines = band.lines();
    assert.equal(lines.length, 4);
    for (const line of lines) assert.equal(cells(line), columns, line);
    for (const line of lines.slice(1, -1)) assert.match(line, /^│ □ .*… /);
    // The columns of 88 cells: the status, the agent of 7 cells, the model of 8 cells and the arrow. The model goes at 60
    // columns, the status at 40, and the agent at 30.
    const at = { 88: 88 - 2 - 2 - 10 - 7, 60: 60 - 2 - 2 - 7, 40: 40 - 2 - 2 - 7 }[columns];
    assert.deepEqual(agentColumns(lines, cells), at === undefined ? [] : [at, at]);
  }
});

// The visibleWidth of the installed Pi. CI installs no Pi package.
const tuiOf = join(packages, "pi-tui", "dist", "index.js");
const installed = version !== "" && existsSync(tuiOf) ? tuiOf : undefined;

test("with the visibleWidth of the installed Pi, each line of a Burmese list is at most the terminal width", { skip: installed ? false : "no installed Pi" }, async () => {
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: pathToFileURL(installed as string).href };
      const source = modules.get(specifier);
      if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
      return next(specifier, context);
    },
  });
  const { default: withPi } = await import("../pi/sidecar/index.ts?installed-pi");
  const { visibleWidth } = await import(pathToFileURL(installed as string).href);
  real.deregister();
  for (const columns of [88, 30, 18]) {
    const band = await start({ files: { "a.md": "# A\n- [ ] English\n" }, columns, extension: withPi });
    band.write("a.md", BURMESE);
    await band.tick();
    const lines = band.lines();
    assert.ok(lines.length >= 3);
    for (const line of lines) assert.ok(visibleWidth(line) <= columns, `${columns}: ${line}`);
    for (const line of lines.slice(1)) assert.equal(visibleWidth(line), columns, `${columns}: ${line}`);
  }
  for (const columns of [88, 60, 40]) {
    const band = await start({ files: { "a.md": LONG }, columns, extension: withPi });
    assert.deepEqual(agentColumns(band.lines(), visibleWidth), columns === 88 ? [67, 67] : [columns - 11, columns - 11]);
  }
});

test("at 18 columns a click on the frame where a cut name or control was does nothing", async () => {
  for (const columns of [11, 12, 13, 14, 18]) {
    const band = await start({ files: { "a.md": "# A\n- [ ] Alpha\n", "b.md": "# B\n- [ ] Beta\n" }, columns });
    const top = band.lines()[0]!;
    for (const x of [columns - 2, columns - 1]) {
      assert.match(top[x]!, /[─╮ ]/);
      assert.equal(band.mouse({ type: "press", button: "left", x, y: 0 }), undefined, `${columns}: ${x}`);
      assert.equal(band.mouse({ type: "click", button: "left", x, y: 0 }), undefined);
    }
    assert.equal(band.lines()[0], top);
    assert.match(band.lines()[1]!, /□ A/);
  }
});

test("a band of 2 body lines in a dialog still pages and scrolls; with no rows it leaves the keys to the dialog", async () => {
  // 20 rows: in a dialog the band has 4 rows, a body of 2 lines.
  const band = await start({ files: OPEN_21, rows: 20, columns: 60 });
  band.dialog();
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 10", "□ Task 11"]));
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 11", "□ Task 12"]));
  band.wheel(3);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 14", "□ Task 15"]));
  band.wheel(100);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 29", "□ Task 30"]));
  band.wheel(-1);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 28", "□ Task 29"]));
  // Down past the end and up 1 before a draw: the end of a compact body is the last 2 rows.
  band.wheel(5);
  band.wheel(-1);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 28", "□ Task 29"]));
  // 18 rows: the dialog takes all rows of the band.
  const small = await start({ files: { ...OPEN_21, "x-review.md": REVIEW }, rows: 18, columns: 60 });
  small.dialog();
  assert.deepEqual(small.lines(), []);
  assert.equal(small.key("alt+]"), undefined);
  assert.equal(small.key("shift+pageDown"), undefined);
  small.prompt_();
  assert.deepEqual(small.lines().slice(1, 3), body(["□ Task 10", "□ Task 11"]));
});

// A press and its release on the first `text` of the band.
function clickBand(band: Awaited<ReturnType<typeof start>>, text: string) {
  const lines = band.lines();
  const y = lines.findIndex((line) => line.includes(text));
  assert.ok(y >= 0, `no "${text}" in the band`);
  const x = lines[y]!.indexOf(text);
  assert.deepEqual(band.mouse({ type: "press", button: "left", x, y }), { handled: true, render: false });
  return band.mouse({ type: "click", button: "left", x, y });
}

// The reads of files that a press started are done.
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

// The documents in the full window of /sidecar: a session whose lines, presses, wheel and keys are those of the full
// window. The window has all rows of the terminal: the tab row, the body, a rule and the line of the keys.
async function windowed(options: Options = {}) {
  const band = await start({ fullscreen: true, ...options });
  await band.command("", "sidecar");
  const { window } = band;
  return Object.assign(band, {
    lines: () => window.lines(),
    redraw: (width?: number) => window.lines(width),
    // The lines of the body with their text, at a tab row of one line.
    body: (width?: number) => window.lines(width).slice(1, -2).map((line) => line.trimEnd()),
    key: (data: string) => window.key(data),
    mouse: (event: object) => window.mouse(event),
    wheel: (delta: number, y = 2) => window.mouse({ type: "wheel", button: "none", x: 4, y, wheelDelta: delta }),
    press: (text: string) => pressAt(band, text)(),
  });
}

// The documents of the tools sidecar_show and sidecar_tabs.

const TOOLS = { show: "sidecar_show", tabs: "sidecar_tabs" };

// The shared cases of the tool contract (mods/sidecar/tests/cases.ts), through the steps of Pi: the preparation of the
// arguments, the check against the schema, and the run. The cases of a narrow terminal run in regular mode at 88 columns,
// where the band has the line "New to read".
for (const c of READ_CASES.filter((one) => one.where === "narrow" && one.harness !== "claude")) {
  test(`shared: ${c.name}`, async () => {
    piFiles = { ...c.files };
    const band = await start();
    for (const doc of c.before) assert.equal((await band.call("sidecar_show", doc)).isError, false);
    const done = await band.call(TOOLS[c.call.tool], c.call.input);
    assert.deepEqual(done.isError ? { error: done.text } : { result: done.text }, c.reply);
    const kept = band.kept() ?? { tabs: [], shown: "" };
    assert.deepEqual({ tabs: kept.tabs, view: kept.shown }, c.after);
  });
}

// The shared cases of the pane run in Pi fullscreen mode at 120 columns: the pane beside the chat shows the documents.
for (const c of READ_CASES.filter((one) => one.where === "pane" && one.harness !== "claude")) {
  test(`shared: ${c.name}`, async () => {
    piFiles = { ...c.files };
    const band = await start({ fullscreen: true, columns: 120 });
    const paneNow = () => (band.tui.layoutRoot === band.tree ? "closed" : "open");
    for (const doc of c.before) assert.equal((await band.call("sidecar_show", doc)).isError, false);
    if (c.gone) delete piFiles[c.gone];
    // The person closed the pane after the calls of show.
    if (c.paneBefore === "closed") await band.command("", "sidecar");
    if (c.paneBefore) assert.equal(paneNow(), c.paneBefore);
    const done = await band.call(TOOLS[c.call.tool], c.call.input);
    assert.deepEqual(done.isError ? { error: done.text } : { result: done.text }, c.reply);
    const kept = band.kept() ?? { tabs: [], shown: "" };
    const after = { tabs: kept.tabs, view: kept.shown };
    assert.deepEqual(c.after.pane === undefined ? after : { ...after, pane: paneNow() }, c.after);
  });
}

const NOTES_DOC = "/d/notes.md";
const PLAN_DOC = "/d/plan.md";
const DOCS: Record<string, string> = {
  [NOTES_DOC]: "# Notes\n\nIntro.\n\n## Checks\n\nText.\n\n## Later\n\nMore.",
  [PLAN_DOC]: "# Plan\n\nIntro.\n\n## Tasks\n\n- [x] T1 Build :: builder (opus)\n- [~] T2 Review :: reviewer (gpt)\n  - [ ] T2a Fix\n- [ ] T3 Ship\n\nAfter the table.\n\n## Notes\n\nEnd.",
};

test("Pi refuses line \"3\", line 2.5 and position 1.5 before its schema check turns them into numbers: an error, and no change", async () => {
  piFiles = DOCS;
  const band = await start();
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const before = JSON.stringify(band.branch);
  for (const line of ["3", 2.5]) {
    assert.deepEqual(await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", line }), { isError: true, text: "sidecar: give `line` as a whole number from 1 to 11, a line of the document." });
    assert.deepEqual(await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC, line }), { isError: true, text: "sidecar: give `line` as a whole number from 1 to 11, a line of the document." });
  }
  for (const position of [1.5, "1"]) {
    assert.deepEqual(await band.call("sidecar_tabs", { action: "move", path: NOTES_DOC, position }), { isError: true, text: "sidecar: give `position` as a whole number from 1 to 2, the number of open tabs." });
  }
  assert.equal(JSON.stringify(band.branch), before);
});

test("the tab row of the window has \"+\" and each document, and no task list; the document in view is bold with a close mark; a press on a document or the close mark changes the view", async () => {
  piFiles = DOCS;
  const files = { "a.md": "# A\n- [ ] a1\n" };
  const styled = await windowed({ files, theme: marked });
  await styled.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  styled.lines();
  await styled.call("sidecar_show", { path: PLAN_DOC, title: "Plan: Build" });
  // A tab shows no kind before its title. A pink dot is before the title of an unread tab.
  assert.equal((styled.lines()[0] ?? "").replace(/<[^>]*>/g, ""), " + │•Notes │•Build ✕ ");
  assert.match(styled.lines()[0] ?? "", /<#ff8fd0><b>•Notes <\/><\/>/);
  // The person scrolls: the document in view is read.
  styled.wheel(1);
  assert.match(styled.lines()[0] ?? "", /<#ff8fd0><b>•Notes <\/><\/>.*<b> Build <\/><dim>✕ <\/>/);
  const band = await windowed({ files });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan: Build" });
  // The close mark closes the tab in view: its neighbor comes into view, and the session keeps the tabs.
  band.press("✕");
  assert.match(band.lines()[0] ?? "", /Notes ✕/);
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan: Build" });
  band.press("Notes");
  assert.match(band.lines()[0] ?? "", /Notes ✕/);
  assert.equal(band.lines()[1]?.trim(), "Notes");
  assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes" }, { path: PLAN_DOC, title: "Plan: Build" }], shown: NOTES_DOC });
});

test("a plan draws its task section as the plan table of the mod, with the text below the table; other titles draw the text", async () => {
  piFiles = DOCS;
  const band = await windowed({ rows: 40 });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan: Build" });
  const body = band.body().slice(0, 17);
  assert.deepEqual(body, [
    " Plan", "", " Intro.", "", " Tasks", "",
    "   Task                                                    Status       Agent     Model",
    " ✓ T1 Build                                                done         builder   opus",
    " ● T2 Review                                               in-progress  reviewer  gpt",
    "   □ T2a Fix                                               to-do",
    " □ T3 Ship                                                 to-do",
    "", " After the table.", "", " Notes", "", " End.",
  ]);
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Not a plan" });
  assert.ok(band.lines().some((line) => line.includes("- [x] T1 Build :: builder (opus)")));
});

test("a place puts its heading at the first row until the person scrolls; a target near the end stops at the end; list gives the headings on the screen", async () => {
  // Part 1 has a line of 150 characters: it takes 2 rows at 88 columns and 3 rows at 60 columns, so the rows above the
  // target change with the width.
  const long = Array.from({ length: 6 }, (_, at) => `## Part ${at + 1}\n\n${at === 0 ? `${"x".repeat(150)}\n\n` : ""}${Array.from({ length: 6 }, (__, line) => `Line ${at + 1}.${line + 1}`).join("\n\n")}`).join("\n\n");
  piFiles = { "/d/long.md": `${long}\n\n## End\n\nLast.` };
  const band = await windowed({ rows: 24 });
  const body = (width = 88) => band.body(width).map((line) => line.trim());
  assert.equal((await band.call("sidecar_show", { path: "/d/long.md", title: "Long", heading: "Part 3" })).text, 'The display area shows "Long" at the heading "Part 3".');
  assert.equal(body()[0], "Part 3");
  // A redraw at a new width keeps the target.
  assert.equal(body(60)[0], "Part 3");
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /On the screen: "Part 3", "Part 4"\. Cut at the bottom: a section continues below the view\.$/);
  // The person scrolls: the target ends, and a redraw keeps the row of the person, also after a draw at another width.
  band.key("pageDown");
  const moved = body().join("\n");
  assert.notEqual(body()[0], "Part 3");
  body(60);
  assert.equal(body().join("\n"), moved);
  // A target near the end stops at the end: the last row of the document is the last row of the body.
  await band.call("sidecar_tabs", { action: "view", path: "/d/long.md", heading: "End" });
  assert.equal(body().at(-1), "Last.");
  assert.notEqual(body()[0], "End");
  assert.equal((await band.call("sidecar_tabs", { action: "view", path: "/d/long.md", line: 1 })).text, "The tab /d/long.md is in view at the heading \"Part 1\".");
  assert.equal(body()[0], "Part 1");
  // The line of 150 characters takes 2 rows at 88 columns and 3 rows at 60 columns.
  const rowsOfLong = (width: number) => body(width).filter((line) => /^x+$/.test(line)).length;
  assert.deepEqual([rowsOfLong(88), rowsOfLong(60)], [2, 3]);
});

test("a change of the file of a shown document draws the new text at the next read and at a write by the agent, also with no show", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-sidecar-docs-"));
  const path = join(dir, "live.md");
  writeFileSync(path, "# Live\n\nOne.");
  piFiles = {};
  const band = await windowed();
  await band.call("sidecar_show", { path, title: "Live" });
  assert.ok(band.lines().some((line) => line.includes("One.")));
  writeFileSync(path, "# Live\n\nTwo.");
  await band.tick();
  assert.ok(band.lines().some((line) => line.includes("Two.")));
  writeFileSync(path, "# Live\n\nThree.");
  await band.emit("tool_result", { toolName: "write", input: { path } });
  assert.ok(band.lines().some((line) => line.includes("Three.")));
  rmSync(dir, { recursive: true, force: true });
});

test("a Mermaid block draws as a colored diagram through drawDocument; a diagram that is too wide shows its fence at 56 columns and draws at 120", async () => {
  const names = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliett", "Kilo", "Lima", "Mike"];
  piFiles = {
    "/d/flow.md": "# Flow\n\n```mermaid\nflowchart LR\n A --> B\n style B stroke:#ff0000\n```",
    "/d/seq.md": `# Seq\n\n\`\`\`mermaid\nsequenceDiagram\n${names.map((name) => ` participant ${name}`).join("\n")}\n Alpha->>Mike: hello\n\`\`\``,
  };
  const styles: unknown[] = [];
  const theme = { ...plain, style: (text: string, style: unknown) => (styles.push(style), text) };
  const band = await windowed({ rows: 60, columns: 56, theme });
  await band.call("sidecar_show", { path: "/d/flow.md", title: "Flow" });
  assert.ok(band.lines().some((line) => /│ +A +├─►│ +B +│/.test(line)), band.lines().join("\n"));
  assert.ok(styles.some((style) => JSON.stringify(style).includes('"r":255,"g":0,"b":0')));
  await band.call("sidecar_show", { path: "/d/seq.md", title: "Seq" });
  assert.ok(band.lines().some((line) => line.includes("sequenceDiagram")));
  const wide = band.redraw(120);
  assert.ok(!wide.some((line) => line.includes("sequenceDiagram")) && wide.some((line) => line.includes("Alpha")), wide.join("\n"));
});

test("a resume and /tree bring back the tabs of the active branch with their marks; the neighbor of a tab whose file is gone comes into view", async () => {
  piFiles = DOCS;
  const entry = (tabs: string[], shown: string, more: object = {}) => ({ type: "custom", customType: "sidecar-docs", data: { tabs: tabs.map((path) => ({ path, title: path, ...more })), shown } });
  const band = await windowed({ entries: [entry([NOTES_DOC, "/d/gone.md", PLAN_DOC], "/d/gone.md")], files: { "a.md": "# A\n- [ ] a1\n" } });
  const { text } = await band.call("sidecar_tabs", { action: "list" });
  assert.equal(text.split("\n").length, 4);
  assert.match(text, new RegExp(`2\\. "${PLAN_DOC}", ${PLAN_DOC} \\(in view\\)`));
  // /tree moves to a branch with other entries: its tab is unread there.
  band.branch.splice(0, band.branch.length, entry([NOTES_DOC], NOTES_DOC, { unread: 3 }));
  await band.emit("session_tree", { newLeafId: "x", oldLeafId: "y" });
  assert.equal(band.lines()[0], " + │•/d/notes.md ✕ ");
  assert.equal(band.lines()[1]?.trim(), "Notes");
  // A new show is after the unread tab of the branch: the line "New to read" names the newest one.
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  assert.deepEqual(band.kept()?.tabs, [{ path: NOTES_DOC, title: NOTES_DOC, unread: 3 }, { path: PLAN_DOC, title: "Plan", unread: 4 }]);
});

test("with the installed Pi, each line of a document in the window is at most the width: Burmese text, a styled emoji, a plan table and a diagram", { skip: installed ? false : "no installed Pi" }, async () => {
  const url = (name: string) => pathToFileURL(join(packages, name, "dist", "index.js")).href;
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: url("pi-tui") };
      if (specifier === "@earendil-works/pi-coding-agent") return { shortCircuit: true, url: url("pi-coding-agent") };
      return next(specifier, context);
    },
  });
  const { drawDocument } = await import("../pi/mermaid-render/index.ts?installed-band");
  const { Band } = await import("../pi/sidecar/band.ts?installed-band");
  const { initTheme } = await import(url("pi-coding-agent"));
  const { theme } = await import(pathToFileURL(join(packages, "pi-coding-agent", "dist", "modes", "interactive", "theme", "theme.js")).href);
  const { compositeTuiLine, parseColor, visibleWidth } = await import(url("pi-tui"));
  real.deregister();
  initTheme("dark");
  const text = [
    "# မြန်မာ စာရင်း", "", "မြန်မာ language support and testing for labels in the plan table and dialog.", "", "x".repeat(85) + "`❤`\uFE0F", "",
    "## Tasks", "", "- [~] မြန်မာ language support and testing for labels :: builder (opus-5-5)", "- [ ] English task :: reviewer (gpt)", "",
    "| Name | မြန်မာ |", "| --- | --- |", "| 한국어 | မြန်မာ language support |", "",
    "```mermaid", "flowchart TD", " A[မြန်မာ မြန်မာ မြန်မာ] --> B[မြန်မာ]", "```",
  ].join("\n");
  const style = {
    frame: (line: string) => theme.fg("borderMuted", line),
    dim: (line: string) => theme.fg("dim", line),
    bold: (line: string) => theme.bold(line),
    strikethrough: (line: string) => theme.strikethrough(line),
    color: (color: string, line: string) => (color.startsWith("#") ? theme.style(line, { fg: parseColor(color) }) : theme.fg(color, line)),
    widthOf: visibleWidth,
    fits: (line: string, width: number) => visibleWidth(line) <= width && visibleWidth(compositeTuiLine(" ".repeat(width), line, 0, width, width)) === width,
    document: (line: string, width: number) => drawDocument(line, width, theme),
  };
  for (const columns of [88, 40, 20, 2, 1]) {
    const band = new Band("");
    band.isInWindow = true;
    band.docs.show({ path: "/d/b.md", title: "Plan: မြန်မာ" }, text, undefined);
    for (const top of [0, 10, 20]) {
      if (top > 0) band.docs.scroll(10);
      const lines = band.windowLines(columns, 30, style, { unix: "/home/u", windows: undefined });
      assert.ok(lines.length > 3);
      for (const line of lines) assert.ok(visibleWidth(line) <= columns, `${columns}: ${JSON.stringify(line)}`);
    }
  }
});

test("a change of the tab in view puts the document at its top: a press, a key, a show or a view with no place, and a close", async () => {
  const long = (name: string) => Array.from({ length: 8 }, (_, at) => `## ${name} ${at + 1}\n\n${name} line ${at + 1}.`).join("\n\n");
  piFiles = { "/d/one.md": long("One"), "/d/two.md": long("Two") };
  const band = await windowed({ rows: 24 });
  const first = () => band.lines()[1]?.trim();
  await band.call("sidecar_show", { path: "/d/one.md", title: "One" });
  await band.call("sidecar_show", { path: "/d/two.md", title: "Two" });
  assert.equal(first(), "Two 1");
  band.key("pageDown");
  assert.notEqual(first(), "Two 1");
  // The arrow keys show One at its top, and Two at its top again.
  band.key("left");
  assert.equal(first(), "One 1");
  band.key("pageDown");
  band.key("right");
  assert.equal(first(), "Two 1");
  band.key("pageDown");
  // A show and a view with no place of an open tab.
  await band.call("sidecar_show", { path: "/d/two.md", title: "Two" });
  assert.equal(first(), "Two 1");
  band.key("pageDown");
  await band.call("sidecar_tabs", { action: "view", path: "/d/one.md" });
  assert.equal(first(), "One 1");
  // A close of the tab in view: its neighbor comes into view at its top.
  band.key("pageDown");
  await band.call("sidecar_tabs", { action: "view", path: "/d/two.md" });
  band.key("pageDown");
  await band.call("sidecar_tabs", { action: "close", path: "/d/two.md" });
  assert.equal(first(), "One 1");
});

test("the session gets an entry of the tabs at each change of the tabs, of a mark or of the tab in view, also by a key or a click, and at no other time", async () => {
  piFiles = DOCS;
  const band = await windowed({ files: { "a.md": "# A\n- [ ] a1\n" } });
  const count = () => band.branch.length;
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  assert.equal(count(), 2);
  // The person scrolls after the draw: the document in view is read. The next scroll and a list of the tabs change nothing.
  band.lines();
  band.key("pageDown");
  assert.equal(count(), 3);
  assert.deepEqual(band.kept()?.tabs, [{ path: NOTES_DOC, title: "Notes", unread: 1 }, { path: PLAN_DOC, title: "Plan" }]);
  band.key("pageDown");
  await band.call("sidecar_tabs", { action: "list" });
  assert.equal(count(), 3);
  // The left arrow puts Notes in view: a resume shows Notes.
  band.key("left");
  assert.equal(count(), 4);
  assert.equal(band.kept()?.shown, NOTES_DOC);
  // A click on a document tab.
  band.lines();
  band.press("Plan");
  assert.equal(band.kept()?.shown, PLAN_DOC);
});

// The review fixes of PR 4.

// A press at the column of `text` in the tab row of the full window, and the click of its release later: the agent can act
// between them.
function pressAt(band: Awaited<ReturnType<typeof start>>, text: string) {
  const x = (band.lines()[0] ?? "").indexOf(text);
  assert.ok(x >= 0, `no "${text}" in the top line`);
  band.mouse({ type: "press", button: "left", x, y: 0 });
  return () => band.mouse({ type: "click", button: "left", x, y: 0 });
}

test("sidecar_show and sidecar_tabs run one at a time: Pi runs a call of them after the call before it", async () => {
  const band = await start();
  assert.equal(band.tools.get("sidecar_show")?.executionMode, "sequential");
  assert.equal(band.tools.get("sidecar_tabs")?.executionMode, "sequential");
});

test("a close by the person between the check and the run of move refuses the move: the saved tabs stay whole", async () => {
  piFiles = DOCS;
  const band = await windowed();
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  band.lines();
  const move = band.prepare("sidecar_tabs", { action: "move", path: PLAN_DOC, position: 1 });
  band.press("✕");
  assert.deepEqual(await move.run(), { isError: true, text: `sidecar: no open tab has the path ${PLAN_DOC}. Call the action \`list\` for the paths of the open tabs.` });
  assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes", unread: 1 }], shown: NOTES_DOC });
});

test("a close by the person during the read of view gives the reply of a closed tab, and the window keeps the neighbor in view", async () => {
  piFiles = DOCS;
  const band = await windowed();
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.lines();
  const view = band.prepare("sidecar_tabs", { action: "view", path: NOTES_DOC }).run();
  band.press("✕");
  assert.deepEqual(await view, { isError: false, text: `The tab ${NOTES_DOC} closed during the call: it is not in view. Call the action \`list\` for the open tabs.` });
  assert.deepEqual(band.kept(), { tabs: [{ path: PLAN_DOC, title: "Plan", unread: 1 }], shown: PLAN_DOC });
  assert.match(band.lines()[0] ?? "", /Plan ✕/);
});

test("a move of a tab that is not open changes no tab", async () => {
  const { Docs } = await import("../pi/sidecar/documents.ts");
  const docs = new Docs();
  docs.show({ path: NOTES_DOC, title: "Notes" }, "# Notes", undefined);
  docs.move(PLAN_DOC, 1);
  assert.deepEqual(docs.tabs, [{ path: NOTES_DOC, title: "Notes", unread: 1 }]);
});

test("a resume reads only the saved tabs with the shape of a tab: a person can edit the session file", async () => {
  piFiles = DOCS;
  const data = { tabs: [null, { path: 5, title: "Five" }, { path: "relative.md", title: "Relative" }, { path: NOTES_DOC, title: "Notes" }], shown: 7 };
  const band = await start({ entries: [{ type: "custom", customType: "sidecar-docs", data }] });
  assert.equal((await band.call("sidecar_tabs", { action: "list" })).text.split("\n")[1], `1. "Notes", ${NOTES_DOC}`);
});

test("at 2 columns and at 1 column, each line of a document is at most the width, also after a change of the file", async () => {
  for (const columns of [2, 1]) {
    piFiles = { [NOTES_DOC]: "# Notes\n\nText." };
    const band = await windowed({ columns, session: false });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
    piFiles = { [NOTES_DOC]: "# Title\n\nA paragraph of text." };
    await band.emit("tool_result", { toolName: "edit", input: { path: NOTES_DOC } });
    const lines = band.lines();
    assert.ok(lines.length > 2);
    for (const line of lines) assert.ok([...line].length <= columns, `${columns}: ${JSON.stringify(line)}`);
  }
});

test("a click selects the tab that the person pressed, also when the agent changes the tabs before the release", async () => {
  piFiles = { ...DOCS, "/d/c.md": "# C" };
  const band = await windowed();
  await band.call("sidecar_show", { path: NOTES_DOC, title: "A" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "B" });
  await band.call("sidecar_show", { path: "/d/c.md", title: "C" });
  const release = pressAt(band, "B");
  await band.call("sidecar_tabs", { action: "close", path: NOTES_DOC });
  release();
  assert.equal(band.kept()?.shown, PLAN_DOC);
});

test("a change of the file ends the target, and the view stays at the row of the last draw", async () => {
  const text = `# Plan\n\n${Array.from({ length: 12 }, (_, at) => `Intro ${at + 1}.`).join("\n\n")}\n\n## Checks\n\n${Array.from({ length: 12 }, (_, at) => `Check ${at + 1}.`).join("\n\n")}`;
  piFiles = { [PLAN_DOC]: text };
  const band = await windowed({ rows: 24 });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan", heading: "Checks" });
  assert.equal(band.lines()[1]?.trim(), "Checks");
  piFiles = { [PLAN_DOC]: `${text}\n\nA line at the end.` };
  await band.tick();
  assert.equal(band.lines()[1]?.trim(), "Checks");
  // The target ended: the person scrolls from that row.
  band.key("pageUp");
  assert.notEqual(band.lines()[1]?.trim(), "Checks");
});

test("scrolls before a draw add up, and the close of a different tab keeps the place of the document in view", async () => {
  const text = Array.from({ length: 40 }, (_, at) => `Line ${at}.`).join("\n\n");
  piFiles = { "/d/one.md": text, "/d/two.md": "# Two" };
  const open = async () => {
    const one = await windowed();
    await one.call("sidecar_show", { path: "/d/two.md", title: "Two" });
    await one.call("sidecar_show", { path: "/d/one.md", title: "One" });
    one.lines();
    return one;
  };
  // 3 scrolls of 3 rows before a draw move as far as 1 scroll of 9 rows.
  const once = await open();
  once.wheel(9);
  const band = await open();
  for (let at = 0; at < 3; at++) band.wheel(3);
  assert.deepEqual(band.lines(), once.lines());
  const short = await open();
  short.wheel(3);
  assert.notDeepEqual(short.lines(), once.lines());
  await band.call("sidecar_tabs", { action: "close", path: "/d/two.md" });
  assert.deepEqual(band.lines().slice(1), once.lines().slice(1));
});

test("list gives no tab in view and no headings when the person cannot see the document: no window, a hidden band, no screen, no room", async () => {
  piFiles = DOCS;
  const rows = async (band: Awaited<ReturnType<typeof start>>) => (await band.call("sidecar_tabs", { action: "list" })).text.split("\n");
  const tab = `1. "Notes", ${NOTES_DOC} (unread)`;
  const closed = await start({ files: { "a.md": "# A\n- [ ] a1\n" } });
  await closed.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  closed.lines();
  assert.deepEqual((await rows(closed)).slice(1), [tab]);
  await closed.command();
  assert.match((await rows(closed))[0]!, /The person hid the band above the prompt with \/band/);
  assert.deepEqual((await rows(closed)).slice(1), [tab]);
  const print = await start({ mode: "print" });
  await print.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.deepEqual(await rows(print), ["No person sees this session: it has no screen. The open tabs, in the order of the row:", tab]);
  // At 1 row the band has no row for the line "New to read": the first show says so.
  const short = await start({ rows: 1 });
  assert.deepEqual(short.lines(), []);
  assert.match((await short.call("sidecar_show", { path: NOTES_DOC, title: "Notes" })).text, /The terminal has no room for the line "New to read: Notes" in the band above the prompt now\./);
  assert.deepEqual((await rows(short)).slice(1), [tab]);
});

test("the document folder is below the directory of the session, as the band folder; the system prompt gives it, also with no session file", async () => {
  const { projectKeyOf } = await import("../pi/sidecar/band.ts");
  const band = await start({ cwd: "/w/other" });
  const folder = join(AGENT, "sidecar", projectKeyOf("/w/other"), "documents");
  assert.match(band.prompt.sections.sidecar ?? "", new RegExp(`^The document folder of this project: ${folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.`));
  assert.ok(band.folder?.startsWith(join(AGENT, "sidecar", projectKeyOf("/w/other"))), band.folder);
  assert.doesNotMatch(band.tools.get("sidecar_show")?.description ?? "", new RegExp(projectKeyOf(process.cwd())));
  const none = await start({ cwd: "/w/other", session: false });
  assert.equal(none.prompt.sections.sidecar, `The document folder of this project: ${folder}. Put a new document for the tool \`sidecar_show\` in it.`);
});

test("the descriptions of the tools in Pi give the facts of Pi: the pane beside the chat from 110 columns, the full window and the line \"New to read\"", async () => {
  const band = await start();
  const show = band.tools.get("sidecar_show")?.description ?? "";
  const tabs = band.tools.get("sidecar_tabs")?.description ?? "";
  assert.match(show, /^Show a Markdown file in a tab of the Sidecar display area: the pane beside the chat in fullscreen mode from 110 columns, else the full window that the person opens with `\/sidecar`\. /);
  assert.match(show, /While an unread document is not on the screen, the band above the prompt has one line with its title, and not its text\./);
  assert.match(show, /Put a new document in the document folder that the system prompt gives\./);
  assert.match(show, /`replaces`, the path of the version before this document/);
  assert.ok("replaces" in (band.tools.get("sidecar_show")?.parameters as { properties: object }).properties);
  // The facts of the pane of Claude Code that Pi does not share: the measure of the pane and its "+" tab.
  for (const fact of [CLAUDE_TOOL_FACTS.plus, CLAUDE_TOOL_FACTS.listScreen, ...CLAUDE_TOOL_FACTS.pane.slice(1)]) assert.ok(!tabs.includes(fact.trim()), fact);
  assert.match(tabs, /After a draw, also the headings on the screen\./);
  assert.match(tabs, /The "\+" name of the pane and of the full window opens the list of the documents of the project: it is not a tab of this tool\./);
  assert.match(tabs, /^- `close`, `path`: close the tab\. The file stays on disk\. The close of the last tab closes the pane\.$/m);
  assert.match(tabs, /^- `rename`, `path`, `title`: give the tab a new title\. The "\+" list shows it too\.$/m);
  assert.match(tabs, /^`move` and `view` do not open a closed pane\.$/m);
  assert.match(tabs, /^- `open_pane`: open the pane beside the chat in fullscreen mode from 110 columns, else the full window of `\/sidecar`\.$/m);
  assert.match(tabs, /^- `close_pane`: close the pane or the full window\. The tabs stay\.$/m);
});

// The review fixes 2 of PR 4.

// A document longer than the band, so that a place moves the view.
const LONG_NOTES = ["Notes", "Checks", "Later"].map((name, at) => `${at === 0 ? "#" : "##"} ${name}\n\n${Array.from({ length: 10 }, (_, line) => `${name} line ${line + 1}.`).join("\n\n")}`).join("\n\n");

test("a change of the file between the check and the run of view gives the reply of a changed file: the tab is in view", async () => {
  piFiles = { ...DOCS };
  const band = await windowed();
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const view = band.prepare("sidecar_tabs", { action: "view", path: NOTES_DOC, heading: "Checks" });
  piFiles = { ...DOCS, [NOTES_DOC]: (DOCS[NOTES_DOC] as string).replace("## Checks", "## Costs") };
  const done = await view.run();
  assert.equal(done.isError, true);
  assert.match(done.text, /The file changed during the call\. The tab \/d\/notes\.md is in view/);
  assert.equal(band.kept()?.shown, NOTES_DOC);
});

test("after a show or a view, list says that the part on the screen is not known until the next draw", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await windowed();
  const screen = async () => (await band.call("sidecar_tabs", { action: "list" })).text.split("\n").at(-1);
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", heading: "Checks" });
  band.lines();
  assert.match(await screen() ?? "", /^On the screen: "Checks"/);
  const unknown = "The part of the document on the screen is not known: the full window did not measure it.";
  // A new text of the same document, and a show of it with no draw.
  piFiles = { [NOTES_DOC]: "# Notes\n\n## Only new heading\n\nText." };
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.equal(await screen(), unknown);
  band.lines();
  assert.match(await screen() ?? "", /"Only new heading"/);
  // A view at another heading of the same document, with no draw.
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  await band.emit("tool_result", { toolName: "write", input: { path: NOTES_DOC } });
  band.lines();
  await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC, heading: "Later" });
  assert.equal(await screen(), unknown);
  band.lines();
  assert.match(await screen() ?? "", /^On the screen: "Later"/);
  // A rename to a plan title changes the drawing.
  await band.call("sidecar_tabs", { action: "rename", path: NOTES_DOC, title: "Plan: Notes" });
  assert.equal(await screen(), unknown);
});

test("the release of a close mark whose tab closed before it changes nothing: the document in view keeps its place", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await windowed({ rows: 24 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const release = pressAt(band, "✕");
  await band.call("sidecar_tabs", { action: "close", path: PLAN_DOC });
  await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC, heading: "Later" });
  assert.equal(band.lines()[1]?.trim(), "Later");
  release();
  assert.equal(band.lines()[1]?.trim(), "Later");
  assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes", unread: 2 }], shown: NOTES_DOC });
});

test("a rename or a new text of a tab that is not in view keeps the headings on the screen of the tab in view", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await windowed();
  const screen = async () => (await band.call("sidecar_tabs", { action: "list" })).text.split("\n").at(-1);
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", heading: "Checks" });
  band.lines();
  const before = await screen();
  assert.match(before ?? "", /^On the screen: "Checks"/);
  await band.call("sidecar_tabs", { action: "rename", path: PLAN_DOC, title: "Plan: New" });
  assert.equal(await screen(), before);
  piFiles = { ...piFiles, [PLAN_DOC]: `${DOCS[PLAN_DOC]}\n\nA new line.` };
  await band.tick();
  assert.equal(await screen(), before);
});

// The full window of /sidecar, the list of closed documents and the store (PR 5).

// The home folder of the tests: the Path column shows `~` for it. No Windows home folder.
const HOME_U = "/home/u";
const SEARCH_DIR = `${HOME_U}/.claude/sidecar/-home-u-app/documents`;
const S = { plan: `${SEARCH_DIR}/plan.md`, notes: `${SEARCH_DIR}/notes.md`, third: `${SEARCH_DIR}/third.md`, open: `${SEARCH_DIR}/open.md`, win: "C:\\U\\win.md" };
const dayAt = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
let projects = 0;

// Run `work` with the home folders of the tests and with `Date.now` at `now` while it shows documents.
async function withHome<T>(work: () => Promise<T>) {
  const before = { home: process.env.HOME, profile: process.env.USERPROFILE };
  process.env.HOME = HOME_U;
  delete process.env.USERPROFILE;
  try {
    return await work();
  } finally {
    process.env.HOME = before.home;
    if (before.profile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = before.profile;
  }
}

// Wait until `check` is true: the store reads files of the disk.
async function until(check: () => boolean) {
  for (let at = 0; at < 100 && !check(); at++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(check(), "the wait ended with no change");
}

// Show documents at the given times, in a project of its own.
async function showAt(band: Awaited<ReturnType<typeof start>>, shows: [string, string, number][]) {
  const realNow = Date.now;
  try {
    for (const [path, title, now] of shows) {
      Date.now = () => now;
      assert.equal((await band.call("sidecar_show", { path, title })).isError, false);
    }
  } finally {
    Date.now = realNow;
  }
}

// The titles of a group of the list of the documents in the full window: the rows below the line with the name of the
// group. The first line of a row ends with its date.
function titlesIn(band: Awaited<ReturnType<typeof start>>, group = "Finished or closed") {
  let at = "";
  return band.window.lines().slice(4, -2).flatMap((line) => {
    if (/^(Open|Finished or closed) *$/.test(line)) at = line.trim();
    return at === group && /\d{4}-\d\d-\d\d \d\d:\d\d$/.test(line) ? [line.slice(0, Math.floor(88 * 0.3)).trim()] : [];
  });
}

// Four documents of the project that are not open, newest first: "Plan: band skill" (2026-12-07 14:03), "Third"
// (2026-12-07 08:00), "Win" (C:\U\win.md, 2026-12-06 10:00), "Demo notes" (2026-12-05 09:00). The tab "Open" stays
// open. The person opens /sidecar and goes to "+". The same fixture as mods/sidecar/tests/search.test.tsx.
async function menu() {
  piFiles = { [S.plan]: "Plan.", [S.notes]: "Notes.", [S.win]: "Win.", [S.third]: "Third.", [S.open]: "Open." };
  const band = await start({ cwd: `/home/u/project-${++projects}` });
  await showAt(band, [[S.notes, "Demo notes", dayAt(5, 9)], [S.win, "Win", dayAt(6, 10)], [S.third, "Third", dayAt(7, 8)], [S.plan, "Plan: band skill", dayAt(7, 14, 3)], [S.open, "Open", dayAt(7, 15)]]);
  for (const path of [S.third, S.plan, S.win, S.notes]) await band.call("sidecar_tabs", { action: "close", path });
  await band.command("", "sidecar");
  assert.equal(band.window.isOpen(), true);
  const read = await storeRead(band);
  band.window.key("left");
  await read.landed();
  assert.equal(titlesIn(band).length, 4);
  return band;
}

// The next read of the store of the project of `band`. A different project can still read its own store. `landed` resolves at the first draw after its readdir gave the names: the
// read draws when its entries are in the list. With `isHeld`, the readdir gives its names after `release`.
async function storeRead(band: Awaited<ReturnType<typeof start>>, isHeld = false) {
  const { folder } = await storeOf(band.cwd);
  let release: () => void = () => {};
  const gate = isHeld ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve();
  let renders: number | undefined;
  let isUsed = false;
  (globalThis as Record<string, unknown>).piHold = (op: string, path: string) => {
    if (op !== "readdir" || path !== folder || isUsed) return undefined;
    isUsed = true;
    return gate.then(() => { renders = band.tui.renders; });
  };
  const landed = async () => {
    try {
      await until(() => renders !== undefined && band.tui.renders > renders);
    } finally {
      delete (globalThis as Record<string, unknown>).piHold;
    }
  };
  return { release, landed };
}

// The calls of the file system from now, in the store folder of the project of `band`. An open of a row reads the store record of its path at once, before its first
// wait. A read of the store reads each record once, after its readdir.
async function watchFiles(band: Awaited<ReturnType<typeof start>>) {
  const { entryFileOf } = await import("../pi/sidecar/store.ts");
  const { folder } = await storeOf(band.cwd);
  const calls: [string, string][] = [];
  (globalThis as Record<string, unknown>).piFail = (op: string, path: string) => {
    if (String(path).startsWith(folder)) calls.push([op, String(path)]);
  };
  const count = (check: (op: string, path: string) => boolean) => calls.filter(([op, path]) => check(op, path)).length;
  return {
    calls,
    // The reads of each store record.
    records: () => calls.filter(([op, path]) => op === "readFile" && /[\\/]store[\\/][^\\/]+\.json$/.test(path)).map(([, path]) => path),
    // The opens of the row of `path`: the reads of its record that no read of the store made.
    opensOf: (path: string) =>
      count((op, one) => op === "readFile" && one.endsWith(entryFileOf(path))) - count((op, one) => op === "readdir" && one === folder),
    stop: () => { delete (globalThis as Record<string, unknown>).piFail; },
  };
}

function typeIn(band: Awaited<ReturnType<typeof start>>, text: string) {
  for (let at = 0; at < 40; at++) band.window.key("backspace");
  for (const char of text) band.window.key(char);
}

test("C37: Enter in the full window opens the first row that the search keeps", async () => {
  await withHome(async () => {
    const band = await menu();
    typeIn(band, "i");
    assert.deepEqual(titlesIn(band), ["Plan: band skill", "Third", "Win", "Demo notes"]);
    typeIn(band, "in");
    band.window.key("enter");
    await until(() => /Win ✕/.test(band.window.lines()[0] ?? ""));
    assert.equal(band.window.lines()[1]?.trim(), "Win.");
    assert.deepEqual(band.kept(), { tabs: [{ path: S.open, title: "Open" }, { path: S.win, title: "Win" }], shown: S.win });
  });
});

test("C37: a change of the search text chooses the first row again, so Enter opens the first row that shows: an open tab", async () => {
  await withHome(async () => {
    const band = await menu();
    band.window.key("down");
    band.window.key("down");
    // Each path as shown contains ".", so all rows stay. The open tab is the first row.
    band.window.key(".");
    assert.deepEqual([titlesIn(band, "Open"), titlesIn(band)], [["Open"], ["Plan: band skill", "Third", "Win", "Demo notes"]]);
    band.window.key("enter");
    await until(() => /Open ✕/.test(band.window.lines()[0] ?? ""));
    assert.deepEqual(band.kept(), { tabs: [{ path: S.open, title: "Open" }], shown: S.open });
  });
});

test("C38: Enter on a row whose file is gone opens nothing, removes the row and gives a notice; the text still filters", async () => {
  await withHome(async () => {
    const band = await menu();
    typeIn(band, "demo");
    assert.deepEqual(titlesIn(band), ["Demo notes"]);
    const { [S.notes]: _gone, ...rest } = piFiles;
    piFiles = rest;
    band.window.key("enter");
    await until(() => band.notes.length > 0);
    assert.equal(band.notes.at(-1), 'Sidecar: the file of "Demo notes" is gone.');
    assert.deepEqual(band.kept()?.tabs, [{ path: S.open, title: "Open" }]);
    assert.deepEqual(titlesIn(band), []);
    assert.ok(band.window.lines().some((line) => line.includes("No documents match your search")));
    assert.match(band.window.lines()[1] ?? "", /^Search: demo/);
    typeIn(band, "");
    assert.deepEqual(titlesIn(band), ["Plan: band skill", "Third", "Win"]);
  });
});

test("C35: a row stays when its title, its path as shown, or its date as shown contains the text, in any case", async () => {
  await withHome(async () => {
    const band = await menu();
    const cases: [string, string[]][] = [
      ["plan", ["Plan: band skill"]],
      ["DEMO", ["Demo notes"]],
      ["~/.claude", ["Plan: band skill", "Third", "Demo notes"]],
      ["2026-12-07", ["Plan: band skill", "Third"]],
      ["C:\\U", ["Win"]],
      ["c:\\u", ["Win"]],
      ["skill", ["Plan: band skill"]],
      ["win.md", ["Win"]],
      ["12-06", ["Win"]],
      ["14:03", ["Plan: band skill"]],
      [" band", ["Plan: band skill"]],
      [".", ["Plan: band skill", "Third", "Win", "Demo notes"]],
      ["p.*", []],
      ["", ["Plan: band skill", "Third", "Win", "Demo notes"]],
    ];
    for (const [text, titles] of cases) {
      typeIn(band, text);
      assert.deepEqual([text, titlesIn(band)], [text, titles]);
    }
  });
});

test("selector: Enter on a row whose file is gone opens no tab, removes the row and the entry of the store, and gives a notice", async () => {
  await withHome(async () => {
    piFiles = { [S.plan]: "The plan.", [S.notes]: "The notes.", [S.third]: "The third." };
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, [[S.plan, "Plan", dayAt(1, 1)], [S.notes, "Notes", dayAt(1, 2)], [S.third, "Third", dayAt(1, 3)]]);
    await band.call("sidecar_tabs", { action: "close", path: S.plan });
    await band.call("sidecar_tabs", { action: "close", path: S.notes });
    await band.command("", "sidecar");
    const read = await storeRead(band);
    band.window.key("left");
    await read.landed();
    assert.deepEqual(titlesIn(band), ["Notes", "Plan"]);
    const { [S.plan]: _gone, ...rest } = piFiles;
    piFiles = rest;
    // The first row is the open tab Third.
    band.window.key("down");
    band.window.key("down");
    band.window.key("enter");
    await until(() => band.notes.length > 0);
    assert.equal(band.notes.at(-1), 'Sidecar: the file of "Plan" is gone.');
    // The full window covers the notices of Pi: the notice is in the place of the line of the keys until the next key.
    assert.equal(band.window.lines().at(-1), 'Sidecar: the file of "Plan" is gone.');
    assert.deepEqual(band.kept()?.tabs, [{ path: S.third, title: "Third" }]);
    assert.deepEqual(titlesIn(band), ["Notes"]);
    band.window.key("down");
    assert.match(band.window.lines().at(-1) ?? "", /^Type to search/);
    const { Store } = await import("../pi/sidecar/store.ts");
    const { projectKeyOf } = await import("../pi/sidecar/band.ts");
    const entries = await new Store(join(AGENT, "sidecar", projectKeyOf(`/home/u/project-${projects}`), "store")).read();
    assert.deepEqual(entries.map((one) => one.path), [S.third, S.notes]);
    // The list stays usable.
    band.window.key("enter");
    await until(() => /Notes ✕/.test(band.window.lines()[0] ?? ""));
  });
});

test("the full window: the tab row has \"+\" before the tabs, and no task list; the keys select, move and close a tab; the close of the last tab opens \"+\", and Escape closes the window", async () => {
  piFiles = { "/d/a.md": "# A", "/d/b.md": "# B", "/d/c.md": "# C" };
  const band = await start({ files: { "l.md": "# L\n- [x] done\n- [ ] open\n" } });
  for (const name of ["a", "b", "c"]) await band.call("sidecar_show", { path: `/d/${name}.md`, title: name.toUpperCase() });
  assert.notDeepEqual(band.lines(), []);
  await band.command("", "sidecar");
  // While the full window is open, the band above the prompt draws nothing.
  assert.deepEqual(band.lines(), []);
  const top = () => band.window.lines()[0] ?? "";
  // The command reads the document that it opens: C.
  assert.equal(top(), " + │•A │•B │ C ✕ ");
  assert.equal(band.window.lines().at(-1), "←→ tab · ⇧←→ move · ↑↓ PgUp PgDn scroll · x close · Esc back");
  band.window.key("shift+left");
  assert.deepEqual(band.kept()?.tabs.map((one) => one.title), ["A", "C", "B"]);
  band.window.key("x");
  assert.equal(band.kept()?.shown, "/d/b.md");
  assert.equal(top(), " + │•A │•B ✕ ");
  // To "+": the list of the documents, with the keys of the search.
  for (let at = 0; at < 4; at++) band.window.key("left");
  assert.equal(top(), " + │ A │ B ");
  assert.match(band.window.lines().at(-1) ?? "", /Type to search · ↑↓ choose · Enter open · ←→ tab · Esc back/);
  band.window.key("right");
  for (const _ of ["A", "B"]) {
    assert.match(band.window.lines().at(-1) ?? "", /^←→ tab/);
    band.window.key("x");
  }
  assert.equal(band.window.isOpen(), true);
  assert.equal(top(), " + ");
  assert.match(band.window.lines().at(-1) ?? "", /^Type to search/);
  band.window.key("escape");
  assert.equal(band.window.isOpen(), false);
  assert.notDeepEqual(band.lines(), []);
});

test("the full window scrolls the document with the keys and the wheel, and a click on the tab row selects a tab or \"+\"", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ rows: 20 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  await band.command("", "sidecar");
  band.window.key("left");
  const body = () => band.window.lines().slice(1, -2);
  const first = body();
  band.window.key("down");
  assert.deepEqual(body().slice(0, -1), first.slice(1));
  band.window.key("up");
  assert.deepEqual(body(), first);
  band.window.key("pageDown");
  const paged = body();
  assert.notDeepEqual(paged, first);
  band.window.key("pageUp");
  assert.deepEqual(body(), first);
  band.window.mouse({ type: "wheel", wheelDelta: 1, x: 5, y: 5 });
  assert.deepEqual(body().slice(0, -1), first.slice(1));
  const top = band.window.lines()[0] ?? "";
  const press = (name: string) => {
    const x = top.indexOf(name);
    band.window.mouse({ type: "press", x, y: 0 });
    band.window.mouse({ type: "click", x, y: 0 });
  };
  press("Plan");
  assert.equal(band.kept()?.shown, PLAN_DOC);
  assert.match(band.window.lines()[0] ?? "", /│ Plan ✕/);
  press("+");
  assert.match(band.window.lines().at(-1) ?? "", /^Type to search/);
  // A click on a name while the list of closed documents is in view puts that document in view.
  press("Notes");
  assert.equal(band.kept()?.shown, NOTES_DOC);
  assert.deepEqual(body(), first);
  assert.match(band.window.lines().at(-1) ?? "", /^←→ tab/);
});

test("open_pane opens the full window and close_pane closes it; while it is open, the replies are the replies of the pane", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ rows: 30 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.deepEqual(await band.call("sidecar_tabs", { action: "open_pane" }), { isError: false, text: "The full window of `/sidecar` is open." });
  assert.equal(band.window.isOpen(), true);
  assert.deepEqual(await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan: Build" }), { isError: false, text: 'The display area shows "Plan: Build". The plan has 3 open tasks.' });
  assert.equal((await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC, heading: "Later" })).text, `The tab ${NOTES_DOC} is in view at the heading "Later".`);
  const list = async () => (await band.call("sidecar_tabs", { action: "list" })).text.split("\n");
  assert.deepEqual(await list(), [
    "The full window of `/sidecar` is open. The open tabs, in the order of the row:",
    `1. "Notes", ${NOTES_DOC} (in view, unread)`,
    `2. "Plan: Build", ${PLAN_DOC} (unread)`,
    "The part of the document on the screen is not known: the full window did not measure it.",
  ]);
  band.window.lines();
  assert.match((await list()).at(-1) ?? "", /^On the screen: "Later"/);
  band.window.key("left");
  band.window.key("left");
  assert.deepEqual(await list(), [
    "The full window of `/sidecar` is open. The open tabs, in the order of the row:",
    `1. "Notes", ${NOTES_DOC}`,
    `2. "Plan: Build", ${PLAN_DOC} (unread)`,
    'The list of the documents ("+") is in view.',
  ]);
  assert.deepEqual(await band.call("sidecar_tabs", { action: "close_pane" }), { isError: false, text: "The full window of `/sidecar` is closed. The band above the prompt has the line \"New to read: Build\". The tabs stay." });
  assert.equal(band.window.isOpen(), false);
  assert.equal((await band.call("sidecar_tabs", { action: "move", path: PLAN_DOC, position: 1 })).text, `The tab ${PLAN_DOC} is at position 1. The document is not on the screen. The command /sidecar opens it in the full window. The band above the prompt has the line "New to read: Build".`);
  // With no screen, no person sees the full window.
  const print = await start({ mode: "print" });
  assert.deepEqual(await print.call("sidecar_tabs", { action: "open_pane" }), { isError: false, text: "No person sees this session: it has no screen." });
  assert.equal(print.window.isOpen(), false);
});

test("the store keeps one file for each document: two processes that show documents at the same time both keep their entries", async () => {
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-store-"));
  const store = join(import.meta.dirname, "..", "pi", "sidecar", "store.ts");
  const writer = (name: string) => new Promise<number | null>((resolve) => {
    const script = `import { Store } from ${JSON.stringify(pathToFileURL(store).href)};
const store = new Store(${JSON.stringify(folder)});
for (let at = 0; at < 40; at++) await store.remember("/p/${name}-" + at + ".md", "${name} " + at, Date.now());`;
    spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: "inherit" }).on("exit", resolve);
  });
  assert.deepEqual(await Promise.all([writer("one"), writer("two")]), [0, 0]);
  const { Store } = await import("../pi/sidecar/store.ts");
  const read = await new Store(folder).read();
  assert.equal(read.length, 80);
  for (const name of ["one", "two"]) for (let at = 0; at < 40; at++) assert.ok(read.some((one) => one.path === `/p/${name}-${at}.md` && one.title === `${name} ${at}`), `${name} ${at}`);
  rmSync(folder, { recursive: true, force: true });
});

test("the store keeps odd titles and paths, keeps the time at a rename, and skips a file that it cannot read", async () => {
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-store-"));
  const { Store } = await import("../pi/sidecar/store.ts");
  const store = new Store(folder);
  const odd = [
    { path: "/p/a b/ö ❤️.md", title: '"quoted" \\ back ❤️ မြန်မာ 日本 {"json": 1}', shown: 3 },
    { path: "C:\\Users\\x\\a:b*?.md", title: "<tag> & | ; $(cmd)", shown: 2 },
    { path: "/p/plain.md", title: "Plain", shown: 1 },
  ];
  for (const one of odd) await store.remember(one.path, one.title, one.shown);
  writeFileSync(join(folder, "broken.json"), '{"path": "/p/broken.md", "ti');
  writeFileSync(join(folder, "0000000000000000.json"), JSON.stringify({ path: "/p/other.md", title: "Other", shown: 9 }));
  assert.deepEqual(await store.read(), odd);
  await store.rename("/p/plain.md", "Renamed");
  assert.deepEqual((await store.read()).at(-1), { path: "/p/plain.md", title: "Renamed", shown: 1 });
  await store.remove("/p/plain.md");
  assert.deepEqual((await store.read()).map((one) => one.path), [odd[0]?.path, odd[1]?.path]);
  rmSync(folder, { recursive: true, force: true });
});

test("a show writes the entry of the document in the store of the project, and a rename gives it the new title", async () => {
  piFiles = { ...DOCS };
  const cwd = `/home/u/project-${++projects}`;
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_tabs", { action: "rename", path: NOTES_DOC, title: "Renamed" });
  const { Store } = await import("../pi/sidecar/store.ts");
  const { projectKeyOf } = await import("../pi/sidecar/band.ts");
  const read = await new Store(join(AGENT, "sidecar", projectKeyOf(cwd), "store")).read();
  assert.deepEqual(read.map(({ path, title }) => ({ path, title })), [{ path: NOTES_DOC, title: "Renamed" }]);
});

test("with the installed Pi, each line of the full window is at most the width: the document and the list of closed documents with Burmese text and a styled emoji", { skip: installed ? false : "no installed Pi" }, async () => {
  const url = (name: string) => pathToFileURL(join(packages, name, "dist", "index.js")).href;
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: url("pi-tui") };
      if (specifier === "@earendil-works/pi-coding-agent") return { shortCircuit: true, url: url("pi-coding-agent") };
      return next(specifier, context);
    },
  });
  const { drawDocument } = await import("../pi/mermaid-render/index.ts?installed-window");
  const { Band } = await import("../pi/sidecar/band.ts?installed-window");
  const { initTheme } = await import(url("pi-coding-agent"));
  const { theme } = await import(pathToFileURL(join(packages, "pi-coding-agent", "dist", "modes", "interactive", "theme", "theme.js")).href);
  const { compositeTuiLine, parseColor, visibleWidth } = await import(url("pi-tui"));
  real.deregister();
  initTheme("dark");
  const style = {
    frame: (line: string) => theme.fg("borderMuted", line),
    dim: (line: string) => theme.fg("dim", line),
    bold: (line: string) => theme.bold(line),
    strikethrough: (line: string) => theme.strikethrough(line),
    color: (color: string, line: string) => (color.startsWith("#") ? theme.style(line, { fg: parseColor(color) }) : theme.fg(color, line)),
    chosen: (line: string) => theme.bg("selectedBg", line),
    widthOf: visibleWidth,
    fits: (line: string, width: number) => visibleWidth(line) <= width && visibleWidth(compositeTuiLine(" ".repeat(width), line, 0, width, width)) === width,
    document: (line: string, width: number) => drawDocument(line, width, theme),
  };
  const burmese = "မြန်မာ language support and testing for labels";
  for (const columns of [88, 40, 20, 2, 1]) {
    for (const rows of [30, 4, 3, 2, 1]) {
      const band = new Band("");
      band.isInWindow = true;
      band.docs.show({ path: "/d/b.md", title: `Plan: ${burmese}` }, `# ${burmese}\n\nAn emoji \`❤\`\uFE0F with a style.\n\n## Tasks\n\n- [ ] ${burmese} :: builder (opus)`, undefined);
      band.picker.entries = [
        { path: `/home/u/${burmese}/a.md`, title: `${burmese} ❤️`, shown: 2 },
        { path: "C:\\U\\x.md", title: "\`❤\`\uFE0F styled", shown: 1 },
      ];
      const homes = { unix: "/home/u", windows: undefined };
      for (const state of ["document", "picking", "typed"]) {
        if (state === "picking") band.isPicking = true;
        if (state === "typed") band.picker.type("မ");
        const lines = band.windowLines(columns, rows, style, homes);
        assert.ok(lines.length <= rows, `${columns}x${rows} ${state}: ${lines.length} rows`);
        // Pi puts each line of an overlay over the line below it (`compositeTuiLine`), and exits when the result is wider than
        // the terminal. A style between an emoji and its variation selector made that result 1 column too wide.
        for (const line of lines) assert.ok(visibleWidth(compositeTuiLine(" ".repeat(columns), line, 0, columns, columns)) <= columns, `${columns}x${rows} ${state}: ${JSON.stringify(line)}`);
      }
    }
  }
});

// The fixes of the review of PR 5.

// The store folder of the project of `cwd`.
async function storeOf(cwd: string) {
  const { Store } = await import("../pi/sidecar/store.ts");
  const { projectKeyOf } = await import("../pi/sidecar/band.ts");
  return new Store(join(AGENT, "sidecar", projectKeyOf(cwd), "store"));
}

// An error of the system for each operation `operation` on a path that starts with `prefix`, until `stop`. It works on each
// system, unlike permission bits.
function failOn(operation: string, prefix: string, code = "EACCES") {
  (globalThis as Record<string, unknown>).piFail = (op: string, path: string) => {
    if (op === operation && path.startsWith(prefix)) throw Object.assign(new Error(`${code}: permission denied, ${op} '${path}'`), { code });
  };
  return () => {
    delete (globalThis as Record<string, unknown>).piFail;
  };
}

test("B1: a key right after the close of the last document, with no draw between, finds the list of closed documents", async () => {
  piFiles = { ...DOCS };
  const band = await start({ cwd: `/home/u/project-${++projects}` });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.command("", "sidecar");
  band.window.lines();
  band.window.key("x");
  band.window.key("down");
  band.window.key("pageDown");
  band.window.mouse({ type: "wheel", wheelDelta: 1, x: 5, y: 5 });
  assert.deepEqual(band.kept()?.tabs, []);
  await until(() => titlesIn(band).length === 1);
  assert.match(band.window.lines()[0] ?? "", /^ \+ $/);
});

test("B2: each style code moves to a grapheme boundary: a keycap, a ZWJ sequence and a mark keep their text", async () => {
  const { alignedToGraphemes, plainOf } = await import("../pi/sidecar/band.ts");
  const [bold, dim, reset] = ["\x1b[1m", "\x1b[2m", "\x1b[0m"];
  const cases: [string, string][] = [
    [`a${bold}#${reset}\uFE0F${dim}\u20E3${reset}b`, `a${bold}#\uFE0F\u20E3${reset}${dim}${reset}b`],
    [`${bold}👩\u200D${reset}🔬 x`, `${bold}👩\u200D🔬${reset} x`],
    [`${bold}မ${reset}ြန်`, `${bold}မြ${reset}န်`],
    [`a${bold}b${reset}c`, `a${bold}b${reset}c`],
    ["no codes 👩\u200D🔬", "no codes 👩\u200D🔬"],
  ];
  for (const [line, expected] of cases) {
    assert.equal(alignedToGraphemes(line), expected);
    assert.equal(plainOf(alignedToGraphemes(line)), plainOf(line));
  }
});

test("B2: a line that the measure of Pi still refuses becomes its text with no style, cut and padded to the width", async () => {
  const { finishedLine } = await import("../pi/sidecar/band.ts");
  const style = { widthOf: (text: string) => [...text].length, fits: (line: string) => !line.includes("\x1b") };
  assert.equal(finishedLine("\x1b[1mabc\x1b[0m", 5, style), "abc  ");
  assert.equal(finishedLine("\x1b[1mabcdefg\x1b[0m", 5, style), "abcd…");
  assert.equal(finishedLine("plain", 8, style), "plain");
});

test("B2: with the installed Pi, the band, the document and the full window keep the text and the width of each line over the overlay of Pi: keycap, ZWJ and marks split by styles", { skip: installed ? false : "no installed Pi" }, async () => {
  const url = (name: string) => pathToFileURL(join(packages, name, "dist", "index.js")).href;
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: url("pi-tui") };
      if (specifier === "@earendil-works/pi-coding-agent") return { shortCircuit: true, url: url("pi-coding-agent") };
      return next(specifier, context);
    },
  });
  const { drawDocument } = await import("../pi/mermaid-render/index.ts?installed-graphemes");
  const { Band } = await import("../pi/sidecar/band.ts?installed-graphemes");
  const { initTheme } = await import(url("pi-coding-agent"));
  const { theme } = await import(pathToFileURL(join(packages, "pi-coding-agent", "dist", "modes", "interactive", "theme", "theme.js")).href);
  const { compositeTuiLine, parseColor, stripTerminalSequences, visibleWidth } = await import(url("pi-tui"));
  real.deregister();
  initTheme("dark");
  const style = {
    frame: (line: string) => theme.fg("borderMuted", line),
    dim: (line: string) => theme.fg("dim", line),
    bold: (line: string) => theme.bold(line),
    strikethrough: (line: string) => theme.strikethrough(line),
    color: (color: string, line: string) => (color.startsWith("#") ? theme.style(line, { fg: parseColor(color) }) : theme.fg(color, line)),
    chosen: (line: string) => theme.bg("selectedBg", line),
    widthOf: visibleWidth,
    fits: (line: string, width: number) => visibleWidth(line) <= width && visibleWidth(compositeTuiLine(" ".repeat(width), line, 0, width, width)) === width,
    document: (line: string, width: number) => drawDocument(line, width, theme),
  };
  const text = "# Graphemes\n\nKeycap `#`\uFE0F`\u20E3` end.\n\nScientist `👩\u200D`🔬 end.\n\nMark **မ**ြန်မာ end.\n";
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-band-"));
  writeFileSync(join(folder, "l.md"), "# Keycap `#`\uFE0F`\u20E3`\n- [ ] 👩\u200D🔬 **မ**ြန် task\n");
  const homes = { unix: "/home/u", windows: undefined };
  for (const columns of [88, 40, 20, 2, 1]) {
    const band = new Band(folder);
    await band.read();
    band.docs.show({ path: "/d/g.md", title: "Keycap #️⃣ 👩‍🔬" }, text, undefined);
    band.showDocument();
    band.picker.entries = [{ path: "/home/u/👩\u200D🔬/မြန်.md", title: "Keycap #️⃣", shown: 1 }];
    const surfaces: [string, () => string[]][] = [
      ["band", () => band.lines(columns, 12, style)],
      ["document", () => { band.isInWindow = true; band.isPicking = false; return band.windowLines(columns, 12, style, homes); }],
      ["window list", () => { band.isPicking = true; return band.windowLines(columns, 12, style, homes); }],
    ];
    for (const [name, linesOf] of surfaces) {
      const lines = linesOf();
      band.isInWindow = false;
      for (const line of lines) {
        const composed = compositeTuiLine(" ".repeat(columns), line, 0, columns, columns);
        assert.equal(visibleWidth(composed), columns, `${name} ${columns}: ${JSON.stringify(line)}`);
        assert.equal(stripTerminalSequences(composed).trimEnd(), stripTerminalSequences(line).trimEnd(), `${name} ${columns}: ${JSON.stringify(line)}`);
      }
      // The keycap keeps its style at the width of the document: the codes move, the line does not lose them.
      if (columns === 88 && name === "document") assert.ok(lines.some((line) => line.includes("#\uFE0F\u20E3") && line.includes("\x1b[")), "the styled keycap");
    }
  }
  rmSync(folder, { recursive: true, force: true });
});

test("B3: a failed write of the store at Enter opens no tab, shows the error, and Pi stays", async () => {
  await withHome(async () => {
    const cwd = `/home/u/project-${++projects}`;
    piFiles = { [S.plan]: "The plan.", [S.notes]: "The notes." };
    const band = await start({ cwd });
    await showAt(band, [[S.plan, "Plan", dayAt(1, 1)], [S.notes, "Notes", dayAt(1, 2)]]);
    await band.call("sidecar_tabs", { action: "close", path: S.plan });
    await band.command("", "sidecar");
    band.window.key("left");
    await until(() => titlesIn(band).length === 1);
    const store = await storeOf(cwd);
    const stop = failOn("writeFile", store.folder);
    try {
      band.window.key("down");
      band.window.key("enter");
      await until(() => band.notes.length > 0);
      assert.match(band.notes.at(-1) ?? "", /^Sidecar: the list of documents failed: EACCES/);
      assert.match(band.window.lines().at(-1) ?? "", /^Sidecar: the list of documents failed: EACCES/);
      assert.deepEqual(band.kept()?.tabs, [{ path: S.notes, title: "Notes" }]);
    } finally {
      stop();
    }
  });
});

test("B3: a failed write of the store fails show and rename, and the tabs do not change", async () => {
  piFiles = { ...DOCS };
  const cwd = `/home/u/project-${++projects}`;
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const store = await storeOf(cwd);
  rmSync(store.folder, { recursive: true, force: true });
  writeFileSync(store.folder, "not a folder");
  try {
    const shown = await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
    assert.equal(shown.isError, true);
    assert.match(shown.text, /^sidecar: The list of the documents of this project cannot be saved: .*\. The tabs did not change\.$/);
    assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes", unread: 1 }], shown: NOTES_DOC });
    // What the person sees, and what the next call finds: one tab.
    assert.match(band.lines()[0] ?? "", /^• New to read: Notes +\/sidecar$/);
    assert.deepEqual((await band.call("sidecar_tabs", { action: "list" })).text.split("\n").slice(1), [`1. "Notes", ${NOTES_DOC} (unread)`]);
  } finally {
    rmSync(store.folder, { force: true });
  }
  // A store folder that Pi can read but not write: the rename finds the entry, and its write fails.
  await store.remember(NOTES_DOC, "Notes", 1);
  const stop = failOn("writeFile", store.folder);
  try {
    const renamed = await band.call("sidecar_tabs", { action: "rename", path: NOTES_DOC, title: "Other" });
    assert.equal(renamed.isError, true);
    assert.match(renamed.text, /EACCES/);
    assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes", unread: 1 }], shown: NOTES_DOC });
  } finally {
    stop();
  }
});

// A process that runs `body` with the Store of `store.ts` in `folder`, and gives its output.
function storeProcess(folder: string, body: string) {
  const url = pathToFileURL(join(import.meta.dirname, "..", "pi", "sidecar", "store.ts")).href;
  const script = `import { Store } from ${JSON.stringify(url)};\nconst store = new Store(${JSON.stringify(folder)});\n${body}`;
  return new Promise<{ code: number | null; out: string }>((resolve) => {
    let out = "";
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "inherit"] });
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("exit", (code) => resolve({ code, out }));
  });
}

test("S1: two processes that write the same documents at the same time leave a complete record for each", async () => {
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-store-"));
  // Both processes start at one time and write the same 400 paths in the same order: the two writes of a path meet.
  const at = Date.now() + 400;
  const write = (title: string) => storeProcess(folder, `while (Date.now() < ${at}) {}
for (let at = 0; at < 400; at++) await store.remember("/p/same-" + at + ".md", ${JSON.stringify(title)} + at, at);`);
  const results = await Promise.all([write("A long title of the first session ".repeat(8)), write("B")]);
  assert.deepEqual(results.map((one) => one.code), [0, 0]);
  const { Store } = await import("../pi/sidecar/store.ts");
  const read = await new Store(folder).read();
  assert.equal(read.length, 400);
  for (const one of read) assert.match(one.title, /^((A long title of the first session ){8}|B)\d+$/);
  rmSync(folder, { recursive: true, force: true });
});

test("S1: a reader in a different process finds the complete record during each write, and a reader with the file open keeps the old record", async () => {
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-store-"));
  const { Store, entryFileOf } = await import("../pi/sidecar/store.ts");
  const store = new Store(folder);
  await store.remember("/p/shared.md", "First", 1);
  const writer = storeProcess(folder, `for (let at = 0; at < 300; at++) await store.remember("/p/shared.md", at % 2 ? "x".repeat(300) : "y", at);`);
  const reader = storeProcess(folder, `let misses = 0;
for (let at = 0; at < 300; at++) if (!(await store.read()).some((one) => one.path === "/p/shared.md")) misses++;
console.log(misses);`);
  const [written, read] = await Promise.all([writer, reader]);
  assert.equal(written.code, 0);
  assert.equal(read.out.trim(), "0");
  // A reader that has the file open: the rename puts a new file in the place, and the open file keeps the old record.
  const fd = openSync(join(folder, entryFileOf("/p/shared.md")), "r");
  try {
    await store.remember("/p/shared.md", "New", 9);
    const buffer = Buffer.alloc(1000);
    const old = JSON.parse(buffer.toString("utf8", 0, readSync(fd, buffer, 0, 1000, 0)));
    assert.equal(old.path, "/p/shared.md");
    assert.notEqual(old.title, "New");
  } finally {
    closeSync(fd);
  }
  assert.deepEqual((await store.read()).map(({ title }) => title), ["New"]);
  assert.deepEqual(readdirSync(folder).filter((name) => !name.endsWith(".json")), []);
  rmSync(folder, { recursive: true, force: true });
});

test("S2: the replies in the full window say what the person sees: the old measure after open and close, no room, and the list of the documents", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ files: { "l.md": "# L\n- [ ] open\n" } });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.equal((await band.call("sidecar_tabs", { action: "open_pane" })).text, "The full window of `/sidecar` is open.");
  const list = async () => (await band.call("sidecar_tabs", { action: "list" })).text.split("\n");
  const unknown = "The part of the document on the screen is not known: the full window did not measure it.";
  assert.equal((await list()).at(-1), unknown);
  band.window.lines();
  assert.match((await list()).at(-1) ?? "", /^On the screen: "Notes"/);
  const line = 'The band above the prompt has the line "New to read: Notes".';
  assert.equal((await band.call("sidecar_tabs", { action: "close_pane" })).text, `The full window of \`/sidecar\` is closed. ${line} The tabs stay.`);
  assert.deepEqual((await list()).slice(1), [`1. "Notes", ${NOTES_DOC} (unread)`]);
  await band.call("sidecar_tabs", { action: "open_pane" });
  assert.equal((await list()).at(-1), unknown);
  await band.command("");
  assert.match((await band.call("sidecar_tabs", { action: "close_pane" })).text, /^The full window of `\/sidecar` is closed\. The person hid the band above the prompt with \/band/);
  const print = await start({ mode: "print" });
  assert.equal((await print.call("sidecar_tabs", { action: "close_pane" })).text, "The full window of `/sidecar` is closed. No person sees this session: it has no screen. No tab is open.");
  // No tab: the full window shows the list of the documents.
  const empty = await start({ cwd: `/home/u/project-${++projects}` });
  assert.equal((await empty.call("sidecar_tabs", { action: "open_pane" })).text, 'The full window of `/sidecar` is open. The full window shows the list of the documents ("+"). A press on the tab of a document shows the document.');
  assert.equal((await empty.call("sidecar_tabs", { action: "list" })).text, 'The full window of `/sidecar` is open. No tab is open.');
  // 3 rows: the full window has no body.
  const short = await start({ rows: 3 });
  await short.command("", "sidecar");
  assert.equal((await short.call("sidecar_show", { path: NOTES_DOC, title: "Notes" })).text, '"Notes" is the tab that the display area shows. The terminal has no room for a document in the full window now. The full window shows the document again when the terminal is taller.');
  assert.deepEqual((await short.call("sidecar_tabs", { action: "list" })).text.split("\n").slice(1), [`1. "Notes", ${NOTES_DOC} (unread)`]);
});

test("S3: while \"+\" is in view, a rename, a close and a new show read the list again", async () => {
  await withHome(async () => {
    piFiles = { [S.plan]: "The plan.", [S.notes]: "The notes.", [S.third]: "The third." };
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, [[S.plan, "Before", dayAt(1, 1)]]);
    await band.command("", "sidecar");
    band.window.key("left");
    await band.call("sidecar_tabs", { action: "rename", path: S.plan, title: "After" });
    await band.call("sidecar_tabs", { action: "close", path: S.plan });
    await until(() => titlesIn(band)[0] === "After");
    band.window.key("enter");
    await until(() => /After ✕/.test(band.window.lines()[0] ?? ""));
    // A document that a call shows while the window is open is in the list after the last close.
    await showAt(band, [[S.notes, "Notes", dayAt(1, 3)]]);
    band.window.key("x");
    band.window.key("x");
    // Enter wrote "After" with the time of now: it is the newest entry.
    await until(() => titlesIn(band).join() === "After,Notes");
  });
});

test("S4: each visit to \"+\" starts with no search text and ends the kept target", async () => {
  await withHome(async () => {
    const long = Array.from({ length: 30 }, (_, at) => `Line ${at} ${"word ".repeat(14)}`).join("\n\n") + "\n\n## Later\n\n" + Array.from({ length: 30 }, (_, at) => `After ${at}.`).join("\n\n");
    piFiles = { [S.plan]: "The plan.", [S.notes]: long };
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, [[S.plan, "Plan", dayAt(1, 1)], [S.notes, "Notes", dayAt(1, 2)]]);
    await band.call("sidecar_tabs", { action: "close", path: S.plan });
    await band.command("", "sidecar");
    band.window.key("left");
    await until(() => titlesIn(band).length === 1);
    typeIn(band, "z");
    assert.deepEqual(titlesIn(band), []);
    band.window.key("right");
    band.window.key("left");
    assert.match(band.window.lines()[1] ?? "", /^Search: ▏/);
    assert.deepEqual(titlesIn(band), ["Plan"]);
    // A target, then a visit to "+" and back: a narrower window keeps the row, and does not go to the target again.
    band.window.key("right");
    await band.call("sidecar_tabs", { action: "view", path: S.notes, heading: "Later" });
    assert.match(band.window.lines()[1] ?? "", /Later/);
    band.window.key("left");
    band.window.key("right");
    assert.doesNotMatch(band.window.lines(30)[1] ?? "", /Later/);
  });
});

test("S5: in fullscreen mode, the wheel scrolls the list of closed documents and a click on a row opens its document", async () => {
  await withHome(async () => {
    const paths = Array.from({ length: 15 }, (_, at) => `${SEARCH_DIR}/doc-${at}.md`);
    piFiles = Object.fromEntries(paths.map((path, at) => [path, `Document ${at}.`]));
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, paths.map((path, at) => [path, `Doc ${at}`, dayAt(1, 1, at)] as [string, string, number]));
    for (const path of paths.slice(1)) await band.call("sidecar_tabs", { action: "close", path });
    await band.command("", "sidecar");
    band.window.key("left");
    await until(() => titlesIn(band).length > 0);
    const before = band.window.lines().slice(1);
    band.window.mouse({ type: "wheel", wheelDelta: 3, x: 5, y: 5 });
    const after = band.window.lines().slice(1);
    assert.equal(after[0], before[3]);
    // After the scroll of 3 lines, the group of the open tabs starts at the line 1 of the window, and the second row of the
    // closed documents (Doc 13) at the line 9.
    band.window.mouse({ type: "press", button: "left", x: 3, y: 9 });
    band.window.mouse({ type: "click", button: "left", x: 3, y: 9 });
    await until(() => band.kept()?.shown === paths[13]);
  });
});

test("S6: the printable keys of the keyboard protocol type in the search and close a document; their release does nothing", async () => {
  await withHome(async () => {
    const band = await menu();
    for (const key of ["\x1b[119;1u", "\x1b[119;1:3u", "\x1b[105;1u"]) band.window.key(key);
    assert.match(band.window.lines()[1] ?? "", /^Search: wi▏/);
    assert.deepEqual(titlesIn(band), ["Win"]);
    band.window.key("enter");
    await until(() => /Win ✕/.test(band.window.lines()[0] ?? ""));
    band.window.key("\x1b[120;1u");
    assert.deepEqual(band.kept()?.tabs, [{ path: S.open, title: "Open" }]);
  });
});

test("S6: with the installed Pi, the printable keys of the test are the keys that Pi decodes", { skip: installed ? false : "no installed Pi" }, async () => {
  const { decodePrintableKey, isKeyRelease } = await import(pathToFileURL(join(packages, "pi-tui", "dist", "index.js")).href);
  assert.deepEqual(["\x1b[119;1u", "\x1b[105;1u", "\x1b[120;1u", "x"].map(decodePrintableKey), ["w", "i", "x", undefined]);
  assert.deepEqual(["\x1b[119;1:3u", "\x1b[119;1u"].map(isKeyRelease), [true, false]);
});

test("S7: a page of the list of closed documents is the page of the shared rule, and the bounds apply at each key", async () => {
  await withHome(async () => {
    const paths = Array.from({ length: 20 }, (_, at) => `${SEARCH_DIR}/a-long-name-of-a-document-that-wraps-in-the-path-column-${at}.md`);
    piFiles = Object.fromEntries(paths.map((path, at) => [path, `Document ${at}.`]));
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, paths.map((path, at) => [path, `Doc ${at}`, dayAt(1, 1, at)] as [string, string, number]));
    for (const path of paths) await band.call("sidecar_tabs", { action: "close", path });
    await band.command("", "sidecar");
    await until(() => titlesIn(band).length > 0);
    const body = () => band.window.lines().slice(1, -2);
    const before = body();
    band.window.key("pageDown");
    // 27 rows of body: pageOf(27) is 25 lines.
    assert.equal(body()[0], before[25]);
    for (let at = 0; at < 10; at++) {
      band.window.key("pageDown");
      body();
    }
    const bottom = body();
    band.window.key("pageDown");
    band.window.key("pageUp");
    assert.notDeepEqual(body(), bottom);
  });
});

test("S8: the store reads at most READS files at the same time, and an error of the system is not a gone file", async () => {
  const { eachLimited, READS, Store } = await import("../pi/sidecar/store.ts");
  let now = 0;
  let most = 0;
  await eachLimited(Array.from({ length: 100 }, (_, at) => at), READS, async () => {
    most = Math.max(most, ++now);
    await new Promise((resolve) => setTimeout(resolve, 1));
    now--;
  });
  assert.equal(most, READS);
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-store-"));
  const store = new Store(folder);
  await store.remember("/p/a.md", "A", 1);
  const stop = failOn("readFile", folder);
  try {
    await assert.rejects(store.read(), { code: "EACCES" });
  } finally {
    stop();
  }
  rmSync(folder, { recursive: true, force: true });
});

test("S8: a closed document that the system does not let Pi check stays in the list and in the store", async () => {
  const locked = "/locked/doc.md";
  piFiles = { ...DOCS, [locked]: "# Locked\n" };
  const cwd = `/home/u/project-${++projects}`;
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: locked, title: "Locked" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_tabs", { action: "close", path: locked });
  const stop = failOn("access", "/locked/");
  try {
    await band.command("", "sidecar");
    const read = await storeRead(band);
    band.window.key("left");
    await read.landed();
    assert.ok(band.window.lines().some((line) => line.startsWith("Locked")));
    assert.deepEqual((await (await storeOf(cwd)).read()).map((one) => one.title).sort(), ["Locked", "Notes"]);
  } finally {
    stop();
  }
});

test("S9: a control character of a path shows as its escape, and the search finds the text as it shows", async () => {
  await withHome(async () => {
    const odd = "/d/two\nlines.md";
    piFiles = { [odd]: "Odd.", [S.notes]: "Notes." };
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, [[odd, "Odd", dayAt(1, 1)], [S.notes, "Notes", dayAt(1, 2)]]);
    await band.call("sidecar_tabs", { action: "close", path: odd });
    await band.command("", "sidecar");
    band.window.key("left");
    await until(() => titlesIn(band).length === 1);
    assert.ok(band.window.lines().some((line) => line.includes("/d/two\\nlines.md")));
    assert.ok(band.window.lines().every((line) => !line.includes("\n")));
    typeIn(band, "two\\nl");
    assert.deepEqual(titlesIn(band), ["Odd"]);
  });
});

test("the chosen row shows its title when a complete row does not fit in the full window", async () => {
  await withHome(async () => {
    piFiles = { [S.plan]: "The plan.", [S.notes]: "The notes.", [S.third]: "The third." };
    const band = await start({ cwd: `/home/u/project-${++projects}`, rows: 5 });
    await showAt(band, [[S.plan, "Plan", dayAt(1, 1)], [S.notes, "Notes", dayAt(1, 2)], [S.third, "Third", dayAt(1, 3)]]);
    await band.call("sidecar_tabs", { action: "close", path: S.plan });
    await band.call("sidecar_tabs", { action: "close", path: S.notes });
    await band.command("", "sidecar");
    band.window.key("left");
    await until(() => band.window.lines().length === 5 && !band.window.lines().some((line) => line.includes("No documents")));
    band.window.key("down");
    band.window.key("down");
    band.window.key("down");
    assert.ok(band.window.lines().slice(1, -2).some((line) => line.startsWith("Plan")), JSON.stringify(band.window.lines()));
  });
});

// The fixes of the second review of PR 5.

test("S3: Enter right after a rename and the last close, before the list is read again, opens the new title", async () => {
  piFiles = { ...DOCS };
  const cwd = `/home/u/project-${++projects}`;
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Changed" });
  await band.command("", "sidecar");
  await band.call("sidecar_tabs", { action: "rename", path: NOTES_DOC, title: "New Name" });
  band.window.key("x");
  // The row shows the new title at once, before the list is read again.
  assert.ok(band.window.lines().some((line) => line.startsWith("New Name")), JSON.stringify(band.window.lines()));
  band.window.key("enter");
  await until(() => band.kept()?.tabs.length === 1);
  assert.deepEqual(band.kept()?.tabs, [{ path: NOTES_DOC, title: "New Name" }]);
  assert.equal((await (await storeOf(cwd)).get(NOTES_DOC))?.title, "New Name");
});

test("S3: an open takes the title that the store has now, also after a rename by a different session", async () => {
  piFiles = { ...DOCS };
  const cwd = `/home/u/project-${++projects}`;
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Old" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  await band.call("sidecar_tabs", { action: "close", path: NOTES_DOC });
  await band.command("", "sidecar");
  band.window.key("left");
  await until(() => band.window.lines().some((line) => line.startsWith("Old")));
  const store = await storeOf(cwd);
  await store.remember(NOTES_DOC, "From the other session", 5);
  // The first row is the open tab Plan.
  band.window.key("down");
  band.window.key("enter");
  await until(() => band.kept()?.tabs.length === 2);
  assert.deepEqual(band.kept()?.tabs.at(-1), { path: NOTES_DOC, title: "From the other session" });
  assert.equal((await store.get(NOTES_DOC))?.title, "From the other session");
});

test("S3: /sidecar with a document in view reads the store only at the visit to \"+\"", async () => {
  piFiles = { ...DOCS, "/d/gone.md": "Gone." };
  const cwd = `/home/u/project-${++projects}`;
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: "/d/gone.md", title: "Gone" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_tabs", { action: "close", path: "/d/gone.md" });
  const { "/d/gone.md": _gone, ...rest } = piFiles;
  piFiles = rest;
  const store = await storeOf(cwd);
  const files = await watchFiles(band);
  await band.command("", "sidecar");
  files.stop();
  // A read of the store starts with its readdir, at once.
  assert.deepEqual(files.calls.filter(([op]) => op === "readdir"), []);
  assert.ok(await store.get("/d/gone.md"), "the store keeps the entry until a visit to +");
  band.window.key("left");
  await until(() => titlesIn(band).length === 0);
  assert.equal(await store.get("/d/gone.md"), undefined);
});

test("S5: only a left press and release on the same drawn row opens it: not the key line, not the bottom line, not the right button, not a row that changed", async () => {
  await withHome(async () => {
    const paths = Array.from({ length: 15 }, (_, at) => `${SEARCH_DIR}/doc-${at}.md`);
    piFiles = Object.fromEntries(paths.map((path, at) => [path, `Document ${at}.`]));
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, paths.map((path, at) => [path, `Doc ${at}`, dayAt(1, 1, at)] as [string, string, number]));
    for (const path of paths.slice(1)) await band.call("sidecar_tabs", { action: "close", path });
    await band.command("", "sidecar");
    const read = await storeRead(band);
    band.window.key("left");
    await read.landed();
    const files = await watchFiles(band);
    const click = (y: number, button = "left") => {
      band.window.mouse({ type: "press", button, x: 5, y });
      band.window.mouse({ type: "click", button, x: 5, y });
    };
    const lines = band.window.lines();
    // 30 rows: the line 28 is the bottom line, the line 29 the line of the keys.
    click(28);
    click(29);
    click(9, "right");
    assert.deepEqual(files.records(), []);
    assert.match(lines[9] ?? "", /^Doc 14/);
    // The press is on the open tab Doc 0. A new search text puts Doc 5 on that line before the release.
    band.window.mouse({ type: "press", button: "left", x: 5, y: 5 });
    for (const char of "Doc 5") band.window.key(char);
    assert.match(band.window.lines()[5] ?? "", /^Doc 5 /);
    band.window.lines();
    band.window.mouse({ type: "click", button: "left", x: 5, y: 5 });
    files.stop();
    assert.deepEqual(files.records(), []);
    assert.deepEqual(band.kept()?.tabs.map((one) => one.path), [paths[0]]);
  });
});

test("S2: a view whose place changed during the call puts its tab in view, also from \"+\"", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start();
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.command("", "sidecar");
  band.window.key("left");
  assert.match(band.window.lines().at(-1) ?? "", /^Type to search/);
  const view = band.prepare("sidecar_tabs", { action: "view", path: NOTES_DOC, heading: "Later" });
  piFiles = { ...piFiles, [NOTES_DOC]: LONG_NOTES.replace("## Later", "## Other") };
  const result = await view.run();
  assert.equal(result.isError, true);
  assert.match(result.text, /The tab .* is in view\.$/);
  assert.match(band.window.lines().at(-1) ?? "", /^←→ tab/);
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /\(in view, unread\)/);
});

test("S9: U+007F and the C1 controls of a path show as escapes", async () => {
  const { closedRowsOf } = await import("../mods/sidecar/hooks/helpers.ts");
  const [row] = closedRowsOf([{ path: "/d/a\u007fb\u0085c\u009f.md", title: "T\u0080", shown: 0 }], { unix: undefined, windows: undefined }, "");
  assert.deepEqual(row?.cells.slice(0, 2), ["T\\u0080", "/d/a\\u007fb\\u0085c\\u009f.md"]);
  assert.equal(closedRowsOf([{ path: "/d/a\u0085.md", title: "T", shown: 0 }], { unix: undefined, windows: undefined }, "a\\u0085").length, 1);
});

// The fixes of the third review of PR 5.

test("S3: an old read held through a show does not undo the show, and x and Enter with no draw open the new document", async () => {
  piFiles = { ...DOCS, "/d/a.md": "A.", "/d/b.md": "B.", "/d/current.md": "Current." };
  const cwd = `/home/u/project-${++projects}`;
  const store = await storeOf(cwd);
  await store.remember("/d/a.md", "Review A", 1);
  await store.remember("/d/b.md", "Review B", 2);
  const band = await start({ cwd });
  const read = await storeRead(band, true);
  await band.command("", "sidecar");
  await band.call("sidecar_show", { path: "/d/current.md", title: "Current" });
  read.release();
  await read.landed();
  band.window.key("x");
  band.window.key("enter");
  await until(() => (band.kept()?.tabs.length ?? 0) > 0);
  assert.deepEqual(band.kept()?.tabs, [{ path: "/d/current.md", title: "Current" }]);
});

test("S3: a read that started before a change of this session keeps the change", async () => {
  const { Picker } = await import("../pi/sidecar/picker.ts");
  const picker = new Picker();
  const since = picker.beginRead();
  picker.upsert({ path: "/d/new.md", title: "New", shown: 9 });
  picker.retitle("/d/a.md", "A renamed");
  picker.landed([{ path: "/d/a.md", title: "A", shown: 1 }], since);
  picker.endRead();
  assert.deepEqual(picker.entries, [{ path: "/d/new.md", title: "New", shown: 9 }, { path: "/d/a.md", title: "A renamed", shown: 1 }]);
  // A read that started after the changes gives the store as it is.
  picker.landed([{ path: "/d/a.md", title: "A from the store", shown: 1 }], picker.beginRead());
  picker.endRead();
  assert.deepEqual(picker.entries, [{ path: "/d/a.md", title: "A from the store", shown: 1 }]);
});

test("S3: after a resume, a rename then x and Enter with no draw open the tab with its new title", async () => {
  piFiles = { ...DOCS };
  const cwd = `/home/u/project-${++projects}`;
  const store = await storeOf(cwd);
  await store.remember(NOTES_DOC, "Notes", 1);
  const band = await start({ cwd, entries: [{ type: "custom", customType: "sidecar-docs", data: { tabs: [{ path: NOTES_DOC, title: "Notes" }], shown: NOTES_DOC } }] });
  assert.deepEqual(band.kept()?.tabs, [{ path: NOTES_DOC, title: "Notes" }]);
  await band.call("sidecar_tabs", { action: "open_pane" });
  await band.call("sidecar_tabs", { action: "rename", path: NOTES_DOC, title: "Resumed Rename" });
  band.window.key("x");
  band.window.key("enter");
  await until(() => (band.kept()?.tabs.length ?? 0) > 0);
  assert.deepEqual(band.kept()?.tabs, [{ path: NOTES_DOC, title: "Resumed Rename" }]);
});

test("S5: after the terminal gets smaller, a click on a line opens no row of an older draw", async () => {
  await withHome(async () => {
    const paths = Array.from({ length: 15 }, (_, at) => `${SEARCH_DIR}/doc-${at}.md`);
    piFiles = Object.fromEntries(paths.map((path, at) => [path, `Document ${at}.`]));
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, paths.map((path, at) => [path, `Doc ${at}`, dayAt(1, 1, at)] as [string, string, number]));
    for (const path of paths.slice(1)) await band.call("sidecar_tabs", { action: "close", path });
    await band.command("", "sidecar");
    const read = await storeRead(band);
    band.window.key("left");
    await read.landed();
    const files = await watchFiles(band);
    band.window.mouse({ type: "wheel", wheelDelta: 8, x: 5, y: 5 });
    assert.match(band.window.lines()[1] ?? "", /^Doc 14/);
    // 3 rows: the top line, the bottom line and the keys, with no body. 4 rows: 1 body line, which shows a row.
    for (const [rows, lines] of [[3, [1, 2]], [4, [2, 3]]] as [number, number[]][]) {
      band.window.resize(rows);
      band.window.lines();
      for (const y of lines) {
        band.window.mouse({ type: "press", button: "left", x: 5, y });
        band.window.mouse({ type: "click", button: "left", x: 5, y });
      }
    }
    files.stop();
    assert.deepEqual(files.records(), []);
    assert.deepEqual(band.kept()?.tabs.map((one) => one.path), [paths[0]]);
  });
});

test("rename reads only the entry of its path: an unreadable entry of a different document does not stop it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "pi-sidecar-store-"));
  const { Store, entryFileOf } = await import("../pi/sidecar/store.ts");
  const store = new Store(folder);
  await store.remember("/p/a.md", "A", 1);
  await store.remember("/p/b.md", "B", 2);
  const stop = failOn("readFile", join(folder, entryFileOf("/p/b.md")));
  try {
    await store.rename("/p/a.md", "A renamed");
  } finally {
    stop();
  }
  assert.deepEqual(await store.get("/p/a.md"), { path: "/p/a.md", title: "A renamed", shown: 1 });
  rmSync(folder, { recursive: true, force: true });
});

// The fixes of the fourth review of PR 5.

// Zoe is closed, Alice is in view. Then /sidecar, with the first read of the store held.
async function aliceAndZoe(isAliceGone: boolean) {
  piFiles = { ...DOCS, "/d/zoe.md": "Zoe.", "/d/alice.md": "Alice." };
  const band = await start({ cwd: `/home/u/project-${++projects}` });
  // Two times: in one millisecond, the order of the two rows in a read of the store is not known.
  await showAt(band, [["/d/zoe.md", "Zoe", dayAt(1, 1)]]);
  await band.call("sidecar_tabs", { action: "close", path: "/d/zoe.md" });
  await showAt(band, [["/d/alice.md", "Alice", dayAt(1, 2)]]);
  if (isAliceGone) {
    const { "/d/alice.md": _gone, ...rest } = piFiles;
    piFiles = rest;
  }
  await band.command("", "sidecar");
  return { band, read: await storeRead(band, true) };
}

test("Enter opens the row of the key: a gone file opens nothing and gives the notice, not the next row, also when the read lands later", async () => {
  const { band, read } = await aliceAndZoe(true);
  band.window.key("x");
  assert.deepEqual(titlesIn(band), ["Alice", "Zoe"]);
  band.window.key("enter");
  read.release();
  await read.landed();
  await until(() => band.notes.some((note) => note.includes("Alice")) || (band.kept()?.tabs.length ?? 0) > 0);
  assert.deepEqual(band.kept()?.tabs, []);
  assert.deepEqual(titlesIn(band), ["Zoe"]);
});

test("Enter opens the row of the key: a Down after it, before the read lands, does not change the document", async () => {
  const { band, read } = await aliceAndZoe(false);
  band.window.key("x");
  band.window.key("enter");
  band.window.key("down");
  read.release();
  await read.landed();
  await until(() => (band.kept()?.tabs.length ?? 0) > 0);
  assert.deepEqual(band.kept()?.tabs, [{ path: "/d/alice.md", title: "Alice" }]);
});

// A tab "Current" and a closed document "Review A" that only the store knows: with the search text "Review", the list of
// "+" has no row before the first read of a visit.
async function coldList() {
  piFiles = { ...DOCS, "/d/a.md": "A.", "/d/current.md": "Current." };
  const cwd = `/home/u/project-${++projects}`;
  const store = await storeOf(cwd);
  await store.remember("/d/a.md", "Review A", 1);
  const band = await start({ cwd });
  await band.call("sidecar_show", { path: "/d/current.md", title: "Current" });
  await band.command("", "sidecar");
  return { band, store };
}

test("an Enter with no row yet waits for the read of its visit, and opens its chosen row", async () => {
  const { band } = await coldList();
  const read = await storeRead(band, true);
  band.window.key("left");
  for (const char of "Review") band.window.key(char);
  assert.deepEqual(titlesIn(band), []);
  band.window.key("enter");
  read.release();
  await read.landed();
  await until(() => (band.kept()?.tabs.length ?? 0) > 1);
  assert.deepEqual(band.kept()?.tabs.at(-1), { path: "/d/a.md", title: "Review A" });
});

test("a key after an Enter with no row yet cancels the Enter", async () => {
  const { band } = await coldList();
  const read = await storeRead(band, true);
  const files = await watchFiles(band);
  band.window.key("left");
  for (const char of "Review") band.window.key(char);
  band.window.key("enter");
  band.window.key("down");
  read.release();
  await read.landed();
  files.stop();
  assert.ok(titlesIn(band).includes("Review A"));
  assert.equal(files.opensOf("/d/a.md"), 0);
  assert.equal(band.kept()?.tabs.length, 1);
});

test("an Enter with no row yet does nothing in a later visit to \"+\"", async () => {
  const { band } = await coldList();
  const first = await storeRead(band, true);
  band.window.key("left");
  for (const char of "Review") band.window.key(char);
  band.window.key("enter");
  // The tab leaves "+" and closes. The full window shows "+" again: a new visit, with a read of its own.
  await band.call("sidecar_tabs", { action: "view", path: "/d/current.md" });
  const files = await watchFiles(band);
  const second = await storeRead(band);
  await band.call("sidecar_tabs", { action: "close", path: "/d/current.md" });
  await second.landed();
  files.stop();
  assert.ok(titlesIn(band).includes("Review A"));
  assert.equal(files.opensOf("/d/a.md"), 0);
  first.release();
  assert.deepEqual(band.kept()?.tabs, []);
});

test("a failed read cancels an Enter with no row yet: the next read of the visit opens nothing", async () => {
  const { band, store } = await coldList();
  const stop = failOn("readdir", store.folder);
  band.window.key("left");
  for (const char of "Review") band.window.key(char);
  band.window.key("enter");
  await until(() => band.notes.some((note) => note.startsWith("Sidecar: the list of documents failed")));
  stop();
  // A rename while "+" is in view reads the list again, in the same visit.
  const files = await watchFiles(band);
  const read = await storeRead(band);
  await band.call("sidecar_tabs", { action: "rename", path: "/d/current.md", title: "Current 2" });
  await read.landed();
  files.stop();
  assert.ok(titlesIn(band).includes("Review A"));
  assert.equal(files.opensOf("/d/a.md"), 0);
  assert.deepEqual(band.kept()?.tabs, [{ path: "/d/current.md", title: "Current 2" }]);
});

test("the list keeps a change of this session only while a read is in progress", async () => {
  const { Picker } = await import("../pi/sidecar/picker.ts");
  const picker = new Picker();
  for (let at = 0; at < 1000; at++) picker.upsert({ path: "/d/a.md", title: `A ${at}`, shown: at });
  assert.equal(picker.changeCount, 0);
  const since = picker.beginRead();
  picker.upsert({ path: "/d/b.md", title: "B", shown: 2000 });
  assert.equal(picker.changeCount, 1);
  picker.landed([], since);
  picker.endRead();
  assert.equal(picker.changeCount, 0);
  assert.deepEqual(picker.entries, [{ path: "/d/b.md", title: "B", shown: 2000 }]);
});

// The pane beside the chat in Pi fullscreen mode (Q9).

// A node of the layout tree of the stubs: its children and their entries.
type LayoutNode = {
  children: LayoutNode[];
  entries: { component: unknown; basis?: number | string; grow?: number; shrink?: number; minSize?: number; visible?: (viewport: { width: number; height: number }) => boolean }[];
  gap: number;
  render(width: number): string[];
  handleMouse(event: object): unknown;
  handleInput(data: string): void;
  capturesViewportInput?: boolean;
};

// The tree on the screen, the row of the transcript and the pane, and the pane.
function splitParts(band: Awaited<ReturnType<typeof start>>) {
  const root = band.tui.layoutRoot as unknown as LayoutNode;
  const row = root.children[1] as LayoutNode;
  return { root, row, pane: row.children[1] as LayoutNode };
}

// A press and its click at the column of `text` in the line `y` of the pane.
function clickPane(pane: LayoutNode, text: string, width = 60, y = 0) {
  const x = (pane.render(width)[y] ?? "").indexOf(text);
  assert.ok(x >= 0, `no "${text}" in the line ${y} of the pane`);
  assert.deepEqual(pane.handleMouse({ type: "press", button: "left", x, y }), { handled: true, render: false });
  return pane.handleMouse({ type: "click", button: "left", x, y });
}

const wheelOver = (pane: LayoutNode, delta: number) => pane.handleMouse({ type: "wheel", button: "none", x: 5, y: 5, wheelDelta: delta });

test("R1: /sidecar at 120 columns in fullscreen mode puts the transcript and the pane side by side above the dock of Pi; /sidecar again puts back the tree of Pi", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.command("", "sidecar");
  const { root, row, pane } = splitParts(band);
  assert.notEqual(root, band.tree);
  // The split holds the objects of Pi: the transcript in the row, and the dock below the row at the full width.
  assert.equal(row.children[0], band.transcript);
  assert.equal(root.children[2], band.tree.children[1]);
  assert.equal(piTreeOf(root), band.tree);
  // The chat gets 59 columns and the pane 60, after 1 empty column. Pi measures the first child of the split first, with
  // the width of the screen: at 111 columns, the chat gets 55 and the pane 55.
  const sizes = () => row.entries.map(({ component: _component, visible: _visible, ...size }) => size);
  assert.deepEqual(sizes(), [
    { basis: 59, grow: 1, shrink: 1, minSize: 1 },
    { basis: 60, grow: 0, shrink: 1, minSize: 1 },
  ]);
  assert.deepEqual(root.children[0]?.render(111), []);
  assert.deepEqual(sizes().map((size) => size.basis), [55, 55]);
  root.children[0]?.render(120);
  assert.equal(row.gap, 1);
  // The pane shows from 110 columns.
  const visible = row.entries[1]?.visible as (viewport: { width: number; height: number }) => boolean;
  assert.deepEqual([120, 110, 109, 100].map((width) => visible({ width, height: 30 })), [true, true, false, false]);
  // With no tab, the pane shows "+".
  assert.match(pane.render(60)[0] ?? "", /^ \+ $/);
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.equal(band.tui.layoutRoot, root);
  assert.match(pane.render(60)[0] ?? "", /^ \+ │•Notes ✕ $/);
  await band.command("", "sidecar");
  assert.equal(band.tui.layoutRoot, band.tree);
  assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes", unread: 1 }], shown: NOTES_DOC });
});

test("R2: the wheel over the pane scrolls the document; at the end and for a short document, the pane takes the wheel and moves nothing", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const { pane } = splitParts(band);
  const before = pane.render(60);
  assert.deepEqual(wheelOver(pane, 3), { handled: true, render: true });
  const after = pane.render(60);
  assert.deepEqual(after.slice(1, -5), before.slice(4, -2));
  wheelOver(pane, 1000);
  const end = pane.render(60);
  assert.deepEqual(wheelOver(pane, 3), { handled: true, render: true });
  assert.deepEqual(pane.render(60), end);
  // A short document: the wheel moves nothing, and the pane still takes it.
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const short = pane.render(60);
  assert.deepEqual(wheelOver(pane, 3), { handled: true, render: true });
  assert.deepEqual(wheelOver(pane, -3), { handled: true, render: true });
  // The wheel reads the document: only its mark in the tab row goes.
  assert.deepEqual(pane.render(60).slice(1), short.slice(1));
});

test("R3: sidecar_show opens the pane at 120 columns in fullscreen mode; at 100 columns and in regular mode the band has the line \"New to read\", and open_pane opens the full window", async () => {
  piFiles = DOCS;
  const wide = await start({ fullscreen: true, columns: 120 });
  assert.deepEqual(await wide.call("sidecar_show", { path: NOTES_DOC, title: "Notes" }), { isError: false, text: 'The display area shows "Notes".' });
  assert.notEqual(wide.tui.layoutRoot, wide.tree);
  assert.deepEqual(wide.lines(), []);
  for (const options of [{ fullscreen: true, columns: 100 }, { columns: 120 }]) {
    const band = await start(options);
    const root = band.tui.layoutRoot;
    assert.deepEqual(await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" }), { isError: false, text: '"Notes" is the tab that the display area shows. The document is not on the screen. The command /sidecar opens it in the full window. The band above the prompt has the line "New to read: Notes".' });
    assert.equal(band.tui.layoutRoot, root);
    assert.match(band.lines().join("\n"), /^• New to read: Notes +\/sidecar$/);
    assert.deepEqual(await band.call("sidecar_tabs", { action: "open_pane" }), { isError: false, text: "The full window of `/sidecar` is open." });
    assert.equal(band.window.isOpen(), true);
    assert.equal(band.tui.layoutRoot, root);
  }
});

test("R4: while the pane shows the documents, the band shows only the task lists", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120, files: { "tasks.md": TASKS } });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.match(band.lines()[0] ?? "", /^╭─ Tasks ─/);
  assert.doesNotMatch(band.lines().join("\n"), /Notes/);
  assert.match(band.lines()[1] ?? "", /● Draw the task list/);
  assert.doesNotMatch(splitParts(band).pane.render(60)[0] ?? "", /Tasks/);
});

// A close of the pane beside the chat (Q3): the band never shows a document. It has the line "New to read" for an unread one.

// The band shows the task list of TASKS and the line "New to read" for "Notes", and no text of the document.
function assertUnread(lines: string[]) {
  assert.match(lines[0] ?? "", /^╭─ Tasks ─+ ▸ Show completed ─╮$/);
  assert.match(lines[1] ?? "", /● Draw the task list/);
  assert.match(lines.at(-2) ?? "", /^│ • New to read: Notes +\/sidecar │$/);
  assert.doesNotMatch(lines.join("\n"), /Notes line|✕/);
}
const closeByTool = (band: Awaited<ReturnType<typeof start>>) => band.call("sidecar_tabs", { action: "close_pane" });
const closeByCommand = (band: Awaited<ReturnType<typeof start>>) => band.command("", "sidecar");
async function notesAndTasks(options: Options = {}) {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ fullscreen: true, columns: 120, files: { "tasks.md": TASKS }, ...options });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  return band;
}

for (const [name, close] of [["close_pane", closeByTool], ["/sidecar", closeByCommand]] as const) {
  test(`Q3 R1, R2, R7: after a close of the pane by ${name}, the band draws the task list and the line "New to read", and no document, also below 110 columns and after a resume`, async () => {
    const band = await notesAndTasks();
    band.frame();
    await close(band);
    assert.equal(band.tui.layoutRoot, band.tree);
    assertUnread(band.lines());
    // The keys and the wheel of the band do not read the document, and move no document.
    band.key("alt+[");
    band.wheel(1);
    assertUnread(band.lines());
    band.tui.terminal.columns = 100;
    assertUnread(band.redraw(100));
    for (const columns of [120, 100]) {
      const resumed = await start({ fullscreen: true, columns, files: { "tasks.md": TASKS }, entries: band.branch });
      assertUnread(resumed.lines());
      assert.equal(resumed.tui.layoutRoot, resumed.tree);
    }
    // With no task list, the line has no frame.
    const alone = await notesAndTasks({ files: {} });
    await close(alone);
    assert.match(alone.lines().join("\n"), /^• New to read: Notes +\/sidecar$/);
  });
}

test("Q3 R3: /sidecar, open_pane and sidecar_show after a close open the pane; below 110 columns the band has the line \"New to read\" for an unread document", async () => {
  // /sidecar reads the document, and a call of a tool keeps it unread.
  const opens: [boolean, (band: Awaited<ReturnType<typeof start>>) => unknown][] = [
    [true, closeByCommand],
    [false, (band) => band.call("sidecar_tabs", { action: "open_pane" })],
    [false, (band) => band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" })],
  ];
  for (const [isRead, open] of opens) {
    const band = await notesAndTasks();
    await closeByTool(band);
    await open(band);
    assert.notEqual(band.tui.layoutRoot, band.tree);
    band.tui.terminal.columns = 100;
    if (isRead) assert.doesNotMatch(band.redraw(100).join("\n"), /Notes/);
    else assertUnread(band.redraw(100));
  }
});

test("Q3 R3: below 110 columns after a close, sidecar_show gives the band the line \"New to read\"", async () => {
  const band = await notesAndTasks();
  await closeByTool(band);
  band.tui.terminal.columns = 100;
  assert.equal((await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" })).text, '"Notes" is the tab that the display area shows. The document is not on the screen. The command /sidecar opens it in the full window. The band above the prompt has the line "New to read: Notes".');
  assertUnread(band.redraw(100));
});

test("Q3 R4: after a close of a pane that waits for a wider terminal, the band has the line \"New to read\", and the reply says so", async () => {
  const band = await notesAndTasks();
  band.tui.terminal.columns = 100;
  assert.equal((await closeByTool(band)).text, 'The pane is closed. The band above the prompt has the line "New to read: Notes". The tabs stay.');
  assertUnread(band.redraw(100));
});

test("Q3 R3, R5: below 110 columns after a close, /sidecar opens the full window with the document and reads it; Escape gives the band only the task list, also after a resume", async () => {
  const band = await notesAndTasks();
  await closeByTool(band);
  band.tui.terminal.columns = 100;
  await band.command("", "sidecar");
  assert.match(band.window.lines(100)[0] ?? "", /│ Notes ✕/);
  band.window.key("escape");
  const resumed = await start({ fullscreen: true, columns: 100, files: { "tasks.md": TASKS }, entries: band.branch });
  for (const lines of [band.redraw(100), resumed.lines()]) {
    assert.match(lines[1] ?? "", /● Draw the task list/);
    assert.doesNotMatch(lines.join("\n"), /Notes/);
  }
});

test("Q3 R6: with the pane closed and the band hidden, close_pane says that the band is hidden; view and move do not open the pane, and do not show the band", async () => {
  const band = await notesAndTasks();
  await closeByTool(band);
  await band.command();
  assert.match((await closeByTool(band)).text, /^The pane is closed\. The person hid the band above the prompt with \/band/);
  await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC });
  await band.call("sidecar_tabs", { action: "move", path: NOTES_DOC, position: 1 });
  assert.equal(band.tui.layoutRoot, band.tree);
  assert.deepEqual(band.lines(), []);
  await band.command();
  assertUnread(band.lines());
});

test("Q3 R6: with the pane closed, a view whose place changed during the call does not say that the document is on the screen", async () => {
  const band = await notesAndTasks();
  await closeByTool(band);
  const view = band.prepare("sidecar_tabs", { action: "view", path: NOTES_DOC, heading: "Checks" });
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES.replace("## Checks", "## Costs") };
  const done = await view.run();
  assert.equal(done.isError, true);
  assert.match(done.text, /The file changed during the call\. .*The pane is closed/);
  assertUnread(band.lines());
});

test("Q3 R6: after a close of a pane with no tab, close_pane and list promise no document, also with no room for the band", async () => {
  const band = await start({ fullscreen: true, columns: 120, rows: 5, cwd: `/home/u/project-${++projects}` });
  await band.command("", "sidecar");
  band.frame();
  assert.equal((await closeByTool(band)).text, "The pane is closed. No tab is open.");
  band.lines();
  assert.equal((await band.call("sidecar_tabs", { action: "list" })).text, "The pane is closed. No tab is open.");
  assert.equal((await closeByTool(band)).text, "The pane is closed. No tab is open.");
});

test("Q3 R7: /tree between a branch whose document is unread and a branch where the person read it", async () => {
  const entry = (more: object) => ({ type: "custom", customType: "sidecar-docs", data: { tabs: [{ path: NOTES_DOC, title: "Notes", ...more }], shown: NOTES_DOC } });
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120, files: { "tasks.md": TASKS }, entries: [entry({ unread: 1 })] });
  assertUnread(band.lines());
  band.branch.push(entry({}));
  await band.emit("session_tree");
  assert.doesNotMatch(band.lines().join("\n"), /Notes/);
  band.branch.push(entry({ unread: 1 }));
  await band.emit("session_tree");
  assertUnread(band.lines());
});

test("R5: below 110 columns the pane has no room, the band has the line \"New to read\", and the replies say so; at 120 columns the pane is back", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const { root } = splitParts(band);
  band.tui.terminal.columns = 100;
  assert.match(band.redraw(100)[0] ?? "", /^• New to read: Notes/);
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /^The document is not on the screen\. The command \/sidecar opens it in the full window\. The band above the prompt has the line "New to read: Notes"\./);
  band.tui.terminal.columns = 120;
  assert.deepEqual(band.lines(), []);
  assert.equal(band.tui.layoutRoot, root);
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /^The pane is open\./);
});

test("R5: a change to regular mode and back gives the band the line \"New to read\"; /sidecar opens one pane again, with the tree of Pi", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  // Pi makes a new screen for the mode. The widget keeps a reference that follows the screen of now.
  band.tui.mode = "regular";
  band.tui.layoutRoot = undefined;
  assert.match(band.lines()[0] ?? "", /^• New to read: Notes/);
  band.tui.mode = "fullscreen";
  band.tui.layoutRoot = band.tree;
  assert.match(band.lines()[0] ?? "", /^• New to read: Notes/);
  await band.command("", "sidecar");
  const { root, row } = splitParts(band);
  assert.notEqual(root, band.tree);
  assert.equal(row.children[0], band.transcript);
  assert.deepEqual(band.lines(), []);
});

test("R5: the end of the session puts back the tree of Pi; a split that an older instance left gives the tree of Pi below it", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const left = band.tui.layoutRoot;
  assert.equal(piTreeOf(left), band.tree);
  await band.stop("reload");
  assert.equal(band.tui.layoutRoot, band.tree);
});

test("R5: a resume and /tree open the pane when the branch kept it open, and close it when the branch kept it closed", async () => {
  piFiles = DOCS;
  const open = { type: "custom", customType: "sidecar-docs", data: { tabs: [{ path: NOTES_DOC, title: "Notes" }], shown: NOTES_DOC, pane: true } };
  const band = await start({ fullscreen: true, columns: 120, entries: [open] });
  assert.notEqual(band.tui.layoutRoot, band.tree);
  assert.match(splitParts(band).pane.render(60)[0] ?? "", /Notes ✕/);
  band.branch.push({ ...open, data: { tabs: open.data.tabs, shown: NOTES_DOC } });
  await band.emit("session_tree");
  assert.equal(band.tui.layoutRoot, band.tree);
  const closed = await start({ fullscreen: true, columns: 120, entries: [{ ...open, data: { tabs: open.data.tabs, shown: NOTES_DOC } }] });
  assert.equal(closed.tui.layoutRoot, closed.tree);
});

test("R5b: at 120x30 with a dock of 8 rows, the pane has 22 rows with the key line last, and list names only the headings in its rows; the band takes at most a third of the rows", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ fullscreen: true, columns: 120, rows: 30, footer: 4 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const { pane } = splitParts(band);
  const lines = pane.render(60);
  assert.equal(lines.length, 22);
  assert.match(lines[20] ?? "", /^─+$/);
  assert.match(lines[21] ?? "", /PgDn scroll · x close · Esc back/);
  const list = (await band.call("sidecar_tabs", { action: "list" })).text;
  assert.match(list, /On the screen: "Notes"\. /);
  assert.match(list, /Cut at the bottom/);
  // The same document in the full window of 30 rows shows the next heading too: the pane uses its own rows.
  const tasks = await start({ fullscreen: true, columns: 120, rows: 30, files: { "tasks.md": thirty(0) } });
  assert.equal(tasks.lines().length, 15);
  await tasks.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  assert.equal(tasks.lines().length, 10);
  assert.equal(splitParts(tasks).pane.render(60).length, 30 - 8 - 10);
});

test("R6: a press in the pane gives it the keys: Left, PageDown and x act in the pane; Escape or a press in the chat gives the keys back; the band does not count the pane as a dialog", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ fullscreen: true, columns: 120, rows: 22, files: { "tasks.md": thirty(0) } });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const { row, pane } = splitParts(band);
  assert.equal(pane.capturesViewportInput, true);
  // A press with no target gives the keys to the pane, and goes on: Pi selects text there.
  assert.equal(pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 }), undefined);
  assert.equal(band.focused(), pane);
  // The band keeps a third of the rows: a dialog would leave it fewer (22 - 16 = 6).
  assert.equal(band.lines().length, 7);
  pane.handleInput("left");
  assert.match(pane.render(60)[0] ?? "", /Notes ✕/);
  const top = pane.render(60)[1];
  pane.handleInput("pageDown");
  assert.notEqual(pane.render(60)[1], top);
  pane.handleInput("escape");
  assert.equal(band.focused(), band.editor);
  // A press in the chat, left of the pane, gives the keys back and goes on.
  pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
  assert.equal(band.focused(), pane);
  assert.equal(row.handleMouse({ type: "press", button: "left", x: 10, y: 3, width: 120, height: 10 }), undefined);
  assert.equal(band.focused(), band.editor);
  // At the prompt, shift+PageDown scrolls the pane.
  const page = pane.render(60)[1];
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.notEqual(pane.render(60)[1], page);
  // At the prompt, alt+] selects the next tab of the pane.
  assert.deepEqual(band.key("alt+]"), { consume: true });
  assert.match(pane.render(60)[0] ?? "", /Plan ✕/);
  // x on the last document closes the pane, and the keys go back to the prompt.
  await band.call("sidecar_tabs", { action: "close", path: PLAN_DOC });
  pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
  pane.handleInput("x");
  assert.equal(band.tui.layoutRoot, band.tree);
  assert.equal(band.focused(), band.editor);
});

test("R6: in one frame of the pane and the band, a click on a tab of the pane opens it, and a press on \"Show completed\" keeps the document of the pane", async () => {
  piFiles = DOCS;
  const waits = "# Dispatch\n- [x] Q3 Calendar page\n- [ ] Q4 Shop cart\n";
  const band = await start({ fullscreen: true, columns: 120, files: { "0.md": waits } });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const { pane } = splitParts(band);
  const x = (pane.render(60)[0] ?? "").indexOf("Notes");
  assert.deepEqual(pane.handleMouse({ type: "press", button: "left", x, y: 0 }), { handled: true, render: false });
  // The band draws in the same frame, after the press.
  band.lines();
  assert.deepEqual(pane.handleMouse({ type: "click", button: "left", x, y: 0 }), { handled: true, render: true });
  assert.equal(band.kept()?.shown, NOTES_DOC);
  pane.render(60);
  clickBand(band, "Show completed");
  assert.match(band.lines().join("\n"), /Q3 Calendar page/);
  const lines = pane.render(60);
  assert.match(lines[0] ?? "", /Notes ✕/);
  assert.match(lines[1] ?? "", /Notes/);
  assert.deepEqual(clickPane(pane, "Plan"), { handled: true, render: true });
});

test("R6, F1: a frame that hides the pane gives the keys back: PageUp scrolls the chat at once, and typed text goes to the prompt also after the terminal widens again", async () => {
  piFiles = DOCS;
  for (const hide of ["narrow", "mode"]) {
    const band = await start({ fullscreen: true, columns: 120 });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
    const { pane } = splitParts(band);
    pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
    assert.equal(band.focused(), pane);
    if (hide === "narrow") band.tui.terminal.columns = 100;
    else Object.assign(band.tui, { mode: "regular", layoutRoot: undefined });
    band.frame();
    band.type("pageUp");
    assert.deepEqual(band.chatKeys, ["pageUp"], hide);
    if (hide === "narrow") band.tui.terminal.columns = 120;
    else Object.assign(band.tui, { mode: "fullscreen", layoutRoot: band.tree });
    band.frame();
    for (const one of "example") band.type(one);
    assert.equal(band.editor.text, "example", hide);
    assert.equal(band.kept()?.tabs.length, 1, hide);
  }
  // A key that arrives before the frame also goes to the prompt.
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  splitParts(band).pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
  band.tui.terminal.columns = 100;
  band.type("x");
  assert.equal(band.focused(), band.editor);
  assert.equal(band.editor.text, "x");
});

test("F2: with no room for the body of the pane, list gives no tab in view and no headings", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const band = await start({ fullscreen: true, columns: 120, rows: 30 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.frame();
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /\(in view, unread\)[\s\S]*On the screen: "Notes"/);
  band.tui.terminal.rows = 9;
  band.frame();
  assert.equal((await band.call("sidecar_tabs", { action: "list" })).text, [
    "The terminal has no room for a document in the pane now. The pane shows the document again when the terminal is taller or the prompt is shorter. The open tabs, in the order of the row:",
    `1. "Notes", ${NOTES_DOC} (unread)`,
  ].join("\n"));
});

test("F3: the keys go back to the prompt editor when Pi removed the component that had them; a dialog in the place of the prompt gets them back", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const { row, pane } = splitParts(band);
  // The search of the transcript is an overlay: it is not in the dock. Pi closes it while the pane has the keys.
  for (const back of ["escape", "chat"]) {
    band.tui.setFocus({ handleInput() {} });
    pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
    assert.equal(band.focused(), pane);
    if (back === "escape") band.type("escape");
    else row.handleMouse({ type: "press", button: "left", x: 5, y: 5, width: 120 });
    assert.equal(band.focused(), band.editor, back);
  }
  const slot = band.tui.children[4] as { children: object[] };
  const dialog = { handleInput() {} };
  slot.children = [dialog];
  band.tui.setFocus(dialog);
  pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
  band.type("escape");
  assert.equal(band.focused(), dialog);
});

test("F3: the keys go back to a component nested in a dialog in the place of the prompt; when Pi removed the component, the dialog gets them, never nothing", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.frame();
  const { row, pane } = splitParts(band);
  const slot = band.tui.children[4] as { children: object[] };
  // The settings: Pi puts the selector in the place of the prompt and gives the keys to its list.
  const list = { handleInput() {} };
  slot.children = [{ children: [{ render: () => [] }, list], render: () => [] }];
  for (const back of ["escape", "chat"]) {
    band.tui.setFocus(list);
    pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
    if (back === "escape") band.type("escape");
    else row.handleMouse({ type: "press", button: "left", x: 5, y: 5, width: 120 });
    assert.equal(band.focused(), list, back);
  }
  // The search of the transcript over the settings: Pi closes the search while the pane has the keys. The list takes them,
  // not the settings, which take no key.
  for (const back of ["escape", "chat"]) {
    band.tui.setFocus({ handleInput() {} });
    pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
    if (back === "escape") band.type("escape");
    else row.handleMouse({ type: "press", button: "left", x: 5, y: 5, width: 120 });
    assert.equal(band.focused(), list, `search over the settings, ${back}`);
  }
  // A question in the place of the prompt, and the search of the transcript over it: Pi closes the search while the pane
  // has the keys.
  const question = { handleInput() {}, render: () => [] };
  slot.children = [question];
  for (const back of ["escape", "chat"]) {
    band.tui.setFocus({ handleInput() {} });
    pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 });
    if (back === "escape") band.type("escape");
    else row.handleMouse({ type: "press", button: "left", x: 5, y: 5, width: 120 });
    assert.equal(band.focused(), question, back);
  }
});

test("F4: a click on the top line of the pane acts only after a press on the top line: a drag from ✕ and a later click in the body close nothing", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const { pane } = splitParts(band);
  const x = (pane.render(60)[0] ?? "").indexOf("✕");
  assert.deepEqual(pane.handleMouse({ type: "press", button: "left", x, y: 0 }), { handled: true, render: false });
  // A drag: Pi sends no click. Then a press and its click in the body, at the column of ✕.
  pane.handleMouse({ type: "press", button: "left", x, y: 10 });
  pane.handleMouse({ type: "click", button: "left", x, y: 10 });
  assert.equal(band.kept()?.tabs.length, 2);
  // A click on a different row than the press does nothing too.
  pane.handleMouse({ type: "press", button: "left", x, y: 0 });
  pane.handleMouse({ type: "click", button: "left", x, y: 3 });
  assert.equal(band.kept()?.tabs.length, 2);
});

test("F5: open_pane and a resume with \"+\" in view read the list of closed documents", async () => {
  piFiles = DOCS;
  const cwd = "/w/f5";
  const first = await start({ fullscreen: true, columns: 120, cwd });
  await first.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const band = await start({ fullscreen: true, columns: 120, cwd });
  await band.call("sidecar_tabs", { action: "open_pane" });
  await until(() => splitParts(band).pane.render(60).some((line) => line.includes("Notes")));
  const resumed = await start({ fullscreen: true, columns: 120, cwd, entries: [{ type: "custom", customType: "sidecar-docs", data: { tabs: [], shown: "", pane: true, picking: true } }] });
  await until(() => splitParts(resumed).pane.render(60).some((line) => line.includes("Notes")));
});

test("review 2: a resume of an open \"+\" below 110 columns reads the list of closed documents when the pane shows at 120 columns", async () => {
  piFiles = DOCS;
  const cwd = "/w/narrow-plus";
  const first = await start({ fullscreen: true, columns: 120, cwd });
  await first.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  const data = { tabs: [{ path: PLAN_DOC, title: "Plan" }], shown: PLAN_DOC, pane: true, picking: true };
  const band = await start({ fullscreen: true, columns: 100, cwd, entries: [{ type: "custom", customType: "sidecar-docs", data }] });
  band.tui.terminal.columns = 120;
  band.frame();
  await until(() => splitParts(band).pane.render(60).some((line) => line.includes("notes.md")));
});

test("review 2: open_pane on a pane on the screen keeps the visit to \"+\": the search text stays, and Enter opens the same document", async () => {
  piFiles = { ...DOCS, "/d/readme.md": "# Readme\n\nText." };
  const cwd = "/w/keep-visit";
  const first = await start({ fullscreen: true, columns: 120, cwd });
  await first.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await first.call("sidecar_show", { path: "/d/readme.md", title: "Readme" });
  const band = await start({ fullscreen: true, columns: 120, cwd });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  const { pane } = splitParts(band);
  clickPane(pane, "+");
  await until(() => pane.render(60).some((line) => line.includes("readme.md")));
  for (const one of "Not") pane.handleInput(one);
  assert.ok(!pane.render(60).some((line) => line.includes("readme.md")));
  await band.call("sidecar_tabs", { action: "open_pane" });
  assert.ok(!pane.render(60).some((line) => line.includes("readme.md")));
  pane.handleInput("enter");
  await until(() => band.kept()?.tabs.some((one) => (one as { path: string }).path === NOTES_DOC) === true);
});

test("F6: /tree between two branches with an open pane restores \"+\" or the document in view of the new branch", async () => {
  piFiles = DOCS;
  const tabs = [{ path: NOTES_DOC, title: "Notes" }, { path: PLAN_DOC, title: "Plan" }];
  const entry = (data: object) => ({ type: "custom", customType: "sidecar-docs", data: { tabs, pane: true, ...data } });
  const band = await start({ fullscreen: true, columns: 120, entries: [entry({ shown: NOTES_DOC, picking: true })] });
  const { pane } = splitParts(band);
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /The list of the documents \("\+"\) is in view\./);
  band.branch.push(entry({ shown: PLAN_DOC }));
  await band.emit("session_tree");
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /plan\.md \(in view\)/);
  assert.match(pane.render(60).join("\n"), /T1 Build/);
  band.branch.push(entry({ shown: NOTES_DOC, picking: true }));
  await band.emit("session_tree");
  assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /\("\+"\) is in view/);
});

test("F7: a /reload below 110 columns keeps the pane open: at 120 columns the pane is back", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  band.tui.terminal.columns = 100;
  band.frame();
  await band.stop("reload");
  const reloaded = await start({ fullscreen: true, columns: 100, entries: band.branch });
  assert.match(reloaded.lines()[0] ?? "", /^• New to read: Plan and 1 more/);
  reloaded.tui.terminal.columns = 120;
  assert.deepEqual(reloaded.lines(), []);
  assert.match(splitParts(reloaded).pane.render(60)[0] ?? "", /Plan ✕/);
  assert.equal((reloaded.kept() as { pane?: boolean }).pane, true);
});


test("F10: the close of a different tab keeps the view of the tab in view, in the pane and in the full window", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  for (const columns of [120, 100]) {
    const band = await start({ fullscreen: true, columns, rows: 24 });
    await band.call("sidecar_tabs", { action: "open_pane" });
    await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", heading: "Checks" });
    const draw = () => (columns === 120 ? band.frame() : band.window.lines());
    draw();
    assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /On the screen: "Checks"/);
    await band.call("sidecar_tabs", { action: "close", path: PLAN_DOC });
    draw();
    assert.match((await band.call("sidecar_tabs", { action: "list" })).text, /On the screen: "Checks"/);
  }
});

test("R7: a tree of Pi of a different shape gives the notice and the full window", async () => {
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120 });
  const other = new stub.VStack([band.transcript]);
  band.tui.layoutRoot = other;
  assert.equal(piTreeOf(other), undefined);
  assert.equal(piTreeOf(new stub.VStack([new stub.VStack([]), band.tree.children[1]])), undefined);
  await band.command("", "sidecar");
  assert.ok(band.notes.includes("Sidecar: the screen of Pi has a layout that the pane does not know. The full window shows the documents."));
  assert.equal(band.window.isOpen(), true);
  assert.equal(band.tui.layoutRoot, other);
});

test("R1, R7: with the installed Pi, the tree of Pi has the shape of the split, the screen keeps it in layoutRoot, and the split draws the chat in columns 1-59 and the pane in 61-120", { skip: installed ? false : "no installed Pi" }, async () => {
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: pathToFileURL(installed as string).href };
      // The extension reads the files of the test.
      if ((specifier === "node:fs" || specifier === "node:fs/promises") && context.parentURL?.includes("/pi/sidecar/")) {
        return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(FS(specifier, specifier === "node:fs"))}` };
      }
      const source = modules.get(specifier);
      if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
      return next(specifier, context);
    },
  });
  const { default: withPi, piTreeOf: treeOf } = await import("../pi/sidecar/index.ts?installed-split");
  real.deregister();
  const tuiPackage = await import(pathToFileURL(installed as string).href);
  const interactive = join(packages, "pi-coding-agent", "dist", "modes", "interactive");
  const { createChatViewport } = await import(pathToFileURL(join(interactive, "chat-viewport.js")).href);
  const { renderLayoutFrame } = await import(pathToFileURL(join(packages, "pi-tui", "dist", "layout.js")).href);
  // The tree that Pi sets in fullscreen mode, and the field of the screen that keeps it.
  const part = () => ({ render: () => [], invalidate() {} });
  const piTree = createChatViewport({ document: part(), pendingMessages: part(), status: part(), widgetsAbove: part(), editor: part(), widgetsBelow: part(), footer: part() }).root;
  assert.equal(treeOf(piTree), piTree);
  const screen = new tuiPackage.TuiAltScreen({ columns: 120, rows: 30, write() {} }, false, AGENT);
  screen.setLayoutRoot(piTree);
  assert.equal((screen as { layoutRoot?: unknown }).layoutRoot, piTree);
  // The split, drawn by the layout of the installed Pi at 120x30 with a dock of 8 rows.
  piFiles = DOCS;
  const band = await start({ fullscreen: true, columns: 120, rows: 30, footer: 4, extension: withPi, classes: tuiPackage });
  assert.deepEqual(await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" }), { isError: false, text: 'The display area shows "Notes".' });
  const codes = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
  const lines = (renderLayoutFrame(band.tui.layoutRoot, 120, 30, () => {}).lines as string[]).map((line) => line.replace(codes, "").padEnd(120));
  assert.equal(lines[0]?.slice(0, 59).trimEnd(), "chat");
  assert.equal(lines[0]?.[59], " ");
  assert.match(lines[0]?.slice(60) ?? "", /^ \+ │•Notes ✕ +$/);
  assert.match(lines[20]?.slice(60) ?? "", /^─+$/);
  assert.match(lines[21]?.slice(60) ?? "", /Esc back/);
  // The dock keeps the full width below the row of the chat and the pane.
  assert.match(lines[23] ?? "", /^─{120}$/);
  assert.match(lines[29] ?? "", /^footer/);
});

// The plan Q6: the rows of its scenes, and their lines in the plan table, between the borders of a frame of 2 columns more
// and in the order of the states.
const Q4 = [
  "# Q4",
  "- [~] T1 The new rules in interrogate and dispatch :: q4-builder-plan (claude-opus-5-6, Claude Code)",
  "  - [ ] Review :: q4-reviewer (gpt-6.3-astra, Codex)",
  "- [x] T2 The new pull request body and its script :: q4-builder-pr (claude-opus-5-6, Claude Code)",
  "- [ ] T3 Trials of the new rules on real cases :: q4-trial (deepseek-v4-pro, Pi)",
].join("\n");
const Q4_FRAMES: Record<number, string[]> = {
  60: [
    "│ ● T1 The new rules in int…  q4-builder-pl…  claude-opus… │",
    "│   □ Review                  q4-reviewer     gpt-6.3-ast… │",
    "│ □ T3 Trials of the new ru…  q4-trial        deepseek-v4… │",
    "│ ✓ T2 The new pull request…  q4-builder-pr   claude-opus… │",
  ],
  80: [
    "│ ● T1 The new rules in interr…  in-progress  q4-builder-plan  claude-opus-5-6 │",
    "│   □ Review                     to-do        q4-reviewer      gpt-6.3-astra   │",
    "│ □ T3 Trials of the new rules…  to-do        q4-trial         deepseek-v4-pro │",
    "│ ✓ T2 The new pull request bo…  done         q4-builder-pr    claude-opus-5-6 │",
  ],
  88: [
    "│ ● T1 The new rules in i…  in-progress  q4-builder-plan  claude-opus-5-6  Claude Code │",
    "│   □ Review                to-do        q4-reviewer      gpt-6.3-astra    Codex       │",
    "│ □ T3 Trials of the new …  to-do        q4-trial         deepseek-v4-pro  Pi          │",
    "│ ✓ T2 The new pull reque…  done         q4-builder-pr    claude-opus-5-6  Claude Code │",
  ],
  100: [
    "│ ● T1 The new rules in interrogate a…  in-progress  q4-builder-plan  claude-opus-5-6  Claude Code │",
    "│   □ Review                            to-do        q4-reviewer      gpt-6.3-astra    Codex       │",
    "│ □ T3 Trials of the new rules on rea…  to-do        q4-trial         deepseek-v4-pro  Pi          │",
    "│ ✓ T2 The new pull request body and …  done         q4-builder-pr    claude-opus-5-6  Claude Code │",
  ],
};
const Q4_PLAN = Q4.replace("# Q4", "## Tasks");

test("Q6 R3, R4: the plan table draws the rows of Q4 at 60, 80, 88 and 100 columns as Claude Code does; the header is whole; the band draws each open row in one line with its agent", async () => {
  piFiles = { "/d/q4.md": Q4_PLAN, "/d/pi.md": "## Tasks\n- [ ] One :: a (gpt, Pi)\n- [ ] Two :: b (opus, Pi)\n" };
  for (const columns of [60, 80, 88, 100]) {
    // A document has 1 empty column on each side: the table has the width of the rows of a frame of 2 columns more. The
    // table keeps the sequence of the plan: T2 is before T3.
    const table = await windowed({ columns: columns - 2 });
    await table.call("sidecar_show", { path: "/d/q4.md", title: "Plan: Q4" });
    const lines = table.lines();
    const at = lines.findIndex((line) => line.includes("Agent"));
    assert.match(lines[at]!, columns === 60 ? /^ {3}Task +Agent +Model *$/ : columns === 80 ? /^ {3}Task +Status +Agent +Model *$/ : /^ {3}Task +Status +Agent +Model +Harness *$/);
    assert.deepEqual([1, 2, 4, 3].map((row) => lines[at + row]!.trimEnd()), Q4_FRAMES[columns]!.map((line) => line.slice(1, -2).trimEnd()), `${columns} table`);
  }
  const short = await windowed({ columns: 82 });
  await short.call("sidecar_show", { path: "/d/pi.md", title: "Plan: Pi" });
  assert.ok(short.lines().some((line) => line.trimEnd().endsWith("  Status       Agent  Model  Harness")));
  const band = await start({ files: { "q4.md": Q4 }, columns: 60 });
  assert.deepEqual(band.lines(), [
    frameTop("Q4", 60),
    agentOf("● T1 The new rules in i…", "q4-builder-plan", 60),
    agentOf("  □ Review", "q4-reviewer", 60, 15),
    agentOf("□ T3 Trials of the new …", "q4-trial", 60, 15),
    bottomOf(60),
  ]);
});

test("Q6 R5, R6, R7: the style of each cell of a row in progress, a done row and an open row in the plan table, and the marks of the band", async () => {
  const text = "# S\n- [~] Doing :: agent (opus-5-5, Pi)\n- [x] Did :: agent (jev-1.16, Pi)\n- [x] Did too :: agent (deepseek-v4, Pi)\n- [ ] Open :: agent (openai-codex/gpt-6.3-astra, Codex)\n- [ ] Open too :: agent (jev-1.16, Pi)\n- [~] Doing too :: agent (kimi, claude code)\n";
  piFiles = { "/d/s.md": text.replace("# S", "## Tasks") };
  const expected = [
    ["<#ca80ff><b>●</></>", "<b>Doing</>", "<#ca80ff><b>in-progress</></>", "agent", "<#d97757>opus-5-5</>", "Pi"],
    ["<success>✓</>", "<s>Did</>", "<success>done</>", "<dim>agent</>", "<dim>jev-1.16</>", "<dim>Pi</>"],
    ["<success>✓</>", "<s>Did too</>", "<success>done</>", "<dim>agent</>", "<#5c9dff>deepseek-v4</>", "<dim>Pi</>"],
    ["<dim>□</>", "<dim>Open</>", "<dim>to-do</>", "<dim>agent</>", "<#7ad67a>openai-codex/gpt-6.3-astra</>", "<#7ad67a>Codex</>"],
    ["<dim>□</>", "<dim>Open too</>", "<dim>to-do</>", "<dim>agent</>", "<dim>jev-1.16</>", "<dim>Pi</>"],
    ["<#ca80ff><b>●</></>", "<b>Doing too</>", "<#ca80ff><b>in-progress</></>", "agent", "<#3d97ff>kimi</>", "<#d97757>claude code</>"],
  ];
  // The mark and the task have 1 cell between them, the columns 2 or more.
  const cellsIn = (line: string) => line.trim().split(/ {2,}/).flatMap((cell, at) => (at === 0 ? [cell.slice(0, cell.indexOf(" ")), cell.slice(cell.indexOf(" ") + 1)] : [cell]));
  // The band keeps the sequence of the list. A row in progress has a purple mark and status, and an open row is dim except its model.
  const band = await start({ files: { "s.md": text }, columns: 120, theme: marked });
  const drawn = band.lines().slice(1, -1);
  assert.deepEqual(drawn.map((line) => line.replaceAll(/<[^>]*>|│/g, "").trim().split(/ {2,}/)), [
    ["● Doing", "in-progress", "agent", "opus-5-5"], ["□ Open", "to-do", "agent", "openai-codex/gpt-6.3-astra"], ["□ Open too", "to-do", "agent", "jev-1.16"], ["● Doing too", "in-progress", "agent", "kimi"],
  ]);
  for (const line of [drawn[0]!, drawn[3]!]) assert.match(line, /<#ca80ff>●<\/> Doing.*<#ca80ff>in-progress<\/> +agent +<#(d97757|3d97ff)>/);
  for (const line of drawn.slice(1, 3)) assert.match(line, /<dim>□<\/> <dim>Open.*<dim>to-do<\/> +<dim>agent<\/> +<(#7ad67a|dim)>/);
  const plan = await windowed({ columns: 108, theme: marked });
  await plan.call("sidecar_show", { path: "/d/s.md", title: "Plan: S" });
  const lines = plan.lines();
  const at = lines.findIndex((line) => line.includes("Agent"));
  assert.deepEqual(lines[at]!.trim().split(/ {2,}/), ["Task", "Status", "Agent", "Model", "Harness"].map((word) => `<dim>${word}</>`));
  assert.deepEqual(lines.slice(at + 1, at + 7).map(cellsIn), expected);
});

test("a task that needs the person has its mark, its name and its status in the color of the state in the plan table", async () => {
  piFiles = { "/d/n.md": "## Tasks\n- [!] Ask :: agent (jev-1.16, Pi)\n" };
  const plan = await windowed({ columns: 108, theme: marked });
  await plan.call("sidecar_show", { path: "/d/n.md", title: "Plan: N" });
  const line = plan.lines().find((one) => one.includes("Ask"))!;
  for (const text of ["▲", "Ask", "needs-you"]) assert.ok(line.includes(`<warning><b>${text}</></>`), line);
  assert.ok(line.includes("<dim>agent</>"), line);
});

test("Q6 R7: with the installed Pi, the model colors draw in a terminal with truecolor and with 256 colors, in the full window and in the pane beside the chat", { skip: installed ? false : "no installed Pi" }, async () => {
  const url = (name: string) => pathToFileURL(join(packages, name, "dist", "index.js")).href;
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: url("pi-tui") };
      if (specifier === "@earendil-works/pi-coding-agent") return { shortCircuit: true, url: url("pi-coding-agent") };
      return next(specifier, context);
    },
  });
  const { default: withPi } = await import("../pi/sidecar/index.ts?installed-colors");
  const interactive = join(packages, "pi-coding-agent", "dist", "modes", "interactive", "theme");
  const { loadThemeFromPath } = await import(pathToFileURL(join(interactive, "theme.js")).href);
  const { initTheme } = await import(url("pi-coding-agent"));
  const tuiPackage = await import(url("pi-tui"));
  const { visibleWidth } = tuiPackage;
  const { renderLayoutFrame } = await import(pathToFileURL(join(packages, "pi-tui", "dist", "layout.js")).href);
  real.deregister();
  initTheme("dark");
  // The colors of the plan, as codes: the red, green and blue of each hex color, and its nearest of the 256 colors.
  const codes = {
    truecolor: { "claude-opus-5-6": "38;2;217;119;87", "gpt-6.3-astra": "38;2;122;214;122", "deepseek-v4-pro": "38;2;92;157;255" },
    "256color": { "claude-opus-5-6": "38;5;173", "gpt-6.3-astra": "38;5;114", "deepseek-v4-pro": "38;5;75" },
  };
  // The 4 groups of gemini-4-argon: #4c95ff, #898ae8, #bd7fbc and #e8747d.
  const gemini = { truecolor: ["38;2;76;149;255", "38;2;137;138;232", "38;2;189;127;188", "38;2;232;116;125"], "256color": ["38;5;69", "38;5;104", "38;5;139", "38;5;174"] };
  for (const [mode, colors] of Object.entries(codes)) {
    const theme = loadThemeFromPath(join(interactive, "dark.json"), mode);
    const plan = await windowed({ columns: 100, theme, extension: withPi });
    // The installed Pi reads the disk.
    const path = join(AGENT, "q4.md");
    writeFileSync(path, Q4_PLAN);
    assert.equal((await plan.call("sidecar_show", { path, title: "Plan: Q4" })).isError, false);
    const lines = plan.lines();
    for (const [model, code] of Object.entries(colors)) {
      const found = lines.filter((line) => line.includes(model));
      assert.equal(found.length, model === "claude-opus-5-6" ? 2 : 1, `${mode} ${model}`);
      for (const line of found) assert.ok(line.includes(`\x1b[${code}m${model}\x1b[`), `${mode}: ${JSON.stringify(line)}`);
    }
    for (const line of lines) assert.ok(visibleWidth(line) <= 100, mode);
    // The groups of a gradient, also in a cut name.
    for (const [columns, groups] of [[100, ["gemi", "ni-", "4-ar", "gon"]], [38, ["gemi", "ni-", "4-a…"]]] as const) {
      const file = join(AGENT, "gradient.md");
      writeFileSync(file, "## Tasks\n- [ ] One :: agent (gemini-4-argon, Pi)\n");
      const gradient = await windowed({ columns, theme, extension: withPi });
      await gradient.call("sidecar_show", { path: file, title: "Plan: G" });
      const line = gradient.lines().find((one) => one.includes("One"))!;
      for (const [index, group] of groups.entries()) assert.ok(line.includes(`\x1b[${gemini[mode as keyof typeof gemini][index]}m${group}\x1b[`), `${mode} ${columns} ${group}: ${JSON.stringify(line)}`);
      assert.ok(visibleWidth(line) <= columns);
    }
    // The block of the icon of a row that needs the person: a dark text on the yellow of the theme.
    const flash = await start({ files: { "a.md": "# A\n- [!] Ask\n" }, columns: 60, theme, extension: withPi, isMoving: true });
    flash.moves.now = 0;
    const yellow = tuiPackage.backgroundAnsi(theme.colors.warning, mode);
    const dark = tuiPackage.foregroundAnsi(tuiPackage.parseColor("#1a1a1a"), mode);
    const icon = flash.lines()[1]!.split("▲")[0]!;
    for (const code of [yellow, dark]) assert.ok(icon.includes(code), `${mode}: ${JSON.stringify(icon)}`);
    assert.equal(visibleWidth(flash.lines()[1]!), 60);
    // The pane beside the chat, drawn by the layout of the installed Pi.
    const split = await start({ fullscreen: true, columns: 200, theme, extension: withPi, classes: tuiPackage });
    const paneFile = join(AGENT, "pane.md");
    writeFileSync(paneFile, "## Tasks\n- [~] Work :: agent (gemini-4-argon, Codex)\n");
    assert.equal((await split.call("sidecar_show", { path: paneFile, title: "Plan: Pane" })).isError, false);
    const row = (renderLayoutFrame(split.tui.layoutRoot, 200, 30, () => {}).lines as string[]).find((line) => line.includes("Work")) ?? "";
    const groups = ["gemi", "ni-", "4-ar", "gon"].map((group, index) => `\x1b[${gemini[mode as keyof typeof gemini][index]}m${group}\x1b[`);
    for (const run of [...groups, `\x1b[${colors["gpt-6.3-astra"]}mCodex\x1b[`]) assert.ok(row.includes(run), `${mode} pane ${JSON.stringify(run)}: ${JSON.stringify(row)}`);
  }
});

test("Q6 R3, R4: a narrow plan table cuts neither Agent nor Model when half of the view holds them; a list with no agent keeps no gap for one", async () => {
  const agents = "## Tasks\n- [~] Build :: builder (opus-5-5, Pi)\n  - [ ] Review :: reviewer (gpt-6, Codex)\n";
  const models = "- [~] Build :: (claude-opus-5-6)\n- [ ] Check :: (claude-opus-5-5)\n";
  piFiles = { "/d/agents.md": agents, "/d/models.md": `## Tasks\n${models}` };
  const tableOf = async (columns: number, path: string) => {
    const band = await windowed({ columns });
    await band.call("sidecar_show", { path, title: "Plan: Narrow" });
    const lines = band.lines().map((line) => line.trimEnd());
    const at = lines.findIndex((line) => line.startsWith("   Task"));
    return lines.slice(at, at + 3);
  };
  // A document has 1 empty column on each side: 26 columns give a table of 24.
  assert.deepEqual(await tableOf(26, "/d/agents.md"), ["   Task      Agent  Model", " ● Build     buil…  opus…", "   □ Review  revi…  gpt-6"]);
  assert.deepEqual(await tableOf(34, "/d/models.md"), ["   Task           Model", " ● Build          claude-opus-5-6", " □ Check          claude-opus-5-5"]);
});

test("Q6 R3: in a plan table of 14 columns, the indent of a nested row stays in the task column: each column starts at the same column in each row", async () => {
  const rows = "- [~] Parent :: builder (opus-5-5, Pi)\n  - [ ] Review :: reviewer (gpt-6, Codex)\n    - [ ] Fix :: builder (opus-5-5, Pi)\n";
  const lines = ["● Pa…  bu…  o…", "  □ …  re…  g…", "   □   bu…  o…"];
  // A document has 1 empty column on each side: 16 columns give a table of 14.
  piFiles = { "/d/nested.md": `## Tasks\n${rows}` };
  const table = await windowed({ columns: 16 });
  await table.call("sidecar_show", { path: "/d/nested.md", title: "Plan: Nested" });
  const drawn = table.lines().map((line) => line.trimEnd());
  const at = drawn.indexOf(` ${lines[0]}`);
  assert.deepEqual(drawn.slice(at, at + 3), lines.map((line) => ` ${line}`));
});

// The band as a table: one line for each row at each size. The example list with its frames is in the shared cases of the
// mod, so the two harnesses give the same lines.

// The example list with its plans on disk in the folder `name`. One plan that the list names has no file.
function exampleFiles(name: string) {
  const folder = join(AGENT, name);
  mkdirSync(folder, { recursive: true });
  for (const [file, text] of Object.entries(BAND_EXAMPLE.plans)) writeFileSync(join(folder, file), text);
  return { "0-requests.md": BAND_EXAMPLE.list.replaceAll(/\/plans\/(\S+)/g, (_all, file: string) => join(folder, file)) };
}
const frameAt = (columns: number, isCompletedShown: boolean) =>
  BAND_EXAMPLE.frames.find((one) => one.columns === columns && one.isCompletedShown === isCompletedShown)!.lines;

for (const { columns, isCompletedShown, lines } of BAND_EXAMPLE.frames) {
  test(`Scene 1: the whole frame of the example list at ${columns} columns${isCompletedShown ? ", with the finished rows" : ""}`, async () => {
    const band = await start({ files: exampleFiles("scene"), fullscreen: true, rows: 60, columns });
    if (isCompletedShown) assert.deepEqual(band.press("▸ Show completed"), { handled: true, render: true });
    assert.deepEqual(band.lines(), lines);
    await settled();
  });
}

test("the wheel scrolls the tasks of the requests, the lines of the hidden rows count the rows that need the person, and the band keeps the rows during a question", async () => {
  const rows = frameAt(107, false).slice(1, -1);
  const more = (arrow: string, hidden: string[]) => {
    const needs = hidden.filter((line) => line.includes("needs-you")).length;
    return sideOf(`${arrow} ${hidden.length} more${needs > 0 ? `, ${needs} needs-you` : ""}`, 107);
  };
  assert.ok(rows.slice(4).some((line) => line.includes("needs-you")));
  // 14 rows: a body of 5 lines.
  const band = await start({ files: exampleFiles("scroll"), fullscreen: true, rows: 14, columns: 107 });
  assert.deepEqual(band.lines().slice(1, -1), [...rows.slice(0, 4), more("↓", rows.slice(4))]);
  band.wheel(1);
  assert.deepEqual(band.lines().slice(1, -1), [more("↑", rows.slice(0, 1)), ...rows.slice(1, 4), more("↓", rows.slice(4))]);
  band.wheel(100);
  assert.deepEqual(band.lines().slice(1, -1), [more("↑", rows.slice(0, -4)), ...rows.slice(-4)]);
  const asked = await start({ files: exampleFiles("scroll"), fullscreen: true, rows: 60, columns: 107 });
  asked.dialog();
  assert.deepEqual(asked.lines().slice(1, -1), rows);
});

test("one line: from 30 to 200 columns, with names of 5 to 80 characters, each row has one line and each line has the width of the terminal", async () => {
  const marks = ["~", "!", " ", "-"];
  const rows = Array.from({ length: 16 }, (_, at) => `${"  ".repeat(at % 3)}- [${marks[at % 4]}] ${"n".repeat(5 * at + 5)} :: importer-reviewer (claude-opus-5-6)`);
  const band = await start({ files: { "a.md": ["# Names", ...rows].join("\n") }, fullscreen: true, rows: 60 });
  for (let columns = 30; columns <= 200; columns++) {
    const lines = band.redraw(columns);
    assert.equal(lines.length, 18, `${columns}`);
    for (const line of lines) assert.equal(cells(line), columns, line);
    assert.ok(lines[0]!.endsWith(columns < 34 ? " ▸ ─╮" : " ▸ Show completed ─╮"), lines[0]);
  }
});

test("first line: with a list name of 40 characters, from 30 to 200 columns, the control shows at the full width, and a click on it works on the two sides of 34 columns", async () => {
  const files = { "a.md": `# ${"N".repeat(40)}\n- [x] One\n- [ ] Two\n` };
  const endOf = (columns: number) => (columns < 34 ? " ▸ ─╮" : " ▸ Show completed ─╮");
  const swept = await start({ files, fullscreen: true });
  for (let columns = 30; columns <= 200; columns++) {
    const line = swept.redraw(columns)[0]!;
    assert.equal(cells(line), columns, line);
    assert.ok(line.startsWith("╭─ N") && line.endsWith(endOf(columns)), line);
  }
  for (const columns of [33, 34]) {
    const band = await start({ files, fullscreen: true, columns });
    assert.equal(band.lines().length, 3);
    assert.deepEqual(band.press(columns < 34 ? "▸" : "Show completed"), { handled: true, render: true });
    assert.equal(band.lines().length, 4);
    assert.match(band.lines()[1]!, /✓ One/);
    await settled();
  }
});

test("narrow sequence: the model goes first, then the status, then the agent, and none comes back at a smaller width", async () => {
  const band = await start({ files: { "a.md": "- [~] Import limits :: importer-reviewer (gpt-6.2-sol)\n" } });
  const shown: [number, string][] = [];
  for (let columns = 200; columns >= 30; columns--) {
    const now = ["importer-reviewer", "in-progress", "gpt-6.2-sol"].filter((text) => band.redraw(columns)[1]!.includes(text)).join(" ");
    if (now !== shown.at(-1)?.[1]) shown.push([columns, now]);
  }
  assert.deepEqual(shown, [[200, "importer-reviewer in-progress gpt-6.2-sol"], [74, "importer-reviewer in-progress"], [61, "importer-reviewer"], [48, ""]]);
});

test("the rows keep the order of the file: a changed mark shows at the next read and moves no row, and only a request in progress or one that needs the person has its tasks", async () => {
  const plan = join(AGENT, "order-plan.md");
  writeFileSync(plan, "## Tasks\n- [-] T1\n- [ ] T2\n- [x] T3\n- [~] T4\n");
  const list = (one: string, two: string) => `# A\n- [${one}] One\n    plan: ${plan}\n- [${two}] Two\n    plan: ${plan}\n- [~] Three\n`;
  const band = await start({ files: { "a.md": list(" ", "~") }, columns: 60 });
  const rows = (...lines: string[]) => lines.map((line) => taskOf(line, 60));
  const tasks = ["  – T1", "  □ T2", "  ● T4"];
  assert.deepEqual(band.lines().slice(1, -1), rows("□ One", "● Two", ...tasks, "● Three"));
  band.write("a.md", list("!", "-"));
  await band.tick();
  assert.deepEqual(band.lines().slice(1, -1), rows("▲ One", ...tasks, "– Two", "● Three"));
});

test("a done row shows while a deeper row below it is open", async () => {
  const band = await start({ files: { "a.md": "# A\n- [x] A\n  - [x] A1\n    - [ ] A2\n  - [x] A3\n- [x] B\n- [ ] C\n" }, columns: 60 });
  assert.deepEqual(band.lines().slice(1, -1), ["✓ A", "  ✓ A1", "    □ A2", "□ C"].map((line) => taskOf(line, 60)));
});

test("highlight: the mark, the name and the status of a row that needs the person are yellow and bold at each width, and no other row has it", async () => {
  const band = await start({ files: { "a.md": "# A\n- [~] Doing :: a-one\n- [!] Ask :: a-two\n- [ ] Open\n- [-] Hold\n" }, theme: marked });
  const yellow = (text: string) => `<warning><b>${text}</></>`;
  for (const columns of [200, 60, 30]) {
    const [doing, needs, ...others] = band.redraw(columns).slice(1, -1) as [string, string, ...string[]];
    for (const text of ["▲", "Ask", ...(columns === 30 ? [] : ["needs-you"])]) assert.ok(needs.includes(yellow(text)), needs);
    for (const line of [doing, ...others]) assert.doesNotMatch(line, /<warning>|<b>/);
  }
});

const FINISHED = "# A\n- [x] One\n- [ ] Two\n";

test("Show completed: a press shows the finished rows of each list and a second press hides them; a new session and a different project start with the last choice", async () => {
  const files = { "a.md": FINISHED, "b.md": "# B\n- [ ] Three\n- [x] Four\n", "c.md": "# C\n- [x] Five\n" };
  const band = await start({ files, fullscreen: true, columns: 60 });
  const names = (one: typeof band) => one.lines().slice(1, -1).map((line) => line.slice(2).split("  ")[0]!.replace(/ ─.*$/, "").trim());
  const [closed, open] = [["□ Two", "B", "□ Three"], ["✓ One", "□ Two", "B", "□ Three", "✓ Four"]];
  assert.deepEqual(names(band), closed);
  band.press("▸ Show completed");
  // A list in which each row is done does not show.
  assert.deepEqual(names(band), open);
  assert.ok(band.lines()[0]!.endsWith(" ▾ Hide completed ─╮"));
  await settled();
  assert.deepEqual(names(await start({ files, fullscreen: true, columns: 60, cwd: "/home/u/other", keepsChoice: true })), open);
  band.press("▾ Hide completed");
  assert.deepEqual(names(band), closed);
  await settled();
  assert.deepEqual(names(await start({ files, fullscreen: true, columns: 60, keepsChoice: true })), closed);
});

test("Show completed: the end of a session waits for the write of the choice, so the next session starts with it", async () => {
  const files = { "a.md": FINISHED };
  const band = await start({ files, fullscreen: true, columns: 60 });
  band.press("▸ Show completed");
  await band.stop("reload");
  const next = await start({ files, fullscreen: true, columns: 60, keepsChoice: true });
  assert.match(next.lines()[1]!, /✓ One +done/);
});

test("Show completed: with a file of the choice that cannot be read, the band shows with the finished rows hidden; a press works, and a notice says that the choice is not kept", async () => {
  // A folder in the place of the file: no read and no write works, on each system.
  rmSync(COMPLETED, { force: true });
  mkdirSync(COMPLETED, { recursive: true });
  const band = await start({ files: { "a.md": FINISHED }, fullscreen: true, columns: 60, keepsChoice: true });
  assert.equal(band.lines().length, 3);
  band.press("▸ Show completed");
  assert.equal(band.lines().length, 4);
  await settled();
  assert.match(band.notes.at(-1) ?? "", /choice/);
});

test("Show completed: regular mode has no control, and the band follows the last choice from fullscreen mode", async () => {
  const files = { "a.md": FINISHED };
  const band = await start({ files, fullscreen: true, columns: 60 });
  band.press("▸ Show completed");
  await settled();
  const regular = await start({ files, columns: 60, keepsChoice: true });
  assert.equal(regular.lines()[0], frameTop("A", 60));
  assert.match(regular.lines()[1]!, /✓ One +done/);
});

test("arrow: a row has the arrow while a press opens its plan, in each state; a file that comes or goes shows at the next read", async () => {
  const plan = join(AGENT, "arrow-plan.md");
  const text = ["~", "!", " ", "-"].map((mark) => `- [${mark}] Row ${mark}\n    plan: ${plan}\n`).join("");
  rmSync(plan, { force: true });
  const band = await start({ files: { "a.md": `# A\n${text}- [ ] No plan\n` }, fullscreen: true, columns: 60 });
  const arrows = () => band.lines().slice(1, -1).map((line) => line.endsWith(" › │"));
  assert.deepEqual(arrows(), Array(5).fill(false));
  writeFileSync(plan, "# Plan\n");
  await band.tick();
  assert.deepEqual(arrows(), [true, true, true, true, false]);
  rmSync(plan);
  await band.tick();
  assert.deepEqual(arrows(), Array(5).fill(false));
});

test("a click on a done row that shows opens its plan", async () => {
  const plan = join(AGENT, "done-plan.md");
  writeFileSync(plan, "# Plan\n");
  const band = await start({ files: { "a.md": `# A\n- [x] Built\n    plan: ${plan}\n- [ ] Open\n` }, fullscreen: true, columns: 120 });
  band.press("▸ Show completed");
  assert.match(band.lines()[1]!, /✓ Built.* › │$/);
  clickBand(band, "Built");
  await settled();
  assert.equal(band.kept()?.shown, plan);
});

test("four requests with the same mark and the same wait have four rows, and a click on each opens its own plan", async () => {
  const names = ["One", "Two", "Three", "Four"];
  const planOf = (name: string) => join(AGENT, `wait-${name}.md`);
  for (const name of names) writeFileSync(planOf(name), "# Plan\n");
  const rows = names.map((name) => `- [ ] ${name}\n    now: Waits\n    plan: ${planOf(name)}\n`).join("");
  const band = await start({ files: { "a.md": `# A\n${rows}` }, fullscreen: true, columns: 120 });
  assert.deepEqual(band.lines().slice(1, -1), names.map((name) => taskOf(`□ ${name}`, 120, "›")));
  for (const name of names) {
    clickBand(band, `□ ${name}`);
    await settled();
    assert.equal(band.kept()?.shown, planOf(name));
  }
});

test("a task with two agents has one line for each agent while the agent column shows, else one line", async () => {
  const band = await start({ files: { "a.md": "# A\n- [~] Doing :: importer-reviewer, importer-b (jev-1.16, Pi)\n" }, columns: 49 });
  assert.deepEqual([49, 48].map((columns) => band.redraw(columns).slice(1, -1)), [
    [columnsAt("● Doing", 49, ["importer-reviewer"]), columnsAt("", 49, ["importer-b       "])],
    [columnsAt("● Doing", 48, [])],
  ]);
});

test("a question with a band of 2 body lines: a hidden row that needs the person gives one row and the line for the hidden rows", async () => {
  const drawn = async (third: string) => {
    const band = await start({ files: { "a.md": `# A\n- [~] A\n- [ ] B\n- [${third}] C\n` }, columns: 60, rows: 20 });
    band.dialog();
    return band.lines().slice(1, -1);
  };
  assert.deepEqual(await drawn("!"), [taskOf("● A", 60), sideOf("↓ 2 more, 1 needs-you", 60)]);
  assert.deepEqual(await drawn(" "), [taskOf("● A", 60), taskOf("□ B", 60)]);
});

test("a name that is cut keeps an emoji whole, in a row and in the line with the name of a list", async () => {
  const emojis = ["👩🏽‍💻", "🏳️‍🌈"];
  const files = { "a.md": `# A\n- [!] Review the change to ${emojis[0]} icons\n`, "b.md": `# The flag of the team ${emojis[1]} and more\n- [ ] Row\n` };
  const band = await start({ files, columns: 60 });
  const whole = new Set<string>();
  for (let columns = 28; columns <= 48; columns++) {
    const text = band.redraw(columns).join("\n");
    for (const emoji of emojis) if (text.includes(emoji)) whole.add(emoji);
    assert.doesNotMatch(emojis.reduce((left, emoji) => left.replaceAll(emoji, ""), text), /[👩🏽💻🏳🌈\u200D\uFE0F]/u, `${columns}`);
  }
  assert.equal(whole.size, 2);
});

test("a press on a row of a list that names one plan opens that plan", async () => {
  const plan = join(AGENT, "one-plan.md");
  writeFileSync(plan, "# Plan\n\n## Tasks\n- [ ] T1 Build\n- [ ] T2 Test\n");
  const band = await start({ files: { "a.md": `# Whole\nplan: ${plan}\n` }, fullscreen: true, columns: 120 });
  assert.match(band.lines()[2]!, /T2 Test.* › │$/);
  clickBand(band, "T2 Test");
  await settled();
  assert.deepEqual(band.kept()?.tabs, [{ path: plan, title: "Plan: Whole" }]);
});

test("a line now: and a shared wait change nothing, and the band starts no process", async () => {
  const waits = "# D\n- [ ] Q3 Calendar page :: one\n    now: wait for Q2\n- [ ] Q4 Shop cart :: two\n    now: wait for Q2\n";
  const band = await start({ files: { "0.md": waits }, columns: 60 });
  for (let at = 0; at < 6; at++) await band.tick();
  assert.deepEqual(band.lines(), [frameTop("D", 60), agentOf("□ Q3 Calendar page", "one", 60), agentOf("□ Q4 Shop cart", "two", 60), bottomOf(60)]);
  assert.equal(processes, 0);
});

// A task with three agents.
const Q4_TASKS = "# Plan: Q4\n## Tasks\n- [~] T3 Three trials of the new rules on real cases :: q4-trial-plan, q4-trial-pr, q4-trial-ci (claude-opus-5-6, Claude Code)\n";

test("Q7 R8: the plan table has one line for each agent, with the full names; in a done row, the agent and the harness are dim in each line", async () => {
  piFiles = { "/d/q4.md": Q4_TASKS, "/d/done.md": "## Tasks\n- [x] Did :: a-one, a-two (jev-1.16, Pi)\n" };
  const band = await windowed({ columns: 105 });
  await band.call("sidecar_show", { path: "/d/q4.md", title: "Plan: Q4" });
  const drawn = band.lines().map((line) => line.trimEnd());
  const values = (line: string) => line.replaceAll("│", "").trim().split(/ {2,}/);
  const at = drawn.findIndex((line) => line.includes("T3 Three trials"));
  assert.deepEqual(drawn.slice(at, at + 3).map((line) => values(line).slice(-3)), ["plan", "pr", "ci"].map((name) => [`q4-trial-${name}`, "claude-opus-5-6", "Claude Code"]));
  assert.deepEqual(drawn.slice(at + 1, at + 3).map((line) => values(line).length), [3, 3]);
  const done = await windowed({ columns: 80, theme: marked });
  await done.call("sidecar_show", { path: "/d/done.md", title: "Plan: Done" });
  const dims = ["a-one", "a-two"].map((name) => done.lines().find((line) => line.includes(name))!);
  for (const [index, name] of ["a-one", "a-two"].entries()) assert.match(dims[index]!, new RegExp(`<dim>${name}</> +<dim>jev-1\\.16</> +<dim>Pi</>`));
});

test("Q9 R2, R9: a gradient has the groups of the whole name in the plan table; a cut name keeps them, and the table keeps its width", async () => {
  const rows = "- [ ] One :: agent (gemini-4-argon, Pi)\n- [x] Two :: agent (xiaomi/mimo-v2.6-pro, Pi)\n- [~] Three :: agent (glm, Pi)\n- [ ] Four :: agent (模👩‍🔬/gemini-4-argon, Pi)\n";
  const cut = "- [ ] One :: agent (gemini-4-argon, Pi)\n- [ ] Two :: agent (jev-1.16-long-x, Pi)\n";
  piFiles = { "/d/g.md": `## Tasks\n${rows}`, "/d/cut.md": `## Tasks\n${cut}` };
  const models = [
    "<#4c95ff>gemi</><#898ae8>ni-</><#bd7fbc>4-ar</><#e8747d>gon</>",
    "<#fff3e2>xiaom</><#e2d3bf>i/mim</><#c5b39d>o-v2.</><#a8937a>6-pro</>",
    "<#e8f4ff>g</><#b4c6da>l</><#7f97b5>m</>",
    // The joined emoji is one letter.
    "<#4c95ff>模👩‍🔬/ge</><#898ae8>mini</><#bd7fbc>-4-a</><#e8747d>rgon</>",
  ];
  const tableOf = async (path: string, columns: number, theme: object) => {
    const plan = await windowed({ columns, theme });
    await plan.call("sidecar_show", { path, title: "Plan: G" });
    const lines = plan.lines();
    return lines.slice(lines.findIndex((line) => line.includes("Agent")) + 1);
  };
  const drawn = await tableOf("/d/g.md", 100, marked);
  for (const [at, model] of models.entries()) assert.ok(drawn[at]!.includes(`  ${model}  `), drawn[at]);
  // A document has 1 empty column on each side: 38 columns give a table of 36. "…" is in the place of the letter "r",
  // which is in the third group.
  assert.ok((await tableOf("/d/cut.md", 38, marked))[0]!.includes("  <#4c95ff>gemi</><#898ae8>ni-</><#bd7fbc>4-a…</>"));
  assert.deepEqual((await tableOf("/d/cut.md", 38, plain)).slice(0, 2).map((line) => line.trimEnd()), [` ${"□ One".padEnd(16)}  agent  gemini-4-a…`, ` ${"□ Two".padEnd(16)}  agent  jev-1.16-l…`]);
});

test("Q9 R7: an added line of a task in progress is not dim, and an added line of a task to do is", async () => {
  const styled = await start({ files: { "a.md": "# A\n- [~] Now :: a-one, a-two (jev-1.16, Pi)\n- [ ] Next :: b-one, b-two (jev-1.16, Pi)\n" }, columns: 90, theme: marked });
  const lineOf = (name: string) => styled.lines().find((line) => line.includes(name))!;
  for (const name of ["a-one", "a-two"]) assert.match(lineOf(name), new RegExp(`[^>]${name}`));
  for (const name of ["b-one", "b-two"]) assert.match(lineOf(name), new RegExp(`<dim>${name}</>`));
});

// A plan with a task in each open state.
const Q10_TASKS = "## Tasks\n- [-] T1 Docs\n- [ ] T2 Harness\n- [~] T3 Gradient\n  - [ ] Review\n";

test("Q10 R4, R8: the plan table keeps the sequence of the plan and has the status names", async () => {
  piFiles = { "/d/q10.md": Q10_TASKS };
  const plan = await windowed({ columns: 58 });
  await plan.call("sidecar_show", { path: "/d/q10.md", title: "Plan: Q10" });
  const lines = plan.lines();
  const at = lines.findIndex((line) => line.includes("Status"));
  assert.deepEqual(lines.slice(at + 1, at + 5).map((line) => line.trim().split(/ {2,}/)), [["– T1 Docs", "on-hold"], ["□ T2 Harness", "to-do"], ["● T3 Gradient", "in-progress"], ["□ Review", "to-do"]]);
});

test("Q10 R5: a row on hold and its added agent lines are dim", async () => {
  const styled = await start({ files: { "a.md": "# A\n- [-] Later :: a-one, a-two (jev-1.16, Pi)\n" }, columns: 90, theme: marked });
  const [first, second] = styled.lines().slice(1, 3) as [string, string];
  assert.match(first, /<dim>–<\/> <dim>Later<\/> +<dim>on-hold<\/> +<dim>a-one<\/>/);
  assert.match(second, /│ <\/> +<dim>a-two<\/>/);
});

// The redesign of the band and the pane: the band has the requests and the line "New to read", the pane and the full window
// have the documents.

test("redesign R10: the band stays above a question dialog, with the line \"New to read\" and its scroll keys", async () => {
  piFiles = DOCS;
  const band = await start({ files: OPEN_21, rows: 26, columns: 60 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.dialog();
  const before = band.lines();
  assert.match(before.at(-2)!, /^│ • New to read: Notes +\/sidecar │$/);
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  const after = band.lines();
  assert.notDeepEqual(after, before);
  assert.equal(after.at(-2), before.at(-2));
});

test("redesign R10: the line \"New to read\" names the newest unread document and counts the others; a press opens that document in the pane or the full window, and reads it", async () => {
  piFiles = DOCS;
  for (const columns of [120, 100]) {
    const band = await start({ fullscreen: true, columns, files: { "tasks.md": TASKS } });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
    await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan: Build" });
    await band.call("sidecar_tabs", { action: "view", path: NOTES_DOC });
    await band.call("sidecar_tabs", { action: "close_pane" });
    assert.match(band.lines().at(-2)!, /^│ • New to read: Notes and 1 more +\/sidecar │$/);
    assert.deepEqual(clickBand(band, "New to read"), { handled: true, render: true });
    await settled();
    assert.equal(columns === 120 ? band.tui.layoutRoot !== band.tree : band.window.isOpen(), true);
    assert.equal(band.kept()?.shown, NOTES_DOC);
    assert.deepEqual(band.kept()?.tabs.map((one) => (one as { unread?: number }).unread), [undefined, 2]);
    // The line shows only while the documents are not on the screen.
    if (columns === 120) {
      assert.doesNotMatch(band.lines().join("\n"), /New to read/);
      await band.call("sidecar_tabs", { action: "close_pane" });
      assert.match(band.lines().at(-2)!, /^│ • New to read: Build +\/sidecar │$/);
    }
  }
});

test("redesign R6: a draw alone does not read a document; the keys of the pane, its wheel, a press in the band, and text typed in the prompt do", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const actions: Record<string, [boolean, (band: Awaited<ReturnType<typeof start>>) => unknown]> = {
    "a draw and a read": [false, async (band) => { band.frame(); await band.tick(); }],
    "an arrow key at the prompt": [false, (band) => band.key("\x1b[A")],
    "a character in a dialog": [false, (band) => { band.dialog(); band.key("a"); }],
    "a character": [true, (band) => band.key("a")],
    "a pasted text": [true, (band) => band.key("\x1b[200~text\x1b[201~")],
    "the wheel over the pane": [true, (band) => wheelOver(splitParts(band).pane, 1)],
    "a press in the pane": [true, (band) => splitParts(band).pane.handleMouse({ type: "press", button: "left", x: 5, y: 5 })],
    "shift+PageDown": [true, (band) => band.key("shift+pageDown")],
    "the wheel over the band": [true, (band) => band.wheel(1)],
  };
  for (const [name, [isRead, act]] of Object.entries(actions)) {
    const band = await start({ fullscreen: true, columns: 120, files: { "tasks.md": TASKS } });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
    band.frame();
    await act(band);
    assert.deepEqual(band.kept()?.tabs, [{ path: NOTES_DOC, title: "Notes", ...(isRead ? {} : { unread: 1 }) }], name);
  }
  // With the pane closed, no document is on the screen.
  const closed = await start({ fullscreen: true, columns: 120 });
  await closed.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  closed.frame();
  await closed.call("sidecar_tabs", { action: "close_pane" });
  closed.key("a");
  assert.match(closed.lines().join("\n"), /New to read: Notes/);
});

test("redesign R6: a document is read only when a row of its text was drawn: before the first draw, and with no room for a body, it stays unread", async () => {
  piFiles = { ...DOCS, [NOTES_DOC]: LONG_NOTES };
  const unread = (band: Awaited<ReturnType<typeof start>>) => (band.kept()?.tabs[0] as { unread?: number }).unread;
  const pane = await start({ fullscreen: true, columns: 120, rows: 30 });
  await pane.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  pane.key("a");
  assert.equal(unread(pane), 1);
  pane.frame();
  // The terminal gets too short after a draw.
  pane.tui.terminal.rows = 9;
  pane.frame();
  pane.key("a");
  assert.equal(unread(pane), 1);
  pane.tui.terminal.rows = 30;
  pane.frame();
  pane.key("a");
  assert.equal(unread(pane), undefined);
  // 3 rows of the full window: the tab row, the rule and the keys. 4 rows: one row of the text.
  const band = await start({ rows: 3 });
  await band.call("sidecar_tabs", { action: "open_pane" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.window.lines();
  band.window.key("down");
  assert.equal(unread(band), 1);
  band.window.resize(4);
  band.window.lines();
  band.window.key("down");
  assert.equal(unread(band), undefined);
});

test("redesign R6, R10: open_pane brings the unread document into view and keeps it unread; /sidecar reads it", async () => {
  piFiles = DOCS;
  for (const columns of [120, 100]) {
    for (const isCommand of [false, true]) {
      const band = await start({ fullscreen: true, columns });
      await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
      await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
      await band.call("sidecar_tabs", { action: "close_pane" });
      if (isCommand) await band.command("", "sidecar");
      else await band.call("sidecar_tabs", { action: "open_pane" });
      assert.equal(band.kept()?.shown, PLAN_DOC);
      assert.deepEqual(band.kept()?.tabs.map((one) => (one as { unread?: number }).unread), [1, isCommand ? undefined : 2]);
    }
  }
});

test("redesign R9: the tab of a finished request leaves the row after the person reads it and leaves it; the marks stay over a restart, and the + list has the document", async () => {
  const plan = join(AGENT, "finished-plan.md");
  writeFileSync(plan, "# Plan\n\n## Tasks\n- [ ] T1\n");
  piFiles = { ...DOCS, [plan]: "# Plan\n\nText." };
  const list = (mark: string) => `# D\n- [${mark}] Q1 One\n    plan: ${plan}\n- [ ] Q2 Two\n`;
  const first = await start({ fullscreen: true, columns: 100, files: { "0.md": list("~") } });
  await first.call("sidecar_show", { path: plan, title: "Plan: Q1 One" });
  await first.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  first.write("0.md", list("x"));
  await first.tick();
  const finished = { path: plan, title: "Plan: Q1 One", unread: 1, isFinished: true };
  assert.deepEqual(first.kept()?.tabs, [finished, { path: NOTES_DOC, title: "Notes", unread: 2 }]);
  // A restart keeps the unread finished tab: the person did not read it.
  const band = await start({ fullscreen: true, columns: 100, entries: first.branch, cwd: first.cwd });
  await band.command("", "sidecar");
  assert.equal(band.window.lines()[0], " + │•Q1 One │ Notes ✕ ");
  band.window.key("left");
  assert.equal(band.window.lines()[0], " + │ Q1 One ✕ │ Notes ");
  band.window.key("right");
  assert.equal(band.window.lines()[0], " + │ Notes ✕ ");
  assert.deepEqual(band.kept(), { tabs: [{ path: NOTES_DOC, title: "Notes" }], shown: NOTES_DOC });
  band.window.key("left");
  await until(() => titlesIn(band).includes("Plan: Q1 One"));
  assert.deepEqual(titlesIn(band, "Open"), ["Notes"]);
});

test("redesign R8: a new version takes the tab of the version before it; the version line opens each version, also after a restart", async () => {
  piFiles = { "/d/v1.md": "# First", "/d/v2.md": "# Second" };
  const band = await start({ fullscreen: true, columns: 100 });
  await band.call("sidecar_show", { path: "/d/v1.md", title: "Pitch" });
  await band.call("sidecar_show", { path: "/d/v2.md", title: "Pitch 2", replaces: "/d/v1.md" });
  const kept = { path: "/d/v2.md", title: "Pitch 2", versions: ["/d/v1.md"] };
  assert.deepEqual(band.kept()?.tabs, [{ ...kept, unread: 2 }]);
  const click = (one: typeof band, text: string) => {
    const x = one.window.lines()[1]!.indexOf(text);
    assert.ok(x >= 0, one.window.lines()[1]);
    assert.deepEqual(one.window.mouse({ type: "press", button: "left", x, y: 1 }), { handled: true, render: false });
    one.window.mouse({ type: "click", button: "left", x, y: 1 });
    return settled();
  };
  await band.command("", "sidecar");
  assert.match(band.window.lines()[1]!, /^ Version 2 of 2  Open version 1/);
  await click(band, "Open version 1");
  assert.equal(band.window.lines()[2]?.trim(), "First");
  assert.match(band.window.lines()[1]!, /^ Version 1 of 2  Back to version 2/);
  const resumed = await start({ fullscreen: true, columns: 100, entries: band.branch });
  await resumed.command("", "sidecar");
  assert.equal(resumed.window.lines()[2]?.trim(), "First");
  await click(resumed, "Back to version 2");
  assert.equal(resumed.window.lines()[2]?.trim(), "Second");
  // The file of the version is gone: a notice, the document in view stays, and the line of the versions goes with the version.
  piFiles = { "/d/v2.md": "# Second" };
  await click(resumed, "Open version 1");
  assert.match(resumed.notes.at(-1) ?? "", /^Sidecar: the file of "v1\.md" is gone\.$/);
  assert.equal(resumed.window.lines()[1]?.trim(), "Second");
  assert.deepEqual(resumed.kept()?.tabs, [{ path: "/d/v2.md", title: "Pitch 2" }]);
});

test("redesign R7: 25 tabs wrap to more lines, each with its whole title; a press on a tab of a later line opens it, and the wheel over the tab row scrolls the document", async () => {
  const paths = Array.from({ length: 25 }, (_, at) => `/d/t${at}.md`);
  piFiles = Object.fromEntries(paths.map((path, at) => [path, `# Text ${at}\n\n${Array.from({ length: 40 }, (_, line) => `Line ${line}.`).join("\n\n")}`]));
  const band = await start({ fullscreen: true, columns: 60, rows: 40 });
  for (const [at, path] of paths.entries()) await band.call("sidecar_show", { path, title: `Request Q${at}` });
  await band.command("", "sidecar");
  const lines = band.window.lines();
  const rows = lines.slice(0, lines.findIndex((line) => line.trim() === "Text 24"));
  assert.ok(rows.length > 1);
  assert.deepEqual(rows.join(" ").match(/Request Q\d+/g), paths.map((_, at) => `Request Q${at}`));
  for (const line of lines) assert.ok(line.length <= 60, line);
  assert.equal(lines.length, 40);
  band.window.mouse({ type: "wheel", wheelDelta: 2, x: 5, y: 1 });
  const after = band.window.lines();
  assert.deepEqual(after.slice(rows.length, -4), lines.slice(rows.length + 2, -2));
  const y = rows.findIndex((line) => line.includes("Request Q9"));
  assert.ok(y > 0);
  const x = rows[y]!.indexOf("Request Q9");
  band.window.mouse({ type: "press", button: "left", x, y });
  band.window.mouse({ type: "click", button: "left", x, y });
  assert.equal(band.kept()?.shown, paths[9]);
});

test("redesign R7: the + list has the open tabs above the other documents; Enter on an open tab keeps its place in the row and its reading position", async () => {
  await withHome(async () => {
    piFiles = { [S.plan]: "The plan.", [S.notes]: LONG_NOTES, [S.third]: "The third." };
    const band = await start({ cwd: `/home/u/project-${++projects}` });
    await showAt(band, [[S.plan, "Plan", dayAt(1, 1)], [S.third, "Third", dayAt(1, 2)], [S.notes, "Notes", dayAt(1, 3)]]);
    await band.call("sidecar_tabs", { action: "close", path: S.plan });
    await band.command("", "sidecar");
    band.window.lines();
    for (let at = 0; at < 5; at++) band.window.key("down");
    const reading = band.window.lines().slice(1);
    band.window.key("shift+left");
    band.window.key("left");
    await until(() => titlesIn(band).length === 1);
    assert.deepEqual([titlesIn(band, "Open"), titlesIn(band)], [["Notes", "Third"], ["Plan"]]);
    band.window.key("enter");
    await settled();
    assert.deepEqual(band.window.lines().slice(1), reading);
    assert.deepEqual(band.kept()?.tabs.map((one) => (one as { title: string }).title), ["Notes", "Third"]);
  });
});

test("redesign R10, R12: /band hides the band with its line \"New to read\"; a new show ends the hide, also while the pane shows the document", async () => {
  piFiles = DOCS;
  for (const columns of [120, 100]) {
    const band = await start({ fullscreen: true, columns, files: { "tasks.md": TASKS } });
    await band.command();
    assert.deepEqual(band.lines(), []);
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
    assert.match(band.lines()[0] ?? "", /^╭─ Tasks ─/);
  }
});

// The fixes of the review of the redesign.

// Hold each `operation` of the file system on the path `held` until the call of the result.
function holdOn(operation: string, held: string) {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  (globalThis as Record<string, unknown>).piHold = (op: string, path: string) => (op === operation && path === held ? gate : undefined);
  return async () => {
    delete (globalThis as Record<string, unknown>).piHold;
    release();
    await settled();
  };
}
const pathsOf = (band: Awaited<ReturnType<typeof start>>) => band.kept()?.tabs.map((one) => (one as { path: string }).path);

test("redesign fix 3: after the end of the session, a read in progress changes no tab, writes no entry and opens no pane", async () => {
  const plan = join(AGENT, "fix-3-plan.md");
  const list = (mark: string) => `# D\n- [${mark}] Q1 One\n    plan: ${plan}\n- [ ] Q2 Two\n    plan: ${PLAN_DOC}\n`;
  type Session = Awaited<ReturnType<typeof start>>;
  // Each work with the read that it waits for.
  const works: Record<string, [string, (band: Session) => string, (band: Session) => unknown]> = {
    "the read of each second": ["readdir", (band) => band.folder as string, (band) => { band.write("0.md", list("x")); return band.tick(); }],
    "a write of the agent": ["readdir", (band) => band.folder as string, (band) => { band.write("0.md", list("x")); return band.emit("tool_result", { toolName: "write" }); }],
    "/tree": ["readFile", () => NOTES_DOC, (band) => band.emit("session_tree", {})],
    "a show": ["readFile", () => PLAN_DOC, (band) => band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" })],
    "a view": ["readFile", () => plan, (band) => band.call("sidecar_tabs", { action: "view", path: plan })],
    "a press on a request": ["readFile", () => PLAN_DOC, (band) => clickBand(band, "Q2 Two")],
    "a press on a version": ["readFile", () => "/d/v1.md", (band) => clickPane(splitParts(band).pane, "Open version 1", 60, 1)],
  };
  for (const [name, [operation, held, act]] of Object.entries(works)) {
    piFiles = { ...DOCS, "/d/v1.md": "One.", [plan]: "# Plan" };
    const band = await start({ fullscreen: true, columns: 120, files: { "0.md": list("~") } });
    await band.call("sidecar_show", { path: plan, title: "Plan: Q1" });
    await band.call("sidecar_show", { path: "/d/v1.md", title: "Notes" });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", replaces: "/d/v1.md" });
    band.frame();
    const release = holdOn(operation, held(band));
    const work = act(band);
    const before = band.branch.length;
    const kept = band.kept();
    await band.stop();
    await release();
    await work;
    assert.equal(band.branch.length, before, name);
    assert.deepEqual(band.kept(), kept, name);
    assert.equal((kept as { pane?: boolean }).pane, true, name);
    assert.equal(band.tui.layoutRoot, band.tree, name);
  }
});

test("redesign fix 4: the wrap of the tab row, the height of the window and the row of a click use the width measure of Pi", async () => {
  // Each letter with an accent is 2 columns for the measure of Pi in the tests, and 1 cell for the library: at these widths
  // the second tab starts a new line only for the measure of Pi.
  const [one, two] = ["Ae\u0301e\u0301", "B".repeat(15)];
  piFiles = { "/d/a.md": "Text A.", "/d/b.md": "Text B." };
  const open = async (columns: number) => {
    const band = await windowed({ columns, rows: 14, cwd: `/home/u/project-${++projects}` });
    await band.call("sidecar_show", { path: "/d/a.md", title: one });
    await band.call("sidecar_show", { path: "/d/b.md", title: two });
    assert.equal(band.lines().length, 14);
    return band;
  };
  assert.match((await open(30)).lines()[1]!, /BBB/);
  for (const [path, below] of [["/d/a.md", 0], ["/d/b.md", 0], ["/d/a.md", 2], ["/d/b.md", 2]] as const) {
    const band = await open(28);
    band.key("left");
    band.key("left");
    await until(() => band.lines().some((line) => line.startsWith("Open")));
    const lines = band.lines();
    assert.equal(lines.length, 14);
    assert.match(lines[1]!, /BBB/);
    // The three lines of a row open its document.
    const y = lines.findIndex((line, at) => at > 4 && line.startsWith(path === "/d/a.md" ? "Ae" : "BB")) + below;
    band.mouse({ type: "press", button: "left", x: 12, y });
    band.mouse({ type: "click", button: "left", x: 12, y });
    await settled();
    assert.equal(band.kept()?.shown, path, `${path} ${below}`);
  }
});

test("redesign fix 5: the + list opens an open tab at once, with no read of the store; a close during the read of a closed document opens nothing", async () => {
  piFiles = { "/d/one.md": "One.", "/d/two.md": "Two." };
  const open = async () => {
    const band = await start({ columns: 90, cwd: `/home/u/project-${++projects}` });
    await band.call("sidecar_show", { path: "/d/one.md", title: "One" });
    await band.call("sidecar_show", { path: "/d/two.md", title: "Two" });
    return band;
  };
  const toList = async (band: Awaited<ReturnType<typeof start>>, text: string) => {
    await band.command("", "sidecar");
    const read = await storeRead(band);
    while (!band.window.lines().some((line) => line.startsWith("Search"))) band.window.key("left");
    await read.landed();
    typeIn(band, text);
  };
  for (const isClick of [false, true]) {
    const band = await open();
    await toList(band, "One");
    const files = await watchFiles(band);
    if (isClick) {
      const y = band.window.lines().findIndex((line) => /^One /.test(line));
      for (const type of ["press", "click"]) band.window.mouse({ type, button: "left", x: 5, y });
    } else band.window.key("enter");
    assert.equal(band.kept()?.shown, "/d/one.md");
    await band.call("sidecar_tabs", { action: "close", path: "/d/one.md" });
    await settled();
    files.stop();
    assert.deepEqual(files.records(), []);
    assert.deepEqual(pathsOf(band), ["/d/two.md"]);
  }
  // The agent shows and closes the document during the read.
  const band = await open();
  await band.call("sidecar_tabs", { action: "close", path: "/d/one.md" });
  await toList(band, "One");
  let release = holdOn("readFile", "/d/one.md");
  band.window.key("enter");
  await settled();
  // The show has its own read: it does not wait.
  delete (globalThis as Record<string, unknown>).piHold;
  await band.call("sidecar_show", { path: "/d/one.md", title: "One" });
  await band.call("sidecar_tabs", { action: "close", path: "/d/one.md" });
  await release();
  assert.deepEqual(pathsOf(band), ["/d/two.md"]);
  // Escape closes the full window, and close_pane the pane, during the read: neither comes back, and no tab opens.
  const escaped = await open();
  await escaped.call("sidecar_tabs", { action: "close", path: "/d/one.md" });
  await toList(escaped, "One");
  release = holdOn("readFile", "/d/one.md");
  escaped.window.key("enter");
  await settled();
  escaped.window.key("escape");
  await release();
  assert.deepEqual([pathsOf(escaped), escaped.window.isOpen()], [["/d/two.md"], false]);
  const pane = await start({ fullscreen: true, columns: 120, files: { "0.md": "# D\n- [ ] Q1 One\n    plan: /d/one.md\n" } });
  await pane.call("sidecar_show", { path: "/d/two.md", title: "Two" });
  release = holdOn("readFile", "/d/one.md");
  clickBand(pane, "Q1 One");
  await settled();
  await pane.call("sidecar_tabs", { action: "close_pane" });
  await release();
  assert.deepEqual([pathsOf(pane), pane.tui.layoutRoot === pane.tree], [["/d/two.md"], true]);
});

test("redesign fix 7: a resume with a version in view whose file is gone shows the document", async () => {
  piFiles = { ...DOCS, "/d/v2.md": "# Second" };
  const tab = { path: "/d/v2.md", title: "Pitch", versions: ["/d/v1.md"] };
  const band = await windowed({ entries: [{ type: "custom", customType: "sidecar-docs", data: { tabs: [{ path: NOTES_DOC, title: "Notes" }, { ...tab, old: "/d/v1.md" }], shown: tab.path } }] });
  assert.match(band.lines()[0]!, /│ Notes │ Pitch ✕/);
  assert.match(band.lines()[1]!, /^ Version 2 of 2/);
  assert.equal(band.lines()[2]?.trim(), "Second");
  band.key("shift+left");
  assert.deepEqual(band.kept()?.tabs[0], tab);
});

test("redesign fix 11: an open tab that the person chooses in the + list keeps its own reading position, also when a different tab was in view after it; a press on the tab shows its top", async () => {
  piFiles = { "/d/long.md": LONG_NOTES, "/d/short.md": "# Short" };
  const band = await start({ columns: 90, rows: 20, cwd: `/home/u/project-${++projects}` });
  await band.call("sidecar_show", { path: "/d/long.md", title: "Long" });
  await band.command("", "sidecar");
  const top = band.window.lines().slice(1);
  band.window.key("pageDown");
  const reading = band.window.lines().slice(1);
  assert.notDeepEqual(reading, top);
  await band.call("sidecar_show", { path: "/d/short.md", title: "Short" });
  band.window.lines();
  // A press on "+": the keys go through the tab of Long, and that is a normal change of the tab.
  const read = await storeRead(band);
  for (const type of ["press", "click"]) band.window.mouse({ type, button: "left", x: 1, y: 0 });
  await read.landed();
  typeIn(band, "Long");
  band.window.key("enter");
  assert.deepEqual(band.window.lines().slice(1), reading);
  band.window.key("right");
  band.window.lines();
  band.window.key("left");
  assert.deepEqual(band.window.lines().slice(1), top);
});

test("redesign fix 12: the key v opens the version before, and from version 1 the document again; the line of the keys names it only with an older version, and in the + list v goes to the search", async () => {
  piFiles = { ...DOCS, "/d/v1.md": "# First", "/d/v2.md": "# Second", "/d/v3.md": "# Third" };
  const open = async (options: Options) => {
    const band = await start(options);
    await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
    for (const at of [1, 2, 3]) await band.call("sidecar_show", { path: `/d/v${at}.md`, title: "Pitch", ...(at > 1 ? { replaces: `/d/v${at - 1}.md` } : {}) });
    await band.command("", "sidecar");
    return band;
  };
  const band = await open({});
  for (const [version, text] of [[3, "Third"], [2, "Second"], [1, "First"], [3, "Third"]]) {
    assert.ok(band.window.lines()[1]!.startsWith(` Version ${version} of 3`));
    assert.equal(band.window.lines()[2]?.trim(), text);
    assert.match(band.window.lines().at(-1)!, / · v version · x close · Esc back/);
    band.window.key("v");
    await settled();
  }
  band.window.key("left");
  assert.equal(band.window.lines()[1]?.trim(), "Notes");
  assert.doesNotMatch(band.window.lines().at(-1)!, /version/);
  const before = band.window.lines();
  band.window.key("v");
  await settled();
  assert.deepEqual(band.window.lines(), before);
  band.window.key("left");
  await until(() => band.window.lines().some((line) => line.startsWith("Search")));
  band.window.key("v");
  assert.match(band.window.lines()[1]!, /^Search: v▏/);
  // At 30 columns, the line of the versions wraps: each link is whole, and a press on it opens its version.
  const narrow = await open({ fullscreen: true, columns: 30 });
  for (const [link, text] of [["Open version 2", "Second"], ["Back to version 3", "Third"], ["Open version 2", "Second"], ["Open version 1", "First"], ["Back to version 3", "Third"]] as const) {
    const lines = narrow.window.lines();
    assert.equal(lines.length, 30);
    const y = lines.findIndex((line) => line.includes(link));
    assert.ok(y > 0, link);
    for (const type of ["press", "click"]) narrow.window.mouse({ type, button: "left", x: lines[y]!.indexOf(link) + 1, y });
    await settled();
    assert.ok(narrow.window.lines().some((line) => line.trim() === text), link);
  }
});

test("redesign fix 15: with no row for the document beside the chat, the band has the line \"New to read\", and /sidecar, a press on the line and open_pane open the full window; the same size always gives the same result", async () => {
  piFiles = DOCS;
  const unread = (band: Awaited<ReturnType<typeof start>>) => (band.kept()?.tabs[0] as { unread?: number }).unread;
  const band = await start({ fullscreen: true, columns: 120, rows: 30 });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.frame();
  assert.deepEqual(band.lines(), []);
  // 12 rows: the dock of Pi has 8 with no band, so the pane has one row for the text. The line would take that row.
  for (const [rows, isShort] of [[12, false], [11, true], [12, false], [10, true], [30, false]] as const) {
    band.tui.terminal.rows = rows;
    band.frame();
    assert.equal(band.lines().some((line) => line.includes("New to read: Notes")), isShort, `${rows} rows`);
  }
  // The pane is open, or closed before.
  for (const isClosed of [false, true]) {
    for (const how of ["command", "press", "tool"]) {
      const short = await start({ fullscreen: true, columns: 120, rows: 10 });
      await short.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
      short.frame();
      if (isClosed) await short.call("sidecar_tabs", { action: "close_pane" });
      assert.match(short.lines()[0] ?? "", /New to read: Notes/);
      if (how === "command") await short.command("", "sidecar");
      else if (how === "press") clickBand(short, "New to read");
      else await short.call("sidecar_tabs", { action: "open_pane" });
      assert.equal(short.window.isOpen(), true, how);
      assert.equal(short.tui.layoutRoot, short.tree);
      assert.ok(short.window.lines().some((line) => line.trim() === "Notes"));
      assert.equal(unread(short), how === "tool" ? 1 : undefined, how);
    }
  }
  // 11 rows and a task list: the list takes rows of the dock also with no line.
  const listed = await start({ fullscreen: true, columns: 120, rows: 14, files: { "0.md": "# D\n- [ ] One\n" } });
  await listed.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  listed.frame();
  assert.match(listed.lines().join("\n"), /New to read: Notes/);
  listed.tui.terminal.rows = 15;
  listed.frame();
  assert.doesNotMatch(listed.lines().join("\n"), /New to read/);
  // A full window with no row for the text spends no mark.
  const none = await start({ rows: 3 });
  await none.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await none.command("", "sidecar");
  assert.equal(unread(none), 1);
});

test("redesign fix 20: a press on the border before a tab opens the tab", async () => {
  piFiles = DOCS;
  const band = await windowed();
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  assert.equal(band.lines()[0]![3], "│");
  assert.deepEqual(band.mouse({ type: "press", button: "left", x: 3, y: 0 }), { handled: true, render: false });
  band.mouse({ type: "click", button: "left", x: 3, y: 0 });
  assert.equal(band.kept()?.shown, NOTES_DOC);
});

test("redesign fix 6: a draw of the old text of a document is no sight of its new text", async () => {
  piFiles = { ...DOCS };
  const band = await start({ fullscreen: true, columns: 120 });
  const isUnread = () => (band.kept()?.tabs[0] as { unread?: number }).unread !== undefined;
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.frame();
  await band.command("", "sidecar");
  piFiles[NOTES_DOC] = "# New";
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.key("a");
  assert.equal(isUnread(), true);
  // A rewrite while the pane is open: the show and the key come before the next frame.
  band.frame();
  piFiles[NOTES_DOC] = "# Newer";
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  band.key("a");
  assert.equal(isUnread(), true);
  band.frame();
  band.key("a");
  assert.equal(isUnread(), false);
});

test("redesign fix 9 and 13: a finished document stays finished after a new show; list names the older version in view", async () => {
  piFiles = { ...DOCS, "/d/v1.md": "# First" };
  const band = await start({ fullscreen: true, columns: 120, files: { "0.md": `# D\n- [x] Q1 One\n    plan: ${PLAN_DOC}\n` } });
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  await band.tick();
  assert.equal((band.kept()?.tabs[0] as { isFinished?: true }).isFinished, true);
  band.write("0.md", "# D\n");
  await band.tick();
  await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
  band.frame();
  band.key("a");
  await band.call("sidecar_show", { path: "/d/v1.md", title: "Notes" });
  assert.deepEqual(pathsOf(band), ["/d/v1.md"]);
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", replaces: "/d/v1.md" });
  const older = /The tab in view shows an older version of its document: \/d\/v1\.md\./;
  assert.doesNotMatch(JSON.stringify(await band.call("sidecar_tabs", { action: "list" })), older);
  clickPane(splitParts(band).pane, "Open version 1", 60, 1);
  await settled();
  band.frame();
  assert.match(JSON.stringify(await band.call("sidecar_tabs", { action: "list" })), older);
});

test("redesign fix 14: while /band hides the band, /sidecar and open_pane open the tab that was in view", async () => {
  piFiles = DOCS;
  for (const columns of [120, 90]) {
    for (const isHidden of [true, false]) {
      for (const isCommand of [true, false]) {
        const band = await start({ fullscreen: true, columns });
        const open = () => (isCommand ? band.command("", "sidecar") : band.call("sidecar_tabs", { action: "open_pane" }));
        await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
        await band.call("sidecar_show", { path: PLAN_DOC, title: "Plan" });
        await band.call("sidecar_tabs", { action: "close_pane" });
        await band.command("", "sidecar");
        await band.call("sidecar_tabs", { action: "close_pane" });
        if (isHidden) await band.command("", "band");
        await open();
        const tabs = band.kept()?.tabs as { unread?: number }[];
        assert.equal(band.kept()?.shown, isHidden ? PLAN_DOC : NOTES_DOC);
        assert.equal(tabs[0]!.unread, isHidden || !isCommand ? 1 : undefined);
      }
    }
  }
});

test("redesign fix 12: with no row for the text, a line above it that does not show takes no press", async () => {
  piFiles = { ...DOCS, "/d/v1.md": "# First" };
  const band = await windowed({ rows: 3 });
  await band.call("sidecar_show", { path: "/d/v1.md", title: "Notes" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", replaces: "/d/v1.md" });
  assert.match(band.lines()[2]!, /^←→ tab/);
  band.window.resize(2);
  assert.match(band.lines()[1]!, /^←→ tab/);
  assert.equal(band.mouse({ type: "press", button: "left", x: 20, y: 1 }), undefined);
});

test("redesign fix 11: a version that opens after the person went to a different tab keeps the place of that tab", async () => {
  piFiles = { ...DOCS, "/d/long.md": LONG_NOTES, "/d/v1.md": "# First" };
  const band = await windowed({ columns: 90, rows: 20 });
  await band.call("sidecar_show", { path: "/d/v1.md", title: "Notes" });
  await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes", replaces: "/d/v1.md" });
  await band.call("sidecar_show", { path: "/d/long.md", title: "Long" });
  band.key("left");
  band.lines();
  const release = holdOn("readFile", "/d/v1.md");
  band.key("v");
  band.key("right");
  band.lines();
  band.key("pageDown");
  const reading = band.lines();
  await release();
  assert.deepEqual(band.lines(), reading);
  band.key("left");
  assert.equal(band.lines()[2]?.trim(), "First");
});

// The fixes of the second review of the redesign.

test("redesign fix A: a document that gets a tab during the read of a press or of a row of + comes into view with its present text, and stays unread after a show", async () => {
  const path = "/d/a.md";
  for (const where of ["band", "+"]) {
    for (const how of ["show", "replace", "file gone, then show"]) {
      piFiles = { [path]: "# Original", "/d/b.md": "# Round 2", "/d/c.md": "# Other" };
      const band = await start({ fullscreen: true, columns: 120, rows: 40, cwd: `/home/u/project-${++projects}`, files: { "0.md": `# D\n- [ ] Alpha\n    plan: ${path}\n` } });
      await band.call("sidecar_show", { path, title: "Old title" });
      await band.call("sidecar_show", { path: "/d/c.md", title: "Other" });
      await band.call("sidecar_tabs", { action: "close", path });
      const { pane } = splitParts(band);
      if (where === "+") {
        const read = await storeRead(band);
        clickPane(pane, "+");
        await read.landed();
      }
      if (how.startsWith("file")) delete piFiles[path];
      const release = holdOn("readFile", path);
      if (where === "band") clickBand(band, "Alpha");
      else clickPane(pane, "Old title", 60, pane.render(60).findIndex((line) => line.startsWith("Old title")));
      await settled();
      delete (globalThis as Record<string, unknown>).piHold;
      const isReplaced = how === "replace";
      piFiles[path] = "# Rewritten";
      if (isReplaced) await band.call("sidecar_show", { path: "/d/b.md", title: "New title", replaces: path });
      else await band.call("sidecar_show", { path, title: "New title" });
      // A different tab is in view when the read ends.
      await band.call("sidecar_tabs", { action: "view", path: "/d/c.md" });
      await release();
      const name = `${where}, ${how}`;
      assert.deepEqual(pathsOf(band), ["/d/c.md", isReplaced ? "/d/b.md" : path], name);
      assert.equal(band.kept()?.shown, isReplaced ? "/d/b.md" : path, name);
      const tab = band.kept()?.tabs[1] as { title: string; unread?: number };
      assert.equal(tab.title, "New title", name);
      assert.notEqual(tab.unread, undefined, name);
      assert.ok(pane.render(60).some((line) => line.trim() === (isReplaced ? "Round 2" : "Rewritten")), name);
      // The open writes no older title over the title of the show.
      if (!isReplaced) assert.equal((await (await storeOf(band.cwd)).get(path))?.title, "New title", name);
    }
  }
});

test("redesign fix A: a document that gets a tab while the open writes or removes its entry in the store comes into view, and stays unread", async () => {
  const { entryFileOf } = await import("../pi/sidecar/store.ts");
  const path = "/d/a.md";
  for (const operation of ["rename", "rm"]) {
    piFiles = { "/d/b.md": "# Other", ...(operation === "rename" ? { [path]: "# Original" } : {}) };
    const band = await start({ fullscreen: true, columns: 120, rows: 40, cwd: `/home/u/project-${++projects}`, files: { "0.md": `# D\n- [ ] Alpha\n    plan: ${path}\n` } });
    await band.call("sidecar_show", { path: "/d/b.md", title: "Other" });
    const release = holdOn(operation, join((await storeOf(band.cwd)).folder, entryFileOf(path)));
    clickBand(band, "Alpha");
    await settled();
    delete (globalThis as Record<string, unknown>).piHold;
    piFiles[path] = "# Rewritten";
    await band.call("sidecar_show", { path, title: "New title" });
    await band.call("sidecar_tabs", { action: "view", path: "/d/b.md" });
    await release();
    assert.deepEqual(pathsOf(band), ["/d/b.md", path], operation);
    assert.equal(band.kept()?.shown, path, operation);
    assert.notEqual((band.kept()?.tabs[1] as { unread?: number }).unread, undefined, operation);
    assert.deepEqual(band.notes, [], operation);
    assert.ok(splitParts(band).pane.render(60).some((line) => line.trim() === "Rewritten"), operation);
  }
});

test("redesign fix A: a row of + that names an older version of an open tab still opens that version as its own tab", async () => {
  piFiles = { "/d/a.md": "# Round 1", "/d/b.md": "# Round 2" };
  const band = await start({ columns: 90, cwd: `/home/u/project-${++projects}` });
  await band.call("sidecar_show", { path: "/d/a.md", title: "First" });
  await band.call("sidecar_show", { path: "/d/b.md", title: "Second", replaces: "/d/a.md" });
  await band.command("", "sidecar");
  const read = await storeRead(band);
  band.window.key("left");
  await read.landed();
  typeIn(band, "First");
  band.window.key("enter");
  await settled();
  assert.deepEqual(pathsOf(band), ["/d/b.md", "/d/a.md"]);
});

test("redesign fix B: /tree ends the waits of the branch before; the work of the restored branch goes on", async () => {
  const path = "/d/a.md";
  piFiles = { [path]: "# Original", "/d/b.md": "# Second" };
  const files = { "t.md": `# D\n- [ ] Alpha\n    plan: ${path}\n` };
  const band = await start({ fullscreen: true, columns: 120, rows: 40, files });
  const release = holdOn("readFile", path);
  clickBand(band, "Alpha");
  await settled();
  band.branch.push({ type: "custom", customType: "sidecar-docs", data: { tabs: [{ path: "/d/b.md", title: "Two" }], shown: "/d/b.md" } });
  await band.emit("session_tree", {});
  const before = band.branch.length;
  await release();
  assert.equal(band.branch.length, before);
  assert.equal(band.tui.layoutRoot, band.tree);
  // The new branch: a press, a read of each second and a show.
  clickBand(band, "Alpha");
  await settled();
  assert.deepEqual(pathsOf(band), ["/d/b.md", path]);
  band.write("t.md", "# D\n- [ ] Beta\n");
  await band.tick();
  assert.match(band.lines().join("\n"), /Beta/);
  assert.equal((await band.call("sidecar_show", { path: "/d/b.md", title: "Two" })).isError, false);
});

test("redesign fix D: /sidecar with a hidden band reads the tab in view, and open_pane does not", async () => {
  piFiles = DOCS;
  for (const columns of [120, 90]) {
    for (const isCommand of [true, false]) {
      const band = await start({ fullscreen: true, columns });
      await band.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
      await band.call("sidecar_tabs", { action: "close_pane" });
      await band.command("", "band");
      assert.deepEqual(band.lines(), []);
      if (isCommand) await band.command("", "sidecar");
      else await band.call("sidecar_tabs", { action: "open_pane" });
      assert.equal((band.kept()?.tabs[0] as { unread?: number }).unread, isCommand ? undefined : 1);
    }
  }
});

test("redesign fix E: a version whose file is gone leaves its tab, so the key v always reaches a file that opens; a different error keeps the version", async () => {
  const setUp = async () => {
    piFiles = { "/d/a.md": "# One", "/d/b.md": "# Two", "/d/c.md": "# Three" };
    const band = await start({ columns: 90, cwd: `/home/u/project-${++projects}` });
    await band.call("sidecar_show", { path: "/d/a.md", title: "a" });
    await band.call("sidecar_show", { path: "/d/b.md", title: "b", replaces: "/d/a.md" });
    await band.call("sidecar_show", { path: "/d/c.md", title: "c", replaces: "/d/b.md" });
    await band.command("", "sidecar");
    return band;
  };
  const press = async (band: Awaited<ReturnType<typeof start>>) => {
    band.window.key("v");
    await settled();
    return band.window.lines().map((line) => line.trim()).find((line) => ["One", "Two", "Three"].includes(line));
  };
  const versions = (band: Awaited<ReturnType<typeof start>>) => (band.kept()?.tabs[0] as { versions?: string[] }).versions;
  // The oldest file goes while round 2 is in view: one notice, then the document again, then round 2 and the document.
  const oldest = await setUp();
  assert.equal(await press(oldest), "Two");
  delete piFiles["/d/a.md"];
  assert.equal(await press(oldest), "Two");
  assert.match(oldest.notes.at(-1) ?? "", /the file of "a\.md" is gone/);
  assert.deepEqual(versions(oldest), ["/d/b.md"]);
  const notes = oldest.notes.length;
  assert.deepEqual([await press(oldest), await press(oldest), await press(oldest)], ["Three", "Two", "Three"]);
  assert.equal(oldest.notes.length, notes);
  // The file between goes: the next press opens the oldest one.
  const between = await setUp();
  delete piFiles["/d/b.md"];
  assert.equal(await press(between), "Three");
  assert.deepEqual([await press(between), await press(between)], ["One", "Three"]);
  // A file that Pi cannot read now is not gone.
  const denied = await setUp();
  const before = versions(denied);
  const stop = failOn("readFile", "/d/b.md");
  await press(denied);
  stop();
  assert.deepEqual(versions(denied), before);
  assert.equal(await press(denied), "Two");
});

test("redesign fix 15: an open while the full window shows the documents keeps that window, also on a terminal that grew; /sidecar gives a pane with no row for a read document its place in the full window", async () => {
  piFiles = DOCS;
  const grown = await start({ fullscreen: true, columns: 120, rows: 10 });
  await grown.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  await grown.command("", "sidecar");
  assert.equal(grown.window.isOpen(), true);
  grown.tui.terminal.rows = 30;
  await grown.call("sidecar_tabs", { action: "open_pane" });
  assert.equal(grown.window.isOpen(), true);
  assert.equal(grown.tui.layoutRoot, grown.tree);
  const read = await start({ fullscreen: true, columns: 120, rows: 30 });
  await read.call("sidecar_show", { path: NOTES_DOC, title: "Notes" });
  read.frame();
  read.key("a");
  assert.equal((read.kept()?.tabs[0] as { unread?: number }).unread, undefined);
  read.tui.terminal.rows = 10;
  read.frame();
  await read.command("", "sidecar");
  assert.equal(read.window.isOpen(), true);
  assert.equal(read.tui.layoutRoot, read.tree);
});

test("redesign fix A: a file that is gone gives its notice, and its row leaves the list, also after a close during the read", async () => {
  const path = "/d/a.md";
  piFiles = { "/d/b.md": "# Other" };
  const band = await start({ fullscreen: true, columns: 120, rows: 40, files: { "0.md": `# D\n- [ ] Alpha\n    plan: ${path}\n` } });
  await band.call("sidecar_show", { path: "/d/b.md", title: "Other" });
  const release = holdOn("readFile", path);
  clickBand(band, "Alpha");
  await settled();
  await band.call("sidecar_tabs", { action: "close_pane" });
  await release();
  assert.match(band.notes.at(-1) ?? "", /is gone/);
  assert.equal(band.tui.layoutRoot, band.tree);
});

// The fix of the third review of the redesign.

test("redesign fix 2 of the third review: a press on a tab that leaves the row before the release changes nothing: the document in view stays, and stays unread", async () => {
  for (const how of ["replaced", "closed"]) {
    piFiles = { ...DOCS, "/d/c.md": "# New" };
    const band = await windowed({ columns: 90 });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "One" });
    await band.call("sidecar_show", { path: PLAN_DOC, title: "Two" });
    const release = pressAt(band, how === "replaced" ? "One" : "Two");
    if (how === "replaced") await band.call("sidecar_show", { path: "/d/c.md", title: "Three", replaces: NOTES_DOC });
    else await band.call("sidecar_tabs", { action: "close", path: PLAN_DOC });
    const before = band.kept();
    assert.notEqual((before?.tabs[0] as { unread?: number }).unread, undefined, how);
    release();
    await settled();
    await band.tick();
    assert.deepEqual(band.kept(), before, how);
  }
});

test("redesign fix 2 of the third review: a press on the line \"New to read\" whose document has no tab at the release changes nothing", async () => {
  for (const how of ["replaced", "closed"]) {
    piFiles = { ...DOCS, "/d/c.md": "# New" };
    const band = await start({ fullscreen: true, columns: 90 });
    await band.call("sidecar_show", { path: PLAN_DOC, title: "Two" });
    await band.call("sidecar_show", { path: NOTES_DOC, title: "One" });
    const release = pressAt(band, "New to read: One");
    if (how === "replaced") await band.call("sidecar_show", { path: "/d/c.md", title: "Three", replaces: NOTES_DOC });
    else await band.call("sidecar_tabs", { action: "close", path: NOTES_DOC });
    const before = band.kept();
    release();
    await settled();
    assert.deepEqual(band.kept(), before, how);
    assert.equal(band.window.isOpen(), false, how);
  }
});

test("redesign fix 2 of the third review: a link to a version and a row of + read no other document when the tab goes before the release", async () => {
  piFiles = { ...DOCS, "/d/c.md": "# New" };
  const linked = await windowed({ columns: 90 });
  await linked.call("sidecar_show", { path: "/d/c.md", title: "Other" });
  await linked.call("sidecar_show", { path: PLAN_DOC, title: "One" });
  await linked.call("sidecar_show", { path: NOTES_DOC, title: "Two", replaces: PLAN_DOC });
  const x = linked.lines()[1]!.indexOf("Open version 1");
  assert.ok(x >= 0, linked.lines()[1]);
  linked.mouse({ type: "press", button: "left", x, y: 1 });
  await linked.call("sidecar_tabs", { action: "close", path: NOTES_DOC });
  const before = linked.kept();
  assert.notEqual((before?.tabs[0] as { unread?: number }).unread, undefined);
  linked.mouse({ type: "click", button: "left", x, y: 1 });
  await settled();
  assert.deepEqual(linked.kept(), before);
  // A row of "+" opens the file that it names, and the round that replaced it stays unread.
  const listed = await windowed({ columns: 90, cwd: `/home/u/project-${++projects}` });
  await listed.call("sidecar_show", { path: NOTES_DOC, title: "One" });
  const read = await storeRead(listed);
  listed.press("+");
  await read.landed();
  const y = listed.lines().findIndex((line) => line.startsWith("One"));
  assert.ok(y > 0);
  listed.mouse({ type: "press", button: "left", x: 1, y });
  await listed.call("sidecar_show", { path: "/d/c.md", title: "Three", replaces: NOTES_DOC });
  listed.mouse({ type: "click", button: "left", x: 1, y });
  await settled();
  const three = listed.kept()?.tabs.find((one) => (one as { path: string }).path === "/d/c.md") as { unread?: number };
  assert.notEqual(three.unread, undefined);
});

// The moving icons of the band.

// The icon of the row `name` with its style.
const iconOf = (band: Awaited<ReturnType<typeof start>>, name: string) => {
  const line = band.lines().find((one) => one.includes(name)) ?? "";
  return line.slice(line.indexOf("│ </>") + "│ </>".length, line.indexOf(name)).replace(/<warning><b>$/, "").trim();
};

test("Frames: the icon of a row in progress has the frames of quiet mode in Pi, a new one each 80 ms, in purple, and each row is in step", async () => {
  const band = await start({ files: { "a.md": "# A\n- [~] One\n- [~] Two\n" }, columns: 60, theme: marked, isMoving: true });
  const drawn: string[] = [];
  for (let at = 0; at < 11; at++) {
    band.moves.now = 8000 + 80 * at;
    drawn.push(iconOf(band, "One"));
    assert.equal(band.moves.wait?.ms, 80);
    band.moves.now += 79;
    assert.equal(iconOf(band, "One"), drawn.at(-1));
    assert.equal(iconOf(band, "Two"), drawn.at(-1));
    // The next draw comes with the next frame.
    assert.equal(band.moves.wait?.ms, 1);
  }
  assert.deepEqual(drawn, [..."⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏⠋"].map((text) => `<#ca80ff>${text}</>`));
});

test("Block: the icon of a row that needs the person is a dark ▲ on a yellow block and a yellow ▲, bold, each for 600 ms; with only such rows the band draws again each 600 ms", async () => {
  const band = await start({ files: { "a.md": "# A\n- [!] Ask\n- [ ] Open\n" }, columns: 60, theme: marked, isMoving: true });
  const [block, yellow] = ["<bg warning><#1a1a1a><b>▲</></></>", "<warning><b>▲</></>"];
  const drawn: [string, number | undefined][] = [];
  for (const now of [0, 599, 600, 1000, 1199, 1200]) {
    band.moves.now = now;
    drawn.push([iconOf(band, "Ask"), band.moves.wait?.ms]);
    // The name and the status do not flash.
    const line = band.lines()[1]!;
    for (const text of ["Ask", "needs-you"]) assert.ok(line.includes(`<warning><b>${text}</></>`), line);
  }
  assert.deepEqual(drawn, [[block, 600], [block, 1], [yellow, 600], [yellow, 200], [yellow, 1], [block, 600]]);
});

test("Same cells: each frame of the band has the same lines except the icons, also above a question, and a frame reads no file", async () => {
  const band = await start({ files: { "a.md": "# A\n- [~] One :: a-one\n- [!] Two :: a-two\n- [ ] Three\n" }, columns: 60, isMoving: true });
  const linesAt = (now: number) => {
    band.moves.now = now;
    return band.lines();
  };
  const first = linesAt(0);
  band.write("a.md", "# A\n- [x] One\n");
  for (const isDialog of [false, true]) {
    if (isDialog) band.dialog();
    for (let now = 80; now < 1200; now += 80) {
      const lines = linesAt(now);
      assert.notEqual(lines[1], first[1]);
      assert.deepEqual(lines.map((line) => line.replace(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/, "⠋")), first);
      if (now % 800 === 720) now += 80;
    }
  }
});

test("Rest: a timer of the band runs only while an icon on the screen moves, and it draws one frame", async () => {
  const files = { "a.md": "# A\n- [~] One\n- [ ] Two\n" };
  const band = await start({ files, columns: 60, isMoving: true });
  band.lines();
  const { renders } = band.tui;
  // A second draw ends the timer of the first draw: one timer runs.
  const [before] = band.moves.waits;
  band.lines();
  band.lines();
  assert.equal(band.moves.waits.length, 1);
  assert.notEqual(band.moves.wait, before);
  band.moves.wait?.callback();
  assert.equal(band.tui.renders, renders + 1);
  // No moving row.
  band.write("a.md", "# A\n- [ ] One\n- [-] Two\n- [x] Three\n");
  await band.tick();
  band.lines();
  assert.equal(band.moves.wait, undefined);
  // Back, then a hidden band, then a shown band.
  band.write("a.md", files["a.md"]);
  await band.tick();
  band.lines();
  assert.equal(band.moves.wait?.ms, 40);
  await band.command();
  assert.deepEqual([band.lines(), band.moves.wait], [[], undefined]);
  await band.command();
  band.lines();
  assert.equal(band.moves.wait?.ms, 40);
  // The full window is open.
  const closed = band.command("", "sidecar");
  await settled();
  assert.equal(band.window.isOpen(), true);
  assert.deepEqual([band.lines(), band.moves.wait], [[], undefined]);
  band.window.key("escape");
  await closed;
  band.lines();
  assert.equal(band.moves.wait?.ms, 40);
  // The end of the session ends the timer, and a late draw starts none.
  await band.stop();
  assert.equal(band.moves.wait, undefined);
  band.lines();
  assert.equal(band.moves.wait, undefined);
});

test("Rest: a moving row that is not in the visible part of the band runs no timer; the wheel brings it into view and starts the timer", async () => {
  const band = await start({ files: { "a.md": inProgress([30]) }, rows: 14, columns: 60, fullscreen: true, isMoving: true });
  assert.ok(!band.lines().some((line) => line.includes("Task 30")));
  assert.equal(band.moves.wait, undefined);
  for (let at = 0; at < 30; at++) {
    band.wheel(3);
    band.lines();
  }
  assert.ok(band.lines().some((line) => line.includes("Task 30")));
  assert.equal(band.moves.wait?.ms, 40);
});

// The tasks of a band with two moving icons. In fullscreen mode, Pi cuts the end of the band, and in regular mode, the start of the
// band goes above the screen: so the order changes.
const cutTasks = (fullscreen: boolean, tasks: string[]) => ({ "a.md": `# A\n${(fullscreen ? tasks : tasks.toReversed()).map((task) => `- ${task}\n`).join("")}` });

test("Rest: a moving icon that Pi cuts off for the prompt runs no timer, and it starts again when its row comes back; with a second icon, the time is the time of the icon on the screen", async () => {
  for (const fullscreen of [true, false]) {
    const band = await start({ files: cutTasks(fullscreen, ["[ ] One", "[!] Two", "[ ] Three", "[~] Four"]), columns: 60, theme: marked, fullscreen, isMoving: true });
    band.moves.now = 8000;
    for (const [rows, ms] of [[6, 80], [5, 80], [4, 400], [3, 400], [2, undefined], [0, undefined], [2, undefined], [3, 400], [5, 80]] as const) {
      band.moves.rows = rows;
      band.lines();
      assert.deepEqual(band.moves.waits.map((wait) => wait.ms), ms === undefined ? [] : [ms], `${fullscreen} ${rows}`);
    }
  }
});

test("Rest: an icon off the screen stands still in each draw while an icon on the screen moves, and it follows the clock again when its row comes back", async () => {
  for (const fullscreen of [true, false]) {
    const band = await start({ files: cutTasks(fullscreen, ["[~] Shown", "[ ] Two", "[~] Hidden ำ\ttask"]), columns: 60, fullscreen, isMoving: true });
    const signs = () => ["Shown", "Hidden"].map((name) => band.lines().find((line) => line.includes(name))?.[2]);
    band.moves.now = 8000;
    assert.deepEqual(signs(), ["⠋", "⠋"]);
    band.moves.rows = 3;
    for (const shown of "⠙⠹⠸") {
      band.moves.now += 80;
      assert.deepEqual(signs(), [shown, "⠙"]);
      assert.equal(band.moves.wait?.ms, 80);
    }
    // The first paint with the row has its old frame, and the next draw comes at once.
    band.moves.rows = 5;
    band.lines();
    assert.equal(band.moves.wait?.ms, 0);
    assert.deepEqual(signs(), ["⠸", "⠸"]);
    assert.equal(band.moves.wait?.ms, 80);
  }
});

test("Rest: a text in the prompt that looks like a row with a moving icon starts no timer, and a band with no moving icon does not read the screen", async () => {
  for (const fullscreen of [true, false]) {
    const band = await start({ files: cutTasks(fullscreen, ["[ ] One", "[~] Two"]), columns: 60, theme: marked, fullscreen, isMoving: true });
    band.moves.rows = 2;
    band.moves.below = band.lines().map((line) => line.replace(/<[^<>]*>/g, ""));
    band.lines();
    assert.deepEqual(band.moves.waits, []);
    band.moves.rows = 4;
    band.lines();
    assert.equal(band.moves.waits.length, 1);
    band.write("a.md", "# A\n- [ ] One\n- [x] Two\n");
    await band.tick();
    const { reads } = band.moves;
    band.lines();
    assert.deepEqual([band.moves.waits, band.moves.reads], [[], reads]);
  }
});

test("Rest: a draw that Pi does not paint keeps the timer for the frame on the screen", async () => {
  const band = await start({ files: { "a.md": "# A\n- [~] One\n" }, columns: 60, isMoving: true });
  band.moves.now = 8000;
  band.lines();
  band.moves.now += 90;
  band.measure();
  assert.deepEqual(band.moves.waits.map((wait) => wait.ms), [0]);
});

test("Block: a draw that starts before the end of a frame and ends after it asks for the next frame at once", async () => {
  const band = await start({ files: { "a.md": "# A\n- [!] Ask\n" }, columns: 60, theme: marked, isMoving: true });
  Object.assign(band.moves, { now: 599, cost: 2 });
  const block = iconOf(band, "Ask");
  assert.equal(band.moves.wait?.ms, 0);
  assert.notEqual(iconOf(band, "Ask"), block);
  assert.equal(band.moves.wait?.ms, 597);
});

test("Press: a press on the moving icon of a row opens the plan of that row, also after a new frame between the press and the release", async () => {
  piFiles = { "/d/a.md": "# Plan A", "/d/b.md": "# Plan B", "/d/c.md": "# Plan C" };
  const row = (name: string, mark: string) => `- [${mark}] Request ${name}\n    plan: /d/${name.toLowerCase()}.md\n`;
  for (const [name, sign] of [["A", /⠋|⠙/], ["B", /▲/]] as const) {
    const band = await start({ files: { "0.md": `# Dispatch\n${row("C", " ")}${row("A", "~")}${row("B", "!")}` }, fullscreen: true, columns: 120, isMoving: true });
    band.moves.now = 8000;
    const before = band.lines();
    const y = before.findIndex((line) => line.includes(`Request ${name}`));
    const x = before[y]!.search(sign);
    assert.equal(x, 2);
    assert.deepEqual(band.mouse({ type: "press", button: "left", x, y }), { handled: true, render: false });
    band.moves.now += 80;
    assert.notDeepEqual(band.lines(), before);
    assert.deepEqual(band.mouse({ type: "click", button: "left", x, y }), { handled: true, render: true });
    await settled();
    assert.equal(band.kept()?.shown, `/d/${name.toLowerCase()}.md`);
  }
});

// The band on the screens of the installed Pi, with the styles as codes of a terminal: 200 rows of transcript, the prompt with
// `draft`, and a footer of 2 rows. The timers and the time are real.
const coded = {
  ...plain,
  fg: (color: string, text: string) => `\x1b[3${named(color).length % 8}m${text}\x1b[39m`,
  bold: (text: string) => `\x1b[1m${text}\x1b[22m`,
  style: (text: string) => `\x1b[38;2;1;2;3m${text}\x1b[39m`,
};

async function onScreen(fullscreen: boolean, tasks: string[], rows: number, draft: string[]) {
  const real = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: pathToFileURL(installed as string).href };
      const source = modules.get(specifier);
      if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
      return next(specifier, context);
    },
  });
  const { default: withPi } = await import("../pi/sidecar/index.ts?installed-rest");
  real.deregister();
  const tuiPackage = await import(pathToFileURL(installed as string).href);
  const { createChatViewport } = await import(pathToFileURL(join(packages, "pi-coding-agent", "dist", "modes", "interactive", "chat-viewport.js")).href);
  const band = await start({ files: cutTasks(fullscreen, tasks), columns: 80, rows, theme: coded, fullscreen, extension: withPi, isMoving: true });
  band.moves.isHeld = false;
  const sizes = { columns: 80, rows };
  const part = (lines: () => string[]) => ({ render: lines, invalidate() {} });
  const parts = {
    document: part(() => Array(200).fill("transcript")), pendingMessages: part(() => []), status: part(() => []), widgetsAbove: part(() => ["", ...band.lines()]),
    editor: part(() => ["─", ...draft, "─"]), widgetsBelow: part(() => []), footer: part(() => ["footer", "footer"]),
  };
  let written = "";
  let type = (_input: string) => {};
  const methods: Record<string, unknown> = { write: (text: string) => { written += text; }, start: (onInput: typeof type) => { type = onInput; } };
  const terminal = new Proxy(sizes, { get: (target, name) => (name in target ? target[name as "rows"] : (methods[String(name)] ?? (() => {}))) });
  const screen = new tuiPackage[fullscreen ? "TuiAltScreen" : "TuiMainScreen"](terminal, false, AGENT);
  if (fullscreen) screen.setLayoutRoot(createChatViewport(parts).root);
  else for (const one of Object.values(parts)) screen.addChild(one);
  Object.assign(band.tui, {
    terminal: sizes,
    getScreenLines: () => screen.getScreenLines(),
    captureRenderState: () => screen.captureRenderState(),
    requestRender() { this.renders++; screen.requestRender(); },
  });
  // What Pi writes in `ms` milliseconds: the clears of the scrollback and the rows of the transcript, the frames that the band asks
  // for, and whether the text of `name` is there.
  const look = async (ms: number, work: () => void = () => {}) => {
    written = "";
    const before = band.tui.renders;
    work();
    await new Promise((resolve) => setTimeout(resolve, ms));
    return { clears: written.split("\x1b[3J").length - 1, transcript: written.split("transcript").length - 1, frames: band.tui.renders - before, isWritten: (name: string) => written.includes(name) };
  };
  screen.start();
  await look(50, () => screen.renderNow());
  return {
    screen, sizes, look,
    type: (input: string) => type(input),
    async stop() {
      await band.stop();
      screen.stop();
    },
  };
}

// A draft of 5 rows leaves 3 rows of 12 for the band. In fullscreen mode, a row of the draft with each frame of the icon is in the
// place of the hidden row of the band. Pi paints the tab and the Thai letter of a task in its own form.
for (const fullscreen of [true, false]) {
  const mode = fullscreen ? "fullscreen" : "regular";
  test(`Rest: with the ${mode} screen of the installed Pi, an icon off the screen writes nothing, clears no scrollback and writes no transcript again, with a visible icon, with pasted text and while a person types`, { skip: installed ? false : "no installed Pi" }, async () => {
    const scenes = { both: ["[~] Shown ำ\ttask", "[ ] Two", "[ ] Three", "[~] Hidden"], hidden: ["[ ] One", "[ ] Two", "[ ] Three", "[~] Hidden"] };
    for (const [scene, tasks] of Object.entries(scenes)) {
      const draft = [...Array(4).fill("│ ⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏ Pasted task │"), "draft"];
      const { screen, sizes, look, stop } = await onScreen(fullscreen, tasks, 12, draft);
      try {
        const still = await look(500);
        assert.deepEqual([still.clears, still.transcript, still.isWritten("Hidden")], [0, 0, false], scene);
        assert.deepEqual([still.frames > 2, still.isWritten("Shown")], scene === "both" ? [true, true] : [false, false], scene);
        if (scene === "hidden") assert.equal(still.frames, 0);
        for (const letter of "abcde") {
          const typed = await look(85, () => {
            draft[4] += letter;
            screen.requestRender();
          });
          assert.deepEqual([typed.clears, typed.transcript, typed.isWritten(draft[4]!)], [0, 0, true], scene);
        }
        // With more rows the line comes back, and its icon moves.
        await look(150, () => {
          sizes.rows = 20;
          screen.requestRender();
        });
        const back = await look(500);
        assert.deepEqual([back.clears, back.transcript, back.frames > 2, back.isWritten("Hidden")], [0, 0, true, true], scene);
      } finally {
        await stop();
      }
    }
  });
}

// The band has the rows 13 to 18 of 24, and its title is the first of them. The selections are [first column, row, last column, row].
for (const [name, fullscreen, selection] of [
  ["a dialog over a part of the title, fullscreen", true, undefined],
  ["a dialog over a part of the title, regular", false, undefined],
  ["a selection over the title", true, [5, 14, 12, 14]],
  ["a selection over the name of the moving row", true, [5, 15, 10, 15]],
  ["a selection from before the icon of the moving row", true, [2, 15, 10, 15]],
  ["a selection over the whole band", true, [1, 14, 80, 19]],
] as const) {
  test(`Rest: with the screen of the installed Pi, a moving icon that shows goes on under ${name}`, { skip: installed ? false : "no installed Pi" }, async () => {
    const { screen, look, type, stop } = await onScreen(fullscreen, ["[~] Moving", "[ ] Two", "[ ] Three", "[ ] Four"], 24, [""]);
    try {
      const change = await look(150, () => {
        if (selection) {
          const [x, y, toX, toY] = selection;
          type(`\x1b[<0;${x};${y}M`);
          type(`\x1b[<32;${toX};${toY}M`);
        } else screen.showOverlay({ render: () => Array(4).fill("dialog".padEnd(20)), invalidate() {} }, { width: 20, anchor: "center" });
      });
      assert.ok(change.isWritten(selection ? "\x1b[7m" : "dialog"));
      const { frames, clears, isWritten } = await look(500);
      assert.deepEqual([frames > 2, clears, isWritten("Moving")], [true, 0, true]);
    } finally {
      await stop();
    }
  });
}

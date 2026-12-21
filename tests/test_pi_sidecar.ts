// Run: node --test tests/test_pi_sidecar.ts
// The band of the Pi extension pi/sidecar, through the registered extension: its events, its widget, its keys and its
// command. Only the Pi packages are stubbed. The lists are real files in a temporary Pi agent folder.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

// The width of a text is its code points: it differs from cellsOf of the library for a combining mark, as the
// visibleWidth of Pi does. A test below also loads the visibleWidth of an installed Pi.
// The key events of the tests: a key name, a key name with ":repeat" for a held key, and with ":release" for the release
// that a terminal with the Kitty keyboard protocol reports.
const modules = new Map([
  ["@earendil-works/pi-coding-agent", "export const getAgentDir = () => globalThis.piAgentDir;"],
  ["@earendil-works/pi-tui", `
    export const matchesKey = (data, key) => data.replace(/:(repeat|release)$/, "") === key;
    export const isKeyRelease = (data) => data.endsWith(":release");
    export const visibleWidth = (text) => [...text].length;
  `],
]);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const source = modules.get(specifier);
    if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
    return next(specifier, context);
  },
});
const { default: register } = await import("../pi/sidecar/index.ts");
hooks.deregister();

const AGENT = mkdtempSync(join(tmpdir(), "pi-sidecar-"));
(globalThis as Record<string, unknown>).piAgentDir = AGENT;
process.on("exit", () => rmSync(AGENT, { recursive: true, force: true }));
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
const SHOW = "▸ Show completed";
const HIDE = "▾ Hide completed";
const frameTop = (names: string, control: string, columns: number) =>
  `╭─ ${names} ${"─".repeat(columns - 8 - names.length - control.length)} ${control} ─╮`;
const sideOf = (text: string, columns: number) => `│ ${text}${" ".repeat(columns - 4 - text.length)} │`;
const bottomOf = (columns: number) => `╰${"─".repeat(columns - 2)}╯`;

// The frames that the Claude Code band draws for the same lists (claude plugin test, Claude Code 2.1.353): two lists,
// three lists, and 30 tasks with 9 done. The band has 15 rows, and 7 rows for the 30 tasks.
const CLAUDE_FRAMES: Record<string, { collapsed: string[]; expanded: string[] }> = {
  "two 88": {
    collapsed: [
      "╭─ Tasks 1/3 ── Review notes 0/2 ─────────────────────────────────── ▸ Show completed ─╮",
      "│ ● Draw the task list                                            builder-1 sonnet-5-5 │",
      "│   ● Indented rows                                               builder-1 sonnet-5-5 │",
      "│ □ Review the mod                                                                     │",
      "╰──────────────────────────────────────────────────────────────────────────────────────╯",
    ],
    expanded: [
      "╭─ Tasks 1/3 ── Review notes 0/2 ─────────────────────────────────── ▾ Hide completed ─╮",
      "│ ✔ Read the band API                                            explorer-1 haiku-5-5  │",
      "│   ✔ Find the row limits                                        explorer-1 haiku-5-5  │",
      "│ ● Draw the task list                                           builder-1  sonnet-5-5 │",
      "│   ✔ Frame with names                                           builder-1  sonnet-5-5 │",
      "│   ● Indented rows                                              builder-1  sonnet-5-5 │",
      "│ □ Review the mod                                                                     │",
      "╰──────────────────────────────────────────────────────────────────────────────────────╯",
    ],
  },
  "three 88": {
    collapsed: [
      "╭─ Review notes for PR 1234 0/1 ── +2 ────────────────────────────── ▸ Show completed ─╮",
      "│ □ Check the names                                             review-1 gpt-6.2-astra │",
      "╰──────────────────────────────────────────────────────────────────────────────────────╯",
    ],
    expanded: [
      "╭─ Review notes for PR 1234 0/1 ── +2 ────────────────────────────── ▾ Hide completed ─╮",
      "│ □ Check the names                                             review-1 gpt-6.2-astra │",
      "╰──────────────────────────────────────────────────────────────────────────────────────╯",
    ],
  },
  "thirty 88": {
    collapsed: [
      "╭─ Tasks 9/30 ────────────────────────────────────────────────────── ▸ Show completed ─╮",
      "│ □ Task 10                                                       builder-1 sonnet-5-5 │",
      "│ □ Task 11                                                                            │",
      "│ □ Task 12                                                                            │",
      "│ □ Task 13                                                                            │",
      "│ ↓ 17 more                                                                            │",
      "╰──────────────────────────────────────────────────────────────────────────────────────╯",
    ],
    expanded: [
      "╭─ Tasks 9/30 ────────────────────────────────────────────────────── ▾ Hide completed ─╮",
      "│ ↑ 7 more                                                                             │",
      "│ ✔ Task 8                                                                             │",
      "│ ✔ Task 9                                                                             │",
      "│ □ Task 10                                                       builder-1 sonnet-5-5 │",
      "│ ↓ 20 more                                                                            │",
      "╰──────────────────────────────────────────────────────────────────────────────────────╯",
    ],
  },
  "two 60": {
    collapsed: [
      "╭─ Tasks 1/3 ── Review notes 0/2 ─────── ▸ Show completed ─╮",
      "│ ● Draw the task list                builder-1 sonnet-5-5 │",
      "│   ● Indented rows                   builder-1 sonnet-5-5 │",
      "│ □ Review the mod                                         │",
      "╰──────────────────────────────────────────────────────────╯",
    ],
    expanded: [
      "╭─ Tasks 1/3 ── Review notes 0/2 ─────── ▾ Hide completed ─╮",
      "│ ✔ Read the band API                explorer-1 haiku-5-5  │",
      "│   ✔ Find the row limits            explorer-1 haiku-5-5  │",
      "│ ● Draw the task list               builder-1  sonnet-5-5 │",
      "│   ✔ Frame with names               builder-1  sonnet-5-5 │",
      "│   ● Indented rows                  builder-1  sonnet-5-5 │",
      "│ □ Review the mod                                         │",
      "╰──────────────────────────────────────────────────────────╯",
    ],
  },
  "three 60": {
    collapsed: [
      "╭─ Review notes for PR 1234 0/1 ── +2 ── ▸ Show completed ─╮",
      "│ □ Check the names                 review-1 gpt-6.2-astra │",
      "╰──────────────────────────────────────────────────────────╯",
    ],
    expanded: [
      "╭─ Review notes for PR 1234 0/1 ── +2 ── ▾ Hide completed ─╮",
      "│ □ Check the names                 review-1 gpt-6.2-astra │",
      "╰──────────────────────────────────────────────────────────╯",
    ],
  },
  "thirty 60": {
    collapsed: [
      "╭─ Tasks 9/30 ────────────────────────── ▸ Show completed ─╮",
      "│ □ Task 10                           builder-1 sonnet-5-5 │",
      "│ □ Task 11                                                │",
      "│ □ Task 12                                                │",
      "│ □ Task 13                                                │",
      "│ ↓ 17 more                                                │",
      "╰──────────────────────────────────────────────────────────╯",
    ],
    expanded: [
      "╭─ Tasks 9/30 ────────────────────────── ▾ Hide completed ─╮",
      "│ ↑ 7 more                                                 │",
      "│ ✔ Task 8                                                 │",
      "│ ✔ Task 9                                                 │",
      "│ □ Task 10                           builder-1 sonnet-5-5 │",
      "│ ↓ 20 more                                                │",
      "╰──────────────────────────────────────────────────────────╯",
    ],
  },
};

const plain = { fg: (_color: string, text: string) => text, bold: (text: string) => text, strikethrough: (text: string) => text };
const marked = {
  fg: (color: string, text: string) => `<${color}>${text}</>`,
  bold: (text: string) => `<b>${text}</>`,
  strikethrough: (text: string) => `<s>${text}</>`,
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
};
type Handler = (event: unknown, ctx: unknown) => unknown;
type Widget = { render(width: number): string[]; handleMouse(event: object): unknown };

// A Pi session with the extension. The test gets the band folder from the system prompt, as the agent does, and writes
// `files` there. The test runs the read of each second itself: it awaits the callback of the interval.
async function start(options: Options = {}) {
  const { rows = 30, columns = 88, files = {}, session = true, mode = "tui", theme = plain, cwd = CWD, id = `session-${++sessions}`, others = [], extension = register } = options;
  const handlers = new Map<string, Handler[]>();
  const commands = new Map<string, { description: string; handler: (args: string, ctx: unknown) => Promise<void> }>();
  extension({
    on(name: string, handler: Handler) { handlers.set(name, [...(handlers.get(name) ?? []), handler]); },
    registerCommand(name: string, command: never) { commands.set(name, command); },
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
  const editor = { getText: () => "" };
  let focus: object = editor;
  // Pi puts 1 spacer row before the widgets above the prompt.
  const above = { children: [{ render: () => [""] }] as { render(width: number): string[] }[] };
  const tui = {
    terminal: { rows },
    renders: 0,
    requestRender() { this.renders++; },
    getFocusedComponent: () => focus,
    children: [{ children: [] }, { children: [] }, { children: [] }, above, { children: [editor] }, { children: [] }, { children: [] }],
  };
  const ui = {
    setWidget(_key: string, value: typeof factory) { factory = value; },
    onTerminalInput(handler: typeof input) { input = handler; return () => { input = undefined; }; },
    notify(text: string) { notes.push(text); },
  };
  const ctx = { mode, cwd, ui, sessionManager: { getSessionFile: () => (session ? join(AGENT, `${id}.jsonl`) : undefined), getSessionId: () => id } };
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
  if (widget) above.children.push(widget, ...others.map((count) => ({ render: () => Array(count).fill("other") })));
  const stop = async (reason = "quit") => {
    const realClear = globalThis.clearInterval;
    globalThis.clearInterval = ((one: unknown) => cleared.push(one)) as never;
    try {
      await emit("session_shutdown", { reason });
    } finally {
      globalThis.clearInterval = realClear;
    }
  };
  return {
    folder, prompt, notes, tui, emit, cleared, stop, write, interval,
    hasWidget: () => widget !== undefined, hasInput: () => input !== undefined, hasReader: () => reader !== undefined,
    lines: () => widget?.render(columns) ?? [],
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
    dialog() { focus = {}; },
    prompt_() { focus = editor; },
    async command(args = "") {
      await commands.get("band")?.handler(args, ctx);
      return notes.at(-1);
    },
  };
}

test("the band draws the lists as the Claude Code band at 88 and 60 columns", async () => {
  const fixtures: Record<string, [Record<string, string>, number]> = {
    two: [{ "tasks.md": TASKS, "x-review.md": REVIEW }, 30],
    three: [THREE, 30],
    thirty: [{ "tasks.md": thirty(9, { 10: "builder-1 (sonnet-5-5)" }) }, 14],
  };
  for (const columns of [88, 60]) {
    for (const [name, [files, rows]] of Object.entries(fixtures)) {
      const band = await start({ files, rows, columns });
      const expected = CLAUDE_FRAMES[`${name} ${columns}`]!;
      assert.deepEqual(band.lines(), expected.collapsed, `${name} ${columns}`);
      assert.deepEqual(band.press(SHOW), { handled: true, render: true });
      assert.deepEqual(band.lines(), expected.expanded, `${name} ${columns} expanded`);
    }
  }
});

test("the name in view is bold, the other names are dim; +1 puts list 3 in view, a second press list 2", async () => {
  const styled = await start({ files: { "tasks.md": TASKS, "x-review.md": REVIEW }, columns: 57, theme: marked });
  const top = styled.lines()[0]!;
  assert.match(top, /<b>Tasks 1\/3<\/>/);
  assert.match(top, /<dim>Review notes 0\/2<\/>/);
  assert.match(top, /<dim>▸ Show completed<\/>/);
  assert.match(styled.lines()[1]!, /<warning><b>●<\/><\/> <warning><b>Draw the task list<\/><\/>/);
  const band = await start({ files: THREE, columns: 95 });
  assert.equal(band.lines()[0], "╭─ Review notes for PR 1234 0/1 ── Questions to the builder 1/3 ── +1 ───── ▸ Show completed ─╮");
  band.press("+1");
  assert.equal(band.lines()[0], frameTop("Review notes for PR 1234 0/1 ── Answers from the builder 0/1 ── +1", SHOW, 95));
  band.press("+1");
  assert.equal(band.lines()[0], "╭─ Review notes for PR 1234 0/1 ── Questions to the builder 1/3 ── +1 ───── ▸ Show completed ─╮");
  // A press on the frame or in the body goes on to Pi, which selects text there.
  assert.equal(band.mouse({ type: "press", button: "left", x: 1, y: 0 }), undefined);
  assert.equal(band.mouse({ type: "press", button: "left", x: 4, y: 1 }), undefined);
  band.press("Review notes");
  assert.equal(band.lines()[1], sideOf("□ Check the names".padEnd(68) + " review-1 gpt-6.2-astra", 95));
});

test("a list file that names a plan draws the rows of the plan section; a change of the plan shows at the next read", async () => {
  const plan = join(AGENT, "plan-demo.md");
  writeFileSync(plan, PLAN_TEXT);
  const band = await start({ files: { "tasks-demo.md": `# Band demo\nplan: ${plan}\n- [ ] Own row of the list file\n` }, columns: 60 });
  assert.deepEqual(band.lines().slice(1, -1), [
    sideOf("● T2 Pane".padEnd(35) + "builder-pane opus-5-5", 60),
    sideOf("□ T3 Table".padEnd(35) + "builder-pane opus-5-5", 60),
  ]);
  band.press(SHOW);
  const r = (mark: string, task: string, agent: string, model: string, lead = "") =>
    `│ ${lead}${mark} ${task.padEnd(28 - lead.length)} ${agent.padEnd(13)} ${model.padEnd(11)} │`;
  assert.deepEqual(band.lines(), [
    frameTop("Band demo 1/3", HIDE, 60),
    r("✔", "T1 Band", "builder-band", "opus-5-5"),
    r("✔", "Review round 1", "review-band-1", "gpt-6.1-sol", "  "),
    r("●", "T2 Pane", "builder-pane", "opus-5-5"),
    r("□", "T3 Table", "builder-pane", "opus-5-5"),
    bottomOf(60),
  ]);
  writeFileSync(plan, PLAN_TEXT.replace("- [~] T2 Pane", "- [x] T2 Pane"));
  const renders = band.tui.renders;
  // The read runs each second.
  assert.equal(band.interval, 1000);
  await band.tick();
  assert.equal(band.lines()[3], r("✔", "T2 Pane", "builder-pane", "opus-5-5"));
  assert.match(band.lines()[0]!, /Band demo 2\/3/);
  assert.equal(band.tui.renders, renders + 1);
});

test("/band hides the band and shows it again; with an argument or with no list it changes nothing", async () => {
  const band = await start({ files: { "tasks.md": REVIEW }, columns: 60 });
  assert.equal(await band.command("now"), "sidecar: the command /band takes no argument.");
  assert.equal(band.lines().length, 4);
  assert.equal(await band.command(), "sidecar: the band is hidden. A new list, a new document, or /band shows it again.");
  assert.deepEqual(band.lines(), []);
  assert.equal(band.wheel(1), undefined);
  assert.equal(band.key("shift+pageDown"), undefined);
  assert.equal(await band.command(), "sidecar: the band is shown.");
  assert.equal(band.lines().length, 4);
  const empty = await start({ columns: 60 });
  assert.equal(await empty.command(), "sidecar: there is no task list.");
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
  assert.equal(band.lines()[0], frameTop("A 0/1 ── B 0/1", SHOW, 60));
});

test("hidden, and a file with only its title gets its first task line: the band shows", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a\n", "b.md": "# B\n" }, columns: 60 });
  await band.command();
  await band.tick();
  assert.deepEqual(band.lines(), []);
  band.write("b.md", "# B\n- [ ] b\n");
  await band.tick();
  assert.equal(band.lines()[0], frameTop("A 0/1 ── B 0/1", SHOW, 60));
});

test("the list in view closes when its last task is done, also with Show completed on, and the next list shows", async () => {
  const band = await start({ files: { "a.md": "# A\n- [x] a1\n- [ ] a2\n", "b.md": "# B\n- [ ] b1\n" }, columns: 40 });
  band.press(SHOW);
  band.write("a.md", "# A\n- [x] a1\n- [x] a2\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("B 0/1", HIDE, 40), sideOf("□ b1", 40), bottomOf(40)]);
});

test("with the only list finished there is no band and no list for /band; an added open task shows the list again", async () => {
  const band = await start({ files: { "a.md": "# A\n- [x] a1\n" }, columns: 40 });
  assert.deepEqual(band.lines(), []);
  assert.equal(await band.command(), "sidecar: there is no task list.");
  band.write("a.md", "# A\n- [x] a1\n- [ ] a2\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("A 1/2", SHOW, 40), sideOf("□ a2", 40), bottomOf(40)]);
});

test("a removed list file leaves the band at the next read, and the list after it comes into view", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] a1\n", "b.md": "# B\n- [ ] b1\n" }, columns: 40 });
  band.remove("a.md");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("B 0/1", SHOW, 40), sideOf("□ b1", 40), bottomOf(40)]);
});

// 21 open tasks in a body of 5 lines (band of 7 rows): Task 10 to Task 30.
const OPEN_21 = { "tasks.md": thirty(9) };
const PART_START = ["□ Task 10", "□ Task 11", "□ Task 12", "□ Task 13", "↓ 17 more"];
const body = (texts: string[]) => texts.map((text) => sideOf(text, 60));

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
  const band = await start({ files: { ...OPEN_21, "x-review.md": REVIEW }, rows: 14, columns: 60 });
  band.lines();
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.equal(band.key("shift+pageDown:release"), undefined);
  assert.match(band.lines()[1]!, /↑ 3 more/);
  assert.deepEqual(band.key("shift+pageDown:repeat"), { consume: true });
  assert.match(band.lines()[1]!, /↑ 6 more/);
  assert.deepEqual(band.key("alt+]"), { consume: true });
  assert.equal(band.key("alt+]:release"), undefined);
  assert.equal(band.key("alt+[:release"), undefined);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Check the names", "□ Check the colors"]));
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
test("alt+] and alt+[ put the next and the list before in view, at the part around the task in focus", async () => {
  const band = await start({ files: { ...OPEN_21, "x-review.md": REVIEW }, rows: 14, columns: 60 });
  band.lines();
  band.wheel(5);
  assert.deepEqual(band.key("alt+]"), { consume: true });
  assert.match(band.lines()[0]!, /Tasks 9\/30 ── .*Review notes 0\/2/);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Check the names", "□ Check the colors"]));
  assert.deepEqual(band.key("alt+]"), { consume: true });
  band.key("alt+[");
  assert.deepEqual(band.lines().slice(1, -1), body(PART_START));
});

test("a tab switch after a scroll shows the part around the task in focus again", async () => {
  // Task 15 is in progress: the part starts 2 rows above it.
  const band = await start({ files: { "tasks.md": thirty(9).replace("- [ ] Task 15", "- [~] Task 15"), "x-review.md": REVIEW }, rows: 14, columns: 60 });
  const focus = body(["↑ 3 more", "□ Task 13", "□ Task 14", "● Task 15", "↓ 15 more"]);
  assert.deepEqual(band.lines().slice(1, -1), focus);
  band.wheel(-3);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 10", "□ Task 11", "□ Task 12", "□ Task 13", "↓ 17 more, 1 in progress"]));
  band.press("Review notes");
  band.lines();
  band.press("Tasks 9/30");
  assert.deepEqual(band.lines().slice(1, -1), focus);
  band.wheel(-3);
  band.key("alt+]");
  band.lines();
  band.key("alt+[");
  assert.deepEqual(band.lines().slice(1, -1), focus);
  // alt+[ at the first list keeps its scroll.
  band.wheel(-3);
  assert.deepEqual(band.key("alt+["), { consume: true });
  assert.match(band.lines()[1]!, /□ Task 10/);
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
test("with no session file (pi --no-session) there is no band folder, no band and no prompt line; in print mode there is no band", async () => {
  const none = await start({ session: false });
  assert.equal(none.folder, undefined);
  assert.equal(none.hasWidget(), false);
  assert.equal(none.hasInput(), false);
  assert.equal(none.hasReader(), false);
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
test("Pi gets the skill tasks from the one copy in the mod", async () => {
  const band = await start();
  const [found] = (await band.emit("resources_discover", { cwd: CWD, reason: "startup" })) as { skillPaths: string[] }[];
  assert.equal(found?.skillPaths.length, 1);
  const skill = join(found!.skillPaths[0]!, "SKILL.md");
  assert.equal(skill, join(import.meta.dirname, "..", "mods", "sidecar", "skills", "tasks", "SKILL.md"));
  // A checkout with CRLF line ends gives the same text.
  const text = readFileSync(skill, "utf8").replace(/\r\n/g, "\n");
  assert.match(text, /^---\nname: tasks\n/);
  assert.match(text, /\n## Pi\n/);
});

// A list of 30 tasks; `doing` are the tasks in progress.
const inProgress = (doing: number[]) => ["# Tasks", ...Array.from({ length: 30 }, (_, at) => `- [${doing.includes(at + 1) ? "~" : " "}] Task ${at + 1}`)].join("\n");
const cells = (line: string) => [...line].length;

test("in a band of 24 and of 18 columns each line keeps its borders, as in the Claude Code band (C30)", async () => {
  const wide = await start({ files: { "list.md": inProgress([1, 30]) }, rows: 10, columns: 24 });
  wide.press("▸");
  assert.deepEqual(wide.lines(), [
    frameTop("Tasks 0/30", "▾", 24),
    `│ ● Task 1${" ".repeat(12)} │`,
    `│ □ Task 2${" ".repeat(12)} │`,
    "│ ↓ 28 more, 1 in pro… │",
    bottomOf(24),
  ]);
  const narrow = await start({ files: { "list.md": inProgress([30]) }, rows: 10, columns: 18 });
  narrow.press("▸");
  assert.deepEqual(narrow.lines(), ["╭─ T… 0/30 ── ▾ ─╮", "│ ↑ 28 more      │", "│ □ Task 29      │", "│ ● Task 30      │", bottomOf(18)]);
});

test("at 18 columns a second list and a deep row keep each line in the terminal width, also at a redraw", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] Alpha\n" }, columns: 18 });
  assert.ok(band.lines().every((line) => cells(line) <= 18));
  band.write("b.md", `# B\n- [ ] Beta\n${"  ".repeat(12)}- [~] Deep row :: agent (model)\n`);
  await band.tick();
  for (const line of band.lines()) assert.ok(cells(line) <= 18, line);
  assert.match(band.lines()[0]!, /^╭─ .*─╮$/);
  band.key("alt+]");
  const lines = band.lines();
  assert.equal(lines.length, 4);
  for (const line of lines) assert.ok(cells(line) <= 18, line);
  for (const width of [1, 3, 5]) {
    const tiny = await start({ files: { "a.md": "# A\n- [ ] Alpha\n" }, columns: width });
    for (const line of tiny.lines()) assert.ok(cells(line) <= width, `${width}: ${line}`);
  }
});

test("a click keeps the list of its press: a list removed or added before the click does not change it", async () => {
  const three = { "a.md": "# a\n- [ ] task a\n", "b.md": "# b\n- [ ] task b\n", "c.md": "# c\n- [ ] task c\n" };
  const removed = await start({ files: three });
  const x = removed.lines()[0]!.indexOf("c 0/1");
  assert.deepEqual(removed.mouse({ type: "press", button: "left", x, y: 0 }), { handled: true, render: false });
  removed.remove("a.md");
  await removed.tick();
  removed.lines();
  assert.deepEqual(removed.mouse({ type: "click", button: "left", x, y: 0 }), { handled: true, render: true });
  assert.match(removed.lines()[1]!, /task c/);
  const added = await start({ files: { "a.md": three["a.md"], "c.md": three["c.md"] } });
  const at = added.lines()[0]!.indexOf("c 0/1");
  added.mouse({ type: "press", button: "left", x: at, y: 0 });
  added.write("b.md", three["b.md"]);
  await added.tick();
  added.lines();
  added.mouse({ type: "click", button: "left", x: at, y: 0 });
  assert.match(added.lines()[1]!, /task c/);
  // A list that goes away between the press and the click: the click changes nothing.
  const gone = await start({ files: three });
  const cx = gone.lines()[0]!.indexOf("c 0/1");
  gone.mouse({ type: "press", button: "left", x: cx, y: 0 });
  gone.remove("c.md");
  await gone.tick();
  assert.deepEqual(gone.mouse({ type: "click", button: "left", x: cx, y: 0 }), { handled: true, render: true });
  assert.match(gone.lines()[1]!, /task a/);
});

test("/reload keeps the list in view, Show completed and the hide of the same session", async () => {
  const files = { "a.md": "# A\n- [x] a1\n- [ ] a2\n", "b.md": "# B\n- [x] b1\n- [ ] b2\n" };
  const first = await start({ files, id: "reloaded", columns: 40 });
  first.press("B 1/2");
  first.press("▸ Show");
  await first.stop("reload");
  const second = await start({ id: "reloaded", columns: 40 });
  assert.deepEqual(second.lines(), [frameTop("A 1/2 ── B 1/2", HIDE, 40), sideOf("✔ b1", 40), sideOf("□ b2", 40), bottomOf(40)]);
  await second.command();
  await second.stop("reload");
  const third = await start({ id: "reloaded", columns: 40 });
  assert.deepEqual(third.lines(), []);
  assert.equal(await third.command(), "sidecar: the band is shown.");
  // Another session starts with the first list and Show completed off.
  const other = await start({ files, columns: 40 });
  assert.deepEqual(other.lines().slice(0, 2), [frameTop("A 1/2 ── B 1/2", SHOW, 40), sideOf("□ a2", 40)]);
});


// A long Burmese task and a long English task, each with an agent and a model.
const LONG = [
  "# A",
  "- [ ] မြန်မာ language support and testing for labels in the plan table and dialog :: builder (opus-5-5)",
  "- [ ] English language support and testing for labels in the plan table and dialog :: builder (opus-5-5)",
  "",
].join("\n");

// The column where the agent of a row starts, with the measure `widthOf`, and the text from there to the border.
function columnsAfterTask(line: string, widthOf: (text: string) => number) {
  const at = line.lastIndexOf(" builder") + 1 || line.lastIndexOf(" build") + 1;
  return { column: widthOf(line.slice(0, at)), rest: line.slice(at) };
}

const BURMESE = "# မြန်မာ စာရင်း\n- [ ] မြန်မာ\n- [~] မြန်မာ စာ :: agent (model)\n";

test("a Burmese name and task keep each line at the terminal width of Pi, also at a redraw", async () => {
  const band = await start({ files: { "a.md": "# A\n- [ ] English\n" } });
  band.write("a.md", BURMESE);
  await band.tick();
  const lines = band.lines();
  assert.equal(lines.length, 4);
  for (const line of lines) assert.equal(cells(line), 88, line);
  assert.match(lines[1]!, /^│ □ မြန်မာ +│$/);
});

test("a long Burmese task is cut in its own column: the agent and the model keep their columns", async () => {
  for (const columns of [88, 60, 40, 30]) {
    const band = await start({ files: { "a.md": LONG }, columns });
    const [burmese, english] = band.lines().slice(1, 3) as [string, string];
    assert.match(burmese, /^│ □ မြန်မာ .*…/);
    assert.match(english, /^│ □ English .*…/);
    const one = columnsAfterTask(burmese, cells);
    const two = columnsAfterTask(english, cells);
    assert.equal(one.rest, two.rest, `${columns}`);
    assert.equal(one.column, two.column, `${columns}`);
    assert.match(one.rest, /^build/);
    if (columns >= 60) assert.match(one.rest, /^builder opus-5-5 │$/);
    assert.equal(cells(burmese), columns);
  }
});

// The visibleWidth of the installed Pi, when this machine has one: the release that the Pi launcher names in
// install/current-version. CI installs no Pi package.
const install = join(homedir(), ".pi", "agent", "install");
const version = existsSync(join(install, "current-version")) ? readFileSync(join(install, "current-version"), "utf8").trim() : "";
const tuiOf = join(install, "releases", version, "node_modules", "@earendil-works", "pi-tui", "dist", "index.js");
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
    const [burmese, english] = band.lines().slice(1, 3) as [string, string];
    const one = columnsAfterTask(burmese, visibleWidth);
    const two = columnsAfterTask(english, visibleWidth);
    assert.equal(one.rest, two.rest, `${columns}`);
    assert.equal(one.column, two.column, `${columns}`);
    if (columns >= 60) assert.match(one.rest, /^builder opus-5-5 │$/);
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
    assert.match(band.lines()[1]!, /Alpha/);
  }
});

test("a band of 2 body lines in a dialog still pages and scrolls; with no rows it leaves the keys to the dialog", async () => {
  // 20 rows: in a dialog the band has 4 rows, a body of 2 lines.
  const band = await start({ files: OPEN_21, rows: 20, columns: 60 });
  band.dialog();
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Task 10", "↓ 20 more"]));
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

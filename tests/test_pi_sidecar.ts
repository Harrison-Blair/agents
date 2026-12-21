// Run: node --test tests/test_pi_sidecar.ts
// The band of the Pi extension pi/sidecar, through the registered extension: its events, its widget, its keys and its
// command. Only the Pi packages are stubbed. The lists are real files in a temporary Pi agent folder.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const modules = new Map([
  ["@earendil-works/pi-coding-agent", "export const getAgentDir = () => globalThis.piAgentDir;"],
  ["@earendil-works/pi-tui", "export const matchesKey = (data, key) => data === key;"],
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

type Options = { rows?: number; columns?: number; files?: Record<string, string>; session?: boolean; mode?: string; theme?: typeof plain };
type Handler = (event: unknown, ctx: unknown) => unknown;
const timed = new WeakSet<TestContext>();

// A Pi session with the extension: its band folder holds `files`. The clock of the reads is a mock.
async function start(t: TestContext, options: Options = {}) {
  const { rows = 30, columns = 88, files = {}, session = true, mode = "tui", theme = plain } = options;
  if (!timed.has(t)) t.mock.timers.enable({ apis: ["setInterval"] });
  timed.add(t);
  const id = `session-${++sessions}`;
  const folder = join(AGENT, "sidecar", "-home-u-app", id, "band");
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  const handlers = new Map<string, Handler[]>();
  const commands = new Map<string, { description: string; handler: (args: string, ctx: unknown) => Promise<void> }>();
  register({
    on(name: string, handler: Handler) { handlers.set(name, [...(handlers.get(name) ?? []), handler]); },
    registerCommand(name: string, command: never) { commands.set(name, command); },
  } as never);
  const emit = async (name: string, event: unknown = {}) => {
    const results = [];
    for (const handler of handlers.get(name) ?? []) results.push(await handler(event, ctx));
    return results;
  };
  let factory: ((tui: unknown, theme: unknown) => { render(width: number): string[]; handleMouse(event: object): unknown }) | undefined;
  let input: ((data: string) => unknown) | undefined;
  const notes: string[] = [];
  const editor = { getText: () => "" };
  let focus: object = editor;
  const tui = { terminal: { rows }, renders: 0, requestRender() { this.renders++; }, getFocusedComponent: () => focus };
  const ui = {
    setWidget(_key: string, value: typeof factory) { factory = value; },
    onTerminalInput(handler: typeof input) { input = handler; return () => { input = undefined; }; },
    notify(text: string) { notes.push(text); },
  };
  const ctx = { mode, cwd: CWD, ui, sessionManager: { getSessionFile: () => (session ? join(AGENT, `${id}.jsonl`) : undefined), getSessionId: () => id } };
  await emit("session_start", { reason: "startup" });
  const widget = factory?.(tui, theme);
  t.after(() => emit("session_shutdown", { reason: "quit" }));
  return {
    folder, notes, tui, emit, hasWidget: () => widget !== undefined, hasInput: () => input !== undefined,
    lines: () => widget?.render(columns) ?? [],
    write: (name: string, text: string) => writeFileSync(join(folder, name), text),
    remove: (name: string) => rmSync(join(folder, name)),
    // The next read of the band folder, one second later.
    async tick() {
      t.mock.timers.tick(1000);
      await delay(100);
    },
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
    prompt() { focus = editor; },
    async command(args = "") {
      await commands.get("band")?.handler(args, ctx);
      return notes.at(-1);
    },
  };
}

test("the band draws the lists as the Claude Code band at 88 and 60 columns", async (t) => {
  const fixtures: Record<string, [Record<string, string>, number]> = {
    two: [{ "tasks.md": TASKS, "x-review.md": REVIEW }, 30],
    three: [THREE, 30],
    thirty: [{ "tasks.md": thirty(9, { 10: "builder-1 (sonnet-5-5)" }) }, 14],
  };
  for (const columns of [88, 60]) {
    for (const [name, [files, rows]] of Object.entries(fixtures)) {
      const band = await start(t, { files, rows, columns });
      const expected = CLAUDE_FRAMES[`${name} ${columns}`]!;
      assert.deepEqual(band.lines(), expected.collapsed, `${name} ${columns}`);
      assert.deepEqual(band.press(SHOW), { handled: true, render: true });
      assert.deepEqual(band.lines(), expected.expanded, `${name} ${columns} expanded`);
    }
  }
});

test("the name in view is bold, the other names are dim; +1 puts list 3 in view, a second press list 2", async (t) => {
  const styled = await start(t, { files: { "tasks.md": TASKS, "x-review.md": REVIEW }, columns: 57, theme: marked });
  const top = styled.lines()[0]!;
  assert.match(top, /<b>Tasks 1\/3<\/>/);
  assert.match(top, /<dim>Review notes 0\/2<\/>/);
  assert.match(top, /<dim>▸ Show completed<\/>/);
  assert.match(styled.lines()[1]!, /<warning><b>●<\/><\/> <warning><b>Draw the task list<\/><\/>/);
  const band = await start(t, { files: THREE, columns: 95 });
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

test("a list file that names a plan draws the rows of the plan section; a change of the plan shows at the next read", async (t) => {
  const plan = join(AGENT, "plan-demo.md");
  writeFileSync(plan, PLAN_TEXT);
  const band = await start(t, { files: { "tasks-demo.md": `# Band demo\nplan: ${plan}\n- [ ] Own row of the list file\n` }, columns: 60 });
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
  await band.tick();
  assert.equal(band.lines()[3], r("✔", "T2 Pane", "builder-pane", "opus-5-5"));
  assert.match(band.lines()[0]!, /Band demo 2\/3/);
  assert.equal(band.tui.renders, renders + 1);
});

test("/band hides the band and shows it again; with an argument or with no list it changes nothing", async (t) => {
  const band = await start(t, { files: { "tasks.md": REVIEW }, columns: 60 });
  assert.equal(await band.command("now"), "sidecar: the command /band takes no argument.");
  assert.equal(band.lines().length, 4);
  assert.equal(await band.command(), "sidecar: the band is hidden. A new list, a new document, or /band shows it again.");
  assert.deepEqual(band.lines(), []);
  assert.equal(band.wheel(1), undefined);
  assert.equal(band.key("shift+pageDown"), undefined);
  assert.equal(await band.command(), "sidecar: the band is shown.");
  assert.equal(band.lines().length, 4);
  const empty = await start(t, { columns: 60 });
  assert.equal(await empty.command(), "sidecar: there is no task list.");
  assert.deepEqual(empty.lines(), []);
});

test("hidden, and a row of that list changes: the band stays hidden", async (t) => {
  const band = await start(t, { files: { "tasks.md": REVIEW }, columns: 60 });
  await band.command();
  band.write("tasks.md", REVIEW.replace("- [ ] Check the names", "- [x] Check the names") + "- [ ] A new row\n");
  await band.tick();
  assert.deepEqual(band.lines(), []);
});

test("hidden, and a new list file appears: the band shows each list", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [ ] a\n" }, columns: 60 });
  await band.command();
  await band.tick();
  assert.deepEqual(band.lines(), []);
  band.write("b.md", "# B\n- [ ] b\n");
  await band.tick();
  assert.equal(band.lines()[0], frameTop("A 0/1 ── B 0/1", SHOW, 60));
});

test("hidden, and a file with only its title gets its first task line: the band shows", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [ ] a\n", "b.md": "# B\n" }, columns: 60 });
  await band.command();
  await band.tick();
  assert.deepEqual(band.lines(), []);
  band.write("b.md", "# B\n- [ ] b\n");
  await band.tick();
  assert.equal(band.lines()[0], frameTop("A 0/1 ── B 0/1", SHOW, 60));
});

test("the list in view closes when its last task is done, also with Show completed on, and the next list shows", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [x] a1\n- [ ] a2\n", "b.md": "# B\n- [ ] b1\n" }, columns: 40 });
  band.press(SHOW);
  band.write("a.md", "# A\n- [x] a1\n- [x] a2\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("B 0/1", HIDE, 40), sideOf("□ b1", 40), bottomOf(40)]);
});

test("with the only list finished there is no band and no list for /band; an added open task shows the list again", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [x] a1\n" }, columns: 40 });
  assert.deepEqual(band.lines(), []);
  assert.equal(await band.command(), "sidecar: there is no task list.");
  band.write("a.md", "# A\n- [x] a1\n- [ ] a2\n");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("A 1/2", SHOW, 40), sideOf("□ a2", 40), bottomOf(40)]);
});

test("a removed list file leaves the band at the next read, and the list after it comes into view", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [ ] a1\n", "b.md": "# B\n- [ ] b1\n" }, columns: 40 });
  band.remove("a.md");
  await band.tick();
  assert.deepEqual(band.lines(), [frameTop("B 0/1", SHOW, 40), sideOf("□ b1", 40), bottomOf(40)]);
});

// 21 open tasks in a body of 5 lines (band of 7 rows): Task 10 to Task 30.
const OPEN_21 = { "tasks.md": thirty(9) };
const PART_START = ["□ Task 10", "□ Task 11", "□ Task 12", "□ Task 13", "↓ 17 more"];
const body = (texts: string[]) => texts.map((text) => sideOf(text, 60));

test("the wheel over the band scrolls the band by its lines; the top line stays; the wheel stops at each end", async (t) => {
  const band = await start(t, { files: OPEN_21, rows: 14, columns: 60 });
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
  const empty = await start(t, { rows: 14, columns: 60 });
  assert.equal(empty.wheel(3), undefined);
});

test("shift+pageDown and shift+pageUp page the band, at the prompt and in a dialog; other keys go on", async (t) => {
  // 21 rows: in a dialog the band has 7 rows (a body of 5 lines), at the prompt 10 rows (a body of 8 lines).
  const band = await start(t, { files: OPEN_21, rows: 21, columns: 60 });
  band.dialog();
  assert.deepEqual(band.lines().slice(1, -1), body(PART_START));
  assert.equal(band.key("x"), undefined);
  // One page keeps two rows of the page before it.
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 3 more", "□ Task 13", "□ Task 14", "□ Task 15", "↓ 15 more"]));
  assert.deepEqual(band.key("shift+pageUp"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), body(PART_START));
  band.prompt();
  assert.equal(band.lines().length, 10);
  assert.deepEqual(band.key("shift+pageDown"), { consume: true });
  assert.deepEqual(band.lines().slice(1, -1), body(["↑ 6 more", "□ Task 16", "□ Task 17", "□ Task 18", "□ Task 19", "□ Task 20", "□ Task 21", "↓ 9 more"]));
});

test("alt+] and alt+[ put the next and the list before in view, at the part around the task in focus", async (t) => {
  const band = await start(t, { files: { ...OPEN_21, "x-review.md": REVIEW }, rows: 14, columns: 60 });
  band.wheel(5);
  assert.deepEqual(band.key("alt+]"), { consume: true });
  assert.match(band.lines()[0]!, /Tasks 9\/30 ── .*Review notes 0\/2/);
  assert.deepEqual(band.lines().slice(1, -1), body(["□ Check the names", "□ Check the colors"]));
  assert.deepEqual(band.key("alt+]"), { consume: true });
  band.key("alt+[");
  assert.deepEqual(band.lines().slice(1, -1), body(PART_START));
});

test("a tab switch after a scroll shows the part around the task in focus again", async (t) => {
  // Task 15 is in progress: the part starts 2 rows above it.
  const band = await start(t, { files: { "tasks.md": thirty(9).replace("- [ ] Task 15", "- [~] Task 15"), "x-review.md": REVIEW }, rows: 14, columns: 60 });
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

test("in a dialog the band takes at most a third of the terminal rows, at the prompt at most half", async (t) => {
  const band = await start(t, { files: OPEN_21, rows: 30, columns: 60 });
  assert.equal(band.lines().length, 15);
  band.dialog();
  assert.equal(band.lines().length, 10);
  band.prompt();
  assert.equal(band.lines().length, 15);
});

test("the band folder is in the Pi agent folder, by project and session, and the system prompt names it", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [ ] a\n" } });
  assert.equal(band.folder, join(AGENT, "sidecar", "-home-u-app", band.folder.split(/[\\/]/).at(-2)!, "band"));
  assert.equal(band.lines().length, 3);
  const options = { sections: {} as Record<string, string> };
  await band.emit("before_agent_start", { systemPromptOptions: options });
  assert.ok(options.sections.sidecar?.includes(band.folder), options.sections.sidecar);
});

test("with no session file (pi --no-session) or no terminal there is no band folder, no band and no prompt line", async (t) => {
  for (const options of [{ session: false }, { mode: "print" }]) {
    const band = await start(t, { files: { "a.md": "# A\n- [ ] a\n" }, ...options });
    assert.equal(band.hasWidget(), false);
    assert.equal(band.hasInput(), false);
    const prompt = { sections: {} as Record<string, string> };
    await band.emit("before_agent_start", { systemPromptOptions: prompt });
    assert.equal("sidecar" in prompt.sections, options.mode === "print");
  }
});

test("the end of the session stops the reads and the keys", async (t) => {
  const band = await start(t, { files: { "a.md": "# A\n- [ ] a\n" }, columns: 40 });
  await band.emit("session_shutdown", { reason: "quit" });
  assert.equal(band.hasInput(), false);
  band.write("b.md", "# B\n- [ ] b\n");
  await band.tick();
  assert.equal(band.lines()[0], frameTop("A 0/1", SHOW, 40));
});

test("Pi gets the skill tasks from the one copy in the mod", async (t) => {
  const band = await start(t);
  const [found] = (await band.emit("resources_discover", { cwd: CWD, reason: "startup" })) as { skillPaths: string[] }[];
  assert.equal(found?.skillPaths.length, 1);
  const skill = join(found!.skillPaths[0]!, "SKILL.md");
  assert.equal(skill, join(import.meta.dirname, "..", "mods", "sidecar", "skills", "tasks", "SKILL.md"));
  const text = readFileSync(skill, "utf8");
  assert.match(text, /^---\nname: tasks\n/);
  assert.match(text, /\n## Pi\n/);
  assert.ok(existsSync(skill));
});

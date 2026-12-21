// Tests for pi/quiet/logic.ts and the shared rules. Run: node --test tests/test_pi_quiet.ts
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { layout, Runs } from "../mods/quiet/hooks/rules.ts";
import { CASES, RUNS_CASES } from "../mods/quiet/tests/cases.ts";
import { itemsOfEntries, type PiMessage, readQuiet, Tracker, writeQuiet } from "../pi/quiet/logic.ts";

// ---- Shared cases (also run by mods/quiet/tests/rules.test.ts) ----

for (const c of CASES) {
  test(`shared: ${c.name}`, () => {
    assert.deepEqual(Object.fromEntries(layout(c.harness, c.items)), c.draws);
  });
}

for (const c of RUNS_CASES) {
  test(`shared: ${c.name}`, () => {
    const runs = new Runs(c.harness);
    for (const step of c.steps) {
      if (step.stored) runs.setStored(step.stored);
      if (step.clear) runs.clearPending();
      for (const item of step.add ?? []) runs.add(item);
      assert.deepEqual(runs.recompute(new Set(step.visible)).sort(), step.changed);
      const draws = runs.items().flatMap((item) => (item.kind === "call" && runs.draw(item.id) ? [[item.id, runs.draw(item.id)]] : []));
      assert.deepEqual(Object.fromEntries(draws), step.draws);
    }
  });
}

// ---- The tracker ----

const user = (content: string): PiMessage => ({ role: "user", content });
const call = (id: string, name: string, args: unknown = {}) => ({ type: "toolCall", id, name, arguments: args });
const assistant = (...content: object[]): PiMessage => ({ role: "assistant", content: content as PiMessage["content"] });
const said = (text: string) => ({ type: "text", text });
const entries = (...messages: PiMessage[]) => messages.map((message) => ({ type: "message", message }));

// A screen of tool rows: each row has its own state object and asks the tracker as Pi's call renderer does.
// It counts its invalidations. "secondary" is a render that the tracker does not own.
function screen(tracker: Tracker) {
  const rows = new Map<string, { id: string; tool: string; state: object; expanded: boolean; invalidations: number; draw: string }>();
  const draw = (name: string) => {
    const row = rows.get(name)!;
    const invalidate = () => {
      row.invalidations += 1;
      draw(name);
    };
    if (!tracker.claim(row.state, row.id, invalidate)) {
      row.draw = "secondary";
      return;
    }
    const result = tracker.row(row.state, row.id, row.tool, {}, row.expanded, invalidate);
    row.draw = result.kind === "line" ? result.text : result.kind;
    if (tracker.showsResult(row.id) !== (result.kind === "stock")) throw new Error("the result does not follow the call");
  };
  return {
    // A row of Pi for a call; name tells two rows of one call apart (a rebuild, an export).
    add(id: string, tool: string, name = id) {
      rows.set(name, { id, tool, state: {}, expanded: false, invalidations: 0, draw: "" });
      draw(name);
    },
    expand(name: string, expanded: boolean) {
      rows.get(name)!.expanded = expanded;
      draw(name);
    },
    render: draw,
    draws: (...names: string[]) => Object.fromEntries((names.length > 0 ? names : [...rows.keys()]).map((name) => [name, rows.get(name)!.draw])),
    invalidations: (name: string) => rows.get(name)!.invalidations,
  };
}

const RUN = entries(
  user("go"),
  assistant(call("r1", "read", { path: "a.ts" }), call("e1", "edit", { path: "a.ts" }), call("b1", "bash", { command: "false" })),
  { role: "toolResult", content: [] },
  assistant(said("Done.")),
);

test("R4: with quiet on, the first row of a run draws the count line and the other rows draw nothing", () => {
  const tracker = new Tracker(true);
  tracker.reset(RUN);
  const rows = screen(tracker);
  for (const [id, tool] of [["r1", "read"], ["e1", "edit"], ["b1", "bash"]]) rows.add(id!, tool!);
  assert.deepEqual(rows.draws(), { r1: "Read 1 file, edited 1 file, ran 1 command", e1: "none", b1: "none" });
  // A row that draws nothing hides its result too.
  assert.equal(tracker.showsResult("b1"), false);
});

test("R5: an expanded row (ctrl+o) draws as stock", () => {
  const tracker = new Tracker(true);
  tracker.reset(RUN);
  const rows = screen(tracker);
  for (const [id, tool] of [["r1", "read"], ["e1", "edit"], ["b1", "bash"]]) rows.add(id!, tool!);
  for (const id of ["r1", "e1", "b1"]) rows.expand(id, true);
  assert.deepEqual(rows.draws(), { r1: "stock", e1: "stock", b1: "stock" });
  for (const id of ["r1", "e1", "b1"]) rows.expand(id, false);
  assert.deepEqual(rows.draws(), { r1: "Read 1 file, edited 1 file, ran 1 command", e1: "none", b1: "none" });
});

test("R6: quiet off draws as stock, and the toggle redraws the rows on the screen", () => {
  const tracker = new Tracker(false);
  tracker.reset(RUN);
  const rows = screen(tracker);
  for (const [id, tool] of [["r1", "read"], ["e1", "edit"], ["b1", "bash"]]) rows.add(id!, tool!);
  assert.deepEqual(rows.draws(), { r1: "stock", e1: "stock", b1: "stock" });
  tracker.setQuiet(true);
  assert.deepEqual(rows.draws(), { r1: "Read 1 file, edited 1 file, ran 1 command", e1: "none", b1: "none" });
  assert.deepEqual([rows.invalidations("r1"), rows.invalidations("e1"), rows.invalidations("b1")], [1, 1, 1]);
  tracker.setQuiet(false);
  assert.deepEqual(rows.draws(), { r1: "stock", e1: "stock", b1: "stock" });
});

test("R8: a failed call counts like any other and draws nothing", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"), call("b2", "bash"))));
  const rows = screen(tracker);
  rows.add("b1", "bash");
  rows.add("b2", "bash");
  tracker.messageEnd({ role: "toolResult", content: [{ type: "text", text: "Command exited with code 1" }] });
  assert.deepEqual(rows.draws(), { b1: "Ran 2 commands", b2: "none" });
  assert.equal(tracker.showsResult("b2"), false);
});

test("R9: while a run grows, the tracker invalidates the first row of the run", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  tracker.messageUpdate(assistant(call("b1", "bash")));
  rows.add("b1", "bash");
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command" });
  tracker.messageEnd(assistant(call("b1", "bash")));
  tracker.messageEnd({ role: "toolResult", content: [] });
  tracker.messageUpdate(assistant(call("b2", "bash")));
  rows.add("b2", "bash");
  assert.equal(rows.invalidations("b1"), 1);
  assert.deepEqual(rows.draws(), { b1: "Ran 2 commands", b2: "none" });
  // A row that Pi draws before the tracker hears of its call joins the end of the run.
  rows.add("r1", "read");
  assert.deepEqual(rows.draws(), { b1: "Read 1 file, ran 2 commands", b2: "none", r1: "none" });
  // A text of the agent ends the run: the next call starts a new run.
  tracker.messageEnd(assistant(call("b2", "bash"), call("r1", "read")));
  tracker.messageUpdate(assistant(said("I check the tests."), call("b3", "bash")));
  rows.add("b3", "bash");
  assert.deepEqual(rows.draws(), { b1: "Read 1 file, ran 2 commands", b2: "none", r1: "none", b3: "Ran 1 command" });
});

test("R9: a tool start of a call that no message holds yet joins the run", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"))));
  const rows = screen(tracker);
  rows.add("b1", "bash");
  tracker.toolStart({ toolCallId: "b2", toolName: "bash", args: {} });
  assert.deepEqual(rows.draws(), { b1: "Ran 2 commands" });
  assert.equal(rows.invalidations("b1"), 1);
});

test("R10: a call that another tool made (codemode) does not count", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("c1", "codemode"))));
  const rows = screen(tracker);
  rows.add("c1", "codemode");
  tracker.toolStart({ toolCallId: "c1", toolName: "codemode", args: {} });
  tracker.toolStart({ toolCallId: "n1", toolName: "read", args: { path: "a.ts" }, parentToolCallId: "c1" });
  assert.deepEqual(rows.draws(), { c1: "Used 1 tool" });
  assert.equal(rows.invalidations("c1"), 0);
});

test("R11: a click on the count line unfolds its run, a second click folds it", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("r1", "read", { path: "a" }), call("r2", "read", { path: "b" })), assistant(said("Done."))));
  const rows = screen(tracker);
  rows.add("r1", "read");
  rows.add("r2", "read");
  rows.expand("r1", true);
  assert.deepEqual(rows.draws(), { r1: "stock", r2: "stock" });
  assert.equal(rows.invalidations("r2"), 1);
  rows.expand("r1", false);
  assert.deepEqual(rows.draws(), { r1: "Read 2 files", r2: "none" });
});

test("R11: the fold of the run wins over a click on a later row; ctrl+o still shows all", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("r1", "read", { path: "a" }), call("r2", "read", { path: "b" })), assistant(said("Done."))));
  const rows = screen(tracker);
  rows.add("r1", "read");
  rows.add("r2", "read");
  rows.expand("r1", true);
  rows.expand("r2", true);
  assert.deepEqual(rows.draws(), { r1: "stock", r2: "stock" });
  rows.expand("r1", false);
  assert.deepEqual(rows.draws(), { r1: "Read 2 files", r2: "none" });
  // ctrl+o expands every row.
  rows.expand("r1", true);
  assert.deepEqual(rows.draws(), { r1: "stock", r2: "stock" });
});

test("A render with another state object for a known call is secondary and changes nothing (the HTML export)", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("g1", "grep"), call("b1", "bash"))));
  const rows = screen(tracker);
  rows.add("g1", "grep");
  rows.add("b1", "bash");
  // The export renders each call with a state object of its own, and the result with expanded: true.
  rows.add("g1", "grep", "export g1");
  rows.expand("export g1", true);
  rows.add("b1", "bash", "export b1");
  assert.deepEqual(rows.draws(), { g1: "Ran 1 command, searched 1 time", b1: "none", "export g1": "secondary", "export b1": "secondary" });
  tracker.setQuiet(false);
  assert.deepEqual(rows.draws("g1", "b1"), { g1: "stock", b1: "stock" });
  tracker.setQuiet(true);
  assert.deepEqual(rows.draws("g1", "b1"), { g1: "Ran 1 command, searched 1 time", b1: "none" });
  assert.equal(rows.invalidations("export g1"), 0);
});

test("After /tree, rows of the old branch stop counting, also when one of them draws again", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("g1", "grep"), call("b1", "bash"))));
  const rows = screen(tracker);
  rows.add("g1", "grep");
  rows.add("b1", "bash");
  tracker.reset(entries(user("go"), assistant(call("r1", "read", { path: "a" }))));
  assert.deepEqual([rows.invalidations("g1"), rows.invalidations("b1")], [0, 0]);
  rows.add("r1", "read");
  // A timer of an old row draws it again.
  rows.render("b1");
  assert.deepEqual(rows.draws("r1", "b1"), { r1: "Read 1 file", b1: "secondary" });
  tracker.messageUpdate(assistant(call("r2", "read", { path: "a" })));
  assert.deepEqual(rows.draws("r1"), { r1: "Read 1 file" });
});

test("A row that Pi rebuilt before the session event takes its call over at the event", () => {
  const tracker = new Tracker(true);
  const session = entries(user("go"), assistant(call("b1", "bash"), call("b2", "bash")));
  tracker.reset(session);
  const rows = screen(tracker);
  rows.add("b1", "bash");
  rows.add("b2", "bash");
  rows.add("b1", "bash", "rebuilt b1");
  rows.add("b2", "bash", "rebuilt b2");
  assert.deepEqual(rows.draws("rebuilt b1", "rebuilt b2"), { "rebuilt b1": "secondary", "rebuilt b2": "secondary" });
  tracker.reset(session);
  assert.deepEqual(rows.draws("rebuilt b1", "rebuilt b2"), { "rebuilt b1": "Ran 2 commands", "rebuilt b2": "none" });
  tracker.setQuiet(false);
  assert.deepEqual(rows.draws("rebuilt b1", "rebuilt b2"), { "rebuilt b1": "stock", "rebuilt b2": "stock" });
  // A row that Pi builds after the session event takes its call over too.
  tracker.reset(session);
  rows.add("b1", "bash", "new b1");
  assert.deepEqual(rows.draws("new b1"), { "new b1": "stock" });
});

test("A question draws as stock and ends the run", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("r1", "read"), call("q1", "AskUserQuestion"), call("r2", "read"))));
  const rows = screen(tracker);
  for (const [id, tool] of [["r1", "read"], ["q1", "AskUserQuestion"], ["r2", "read"]]) rows.add(id!, tool!);
  assert.deepEqual(rows.draws(), { r1: "Read 1 file", q1: "stock", r2: "Read 1 file" });
});

test("The rows of the entries: text above the calls of its message, a shown custom message, summaries", () => {
  const items = itemsOfEntries([
    { type: "message", message: assistant(call("a", "read"), said("Text after the call")) },
    { type: "message", message: { role: "toolResult", content: [] } },
    { type: "custom_message", display: false },
    { type: "custom_message", display: true },
    { type: "model_change" },
    { type: "compaction" },
    { type: "message", message: { role: "custom", display: false } },
  ]);
  assert.deepEqual(items, [{ kind: "visible" }, { kind: "call", id: "a", tool: "read", input: {} }, { kind: "visible" }, { kind: "visible" }]);
});

// ---- The stored choice ----

test("R7: the choice is off until the first /quiet, then each new session reads it", () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-quiet-"));
  try {
    assert.equal(readQuiet(dir), false);
    writeQuiet(dir, true);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "quiet.json"), "utf-8")), { quiet: true });
    assert.equal(new Tracker(readQuiet(dir)).quiet, true);
    writeQuiet(dir, false);
    assert.equal(readQuiet(dir), false);
    writeFileSync(join(dir, "quiet.json"), '{"quiet":"yes"}');
    assert.throws(() => readQuiet(dir), /expected/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

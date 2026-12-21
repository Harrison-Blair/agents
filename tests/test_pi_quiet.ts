// Tests for pi/quiet/logic.ts and the shared rules. Run: node --test tests/test_pi_quiet.ts
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { layout, Runs } from "../mods/quiet/hooks/rules.ts";
import { CASES, RUNS_CASES } from "../mods/quiet/tests/cases.ts";
import { compactedEntries, itemsOfEntries, lineText, type PiMessage, quietCommand, readQuiet, Tracker, writeQuiet } from "../pi/quiet/logic.ts";

// ---- Shared cases (also run by mods/quiet/tests/rules.test.ts) ----

for (const c of CASES) {
  test(`shared: ${c.name}`, () => {
    assert.deepEqual(Object.fromEntries(layout(c.harness, c.items, new Set(c.open))), c.draws);
  });
}

for (const c of RUNS_CASES) {
  test(`shared: ${c.name}`, () => {
    const runs = new Runs(c.harness);
    for (const step of c.steps) {
      if (step.stored) runs.setStored(step.stored);
      if (step.clear) runs.clearPending();
      for (const item of step.add ?? []) runs.add(item);
      if (step.calls) assert.deepEqual(step.calls.map((call) => runs.addCall(call)), step.joined);
      for (const id of step.ended ?? []) runs.end(id);
      assert.deepEqual(runs.recompute(new Set(step.visible)).sort(), step.changed);
      const draws = runs.items().flatMap((item) => (item.kind === "call" && runs.draw(item.id) ? [[item.id, runs.draw(item.id)]] : []));
      assert.deepEqual(Object.fromEntries(draws), step.draws);
      if (step.firsts) assert.deepEqual(Object.fromEntries(runs.items().flatMap((item) => (item.kind === "call" && runs.first(item.id) ? [[item.id, runs.first(item.id)]] : []))), step.firsts);
    }
  });
}

// ---- The tracker ----

const user = (content: string): PiMessage => ({ role: "user", content });
const call = (id: string, name: string, args: unknown = {}) => ({ type: "toolCall", id, name, arguments: args });
const assistant = (...content: object[]): PiMessage => ({ role: "assistant", content: content as PiMessage["content"] });
const said = (text: string) => ({ type: "text", text });
const result = (id: string): PiMessage => ({ role: "toolResult", toolCallId: id, content: [] });
const callIds = (message: PiMessage) => (Array.isArray(message.content) ? message.content.flatMap((part) => (part.type === "toolCall" ? [part.id!] : [])) : []);
// The entries of a session as Pi stores them, without a change.
const rawEntries = (...messages: PiMessage[]) => messages.map((message) => ({ type: "message", message }));
// The entries of a stored session: each call of an assistant message has its tool result after the message, so it has ended.
const entries = (...messages: PiMessage[]) => rawEntries(...messages.flatMap((message) => (message.role === "assistant" ? [message, ...callIds(message).map((id) => result(id))] : [message])));

// A screen of tool rows: each row has its own state object and asks the tracker as Pi's call renderer does.
// It counts its invalidations. "secondary" is a render that the tracker does not own.
// The flags of Pi 1.10.0: a row of the screen renders first with executionStarted and argsComplete false,
// then (after its tool starts) with both true. A row of the HTML export always renders with both true.
type Kind = "screen" | "export";
function screen(tracker: Tracker) {
  const rows = new Map<string, { id: string; tool: string; state: object; kind: Kind; renders: number; expanded: boolean; invalidations: number; draw: string }>();
  const draw = (name: string) => {
    const row = rows.get(name)!;
    const invalidate = () => {
      row.invalidations += 1;
      draw(name);
    };
    const started = row.kind === "export" || row.renders > 0;
    row.renders += 1;
    if (!tracker.claim(row.state, row.id, { executionStarted: started, argsComplete: started })) {
      row.draw = "secondary";
      return;
    }
    const result = tracker.row(row.state, row.id, row.tool, {}, row.expanded, invalidate);
    row.draw = result.kind === "line" ? [result.count, result.running].filter((text) => text !== undefined).join(" | ") : result.kind;
    if (tracker.showsResult(row.id) !== (result.kind === "stock")) throw new Error("the result does not follow the call");
  };
  return {
    // A row of Pi for a call; name tells two rows of one call apart (a rebuild, an export).
    add(id: string, tool: string, name = id, kind: Kind = "screen") {
      rows.set(name, { id, tool, state: {}, kind, renders: 0, expanded: false, invalidations: 0, draw: "" });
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
  // Q8: a call is open until it ends.
  assert.deepEqual(rows.draws(), { b1: "Running 1 command…" });
  tracker.messageEnd(assistant(call("b1", "bash")));
  tracker.messageEnd(result("b1"));
  assert.equal(rows.invalidations("b1"), 1);
  tracker.messageUpdate(assistant(call("b2", "bash")));
  rows.add("b2", "bash");
  assert.equal(rows.invalidations("b1"), 2);
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command | Running 1 command…", b2: "none" });
  // A row that Pi draws before the tracker hears of its call joins the end of the run.
  rows.add("r1", "read");
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command | Reading 1 file, running 1 command…", b2: "none", r1: "none" });
  tracker.messageEnd(assistant(call("b2", "bash"), call("r1", "read")));
  tracker.messageEnd(result("b2"));
  tracker.messageEnd(result("r1"));
  assert.deepEqual(rows.draws(), { b1: "Read 1 file, ran 2 commands", b2: "none", r1: "none" });
  // A text of the agent ends the run: the next call starts a new run.
  tracker.messageUpdate(assistant(said("I check the tests."), call("b3", "bash")));
  rows.add("b3", "bash");
  assert.deepEqual(rows.draws(), { b1: "Read 1 file, ran 2 commands", b2: "none", r1: "none", b3: "Running 1 command…" });
});

test("R9: a tool start of a call that no message holds yet joins the run", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"))));
  const rows = screen(tracker);
  rows.add("b1", "bash");
  tracker.toolStart({ toolCallId: "b2", toolName: "bash", args: {} });
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command | Running 1 command…" });
  assert.equal(rows.invalidations("b1"), 1);
});

test("R10, Q8 R6: a call that another tool made (codemode) does not count: its start and its end change nothing", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  tracker.messageUpdate(assistant(call("c1", "codemode")));
  tracker.messageEnd(assistant(call("c1", "codemode")));
  rows.add("c1", "codemode");
  tracker.toolStart({ toolCallId: "c1", toolName: "codemode", args: {} });
  // Measured from just after the parent call starts.
  const before = rows.invalidations("c1");
  assert.deepEqual(rows.draws(), { c1: "Using 1 tool…" });
  tracker.toolStart({ toolCallId: "n1", toolName: "read", args: { path: "a.ts" }, parentToolCallId: "c1" });
  tracker.toolEnd({ toolCallId: "n1", parentToolCallId: "c1" });
  assert.deepEqual(rows.draws(), { c1: "Using 1 tool…" });
  assert.equal(rows.invalidations("c1"), before);
  tracker.toolEnd({ toolCallId: "c1" });
  assert.deepEqual(rows.draws(), { c1: "Used 1 tool" });
  assert.equal(rows.invalidations("c1"), before + 1);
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

test("A row of the HTML export draws as stock and changes nothing", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("g1", "grep"), call("b1", "bash"))));
  const rows = screen(tracker);
  rows.add("g1", "grep");
  rows.add("b1", "bash");
  // The export renders each call with a state object of its own, and the result with expanded: true.
  rows.add("g1", "grep", "export g1", "export");
  rows.expand("export g1", true);
  rows.add("b1", "bash", "export b1", "export");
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
  assert.deepEqual(rows.draws("r1"), { r1: "Read 1 file | Reading 1 file…" });
});

test("The export of a call that the branch does not hold draws as stock and does not count", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"))));
  const rows = screen(tracker);
  rows.add("b1", "bash");
  // Pi exports every entry of the session, also the calls of another branch.
  rows.add("x1", "structured_output", "export x1", "export");
  rows.expand("export x1", true);
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command", "export x1": "secondary" });
  tracker.messageUpdate(assistant(said("Now one read."), call("r1", "read", { path: "a" })));
  rows.add("r1", "read");
  assert.deepEqual(rows.draws("b1", "r1"), { b1: "Ran 1 command", r1: "Reading 1 file…" });
});

test("A new row of the screen for a known call takes the call over (a rebuild, also one without an event)", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"), call("b2", "bash"))));
  const rows = screen(tracker);
  rows.add("b1", "bash");
  rows.add("b2", "bash");
  // A notice setting rebuilds the chat with no session event.
  rows.add("b1", "bash", "rebuilt b1");
  rows.add("b2", "bash", "rebuilt b2");
  rows.render("b1");
  assert.deepEqual(rows.draws(), { b1: "secondary", b2: "none", "rebuilt b1": "Ran 2 commands", "rebuilt b2": "none" });
  rows.expand("rebuilt b1", true);
  rows.expand("rebuilt b2", true);
  assert.deepEqual(rows.draws("rebuilt b1", "rebuilt b2"), { "rebuilt b1": "stock", "rebuilt b2": "stock" });
  rows.expand("rebuilt b1", false);
  rows.expand("rebuilt b2", false);
  tracker.setQuiet(false);
  assert.deepEqual(rows.draws("rebuilt b1", "rebuilt b2"), { "rebuilt b1": "stock", "rebuilt b2": "stock" });
  tracker.setQuiet(true);
  assert.deepEqual(rows.draws("rebuilt b1", "rebuilt b2"), { "rebuilt b1": "Ran 2 commands", "rebuilt b2": "none" });
});

test("After /tree to a shorter run, the rebuilt rows count it, and ctrl+o shows each row", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"), call("b2", "bash"), call("b3", "bash"))));
  const rows = screen(tracker);
  for (const id of ["b1", "b2", "b3"]) rows.add(id, "bash");
  // The reset changes the count: the old first row draws again at once, before Pi rebuilds the chat.
  tracker.reset(entries(user("go"), assistant(call("b1", "bash"), call("b2", "bash"))));
  assert.equal(rows.invalidations("b1"), 1);
  rows.add("b1", "bash", "new b1");
  rows.add("b2", "bash", "new b2");
  assert.deepEqual(rows.draws("new b1", "new b2"), { "new b1": "Ran 2 commands", "new b2": "none" });
  rows.expand("new b1", true);
  rows.expand("new b2", true);
  assert.deepEqual(rows.draws("new b1", "new b2"), { "new b1": "stock", "new b2": "stock" });
});

test("After a compaction, the summary ends the run of the rows that the compaction keeps", () => {
  const tracker = new Tracker(true);
  const kept = entries(user("go"), assistant(call("b1", "bash")));
  tracker.reset(compactedEntries([{ type: "compaction" }, ...kept]));
  const rows = screen(tracker);
  rows.add("b1", "bash");
  tracker.messageUpdate(assistant(call("r1", "read", { path: "a" })));
  rows.add("r1", "read");
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command", r1: "Reading 1 file…" });
  // Other entries keep their order.
  assert.deepEqual(compactedEntries(kept), kept);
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

// ---- Q8: the running line of the open calls ----

test("Q8 R1a, R4: a queued call of a sequential batch is open; each end redraws the first row", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  const batch = assistant(call("b1", "bash", { command: "sleep 15" }), call("t1", "sidecar_tabs"), call("b2", "bash", { command: "pwd" }));
  tracker.messageUpdate(batch);
  tracker.messageEnd(batch);
  for (const [id, tool] of [["b1", "bash"], ["t1", "sidecar_tabs"], ["b2", "bash"]]) rows.add(id!, tool!);
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: {} });
  assert.deepEqual(rows.draws(), { b1: "Running 2 commands, using 1 tool…", t1: "none", b2: "none" });
  const before = rows.invalidations("b1");
  tracker.toolEnd({ toolCallId: "b1" });
  assert.deepEqual(rows.draws(), { b1: "Ran 1 command | Running 1 command, using 1 tool…", t1: "none", b2: "none" });
  assert.equal(rows.invalidations("b1"), before + 1);
  // The tool result message of a call that has ended changes nothing.
  tracker.messageEnd(result("b1"));
  assert.equal(rows.invalidations("b1"), before + 1);
  tracker.toolStart({ toolCallId: "t1", toolName: "sidecar_tabs", args: {} });
  tracker.toolEnd({ toolCallId: "t1" });
  tracker.toolStart({ toolCallId: "b2", toolName: "bash", args: {} });
  tracker.toolEnd({ toolCallId: "b2" });
  assert.deepEqual(rows.draws(), { b1: "Ran 2 commands, used 1 tool", t1: "none", b2: "none" });
  assert.equal(rows.invalidations("b1"), before + 3);
  assert.equal(rows.invalidations("t1") + rows.invalidations("b2"), 0);
});

test("Q8 R3: a call that ends with an error leaves the running line and joins the count line", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("r1", "read", { path: "a.ts" }), call("r2", "read", { path: "b.ts" }))));
  const rows = screen(tracker);
  rows.add("r1", "read");
  rows.add("r2", "read");
  tracker.messageUpdate(assistant(call("b1", "bash", { command: "false" })));
  rows.add("b1", "bash");
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: { command: "false" } });
  assert.deepEqual(rows.draws(), { r1: "Read 2 files | Running 1 command…", r2: "none", b1: "none" });
  // The tool_execution_end event of Pi for the failed command.
  const failed = { toolCallId: "b1", toolName: "bash", result: { content: [{ type: "text", text: "Command exited with code 1" }] }, isError: true };
  tracker.toolEnd(failed);
  assert.deepEqual(rows.draws(), { r1: "Read 2 files, ran 1 command", r2: "none", b1: "none" });
});

test("Q8 R3: the calls of an aborted message end with it", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  const aborted = assistant(call("b1", "bash"), call("b2", "bash"));
  tracker.messageUpdate(aborted);
  rows.add("b1", "bash");
  rows.add("b2", "bash");
  assert.deepEqual(rows.draws(), { b1: "Running 2 commands…", b2: "none" });
  tracker.messageEnd({ ...aborted, stopReason: "aborted" });
  assert.deepEqual(rows.draws(), { b1: "Ran 2 commands", b2: "none" });
});

// A batch of a read and a command that ended; /tree selects the result of the read, so the branch holds
// both calls and only the result of the read.
const PARTIAL = rawEntries(user("go"), assistant(call("r1", "read", { path: "README.md" }), call("b1", "bash", { command: "npm test" })), result("r1"));

test("Q8 R7: after /tree to a branch that holds a call without its result, a fresh tracker draws the call as ended", () => {
  const tracker = new Tracker(true);
  tracker.reset(PARTIAL);
  const rows = screen(tracker);
  rows.add("r1", "read");
  rows.add("b1", "bash");
  assert.deepEqual(rows.draws(), { r1: "Read 1 file, ran 1 command", b1: "none" });
});

test("Q8 R7: a reset ends each call of the entries, whatever the tracker held before", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  const batch = assistant(call("r1", "read", { path: "README.md" }), call("b1", "bash", { command: "npm test" }));
  tracker.messageUpdate(batch);
  tracker.messageEnd(batch);
  rows.add("r1", "read");
  rows.add("b1", "bash");
  tracker.toolStart({ toolCallId: "r1", toolName: "read", args: {} });
  tracker.toolEnd({ toolCallId: "r1" });
  tracker.messageEnd(result("r1"));
  // The tracker still holds b1 as open (no end reached it).
  assert.deepEqual(rows.draws(), { r1: "Read 1 file | Running 1 command…", b1: "none" });
  tracker.reset(PARTIAL);
  rows.add("r1", "read", "new r1");
  rows.add("b1", "bash", "new b1");
  assert.deepEqual(rows.draws("new r1", "new b1"), { "new r1": "Read 1 file, ran 1 command", "new b1": "none" });
  // A resumed session: a call whose message stopped with an error, and a call with no result, have ended too.
  tracker.reset(rawEntries(user("go"), { ...assistant(call("e1", "edit", { path: "a" })), stopReason: "error" }, assistant(call("b3", "bash"))));
  rows.add("e1", "edit");
  rows.add("b3", "bash");
  assert.deepEqual(rows.draws("e1", "b3"), { e1: "Edited 1 file, ran 1 command", b3: "none" });
});

test("Q8 R7: a run with an open call draws as stock while it is unfolded (ctrl+o, a click) and while quiet is off", () => {
  const tracker = new Tracker(true);
  tracker.reset(entries(user("go"), assistant(call("r1", "read", { path: "a" }))));
  const rows = screen(tracker);
  rows.add("r1", "read");
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: {} });
  rows.add("b1", "bash");
  assert.deepEqual(rows.draws(), { r1: "Read 1 file | Running 1 command…", b1: "none" });
  rows.expand("r1", true);
  assert.deepEqual(rows.draws(), { r1: "stock", b1: "stock" });
  tracker.toolEnd({ toolCallId: "b1" });
  assert.deepEqual(rows.draws(), { r1: "stock", b1: "stock" });
  rows.expand("r1", false);
  assert.deepEqual(rows.draws(), { r1: "Read 1 file, ran 1 command", b1: "none" });
  tracker.setQuiet(false);
  tracker.toolStart({ toolCallId: "b2", toolName: "bash", args: {} });
  rows.add("b2", "bash");
  assert.deepEqual(rows.draws(), { r1: "stock", b1: "stock", b2: "stock" });
});

test("Q8 R10, Q12 R5: the count line draws dim and the running line, after its icon, in the accent color, directly under it", () => {
  const calls: [string, string][] = [];
  const fg = (color: string, text: string) => {
    calls.push([color, text]);
    return `<${color}>${text}`;
  };
  assert.equal(lineText({ kind: "line", count: "Read 2 files", running: "Running 1 command…" }, fg, "⠋"), "<dim>Read 2 files\n<accent>⠋ Running 1 command…");
  assert.deepEqual(calls, [["dim", "Read 2 files"], ["accent", "⠋ Running 1 command…"]]);
  calls.length = 0;
  assert.equal(lineText({ kind: "line", running: "Running 2 commands…" }, fg, "⠙"), "<accent>⠙ Running 2 commands…");
  assert.equal(lineText({ kind: "line", count: "Ran 2 commands" }, fg, "⠙"), "<dim>Ran 2 commands");
  assert.deepEqual(calls, [["accent", "⠙ Running 2 commands…"], ["dim", "Ran 2 commands"]]);
});

// ---- Q12: the icon of the running line ----

// A clock for the tracker: the tests move it by hand. `active` is the number of timers that run.
function fakeClock() {
  const timers = new Map<number, { ms: number; fn: () => void }>();
  let next = 0;
  return {
    every: (ms: number, fn: () => void) => {
      const id = next++;
      timers.set(id, { ms, fn });
      return () => void timers.delete(id);
    },
    tick: () => [...timers.values()].forEach((timer) => timer.fn()),
    get active() {
      return timers.size;
    },
    get periods() {
      return [...timers.values()].map((timer) => timer.ms);
    },
  };
}

test("Q12 R5: a running line gets the braille icon of Pi; each 80 ms tick redraws only its row with the next frame", () => {
  const clock = fakeClock();
  const tracker = new Tracker(true, clock.every);
  tracker.reset(entries(user("go"), assistant(call("r1", "read", { path: "a.ts" }))));
  const rows = screen(tracker);
  rows.add("r1", "read");
  assert.equal(clock.active, 0);
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: { command: "sleep 10" } });
  rows.add("b1", "bash");
  assert.deepEqual(rows.draws(), { r1: "Read 1 file | Running 1 command…", b1: "none" });
  assert.deepEqual(clock.periods, [80]);
  assert.equal(tracker.icon(), "⠋");
  const [first, other] = [rows.invalidations("r1"), rows.invalidations("b1")];
  clock.tick();
  assert.equal(tracker.icon(), "⠙");
  assert.deepEqual([rows.invalidations("r1"), rows.invalidations("b1")], [first + 1, other]);
  for (let index = 0; index < 9; index += 1) clock.tick();
  assert.equal(tracker.icon(), "⠋");
  // The end of the last open call stops the clock; a new call starts it again.
  tracker.toolEnd({ toolCallId: "b1" });
  assert.deepEqual(rows.draws(), { r1: "Read 1 file, ran 1 command", b1: "none" });
  assert.equal(clock.active, 0);
  tracker.toolStart({ toolCallId: "b2", toolName: "bash", args: {} });
  rows.add("b2", "bash");
  assert.equal(clock.active, 1);
});

test("Q12 R5: the clock runs only while a folded row on the screen draws a running line", () => {
  const clock = fakeClock();
  const tracker = new Tracker(true, clock.every);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  // A call without a row on the screen does not animate.
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: {} });
  assert.equal(clock.active, 0);
  rows.add("b1", "bash");
  assert.equal(clock.active, 1);
  // ctrl+o: the row draws as stock.
  rows.expand("b1", true);
  assert.equal(clock.active, 0);
  rows.expand("b1", false);
  assert.equal(clock.active, 1);
  tracker.setQuiet(false);
  assert.equal(clock.active, 0);
});

test("Q12 R5: a tick tells the renderer that only the icon changed, so it does not call the stock call renderer again", () => {
  const clock = fakeClock();
  const tracker = new Tracker(true, clock.every);
  tracker.reset(entries(user("go"), assistant(call("e1", "edit", { path: "a.ts" }))));
  // The row of an ended edit draws the lines of a run that gets a running command.
  const state = {};
  const seen: boolean[] = [];
  tracker.claim(state, "e1", { executionStarted: false, argsComplete: false });
  tracker.row(state, "e1", "edit", {}, false, () => void seen.push(tracker.ticking));
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: {} });
  assert.equal(clock.active, 1);
  clock.tick();
  assert.deepEqual(seen, [false, true]);
  assert.equal(tracker.ticking, false);
});

test("Q12 R5a: at the end of the turn every open call ends and the clock stops (a call id that changes while it streams)", () => {
  const clock = fakeClock();
  const tracker = new Tracker(true, clock.every);
  tracker.reset(entries(user("go")));
  const rows = screen(tracker);
  // Some providers stream a call first with an empty id, then with its id: Pi draws a row for each id.
  tracker.messageUpdate(assistant(call("", "bash", { command: "pwd" })));
  rows.add("", "bash", "empty");
  tracker.messageUpdate(assistant(call("b1", "bash", { command: "pwd" })));
  rows.add("b1", "bash");
  tracker.toolStart({ toolCallId: "b1", toolName: "bash", args: { command: "pwd" } });
  tracker.toolEnd({ toolCallId: "b1" });
  const message = assistant(call("b1", "bash", { command: "pwd" }));
  tracker.messageEnd(message);
  tracker.messageEnd(result("b1"));
  tracker.messageEnd(assistant(said("Done.")));
  assert.match(rows.draws("empty").empty!, /Running 1 command…/);
  assert.equal(clock.active, 1);
  tracker.agentEnd();
  // The row of the empty id draws nothing; the command counts once.
  assert.deepEqual(rows.draws("empty", "b1"), { empty: "none", b1: "Ran 1 command" });
  rows.render("empty");
  assert.deepEqual(rows.draws("empty", "b1"), { empty: "none", b1: "Ran 1 command" });
  assert.equal(clock.active, 0);
});

// The extension itself (pi/quiet/index.ts), with stubs of the Pi packages: CI installs no Pi package.
const PI_STUBS = new Map([
  ["@earendil-works/pi-coding-agent", "export const getAgentDir = () => globalThis.quietAgentDir;"],
  [
    "@earendil-works/pi-tui",
    `export class Container { children = []; addChild(child) { this.children.push(child); } }
    export class Box extends Container {}
    export class Text { constructor(text) { this.text = text; } setText(text) { this.text = text; } }
    export const getCapabilities = () => ({ images: false });
    export const getImageDimensions = () => undefined;
    export const imageFallback = () => "";`,
  ],
]);

test("Q12 R5: in the extension, a tick redraws the running line with the next frame and does not call the stock call renderer again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-quiet-"));
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const source = PI_STUBS.get(specifier);
      return source ? { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` } : next(specifier, context);
    },
  });
  try {
    writeQuiet(dir, true);
    (globalThis as Record<string, unknown>).quietAgentDir = dir;
    const { default: register } = await import("../pi/quiet/index.ts?q12-tick");
    type Renderers = { renderCall: (args: unknown, theme: unknown, context: object) => { text?: string } };
    let wrap: ((name: string, next: () => object) => Renderers) | undefined;
    const handlers = new Map<string, (event: unknown, ctx?: unknown) => void>();
    register({ registerToolRenderer: (fn: typeof wrap) => (wrap = fn), registerCommand: () => undefined, on: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn) } as never);
    handlers.get("session_start")!({}, { sessionManager: { buildContextEntries: () => entries(user("go"), assistant(call("e1", "edit", { path: "a.ts" }))) } });
    let stockCalls = 0;
    const edit = wrap!("edit", () => ({ renderCall: () => (stockCalls += 1, { text: "edit a.ts" }) }));
    const bash = wrap!("bash", () => ({ renderCall: () => ({ text: "$ sleep 10" }) }));
    const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text, bg: (_color: string, text: string) => text };
    // A row of Pi: invalidate draws it again at once, as ToolExecutionComponent does.
    const row = (renderers: Renderers, toolCallId: string) => {
      const drawn: string[] = [];
      const context = { toolCallId, state: {}, expanded: false, outputPad: 1, executionStarted: false, argsComplete: false, isPartial: true, isError: false, showImages: false };
      const draw = () => void drawn.push(renderers.renderCall({}, theme, { ...context, invalidate: draw }).text ?? "");
      draw();
      return drawn;
    };
    const editRow = row(edit, "e1");
    handlers.get("tool_execution_start")!({ toolCallId: "b1", toolName: "bash", args: {} });
    row(bash, "b1");
    assert.equal(editRow.at(-1), "Edited 1 file\n⠋ Running 1 command…");
    const before = stockCalls;
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.match(editRow.at(-1)!, /^Edited 1 file\n[⠙⠹⠸] Running 1 command…$/);
    assert.equal(stockCalls, before);
    handlers.get("tool_execution_end")!({ toolCallId: "b1" });
    assert.equal(editRow.at(-1), "Edited 1 file, ran 1 command");
  } finally {
    hooks.deregister();
    rmSync(dir, { recursive: true, force: true });
  }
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

test("R6, R7: /quiet has its description; each run toggles quiet mode, stores the choice and notifies the new state", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pi-quiet-"));
  try {
    const tracker = new Tracker(false);
    const command = quietCommand(tracker, () => dir);
    assert.equal(command.description, "Fold each run of tool rows into one count line (toggle; ctrl+o shows all)");
    const notices: [string, string][] = [];
    const ctx = { ui: { notify: (message: string, type: string) => void notices.push([message, type]) } };
    await command.handler("", ctx);
    assert.equal(tracker.quiet, true);
    assert.equal(readQuiet(dir), true);
    await command.handler("", ctx);
    assert.equal(tracker.quiet, false);
    assert.equal(readQuiet(dir), false);
    assert.deepEqual(notices, [["Quiet on", "info"], ["Quiet off", "info"]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

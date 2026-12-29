// The rules of the library of sidecar that need no harness: the band, the tab row, the unread documents, and the replies.
import assert from "node:assert/strict";
import { test } from "node:test";

import * as helpers from "../mods/sidecar/hooks/helpers.ts";
import type { ReadTab } from "../mods/sidecar/hooks/helpers.ts";
import * as list from "../mods/sidecar/hooks/list.ts";
import type { BandList, BandPress, TabCell } from "../mods/sidecar/hooks/list.ts";
import * as replies from "../mods/sidecar/hooks/replies.ts";
import { READ_CASES } from "../mods/sidecar/tests/cases.ts";

// The band.

// The read of a band folder with the files `files`. A name in `files` is a list file, and a path is a plan.
// A file with the text undefined is there and cannot be read.
const read = (files: Record<string, string | undefined>) =>
  list.readBand(
    "/band",
    "/",
    async () => Object.keys(files).filter((name) => !name.startsWith("/")).map((name) => ({ name, isFile: true })),
    async (path) => files[path.replace("/band/", "")],
  );

type Options = Partial<Parameters<typeof list.bandLinesOf>[1]>;
const linesOf = (one: BandList, options: Options = {}) => list.bandLinesOf(one, { width: 84, states: {}, ...options });
const textOf = (line: { cells: { text: string }[] }) => line.cells.map((cell) => cell.text).join("");
// The lines as text with no spaces at the end.
const drawn = (one: BandList, options: Options = {}) => linesOf(one, options).map((line) => textOf(line).trimEnd());

const request = (mark: string, name: string, now: string, agent: string) => {
  const id = name.split(" ")[0];
  return `- [${mark}] ${name} :: ${agent} (opus-5-6, claude)\n    now: ${now}\n    plan: /plans/${id}.md\n`;
};
// The press that opens the plan of the request `name`.
const plan = (name: string) => ({ kind: "plan", path: `/plans/${name.split(" ")[0]}.md`, title: `Plan: ${name}` });
const Q2_PLAN = [
  "# Plan", "", "## Tasks", "",
  "- [x] The base is there :: q2-old (Opus 5.6, claude)",
  "- [~] The photos display as today :: q2-server (Opus 5.6, claude)",
  "- [~] The calendar page opens as today :: q2-page (Opus 5.6, claude)",
  "- [ ] Banner is gone :: q2-base (Opus 5.6, claude)",
].join("\n");
const REQUESTS = [
  "# Dispatch\n",
  "- [x] Q1 Old work :: q1 (opus-5-6, claude)\n    plan: /plans/Q1.md\n",
  request("~", "Q2 Repair the gallery", "Builds", "q2-worker"),
  request(" ", "Q3 Calendar page", "wait for the merge of Q2", "q3-page"),
  request(" ", "Q4 Shop cart", "wait for the merge of Q2", "q4-cart"),
  request(" ", "Q5 Drag-to-sort", "wait for the merge of Q2", "q5-sort"),
  request(" ", "Q6 Blog", "wait for the merge of Q2", "q6-blog"),
  request("!", "Q7 My delivery prices", "Sign in to PrintCo to start the order", "q7-prices"),
].join("");
const STATES = { "q2-server": "working", "q2-page": "idle", "q4-cart": "blocked" };
const requests = async () => (await read({ "0-dispatch.md": REQUESTS, "/plans/Q2.md": Q2_PLAN })).lists[0] as BandList;

test("R1 to R3: the band of the plan: what the person must do, the running tasks with their agents, and one line for a shared wait", async () => {
  assert.deepEqual(drawn(await requests(), { states: STATES }), [
    "▲ Q7 My delivery prices  Sign in to PrintCo to start the order               you",
    "● Q2 Repair the gallery  The photos display as today              q2-server  working",
    "                         The calendar page opens as today         q2-page    idle",
    "○ Q3 Q4 Q5 Q6            wait for the merge of Q2                            ▸ names",
  ]);
});

test("R1: a row keeps its first line now:, and a row in the old form shows complete", async () => {
  const { lists } = await read({
    "a.md": "- [~] Q3 Page favorites: approved, waits for the merge of Q2 and for the sign-in of the person :: q3-page (opus, claude)\n- [!] Q7 Limits\n    > words\n    now: Sign in \n    now: other\n",
  });
  assert.equal(lists[0]!.rows[0]!.now, "Sign in");
  assert.deepEqual(drawn(lists[0]!, { width: 72 }), [
    "▲ Q7 Limits  Sign in                                                 you",
    "● Q3 Page favorites: approved, waits for the merge of Q2    q3-page",
    "  and for the sign-in of the person",
  ]);
});

test("R2: the order is needs, in progress, to do, on hold; two waits, running rows and rows with no line now: do not share", async () => {
  const text = [
    "- [-] H1 Later\n    now: paused", "- [ ] A1 One\n    now: wait for X", "- [ ] B1 Two\n    now: wait for Y", "- [ ] A2 Three\n    now: wait for X",
    "- [~] R1 Run\n    now: Builds", "- [~] R2 Run\n    now: Builds", "- [-] H2 Later\n    now: paused", "- [!] N1 Ask\n    now: Decide", "- [!] N2 Ask\n    now: Decide",
    "- [ ] Build", "- [ ] Review",
  ].join("\n");
  assert.deepEqual(drawn((await read({ "a.md": text })).lists[0]!), [
    "▲ N1 N2   Decide" + " ".repeat(61) + "▸ names",
    "● R1 Run  Builds",
    "● R2 Run  Builds",
    "○ A1 A2   wait for X" + " ".repeat(57) + "▸ names",
    "○ B1 Two  wait for Y",
    "○ Build",
    "○ Review",
    "– H1 H2   paused" + " ".repeat(61) + "▸ names",
  ]);
});

test("R2, R11: a press opens the names of a shared line, and each name opens its own plan, also after a change of the order", async () => {
  const one = await requests();
  const shared = linesOf(one).at(-1)!.press as BandPress & { kind: "names" };
  assert.equal(shared.kind, "names");
  const open = linesOf(one, { opened: [shared.key], states: STATES });
  assert.deepEqual(open.slice(3).map(textOf).map((line) => line.trimEnd()), [
    "○ Q3 Q4 Q5 Q6            wait for the merge of Q2                            ▾ less",
    "  Q3 Calendar page                                                q3-page",
    "  Q4 Shop cart                                                    q4-cart    blocked",
    "  Q5 Drag-to-sort                                                 q5-sort",
    "  Q6 Blog                                                         q6-blog",
  ]);
  assert.deepEqual(open.map((line) => line.press), [
    plan("Q7 My delivery prices"), plan("Q2 Repair the gallery"), plan("Q2 Repair the gallery"), shared,
    ...["Q3 Calendar page", "Q4 Shop cart", "Q5 Drag-to-sort", "Q6 Blog"].map(plan),
  ]);
  // Q3 now needs the person: its line opens the plan of Q3, and the key of the shared line is the same.
  const changed = (await read({ "0-dispatch.md": REQUESTS.replace("- [ ] Q3", "- [!] Q3") })).lists[0]!;
  const lines = linesOf(changed);
  assert.deepEqual(lines.find((line) => textOf(line).includes("Q3 Calendar"))?.press, plan("Q3 Calendar page"));
  assert.deepEqual(lines.at(-1)!.press, shared);
  // A row with no plan does nothing.
  assert.equal(linesOf((await read({ "a.md": "- [~] Build" })).lists[0]!)[0]!.press, undefined);
});

test("Without a mouse, a shared line has the full names and no press", async () => {
  const lines = linesOf(await requests(), { hasMouse: false }).slice(3);
  assert.deepEqual(lines.map((line) => textOf(line).trimEnd()), [
    "○ Q3 Calendar page, Q4 Shop cart, Q5 Drag-to-sort, Q6 Blog",
    "                         wait for the merge of Q2",
  ]);
  assert.deepEqual(lines.map((line) => line.press), [undefined, undefined]);
});

test("R3: a request with no running task shows its text and its owner; an ordinary list and a list of one plan show their open tasks", async () => {
  const own = (await read({ "a.md": REQUESTS, "/plans/Q2.md": "## Tasks\n- [ ] Banner is gone :: q2-base" })).lists[0]!;
  assert.equal(drawn(own)[1], "● Q2 Repair the gallery  Builds                                   q2-worker");
  assert.equal(drawn((await read({ "a.md": REQUESTS })).lists[0]!)[1], "● Q2 Repair the gallery  Builds                                   q2-worker");
  const { lists } = await read({
    "a.md": "# Work\n- [x] Done\n- [~] Build :: ann, ben\n  - [ ] Test\n  - [x] Read\n- [ ] Ship",
    "b.md": "# Whole\nplan: /plans/Q2.md", "/plans/Q2.md": Q2_PLAN, "c.md": "- [x] All done",
  });
  assert.deepEqual(lists.map((one) => one.name), ["Work", "Whole"]);
  assert.deepEqual(drawn(lists[0]!, { width: 40, states: { ben: "working" } }), [
    "● Build                     ann",
    "                            ben  working",
    "  ○ Test",
    "○ Ship",
  ]);
  assert.deepEqual(lists[1]!.rows.map((row) => row.text), ["The photos display as today", "The calendar page opens as today", "Banner is gone"]);
});

test("R4: a list whose plan a row of another list names does not show, also when that row is done", async () => {
  const files = { "0.md": REQUESTS, "Q1.md": "# Q1\nplan: /plans/Q1.md", "Q2.md": "# Q2\nplan: /plans/Q2.md", "Q9.md": "# Q9\nplan: /plans/Q9.md" };
  const plans = { "/plans/Q1.md": Q2_PLAN, "/plans/Q2.md": Q2_PLAN, "/plans/Q9.md": Q2_PLAN };
  assert.deepEqual((await read({ ...files, ...plans })).lists.map((one) => one.name), ["Dispatch", "Q9"]);
});

test("R4: the old files of a front desk give one row for each request that is not done", async () => {
  const old = (id: string, text: string) => `- [~] ${id} ${text} :: ${id.toLowerCase()}-agent (opus-5-6, claude)\n    > the words of the person\n    plan: /plans/${id}.md\n`;
  const { lists } = await read({
    "0-dispatch.md": `# Dispatch\n\n- [x] Q1 Name :: q1 (opus-5-6, claude)\n${old("Q2", "Runtime: building the base")}${old("Q3", "Chat: approved, waits for the merge of Q2")}`,
    "Q2.md": "# Q2 Runtime\nplan: /plans/Q2.md", "Q3.md": "# Q3 Chat\nplan: /plans/Q3.md",
    "/plans/Q2.md": "## Tasks\n- [ ] T1 Build", "/plans/Q3.md": "## Tasks\n- [ ] T1 Build",
  });
  assert.equal(lists.length, 1);
  assert.deepEqual(drawn(lists[0]!, { width: 72 }), [
    "● Q2 Runtime: building the base                                 q2-agent",
    "● Q3 Chat: approved, waits for the merge of Q2                  q3-agent",
  ]);
});

test("R4: the band has no model, harness or fraction", async () => {
  const text = drawn(await requests(), { states: STATES }).join("\n");
  assert.doesNotMatch(text, /opus|claude|\d\/\d/i);
});

test("The band: each line fills its width, a long text wraps and is complete, and in a narrow band the text is below the name", async () => {
  const one = await requests();
  for (const width of [12, 20, 39, 60, 71, 72, 84, 120]) {
    for (const line of linesOf(one, { width, states: STATES })) assert.equal(list.cellsOf(textOf(line)), width);
  }
  assert.deepEqual(drawn(one, { width: 50, states: STATES }), [
    "▲ Q7 My delivery prices                    you",
    "  Sign in to PrintCo to start the order",
    "● Q2 Repair the gallery         q2-server  working",
    "  The photos display as today",
    "  The calendar page opens as    q2-page    idle",
    "  today",
    "○ Q3 Q4 Q5 Q6                              ▸ names",
    "  wait for the merge of Q2",
  ]);
  const long = (await read({ "a.md": `- [ ] Q1 Name\n    now: ${"word ".repeat(30)}` })).lists[0]!;
  const lines = drawn(long);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(" ").match(/word/g)?.length, 30);
  // A harness gives its own measure.
  assert.deepEqual(list.wrapTo("aa bb", 4, (text) => text.length * 2), ["aa", "bb"]);
  assert.deepEqual(list.wrapTo("abcdef gh", 4), ["abcd", "ef", "gh"]);
});

test("The first line of each task of the band has the mark of the task", async () => {
  const marks = linesOf(await requests(), { states: STATES, width: 60 }).map((line) => line.mark);
  assert.deepEqual(marks.filter((mark) => mark !== undefined), ["needs", "doing", "open"]);
  assert.ok(marks.length > 3);
});

test("The styles of the band: the mark has the color of the state, and a wait is dim", async () => {
  const [needs, doing, , wait] = linesOf(await requests(), { states: STATES });
  assert.deepEqual(needs!.cells.map((cell) => cell.style), [{ color: "warning" }, { bold: true }, { bold: true }, { color: "warning" }]);
  assert.deepEqual(doing!.cells.map((cell) => cell.style), [{ color: "success" }, {}, {}, {}, { color: "success" }]);
  assert.deepEqual(wait!.cells.map((cell) => cell.style), Array(4).fill({ dimColor: true }));
});

test("The line with the name of a list, for the first list and for each other list", () => {
  const texts = (cells: list.TopCell[]) => cells.map((cell) => (cell.kind === "fill" ? "*" : cell.kind === "frame" ? cell.text : "label" in cell ? cell.label : "")).join("");
  assert.equal(texts(list.bandTitleOf("Dispatch", 40, true)), "╭─ Dispatch *─╮");
  assert.equal(texts(list.bandTitleOf("Dispatch", 40, false)), "├─ Dispatch *─┤");
  assert.equal(texts(list.bandTitleOf("Dispatch", 12, true)), "╭─ Disp… *─╮");
});

test("The box above a dialog: at most 9 lines of at most 39 cells, the rows for the person first, and no word for a press", async () => {
  const one = await requests();
  const box = list.bandDialogOf([one], STATES);
  assert.equal(box.name, "Dispatch");
  assert.deepEqual(box.body.map((line) => textOf(line).trimEnd()), [
    "▲ Q7 My delivery prices         you",
    "  Sign in to PrintCo to start the order",
    "● Q2 Repair the      q2-server  working",
    "  gallery",
    "  The photos display as today",
    "  The calendar page  q2-page    idle",
    "  opens as today",
    "○ Q3 Q4 Q5 Q6",
    "  wait for the merge of Q2",
  ]);
  const two = list.bandDialogOf([one, { ...one, name: "Second" }], STATES);
  assert.equal(two.body.length, 9);
  assert.equal(textOf(two.body[8]!), "↓ 11 more lines");
  const small = (await read({ "a.md": "# A\n- [ ] One", "b.md": "# B\n- [ ] Two" })).lists;
  assert.deepEqual(list.bandDialogOf(small, {}).body.map((line) => textOf(line).trimEnd()), ["○ One", "B", "○ Two"]);
  for (const line of [...box.body, ...two.body]) assert.ok(list.cellsOf(textOf(line)) <= 39);
});

test("R5: the word of each agent from Hive, and no word for an error, no output or another state", async () => {
  const agent = (name: string, status: string) => ({ name, pane: "w1", harness: "claude", status });
  const output = JSON.stringify({ outcome: "ok", error: null, result: [agent("a", "working"), agent("b", "blocked"), agent("c", "idle"), agent("d", "done"), agent("e", "unknown"), null] });
  assert.deepEqual(list.agentStatesOf(output), { a: "working", b: "blocked", c: "idle", d: "idle" });
  for (const wrong of ["", "hive: not found", "null", "[]", '{"outcome":"failed","error":"x","result":null}']) assert.deepEqual(list.agentStatesOf(wrong), {});
  const one = (await read({ "a.md": "- [~] Build :: a\n- [~] Test :: constructor" })).lists[0]!;
  assert.deepEqual(drawn(one, { width: 40, states: { a: "working" } }), ["● Build             a            working", "● Test              constructor"]);
  assert.deepEqual(drawn(one, { width: 40, states: { a: "idle" } }), ["● Build                a            idle", "● Test                 constructor"]);
  assert.deepEqual(drawn(one, { width: 40 }), ["● Build                      a", "● Test                       constructor"]);
});

// The state of the tabs.

const doc = (name: string) => ({ path: `/d/${name}.md`, title: name });
const [A, B, C] = [doc("a"), doc("b"), doc("c")];
const shows = (...docs: { path: string; title: string }[]) => docs.reduce<ReadTab[]>((tabs, one) => helpers.shownTabIn(tabs, one), []);
// The version `path` that a show replaces, with a file that can be read.
const replacing = (path: string) => ({ path, isReadable: true });
const unreadOf = (tabs: ReadTab[]) => tabs.filter((one) => one.unread !== undefined).map((one) => one.title);

test("R6: each show is unread until the person opens it, or acts while it is on the screen", () => {
  const tabs = shows(A, B, C);
  assert.deepEqual(unreadOf(tabs), ["a", "b", "c"]);
  assert.deepEqual(unreadOf(helpers.openedIn(tabs, A)), ["b", "c"]);
  assert.deepEqual(unreadOf(helpers.seenIn(tabs, C.path, true)), ["a", "b"]);
  assert.equal(helpers.seenIn(tabs, C.path, false), tabs);
  assert.equal(helpers.seenIn(tabs, "", true), tabs);
  const read = helpers.openedIn(tabs, A);
  assert.equal(helpers.openedIn(read, A), read);
  assert.deepEqual(unreadOf(helpers.unreadIn(read, A.path)), ["a", "b", "c"]);
  // A choice in the "+" list: an open tab keeps its place, and a closed document comes at the end.
  assert.deepEqual(helpers.openedIn(tabs, B).map((one) => one.title), ["a", "b", "c"]);
  assert.deepEqual(helpers.openedIn(shows(A), B), [...shows(A), B]);
  // The state stays over a restart.
  assert.ok((JSON.parse(JSON.stringify(tabs)) as ReadTab[]).every(helpers.isReadTab));
});

test("R6: a tab from a file that a person can edit has the right fields", () => {
  assert.ok(helpers.isReadTab({ ...A }));
  assert.ok(helpers.isReadTab({ ...A, unread: 2, isFinished: true, versions: [B.path], old: B.path }));
  for (const wrong of [{ unread: "1" }, { isFinished: false }, { versions: [] }, { versions: ["b"] }, { versions: B.path }, { old: B.path }, { title: 5 }]) {
    assert.equal(helpers.isReadTab({ ...A, ...wrong } as never), false, JSON.stringify(wrong));
  }
  assert.equal(helpers.isReadTab(null), false);
});

test("R8: a new version takes the tab of the version before it, and the line above the text opens each version", () => {
  const second = helpers.shownTabIn(shows(A, B), C, replacing(A.path));
  assert.deepEqual(second, [{ ...C, unread: 3, versions: [A.path] }, { ...B, unread: 2 }]);
  const D = doc("d");
  const third = helpers.shownTabIn(second, D, replacing(C.path));
  assert.deepEqual(third.map((one) => one.title), ["d", "b"]);
  assert.deepEqual(list.versionLineOf(third[0]!), { text: "Version 3 of 3", links: [{ label: "Open version 2", path: C.path }] });
  const middle = helpers.versionIn(third, D.path, C.path);
  assert.equal(helpers.fileOf(middle[0]!), C.path);
  assert.deepEqual(list.versionLineOf(middle[0]!), { text: "Version 2 of 3", links: [{ label: "Open version 1", path: A.path }, { label: "Back to version 3", path: D.path }] });
  // A view by an agent shows the document again.
  assert.equal(helpers.fileOf(helpers.unreadIn(middle, D.path)[0]!), D.path);
  const back = helpers.versionIn(middle, D.path, D.path);
  assert.deepEqual(back, third);
  assert.equal(helpers.fileOf(back[0]!), D.path);
  // The tab of the version before is closed: the new tab comes at the end. The new version has its own tab: it moves.
  assert.deepEqual(helpers.shownTabIn(shows(B), C, replacing(A.path)).map((one) => [one.title, one.versions]), [["b", undefined], ["c", [A.path]]]);
  assert.deepEqual(helpers.shownTabIn(shows(A, B, C), C, replacing(A.path)).map((one) => one.title), ["c", "b"]);
  // A rewrite of the same file has no version, and a show of the newest version keeps its versions.
  assert.equal(list.versionLineOf(helpers.shownTabIn(shows(A), A, replacing(A.path))[0]!), undefined);
  assert.deepEqual(helpers.shownTabIn(second, C)[0]!.versions, [A.path]);
});

test("R8: a version whose file cannot be read gives its place and the versions before it, and no link to it", () => {
  const D = doc("d");
  const lost = (path: string) => ({ path, isReadable: false });
  assert.deepEqual(helpers.shownTabIn(shows(A, B), C, lost(A.path)), [{ ...C, unread: 3 }, { ...B, unread: 2 }]);
  const second = helpers.shownTabIn(shows(A, B), C, replacing(A.path));
  assert.deepEqual(helpers.shownTabIn(second, D, lost(C.path))[0], { ...D, unread: 4, versions: [A.path] });
  // The document had the lost version before: that link goes too.
  assert.equal(helpers.shownTabIn(second, C, lost(A.path))[0]!.versions, undefined);
});

test("R8: a version whose file is gone leaves the versions of its tab, and the line names the other versions", () => {
  const D = doc("d");
  const second = helpers.shownTabIn(shows(A, B), C, replacing(A.path));
  const middle = helpers.versionIn(helpers.shownTabIn(second, D, replacing(C.path)), D.path, C.path);
  const after = helpers.withoutVersion(middle, D.path, A.path);
  assert.deepEqual(list.versionLineOf(after[0]!), { text: "Version 1 of 2", links: [{ label: "Back to version 2", path: D.path }] });
  assert.deepEqual(after[1], middle[1]);
  // The version on the screen stays: its text is there.
  assert.deepEqual(helpers.withoutVersion(after, D.path, C.path), after);
  // The last version goes: the document has no line.
  assert.deepEqual(helpers.withoutVersion(second, C.path, A.path), [{ ...C, unread: 3 }, { ...B, unread: 2 }]);
  // The document is no version of itself.
  assert.deepEqual(helpers.withoutVersion(second, C.path, C.path), second);
});

test("R9: a done row finishes its plan, when no open row names it and each list file can be read", async () => {
  const both = "- [x] Q1 One\n    plan: /d/a.md\n- [x] Q2 Two\n    plan: /d/b.md\n- [x] Q3 Three\n";
  const seen = await read({ "x.md": both, "y.md": "- [~] Q2 Again\n    plan: /d/b.md" });
  assert.deepEqual([seen.finished, seen.open], [[A.path], [B.path]]);
  assert.deepEqual((await read({ "x.md": both, "y.md": undefined })).finished, []);
  assert.deepEqual((await read({ "x.md": "- [ ] Q9 Other" })).finished, []);
  assert.deepEqual((await read({})).finished, []);
});

test("R9: a finished tab keeps its mark, and leaves when it is read and not in view", () => {
  const none = { finished: [], open: [] };
  const tabs = helpers.finishedIn(shows(A, B), { finished: [A.path], open: [] });
  assert.equal(tabs[0]!.isFinished, true);
  assert.equal(helpers.finishedIn(tabs, none), tabs);
  assert.equal(helpers.finishedIn(tabs, { finished: [A.path], open: [] }), tabs);
  assert.equal(helpers.finishedIn(tabs, { finished: [], open: [A.path] })[0]!.isFinished, undefined);
  assert.equal(helpers.stayingIn(tabs, B.path), tabs);
  const read = helpers.openedIn(tabs, A);
  assert.equal(helpers.stayingIn(read, A.path), read);
  assert.deepEqual(helpers.stayingIn(read, B.path).map((one) => one.title), ["b"]);
  // A show of the same document keeps the mark. A new version is a new document: it has no mark.
  assert.deepEqual(helpers.shownTabIn(tabs, A)[0], { ...A, unread: 3, isFinished: true });
  assert.equal(helpers.shownTabIn(tabs, C, replacing(A.path))[0]!.isFinished, undefined);
});

test("The \"+\" list has the open tabs first, then the other documents, each group in the order of the documents", () => {
  const documents = ["d", "c", "b", "a"].map((name, at) => ({ ...doc(name), shown: at }));
  const tabs = helpers.openedIn(shows(A, C), C);
  const rows = helpers.documentRowsOf(documents, tabs, { unix: undefined, windows: undefined }, "");
  assert.deepEqual(rows.map((row) => [row.path, row.isOpen, row.isUnread]), [[C.path, true, false], [A.path, true, true], ["/d/d.md", false, false], [B.path, false, false]]);
  assert.deepEqual(helpers.documentRowsOf(documents, tabs, { unix: undefined, windows: undefined }, "/B.").map((row) => row.path), [B.path]);
});

// The line "New to read".

test("R10: the line names the document in view when it is unread, else the newest unread document", () => {
  const tabs = shows(A, B, C);
  assert.equal(list.newToRead(tabs, A.path, false)?.title, "a");
  // A is unread, B is read and in view: the line names A.
  assert.equal(list.newToRead(helpers.openedIn(shows(A, B), B), B.path, false)?.title, "a");
  assert.equal(list.newToRead(helpers.unreadIn(tabs, B.path), "", false)?.title, "b");
  assert.equal(list.newToRead(tabs, A.path, true), undefined);
  assert.equal(list.newToRead([A], A.path, false), undefined);
  assert.equal(list.newToRead([], "", false), undefined);
  // The order of the tabs does not change.
  assert.deepEqual(tabs.map((one) => one.title), ["a", "b", "c"]);
});

test("R10: the text of the line, with the count of the other unread documents, cut at the title", () => {
  const blog = { path: "/d/n.md", title: "Plan: Q6 Blog on the computer" };
  const tabs = shows(A, blog);
  const lineOf = (width: number, all = tabs) => list.newToReadLine(all, all.find((one) => one.path === blog.path)!, width);
  assert.deepEqual(lineOf(60), { path: blog.path, text: "• New to read: Q6 Blog on the computer and 1 more ", command: "  /sidecar" });
  assert.deepEqual(lineOf(50), { path: blog.path, text: "• New to read: Q6 Blog on th… and 1 more", command: "  /sidecar" });
  assert.deepEqual(lineOf(40), { path: blog.path, text: "• New to read: Q6 Blog on th… and 1 more", command: "" });
  assert.equal(lineOf(60, shows(blog)).text.trimEnd(), "• New to read: Q6 Blog on the computer");
  for (const width of [8, 20, 30, 45, 80]) assert.equal(list.cellsOf(lineOf(width).text + lineOf(width).command), width);
});

// The tab row.

const rowText = (line: TabCell[]) => " ".repeat(line[0]!.at) + line.map((cell) => cell.pieces.map((piece) => piece.text).join("")).join("");
const SIX = ["Q7 PrintCo plan", "Q5 Drag-to-sort", "Q2 Main menu", "Q3 Calendar page", "Q4 Shop cart", "Q6 Blog"].map((title, at): ReadTab => ({
  path: `/d/${at}.md`, title: `Plan: ${title}`, ...([0, 1, 4].includes(at) ? { unread: at + 1 } : {}),
}));

test("R7: each title is complete, and a tab that does not fit starts a new line", () => {
  assert.deepEqual(list.tabLinesOf(SIX, "/d/5.md", 73).map(rowText), [
    " + │•Q7 PrintCo plan │•Q5 Drag-to-sort │ Q2 Main menu │ Q3 Calendar page ",
    "   │•Q4 Shop cart │ Q6 Blog ✕ ",
  ]);
  // One cell less moves the last tab of the first line.
  assert.deepEqual(list.tabLinesOf(SIX, "/d/5.md", 72).map((line) => line.length), [4, 3]);
  // "+" is in view: no tab has a close mark.
  assert.doesNotMatch(list.tabLinesOf(SIX, list.PLUS, 74).map(rowText).join(""), /✕/);
  assert.equal(list.tabLinesOf([], list.PLUS, 74).map(rowText).join(), " + ");
});

test("R7: 25 open tabs are in view at 60 columns, and only a title that is wider than a line ends with …", () => {
  const tabs = Array.from({ length: 25 }, (_, at): ReadTab => ({ path: `/d/${at}.md`, title: `Plan: Q${at} A title of 24 cells`, unread: at + 1 }));
  const lines = list.tabLinesOf(tabs, "/d/3.md", 60);
  assert.deepEqual(lines.flat().slice(1).map((cell) => cell.path), tabs.map((one) => one.path));
  for (const line of lines) assert.ok(list.cellsOf(rowText(line)) <= 60);
  const text = lines.map(rowText).join("\n");
  for (const one of tabs) assert.ok(text.includes(one.title.slice(6)));
  // The widest title that fits a line of 30 cells has 24 cells. The tab in view also has the close mark.
  const wide = (cells: number, shown: string) => rowText(list.tabLinesOf([{ path: "/d/w.md", title: "x".repeat(cells) }], shown, 30)[0]!);
  assert.equal(wide(24, ""), ` + │ ${"x".repeat(24)} `);
  assert.equal(wide(25, ""), ` + │ ${"x".repeat(23)}… `);
  assert.equal(wide(23, "/d/w.md"), ` + │ ${"x".repeat(21)}… ✕ `);
});

test("R7: the target of a press uses the line and the column", () => {
  const lines = list.tabLinesOf(SIX, "/d/5.md", 74);
  const at = (line: number, text: string) => list.tabTargetAt(lines, line, rowText(lines[line]!).indexOf(text));
  assert.deepEqual(at(0, "+"), { path: list.PLUS, isClose: false });
  assert.deepEqual(at(0, "Q5"), { path: "/d/1.md", isClose: false });
  assert.deepEqual(at(1, "Q4"), { path: "/d/4.md", isClose: false });
  assert.deepEqual(at(1, "Q6"), { path: "/d/5.md", isClose: false });
  assert.deepEqual(at(1, "✕"), { path: "/d/5.md", isClose: true });
  assert.equal(list.tabTargetAt(lines, 1, 0), undefined);
  assert.equal(list.tabTargetAt(lines, 1, 60), undefined);
  assert.equal(list.tabTargetAt(lines, 2, 5), undefined);
});

test("R7: a drag puts the tab below the pointer, also on another line, and a second move at the same place changes nothing", () => {
  const drag = (path: string, line: number, column: number) => {
    const to = list.dragPlaceOf(SIX, "/d/5.md", path, { line, column }, 74);
    const after = helpers.movedIn(SIX, path, to, () => true);
    assert.equal(list.dragPlaceOf(after, "/d/5.md", path, { line, column }, 74), after.findIndex((one) => one.path === path));
    return after.map((one) => one.path.slice(3, 4)).join("");
  };
  assert.equal(drag("/d/0.md", 0, 5), "012345");
  // The pointer is on the wide tab 1, but tab 0 would not be below it yet.
  assert.equal(drag("/d/0.md", 0, 21), "102345");
  assert.equal(drag("/d/2.md", 0, 4), "201345");
  assert.equal(drag("/d/0.md", 1, 5), "123405");
  assert.equal(drag("/d/5.md", 0, 6), "501234");
  // Beside the last tab of a line, on "+", above the row and below it.
  assert.equal(drag("/d/2.md", 1, 70), "013452");
  assert.equal(drag("/d/3.md", 0, 0), "301245");
  assert.equal(drag("/d/3.md", -2, 0), "301245");
  assert.equal(drag("/d/0.md", 9, 70), "123450");
  assert.equal(list.dragPlaceOf(SIX, "", "/d/gone.md", { line: 0, column: 5 }, 74), -1);
});

test("R7: Left and Right go through + and all tabs, and stop at the ends", () => {
  assert.equal(list.markAfter(SIX, list.PLUS, 1), "/d/0.md");
  assert.equal(list.markAfter(SIX, "/d/3.md", 1), "/d/4.md");
  assert.equal(list.markAfter(SIX, "/d/4.md", -1), "/d/3.md");
  assert.equal(list.markAfter(SIX, "/d/5.md", 1), "/d/5.md");
  assert.equal(list.markAfter(SIX, list.PLUS, -1), list.PLUS);
});

// The replies.

test("The descriptions, the notes and /band never say that the band shows a document, and the schema of show has replaces", () => {
  const hidden = { isHidden: false, isCollapsed: false, hasSurvey: false, isTooShort: false, title: "Blog" };
  const states = [{}, { isHidden: true }, { isCollapsed: true }, { hasSurvey: true }, { isTooShort: true }].map((one) => ({ ...hidden, ...one }));
  const texts = [
    ...[replies.CLAUDE_TOOL_FACTS, replies.PI_TOOL_FACTS].flatMap((facts) => [replies.showToolText("/docs", "pane", facts), replies.tabsToolText(facts)]),
    ...states.map(replies.noticeNote),
    ...Object.values(list.NOTICE_BAND_LINES),
  ];
  for (const text of texts) assert.doesNotMatch(text, /(^|[^/])band (above the prompt )?shows|closed documents/);
  for (const state of states) assert.match(replies.noticeNote(state), /"New to read: Blog"/);
  assert.equal(new Set(states.map(replies.noticeNote)).size, 5);
  assert.equal(replies.noticeNote({ ...hidden, isHidden: true, title: "" }), "");
  assert.ok(replies.tabsToolText(replies.PI_TOOL_FACTS).startsWith("Tab, close, rename, order, pane"));
  assert.deepEqual(Object.keys(replies.SHOW_INPUT_SCHEMA.properties), ["path", "title", "heading", "line", "replaces"]);
  assert.deepEqual(replies.SHOW_INPUT_SCHEMA.required, ["path", "title"]);
});

test("The replies say what the person sees: no screen, a changed file, the full window, and a closed pane with no tab", () => {
  const band = { isHidden: true, isCollapsed: false, hasSurvey: false, isTooShort: false, title: "Blog" };
  assert.equal(replies.documentNote(false, "The pane is closed.", band), "No person sees this session: it has no screen.");
  assert.equal(replies.documentNote(true, "", undefined), "");
  assert.equal(replies.documentNote(true, "The pane is closed.", { ...band, title: "" }), "The pane is closed.");
  assert.equal(replies.viewErrorReply("No heading.", "/d/a.md", ""), "No heading. The file changed during the call. The tab /d/a.md is in view.");
  assert.doesNotMatch(replies.viewErrorReply("No heading.", "/d/a.md", replies.PI_OFF_SCREEN), /is in view/);
  assert.equal(replies.windowOpenReply(replies.documentWindowNote({ isTooShort: false, isPicking: true })), 'The full window of `/sidecar` is open. The full window shows the list of the documents ("+"). A press on the tab of a document shows the document.');
  assert.match(replies.documentWindowNote({ isTooShort: true, isPicking: true }), /no room for a document in the full window/);
  assert.equal(replies.windowTabReply("/d/a.md", "", ""), "The tab /d/a.md is in view.");
  assert.equal(replies.closedReply("", false, "pane"), "The pane is closed. No tab is open.");
  assert.equal(replies.tabListReply([], "", { head: "The pane is open.", isPicking: true, screen: null }), "The pane is open. No tab is open.");
  assert.equal(replies.tabListReply([{ ...A }], A.path, { head: "H", isPicking: true, screen: "S" }), 'H The open tabs, in the order of the row:\n1. "a", /d/a.md\nThe list of the documents ("+") is in view.');
});

test("R8: the action list says when the screen shows a version before the document", () => {
  const tabs = helpers.versionIn(helpers.shownTabIn(shows(A, B), C, replacing(A.path)), C.path, A.path);
  const lines = (shown: string, options: { isPicking?: boolean; screen?: string | null } = {}) =>
    replies.tabListReply(tabs, shown, { head: "H", isPicking: false, screen: "S", ...options }).split("\n").slice(3);
  assert.deepEqual(lines(C.path), ["The tab in view shows an older version of its document: /d/a.md.", "S"]);
  assert.deepEqual(lines(B.path), ["S"]);
  assert.deepEqual(lines(C.path, { screen: null }), []);
  assert.deepEqual(lines(C.path, { isPicking: true }), ['The list of the documents ("+") is in view.']);
});

test("/band answers when the line New to read is the only line", () => {
  assert.equal(list.bandCommandOf("", 0, 1, false, list.NOTICE_BAND_LINES), "toggle");
  assert.equal(list.bandCommandOf("", 0, 0, false, list.NOTICE_BAND_LINES), "there is no task list and nothing new to read.");
  assert.match(list.hideLineOf([], list.NOTICE_BAND_LINES), /not on the screen/);
});

// The shared cases, against the library alone: a small harness that keeps the tabs and whether the pane is on the screen.
for (const c of READ_CASES) {
  test(`rules: ${c.name}${c.harness ? "" : " (each harness)"}`, () => {
    const isPi = c.harness === "pi";
    const files = { ...c.files };
    let isOpen = c.where === "pane";
    let isWindow = false;
    let tabs: ReadTab[] = [];
    let shown = "";
    for (const one of c.before) {
      tabs = helpers.shownTabIn(tabs, one);
      shown = one.path;
    }
    if (c.gone) delete files[c.gone];
    if (c.paneBefore === "closed") isOpen = false;
    const notice = () => {
      const named = list.newToRead(tabs, shown, isOpen || isWindow);
      return { isHidden: false, isCollapsed: false, hasSurvey: false, isTooShort: false, title: named ? list.tabTitleOf(named.title) : "" };
    };
    const place = () => {
      if (isOpen) return "";
      if (isPi) return c.where === "pane" ? replies.PI_PANE_CLOSED : replies.PI_OFF_SCREEN;
      return replies.paneNoteOf(c.where === "pane" ? undefined : { isPlaced: false, isShown: false });
    };
    const note = () => replies.documentNote(true, place(), notice());
    const run = (): { result: string } | { error: string } => {
      const input = c.call.input as Record<string, any>;
      if (c.call.tool === "show") {
        const version = input.replaces === undefined ? undefined : { path: input.replaces, isReadable: files[input.replaces] !== undefined };
        const wrong = replies.showCallError(input, helpers.isOneLine, helpers.isDocument) || replies.showFileError(input.path, files[input.path], input) ||
          (version ? replies.replacesError(version, tabs) : "");
        if (wrong) return { error: wrong };
        tabs = helpers.shownTabIn(tabs, { path: input.path, title: input.title }, version);
        shown = input.path;
        isOpen = c.where === "pane";
        const text = files[input.path]!;
        const at = placeOf(input, text);
        const plan = list.isPlan(input.title) ? replies.tasksNote(list.planTasks(text), isPi ? "tasks" : "sidecar:tasks") : "";
        return { result: replies.showReply(input.title, at, note(), plan) };
      }
      const wrong = replies.tabsErrorOf(input, tabs, helpers.isOneLine, (path) => replies.placeError(files[path]!, input));
      if (wrong) return { error: replies.toolError(wrong) };
      switch (input.action) {
        case "list":
          return { result: replies.tabListReply(tabs, shown, { head: replies.openPaneReply(note()), isPicking: false, screen: isOpen ? replies.screenNote(undefined, "pane") : null }) };
        case "close":
          ({ list: tabs, shown } = helpers.closedIn(tabs, shown, input.path));
          return { result: replies.closeReply(input.path) };
        case "rename":
          tabs = helpers.renamedIn(tabs, input.path, input.title);
          return { result: replies.renameReply(input.path, input.title) };
        case "move":
          tabs = helpers.movedIn(tabs, input.path, input.position - 1, () => true);
          return { result: replies.moveReply(input.path, input.position, note()) };
        case "view":
          tabs = helpers.unreadIn(tabs, input.path);
          shown = input.path;
          return { result: replies.viewReply(input.path, placeOf(input, files[input.path]!), note()) };
        case "open_pane":
          if (c.where === "narrow") {
            isWindow = true;
            return { result: replies.windowOpenReply("") };
          }
          isOpen = true;
          return { result: replies.openPaneReply(note()) };
        default:
          isOpen = false;
          return { result: replies.closedReply(replies.noticeNote(notice()), tabs.length > 0, c.where === "pane" ? "pane" : "full window") };
      }
    };
    assert.deepEqual(run(), c.reply);
    assert.deepEqual({ tabs, view: shown, ...(c.after.pane === undefined ? {} : { pane: isOpen ? "open" : "closed" }) }, c.after);
  });
}

test("R8, R9, R11: a row that still names the version before is a row of the tab with the new version", () => {
  const tabs = helpers.shownTabIn([{ path: "/d/1.md", title: "Plan: A" }, { path: "/d/b.md", title: "Plan: B" }], { path: "/d/2.md", title: "Plan: A" }, replacing("/d/1.md"));
  assert.deepEqual(["/d/1.md", "/d/2.md", "/d/b.md", "/d/c.md"].map((path) => helpers.tabPathOf(tabs, path)), ["/d/2.md", "/d/2.md", "/d/b.md", "/d/c.md"]);
  const isFinished = (after: ReadTab[]) => after.map((one) => one.isFinished === true);
  const done = helpers.finishedIn(tabs, { finished: ["/d/1.md"], open: [] });
  assert.deepEqual(isFinished(done), [true, false]);
  assert.deepEqual(isFinished(helpers.finishedIn(done, { finished: [], open: ["/d/1.md"] })), [false, false]);
  // The row of the version before is done, and a row of the new version is open.
  assert.deepEqual(isFinished(helpers.finishedIn(tabs, { finished: ["/d/1.md"], open: ["/d/2.md"] })), [false, false]);
  // The version before has its own tab again: the row is a row of that tab.
  assert.equal(helpers.tabPathOf(helpers.openedIn(tabs, { path: "/d/1.md", title: "Plan: A" }), "/d/1.md"), "/d/1.md");
});

test("the name of a group is above its first row in the \"+\" list, and the moves of the rows count it", () => {
  // Two open and two closed rows: the field, the header and the line, "Open", 2 rows, "Finished or closed", 2 rows.
  assert.deepEqual([0, 1, 2, 3].map((index) => helpers.rowStartOf(index, 2)), [4, 7, 11, 14]);
  assert.equal(helpers.listLinesOf(4, 2), 17);
  // One group has one name: only open rows, and only closed rows.
  assert.deepEqual([helpers.rowStartOf(1, 2), helpers.listLinesOf(2, 2)], [7, 10]);
  assert.deepEqual([helpers.rowStartOf(1, 0), helpers.listLinesOf(2, 0)], [7, 10]);
  assert.equal(helpers.listLinesOf(0, 0), 3);
  // In 8 lines, the third row (the lines 11 to 13) is completely in view from the line 6.
  assert.equal(helpers.rowTopOf(0, 2, 8, 2), 6);
  // From the line 6, the rows 1 and 2 are completely in view: the row 0 went out above, and the row 3 is below.
  assert.deepEqual([0, 1, 2, 3].map((row) => helpers.rowInViewOf(4, 6, 8, row, 2)), [1, 1, 2, 2]);
});

function placeOf(input: Record<string, any>, text: string) {
  const place = replies.placeIn(input);
  return place ? replies.placeWords(helpers.placeTargetOf(input.path, text, place).section) : "";
}

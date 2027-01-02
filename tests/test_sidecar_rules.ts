// The rules of the library of sidecar that need no harness: the band, the tab row, the unread documents, and the replies.
import assert from "node:assert/strict";
import { test } from "node:test";

import * as helpers from "../mods/sidecar/hooks/helpers.ts";
import type { ReadTab } from "../mods/sidecar/hooks/helpers.ts";
import * as list from "../mods/sidecar/hooks/list.ts";
import type { BandList, TabCell } from "../mods/sidecar/hooks/list.ts";
import * as replies from "../mods/sidecar/hooks/replies.ts";
import { BAND_EXAMPLE, READ_CASES } from "../mods/sidecar/tests/cases.ts";
import { SPINNER } from "../mods/quiet/hooks/rules.ts";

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
const linesOf = (one: BandList, options: Options = {}) => list.bandLinesOf(one, { width: 84, isCompletedShown: false, tabs: [], ...options });
const textOf = (line: { cells: { text: string }[] }) => line.cells.map((cell) => cell.text).join("");
// The lines as text with no spaces at the end.
const drawn = (one: BandList, options: Options = {}) => linesOf(one, options).map((line) => textOf(line).trimEnd());
// The line with the name of a list, as text.
const titleOf = (...args: Parameters<typeof list.bandTitleOf>) => {
  const cells = list.bandTitleOf(...args).map((cell) => (cell.kind === "fill" ? undefined : cell.kind === "frame" ? cell.text : cell.label));
  const free = args[1] - list.cellsOf(cells.join(""));
  return cells.map((text) => text ?? "─".repeat(free)).join("");
};

const request = (mark: string, id: string, name = "Name") => `- [${mark}] ${id} ${name} :: ${id.toLowerCase()}-owner (opus-5-6, claude)\n    plan: /plans/${id}.md\n`;
const TASKS = "## Tasks\n- [x] Read\n- [ ] Write :: w-one (gpt-6.2-sol)\n- [~] Draw\n- [-] Wait\n- [!] Ask\n";

for (const { columns, isCompletedShown, lines } of BAND_EXAMPLE.frames) {
  test(`Scene 1: the lines of the example list at ${columns} columns${isCompletedShown ? ", with the finished rows" : ""}`, async () => {
    const plans = Object.fromEntries(Object.entries(BAND_EXAMPLE.plans).map(([name, text]) => [`/plans/${name}`, text]));
    const one = (await read({ "0-requests.md": BAND_EXAMPLE.list, ...plans })).lists[0]!;
    const rows = linesOf(one, { width: columns - 4, isCompletedShown }).map((line) => `│ ${textOf(line)} │`);
    assert.deepEqual([titleOf(one.name, columns, true, isCompletedShown), ...rows], lines.slice(0, -1));
  });
}

test("The rows keep the order of the file, and each task of a plan shows in the order of the plan, only below a row in progress or a row that needs the person", async () => {
  const text = ["-", " ", "~", "!", "x"].map((mark, at) => request(mark, `Q${at}`)).join("") + "- [ ] Q9 Last\n";
  const plans = Object.fromEntries([0, 1, 2, 3, 4].map((at) => [`/plans/Q${at}.md`, TASKS]));
  const one = (await read({ "a.md": text, ...plans })).lists[0]!;
  const names = (options: Options) => drawn(one, options).map((line) => line.slice(0, 12).trimEnd());
  const tasks = ["  □ Write", "  ● Draw", "  – Wait", "  ▲ Ask"];
  assert.deepEqual(names({}), ["– Q0 Name", "□ Q1 Name", "● Q2 Name", ...tasks, "▲ Q3 Name", ...tasks, "□ Q9 Last"]);
  assert.deepEqual(names({ isCompletedShown: true }), [
    "– Q0 Name", "□ Q1 Name", "● Q2 Name", "  ✓ Read", ...tasks, "▲ Q3 Name", "  ✓ Read", ...tasks, "✓ Q4 Name", "□ Q9 Last",
  ]);
});

test("A done row shows while a deeper row below it is open, and a list in which each row is done does not show", async () => {
  const { lists } = await read({ "a.md": "- [x] One\n  - [x] Two\n  - [ ] Three\n- [x] Four\n", "b.md": "- [x] All done\n" });
  assert.deepEqual(lists.map((one) => one.name), ["a"]);
  assert.deepEqual(drawn(lists[0]!, { width: 30 }), ["✓ One", "  □ Three"]);
});

test("A line now: changes nothing: the band shows the name, the status, the agent and the model", async () => {
  const one = (await read({ "a.md": "- [~] Q1 Name :: q1-owner (opus-5-6, claude)\n    now: Builds\n    > words\n- [ ] Q2 Other\n    now: wait\n- [ ] Q3 Third\n    now: wait\n" })).lists[0]!;
  assert.deepEqual(drawn(one, { width: 60 }), [
    "● Q1 Name                  in-progress  q1-owner  opus-5-6",
    "□ Q2 Other                 to-do",
    "□ Q3 Third                 to-do",
  ]);
});

test("R4: a list whose plan a row of another list names does not show, also when that row is done", async () => {
  const files = { "0.md": `# Requests\n${request("x", "Q1")}${request("~", "Q2")}`, "Q1.md": "# Q1\nplan: /plans/Q1.md", "Q2.md": "# Q2\nplan: /plans/Q2.md", "Q9.md": "# Q9\nplan: /plans/Q9.md" };
  const plans = { "/plans/Q1.md": TASKS, "/plans/Q2.md": TASKS, "/plans/Q9.md": TASKS };
  assert.deepEqual((await read({ ...files, ...plans })).lists.map((one) => one.name), ["Requests", "Q9"]);
});

test("Each row has one line of the full width at each width, with names of 5 to 80 characters", async () => {
  const marks = ["~", "!", " ", "-"];
  const rows = Array.from({ length: 76 }, (_, at) => `${"  ".repeat(at % 12)}- [${marks[at % 4]}] ${"n".repeat(at + 5)} :: importer-reviewer (claude-opus-5-6)`);
  const one = (await read({ "a.md": rows.join("\n") })).lists[0]!;
  for (let width = 26; width <= 196; width++) {
    const lines = linesOf(one, { width });
    assert.equal(lines.length, 76);
    for (const line of lines) assert.equal(list.cellsOf(textOf(line)), width);
    // The top line has the full width too.
    for (const name of ["abc", "n".repeat(17), "n".repeat(200)]) assert.equal(list.cellsOf(titleOf(name, width + 4, true, false)), width + 4);
  }
});

test("The model goes first, then the status, then the agent; a row with more than one agent then has one line", async () => {
  const one = (await read({ "a.md": "- [~] Import limits :: importer-reviewer, ann (gpt-6.2-sol, codex)\n- [ ] Next\n" })).lists[0]!;
  const at = (width: number) => drawn(one, { width });
  assert.deepEqual(at(71), [
    "● Import limits           in-progress  importer-reviewer  gpt-6.2-sol",
    "                                       ann                gpt-6.2-sol",
    "□ Next                    to-do",
  ]);
  // One cell less than the 24 cells of the name takes the next column.
  assert.deepEqual(at(70)[0], "● Import limits                       in-progress  importer-reviewer");
  assert.deepEqual(at(58)[0], "● Import limits           in-progress  importer-reviewer");
  assert.deepEqual(at(57)[0], "● Import limits                       importer-reviewer");
  assert.deepEqual(at(45), ["● Import limits           importer-reviewer", "                          ann", "□ Next"]);
  assert.deepEqual(at(44), ["● Import limits", "□ Next"]);
});

test("The arrow shows while a press opens the plan: its file is there, or a tab with the plan or its next version is open", async () => {
  const one = (await read({ "a.md": `${request("~", "Q1")}${request(" ", "Q2")}- [ ] Q3 No plan\n`, "/plans/Q1.md": TASKS })).lists[0]!;
  const arrows = (options: Options = {}) => drawn(one, options).filter((line) => !line.startsWith(" ")).map((line) => line.endsWith(" ›"));
  assert.deepEqual(arrows(), [true, false, false]);
  assert.deepEqual(arrows({ tabs: [{ path: "/plans/Q2.md", title: "Plan" }] }), [true, true, false]);
  assert.deepEqual(arrows({ tabs: [{ path: "/plans/Q2-2.md", title: "Plan", versions: ["/plans/Q2.md"] }] }), [true, true, false]);
  // Without a mouse no press works.
  assert.deepEqual(arrows({ hasMouse: false }), [false, false, false]);
  // A task below a request and a row of a list with one plan open that plan.
  assert.deepEqual(linesOf(one).map((line) => line.press?.path), [...Array(5).fill("/plans/Q1.md"), "/plans/Q2.md", undefined]);
  assert.equal(linesOf(one)[1]!.press?.title, "Plan: Q1 Name");
  const whole = (await read({ "b.md": "# Whole\nplan: /plans/Q1.md", "/plans/Q1.md": TASKS })).lists[0]!;
  assert.deepEqual(linesOf(whole).map((line) => [line.press, textOf(line).endsWith(" ›")]), Array(4).fill([{ path: "/plans/Q1.md", title: "Plan: Whole" }, true]));
});

test("The styles of the band: a row that needs the person is yellow and bold, a mark in progress is purple, and the other rows are dim", async () => {
  const text = ["!", "~", " ", "-", "x"].map((mark) => `- [${mark}] Name :: owner`).join("\n");
  const lines = linesOf((await read({ "a.md": text })).lists[0]!, { isCompletedShown: true });
  const styles = lines.map((line) => line.cells.filter((cell) => cell.text.trim() !== "").map(({ style }) => [style.color, style.bold === true, style.dimColor === true, style.strikethrough === true]));
  const [yellow, purple, green, bare, dim] = [["warning", true, false, false], ["#ca80ff", false, false, false], ["success", false, false, false], [undefined, false, false, false], [undefined, false, true, false]];
  // The mark, the name, the status and the agent.
  assert.deepEqual(styles, [
    [yellow, yellow, yellow, bare],
    [purple, bare, purple, bare],
    [dim, dim, dim, dim],
    [dim, dim, dim, dim],
    [green, [undefined, false, true, true], green, dim],
  ]);
});

test("The line with the name of a list: the first line has the control, which is only its arrow below 34 columns, and no control where no press works", () => {
  assert.equal(titleOf("Requests", 40, true, false), "╭─ Requests ──────── ▸ Show completed ─╮");
  assert.equal(titleOf("Requests", 40, true, true), "╭─ Requests ──────── ▾ Hide completed ─╮");
  assert.equal(titleOf("Requests", 40, false, true), `├─ Requests ${"─".repeat(26)}─┤`);
  assert.equal(titleOf("Requests", 40, true, undefined), `╭─ Requests ${"─".repeat(26)}─╮`);
  assert.equal(titleOf("Requests of the month", 34, true, false), "╭─ Requests… ─ ▸ Show completed ─╮");
  assert.equal(titleOf("Requests", 33, true, false), `╭─ Requests ${"─".repeat(16)} ▸ ─╮`);
});

test("Frames: the working icon of the band has the frames, the times and the still icon of quiet mode in each harness", () => {
  assert.deepEqual(list.WORK_ICON, { claude: { ...SPINNER.claude, frames: [...SPINNER.claude.frames] }, pi: { ...SPINNER.pi, frames: [...SPINNER.pi.frames] } });
});

test("Same cells: a row in progress and a row that needs the person have one moving cell, its icon, and each of its frames has the width of the still icon", async () => {
  const { lists } = await read({ "a.md": "# A\n- [~] One :: a-one, a-two (opus)\n  - [!] Two\n- [ ] Open\n- [-] Hold\n- [x] Done\n", "/plans/none.md": "" });
  const lines = linesOf(lists[0]!, { isCompletedShown: true });
  // The second line has the second agent of the first row, with no icon.
  assert.deepEqual(lines.map((line) => line.cells.flatMap((cell) => (cell.motion ? [cell.motion, cell.text] : []))), [["work", "●"], [], ["flash", "▲"], [], [], []]);
  for (const cell of lines.flatMap((line) => line.cells).filter((one) => one.motion)) {
    for (const harness of ["claude", "pi"] as const) {
      const { frames } = list.framesOf(cell, harness)!;
      assert.deepEqual(frames.map((frame) => list.cellsOf(frame.text)), frames.map(() => 1));
    }
  }
});

test("The box above a dialog: 4 of 6 requests in the cells of the band, then the count of the others; 4 requests have no count", async () => {
  const text = ["~", "!", "~", " ", "!", "-", "x"].map((mark, at) => request(mark, `Q${at}`, at === 1 ? "A name that is longer than the room of its column in a box of 79 cells" : "Name")).join("");
  const one = (await read({ "a.md": `# Requests\n${text}`, "/plans/Q0.md": TASKS })).lists[0]!;
  const open = { ...one, rows: one.rows.filter((row) => row.level === 0 && row.mark !== "done") };
  const box = list.bandDialogOf([one], 116);
  assert.equal(box.name, "Requests");
  assert.equal(box.body.length, 5);
  assert.equal(textOf(box.body[4]!), "↓ 2 more, 1 needs-you");
  const width = list.cellsOf(textOf(box.body[0]!));
  assert.equal(width, 79);
  const band = linesOf(open, { width, hasMouse: false });
  // The icons of the box stand still: "✻" for a row in progress, and "▲" for a row that needs the person.
  const cellsIn = (lines: { cells: list.Cell[] }[]) =>
    lines.map((line) => line.cells.map(({ motion, ...cell }) => (motion === "work" ? { ...cell, text: "✻" } : cell)));
  assert.ok(box.body.flatMap((line) => line.cells).every((cell) => cell.motion === undefined));
  assert.deepEqual(box.body.map((line) => textOf(line)[0]), ["✻", "▲", "✻", "□", "↓"]);
  assert.deepEqual(cellsIn(box.body.slice(0, 4)), cellsIn(band.slice(0, 4)));
  const four = { ...one, rows: open.rows.slice(0, 4) };
  assert.deepEqual(cellsIn(list.bandDialogOf([four], 116).body), cellsIn(linesOf(four, { width, hasMouse: false })));
});

test("The box above a dialog counts the line of a second agent, also while no row that shows has an agent", async () => {
  const rows = "- [ ] Row 1\n- [ ] Row 2\n- [ ] Row 3\n- [ ] Row 4\n";
  const review = "- [!] Review :: one, two (Opus 5.6, claude)\n";
  const { lists } = await read({ "a.md": `# Small tasks\n${rows}${review}`, "b.md": `# Alpha\n${rows}`, "c.md": `# Beta\n${review}` });
  const textsOf = (all: list.BandList[], room: number) => list.bandDialogOf(all, room).body.map((line) => textOf(line).trim().split(/ {2,}/)[0]);
  // The agents need a room of 31 cells: 24 for the mark and the name, 5 for the agent, and 2 blank cells. With less room, the
  // row has one line.
  for (const [room, count] of [[30, 1], [31, 2], [36, 2], [116, 2]] as const) {
    const expected = ["□ Row 1", "□ Row 2", "□ Row 3", "□ Row 4", `↓ ${count} more, 1 needs-you`];
    assert.deepEqual(textsOf(lists.slice(0, 1), room), expected);
    assert.deepEqual(textsOf(lists.slice(1), room), expected);
  }
});

test("The box above a dialog: a row that needs the person shows as the last line, and only the line of its second agent is hidden", async () => {
  const { lists } = await read({ "a.md": "# Alpha\n- [ ] Row 1\n- [ ] Row 2\n- [ ] Row 3\n- [!] Review :: one, two (Opus 5.6, claude)\n" });
  const texts = list.bandDialogOf(lists, 116).body.map((line) => textOf(line).trim());
  assert.deepEqual(texts.map((text) => text.split(/ {2,}/)[0]), ["□ Row 1", "□ Row 2", "□ Row 3", "▲ Review", "↓ 1 more"]);
});

test("The box above a dialog reads each row as many times with short names as with names that fill the box", async () => {
  const readsFor = async (name: string) => {
    const text = Array.from({ length: 30 }, () => `- [ ] ${name} :: one (Opus 5.6, claude)\n`).join("");
    const one = (await read({ "a.md": `# Requests\n${text}` })).lists[0]!;
    let reads = 0;
    const rows = one.rows.map((row) => Object.defineProperty({ ...row }, "text", { enumerable: true, get: () => ((reads += 1), name) }));
    list.bandDialogOf([{ ...one, rows }], 116);
    return reads;
  };
  const filled = await readsFor("x".repeat(79));
  assert.ok(filled > 0);
  assert.equal(await readsFor("Row"), filled);
});

test("The box above a dialog is as wide as its rows, and never wider than its room", async () => {
  const one = (await read({ "a.md": "# Requests\n- [~] Page :: page (Opus 5.6, claude)\n- [ ] Search :: search (Opus 5.6, claude)\n" })).lists[0]!;
  const widthsAt = (room: number) => list.bandDialogOf([one], room).body.map((line) => list.cellsOf(textOf(line)));
  // 24 for the mark and the name, 13 for the status, 8 for the agent, 10 for the model, and 2 blank cells.
  assert.deepEqual(widthsAt(116), [57, 57]);
  // The longest name that shows is whole: 8 for its indent, 2 for its mark, 30 for its text, then 13 for the status, and 2 blank cells.
  const deep = { ...one, rows: [{ ...one.rows[0]!, level: 4, text: "x".repeat(30), agent: "", model: "" }] };
  assert.deepEqual(list.bandDialogOf([deep], 116).body.map(textOf), [`${" ".repeat(8)}✻ ${"x".repeat(30)}  in-progress  `]);
  for (let room = 8; room <= 116; room++) assert.ok(widthsAt(room).every((width) => width <= Math.min(room, 79)), `room ${room}`);
});

test("The box above a dialog: the name of a second list and the line of a second agent each take one of the 4 lines", async () => {
  const { lists } = await read({
    "a.md": "# Alpha\n- [~] Build :: one, two (Opus 5.6, claude)\n",
    "b.md": "# Beta\n- [!] Ask\n- [~] Test :: three, four (Opus 5.6, claude)\n",
  });
  const textsOf = (all: list.BandList[]) => list.bandDialogOf(all, 116).body.map((line) => textOf(line).trim());
  const texts = textsOf(lists);
  assert.deepEqual(texts.map((text) => text.split(/ {2,}/)[0]), ["✻ Build", "two", "Beta", "▲ Ask", "↓ 2 more"]);
  // The hidden line of the second agent counts, with no second count of its state.
  assert.equal(textsOf(lists.slice(1).concat(lists[0]!)).at(-1), "↓ 2 more");
});

test("The box above a dialog: when only names of lists are hidden, the last line counts these lists", async () => {
  const rows = "- [ ] Row 1\n- [ ] Row 2\n- [ ] Row 3\n- [ ] Row 4\n";
  const waits = "- [x] Build\n  - [!] Review\n";
  const { lists } = await read({ "a.md": `# Alpha\n${rows}`, "b.md": `# Beta\n${waits}`, "c.md": `# Gamma\n${waits}` });
  const textsOf = (all: list.BandList[]) => list.bandDialogOf(all, 116).body.map((line) => textOf(line).trimEnd());
  assert.equal(textsOf(lists)[3], "□ Row 4                   to-do");
  assert.deepEqual(textsOf(lists).slice(4), ["↓ 2 more lists"]);
  assert.deepEqual(textsOf(lists.slice(0, 2)).slice(4), ["↓ 1 more list"]);
  assert.deepEqual(textsOf(lists.slice(0, 1)).slice(4), []);
});

test("The lines for the hidden rows count the rows among them that need the person", () => {
  const marks: list.Mark[] = ["needs", "open", "doing", "open", "open", "needs", "needs", "open"];
  assert.deepEqual(list.moreTexts(list.partFrom(marks, 5, 0)), { up: "", down: "↓ 4 more, 2 needs-you" });
  assert.deepEqual(list.moreTexts(list.partFrom(marks, 5, 2)), { up: "↑ 2 more, 1 needs-you", down: "↓ 3 more, 2 needs-you" });
  assert.deepEqual(list.moreTexts(list.partFrom(["open", "open", "open", "open"], 3, 0)), { up: "", down: "↓ 2 more" });
});

test("A body of 2 lines shows one row and the line for the hidden rows while a hidden row below needs the person, else 2 rows", () => {
  const drawn = (marks: list.Mark[], lines: number, start: number) => {
    const part = list.partFrom(marks, lines, start);
    return [part.start, part.end, list.moreTexts(part)];
  };
  const none = { up: "", down: "" };
  const marks: list.Mark[] = ["doing", "open", "needs", "open"];
  assert.deepEqual(drawn(marks, 2, 0), [0, 1, { up: "", down: "↓ 3 more, 1 needs-you" }]);
  assert.deepEqual(drawn(marks, 2, 1), [1, 3, none]);
  assert.deepEqual(drawn(marks, 2, 2), [2, 4, none]);
  assert.deepEqual(drawn(["needs", "open", "open"], 2, 1), [1, 3, none]);
  assert.deepEqual(drawn(["doing", "open", "open"], 2, 0), [0, 2, none]);
  assert.deepEqual(drawn(marks, 1, 0), [0, 1, none]);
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

test('The line "New to read" keeps an emoji of a cut title whole', () => {
  const doc = { path: "/d/r.md", title: "Review 👩🏽‍💻 icons", unread: 1 };
  const lineOf = (width: number) => list.newToReadLine([doc], doc, width);
  assert.deepEqual(lineOf(35), { path: doc.path, text: "• New to read: Review 👩🏽‍💻…", command: "  /sidecar" });
  assert.deepEqual(lineOf(34), { path: doc.path, text: "• New to read: Review 👩🏽‍💻 icons    ", command: "" });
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

// Run: node --test tests/test_ask_user_question.ts
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  type Action,
  apply,
  formatResult,
  initialState,
  type Question,
  review,
  tabWindow,
  validate,
} from "../pi/ask-user-question/logic.ts";

const single: Question = {
  question: "Which layout?",
  header: "Layout",
  options: [
    { label: "Summary", description: "First" },
    { label: "Details", description: "Last" },
  ],
};
const multi: Question = {
  question: "Which checks?",
  header: "Checks",
  multiSelect: true,
  options: [
    { label: "Link", description: "" },
    { label: "Title", description: "" },
    { label: "Date", description: "" },
  ],
};

// Only the host modules are stubbed. The pending view uses unstyled, single-width text in these tests.
const modules = new Map([
  ["typebox", "export const Type = new Proxy({}, { get: () => () => ({}) });"],
  ["@earendil-works/pi-coding-agent", "export const getSelectListTheme = () => ({});"],
  ["@earendil-works/pi-tui", `
    export class Text {}
    export class Editor {}
    export const CURSOR_MARKER = '', Key = {}, decodePrintableKey = null, isKeyRepeat = null, matchesKey = null;
    export const visibleWidth = s => s.length, truncateToWidth = (s, w) => s.slice(0, w);
    export const wrapTextWithAnsi = s => s.split('\\n');
  `],
]);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const source = modules.get(specifier);
    if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
    return next(specifier, context);
  },
});
const { default: register } = await import("../pi/ask-user-question/index.ts");
hooks.deregister();

function ask(text: string, questions = [single, multi], signal?: AbortSignal, selector?: object) {
  const editor = { getText: () => text, render: () => ["", ...text.split("\n"), ""] };
  const rows = (...lines: string[]) => ({ render: () => lines });
  const queue = { children: [] };
  const other = { children: [rows("one", "two")] };
  const above = { children: [] };
  let focus: object | null = selector ?? editor;
  const slot = { children: [focus] };
  const tui = {
    terminal: { rows: 20 },
    children: [
      { children: [rows("transcript")] }, queue, { children: [] }, above, slot, other, { children: [rows("~", "model")] },
    ],
    overlay: false,
    getFocusedComponent: () => focus,
    setFocus(component: object | null) { focus = component; },
    requestRender() {},
    hasOverlay() { return this.overlay; },
  };
  const theme = { fg: (_color, s) => s, style: (s) => s };
  const dialogs: string[] = [];
  let widget;
  let dialog;
  let tool;
  register({ on() {}, events: { emit() {} }, registerTool(value) { tool = value; } });
  const { promise, resolve } = Promise.withResolvers<null>();
  function close() {
    text = dialogs.at(-1)!; // Pi restores the text it saved when custom() opened.
    slot.children = [editor];
    focus = editor;
    dialog.dispose();
    widget?.render(60); // Pi can render immediately, before the custom promise settles.
    resolve(null);
  }
  const ui = {
    getEditorText: editor.getText,
    setEditorText(value: string) { text = value; },
    setWidget(_key, factory) {
      widget = factory?.(tui, theme);
      above.children = widget ? [rows(""), widget] : [rows("")];
    },
    custom(factory) {
      dialogs.push(text);
      dialog = factory(tui, theme, {}, close);
      focus = dialog;
      slot.children = [dialog];
      return promise;
    },
  };
  const result = tool.execute("id", { questions }, signal, undefined, { mode: "tui", ui });
  return {
    dialogs, result, tui, editor, close, slot,
    queue(...items: string[]) { queue.children = [rows(...items)]; },
    other(...items: string[]) { other.children = [rows(...items)]; },
    focus(component: object | null, panel = component) {
      focus = component;
      slot.children = [panel];
    },
    edit(value: string) { text = value; },
    waiting: () => widget,
    render: (width = 60) => widget?.render(width),
  };
}

test("an empty editor opens the dialog directly", async () => {
  const d = ask("");
  assert.deepEqual(d.dialogs, [""]);
  const dialog = d.tui.getFocusedComponent();
  d.focus({}); // A command submitted before arrival can open a selector after the dialog.
  assert.deepEqual(d.render(), []);
  d.focus(d.editor);
  d.render();
  assert.equal(d.tui.getFocusedComponent(), dialog);
  d.close();
  await d.result;
  assert.equal(d.render(), undefined);
});

test("a draft keeps chat input until the editor is empty and focused after an edit", async () => {
  for (const draft of ["Please ", "a", " "]) {
    const { signal } = new AbortController();
    const d = ask(draft, [single, multi], signal);
    assert.deepEqual(d.dialogs, []);
    const preview = d.render().join("\n");
    assert.match(preview, /Which layout\?/);
    assert.match(preview, /1\. Summary\s+First\s+2\. Details\s+Last/);
    assert.match(preview, /Send or clear your message to answer/);
    assert.doesNotMatch(preview, />|Enter|Esc|Which checks/);
    d.edit(draft + "also check mobile.2");
    assert.match(d.render().join("\n"), /Which layout/);
    d.edit("\n");
    assert.match(d.render().join("\n"), /Which layout/);
    d.edit("");
    d.focus({}); // Settings
    assert.deepEqual(d.render(), []);
    d.focus(null);
    assert.deepEqual(d.render(), []);
    await setImmediate();
    assert.deepEqual(d.dialogs, []);
    d.focus(d.editor);
    d.render();
    d.render();
    await setImmediate();
    assert.deepEqual(d.dialogs, [""]);
    d.close();
    await d.result;
    assert.equal(d.render(), undefined);
    assert.deepEqual(getEventListeners(signal, "abort"), []);
  }
});

test("short windows drop descriptions before choices and keep the prompt and hint", async () => {
  const d = ask("a\nb\nc\nd\ne\nf");
  const compact = d.render();
  assert.equal(compact.length, 6);
  assert.match(compact[0], /Which layout/);
  assert.match(compact[1], /1\. Summary/);
  assert.match(compact[2], /2\. Details/);
  assert.match(compact[3], /Type something/);
  assert.match(compact[4], /Talk this through/);
  assert.match(compact[5], /Send or clear your message to answer/);
  d.tui.terminal.rows = 15;
  assert.deepEqual(d.render(), [compact[0], compact[5]]);
  d.tui.terminal.rows = 22;
  assert.match(d.render().join("\n"), /First\s+2\. Details\s+Last/);
  d.tui.terminal.rows = 21;
  assert.doesNotMatch(d.render().join("\n"), /First|Last/);
  assert.equal(Math.max(...d.render(5).map((line: string) => line.length)), 5);
  d.edit("");
  d.render();
  await setImmediate();
  assert.deepEqual(d.dialogs, [""]);
  d.close();
  await d.result;
});

test("a component beside the chat with the keys does not hold the question; an overlay does", async () => {
  // The pane of sidecar has the keys: it is in the layout beside the chat, not in the dock.
  const pane = {};
  const d = ask("", [single], undefined, pane);
  d.slot.children = [d.editor];
  d.tui.overlay = true;
  assert.deepEqual(d.render(), []);
  await setImmediate();
  assert.deepEqual(d.dialogs, []);
  d.tui.overlay = false;
  d.render();
  await setImmediate();
  assert.deepEqual(d.dialogs, [""]);
  assert.notEqual(d.tui.getFocusedComponent(), pane);
  d.close();
  await d.result;
});

test("a draft with the keys beside the chat shows the question at once", async () => {
  const d = ask("Please ", [single], undefined, {});
  d.slot.children = [d.editor];
  assert.match(d.render().join("\n"), /Which layout\?/);
  assert.deepEqual(d.dialogs, []);
});

test("a selector already open at arrival keeps input until it closes", async () => {
  const selector = {};
  const d = ask("", [single], undefined, selector);
  assert.deepEqual(d.render(), []);
  assert.equal(d.tui.getFocusedComponent(), selector);
  assert.deepEqual(d.dialogs, []);
  d.focus(d.editor);
  d.render();
  await setImmediate();
  assert.deepEqual(d.dialogs, [""]);
  d.close();
  await d.result;
});

test("a delayed selector gives the same dialog back only when empty chat returns", async () => {
  const d = ask("/model opus");
  d.edit("");
  d.render();
  await setImmediate();
  const dialog = d.tui.getFocusedComponent();
  assert.notEqual(dialog, d.editor);
  const selector = {};
  d.focus(selector);
  assert.deepEqual(d.render(), []);
  assert.equal(d.tui.getFocusedComponent(), selector);
  assert.equal(d.slot.children[0], selector);
  d.focus(d.editor);
  d.edit("more");
  assert.match(d.render().join("\n"), /Send or clear/);
  assert.equal(d.tui.getFocusedComponent(), d.editor);
  d.edit("");
  d.render();
  assert.equal(d.tui.getFocusedComponent(), dialog);
  assert.equal(d.slot.children[0], dialog);
  assert.deepEqual(d.dialogs, [""]);
  d.close();
  await d.result;
  assert.equal(d.render(), undefined);
  assert.equal(d.tui.getFocusedComponent(), d.editor);
});

test("aborting the dialog returns to chat or leaves an intervening selector in control", async () => {
  for (const displaced of [false, true]) {
    const controller = new AbortController();
    const d = ask("/share", [single], controller.signal);
    d.edit("");
    d.render();
    await setImmediate();
    assert.deepEqual(d.dialogs, [""]);
    const dialog = d.tui.getFocusedComponent() as ReturnType<typeof createQuestionUI>;
    const press = () => dialog.handleMouse({ type: "press", button: "left", x: 1, y: 1 });
    const panel = {}, input = {};
    if (displaced) d.focus(input, panel);
    // Pi can send a press to the dialog of the last draw.
    press();
    controller.abort();
    press();
    const cancelled = assert.rejects(d.result, { name: "AbortError" });
    await setImmediate();
    assert.equal(d.tui.getFocusedComponent(), displaced ? input : d.editor);
    assert.equal(d.slot.children[0], displaced ? panel : d.editor);
    assert.equal(d.render(), undefined);
    await cancelled;
    assert.deepEqual(getEventListeners(controller.signal, "abort"), []);
  }
});

test("aborting after a selector closes preserves new chat input", async () => {
  const controller = new AbortController();
  const d = ask("/model opus", [single], controller.signal);
  d.edit("");
  d.render();
  await setImmediate();
  assert.deepEqual(d.dialogs, [""]);
  d.focus({});
  d.render();
  d.focus(d.editor);
  d.edit("Z");
  assert.match(d.render().join("\n"), /Send or clear/);
  controller.abort();
  await assert.rejects(d.result, { name: "AbortError" });
  assert.equal(d.editor.getText(), "Z");
  assert.equal(d.tui.getFocusedComponent(), d.editor);
  assert.equal(d.render(), undefined);
});

test("the queue and other widgets share the window with the draft and hint", async () => {
  const d = ask("a\nb\nc\nd\ne\nf");
  d.other();
  d.queue("", "one", "two", "edit queue");
  const compact = d.render();
  assert.deepEqual(compact.map((line: string) => line.trim()), [
    "Which layout?", "1. Summary", "2. Details", "Send or clear your message to answer",
  ]);
  d.queue();
  d.other("one", "two", "three");
  assert.equal(d.render().length, 5);
  assert.match(d.render().at(-1), /Send or clear/);
  d.other();
  assert.match(d.render().join("\n"), /First\s+2\. Details\s+Last/);
  d.edit("");
  d.render();
  await setImmediate();
  d.close();
  await d.result;
});

test("aborting a pending question removes the preview without opening the dialog", async () => {
  const controller = new AbortController();
  const d = ask("draft", [multi], controller.signal);
  assert.deepEqual(d.render().map((line: string) => line.trim()), [
    "Which checks?", "1. Link", "2. Title", "3. Date", "4. Type something…", "5. Talk this through",
    "Send or clear your message to answer",
  ]);
  assert.equal(getEventListeners(controller.signal, "abort").length, 1);
  controller.abort();
  const aborted = assert.rejects(d.result, { name: "AbortError" });
  await setImmediate();
  assert.equal(d.render(), undefined);
  await aborted;
  assert.deepEqual(d.dialogs, []);
  assert.equal(d.editor.getText(), "draft");
  assert.deepEqual(getEventListeners(controller.signal, "abort"), []);
  const interrupted = new AbortController();
  const handoff = ask("draft", [single], interrupted.signal);
  handoff.edit("");
  handoff.render();
  interrupted.abort();
  const rejected = assert.rejects(handoff.result, { name: "AbortError" });
  await setImmediate();
  assert.deepEqual(handoff.dialogs, []);
  await rejected;
  const cancelled = ask("draft", [single], controller.signal);
  assert.equal(cancelled.render(), undefined);
  await assert.rejects(cancelled.result, { name: "AbortError" });
});

const migration = { ...single, question: "When to migrate?", header: "Migration" };
const down = { type: "move", delta: 1 } as const;
const up = { type: "move", delta: -1 } as const;
const right = { type: "tab", delta: 1 } as const;
const left = { type: "tab", delta: -1 } as const;
const enter = { type: "choose" } as const;
const space = { type: "toggle" } as const;
const esc = { type: "cancel" } as const;
const tab = { type: "note" } as const;
const paste = { type: "input" } as const;
const pick = (number: number): Action => ({ type: "pick", index: number - 1 });
const save = (text: string): Action => ({ type: "save", text });

function dialog(...questions: Question[]) {
  const state = initialState(questions);
  const press = (action: Action) => apply(state, questions, action);
  function stay(...actions: Action[]) {
    for (const action of actions) assert.equal(press(action), undefined, `closed on ${action.type}`);
  }
  return {
    state, press, stay,
    result: () => formatResult(questions, state.answers),
    summary: () => review(questions, state.answers),
  };
}

for (const group of [[], [migration]]) {
  test(`single choice: Enter takes the highlight, Right keeps the selection (${group.length + 1} questions)`, () => {
    for (const advance of [enter, right]) {
      const d = dialog(single, ...group);
      d.stay(up, down, up);
      assert.deepEqual(d.state.answers[0].selected, []);
      d.stay(space, down);
      assert.equal(d.state.cursor[0], 1);
      assert.deepEqual(d.state.answers[0].selected, [0]);
      d.stay(advance);
      assert.equal(d.state.tab, 1);
      assert.deepEqual(d.result().structured.answers[0].answers, [advance === enter ? "Details" : "Summary"]);
    }
  });

  test(`multi-select: Enter advances without adding a choice (${group.length + 1} questions)`, () => {
    const d = dialog(multi, ...group);
    d.stay(enter, down, down, down, enter);
    assert.equal(d.state.tab, 0);
    d.stay(space, save("Spelling"), up, pick(4), save("  "), enter);
    assert.equal(d.state.tab, 0);
    d.stay(up, pick(3), pick(1), down, space, space, pick(3), pick(3), up, enter);
    assert.equal(d.state.tab, 1);
    assert.deepEqual(d.result().structured.answers[0].answers, ["Link", "Date"]);
    d.stay(left, pick(1), pick(3), right);
    assert.equal(d.state.tab, 1);
    assert.deepEqual(d.state.answers[0].selected, []);
  });
}

test("a repeated number keeps the choice; Space retracts it and keeps the note", () => {
  const d = dialog(single);
  d.stay(pick(2), pick(2));
  assert.equal(d.state.tab, 0);
  assert.equal(d.state.cursor[0], 1);
  assert.deepEqual(d.state.answers[0].selected, [1]);
  d.stay(tab, save("  Keep headings  "), right, left, space, right);
  assert.equal(d.summary().warning, "Warning: 1 unanswered question: Layout");
  assert.equal(d.summary().send, "Send notes");
  d.state.reviewed = true;
  assert.equal(d.press(enter), "send");
  assert.deepEqual(d.result().structured.answers, [
    { question: "Which layout?", header: "Layout", answers: [], notes: "Keep headings" },
  ]);
  assert.doesNotMatch(d.result().text, /Details/);
});

test("the last row is the discussion action; number, Space and Enter edit it", () => {
  for (const action of [pick(4), space, enter]) {
    const d = dialog(single);
    d.stay(down, down, down, down);
    assert.equal(d.state.cursor[0], 3);
    d.stay(action);
    assert.equal(d.state.editing, "discussion");
    d.stay(esc, up, up, up, up);
    assert.equal(d.state.cursor[0], 0);
  }
});

test("a custom single choice replaces a fixed choice; Enter edits it and a blank save removes it", () => {
  const d = dialog(single);
  d.stay(space, pick(3));
  assert.equal(d.state.cursor[0], 2);
  assert.equal(d.state.editing, "other");
  d.stay(save(" "));
  assert.deepEqual(d.state.answers[0].selected, [0]);
  d.stay(enter, save(" 2026\nreport "));
  assert.equal(d.state.tab, 1);
  assert.deepEqual(d.result().structured.answers[0].answers, ["2026\nreport"]);
  d.stay(left, enter, save("Changed"), left, enter, save("  "));
  assert.equal(d.state.tab, 0);
  assert.deepEqual(d.result().structured.answers[0].answers, []);
  assert.equal(d.state.answers[0].other, "");
});

test("a fixed single choice deselects saved text; retraction does not restore it", () => {
  for (const choose of [pick(2), space, enter]) {
    const d = dialog(single);
    d.stay(pick(3), save("Later"), left, up, choose);
    if (choose !== enter) d.stay(right);
    assert.equal(d.state.tab, 1);
    assert.equal(d.state.answers[0].other, "Later");
    assert.deepEqual(d.result().structured.answers[0].answers, ["Details"]);
    assert.doesNotMatch(d.result().text, /Later/);
    d.stay(left, space);
    assert.deepEqual(d.result().structured.answers[0].answers, []);
    assert.equal(d.state.answers[0].other, "Later");
  }
});

test("Space on saved text replaces the fixed choice, then retracts without advancing", () => {
  const d = dialog(single);
  d.stay(pick(3), save("Later"), left, up, pick(1), down, down, space);
  assert.equal(d.state.editing, undefined);
  assert.equal(d.state.tab, 0);
  assert.deepEqual(d.result().structured.answers[0].answers, ["Later"]);
  d.stay(space, right);
  assert.equal(d.state.tab, 1);
  assert.deepEqual(d.summary(), { warning: "Warning: 1 unanswered question: Layout", send: "" });
  d.state.reviewed = true;
  d.stay(enter, esc);
  assert.equal(d.state.discard, "keep");
  d.stay(enter, left);
  assert.equal(d.state.answers[0].other, "Later");
  assert.deepEqual(d.result().structured.answers[0].answers, []);
  d.stay(esc, down);
  assert.equal(d.press(enter), "decline");
});

test("custom multi-select text joins fixed choices, blank clears only the text", () => {
  const d = dialog(multi);
  d.stay(pick(3), pick(4), save("Spelling"));
  assert.equal(d.state.tab, 0);
  d.stay(enter);
  assert.equal(d.state.tab, 1);
  assert.deepEqual(d.result().structured.answers[0].answers, ["Date", "Spelling"]);
  d.stay(left, space);
  assert.equal(d.state.editing, undefined);
  assert.deepEqual(d.result().structured.answers[0].answers, ["Date"]);
  d.stay(space, up, pick(1));
  assert.deepEqual(d.result().structured.answers[0].answers, ["Link", "Date", "Spelling"]);
  d.stay(pick(4), save("Grammar"));
  assert.deepEqual(d.result().structured.answers[0].answers, ["Link", "Date", "Grammar"]);
  d.stay(up, pick(4), save(" "), enter);
  assert.deepEqual(d.result().structured.answers[0].answers, ["Link", "Date"]);
});

test("deleting saved text leaves an empty editor on Space and no work to discard", () => {
  for (const q of [single, multi]) {
    const d = dialog(q);
    d.stay(pick(q.options.length + 1), save("Later"));
    if (!q.multiSelect) d.stay(left);
    d.stay(up, pick(q.options.length + 1), save(""));
    assert.equal(d.state.tab, 0);
    assert.equal(d.state.answers[0].other, "");
    assert.deepEqual(d.result().structured.answers[0].answers, []);
    d.stay(space);
    assert.equal(d.state.editing, "other");
    d.stay(esc);
    assert.equal(d.press(esc), "decline");
  }
});

test("inactive text does not route paste to notes or let Enter advance a multiple choice", () => {
  const d = dialog(multi);
  d.stay(pick(4), save("Later"), space, up, paste);
  assert.equal(d.state.editing, "other");
  d.stay(esc, enter);
  assert.equal(d.state.tab, 0);
  assert.equal(d.state.answers[0].other, "Later");
  d.stay(down, enter, save("Why?"), left, up, enter);
  assert.equal(d.state.tab, 0);
  assert.deepEqual(d.result().structured.answers[0].discussion, { request: "Why?", tentative: [] });
  d.stay(up, pick(2), down, down, enter);
  assert.equal(d.state.tab, 1);
  assert.deepEqual(d.result().structured.answers[0].discussion, { request: "Why?", tentative: ["Title"] });
  assert.doesNotMatch(d.result().text, /Later/);
});

test("inactive text stays out of partial answers and notes", () => {
  const d = dialog(single, multi);
  d.stay(pick(3), save("Later"), left, space, right, pick(2), enter);
  assert.deepEqual(d.summary(), { warning: "Warning: 1 unanswered question: Layout", send: "Send 1 of 2 answers" });
  assert.deepEqual(d.result().structured.answers[0], { question: "Which layout?", header: "Layout", answers: [] });
  d.stay(left, space, left, tab, save("Note"), right, right);
  assert.equal(d.summary().send, "Send notes");
  assert.deepEqual(d.result().structured.answers[0], { question: "Which layout?", header: "Layout", answers: [], notes: "Note" });
  assert.doesNotMatch(d.result().text, /Later/);
});

test("paste edits custom text before a choice or on that row, otherwise the question note", () => {
  const d = dialog(single, multi);
  d.stay(tab, save("Keep"), paste);
  assert.equal(d.state.editing, "other");
  d.stay(esc, up, pick(2), up, paste);
  assert.equal(d.state.editing, "note");
  d.stay(esc, pick(1), down, down, paste);
  assert.equal(d.state.editing, "other");
  d.stay(esc, down, paste);
  assert.equal(d.state.editing, "note");
  d.stay(save("Keep it"), right, down, down, down, down, paste);
  assert.equal(d.state.editing, "other");
  d.stay(esc, left);
  assert.equal(d.state.answers[0].note, "Keep it");
  d.stay(tab, save(" "));
  assert.equal(d.state.answers[0].note, "");
});

test("discussion keeps other answers and separates tentative choices from decisions", () => {
  const d = dialog(single, multi, migration);
  d.stay(enter, pick(2), pick(4), save("Spelling"), enter, space, tab, save("Context"), pick(4), save("Why migrate?"));
  assert.equal(d.state.tab, 3);
  assert.equal(d.summary().warning, "Warning: 1 unanswered question: Migration");
  assert.equal(d.summary().send, "Send 2 of 3 answers and discussion request");
  const r = d.result();
  assert.deepEqual(r.structured, {
    declined: false,
    answers: [
      { question: "Which layout?", header: "Layout", answers: ["Summary"] },
      { question: "Which checks?", header: "Checks", answers: ["Title", "Spelling"] },
      { question: "When to migrate?", header: "Migration", answers: [], notes: "Context",
        discussion: { request: "Why migrate?", tentative: ["Summary"] } },
    ],
  });
  assert.deepEqual(r.text.split("\n"), [
    'Question: "Which layout?" Answer: "Summary"',
    'Question: "Which checks?" Answer: "Title", "Spelling"',
    'Question: "When to migrate?" Unanswered. No approval. Discussion request: "Why migrate?" Tentative: "Summary" Note: "Context"',
    "Explain each requested point in chat first. Keep the unrelated answers. Ask only questions that still apply.",
  ]);
  d.stay(left, enter, esc, enter, save(" "));
  assert.equal(d.state.tab, 2);
  assert.equal(d.summary().warning, "");
  assert.deepEqual(d.result().structured.answers[2].answers, ["Summary"]);
});

test("a discussion request alone can be corrected, canceled or sent", () => {
  const d = dialog(single);
  d.stay(pick(4), save("Why?"), left, space, save("Why now?"), left, enter, esc, right);
  assert.equal(d.summary().send, "Send discussion request");
  assert.deepEqual(d.result().structured.answers[0].discussion, { request: "Why now?", tentative: [] });
  assert.doesNotMatch(d.result().text, /Tentative:/);
  d.state.reviewed = true;
  assert.equal(d.press(enter), "send");
});

test("Review warns about omissions without jumping, edits, or a second prompt", () => {
  const d = dialog(single, { ...single, header: "Format", question: "Which format?" }, multi,
    { ...single, header: "Export", question: "Which export?" });
  d.stay(enter, right, space, enter, right, right, space, tab, paste, pick(1), down, enter);
  assert.equal(d.state.tab, 4);
  assert.equal(d.state.editing, undefined);
  assert.equal(d.summary().warning, "Warning: 2 unanswered questions: Format, Export");
  assert.equal(d.summary().send, "Send 2 of 4 answers");
  d.state.reviewed = true;
  d.stay(space, tab, paste, pick(1), down, left, right, enter);
  assert.equal(d.state.reviewed, false);
  d.state.reviewed = true;
  d.stay(right);
  assert.equal(d.press(enter), "send");
  assert.equal(d.state.tab, 4);
});

test("an empty Review cannot send; tabs stop at both ends; edits replace prior answers", () => {
  const d = dialog(single);
  d.stay(left, right, right);
  assert.equal(d.state.tab, 1);
  assert.equal(d.summary().send, "");
  d.state.reviewed = true;
  d.stay(enter, left, enter, enter, left, down, enter, enter);
  assert.equal(d.state.tab, 1);
  assert.equal(d.summary().warning, "");
  d.state.reviewed = true;
  assert.equal(d.press(enter), "send");
  assert.equal(d.result().text, 'Question: "Which layout?" Answer: "Details"');
});

test("only explicit discard declines saved work, from a question or Review", () => {
  for (const saved of [[space], [tab, save("note")], [pick(4), save("request"), left]]) {
    for (const location of [[], [right]]) {
      const d = dialog(single);
      d.stay(...saved, ...location);
      const before = structuredClone(d.state);
      d.stay(esc);
      assert.equal(d.state.discard, "keep");
      d.stay(enter, esc, down, esc, esc, down, up, enter);
      assert.deepEqual(d.state, before);
      d.stay(esc, down);
      assert.equal(d.press(enter), "decline");
    }
  }
  const empty = dialog(single);
  empty.stay(tab, esc, right);
  assert.equal(empty.press(esc), "decline");
  assert.equal(dialog(single).press(esc), "decline");
});

test("an unanswered question keeps its identity and note, even with duplicate headers", () => {
  const d = dialog(single, { ...multi, header: "Layout" });
  d.stay(enter, tab, save("Only on weekends"), right);
  assert.equal(d.summary().warning, "Warning: 1 unanswered question: 2. Layout");
  assert.deepEqual(d.result(), {
    text: 'Question: "Which layout?" Answer: "Summary"\nQuestion: "Which checks?" Unanswered. No approval. Note: "Only on weekends"',
    structured: { declined: false, answers: [
      { question: "Which layout?", header: "Layout", answers: ["Summary"] },
      { question: "Which checks?", header: "Layout", answers: [], notes: "Only on weekends" },
    ] },
  });
});

test("validate rejects duplicate questions and duplicate labels", () => {
  assert.equal(validate([single, multi]), null);
  assert.match(validate([single, { ...multi, question: "Which layout?" }]) ?? "", /Duplicate question/);
  const dup = { ...single, options: [single.options[0], { label: "Summary", description: "again" }] };
  assert.match(validate([dup]) ?? "", /Duplicate option label "Summary"/);
});

test("tabWindow keeps the current tab visible and fills the space", () => {
  const w = [10, 10, 10, 10, 10];
  assert.deepEqual(tabWindow(w, 0, 100, 2), [0, 5]);
  // Room for 3 tabs (10+2+10+2+10 = 34).
  assert.deepEqual(tabWindow(w, 0, 34, 2), [0, 3]);
  assert.deepEqual(tabWindow(w, 4, 34, 2), [2, 5]);
  assert.deepEqual(tabWindow(w, 2, 34, 2), [2, 5]);
  assert.deepEqual(tabWindow(w, 2, 33, 2), [2, 4]);
  // The current tab shows even when it alone is too wide.
  assert.deepEqual(tabWindow(w, 3, 5, 2), [3, 4]);
});

// Load the real dialog with a small Pi host. These fixtures fit without wrapping. With `installed`, the dialog uses the
// terminal package of an installed Pi.
async function loadMenu(installed?: string) {
  const { registerHooks } = await import("node:module");
  const modules = new Map([
    ["@earendil-works/pi-coding-agent", "export const getSelectListTheme = () => ({});"],
    ["@earendil-works/pi-tui", `
      export const Key = { up: 'up', down: 'down', left: 'left', right: 'right', tab: 'tab', space: ' ', escape: 'esc', enter: 'enter', ctrl: k => 'ctrl+' + k };
      export const matchesKey = (s, k) => s === k, isKeyRepeat = () => false, decodePrintableKey = s => s;
      export const CURSOR_MARKER = '', visibleWidth = s => s.length, truncateToWidth = s => s, wrapTextWithAnsi = s => s.split('\\n');
      export class Editor {
        setText(s) { this.text = s; }
        getExpandedText() { return this.text; }
        handleInput(s) { if (s === 'enter') this.onSubmit(this.text); else this.text += s; }
        render() { return ['', this.text, '']; }
      }
    `],
  ]);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (installed && specifier === "@earendil-works/pi-tui") return { shortCircuit: true, url: installed };
      const source = modules.get(specifier);
      if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
      return next(specifier, context);
    },
  });
  try {
    // Keep this host separate from other imports of the extension.
    return await import(new URL(`../pi/ask-user-question/ui.ts?${installed ? "installed" : "menu"}`, import.meta.url).href);
  } finally {
    hooks.deregister();
  }
}

const { createQuestionUI } = await loadMenu();
function menu(mode = "regular", rows = 32) {
  const tui = { mode, terminal: { rows }, children: [], requestRender() {} };
  const theme = {
    fg: (color: string, s: string) => `${color}(${s})`,
    style: (s: string, { fg, bold, inverse }: { fg?: string; bold?: boolean; inverse?: boolean }) =>
      fg === "accent" && bold && !inverse ? `accent+bold(${s})` : s,
    bold: String,
  };
  const kb = { getKeys: (action: string) => action === "tui.input.submit" ? ["enter"] : ["ctrl+j"] };
  const ui = createQuestionUI(tui, theme, kb, [multi], assert.fail);
  return (...keys: string[]): string[] => {
    for (const key of keys) ui.handleInput(key);
    return ui.render(108);
  };
}

test("only the empty free-text label is muted, even when an answer matches the placeholder", () => {
  const show = menu();
  const row = (...keys: string[]) => show(...keys).find((line) => line.includes(" 4. "));
  assert.equal(row("3", "down"), "accent(>)text( 4. [ ] )muted(Type something…)");
  assert.equal(row(" ", ..."Type something…"), "accent(>)text( 4. [ ] )Type something…");
  assert.equal(show().at(-2), " muted(Enter Save   Ctrl+J New line   Esc Cancel edit)");
  assert.equal(row("enter"), "accent(>)accent( 4. [x] )accent(Type something…)");
  assert.equal(row(" "), "accent(>)text( 4. [ ] )text(Type something…)");
});

test("action and navigation hints use the description color through Review and Discard", () => {
  const show = menu();
  const nav = "muted( ←→ Change tab   Esc Cancel)";
  assert.deepEqual(show("1").slice(-3, -1), [" muted(↑↓ Move   Space Toggle   Enter Next   Tab Note)", nav]);
  assert.deepEqual(show("right").slice(-3, -1), [" muted(Enter Send answer)", nav]);
  assert.equal(show("esc").at(-2), " muted(↑↓ Move   Enter Choose   Esc Keep editing)");
});

test("in fullscreen mode, only Next and Send are bold and take the accent color", () => {
  const show = menu("fullscreen");
  show("1");
  assert.equal(show().at(-3), " muted(↑↓ Move   Space Toggle   )accent+bold(Enter Next)muted(   Tab Note)");
  assert.equal(show("right").at(-3), " muted()accent+bold(Enter Send answer)muted()");
  assert.equal(show("esc").at(-2), " muted(↑↓ Move   Enter Choose   Esc Keep editing)");
});

test("only the Discard arrow takes the accent color as it moves", () => {
  const show = menu();
  assert.deepEqual(show("1", "esc").slice(3, 5), ["accent(>) Keep editing", "  Discard"]);
  assert.deepEqual(show("down").slice(3, 5), ["  Keep editing", "accent(>) Discard"]);
});

test("the dialog leaves the rows of the widgets above it, such as the band of task lists", () => {
  const lines = (count: number) => ({ render: () => Array(count).fill("band") });
  // Pi puts 1 spacer row before the widgets above the prompt.
  const above = { children: [lines(1)] };
  const slot = { children: [] as object[] };
  const tui = { terminal: { rows: 24 }, children: [{ children: [] }, { children: [] }, above, slot, { children: [] }], requestRender() {} };
  const theme = { fg: (_color: string, s: string) => s, style: String, bold: String };
  const kb = { getKeys: (action: string) => action === "tui.input.submit" ? ["enter"] : ["ctrl+j"] };
  const ui = createQuestionUI(tui, theme, kb, [single, multi], assert.fail);
  slot.children = [ui];
  const alone = ui.render(80);
  above.children = [lines(1), lines(10)];
  const below = ui.render(80);
  // The dialog, the band and the 6 rows of Pi fit in the terminal, and the controls of the dialog show.
  assert.ok(alone.length + 10 + 6 > 24);
  assert.ok(below.length + 10 + 6 <= 24);
  assert.match(below.join("\n"), /←→ Change tab {3}Esc Cancel/);
});

// The terminal package of the installed Pi. CI installs no Pi package.
const install = join(homedir(), ".pi", "agent", "install");
const current = join(install, "current-version");
const packages = existsSync(current)
  ? join(install, "releases", readFileSync(current, "utf8").trim(), "node_modules", "@earendil-works")
  : "";
const piTui = join(packages, "pi-tui", "dist", "index.js");
const installed = packages && existsSync(piTui) ? pathToFileURL(piTui).href : undefined;
const skip = installed ? false : "no installed Pi";
const BYTES: Record<string, string> = { up: "\x1b[A", down: "\x1b[B", right: "\x1b[C", left: "\x1b[D", esc: "\x1b", enter: "\r", tab: "\t", pageDown: "\x1b[6;5~" };

type Screen = { width?: number; rows?: number; create?: typeof createQuestionUI };

// A dialog on the screen of a mouse. Each click is what Pi sends: a press, a release and a click on one cell.
function mouse(t: TestContext, questions: Question[], { width = 80, rows = 40, create = createQuestionUI }: Screen = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  let closed: { answers: ReturnType<typeof initialState>["answers"] } | null | undefined;
  const chat = {}, selector = {};
  const slot: { children: object[] } = { children: [] };
  const tui = {
    mode: "fullscreen",
    terminal: { rows, columns: width },
    children: [{ children: [] }, { children: [] }, slot], // the transcript, the widgets and the slot of the dialog
    focus: undefined as object | undefined,
    requestRender() {},
    setFocus(component: { focused: boolean }) { tui.focus = component; component.focused = true; },
  };
  // The width of the small host counts color codes, so only the installed Pi gets them.
  const fg = (_color: string, s: string) => create === createQuestionUI ? s : `\x1b[33m${s}\x1b[39m`;
  const theme = { fg, style: String, bold: String };
  const kb = { getKeys: (action: string) => action === "tui.input.submit" ? ["enter"] : ["ctrl+j"] };
  const ui = create(tui, theme, kb, questions, (state) => {
    closed = state;
    // Pi gives the keys back to the chat before the next draw.
    ui.focused = false;
    tui.focus = chat;
    ui.dispose();
  });
  slot.children = [ui];
  ui.focused = true;
  const lines = (): string[] => ui.render(width).map((line: string) => line.replace(/\x1b_[^\x07]*\x07|\x1b\[[\d;]*m/g, ""));
  const send = (type: string, x: number, y: number, button = "left") => ui.handleMouse({ type, button, x, y });
  const d = {
    ui, tui, lines, send,
    text: () => lines().join("\n"),
    at(text: string) {
      const y = lines().findIndex((line) => line.includes(text));
      assert.notEqual(y, -1, `${text} is not in\n${lines().join("\n")}`);
      return { x: lines()[y].indexOf(text), y };
    },
    clickAt(x: number, y: number) {
      lines();
      const press = send("press", x, y);
      send("release", x, y);
      send("click", x, y);
      return press;
    },
    click(...texts: string[]) {
      for (const text of texts) {
        t.mock.timers.tick(1000);
        const { x, y } = d.at(text);
        assert.deepEqual(d.clickAt(x, y), { handled: true }, text);
      }
    },
    wait: (ms: number) => t.mock.timers.tick(ms),
    keys(...keys: string[]) {
      for (const key of keys) ui.handleInput(create === createQuestionUI ? key : BYTES[key] ?? key);
    },
    resize({ rows = tui.terminal.rows, columns = width }: { rows?: number; columns?: number }) {
      tui.terminal.rows = rows;
      tui.terminal.columns = width = columns;
    },
    closed: () => closed,
    inChat: () => tui.focus === chat,
    inSelector: () => tui.focus === selector,
    cover() {
      slot.children = [selector];
      ui.focused = false;
      tui.focus = selector;
    },
    uncover() {
      slot.children = [ui];
      tui.setFocus(ui);
    },
    // The answers that Send gives.
    answers: () => formatResult(questions, closed!.answers).structured.answers.map((a) => a.answers),
  };
  return d;
}

const create = installed ? (await loadMenu(installed)).createQuestionUI as typeof createQuestionUI : undefined;
// Each line of an option has its own word, so the screen shows the option of each line.
const words = ["alpha", "beta", "gamma", "delta"];
const parts: Question = {
  question: "Which parts?",
  header: "Parts",
  multiSelect: true,
  options: words.map((word) => ({ label: word.toUpperCase(), description: Array(30).fill(word).join(" ") })),
};

test("the mouse answers both kinds of question, moves between the tabs and sends only in Review", (t) => {
  const d = mouse(t, [single, multi]);
  d.click("2. Details");
  assert.match(d.text(), /✓ Layout[^]*Which checks\?/);
  d.click("1. [ ] Link", "3. [ ] Date");
  assert.match(d.text(), /Which checks\?[^]*1\. \[x\] Link[^]*2\. \[ \] Title[^]*> 3\. \[x\] Date/);
  d.click("1. [x] Link");
  assert.match(d.text(), /> 1\. \[ \] Link[^]*3\. \[x\] Date/);
  d.click("Layout");
  assert.match(d.text(), /Which layout\?/);
  d.click("First"); // the description of Summary
  d.click("Enter Next");
  assert.match(d.text(), /Review your answers/);
  assert.equal(d.closed(), undefined);
  d.click("Enter Send 2 of 2 answers");
  assert.deepEqual(d.answers(), [["Summary"], ["Date"]]);
});

test("spare rows go before the Review warning and both hints", (t) => {
  for (const [rows, spare] of [[14, 0], [16, 2]]) {
    const d = mouse(t, [single], { rows });
    d.keys("right");
    assert.deepEqual(d.lines(), [
      "─".repeat(80),
      "   ○ Layout    Review ",
      " Review your answers",
      "  Layout: Unanswered",
      ...Array(spare).fill(""),
      " Warning: 1 unanswered question: Layout",
      " Nothing to send. ← Return to questions",
      " ←→ Change tab   Esc Cancel",
      "─".repeat(80),
    ]);
  }
});

test("Review without an answer has no Send to click", (t) => {
  const d = mouse(t, [single]);
  d.click("Review");
  d.wait(1000);
  const { x, y } = d.at("Nothing to send");
  assert.equal(d.clickAt(x, y), undefined);
  assert.equal(d.closed(), undefined);
});

test("the two Discard rows take clicks, and the tabs do not", (t) => {
  const d = mouse(t, [single, multi]);
  d.click("2. Details");
  d.keys("esc");
  d.wait(1000);
  const tab = d.at("Layout");
  assert.equal(d.clickAt(tab.x, tab.y), undefined);
  d.click("Keep editing");
  assert.match(d.text(), /Which checks\?/);
  // The second click of a double click on Keep editing is on the question.
  const row = d.at("1. [ ] Link");
  d.clickAt(row.x, row.y);
  assert.doesNotMatch(d.text(), /\[x\]/);
  d.keys("esc");
  d.click("  Discard");
  assert.equal(d.closed(), null);
});

test("a press off the targets goes on to Pi and chooses nothing; so does another button", (t) => {
  const d = mouse(t, [single, multi]);
  d.keys("right");
  const before = d.text();
  const lines = d.lines();
  const blank = lines.findIndex((line, y) => y > d.at("4. [ ]").y && line === "");
  for (const [x, y] of [[5, 0], [5, lines.length - 1], [3, d.at("Which checks?").y], [3, d.at("Which checks?").y + 1], [3, blank], [d.at("Checks").x - 4, 1], [3, d.at("↑↓ Move").y]]) {
    assert.equal(d.clickAt(x, y), undefined, `${x},${y}`);
    assert.equal(d.text(), before);
  }
  const { x, y } = d.at("2. [ ] Title");
  for (const button of ["right", "middle"]) {
    for (const type of ["press", "release", "click"]) assert.equal(d.send(type, x, y, button), undefined);
  }
  // A drag: Pi sends no click after it.
  d.send("press", x, y);
  d.send("drag", x, y + 1);
  d.send("release", x, y + 1);
  assert.equal(d.text(), before);
});

test("a double click answers one question, and one on Next does not send", (t) => {
  const d = mouse(t, [single, migration, { ...single, question: "Third?", header: "Third" }]);
  const row = d.at("2. Details");
  d.clickAt(row.x, row.y);
  d.wait(200);
  assert.deepEqual(d.clickAt(row.x, row.y), { handled: true }); // Pi must not select the word.
  assert.match(d.text(), /✓ Layout +○ Migration +○ Third[^]*When to migrate/);
  d.wait(299);
  d.clickAt(row.x, row.y);
  assert.match(d.text(), /○ Migration/);
  d.wait(1);
  d.clickAt(row.x, row.y);
  assert.match(d.text(), /✓ Migration/);

  const next = mouse(t, [{ ...multi, options: multi.options.slice(0, 2) }]);
  next.click("1. [ ] Link");
  next.click("Enter Next");
  const send = next.at("Enter Send answer");
  next.clickAt(send.x, send.y);
  assert.match(next.text(), /Review your answers/);
  assert.equal(next.closed(), undefined);
});

test("a click on the free text or the discussion opens the field, and a click elsewhere saves it first", (t) => {
  const d = mouse(t, [single, multi]);
  d.click("Type something…");
  assert.match(d.text(), /Enter Save/);
  d.keys(..."Later");
  // The open field takes no click.
  const field = d.at("Later");
  assert.equal(d.clickAt(field.x, field.y), undefined);
  d.click("Checks");
  assert.match(d.text(), /✓ Layout[^]*Which checks\?/);
  d.click("Talk this through");
  d.keys(..."Why?");
  d.click("2. [ ] Title");
  assert.match(d.text(), /Decision open[^]*> 2\. \[x\] Title/);
  d.click("Review", "Enter Send 1 of 2 answers and discussion request");
  assert.deepEqual(d.answers(), [["Later"], []]);
  assert.deepEqual(d.closed()!.answers[1], { selected: [1], other: "", note: "", discussion: "Why?" });
});

test("a click on another option of the same single choice saves the text and takes that option", (t) => {
  const d = mouse(t, [single, multi]);
  d.click("Type something…");
  d.keys(..."Later");
  d.click("1. Summary");
  assert.match(d.text(), /Which checks\?/);
  d.click("Layout");
  assert.match(d.text(), /3\. Later/);
  d.click("Review", "Enter Send 1 of 2 answers");
  assert.deepEqual(d.answers(), [["Summary"], []]);
});

test("a field that closes without a change leaves the answers as they were", (t) => {
  const d = mouse(t, [single, multi]);
  d.keys("down", "down", "x", "enter", "left", "up", "1"); // "x" stays saved, and Summary is the answer.
  d.click("3. x", "Review", "Enter Send 1 of 2 answers");
  assert.deepEqual(d.answers(), [["Summary"], []]);
});

test("in a multiple choice, a click on the saved text turns it on and off", (t) => {
  const d = mouse(t, [multi]);
  d.click("Type something…");
  d.keys(..."Spelling", "enter");
  d.click("4. [x] Spelling");
  assert.match(d.text(), /4\. \[ \] Spelling[^]*Space Toggle/);
  d.click("4. [ ] Spelling");
  assert.match(d.text(), /4\. \[x\] Spelling[^]*Space Toggle/);
});

test("the mouse reaches each of 10 tabs at 80 columns, forward and back", (t) => {
  const questions = Array.from({ length: 10 }, (_, i) => ({ ...single, question: `Question ${i + 1}?`, header: `Topic ${i + 1}` }));
  const d = mouse(t, questions);
  for (let i = 2; i <= 10; i++) {
    d.click("›");
    assert.match(d.text(), new RegExp(`Question ${i}\\?`));
    if (!d.lines()[1].includes("›")) break;
  }
  d.click("Review");
  d.click("Topic 10");
  for (let i = 9; i >= 1; i--) {
    d.click(d.lines()[1].includes("‹") ? "‹" : `Topic ${i} `);
    assert.match(d.text(), new RegExp(`Question ${i}\\?`));
  }
});

const layouts: Question = {
  question: "Which table?",
  header: "Table",
  options: [
    { label: "Rows", description: "One row each", preview: "PREVIEW-A" },
    { label: "Columns", description: "Side by side", preview: "PREVIEW-B" },
  ],
};

for (const width of [80, 120]) {
  test(`in a single choice with previews, the first click shows and the second chooses (${width} columns)`, (t) => {
    const d = mouse(t, [layouts, multi], { width });
    d.click("Side by side");
    assert.match(d.text(), /○ Table[^]*Which table\?[^]*PREVIEW-B/);
    const preview = d.at("PREVIEW-B");
    assert.equal(d.clickAt(preview.x, preview.y), undefined);
    assert.match(d.text(), /○ Table/);
    d.click("2. Columns");
    assert.match(d.text(), /✓ Table[^]*Which checks\?/);
    // The option with the arrow shows its preview from the start, and the free text has none.
    const first = mouse(t, [layouts, multi], { width });
    first.click("1. Rows");
    assert.match(first.text(), /✓ Table/);
    const text = mouse(t, [layouts, multi], { width });
    text.click("Type something…");
    assert.match(text.text(), /Enter Save/);
  });

  test(`a multiple choice with previews turns on with the first click and shows the preview (${width} columns)`, (t) => {
    const d = mouse(t, [{ ...layouts, multiSelect: true }], { width });
    d.click("2. [ ] Columns");
    assert.match(d.text(), /\[x\] Columns/);
    assert.match(d.text(), /PREVIEW-B/);
    d.click("2. [x] Columns");
    assert.match(d.text(), /\[ \] Columns/);
  });
}

test("a press anywhere in the dialog takes the keys back, also when it hits no target", (t) => {
  for (const text of ["Which layout?", "2. Details"]) {
    const d = mouse(t, [single]);
    d.ui.focused = false; // The pane of sidecar has the keys.
    const { x, y } = d.at(text);
    d.send("press", x, y, "right");
    assert.equal(d.tui.focus, undefined);
    d.send("press", x, y);
    assert.equal(d.tui.focus, d.ui);
  }
});

test("a key between the press and the release cancels the click", (t) => {
  const d = mouse(t, [single, multi]);
  const { x, y } = d.at("2. Details");
  d.send("press", x, y);
  d.keys("right");
  d.send("click", x, y);
  assert.doesNotMatch(d.text(), /✓|\[x\]/);
});

test("a click right after a key, before the next draw, hits nothing", (t) => {
  // Right opens Review, which has no options.
  const d = mouse(t, [multi]);
  const link = d.at("1. [ ] Link");
  d.keys("right");
  d.send("press", link.x, link.y);
  d.send("click", link.x, link.y);
  assert.match(d.text(), /Review your answers[^]*Unanswered/);
  // Escape opens Discard. The place of Details must not count as its second row.
  const e = mouse(t, [single]);
  e.keys("1");
  const details = e.at("2. Details");
  e.keys("esc");
  e.send("press", details.x, details.y);
  e.send("click", details.x, details.y);
  assert.equal(e.closed(), undefined);
  assert.match(e.text(), /Discard your answers\?/);
});

test("after Send or Discard, input before the next draw changes no answer and leaves the keys in the chat", (t) => {
  for (const [setup, button, keys, sent] of [
    [["1", "right", "right"], "Enter Send", ["enter"], [["Summary"], []]],
    [["1", "esc"], "  Discard", ["down", "enter"], undefined],
  ] as const) {
    for (const byKey of [false, true]) {
      const d = mouse(t, [single, multi]);
      d.keys(...setup);
      const tab = d.at("Checks");
      const close = d.at(button);
      if (byKey) d.keys(...keys);
      else d.clickAt(close.x + 2, close.y);
      assert.ok(d.inChat());
      for (const { x, y } of [close, tab, { x: 40, y: 3 }]) {
        for (const type of ["press", "release", "click"]) assert.equal(d.send(type, x, y), undefined);
        d.keys("left", "1");
      }
      assert.ok(d.inChat());
      assert.deepEqual(d.closed() && d.answers(), sent ?? null);
    }
  }
});

test("a dialog under a selector ignores the mouse and leaves the keys in the selector", (t) => {
  for (const covers of ["before the press", "between the press and the click", "only between the press and the click"]) {
    const d = mouse(t, [single, multi]);
    d.keys("1", "right", "right");
    const { x, y } = d.at("Enter Send");
    const before = covers === "before the press";
    if (!before) d.send("press", x, y);
    d.cover();
    if (before) {
      assert.equal(d.send("press", x, y), undefined);
      assert.equal(d.send("press", 40, 3), undefined);
      assert.equal(d.send("press", x, y), undefined);
    }
    if (covers.startsWith("only")) d.uncover();
    assert.equal(d.send("click", x, y), undefined, covers);
    assert.equal(d.closed(), undefined);
    if (!covers.startsWith("only")) assert.ok(d.inSelector());
    d.uncover();
    d.click("Enter Send");
    assert.deepEqual(d.answers(), [["Summary"], []]);
  }
});

test("a resize between the press and the release cancels the click", (t) => {
  // The short dialog keeps its height and moves on the screen. The tall one also grows.
  const tall = { ...multi, options: words.map((word) => ({ label: word, description: "text" })) };
  for (const question of [multi, tall]) {
    for (const size of [{ rows: 29 }, { columns: 90 }]) {
      // Pi can send the release before or after it draws the new size.
      for (const draws of [false, true]) {
        const d = mouse(t, [question], { rows: 20 });
        d.keys("1", "right");
        const { x, y } = d.at("Enter Send answer");
        d.send("press", x, y);
        d.resize(size);
        if (draws) d.lines();
        d.send("click", x, y);
        assert.equal(d.closed(), undefined);
        d.click("Enter Send answer");
        assert.ok(d.closed());
      }
    }
  }
});

test("a resize cancels a held press, also when the dialog looks the same after it", (t) => {
  const band = ["", "1 task"];
  const changes: ((d: ReturnType<typeof mouse>) => void)[] = [
    (d) => { band.push("2 tasks"); d.resize({ rows: 21 }); }, // The band takes the new row.
    (d) => { d.resize({ rows: 29 }); d.lines(); d.resize({ rows: 20 }); },
  ];
  for (const change of changes) {
    const d = mouse(t, [multi], { rows: 20 });
    d.tui.children[1].children = [{ render: () => band }];
    d.keys("1", "right");
    const { x, y } = d.at("Enter Send answer");
    const before = d.text();
    d.send("press", x, y);
    change(d);
    assert.equal(d.text(), before);
    d.send("click", x, y);
    assert.equal(d.closed(), undefined);
    d.click("Enter Send answer");
    assert.ok(d.closed());
  }
});

test("a change of the rows above the dialog or of its width cancels a held press", (t) => {
  // A dialog that fills the screen moves its tabs down when the band grows. The pane of sidecar takes columns.
  const changes: ((d: ReturnType<typeof mouse>) => void)[] = [
    (d) => { d.tui.children[1].children = [{ render: () => ["", "1 task", "2 tasks"] }]; d.lines(); },
    (d) => { d.ui.render(70); },
  ];
  for (const change of changes) {
    const d = mouse(t, [multi], { rows: 14 });
    const { x, y } = d.at("Review");
    d.send("press", x, y);
    change(d);
    d.send("click", x, y);
    assert.doesNotMatch(d.text(), /Review your answers/);
    d.click("Review");
    assert.match(d.text(), /Review your answers/);
  }
});

test("the mouse still works after a resize that leaves the size of the dialog", (t) => {
  // The pane of sidecar beside the chat can take all new columns.
  const d = mouse(t, [multi]);
  d.lines();
  d.tui.terminal.columns += 10;
  d.click("Title");
  assert.match(d.text(), /\[x\] Title/);
});

test("a press that brings the keys back still clicks when the open field moves the list", (t) => {
  const d = mouse(t, [{ ...parts, options: parts.options.map((o) => ({ ...o, description: "text" })) }], { rows: 17, create: create ?? createQuestionUI });
  d.keys("5", "w");
  for (let i = 0; i < 4; i++) d.keys("\n", "w");
  d.ui.focused = false;
  const { x, y } = d.at("DELTA");
  d.send("press", x, y);
  d.lines();
  d.send("click", x, y);
  assert.match(d.text(), /\[x\] DELTA/);
});

test("a click acts only when the pressed option is still under the pointer", { skip }, (t) => {
  // In a short list, the keys bring the whole open field into view. That can move another option under the pointer.
  const question = { ...parts, options: parts.options.map((o) => ({ ...o, description: "" })) };
  let moved = 0;
  for (let rows = 12; rows <= 18; rows++) {
    for (const word of words.map((name) => name.toUpperCase())) {
      const d = mouse(t, [question], { rows, create });
      d.keys("5", "w");
      for (let i = 0; i < 4; i++) d.keys("\n", "w");
      d.ui.focused = false;
      if (!d.text().includes(word)) continue;
      const { x, y } = d.at(word);
      d.send("press", x, y);
      const line = d.lines()[y];
      d.send("click", x, y);
      d.keys("right");
      const chosen = words.filter((name) => d.text().includes(`${name.toUpperCase()}`));
      if (line.includes(word)) continue;
      if (/ALPHA|BETA|GAMMA|DELTA/.test(line)) moved++;
      assert.deepEqual(chosen, [], `${rows} rows, ${word}`);
    }
  }
  assert.ok(moved > 0);
});

test("the open discussion keeps a row free only over a scrolled list in fullscreen mode", () => {
  const third = (mode: string, rows: number) => menu(mode, rows)("5")[2];
  assert.equal(third("fullscreen", 32), " Which checks?");
  assert.equal(third("fullscreen", 15), "");
  assert.notEqual(third("regular", 15), "");
});

test("at 80 x 24, the first click on an option shows its preview below the list, and a checkbox stays in place", (t) => {
  const options = words.map((word) => ({ label: word.toUpperCase(), description: "text", preview: `preview of ${word}` }));
  const question = { question: "Which part?", header: "Part", options };
  const d = mouse(t, [question], { rows: 24 });
  d.click("DELTA");
  assert.match(d.text(), /○ Part[^]*> 4\. DELTA[^]*preview of delta/);
  // Each option shows what the arrow keys show.
  for (const [i, word] of words.entries()) {
    const keys = mouse(t, [question], { rows: 24 });
    keys.keys(...Array(i).fill("down"));
    if (i) d.click(word.toUpperCase());
    else d.keys("up", "up", "up");
    assert.equal(d.text(), keys.text());
  }
  const m = mouse(t, [{ ...question, multiSelect: true }], { rows: 24 });
  const { x, y } = m.at("DELTA");
  m.clickAt(x, y);
  assert.match(m.lines()[y], /\[x\] DELTA/);
});

test("an earlier click or a page down does not hide the preview of a clicked option", (t) => {
  const ask = (description: string) => ({
    question: "Which part?",
    header: "Part",
    options: words.map((word) => ({ label: word.toUpperCase(), description, preview: `preview of ${word}` })),
  });
  const below = mouse(t, [ask("text")], { rows: 24 });
  for (const first of ["Type something", "Talk this through", "Part "]) {
    below.click(first, "DELTA");
    assert.match(below.text(), /○ Part[^]*> 4\. DELTA[^]*preview of delta/, first);
    below.keys("up", "up", "up");
  }
  const beside = mouse(t, [ask("one\ntwo\nthree")], { width: 120, rows: 24 });
  const arrow = beside.at("1. ALPHA").y;
  beside.keys("ctrl+pageDown");
  // The last line of BETA is right below the pinned ALPHA.
  assert.match(beside.lines()[arrow - 2], /1\. ALPHA/);
  assert.match(beside.lines()[arrow - 1], /three/);
  beside.clickAt(8, arrow - 1);
  assert.match(beside.text(), /○ Part[^]*> 2\. BETA/);
  assert.match(beside.text(), /preview of beta/);
});

test("a click that saves the discussion keeps each visible option in place under the Decision line", (t) => {
  const short = { ...parts, options: parts.options.map((o) => ({ ...o, description: `about ${o.label.toLowerCase()}` })) };
  for (const [question, screen] of [[short, { rows: 20 }], ...(create ? [[parts, { rows: 24, create }] as const] : [])] as const) {
    const open = () => {
      const d = mouse(t, [question], screen);
      d.keys("6", "w");
      return d;
    };
    let count = 0;
    for (const [y, line] of open().lines().entries()) {
      const word = words.find((name) => line.toLowerCase().includes(name));
      if (!word) continue;
      count++;
      const d = open();
      const x = line.toLowerCase().indexOf(word);
      d.clickAt(x, y);
      assert.match(d.text(), /Decision open/);
      assert.ok(d.lines()[y].toLowerCase().includes(word), `${line}\n${d.text()}`);
      d.clickAt(x, y);
      d.keys("right");
      assert.doesNotMatch(d.text(), /ALPHA|BETA|GAMMA|DELTA/, line);
    }
    assert.ok(count > 2);
  }
});

test("a blank line inside a description or a saved text takes no click", (t) => {
  for (const host of [createQuestionUI, ...(create ? [create] : [])]) {
    const question = { ...multi, options: [{ label: "Proceed", description: "Will publish.\n\nIt is permanent." }, multi.options[1]] };
    const d = mouse(t, [question], { create: host });
    d.keys("3", "a", "\n", "\n", "b", "enter");
    const before = d.text();
    for (const text of ["Will publish.", "3. [x] a"]) {
      const { x, y } = d.at(text);
      assert.equal(d.lines()[y + 1].trim(), "");
      assert.equal(d.clickAt(x, y + 1), undefined, text);
      assert.equal(d.text(), before);
      assert.notEqual(d.lines()[y + 2].trim(), "");
    }
    d.click("It is permanent.");
    assert.match(d.text(), /1\. \[x\] Proceed/);
  }
});

test("the question that waits behind a draft takes no click", async () => {
  const d = ask("draft", [single]);
  d.render();
  assert.equal(d.waiting().handleMouse, undefined);
});

for (const width of [80, 45]) {
  test(`each visible line of a scrolled list takes the click of its own option, twice (${width} columns)`, { skip }, (t) => {
    let scrolled = 0;
    // No setup, a note, and a discussion request. A page down can leave the row with the arrow at an edge of the list.
    for (const setup of [[], ["tab", "n", "enter"], ["6", "w", "enter", "left"]]) {
      for (const [cursor, pages] of Array.from({ length: 18 }, (_, i) => [i % 6, Math.floor(i / 6)])) {
        const open = () => {
          const d = mouse(t, [parts], { width, rows: 24, create });
          d.keys(...setup, ...Array(6).fill("up"), ...Array(cursor).fill("down"));
          for (let page = 0; page < pages; page++) {
            d.lines();
            d.keys("pageDown");
          }
          return d;
        };
        const lines = open().lines();
        if (!lines.some((line) => /ALPHA/.test(line)) || !lines.some((line) => /DELTA/.test(line))) scrolled++;
        for (const [y, line] of lines.entries()) {
          const word = words.find((name) => line.toLowerCase().includes(name));
          if (!word) continue;
          const where = `${setup} cursor ${cursor} pages ${pages} line ${y}: ${line}`;
          const d = open();
          const x = line.toLowerCase().indexOf(word);
          assert.deepEqual(d.clickAt(x, y), { handled: true }, where);
          // The first row can change to the label of the same option.
          assert.ok(d.lines()[y].toLowerCase().includes(word), `${where}\n${d.text()}`);
          const twice = open();
          twice.clickAt(x, y);
          twice.wait(1000);
          twice.clickAt(x, y);
          for (const [dialog, count] of [[d, 1], [twice, 0]] as const) {
            dialog.keys("right");
            const names = words.filter((name) => dialog.text().includes(name.toUpperCase()));
            assert.deepEqual(names, count ? [word] : [], where);
          }
        }
      }
    }
    assert.ok(scrolled > 6);
  });
}

test("a click that saves a field above or below keeps the clicked option under the pointer", { skip }, (t) => {
  for (const field of ["5", "6"]) {
    const d = mouse(t, [parts], { rows: 24, create });
    d.keys(field, "w", "\n", "w", "\n", "w");
    const lines = d.lines();
    const y = lines.findIndex((line) => line.includes("delta"));
    const x = lines[y].indexOf("delta");
    d.clickAt(x, y);
    assert.match(d.lines()[y], /delta|DELTA/);
    assert.match(d.text(), /\[x\] DELTA/);
    d.clickAt(x, y);
    d.keys("right");
    assert.doesNotMatch(d.text(), /ALPHA|BETA|GAMMA|DELTA/);
  }
});

test("each line of a wrapped Send or Next takes the click", { skip }, (t) => {
  const ready = (width: number) => {
    const d = mouse(t, [single, multi], { width, create });
    d.keys("1", "4", "w", "enter", "1");
    return d;
  };
  for (const text of ["Enter Send", "request"]) {
    const d = ready(45);
    d.keys("right");
    assert.notEqual(d.at("Enter Send").y, d.at("request").y);
    d.click(text);
    assert.ok(d.closed(), text);
  }
  const { y } = ready(33).at("Space Toggle");
  assert.match(ready(33).lines()[y], /Enter$/);
  for (const [text, dy] of [["Enter", 0], ["Next", 1]] as const) {
    const d = ready(33);
    d.clickAt(d.lines()[y + dy].indexOf(text), y + dy);
    assert.match(d.text(), /Review your answers/, text);
    const off = ready(33);
    assert.equal(off.clickAt(off.lines()[y + dy].indexOf(dy ? "Tab" : "Space"), y + dy), undefined);
  }
});

test("a paste of 20 lines and a click on a tab save the lines, not the marker of Pi", { skip }, (t) => {
  const d = mouse(t, [single, multi], { create });
  const lines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n");
  d.click("Type something…");
  d.keys(`\x1b[200~${lines}\x1b[201~`);
  assert.match(d.text(), /\[paste #1 \+20 lines\]/);
  d.click("Review", "Enter Send 1 of 2 answers");
  assert.deepEqual(d.answers(), [[lines], []]);
});

test("the bytes of a mouse in the fullscreen screen of Pi: a click, a drag, the right button and a selection", { skip }, async (t) => {
  const { Container, TuiAltScreen } = await import(installed!);
  let input = (_data: string) => {};
  const terminal = new Proxy({ columns: 80, rows: 40, start(onInput: typeof input) { input = onInput; } }, {
    get: (target, key) => key in target ? target[key as keyof typeof target] : () => {},
  });
  const screen = new TuiAltScreen(terminal, false, undefined, { copyOnSelect: false });
  t.after(() => screen.stop());
  const theme = { fg: (_color: string, s: string) => s, style: String, bold: String };
  const kb = { getKeys: () => ["enter"] };
  const ui = create!(screen, theme, kb, [multi, single], assert.fail);
  const slot = new Container();
  slot.addChild(ui);
  for (const section of [new Container(), slot]) screen.addChild(section); // the transcript and the dock
  screen.setFocus(ui);
  screen.start();
  const lines = (): string[] => { screen.renderNow(); return ui.render(80); };
  const at = (text: string) => {
    const y = lines().findIndex((line) => line.includes(text));
    return { x: lines()[y].indexOf(text) + 1, y: y + 1 }; // 1-based
  };
  const mouseBytes = (button: number, x: number, y: number, end: "M" | "m") => { input(`\x1b[<${button};${x};${y}${end}`); screen.renderNow(); };
  const link = at("1. [ ] Link");
  const title = at("2. [ ] Title");
  mouseBytes(0, link.x, link.y, "M");
  mouseBytes(32, title.x, title.y, "M");
  mouseBytes(0, title.x, title.y, "m");
  assert.doesNotMatch(lines().join("\n"), /\[x\]/);
  assert.equal(screen.hasActiveSelection(), false);
  mouseBytes(0, title.x, title.y, "M");
  mouseBytes(0, title.x, title.y, "m");
  assert.match(lines().join("\n"), /1\. \[ \] Link[^]*2\. \[x\] Title[^]*3\. \[ \] Date/);
  mouseBytes(2, link.x, link.y, "M");
  mouseBytes(2, link.x, link.y, "m");
  assert.match(lines().join("\n"), /1\. \[ \] Link/);
  const question = at("Which checks?");
  mouseBytes(0, question.x, question.y, "M");
  mouseBytes(32, question.x + 5, question.y, "M");
  mouseBytes(0, question.x + 5, question.y, "m");
  assert.equal(screen.hasActiveSelection(), true);
});

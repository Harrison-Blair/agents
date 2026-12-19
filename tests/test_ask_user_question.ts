// Run: node --test tests/test_ask_user_question.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Action,
  apply,
  bodyWithFooter,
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

test("spare rows go before the Review warning and both hints", () => {
  const body = [" Review your answers", "  Layout: Unanswered"];
  const foot = [
    " Warning: 1 unanswered question: Layout",
    " Nothing to send. ← Return to questions",
    " ←→ Change tab   Esc Cancel",
  ];
  assert.deepEqual(bodyWithFooter(body, 4, foot), [...body, "", "", ...foot]);
  assert.deepEqual(bodyWithFooter(body, 2, foot), [...body, ...foot]);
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

// Load the real dialog with a small Pi host. These fixtures fit without wrapping.
async function loadMenu() {
  const { registerHooks } = await import("node:module");
  const modules = new Map([
    ["@earendil-works/pi-coding-agent", "export const getSelectListTheme = () => ({});"],
    ["@earendil-works/pi-tui", `
      export const Key = { down: 'down', right: 'right', space: ' ', escape: 'esc', enter: 'enter', ctrl: k => 'ctrl+' + k };
      export const matchesKey = (s, k) => s === k, isKeyRepeat = () => false, decodePrintableKey = s => s;
      export const CURSOR_MARKER = '', visibleWidth = s => s.length, truncateToWidth = s => s, wrapTextWithAnsi = s => [s];
      export class Editor {
        setText(s) { this.text = s; }
        handleInput(s) { if (s === 'enter') this.onSubmit(this.text); else this.text += s; }
        render() { return ['', this.text, '']; }
      }
    `],
  ]);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const source = modules.get(specifier);
      if (source) return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(source)}` };
      return next(specifier, context);
    },
  });
  try {
    // Keep this host separate from other imports of the extension.
    return await import(new URL("../pi/ask-user-question/ui.ts?menu", import.meta.url).href);
  } finally {
    hooks.deregister();
  }
}

const { createQuestionUI } = await loadMenu();
function menu() {
  const tui = { terminal: { rows: 32 }, requestRender() {} };
  const theme = { fg: (color: string, s: string) => `${color}(${s})`, style: String, bold: String };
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

test("only the Discard arrow takes the accent color as it moves", () => {
  const show = menu();
  assert.deepEqual(show("1", "esc").slice(3, 5), ["accent(>) Keep editing", "  Discard"]);
  assert.deepEqual(show("down").slice(3, 5), ["  Keep editing", "accent(>) Discard"]);
});

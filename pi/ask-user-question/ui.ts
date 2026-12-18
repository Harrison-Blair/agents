// Terminal UI for AskUserQuestion. A fresh Pi editor owns each draft and its undo history.
import { getSelectListTheme, type KeybindingsManager, type Theme } from "@earendil-works/pi-coding-agent";
import {
  type Component,
  CURSOR_MARKER,
  decodePrintableKey,
  Editor,
  type Focusable,
  isKeyRepeat,
  Key,
  type KeyId,
  matchesKey,
  type TUI,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import {
  type Action,
  answerText,
  apply,
  initialState,
  isAnswered,
  type Question,
  review,
  type State,
  structuredAnswer,
  tabNames,
  tabWindow,
} from "./logic.ts";

// Below this width, previews go under the options instead of beside them.
export const SIDE_BY_SIDE_MIN_WIDTH = 100;
const TAB_GAP = 2;
// Leave room for Pi's transcript, working status and footer.
const HOST_ROWS = 6;

type EditorFrame = { start: number; end: number; above: string; below: string };

export function createQuestionUI(
  tui: TUI,
  theme: Theme,
  kb: KeybindingsManager,
  questions: Question[],
  done: (state: State | null) => void,
): Component & Focusable {
  const state = initialState(questions);
  const names = tabNames(questions);
  let editor: Editor | undefined;
  let focused = false;
  let cached: { width: number; rows: number; lines: string[] } | undefined;
  let scroll: number | undefined;
  let top = 0;
  let page = 1;

  function refresh() {
    cached = undefined;
    tui.requestRender();
  }

  function act(action: Action, input?: string) {
    if (!state.discard && action.type !== "cancel") scroll = undefined;
    const result = apply(state, questions, action);
    if (result) return done(result === "send" ? state : null);
    if (state.editing) {
      editor = new Editor(tui, { borderColor: (s) => s, selectList: getSelectListTheme() });
      editor.setText(state.answers[state.tab][state.editing]);
      editor.focused = focused;
      editor.onSubmit = (text) => act({ type: "save", text });
      if (input) editor.handleInput(input);
    } else editor = undefined;
    refresh();
  }

  function handleInput(data: string) {
    if (matchesKey(data, Key.escape)) return act({ type: "cancel" });
    if (editor) {
      editor.handleInput(data);
      return refresh();
    }
    if (matchesKey(data, Key.enter)) {
      if (!isKeyRepeat(data)) act({ type: "choose" });
      return;
    }
    const q = questions[state.tab];
    if (q || state.discard) {
      if (matchesKey(data, Key.up)) return act({ type: "move", delta: -1 });
      if (matchesKey(data, Key.down)) return act({ type: "move", delta: 1 });
    }
    if (state.discard) return;
    if (matchesKey(data, Key.left)) return act({ type: "tab", delta: -1 });
    if (matchesKey(data, Key.right)) return act({ type: "tab", delta: 1 });
    // Plain PageUp/Down belong to Pi's fullscreen transcript.
    const pageUp = matchesKey(data, Key.ctrl("pageUp"));
    if (pageUp || matchesKey(data, Key.ctrl("pageDown"))) {
      scroll = top + (pageUp ? -page : page);
      return refresh();
    }
    if (!q) return;
    if (data.startsWith("\x1b[200~")) return act({ type: "input" }, data);
    if (matchesKey(data, Key.tab)) return act({ type: "note" });
    if (matchesKey(data, Key.space)) return act({ type: "toggle" });
    // On the free-text row even a digit is the start of the answer.
    if (state.cursor[state.tab] === q.options.length) {
      if (decodePrintableKey(data) || /^[^\p{Cc}]/u.test(data)) act({ type: "input" }, data);
      return;
    }
    for (let d = 1; d <= q.options.length + 2; d++) {
      if (matchesKey(data, String(d) as KeyId)) return act({ type: "pick", index: d - 1 });
    }
  }

  function wrap(text: string, width: number, prefix = ""): string[] {
    const pw = visibleWidth(prefix);
    const lines = wrapTextWithAnsi(text, Math.max(1, width - pw));
    return lines.map((l, i) => (i === 0 ? prefix : " ".repeat(pw)) + l);
  }

  function tabBar(width: number): string {
    const labels = names.map((name, i) => `${isAnswered(state.answers[i]) ? "✓" : "○"} ${name}`);
    labels.push("Review");
    const widths = labels.map((l) => visibleWidth(l) + 2);
    // Leave room for the "‹ " and " ›" scroll markers.
    const [start, end] = tabWindow(widths, state.tab, Math.max(1, width - 4), TAB_GAP);
    const shown = labels.slice(start, end).map((l, j) => {
      const text = ` ${l} `;
      return start + j === state.tab
        ? theme.style(text, { fg: "accent", bold: true, inverse: true })
        : theme.fg("muted", text);
    });
    const left = start > 0 ? theme.fg("dim", "‹ ") : "  ";
    const right = end < labels.length ? theme.fg("dim", " ›") : "";
    return left + shown.join(" ".repeat(TAB_GAP)) + right;
  }

  function questionLines(q: Question, width: number) {
    const a = state.answers[state.tab];
    const cursor = state.cursor[state.tab];
    const preview = q.options.some((o) => o.preview);
    const beside = preview && width >= SIDE_BY_SIDE_MIN_WIDTH;
    const left = beside ? Math.floor(width * 0.4) : width;
    const lines = wrap(theme.style(q.question, { fg: "text", bold: true }), width, " ");
    const first = lines.length;
    let active = first;
    let frame: EditorFrame | undefined;

    function field(prefix: string, text: string, editing: boolean) {
      if (editing && editor) {
        const indent = visibleWidth(prefix);
        // Use Pi's scroll indicators on the dialog borders, outside the scrolling list.
        const [above, ...body] = editor.render(Math.max(1, left - indent));
        const below = body.pop()!;
        frame = { start: lines.length, end: lines.length + body.length, above, below };
        body.forEach((line, i) => lines.push((i ? " ".repeat(indent) : prefix) + line));
      } else lines.push(...wrap(text, left, prefix));
    }

    const other = q.options.length;
    for (let i = 0; i <= other + 1; i++) {
      const color = i === cursor ? "accent" : "text";
      let prefix = `${i === cursor ? ">" : " "} ${i + 1}. `;
      if (i === cursor) active = lines.length;
      if (i === other + 1) {
        lines.push(...wrap(theme.fg(color, prefix + "Talk this through"), left));
        if (a.discussion || state.editing === "discussion") {
          field("     ", theme.fg("muted", a.discussion), state.editing === "discussion");
        }
        continue;
      }
      const selected = i === other ? !!a.other : a.selected.includes(i);
      const mark = q.multiSelect ? (selected ? "[x]" : "[ ]") : selected ? "(•)" : "( )";
      prefix += `${mark} `;
      const label = i === other ? a.other || "Type something…" : q.options[i].label;
      field(theme.fg(color, prefix), theme.fg(color, label), i === other && state.editing === "other");
      if (q.options[i]?.description) lines.push(...wrap(theme.fg("muted", q.options[i].description), left, "         "));
    }
    const noteRow = a.note && !editor ? lines.length : undefined;
    if (a.note || state.editing === "note") field("  Note: ", theme.fg("muted", a.note), state.editing === "note");
    if (preview) {
      const right = (q.options[cursor]?.preview || "(no preview)").split("\n");
      if (beside) {
        const sep = theme.fg("dim", " │ ");
        const count = Math.max(lines.length - first, right.length);
        for (let i = 0; i < count; i++) {
          const l = lines[first + i] ?? "";
          const r = truncateToWidth(right[i] ?? "", width - left - 3);
          lines[first + i] = l + " ".repeat(Math.max(0, left - visibleWidth(l))) + sep + r;
        }
      } else {
        lines.push(theme.fg("dim", "─".repeat(width)), ...right.map((line) => truncateToWidth(line, width)));
      }
    }
    if (editor && focused) active = lines.findIndex((line) => line.includes(CURSOR_MARKER));
    return { lines, active, noteRow, frame };
  }

  function reviewLines(width: number): string[] {
    const lines = [theme.bold(" Review your answers")];
    questions.forEach((q, i) => {
      const a = structuredAnswer(q, state.answers[i]);
      const value = theme.fg(a.answers.length ? "accent" : "warning", answerText(a));
      lines.push(...wrap(`${theme.fg("muted", `${names[i]}:`)} ${value}`, width, "  "));
      if (a.notes) lines.push(...wrap(theme.fg("muted", a.notes), width, "    Note: "));
    });
    return lines;
  }

  function questionHint(q: Question) {
    if (editor) {
      const submit = kb.getKeys("tui.input.submit")[0];
      const newline = kb.getKeys("tui.input.newLine");
      const save = submit === "enter" ? "Enter" : submit;
      const add = newline.includes("ctrl+j") ? "Ctrl+J" : newline[0];
      return [save && `${save} Save`, add && `${add} New line`, "Esc Cancel edit"].filter(Boolean).join("   ");
    }
    const cursor = state.cursor[state.tab];
    if (cursor > q.options.length) return "↑↓ Move   Space or Enter Discuss   Tab Note";
    if (cursor === q.options.length) return `↑↓ Move   Space Edit   Enter ${q.multiSelect ? "Next" : "Edit"}   Tab Note`;
    const selected = state.answers[state.tab].selected.includes(cursor);
    const select = q.multiSelect ? "Space Toggle   Enter Next" : `Space ${selected ? "Clear" : "Select"}   Enter Select & next`;
    return `↑↓ Move   ${select}   Tab Note`;
  }

  function render(width: number): string[] {
    const rows = tui.terminal.rows;
    if (cached?.width === width && cached.rows === rows) return cached.lines;
    const w = Math.max(1, width);
    const border = (line = "") => theme.fg("accent", line.padEnd(w, "─"));
    let bottom = border();
    const head = [bottom, tabBar(w)];
    const foot: string[] = [];
    let body: string[];
    let active: number | undefined;
    let noteRow: number | undefined;
    let frame: EditorFrame | undefined;
    let hint: string;
    const q = questions[state.tab];
    if (state.discard) {
      body = [
        theme.bold(" Discard your answers?"),
        state.discard === "keep" ? "> Keep editing" : "  Keep editing",
        state.discard === "discard" ? "> Discard" : "  Discard",
      ];
      hint = "↑↓ Move   Enter Choose   Esc Keep editing";
    } else if (q) {
      ({ lines: body, active, noteRow, frame } = questionLines(q, w));
      if (state.answers[state.tab].discussion) head.push(theme.fg("warning", " Decision open. Any choice is tentative."));
      hint = questionHint(q);
    } else {
      const { warning, send } = review(questions, state.answers);
      body = reviewLines(w);
      if (warning) foot.push(...wrap(theme.fg("warning", warning), w, " "));
      hint = send ? `Enter ${send}` : "Nothing to send. ← Return to questions";
      state.reviewed = true;
    }
    foot.push(...wrap(theme.fg("dim", hint), w, " "));
    const nav = !editor && !state.discard;
    const height = Math.max(1, rows - HOST_ROWS - head.length - foot.length - Number(nav) - 1);
    if (nav) {
      const scrollHint = body.length > height ? "   Ctrl+PgUp/PgDn Scroll" : "";
      foot.push(theme.fg("dim", ` ←→ Change tab   Esc Cancel${scrollHint}`));
    }
    // Keep the active row in view, including while paging through a long description or preview.
    page = Math.max(1, height - 1);
    top = Math.max(0, Math.min(body.length - height, scroll ?? (active ?? 0) - Math.floor(height / 2)));
    if (frame && focused) {
      // Keep Pi's whole editor window visible. If the list clips it, Pi's counts no longer apply.
      if (frame.end - frame.start <= height) top = Math.max(frame.end - height, Math.min(top, frame.start));
      head[0] = border(top > frame.start ? "── ↑ more " : frame.above);
      bottom = border(top + height < frame.end ? "── ↓ more " : frame.below);
    }
    const view = body.slice(top, top + height);
    if (active !== undefined && active < top) view[0] = body[active];
    if (active !== undefined && active >= top + height) view[view.length - 1] = body[active];
    // Use the border's row to keep the note visible after a change of choice.
    if (noteRow !== undefined && scroll === undefined && noteRow >= top + height) {
      view.push(theme.fg("muted", `  Note: ${state.answers[state.tab].note.split("\n", 1)[0]}`));
    } else foot.push(bottom);
    const lines = [...head, ...view, ...foot].map((line) => truncateToWidth(line, w));
    cached = { width, rows, lines };
    return lines;
  }

  return {
    render,
    handleInput,
    get focused() { return focused; },
    set focused(value) {
      focused = value;
      if (editor) editor.focused = value;
      cached = undefined;
    },
    invalidate() {
      cached = undefined;
    },
  };
}

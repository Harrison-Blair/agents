// Terminal UI for AskUserQuestion. A fresh Pi editor owns each draft and its undo history.
import { getSelectListTheme, type KeybindingsManager, type Theme } from "@earendil-works/pi-coding-agent";
import {
  type Component,
  type Container,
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
  bodyWithFooter,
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

function wrap(text: string, width: number, prefix = ""): string[] {
  const pw = visibleWidth(prefix);
  const lines = wrapTextWithAnsi(text, Math.max(1, width - pw));
  return lines.map((l, i) => (i === 0 ? prefix : " ".repeat(pw)) + l);
}

export function pendingQuestion(q: Question, theme: Theme, width: number, rows: number): string[] {
  const prompt = wrap(theme.style(q.question, { fg: "text", bold: true }), width, " ");
  const hint = wrap(theme.fg("dim", "Send or clear your message to answer"), width, " ");
  const height = Math.max(1, rows - hint.length);
  const labels: string[] = [];
  const detailed: string[] = [];
  const options = [...q.options.map((o) => o.label), "Type something…", "Talk this through"];
  options.forEach((label, i) => {
    const lines = wrap(theme.fg("text", label), width, `  ${i + 1}. `);
    labels.push(...lines);
    detailed.push(...lines);
    const description = q.options[i]?.description;
    if (description) detailed.push(...wrap(theme.fg("muted", description), width, "     "));
  });
  const choices = prompt.length + detailed.length <= height ? detailed : labels;
  const body = prompt.concat(choices).slice(0, height);
  return [...body, ...hint].map((line) => truncateToWidth(line, width));
}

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
  let measured: { width: number; height: number } | undefined;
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

  function questionLines(q: Question, width: number, view: State) {
    const a = view.answers[view.tab];
    const cursor = view.cursor[view.tab];
    const preview = q.options.some((o) => o.preview);
    const beside = preview && width >= SIDE_BY_SIDE_MIN_WIDTH;
    const left = beside ? Math.floor(width * 0.4) : width;
    const lines = wrap(theme.style(q.question, { fg: "text", bold: true }), width, " ");
    lines.push("");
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
      const discussion = i === other + 1;
      if (discussion) lines.push("");
      if (i === cursor) active = lines.length;
      const arrow = i === cursor ? theme.fg("accent", ">") : " ";
      const selected = a.selected.includes(i);
      const color = selected ? "accent" : "text";
      const mark = q.multiSelect && !discussion ? (selected ? "[x] " : "[ ] ") : "";
      const prefix = arrow + theme.fg(color, ` ${i + 1}. ${mark}`);
      if (discussion) {
        lines.push(...wrap(theme.fg("text", "Talk this through"), left, prefix));
        if (a.discussion || view.editing === "discussion") {
          field("     ", theme.fg("muted", a.discussion), view.editing === "discussion");
        }
        continue;
      }
      const label = i === other ? a.other : q.options[i].label;
      const text = i === other && !label ? theme.fg("muted", "Type something…") : theme.fg(color, label);
      field(prefix, text, i === other && view.editing === "other");
      const description = q.options[i]?.description;
      if (description) lines.push(...wrap(theme.fg("muted", description), left, " ".repeat(visibleWidth(prefix))));
    }
    const noteRow = a.note && !view.editing ? lines.length : undefined;
    if (a.note || view.editing === "note") field("  Note: ", theme.fg("muted", a.note), view.editing === "note");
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
    if (view.editing && focused) active = lines.findIndex((line) => line.includes(CURSOR_MARKER));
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

  function questionHint(q: Question, view: State) {
    if (view.editing) {
      const submit = kb.getKeys("tui.input.submit")[0];
      const newline = kb.getKeys("tui.input.newLine");
      const save = submit === "enter" ? "Enter" : submit;
      const add = newline.includes("ctrl+j") ? "Ctrl+J" : newline[0];
      return [save && `${save} Save`, add && `${add} New line`, "Esc Cancel edit"].filter(Boolean).join("   ");
    }
    const cursor = view.cursor[view.tab];
    if (cursor > q.options.length) return "↑↓ Move   Space or Enter Discuss   Tab Note";
    const a = view.answers[view.tab];
    const custom = cursor === q.options.length;
    const toggle = q.multiSelect ? "Toggle" : a.selected.includes(cursor) ? "Clear" : "Select";
    const space = custom && !a.other ? "Edit" : toggle;
    const enter = q.multiSelect ? "Next" : custom ? "Edit" : "Select & next";
    const enterHint = q.multiSelect && !a.selected.length ? "" : `   Enter ${enter}`;
    return `↑↓ Move   Space ${space}${enterHint}   Tab Note`;
  }

  // Measure the unedited list at each focus position, including its preview and shortcuts.
  function dialogHeight(width: number) {
    if (measured?.width === width) return measured.height;
    const blank = initialState(questions);
    let tallest = 0;
    for (const [i, q] of questions.entries()) {
      blank.tab = i;
      for (let row = 0; row <= q.options.length + 1; row++) {
        blank.cursor[i] = row;
        const { lines } = questionLines(q, width, blank);
        const hint = wrap(questionHint(q, blank), width, " ");
        tallest = Math.max(tallest, lines.length + hint.length);
      }
    }
    measured = { width, height: tallest + 4 }; // two borders, tabs and navigation
    return measured.height;
  }

  function render(width: number): string[] {
    const rows = tui.terminal.rows - rowsAbove(width);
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
      const arrow = theme.fg("accent", ">");
      body = [
        theme.bold(" Discard your answers?"),
        `${state.discard === "keep" ? arrow : " "} Keep editing`,
        `${state.discard === "discard" ? arrow : " "} Discard`,
      ];
      hint = "↑↓ Move   Enter Choose   Esc Keep editing";
    } else if (q) {
      ({ lines: body, active, noteRow, frame } = questionLines(q, w, state));
      if (state.answers[state.tab].discussion) head.push(theme.fg("warning", " Decision open. Any choice is tentative."));
      hint = questionHint(q, state);
    } else {
      const { warning, send } = review(questions, state.answers);
      body = reviewLines(w);
      if (warning) foot.push(...wrap(theme.fg("warning", warning), w, " "));
      hint = send ? `Enter ${send}` : "Nothing to send. ← Return to questions";
      state.reviewed = true;
    }
    foot.push(...wrap(theme.fg("muted", hint), w, " "));
    const nav = !editor && !state.discard;
    const outer = Math.min(dialogHeight(w), rows - HOST_ROWS);
    const height = Math.max(1, outer - head.length - foot.length - Number(nav) - 1);
    if (nav) {
      const scrollHint = body.length > height ? "   Ctrl+PgUp/PgDn Scroll" : "";
      foot.push(theme.fg("muted", ` ←→ Change tab   Esc Cancel${scrollHint}`));
    }
    // Keep the active row in view, including while paging through a long description or preview.
    page = Math.max(1, height - 1);
    top = Math.max(0, Math.min(body.length - height, scroll ?? (active ?? 0) - Math.floor((height - 1) / 2)));
    if (frame && focused) {
      // Keep Pi's whole editor window visible. If the list clips it, Pi's counts no longer apply.
      if (frame.end - frame.start <= height) top = Math.max(frame.end - height, Math.min(top, frame.start));
      head[0] = border(top > frame.start ? "── ↑ more " : frame.above);
      bottom = border(top + height < frame.end ? "── ↓ more " : frame.below);
    }
    const view = body.slice(top, top + height);
    if (active !== undefined && active < top) view[0] = body[active];
    if (active !== undefined && active >= top + height) view[view.length - 1] = body[active];
    // Pin the note inside the list. Let the next page show the row it displaced.
    if (noteRow !== undefined && scroll === undefined && noteRow >= top + height && height > 1) {
      view[height - 1] = body[noteRow];
      page = Math.max(1, page - 1);
    }
    const lines = [...head, ...bodyWithFooter(view, height, foot), bottom].map((line) => truncateToWidth(line, w));
    cached = { width, rows, lines };
    return lines;
  }

  // The rows of the widgets above the dialog, such as the band of task lists of sidecar. Both Pi renderers mount the
  // transcript first, then the sections of the input dock. The widgets are in the section before the section of the
  // dialog, after 1 spacer row that HOST_ROWS counts.
  function rowsAbove(width: number) {
    const dock = tui.children.slice(1) as Container[];
    const at = dock.findIndex((section) => section.children.includes(component));
    if (at < 1) return 0;
    const lines = (dock[at - 1] as Container).children.reduce((sum, child) => sum + child.render(width).length, 0);
    return Math.max(0, lines - 1);
  }

  const component = {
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
  return component;
}

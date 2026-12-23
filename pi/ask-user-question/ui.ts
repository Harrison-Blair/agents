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
  type TuiMouseEvent,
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
// After a click opens another screen, the second click of a double click must not act there.
const QUIET_MS = 500;

type EditorFrame = { start: number; end: number; above: string; below: string };
// What a click acts on. In Discard, row 0 is Keep editing and row 1 is Discard.
type Target = { row: number } | { tab: number } | { enter: true };
// The place of a row on the screen: the list keeps it after a click.
type Hold = { row: number; offset: number; width: number; rows: number };
type Hit = { target: Target; hold: Hold };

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
): Component & Focusable & { dispose(): void } {
  const state = initialState(questions);
  const names = tabNames(questions);
  let editor: Editor | undefined;
  let opened = ""; // the text of the editor before the first edit
  let focused = false;
  let cached: { width: number; rows: number; lines: string[] } | undefined;
  let measured: { width: number; height: number } | undefined;
  let scroll: number | undefined;
  let top = 0;
  let page = 1;
  let hold: Hold | undefined;
  let hitAt: (x: number, y: number) => Hit | undefined = () => undefined;
  let drawnSize = "";
  let pressed: Hit | undefined;
  let quietUntil = 0;
  let closed = false; // Pi can send more input to the dialog before it draws the chat again.

  function terminalSize() {
    return `${tui.terminal.columns}x${tui.terminal.rows}`;
  }

  function refresh() {
    cached = undefined;
    hitAt = () => undefined; // The drawn targets belong to the old state.
    tui.requestRender();
  }

  function act(action: Action, input?: string) {
    if (!state.discard && action.type !== "cancel") scroll = undefined;
    const result = apply(state, questions, action);
    if (result) return done(result === "send" ? state : null); // Pi calls dispose before done returns.
    if (state.editing) {
      editor = new Editor(tui, { borderColor: (s) => s, selectList: getSelectListTheme() });
      editor.setText(state.answers[state.tab][state.editing]);
      opened = editor.getExpandedText();
      editor.focused = focused;
      editor.onSubmit = (text) => act({ type: "save", text });
      if (input) editor.handleInput(input);
    } else editor = undefined;
    refresh();
  }

  function click({ target, hold: place }: Hit) {
    let shows = false;
    const { tab, discard } = state;
    const paged = scroll;
    if (editor) {
      const text = editor.getExpandedText();
      act(text === opened ? { type: "cancel" } : { type: "save", text });
    }
    // Saved text can open the next question. The click still acts where USER saw it.
    const goal = "tab" in target ? target.tab : tab;
    if (goal !== state.tab) act({ type: "tab", delta: goal - state.tab });
    if ("enter" in target) act({ type: "choose" });
    if ("row" in target) {
      if (discard) {
        act({ type: "move", delta: target.row ? 1 : -1 });
        act({ type: "choose" });
      } else {
        const q = questions[tab];
        const delta = target.row - state.cursor[tab];
        act({ type: "move", delta });
        // In a single choice with previews, the first click on an option only shows its preview.
        shows = delta !== 0 && !q.multiSelect && target.row < q.options.length && q.options.some((o) => o.preview);
        if (!shows) act({ type: q.multiSelect ? "toggle" : "choose" });
      }
    }
    const opens = state.tab !== tab || state.discard !== discard;
    if (opens) quietUntil = Date.now() + QUIET_MS;
    if (opens || shows) hold = undefined; // A held list can leave the preview out of view.
    else {
      hold = place;
      if (!state.editing) scroll = paged;
    }
  }

  // Pi sends the click only after a press and a release on one cell. A resize between them can move the dialog, but Pi
  // keeps the coordinates of the press.
  function isSame(a: Hit, b: Hit | undefined) {
    return b && a.hold.width === b.hold.width && a.hold.rows === b.hold.rows && JSON.stringify(a.target) === JSON.stringify(b.target);
  }

  function handleMouse(event: TuiMouseEvent) {
    if (closed || dockPlace().at < 0 || event.button !== "left") return undefined;
    if (event.type === "press") {
      const hit = hitAt(event.x, event.y);
      pressed = Date.now() < quietUntil ? undefined : hit;
      if (!focused) {
        if (hit) hold = hit.hold; // The cursor of an open field must not move the list before the click.
        tui.setFocus(component);
        tui.requestRender();
      }
      // Pi selects text when the press hits no target.
      return hit && { handled: true };
    }
    if (event.type !== "click" || !pressed) return undefined;
    const hit = pressed;
    pressed = undefined;
    if (isSame(hit, hitAt(event.x, event.y))) click(hit);
    return { handled: true };
  }

  function handleInput(data: string) {
    if (closed) return;
    hold = pressed = undefined;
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

  function tabBar(width: number) {
    const labels = names.map((name, i) => `${isAnswered(state.answers[i]) ? "✓" : "○"} ${name}`);
    labels.push("Review");
    const widths = labels.map((l) => visibleWidth(l) + 2);
    // Leave room for the "‹ " and " ›" scroll markers.
    const [start, end] = tabWindow(widths, state.tab, Math.max(1, width - 4), TAB_GAP);
    const tabs: { from: number; to: number; tab: number }[] = [];
    let x = 2;
    for (let tab = start; tab < end; tab++) {
      tabs.push({ from: x, to: x + widths[tab], tab });
      x += widths[tab] + TAB_GAP;
    }
    if (start > 0) tabs.push({ from: 0, to: 2, tab: state.tab - 1 });
    if (end < labels.length) tabs.push({ from: x - TAB_GAP, to: x - TAB_GAP + 2, tab: state.tab + 1 });
    const shown = labels.slice(start, end).map((l, j) => {
      const text = ` ${l} `;
      return start + j === state.tab
        ? theme.style(text, { fg: "accent", bold: true, inverse: true })
        : theme.fg("muted", text);
    });
    const left = start > 0 ? theme.fg("dim", "‹ ") : "  ";
    const right = end < labels.length ? theme.fg("dim", " ›") : "";
    return { line: left + shown.join(" ".repeat(TAB_GAP)) + right, tabs };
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
    const owners: (number | undefined)[] = []; // the option of each line with text

    function own(start: number, option: number) {
      for (let l = start; l < lines.length; l++) {
        if (lines[l].replace(/\x1b\[[\d;]*m/g, "").trim()) owners[l] = option;
      }
    }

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
      const start = lines.length;
      if (i === cursor) active = start;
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
        own(start, i);
        continue;
      }
      const label = i === other ? a.other : q.options[i].label;
      const text = i === other && !label ? theme.fg("muted", "Type something…") : theme.fg(color, label);
      field(prefix, text, i === other && view.editing === "other");
      const description = q.options[i]?.description;
      if (description) lines.push(...wrap(theme.fg("muted", description), left, " ".repeat(visibleWidth(prefix))));
      own(start, i);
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
    return { lines, active, noteRow, frame, owners, left };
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
    const size = terminalSize();
    if (size !== drawnSize) pressed = undefined; // The dialog can move and still draw the same lines.
    drawnSize = size;
    const rows = tui.terminal.rows - rowsAbove(width);
    if (cached?.width === width && cached.rows === rows) return cached.lines;
    const w = Math.max(1, width);
    const border = (line = "") => theme.fg("accent", line.padEnd(w, "─"));
    let bottom = border();
    const { line: tabLine, tabs } = tabBar(w);
    const head = [bottom, tabLine];
    const fullscreen = tui.mode === "fullscreen";
    const foot: string[] = [];
    let body: string[];
    let active: number | undefined;
    let noteRow: number | undefined;
    let frame: EditorFrame | undefined;
    let owners: (number | undefined)[] = [];
    let left = w;
    let hint: string;
    const q = questions[state.tab];
    if (state.discard) {
      const arrow = theme.fg("accent", ">");
      body = [
        theme.bold(" Discard your answers?"),
        `${state.discard === "keep" ? arrow : " "} Keep editing`,
        `${state.discard === "discard" ? arrow : " "} Discard`,
      ];
      owners = [undefined, 0, 1];
      hint = "↑↓ Move   Enter Choose   Esc Keep editing";
    } else if (q) {
      ({ lines: body, active, noteRow, frame, owners, left } = questionLines(q, w, state));
      if (state.answers[state.tab].discussion) head.push(theme.fg("warning", " Decision open. Any choice is tentative."));
      hint = questionHint(q, state);
    } else {
      const { warning, send } = review(questions, state.answers);
      body = reviewLines(w);
      if (warning) foot.push(...wrap(theme.fg("warning", warning), w, " "));
      hint = send ? `Enter ${send}` : "Nothing to send. ← Return to questions";
      state.reviewed = true;
    }
    const plainHint = wrap(hint, w, " ");
    if (fullscreen && q && !state.discard && !editor) {
      // Keep the rows of the longest hint free, so that a click does not put the hint over the clicked option.
      const longest = { ...initialState([q]), answers: [{ selected: [1], other: "", note: "", discussion: "" }] };
      const spare = wrap(questionHint(q, longest), w, " ").length - plainHint.length;
      for (let i = 0; i < spare; i++) foot.push("");
    }
    const hintRow = foot.length;
    const button = /Enter (Next|Send .*)/.exec(hint);
    const buttonEnd = button ? button.index + button[0].length : 0;
    // The columns of the button in each line of the hint. Each break of a line drops spaces of the hint.
    let end = 0;
    const buttons = plainHint.map((line) => {
      const text = line.trim();
      const start = hint.indexOf(text, end);
      end = start + text.length;
      return button && { from: 1 + Math.max(0, button.index - start), to: 1 + Math.min(text.length, buttonEnd - start) };
    });
    const drawn = fullscreen && button
      ? theme.fg("muted", hint.slice(0, button.index)) + theme.style(button[0], { fg: "accent", bold: true }) + theme.fg("muted", hint.slice(buttonEnd))
      : theme.fg("muted", hint);
    foot.push(...wrap(drawn, w, " "));
    const nav = !editor && !state.discard;
    const outer = Math.min(dialogHeight(w), rows - HOST_ROWS);
    let height = Math.max(1, outer - head.length - foot.length - Number(nav) - 1);
    if (fullscreen && state.editing === "discussion" && !state.answers[state.tab].discussion && body.length > height && height > 1) {
      // The click that saves the discussion adds the "Decision open" line. Keep its row free over a scrolled list, so that
      // it does not cover the clicked option.
      head.push("");
      height--;
    }
    if (nav) {
      const scrollHint = body.length > height ? "   Ctrl+PgUp/PgDn Scroll" : "";
      foot.push(theme.fg("muted", ` ←→ Change tab   Esc Cancel${scrollHint}`));
    }
    // Keep the active row in view, including while paging through a long description or preview.
    page = Math.max(1, height - 1);
    top = Math.max(0, Math.min(body.length - height, scroll ?? (active ?? 0) - Math.floor((height - 1) / 2)));
    if (hold?.width === width && hold.rows === rows) top = owners.indexOf(hold.row) + head.length + hold.offset;
    if (frame && focused) {
      // Keep Pi's whole editor window visible. If the list clips it, Pi's counts no longer apply.
      if (frame.end - frame.start <= height) top = Math.max(frame.end - height, Math.min(top, frame.start));
      head[0] = border(top > frame.start ? "── ↑ more " : frame.above);
      bottom = border(top + height < frame.end ? "── ↓ more " : frame.below);
    }
    // The line of the body on each row of the list. A held list can start above the body or end below it.
    const shown = Array.from({ length: height }, (_, i) => top + i);
    if (active !== undefined && active < top) shown[0] = active;
    if (active !== undefined && active >= top + height) shown[height - 1] = active;
    // Pin the note inside the list. Let the next page show the row it displaced.
    if (noteRow !== undefined && scroll === undefined && noteRow >= top + height && height > 1) {
      shown[height - 1] = noteRow;
      page = Math.max(1, page - 1);
    }
    const view = shown.map((line) => body[line] ?? "");
    const edited = editor && state.editing !== "note" ? state.cursor[state.tab] : undefined;
    const targetAt = (x: number, y: number): Target | undefined => {
      if (y === 1 && !state.discard) {
        const hit = tabs.find((t) => x >= t.from && x < t.to);
        return hit && { tab: hit.tab };
      }
      const columns = buttons[y - head.length - height - hintRow];
      if (columns && x >= columns.from && x < columns.to) return { enter: true };
      const row = x < left ? owners[shown[y - head.length]] : undefined;
      return row === undefined || row === edited ? undefined : { row };
    };
    const offset = top - head.length;
    hitAt = (x, y) => {
      // Pi knows a new size before it draws it.
      if (drawnSize !== terminalSize()) return undefined;
      const target = targetAt(x, y);
      const row = target && "row" in target ? target.row : state.cursor[state.tab];
      return target && { target, hold: { row, offset: offset - owners.indexOf(row), width, rows } };
    };
    const lines = [...head, ...view, ...foot, bottom].map((line) => truncateToWidth(line, w));
    cached = { width, rows, lines };
    return lines;
  }

  // Both Pi renderers mount the transcript first, then the sections of the input dock. No section has the dialog while a
  // selector covers it.
  function dockPlace() {
    const dock = tui.children.slice(1) as Container[];
    return { dock, at: dock.findIndex((section) => section.children.includes(component)) };
  }

  // The rows of the widgets above the dialog, such as the band of task lists of sidecar. The widgets are in the section
  // before the section of the dialog, after 1 spacer row that HOST_ROWS counts.
  function rowsAbove(width: number) {
    const { dock, at } = dockPlace();
    if (at < 1) return 0;
    const lines = dock[at - 1].children.reduce((sum, child) => sum + child.render(width).length, 0);
    return Math.max(0, lines - 1);
  }

  const component = {
    render,
    handleInput,
    handleMouse,
    get focused() { return focused; },
    set focused(value) {
      focused = value;
      if (!value) pressed = undefined; // A selector can cover the dialog before the release.
      if (editor) editor.focused = value;
      cached = undefined;
    },
    invalidate() {
      cached = undefined;
    },
    dispose() {
      closed = true;
    },
  };
  return component;
}

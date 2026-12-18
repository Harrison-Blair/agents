// Pure state and formatting for the AskUserQuestion tool. No Pi imports, so
// `node --test` can load it directly.

export interface Option {
  label: string;
  description: string;
  preview?: string;
}

export interface Question {
  question: string;
  header: string;
  options: Option[];
  multiSelect?: boolean;
}

export interface Answer {
  selected: number[]; // row indices in order, including the custom row when selected
  other: string; // saved even when the custom row is not selected
  note: string;
  discussion: string;
}

export interface State {
  tab: number; // questions.length is Review
  cursor: number[]; // fixed options, then free text, then discussion
  answers: Answer[];
  editing?: "other" | "note" | "discussion";
  discard?: "keep" | "discard";
  reviewed: boolean; // Review has rendered on this visit
}

export type Action =
  | { type: "move" | "tab"; delta: number }
  | { type: "pick"; index: number }
  | { type: "choose" | "toggle" | "cancel" | "note" | "input" }
  | { type: "save"; text: string };

export type StructuredAnswer = {
  question: string;
  header: string;
  answers: string[];
  notes?: string;
  discussion?: { request: string; tentative: string[] };
};

export type StructuredResult = {
  declined: boolean;
  answers: StructuredAnswer[];
};

export const DECLINED_TEXT = "USER declined to answer the questions. Stop. Wait for the next message from USER.";

// Checks that the schema cannot express. Returns an error message or null.
export function validate(questions: Question[]): string | null {
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q.question)) return `Duplicate question: "${q.question}". Each question must be unique.`;
    seen.add(q.question);
    const labels = new Set<string>();
    for (const o of q.options) {
      if (labels.has(o.label)) return `Duplicate option label "${o.label}" in question "${q.question}".`;
      labels.add(o.label);
    }
  }
  return null;
}

export function initialState(questions: Question[]): State {
  return {
    tab: 0,
    cursor: questions.map(() => 0),
    answers: questions.map(() => ({ selected: [], other: "", note: "", discussion: "" })),
    reviewed: false,
  };
}

function hasSelection(a: Answer): boolean {
  return a.selected.length > 0;
}

export function isAnswered(a: Answer): boolean {
  return hasSelection(a) && !a.discussion;
}

function hasContent(a: Answer): boolean {
  return hasSelection(a) || !!a.note || !!a.discussion;
}

// Only Review can send. An editor owns its draft until it submits or cancels.
export function apply(state: State, questions: Question[], action: Action): "send" | "decline" | undefined {
  const q = questions[state.tab];
  const a = state.answers[state.tab];
  if (state.discard) {
    if (action.type === "move") state.discard = action.delta > 0 ? "discard" : "keep";
    if (action.type === "choose" && state.discard === "discard") return "decline";
    if (action.type === "cancel" || action.type === "choose") delete state.discard;
    return;
  }
  if (state.editing) {
    const field = state.editing;
    delete state.editing;
    if (action.type === "save") {
      const text = action.text.trim();
      a[field] = text;
      if (field === "other") {
        const other = q.options.length;
        a.selected = a.selected.filter((i) => i !== other);
        if (!text) return;
        if (!q.multiSelect) {
          a.selected = [];
          state.tab++;
        }
        a.selected.push(other);
      } else if (field === "discussion" && text) state.tab++;
    }
    return;
  }
  if (action.type === "cancel") {
    if (!state.answers.some((answer) => answer.other || hasContent(answer))) return "decline";
    state.reviewed = false;
    state.discard = "keep";
    return;
  }
  if (action.type === "tab") {
    state.tab = Math.min(questions.length, Math.max(0, state.tab + action.delta));
    if (state.tab < questions.length) state.reviewed = false;
    return;
  }
  if (!q) {
    if (action.type === "choose" && state.reviewed && state.answers.some(hasContent)) return "send";
    return;
  }

  const other = q.options.length;
  const cursor = state.cursor[state.tab];
  switch (action.type) {
    case "move":
      state.cursor[state.tab] = Math.min(other + 1, Math.max(0, cursor + action.delta));
      return;
    case "note":
    case "input":
      if (action.type === "note" || (cursor !== other && hasSelection(a))) {
        state.editing = "note";
      } else {
        state.cursor[state.tab] = other;
        state.editing = "other";
      }
      return;
    case "pick":
    case "toggle":
    case "choose": {
      const row = action.type === "pick" ? action.index : cursor;
      state.cursor[state.tab] = row;
      if (row === other + 1) {
        state.editing = "discussion";
      } else if (q.multiSelect && action.type === "choose") {
        if (hasSelection(a)) state.tab++;
      } else if (row === other && (action.type !== "toggle" || !a.other)) {
        state.editing = "other";
      } else if (q.multiSelect) {
        const i = a.selected.indexOf(row);
        if (i === -1) a.selected = [...a.selected, row].sort((x, y) => x - y);
        else a.selected.splice(i, 1);
      } else {
        a.selected = action.type === "toggle" && a.selected.includes(row) ? [] : [row];
        if (action.type === "choose") state.tab++;
      }
    }
  }
}

export function tabNames(questions: { header: string }[]): string[] {
  const names = questions.map((q) => q.header);
  if (new Set(names).size === names.length) return names;
  return names.map((name, i) => `${i + 1}. ${name}`);
}

export function review(questions: Question[], answers: Answer[]) {
  const missing = tabNames(questions).filter((_, i) => !isAnswered(answers[i]));
  const count = answers.length - missing.length;
  const warning = missing.length
    ? `Warning: ${missing.length} unanswered question${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}`
    : "";
  const requests = answers.filter((a) => a.discussion).length;
  const parts: string[] = [];
  if (count) parts.push(answers.length === 1 ? "answer" : `${count} of ${answers.length} answers`);
  if (requests) parts.push(`discussion request${requests === 1 ? "" : "s"}`);
  if (!parts.length && answers.some(hasContent)) parts.push("notes");
  return { warning, send: parts.length ? `Send ${parts.join(" and ")}` : "" };
}

export function structuredAnswer(q: Question, a: Answer): StructuredAnswer {
  const labels = a.selected.map((i) => i === q.options.length ? a.other : q.options[i].label);
  const entry: StructuredAnswer = { question: q.question, header: q.header, answers: isAnswered(a) ? labels : [] };
  if (a.note) entry.notes = a.note;
  if (a.discussion) entry.discussion = { request: a.discussion, tentative: labels };
  return entry;
}

export function answerText(a: StructuredAnswer): string {
  if (!a.discussion) return a.answers.length ? a.answers.join(", ") : "Unanswered";
  const tentative = a.discussion.tentative;
  return `Talk this through: ${a.discussion.request}` + (tentative.length ? `\nTentative: ${tentative.join(", ")}` : "");
}

export function formatResult(
  questions: Question[],
  answers: Answer[],
): { text: string; structured: StructuredResult } {
  const entries = questions.map((q, i) => structuredAnswer(q, answers[i]));
  const quote = (s: string) => JSON.stringify(s);
  const lines = entries.map((a) => {
    let line = `Question: ${quote(a.question)} `;
    line += a.answers.length ? `Answer: ${a.answers.map(quote).join(", ")}` : "Unanswered. No approval.";
    if (a.discussion) {
      line += ` Discussion request: ${quote(a.discussion.request)}`;
      if (a.discussion.tentative.length) line += ` Tentative: ${a.discussion.tentative.map(quote).join(", ")}`;
    }
    if (a.notes) line += ` Note: ${quote(a.notes)}`;
    return line;
  });
  if (entries.some((a) => a.discussion)) {
    lines.push(
      "Explain each requested point in chat first. Keep the unrelated answers. Ask only questions that still apply.",
      "This tool result does not authorize another dialog. A later message from USER can permit another dialog.",
      "Use the escalation path that the task gives. If the task gives no path, ask in chat. Stop after the question.",
    );
  }
  return { text: lines.join("\n"), structured: { declined: false, answers: entries } };
}

export function bodyWithFooter(view: string[], height: number, foot: string[]): string[] {
  const lines = [...view];
  while (lines.length < height) lines.push("");
  lines.push(...foot);
  return lines;
}

// Picks the tabs to show when they do not all fit. `widths` are the display
// widths of each tab; tabs are joined by `gap` columns. Returns [start, end).
// Grows from the current tab, rightward first, while the total fits `available`.
export function tabWindow(widths: number[], current: number, available: number, gap: number): [number, number] {
  let start = current;
  let end = current + 1;
  let used = widths[current];
  for (;;) {
    const right = end < widths.length ? used + gap + widths[end] : Infinity;
    if (right <= available) {
      used = right;
      end += 1;
      continue;
    }
    const left = start > 0 ? used + gap + widths[start - 1] : Infinity;
    if (left <= available) {
      used = left;
      start -= 1;
      continue;
    }
    return [start, end];
  }
}

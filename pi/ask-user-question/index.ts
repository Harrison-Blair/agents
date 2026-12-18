// Pi extension: an AskUserQuestion tool like Claude Code's, for the terminal UI only.
// Linked into ~/.pi/agent/extensions/ask-user-question by scripts/setup.sh.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import {
  answerText,
  DECLINED_TEXT,
  formatResult,
  type Question,
  type State,
  type StructuredResult,
  tabNames,
  validate,
} from "./logic.ts";
import { createQuestionUI } from "./ui.ts";
import { withHerdrBlocked } from "./herdr.ts";

const NAME = "AskUserQuestion";
const WHEN_TO_ASK = [
  `Use ${NAME} only when the latest message came from USER.`,
  `Do not use ${NAME} if a script, a tool, or another agent sent the latest message.`,
  `Do not use ${NAME} if the task requires work without USER.`,
  "In either case, use the escalation path that the task gives.",
  "If the task gives no path, ask in chat. Stop after the question.",
].join(" ");

const OptionSchema = Type.Object({
  label: Type.String({ description: "The text of the option. Use 1 to 5 words." }),
  description: Type.String({ description: "What this option means or what happens if USER selects it." }),
  preview: Type.Optional(
    Type.String({
      description:
        "Pi shows this text in a monospace font when this option has focus. Use it for code, mockups, or diagrams that USER must compare.",
    }),
  ),
});

const QuestionSchema = Type.Object({
  question: Type.String({ description: "The full question. End it with a question mark." }),
  header: Type.String({ maxLength: 12, description: "A short label for the tab bar. Use 12 characters or fewer." }),
  options: Type.Array(OptionSchema, {
    minItems: 2,
    maxItems: 4,
    description: 'Give 2 to 4 fixed options. Do not add an "Other" option. The tool adds a free-text field.',
  }),
  multiSelect: Type.Optional(
    Type.Boolean({ description: "Set this field to true to let USER select more than one option. The default is false." }),
  ),
});

const Params = Type.Object({
  questions: Type.Array(QuestionSchema, { minItems: 1, maxItems: 10, description: "The questions. Give 1 to 10." }),
});

const OutputSchema = Type.Object({
  declined: Type.Boolean(),
  answers: Type.Array(
    Type.Object({
      question: Type.String(),
      header: Type.String(),
      answers: Type.Array(Type.String()),
      notes: Type.Optional(Type.String()),
      discussion: Type.Optional(Type.Object({ request: Type.String(), tentative: Type.Array(Type.String()) })),
    }),
  ),
});

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: NAME,
    label: "Ask User Question",
    description: [
      "Ask USER 1 to 10 questions when a decision is necessary to continue. Wait for the reply.",
      "Use this tool for preferences, unclear instructions, or a choice between approaches.",
      WHEN_TO_ASK,
      "Give 2 to 4 fixed options per question. If you recommend an option, put it first.",
      'Add "(Recommended)" to the label of that option.',
      "USER can type an answer or add a note. USER can also skip a question or request an explanation.",
      "A note or tentative choice gives no approval. Explain each requested point in chat first.",
      "If USER declines, stop. Wait for the next message from USER.",
    ].join("\n\n"),
    promptSnippet: "Ask USER questions with fixed options. Wait for the reply.",
    promptGuidelines: [WHEN_TO_ASK],
    parameters: Params,
    outputSchema: OutputSchema,
    executionMode: "sequential",

    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      if (ctx.mode !== "tui") throw new Error(`${NAME} needs the interactive terminal UI.`);
      const questions = params.questions as Question[];
      const problem = validate(questions);
      if (problem) throw new Error(problem);

      const state = await withHerdrBlocked(pi.events, () =>
        ctx.ui.custom<State | null>((tui, theme, kb, done) => {
          signal?.throwIfAborted();
          const dialog = createQuestionUI(tui, theme, kb, questions, done);
          const abort = () => done(null);
          signal?.addEventListener("abort", abort, { once: true });
          return Object.assign(dialog, { dispose: () => signal?.removeEventListener("abort", abort) });
        }),
      );
      signal?.throwIfAborted();
      const { text, structured } = state
        ? formatResult(questions, state.answers)
        : { text: DECLINED_TEXT, structured: { declined: true, answers: [] } };
      return { content: [{ type: "text", text }], details: structured, structuredContent: structured };
    },

    renderCall(args, theme) {
      const headers = Array.isArray(args.questions) ? args.questions.map((q: Question) => q.header).join(", ") : "";
      return new Text(theme.fg("toolTitle", theme.bold(`${NAME} `)) + theme.fg("muted", headers), 0, 0);
    },

    renderResult(result, _options, theme) {
      const details = result.details as StructuredResult | undefined;
      if (!details?.answers) {
        const first = result.content[0];
        return new Text(first?.type === "text" ? first.text : "", 0, 0);
      }
      if (details.declined) return new Text(theme.fg("warning", "Declined"), 0, 0);
      const names = tabNames(details.answers);
      const lines = details.answers.map((a, i) => {
        const mark = a.answers.length ? theme.fg("success", "✓ ") : theme.fg("warning", "○ ");
        let line = mark + theme.fg("muted", `${names[i]}: `) + theme.fg("accent", answerText(a));
        if (a.notes) line += theme.fg("dim", ` (note: ${a.notes})`);
        return line;
      });
      return new Text(lines.join("\n"), 0, 0);
    },
  });

  // Headless modes cannot show the UI, so the model must not see the tool there.
  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== "tui") pi.setActiveTools(pi.getActiveTools().filter((name) => name !== NAME));
  });
}

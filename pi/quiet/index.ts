// Pi extension: quiet mode. /quiet folds each run of tool rows into one count line; ctrl+o shows all.
// Linked into ~/.pi/agent/extensions/quiet by scripts/setup.sh. The rules are in mods/quiet/hooks/rules.ts.
//
// Every tool row gets a self shell (renderShell "self"), because Pi fixes the shell of a row when it
// creates the row. A row that draws as stock copies the default shell of Pi: a Box with the background of
// the row state and the outputPad padding around the call and the result.
import type { ExtensionAPI, ToolRenderers, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { getAgentDir, type Theme } from "@earendil-works/pi-coding-agent";
import { Box, type Component, Container, Text } from "@earendil-works/pi-tui";
import { isQuestion } from "../../mods/quiet/hooks/rules.ts";
import { readQuiet, Tracker, writeQuiet } from "./logic.ts";

type Context = Parameters<NonNullable<ToolRenderers["renderCall"]>>[2];
type Result = Parameters<NonNullable<ToolRenderers["renderResult"]>>[0];

// The components of the row that the stock renderers made, kept in the row state under this key.
const KEY = "quiet";
type Kept = { call?: Component; result?: Component; box?: Box };

const keptOf = (context: Context): Kept => {
  const state = context.state as Record<string, Kept>;
  return (state[KEY] ??= {});
};

const PREVIEW_LINES = 10;
const COLLAPSED_ARGS_CHARS = 100;

// Pi's call header for a tool without a call renderer (formatToolCallWithArgs of Pi 1.10.0).
function fallbackCall(toolName: string, args: unknown, theme: Theme, expanded: boolean): Component {
  const header = theme.fg("toolTitle", theme.bold(toolName));
  if (args == null) return new Text(header, 0, 0);
  const entries = typeof args === "object" && !Array.isArray(args) ? Object.entries(args) : [["args", args]];
  if (entries.length === 0) return new Text(header, 0, 0);
  if (expanded) {
    const lines = entries.map(([key, value]) => {
      const text = typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? String(value));
      return `  ${key}: ${text.replace(/\t/g, "   ").replace(/\r/g, "").split("\n").join("\n    ")}`;
    });
    return new Text(`${header}\n${theme.fg("muted", lines.join("\n"))}`, 0, 0);
  }
  const pairs = entries.map(([key, value]) => `${key}=${JSON.stringify(value) ?? String(value)}`).join(" ");
  const preview = pairs.length > COLLAPSED_ARGS_CHARS ? `${pairs.slice(0, COLLAPSED_ARGS_CHARS - 3)}...` : pairs;
  return new Text(`${header} ${theme.fg("muted", preview)}`, 0, 0);
}

// Pi's result for a tool without a result renderer: the text output, 10 lines while folded.
function fallbackResult(result: Result, theme: Theme, context: Context): Component | undefined {
  const output = result.content
    .flatMap((part) => (part.type === "text" ? [part.text.replace(/\r/g, "")] : []))
    .join("\n");
  if (!output) return undefined;
  const lines = output.split("\n");
  const shown = context.expanded ? lines : lines.slice(0, PREVIEW_LINES);
  let text = shown.map((line) => theme.fg("toolOutput", line)).join("\n");
  const remaining = lines.length - shown.length;
  if (remaining > 0) {
    text += `${theme.fg("muted", `\n... (${remaining} more lines,`)} ${context.keyHint("app.tools.expand", "to expand")}${theme.fg("muted", ")")}`;
  }
  return new Text(text, 0, 0);
}

function background(theme: Theme, context: Context): (text: string) => string {
  const color = context.isPartial ? "toolPendingBg" : context.isError ? "toolErrorBg" : "toolSuccessBg";
  return (text) => theme.bg(color, text);
}

function quietRenderers(tracker: Tracker, toolName: string, stock: ToolRenderers | undefined): ToolRenderers {
  const ownShell = stock?.renderShell === "self";
  return {
    renderShell: "self",
    renderCall(args, theme, context) {
      const draw = tracker.row(context.toolCallId, toolName, args, context.expanded, context.invalidate);
      const kept = keptOf(context);
      kept.box = undefined;
      if (draw.kind === "line") return new Text(theme.fg("dim", draw.text), context.outputPad, 0);
      if (draw.kind === "none") return new Container();
      const call = stock?.renderCall
        ? stock.renderCall(args, theme, { ...context, lastComponent: kept.call })
        : fallbackCall(toolName, args, theme, context.expanded);
      kept.call = call;
      if (ownShell) return call;
      // The result renderer adds its component to this Box, as Pi's default shell holds both.
      kept.box = new Box(context.outputPad, 1, background(theme, context));
      kept.box.addChild(call);
      return kept.box;
    },
    renderResult(result, options: ToolRenderResultOptions, theme, context) {
      if (!tracker.showsResult(context.toolCallId, context.expanded)) return new Container();
      const kept = keptOf(context);
      const component = stock?.renderResult
        ? stock.renderResult(result, options, theme, { ...context, lastComponent: kept.result })
        : fallbackResult(result, theme, context);
      kept.result = component;
      if (ownShell) return component ?? new Container();
      if (component) kept.box?.addChild(component);
      return new Container();
    },
  };
}

export default function (pi: ExtensionAPI) {
  const tracker = new Tracker(readQuiet(getAgentDir()));

  pi.registerToolRenderer((toolName, next) => {
    // A question always draws as stock.
    if (isQuestion(toolName)) return next();
    return quietRenderers(tracker, toolName, next());
  });

  pi.registerCommand("quiet", {
    description: "Fold each run of tool rows into one count line (toggle; ctrl+o shows all)",
    handler: async (_args, ctx) => {
      const quiet = !tracker.quiet;
      writeQuiet(getAgentDir(), quiet);
      tracker.setQuiet(quiet);
      ctx.ui.notify(quiet ? "Quiet on" : "Quiet off", "info");
    },
  });

  const reset = (_event: unknown, ctx: { sessionManager: { buildContextEntries(): unknown[] } }) => {
    tracker.reset(ctx.sessionManager.buildContextEntries() as Parameters<Tracker["reset"]>[0]);
  };
  pi.on("session_start", reset);
  pi.on("session_tree", reset);
  pi.on("session_compact", reset);
  pi.on("message_update", (event) => tracker.messageUpdate(event.message));
  pi.on("message_end", (event) => tracker.messageEnd(event.message));
  pi.on("tool_execution_start", (event) => tracker.toolStart(event));
}

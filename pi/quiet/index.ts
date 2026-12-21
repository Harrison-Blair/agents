// Pi extension: quiet mode. /quiet folds each run of tool rows into one count line, with a running line under it
// for the calls that have not ended; ctrl+o shows all.
// Linked into ~/.pi/agent/extensions/quiet by scripts/setup.sh. The rules are in mods/quiet/hooks/rules.ts.
//
// Every tool row gets a self shell (renderShell "self"), because Pi fixes the shell of a row when it
// creates the row. A live row that draws as stock copies the shell of Pi 1.10.0
// (modes/interactive/components/tool-execution.js): a Box with the background of the row state and the
// outputPad padding around the call and the result, or for a tool without a definition one Text.
// A row of the HTML export, and a row that lost its call (see Tracker), draws the stock renderers as they are.
import type { ExtensionAPI, ToolRenderers, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { getAgentDir, type Theme } from "@earendil-works/pi-coding-agent";
import { Box, type Component, Container, getCapabilities, getImageDimensions, imageFallback, Text } from "@earendil-works/pi-tui";
import { isQuestion } from "../../mods/quiet/hooks/rules.ts";
import { compactedEntries, readQuiet, Tracker, writeQuiet } from "./logic.ts";

type Context = Parameters<NonNullable<ToolRenderers["renderCall"]>>[2];
type Result = Parameters<NonNullable<ToolRenderers["renderResult"]>>[0];

// The components of the live row, kept in the row state under this key.
const KEY = "quiet";
// partial: the stock result renderer has a partial result, so it waits for the final result to stop its timer.
type Kept = { call?: Component; result?: Component; partial?: boolean; box?: Box; text?: Text; header?: string };

const keptOf = (context: Context): Kept => {
  const state = context.state as Record<string, Kept>;
  return (state[KEY] ??= {});
};

const PREVIEW_LINES = 10;
const COLLAPSED_ARGS_CHARS = 100;

// Pi does not export these helpers of Pi 1.10.0; the copies match them.
// stripAnsi of utils/ansi.js. The notice of that file:
/*
 * Portions of this file are derived from:
 * - ansi-regex (https://github.com/chalk/ansi-regex)
 * - strip-ansi (https://github.com/chalk/strip-ansi)
 *
 * MIT License
 *
 * Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const ST = "(?:\\u0007|\\u001B\\u005C|\\u009C)";
const OSC_START = "\\u001B\\]";
const CSI_START = "(?:(?:\\u001B\\[|\\u009B)[<=>]|[\\u001B\\u009B][[\\]()#;?]*)(?:\\d{1,4}(?:[;:]\\d{0,4})*)?";
const CSI_FINAL = "[\\dA-PR-TZcf-nq-uy=><~]";
const ANSI = new RegExp(`(?:${OSC_START}[\\s\\S]*?${ST})|${CSI_START}${CSI_FINAL}`, "g");
const stripAnsi = (value: string) => (value.includes("\u001B") || value.includes("\u009B") ? value.replace(ANSI, "") : value);
// sanitizeBinaryOutput of utils/shell.js.
// eslint-disable-next-line no-control-regex
const sanitizeBinary = (value: string) => value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFF9-\uFFFB]/g, "");

// getTextOutput of core/tools/render-utils.js: the text of a result, with a line for each image that does not draw.
function textOutput(result: Result | undefined, showImages: boolean): string {
  if (!result) return "";
  let output = result.content
    .flatMap((part) => (part.type === "text" ? [sanitizeBinary(stripAnsi(part.text || "")).replace(/\r/g, "")] : []))
    .join("\n");
  const images = result.content.flatMap((part) => (part.type === "image" ? [part] : []));
  if (images.length > 0 && (!getCapabilities().images || !showImages)) {
    const indicators = images
      .map((image) => {
        const mimeType = image.mimeType ?? "image/unknown";
        const size = image.data && image.mimeType ? (getImageDimensions(image.data, image.mimeType) ?? undefined) : undefined;
        return imageFallback(mimeType, size);
      })
      .join("\n");
    output = output ? `${output}\n${indicators}` : indicators;
  }
  return output;
}

// formatToolCallWithArgs of core/tools/render-utils.js: the call header of a tool without a call renderer.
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

// createResultFallback of tool-execution.js: the result of a tool without a result renderer, 10 lines while folded.
function fallbackResult(result: Result, theme: Theme, context: Context): Component | undefined {
  const output = textOutput(result, context.showImages);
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

// A row of the export or a row that lost its call draws the stock renderers as they are. Without a stock renderer
// it throws, so Pi uses its own fallback, as for a tool without that renderer.
function missing(toolName: string, slot: string): never {
  throw new Error(`${toolName} has no ${slot} renderer`);
}

function quietRenderers(tracker: Tracker, toolName: string, stock: ToolRenderers | undefined): ToolRenderers {
  const ownShell = stock?.renderShell === "self";
  // The stock call component, or undefined when the stock call renderer throws (partial arguments), as Pi does.
  const stockCall = (args: unknown, theme: Theme, context: Context, kept: Kept): Component | undefined => {
    try {
      return stock!.renderCall!(args as never, theme, { ...context, lastComponent: kept.call });
    } catch {
      return undefined;
    }
  };
  return {
    renderShell: "self",
    renderCall(args, theme, context) {
      if (!tracker.claim(context.state, context.toolCallId, context)) {
        return stock?.renderCall ? stock.renderCall(args, theme, context) : missing(toolName, "call");
      }
      const draw = tracker.row(context.state, context.toolCallId, toolName, args, context.expanded, context.invalidate);
      const kept = keptOf(context);
      kept.box = undefined;
      kept.text = undefined;
      if (draw.kind === "line" || draw.kind === "none") {
        // The stock call renderer draws also while the row is folded: a timed renderer starts its clock here.
        if (stock?.renderCall) kept.call = stockCall(args, theme, context, kept);
        // The count line, then the running line directly under it.
        return draw.kind === "line" ? new Text(draw.lines.map((line) => theme.fg("dim", line)).join("\n"), context.outputPad, 0) : new Container();
      }
      if (stock === undefined) {
        // formatToolExecution of tool-execution.js: a tool without a definition draws its name, its arguments
        // as JSON and its output in one Text. The result renderer adds the output.
        const json = JSON.stringify(args, null, 2);
        kept.header = theme.fg("toolTitle", theme.bold(toolName)) + (json ? `\n\n${json}` : "");
        kept.text = new Text(kept.header, context.outputPad, 1, background(theme, context));
        return kept.text;
      }
      kept.call = stock.renderCall ? stockCall(args, theme, context, kept) : undefined;
      const call = kept.call ?? fallbackCall(toolName, args, theme, context.expanded);
      if (ownShell) return call;
      // The result renderer adds its component to this Box, as Pi's default shell holds both.
      kept.box = new Box(context.outputPad, 1, background(theme, context));
      kept.box.addChild(call);
      return kept.box;
    },
    renderResult(result, options: ToolRenderResultOptions, theme, context) {
      if (!tracker.owns(context.state, context.toolCallId)) {
        return stock?.renderResult ? stock.renderResult(result, options, theme, context) : missing(toolName, "result");
      }
      const kept = keptOf(context);
      if (!tracker.showsResult(context.toolCallId)) {
        // A stock renderer that has a partial result gets the final result too, so it stops its timer.
        if (kept.partial && !options.isPartial && stock?.renderResult) {
          kept.result = stock.renderResult(result, options, theme, { ...context, lastComponent: kept.result });
          kept.partial = false;
        }
        return new Container();
      }
      if (kept.text !== undefined) {
        const output = textOutput(result, context.showImages);
        kept.text.setText(output ? `${kept.header}\n${output}` : kept.header!);
        return new Container();
      }
      const component = stock?.renderResult
        ? stock.renderResult(result, options, theme, { ...context, lastComponent: kept.result })
        : fallbackResult(result, theme, context);
      kept.result = component;
      kept.partial = stock?.renderResult !== undefined && options.isPartial;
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

  type Ctx = { sessionManager: { buildContextEntries(): unknown[] } };
  const entriesOf = (ctx: Ctx) => ctx.sessionManager.buildContextEntries() as Parameters<Tracker["reset"]>[0];
  const reset = (_event: unknown, ctx: Ctx) => tracker.reset(entriesOf(ctx));
  pi.on("session_start", reset);
  pi.on("session_tree", reset);
  pi.on("session_compact", (_event, ctx) => tracker.reset(compactedEntries(entriesOf(ctx))));
  pi.on("message_update", (event) => tracker.messageUpdate(event.message));
  pi.on("message_end", (event) => tracker.messageEnd(event.message));
  pi.on("tool_execution_start", (event) => tracker.toolStart(event));
  pi.on("tool_execution_end", (event) => tracker.toolEnd(event));
}

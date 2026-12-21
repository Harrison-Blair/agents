// Pi extension: the band of Sidecar above the prompt. It shows the task lists of the band folder of the session and the
// documents of the tool `sidecar_show`, as the band of the Claude Code mod `mods/sidecar` does. It gives Pi the tools
// `sidecar_show` and `sidecar_tabs`, and the skills `tasks` and `pane` of that mod.
// Linked into ~/.pi/agent/extensions/sidecar by scripts/setup.sh. Pi loads it from its real path, so the relative paths
// below reach the mod in the clone. The band itself is in band.ts.
import type { ExtensionAPI, ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { type Component, type Container, isKeyRelease, matchesKey, type TUI, type TuiAltScreen, type TuiMainScreen, visibleWidth } from "@earendil-works/pi-tui";
import { readFileSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDocument, isOneLine } from "../../mods/sidecar/hooks/helpers.ts";
import { BAND_COMMAND, isPlan, planTasks } from "../../mods/sidecar/hooks/list.ts";
import {
  bandNote,
  closeReply,
  PI_FACTS,
  type Input,
  listReply,
  moveReply,
  goneNotice,
  openPaneReply,
  SIDECAR_COMMAND,
  WINDOW_CLOSED_REPLY,
  WINDOW_OPEN,
  placeIn,
  renameReply,
  screenNote,
  SHOW_SCHEMA,
  showDescription,
  showInputError,
  showReply,
  showTextError,
  TABS_SCHEMA,
  tabsDescription,
  tabsErrorOf,
  tasksNote,
  toolError,
  viewChangedError,
  viewGoneReply,
  viewReply,
} from "../../mods/sidecar/hooks/replies.ts";
import { drawDocument } from "../mermaid-render/index.ts";
import { Band, bandFolderOf, bandRowsOf, type Kept, projectKeyOf } from "./band.ts";
import { type KeptDocs, type Place, placeError } from "./documents.ts";
import type { Homes } from "./picker.ts";
import { Store } from "./store.ts";

const here = realpathSync(dirname(fileURLToPath(import.meta.url)));
// The one copy of the skill `tasks`, in the Claude Code mod.
const TASKS_SKILL = join(here, "..", "..", "mods", "sidecar", "skills", "tasks");
const PANE_SKILL = join(here, "..", "..", "mods", "sidecar", "skills", "pane");
// The type of the session entries that keep the tabs and the tab in view on the active branch of the session.
const ENTRY = "sidecar-docs";
// The band reads the band folder each second, also while it is hidden.
const READ_MS = 1000;

// The list in view, the hide and "Show completed" of each band folder. /reload loads the extension again in the same
// process, so the state stays for the same session, as Claude Code keeps the values of the mod over a reload.
const KEPT = Symbol.for("sidecar.band");
const keptBands = ((globalThis as Record<symbol, unknown>)[KEPT] ??= new Map<string, Kept>()) as Map<string, Kept>;

// The rows of the widgets above the prompt other than the band. Both Pi renderers mount the transcript first, then the
// sections of the input dock. The widgets are in one section, after 1 spacer row that Pi keeps also with no widget.
function otherRowsOf(tui: TuiMainScreen | TuiAltScreen, band: Component, width: number) {
  const section = (tui.children.slice(1) as Container[]).find((one) => one.children.includes(band));
  if (section === undefined) return 0;
  const lines = section.children.reduce((sum, child) => sum + (child === band ? 0 : child.render(width).length), 0);
  return Math.max(0, lines - 1);
}

// The text of a file, or undefined when it cannot be read.
function textOf(path: string) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

// The home folders for the Path column of the list of closed documents, as in Claude Code.
const homesOf = (): Homes => ({ unix: process.env.HOME, windows: process.env.USERPROFILE });

// The styles of the band and of the full window, from the theme of Pi.
function styleOf(theme: Theme) {
  return {
    frame: (text: string) => theme.fg("borderMuted", text),
    dim: (text: string) => theme.fg("dim", text),
    bold: (text: string) => theme.bold(text),
    strikethrough: (text: string) => theme.strikethrough(text),
    color: (name: "success" | "warning", text: string) => theme.fg(name, text),
    chosen: (text: string) => theme.bg("selectedBg", text),
    widthOf: visibleWidth,
    document: (text: string, width: number) => drawDocument(text, width, theme),
  };
}

// A key that types text in the search field: one character that the person sees, with no control character.
function typedOf(data: string) {
  return [...data].length === 1 && !/[\p{Cc}]/u.test(data) ? data : undefined;
}

// The kept tabs of the active branch of the session: the last entry of the extension on the branch.
function keptDocsOf(ctx: ExtensionContext) {
  const entries = ctx.sessionManager.getBranch();
  for (let at = entries.length - 1; at >= 0; at--) {
    const entry = entries[at] as { type: string; customType?: string; data?: unknown };
    if (entry.type === "custom" && entry.customType === ENTRY) return entry.data as KeptDocs;
  }
  return undefined;
}

export default function (pi: ExtensionAPI) {
  // The band of the session. A session with no session file (pi --no-session) has no band folder.
  let band = new Band("");
  let tui: TUI | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopInput: (() => void) | undefined;
  // A person sees the session: Pi draws the band.
  let isInteractive = false;
  const redraw = () => tui?.requestRender();
  // The tabs and the tab in view after a change go to an entry of the session, so that a resume and /tree find them.
  // `kept` is the last entry of the active branch.
  let kept = "";
  const keepDocs = () => {
    const now = JSON.stringify(band.docs.keep());
    if (now !== kept) pi.appendEntry(ENTRY, band.docs.keep());
    kept = now;
    redraw();
  };
  // The documents of the project for the list of closed documents.
  let store = new Store("");
  // While the full window of /sidecar is open: the work that closes it.
  let closeWindow: (() => void) | undefined;
  // The state of the band for the replies of the tools. Pi has no collapse and no survey: the band stays above a dialog.
  const bandState = () => ({
    isInteractive,
    isHidden: band.hidden !== null,
    isCollapsed: false,
    hasSurvey: false,
    isTooShort: band.isTooShort,
    isListInView: band.lists.length > 0 && band.docs.covered,
  });

  pi.on("resources_discover", () => ({ skillPaths: [TASKS_SKILL, PANE_SKILL] }));

  // The documents of the project go in the document folder below the Pi agent folder, beside the band folders of the
  // project. The project is the directory of the session. The system prompt gives the folder.
  let documentFolder = "";
  const fail = (text: string): never => {
    throw new Error(text);
  };

  // The checks of an input run before Pi checks it against the schema: Pi turns "3" into 3 for a whole number, and the
  // tool contract refuses such an input with its own text, as in Claude Code. An error changes nothing.
  pi.registerTool({
    name: "sidecar_show",
    label: "Sidecar show",
    description: showDescription("the document folder that the system prompt gives", "pane", PI_FACTS),
    parameters: SHOW_SCHEMA as never,
    // The tools share the tabs: each call runs after the call before it, also in one message of the model.
    executionMode: "sequential",
    prepareArguments(args) {
      const input = (args ?? {}) as Record<string, unknown>;
      const wrong = showInputError(input.path, input.title, isOneLine, isDocument);
      if (wrong) fail(wrong);
      const path = input.path as string;
      const text = textOf(path);
      const wrongText = showTextError(path, text);
      if (wrongText) fail(wrongText);
      const wrongPlace = placeError(text as string, input);
      if (wrongPlace) fail(toolError(wrongPlace));
      return args as never;
    },
    async execute(_id, params) {
      const input = params as unknown as { path: string; title: string; heading?: string; line?: number };
      const text = await readFile(input.path, "utf8").catch(() => undefined);
      const wrongText = showTextError(input.path, text);
      if (wrongText) fail(wrongText);
      const shownText = text as string;
      const wrongPlace = placeError(shownText, input);
      if (wrongPlace) fail(toolError(wrongPlace));
      const at = band.docs.show({ path: input.path, title: input.title }, shownText, placeIn(input) as Place | undefined);
      band.showDocument();
      band.isPicking = false;
      keepDocs();
      await store.remember(input.path, input.title, Date.now());
      const plan = isPlan(input.title) ? tasksNote(planTasks(shownText), "tasks") : "";
      // The full window takes the place of the pane: the reply of the pane applies.
      const said = band.isInWindow ? showReply(input.title, at, false, "", plan) : showReply(input.title, at, true, bandNote(bandState()), plan);
      return { content: [{ type: "text", text: said }], details: {} };
    },
  });

  // The check of an input of `tabs` on the tabs of now. An error changes nothing. `placeOf` checks the place.
  const checkTabs = (input: Record<string, unknown>, placeOf: (path: string) => string) => {
    const wrong = tabsErrorOf(input, band.docs.tabs, isOneLine, placeOf);
    if (wrong) fail(toolError(wrong));
  };

  pi.registerTool({
    name: "sidecar_tabs",
    label: "Sidecar tabs",
    description: tabsDescription(PI_FACTS),
    parameters: TABS_SCHEMA as never,
    executionMode: "sequential",
    prepareArguments(args) {
      const input = (args ?? {}) as Record<string, unknown>;
      checkTabs(input, (path) => placeError(textOf(path) ?? band.docs.texts[path] ?? "", input));
      return args as never;
    },
    async execute(_id, params, _signal, _onUpdate, ctx) {
      const input = params as unknown as Input;
      // The person can close or move a tab between the check and the run: the check of the tabs runs again on the tabs of
      // now. The place is not checked again here: `view` reads the file, and a change of the file gives its own reply.
      checkTabs(input as unknown as Record<string, unknown>, () => "");
      const reply = (text: string) => ({ content: [{ type: "text" as const, text }], details: {} });
      const { docs } = band;
      switch (input.action) {
        case "list": {
          const state = bandState();
          if (band.isInWindow) return reply(listReply(docs.tabs, docs.shown, { where: "pane", paneNote: WINDOW_OPEN, isPicking: band.isPicking, screen: screenNote(docs.screen(), "full window") }));
          if (docs.tabs.length === 0) return reply(listReply([], "", { where: "none", band: state }).trim());
          // The person sees no document with no screen, with a hidden band, or with no room for the band.
          const isSeen = state.isInteractive && !state.isHidden && !state.isTooShort;
          return reply(listReply(docs.tabs, docs.shown, { where: "band", band: state, screen: isSeen ? screenNote(docs.screen(), "band") : null }));
        }
        case "close":
          docs.close(input.path);
          keepDocs();
          return reply(closeReply(input.path));
        case "rename":
          docs.rename(input.path, input.title);
          keepDocs();
          await store.rename(input.path, input.title);
          return reply(renameReply(input.path, input.title));
        case "move":
          docs.move(input.path, input.position);
          keepDocs();
          return reply(moveReply(input.path, input.position, band.isInWindow ? "" : bandNote(bandState())));
        case "view": {
          // The file can change between the check of the place and this read.
          const text = (await readFile(input.path, "utf8").catch(() => undefined)) ?? docs.texts[input.path] ?? "";
          // The person can close the tab during the read.
          if (!docs.has(input.path)) return reply(viewGoneReply(input.path));
          const place = placeIn(input) as Place | undefined;
          const wrong = place ? placeError(text, input) : "";
          docs.texts[input.path] = text;
          if (wrong) {
            docs.view(input.path, undefined);
            keepDocs();
            fail(toolError(viewChangedError(wrong, input.path)));
          }
          const at = docs.view(input.path, place);
          band.isPicking = false;
          keepDocs();
          return reply(band.isInWindow ? viewReply(input.path, at, undefined, "") : viewReply(input.path, at, bandState(), ""));
        }
        case "open_pane":
          // With no screen, no person sees the full window.
          if (!isInteractive) return reply(openPaneReply(bandNote(bandState())));
          openWindow(ctx);
          return reply(WINDOW_OPEN);
        default:
          closeWindow?.();
          return reply(WINDOW_CLOSED_REPLY);
      }
    },
  });

  // The documents of the list of closed documents: the entries of the store. A document whose file cannot be read leaves
  // the list of the project, as in Claude Code.
  const readChoices = async () => {
    const entries = await store.read();
    const open = new Set(band.docs.tabs.map((one) => one.path));
    const gone = (await Promise.all(entries.filter((one) => !open.has(one.path)).map(async (one) => ((await readFile(one.path, "utf8").catch(() => undefined)) === undefined ? one.path : "")))).filter((one) => one !== "");
    for (const path of gone) await store.remove(path);
    band.picker.entries = entries.filter((one) => !gone.includes(one.path));
    redraw();
  };

  // Enter on a row of the list of closed documents: the document comes into view as a tab. A row whose file is gone opens
  // nothing: the row leaves the list and the store, and a notice names it.
  const openChosen = async (ctx: ExtensionContext) => {
    const entry = band.picker.chosen(band.docs.tabs, homesOf());
    if (!entry) return;
    const text = await readFile(entry.path, "utf8").catch(() => undefined);
    if (text === undefined) {
      await store.remove(entry.path);
      band.picker.entries = band.picker.entries.filter((one) => one.path !== entry.path);
      // The full window covers the notices of Pi: it shows the notice too.
      band.notice = goneNotice(entry.title);
      ctx.ui.notify(band.notice, "warning");
      redraw();
      return;
    }
    band.openChosen({ path: entry.path, title: entry.title }, text);
    keepDocs();
    await store.remember(entry.path, entry.title, Date.now());
  };

  // The keys of the full window. With the list of closed documents in view, a character types in the search field.
  const windowKey = (data: string, ctx: ExtensionContext) => {
    if (isKeyRelease(data)) return;
    band.notice = "";
    const wasPicking = band.isPicking;
    if (matchesKey(data, "escape")) return closeWindow?.();
    if (matchesKey(data, "shift+left") || matchesKey(data, "shift+right")) band.moveInView(matchesKey(data, "shift+left") ? -1 : 1);
    else if (matchesKey(data, "left") || matchesKey(data, "right")) band.windowStep(matchesKey(data, "left") ? -1 : 1);
    else if (matchesKey(data, "pageUp") || matchesKey(data, "pageDown")) band.windowScroll(matchesKey(data, "pageUp") ? -1 : 1, true);
    else if (band.isPicking) {
      const count = band.picker.rows(band.docs.tabs, homesOf()).length;
      if (matchesKey(data, "up") || matchesKey(data, "down")) band.picker.choose(matchesKey(data, "up") ? -1 : 1, count);
      else if (matchesKey(data, "enter")) void openChosen(ctx);
      else if (matchesKey(data, "backspace")) band.picker.erase();
      else if (typedOf(data) !== undefined) band.picker.type(data);
    } else if (matchesKey(data, "up") || matchesKey(data, "down")) band.windowScroll(matchesKey(data, "up") ? -1 : 1, false);
    else if (data === "x") band.closeInView();
    else if (data === "c") band.toggleCompleted();
    if (band.isPicking && !wasPicking) void readChoices();
    keepDocs();
  };

  // /sidecar and `open_pane`: the full window of /sidecar over the screen. It shows the band at full height, with a "+"
  // name for the list of closed documents. Escape closes it.
  const endWindow = () => {
    band.isInWindow = false;
    band.isPicking = false;
    closeWindow = undefined;
    redraw();
  };
  const openWindow = (ctx: ExtensionContext) => {
    if (closeWindow) return;
    band.isInWindow = true;
    void readChoices();
    void ctx.ui
      .custom<void>(
        (windowTui, theme, _keys, done) => {
          // The band draws again at once, before Pi removes the overlay.
          closeWindow = () => {
            endWindow();
            done();
          };
          const style = styleOf(theme);
          return {
            render: (width: number) => band.windowLines(width, windowTui.terminal.rows, style, homesOf()),
            invalidate() {},
            handleInput(data: string) {
              windowKey(data, ctx);
              windowTui.requestRender();
            },
            // In fullscreen mode, the wheel scrolls and a click on the top line presses a name or a close mark.
            handleMouse(event) {
              const wasPicking = band.isPicking;
              if (event.type === "wheel") band.windowScroll(event.wheelDelta ?? 0, false);
              else if (event.type === "press" && event.y === 0 && band.down(event.x)) return { handled: true, render: false };
              else if (!(event.type === "click" && band.click(event.x))) return undefined;
              if (band.isPicking && !wasPicking) void readChoices();
              keepDocs();
              return { handled: true, render: true };
            },
          };
        },
        { overlay: true, overlayOptions: { width: "100%", maxHeight: "100%", anchor: "top-left", row: 0, col: 0 } },
      )
      .then(endWindow);
  };

  // A resume and /tree: the tabs of the active branch come back with the text of their files.
  const loadDocs = async (ctx: ExtensionContext) => {
    await band.docs.restore(keptDocsOf(ctx));
    kept = JSON.stringify(band.docs.keep());
    redraw();
  };
  pi.on("session_tree", async (_event, ctx) => loadDocs(ctx));

  // A write or an edit of a file by the agent changes its document at once.
  pi.on("tool_result", async (event) => {
    if ((event.toolName === "write" || event.toolName === "edit") && (await band.read())) redraw();
  });

  pi.on("session_start", async (_event, ctx) => {
    documentFolder = join(getAgentDir(), "sidecar", projectKeyOf(ctx.cwd), "documents");
    // The entries of the list of closed documents are beside the documents, in their own folder.
    store = new Store(join(getAgentDir(), "sidecar", projectKeyOf(ctx.cwd), "store"));
    const sessionFile = ctx.sessionManager.getSessionFile();
    band = new Band(sessionFile ? bandFolderOf(getAgentDir(), ctx.cwd, ctx.sessionManager.getSessionId()) : "");
    const kept = keptBands.get(band.folder);
    if (kept) band.restore(kept);
    await loadDocs(ctx);
    isInteractive = ctx.mode === "tui";
    if (!isInteractive) return;
    await band.read();
    let isReading = false;
    timer = setInterval(async () => {
      if (isReading) return;
      isReading = true;
      try {
        if (await band.read()) redraw();
      } finally {
        isReading = false;
      }
    }, READ_MS);
    ctx.ui.setWidget("sidecar", (widgetTui, theme) => {
      tui = widgetTui;
      const screen = widgetTui as TuiMainScreen | TuiAltScreen;
      const style = styleOf(theme);
      const component: Component = {
        render(width: number) {
          // A dialog in the place of the prompt has the keyboard. The prompt editor has `getText`.
          const focus = screen.getFocusedComponent();
          const isDialog = focus !== null && focus !== undefined && !("getText" in focus);
          const others = isDialog ? otherRowsOf(screen, component, width) : 0;
          return band.lines(width, bandRowsOf(widgetTui.terminal.rows, isDialog, others), style);
        },
        invalidate() {},
        // The wheel over the band scrolls the band, and the transcript stays. A click on the top line presses a name, `+n`,
        // or "Show completed". Pi sends these only in fullscreen mode. Pi sends the click after the release only to the
        // component that took the press.
        handleMouse(event) {
          if (event.type === "wheel" && band.scroll(event.wheelDelta ?? 0)) return { handled: true, render: true };
          if (event.type === "press" && event.y === 0 && band.down(event.x)) return { handled: true, render: false };
          if (event.type === "click" && band.click(event.x)) {
            // A press can close a document or put a document in view.
            keepDocs();
            return { handled: true, render: true };
          }
          return undefined;
        },
      };
      return component;
    });
    // The keys of the band reach it also while a question dialog has the keyboard: shift+PageUp and shift+PageDown scroll,
    // alt+[ and alt+] put the document or the list before or after the one in view in view. Other keys go on. A terminal with the Kitty
    // keyboard protocol also reports the release of a key: the release does nothing, and a repeat moves again.
    stopInput = ctx.ui.onTerminalInput((data) => {
      // The full window takes each key while it is open.
      if (isKeyRelease(data) || band.isInWindow) return undefined;
      const page = matchesKey(data, "shift+pageUp") ? -1 : matchesKey(data, "shift+pageDown") ? 1 : 0;
      const step = matchesKey(data, "alt+[") ? -1 : matchesKey(data, "alt+]") ? 1 : 0;
      const isUsed = page !== 0 ? band.page(page) : step !== 0 ? band.step(step) : false;
      if (!isUsed) return undefined;
      keepDocs();
      return { consume: true };
    });
  });

  pi.on("session_shutdown", () => {
    if (band.folder !== "") keptBands.set(band.folder, band.keep());
    clearInterval(timer);
    stopInput?.();
    timer = undefined;
    stopInput = undefined;
  });

  // The document folder and the band folder go to the agent in a section of the system prompt. The skills `pane` and
  // `tasks` give the rules.
  pi.on("before_agent_start", (event) => {
    const documents = `The document folder of this project: ${documentFolder}. Put a new document for the tool \`sidecar_show\` in it.`;
    const lists = `The band folder of this session: ${band.folder}. Each Markdown file in it is a task list that the band above the prompt shows. The skill \`tasks\` gives the form of a list.`;
    event.systemPromptOptions.sections.sidecar = band.folder === "" ? documents : `${documents} ${lists}`;
  });

  // /sidecar opens the full window.
  pi.registerCommand("sidecar", {
    description: SIDECAR_COMMAND,
    handler: async (_args, ctx) => openWindow(ctx),
  });

  // /band hides the band, or shows it again. Only the person sees the line.
  pi.registerCommand("band", {
    description: BAND_COMMAND,
    handler: async (args, ctx) => {
      ctx.ui.notify(`sidecar: ${band.command(args)}`, "info");
      redraw();
    },
  });
}

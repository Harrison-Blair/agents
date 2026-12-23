// Pi extension: the band of Sidecar above the prompt. It shows the task lists of the band folder of the session and the
// documents of the tool `sidecar_show`, as the band of the Claude Code mod `mods/sidecar` does. It gives Pi the tools
// `sidecar_show` and `sidecar_tabs`, and the skills `tasks` and `pane` of that mod.
// Linked into ~/.pi/agent/extensions/sidecar by scripts/setup.sh. Pi loads it from its real path, so the relative paths
// below reach the mod in the clone. The band itself is in band.ts.
import type { ExtensionAPI, ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import {
  type Component,
  compositeTuiLine,
  type Container,
  decodePrintableKey,
  HStack,
  isKeyRelease,
  matchesKey,
  parseColor,
  ScrollView,
  type TuiAltScreen,
  type TuiMainScreen,
  type TuiMouseEvent,
  VStack,
  visibleWidth,
} from "@earendil-works/pi-tui";
import { readFileSync, realpathSync } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { closedOf, hasDockRoom, isDocument, isOneLine } from "../../mods/sidecar/hooks/helpers.ts";
import { BAND_COMMAND, type Color, graphemesOf, isPlan, planTasks } from "../../mods/sidecar/hooks/list.ts";
import {
  CLOSE_PANE_REPLY,
  bandNote,
  closeReply,
  PI_FACTS,
  PI_PANE_CLOSED,
  type Input,
  listReply,
  moveReply,
  goneNotice,
  openPaneReply,
  openWindowReply,
  SIDECAR_COMMAND,
  SPLIT_NOTICE,
  storeError,
  storeNotice,
  windowClosedReply,
  windowNote,
  windowViewReply,
  placeError,
  placeIn,
  renameReply,
  screenNote,
  SHOW_SCHEMA,
  showDescription,
  showInputError,
  showFileError,
  showReply,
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
import { Band, bandFolderOf, bandRowsOf, type Kept, projectFolderOf } from "./band.ts";
import type { KeptDocs } from "./documents.ts";
import type { Homes } from "./picker.ts";
import { eachLimited, type Entry, isMissing, READS, Store } from "./store.ts";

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

// The pane beside the chat. In fullscreen mode, the screen of Pi draws one layout tree: a VStack of the transcript (the
// primary ScrollView) and the dock (the band, the prompt and the footer). The split puts the transcript and the pane side
// by side in an HStack above the dock, so the dock keeps the full width. Pi sets its tree with the public method
// `setLayoutRoot`, and keeps it in the private field `layoutRoot`: the extension reads that field, and a test with the
// installed Pi checks it. Pi gives a widget a reference that follows the screen of now, also after a change of the mode.
const rootOf = (tui: TuiMainScreen | TuiAltScreen) => (tui as unknown as { layoutRoot?: Component }).layoutRoot;

// The mark of the tree of the split: it keeps the tree of Pi. /reload loads the extension again: the new instance finds a
// split that an old instance left, and a split never holds a split.
const SPLIT = Symbol.for("sidecar.split");
type Split = VStack & { [SPLIT]: VStack };

// The tree of Pi in fullscreen mode, when it has the shape that the split needs: a VStack of the transcript and the dock.
// The tree of a split gives the tree of Pi below it. Else undefined.
export function piTreeOf(root: unknown) {
  const tree = (root as Partial<Split> | undefined)?.[SPLIT] ?? root;
  if (!(tree instanceof VStack) || tree.children.length !== 2) return undefined;
  const transcript = tree.children[0];
  return transcript instanceof ScrollView && transcript.primary ? tree : undefined;
}

// The tree of the split for the tree of Pi, for a screen of `width` columns: a row of the transcript and the pane above the dock. The entries of the row and
// of the dock keep the sizes of the tree of Pi. The pane takes the right half of the columns, after 1 empty column, and the
// odd column of an even width. Below 110 columns, Pi hides the pane and the chat takes each column. `onRowMouse` is the
// handler of the mouse of the row.
function splitOf(tree: VStack, pane: Component, width: number, onRowMouse: (event: TuiMouseEvent) => undefined) {
  const [transcript, dock] = tree.children as [Component, Component];
  const row = new HStack([], { gap: 1 });
  row.handleMouse = onRowMouse;
  // Pi gives the free columns of a row mostly to its first entry, so the row gets the columns of each part for the width of
  // the screen. Pi measures this component first in each frame, with that width. It has no rows.
  let columns = 0;
  const sizer: Component = {
    render(width: number) {
      if (width === columns) return [];
      columns = width;
      row.clear();
      row.addChild(transcript, { basis: Math.floor((width - 1) / 2), grow: 1, shrink: 1, minSize: 1 });
      row.addChild(pane, { basis: Math.ceil((width - 1) / 2), grow: 0, shrink: 1, minSize: 1, visible: (viewport) => hasDockRoom(viewport.width) });
      return [];
    },
    invalidate() {},
  };
  const split = new VStack([
    { component: sizer, basis: "auto", grow: 0, shrink: 0, minSize: 0 },
    { component: row, basis: 0, grow: 1, shrink: 1, minSize: 1 },
    { component: dock, basis: "auto", grow: 0, shrink: 1, minSize: 1 },
  ]) as Split;
  split[SPLIT] = tree;
  sizer.render(width);
  return split;
}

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
    // `theme.fg` takes only the names of the theme and refuses a hex color.
    color: (color: Color, text: string) => (color === "success" || color === "warning" ? theme.fg(color, text) : theme.style(text, { fg: parseColor(color) })),
    chosen: (text: string) => theme.bg("selectedBg", text),
    widthOf: visibleWidth,
    // Pi exits when a line is wider than the terminal. An overlay goes over the screen with `compositeTuiLine`, which
    // measures each run between two codes: the line fits when that measure and `visibleWidth` agree.
    fits: (line: string, width: number) => visibleWidth(line) <= width && visibleWidth(compositeTuiLine(" ".repeat(width), line, 0, width, width)) === width,
    document: (text: string, width: number) => drawDocument(text, width, theme),
  };
}

// The text of an error.
function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

// A key that types text in the search field: a printable key of the keyboard protocol of the terminal, or one character
// that the person sees, with no control character.
function typedOf(data: string) {
  const decoded = decodePrintableKey(data);
  if (decoded !== undefined) return decoded;
  return graphemesOf(data).length === 1 && !/\p{Cc}/u.test(data) ? data : undefined;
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
  let tui: TuiMainScreen | TuiAltScreen | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopInput: (() => void) | undefined;
  // A person sees the session: Pi draws the band.
  let isInteractive = false;
  const redraw = () => tui?.requestRender();
  // The pane beside the chat: the tree of the split while the pane is open, the pane, its last width, the component that
  // had the keys before the pane took them, and the styles of the theme of the band.
  let split: Split | undefined;
  // A resume opened the pane below 110 columns: the visit to "+" starts at the frame that shows the pane.
  let isVisitWaiting = false;
  let pane: (Component & { capturesViewportInput: boolean }) | undefined;
  let paneWidth = 0;
  let prompt: Component | null = null;
  let style: ReturnType<typeof styleOf> | undefined;
  // The pane shows the documents: it is open on the screen of now, and the terminal has room for it.
  const isSplit = () => split !== undefined && tui !== undefined && rootOf(tui) === split && hasDockRoom(tui.terminal.columns);
  // The tabs and the tab in view after a change go to an entry of the session, so that a resume and /tree find them. The
  // entry also says that the pane is open, or that a close keeps the documents out of the band. `kept` is the last entry of
  // the active branch.
  let kept = "";
  const keptNow = (): KeptDocs => ({ ...band.docs.keep(), ...(split ? { pane: true, ...(band.isPicking ? { picking: true } : {}) } : {}), ...(band.isDismissed ? { dismissed: true } : {}) });
  // The count of the tabs at the last change: the close of the last tab closes the pane, as in Claude Code.
  let tabCount = 0;
  const keepDocs = () => {
    if (band.docs.tabs.length === 0 && tabCount > 0) closeSplit();
    tabCount = band.docs.tabs.length;
    const now = JSON.stringify(keptNow());
    if (now !== kept) pi.appendEntry(ENTRY, keptNow());
    kept = now;
    redraw();
  };
  // The documents of the project for the list of closed documents.
  let store = new Store("");
  // While the full window of /sidecar is open: the work that closes it, and its terminal.
  let closeWindow: (() => void) | undefined;
  let windowTerminal: { rows: number } | undefined;
  // The context of the last /sidecar or `open_pane`, for the notices of the full window.
  let uiContext: ExtensionContext | undefined;
  // The state of the full window for the replies: the rows of the terminal decide whether a body fits.
  const windowState = () => band.windowState((windowTerminal ?? tui?.terminal)?.rows ?? Number.MAX_SAFE_INTEGER);
  // The rows of the pane: the terminal rows minus the rows of the dock of Pi at this frame. Pi gives the rest of the screen,
  // at least 1 row, to the chat and the pane.
  const paneRows = () => {
    if (!tui || !split) return 0;
    const dock = split.children[2] as Component;
    return Math.max(1, tui.terminal.rows - dock.render(tui.terminal.columns).length);
  };
  // The documents are not in the band: the pane shows them, or a close of the pane beside the chat took them off the screen.
  const isOutOfBand = () => band.isSplit() || band.isDismissed;
  // The note of the pane for the replies: '' while it shows the tab in view.
  const paneNote = () => band.isDismissed ? PI_PANE_CLOSED : windowNote(band.windowState(paneRows()), "pane");
  // A failure of the store during a work of the person: the full window and the chat show it, and Pi stays.
  const report = (error: unknown) => {
    band.notice = storeNotice(messageOf(error));
    uiContext?.ui.notify(band.notice, "error");
    redraw();
  };
  const inUi = (work: Promise<unknown>) => {
    work.catch(report);
  };
  // After each change: a new visit to "+" starts the list again. While "+" is in view, a change of the tabs reads the list
  // again (`isListChanged`).
  const settle = (wasPicking: boolean, isListChanged: boolean) => {
    const isNewVisit = band.settle(wasPicking);
    if (band.hasWindow() && band.isPicking && (isNewVisit || isListChanged)) inUi(readChoices());
  };
  // The state of the store fails a call: the call changes nothing.
  const saved = async (work: Promise<unknown>) => {
    try {
      await work;
    } catch (error) {
      fail(toolError(storeError(messageOf(error))));
    }
  };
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
      const wrongFile = showFileError(path, textOf(path), input);
      if (wrongFile) fail(wrongFile);
      return args as never;
    },
    async execute(_id, params) {
      const input = params as unknown as { path: string; title: string; heading?: string; line?: number };
      const text = await readFile(input.path, "utf8").catch(() => undefined);
      const wrongFile = showFileError(input.path, text, input);
      if (wrongFile) fail(wrongFile);
      const shownText = text as string;
      // The entry of the store first: a failed write changes no tab.
      const shown = Date.now();
      await saved(store.remember(input.path, input.title, shown));
      band.picker.upsert({ path: input.path, title: input.title, shown });
      const wasPicking = band.isPicking;
      const at = band.docs.show({ path: input.path, title: input.title }, shownText, placeIn(input));
      band.showDocument();
      band.isDismissed = false;
      band.isPicking = false;
      // A show opens the pane beside the chat, as a show opens the docked pane in Claude Code. The full window stays.
      if (!band.isInWindow) openSplit();
      keepDocs();
      settle(wasPicking, true);
      const plan = isPlan(input.title) ? tasksNote(planTasks(shownText), "tasks") : "";
      // The pane, or the full window in its place, is the display area of the document.
      const said = band.isInWindow
        ? showReply(input.title, at, false, windowNote(windowState()), plan)
        : band.isSplit()
          ? showReply(input.title, at, false, paneNote(), plan)
          : showReply(input.title, at, true, bandNote(bandState()), plan);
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
      const wasPicking = band.isPicking;
      switch (input.action) {
        case "list": {
          const state = bandState();
          if (band.isInWindow) return reply(listReply(docs.tabs, docs.shown, { where: "window", window: windowState(), screen: screenNote(docs.screen(), "full window") }));
          if (band.isSplit()) {
            const seen = band.windowState(paneRows());
            // With no room for a body, the person sees no part of the document.
            const screen = seen.isTooShort ? null : screenNote(docs.screen(), "pane");
            return reply(listReply(docs.tabs, docs.shown, { where: "pane", paneNote: windowNote({ ...seen, isPicking: false }, "pane"), isPicking: seen.isPicking, screen }));
          }
          if (band.isDismissed) return reply(listReply(docs.tabs, docs.shown, { where: "pane", paneNote: paneNote(), isPicking: false, screen: null }));
          if (docs.tabs.length === 0) return reply(listReply([], "", { where: "none", band: state }).trim());
          // The person sees no document with no screen, with a hidden band, or with no room for the band.
          const isSeen = state.isInteractive && !state.isHidden && !state.isTooShort;
          return reply(listReply(docs.tabs, docs.shown, { where: "band", band: state, screen: isSeen ? screenNote(docs.screen(), "band") : null }));
        }
        case "close":
          docs.close(input.path, !isOutOfBand());
          keepDocs();
          settle(wasPicking, true);
          return reply(closeReply(input.path));
        case "rename":
          // The entry of the store first: a failed write changes no tab.
          await saved(store.rename(input.path, input.title));
          band.picker.retitle(input.path, input.title);
          docs.rename(input.path, input.title);
          keepDocs();
          settle(wasPicking, true);
          return reply(renameReply(input.path, input.title));
        case "move":
          docs.move(input.path, input.position);
          keepDocs();
          return reply(moveReply(input.path, input.position, band.isInWindow ? windowNote(windowState()) : isOutOfBand() ? paneNote() : bandNote(bandState())));
        case "view": {
          // The file can change between the check of the place and this read.
          const text = (await readFile(input.path, "utf8").catch(() => undefined)) ?? docs.texts[input.path] ?? "";
          // The person can close the tab during the read.
          if (!docs.has(input.path)) return reply(viewGoneReply(input.path));
          const place = placeIn(input);
          const wrong = place ? placeError(text, input) : "";
          docs.texts[input.path] = text;
          // The tab comes into view before the check of the place, as in Claude Code: also when the place is wrong.
          band.isPicking = false;
          if (wrong) {
            docs.view(input.path, undefined);
            keepDocs();
            fail(toolError(viewChangedError(wrong, input.path, band.isDismissed)));
          }
          const at = docs.view(input.path, place);
          keepDocs();
          settle(wasPicking, true);
          if (band.isInWindow) return reply(windowViewReply(input.path, at, windowState()));
          return reply(isOutOfBand() ? viewReply(input.path, at, undefined, paneNote()) : viewReply(input.path, at, bandState(), ""));
        }
        case "open_pane":
          // With no screen, no person sees the pane or the full window.
          if (!isInteractive) return reply(openPaneReply(bandNote(bandState())));
          // The pane beside the chat opens where the screen has room for it, else the full window.
          if (!band.isInWindow && showPane(ctx)) {
            keepDocs();
            return reply(openPaneReply(paneNote()));
          }
          openWindow(ctx);
          return reply(openWindowReply(windowState()));
        default:
          if (band.isSplit()) dismissPane();
          if (band.isDismissed) return reply(docs.tabs.length > 0 ? CLOSE_PANE_REPLY : windowClosedReply("", false, "pane"));
          if (split) {
            closeSplit();
            keepDocs();
            return reply(windowClosedReply(bandNote(bandState()), docs.tabs.length > 0, "pane"));
          }
          closeWindow?.();
          return reply(windowClosedReply(bandNote(bandState()), docs.tabs.length > 0));
      }
    },
  });

  // A file is gone only when the system says that it is not there. Each other error (no permission, too many open files)
  // keeps the row.
  const isGone = async (path: string) => {
    try {
      await access(path);
      return false;
    } catch (error) {
      return isMissing(error);
    }
  };

  // The visit to "+" of an Enter on a list with no row yet, before the first read of the visit. The read opens its chosen
  // row only in that visit. A later key (also a change of the search text) or a failed read cancels the Enter. A return
  // to "+" is a new visit.
  let heldEnter: number | undefined;
  // The documents of the list of closed documents: the entries of the store. A closed document whose file is gone leaves
  // the list of the project, as in Claude Code. The checks run only for "+", at most `READS` at the same time. A newer read
  // replaces an older one that ends later.
  let reads = 0;
  const readChoices = async () => {
    const at = ++reads;
    const since = band.picker.beginRead();
    try {
      const entries = await store.read();
      const closed = closedOf(entries, band.docs.tabs);
      const gone = (await eachLimited(closed, READS, async (one) => ((await isGone(one.path)) ? one.path : ""))).filter((one) => one !== "");
      if (at !== reads) return;
      for (const path of gone) await store.remove(path);
      band.picker.landed(entries.filter((one) => !gone.includes(one.path)), since);
      redraw();
      const held = heldEnter;
      heldEnter = undefined;
      if (held !== band.picker.visit || !band.hasWindow() || !band.isPicking) return;
      const entry = band.picker.chosen(band.docs.tabs, homesOf());
      if (entry) await openChosen(entry);
    } catch (error) {
      heldEnter = undefined;
      throw error;
    } finally {
      band.picker.endRead();
    }
  };

  // Enter or a click on a row: the document of the row at the key or the press comes into view as a tab, with the title
  // that the store has now. A row whose file is gone opens nothing, also when a read changed the list since: the row
  // leaves the list and the store, and a notice names it. A different error of the file or of the store opens nothing
  // and shows the error.
  const openChosen = async (shown: Entry) => {
    const entry = (await store.get(shown.path)) ?? shown;
    let text: string;
    try {
      text = await readFile(entry.path, "utf8");
    } catch (error) {
      if (!isMissing(error)) throw error;
      await store.remove(entry.path);
      band.picker.entries = band.picker.entries.filter((one) => one.path !== entry.path);
      // The full window covers the notices of Pi: it shows the notice too.
      band.notice = goneNotice(entry.title);
      uiContext?.ui.notify(band.notice, "warning");
      redraw();
      return;
    }
    // The entry of the store first: a failed write opens no tab.
    const now = Date.now();
    await store.remember(entry.path, entry.title, now);
    band.picker.upsert({ path: entry.path, title: entry.title, shown: now });
    band.openChosen({ path: entry.path, title: entry.title }, text);
    keepDocs();
  };

  // The keys of the window: the full window or the pane. With the list of closed documents in view, a character types in
  // the search field. Escape does `onEscape`.
  const windowKey = (data: string, rows: number, onEscape: () => void) => {
    if (isKeyRelease(data)) return;
    heldEnter = undefined;
    band.notice = "";
    const wasPicking = band.isPicking;
    const typed = typedOf(data);
    if (matchesKey(data, "escape")) return onEscape();
    if (matchesKey(data, "shift+left") || matchesKey(data, "shift+right")) band.moveInView(matchesKey(data, "shift+left") ? -1 : 1);
    else if (matchesKey(data, "left") || matchesKey(data, "right")) band.windowStep(matchesKey(data, "left") ? -1 : 1);
    else if (matchesKey(data, "pageUp") || matchesKey(data, "pageDown")) band.windowScroll(matchesKey(data, "pageUp") ? -1 : 1, true, homesOf(), rows);
    else if (band.isPicking) {
      const count = band.picker.rows(band.docs.tabs, homesOf()).length;
      if (matchesKey(data, "up") || matchesKey(data, "down")) band.picker.choose(matchesKey(data, "up") ? -1 : 1, count);
      else if (matchesKey(data, "enter")) {
        const entry = band.picker.chosen(band.docs.tabs, homesOf());
        if (entry) inUi(openChosen(entry));
        else if (!band.picker.isLoaded) heldEnter = band.picker.visit;
      }
      else if (matchesKey(data, "backspace")) band.picker.erase();
      else if (typed !== undefined) band.picker.type(typed);
    } else if (matchesKey(data, "up") || matchesKey(data, "down")) band.windowScroll(matchesKey(data, "up") ? -1 : 1, false, homesOf(), rows);
    else if (typed === "x") band.closeInView();
    else if (typed === "c") band.toggleCompleted();
    keepDocs();
    settle(wasPicking, false);
  };

  // The component of the window for `rows` rows: its lines, its keys, and its mouse. In fullscreen mode, the wheel scrolls
  // the document or the list, a click on the top line presses a name or a close mark, and a click on a row of the list
  // opens its document. Pi sends the click after the release only to the component that took the press.
  const windowOf = (style: ReturnType<typeof styleOf>, rows: () => number, onEscape: () => void, requestRender: () => void) => {
    // The path of the row under the left button, on a line of the list that the last draw showed. The list starts at the
    // second line of the window, and has the rows of the body of now: a smaller window (also with no body) leaves no row of
    // an older draw under a line.
    const pathAt = (event: { button: string; y: number }) =>
      event.button === "left" && band.isPicking && event.y >= 1 && event.y <= Band.windowBodyOf(rows()) ? band.picker.pathAt(event.y - 1) : undefined;
    let pressedPath: string | undefined;
    return {
      render: (width: number) => band.windowLines(width, rows(), style, homesOf()),
      invalidate() {},
      handleInput(data: string) {
        windowKey(data, rows(), onEscape);
        requestRender();
      },
      handleMouse(event: TuiMouseEvent) {
        const wasPicking = band.isPicking;
        if (event.type === "wheel") band.windowScroll(event.wheelDelta ?? 0, false, homesOf(), rows());
        else if (event.type === "press" && band.down(event.x, event.y, "window")) return { handled: true, render: false };
        else if (event.type === "press" && pathAt(event) !== undefined) {
          pressedPath = pathAt(event);
          return { handled: true, render: false };
        } else if (event.type === "click" && pathAt(event) !== undefined) {
          // The release opens the row of the press, when the line at the release still shows that row.
          const path = pathAt(event);
          const isSame = path === pressedPath;
          pressedPath = undefined;
          const entry = closedOf(band.picker.entries, band.docs.tabs).find((one) => one.path === path);
          if (!isSame || !entry) return undefined;
          inUi(openChosen(entry));
        } else if (!(event.type === "click" && band.click(event.x, event.y, "window"))) return undefined;
        band.notice = "";
        keepDocs();
        settle(wasPicking, false);
        return { handled: true, render: true };
      },
    };
  };

  // /sidecar and `open_pane` below 110 columns or in regular mode: the full window of /sidecar over the screen. It shows
  // the band at full height, with a "+" name for the list of closed documents. Escape closes it.
  const endWindow = () => {
    band.isInWindow = false;
    band.isPicking = false;
    band.docs.unmeasure();
    closeWindow = undefined;
    windowTerminal = undefined;
    redraw();
  };
  const openWindow = (ctx: ExtensionContext) => {
    if (closeWindow) return;
    uiContext = ctx;
    // The full window takes the place of a pane that the terminal has no room for. After it, the band shows the documents.
    if (split || band.isDismissed) {
      closeSplit();
      band.isDismissed = false;
      keepDocs();
    }
    band.isInWindow = true;
    band.docs.unmeasure();
    // With no tab and no task list, "+" is in view: the first visit reads the list. A document in view reads nothing.
    settle(false, false);
    // Pi calls the factory before `custom` returns, so `closeWindow` is set for the next event.
    void ctx.ui
      .custom<void>(
        (windowTui, theme, _keys, done) => {
          windowTerminal = windowTui.terminal;
          // The band draws again at once, before Pi removes the overlay.
          closeWindow = () => {
            endWindow();
            done();
          };
          return windowOf(styleOf(theme), () => windowTui.terminal.rows, () => closeWindow?.(), () => windowTui.requestRender());
        },
        { overlay: true, overlayOptions: { width: "100%", maxHeight: "100%", anchor: "top-left", row: 0, col: 0 } },
      )
      .then(endWindow);
  };

  // The pane takes the keys from the prompt, or from a dialog in its place, and gives them back to that component while it
  // is still in the input dock, also nested in a dialog (the settings give the keys to their list). Pi can remove it while
  // the pane has the keys (the search of the transcript closes): then the component in the place of the prompt gets them,
  // the first part of a dialog that takes keys, or the prompt editor. Both Pi screens mount the transcript first, then the sections of the input dock.
  // `promptSlot` is the section of the dock that had the prompt editor at the last frame that showed it.
  let promptSlot: Container | undefined;
  const dockOf = () => (tui ? (tui.children.slice(1) as Container[]) : []);
  const notePromptSlot = () => {
    promptSlot = dockOf().find((section) => section.children.some((one) => "getText" in one)) ?? promptSlot;
  };
  const isIn = (node: Component, one: Component): boolean =>
    node === one || ((node as Partial<Container>).children ?? []).some((child) => isIn(child, one));
  // The first component that takes keys in a depth-first walk: the settings dialog takes no key, its list does.
  const inputOf = (node: Component): Component | undefined =>
    node.handleInput ? node : ((node as Partial<Container>).children ?? []).map(inputOf).find((one) => one !== undefined);
  const takeKeys = () => {
    if (!tui || !pane || tui.getFocusedComponent() === pane) return;
    prompt = tui.getFocusedComponent();
    tui.setFocus(pane);
    redraw();
  };
  const giveBackKeys = () => {
    if (!tui || !pane || tui.getFocusedComponent() !== pane) return;
    notePromptSlot();
    const dock = dockOf();
    const target = prompt && dock.some((section) => isIn(section, prompt as Component)) ? prompt : promptSlot && inputOf(promptSlot);
    if (!target) return;
    tui.setFocus(target);
    redraw();
  };

  // The pane beside the chat: the window for the rows of the pane. A press in the pane gives it the keys of the full
  // window, and Escape gives them back. A press that hits no target goes on, so Pi selects text there. The pane takes each
  // wheel event over it, also at the ends of the document. Its keys skip the scroll keys of the transcript.
  const paneOf = (paneStyle: ReturnType<typeof styleOf>) => {
    const window = windowOf(paneStyle, paneRows, giveBackKeys, redraw);
    return {
      ...window,
      capturesViewportInput: true,
      render(width: number) {
        paneWidth = width;
        return window.render(width);
      },
      // The pane is off the screen (fewer than 110 columns, a change of the mode) before a draw gave the keys back: the key
      // goes to the prompt.
      handleInput(data: string) {
        if (isSplit()) return window.handleInput(data);
        giveBackKeys();
        tui?.getFocusedComponent()?.handleInput?.(data);
      },
      handleMouse(event: TuiMouseEvent) {
        if (event.type === "press") takeKeys();
        return window.handleMouse(event);
      },
    };
  };

  // Open the pane beside the chat on the screen of now. It gives false when the screen cannot split: no screen, regular
  // mode, fewer than 110 columns, or a tree of Pi of a different shape. A different shape gives a notice in `ctx`.
  // `isAnyWidth`: a resume opens the pane also below 110 columns, where it waits for a wider terminal.
  const openSplit = (ctx?: ExtensionContext, isAnyWidth = false) => {
    if (isSplit()) return true;
    if (!tui || !style || tui.mode !== "fullscreen" || !(isAnyWidth || hasDockRoom(tui.terminal.columns))) return false;
    const tree = piTreeOf(rootOf(tui));
    if (!tree) {
      ctx?.ui.notify(SPLIT_NOTICE, "error");
      return false;
    }
    if (ctx) uiContext = ctx;
    pane ??= paneOf(style);
    // A press in the chat gives the keys back to the prompt. The press goes on: Pi selects text there.
    split = splitOf(tree, pane, tui.terminal.columns, (event) => {
      if (event.type === "press" && event.x < event.width - paneWidth) giveBackKeys();
      return undefined;
    });
    band.docs.unmeasure();
    band.isDismissed = false;
    (tui as TuiAltScreen).setLayoutRoot(split);
    return true;
  };

  // Close the pane: the screen gets the tree of Pi back, and the keys go back to the prompt. The tabs stay.
  const closeSplit = () => {
    if (!split) return;
    giveBackKeys();
    if (tui && rootOf(tui) === split) (tui as TuiAltScreen).setLayoutRoot(split[SPLIT]);
    split = undefined;
    isVisitWaiting = false;
    band.isPicking = false;
    band.docs.unmeasure();
    redraw();
  };

  // The person or `close_pane` closes the pane beside the chat: the band does not take its documents.
  const dismissPane = () => {
    closeSplit();
    band.isDismissed = true;
    keepDocs();
  };

  // Open the pane. A pane that was not on the screen starts a visit to "+" when "+" is in view: the visit reads the list of
  // closed documents. A pane on the screen keeps its visit (its search text and its chosen row), except for a resume and
  // /tree (`isNewVisit`). A pane that waits for a wider terminal starts the visit at the frame that shows it.
  const showPane = (ctx?: ExtensionContext, isAnyWidth = false, isNewVisit?: boolean) => {
    const isVisit = isNewVisit ?? !isSplit();
    if (!openSplit(ctx, isAnyWidth)) return false;
    if (!isVisit) return true;
    if (isSplit()) settle(false, false);
    else isVisitWaiting = true;
    return true;
  };
  const startWaitingVisit = () => {
    if (!isVisitWaiting || !isSplit()) return;
    isVisitWaiting = false;
    settle(false, false);
  };

  // A resume and /tree: the pane opens when the active branch kept it open, with "+" in view when the branch kept it so,
  // and closes when the branch kept it closed. After a close that the branch kept, the band shows no document.
  const loadPane = (ctx: ExtensionContext) => {
    const docs = keptDocsOf(ctx);
    band.isDismissed = docs?.dismissed === true;
    if (docs?.pane === true) {
      band.isPicking = docs.picking === true;
      showPane(undefined, true, true);
    } else closeSplit();
    kept = JSON.stringify(keptNow());
    redraw();
  };

  // A resume and /tree: the tabs of the active branch come back with the text of their files.
  const loadDocs = async (ctx: ExtensionContext) => {
    await band.docs.restore(keptDocsOf(ctx));
    tabCount = band.docs.tabs.length;
    loadPane(ctx);
  };
  pi.on("session_tree", async (_event, ctx) => loadDocs(ctx));

  // A write or an edit of a file by the agent changes its document at once.
  pi.on("tool_result", async (event) => {
    if (event.toolName !== "write" && event.toolName !== "edit") return;
    const wasPicking = band.isPicking;
    if (!(await band.read())) return;
    settle(wasPicking, false);
    redraw();
  });

  pi.on("session_start", async (_event, ctx) => {
    const project = projectFolderOf(getAgentDir(), ctx.cwd);
    documentFolder = join(project, "documents");
    // The entries of the list of closed documents are beside the documents, in their own folder.
    store = new Store(join(project, "store"));
    const sessionFile = ctx.sessionManager.getSessionFile();
    band = new Band(sessionFile ? bandFolderOf(getAgentDir(), ctx.cwd, ctx.sessionManager.getSessionId()) : "");
    band.isSplit = isSplit;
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
        const wasPicking = band.isPicking;
        if (await band.read()) {
          settle(wasPicking, false);
          redraw();
        }
      } finally {
        isReading = false;
      }
    }, READ_MS);
    ctx.ui.setWidget("sidecar", (widgetTui, theme) => {
      const screen = widgetTui as TuiMainScreen | TuiAltScreen;
      tui = screen;
      const bandStyle = styleOf(theme);
      style = bandStyle;
      const component: Component = {
        render(width: number) {
          // Pi draws the band in each frame. When the frame hides the pane (fewer than 110 columns, a change of the mode),
          // the pane gives the keys back, so the next key goes to the prompt and the chat takes PageUp and PageDown.
          notePromptSlot();
          if (!isSplit()) giveBackKeys();
          startWaitingVisit();
          // A dialog in the place of the prompt has the keyboard. The prompt editor has `getText`. The pane is no dialog.
          const focus = screen.getFocusedComponent();
          const isDialog = focus !== null && focus !== undefined && focus !== pane && !("getText" in focus);
          const others = isDialog ? otherRowsOf(screen, component, width) : 0;
          return band.lines(width, bandRowsOf(widgetTui.terminal.rows, isDialog, others, band.isSplit()), bandStyle);
        },
        invalidate() {},
        // The wheel over the band scrolls the band, and the transcript stays. A click on the top line presses a name, `+n`,
        // or "Show completed". Pi sends these only in fullscreen mode. Pi sends the click after the release only to the
        // component that took the press.
        handleMouse(event) {
          if (event.type === "wheel" && band.scroll(event.wheelDelta ?? 0)) return { handled: true, render: true };
          if (event.type === "press" && band.down(event.x, event.y, "band")) return { handled: true, render: false };
          if (event.type === "click" && band.click(event.x, event.y, "band")) {
            // A press can close a document or put a document in view.
            keepDocs();
            return { handled: true, render: true };
          }
          return undefined;
        },
      };
      return component;
    });
    // A resume opens the pane again when the session kept it open.
    loadPane(ctx);
    // The keys of the band reach it also while a question dialog has the keyboard: shift+PageUp and shift+PageDown scroll,
    // alt+[ and alt+] put the document or the list before or after the one in view in view. Other keys go on. A terminal with the Kitty
    // keyboard protocol also reports the release of a key: the release does nothing, and a repeat moves again.
    // While the pane shows the documents, these keys scroll the pane and select its tabs.
    stopInput = ctx.ui.onTerminalInput((data) => {
      // The full window takes each key while it is open.
      if (isKeyRelease(data) || band.isInWindow) return undefined;
      const page = matchesKey(data, "shift+pageUp") ? -1 : matchesKey(data, "shift+pageDown") ? 1 : 0;
      const step = matchesKey(data, "alt+[") ? -1 : matchesKey(data, "alt+]") ? 1 : 0;
      if (page === 0 && step === 0) return undefined;
      if (band.isSplit()) {
        const wasPicking = band.isPicking;
        if (page !== 0) band.windowScroll(page, true, homesOf(), paneRows());
        else band.windowStep(step);
        keepDocs();
        settle(wasPicking, false);
        return { consume: true };
      }
      const isUsed = page !== 0 ? band.page(page) : band.step(step);
      if (!isUsed) return undefined;
      keepDocs();
      return { consume: true };
    });
  });

  pi.on("session_shutdown", () => {
    // /reload and a change of the session: the screen gets the tree of Pi back.
    closeSplit();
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

  // /sidecar opens the pane beside the chat in fullscreen mode from 110 columns, and closes it again. Else it opens the full
  // window.
  pi.registerCommand("sidecar", {
    description: SIDECAR_COMMAND,
    handler: async (_args, ctx) => {
      if (band.isSplit()) return dismissPane();
      if (!showPane(ctx)) return openWindow(ctx);
      keepDocs();
    },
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

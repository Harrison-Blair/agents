// Pi extension: the band of Sidecar above the prompt, and the documents of the tool `sidecar_show` in the pane beside the
// chat or in the full window of /sidecar. The band shows the task lists of the band folder of the session with the states
// of their agents, and one line for the unread documents that are not on the screen, as the Claude Code mod
// `mods/sidecar` does. It gives Pi the tools `sidecar_show` and `sidecar_tabs`, and the skills `tasks` and `pane` of that
// mod.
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
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { closedOf, hasDockRoom, isDocument, isOneLine, tabPathOf } from "../../mods/sidecar/hooks/helpers.ts";
import { BAND_COMMAND, type Color, completedNotice, graphemesOf, isPlan, planTasks, tabTitleOf } from "../../mods/sidecar/hooks/list.ts";
import {
  closedReply,
  closeReply,
  documentNote,
  documentWindowNote,
  goneNotice,
  type Input,
  moveReply,
  openPaneReply,
  PI_OFF_SCREEN,
  PI_PANE_CLOSED,
  PI_TOOL_FACTS,
  placeError,
  placeIn,
  renameReply,
  replacesError,
  screenNote,
  SHOW_INPUT_SCHEMA,
  showCallError,
  showFileError,
  showReply,
  showToolText,
  SIDECAR_COMMAND,
  SPLIT_NOTICE,
  storeError,
  storeNotice,
  tabListReply,
  TABS_SCHEMA,
  tabsErrorOf,
  tabsToolText,
  tasksNote,
  toolError,
  viewErrorReply,
  viewGoneReply,
  viewReply,
  windowOpenReply,
  windowTabReply,
} from "../../mods/sidecar/hooks/replies.ts";
import { drawDocument } from "../mermaid-render/index.ts";
import { Band, bandFolderOf, bandRowsOf, type Kept, projectFolderOf } from "./band.ts";
import { type Doc, type KeptDocs, SessionEnd } from "./documents.ts";
import type { Homes } from "./picker.ts";
import { eachLimited, isMissing, keepCompleted, readCompleted, READS, Store } from "./store.ts";

const here = realpathSync(dirname(fileURLToPath(import.meta.url)));
// The one copy of the skill `tasks`, in the Claude Code mod.
const TASKS_SKILL = join(here, "..", "..", "mods", "sidecar", "skills", "tasks");
const PANE_SKILL = join(here, "..", "..", "mods", "sidecar", "skills", "pane");
// The type of the session entries that keep the tabs and the tab in view on the active branch of the session.
const ENTRY = "sidecar-docs";
// The band reads the band folder each second, also while it is hidden.
const READ_MS = 1000;

// The hide of each band folder. /reload loads the extension again in the same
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

// The columns of the pane on a screen of `width` columns.
const paneColumnsOf = (width: number) => Math.ceil((width - 1) / 2);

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
      row.addChild(pane, { basis: paneColumnsOf(width), grow: 0, shrink: 1, minSize: 1, visible: (viewport) => hasDockRoom(viewport.width) });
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

// The rows of the last paint of Pi, and the first of them that the terminal shows. In regular mode, the rows before it are in
// the scrollback.
function screenOf(tui: TuiMainScreen | TuiAltScreen) {
  if (tui.mode === "fullscreen") return { rows: tui.getScreenLines(), top: 0 };
  const { previousLines, previousViewportTop } = tui.captureRenderState();
  return { rows: previousLines, top: previousViewportTop };
}

// The text of a file, or undefined when it cannot be read.
function textOf(path: string) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

// The home folders for the Path column of the list of the documents, as in Claude Code.
const homesOf = (): Homes => ({ unix: process.env.HOME, windows: process.env.USERPROFILE });

// The styles of the band and of the full window, from the theme of Pi.
function styleOf(theme: Theme) {
  // `theme.fg` and `theme.bg` take only the names of the theme, and each name only in its own place.
  const colorOf = (color: Color) => (color === "success" || color === "warning" ? theme.colors[color] : parseColor(color));
  return {
    frame: (text: string) => theme.fg("borderMuted", text),
    dim: (text: string) => theme.fg("dim", text),
    bold: (text: string) => theme.bold(text),
    strikethrough: (text: string) => theme.strikethrough(text),
    // `theme.fg` takes only the names of the theme and refuses a hex color.
    color: (color: Color, text: string) => (color === "success" || color === "warning" ? theme.fg(color, text) : theme.style(text, { fg: parseColor(color) })),
    block: (color: Color, background: Color, text: string) => theme.style(text, { fg: colorOf(color), bg: colorOf(background) }),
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

// The person types text or pastes it: the first character is no control character, or the terminal says that a paste starts.
function isTyped(data: string) {
  return decodePrintableKey(data) !== undefined || data.startsWith("\x1b[200~") || /^\P{Cc}/u.test(data);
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
  // The wait for the next frame of a moving icon of the band. Each draw of the band starts it again, and a draw with no moving
  // icon ends it. So with no moving icon on the screen, no timer runs.
  let frameTimer: ReturnType<typeof setTimeout> | undefined;
  // The writes of the choice of "Show completed". They follow each other, so the file has the last choice.
  let written = Promise.resolve();
  // A person sees the session: Pi draws the band.
  let isInteractive = false;
  const redraw = () => tui?.requestRender();
  // Each wait of the extension: after the end of the session, the work that waited stops (`Life`). `untilEnd` is for a work
  // that no other work waits for.
  const wait = <T>(work: Promise<T>) => band.life.wait(work);
  const untilEnd = (work: Promise<unknown>) =>
    work.catch((error) => {
      if (!(error instanceof SessionEnd)) throw error;
    });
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
  // entry also says that the pane is open. `kept` is the last entry of the active branch.
  let kept = "";
  const keptNow = (): KeptDocs => ({ ...band.docs.keep(), ...(split ? { pane: true, ...(band.isPicking ? { picking: true } : {}) } : {}) });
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
  // The person does something: the document on the screen is read.
  const noteSeen = () => {
    if (band.seen()) keepDocs();
  };
  // The documents of the project for the list of the documents.
  let store = new Store("");
  // While the full window of /sidecar is open: the work that closes it, and its terminal.
  let closeWindow: (() => void) | undefined;
  let windowTerminal: { rows: number } | undefined;
  // The context of the session, or of the last /sidecar or `open_pane`: for the notices, and for a press in the band.
  let uiContext: ExtensionContext | undefined;
  // The rows of the pane: the terminal rows minus the rows of the dock of Pi at this frame. Pi gives the rest of the screen,
  // at least 1 row, to the chat and the pane.
  const paneRows = () => {
    if (!tui || !split) return 0;
    const dock = split.children[2] as Component;
    return Math.max(1, tui.terminal.rows - dock.render(tui.terminal.columns).length);
  };
  // Whether the pane beside the chat has a row for its body, also before it opens. The rows of the dock count with no line
  // "New to read" in the band (`isCounting`): that line comes and goes with the answer, so the same size of the terminal always
  // gives the same answer.
  let isCounting = false;
  const hasPaneRoom = () => {
    const dock = tui && piTreeOf(rootOf(tui))?.children[1];
    if (!tui || !dock) return false;
    const { columns, rows } = tui.terminal;
    isCounting = true;
    try {
      return band.fits(paneColumnsOf(columns), rows - dock.render(columns).length, visibleWidth);
    } finally {
      isCounting = false;
    }
  };
  // Whether the full window, or the pane when no full window is open, has a row for its body.
  const hasRoom = () => (band.isInWindow && tui ? band.fits(tui.terminal.columns, (windowTerminal ?? tui.terminal).rows, visibleWidth) : hasPaneRoom());
  // What shows the documents now: the full window, the pane beside the chat, or undefined.
  const displayNow = () =>
    band.hasWindow() ? { where: band.isInWindow ? ("full window" as const) : ("pane" as const), isTooShort: !hasRoom(), isPicking: band.isPicking } : undefined;
  // The screen of now has a place for the pane beside the chat.
  const hasPanePlace = () => tui !== undefined && tui.mode === "fullscreen" && hasDockRoom(tui.terminal.columns) && piTreeOf(rootOf(tui)) !== undefined;
  // The band and its line "New to read" for the replies. Pi has no collapse and no survey: the band stays above a dialog.
  const noticeState = () => {
    const doc = band.newDocument();
    return { isHidden: band.hidden !== null, isCollapsed: false, hasSurvey: false, isTooShort: band.isTooShort, title: doc ? tabTitleOf(doc.title) : "" };
  };
  // The note for the replies about a document: '' while the person sees it.
  const note = () => {
    const display = displayNow();
    if (display) return documentNote(isInteractive, documentWindowNote(display, display.where));
    return documentNote(isInteractive, hasPanePlace() ? PI_PANE_CLOSED : PI_OFF_SCREEN, noticeState());
  };
  // A failure of the store during a work of the person: the full window and the chat show it, and Pi stays.
  const reportText = (text: string) => {
    band.notice = text;
    uiContext?.ui.notify(text, "error");
    redraw();
  };
  const report = (error: unknown) => reportText(storeNotice(messageOf(error)));
  const inUi = (work: Promise<unknown>) => {
    untilEnd(work).catch(report);
  };
  // After each change: a new visit to "+" starts the list again. While "+" is in view, a change of the tabs reads the list
  // again (`isListChanged`).
  const settle = (wasPicking: boolean, isListChanged: boolean) => {
    const isNewVisit = band.settle(wasPicking);
    if (band.hasWindow() && band.isPicking && (isNewVisit || isListChanged)) inUi(readChoices());
  };
  // The state of the store fails a call: the call changes nothing.
  const saved = (work: Promise<unknown>) => wait(work.catch((error) => fail(toolError(storeError(messageOf(error))))));

  pi.on("resources_discover", () => ({ skillPaths: [TASKS_SKILL, PANE_SKILL] }));

  // The documents of the project go in the document folder below the Pi agent folder, beside the band folders of the
  // project. The project is the directory of the session. The system prompt gives the folder.
  let documentFolder = "";
  const fail = (text: string): never => {
    throw new Error(text);
  };

  // The version that a show replaces, and whether its file can be read now.
  const versionOf = (replaces: string | undefined) => (replaces === undefined ? undefined : { path: replaces, isReadable: textOf(replaces) !== undefined });

  // The checks of an input run before Pi checks it against the schema: Pi turns "3" into 3 for a whole number, and the
  // tool contract refuses such an input with its own text, as in Claude Code. An error changes nothing.
  // The checks of `show` on the files and on the tabs of now, for the text `text` of the file.
  const checkShow = (input: Record<string, unknown>, text: string | undefined) => {
    const wrong = showFileError(input.path as string, text, input);
    if (wrong) fail(wrong);
    const version = versionOf(input.replaces as string | undefined);
    const wrongVersion = version ? replacesError(version, band.docs.tabs) : "";
    if (wrongVersion) fail(wrongVersion);
  };

  pi.registerTool({
    name: "sidecar_show",
    label: "Sidecar show",
    description: showToolText("the document folder that the system prompt gives", "pane", PI_TOOL_FACTS),
    parameters: SHOW_INPUT_SCHEMA as never,
    // The tools share the tabs: each call runs after the call before it, also in one message of the model.
    executionMode: "sequential",
    prepareArguments(args) {
      const input = (args ?? {}) as Record<string, unknown>;
      const wrong = showCallError(input, isOneLine, isDocument);
      if (wrong) fail(wrong);
      checkShow(input, textOf(input.path as string));
      return args as never;
    },
    async execute(_id, params) {
      const input = params as unknown as { path: string; title: string; replaces?: string; heading?: string; line?: number };
      const text = await wait(readFile(input.path, "utf8").catch(() => undefined));
      checkShow(input, text);
      const shownText = text as string;
      // The entry of the store first: a failed write changes no tab.
      const shown = Date.now();
      await saved(store.remember(input.path, input.title, shown));
      band.picker.upsert({ path: input.path, title: input.title, shown });
      const wasPicking = band.isPicking;
      const at = band.docs.show({ path: input.path, title: input.title }, shownText, placeIn(input), versionOf(input.replaces));
      band.showDocument();
      band.isPicking = false;
      // A show opens the pane beside the chat, as a show opens the docked pane in Claude Code. The full window stays.
      if (!band.isInWindow) openSplit();
      keepDocs();
      settle(wasPicking, true);
      const plan = isPlan(input.title) ? tasksNote(planTasks(shownText), "tasks") : "";
      return { content: [{ type: "text", text: showReply(input.title, at, note(), plan) }], details: {} };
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
    description: tabsToolText(PI_TOOL_FACTS),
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
          const display = displayNow();
          // With no room for a body, the person sees no part of the document.
          const screen = display && !display.isTooShort ? screenNote(docs.screen(), display.where) : null;
          // The last line of the reply says that the list is in view.
          const head = display ? documentNote(isInteractive, documentWindowNote({ ...display, isPicking: false }, display.where)) : note();
          return reply(tabListReply(docs.tabs, docs.shown, { head: band.isInWindow ? windowOpenReply(head) : openPaneReply(head), isPicking: display?.isPicking ?? false, screen }));
        }
        case "close":
          docs.close(input.path);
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
          return reply(moveReply(input.path, input.position, note()));
        case "view": {
          // The file can change between the check of the place and this read.
          const text = (await wait(readFile(input.path, "utf8").catch(() => undefined))) ?? docs.texts[input.path] ?? "";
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
            fail(toolError(viewErrorReply(wrong, input.path, note())));
          }
          const at = docs.view(input.path, place);
          keepDocs();
          settle(wasPicking, true);
          return reply(band.isInWindow ? windowTabReply(input.path, at, note()) : viewReply(input.path, at, note()));
        }
        case "open_pane": {
          // With no screen, no person sees the pane or the full window.
          if (!isInteractive) return reply(openPaneReply(note()));
          // The document that the line "New to read" names comes into view. It stays unread.
          const doc = band.documentToOpen();
          if (doc) band.bring(doc.path);
          bringWindow(ctx);
          keepDocs();
          return reply(band.isInWindow ? windowOpenReply(note()) : openPaneReply(note()));
        }
        default: {
          const where = split || (!band.isInWindow && hasPanePlace()) ? "pane" : "full window";
          dismiss();
          keepDocs();
          return reply(closedReply(documentNote(isInteractive, "", noticeState()), docs.tabs.length > 0, where));
        }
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
  // The documents of the list of the documents: the entries of the store. A closed document whose file is gone leaves
  // the list of the project, as in Claude Code. The checks run only for "+", at most `READS` at the same time. A newer read
  // replaces an older one that ends later.
  let reads = 0;
  const readChoices = async () => {
    const at = ++reads;
    const since = band.picker.beginRead();
    try {
      const entries = await wait(store.read());
      const closed = closedOf(entries, band.docs.tabs);
      const gone = (await wait(eachLimited(closed, READS, async (one) => ((await isGone(one.path)) ? one.path : "")))).filter((one) => one !== "");
      if (at !== reads) return;
      for (const path of gone) await wait(store.remove(path));
      band.picker.landed(entries.filter((one) => !gone.includes(one.path)), since);
      redraw();
      const held = heldEnter;
      heldEnter = undefined;
      if (held !== band.picker.visit || !band.hasWindow() || !band.isPicking) return;
      const entry = band.picker.chosen(band.docs.tabs, homesOf());
      if (entry) await openDocument(entry, true);
    } catch (error) {
      heldEnter = undefined;
      throw error;
    } finally {
      band.picker.endRead();
    }
  };

  // The file of a document is gone. The full window covers the notices of Pi: it shows the notice too.
  const noteGone = (title: string) => {
    band.notice = goneNotice(title);
    uiContext?.ui.notify(band.notice, "warning");
    redraw();
  };

  // The closes of the full window and of the pane by the person or by `close_pane`.
  let dismissals = 0;
  const dismiss = () => {
    dismissals++;
    closeWindow?.();
    closeSplit();
  };

  // A document with no tab comes into view as a new tab, with the title that the store has now. A document whose file is
  // gone opens nothing, also when a read changed the list since: its row leaves the list and the store, and a notice names
  // it. A different error of the file or of the store opens nothing and shows the error. A close of the document, or of the
  // full window or the pane, during the waits also opens nothing. A document that got a tab during the waits, by a show or as
  // an older version of a new tab, comes into view as that tab, and keeps its mark. It gives whether the document is in view.
  const openClosed = async (shown: Doc) => {
    const closes = () => dismissals + band.docs.closesOf(shown.path);
    const tabOf = () => tabPathOf(band.docs.tabs, shown.path);
    const before = { closes: closes(), tab: tabOf() };
    const isClosed = () => closes() !== before.closes;
    // Whether the document got a tab since the press: then that tab comes into view. A row of "+" can name an older version of
    // a tab that was open before the press: that version gets its own tab.
    const cameAsTab = () => {
      const path = tabOf();
      if (isClosed() || !band.docs.has(path) || (path === before.tab && path !== shown.path)) return false;
      band.bring(path);
      return true;
    };
    const entry = (await wait(store.get(shown.path))) ?? shown;
    const read = await wait(readFile(entry.path, "utf8").then((text) => ({ text }), (failure: unknown) => ({ failure })));
    if (cameAsTab()) return true;
    if ("failure" in read) {
      if (!isMissing(read.failure)) throw read.failure;
      await wait(store.remove(entry.path));
      if (cameAsTab()) return true;
      band.picker.entries = band.picker.entries.filter((one) => one.path !== entry.path);
      noteGone(entry.title);
      return false;
    }
    if (isClosed()) return false;
    // The entry of the store first: a failed write opens no tab.
    const now = Date.now();
    await wait(store.remember(entry.path, entry.title, now));
    if (cameAsTab()) return true;
    if (isClosed()) return false;
    band.picker.upsert({ path: entry.path, title: entry.title, shown: now });
    band.open({ path: entry.path, title: entry.title }, read.text);
    return true;
  };

  // The person opens a document: a request or the line "New to read" in the band, or a row of "+" (`isChosen`, with Enter or a
  // click). An open tab comes into view at once, with no read of the store. A row of "+" gives it its reading position. The
  // pane or the full window opens for the document.
  const openDocument = async (doc: Doc, isChosen: boolean) => {
    const isTab = band.docs.has(doc.path);
    if (isTab) band.bring(doc.path, isChosen);
    else if (!(await wait(openClosed(doc)))) return;
    bringWindow(uiContext as ExtensionContext);
    if (isTab) band.sight();
    keepDocs();
  };

  // The person opens a version of the document `path`, or its newest version again.
  const openVersion = async (path: string, version: string) => {
    let text: string;
    try {
      text = await wait(readFile(version, "utf8"));
    } catch (error) {
      if (!isMissing(error)) throw error;
      // The tab names only versions that open: the next `v` goes on to a file that is there.
      band.docs.dropVersion(path, version);
      keepDocs();
      return noteGone(basename(version));
    }
    band.docs.showVersion(path, version, text);
    keepDocs();
  };

  // The keys of the window: the full window or the pane. With the list of the documents in view, a character types in
  // the search field. Escape does `onEscape`.
  const windowKey = (data: string, rows: number, onEscape: () => void) => {
    if (isKeyRelease(data)) return;
    noteSeen();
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
        if (entry) inUi(openDocument(entry, true));
        else if (!band.picker.isLoaded) heldEnter = band.picker.visit;
      }
      else if (matchesKey(data, "backspace")) band.picker.erase();
      else if (typed !== undefined) band.picker.type(typed);
    } else if (matchesKey(data, "up") || matchesKey(data, "down")) band.windowScroll(matchesKey(data, "up") ? -1 : 1, false, homesOf(), rows);
    else if (typed === "x") band.closeInView();
    else if (typed === "v") band.versionBefore();
    keepDocs();
    settle(wasPicking, false);
  };

  // The component of the window for `rows` rows: its lines, its keys, and its mouse. In fullscreen mode, the wheel scrolls
  // the document or the list, a click on the tab row presses a tab or its close mark, and a click on a row of the list
  // opens its document. Pi sends the click after the release only to the component that took the press.
  const windowOf = (style: ReturnType<typeof styleOf>, rows: () => number, onEscape: () => void, requestRender: () => void) => {
    // The path of the row under the left button, on a line of the list that the last draw showed.
    const pathAt = (event: { button: string; y: number }) => (event.button === "left" ? band.pathAt(event.y, rows()) : undefined);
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
        if (event.type === "wheel" || event.type === "press") noteSeen();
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
          const entry = band.picker.entries.find((one) => one.path === path);
          if (!isSame || !entry) return undefined;
          inUi(openDocument(entry, true));
        } else if (!(event.type === "click" && band.click(event.x, event.y, "window"))) return undefined;
        band.notice = "";
        keepDocs();
        settle(wasPicking, false);
        return { handled: true, render: true };
      },
    };
  };

  // /sidecar and `open_pane` below 110 columns or in regular mode: the full window of /sidecar over the screen. It shows
  // the documents and "+", the list of the documents. Escape closes it.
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
    // The full window takes the place of a pane that the terminal has no room for.
    if (split) {
      closeSplit();
      keepDocs();
    }
    band.isInWindow = true;
    band.docs.unmeasure();
    // With no tab, "+" is in view: the first visit reads the list. A document in view reads nothing.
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
          return windowOf(styleOf(theme), () => windowTui.terminal.rows, dismiss, () => windowTui.requestRender());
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

  // Open the pane. A pane that was not on the screen starts a visit to "+" when "+" is in view: the visit reads the list of
  // the documents. A pane on the screen keeps its visit (its search text and its chosen row), except for a resume and
  // /tree (`isNewVisit`). A pane that waits for a wider terminal starts the visit at the frame that shows it.
  const showPane = (ctx?: ExtensionContext, isAnyWidth = false, isNewVisit?: boolean) => {
    const isVisit = isNewVisit ?? !isSplit();
    if (!openSplit(ctx, isAnyWidth)) return false;
    if (!isVisit) return true;
    if (isSplit()) settle(false, false);
    else isVisitWaiting = true;
    return true;
  };
  // The pane beside the chat would have no row for the document in view.
  const isPaneShort = () => band.docs.tabs.length > 0 && hasPanePlace() && !hasPaneRoom();
  // The document in view gets its place: an open full window, or the pane where it has a row for the document, else the full
  // window.
  const bringWindow = (ctx: ExtensionContext) => {
    if (band.isInWindow || isPaneShort() || !showPane(ctx)) openWindow(ctx);
  };
  const startWaitingVisit = () => {
    if (!isVisitWaiting || !isSplit()) return;
    isVisitWaiting = false;
    settle(false, false);
  };

  // A resume and /tree: the pane opens when the active branch kept it open, with "+" in view when the branch kept it so,
  // and closes when the branch kept it closed.
  const loadPane = (ctx: ExtensionContext) => {
    const docs = keptDocsOf(ctx);
    if (docs?.pane === true) {
      band.isPicking = docs.picking === true;
      showPane(undefined, true, true);
    } else closeSplit();
    kept = JSON.stringify(keptNow());
    redraw();
  };

  // A resume and /tree: the tabs of the active branch come back with the text of their files.
  const loadDocs = async (ctx: ExtensionContext) => {
    await wait(band.docs.restore(keptDocsOf(ctx)));
    tabCount = band.docs.tabs.length;
    loadPane(ctx);
  };
  pi.on("session_tree", (_event, ctx) => {
    band.renew();
    return untilEnd(loadDocs(ctx));
  });

  // A write or an edit of a file by the agent changes its document at once.
  const readAll = async () => {
    const wasPicking = band.isPicking;
    if (!(await wait(band.read()))) return;
    settle(wasPicking, false);
    keepDocs();
  };
  pi.on("tool_result", async (event) => {
    if (event.toolName === "write" || event.toolName === "edit") await untilEnd(readAll());
  });

  const startSession = async (ctx: ExtensionContext) => {
    const project = projectFolderOf(getAgentDir(), ctx.cwd);
    documentFolder = join(project, "documents");
    // The entries of the list of the documents are beside the documents, in their own folder.
    store = new Store(join(project, "store"));
    const sessionFile = ctx.sessionManager.getSessionFile();
    band = new Band(sessionFile ? bandFolderOf(getAgentDir(), ctx.cwd, ctx.sessionManager.getSessionId()) : "");
    band.isSplit = isSplit;
    band.hasRoom = hasRoom;
    // A request can still name a version before the document of a tab: the press opens the tab.
    band.onOpen = (doc) => inUi(openDocument({ ...doc, path: tabPathOf(band.docs.tabs, doc.path) }, false));
    band.onVersion = (path, version) => inUi(openVersion(path, version));
    band.onCompleted = (isCompletedShown) => {
      written = written.then(() => keepCompleted(getAgentDir(), isCompletedShown)).catch((error) => reportText(completedNotice(messageOf(error))));
    };
    uiContext = ctx;
    const kept = keptBands.get(band.folder);
    if (kept) band.restore(kept);
    band.isCompletedShown = await wait(readCompleted(getAgentDir()));
    await wait(loadDocs(ctx));
    isInteractive = ctx.mode === "tui";
    if (!isInteractive) return;
    ctx.ui.setWidget("sidecar", (widgetTui, theme) => {
      const screen = widgetTui as TuiMainScreen | TuiAltScreen;
      tui = screen;
      const bandStyle = styleOf(theme);
      style = bandStyle;
      // A dialog in the place of the prompt has the keyboard. The prompt editor has `getText`. The pane is no dialog.
      const isDialog = () => {
        const focus = screen.getFocusedComponent();
        return focus !== null && focus !== undefined && focus !== pane && !("getText" in focus);
      };
      const otherRows = (width: number) => (isDialog() ? otherRowsOf(screen, component, width) : 0);
      const component: Component = {
        render(width: number) {
          // Pi gives the mouse only in fullscreen mode.
          const hasMouse = screen.mode === "fullscreen";
          if (isCounting) return Array(band.countWithoutNotice(width, bandRowsOf(widgetTui.terminal.rows, isDialog(), otherRows(width), true), bandStyle, hasMouse)).fill("");
          // Pi draws the band in each frame. When the frame hides the pane (fewer than 110 columns, a change of the mode),
          // the pane gives the keys back, so the next key goes to the prompt and the chat takes PageUp and PageDown.
          notePromptSlot();
          if (!isSplit()) giveBackKeys();
          startWaitingVisit();
          const lines = band.lines(width, bandRowsOf(widgetTui.terminal.rows, isDialog(), otherRows(width), band.isSplit()), bandStyle, hasMouse);
          const { drawn } = band;
          // Pi puts the lines on the screen in the same step after this draw.
          queueMicrotask(() => {
            clearTimeout(frameTimer);
            const wait = band.life.isEnded ? undefined : band.nextFrame(drawn, () => screenOf(screen));
            frameTimer = wait === undefined ? undefined : setTimeout(redraw, wait);
          });
          return lines;
        },
        invalidate() {},
        // The wheel over the band scrolls the band, and the transcript stays. A click on a row opens its plan, on
        // "Show completed" shows or hides the finished rows, and on the line "New to read" opens the document. The wheel
        // and a press also read the document in the pane. Pi sends these only in fullscreen mode. Pi sends the click after
        // the release only to the component that took the press.
        handleMouse(event) {
          if (event.type === "wheel" || event.type === "press") noteSeen();
          if (event.type === "wheel" && band.scroll(event.wheelDelta ?? 0)) return { handled: true, render: true };
          if (event.type === "press" && band.down(event.x, event.y, "band")) return { handled: true, render: false };
          if (event.type === "click" && band.click(event.x, event.y, "band")) return { handled: true, render: true };
          return undefined;
        },
      };
      return component;
    });
    // A resume opens the pane again when the session kept it open.
    loadPane(ctx);
    // The first read follows the kept tabs: a plan that it finishes goes to an entry of the session.
    if (await wait(band.read())) keepDocs();
    let isReading = false;
    const tick = async () => {
      if (isReading) return;
      isReading = true;
      try {
        await wait(readAll());
      } finally {
        isReading = false;
      }
    };
    timer = setInterval(() => untilEnd(tick()), READ_MS);
    // shift+PageUp and shift+PageDown scroll the pane while it shows the documents, else the band, also while a question
    // dialog has the keyboard. alt+[ and alt+] select the tab before or after the one in view while the pane shows the
    // documents. Other keys go on. A terminal with the Kitty keyboard protocol also reports the release of a key: the
    // release does nothing, and a repeat moves again. Text that the person types in the prompt goes on, and reads the
    // document on the screen.
    stopInput = ctx.ui.onTerminalInput((data) => {
      // The full window takes each key while it is open.
      if (isKeyRelease(data) || band.isInWindow) return undefined;
      const page = matchesKey(data, "shift+pageUp") ? -1 : matchesKey(data, "shift+pageDown") ? 1 : 0;
      const step = matchesKey(data, "alt+[") ? -1 : matchesKey(data, "alt+]") ? 1 : 0;
      if (page === 0 && step === 0) {
        const focus = tui?.getFocusedComponent();
        if (focus && "getText" in focus && isTyped(data)) noteSeen();
        return undefined;
      }
      if (band.isSplit()) {
        noteSeen();
        const wasPicking = band.isPicking;
        if (page !== 0) band.windowScroll(page, true, homesOf(), paneRows());
        else band.windowStep(step);
        keepDocs();
        settle(wasPicking, false);
        return { consume: true };
      }
      return page !== 0 && band.page(page) ? { consume: true } : undefined;
    });
  };
  pi.on("session_start", (_event, ctx) => untilEnd(startSession(ctx)));

  pi.on("session_shutdown", () => {
    band.life.isEnded = true;
    // /reload and a change of the session: the screen gets the tree of Pi back.
    closeSplit();
    if (band.folder !== "") keptBands.set(band.folder, band.keep());
    clearInterval(timer);
    clearTimeout(frameTimer);
    stopInput?.();
    stopInput = undefined;
    // The next session starts with the last choice.
    return written;
  });

  // The document folder and the band folder go to the agent in a section of the system prompt. The skills `pane` and
  // `tasks` give the rules.
  pi.on("before_agent_start", (event) => {
    const documents = `The document folder of this project: ${documentFolder}. Put a new document for the tool \`sidecar_show\` in it.`;
    const lists = `The band folder of this session: ${band.folder}. Each Markdown file in it is a task list that the band above the prompt shows. The skill \`tasks\` gives the form of a list.`;
    event.systemPromptOptions.sections.sidecar = band.folder === "" ? documents : `${documents} ${lists}`;
  });

  // /sidecar opens the pane beside the chat in fullscreen mode from 110 columns, and closes it again. Else it opens the full
  // window. When the band has the line "New to read", the document of that line comes into view, and is read.
  pi.registerCommand("sidecar", {
    description: SIDECAR_COMMAND,
    handler: async (_args, ctx) => {
      const doc = band.documentToOpen();
      if (band.isSplit() && !doc && !isPaneShort()) dismiss();
      else {
        if (doc) band.bring(doc.path);
        bringWindow(ctx);
        band.sight();
      }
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

import type { EngineInterface } from 'claude-code'
import { isOneLine, lastTopOf, placeTargetOf, renamedIn, screenOf } from './helpers'
import type { Place } from './helpers'
import { tabTitleOf } from './list'
import {
  CLAUDE_TOOL_FACTS, closedReply, closeReply, documentNote, moveReply, openPaneReply, paneNoteOf, placeError, placeIn, placeWords, renameReply, screenNote,
  SHOW_INPUT_SCHEMA, showToolText, tabListReply, TABS_SCHEMA, TABS_SEARCH_HINT, tabsError, tabsToolText, viewErrorReply, viewGoneReply, viewReply,
} from './replies'
import type { Input, NoticeState } from './replies'
import { changeTarget, drawn, keys, PANE, partRows, readDocs, readShown, readTexts, screen, tops, updateChoices, updateDocs } from './state'
import { changeList } from './store'
import { close, dismiss, isPaneShown, isSelectorInView, moveTab, openByTool, paneEntryOf, seatOf, select, unread, unreadDocument } from './actions'
import { placeNow } from './focus'

// The tools of the sidecar part: the glue between Claude Code and the tool contract of `replies.ts`, and the actions of
// the tool `tabs`.

// Each open of a pane sets its seat anew, so an open that Claude asks for takes a full window away. The pane that is on
// the screen needs no open.
export async function isOnScreen($: EngineInterface) {
  return (await paneEntryOf($))?.isPlaced === true
}

// The state of the band for a reply: `NoticeState` with no title.
export type BandState = Omit<NoticeState, 'title'>

// The note of each reply that speaks about a document: where the person finds it. `band` gives the state of the band.
export async function noteNow($: EngineInterface, band: () => Promise<BandState>) {
  const doc = await unreadDocument($)
  return documentNote(screen.isInteractive, paneNoteOf(await seatOf($)), { ...(await band()), title: doc ? tabTitleOf(doc.title) : '' })
}

// The keys of the call that Claude Code puts beside the input of the tool.
export const RESERVED = ['tool', 'tool_use_id', 'agentId', 'requestMeta']

// Keep the target of the place of a call for the tab `path` with the text `text`, and give the words of the reply for the
// place. With no place, the kept target ends, also the target of a different tab, and the reply has no words for it.
export function keepTarget(path: string, text: string, place: Place | undefined) {
  if (!place) {
    changeTarget({ kind: 'end' })
    return ''
  }
  // The check of the place gives '' only for a place that the text has.
  const { event, section } = placeTargetOf(path, text, place)
  changeTarget(event)
  return placeWords(section)
}

// One action of the tool. Each action uses the code of the person's action, and takes no keyboard.

async function closeByTool($: EngineInterface, { path }: Input) {
  await close($, path)
  return closeReply(path)
}

async function renameByTool($: EngineInterface, { path, title }: Input) {
  await updateDocs($, list => renamedIn(list, path, title))
  await changeList($, all => renamedIn(all, path, title))
  await updateChoices($, all => renamedIn(all, path, title))
  return renameReply(path, title)
}

async function moveByTool($: EngineInterface, { path, position }: Input, band: () => Promise<BandState>) {
  await moveTab($, path, position - 1)
  return moveReply(path, position, await noteNow($, band))
}

async function viewByTool($: EngineInterface, input: Input, band: () => Promise<BandState>) {
  const { path } = input
  // A view with no place ends the kept target before the read of the file: a draw during the read keeps no old target.
  if (!placeIn(input)) changeTarget({ kind: 'end' })
  await unread($, path)
  if (!(await select($, path))) return viewGoneReply(path)
  // As for `show`: with the keys in the tab row, the mark goes to the shown tab.
  if ((await placeNow($)) === 'tabs') keys.mark = path
  // The file can change between the check of the place and this read. The tab is in view and in the row.
  const text = (await readTexts($))[path] as string
  const wrong = placeIn(input) ? placeError(text, input) : ''
  if (wrong) {
    changeTarget({ kind: 'end' })
    return { deny: viewErrorReply(wrong, path, await noteNow($, band)) }
  }
  return viewReply(path, keepTarget(path, text, placeIn(input)), await noteNow($, band))
}

// `open_pane`: an open of a pane that Claude Code holds neither places it nor brings it to the front: only the person
// does. So only a closed pane gets an open.
async function openPaneByTool($: EngineInterface, band: () => Promise<BandState>) {
  if (!(await paneEntryOf($))) await openByTool($, await band())
  return openPaneReply(await noteNow($, band))
}

async function closePaneByTool($: EngineInterface, band: () => Promise<BandState>) {
  await dismiss($)
  await $.ui.close({ id: PANE })
  const doc = await unreadDocument($)
  const note = documentNote(screen.isInteractive, '', { ...(await band()), title: doc ? tabTitleOf(doc.title) : '' })
  return closedReply(note, (await readDocs($)).length > 0, 'pane')
}

// The work of each action. Claude Code loads a hooks module only when each call that passes `$` names its function,
// so the table holds no function.
// `band` gives the state of the band at the time of the reply.
export async function runAction($: EngineInterface, input: Input, band: () => Promise<BandState>): Promise<string | { deny: string }> {
  switch (input.action) {
    case 'list': return listOf($, band)
    case 'close': return closeByTool($, input)
    case 'rename': return renameByTool($, input)
    case 'move': return moveByTool($, input, band)
    case 'view': return viewByTool($, input, band)
    case 'open_pane': return openPaneByTool($, band)
    default: return closePaneByTool($, band)
  }
}

// The input comes from a model: say what is wrong and what to send. An error changes nothing.
// The place is checked on the file as it is now. A file that cannot be read shows the text that the tab has.
export async function wrongInput($: EngineInterface, input: Record<string, unknown>) {
  return tabsError(input, () => readDocs($), isOneLine, async path => {
    const text = (await $.fs.read(path).catch(() => undefined)) ?? ((await readTexts($))[path] as string)
    return placeError(text, input)
  })
}

// The reply of the action `list`. A pane that is not on the screen shows no tab and no selector.
async function listOf($: EngineInterface, band: () => Promise<BandState>) {
  const list = await readDocs($)
  const path = await readShown($)
  const isPicking = await isSelectorInView($, list)
  const isShown = await isPaneShown($)
  return tabListReply(list, path, {
    head: openPaneReply(await noteNow($, band)),
    isPicking: isShown && isPicking,
    screen: isShown ? screenNote(screenNow(path)) : null,
  })
}

// The headings of the tab in view whose first row is on the screen, and whether the view cuts a section at the top or
// at the bottom. The pane knows them only when it is on the screen and measured each part of the document.
function screenNow(path: string) {
  if (drawn.view !== path) return undefined
  const top = Math.min(tops.get(path) ?? 0, lastTopOf(drawn.contentRows, drawn.rows))
  return screenOf(drawn.parts.map(one => ({ gap: one.gap, rows: partRows.get(one.key), ...(one.heading === undefined ? {} : { heading: one.heading }) })), top, drawn.rows)
}

// The tools of the mod: `show`, whose description gives the document folder of the project, and `tabs`.
export async function registerTools($: EngineInterface, folder: string) {
  await $.tool.register({ name: 'show', description: showToolText(folder, 'sidecar:pane', CLAUDE_TOOL_FACTS), inputSchema: SHOW_INPUT_SCHEMA, isDeferred: false })
  // The tool is not read-only and not destructive: no action deletes a file.
  await $.tool.register({ name: 'tabs', description: tabsToolText(CLAUDE_TOOL_FACTS), searchHint: TABS_SEARCH_HINT, inputSchema: TABS_SCHEMA, isDeferred: true })
}

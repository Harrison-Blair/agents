import type { EngineInterface } from 'claude-code'
import { isOneLine, lastTopOf, renamedIn, screenOf, sectionsOf, targetOf } from './helpers'
import {
  bandNote, CLOSE_PANE_REPLY, closeReply, moveReply, openPaneReply, paneNoteOf, placeErrorOf, placeIn, placeWords, renameReply,
  screenNote, SHOW_SCHEMA, showDescription, TABS_DESCRIPTION, TABS_SCHEMA, TABS_SEARCH_HINT, tabsError, viewChangedError, viewGoneReply,
  viewReply, listReply,
} from './replies'
import type { BandState, Input } from './replies'
import { changeTarget, drawn, keys, PANE, partRows, readDocs, readPicking, readShown, readTexts, tops, updateDocs } from './state'
import { changeList } from './store'
import { close, isInBand, moveTab, openPane, putInView, select } from './actions'
import { placeNow } from './focus'
import { codeLinesOf } from './list'

// The tools of the sidecar part: the glue between Claude Code and the tool contract of `replies.ts`, and the actions of
// the tool `tabs`.

export { bandNote, placeIn }
export type { BandState, Input }

// Each open of a pane sets its seat anew, so an open that Claude asks for takes a full window away. The pane that is on
// the screen needs no open.
export async function isOnScreen($: EngineInterface) {
  return (await $.ui.panes()).some(one => one.id === PANE && one.isPlaced)
}

// The state of the pane as the person sees it, from the entry of `$.ui.panes()`.
export async function paneNote($: EngineInterface) {
  return paneNoteOf((await $.ui.panes()).find(one => one.id === PANE))
}

// The reply note of a tool action: the note of the band while the documents show in the band, else the note of the pane.
async function placeNote($: EngineInterface, band: BandState) {
  return (await isInBand($)) ? bandNote(band) : paneNote($)
}

// The keys of the call that Claude Code puts beside the input of the tool.
export const RESERVED = ['tool', 'tool_use_id', 'agentId', 'requestMeta']

function sectionsOfText(text: string) {
  const lines = text.split(/\r?\n/)
  return { lines, sections: sectionsOf(lines, codeLinesOf(lines)) }
}

// The reason that the place of a call is wrong for the document `text`, or '' when the document has the place.
export function placeError(text: string, input: { heading?: unknown; line?: unknown }) {
  return placeErrorOf(input, () => {
    const { lines, sections } = sectionsOfText(text)
    return { lineCount: lines.length, headings: sections.map(one => one.heading) }
  })
}

// Keep the target of the place of a call for the tab `path` with the text `text`, and give the words of the reply for the
// place. With no place, the kept target ends, also the target of a different tab, and the reply has no words for it.
// Each call with a place is a new request, also for the same target: `call` counts them.
export function keepTarget(path: string, text: string, place: { heading: string } | { line: number } | undefined) {
  if (!place) {
    changeTarget({ kind: 'end' })
    return ''
  }
  const { sections } = sectionsOfText(text)
  // The check of the place gives '' only for a place that the text has.
  const one = sections[targetOf(sections, place)] as { start: number; heading?: string }
  changeTarget({ kind: 'place', path, line: one.start, text })
  return placeWords(one)
}

// One action of the tool. Each action uses the code of the person's action, and takes no keyboard.

// `close`: a press closes a tab of the row. The tool can close the tab in view also while the row shows other tabs.
async function closeByTool($: EngineInterface, { path }: Input) {
  const wasInView = !(await readPicking($)) && (await readShown($)) === path
  await close($, path)
  if (wasInView) putInView($, await readShown($))
  return closeReply(path)
}

async function renameByTool($: EngineInterface, { path, title }: Input) {
  await updateDocs($, list => renamedIn(list, path, title))
  await changeList($, all => renamedIn(all, path, title))
  return renameReply(path, title)
}

// `move`: a drag moves a tab of the row. The tool moves each open tab. A close by the person during the call removes the tab.
async function moveByTool($: EngineInterface, { path, position }: Input, band: () => Promise<BandState>) {
  await moveTab($, path, position - 1, at => at >= 0)
  if (!(await readPicking($))) putInView($, await readShown($))
  return moveReply(path, position, await placeNote($, await band()))
}

async function viewByTool($: EngineInterface, input: Input, band: () => Promise<BandState>) {
  const { path } = input
  // A view with no place ends the kept target before the read of the file: a draw during the read keeps the request for
  // the top of the band.
  if (!placeIn(input)) changeTarget({ kind: 'end' })
  if (!(await select($, path))) return viewGoneReply(path)
  putInView($, path)
  // As for `show`: with the keys in the tab row, the mark goes to the shown tab.
  if ((await placeNow($)) === 'tabs') keys.mark = path
  // The file can change between the check of the place and this read. The tab is in view and in the row.
  const text = (await readTexts($))[path] as string
  const wrong = placeIn(input) ? placeError(text, input) : ''
  if (wrong) {
    changeTarget({ kind: 'end' })
    return { deny: viewChangedError(wrong, path) }
  }
  const at = keepTarget(path, text, placeIn(input))
  if (await isInBand($)) return viewReply(path, at, await band(), '')
  return viewReply(path, at, undefined, await paneNote($))
}

// `open_pane`: an open of a pane that Claude Code holds neither places it nor brings it to the front: only the person
// does. So only a closed pane gets an open.
async function openPaneByTool($: EngineInterface) {
  if (!(await $.ui.panes()).some(one => one.id === PANE)) await openPane($, false)
  return openPaneReply(await paneNote($))
}

async function closePaneByTool($: EngineInterface) {
  await $.ui.close({ id: PANE })
  return CLOSE_PANE_REPLY
}

// The work of each action. Claude Code loads a hooks module only when each call that passes `$` names its function,
// so the table holds no function.
// `band` gives the state of the band at the time of the reply.
export async function runAction($: EngineInterface, input: Input, band: () => Promise<BandState>): Promise<string | { deny: string }> {
  switch (input.action) {
    case 'list': return listOf($, await band())
    case 'close': return closeByTool($, input)
    case 'rename': return renameByTool($, input)
    case 'move': return moveByTool($, input, band)
    case 'view': return viewByTool($, input, band)
    case 'open_pane': return openPaneByTool($)
    default: return closePaneByTool($)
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

// The reply of the action `list`. While the documents show in the band, the band has no selector, and the band does not
// say which part of the document is on the screen.
async function listOf($: EngineInterface, band: BandState) {
  const list = await readDocs($)
  const path = await readShown($)
  if (list.length > 0 && (await isInBand($))) return listReply(list, path, { where: 'band', band })
  if (list.length === 0 && !band.isInteractive) return listReply(list, path, { where: 'none', band })
  const isPicking = await readPicking($)
  const note = await paneNote($)
  return listReply(list, path, { where: 'pane', paneNote: note, isPicking, screen: screenNote(screenNow(path, note === '')) })
}

// The headings of the tab in view whose first row is on the screen, and whether the view cuts a section at the top or
// at the bottom. The pane knows them only when it is on the screen and measured each part of the document.
function screenNow(path: string, isOnScreen: boolean) {
  if (!isOnScreen || drawn.view !== path) return undefined
  const top = Math.min(tops.get(path) ?? 0, lastTopOf(drawn.contentRows, drawn.rows))
  return screenOf(drawn.parts.map(one => ({ gap: one.gap, rows: partRows.get(one.key), ...(one.heading === undefined ? {} : { heading: one.heading }) })), top, drawn.rows)
}

// The tools of the mod: `show`, whose description gives the document folder of the project, and `tabs`.
export async function registerTools($: EngineInterface, folder: string) {
  await $.tool.register({ name: 'show', description: showDescription(folder, 'sidecar:pane'), inputSchema: SHOW_SCHEMA, isDeferred: false })
  // The tool is not read-only and not destructive: no action deletes a file.
  await $.tool.register({ name: 'tabs', description: TABS_DESCRIPTION, searchHint: TABS_SEARCH_HINT, inputSchema: TABS_SCHEMA, isDeferred: true })
}

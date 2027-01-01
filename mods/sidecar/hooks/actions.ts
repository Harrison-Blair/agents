import type { EngineInterface } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import {
  closedIn, documentRowsOf, fileOf, finishedIn, hasDockRoom, isReadTab, isTargetOf, movedIn, openedIn, restoredIn, seenIn, stayingIn, tabPathOf,
  targetTopOf, unreadIn, versionIn, withoutVersion,
} from './helpers'
import { newToRead } from './list'
import { goneNotice, restoreNotice, storeNotice } from './replies'
import type { NoticeState } from './replies'
import {
  band, changeTarget, drawn, PANE, partRows, readChoices, readDismissed, readDocs, readOpen, readPicking, readShown, readTexts, screen, search, SELECTOR, target,
  TITLE, tops, updateChoices, updateDismissed, updateDocs, updateOpen, updatePicking, updateShown, updateTexts,
} from './state'
import type { Opening } from './state'
import { changeList, isMissing, listChoices, remember, titleOf } from './store'

// The tab actions of the sidecar part: show, close, move, and open tabs, the read state, the selector, and the pane.

// The notices of an open of the full window that Claude Code does not permit: the prompt holds a draft, or the prompt lost
// the keys during the open.
const DRAFT_NOTICE = 'Clear the prompt first'
const NOT_OPENED_NOTICE = 'Press again to open it'
// The time that Claude Code needs to give the keys back to the prompt after the buttons of the band went. In a live
// probe of Claude Code 2.1.358, 30 ms was too short.
const BARE_MS = 100
// The time after an open by the person until the pane has its seat. Claude Code draws a full window above the prompt first,
// and in the full window up to 50 ms later.
const SEAT_MS = 200

// Open the pane in the dock. The docked pane has the background of the chat: the line of the dock is the only separator.
// With `focus`, the open asks for the keyboard.
export function openDocked($: EngineInterface, focus?: true) {
  drawn.isAsked = false
  drawn.isForDock = true
  return $.ui.open({ id: PANE, title: TITLE, backgroundColor: 'transparent', ...(focus ? { focus } : {}) })
}

// Change the tabs. A change that gives the same list writes nothing.
async function changeTabs($: EngineInterface, change: (list: Tab[]) => Tab[]) {
  const list = await readDocs($)
  if (change(list) !== list) await updateDocs($, change)
}

// The finished tabs that the person read leave the row, except the tab in view. Call it after each change of the tab in view.
async function dropFinished($: EngineInterface) {
  const shown = await readShown($)
  await changeTabs($, list => stayingIn(list, shown))
}

// Read the file `file` again when a tab shows it. A file that cannot be read keeps the text on the screen. The same text
// draws nothing again.
async function rereadFile($: EngineInterface, file: string) {
  if (!(await readDocs($)).some(one => fileOf(one) === file)) return
  const before = (await readTexts($))[file]
  const text = await $.fs.read(file).catch(() => undefined)
  const now = (await readTexts($))[file]
  // A text that came during the read is newer.
  if (text === undefined || text === now || now !== before) return
  await keepText($, file, text)
}

// Keep the text of the file `path`. A change of the text ends the kept target of its tab. The end is here and not in a
// draw: a draw that started before the change has the old text, and it must not end a target of the new text.
async function keepText($: EngineInterface, path: string, text: string) {
  changeTarget({ kind: 'text', path, text })
  await updateTexts($, all => ({ ...all, [path]: text }))
}

// Each open of the selector reads the list again and starts at its top, with no search text.
export async function pick($: EngineInterface) {
  changeTarget({ kind: 'end' })
  search.text = ''
  search.shown = ''
  await listChoices($)
  tops.delete(SELECTOR)
  await updatePicking($, () => true)
}

// The agent shows or views the document `path`.
function countShow(path: string) {
  drawn.shows[path] = (drawn.shows[path] ?? 0) + 1
}

// A show by the agent: `change` puts the document in the list of tabs.
export async function openTab($: EngineInterface, path: string, title: string, text: string, change: (list: Tab[]) => Tab[]) {
  countShow(path)
  await putTab($, path, title, text, change)
}

// The end of each open of a tab: the text, the list of tabs (`change` puts the tab in it), the tab in view, the
// selector out of view, and the list of the project. The list has the tab before the tab is in view: a draw between the
// two writes then finds the document of the tab in view, and keeps the tab row and its stops.
async function putTab($: EngineInterface, path: string, title: string, text: string, change: (list: Tab[]) => Tab[]) {
  await keepText($, path, text)
  await updateDocs($, change)
  await updateShown($, () => path)
  await updatePicking($, () => false)
  await dropFinished($)
  await remember($, path, title)
  $.ui.invalidate('ui.render')
}

// An open by the person starts at its command or its press, before its first wait: a close can end it from there on.
function startOpen(path: string): Opening {
  return (drawn.opening = { path, isEarlier: false, shows: { ...drawn.shows }, isSeating: false })
}

// The path of the tab that the open `own` brings into view. A new version that comes during the open wins, except over a version
// that the person chose as an earlier one.
function pathOfOpen(list: Tab[], own: Opening) {
  return own.isEarlier ? own.path : tabPathOf(list, own.path)
}

// End the open `own`. A newer open goes on.
function stopOpen(own: Opening) {
  if (drawn.opening === own) drawn.opening = undefined
}

// Run the open `own`: its steps run one after the other, and each of its waits is in a step. When the open ended, no other step
// runs. It gives whether each step ran.
async function runOpen(own: Opening, steps: (() => Promise<unknown>)[]) {
  for (const step of steps) {
    if (drawn.opening !== own) return false
    await step()
  }
  return drawn.opening === own
}

// The steps that bring the document of the open `own` into view for the person. An open tab keeps its place in the row and its
// place in the text. A document with no tab opens as a tab at the right end when the open gives a `title`, for a document that
// the list of the project does not have. A document that does not come into view ends the open.
function viewSteps($: EngineInterface, own: Opening, title?: string) {
  let read: { title: string; text: string } | undefined
  return [
    async () => {
      const list = await readDocs($)
      const path = pathOfOpen(list, own)
      if (list.some(one => one.path === path)) await readTab($, path)
      else if (title !== undefined) read = await readClosed($, path, title)
    },
    async () => {
      // A show during the read can give the document a tab, also as a version before a new document.
      if (await showTab($, pathOfOpen(await readDocs($), own))) return
      if (!read) return stopOpen(own)
      const doc = { path: own.path, title: read.title }
      tops.delete(doc.path)
      await putTab($, doc.path, doc.title, read.text, list => openedIn(list, doc))
    },
  ]
}

// The title and the text of a document of the project with no tab. A document whose file is not there leaves the selector and the
// store, and a notice names it. For each other error of the read, the row stays, and a notice gives the error.
async function readClosed($: EngineInterface, path: string, titleOfPress: string) {
  const title = (await titleOf($, path)) ?? titleOfPress
  const read = await $.fs.read(path).then(text => ({ text }), (failure: unknown) => ({ failure }))
  if ('text' in read) return { title, text: read.text }
  if (isMissing(read.failure)) {
    await changeList($, all => all.filter(each => each.path !== path))
    await updateChoices($, all => all.filter(each => each.path !== path))
    $.ui.toast(goneNotice(title), { place: 'bar', key: 'gone', timeoutMs: 10000 })
  } else {
    const reason = read.failure instanceof Error ? read.failure.message : String(read.failure)
    $.ui.toast(storeNotice(reason), { place: 'bar', key: 'read', timeoutMs: 10000 })
  }
  return undefined
}

// The person opens a document in the pane that is open. It gives whether the document came into view.
async function openInPane($: EngineInterface, own: Opening, title?: string) {
  if (!(await runOpen(own, viewSteps($, own, title)))) return false
  stopOpen(own)
  await readOpened($, own)
  return true
}

// A press on a row of the selector opens its document.
export async function choose($: EngineInterface, path: string) {
  const own = startOpen(path)
  own.isEarlier = tabPathOf(await readDocs($), path) !== path
  const one = (await readChoices($)).find(each => each.path === path)
  // Each row of the selector is an entry of `choices`.
  if (!one) throw new Error(`sidecar: the selector has no row for ${path}`)
  return openInPane($, own, one.title)
}

// The rows of the selector that the search text keeps, each with the texts that it shows: the title, the path, and the date.
// The open tabs come first.
export async function shownRows($: EngineInterface) {
  const homes = { unix: await $.env.get('HOME'), windows: await $.env.get('USERPROFILE') }
  return documentRowsOf(await readChoices($), await readDocs($), homes, search.text)
}

// The end of an open by the person: its document is read when it is in view and the pane is on the screen. A document that the
// agent showed again after the start of the open stays unread.
async function readOpened($: EngineInterface, own: Opening) {
  const path = pathOfOpen(await readDocs($), own)
  if ((await readShown($)) !== path || !(await isPaneShown($))) return
  await changeTabs($, list => seenIn(list, path, drawn.shows[path] === own.shows[path]))
}

// The person scrolls, presses, drags, uses a key of the pane or types in the prompt: the document in view is read, when at
// least one row of its present text is on the screen. The last draw of the pane says what is in view.
export async function see($: EngineInterface) {
  const shown = await readShown($)
  const tab = (await readDocs($)).find(one => one.path === shown)
  if (tab?.unread === undefined) return
  const isDrawn = drawn.view === shown && drawn.text === (await readTexts($))[fileOf(tab)] && drawn.rows > 0
  const isOnScreen = isDrawn && (await isPaneShown($))
  await changeTabs($, list => seenIn(list, shown, isOnScreen))
}

// The agent shows the tab `path` again: it is unread, and it shows the document and not a version before it.
export async function unread($: EngineInterface, path: string) {
  countShow(path)
  await changeTabs($, list => unreadIn(list, path))
}

// A read of the task lists: the tabs of the done plans get the mark, and each other tab keeps its mark.
export async function finishTabs($: EngineInterface, plans: { finished: string[]; open: string[] }) {
  await changeTabs($, list => finishedIn(list, plans))
  await dropFinished($)
}

// While the pane is on the screen and a tab is in view, the mod reads the file of the tab in view each second, so that a
// change by a different program shows.
export async function readInView($: EngineInterface) {
  if (!(await isPaneShown($)) || (await isSelectorInView($))) return
  const shown = await readShown($)
  const tab = (await readDocs($)).find(one => one.path === shown)
  if (tab) await rereadFile($, fileOf(tab))
}

// The entry of the pane in `$.ui.panes()`, or undefined while the pane is closed.
export async function paneEntryOf($: EngineInterface) {
  return (await $.ui.panes()).find(one => one.id === PANE)
}

// The seat of the pane for the replies and the read state. The seat above the prompt that the mod takes away (`reseat`,
// `closeUnasked`) shows no document: it counts as no room.
export async function seatOf($: EngineInterface) {
  const entry = await paneEntryOf($)
  return entry && { isPlaced: entry.isPlaced && !drawn.isInline && !drawn.isUnasked, isShown: entry.isShown }
}

// Whether the pane is on the screen: Claude Code placed it, and it is not behind the pane of another mod.
export async function isPaneShown($: EngineInterface) {
  const seat = await seatOf($)
  return seat?.isPlaced === true && seat.isShown
}

// The document that the line "New to read" of the band names, or undefined with no line.
export async function unreadDocument($: EngineInterface) {
  return newToRead(await readDocs($), await readShown($), await isPaneShown($))
}

// The pane can go behind the pane of another mod, or come to the front, with no draw of the band. Each second, the mod
// draws again when the line "New to read" has to come or to go.
export async function followSeat($: EngineInterface) {
  const hasNotice = (await unreadDocument($)) !== undefined
  if (hasNotice === band.hasNotice) return
  band.hasNotice = hasNotice
  $.ui.invalidate('ui.render')
}

// Keep whether a close of the pane beside the chat keeps the pane closed. A show, /sidecar, `open_pane` and a press in the
// band end it. `update` writes also a value that does not change.
export async function keepDismissed($: EngineInterface, isDismissed: boolean) {
  if ((await readDismissed($)) !== isDismissed) await updateDismissed($, () => isDismissed)
}

// The person or `close_pane` closes the pane: call this before the close. Only a pane that is in the dock counts.
export async function dismiss($: EngineInterface) {
  const isDocked = (await paneEntryOf($))?.isPlaced === true && drawn.isForDock && !drawn.isInline && screen.isFullscreen !== false
  if (isDocked) await keepDismissed($, true)
}

// Claude Code moves a docked pane above the prompt when the terminal gets too narrow for the dock, and it can put there a
// full window that the person asked for while the prompt does not have the keys. The mod closes the pane and opens it
// again with no ask: Claude Code then keeps it off the screen until the terminal has room for the dock. A close by the mod
// keeps the pane on the list of the panes that the person asked for.
export async function reseat($: EngineInterface) {
  if (!drawn.isInline || drawn.opening?.isSeating) return
  await $.ui.close({ id: PANE })
  drawn.isInline = false
  await openDocked($)
  await updateOpen($, () => true)
  $.ui.invalidate('ui.render')
}

// Close a pane that Claude Code seated above the prompt of the main screen with no ask.
export async function closeUnasked($: EngineInterface) {
  if (!drawn.isUnasked) return
  drawn.isUnasked = false
  await $.ui.close({ id: PANE })
  $.ui.invalidate('ui.render')
}

// Whether the selector is in view: the person picks a document, or no tab is open. A caller that read the list gives it.
export async function isSelectorInView($: EngineInterface, list?: Tab[]) {
  return (await readPicking($)) || (list ?? (await readDocs($))).length === 0
}

// Show the tab `path`, with the text of its file as it is now. A different tab ends the kept target, also a return to
// the tab of the target from a different tab. The tab in view keeps its target.
// A close of the tab during the read of its file leaves the tab in view as it is, and the result is false.
export async function select($: EngineInterface, path: string) {
  await readTab($, path)
  return showTab($, path)
}

// The first part of `select`: the kept target, and the read of the file.
async function readTab($: EngineInterface, path: string) {
  // The tab is compared with the target before the read of the tab in view, which is read only for the tab of the target.
  const wasTarget = path === target.path
  changeTarget({ kind: 'select', path, wasTarget, shown: wasTarget ? await readShown($) : '' })
  const tab = (await readDocs($)).find(one => one.path === path)
  if (tab) await rereadFile($, fileOf(tab))
}

// The second part of `select`: the tab comes into view, when it is still open.
async function showTab($: EngineInterface, path: string) {
  if (!(await readDocs($)).some(one => one.path === path)) return false
  await updateShown($, () => path)
  await updatePicking($, () => false)
  await dropFinished($)
  return true
}

// The person opens the tab `path`. A tab that closed before the press opens nothing.
export async function selectTab($: EngineInterface, path: string) {
  await openInPane($, startOpen(path))
}

// The person opens the version `version` of the document `path`, or the document again when `version` is its own path. The
// view starts at the top. A file that cannot be read opens nothing, and a notice gives the error. A version whose file is not there
// also leaves the versions of the tab.
export async function openVersion($: EngineInterface, path: string, version: string) {
  await see($)
  const text = await $.fs.read(version).catch(async (failure: Error) => {
    if (isMissing(failure)) await changeTabs($, list => withoutVersion(list, path, version))
    $.ui.toast(storeNotice(failure.message), { place: 'bar', key: 'read', timeoutMs: 10000 })
  })
  if (text === undefined) return
  changeTarget({ kind: 'end' })
  await keepText($, version, text)
  tops.delete(path)
  await changeTabs($, list => versionIn(list, path, version))
}

// Move the tab `path` to the position `to` of the list of the conversation, in one step on the list.
// The "+" tab is not in the list, so no tab goes to its left. A tab that a close removed moves nothing.
export async function moveTab($: EngineInterface, path: string, to: number) {
  // `update` writes also a list that it gives back unchanged: a move over the place of the tab writes nothing.
  if ((await readDocs($)).findIndex(one => one.path === path) === to) return
  await updateDocs($, list => movedIn(list, path, to, at => at >= 0))
}

// Close the tab `gone`. The file stays on disk. The close of the last tab closes the pane.
// The close of the tab in view shows its neighbor, which stays unread. In the selector, a close leaves the selector in view.
export async function close($: EngineInterface, gone: string) {
  const opening = drawn.opening
  const list = await readDocs($)
  if (opening && pathOfOpen(list, opening) === gone) stopOpen(opening)
  const path = await readShown($)
  const isPicking = await isSelectorInView($, list)
  const after = closedIn(list, path, gone)
  // The tab in view goes: its neighbor, whose text is in `texts`, comes into view before the list loses the tab. A draw
  // between the two writes then has the tab row and its stops, so the ring of Claude Code stays on its stop.
  if (gone === path) await updateShown($, () => after.shown)
  await updateDocs($, now => closedIn(now, path, gone).list)
  if (isPicking) {
    await listChoices($)
    return
  }
  if (gone === path) await select($, after.shown)
  if (after.list.length === 0) await $.ui.close({ id: PANE })
}

// At the start of a continued conversation, Claude Code gives back the kept values before `session.start`.
// A tab whose file cannot be read does not come back. The others show the text of the file as it is now. A tab whose old
// version cannot be read shows its document.
// The text of each tab is not kept with the conversation. At the start of a process and after /clear or /resume, the mod
// reads the file of each tab, drops a tab whose file cannot be read, and moves the tab in view to a neighbor when its tab went.
// After it, each tab of the list has its text in `texts`. Before it ends the prompt or a dialog has the keyboard, so a draw
// with no text for the tab in view drops no ring. It gives the tabs.
export async function readTabs($: EngineInterface) {
  // The kept values are in the transcript file, and a person can edit that file.
  const kept = (await readDocs($)).filter(isReadTab)
  if (kept.length === 0) return []
  const textOf = (path: string) => $.fs.read(path).catch(() => undefined)
  const texts: Record<string, string> = {}
  const files = await Promise.all(kept.map(async one => {
    const text = await textOf(one.path)
    if (text === undefined) return undefined
    texts[one.path] = text
    const old = one.old === undefined ? undefined : await textOf(one.old)
    if (one.old === undefined || old === undefined) return versionIn([one], one.path, one.path)[0] as Tab
    texts[one.old] = old
    return one
  }))
  const list = files.filter(one => one !== undefined)
  for (const [path, text] of Object.entries(texts)) changeTarget({ kind: 'text', path, text })
  await updateTexts($, () => texts)
  const path = await readShown($)
  const restored = restoredIn(kept, list, path)
  if (!list.some(one => one.path === path)) await updateShown($, () => restored.shown)
  await updateDocs($, () => restored.list)
  return list
}

export async function restore($: EngineInterface) {
  const list = await readTabs($)
  if (list.length === 0) return
  const notice = (text: string) => $.ui.toast(text, { place: 'bar', key: 'restore', timeoutMs: 10000 })
  // A /resume after a close of the pane can bind a conversation that kept its pane open: the pane stays closed.
  if ((await readDismissed($)) || !(await readOpen($))) return notice(restoreNotice(list.length, false))
  const opened = await openDocked($)
  if (!opened.isPlaced) notice(restoreNotice(list.length, true))
}

// Keep that the pane is open, for the person or for `open_pane`. Call it before `seatPane`: a close during the open of the pane stays.
async function keepOpen($: EngineInterface) {
  await updateOpen($, () => true)
  await keepDismissed($, false)
}

// Open the pane beside the chat, or in the full window (`isFull`).
async function seatPane($: EngineInterface, isFull: boolean) {
  if (isFull) {
    drawn.isForDock = false
    drawn.isAsked = true
    await $.ui.open({ id: PANE, title: TITLE, placement: 'full', closeOnEscape: true })
  } else await openDocked($)
  drawn.isAsked = true
}

// The last step of an open by the person that opens the pane. The open ends when the pane has its seat (endOpen).
async function seatForPerson($: EngineInterface, own: Opening, isFull: boolean) {
  own.isSeating = true
  await seatPane($, isFull)
  $.clock.after(SEAT_MS, () => endOpen($, own))
  $.ui.invalidate('ui.render')
}

// The end of an open by the person that opens the pane: its document is read (readOpened). A full window that is still above
// the prompt goes back to the dock, and a notice says so. The timer belongs to the command or the press: Claude Code drops a
// write of the timer of a draw.
async function endOpen($: EngineInterface, own: Opening) {
  if (drawn.opening !== own) return
  drawn.opening = undefined
  if (!drawn.isInline) return readOpened($, own)
  $.ui.toast(NOT_OPENED_NOTICE, { place: 'bar', key: 'press', timeoutMs: 10000 })
  await reseat($)
}

// The band for an open of the pane: a hidden or a collapsed band has no line "New to read".
type BandForOpen = Pick<NoticeState, 'isHidden' | 'isCollapsed'>

// The tab that the pane opens with: the document of the line "New to read", else the tab in view. With no tab, it is '', and the
// pane shows the selector.
async function pathForOpen($: EngineInterface, { isHidden, isCollapsed }: BandForOpen) {
  if ((await readDocs($)).length === 0) return ''
  const named = isHidden || isCollapsed ? undefined : await unreadDocument($)
  return named?.path ?? (await readShown($))
}

// The person opens the pane with /sidecar. The full window is for a terminal narrower than the dock.
export async function openByPerson($: EngineInterface, isFull: boolean, band: () => Promise<BandForOpen>) {
  const own = startOpen('')
  const find = async () => {
    own.path = await pathForOpen($, await band())
  }
  if (!(await runOpen(own, [find]))) return
  const view = own.path === '' ? [() => pick($)] : viewSteps($, own)
  await runOpen(own, [...view, () => keepOpen($), () => seatForPerson($, own, isFull)])
}

// The action `open_pane` opens the pane. The document stays unread.
export async function openByTool($: EngineInterface, band: BandForOpen) {
  const path = await pathForOpen($, band)
  if (path === '') await pick($)
  else await select($, path)
  await keepOpen($)
  await seatPane($, false)
}

// The draws of the band with no button that go on now: two presses can overlap, and the buttons come back after the last one.
let bares = 0

// The band draws no button for a moment, so the keys of a press with the keyboard go to the prompt. `endBare` ends it.
async function startBare($: EngineInterface) {
  bares += 1
  band.isBare = true
  $.ui.invalidate('ui.render')
  await $.clock.sleep(BARE_MS)
}

function endBare($: EngineInterface) {
  bares -= 1
  band.isBare = bares > 0
  $.ui.invalidate('ui.render')
}

// The work after a press in the band that opens nothing: the document on the screen is read, and the keys go back to the prompt.
export async function leaveBand($: EngineInterface) {
  await see($)
  await startBare($).finally(() => endBare($))
}

// A press in the band opens the document `path`: beside the chat when the terminal has room, else in the full window.
// `title` is for a document that the list of the project does not have. A row can still name a version before the document of a
// tab: the press opens the document. `columns` is the width of the chat, which has less columns beside a docked pane. The press
// also reads the document that was on the screen (`see`).
// Claude Code gives the full window only while the prompt has the keys and no text. So a draft stays, and nothing opens. A
// press with the keyboard has the keys in the band: they go to the prompt first (`startBare`).
export async function openFromBand($: EngineInterface, { path, title }: { path: string; title: string }, columns: number) {
  const own = startOpen(path)
  let hasDock = false
  let isBare = false
  const findRoom = async () => {
    hasDock = screen.isFullscreen !== false && (hasDockRoom(columns) || (await seatOf($))?.isPlaced === true)
    if (hasDock || (await $.prompt.read()).text === '') return
    $.ui.toast(DRAFT_NOTICE, { place: 'bar', key: 'press', timeoutMs: 10000 })
    stopOpen(own)
  }
  const bare = async () => {
    if (hasDock) return
    isBare = true
    await startBare($)
  }
  const steps = [() => see($), findRoom, ...viewSteps($, own, title), bare, () => keepOpen($), () => seatForPerson($, own, !hasDock)]
  await runOpen(own, steps).finally(() => {
    if (isBare) endBare($)
  })
}

// At each draw of the tab `path` with the text `text`, the view goes to the kept target of the tab. A target in the lines
// above the first heading is the top of the document. The view goes to a section when the pane measured the parts down
// to that section. A change of the text ends the target, and the view keeps its row.
export function followTarget(path: string, text: string) {
  // A draw with a different text started before the change of the text. The change ended the target (keepText).
  if (!isTargetOf(target, path, text)) return
  if (target.line === 0) return tops.set(path, 0)
  // Only the parts down to the target count.
  const parts = drawn.parts.slice(0, drawn.parts.findIndex(one => one.line === target.line) + 1)
  const top = targetTopOf(parts.map(one => one.gap), parts.map(one => partRows.get(one.key)))
  if (top !== undefined) tops.set(path, top)
}

// The end of the hook of a Write or an Edit: when the tool ran with no error, a shown file is read again.
export async function rereadAfter<R extends { deny?: unknown; isError?: unknown }>($: EngineInterface, ran: R, path: string) {
  if (ran.deny === undefined && ran.isError !== true) await rereadFile($, path)
  return ran
}

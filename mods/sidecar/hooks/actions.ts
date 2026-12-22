import type { EngineInterface } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { closedIn, closedRowsOf, isTabShape, isTargetOf, lastIn, movedIn, restoredIn, targetTopOf } from './helpers'
import { goneNotice, restoreNotice, storeNotice } from './replies'
import {
  band, changeTarget, drawn, PANE, partRows, readChoices, readDismissed, readDocs, readOpen, readPicking, readShown, readTexts, screen, search, SELECTOR, target,
  TITLE, tops, updateChoices, updateDismissed, updateDocs, updateOpen, updatePicking, updateShown, updateTexts,
} from './state'
import { changeList, isMissing, listChoices, remember } from './store'

// The tab actions of the sidecar part: show, close, move, and open tabs, the selector, and the pane.

// Open the pane in the dock. The docked pane has the background of the chat: the line of the dock is the only separator.
// With `focus`, the open asks for the keyboard.
export function openDocked($: EngineInterface, focus?: true) {
  drawn.isAsked = false
  drawn.isForDock = true
  return $.ui.open({ id: PANE, title: TITLE, backgroundColor: 'transparent', ...(focus ? { focus } : {}) })
}

// Put a tab in the row at the next draw.
export function putInView($: EngineInterface, path: string) {
  drawn.wanted = path
  $.ui.invalidate('ui.render')
}

// Read the file of a shown document again. A file that cannot be read keeps the text on the screen. The same text draws nothing again.
async function rereadDocument($: EngineInterface, path: string) {
  if (!(await readDocs($)).some(doc => doc.path === path)) return
  const text = await $.fs.read(path).catch(() => undefined)
  if (text === undefined || text === (await readTexts($))[path]) return
  await keepText($, path, text)
}

// Keep the text of the tab `path`. A change of the text ends the kept target of the tab. The end is here and not in a
// draw: a draw that started before the change has the old text, and it must not end a target of the new text.
// A move of the band that waits for a new try goes to a key of the old text: it ends too.
async function keepText($: EngineInterface, path: string, text: string) {
  endChangedTarget(path, text)
  await updateTexts($, all => ({ ...all, [path]: text }))
}

// A text `text` of the tab `path` that is not the text of its kept target ends the target.
function endChangedTarget(path: string, text: string) {
  if (changeTarget({ kind: 'text', path, text })) band.wanted = ''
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

// The end of each open of a tab: the text, the list of tabs (`change` puts the tab in it), the tab in view, the
// selector out of view, the list of the project, and the tab in the row. The list has the tab before the tab is
// in view: a draw between the two writes then finds the document of the tab in view, and keeps the tab row and its stops.
export async function openTab($: EngineInterface, path: string, title: string, text: string, change: (list: Tab[]) => Tab[]) {
  await keepText($, path, text)
  await updateDocs($, change)
  await updateShown($, () => path)
  await updatePicking($, () => false)
  await remember($, path, title)
  putInView($, path)
  band.top = path
}

// A press on a row of the selector opens its document as a tab at the right end, in view. A row whose file is not there
// opens nothing: it leaves the selector and the store, and a notice names it. Each other error of the read opens nothing,
// keeps the row, and a notice gives the error, as in Pi.
export async function choose($: EngineInterface, path: string) {
  const one = (await readChoices($)).find(each => each.path === path)
  // Each row of the selector is an entry of `choices`.
  if (!one) throw new Error(`sidecar: the selector has no row for ${path}`)
  const read = await $.fs.read(path).then(text => ({ text }), (failure: unknown) => ({ failure }))
  if ('failure' in read) {
    if (isMissing(read.failure)) {
      await changeList($, all => all.filter(each => each.path !== path))
      await updateChoices($, all => all.filter(each => each.path !== path))
      $.ui.toast(goneNotice(one.title), { place: 'bar', key: 'gone', timeoutMs: 10000 })
    } else {
      const reason = read.failure instanceof Error ? read.failure.message : String(read.failure)
      $.ui.toast(storeNotice(reason), { place: 'bar', key: 'read', timeoutMs: 10000 })
    }
    return false
  }
  tops.delete(path)
  await openTab($, path, one.title, read.text, list => lastIn(list, { path, title: one.title }))
  return true
}

// The rows of the selector that the search text keeps, each with the texts that it shows: the title, the path, and the date.
export async function shownRows($: EngineInterface) {
  const homes = { unix: await $.env.get('HOME'), windows: await $.env.get('USERPROFILE') }
  return closedRowsOf(await readChoices($), homes, search.text)
}

// While the pane has its seat and a tab is in view, and while the band draws a document, the mod reads the file of the tab
// in view each second, so that a change by a different program shows. A band that shows a task list, that /band hid, or
// that the documents do not use reads no file. The seat of the pane is the fact: the kept value `open` does not last
// over /clear, and on the main screen a show does not set it. After a close of the pane beside the chat, no document is on
// the screen: the mod reads no file.
export async function readInView($: EngineInterface) {
  if (await isInBand($)) {
    if (!band.isDrawn) return
  }
  else if ((await readDismissed($)) || (await isSelectorInView($))) return
  await rereadDocument($, await readShown($))
}

// The entry of the pane in `$.ui.panes()`, or undefined while the pane is closed.
export async function paneEntryOf($: EngineInterface) {
  return (await $.ui.panes()).find(one => one.id === PANE)
}

// The documents show in the band above the prompt while the pane has no seat: it waits for room, the full window closed, or
// Claude Code moved it above the prompt of a narrow fullscreen terminal (the mod then seats it again). A pane behind the
// pane of another mod has its seat. After a close of the pane beside the chat (`dismiss`), the band does not take them.
export async function isInBand($: EngineInterface) {
  if ((await readDocs($)).length === 0 || (await readDismissed($))) return false
  const entry = await paneEntryOf($)
  return !entry || !entry.isPlaced || drawn.isInline
}

// Keep whether a close of the pane beside the chat keeps the documents out of the band. A show, /sidecar and `open_pane`
// end it. `update` writes also a value that does not change.
export async function keepDismissed($: EngineInterface, isDismissed: boolean) {
  if ((await readDismissed($)) !== isDismissed) await updateDismissed($, () => isDismissed)
}

// The person or `close_pane` closes the pane: call this before the close. Only a pane that is in the dock counts. A close of
// the full window, of a pane that waits for room, and of a pane above the prompt gives the documents to the band.
export async function dismiss($: EngineInterface) {
  const isDocked = (await paneEntryOf($))?.isPlaced === true && drawn.isForDock && !drawn.isInline && screen.isFullscreen !== false
  if (isDocked) await keepDismissed($, true)
}

// Claude Code moves a docked pane above the prompt when the terminal gets too narrow for the dock. The mod closes it and
// opens it again with no ask: Claude Code then keeps it off the screen until the terminal has room for the dock, and the
// band shows the documents. A close by the mod keeps the pane on the list of the panes that the person asked for.
export async function reseat($: EngineInterface) {
  if (!drawn.isInline) return
  await $.ui.close({ id: PANE })
  drawn.isInline = false
  await openDocked($)
  await updateOpen($, () => true)
  $.ui.invalidate('ui.render')
}

// Close a pane that Claude Code seated above the prompt of the main screen with no ask. The band shows the documents.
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
  // The tab is compared with the target before the read of the tab in view, which is read only for the tab of the target.
  const wasTarget = path === target.path
  changeTarget({ kind: 'select', path, wasTarget, shown: wasTarget ? await readShown($) : '' })
  band.top = path
  await rereadDocument($, path)
  if (!(await readDocs($)).some(one => one.path === path)) return false
  await updateShown($, () => path)
  await updatePicking($, () => false)
  return true
}

// Move the tab `path` to the position `to` of the list of the conversation, in one step on the list.
// The "+" tab is not in the list, so no tab goes to its left. A tab at a place `at` where `canMove` is false stays.
export async function moveTab($: EngineInterface, path: string, to: number, canMove: (at: number) => boolean) {
  // `update` writes also a list that it gives back unchanged: a move over the place of the tab writes nothing.
  if ((await readDocs($)).findIndex(one => one.path === path) === to) return
  await updateDocs($, list => movedIn(list, path, to, canMove))
}

// Close the tab `gone`. The file stays on disk. The close of the last tab closes the pane.
// The close of the tab in view shows its neighbor, which is next to it, so in the row.
// In the selector, a close leaves the selector in view, and the closed document joins the list.
// In the band, each close ends the kept target, and the band goes to its top. The pane keeps the target of the tab in
// view when a different tab closes.
export async function close($: EngineInterface, gone: string) {
  const list = await readDocs($)
  const path = await readShown($)
  const isPicking = await isSelectorInView($, list)
  const after = closedIn(list, path, gone)
  changeTarget({ kind: 'close', isInBand: await isInBand($) })
  band.top = after.shown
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
// A tab whose file cannot be read does not come back. The others show the text of the file as it is now.
// The text of each tab is not kept with the conversation. At the start of a process and after /clear or /resume, the mod
// reads the file of each tab, drops a tab whose file cannot be read, and moves the tab in view to a neighbor when its tab went.
// After it, each tab of the list has its text in `texts`. Before it ends the prompt or a dialog has the keyboard, so a draw
// with no text for the tab in view drops no ring. It gives the tabs.
export async function readTabs($: EngineInterface) {
  // The kept values are in the transcript file, and a person can edit that file.
  const kept = (await readDocs($)).filter(isTabShape)
  if (kept.length === 0) return []
  const files = await Promise.all(kept.map(async one => ({ one, text: await $.fs.read(one.path).catch(() => undefined) })))
  const found = files.filter(each => each.text !== undefined)
  const list = found.map(each => each.one)
  for (const each of found) endChangedTarget(each.one.path, each.text as string)
  await updateTexts($, () => Object.fromEntries(found.map(each => [each.one.path, each.text as string])))
  const path = await readShown($)
  const restored = restoredIn(kept, list, path)
  if (!list.some(one => one.path === path)) await updateShown($, () => restored.shown)
  await updateDocs($, () => restored.list)
  return list
}

export async function restore($: EngineInterface) {
  const list = await readTabs($)
  if (list.length === 0) return
  putInView($, await readShown($))
  const notice = (text: string) => $.ui.toast(text, { place: 'bar', key: 'restore', timeoutMs: 10000 })
  // A /resume after a close of the pane can bind a conversation that kept its pane open: the pane stays closed.
  if ((await readDismissed($)) || !(await readOpen($))) return notice(restoreNotice(list.length, false))
  const opened = await openDocked($)
  if (!opened.isPlaced) notice(restoreNotice(list.length, true))
}

// The pane opens as with /sidecar: with no tab, it shows the selector; else the tab in view, in the row.
// The full window is for a terminal narrower than the dock.
export async function openPane($: EngineInterface, isFull: boolean) {
  if ((await readDocs($)).length === 0) await pick($)
  else {
    await updatePicking($, () => false)
    await rereadDocument($, await readShown($))
    putInView($, await readShown($))
  }
  if (isFull) drawn.isForDock = false
  const opened = isFull
    ? await $.ui.open({ id: PANE, title: TITLE, placement: 'full', closeOnEscape: true })
    : await openDocked($)
  drawn.isAsked = true
  await updateOpen($, () => true)
  await keepDismissed($, false)
  return opened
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
  if (ran.deny === undefined && ran.isError !== true) await rereadDocument($, path)
  return ran
}

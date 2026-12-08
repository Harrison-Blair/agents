import type { EngineInterface } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { dateOf, isMatch, isTabShape, neighborOf, placeOf, startsOf } from './helpers'
import {
  drawn, PANE, partRows, readChoices, readDocs, readOpen, readPicking, readShown, readTexts, search, SELECTOR, target, TITLE, tops,
  updateChoices, updateDocs, updateOpen, updatePicking, updateShown, updateTexts,
} from './state'
import { changeList, listChoices, remember } from './store'

// The tab actions of the sidecar part: show, close, move, and open tabs, the selector, and the pane.

// Open the pane in the dock. The docked pane has the background of the chat: the line of the dock is the only separator.
// With `focus`, the open asks for the keyboard.
export function openDocked($: EngineInterface, focus?: true) {
  return $.ui.open({ id: PANE, title: TITLE, backgroundColor: 'transparent', ...(focus ? { focus } : {}) })
}

// Put a tab in the row at the next draw.
export function putInView($: EngineInterface, path: string) {
  drawn.wanted = path
  $.ui.invalidate('ui.render')
}

// Read the file of a shown document again. A file that is gone keeps the text on the screen. The same text draws nothing again.
async function rereadDocument($: EngineInterface, path: string) {
  if (!(await readDocs($)).some(doc => doc.path === path)) return
  const text = await $.fs.read(path).catch(() => undefined)
  if (text === undefined || text === (await readTexts($))[path]) return
  await updateTexts($, all => ({ ...all, [path]: text }))
}

// Each open of the selector reads the list again and starts at its top, with no search text.
export async function pick($: EngineInterface) {
  target.path = ''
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
  await updateTexts($, all => ({ ...all, [path]: text }))
  await updateDocs($, change)
  await updateShown($, () => path)
  await updatePicking($, () => false)
  await remember($, path, title)
  putInView($, path)
}

// A press on a row of the selector opens its document as a tab at the right end, in view.
export async function choose($: EngineInterface, path: string) {
  const one = (await readChoices($)).find(each => each.path === path)
  // Each row of the selector is an entry of `choices`.
  if (!one) throw new Error(`sidecar: the selector has no row for ${path}`)
  const text = await $.fs.read(path).catch(() => undefined)
  if (text === undefined) {
    await changeList($, all => all.filter(each => each.path !== path))
    await updateChoices($, all => all.filter(each => each.path !== path))
    $.ui.toast(`Sidecar: the file of "${one.title}" is gone.`, { place: 'bar', key: 'gone', timeoutMs: 10000 })
    return false
  }
  tops.delete(path)
  await openTab($, path, one.title, text, list => [...list.filter(each => each.path !== path), { path, title: one.title }])
  return true
}

// The rows of the selector that the search text keeps, each with the texts that it shows: the title, the path, and the date.
export async function shownRows($: EngineInterface) {
  const home = { unix: await $.env.get('HOME'), windows: await $.env.get('USERPROFILE') }
  const rows = (await readChoices($)).map(one => ({
    path: one.path,
    cells: [one.title, placeOf(one.path, /^[A-Za-z]:/.test(one.path) ? home.windows : home.unix), dateOf(one.shown)],
  }))
  return rows.filter(row => isMatch(row.cells, search.text))
}

// While the pane is open and a tab is in view, the pane reads the file of the tab each second, so that a change by a
// different program shows.
export async function readInView($: EngineInterface) {
  if (!(await readOpen($)) || (await isSelectorInView($))) return
  await rereadDocument($, await readShown($))
}

// Whether the selector is in view: the person picks a document, or no tab is open. A caller that read the list gives it.
export async function isSelectorInView($: EngineInterface, list?: Tab[]) {
  return (await readPicking($)) || (list ?? (await readDocs($))).length === 0
}

// Show the tab `path`, with the text of its file as it is now. A different tab ends the kept target.
export async function select($: EngineInterface, path: string) {
  if (path !== target.path) target.path = ''
  await rereadDocument($, path)
  await updateShown($, () => path)
  await updatePicking($, () => false)
}

// Move the tab `path` to the position `to` of the list of the conversation, in one step on the list.
// The "+" tab is not in the list, so no tab goes to its left. A tab at a place `at` where `canMove` is false stays.
export async function moveTab($: EngineInterface, path: string, to: number, canMove: (at: number) => boolean) {
  // `update` writes also a list that it gives back unchanged: a move over the place of the tab writes nothing.
  if ((await readDocs($)).findIndex(one => one.path === path) === to) return
  await updateDocs($, list => {
    const at = list.findIndex(one => one.path === path)
    if (!canMove(at)) return list
    const rest = list.filter(one => one.path !== path)
    return [...rest.slice(0, to), list[at] as Tab, ...rest.slice(to)]
  })
}

// Close the tab `gone`. The file stays on disk. The close of the last tab closes the pane.
// The close of the tab in view shows its neighbor, which is next to it, so in the row.
// In the selector, a close leaves the selector in view, and the closed document joins the list.
export async function close($: EngineInterface, gone: string) {
  const list = await readDocs($)
  const path = await readShown($)
  const isPicking = await isSelectorInView($, list)
  const after = list.filter(one => one.path !== gone)
  // The tab in view goes: its neighbor, whose text is in `texts`, comes into view before the list loses the tab. A draw
  // between the two writes then has the tab row and its stops, so the ring of Claude Code stays on its stop.
  if (gone === path) await updateShown($, () => neighborOf(list, after, gone))
  await updateDocs($, now => now.filter(one => one.path !== gone))
  if (isPicking) {
    await listChoices($)
    return
  }
  if (gone === path) await select($, neighborOf(list, after, gone))
  if (after.length === 0) await $.ui.close({ id: PANE })
}

// At the start of a continued conversation, Claude Code gives back the kept values before `session.start`.
// A tab whose file cannot be read does not come back. The others show the text of the file as it is now.
// The text of each tab is not kept with the conversation. At the start of a process and after /clear or /resume, the mod
// reads the file of each tab, drops a tab whose file is gone, and moves the tab in view to a neighbor when its tab went.
// After it, each tab of the list has its text in `texts`. Before it ends the prompt or a dialog has the keyboard, so a draw
// with no text for the tab in view drops no ring. It gives the tabs.
export async function readTabs($: EngineInterface) {
  // The kept values are in the transcript file, and a person can edit that file.
  const kept = (await readDocs($)).filter(isTabShape)
  if (kept.length === 0) return []
  const files = await Promise.all(kept.map(async one => ({ one, text: await $.fs.read(one.path).catch(() => undefined) })))
  const found = files.filter(each => each.text !== undefined)
  const list = found.map(each => each.one)
  await updateTexts($, () => Object.fromEntries(found.map(each => [each.one.path, each.text as string])))
  const path = await readShown($)
  if (!list.some(one => one.path === path)) await updateShown($, () => neighborOf(kept, list, path))
  await updateDocs($, () => list)
  return list
}

export async function restore($: EngineInterface) {
  const list = await readTabs($)
  if (list.length === 0) return
  putInView($, await readShown($))
  const count = list.length === 1 ? 'one document' : `${list.length} documents`
  const notice = (text: string) => $.ui.toast(text, { place: 'bar', key: 'restore', timeoutMs: 10000 })
  if (!(await readOpen($))) return notice(`Sidecar has ${count}. The pane is closed: /sidecar opens it.`)
  const opened = await openDocked($)
  if (!opened.isPlaced) notice(`Sidecar has ${count}. The terminal has no room for the pane: /sidecar shows ${list.length === 1 ? 'it' : 'them'}.`)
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
  const opened = isFull
    ? await $.ui.open({ id: PANE, title: TITLE, placement: 'full', closeOnEscape: true })
    : await openDocked($)
  await updateOpen($, () => true)
  return opened
}

// At each draw of the tab `path` with the text `text`, the view goes to the kept target of the tab. A target in the lines
// above the first heading is the top of the document. The view goes to a section when the pane measured the parts down
// to that section. A change of the text ends the target, and the view keeps its row.
export function followTarget(path: string, text: string) {
  if (target.path !== path) return
  if (text !== target.text) {
    target.path = ''
    return
  }
  if (target.line === 0) return tops.set(path, 0)
  const parts = drawn.parts.slice(0, drawn.parts.findIndex(one => one.line === target.line) + 1)
  const starts = startsOf(parts.map(one => one.gap), parts.map(one => partRows.get(one.key)))
  if (starts && starts.length > 0) tops.set(path, starts[starts.length - 1] as number)
}

// The end of the hook of a Write or an Edit: when the tool ran with no error, a shown file is read again.
export async function rereadAfter<R extends { deny?: unknown; isError?: unknown }>($: EngineInterface, ran: R, path: string) {
  if (ran.deny === undefined && ran.isError !== true) await rereadDocument($, path)
  return ran
}

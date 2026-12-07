import { atom, read, update } from 'claude-code'
import type { Args, Elements, EngineInterface, Register, RenderElement } from 'claude-code'
import type { Entry, Tab } from '../types/index.d.ts'
import { loadLedger, registerLedger, startLedger } from './ledger'
import { planTasks } from './list'

const PANE = 'sidecar'
const TITLE = 'Sidecar'
// The fullscreen terminal docks a pane beside the chat from this width.
const DOCK_COLUMNS = 110
// A drawing shows the first 100,000 characters of its text.
const MAX_CHARACTERS = 100_000

// The documents that this conversation showed, one tab each, the path of the one in view,
// and whether the pane is open. Claude Code keeps these three with the conversation,
// so a continue or a resume brings them back. Each write of them gives `lasts`.
const docs = atom({ plugin: 'sidecar', key: 'docs' } as const, [], { shape: 'docs-2' })
const shown = atom({ plugin: 'sidecar', key: 'shown' } as const, '')
const isOpen = atom({ plugin: 'sidecar', key: 'open' } as const, false)
// The text of each document, by path. One kept value holds at most 100,000 characters,
// the size of one document, so the mod reads the text from the files again after a restart.
const texts = atom({ plugin: 'sidecar', key: 'texts' } as const, {}, { shape: 'texts-1' })
// The close mark that Claude Code draws on the pane.
const CLOSE = '✕'
// Whether the selector is in the place of the document, and the documents that it lists.
// The selector does not come back after a restart.
const picking = atom({ plugin: 'sidecar', key: 'picking' } as const, false)
const choices = atom({ plugin: 'sidecar', key: 'choices' } as const, [], { shape: 'choices-1' })
// The background of each second row of the selector, and of the row under the pointer.
const TINT = '#2b2640'
const HIGHLIGHT = '#3d3558'

// Claude Code keeps one transcript folder for each project path. The
// documents of a project go in the folder of that name below `sidecar`.
function documentFolderOf(transcriptPath: string) {
  const folder = transcriptPath.replace(/^(.*[\\/])projects([\\/][^\\/]+)[\\/].*$/, '$1sidecar$2')
  if (folder === transcriptPath) throw new Error(`sidecar: no project folder in ${transcriptPath}`)
  return folder
}

// The description of the tool gives the procedure and the document folder of the project.
// The rule for when to use the tool is in the instruction file of the person.
// The document pane adds no text to the system prompt. The ledger part adds the section "Ledger" (ledger.tsx).
function procedure(folder: string) {
  return [
    'Show a Markdown file in the display area beside the chat. Procedure:',
    `1. Write the document as a Markdown file. Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    '2. Call this tool with the absolute `path` of the file and a short `title`.',
    '3. In the chat, write one line that names the document. Do not repeat its content.',
    '',
    'To change a document that is shown, edit its file. The display area then shows the new text. A Mermaid block in the document shows as a diagram.',
    '',
    'A plan gets the title `Plan: <plan name>`. A plan has a section `Tasks` with one line `- [ ] <step>` for each step of the work. When a step is done, change its line to `- [x] <step>`.',
  ].join('\n')
}

// A document is a plan when its title starts with this text.
const PLAN = 'Plan: '

// The sentence that tells the agent the state of the task list of a plan.
function tasksNote(text: string) {
  const { tasks, open } = planTasks(text)
  if (tasks === 0) return 'The plan has no task list. Add a section `Tasks` with one line `- [ ] <step>` for each step of the work.'
  if (open === 0) return 'Each task of the plan is done.'
  return `The plan has ${open} open ${open === 1 ? 'task' : 'tasks'}.`
}

// The rows of the document as the pane last drew it. The ruler measures them.
let contentRows = 0
// The first row in view of each open document, by path, and of the selector.
// The mod moves the view below the tab row. The window of Claude Code stays at the first row of the pane,
// so the tab row and the scroll bar do not move. A restart starts each view at its top.
const tops = new Map<string, number>()
// The key of the selector in `tops`. A path is never this.
const SELECTOR = '+'
// The view that the pane drew last: a path, or SELECTOR. Whether the pane was docked at that draw,
// its rows below the tab area, and how many tabs fit in its row.
let drawnView = ''
let isDocked = false
let drawnRows = 0
let drawnFit = 0

// One page keeps two rows of the page before it.
function pageOf(viewRows: number) {
  return Math.max(1, viewRows - 2)
}

// Move the view by `by` rows, within the rows of the document.
function moveView(viewRows: number, by: number) {
  const last = contentRows - viewRows
  const top = Math.min(tops.get(drawnView) ?? 0, last)
  tops.set(drawnView, Math.max(0, Math.min(last, top + by)))
}

// The tab area: the row of the horizontal bar, the three lines of the tabs, and an empty row.
const TAB_ROWS = 5
// The columns before the first document tab: one empty column, the "+" tab, and one column after it.
const PLUS_COLUMNS = 7
// The most tabs in the row, and the least title room of a tab when the row shows more than one tab.
const MOST_TABS = 4
const LEAST_ROOM = 12

// The tab row has the look of browser tabs: three lines, and the tab in view is open to the document.
// Each document has a tab, also when the session has only one document. The tabs in the row share the row in equal
// parts: each tab is its title room and six columns, and one column follows it. Claude Code cuts a long title with "…".
// The row shows at most 4 tabs, and fewer when the title room would be less than 12 columns. It always shows one tab.
// When more tabs are open, the row shows `fit` tabs from the tab `first`.
function rowOf(count: number, width: number) {
  const roomOf = (fit: number) => Math.floor((width - PLUS_COLUMNS) / fit) - 7
  let fit = Math.max(1, Math.min(count, MOST_TABS))
  while (fit > 1 && roomOf(fit) < LEAST_ROOM) fit -= 1
  return { fit: Math.min(count, fit), room: roomOf(fit) }
}
// The first tab in the row. The tab whose path is in `wanted` is in the row at each draw, until the bar moves the row.
// A draw that started before a write of the list places the tab in the old list, so the next draw places it again.
let first = 0
let wanted = ''
// Whether the last draw of the pane was the one line above the prompt of a narrow terminal.
let isLine = false

// Open the pane in the dock. The docked pane has the background of the chat: the line of the dock is the only separator.
// With `focus`, the open asks for the keyboard.
function openDocked($: EngineInterface, focus?: true) {
  return $.ui.open({ id: PANE, title: TITLE, backgroundColor: 'transparent', ...(focus ? { focus } : {}) })
}

// Put a tab in the row at the next draw.
function putInView($: EngineInterface, path: string) {
  wanted = path
  $.ui.invalidate('ui.render')
}

// The keys. The pane has two hidden stops of the focus ring of Claude Code, `keys-tabs` and `keys-rows`.
// Tab moves the ring: the tab row, the rows, the close mark of the pane. `ring` is the stop that the ring is on,
// from the `ui.focus` hook, and none when the pane does not have the keyboard. The place of the keys follows
// from it (placeNow). So the person sees one mark: the mark of the mod or the ring. `keys-rows` stays drawn while
// the ring is on it, so the ring is never on a stop that is gone. `mark` is the tab that the keys chose
// (a path, or SELECTOR), and `row` the row of the selector.
let ring: '' | 'keys-tabs' | 'keys-rows' = ''
// The count of the keys that the hook handled from each stop of the full window.
const handledKeys = new Map<string, number>()
// The number of the last drag of the tab row whose press work ran. The row numbers its drags on from it.
let drags = 0
// The place of the keys at the last look, to see when it changes.
let place: '' | 'tabs' | 'rows' = ''
let mark = ''
let row = 0
// When true, the next draw moves the selector so that the row `row` is completely in view.
let isRowWanted = false
// Whether the tab row shows the mark. A click gives the keys to the tab row with no mark. A key that the mod uses, and a
// move of the ring onto a stop of the mod that no click made (the focus chord, Tab), show it. `isClickTaking`: during
// the press work of a click that asked for the keyboard, the next move of the ring comes from it.
let isMarkShown = false
let isClickTaking = false
// The lines of each document in the selector.
const ROW_LINES = 3

// Read the file of a shown document again. A file that is gone keeps the text on the screen.
async function rereadDocument($: EngineInterface, path: string) {
  if (!(await read($, docs)).some(doc => doc.path === path)) return
  const text = await $.fs.read(path).catch(() => undefined)
  if (text === undefined) return
  await update($, texts, all => ({ ...all, [path]: text }))
}

// A title is one line of text. A control character (a line break, a tab character, an escape sequence) breaks the tab
// row, and a line or paragraph separator (U+2028, U+2029) has no width on the screen.
function isOneLine(title: string) {
  return !/[\p{Cc}\u2028\u2029]/u.test(title)
}
const ONE_LINE = 'give `title` as one line of text, with no line break, tab character, or other control character.'

function isDocument(path: string) {
  return /^(?:\/|[A-Za-z]:[\\/])/.test(path) && /\.md$/i.test(path)
}

// A value from a file that a person can edit (the store, the transcript) has the form of a tab: the path of a document and a title.
function isTabShape(one: { path?: unknown; title?: unknown } | null | undefined) {
  return typeof one?.path === 'string' && typeof one.title === 'string' && isDocument(one.path)
}

// The store of the mod keeps one list for each project: each document shown there, newest first.
// The sessions of a project share the list. A write that a different session beat reads the list again.
async function storeKey($: EngineInterface) {
  const { transcriptPath } = await $.session.info()
  return `documents ${documentFolderOf(transcriptPath).replace(/^.*[\\/]/, '')}`
}

// The store is a file on disk: keep only the entries that have the form of an entry.
function entriesOf(value: unknown): Entry[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('sidecar: the store has no list of documents')
  return value.filter(one => isTabShape(one) && typeof one.shown === 'number')
}

async function changeList($: EngineInterface, change: (list: Entry[]) => Entry[]) {
  const key = await storeKey($)
  for (;;) {
    const held = await $.store.get(key, { isVersioned: true })
    const { isSet } = await $.store.set(key, change(entriesOf(held.value)), { ifVersion: held.version })
    if (isSet) return
  }
}

async function remember($: EngineInterface, path: string, title: string) {
  const shown = await $.clock.now()
  await changeList($, list => [{ path, title, shown }, ...list.filter(one => one.path !== path)])
}

// The selector lists the documents of the project that are not open as tabs.
// A document whose file cannot be read leaves the list of the project.
async function listChoices($: EngineInterface) {
  const open = new Set((await read($, docs)).map(one => one.path))
  const list = entriesOf(await $.store.get(await storeKey($))).filter(one => !open.has(one.path))
  const files = await Promise.all(list.map(async one => ({ one, text: await $.fs.read(one.path).catch(() => undefined) })))
  const gone = new Set(files.filter(each => each.text === undefined).map(each => each.one.path))
  if (gone.size > 0) await changeList($, all => all.filter(one => !gone.has(one.path)))
  await update($, choices, () => list.filter(one => !gone.has(one.path)))
}

// Each open of the selector reads the list again and starts at its top.
async function pick($: EngineInterface) {
  await listChoices($)
  tops.delete(SELECTOR)
  await update($, picking, () => true)
}

// The end of each open of a tab: the text, the list of tabs (`change` puts the tab in it), the tab in view, the
// selector out of view, the list of the project, and the tab in the row. The list has the tab before the tab is
// in view: a draw between the two writes then finds the document of the tab in view, and keeps the tab row and its stops.
async function openTab($: EngineInterface, path: string, title: string, text: string, change: (list: Tab[]) => Tab[]) {
  await update($, texts, all => ({ ...all, [path]: text }))
  await update($, docs, change, { lasts: 'transcript' })
  await update($, shown, () => path, { lasts: 'transcript' })
  await update($, picking, () => false)
  await remember($, path, title)
  putInView($, path)
}

// A press on a row of the selector opens its document as a tab at the right end, in view.
async function choose($: EngineInterface, path: string) {
  const one = (await read($, choices)).find(each => each.path === path)
  // Each row of the selector is an entry of `choices`.
  if (!one) throw new Error(`sidecar: the selector has no row for ${path}`)
  const text = await $.fs.read(path).catch(() => undefined)
  if (text === undefined) {
    await changeList($, all => all.filter(each => each.path !== path))
    await update($, choices, all => all.filter(each => each.path !== path))
    $.ui.toast(`Sidecar: the file of "${one.title}" is gone.`, { place: 'bar', key: 'gone', timeoutMs: 10000 })
    return
  }
  tops.delete(path)
  await openTab($, path, one.title, text, list => [...list.filter(each => each.path !== path), { path, title: one.title }])
}

// The Path column: `~` for the home folder, else the complete path. The path keeps its separators.
function placeOf(path: string, home: string | undefined) {
  if (!home || !path.startsWith(home) || !/[\\/]/.test(path.charAt(home.length))) return path
  return `~${path.slice(home.length)}`
}

// The local date and time, to the minute.
function dateOf(time: number) {
  const at = new Date(time)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`
}

// Whether the selector is in view: the person picks a document, or no tab is open. A caller that read the list gives it.
async function isSelectorInView($: EngineInterface, list?: Tab[]) {
  return (await read($, picking)) || (list ?? (await read($, docs))).length === 0
}

// The tab that comes into view when the tab `path` goes: the next tab on its right that stays, else on its left.
function neighborOf(before: Tab[], after: Tab[], path: string) {
  const index = before.findIndex(one => one.path === path)
  const stays = new Set(after.map(one => one.path))
  return [...before.slice(index + 1), ...before.slice(0, index).reverse()].find(one => stays.has(one.path))?.path ?? ''
}

// Show the tab `path`, with the text of its file as it is now.
async function select($: EngineInterface, path: string) {
  await rereadDocument($, path)
  await update($, shown, () => path, { lasts: 'transcript' })
  await update($, picking, () => false)
}

// Move the tab `path` to the position `to` of the list of the conversation, in one step on the list.
// The "+" tab is not in the list, so no tab goes to its left. A tab at a place `at` where `canMove` is false stays.
async function moveTab($: EngineInterface, path: string, to: number, canMove: (at: number) => boolean) {
  // `update` writes also a list that it gives back unchanged: a move over the place of the tab writes nothing.
  if ((await read($, docs)).findIndex(one => one.path === path) === to) return
  await update(
    $,
    docs,
    list => {
      const at = list.findIndex(one => one.path === path)
      if (!canMove(at)) return list
      const rest = list.filter(one => one.path !== path)
      return [...rest.slice(0, to), list[at] as Tab, ...rest.slice(to)]
    },
    { lasts: 'transcript' },
  )
}

// One move of a drag. The row posts the dragged path, the place of the pointer in the whole list, and the number of
// the drag at each move, and Claude Code delivers the last post of a frame, so each post decides alone. The press work
// runs once for each drag: by the press post, or by the first move of the drag when a move replaced the press post.
async function drag($: EngineInterface, path: string, to: number, number: number) {
  if (number > drags) {
    drags = number
    await pressTab($, 'show', path)
  }
  // A tab that is not in the row stays where it is: a show slid the row during the drag, or a close removed the tab.
  await moveTab($, path, to, at => at >= first && at < first + drawnFit)
}

// A press on the tab row: on "+" ('pick'), on a title or a border ('show'), or on a close mark ('close').
// It gives the pane the keyboard when it can. The keyboard puts the ring on the tab row (`autoFocus`), before, during,
// or after the press work. With the keys in the tab row, the mark is set after the press work, on what the work put in
// view: the shown tab, "+" with the selector, or what is in view when the file of the tab is gone.
async function pressTab($: EngineInterface, press: string, path: string) {
  await takeKeys($)
  if (press === 'pick') await pick($)
  else if (press === 'show') await select($, path)
  else if (press === 'close') await close($, path)
  // A close keeps the mark that the keys put on another tab (commit 3). A mark on the closed tab goes to the tab in
  // view when the pane draws, and a take of the keyboard with the close marks the tab in view.
  if ((await placeNow($)) === 'tabs' && press !== 'close') await markInView($)
  // The keys are in the tab row, and the mark shows after the first key. A ring move after the press work is not
  // from the click: Claude Code refused the keyboard (text in the prompt, a dialog), and a later move is the person's.
  isMarkShown = false
  isClickTaking = false
}

// The data of a post of a module of the pane.
type Post = { rows?: unknown; top?: unknown; first?: unknown; press?: unknown; path?: unknown; keys?: unknown; move?: unknown; to?: unknown; drag?: unknown }

// A press on a row of the selector opens its document. As after a press on the tab row: the keys are on what the work
// put in view, with no mark.
async function pickPost($: EngineInterface, path: string) {
  await takeKeys($)
  await choose($, path)
  if ((await placeNow($)) === 'tabs') await markInView($)
  isMarkShown = false
  isClickTaking = false
}

// The tab row: the bar moved the row, a drag moved a tab, or a press on a part of a tab.
async function tabRowPost($: EngineInterface, data: Post) {
  if (typeof data.first === 'number') {
    first = data.first
    wanted = ''
  }
  else if (typeof data.move === 'string' && typeof data.to === 'number' && typeof data.drag === 'number') await drag($, data.move, data.to, data.drag)
  else if (typeof data.path === 'string' && typeof data.press === 'string') {
    if (typeof data.drag === 'number') drags = data.drag
    await pressTab($, data.press, data.path)
  }
}

// The full window: a stop of the mod heard keys. The scroll keys that the mod does not use move the view,
// as they do in the docked pane.
async function keysPost($: EngineInterface, element: string, keys: { n: unknown; key: unknown }[]) {
  for (const one of keys) {
    if (typeof one.n !== 'number' || typeof one.key !== 'string' || one.n <= (handledKeys.get(element) ?? 0)) continue
    handledKeys.set(element, one.n)
    if (await key($, one.key)) continue
    const page = pageOf(drawnRows)
    const by = { up: -1, down: 1, pageup: -page, pagedown: page, home: -contentRows, end: contentRows }[one.key]
    if (by !== undefined && contentRows > drawnRows) moveView(drawnRows, by)
  }
}

// The modules of the pane post here. Claude Code sends clicks and drags to them
// also while a question dialog is open. It sends no wheel and no keys to the pane then.
async function message($: EngineInterface, e: Args<'ui.message'>) {
  const data = (e.data ?? {}) as Post
  if (e.element.startsWith('pick ')) await pickPost($, e.element.slice('pick '.length))
  else if (e.element === 'tab-row') await tabRowPost($, data)
  else if ((e.element === 'keys-tabs' || e.element === 'keys-rows') && Array.isArray(data.keys)) await keysPost($, e.element, data.keys)
  else if (e.element === 'pane-ruler' && typeof data.rows === 'number') contentRows = data.rows
  else if (e.element === 'pane-bar' && typeof data.top === 'number') tops.set(drawnView, data.top)
  else return {}
  $.ui.invalidate('ui.render')
  return {}
}

// The end of the post that the mod handles last. See the hook `ui.message`.
let posts: Promise<unknown> = Promise.resolve()

// Close the tab `gone`. The file stays on disk. The close of the last tab closes the pane.
// The close of the tab in view shows its neighbor, which is next to it, so in the row.
// In the selector, a close leaves the selector in view, and the closed document joins the list.
async function close($: EngineInterface, gone: string) {
  const list = await read($, docs)
  const path = await read($, shown)
  const isPicking = await isSelectorInView($, list)
  const after = list.filter(one => one.path !== gone)
  // The tab in view goes: its neighbor, whose text is in `texts`, comes into view before the list loses the tab. A draw
  // between the two writes then has the tab row and its stops, so the ring of Claude Code stays on its stop.
  if (gone === path) await update($, shown, () => neighborOf(list, after, gone), { lasts: 'transcript' })
  await update($, docs, now => now.filter(one => one.path !== gone), { lasts: 'transcript' })
  if (isPicking) {
    await listChoices($)
    return
  }
  if (gone === path) await select($, neighborOf(list, after, gone))
  if (after.length === 0) await $.ui.close({ id: PANE })
}

// A press on the tab row or on a row of the selector gives the pane the keyboard, as a press on a button does,
// so that the arrows scroll the document and the keys reach the tab row. Claude Code refuses it while
// the person has text in the prompt or a dialog is open. A pane in the full window has the keyboard.
// A pane with no ring takes the keyboard, and the ring moves onto the tab row before, during, or after the press work.
async function takeKeys($: EngineInterface) {
  if (!isDocked) return
  isClickTaking = ring === ''
  await openDocked($, true)
}

// One key while the ring is on a stop of the mod. It answers false for a key that the mod does not use.
// A key that the mod uses shows the mark.
async function key($: EngineInterface, name: string) {
  const isUsed = await useKey($, name)
  if (isUsed) isMarkShown = true
  return isUsed
}

// In the tab row Left and Right choose a tab, and Enter shows it. In the selector Up and Down choose a row,
// and Enter opens it; Left and Right do nothing. Each other key goes on: Up and Down on a document scroll it, and Tab moves the ring.
async function useKey($: EngineInterface, name: string) {
  const list = await read($, docs)
  const place = await placeNow($)
  if (place === 'tabs') {
    const marks = [SELECTOR, ...list.map(one => one.path)]
    const at = Math.max(0, marks.indexOf(mark))
    if (name === 'left' || name === 'right') {
      mark = marks[Math.max(0, Math.min(marks.length - 1, at + (name === 'left' ? -1 : 1)))] as string
      if (mark !== SELECTOR) putInView($, mark)
      return true
    }
    if (name !== 'return') return false
    if (mark === SELECTOR) await pick($)
    else await select($, mark)
    return true
  }
  // The rows place is only for a selector that shows rows.
  if (place !== 'rows') return false
  const rows = await read($, choices)
  // Left and Right do nothing in the rows. Claude Code would take a Left that goes on for its list of sessions.
  if (name === 'left' || name === 'right') return true
  if (name === 'up' || name === 'down') {
    row = Math.max(0, Math.min(rows.length - 1, row + (name === 'up' ? -1 : 1)))
    isRowWanted = true
    return true
  }
  if (name !== 'return' || !rows[row]) return false
  // A row whose file is gone leaves the selector, and the selector stays in view. The next draw chooses a row in view.
  await choose($, (rows[row] as Entry).path)
  return true
}

// The place of the keys: the tab row with the ring on `keys-tabs`, the rows with the ring on `keys-rows` while the
// selector shows rows, and the tab row with the ring on `keys-rows` and no rows (the selector went, or its last
// row went). When the place changes, the tab row marks the tab in view ("+" while the selector is in view),
// and the rows choose their first row and bring it into view.
// The mark goes to the thing in view: the tab in view, or "+" while the selector is in view or no tab is open.
async function markInView($: EngineInterface) {
  mark = (await isSelectorInView($)) ? SELECTOR : await read($, shown)
  if (mark !== SELECTOR) putInView($, mark)
}

async function placeNow($: EngineInterface) {
  const isPicking = await isSelectorInView($)
  const hasRows = isPicking && (await read($, choices)).length > 0
  const now = ring === 'keys-tabs' || (ring === 'keys-rows' && !hasRows) ? 'tabs' : ring === 'keys-rows' ? 'rows' : ''
  if (now !== place && now === 'tabs') await markInView($)
  if (now !== place && now === 'rows') {
    row = 0
    isRowWanted = true
  }
  place = now
  return now
}

// At the start of a continued conversation, Claude Code gives back the kept values before `session.start`.
// A tab whose file cannot be read does not come back. The others show the text of the file as it is now.
// The text of each tab is not kept with the conversation. At the start of a process and after /clear or /resume, the mod
// reads the file of each tab, drops a tab whose file is gone, and moves the tab in view to a neighbor when its tab went.
// After it, each tab of the list has its text in `texts`. Before it ends the prompt or a dialog has the keyboard, so a draw
// with no text for the tab in view drops no ring. It gives the tabs.
async function readTabs($: EngineInterface) {
  // The kept values are in the transcript file, and a person can edit that file.
  const kept = (await read($, docs)).filter(isTabShape)
  if (kept.length === 0) return []
  const files = await Promise.all(kept.map(async one => ({ one, text: await $.fs.read(one.path).catch(() => undefined) })))
  const found = files.filter(each => each.text !== undefined)
  const list = found.map(each => each.one)
  await update($, texts, () => Object.fromEntries(found.map(each => [each.one.path, each.text as string])))
  const path = await read($, shown)
  if (!list.some(one => one.path === path)) await update($, shown, () => neighborOf(kept, list, path), { lasts: 'transcript' })
  await update($, docs, () => list, { lasts: 'transcript' })
  return list
}

async function restore($: EngineInterface) {
  const list = await readTabs($)
  if (list.length === 0) return
  putInView($, await read($, shown))
  const count = list.length === 1 ? 'one document' : `${list.length} documents`
  const notice = (text: string) => $.ui.toast(text, { place: 'bar', key: 'restore', timeoutMs: 10000 })
  if (!(await read($, isOpen))) return notice(`Sidecar has ${count}. The pane is closed: /sidecar opens it.`)
  const opened = await openDocked($)
  if (!opened.isPlaced) notice(`Sidecar has ${count}. The terminal has no room for the pane: /sidecar shows ${list.length === 1 ? 'it' : 'them'}.`)
}

// The pane opens as with /sidecar: with no tab, it shows the selector; else the tab in view, in the row.
// The full window is for a terminal narrower than the dock.
async function openPane($: EngineInterface, isFull: boolean) {
  if ((await read($, docs)).length === 0) await pick($)
  else {
    await update($, picking, () => false)
    await rereadDocument($, await read($, shown))
    putInView($, await read($, shown))
  }
  const opened = isFull
    ? await $.ui.open({ id: PANE, title: TITLE, placement: 'full', closeOnEscape: true })
    : await openDocked($)
  await update($, isOpen, () => true, { lasts: 'transcript' })
  return opened
}

// Each open of a pane sets its seat anew, so an open that Claude asks for takes a full window away. The pane that is on
// the screen needs no open.
async function isOnScreen($: EngineInterface) {
  return (await $.ui.panes()).some(one => one.id === PANE && one.isPlaced)
}

// The state of the pane as the person sees it, for each reply that speaks about the pane: '' when the pane shows its
// tabs, else what is true and what to tell the person. It reads the entry of `$.ui.panes()` (none: closed;
// `isPlaced` false: it waits for room; `isShown` false: behind the pane of another mod), and the last draw: a pane
// above the prompt of a narrow terminal draws one line (`isLine`). The entry comes first: `isLine` is not drawn anew
// while the pane is not drawn.
async function paneNote($: EngineInterface) {
  const entry = (await $.ui.panes()).find(one => one.id === PANE)
  if (!entry) return 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'
  if (!entry.isPlaced) return 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'
  if (!entry.isShown) return 'The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area.'
  if (isLine) return 'The pane shows only one line above the prompt, because the terminal has no room for it. Tell the person that the command /sidecar opens it in the full window.'
  return ''
}

// The tool `tabs`. The search of the tools reads the start of the description: it starts with the words of the requests.
const TABS_DESCRIPTION = [
  'Tab, close, rename, order, pane: control the tabs and the pane of the Sidecar display area. One change for each call.',
  'A tab is named by the `path` of its file, as `show` was given it. The "+" tab opens the list of closed documents: it is not a tab of this tool.',
  'Actions and their fields:',
  '- `list`: the open tabs in the order of the row, with path and title, the tab in view, and what the person sees of the pane.',
  '- `close`, `path`: close the tab. The file stays on disk. The close of the last tab closes the pane.',
  '- `rename`, `path`, `title`: give the tab a new title. The list of closed documents shows it too.',
  '- `move`, `path`, `position`: put the tab at that place in the order that `list` gives. Position 1 is the first tab of `list`.',
  '- `view`, `path`: show the document of the tab.',
  '`move` and `view` do not open a closed pane.',
  '- `open_pane`: open the pane. When only the person can bring it on the screen, the reply says what to tell the person.',
  '- `close_pane`: close the pane. The tabs stay.',
  'To open a document as a new tab, use the tool `show`.',
].join('\n')
// The keys of the call that Claude Code puts beside the input of the tool.
const RESERVED = ['tool', 'tool_use_id', 'agentId', 'requestMeta']
type Input = { action: string; path: string; title: string; position: number }

// One action of the tool. Each action uses the code of the person's action, and takes no keyboard.

// `close`: a press closes a tab of the row. The tool can close the tab in view also while the row shows other tabs.
async function closeByTool($: EngineInterface, { path }: Input) {
  const wasInView = !(await read($, picking)) && (await read($, shown)) === path
  await close($, path)
  if (wasInView) putInView($, await read($, shown))
  return `The tab ${path} is closed. The file stays on disk.`
}

async function renameByTool($: EngineInterface, { path, title }: Input) {
  const rename = (list: Tab[]) => list.map(one => (one.path === path ? { ...one, title } : one))
  await update($, docs, rename, { lasts: 'transcript' })
  await changeList($, all => all.map(one => (one.path === path ? { ...one, title } : one)))
  return `The tab ${path} has the title "${title}".`
}

// `move`: a drag moves a tab of the row. The tool moves each open tab. A close by the person during the call removes the tab.
async function moveByTool($: EngineInterface, { path, position }: Input) {
  await moveTab($, path, position - 1, at => at >= 0)
  if (!(await read($, picking))) putInView($, await read($, shown))
  return [`The tab ${path} is at position ${position}.`, await paneNote($)].join(' ').trim()
}

async function viewByTool($: EngineInterface, { path }: Input) {
  await select($, path)
  putInView($, path)
  // As for `show`: with the keys in the tab row, the mark goes to the shown tab.
  if ((await placeNow($)) === 'tabs') mark = path
  const note = await paneNote($)
  return note === '' ? `The tab ${path} is in view.` : `The tab ${path} is the tab that the pane shows. ${note}`
}

// `open_pane`: an open of a pane that Claude Code holds neither places it nor brings it to the front, nor gives the one
// line more room: only the person does. So only a closed pane gets an open. A new pane is not drawn yet: `isLine` of
// the last draw, before the close, is not true of it.
async function openPaneByTool($: EngineInterface) {
  if (!(await $.ui.panes()).some(one => one.id === PANE)) {
    isLine = false
    await openPane($, false)
  }
  return (await paneNote($)) || 'The pane is open.'
}

async function closePaneByTool($: EngineInterface) {
  await $.ui.close({ id: PANE })
  return 'The pane is closed. The tabs stay.'
}

// The actions of the tool and the fields of each action. Each field that is not in the list of the action is an error.
const ACTIONS: Record<string, { fields: string[] }> = {
  list: { fields: [] },
  close: { fields: ['path'] },
  rename: { fields: ['path', 'title'] },
  move: { fields: ['path', 'position'] },
  view: { fields: ['path'] },
  open_pane: { fields: [] },
  close_pane: { fields: [] },
}

// The work of each action. Claude Code loads a hooks module only when each call that passes `$` names its function,
// so the table holds no function.
function runAction($: EngineInterface, input: Input) {
  switch (input.action) {
    case 'list': return listOf($)
    case 'close': return closeByTool($, input)
    case 'rename': return renameByTool($, input)
    case 'move': return moveByTool($, input)
    case 'view': return viewByTool($, input)
    case 'open_pane': return openPaneByTool($)
    default: return closePaneByTool($)
  }
}

// The input comes from a model: say what is wrong and what to send. An error changes nothing.
async function wrongInput($: EngineInterface, input: Record<string, unknown>) {
  const names = Object.keys(ACTIONS).map(one => `\`${one}\``).join(', ')
  if (typeof input.action !== 'string' || !(input.action in ACTIONS)) return `give \`action\` as one of ${names}.`
  const fields = (ACTIONS[input.action] as { fields: string[] }).fields
  const send = fields.length === 0 ? 'no other field' : fields.map(one => `\`${one}\``).join(' and ')
  const extra = Object.keys(input).filter(one => one !== 'action' && !fields.includes(one))
  if (extra.length > 0) return `the action \`${input.action}\` takes ${send}, not ${extra.map(one => `\`${one}\``).join(', ')}.`
  for (const one of fields) if (input[one] === undefined) return `the action \`${input.action}\` needs ${send}.`
  if (fields.includes('path')) {
    if (typeof input.path !== 'string') return 'give `path` as text.'
    const list = await read($, docs)
    if (!list.some(one => one.path === input.path)) return `no open tab has the path ${input.path}. Call the action \`list\` for the paths of the open tabs.`
    const position = input.position
    if (fields.includes('position') && (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > list.length)) {
      return `give \`position\` as a whole number from 1 to ${list.length}, the number of open tabs.`
    }
  }
  if (fields.includes('title') && (typeof input.title !== 'string' || input.title.trim() === '')) return 'give `title` as text that is not empty.'
  if (fields.includes('title') && !isOneLine(input.title as string)) return ONE_LINE
  return ''
}

// The reply of the action `list`: short text for a model.
async function listOf($: EngineInterface) {
  const list = await read($, docs)
  const path = await read($, shown)
  const isPicking = await read($, picking)
  const pane = (await paneNote($)) || 'The pane is open.'
  if (list.length === 0) return `${pane} No tab is open.`
  return [
    `${pane} The open tabs, in the order of the row:`,
    ...list.map((one, index) => `${index + 1}. "${one.title}", ${one.path}${!isPicking && one.path === path ? ' (in view)' : ''}`),
    ...(isPicking ? ['The list of closed documents ("+") is in view.'] : []),
  ].join('\n')
}

// The end of the hook of a Write or an Edit: when the tool ran with no error, a shown file is read again.
async function rereadAfter<R extends { deny?: unknown; isError?: unknown }>($: EngineInterface, ran: R, path: string) {
  if (ran.deny === undefined && ran.isError !== true) await rereadDocument($, path)
  return ran
}

// The tools of the mod: `show`, whose description gives the document folder of the project, and `tabs`.
async function registerTools($: EngineInterface, folder: string) {
  await $.tool.register({
    name: 'show',
    description: procedure(folder),
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The absolute path of a .md file.' },
        title: { type: 'string', description: 'A short name for the tab of the document.' },
      },
      required: ['path', 'title'],
    },
    isDeferred: false,
  })
  // Claude finds the tool with the tool search, which reads the start of the description and the hint.
  // The tool is not read-only and not destructive: no action deletes a file.
  await $.tool.register({
    name: 'tabs',
    description: TABS_DESCRIPTION,
    searchHint: 'tab close rename order move pane sidecar',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: Object.keys(ACTIONS) },
        path: { type: 'string', description: 'The path of an open tab, as the action `list` gives it.' },
        title: { type: 'string', description: 'The new title of the tab.' },
        position: { type: 'integer', minimum: 1, description: 'The new place of the tab in the order that `list` gives. 1 is the first tab of `list`.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    isDeferred: true,
  })
}

// The reason that `show` refuses a call with a path and a title, or '' when it shows the file.
// `text` is the text of the file, or undefined when the mod did not read it or cannot read it.
function showError(path: string, title: string, text: string | undefined) {
  if (!isOneLine(title)) return `sidecar: ${ONE_LINE}`
  if (!isDocument(path)) return `sidecar: ${path} is not the absolute path of a .md file.`
  if (text === undefined) return `sidecar: cannot read ${path}.`
  if (text.length > MAX_CHARACTERS) return `sidecar: ${path} has ${text.length} characters. The display area shows a maximum of ${MAX_CHARACTERS}.`
  return ''
}

// The first row of the pane of each row of the selector. The header and the line are the first two rows.
function startOf(index: number) {
  return 2 + index * ROW_LINES
}

// With the keys in the rows of the selector: the row that the keys chose comes completely into view. After a scroll
// (a page key, the wheel, the bar), the chosen row is a row that is completely in view: the first one when the chosen
// row went out above, the last one when it went out below.
async function followSelectorRow($: EngineInterface, viewRows: number) {
  if (isRowWanted) {
    const now = tops.get(SELECTOR) ?? 0
    tops.set(SELECTOR, Math.max(Math.min(now, startOf(row)), startOf(row) + ROW_LINES - viewRows))
  }
  const top = tops.get(SELECTOR) ?? 0
  const shown = (await read($, choices)).map((_, index) => index).filter(index => startOf(index) >= top && startOf(index) + ROW_LINES <= top + viewRows)
  if (shown.length > 0 && !shown.includes(row)) row = startOf(row) < top ? (shown[0] as number) : (shown[shown.length - 1] as number)
}

// The selector: a table of the documents of the project that are not open. A press on a row opens it.
// Each document has 3 lines. A long text continues on the next line, and Claude Code cuts it with "…" after 3 lines.
// The row that the keys chose has the highlight of the pointer.
// With no document, "No documents" is in the center of the area below the tab area.
async function selectorOf($: EngineInterface, { Box, Client, Text }: Elements['terminal'], place: string, width: number, viewRows: number) {
  const rows = await read($, choices)
  if (rows.length === 0) {
    return (
      <Box width={width} height={viewRows} justifyContent="center" alignItems="center">
        <Text dimColor>No documents</Text>
      </Box>
    )
  }
  const home = { unix: await $.env.get('HOME'), windows: await $.env.get('USERPROFILE') }
  return (
    <Box flexDirection="column">
      <Box columnGap={2}>
        <Box width="30%" flexShrink={0}><Text dimColor>Document</Text></Box>
        <Box flexGrow={1} flexShrink={1}><Text dimColor>Path</Text></Box>
        <Box width={16} flexShrink={0}><Text dimColor>Last shown</Text></Box>
      </Box>
      <Text dimColor>{'─'.repeat(width - 1)}</Text>
      {rows.map((one, index) => (
        <Box
          key={one.path}
          height={ROW_LINES}
          columnGap={2}
          backgroundColor={place === 'rows' && index === row ? HIGHLIGHT : index % 2 === 1 ? TINT : undefined}
          hover={{ backgroundColor: HIGHLIGHT }}
        >
          <Box width="30%" flexShrink={0}><Text maxLines={ROW_LINES}>{one.title}</Text></Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text maxLines={ROW_LINES}>{placeOf(one.path, /^[A-Za-z]:/.test(one.path) ? home.windows : home.unix)}</Text>
          </Box>
          <Box width={16} flexShrink={0}><Text>{dateOf(one.shown)}</Text></Box>
          <Box position="absolute" top={0} bottom={0} left={0} right={0}>
            <Client key={`pick ${one.path}`} module="./pick.tsx" width="100%" height="100%" />
          </Box>
        </Box>
      ))}
    </Box>
  )
}

// The surfaces with no `Client` (the mobile app, VS Code) draw each tab as two buttons: its title and its close mark.
function buttonRowOf($: EngineInterface, { Box, Button, Text }: Elements['terminal'], list: Tab[], isPicking: boolean, path: string, body: RenderElement) {
  const isInView = (one: string) => !isPicking && one === path
  return (
    <Box flexDirection="column">
      <Box>
        <Button key="pick" plain dimColor={!isPicking} onPress={() => pick($)}>
          <Text bold={isPicking}> + </Text>
        </Button>
        {list.map(tab => (
          <Box key={tab.path}>
            <Button key={tab.path} plain dimColor={!isInView(tab.path)} onPress={() => select($, tab.path)}>
              <Text bold={isInView(tab.path)}>{` ${tab.title} `}</Text>
            </Button>
            <Button key={`close ${tab.path}`} plain dimColor={!isInView(tab.path)} onPress={() => close($, tab.path)}>
              <Text>{CLOSE}</Text>
            </Button>
          </Box>
        ))}
      </Box>
      {body}
    </Box>
  )
}

// The tab row slides by whole tabs. The tab in `wanted` is in the row.
// When the number of tabs that fit changes (the pane gets narrower or wider), the tab in view comes into the row.
function slideRow(list: Tab[], width: number, isPicking: boolean, path: string) {
  const { fit, room } = rowOf(list.length, width)
  if (fit !== drawnFit && !isPicking) wanted = path
  drawnFit = fit
  const index = list.findIndex(one => one.path === wanted)
  if (index >= 0) first = Math.max(Math.min(first, index), index - fit + 1)
  first = Math.max(0, Math.min(first, list.length - fit))
  return { fit, room }
}

// The mark of the keys is on a tab of the list, in the row. A mark on a closed tab goes to the tab in view,
// and a mark that the bar moved out of the row goes to the nearest tab in the row.
function markInRow(list: Tab[], path: string, fit: number) {
  const at = list.findIndex(one => one.path === mark)
  const target = at >= 0 ? at : list.findIndex(one => one.path === path)
  mark = target < 0 ? SELECTOR : (list[Math.max(first, Math.min(first + fit - 1, target))] as Tab).path
}

// A hidden stop of the ring: a Button in the docked pane, where the mod hears the keys of the pane,
// and a Client that hears the keys in the full window, where Claude Code sends them to no hook.
// The ring starts on the tab row when the pane takes the keyboard (a click, the focus chord, the full window).
function stopOf({ Button, Client }: Elements['terminal'], isFull: boolean, name: string) {
  const autoFocus = name === 'keys-tabs' ? true : undefined
  return isFull ? (
    <Client key={name} module="./keys.tsx" props={{ handled: handledKeys.get(name) ?? 0 }} width={1} height={1} autoFocus={autoFocus} />
  ) : (
    <Button key={name} plain autoFocus={autoFocus} onPress={() => undefined}>
      {name}
    </Button>
  )
}

export const register: Register = on => {
  registerLedger(on)

  on('session.start', async ($, e, next) => {
    // The command runs at once, also during a turn. It adds no text to the conversation.
    await $.command.register({ name: 'sidecar', description: 'Open the display area of Sidecar', immediate: true })
    const { transcriptPath } = await $.session.info()
    await registerTools($, documentFolderOf(transcriptPath))
    const started = await next(e)
    await startLedger($, e)
    await restore($)
    return started
  })

  // /clear and /resume bind a different conversation. With no tab, the pane shows the selector of the project.
  // The tabs of a resumed conversation come back with no text: the mod reads them as at the start of a process.
  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    await loadLedger($)
    if ((await readTabs($)).length === 0) await pick($)
    else putInView($, await read($, shown))
    return loaded
  })

  on('tool.run', { tool: 'mcp__sidecar__show' }, async ($, e) => {
    const { path, title } = e as unknown as { path: unknown; title: unknown }
    if (typeof path !== 'string' || typeof title !== 'string' || title === '') {
      return { deny: 'sidecar: give `path` and `title` as text.' }
    }
    // The file is read only for a title of one line and the path of a document.
    const text = isOneLine(title) && isDocument(path) ? await $.fs.read(path).catch(() => undefined) : undefined
    const wrong = showError(path, title, text)
    if (wrong !== '') return { deny: wrong }
    // The check gives '' only with the text of the file.
    const shownText = text as string
    const doc = { path, title }
    // A new tab starts at its top.
    if (!(await read($, docs)).some(one => one.path === path)) tops.delete(path)
    await openTab($, path, title, shownText, list =>
      list.some(one => one.path === path) ? list.map(one => (one.path === path ? doc : one)) : [...list, doc],
    )
    // With the keys in the tab row, the mark goes to the shown tab.
    if ((await placeNow($)) === 'tabs') mark = path
    // An open by Claude would take the full window away: the pane that is on the screen in its full window stays there.
    // A new pane is not drawn yet: `isLine` of the last draw, before the close, is not true of it.
    if (!(await $.ui.panes()).some(one => one.id === PANE)) isLine = false
    const opened = isDocked || !(await isOnScreen($)) ? await openDocked($) : undefined
    await update($, isOpen, () => true, { lasts: 'transcript' })
    const plan = title.startsWith(PLAN) ? ` ${tasksNote(shownText)}` : ''
    if (opened?.isPlaced === false) {
      return { result: `"${title}" is ready in a tab, but the display area is not on the screen. In a terminal, the command /sidecar opens it: tell the person.${plan}` }
    }
    const note = await paneNote($)
    return { result: (note === '' ? `The display area shows "${title}".` : `"${title}" is the tab that the display area shows. ${note}`) + plan }
  })

  on('tool.run', { tool: 'mcp__sidecar__tabs' }, async ($, e) => {
    const input = Object.fromEntries(Object.entries(e).filter(([name]) => !RESERVED.includes(name)))
    const wrong = await wrongInput($, input)
    if (wrong) return { deny: `sidecar: ${wrong}` }
    return { result: await runAction($, input as Input) }
  })

  // A write or an edit of a shown file changes the document on the screen.
  on('tool.call', { tool: 'Write' }, async ($, e, next) => rereadAfter($, await next(e), e.file_path)).catch((_, e, next) => next(e))
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => rereadAfter($, await next(e), e.file_path)).catch((_, e, next) => next(e))

  // Below the dock width, the person reads the document in the full window. Escape goes back to the chat.
  // With no tab, the pane shows the selector.
  on('command.run', { command: 'sidecar' }, async ($, e) => {
    await openPane($, e.presentation.columns < DOCK_COLUMNS)
    return {}
  })

  // The close mark of the pane, its key, and Escape in the full window.
  // Claude Code does not run this hook when it unloads the pane.
  // A close by the person takes the pane off the list of Claude Code of the panes that the person asked for, and an
  // open by Claude then waits below 144 columns. So the mod stops that close and closes the pane itself: the pane
  // stays on the list, and an open by Claude is placed from 110 columns. Claude Code does not run this hook for the
  // close that this hook makes.
  on('ui.close', async ($, e, next) => {
    if (e.id !== PANE) return next(e)
    await update($, isOpen, () => false, { lasts: 'transcript' })
    if (e.origin.kind !== 'person') return next(e)
    await $.ui.close({ id: PANE })
    return { value: undefined }
  })

  // Claude Code starts the hook of a post while the hook of the post before it still runs. The mod handles the posts
  // one at a time, in the order that they came, so that a later move or key does not act before an earlier one.
  // A post that fails gives its error to Claude Code, and the posts after it still run.
  on('ui.message', ($, e) => {
    const handled = posts.then(() => message($, e))
    posts = handled.then(
      () => undefined,
      () => undefined,
    )
    return handled
  })

  // The keys of the docked pane. Each key draws the pane again, also a key that goes on.
  on('ui.key', { requestId: PANE }, async ($, e, next) => {
    const isUsed = await key($, e.key)
    $.ui.invalidate('ui.render')
    return isUsed ? {} : next(e)
  })

  // The ring moves (Tab, a click, Escape): the place of the keys follows it.
  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    const moved = await next(e)
    if (moved.deny === undefined) {
      ring = e.element === 'keys-tabs' || e.element === 'keys-rows' ? e.element : ''
      // A ring that came before the press work: the press work hides the mark (pressTab).
      if (ring !== '') isMarkShown = !isClickTaking
      await placeNow($)
    }
    $.ui.invalidate('ui.render')
    return moved
  })

  // The wheel and the scroll keys ask Claude Code to move its window. The mod moves the document instead.
  // Claude Code moves its window when the mod did not measure the document, or the document fits.
  on('ui.scroll', { requestId: PANE }, async ($, e, next) => {
    const viewRows = e.bodyRows - TAB_ROWS
    const last = contentRows - viewRows
    if (last <= 0) return next(e)
    // Only the wheel gives a pointer. A page key asks for the rows of the window, and the mod moves one page.
    // Home and End ask for all rows of the pane.
    const rows = Math.abs(e.by)
    const step = e.pointer ? rows : rows >= e.contentRows ? last : rows >= e.bodyRows ? pageOf(viewRows) : rows
    moveView(viewRows, Math.sign(e.by) * step)
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    // The types give `Client` to the terminal and the desktop app. Each other surface draws an empty Box for it.
    const els = $.ui.resolve(e) as Elements['terminal']
    const { Box, Client, Text } = els
    // The pane lost the keyboard (Escape, a click in the chat): the keys are out of the tab row and the selector.
    if (!e.props.isFocused) ring = ''
    const place = await placeNow($)
    const list = await read($, docs)
    const path = await read($, shown)
    const doc = list.find(one => one.path === path)
    const text = (await read($, texts))[path]
    const isPicking = await isSelectorInView($, list)
    if (!isPicking && (!doc || text === undefined)) return <Text dimColor>No document.</Text>
    // A terminal that became too narrow for the dock moves the pane above the prompt.
    // One line there keeps the room for the chat.
    isLine = e.props.placement === 'inline' && e.viewport?.isFullscreen === true
    if (isLine) {
      return (
        <Text dimColor wrap="truncate-end">
          {list.length === 1 ? '1 tab' : `${list.length} tabs`} open in /sidecar
        </Text>
      )
    }
    // The scroll bar has the last column. One empty column is between the document and the bar.
    const width = e.props.bodyColumns - 3
    const { bodyRows } = e.props.scroll
    // The rows of the pane below the tab area.
    const viewRows = bodyRows - TAB_ROWS
    if (place === 'rows') await followSelectorRow($, viewRows)
    isRowWanted = false
    // The mod `mermaid-render` draws the document, so that Mermaid has one renderer.
    const body = isPicking
      ? await selectorOf($, els, place, width, viewRows)
      : // The check above returns when the document has no text.
        await $.ui.render({ plugin: 'mermaid-render', component: 'document', props: { text: text as string, columns: width } })
    // The last row that can be the first row in view. The document fits when this is 0.
    const last = Math.max(0, contentRows - viewRows)
    drawnView = isPicking ? SELECTOR : path
    isDocked = e.props.placement === 'dock'
    drawnRows = viewRows
    const rowCount = isPicking ? (await read($, choices)).length : 0
    // A document that became shorter shows its last rows.
    const top = Math.min(tops.get(drawnView) ?? 0, last)
    if (e.surface !== 'terminal' && e.surface !== 'desktop') return buttonRowOf($, els, list, isPicking, path, body)
    const { fit, room } = slideRow(list, width, isPicking, path)
    if (place === 'tabs' && mark !== SELECTOR) markInRow(list, path, fit)
    const isFull = e.props.placement === 'full'
    return (
      <Box flexDirection="column" paddingRight={2}>
        <Box height={TAB_ROWS} paddingLeft={1}>
          <Client
            key="tab-row"
            module="./tabs.tsx"
            props={{
              tabs: list.slice(first, first + fit),
              first,
              count: list.length,
              room,
              columns: width,
              view: drawnView,
              mark: place === 'tabs' && isMarkShown ? mark : '',
              drags,
            }}
            width={width}
            height={TAB_ROWS - 1}
          />
          {e.surface === 'terminal' && (
            <Box position="absolute" top={0} left={0} width={0} height={1} overflow="hidden">
              {stopOf(els, isFull, 'keys-tabs')}
              {(rowCount > 0 || ring === 'keys-rows') && stopOf(els, isFull, 'keys-rows')}
            </Box>
          )}
        </Box>
        {/* This Box cuts the document at the rows of the pane. The document moves up in it. */}
        <Box flexDirection="column" overflow="hidden" height={last > 0 ? viewRows : undefined}>
          {/* One empty column keeps the document, and the border of a diagram, away from the line of the dock. */}
          <Box flexDirection="column" flexShrink={0} marginTop={0 - top} paddingLeft={1}>
            {body}
            <Box position="absolute" top={0} bottom={0} left={0} width={1}>
              <Client key="pane-ruler" module="./ruler.tsx" width={1} height="100%" />
            </Box>
          </Box>
        </Box>
        {/* Claude Code sends an arrow key as a scroll step only when the pane has more rows than the window. */}
        {last > 0 && <Box height={1} />}
        {/* The scroll bar is beside the document, below the tab area. */}
        {last > 0 && (
          <Box position="absolute" top={TAB_ROWS} right={0} width={1}>
            <Client key="pane-bar" module="./bar.tsx" props={{ top, viewRows, contentRows, barRows: viewRows }} width={1} height={viewRows} />
          </Box>
        )}
      </Box>
    )
  })
}

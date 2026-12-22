import type { EngineInterface } from 'claude-code'
import { rowAfter } from './helpers'
import { drawn, FIELD_MS, keys, PANE, readChoices, readDismissed, readDocs, readShown, search, SEARCH, SELECTOR, tops } from './state'
import { choose, close, isSelectorInView, moveTab, openDocked, pick, putInView, select, shownRows } from './actions'

// The keyboard focus of the pane: the place of the keys, the mark, and the presses that give the pane the keyboard.

// One move of a drag. The row posts the dragged path, the place of the pointer in the whole list, and the number of
// the drag at each move, and Claude Code delivers the last post of a frame, so each post decides alone. The press work
// runs once for each drag: by the press post, or by the first move of the drag when a move replaced the press post.
export async function drag($: EngineInterface, path: string, to: number, number: number) {
  if (number > keys.drags) {
    keys.drags = number
    await pressTab($, 'show', path)
  }
  // A tab that is not in the row stays where it is: a show slid the row during the drag, or a close removed the tab.
  await moveTab($, path, to, at => at >= drawn.first && at < drawn.first + drawn.fit)
}

// A press on the tab row: on "+" ('pick'), on a title or a border ('show'), or on a close mark ('close').
// It gives the pane the keyboard when it can. The keyboard puts the ring on the tab row (`autoFocus`), before, during,
// or after the press work. With the keys in the tab row, the mark is set after the press work, on what the work put in
// view: the shown tab, "+" with the selector, or what is in view when the file of the tab is gone.
export async function pressTab($: EngineInterface, press: string, path: string) {
  await takeKeys($)
  if (press === 'pick') await pick($)
  else if (press === 'show') await select($, path)
  else if (press === 'close') await close($, path)
  // A close keeps the mark that the keys put on another tab (commit 3). A mark on the closed tab goes to the tab in
  // view when the pane draws, and a take of the keyboard with the close marks the tab in view.
  await endPress($, press !== 'close')
  // The person opened the selector: the keys go to the search field, after the press work.
  if (press === 'pick') await toField($)
}

// The end of a press on the tab row or on a row of the selector, after the press work. With the keys in the tab row,
// the mark goes on what the work put in view, when `isMarkWanted`.
export async function endPress($: EngineInterface, isMarkWanted: boolean) {
  if ((await placeNow($)) === 'tabs' && isMarkWanted) await markInView($)
  // The keys are in the tab row, and the mark shows after the first key. A ring move after the press work is not
  // from the click: Claude Code refused the keyboard (text in the prompt, a dialog), and a later move is the person's.
  keys.isMarkShown = false
  keys.isClickTaking = false
}

// A press on the tab row or on a row of the selector gives the pane the keyboard, as a press on a button does,
// so that the arrows scroll the document and the keys reach the tab row. Claude Code refuses it while
// the person has text in the prompt or a dialog is open. A pane in the full window has the keyboard.
// A pane with no ring takes the keyboard, and the ring moves onto the tab row before, during, or after the press work.
// A press can wait for the work of the press before it: a pane that closed during that wait stays closed.
export async function takeKeys($: EngineInterface) {
  if (!drawn.isDocked || (await readDismissed($))) return
  keys.isClickTaking = keys.ring === ''
  await openDocked($, true)
}

// The search field shows while the selector lists documents.
async function hasField($: EngineInterface) {
  return (await isSelectorInView($)) && (await readChoices($)).length > 0
}

// Put the ring on the search field. Claude Code refuses it while the pane does not have the keyboard.
async function toField($: EngineInterface) {
  if (await hasField($)) await $.ui.focus({ requestId: PANE, key: SEARCH })
}

// Enter in the search field opens the first row that shows. When nothing opens (no row, the file of the row is gone, or
// the file is there but cannot be read), the field shows the text again.
export async function openFirst($: EngineInterface, text: string) {
  search.text = text
  const first = (await shownRows($))[0]
  if (first && (await choose($, first.path))) return
  search.shown = ''
  $.ui.invalidate('ui.render')
  $.clock.after(FIELD_MS, () => {
    search.shown = search.text
    $.ui.invalidate('ui.render')
  })
}

// One key while the ring is on a stop of the mod. It answers false for a key that the mod does not use.
// A key that the mod uses shows the mark. A key that goes to the search field moves the ring last.
export async function key($: EngineInterface, name: string) {
  const used = await useKey($, name)
  if (used !== false) keys.isMarkShown = true
  if (used === 'field') await toField($)
  return used !== false
}

// In the tab row Left and Right choose a tab, and Enter shows it; Down goes to the search field. In the selector Up and
// Down choose a row, Up on the first row goes to the field, and Enter opens the row; Left and Right do nothing.
// The field takes each key: Down and Tab move the ring to the rows. Each other key goes on: Up and Down on a document
// scroll it, and Tab moves the ring.
async function useKey($: EngineInterface, name: string): Promise<boolean | 'field'> {
  const list = await readDocs($)
  const place = await placeNow($)
  if (place === 'tabs') {
    const marks = [SELECTOR, ...list.map(one => one.path)]
    const at = Math.max(0, marks.indexOf(keys.mark))
    if (name === 'left' || name === 'right') {
      keys.mark = marks[Math.max(0, Math.min(marks.length - 1, at + (name === 'left' ? -1 : 1)))] as string
      if (keys.mark !== SELECTOR) putInView($, keys.mark)
      return true
    }
    if (name === 'down' && (await hasField($))) return 'field'
    if (name !== 'return') return false
    if (keys.mark !== SELECTOR) {
      await select($, keys.mark)
      return true
    }
    await pick($)
    return 'field'
  }
  // The rows place is only for a selector that shows rows.
  if (place !== 'rows') return false
  const rows = await shownRows($)
  // Left and Right do nothing in the rows. Claude Code would take a Left that goes on for its list of sessions.
  if (name === 'left' || name === 'right') return true
  if (name === 'up' && keys.row === 0) return 'field'
  if (name === 'up' || name === 'down') {
    keys.row = rowAfter(keys.row, name === 'up' ? -1 : 1, rows.length)
    keys.isRowWanted = true
    return true
  }
  if (name !== 'return' || !rows[keys.row]) return false
  // A row whose file is not there leaves the selector; a row whose file cannot be read stays (choose in actions.ts). The
  // selector stays in view. When a row stays, the next draw chooses a row in view.
  await choose($, (rows[keys.row] as { path: string }).path)
  return true
}

// The place of the keys: the tab row with the ring on `keys-tabs`, the field with the ring on the field while it shows,
// the rows with the ring on `keys-rows` while the selector shows rows, and the tab row with the ring on the field and no
// field or on `keys-rows` and no rows (the selector went, or its last row went, or the search keeps no row).
// When the place changes, the tab row marks the tab in view ("+" while the selector is in view), the field brings the
// top of the selector into view, and the rows choose their first row and bring it into view.
// The mark goes to the thing in view: the tab in view, or "+" while the selector is in view or no tab is open.
export async function markInView($: EngineInterface) {
  keys.mark = (await isSelectorInView($)) ? SELECTOR : await readShown($)
  if (keys.mark !== SELECTOR) putInView($, keys.mark)
}

export async function placeNow($: EngineInterface) {
  const isPicking = await isSelectorInView($)
  const hasRows = isPicking && (await shownRows($)).length > 0
  const isFieldShown = await hasField($)
  const isTabs = keys.ring === 'keys-tabs' || (keys.ring === 'keys-rows' && !hasRows) || (keys.ring === SEARCH && !isFieldShown)
  const now = isTabs ? 'tabs' : keys.ring === 'keys-rows' ? 'rows' : keys.ring === SEARCH ? 'field' : ''
  if (now !== keys.place && now === 'tabs') await markInView($)
  if (now !== keys.place && now === 'field') tops.delete(SELECTOR)
  if (now !== keys.place && now === 'rows') {
    keys.row = 0
    keys.isRowWanted = true
  }
  keys.place = now
  return now
}

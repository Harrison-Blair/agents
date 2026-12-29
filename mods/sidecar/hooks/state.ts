import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Entry, Tab } from '../types/index.d.ts'
import { movedTop, targetAfter } from './helpers'
import type { TargetEvent } from './helpers'

// The shared state of the sidecar part: the atoms that Claude Code keeps, and the state of the drawing and of the keys.
// Claude Code reads and writes an atom only in the file that declares it, so this file declares each atom once and gives
// one function for each read and one for each write. Each function does one read or one write.
// An importer cannot assign a value of a module, so the state of the drawing and of the keys is in two objects.

// The id and the title of the pane.
export const PANE = 'sidecar'
export const TITLE = 'Sidecar'

// The documents that this conversation showed, one tab each, the path of the one in view,
// whether the pane is open, and whether the person or `close_pane` closed it while it was beside the chat: then a load of a
// different conversation does not open it. Claude Code keeps these four with the conversation,
// so a continue or a resume brings them back. Each write of them gives `lasts`.
const docs = atom({ plugin: 'sidecar', key: 'docs' } as const, [], { shape: 'docs-2' })
const shown = atom({ plugin: 'sidecar', key: 'shown' } as const, '')
const isOpen = atom({ plugin: 'sidecar', key: 'open' } as const, false)
const isDismissed = atom({ plugin: 'sidecar', key: 'dismissed' } as const, false)
// The text of each file that a tab shows, by its path: the document, or the version before it that the person opened. One kept value holds at most 100,000 characters,
// the size of one document, so the mod reads the text from the files again after a restart.
const texts = atom({ plugin: 'sidecar', key: 'texts' } as const, {}, { shape: 'texts-1' })
// Whether the selector is in the place of the document, and the documents of the project, which it lists.
// The selector does not come back after a restart.
const picking = atom({ plugin: 'sidecar', key: 'picking' } as const, false)
const choices = atom({ plugin: 'sidecar', key: 'choices' } as const, [], { shape: 'choices-1' })

// A write of the tabs, of the tab in view, of whether the pane is open, or of its close is kept with the conversation (`lasts`).
export function readDocs($: EngineInterface) {
  return read($, docs)
}
export function updateDocs($: EngineInterface, change: (list: Tab[]) => Tab[]) {
  return update($, docs, change, { lasts: 'transcript' })
}
export function readShown($: EngineInterface) {
  return read($, shown)
}
export function updateShown($: EngineInterface, change: (path: string) => string) {
  return update($, shown, change, { lasts: 'transcript' })
}
export function readOpen($: EngineInterface) {
  return read($, isOpen)
}
export function updateOpen($: EngineInterface, change: (isOpen: boolean) => boolean) {
  return update($, isOpen, change, { lasts: 'transcript' })
}
export function readDismissed($: EngineInterface) {
  return read($, isDismissed)
}
export function updateDismissed($: EngineInterface, change: (isDismissed: boolean) => boolean) {
  return update($, isDismissed, change, { lasts: 'transcript' })
}
export function readTexts($: EngineInterface) {
  return read($, texts)
}
export function updateTexts($: EngineInterface, change: (all: Record<string, string>) => Record<string, string>) {
  return update($, texts, change)
}
export function readPicking($: EngineInterface) {
  return read($, picking)
}
export function updatePicking($: EngineInterface, change: (isPicking: boolean) => boolean) {
  return update($, picking, change)
}
export function readChoices($: EngineInterface) {
  return read($, choices)
}
export function updateChoices($: EngineInterface, change: (list: Entry[]) => Entry[]) {
  return update($, choices, change)
}

// The first row in view of each open document, by path, and of the selector.
// The mod moves the view below the tab row. The window of Claude Code stays at the first row of the pane,
// so the tab row and the scroll bar do not move. A restart starts each view at its top.
export const tops = new Map<string, number>()
// The key of the selector in `tops`. A path is never this.
export const SELECTOR = '+'

// An open by the person: one document in one delivery. `path` is its document, or a version before it that a row still names.
// It is '' for the "+" list, and until /sidecar found its document. `isEarlier`: at the press on a row of the "+" list, `path`
// was a version before the document of a tab. The open then shows that file, and not the tab. `shows` is `drawn.shows` at the
// start of the open. `isSeating`: the open asked for the pane. Until its end, an empty draw above the prompt keeps the pane:
// Claude Code can still give it the full window.
export type Opening = { path: string; isEarlier: boolean; shows: Record<string, number>; isSeating: boolean }

// The drawing of the pane.
export const drawn = {
  // The rows of the document as the pane last drew it. The ruler measures them.
  contentRows: 0,
  // The view that the pane drew last: a path, or SELECTOR. Whether the pane was docked at that draw,
  // its rows above the text (the lines of the tab row, and the line of the versions), its rows for the text, and the columns
  // of the tab row.
  view: '',
  // The text of the document at that draw.
  text: '',
  isDocked: false,
  headRows: 0,
  rows: 0,
  width: 0,
  // Whether the last draw of the pane was in the seat above the prompt of a narrow fullscreen terminal. That draw is
  // empty, and the mod seats the pane again: it is off the screen until the terminal has room for the dock.
  isInline: false,
  // The open by the person that goes on, or undefined. A newer open, a close of its tab, a close of the pane, and a load of a
  // different conversation end it.
  opening: undefined as Opening | undefined,
  // The count of the shows and the views by the agent, for each document. The number `unread` of a tab can come again after a
  // read, and this count cannot: it says that a document is a newer delivery than the one that the person opened.
  shows: {} as Record<string, number>,
  // Whether the last open of the pane was asked for: /sidecar or the action `open_pane`. On the main screen only an open
  // that was asked for keeps its seat above the prompt.
  isAsked: false,
  // Whether the last open of the pane asked for the dock, and not for the full window.
  isForDock: false,
  // Whether the last draw of the pane was above the prompt of the main screen, with an open that nobody asked for.
  isUnasked: false,
  // The parts of the document that the pane drew last, from the top: the key of the ruler of the part, the empty rows
  // above it, and for a section of the source, its first line and its heading. The selector has no parts.
  parts: [] as { key: string; gap: number; line?: number; heading?: string }[],
}

// The rows of each part of a document, by the key of its ruler. A ruler posts only when its rows change, so the pane
// keeps the last post of each ruler. The key of a ruler is the place of its part, so a ruler stays at a change of the tab:
// a new ruler would post, and the draw of that post comes between two moves of a drag.
export const partRows = new Map<string, number>()

// The kept target of a place: the tab, the first line of the target section, and the text of the tab at the call.
// The path is empty when no target is kept. Until the target ends, each draw puts the view at the target.
export const target = { path: '', line: 0, text: '' }

// Change the kept target as the event asks (`targetAfter`).
export function changeTarget(event: TargetEvent) {
  Object.assign(target, targetAfter(target, event))
}

// The band above the prompt. `hasNotice`: its last draw had the line "New to read". `isBare`: it draws its lines with no
// button, so that a press with the keyboard gives the keys back to the prompt before the full window opens.
export const band = { hasNotice: false, isBare: false }

// Whether the terminal has the fullscreen layout, from the last draw of the band. Undefined before that draw. Whether a
// person is at the prompt (`session.start`).
export const screen = { isFullscreen: undefined as boolean | undefined, isInteractive: true }

// The key of the search field of the selector, and of the hidden stop that stays while the ring is on the field and the field is gone.
export const SEARCH = 'search'

// The search of the selector. Each open of the selector starts it empty. `text` is the text of the field, the filter.
// `shown` is the value that the pane draws. Claude Code replaces the text of a field only when the drawn value changes,
// and two draws in one frame are one frame. Typing does not change `shown`, so a late draw does not take back a key.
// Claude Code empties the field at Enter: after an Enter that opens nothing, `shown` is empty, and FIELD_MS later it is
// the text, so the field shows the text again.
export const search = { text: '', shown: '' }
export const FIELD_MS = 100

// The keys. The pane has two hidden stops of the focus ring of Claude Code, `keys-tabs` and `keys-rows`, and the search field.
// Tab moves the ring: the tab row, the field, the rows, the close mark of the pane. `ring` is the stop that the ring is on,
// from the `ui.focus` hook, and none when the pane does not have the keyboard. The place of the keys follows
// from it (placeNow). So the person sees one mark: the mark of the mod or the ring. `keys-rows` stays drawn while
// the ring is on it, so the ring is never on a stop that is gone. `mark` is the tab that the keys chose
// (a path, or SELECTOR), and `row` the row of the selector.
export const keys = {
  ring: '' as '' | 'keys-tabs' | 'keys-rows' | typeof SEARCH,
  // The number of the last drag of the tab row whose press work ran. The row numbers its drags on from it.
  drags: 0,
  // The place of the keys at the last look, to see when it changes.
  place: '' as '' | 'tabs' | 'field' | 'rows',
  mark: '',
  row: 0,
  // When true, the next draw moves the selector so that the row `row` is completely in view.
  isRowWanted: false,
  // Whether the tab row shows the mark. A click gives the keys to the tab row with no mark. A key that the mod uses, and a
  // move of the ring onto a stop of the mod that no click made (the focus chord, Tab), show it. `isClickTaking`: during
  // the press work of a click that asked for the keyboard, the next move of the ring comes from it.
  isMarkShown: false,
  isClickTaking: false,
}
// The count of the keys that the hook handled from each stop of the full window.
export const handledKeys = new Map<string, number>()

// Move the view by `by` rows, within the rows of the document. Only the person moves the view so: a kept target ends.
export function moveView(viewRows: number, by: number) {
  changeTarget({ kind: 'end' })
  tops.set(drawn.view, movedTop(tops.get(drawn.view) ?? 0, drawn.contentRows, viewRows, by))
}

// The pure functions of the sidecar part, and the first module of the shared library (helpers.ts, list.ts, replies.ts).
// It imports no module, so code of another harness can use it.

// Claude Code keeps one transcript folder for each project path. The
// documents of a project go in the folder of that name below `sidecar`.
export function documentFolderOf(transcriptPath: string) {
  const folder = transcriptPath.replace(/^(.*[\\/])projects([\\/][^\\/]+)[\\/].*$/, '$1sidecar$2')
  if (folder === transcriptPath) throw new Error(`sidecar: no project folder in ${transcriptPath}`)
  return folder
}

// A fence: 3 or more backticks or tildes after blank characters of any count, so that a fence in a list item stays a
// fence. A fence closes only at a fence of the same character that is at least as long, with nothing after it but
// blank characters. This is the fence rule of mermaid-render (`fence` and the close check in its hooks/model.ts).
const FENCE = /^\s*(`{3,}|~{3,})(.*)$/s

// For each line, whether it is a fence or a line in a code block. A code block with no closing fence goes to the end.
export function codeLinesOf(lines: string[]) {
  let open: { char: string; length: number } | undefined
  return lines.map(line => {
    const fence = FENCE.exec(line)
    if (open === undefined) {
      if (fence) open = { char: (fence[1] as string)[0] as string, length: (fence[1] as string).length }
      return fence !== null
    }
    const run = fence?.[1] as string | undefined
    if (run !== undefined && run[0] === open.char && run.length >= open.length && /^\s*$/.test(fence?.[2] as string)) open = undefined
    return true
  })
}

// A fullscreen terminal docks a pane beside the chat from this width: Claude Code seats the pane there, and Pi splits
// its screen into the chat and the pane.
export const DOCK_COLUMNS = 110

// Whether a fullscreen terminal of `columns` columns has room for the pane beside the chat.
export function hasDockRoom(columns: number) {
  return columns >= DOCK_COLUMNS
}

// A heading of the drawing: at most 3 spaces, 1 to 6 `#`, then a space or the end of the line. A closing run of `#` after
// a space is not text of the heading. This is the heading rule of mermaid-render (`heading` in its hooks/model.ts).
const HEADING = /^ {0,3}(#{1,6})(?: (.*))?$/
// A quote. The drawing has an empty row between a quote and a heading below it.
const QUOTE = /^ {0,3}>/

// The text of a heading line: the text of the source with no `#` marks and no spaces at its ends. The marks of the text
// stay. Undefined for each other line.
export function headingOf(line: string) {
  const title = HEADING.exec(line)
  return title ? (title[2] ?? '').replace(/(?:^| +)#+ *$/, '').trim() : undefined
}

// A part of a document: the lines from `start` (a line index) to the start of the next section.
// `heading` is the text of its first line, or undefined for the lines above the first heading.
// A tight heading is directly below a block of text that does not start with a quote: the drawing has no empty row above it.
export type Section = { start: number; heading?: string; isTight: boolean }

// The sections of the lines of a document. `isCode` gives for each line whether it is in a code block: a heading there
// is text. The first section is the lines above the first heading: it has no lines when the first line is a heading.
export function sectionsOf(lines: string[], isCode: boolean[]) {
  const sections: Section[] = [{ start: 0, isTight: false }]
  // The first line after the last heading, and the last blank line.
  let from = 0
  let blank = -1
  lines.forEach((line, at) => {
    const heading = isCode[at] ? undefined : headingOf(line)
    if (heading === undefined) {
      if (line.trim() === '') blank = at
      return
    }
    const first = Math.max(from, blank + 1)
    sections.push({ start: at, heading, isTight: first < at && !QUOTE.test(lines[first] as string) })
    from = at + 1
  })
  return sections
}

// A place of a call of the tools `show` and `view`: a heading or a line.
export type Place = { heading: string } | { line: number }

// The section of a place: the first section with the heading `heading`, or the section that has the line `line`
// (from 1). -1 when no section has that heading.
export function targetOf(sections: Section[], place: Place) {
  if ('heading' in place) return sections.findIndex(one => one.heading === place.heading)
  return sections.findLastIndex(one => one.start <= place.line - 1)
}

// The place procedure of the tools `show` and `view`, the same in each harness.
// The facts of a document for the check of a place (`placeError` of replies.ts): its line count and its headings.
export function documentFactsOf(text: string) {
  const lines = text.split(/\r?\n/)
  const sections = sectionsOf(lines, codeLinesOf(lines))
  return { lineCount: lines.length, headings: sections.map(one => one.heading), sections }
}

// The kept target of a place that the text has (its check gave ''), and the section of the place for the words of the
// reply (`placeWords` of replies.ts). The caller writes the target.
export function placeTargetOf(path: string, text: string, place: Place) {
  const { sections } = documentFactsOf(text)
  const section = sections[targetOf(sections, place)] as Section
  const event: TargetEvent = { kind: 'place', path, line: section.start, text }
  return { event, section }
}

// The first row of each part of a drawing, from the empty rows above each part (`gaps`) and the rows of each part.
// Undefined when a part has no measure.
export function startsOf(gaps: number[], rows: (number | undefined)[]) {
  const starts: number[] = []
  let row = 0
  for (const [at, gap] of gaps.entries()) {
    const height = rows[at]
    if (height === undefined) return undefined
    starts.push(row + gap)
    row += gap + height
  }
  return starts
}

// One page keeps two rows of the page before it.
export function pageOf(viewRows: number) {
  return Math.max(1, viewRows - 2)
}

// A title is one line of text. A control character (a line break, a tab character, an escape sequence) breaks the tab
// row, and a line or paragraph separator (U+2028, U+2029) has no width on the screen.
export function isOneLine(title: string) {
  return !/[\p{Cc}\u2028\u2029]/u.test(title)
}

export function isDocument(path: string) {
  return /^(?:\/|[A-Za-z]:[\\/])/.test(path) && /\.md$/i.test(path)
}

// A value from a file that a person can edit (the store, the transcript) has the form of a tab: the path of a document and a title.
function isTabShape(one: { path?: unknown; title?: unknown } | null | undefined) {
  return typeof one?.path === 'string' && typeof one.title === 'string' && isDocument(one.path)
}

// A value from the store of a harness has the form of an entry: the form of a tab, and the time of its last show.
export function isEntryShape(one: { path?: unknown; title?: unknown; shown?: unknown } | null | undefined) {
  return isTabShape(one) && typeof one?.shown === 'number'
}

// The Path column: `~` for the home folder, else the complete path. The path keeps its separators.
export function placeOf(path: string, home: string | undefined) {
  if (!home || !path.startsWith(home) || !/[\\/]/.test(path.charAt(home.length))) return path
  return `~${path.slice(home.length)}`
}

// The search of the selector keeps a row when a text that the row shows contains the search text, with no difference
// between upper and lower case. The search text is not a pattern, and its spaces count.
export function isMatch(shown: string[], text: string) {
  const wanted = text.toLowerCase()
  return shown.some(one => one.toLowerCase().includes(wanted))
}

// The local date and time, to the minute.
export function dateOf(time: number) {
  const at = new Date(time)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`
}

// The tab that comes into view when the tab `path` goes: the next tab on its right that stays, else on its left.
export function neighborOf(before: { path: string }[], after: { path: string }[], path: string) {
  const index = before.findIndex(one => one.path === path)
  const stays = new Set(after.map(one => one.path))
  return [...before.slice(index + 1), ...before.slice(0, index).reverse()].find(one => stays.has(one.path))?.path ?? ''
}

// A short hash of a text, to tell two drawings apart.
export function hashOf(text: string) {
  let hash = 0x811c9dc5
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193)
  return hash >>> 0
}

// The tab state. Each function takes the state and gives the state after the change. A list is in the order of the row.

// A rename: the entry of `path` gets the title `title`.
export function renamedIn<T extends { path: string; title: string }>(list: T[], path: string, title: string) {
  return list.map(one => (one.path === path ? { ...one, title } : one))
}

// A move of the tab `path` to the position `to` (from 0). A tab at a place `at` where `canMove` is false stays.
export function movedIn<T extends { path: string }>(list: T[], path: string, to: number, canMove: (at: number) => boolean) {
  const at = list.findIndex(one => one.path === path)
  if (!canMove(at)) return list
  const rest = list.filter(one => one.path !== path)
  return [...rest.slice(0, to), list[at] as T, ...rest.slice(to)]
}

// A close of the tab `gone`: the tabs that stay, and the tab in view after it. The close of the tab in view shows its
// neighbor (`neighborOf`).
export function closedIn<T extends { path: string }>(list: T[], shown: string, gone: string) {
  const after = list.filter(one => one.path !== gone)
  return { list: after, shown: gone === shown ? neighborOf(list, after, gone) : shown }
}

// The tabs after a restart: the kept tabs whose file can be read (`found`), and the tab in view, or its neighbor when its
// tab did not come back.
export function restoredIn<T extends { path: string }>(kept: T[], found: T[], shown: string) {
  return { list: found, shown: found.some(one => one.path === shown) ? shown : neighborOf(kept, found, shown) }
}

// The state of the tabs with the marks of the person: unread, finished, and the versions before a document. Each function
// takes the tabs and gives the tabs after the change. It gives `list` itself when nothing changes.

// A tab. `unread` is there while the person did not read the document: the number of its last show, so the highest number is
// the newest. `isFinished`: the request of the plan is done. `versions`: the paths of the versions before it, the oldest
// first. `old`: the path of the version of `versions` that the tab shows in the place of its document.
export type ReadTab = { path: string; title: string; unread?: number; isFinished?: true; versions?: string[]; old?: string }

// A value from a file that a person can edit has the form of a `ReadTab`. A tab that an older Sidecar kept has it too.
export function isReadTab(one: ReadTab | null | undefined) {
  return isTabShape(one) && ['number', 'undefined'].includes(typeof one?.unread) && [true, undefined].includes(one?.isFinished) &&
    (one?.versions === undefined || (Array.isArray(one.versions) && one.versions.length > 0 && one.versions.every(isDocument))) && (one?.old === undefined || one.versions?.includes(one.old) === true)
}

// The tabs with the fields `fields` in the tab `path`. A field that is undefined goes.
function changedIn(list: ReadTab[], path: string, fields: Partial<Record<keyof ReadTab, unknown>>) {
  return list.map(one => (one.path === path ? (Object.fromEntries(Object.entries({ ...one, ...fields }).filter(([, value]) => value !== undefined)) as ReadTab) : one))
}

function nextUnread(list: ReadTab[]) {
  return Math.max(0, ...list.map(one => one.unread ?? 0)) + 1
}

// The version that a new document replaces: the path of its file, and whether that file can be read now.
export type Replaced = { path: string; isReadable: boolean }

// A show by an agent: the tab of `doc` is unread. The document takes the place of the tab `replaces`, and keeps the path of
// that version when its file can be read: a link to a lost file would open nothing. With no such tab, an open tab keeps its
// place and a new tab comes at the right end. A document that replaces itself is a rewrite of its file: it gets no version.
// A finished document stays finished. A new version is a different document, and starts with no such mark.
export function shownTabIn(list: ReadTab[], doc: { path: string; title: string }, replaces?: Replaced): ReadTab[] {
  const was = list.find(one => one.path === doc.path)
  const before = list.find(one => one.path === replaces?.path)
  const known = [...(was?.versions ?? []), ...(before?.versions ?? []), ...(replaces ? [replaces.path] : [])]
  const versions = [...new Set(known)].filter(one => one !== doc.path && (one !== replaces?.path || replaces.isReadable))
  const tab: ReadTab = {
    path: doc.path, title: doc.title, unread: nextUnread(list),
    ...(was?.isFinished ? { isFinished: true } : {}),
    ...(versions.length > 0 ? { versions } : {}),
  }
  const place = before ?? was
  return place ? list.flatMap(one => (one === place ? [tab] : one === was ? [] : [one])) : [...list, tab]
}

// A `view` by an agent: the tab `path` is unread, and shows its document, not a version before it. An edit of the file
// changes no tab.
export function unreadIn(list: ReadTab[], path: string) {
  return changedIn(list, path, { unread: nextUnread(list), old: undefined })
}

// The person opens the document `doc`, from its tab, the band or the "+" list: the tab is read. An open tab keeps its
// place. A document with no tab gets one at the right end.
export function openedIn(list: ReadTab[], doc: { path: string; title: string }): ReadTab[] {
  const tab = list.find(one => one.path === doc.path)
  if (!tab) return [...list, { path: doc.path, title: doc.title }]
  return tab.unread === undefined ? list : changedIn(list, doc.path, { unread: undefined })
}

// The person scrolls, presses, drags, uses a key of Sidecar or types in the prompt: the document in view (`shown`) is
// read, when `isOnScreen`: at least one row of its present text was drawn, and the person sees that draw. A draw of the text
// before a change of the file does not count.
export function seenIn(list: ReadTab[], shown: string, isOnScreen: boolean) {
  const tab = list.find(one => one.path === shown)
  return tab && isOnScreen ? openedIn(list, tab) : list
}

// The tab `path` shows its version `version`, or its document again when `version` is its own path.
export function versionIn(list: ReadTab[], path: string, version: string) {
  return changedIn(list, path, { old: version === path ? undefined : version })
}

// The file of the version `version` is gone: the version leaves the versions of the tab `path`. The version that the tab shows
// stays, because its text is on the screen.
export function withoutVersion(list: ReadTab[], path: string, version: string) {
  const tab = list.find(one => one.path === path)
  const versions = tab?.versions?.filter(one => one !== version || one === tab.old) ?? []
  return changedIn(list, path, { versions: versions.length > 0 ? versions : undefined })
}

// The file that a tab shows: its document, or the version that the person opened.
export function fileOf(tab: ReadTab) {
  return tab.old ?? tab.path
}

// The path of the tab that has the document `path`, also as a version before its document, else `path`. A row of a task list
// can still name the version before.
export function tabPathOf(list: ReadTab[], path: string) {
  return (list.find(one => one.path === path) ?? list.find(one => one.versions?.includes(path)))?.path ?? path
}

// A read of the lists: the tabs of the plans `finished` get the mark, and the tabs of the plans `open` lose it. Each other
// tab keeps its mark, so an empty list or a failed read changes nothing.
export function finishedIn(list: ReadTab[], { finished, open }: { finished: string[]; open: string[] }) {
  const isOf = (one: ReadTab, plans: string[]) => plans.some(plan => tabPathOf(list, plan) === one.path)
  const changed = list.filter(one => (one.isFinished ? isOf(one, open) : isOf(one, finished) && !isOf(one, open)))
  return changed.reduce((all, one) => changedIn(all, one.path, { isFinished: one.isFinished ? undefined : true }), list)
}

// The tabs that stay: a finished tab leaves when it is read and is not the tab in view (`shown`). Call it after each change
// of the tabs and of the tab in view.
export function stayingIn(list: ReadTab[], shown: string) {
  const stays = list.filter(one => !one.isFinished || one.unread !== undefined || one.path === shown)
  return stays.length === list.length ? list : stays
}

// The scroll and target math of the pane, of the full window, and of the band.

// The last row that can be the first row in view: 0 when the document fits.
export function lastTopOf(contentRows: number, viewRows: number) {
  return Math.max(0, contentRows - viewRows)
}

// The first row in view after a move of `by` rows from `top`, within the rows of the document.
export function movedTop(top: number, contentRows: number, viewRows: number, by: number) {
  const last = contentRows - viewRows
  return Math.max(0, Math.min(last, Math.min(top, last) + by))
}

// The first row of a task list in the band after a scroll of `by` rows from `top`: `rows` rows in a body of `lines`
// lines. A list that fits does not scroll. In the last part, the line `↑ n more` takes 1 line, so the last first row
// leaves `lines - 1` rows. A body of less than 3 lines has no line `↑ n more` (`partFrom` of list.ts). The bounds apply at
// each scroll, so a scroll back from an end moves at once.
export function listTopAfter(top: number, rows: number, lines: number, by: number) {
  return rows <= lines ? 0 : movedTop(top, rows, lines < 3 ? lines : lines - 1, by)
}

// The rows of one scroll step. Only the wheel gives a pointer: it moves the rows that it asks for. A page key asks for the
// rows of the window, and the view moves one page. Home and End ask for all rows of the pane, and the view moves to an end.
// `asked` is the rows of the pane and of its window that the scroll gives, and `last` the last first row of the document.
export function scrollStep(by: number, hasPointer: boolean, asked: { contentRows: number; bodyRows: number }, viewRows: number, last: number) {
  const rows = Math.abs(by)
  const step = hasPointer ? rows : rows >= asked.contentRows ? last : rows >= asked.bodyRows ? pageOf(viewRows) : rows
  return Math.sign(by) * step
}

// The first row of the last part of the parts down to a target, from the empty rows above each part and the rows of
// each part. Undefined with no part, or when a part has no measure.
export function targetTopOf(gaps: number[], rows: (number | undefined)[]) {
  const starts = startsOf(gaps, rows)
  return starts && starts.length > 0 ? starts[starts.length - 1] : undefined
}

// The headings whose first row is in the view from `top`, and whether the view cuts a part at its top or at its bottom.
// Undefined when a part has no measure.
export function screenOf(parts: { gap: number; rows?: number; heading?: string }[], top: number, viewRows: number) {
  const starts = startsOf(parts.map(one => one.gap), parts.map(one => one.rows))
  if (!starts) return undefined
  const bottom = top + viewRows
  const ends = parts.map((one, at) => (starts[at] as number) + (one.rows as number))
  return {
    headings: parts.flatMap((one, at) => (one.heading && (starts[at] as number) >= top && (starts[at] as number) < bottom ? [one.heading] : [])),
    isCutAtTop: starts.some((start, at) => start < top && (ends[at] as number) > top),
    isCutAtBottom: starts.some((start, at) => start < bottom && (ends[at] as number) > bottom),
  }
}

// The lines of each row of the "+" list, and the first row of the row `index`. The search field, the header and the line are
// the first three rows. The list has two groups, and the name of a group has one line above its first row. `openCount` is the
// count of the open documents among the rows.
export const ROW_LINES = 3
export function rowStartOf(index: number, openCount: number) {
  const names = openCount > 0 && index >= openCount ? 2 : 1
  return 3 + names + index * ROW_LINES
}

// The count of the lines of the list with `count` rows in groups.
export function listLinesOf(count: number, openCount: number) {
  return count === 0 ? 3 : rowStartOf(count - 1, openCount) + ROW_LINES
}

// The first row in view that shows the row `row` completely, from the first row in view `top`.
export function rowTopOf(top: number, row: number, viewRows: number, openCount: number) {
  const start = rowStartOf(row, openCount)
  return Math.max(Math.min(top, start), start + ROW_LINES - viewRows)
}

// The row that the keys choose after a scroll: the row `row` when it is completely in view, else the first row that is
// completely in view when the row went out above, or the last one when it went out below. `count` rows show.
export function rowInViewOf(count: number, top: number, viewRows: number, row: number, openCount: number) {
  const startOf = (index: number) => rowStartOf(index, openCount)
  const shown = Array.from({ length: count }, (_, index) => index).filter(index => startOf(index) >= top && startOf(index) + ROW_LINES <= top + viewRows)
  if (shown.length === 0 || shown.includes(row)) return row
  return startOf(row) < top ? (shown[0] as number) : (shown[shown.length - 1] as number)
}

// The kept target of a place: the tab, the first line of the target section, and the text of the tab at the call. The path
// is empty when no target is kept.
export type Target = { path: string; line: number; text: string }

// The events that change the kept target:
// - `place`: a call with a place keeps a new target. Each call is a new request, also for the same target.
// - `text`: the text of the tab `path` is now `text`. A different text ends the target of that tab.
// - `select`: the tab `path` comes into view. `wasTarget` is whether `path` was the tab of the target before the
//   read of the tab in view, and `shown` was the tab in view. A different tab ends the target, also a return to the tab
//   of the target from a different tab. `shown` counts only when `wasTarget` is true. The caller compares before the
//   read: a newer target that a call keeps during the read stays.
// - `end`: the person moved the view, a call with no place, an open of the selector, or a place that became wrong.
export type TargetEvent =
  | { kind: 'place'; path: string; line: number; text: string }
  | { kind: 'text'; path: string; text: string }
  | { kind: 'select'; path: string; wasTarget: boolean; shown: string }
  | { kind: 'end' }

// The kept target after the event. The result is `target` itself when the event does not change it.
export function targetAfter(target: Target, event: TargetEvent): Target {
  const ended = { ...target, path: '' }
  switch (event.kind) {
    case 'place': return { path: event.path, line: event.line, text: event.text }
    case 'text': return target.path !== event.path || target.text === event.text ? target : ended
    case 'select': return !event.wasTarget || event.path !== event.shown ? ended : target
    default: return ended
  }
}

// Whether a draw of the tab `path` with the text `text` goes to the kept target. A draw with a different text started
// before the change of the text, which ended the target.
export function isTargetOf(target: Target, path: string, text: string) {
  return target.path === path && target.text === text
}

// The "+" list.

// The documents of the project that are not an open tab.
export function closedOf<T extends { path: string }>(documents: T[], tabs: { path: string }[]) {
  const open = new Set(tabs.map(one => one.path))
  return documents.filter(one => !open.has(one.path))
}

// A cell of the "+" list as the list shows it: each control character shows as its escape, as "\n" for a
// line break and "\u0085" for U+0085. JSON gives no escape for U+007F to U+009F. A path can contain a control character,
// and a row keeps its lines. The search finds the text as it shows.
export function shownCell(text: string) {
  return text.replace(/\p{Cc}/gu, one => {
    const json = JSON.stringify(one).slice(1, -1)
    return json !== one ? json : `\\u${(one.codePointAt(0) as number).toString(16).padStart(4, '0')}`
  })
}

// The columns of the "+" list: the title takes `titleShare` percent of the width, the date `date`
// columns, and the path the rest. `gap` columns are between two columns.
export const SELECTOR_COLUMNS = { titleShare: 30, date: 16, gap: 2 }

// The widths of the 3 columns of the list in `width` columns. Each column has at least 1 column.
export function selectorWidthsOf(width: number) {
  const title = Math.max(1, Math.floor((width * SELECTOR_COLUMNS.titleShare) / 100))
  return [title, Math.max(1, width - title - SELECTOR_COLUMNS.date - 2 * SELECTOR_COLUMNS.gap), SELECTOR_COLUMNS.date]
}

// The chosen row of the list after a move of `by` rows, of `count` rows.
export function rowAfter(row: number, by: number, count: number) {
  return Math.max(0, Math.min(count - 1, row + by))
}

// The rows of the list that the search text `text` keeps, each with the texts that it shows: the title, the path, and the
// date. `homes` gives the home folder of Unix and of Windows: a path with a drive uses the home folder of Windows.
export function closedRowsOf(choices: { path: string; title: string; shown: number }[], homes: { unix: string | undefined; windows: string | undefined }, text: string) {
  const rows = choices.map(one => ({
    path: one.path,
    cells: [one.title, placeOf(one.path, /^[A-Za-z]:/.test(one.path) ? homes.windows : homes.unix), dateOf(one.shown)].map(shownCell),
  }))
  return rows.filter(row => isMatch(row.cells, text))
}

// The documents of the project for the "+" list: the open tabs, then the finished and closed documents, each group in the
// order of `documents`.
export function documentsOf<T extends { path: string }>(documents: T[], tabs: { path: string }[]) {
  const closed = closedOf(documents, tabs)
  return [...documents.filter(one => !closed.includes(one)), ...closed]
}

// The rows of the "+" list that the search text `text` keeps (`closedRowsOf`), and whether each document is open and unread.
export function documentRowsOf(documents: { path: string; title: string; shown: number }[], tabs: ReadTab[], homes: { unix: string | undefined; windows: string | undefined }, text: string) {
  return closedRowsOf(documentsOf(documents, tabs), homes, text).map(row => {
    const tab = tabs.find(one => one.path === row.path)
    return { ...row, isOpen: tab !== undefined, isUnread: tab?.unread !== undefined }
  })
}

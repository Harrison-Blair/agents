// The task-line rules of the ledger, and the count of the tasks of a plan. This module has no Claude Code part.
// The module of the show handler of the sidecar part imports the count.

export type Mark = 'open' | 'doing' | 'done'
export type Row = { level: number; mark: Mark; text: string; note: string }
export type List = { path: string; file: string; name: string; rows: Row[] }

// A task line: 2 spaces for each level, then `- [M] text`. M is a space, x, X, or ~.
// The flag s lets `.` match a carriage return in the line: it draws as a space.
const TASK = /^((?:  )*)- \[([ xX~])\] (.+)$/s
// A heading: one #, one or more spaces, and text.
const HEADING = /^# +(\S.*)$/s
// A list file: a name that ends with .md in upper or lower case and does not start with a dot. The flag s lets `.` match a carriage return.
const LIST_FILE = /^[^.].*\.md$/is
// The last " :: " divides the text and the note.
const NOTE = ' :: '
// The longest name in the top line, in characters.
const NAME_CHARACTERS = 24

// Each control character draws as one space. A tab is a control character.
function clean(text: string) {
  return text.replace(/\p{Cc}/gu, ' ')
}

export function isListFile(name: string) {
  return LIST_FILE.test(name)
}

// The list of the file, or undefined when the file has no task line.
export function parse(path: string, file: string, text: string): List | undefined {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const rows: Row[] = []
  let name: string | undefined
  for (const line of lines) {
    const heading = HEADING.exec(line)
    if (heading && name === undefined) name = heading[1]
    const task = TASK.exec(line)
    if (!task) continue
    const [, indent, box, body] = task as unknown as [string, string, string, string]
    const at = body.lastIndexOf(NOTE)
    rows.push({
      level: indent.length / 2,
      mark: box === ' ' ? 'open' : box === '~' ? 'doing' : 'done',
      text: clean(at < 0 ? body : body.slice(0, at)),
      note: clean(at < 0 ? '' : body.slice(at + NOTE.length)),
    })
  }
  if (rows.length === 0) return undefined
  return { path, file, name: clean(name ?? file.replace(/\.md$/i, '')), rows }
}

// A task line of a plan: optional spaces, a list mark, one space, a box, and a space or the end of the line.
// A line that starts a fence of three backticks or tildes opens or closes a code block. A task line in a code block does not count.
const PLAN_TASK = /^ *[-*+] \[([ xX])\]( |$)/
const FENCE = /^ *(```|~~~)/

// The count of the task lines of a plan, and of its open task lines.
export function planTasks(text: string) {
  let isCode = false
  let tasks = 0
  let open = 0
  for (const line of text.split(/\r?\n/)) {
    if (FENCE.test(line)) isCode = !isCode
    const box = isCode ? undefined : PLAN_TASK.exec(line)?.[1]
    if (box === undefined) continue
    tasks += 1
    if (box === ' ') open += 1
  }
  return { tasks, open }
}

// The lists in the sequence of their file names, by character code.
export function byFile(lists: List[]) {
  return [...lists].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
}

// The text of a name in the top line: the name, cut after 24 characters, and the count of the first level.
export function labelOf(list: List) {
  const chars = [...list.name]
  const name = chars.length > NAME_CHARACTERS ? chars.slice(0, NAME_CHARACTERS).join('') + '…' : list.name
  const first = list.rows.filter(row => row.level === 0)
  return `${name} ${first.filter(row => row.mark === 'done').length}/${first.length}`
}

// The columns of the top line around the names: "╭─ " before them, " ── " between them, " ╮" after them.
const BEFORE = 3
const BETWEEN = 4
const AFTER = 2

// The width of a text in characters.
function charactersOf(text: string) {
  return [...text].length
}

// The cells of a text as Claude Code counts them above a dialog. Each value comes from a probe of the test kit
// of Claude Code 2.1.334 and 2.1.337. A count that is too high only cuts a text early.
// An emoji sequence is 2 cells. In another cluster, each character counts: 2 for a wide character, else 0 for a
// control or an invisible character, else 1. After the first character of a cluster, a mark that does not take
// space (as the accent in a decomposed é or the voicing mark in a decomposed が) and a Hangul vowel or final
// consonant count 0.
const CLUSTERS = new Intl.Segmenter()
const EMOJI = /^\p{RGI_Emoji}$/v
const WIDE =
  /[\u1100-\u115F\u17A4\u17D8\u2329\u232A\u2630-\u2637\u268A-\u268F\u2E3A\u2E80-\uA4CF\uA960-\uA97F\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{1B2FF}\u{1D300}-\u{1D376}\u{1F200}-\u{1F265}\u{1F93B}\u{1F946}\u{20000}-\u{3FFFD}\p{Emoji_Presentation}\p{Emoji_Modifier_Base}\p{Regional_Indicator}]/u
const INVISIBLE = /[[\p{Cc}\p{Default_Ignorable_Code_Point}]--[\uFFA0\uFFF0-\uFFF8\u{E0080}-\u{E00FF}\u{E01F0}-\u{E0FFF}]]/v
const JOINED = /[[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Mn}\p{Me}\u1160-\u11FF\uD7B0-\uD7FF]--[\u115F\u20E3\u3164\uFFA0\uFFF0-\uFFF8\u{E0080}-\u{E00FF}\u{E01F0}-\u{E0FFF}]]/v
function cellsOf(text: string) {
  let count = 0
  for (const { segment } of CLUSTERS.segment(text)) {
    if (EMOJI.test(segment)) {
      count += 2
      continue
    }
    let isFirst = true
    for (const one of segment) {
      count += !isFirst && JOINED.test(one) ? 0 : one === '\u2E3B' ? 3 : WIDE.test(one) ? 2 : INVISIBLE.test(one) ? 0 : 1
      isFirst = false
    }
  }
  return count
}

// The text cut to `width`: the first characters that fit with `…` after them, or the text when it fits.
function cutTo(text: string, width: number, widthOf: (text: string) => number = cellsOf) {
  if (widthOf(text) <= width) return text
  const chars = [...text]
  let count = 0
  while (count < chars.length && widthOf(chars.slice(0, count + 1).join('') + '…') <= width) count++
  return count === 0 && widthOf('…') > width ? '' : chars.slice(0, count).join('') + '…'
}

// The names that the top line shows, by index, the count of the hidden names, and the labels to draw.
// The names show from the first while they fit, then `+n`. The name in view takes the place of the last name that shows.
// When the name in view with its count and `+n` is wider than the top line, the name in view is cut more. It ends with `…`.
// `widthOf` gives the width of a label: in the band, its count of characters. `after` is the width after the names.
export function namesOf(labels: string[], view: number, columns: number, widthOf = charactersOf, after = AFTER) {
  const width = (shown: number[], hidden: number) =>
    BEFORE + shown.reduce((sum, index) => sum + widthOf(labels[index] ?? ''), 0) + BETWEEN * (shown.length - 1) +
    (hidden > 0 ? BETWEEN + `+${hidden}`.length : 0) + after
  const all = labels.map((_, index) => index)
  if (width(all, 0) <= columns) return { shown: all, hidden: 0, labels }
  for (let count = labels.length - 1; count > 1; count--) {
    const shown = all.slice(0, count)
    if (view >= count) shown[count - 1] = view
    if (width(shown, labels.length - count) <= columns) return { shown, hidden: labels.length - count, labels }
  }
  const hidden = labels.length - 1
  const over = width([view], hidden) - columns
  if (over <= 0) return { shown: [view], hidden, labels }
  const label = labels[view] as string
  const at = label.lastIndexOf(' ')
  const name = label.slice(0, at)
  const cut = [...labels]
  cut[view] = cutTo(name, widthOf(name) - over, widthOf) + label.slice(at)
  return { shown: [view], hidden, labels: cut }
}

// The list that a press on `+n` puts in view: the first hidden list after the list in view, else the first hidden list.
export function nextHidden(count: number, shown: number[], view: number) {
  const hidden = [...Array(count).keys()].filter(index => !shown.includes(index))
  return hidden.find(index => index > view) ?? hidden[0] ?? view
}

// The part of a long list that the body shows: the first row, the row after the last row,
// the line `↑ n more` (up > 0), and the line `↓ n more, m in progress` (down > 0).
type Part = { start: number; end: number; up: number; down: number; doing: number }

// The count of the rows in progress from `from` to `to`.
function doingIn(marks: Mark[], from: number, to: number) {
  return marks.slice(from, to).filter(mark => mark === 'doing').length
}

// The lines of the rows from `from` to `to`. A row uses the lines that `costs` gives, else 1 line.
function costIn(marks: Mark[], costs: number[], from: number, to: number) {
  return marks.slice(from, to).reduce((sum, _, at) => sum + (costs[from + at] ?? 1), 0)
}

// The row in focus: the first row in progress, else the first row that is not done, else the last row.
function focusOf(marks: Mark[]) {
  let focus = marks.indexOf('doing')
  if (focus < 0) focus = marks.findIndex(mark => mark !== 'done')
  if (focus < 0) focus = marks.length - 1
  return focus
}

// The part of the rows that a body of `lines` lines shows. A row uses the lines that `costs` gives, else 1 line.
// The lines `↑ n more` and `↓ n more` use 1 line each.
export function partOf(marks: Mark[], lines: number, costs: number[] = []): Part {
  const count = marks.length
  const cost = (from: number, to: number) => costIn(marks, costs, from, to)
  // The end of the rows from `start` that fit in `room` lines.
  const endOf = (start: number, room: number) => {
    let end = start
    while (end < count && cost(start, end + 1) <= room) end++
    return end
  }
  const part = (start: number, end: number, hasUp: boolean): Part => ({
    start, end, up: hasUp ? start : 0, down: count - end, doing: doingIn(marks, end, count),
  })
  if (cost(0, count) <= lines) return part(0, count, false)
  const focus = focusOf(marks)
  // The part from `start`, with the line `↑ n more` when `hasUp` and rows are above.
  const from = (start: number, hasUp: boolean) => {
    const up = hasUp && start > 0 ? 1 : 0
    if (cost(start, count) <= lines - up) return part(start, count, up > 0)
    return part(start, endOf(start, lines - up - 1), up > 0)
  }
  const shows = (one: Part) => one.start <= focus && focus < one.end
  // A small body loses parts until the row in focus shows: the rows above it, `↑ n more`, `↓ n more`.
  const fit = (start: number) => {
    for (let at = start; at <= focus; at++) {
      const one = from(at, true)
      if (shows(one)) return one
    }
    const one = from(focus, false)
    if (shows(one)) return one
    return { start: focus, end: focus + 1, up: 0, down: 0, doing: 0 }
  }
  // The body starts 2 rows above the row in focus. It starts 1 row above, or at that row, when that start shows more rows in progress.
  let best = fit(Math.max(0, focus - 2))
  for (const start of [focus - 1, focus]) {
    if (start < 0) continue
    const one = fit(start)
    if (doingIn(marks, one.start, one.end) > doingIn(marks, best.start, best.end)) best = one
  }
  // A body that shows the last row and has lines left starts at an earlier row.
  const used = cost(best.start, best.end) + (best.up > 0 ? 1 : 0) + (best.down > 0 ? 1 : 0)
  if (best.end === count && used < lines) {
    let start = count
    while (start > 0 && cost(start - 1, count) <= lines - 1) start--
    return part(start, count, true)
  }
  return best
}

// The texts of the lines `↑ n more` and `↓ n more, m in progress` of a part: '' for a line that the part does not have.
export function moreTexts(part: Part) {
  return {
    up: part.up > 0 ? `↑ ${part.up} more` : '',
    down: part.down > 0 ? `↓ ${part.down} more${part.doing > 0 ? `, ${part.doing} in progress` : ''}` : '',
  }
}

// The frame above a dialog. Claude Code counts each Text there as 1 row and 1 more row for each 40 cells.
// It refuses a tree of more than 12 rows: the top line, the bottom line, and a body of 10 rows.
// A line is at most 39 cells (1 row). A row with a note is at most 79 cells (2 rows).
const DIALOG_LINES = 10
const LINE_CELLS = 39
const NOTE_CELLS = 79
// The indent stops at 8 levels.
const DIALOG_LEVELS = 8

// A line of the body above a dialog: a task row, or the line `↑ n more` or `↓ n more`.
type DialogLine = { kind: 'row'; indent: string; mark: Mark; text: string; note: string } | { kind: 'more'; text: string }
// The frame above a dialog: the names of the top line with the name in view, `+n` or '', and the body.
type Dialog = { names: { label: string; isView: boolean }[]; more: string; body: DialogLine[] }

// The frame above a dialog for the lists, with the list at index `view` in view.
// A body line starts with "│ ". A task row has the indent, the mark (1 cell), and a space before the text, and "  " before the note.
export function dialogOf(lists: List[], view: number): Dialog {
  const { shown, hidden, labels } = namesOf(lists.map(labelOf), view, LINE_CELLS, cellsOf, 0)
  const list = lists[view] as List
  const rows = list.rows.map(row => {
    const indent = '  '.repeat(Math.min(row.level, DIALOG_LEVELS))
    const before = cellsOf(`│ ${indent}□ `)
    const note = row.note === '' ? '' : cutTo(row.note, NOTE_CELLS - before - 2)
    const room = note === '' ? LINE_CELLS - before : NOTE_CELLS - before - 2 - cellsOf(note)
    return { kind: 'row' as const, indent, mark: row.mark, text: cutTo(row.text, room), note }
  })
  const part = partOf(list.rows.map(row => row.mark), DIALOG_LINES, rows.map(row => (row.note === '' ? 1 : 2)))
  const more = moreTexts(part)
  const body: DialogLine[] = []
  if (more.up !== '') body.push({ kind: 'more', text: more.up })
  body.push(...rows.slice(part.start, part.end))
  if (more.down !== '') body.push({ kind: 'more', text: more.down })
  return { names: shown.map(at => ({ label: labels[at] as string, isView: at === view })), more: hidden > 0 ? `+${hidden}` : '', body }
}

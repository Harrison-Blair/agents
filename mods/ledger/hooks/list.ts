// The rules of a list of the ledger. This module has no Claude Code part.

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
export const NAME_CHARACTERS = 24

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

// The names that the top line shows, by index, the count of the hidden names, and the labels to draw.
// The names show from the first while they fit, then `+n`. The name in view takes the place of the last name that shows.
// When the name in view with its count and `+n` is wider than the top line, the name in view is cut more. It ends with `…`.
// The width of a label is its count of characters: the API of Claude Code has no function for the cells of a text.
export function namesOf(labels: string[], view: number, columns: number) {
  const width = (shown: number[], hidden: number) =>
    BEFORE + shown.reduce((sum, index) => sum + [...(labels[index] ?? '')].length, 0) + BETWEEN * (shown.length - 1) +
    (hidden > 0 ? BETWEEN + `+${hidden}`.length : 0) + AFTER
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
  const name = [...label.slice(0, at)]
  const cut = [...labels]
  cut[view] = name.slice(0, name.length - over - 1).join('') + '…' + label.slice(at)
  return { shown: [view], hidden, labels: cut }
}

// The list that a press on `+n` puts in view: the first hidden list after the list in view, else the first hidden list.
export function nextHidden(count: number, shown: number[], view: number) {
  const hidden = [...Array(count).keys()].filter(index => !shown.includes(index))
  return hidden.find(index => index > view) ?? hidden[0] ?? view
}

// The part of a long list that the body shows: the first row, the row after the last row,
// the line `↑ n more` (up > 0), and the line `↓ n more, m in progress` (down > 0).
export type Part = { start: number; end: number; up: number; down: number; doing: number }

// The part of the rows that a body of `lines` lines shows.
export function partOf(marks: Mark[], lines: number): Part {
  const count = marks.length
  const doingIn = (from: number, to: number) => marks.slice(from, to).filter(mark => mark === 'doing').length
  const part = (start: number, end: number, hasUp: boolean): Part => ({
    start, end, up: hasUp ? start : 0, down: count - end, doing: doingIn(end, count),
  })
  if (count <= lines) return part(0, count, false)
  // The row in focus: the first row in progress, else the first row that is not done, else the last row.
  let focus = marks.indexOf('doing')
  if (focus < 0) focus = marks.findIndex(mark => mark !== 'done')
  if (focus < 0) focus = count - 1
  // The part from `start`, with the line `↑ n more` when `hasUp` and rows are above.
  const from = (start: number, hasUp: boolean) => {
    const up = hasUp && start > 0 ? 1 : 0
    if (start + lines - up >= count) return part(start, count, up > 0)
    return part(start, start + lines - up - 1, up > 0)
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
    if (doingIn(one.start, one.end) > doingIn(best.start, best.end)) best = one
  }
  // A body that shows the last row and has lines left starts at an earlier row.
  const used = best.end - best.start + (best.up > 0 ? 1 : 0) + (best.down > 0 ? 1 : 0)
  if (best.end === count && used < lines) return part(count - lines + 1, count, true)
  return best
}

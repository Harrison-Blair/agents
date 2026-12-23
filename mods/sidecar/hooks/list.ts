// The task-line rules of the band, the plan that a list file names, the `## Tasks` section of a plan, the columns
// of the band, and the count of the tasks of a plan. This module has no Claude Code part. It imports only the library
// module helpers.ts (the fence rule and the heading rule), so code of another harness can use it.
// The module of the show handler of the sidecar part imports the count.
import { codeLinesOf, sectionsOf } from './helpers.ts'

export type Mark = 'open' | 'doing' | 'done' | 'hold'
// `agent`, `model` and `harness` are the note split for the columns of the band. `note` is the note for the box above a
// dialog: the note without the harness. `plan` is the path of the plan that an indented line below the row names.
// `isNested` is a row of such a plan. `isAgentLine` is a line that `agentLinesOf` adds for one more agent: it is no task.
// `isDoingLine` is such a line of a task in progress.
export type Row = { level: number; mark: Mark; text: string; note: string; agent: string; model: string; harness: string; plan?: string; isNested?: true; isAgentLine?: true; isDoingLine?: boolean }

// The mark of each state, its text in the column Status, and its style. Only the mark and the status have the color of the
// state. The name of a task has the text color. Only the name of a done task is struck through. In the box above a dialog,
// the note has the style of the name.
export const MARKS: Record<Mark, { glyph: string; status: string; color?: 'success' | 'warning'; bold: boolean; strikethrough: boolean; dimColor: boolean }> = {
  done: { glyph: '✔', status: 'done', color: 'success', bold: false, strikethrough: true, dimColor: false },
  doing: { glyph: '●', status: 'in-progress', color: 'warning', bold: true, strikethrough: false, dimColor: false },
  open: { glyph: '□', status: 'to-do', bold: false, strikethrough: false, dimColor: true },
  hold: { glyph: '–', status: 'on-hold', bold: false, strikethrough: false, dimColor: true },
}

type Hex = `#${string}`
// A color of the theme, or a hex color.
export type Color = 'success' | 'warning' | Hex

// The colors of a company: one color, or the stops of a gradient.
type Stops = [Hex, ...Hex[]]
const CLAUDE: Stops = ['#d97757']
const GPT: Stops = ['#7ad67a']

// The colors of each model family, for a dark background. The start of the name after the last "/" gives the family.
const FAMILIES: [RegExp, Stops][] = [
  [/^(?:claude|opus|sonnet|haiku|fable)/i, CLAUDE],
  [/^deepseek/i, ['#5c9dff']],
  [/^(?:gpt|codex[- ]?\d)/i, GPT],
  [/^gemini/i, ['#4c95ff', '#a884dc', '#e8747d']],
  [/^minimax/i, ['#f23a94', '#ff7045']],
  [/^muse/i, ['#2e98ff', '#b47bff']],
  [/^(?:(?:cursor-)?grok|composer)/i, ['#ffffff', '#8f96a3']],
  [/^mimo/i, ['#fff3e2', '#a8937a']],
  [/^glm/i, ['#e8f4ff', '#7f97b5']],
  [/^kimi/i, ['#3d97ff']],
  [/^qwen/i, ['#6f7dff']],
  [/^hy[- ]?\d/i, ['#00bcff']],
  [/^step[- ]?\d/i, ['#00a9ff']],
  [/^longcat/i, ['#29e154']],
  [/^beam/i, ['#dcef54']],
  [/^(?:amazon |aws-bedrock-)?ergo/i, ['#ff9900']],
]
// The colors of a harness: the colors of the models of its company.
const HARNESSES: [RegExp, Stops][] = [
  [/^claude code$/i, CLAUDE],
  [/^codex$/i, GPT],
]

export type List = { path: string; file: string; name: string; rows: Row[] }

// A task line: 2 spaces for each level, then `- [M] text`. M is a space, x, X, ~, or -.
// The flag s lets `.` match a carriage return in the line: it draws as a space.
const TASK = /^((?:  )*)- \[([ xX~-])\] (.+)$/s
// A heading: one #, one or more spaces, and text.
const HEADING = /^# +(\S.*)$/s
// A list file: a name that ends with .md in upper or lower case and does not start with a dot. The flag s lets `.` match a carriage return.
const LIST_FILE = /^[^.].*\.md$/is
// The last " :: " divides the text and the note.
const NOTE = ' :: '
// The longest name in the top line, in characters.
const NAME_CHARACTERS = 24
// A note that ends with a group "(model, harness)" or "(model)": the text before the last group is the agent.
const GROUP = /^(.*)\(([^()]*)\)$/s
// The line of a list file that names a plan: "plan: " in any case, then an absolute path that ends with .md.
const PLAN_LINE = /^plan: (.+)$/i
// The same line with an indent names the plan of the nearest task row above it.
const ROW_PLAN_LINE = /^\s+plan: (.+)$/i
const ABSOLUTE = /^(?:\/|[A-Za-z]:[\\/])/
const MARKDOWN = /\.md$/i
// The first line of the task section of a plan, and a heading of level 1 or 2 that ends the section.
const TASKS_HEADING = '## Tasks'
const SECTION_END = /^ {0,3}#{1,2}(?:[ \t]|$)/

// Each control character draws as one space. A tab is a control character.
function clean(text: string) {
  return text.replace(/\p{Cc}/gu, ' ')
}

export function isListFile(name: string) {
  return LIST_FILE.test(name)
}

// The lines of a text, with no byte order mark. A line ends at LF or CRLF.
function linesOf(text: string) {
  return text.replace(/^\uFEFF/, '').split(/\r?\n/)
}

// The agent, the model and the harness of a note, and the note without the harness. A note that ends with a group with
// text in it gives the text before the last group as the agent. The text after the last comma of the group is the
// harness, and the text before it is the model. Each other note is the agent.
function splitNote(note: string) {
  const [, before, group] = (GROUP.exec(note) ?? ['', '', '']) as [string, string, string]
  if (group.trim() === '') return { note, agent: note, model: '', harness: '' }
  const comma = group.lastIndexOf(',')
  const model = comma < 0 ? group : group.slice(0, comma)
  return { note: `${before}(${model})`, agent: before.trim(), model: model.trim(), harness: comma < 0 ? '' : group.slice(comma + 1).trim() }
}

// The row of a task line, or undefined for each other line. A line whose text is blank after the note split and the
// clean of control characters is no task line.
function rowOf(line: string): Row | undefined {
  const task = TASK.exec(line)
  if (!task) return undefined
  const [, indent, box, body] = task as unknown as [string, string, string, string]
  const at = body.lastIndexOf(NOTE)
  const note = clean(at < 0 ? '' : body.slice(at + NOTE.length))
  const text = clean(at < 0 ? body : body.slice(0, at))
  if (text.trim() === '') return undefined
  return {
    level: indent.length / 2,
    mark: box === ' ' ? 'open' : box === '~' ? 'doing' : box === '-' ? 'hold' : 'done',
    text,
    ...splitNote(note),
  }
}

// The path in a line of the form `form`: an absolute path that ends with .md, else undefined.
function planIn(line: string, form: RegExp) {
  const path = form.exec(line)?.[1]
  return path !== undefined && ABSOLUTE.test(path) && MARKDOWN.test(path) ? path : undefined
}

// The path of the plan that a list file names: the first line "plan: <path>" with an absolute path that ends with .md.
export function planOf(text: string) {
  for (const line of linesOf(text)) {
    const path = planIn(line, PLAN_LINE)
    if (path !== undefined) return path
  }
  return undefined
}

// The `## Tasks` section of a plan, by line index: `start` is the line `## Tasks`, `end` the line after the section.
// The section starts at the first line `## Tasks` outside a code block. It ends at the next heading of level 1 or 2
// outside a code block, else at the end of the text.
export function sectionOf(text: string): { start: number; end: number } | undefined {
  const lines = linesOf(text)
  const isCode = codeLinesOf(lines)
  const start = lines.findIndex((line, at) => !isCode[at] && line === TASKS_HEADING)
  if (start < 0) return undefined
  const end = lines.findIndex((line, at) => at > start && !isCode[at] && SECTION_END.test(line))
  return { start, end: end < 0 ? lines.length : end }
}

// The parts of a plan at its `## Tasks` section: the text up to the line `## Tasks` and with it, the rows of the task
// lines of the section, the other lines of the section in their order with the index of each in the lines of the plan,
// the text after the section, and the index of its first line. A task line in a code block is no row. A plan with no section has no parts.
export function planParts(text: string) {
  const section = sectionOf(text)
  if (!section) return undefined
  const lines = linesOf(text)
  const isCode = codeLinesOf(lines)
  const rows: Row[] = []
  const rest: string[] = []
  const restLines: number[] = []
  for (let at = section.start + 1; at < section.end; at++) {
    const line = lines[at] as string
    const row = isCode[at] ? undefined : rowOf(line)
    if (row) rows.push(row)
    else {
      rest.push(line)
      restLines.push(at)
    }
  }
  return {
    before: lines.slice(0, section.start + 1).join('\n'),
    rows,
    rest: rest.join('\n'),
    restLines,
    end: section.end,
    after: lines.slice(section.end).join('\n'),
  }
}

// The rows of the task lines of the `## Tasks` section of a plan.
export function planRows(text: string): Row[] {
  return planParts(text)?.rows ?? []
}

// The list of the file, or undefined when it has no task line. `plan` is the text of the plan that the file names:
// then the rows come from the plan, and the task lines of the file do not count. The name comes from the file. A row
// keeps the path of the first indented line "plan: <path>" between it and the next row.
export function parse(path: string, file: string, text: string, plan?: string): List | undefined {
  const rows: Row[] = []
  let name: string | undefined
  for (const line of linesOf(text)) {
    const heading = HEADING.exec(line)
    if (heading && name === undefined) name = heading[1]
    const row = plan === undefined ? rowOf(line) : undefined
    if (row) rows.push(row)
    const above = rows.at(-1)
    const rowPlan = planIn(line, ROW_PLAN_LINE)
    if (above && rowPlan !== undefined) above.plan ??= rowPlan
  }
  if (plan !== undefined) rows.push(...planRows(plan))
  if (rows.length === 0) return undefined
  return { path, file, name: clean(name ?? file.replace(/\.md$/i, '')), rows }
}

// A list is finished when each of its rows is done. The band does not show a finished list.
export function isFinished(list: List) {
  return list.rows.every(row => row.mark === 'done')
}

// The count of the task lines of the `## Tasks` section of a plan, and of its open task lines. `[~]` and `[-]` are open.
export function planTasks(text: string) {
  const rows = planRows(text)
  return { tasks: rows.length, open: rows.filter(row => row.mark !== 'done').length }
}

// The columns after the task: the status, the agent, the model, and the harness. A width of 0 is a column that does not show.
export type Widths = [status: number, agent: number, model: number, harness: number]
// The blank cells before each of these columns.
export const COLUMN_GAP = 2
// The status and the harness show only while the task column, with its mark, keeps this count of cells.
const TASK_CELLS = 24

// The widths in cells of the columns after the task, from each row that is not hidden, also the rows outside the part that
// the band shows. `inner` is the width between the borders. The agent, the model and the gap between them use at most half
// of it.
// The agent column keeps its width up to half of that cap, and also takes the cells that the model column leaves.
// The model column gets the rest. A list with no agent, no model or no harness does not have that column.
// In a narrow view, the harness goes first, then the status. With `hasHeader`, a column is as wide as its header word,
// and the agent leaves the cells of the word "Model" when the cap holds both words.
export function columnsOf(rows: Row[], inner: number, hasHeader = false): Widths {
  const cap = Math.floor(inner / 2)
  const longest = (values: string[], header: string) => {
    const cells = Math.max(0, ...values.map(cellsOf))
    return cells > 0 && hasHeader ? Math.max(cells, cellsOf(header)) : cells
  }
  const taken = (width: number) => (width > 0 ? width + COLUMN_GAP : 0)
  const agents = longest(rows.map(row => row.agent), HEADER.agent)
  const models = longest(rows.map(row => row.model), HEADER.model)
  const harness = longest(rows.map(row => row.harness), HEADER.harness)
  const word = cellsOf(HEADER.model)
  const holdsWords = hasHeader && cap >= cellsOf(HEADER.agent) + COLUMN_GAP + word
  const share = holdsWords ? Math.min(Math.floor(cap / 2), cap - COLUMN_GAP - word) : Math.floor(cap / 2)
  const agent = Math.min(agents, Math.max(share, cap - taken(models)))
  const model = Math.min(models, Math.max(0, cap - (agents > 0 ? agent + COLUMN_GAP : 0)))
  const status = cellsOf(MARKS.doing.status)
  const task = inner - taken(agent) - taken(model) - taken(status)
  return [task >= TASK_CELLS ? status : 0, agent, model, task - taken(harness) >= TASK_CELLS ? harness : 0]
}

// The indent of a row in a view of `inner` cells: at most the cells that the task column has beside the mark and its space.
// So a deep row in a narrow view does not move the columns after the task.
export function indentIn(indent: string, widths: Widths, inner: number) {
  const task = widths.reduce((rest, width) => rest - (width > 0 ? width + COLUMN_GAP : 0), inner)
  return indent.slice(0, Math.max(0, task - 2))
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

// The gap between names, including the count of hidden names.
const BETWEEN = 4

// The segmenter of the characters as the person sees them (graphemes, the clusters below). Each harness uses this one.
export const GRAPHEMES = new Intl.Segmenter()

// The cells of a text as Claude Code counts them above a dialog. Each value comes from a probe of the test kit
// of Claude Code 2.1.334 and 2.1.337. A count that is too high only cuts a text early.
// An emoji sequence is 2 cells. In another cluster, each character counts: 2 for a wide character, else 0 for a
// control or an invisible character, else 1. After the first character of a cluster, a mark that does not take
// space (as the accent in a decomposed é or the voicing mark in a decomposed が) and a Hangul vowel or final
// consonant count 0.
const EMOJI = /^\p{RGI_Emoji}$/v
const WIDE =
  /[\u1100-\u115F\u17A4\u17D8\u2329\u232A\u2630-\u2637\u268A-\u268F\u2E3A\u2E80-\uA4CF\uA960-\uA97F\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{1B2FF}\u{1D300}-\u{1D376}\u{1F200}-\u{1F265}\u{1F93B}\u{1F946}\u{20000}-\u{3FFFD}\p{Emoji_Presentation}\p{Emoji_Modifier_Base}\p{Regional_Indicator}]/u
const INVISIBLE = /[[\p{Cc}\p{Default_Ignorable_Code_Point}]--[\uFFA0\uFFF0-\uFFF8\u{E0080}-\u{E00FF}\u{E01F0}-\u{E0FFF}]]/v
const JOINED = /[[\p{Cc}\p{Default_Ignorable_Code_Point}\p{Mn}\p{Me}\u1160-\u11FF\uD7B0-\uD7FF]--[\u115F\u20E3\u3164\uFFA0\uFFF0-\uFFF8\u{E0080}-\u{E00FF}\u{E01F0}-\u{E0FFF}]]/v
export function cellsOf(text: string) {
  let count = 0
  for (const { segment } of GRAPHEMES.segment(text)) {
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

// The text cut to `width`: the first characters that fit with `…` after them, or the text when it fits. `widthOf` measures
// a text: a harness that draws the text itself gives its own measure.
export function cutTo(text: string, width: number, widthOf: (text: string) => number = cellsOf) {
  if (widthOf(text) <= width) return text
  const chars = [...text]
  let count = 0
  while (count < chars.length && widthOf(chars.slice(0, count + 1).join('') + '…') <= width) count++
  return count === 0 && widthOf('…') > width ? '' : chars.slice(0, count).join('') + '…'
}

// The text with spaces after it up to `width`, by the measure `widthOf`. A text that is as wide or wider stays.
export function padTo(text: string, width: number, widthOf: (text: string) => number = cellsOf) {
  return text + ' '.repeat(Math.max(0, width - widthOf(text)))
}

// The characters of a text as the person sees them (graphemes).
export function graphemesOf(text: string) {
  return [...GRAPHEMES.segment(text)].map(one => one.segment)
}

// The names that the top line shows, by index, the count of the hidden names, and the labels to draw.
// The names show from the first while they fit, then `+n`. The name in view takes the place of the last name that shows.
// When the name in view with its count and `+n` is wider than the top line, the name in view is cut more. It ends with `…`.
// The first `plain` labels are the titles of documents: they have no count, and a cut can take each character.
export function namesOf(labels: string[], view: number, columns: number, plain = 0) {
  const width = (shown: number[], hidden: number) => namesCells({ shown, hidden, labels })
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
  const at = view < plain ? label.length : label.lastIndexOf(' ')
  const name = label.slice(0, at)
  const cut = [...labels]
  cut[view] = cutTo(name, cellsOf(name) - over) + label.slice(at)
  return { shown: [view], hidden, labels: cut }
}

// The cells of the names that `namesOf` gives: the labels that show, the gaps between them, and `+n`.
export function namesCells({ shown, hidden, labels }: { shown: number[]; hidden: number; labels: string[] }) {
  return shown.reduce((sum, index) => sum + cellsOf(labels[index] ?? ''), 0) + BETWEEN * (shown.length - 1) +
    (hidden > 0 ? BETWEEN + `+${hidden}`.length : 0)
}

// The list that a press on `+n` puts in view: the first hidden list after the list in view, else the first hidden list.
export function nextHidden(count: number, shown: number[], view: number) {
  const hidden = [...Array(count).keys()].filter(index => !shown.includes(index))
  return hidden.find(index => index > view) ?? hidden[0] ?? view
}

// The part of a long list that the band and the box above a dialog show: the first row, the row after the last row,
// the line `↑ n more` (up > 0), and the line `↓ n more, m in-progress` (down > 0).
type Part = { start: number; end: number; up: number; down: number; doing: number }

// The count of the rows in progress from `from` to `to`.
function doingIn(marks: Mark[], from: number, to: number) {
  return marks.slice(from, to).filter(mark => mark === 'doing').length
}

// The lines of the rows from `from` to `to`. A row uses the lines that `costs` gives, else 1 line.
function costIn(marks: Mark[], costs: number[], from: number, to: number) {
  return marks.slice(from, to).reduce((sum, _, at) => sum + (costs[from + at] ?? 1), 0)
}

// The row in focus: the first row that is not done, else the last row. The rows are in the order of `byState`, so that row
// is in the first group.
function focusOf(marks: Mark[]) {
  const focus = marks.findIndex(mark => mark !== 'done')
  return focus < 0 ? marks.length - 1 : focus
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

// The part of the rows from the row `start` that a body of `lines` lines shows, after a scroll by the person. Each row
// uses 1 line, and the lines `↑ n more` and `↓ n more` use 1 line each. A start after the last start that fills the body
// moves back to it.
export function partFrom(marks: Mark[], lines: number, start: number): Part {
  const count = marks.length
  // A body of less than 3 lines has no room for the lines of the hidden rows: it shows only the rows from `start`.
  if (lines < 3) {
    const first = Math.max(0, Math.min(start, count - lines))
    return { start: first, end: Math.min(count, first + lines), up: 0, down: 0, doing: 0 }
  }
  const part = (from: number, end: number): Part => ({ start: from, end, up: from, down: count - end, doing: doingIn(marks, end, count) })
  if (count <= lines) return part(0, count)
  // The last start: the last rows and the line `↑ n more` fill the body.
  const from = Math.max(0, Math.min(start, count - (lines - 1)))
  const up = from > 0 ? 1 : 0
  if (count - from <= lines - up) return part(from, count)
  return part(from, from + lines - up - 1)
}

// The texts of the lines `↑ n more` and `↓ n more, m in-progress` of a part: '' for a line that the part does not have.
export function moreTexts(part: Part) {
  return {
    up: part.up > 0 ? `↑ ${part.up} more` : '',
    down: part.down > 0 ? `↓ ${part.down} more${part.doing > 0 ? `, ${part.doing} ${MARKS.doing.status}` : ''}` : '',
  }
}

// The box above a dialog. Claude Code counts each Text there as 1 row and 1 more row for each 40 cells.
// It refuses a tree of more than 12 rows: the 2 border lines of the box, the line of the names, and a body of 9 rows.
// A line is at most 39 cells (1 row). A row with a note is at most 79 cells (2 rows).
const DIALOG_LINES = 9
const LINE_CELLS = 39
const NOTE_CELLS = 79
// The indent stops at 8 levels.
const DIALOG_LEVELS = 8

// A line of the body above a dialog: a task row, or the line `↑ n more` or `↓ n more`.
type DialogLine = { kind: 'row'; indent: string; mark: Mark; text: string; note: string } | { kind: 'more'; text: string }
// The box above a dialog: the names of the first line with the name in view, `+n` or '', and the body.
type Dialog = { names: { label: string; isView: boolean }[]; more: string; body: DialogLine[] }

// The box above a dialog for the lists, with the list at index `view` in view. The border of the box is no part of a line.
// A task row has the indent, the mark (1 cell), and a space before the text, and "  " before the note.
export function dialogOf(lists: List[], view: number): Dialog {
  const { shown, hidden, labels } = namesOf(lists.map(labelOf), view, LINE_CELLS)
  const list = lists[view] as List
  // The rows of the plans of the rows do not show here: the box has room for few lines.
  const own = list.rows.filter(row => !row.isNested)
  const rows = own.map(row => {
    const indent = '  '.repeat(Math.min(row.level, DIALOG_LEVELS))
    const before = cellsOf(`${indent}□ `)
    const note = row.note === '' ? '' : cutTo(row.note, NOTE_CELLS - before - 2)
    const room = note === '' ? LINE_CELLS - before : NOTE_CELLS - before - 2 - cellsOf(note)
    return { kind: 'row' as const, indent, mark: row.mark, text: cutTo(row.text, room), note }
  })
  const part = partOf(own.map(row => row.mark), DIALOG_LINES, rows.map(row => (row.note === '' ? 1 : 2)))
  const more = moreTexts(part)
  const body: DialogLine[] = []
  if (more.up !== '') body.push({ kind: 'more', text: more.up })
  body.push(...rows.slice(part.start, part.end))
  if (more.down !== '') body.push({ kind: 'more', text: more.down })
  return { names: shown.map(at => ({ label: labels[at] as string, isView: at === view })), more: hidden > 0 ? `+${hidden}` : '', body }
}

// The layout of the top line of the band and of the plan table, as cells with style names. Each harness draws the cells
// with its own elements.

// The columns of the top line that are not names: "╭─ " before the names, at least " ── " between the names and the
// control, and " ─╮" after the control.
export const TOP_FRAME = 3 + 4 + 3

// A cell of the top line: a piece of the frame (in the style `subtle`), a name (the name in view is bold, the others are
// dim), the close mark of the document in view, `+n` for the hidden names (a press shows the name `at`), the line that
// fills the free columns, and the control "Show completed" or "Hide completed".
export type TopCell =
  | { kind: 'frame'; key: string; text: string }
  | { kind: 'name'; at: number; label: string; isView: boolean }
  | { kind: 'close'; at: number }
  | { kind: 'more'; label: string; at: number }
  | { kind: 'fill' }
  | { kind: 'control'; label: string }

// The cells of the top line of the band, `columns` wide. `names` are the titles of the documents (the first `plain`
// names), then the labels of the task lists. `index` is the name in view. The document in view has a close mark after
// its title. With no task list (`control` undefined), there is no control. The control is its arrow alone below 34
// columns, when the top line with the whole control is wider than the frame (the names with their counts and `+n` cannot
// be cut more than to the counts), and when the whole control leaves no character of the name in view: the name is cut to
// nothing or to "…" alone.
export function topCellsOf(names: string[], plain: number, index: number, columns: number, control: { isExpanded: boolean } | undefined) {
  const isDocument = index < plain
  const arrow = control?.isExpanded ? '▾' : '▸'
  const whole = control ? arrow + (control.isExpanded ? ' Hide completed' : ' Show completed') : ''
  // The close mark and the space before it.
  const mark = isDocument ? 2 : 0
  const namesFor = (text: string) => namesOf(names, index, columns - TOP_FRAME - text.length - mark, plain)
  const first = namesFor(whole)
  const label = first.labels[index] as string
  const name = isDocument ? label : label.slice(0, label.lastIndexOf(' '))
  const fits = columns >= 34 && namesCells(first) <= columns - TOP_FRAME - whole.length - mark && name !== '' && name !== '…'
  const toggle = !control ? '' : fits ? whole : arrow
  const { shown, hidden, labels } = namesFor(toggle)
  const cells: TopCell[] = [{ kind: 'frame', key: 'corner', text: '╭─ ' }]
  shown.forEach((at, place) => {
    if (place > 0) cells.push({ kind: 'frame', key: `gap ${place}`, text: ' ── ' })
    cells.push({ kind: 'name', at, label: labels[at] as string, isView: at === index })
    if (at === index && isDocument) cells.push({ kind: 'close', at })
  })
  if (hidden > 0) cells.push({ kind: 'frame', key: 'gap more', text: ' ── ' }, { kind: 'more', label: `+${hidden}`, at: nextHidden(names.length, shown, index) })
  cells.push({ kind: 'frame', key: 'fill start', text: ' ' }, { kind: 'fill' })
  if (control) cells.push({ kind: 'frame', key: 'fill end', text: ' ' }, { kind: 'control', label: toggle })
  cells.push({ kind: 'frame', key: 'corner end', text: control ? ' ─╮' : '─╮' })
  return cells
}

// A line of the plan table and of a task list in the band: the indent, the mark and the task, then the cells of the columns
// of `Widths`. Each cell has its own style. A cell with a gradient has its text in groups, each with its color.
export type CellStyle = { color?: Color; bold?: boolean; strikethrough?: boolean; dimColor?: boolean }
export type Cell = { text: string; style: CellStyle; groups?: { text: string; color: Color }[] }
export type TableLine = { indent: string; mark: Cell; task: Cell; columns: [status: Cell, agent: Cell, model: Cell, harness: Cell] }

// The count of the groups of letters of a gradient.
const GROUPS = 4

// The color at `share` (0 to 1) of the way through the stops of a gradient.
function colorAt(stops: Stops, share: number): Hex {
  const at = share * (stops.length - 1)
  const from = Math.min(Math.floor(at), stops.length - 2)
  const channels = [1, 3, 5].map(start => {
    const [a, b] = [from, from + 1].map(stop => parseInt((stops[stop] as Hex).slice(start, start + 2), 16)) as [number, number]
    return Math.round(a + (b - a) * (at - from)).toString(16).padStart(2, '0')
  })
  return `#${channels.join('')}`
}

// The cell of a model or of a harness: the colors that `companies` gives for `name`, else the style `other`. A gradient
// divides the whole text into `GROUPS` groups of letters, or into one group for each letter of a shorter text.
function companyCell(text: string, name: string, companies: [RegExp, Stops][], other: CellStyle): Cell {
  const stops = companies.find(([start]) => start.test(name))?.[1]
  if (!stops) return { text, style: other }
  if (stops.length === 1) return { text, style: { color: stops[0] } }
  const letters = graphemesOf(text)
  const count = Math.min(GROUPS, letters.length)
  const groups = Array.from({ length: count }, (_, group) => ({
    text: letters.filter((_, at) => Math.floor((at * count) / letters.length) === group).join(''),
    color: colorAt(stops, group / (count - 1)),
  }))
  return { text, style: {}, groups }
}

// The mark and the status have the color of the state. The name of the task has the text color, and is dim in a
// row to do or on hold. The model and the harness have the colors of their company. The agent, and a model or a harness
// with no company color, have the text color, and are dim in each row that is not in progress. An added line of an agent
// has no mark, no task and no status.
export function taskLineOf(row: Row): TableLine {
  const { glyph, status, color, ...name } = MARKS[row.mark]
  const state = { color, bold: name.bold, dimColor: name.dimColor }
  const other = { dimColor: row.mark !== 'doing' && !row.isDoingLine }
  const none = { text: '', style: {} }
  return {
    indent: '  '.repeat(row.level),
    mark: row.isAgentLine ? { text: ' ', style: {} } : { text: glyph, style: state },
    task: row.isAgentLine ? none : { text: row.text, style: name },
    columns: [
      row.isAgentLine ? none : { text: status, style: state },
      { text: row.agent, style: other },
      companyCell(row.model, row.model.slice(row.model.lastIndexOf('/') + 1), FAMILIES, other),
      companyCell(row.harness, row.harness, HARNESSES, other),
    ],
  }
}

// The lines of a row: one line for each name of its agent text, divided by ", ". An added line of a row in progress has
// the mark `open`, so that the counts of the rows in progress do not count it.
function agentLinesOf(row: Row): Row[] {
  const [agent, ...others] = row.agent.split(', ') as [string, ...string[]]
  const mark = row.mark === 'done' ? 'done' : 'open'
  return [{ ...row, agent }, ...others.map(one => ({ ...row, mark, agent: one, isAgentLine: true, isDoingLine: row.mark === 'doing' }) as const)]
}

// The header of the plan table. It is dim. The band has no header.
const HEADER = { task: 'Task', status: 'Status', agent: 'Agent', model: 'Model', harness: 'Harness' }
const headerCell = (text: string): Cell => ({ text, style: { dimColor: true } })
const HEADER_LINE: TableLine = {
  indent: '',
  mark: { text: ' ', style: {} },
  task: headerCell(HEADER.task),
  columns: [headerCell(HEADER.status), headerCell(HEADER.agent), headerCell(HEADER.model), headerCell(HEADER.harness)],
}

// The plan table of `width` columns: the widths of the columns from the header and all rows, with the rules of the band
// (`columnsOf`), the header line, and the lines of each task (`agentLinesOf`).
export function planTableOf(rows: Row[], width: number) {
  const lines = rows.flatMap(agentLinesOf)
  return { widths: columnsOf(lines, width, true), header: HEADER_LINE, lines: lines.map(taskLineOf) }
}

// The lines of the command /band. Only the person sees them. Claude Code puts "sidecar: " before each line.
export const BAND_LINES = {
  hidden: 'the band is hidden. A new list, a new document, or /band shows it again.',
  shown: 'the band is shown.',
  none: 'there is no task list.',
  argument: 'the command /band takes no argument.',
  collapsed: 'Ctrl+X Ctrl+A collapsed the band. Press Ctrl+X Ctrl+A to expand it.',
}

// The description of the command /band.
export const BAND_COMMAND = 'Hide or show the band of Sidecar above the prompt'

// The decisions of the band. The harness keeps the state and gives it to these functions.

// The list in view after a read of the band folder: the list in view stays, else the next list in the sequence comes in
// view, else the list before it. `stored` is the path in view, and `prefix` the band folder with its separator: a path
// in view that is not in this folder counts as no list in view.
export function listInViewOf(found: List[], stored: string, prefix: string) {
  const path = stored.startsWith(prefix) ? stored : ''
  return found.some(one => one.path === path) ? path : (found.find(one => one.path > path) ?? found.at(-1))?.path ?? ''
}

// The hide of the band after a read: while the band is hidden, the hide gets the paths of this read. A path that the
// hide did not have (a new list) ends the hide: then the result is null.
export function hideAfterRead(hide: string[], paths: string[]) {
  return paths.some(path => !hide.includes(path)) ? null : paths
}

// What the band shows: the document in view, while the band has documents and no press on a task list covers them, else
// the list in view. `index` is the name in view in the top line: the documents first, then the task lists.
export function bandViewOf(tabs: { path: string }[], view: string, lists: List[], listPath: string, isCovered: boolean) {
  const isDocument = tabs.length > 0 && (lists.length === 0 || !isCovered)
  const index = isDocument
    ? Math.max(0, tabs.findIndex(one => one.path === view))
    : tabs.length + Math.max(0, lists.findIndex(one => one.path === listPath))
  return { isDocument, index }
}

// Whether a row below the row `at`, at a deeper level, is not done.
function hasOpenBelow(rows: Row[], at: number) {
  const { level } = rows[at] as Row
  const below = rows.slice(at + 1)
  const end = below.findIndex(row => row.level <= level)
  return below.slice(0, end < 0 ? below.length : end).some(row => row.mark !== 'done')
}

// The lines of a task list in the band (`agentLinesOf`): with "Show completed" on, of each row, else of the rows that are
// not done, and of the done rows with a row below them that is not done.
export function rowsInBand({ rows }: List, isExpanded: boolean) {
  return rows.filter((row, at) => isExpanded || row.mark !== 'done' || hasOpenBelow(rows, at)).flatMap(agentLinesOf)
}

// The order of the states in a task list.
const ORDER: Mark[] = ['doing', 'open', 'done', 'hold']

// The state of a row together with the rows below it, for the order.
function stateOf(group: Row[]): Mark {
  if (group[0]?.mark === 'hold') return 'hold'
  if (group.every(row => row.mark === 'done')) return 'done'
  return group.some(row => row.mark === 'doing' || row.mark === 'done') ? 'doing' : 'open'
}

// The rows in the order of their states. A row and the rows below it, at a deeper level, move together, and the rows below
// it get the same order among themselves. Rows with the same state keep their sequence.
function byState(rows: Row[]): Row[] {
  // The rows before the first row at a higher level than the first row belong to the row above them. They stay there.
  const cut = rows.findIndex(row => row.level < rows[0]!.level)
  if (cut > 0) return [...byState(rows.slice(0, cut)), ...byState(rows.slice(cut))]
  const groups: [Row, ...Row[]][] = []
  for (const row of rows) {
    const group = groups.at(-1)
    if (group && row.level > group[0].level) group.push(row)
    else groups.push([row])
  }
  return ORDER.flatMap(state => groups.filter(group => stateOf(group) === state)).flatMap(([first, ...below]) => [first, ...byState(below)])
}

// An entry of a folder: its name, and whether it is a file.
export type FolderEntry = { name: string; isFile: boolean }

// The list with the tasks of the plan of each row in progress directly below that row, one level deeper. A plan that
// cannot be read adds no row.
async function withRowPlans(list: List, textOf: (path: string) => Promise<string | undefined>): Promise<List> {
  const rows = await Promise.all(list.rows.map(async row => {
    const text = row.plan !== undefined && row.mark === 'doing' ? await textOf(row.plan) : undefined
    const nested = text === undefined ? [] : planRows(text)
    return [row, ...nested.map(one => ({ ...one, level: row.level + 1 + one.level, isNested: true as const }))]
  }))
  return { ...list, rows: rows.flat() }
}

// Read each list file of the band folder. A file that cannot be read is skipped.
// A list file that names a plan gets the rows of the plan. A plan that cannot be read gives no list.
// A list file with its own rows also gets the tasks of the plans of its rows (`withRowPlans`).
// A finished list is left out: the view, the names, and the hide use the lists that stay. Their rows are in the order of
// their states (`byState`).
// The harness gives the entries of a folder (`entriesOf`: none for a folder that it cannot read) and the text of a file
// (`textOf`: undefined for a file that it cannot read). `separator` joins the folder and a file name.
export async function readLists(folder: string, separator: string, entriesOf: (folder: string) => Promise<FolderEntry[]>, textOf: (path: string) => Promise<string | undefined>) {
  const entries = await entriesOf(folder)
  const found = await Promise.all(
    entries
      .filter(entry => entry.isFile && isListFile(entry.name))
      .map(async entry => {
        const path = `${folder}${separator}${entry.name}`
        const text = await textOf(path)
        if (text === undefined) return undefined
        const plan = planOf(text)
        if (plan === undefined) {
          const list = parse(path, entry.name, text)
          return list && withRowPlans(list, textOf)
        }
        const planText = await textOf(plan)
        return planText === undefined ? undefined : parse(path, entry.name, text, planText)
      }),
  )
  return byFile(found.filter((one): one is List => one !== undefined && !isFinished(one))).map(list => ({ ...list, rows: byState(list.rows) }))
}

// The answer of the command /band: a line of `BAND_LINES` that changes nothing, or `toggle`. With an argument, with no
// list and no document, or while the band is collapsed, /band changes nothing.
export function bandCommandOf(args: string, listCount: number, documentCount: number, isCollapsed: boolean) {
  if (args.trim() !== '') return BAND_LINES.argument
  if (listCount === 0 && documentCount === 0) return BAND_LINES.none
  if (isCollapsed) return BAND_LINES.collapsed
  return 'toggle'
}

// The hide after /band: a shown band hides with the paths of the lists, a hidden band shows.
export function toggledHide(hide: string[] | null, paths: string[]) {
  return hide === null ? paths : null
}

// The line of /band for the hide after it.
export function hideLineOf(hide: string[] | null) {
  return hide === null ? BAND_LINES.shown : BAND_LINES.hidden
}

// A document is a plan when its title starts with this text.
export const PLAN_TITLE = 'Plan: '

export function isPlan(title: string) {
  return title.startsWith(PLAN_TITLE)
}

// A part of the drawing of a document: a section of the source (its text, the line of the source of its first line, and
// its heading), or the plan table. `gap` is the empty rows above the part.
export type DocumentPart =
  | { kind: 'text'; text: string; gap: number; line: number; heading?: string }
  | { kind: 'table'; rows: Row[]; gap: number }

// The sections of `lines` as parts. `lineOf` gives the line of the source of a line of `lines`. The first part has `above`
// empty rows above it. The drawing has one empty row between two parts, and none above a tight heading. A section of blank
// lines draws nothing, so it is no part.
function sectionParts(lines: string[], lineOf: (at: number) => number, above: number) {
  const parts: DocumentPart[] = []
  sectionsOf(lines, codeLinesOf(lines)).forEach((one, at, all) => {
    const text = lines.slice(one.start, all[at + 1]?.start ?? lines.length).join('\n')
    if (text.trim() === '') return
    const gap = parts.length === 0 ? above : one.isTight ? 0 : 1
    parts.push({ kind: 'text', text, gap, line: lineOf(one.start), ...(one.heading === undefined ? {} : { heading: one.heading }) })
  })
  return parts
}

// The parts of a document, as the pane and the band draw them. Each heading section is a part. A plan (`isPlan`) with a
// section `## Tasks` draws that section as a table: the text up to the heading `## Tasks`, the table, the other lines of
// the section, then the text after the section, with one empty row between these four. Each heading in the other lines of
// the section is a part, so that a place goes to it.
export function documentParts(title: string, text: string): DocumentPart[] {
  const parts = isPlan(title) ? planParts(text) : undefined
  if (!parts) return sectionParts(text.split(/\r?\n/), at => at, 0)
  return [
    ...sectionParts(parts.before.split('\n'), at => at, 0),
    { kind: 'table', rows: parts.rows, gap: 1 },
    ...sectionParts(parts.rest.split('\n'), at => parts.restLines[at] as number, 1),
    ...sectionParts(parts.after.split('\n'), at => parts.end + at, 1),
  ]
}

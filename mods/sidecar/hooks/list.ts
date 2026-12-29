// The task-line rules of the band, the plan that a list file names, the `## Tasks` section of a plan, the columns
// of the band, and the count of the tasks of a plan. This module has no Claude Code part. It imports only the library
// module helpers.ts (the fence rule and the heading rule), so code of another harness can use it.
// The module of the show handler of the sidecar part imports the count.
import { codeLinesOf, isDocument, movedIn, sectionsOf } from './helpers.ts'
import type { ReadTab } from './helpers.ts'

// `needs` is a row that waits for the person.
export type Mark = 'needs' | 'open' | 'doing' | 'done' | 'hold'
// `agent`, `model` and `harness` are the parts of the note. `plan` is the path of the plan that an indented line below the row
// names, and `now` the text of the line `now:` below the row.
// `isAgentLine` is a line that `agentLinesOf` adds for one more agent: it is no task.
export type Row = { level: number; mark: Mark; text: string; agent: string; model: string; harness: string; plan?: string; now?: string; isAgentLine?: true }

// The mark of each state, its text in the column Status, and its style. Only the mark and the status have the color of the
// state. The name of a task has the text color. Only the name of a done task is struck through.
export const MARKS: Record<Mark, { glyph: string; status: string; color?: 'success' | 'warning'; bold: boolean; strikethrough: boolean; dimColor: boolean }> = {
  needs: { glyph: '▲', status: 'needs you', color: 'warning', bold: true, strikethrough: false, dimColor: false },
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

// A task line: 2 spaces for each level, then `- [M] text`. M is a space, x, X, ~, -, or !.
// The flag s lets `.` match a carriage return in the line: it draws as a space.
const TASK = /^((?:  )*)- \[([ xX~!-])\] (.+)$/s
// A heading: one #, one or more spaces, and text.
const HEADING = /^# +(\S.*)$/s
// A list file: a name that ends with .md in upper or lower case and does not start with a dot. The flag s lets `.` match a carriage return.
const LIST_FILE = /^[^.].*\.md$/is
// The last " :: " divides the text and the note.
const NOTE = ' :: '
// A note that ends with a group "(model, harness)" or "(model)": the text before the last group is the agent.
const GROUP = /^(.*)\(([^()]*)\)$/s
// The line of a list file that names a plan: "plan: " in any case, then an absolute path that ends with .md.
const PLAN_LINE = /^plan: (.+)$/i
// The same line with an indent names the plan of the nearest task row above it.
const ROW_PLAN_LINE = /^\s+plan: (.+)$/i
// The line of a list file that says what goes on in the nearest task row above it.
const NOW_LINE = /^\s+now: (.*\S)/is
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

// The agent, the model and the harness of a note. A note that ends with a group with text in it gives the text before the
// last group as the agent. The text after the last comma of the group is the harness, and the text before it is the model.
// Each other note is the agent.
function splitNote(note: string) {
  const [, before, group] = (GROUP.exec(note) ?? ['', '', '']) as [string, string, string]
  if (group.trim() === '') return { agent: note, model: '', harness: '' }
  const comma = group.lastIndexOf(',')
  const model = comma < 0 ? group : group.slice(0, comma)
  return { agent: before.trim(), model: model.trim(), harness: comma < 0 ? '' : group.slice(comma + 1).trim() }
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
    mark: box === ' ' ? 'open' : box === '~' ? 'doing' : box === '-' ? 'hold' : box === '!' ? 'needs' : 'done',
    text,
    ...splitNote(note),
  }
}

// The path in a line of the form `form`: an absolute path that ends with .md, else undefined.
function planIn(line: string, form: RegExp) {
  const path = form.exec(line)?.[1]
  return path !== undefined && isDocument(path) ? path : undefined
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
// keeps the path of the first indented line "plan: <path>" between it and the next row, and the text of the first line "now: <text>".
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
    const now = NOW_LINE.exec(line)?.[1]
    if (above && now !== undefined) above.now ??= clean(now)
  }
  if (plan !== undefined) rows.push(...planRows(plan))
  if (rows.length === 0) return undefined
  return { path, file, name: clean(name ?? file.replace(/\.md$/i, '')), rows }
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
// In a narrow view, the harness goes first, then the status. A column is at least as wide as its header word, and the agent
// leaves the cells of the word "Model" when the cap holds both words.
export function columnsOf(rows: Row[], inner: number): Widths {
  const cap = Math.floor(inner / 2)
  const longest = (values: string[], header: string) => {
    const cells = Math.max(0, ...values.map(cellsOf))
    return cells > 0 ? Math.max(cells, cellsOf(header)) : cells
  }
  const taken = (width: number) => (width > 0 ? width + COLUMN_GAP : 0)
  const agents = longest(rows.map(row => row.agent), HEADER.agent)
  const models = longest(rows.map(row => row.model), HEADER.model)
  const harness = longest(rows.map(row => row.harness), HEADER.harness)
  const word = cellsOf(HEADER.model)
  const holdsWords = cap >= cellsOf(HEADER.agent) + COLUMN_GAP + word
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

// The part of long lists that the band of Pi shows: the first row, the row after the last row,
// the line `↑ n more` (up > 0), and the line `↓ n more, m in-progress` (down > 0).
type Part = { start: number; end: number; up: number; down: number; doing: number }

// The count of the rows in progress from `from` to `to`.
function doingIn(marks: Mark[], from: number, to: number) {
  return marks.slice(from, to).filter(mark => mark === 'doing').length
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
// It refuses a tree of more than 12 rows: the 2 border lines of the box, the line with the name, and a body of 9 rows.
// A line is at most 39 cells (1 row).
const DIALOG_LINES = 9
const LINE_CELLS = 39

// The layout of the line with the name of a list and of the plan table, as cells with style names. Each harness draws the
// cells with its own elements.

// A cell of the line with the name of a list: a piece of the frame (in the style `subtle`), the name, or the line that
// fills the free columns.
export type TopCell =
  | { kind: 'frame'; key: string; text: string }
  | { kind: 'name'; label: string }
  | { kind: 'fill' }

// A line of the plan table: the indent, the mark and the task, then the cells of the columns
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
  const other = { dimColor: row.mark !== 'doing' }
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

// The names of the agents in the agent text of a row, divided by ", ". A text with no name gives one empty name.
function agentsOf(text: string) {
  return text.split(', ') as [string, ...string[]]
}

// The lines of a row: one line for each of its agents.
function agentLinesOf(row: Row): Row[] {
  const [agent, ...others] = agentsOf(row.agent)
  return [{ ...row, agent }, ...others.map(one => ({ ...row, agent: one, isAgentLine: true }) as const)]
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
  return { widths: columnsOf(lines, width), header: HEADER_LINE, lines: lines.map(taskLineOf) }
}

// The lines of the command /band. Only the person sees them. Claude Code puts "sidecar: " before each line.
export const NOTICE_BAND_LINES = {
  hidden: 'the band is hidden. A new list, a new document that is not on the screen, or /band shows it again.',
  shown: 'the band is shown.',
  none: 'there is no task list and nothing new to read.',
  argument: 'the command /band takes no argument.',
  collapsed: 'Ctrl+X Ctrl+A collapsed the band. Press Ctrl+X Ctrl+A to expand it.',
}

// The description of the command /band.
export const BAND_COMMAND = 'Hide or show the band of Sidecar above the prompt'

// The decisions of the band. The harness keeps the state and gives it to these functions.

// The hide of the band after a read: while the band is hidden, the hide gets the paths of this read. A path that the
// hide did not have (a new list) ends the hide: then the result is null.
export function hideAfterRead(hide: string[], paths: string[]) {
  return paths.some(path => !hide.includes(path)) ? null : paths
}

// The order of the states in a task list.
const ORDER: Mark[] = ['needs', 'doing', 'open', 'done', 'hold']

// The state of a row together with the rows below it, for the order.
function stateOf(group: Row[]): Mark {
  if (group[0]?.mark === 'hold') return 'hold'
  if (group.every(row => row.mark === 'done')) return 'done'
  if (group.some(row => row.mark === 'needs')) return 'needs'
  return group.some(row => row.mark === 'doing' || row.mark === 'done') ? 'doing' : 'open'
}

// The rows in groups: a row, and the rows below it at a deeper level.
function groupsOf<T extends Row>(rows: T[]) {
  const groups: [T, ...T[]][] = []
  for (const row of rows) {
    const group = groups.at(-1)
    if (group && row.level > group[0].level) group.push(row)
    else groups.push([row])
  }
  return groups
}

// The rows in the order of their states. A row and the rows below it, at a deeper level, move together, and the rows below
// it get the same order among themselves. Rows with the same state keep their sequence.
function byState<T extends Row>(rows: T[]): T[] {
  // The rows before the first row at a higher level than the first row belong to the row above them. They stay there.
  const cut = rows.findIndex(row => row.level < rows[0]!.level)
  if (cut > 0) return [...byState(rows.slice(0, cut)), ...byState(rows.slice(cut))]
  const groups = groupsOf(rows)
  return ORDER.flatMap(state => groups.filter(group => stateOf(group) === state)).flatMap(([first, ...below]) => [first, ...byState(below)])
}

// An entry of a folder: its name, and whether it is a file.
export type FolderEntry = { name: string; isFile: boolean }

// The answer of the command /band: a line of `NOTICE_BAND_LINES` that changes nothing, or `toggle`. With an argument, with no
// list and no line "New to read", or while the band is collapsed, /band changes nothing. `documentCount` is the count of the
// lines "New to read": 1 or 0.
export function bandCommandOf(args: string, listCount: number, documentCount: number, isCollapsed: boolean, lines: typeof NOTICE_BAND_LINES) {
  if (args.trim() !== '') return lines.argument
  if (listCount === 0 && documentCount === 0) return lines.none
  if (isCollapsed) return lines.collapsed
  return 'toggle'
}

// The hide after /band: a shown band hides with the paths of the lists, a hidden band shows.
export function toggledHide(hide: string[] | null, paths: string[]) {
  return hide === null ? paths : null
}

// The line of /band for the hide after it.
export function hideLineOf(hide: string[] | null, lines: typeof NOTICE_BAND_LINES) {
  return hide === null ? lines.shown : lines.hidden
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

// The band as one to-do list with its agents. The harness reads the lists (`readBand`) and the states of the agents
// (`agentStatesOf`), and draws the lines of `bandLinesOf`. A document does not show here.

// A row of the band. `tasks` are the tasks in progress of the plan of a row in progress.
export type BandRow = Row & { tasks: Row[] }
export type BandList = { path: string; file: string; name: string; rows: BandRow[] }

// Read each list file of the band folder. The harness gives the entries of a folder (`entriesOf`: none for a folder that it
// cannot read) and the text of a file (`textOf`: undefined for a file that it cannot read). `separator` joins the folder and
// a file name. A file that cannot be read is skipped. A list file that names a plan gets the rows of the plan. A done row does not show, and a
// list with no other row does not show. A list file that names a plan for the whole list does not show when a row of
// another list names the same plan.
// `finished` are the plans of the done rows that no other row names, and `open` the plans of the other rows, for
// `finishedIn`. With a list file that cannot be read, no plan is finished: that file can have an open row.
export async function readBand(folder: string, separator: string, entriesOf: (folder: string) => Promise<FolderEntry[]>, textOf: (path: string) => Promise<string | undefined>) {
  const files = (await entriesOf(folder)).filter(entry => entry.isFile && isListFile(entry.name)).map(entry => entry.name)
  const read = await Promise.all(files.map(async file => {
    const path = `${folder}${separator}${file}`
    const text = await textOf(path)
    return text === undefined ? undefined : { path, file, text, plan: planOf(text) }
  }))
  const texts = read.filter(one => one !== undefined)
  const named = texts.flatMap(one => (one.plan === undefined ? parse(one.path, one.file, one.text)?.rows ?? [] : [])).filter(row => row.plan !== undefined)
  const plansOf = (rows: Row[]) => [...new Set(rows.map(row => row.plan as string))]
  const open = plansOf(named.filter(row => row.mark !== 'done'))
  const finished = read.includes(undefined) ? [] : plansOf(named).filter(plan => !open.includes(plan))
  const covering = new Set(plansOf(named))
  const lists = await Promise.all(texts.filter(one => one.plan === undefined || !covering.has(one.plan)).map(async (one): Promise<BandList | undefined> => {
    const planText = one.plan === undefined ? undefined : await textOf(one.plan)
    if (one.plan !== undefined && planText === undefined) return undefined
    const list = parse(one.path, one.file, one.text, planText)
    if (!list) return undefined
    const rows = await Promise.all(list.rows.map(async row => {
      const text = row.plan !== undefined && row.mark === 'doing' ? await textOf(row.plan) : undefined
      return { ...row, tasks: text === undefined ? [] : planRows(text).filter(task => task.mark === 'doing') }
    }))
    return { ...list, rows: byState(rows).filter(row => row.mark !== 'done') }
  }))
  const shown = lists.filter((one): one is BandList => one !== undefined && one.rows.length > 0)
  return { lists: shown.sort((a, b) => (a.file < b.file ? -1 : 1)), finished, open }
}

// The word for the state of each agent, by its name, from the output of `hive agent list --json`. An output of another
// form (an error, or no output) gives no word, and so does another state: then the band shows the name alone.
const AGENT_WORDS = new Map([['working', 'working'], ['blocked', 'blocked'], ['idle', 'idle'], ['done', 'idle']])
export function agentStatesOf(output: string): Record<string, string> {
  let agents: unknown
  try {
    agents = JSON.parse(output)?.result
  } catch {
    return {}
  }
  if (!Array.isArray(agents)) return {}
  return Object.fromEntries(agents.flatMap(one => {
    const word = AGENT_WORDS.get(one?.status)
    return word !== undefined && typeof one.name === 'string' ? [[one.name, word]] : []
  }))
}

// The mark of each state in the band, and the style of its texts.
const BAND_MARKS: Record<Mark, { glyph: string; mark: CellStyle; text: CellStyle }> = {
  needs: { glyph: '▲', mark: { color: 'warning' }, text: { bold: true } },
  doing: { glyph: '●', mark: { color: 'success' }, text: {} },
  open: { glyph: '○', mark: { dimColor: true }, text: { dimColor: true } },
  hold: { glyph: '–', mark: { dimColor: true }, text: { dimColor: true } },
  done: { glyph: '✔', mark: { dimColor: true }, text: { dimColor: true } },
}
// The style of the last column: the state of an agent, or the word for a row that waits for the person.
const WORD_STYLES: Record<string, CellStyle> = { you: { color: 'warning' }, working: { color: 'success' }, blocked: { color: 'warning' } }

// What a press on a line of the band does: it opens the plan `path`, or it opens or closes the names of the shared line `key`.
// It has the path and not the place of the row, because a read can change the order. `title` is the title of a plan that has no
// tab and that the list of the project does not have.
export type BandPress = { kind: 'plan'; path: string; title: string } | { kind: 'names'; key: string }
// A line of the band: its cells fill the width. A line with no `press` does nothing. `mark` is the mark of the task that
// starts in this line, for the count of the tasks in progress in `partFrom`.
export type BandLine = { cells: Cell[]; mark?: Mark; press?: BandPress }

// The widest name with a text beside it. A wider name gets its own lines.
const NAME_CELLS = 28
// Below this width, the text is below the name.
const WIDE_BAND = 72
// The cells that the name and the text keep: with less, the agent goes, then the state.
const LEAST_TEXT = 16
// The indent stops at 8 levels.
const BAND_LEVELS = 8

// The lines of a text of `width` cells. A line ends at a space. A longer word goes on in the next line.
export function wrapTo(text: string, width: number, widthOf: (text: string) => number = cellsOf) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(one => one !== '')) {
    if (line !== '' && widthOf(`${line} ${word}`) <= width) {
      line = `${line} ${word}`
      continue
    }
    if (line !== '') lines.push(line)
    line = ''
    for (const letter of graphemesOf(word)) {
      if (line !== '' && widthOf(line + letter) > width) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  return line === '' && lines.length > 0 ? lines : [...lines, line]
}

// The rows that share a line: the rows of the first level with the same mark and the same text `now`, and no row below
// them. A row in progress and a row with no text `now` do not share. The first of the rows gives the place of the line.
function sharedRows(rows: BandRow[]) {
  const shared: { key: string; rows: BandRow[] }[] = []
  for (const group of groupsOf(rows)) {
    const [row] = group
    const key = group.length > 1 || row.mark === 'doing' || row.now === undefined ? '' : `${row.mark} ${row.now}`
    const same = key === '' ? undefined : shared.find(one => one.key === key)
    if (same) same.rows.push(row)
    else shared.push({ key, rows: [row] }, ...group.slice(1).map(one => ({ key: '', rows: [one] })))
  }
  return shared
}

// The lines of a list in the band, `width` cells wide between the borders. `states` is the result of `agentStatesOf`, and
// `opened` the keys of the shared lines whose names show. Without a mouse (`hasMouse` false), no press can open the names, so
// a shared line has the full names. `widthOf` is the measure of the harness.
export function bandLinesOf(list: BandList, options: { width: number; states: Record<string, string>; opened?: string[]; hasMouse?: boolean; widthOf?: (text: string) => number }) {
  return linesOfBand(list, { opened: [], widthOf: cellsOf, ...options, names: options.hasMouse === false ? 'full' : 'press' })
}

// `names` says how a shared line gives its names: the first words with a press for the names, the full names, or the
// first words alone.
function linesOfBand(list: BandList, { width, states, opened, names, widthOf }: { width: number; states: Record<string, string>; opened: string[]; names: 'press' | 'full' | 'first'; widthOf: (text: string) => number }) {
  type Side = { agent: string; word: string }
  type Item = { mark: Mark; hasMark: boolean; level: number; name: string; text: string; sides: Side[]; press?: BandPress }
  const sidesOf = (agents: string): Side[] => agentsOf(agents).map(agent => ({ agent, word: Object.hasOwn(states, agent) ? states[agent] as string : '' }))
  const planPress = (row: Row): { press?: BandPress } => (row.plan === undefined ? {} : { press: { kind: 'plan', path: row.plan, title: `${PLAN_TITLE}${row.text}` } })
  const items = sharedRows(list.rows).flatMap(({ key, rows }): Item[] => {
    const row = rows[0] as BandRow
    const { mark, level, now = '' } = row
    const item = { mark, hasMark: true, level }
    if (rows.length === 1) {
      const [first, ...others] = row.tasks.length > 0 ? row.tasks.map(task => ({ text: task.text, agent: task.agent })) : [{ text: now, agent: row.agent }]
      const sides = mark === 'needs' ? [{ agent: '', word: 'you' }] : sidesOf(first!.agent)
      return [
        { ...item, name: row.text, text: first!.text, sides, ...planPress(row) },
        ...others.map(one => ({ ...item, hasMark: false, name: '', text: one.text, sides: sidesOf(one.agent), ...planPress(row) })),
      ]
    }
    if (names !== 'press') {
      const all = rows.map(one => (names === 'full' ? one.text : one.text.trim().split(/\s+/)[0]))
      return [{ ...item, name: all.join(names === 'full' ? ', ' : ' '), text: now, sides: [{ agent: '', word: mark === 'needs' ? 'you' : '' }] }]
    }
    const own = `${list.path} ${key}`
    const isOpen = opened.includes(own)
    return [
      { ...item, name: rows.map(one => one.text.trim().split(/\s+/)[0]).join(' '), text: now, sides: [{ agent: '', word: isOpen ? '▾ less' : '▸ names' }], press: { kind: 'names', key: own } },
      ...(isOpen ? rows.map(one => ({ ...item, hasMark: false, name: one.text, text: '', sides: sidesOf(one.agent), ...planPress(one) })) : []),
    ]
  })

  // The widths of the columns. The agent and the state go when the name and the text have no room beside them.
  const sides = items.flatMap(one => one.sides)
  const taken = (cells: number) => (cells > 0 ? cells + COLUMN_GAP : 0)
  const longest = (values: string[]) => Math.max(0, ...values.map(widthOf))
  const words = longest(sides.map(one => one.word))
  const word = width - 2 - taken(words) >= LEAST_TEXT ? words : 0
  const agents = Math.min(longest(sides.map(one => one.agent)), Math.floor(width / 3))
  const agent = width - 2 - taken(word) - taken(agents) >= LEAST_TEXT ? agents : 0
  const isWide = width >= WIDE_BAND
  const nameWidth = longest(items.filter(one => one.text !== '').map(one => one.name).filter(name => widthOf(name) <= NAME_CELLS))

  const lines: BandLine[] = []
  for (const item of items) {
    const { mark: markStyle, text: style, glyph } = BAND_MARKS[item.mark]
    const lead = Math.max(2, Math.min(2 + 2 * Math.min(item.level, BAND_LEVELS), width - LEAST_TEXT))
    // The lines of texts beside each other, with the agent and the state of `side` in the first line. With no `side`, the
    // texts also have the cells of these columns.
    const put = (texts: { text: string; width: number }[], hasMark: boolean, side?: Side) => {
      const wrapped = texts.map(one => wrapTo(one.text, one.width, widthOf))
      for (let at = 0; at < Math.max(...wrapped.map(one => one.length)); at++) {
        const cells: Cell[] = [{ text: at === 0 && hasMark ? padTo(`${' '.repeat(lead - 2)}${glyph}`, lead, widthOf) : ' '.repeat(lead), style: markStyle }]
        texts.forEach((one, place) => cells.push({ text: (place > 0 ? ' '.repeat(COLUMN_GAP) : '') + padTo(wrapped[place]![at] ?? '', one.width, widthOf), style }))
        const own = side && at === 0 ? side : { agent: '', word: '' }
        if (side && agent > 0 && side.agent !== '') cells.push({ text: ' '.repeat(COLUMN_GAP) + padTo(cutTo(own.agent, agent, widthOf), agent, widthOf), style: item.mark === 'doing' ? {} : { dimColor: true } })
        if (side && word > 0) cells.push({ text: ' '.repeat(COLUMN_GAP) + padTo(own.word, word, widthOf), style: WORD_STYLES[own.word] ?? { dimColor: true } })
        lines.push({ cells, ...(at === 0 && hasMark ? { mark: item.mark } : {}), ...(item.press ? { press: item.press } : {}) })
      }
    }
    const [side, ...otherSides] = item.sides as [Side, ...Side[]]
    // The cells for the name and the text: a line with no agent also has the cells of the agent.
    const roomOf = (one: Side) => width - lead - (one.agent === '' ? 0 : taken(agent)) - taken(word)
    const room = roomOf(side)
    const beside = nameWidth - (lead - 2)
    if (item.text === '') put([{ text: item.name, width: room }], item.hasMark, side)
    else if (isWide && widthOf(item.name) <= beside) put([{ text: item.name, width: beside }, { text: item.text, width: room - beside - COLUMN_GAP }], item.hasMark, side)
    else if (isWide) {
      put([{ text: item.name, width: width - lead }], item.hasMark)
      put([{ text: '', width: beside }, { text: item.text, width: room - beside - COLUMN_GAP }], false, side)
    } else if (item.name === '') put([{ text: item.text, width: room }], false, side)
    else {
      put([{ text: item.name, width: room }], item.hasMark, side)
      put([{ text: item.text, width: width - lead }], false)
    }
    for (const one of otherSides) put([{ text: '', width: roomOf(one) }], false, one)
  }
  return lines
}

// The line with the name of a list, `columns` wide: the top line of the band for the first list, and a line between two
// lists for each other list.
export function bandTitleOf(name: string, columns: number, isFirst: boolean, widthOf: (text: string) => number = cellsOf): TopCell[] {
  return [
    { kind: 'frame', key: 'corner', text: isFirst ? '╭─ ' : '├─ ' },
    { kind: 'name', label: cutTo(name, Math.max(1, columns - 7), widthOf) },
    { kind: 'frame', key: 'fill start', text: ' ' },
    { kind: 'fill' },
    { kind: 'frame', key: 'corner end', text: isFirst ? '─╮' : '─┤' },
  ]
}

// The box above a dialog: the name of the first list for the first line, and at most 9 lines of at most 39 cells. The name of each other list has its own line. No press works there, so a shared line has only the first words.
export function bandDialogOf(lists: BandList[], states: Record<string, string>) {
  const lines = lists.flatMap((list, at) => [
    ...(at > 0 ? [{ cells: [{ text: cutTo(list.name, LINE_CELLS), style: { bold: true } }] }] : []),
    ...linesOfBand(list, { width: LINE_CELLS, states, opened: [], names: 'first', widthOf: cellsOf }).map(({ cells }) => ({ cells })),
  ])
  const hidden = lines.length - (DIALOG_LINES - 1)
  const body: { cells: Cell[] }[] = lines.length <= DIALOG_LINES
    ? lines
    : [...lines.slice(0, DIALOG_LINES - 1), { cells: [{ text: `↓ ${hidden} more lines`, style: { dimColor: true } }] }]
  return { name: cutTo(lists[0]?.name ?? '', LINE_CELLS), body }
}

// The color of an unread document: a token of the theme of Claude Code. Pi has no such token, so it gets the hex color of
// that token in the theme `urple`.
export const UNREAD_COLOR = { claude: 'bashBorder', pi: '#ff8fd0' } as const

// The title of a document in its tab and in the band: with no "Plan: " before it.
export function tabTitleOf(title: string) {
  return isPlan(title) ? title.slice(PLAN_TITLE.length) : title
}

// The document that the line "New to read" names: the document in view (`shown`) when it is unread, else the newest unread
// document. Undefined while the pane is on the screen (`isOnScreen`), or with no unread document: then there is no line.
// The line and the command /sidecar open this document.
export function newToRead(tabs: ReadTab[], shown: string, isOnScreen: boolean) {
  if (isOnScreen) return undefined
  const unread = tabs.filter(one => one.unread !== undefined)
  return unread.find(one => one.path === shown) ?? unread.sort((a, b) => (b.unread as number) - (a.unread as number))[0]
}

// The cells of a title that the line "New to read" keeps before the command goes.
const LEAST_TITLE = 10

// The line "New to read" for the document `doc`, `width` cells wide: `text` in the color of an unread document, and the
// command (dim) at the right end. The title is cut when the line is too narrow.
export function newToReadLine(tabs: ReadTab[], doc: ReadTab, width: number, widthOf: (text: string) => number = cellsOf) {
  const others = tabs.filter(one => one.unread !== undefined && one.path !== doc.path).length
  const start = '• New to read: '
  const end = others > 0 ? ` and ${others} more` : ''
  const title = tabTitleOf(doc.title)
  const command = '  /sidecar'
  const room = width - widthOf(start + end)
  const hasCommand = room - widthOf(command) >= Math.min(LEAST_TITLE, widthOf(title))
  const left = width - (hasCommand ? widthOf(command) : 0)
  const text = cutTo(start + cutTo(title, Math.max(1, left - widthOf(start + end)), widthOf) + end, left, widthOf)
  return { path: doc.path, text: padTo(text, left, widthOf), command: hasCommand ? command : '' }
}

// The tab row: "+", then each open tab, on as many lines as the tabs need.

// The key of "+" among the paths of the tabs.
export const PLUS = '+'
const PLUS_CELLS = 3
// A cell of the tab row: "+" or a tab. It starts at the column `at` and is `width` cells wide. `pieces` are its texts: the
// line before a tab, the title with its dot or space, and the close mark, which only the tab in view has.
export type TabCell = { path: string; at: number; width: number; isUnread: boolean; isView: boolean; pieces: { kind: 'line' | 'title' | 'close'; text: string }[] }

// The lines of the tab row, `width` cells wide. `shown` is the tab in view, or `PLUS` while the "+" list is in view. A tab that
// does not fit starts a new line, below the first tab of the first line. Only a title that is wider than a line is cut.
export function tabLinesOf(tabs: ReadTab[], shown: string, width: number, widthOf: (text: string) => number = cellsOf) {
  const lines: TabCell[][] = [[{ path: PLUS, at: 0, width: PLUS_CELLS, isUnread: false, isView: shown === PLUS, pieces: [{ kind: 'title', text: ' + ' }] }]]
  let at = PLUS_CELLS
  for (const tab of tabs) {
    const isView = tab.path === shown
    const isUnread = tab.unread !== undefined
    const close = isView ? '✕ ' : ''
    const title = `${isUnread ? '•' : ' '}${cutTo(tabTitleOf(tab.title), Math.max(1, width - PLUS_CELLS - 3 - widthOf(close)), widthOf)} `
    const cells = 1 + widthOf(title) + widthOf(close)
    if (at > PLUS_CELLS && at + cells > width) {
      lines.push([])
      at = PLUS_CELLS
    }
    lines.at(-1)!.push({ path: tab.path, at, width: cells, isUnread, isView, pieces: [{ kind: 'line', text: '│' }, { kind: 'title', text: title }, ...(isView ? [{ kind: 'close' as const, text: close }] : [])] })
    at += cells
  }
  return lines
}

// What is at the column `column` of the line `line` of the tab row (each from 0): "+" or a tab, and whether it is the close mark.
export function tabTargetAt(lines: TabCell[][], line: number, column: number) {
  const cell = lines[line]?.find(one => column >= one.at && column < one.at + one.width)
  return cell && { path: cell.path, isClose: cell.pieces.at(-1)?.kind === 'close' && column >= cell.at + cell.width - 2 }
}

// The place (from 0) of the tab `path` during a drag, for `movedIn`: the place that puts the tab below the pointer. Beside the
// last tab of a line, the tab comes after that tab. A pointer above or below the row counts for the nearest line. In
// each other case the tab stays, so it does not jump between two places.
export function dragPlaceOf(tabs: ReadTab[], shown: string, path: string, pointer: { line: number; column: number }, width: number, widthOf: (text: string) => number = cellsOf) {
  const now = tabs.findIndex(one => one.path === path)
  if (now < 0) return now
  const places = [now, ...tabs.keys()]
  const isBelow = (to: number) => {
    const lines = tabLinesOf(movedIn(tabs, path, to, () => true), shown, width, widthOf)
    return tabTargetAt(lines, Math.max(0, Math.min(lines.length - 1, pointer.line)), pointer.column)?.path === path
  }
  const place = places.find(isBelow)
  if (place !== undefined) return place
  if (pointer.column < PLUS_CELLS) return pointer.line <= 0 ? 0 : now
  const lines = tabLinesOf(tabs, shown, width, widthOf)
  const last = lines[Math.max(0, Math.min(lines.length - 1, pointer.line))]!.at(-1) as TabCell
  if (pointer.column < last.at + last.width || last.path === path) return now
  return tabs.filter(one => one.path !== path).findIndex(one => one.path === last.path) + 1
}

// The mark of the keys after Left (`by` -1) or Right (1): it goes through "+" and all tabs, over the ends of the lines, and
// stops at the first and the last.
export function markAfter(tabs: { path: string }[], mark: string, by: number) {
  const marks = [PLUS, ...tabs.map(one => one.path)]
  return marks[Math.max(0, Math.min(marks.length - 1, Math.max(0, marks.indexOf(mark)) + by))] as string
}

// The line above the text of a tab with versions before it: the version that shows, and the links to the version before
// it and back to the newest. Undefined for a document with no version before it.
export function versionLineOf(tab: ReadTab) {
  if (!tab.versions) return undefined
  const all = [...tab.versions, tab.path]
  const at = all.indexOf(tab.old ?? tab.path)
  const links = [
    ...(at > 0 ? [{ label: `Open version ${at}`, path: all[at - 1] as string }] : []),
    ...(at < all.length - 1 ? [{ label: `Back to version ${all.length}`, path: tab.path }] : []),
  ]
  return { text: `Version ${at + 1} of ${all.length}`, links }
}

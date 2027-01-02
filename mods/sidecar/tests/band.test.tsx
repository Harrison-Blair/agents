import { expect, mock, test } from 'claude-code/testing'
import type { Engine, Mounted } from 'claude-code/testing'
import type { On } from 'claude-code'
import { BAND_EXAMPLE } from './cases'
import { DIR, BAND, normal, pane, scroll, show, standIn, topOf } from './helpers'
import { columnsOf, cellsOf, cutTo, MARKS, parse, planOf, planRows, planTasks, readBand, sectionOf } from '../hooks/list.ts'
import type { Entry } from './helpers'

const START = { cwd: '/home/u/app', surface: 'terminal', isInteractive: true } as const
const COMPOSE = { model: 'fixture', promptModel: 'fixture', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [] } as const

// The list file "Tasks" of "Result".
const TASKS = [
  '# Tasks',
  '',
  '- [x] Read the band API :: explorer-1 (haiku-5-5)',
  '  - [x] Find the row limits :: explorer-1 (haiku-5-5)',
  '- [~] Draw the task list :: builder-1 (sonnet-5-5)',
  '  - [x] Frame with names :: builder-1 (sonnet-5-5)',
  '  - [~] Indented rows :: builder-1 (sonnet-5-5)',
  '- [ ] Review the mod',
  '',
].join('\n')
const REVIEW = '# Review notes\n\n- [ ] Check the names\n- [ ] Check the colors\n'

// The parts of the frame: the line with the name of a list, a line between the side borders, and the bottom line.
// The top line has the control "Show completed", which is only its arrow below 34 columns.
const titleOf = (name: string, columns: number, isFirst = true, control = '▸ Show completed') => {
  const end = !isFirst ? '─┤' : ` ${columns < 34 ? '▸' : control} ─╮`
  return `${isFirst ? '╭─' : '├─'} ${name} ${'─'.repeat(columns - 4 - cells(name) - cells(end))}${end}`
}
const sideOf = (text: string, columns: number) => `│ ${text}${' '.repeat(columns - 4 - cells(text))} │`
// The line of a row whose columns after the name have the texts `values`, each as wide as its column: 2 cells are before each
// column, and the arrow is at the right border after a space.
const columnsAt = (text: string, columns: number, values: string[], arrow = ' ') => {
  const end = `${values.map(value => `  ${value}`).join('')} ${arrow}`
  return sideOf(`${text}${' '.repeat(columns - 4 - cells(text) - cells(end))}${end}`, columns)
}
// The status of a row by its mark, as wide as its column. A line with no mark has no status.
const WORDS: Record<string, string> = { '▲': 'needs-you', '●': 'in-progress', '✻': 'in-progress', '□': 'to-do', '–': 'on-hold', '✓': 'done' }
const wordOf = (text: string) => (WORDS[text.trimStart()[0] ?? ''] ?? '').padEnd(11)
// The line of a row in a list with no agent and no model: the status shows from 43 columns.
const taskOf = (text: string, columns: number, arrow = ' ') => columnsAt(text, columns, columns < 43 ? [] : [wordOf(text)], arrow)
// The line of a row with its status and its agent, in a band with no room for the model. The agent column has `width` cells.
const agentOf = (text: string, agent: string, width: number, columns: number, arrow = ' ') =>
  columnsAt(text, columns, [wordOf(text), agent + ' '.repeat(Math.max(0, width - cells(agent)))], arrow)
// The line of a row with no agent in the box above a dialog: 24 cells for the mark and the name, then the status.
const boxLine = (text: string) => `${text}${' '.repeat(24 - cells(text))}  ${wordOf(text)}`.trimEnd()
const bottomOf = (columns: number) => `╰${'─'.repeat(columns - 2)}╯`

// 30 rows "Task 1" to "Task 30". `marks` gives the box of each row by its number; the others are open.
function thirty(marks: Record<number, string>, notes: Record<number, string> = {}) {
  const lines = ['# Tasks']
  for (let n = 1; n <= 30; n++) lines.push(`- [${marks[n] ?? ' '}] Task ${n}${notes[n] ? ` :: ${notes[n]}` : ''}`)
  return lines.join('\n')
}

// Stands for Claude Code: the shared stand-in with the scratchpad of the session, the read of a file, and the clock.
// A read compares the path in the form of the test paths (normal).
function engine(on: On, files: Record<string, Entry>) {
  const seen = standIn(on, files, { scratchpad: DIR })
  on('fs.read', (_, e) => {
    const path = normal(e.path)
    seen.reads.push(path)
    const entry = seen.files[path]
    // A read follows a symbolic link to its text.
    const text = typeof entry === 'string' ? entry : entry?.text
    if (text === undefined || seen.failing.has(path)) return { deny: `ENOENT: no such file or directory, open '${e.path}'` }
    return { value: text }
  })
  const clock = mock.clock(on)
  return { seen, clock }
}

function band(maxRows: number, bodyColumns: number, hasSurvey = false) {
  return {
    plugin: 'sidecar', surface: 'terminal', component: 'AbovePrompt',
    props: {
      hasSurvey, isCollapsed: false, isWorking: false, maxRows, bodyColumns,
      scroll: { offset: 0, bodyRows: Math.max(0, maxRows - 1) }, view: {},
    },
  } as const
}

// A small layout of the drawn tree, as the terminal lays out a row: each line is one row Box.
// A Box with flexGrow takes the columns that the other children leave. A Text with wrap="truncate" that is too wide
// ends with "…". A Box with overflow="hidden" cuts its text with no "…". Each other text that is too wide throws,
// because the frame then breaks. A CJK character and an emoji take 2 columns.
type Node = { type: string; props?: Record<string, unknown>; children?: unknown[] }
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{1F300}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u
function cells(text: string) {
  let count = 0
  for (const one of text) count += WIDE.test(one) ? 2 : 1
  return count
}
// A moving icon of the band, as the sign of its state: the frame in view changes with the time. The tests of the motion read it.
function iconOf(props: Record<string, unknown>) {
  if (props.width !== 1 || props.height !== 1) throw new Error(`an icon has ${String(props.width)} columns and ${String(props.height)} lines`)
  return String(props.key).startsWith('icon work ') ? '●' : '▲'
}
// A cell that a tree does not paint: it shows what is below it. An empty Box has these cells, and the terminal keeps one before
// a Button that holds a Box.
const CLEAR = '\0'
const startOf = ({ type, children = [] }: Node) => (type === 'Button' && children.some(child => (child as Node)?.type === 'Box') ? CLEAR : '')
// The line `below` with the text `above` over it, from the column `left`.
function layOver(below: string, above: string, left: number) {
  const out = [...below]
  for (const [at, one] of [...above].entries()) {
    if (one === CLEAR) continue
    if (at + left < 0) throw new Error(`the text "${above}" starts before its line`)
    if ((out[at + left] ?? ' ') !== ' ') throw new Error(`the text "${above}" hides "${below}"`)
    out[at + left] = one
  }
  return Array.from(out, one => one ?? ' ').join('')
}
function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  if (!node || typeof node !== 'object') return ''
  const { type, props = {}, children = [] } = node as Node
  // A Button with no children draws its label.
  if (type === 'Button' && children.length === 0) return String(props.label ?? '')
  if (type === 'Client') return iconOf(props)
  if (type === 'Box' && children.length === 0) return CLEAR.repeat(Number(props.width ?? 0))
  return startOf(node as Node) + children.map(textOf).join('')
}
function naturalOf(node: unknown): number {
  if (typeof node === 'string') return cells(node)
  const { type, props = {}, children = [] } = node as Node
  if (type === 'Box' && typeof props.width === 'number') return props.width
  if (type === 'Box') return Number(props.paddingLeft ?? 0) + children.reduce((sum: number, child) => sum + naturalOf(child), 0)
  return cells(textOf(node))
}
function fit(text: string, width: number, ending: string) {
  if (width === 0) return ''
  if (cells(text) <= width) return text + ' '.repeat(width - cells(text))
  let out = ''
  for (const one of text) {
    if (cells(out + one) > width - cells(ending)) break
    out += one
  }
  return out + ending + ' '.repeat(width - cells(out + ending))
}
// The props of a Box that this layout reads. A Box with another prop throws, because the layout cannot draw it as the terminal does.
// flexShrink is read only as a check: the layout throws when a row is too wide, thus no Box shrinks. A key has no effect on the layout.
const BOX_PROPS = new Set(['key', 'flexDirection', 'width', 'height', 'flexGrow', 'flexShrink', 'overflow', 'paddingLeft', 'position', 'top', 'left'])
// The values that the layout models. Another value throws. flexGrow 1: each growing Box gets an equal part.
// flexShrink 0: no Box shrinks. overflow "hidden": the text is cut. position "absolute": the Box is over the line. A width, a height, and a paddingLeft are whole columns or lines.
const BOX_VALUES: Record<string, (value: unknown) => boolean> = {
  key: () => true,
  flexDirection: value => value === 'row' || value === 'column',
  flexGrow: value => value === 1,
  flexShrink: value => value === 0,
  overflow: value => value === 'hidden',
  width: value => Number.isInteger(value) && (value as number) >= 0,
  height: value => Number.isInteger(value) && (value as number) >= 0,
  paddingLeft: value => Number.isInteger(value) && (value as number) >= 0,
  position: value => value === 'absolute',
  top: value => value === 0,
  left: value => Number.isInteger(value),
}
function checkProps(props: Record<string, unknown>) {
  for (const [name, value] of Object.entries(props)) {
    if (!BOX_PROPS.has(name)) throw new Error(`the layout does not read the Box prop "${name}"`)
    if (value !== undefined && !(BOX_VALUES[name] as (one: unknown) => boolean)(value)) throw new Error(`the layout does not model ${name}=${JSON.stringify(value)}`)
  }
}
function lay(node: unknown, width: number, isCut = false): string {
  if (typeof node === 'string' || (node as Node).type !== 'Box') {
    const text = textOf(node)
    if (cells(text) <= width || isCut) return fit(text, width, '')
    if (typeof node !== 'string' && (node as Node).props?.wrap === 'truncate') return fit(text, width, '…')
    throw new Error(`the text "${text}" is wider than its ${width} columns`)
  }
  const { props = {}, children = [] } = node as Node
  checkProps(props)
  // A line is one row of the terminal: each Box in it lays its children in a row and has a height of 1.
  if ((props.flexDirection ?? 'row') !== 'row') throw new Error(`a Box in a line has the direction "${String(props.flexDirection)}"`)
  if ((props.height ?? 1) !== 1) throw new Error(`a Box in a line has a height of ${String(props.height)}`)
  // A Box with a width takes that width, unless it grows. It is wider than its place only when the frame breaks.
  const own = typeof props.width === 'number' && !(Number(props.flexGrow ?? 0) > 0) ? props.width : width
  if (own > width && !isCut) throw new Error(`a Box of ${own} columns is wider than its ${width} columns`)
  const padding = Number(props.paddingLeft ?? 0)
  const inner = own - padding
  const all = children.filter(child => child !== null && child !== undefined && child !== false)
  const isOver = (child: unknown) => (child as Node).props?.position === 'absolute'
  const kids = all.filter(child => !isOver(child))
  const grows = kids.filter(child => typeof child === 'object' && Number((child as Node).props?.flexGrow ?? 0) > 0)
  // A Text with wrap="truncate" gets at most the columns that the other children leave.
  const isShort = (child: unknown) => typeof child === 'object' && (child as Node).type === 'Text' && (child as Node).props?.wrap === 'truncate'
  const hard = kids.filter(child => !grows.includes(child) && !isShort(child)).reduce((sum: number, child) => sum + naturalOf(child), 0)
  const widthOf = (child: unknown) => (isShort(child) ? Math.min(naturalOf(child), Math.max(0, inner - hard)) : naturalOf(child))
  const fixed = kids.filter(child => !grows.includes(child)).reduce((sum: number, child) => sum + widthOf(child), 0)
  // A Box with overflow="hidden" cuts its text only with a height of 1. With no height, a text that is too wide wraps
  // and the Box gets more lines: a live check (T1 fix 1) showed the band grow by many lines.
  const cut = isCut || (props.overflow === 'hidden' && props.height === 1)
  if (fixed > inner && !cut) throw new Error(`a row of ${fixed} columns is wider than its ${inner} columns`)
  // A Box that grows starts at its width, or at the width of its text when it has no width. That start can push the row.
  const basis = grows.reduce((sum: number, child) => sum + naturalOf(child), 0)
  if (fixed + basis > inner && !cut) throw new Error(`a Box that grows starts at ${basis} columns and pushes its row of ${inner} columns`)
  // Beside a long Text with wrap="truncate", the terminal shrinks each other child also, in proportion to its width. Its
  // text then wraps, and the row gets more lines. Only a Box with flexShrink 0 keeps its width.
  const shrinks = kids.filter(child => (child as Node).props?.flexShrink !== 0)
  const over = kids.reduce((sum: number, child) => sum + naturalOf(child), 0) - inner
  const natural = shrinks.reduce((sum: number, child) => sum + naturalOf(child), 0)
  for (const child of shrinks) {
    const size = naturalOf(child)
    if (over <= 0 || cut || isShort(child) || Math.round(size * (1 - over / natural)) >= size) continue
    throw new Error(`the text "${textOf(child)}" shrinks beside a long text and wraps`)
  }
  let out = ' '.repeat(padding)
  for (const child of kids) out += lay(child, grows.includes(child) ? Math.floor((inner - fixed) / grows.length) : widthOf(child), cut)
  for (const { props: place = {}, children: parts = [] } of all.filter(isOver) as Node[]) {
    checkProps(place)
    out = layOver(out, parts.map(textOf).join(''), padding + Number(place.left ?? 0))
    if (cells(out.trimEnd()) > width && !cut) throw new Error(`the text "${out}" is wider than its ${width} columns`)
  }
  return fit(out, width, '')
}

// The paint map of a tree: each character of each Text is one marker, with the style that it gets from its Texts.
// "S" is a struck character, "s" a struck space, "c" a space with a color, "x" each other character, and " " a space
// with no style. A live check (T1 fix 1) showed that Claude Code moves the cursor over a space with no style and over
// each cell that no Text draws: herdr then draws the strikethrough of the text before such a cell over it. The layout of
// the paint map gives " " for each of those cells. The map is for text of 1 cell for each character.
type Style = { color?: unknown; strikethrough?: unknown }
function paintOf(node: unknown, style: Style = {}): unknown {
  if (typeof node === 'string') {
    return [...node].map(one => {
      if (one !== ' ') return style.strikethrough ? 'S' : 'x'
      return style.strikethrough ? 's' : style.color ? 'c' : ' '
    }).join('')
  }
  if (!node || typeof node !== 'object') return node
  const { type, props = {}, children = [] } = node as Node
  if (type === 'Client') return { type: 'Text', props: {}, children: ['x'] }
  if (type === 'Box') return { ...(node as Node), children: children.map(child => paintOf(child, style)) }
  const own: Style = { color: props.color ?? style.color, strikethrough: props.strikethrough ?? style.strikethrough }
  return { type: 'Text', props: { wrap: props.wrap }, children: [startOf(node as Node) + children.map(child => textOf(paintOf(child, own))).join('')] }
}

type Band = Mounted<'terminal', 'AbovePrompt'>
// The lines of the frame as the terminal draws them, or none when the band draws nothing.
async function frameOf(ui: Band, columns: number) {
  if (await ui.keepsBeneath()) return []
  const root = (await ui.drawn()) as Node
  // The root lays its lines in a column. A root in a row puts all its lines in one line.
  if (root.props?.flexDirection !== 'column') return [lay(root, columns)]
  // The root has the rules of each other Box: the lines get its width minus its paddingLeft. It has no height.
  const props = root.props ?? {}
  checkProps(props)
  if (props.height !== undefined) throw new Error(`the frame has a height of ${String(props.height)}`)
  const own = typeof props.width === 'number' ? props.width : columns
  if (own > columns) throw new Error(`a frame of ${own} columns is wider than its ${columns} columns`)
  const padding = Number(props.paddingLeft ?? 0)
  return (root.children ?? []).map(line => ' '.repeat(padding) + lay(line, own - padding) + ' '.repeat(columns - own))
}

// The names of the lists, in their sequence. Each name is bold.
async function namesOf(ui: Band) {
  const bold = (node: unknown): string[] => {
    if (!node || typeof node !== 'object') return []
    const one = node as Node
    return one.type === 'Text' && one.props?.bold === true ? [textOf(one)] : (one.children ?? []).flatMap(bold)
  }
  const lines = ((await ui.drawn()) as Node).children ?? []
  return lines.filter(line => /^[╭├]/.test(textOf(line))).flatMap(bold)
}
// The lines between the borders of the frame, without the lines of the names.
async function rowsIn(ui: Band, columns: number) {
  return (await frameOf(ui, columns)).slice(1, -1).filter(line => !line.startsWith('├'))
}

// A press on "Show completed": the band gives the keys back to the prompt during 100 ms.
async function toggle(ui: Band, clock: { advance: (ms: number) => Promise<unknown> }) {
  const pressed = ui.press({ key: 'completed' })
  await clock.advance(100)
  await pressed
}

async function started($: Engine) {
  await $.session.start(START)
}

test('The band shows each row that is not done on one line: the name, the status, the agent and the model', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await frameOf(ui, 86)).toEqual([
    titleOf('Tasks', 86),
    columnsAt('● Draw the task list', 86, ['in-progress', 'builder-1', 'sonnet-5-5']),
    columnsAt('  ● Indented rows', 86, ['in-progress', 'builder-1', 'sonnet-5-5']),
    columnsAt('□ Review the mod', 86, ['to-do      ', '         ', '          ']),
    bottomOf(86),
  ])
  await ui.unmount()
})

test('A long agent name is never cut: the agent column goes while the name has less than 24 cells', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: '# Tasks\n- [x] Read :: explorer (haiku-5-5)\n- [~] Write :: agents-coordinator\n' })
  await started($)
  // 50 columns: 4 for the borders, 2 for the arrow, 20 for the agent, and 24 for the name. The status goes before the agent.
  for (const [columns, line] of [[50, columnsAt('● Write', 50, ['agents-coordinator'])], [49, columnsAt('● Write', 49, [])]] as const) {
    const ui = await $.ui.mount(band(3, columns))
    expect((await frameOf(ui, columns))[1]).toBe(line)
    await ui.unmount()
  }
})

test('C1: two lists show in one frame, one below the other: each has a line with its name, and only the top line has a press', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 57))
  expect(await frameOf(ui, 57)).toEqual([
    titleOf('Tasks', 57),
    agentOf('● Draw the task list', 'builder-1', 9, 57),
    agentOf('  ● Indented rows', 'builder-1', 9, 57),
    agentOf('□ Review the mod', '', 9, 57),
    titleOf('Review notes', 57, false),
    taskOf('□ Check the names', 57),
    taskOf('□ Check the colors', 57),
    bottomOf(57),
  ])
  expect(await namesOf(ui)).toEqual(['Tasks', 'Review notes'])
  expect((await ui.findAll({ type: 'Button' })).map(one => one.text)).toEqual(['▸ Show completed'])
  await ui.unmount()
})

test('C10: no band folder, or a folder with no list, draws no frame, also after more reads', async ($, on) => {
  const { seen, clock } = engine(on, {})
  seen.folders.clear()
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  await clock.advance(3000)
  expect(seen.lists).toBe(4)
  expect(await frameOf(ui, 86)).toEqual([])
  seen.folders.add(BAND)
  seen.files[`${BAND}/notes.md`] = '# Notes\n\nNo task line.\n'
  await clock.advance(1000)
  expect(seen.lists).toBe(5)
  expect(await frameOf(ui, 86)).toEqual([])
  await ui.unmount()
})

test('C11: a second list comes: it shows in the sequence of the file names, and the first list stays', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/b.md`]: '# Second\n- [ ] b\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Second'])
  seen.files[`${BAND}/a.md`] = '# First\n- [ ] a\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['First', 'Second'])
  expect(await rowsIn(ui, 60)).toEqual([taskOf('□ a', 60), taskOf('□ b', 60)])
  await ui.unmount()
})

test('C12: the first lists that come show', async ($, on) => {
  const { seen, clock } = engine(on, {})
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await frameOf(ui, 60)).toEqual([])
  seen.files[`${BAND}/b.md`] = '# Second\n- [ ] b\n'
  seen.files[`${BAND}/a.md`] = '# First\n- [ ] a\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['First', 'Second'])
  expect((await frameOf(ui, 60))[1]).toBe(taskOf('□ a', 60))
  await ui.unmount()
})

test('C13: a list goes away: the other lists stay; with no list, the frame goes', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n', [`${BAND}/c.md`]: '# C\n- [ ] c\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['A', 'B', 'C'])
  // The agent writes the file with no content.
  seen.files[`${BAND}/b.md`] = ''
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['A', 'C'])
  delete seen.files[`${BAND}/a.md`]
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['C'])
  seen.files[`${BAND}/c.md`] = ''
  await clock.advance(1000)
  expect(await frameOf(ui, 60)).toEqual([])
  await ui.unmount()
})

test('C14: a write through a temporary file and a rename keeps the lists; the band ignores a.md~', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n- [ ] z\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  // The tool writes b.md~, then renames it over b.md.
  seen.files[`${BAND}/b.md~`] = '# B\n- [x] b\n- [ ] z\n'
  await clock.advance(1000)
  expect(await rowsIn(ui, 60)).toEqual(['□ a', '□ b', '□ z'].map(row => taskOf(row, 60)))
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  seen.files[`${BAND}/b.md`] = '# B\n- [x] b\n- [ ] z\n'
  delete seen.files[`${BAND}/b.md~`]
  await clock.advance(1000)
  expect(await rowsIn(ui, 60)).toEqual([taskOf('□ a', 60), taskOf('□ z', 60)])
  await ui.unmount()
})

test('C15: an empty or half written file draws the task lines that its text has; the next read corrects it; no file changes', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await frameOf(ui, 40)).toEqual([])
  seen.files[`${BAND}/a.md`] = '# Tasks\n- [ ] one\n- [ ] tw'
  await clock.advance(1000)
  expect((await frameOf(ui, 40)).slice(1, -1)).toEqual(['│ □ one' + ' '.repeat(32) + '│', '│ □ tw' + ' '.repeat(33) + '│'])
  seen.files[`${BAND}/a.md`] = '# Tasks\n- [ ] one\n- [ ] two\n'
  await clock.advance(1000)
  expect((await frameOf(ui, 40)).slice(1, -1)).toEqual(['│ □ one' + ' '.repeat(32) + '│', '│ □ two' + ' '.repeat(32) + '│'])
  expect(seen.changes).toEqual([])
  await ui.unmount()
})

test('C16: a file that goes away between the list and the read, or whose read fails, is skipped; the other lists draw', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  seen.failing.add(`${BAND}/a.md`)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['B'])
  seen.failing.clear()
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  await ui.unmount()
})

test('C18: after /clear or /resume, the band shows the lists of that session', async ($, on) => {
  // The new folder sorts before the old folder.
  const second = '/tmp/claude-1000/s/000000000000/scratchpad'
  const { seen } = engine(on, {
    [`${BAND}/a.md`]: '# Old A\n- [ ] a\n', [`${BAND}/b.md`]: '# Old B\n- [ ] b\n',
    [`${second}/band/x.md`]: '# New X\n- [ ] x\n', [`${second}/band/y.md`]: '# New Y\n- [ ] y\n',
  })
  seen.folders.add(`${second}/band`)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Old A', 'Old B'])
  seen.scratchpad = second
  await $.session.load({ id: 'second-session' })
  expect(await namesOf(ui)).toEqual(['New X', 'New Y'])
  // After /clear the new folder has no list: no frame.
  seen.scratchpad = '/tmp/claude-1000/s/333333333333/scratchpad'
  await $.session.load({ messages: [] })
  expect(await frameOf(ui, 60)).toEqual([])
  await ui.unmount()
})

test('R24: a read that started before /clear is dropped: the lists of the new session show', async ($, on) => {
  const second = '/tmp/claude-1000/s/222222222222/scratchpad'
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# Old\n- [ ] a\n', [`${second}/band/x.md`]: '# New\n- [ ] x\n' })
  seen.folders.add(`${second}/band`)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  // The next read of the old folder waits in fs.list until the test lets it go.
  let release = () => {}
  seen.hold = new Promise<void>(resolve => (release = resolve))
  const reached = new Promise<void>(resolve => (seen.reached = resolve))
  const tick = clock.advance(1000)
  await reached
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  release()
  await tick
  await clock.settle()
  expect(await namesOf(ui)).toEqual(['New'])
  await ui.unmount()
})

test('R24: during the first read after /clear, the frame shows no list of the session before', async ($, on) => {
  const old = '/tmp/claude-1000/s/999999999999/scratchpad'
  const { seen } = engine(on, { [`${old}/band/a.md`]: '# Old\n- [ ] a\n', [`${BAND}/x.md`]: '# New\n- [ ] x\n' })
  seen.folders.add(`${old}/band`)
  seen.scratchpad = old
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['Old'])
  // The list of the new folder waits in fs.list until the test lets it go.
  let release = () => {}
  seen.hold = new Promise<void>(resolve => (release = resolve))
  const reached = new Promise<void>(resolve => (seen.reached = resolve))
  seen.scratchpad = DIR
  const loading = $.session.load({ messages: [] })
  await reached
  expect(await frameOf(ui, 40)).toEqual([])
  release()
  await loading
  expect(await namesOf(ui)).toEqual(['New'])
  await ui.unmount()
})

test('C62: a switch that Claude Code refuses changes nothing: the lists stay with their rows', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  // The stand-in refuses the load, and the band folder of the session stays.
  expect(await $.session.load({ messages: [] })).toEqual({ skip: 'the test binds no conversation' })
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  expect(await rowsIn(ui, 40)).toEqual([taskOf('□ a', 40), taskOf('□ b', 40)])
  await ui.unmount()
})

test('C10: a list shows, then the band folder goes away: the frame goes', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['A'])
  seen.folders.delete(BAND)
  await clock.advance(1000)
  expect(await frameOf(ui, 40)).toEqual([])
  await ui.unmount()
})

test('R3: a change of a file shows at the read 1000 ms after the last read, not before', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n- [ ] z\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  seen.files[`${BAND}/a.md`] = '# A\n- [x] a\n- [ ] z\n'
  await clock.advance(999)
  expect(await rowsIn(ui, 40)).toEqual([taskOf('□ a', 40), taskOf('□ z', 40)])
  await clock.advance(1)
  expect(await rowsIn(ui, 40)).toEqual([taskOf('□ z', 40)])
  await ui.unmount()
})

test('R3: a read that finds no change asks for no new draw and writes no state; a read that finds a change asks for one draw', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n- [ ] z\n' })
  let draws = 0
  let writes = 0
  on('ui.invalidate', ($, e, next) => {
    draws += 1
    return next(e)
  })
  on('state.set', ($, e, next) => {
    writes += 1
    return next(e)
  })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  draws = 0
  writes = 0
  await clock.advance(1000)
  expect({ draws, writes }).toEqual({ draws: 0, writes: 0 })
  seen.files[`${BAND}/a.md`] = '# A\n- [x] a\n- [ ] z\n'
  await clock.advance(1000)
  expect({ draws, writes }).toEqual({ draws: 1, writes: 0 })
  await ui.unmount()
})

test('C65: a read of the old folder that waits for the read of the hide during /clear draws no list of the old session', async ($, on) => {
  const second = '/tmp/claude-1000/s/444444444444/scratchpad'
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# Old\n- [ ] a\n', [`${second}/band/x.md`]: '# New\n- [ ] x\n' })
  seen.folders.add(`${second}/band`)
  // The next read of the hide waits until the test lets it go.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.get', async ($, e, next) => {
    if (holding) {
      holding = false
      reached()
      await new Promise<void>(resolve => (release = resolve))
    }
    return next(e)
  })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  // The old file changes, so the old read has new lists to write.
  seen.files[`${BAND}/a.md`] = '# Old\n- [~] a\n'
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const tick = clock.advance(1000)
  await there
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  expect(await namesOf(ui)).toEqual(['New'])
  release()
  await tick
  await clock.settle()
  expect(await namesOf(ui)).toEqual(['New'])
  await ui.unmount()
})

// G1: the draw of the band reads the hide first, then looks at the lists. A read of the band folder can
// change the lists during that wait: the list file is written with no content at the end of the work.
test('G1: lists that go empty while the band reads the hide end the draw with no frame and no error', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/a.md`]: '# Tasks\n- [ ] a\n' })
  // The next read of the hide waits until the test lets it go.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.get', async ($, e, next) => {
    if (holding && e.key === 'hidden') {
      holding = false
      reached()
      await new Promise<void>(resolve => (release = resolve))
    }
    return next(e)
  })
  await started($)
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const mounting = $.ui.mount(band(15, 40))
  await there
  // The list file has no content now. The read after a load finds no list.
  seen.files[`${BAND}/a.md`] = ''
  await $.session.load({ messages: [] })
  release()
  const ui = await mounting
  expect(await frameOf(ui, 40)).toEqual([])
  await ui.unmount()
})

test('C20: after a reload of the mod (session.start again) the timer reads, and the lists stay', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n- [ ] z\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await started($)
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  seen.files[`${BAND}/b.md`] = '# B\n- [x] b\n- [ ] z\n'
  await clock.advance(1000)
  expect(await rowsIn(ui, 60)).toEqual([taskOf('□ a', 60), taskOf('□ z', 60)])
  await ui.unmount()
})

test('C24: while a survey is in the band, the band draws nothing', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await started($)
  const ui = await $.ui.mount(band(15, 86, true))
  expect(await frameOf(ui, 86)).toEqual([])
  await ui.unmount()
})

test('C27: with Sidecar, the frame has the width of the band, and all lines of the lists also when the band permits fewer', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  for (const [rows, columns] of [[17, 83], [12, 95], [4, 95]] as const) {
    const ui = await $.ui.mount(band(rows, columns))
    const lines = await frameOf(ui, columns)
    expect(lines.length).toBe(8)
    expect(lines.every(line => cells(line) === columns)).toBe(true)
    expect(lines.at(-1)).toBe(`╰${'─'.repeat(columns - 2)}╯`)
    await ui.unmount()
  }
})

test('C28, C53: 30 rows, rows 1 to 9 done, a band of 7 lines: the band draws each row that is not done; no line ↑ or ↓', async ($, on) => {
  const marks: Record<number, string> = { 10: '~' }
  for (let n = 1; n <= 9; n++) marks[n] = 'x'
  engine(on, { [`${BAND}/tasks.md`]: thirty(marks, { 10: 'builder-1 (sonnet-5-5)' }) })
  await started($)
  const ui = await $.ui.mount(band(7, 56))
  const open = Array.from({ length: 20 }, (_, at) => agentOf(`□ Task ${at + 11}`, '', 9, 56))
  expect(await frameOf(ui, 56)).toEqual([titleOf('Tasks', 56), agentOf('● Task 10', 'builder-1', 9, 56), ...open, bottomOf(56)])
  await ui.unmount()
})

// A body line of 56 columns.
const task56 = (text: string, arrow = ' ') => taskOf(text, 56, arrow)

test('C55: the rows have the sequence of the file, in each state', async () => {
  const rowsOf = async (text: string) => {
    const { lists } = await readBand('', '/', async () => [{ name: 'l.md', isFile: true }], async () => text)
    return lists[0]?.rows.map(row => `${'  '.repeat(row.level)}${MARKS[row.mark].glyph} ${row.text}`)
  }
  expect(await rowsOf('- [ ] T1\n- [-] T2\n- [~] T3\n  - [x] T4\n- [!] T5\n- [x] T6\n- [~] T7')).toEqual(['□ T1', '– T2', '● T3', '  ✓ T4', '▲ T5', '✓ T6', '● T7'])
})

// The lines of the frame of one list file.
async function frameFor($: Engine, on: On, text: string, columns = 30, rows = 15) {
  engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(rows, columns))
  const lines = await frameOf(ui, columns)
  await ui.unmount()
  return lines
}
const line30 = (text: string) => `│ ${text}${' '.repeat(26 - cells(text))} │`

test('A band of 20 columns keeps its corners', async ($, on) => {
  const lines = await frameFor($, on, '# Tasks\n- [~] Task 1\n- [ ] Task 2\n', 20, 3)
  expect(lines).toEqual(['╭─ Tasks ────── ▸ ─╮', '│ ● Task 1         │', '│ □ Task 2         │', '╰──────────────────╯'])
})

test('C30: in a band of 18 columns a long text is cut, and each line keeps its borders', async ($, on) => {
  expect(await frameFor($, on, '# Tasks\n- [ ] Task 1\n- [~] A long task name\n', 18, 5)).toEqual([
    '╭─ Tasks ──── ▸ ─╮',
    '│ □ Task 1       │',
    '│ ● A long ta…   │',
    `╰${'─'.repeat(16)}╯`,
  ])
})

test('C46: a file name with a carriage return before .md is a list', async ($, on) => {
  engine(on, { [`${BAND}/a\rb.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['a b'])
  await ui.unmount()
})

test('C37: a word that is wider than the name column is cut', async ($, on) => {
  // 30 columns: 4 for the borders, 2 for the arrow, 2 for the mark, and 22 for the text.
  expect((await frameFor($, on, `- [ ] ${'a'.repeat(22)}\n- [ ] ${'a'.repeat(23)}\n`)).slice(1, -1)).toEqual([line30(`□ ${'a'.repeat(22)}`), line30(`□ ${'a'.repeat(21)}…`)])
})

test('C38 (changed by R12): a row with no text and a note is no row', async ($, on) => {
  expect((await frameFor($, on, '- [ ]  :: builder-1\n- [ ] a\n')).slice(1, -1)).toEqual([line30('□ a')])
})

test('C31: "- [ ] a" is a row at level 1, "    - [~] a" with 4 spaces is a row at level 3', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a\n    - [~] a\n')).slice(1, -1)).toEqual([line30('□ a'), line30('    ● a')])
})

test('C32: a line with 1 or 3 spaces of indent, or a tab indent, is ignored', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a\n - [ ] one\n   - [ ] three\n\t- [ ] tab\n')).slice(1, -1)).toEqual([line30('□ a')])
})

test('C33: a row at level 3 directly below a done row at level 1 draws at its indent, with the done row above it', async ($, on) => {
  const lines = await frameFor($, on, '# L\n- [x] a\n    - [ ] deep\n')
  expect(lines).toEqual([titleOf('L', 30), line30('✓ a'), line30('    □ deep'), bottomOf(30)])
})

test('C34: [!], [ ], [~], [-] draw their marks and a done row does not show; "* [ ] a", "-  [ ] a", "- [ ]a", "see - [ ] mid", "-  ] a", and "- [x a" are ignored', async ($, on) => {
  const text = '- [ ] open\n- [x] done\n- [X] big\n- [~] doing\n- [-] dash\n- [!] needs\n* [ ] star\n-  [ ] two\n- [ ]tight\nsee - [ ] mid\n-  ] nob\n- [x nob\n'
  expect((await frameFor($, on, text)).slice(1, -1)).toEqual(['□ open', '● doing', '– dash', '▲ needs'].map(line30))
})

test('C35: prose, an empty line, and a second heading are ignored', async ($, on) => {
  const lines = await frameFor($, on, '# First\nSome prose.\n\n# Second\n- [ ] a\n')
  expect(lines[0]).toBe(titleOf('First', 30))
  expect(lines.slice(1, -1)).toEqual([line30('□ a')])
})

test('C36: "- [ ] " with no text is ignored', async ($, on) => {
  expect((await frameFor($, on, '- [ ] \n- [ ] a\n')).slice(1, -1)).toEqual([line30('□ a')])
})

test('C37: a text of 300 characters is cut in one line, and a list with an agent of 205 characters has no status and no agent; the two borders stay', async ($, on) => {
  const lines = await frameFor($, on, `- [ ] ${'t'.repeat(300)} :: ${'n'.repeat(205)}\n`, 86)
  // 86 columns: 4 for the borders, 2 for the arrow, 2 for the mark, and 78 for the text.
  expect(lines.slice(1, -1)).toEqual([columnsAt(`□ ${'t'.repeat(77)}…`, 86, [])])
})

test('C63: a carriage return in a heading, a text, or a note draws as one space; CRLF stays a line end', async ($, on) => {
  const lines = await frameFor($, on, '# Delivery\rstatus\r\n- [~] Before\rAfter :: worker\r\n- [ ] a :: x\ry\r\n', 60)
  expect(lines).toEqual([titleOf('Delivery status', 60), agentOf('● Before After', 'worker', 6, 60), agentOf('□ a', 'x y', 6, 60), bottomOf(60)])
})

test('C38: the last " :: " divides the text and the note; "a::b" is text with no note', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a :: b :: c\n- [ ] a::b\n', 60)).slice(1, -1)).toEqual([agentOf('□ a :: b', 'c', 1, 60), agentOf('□ a::b', '', 1, 60)])
})

test('C39: a text with CJK characters and emoji keeps the right border in line with the other rows', async ($, on) => {
  const lines = await frameFor($, on, '- [ ] 漢字 🚀 ok\n- [ ] plain\n', 20)
  // "漢字 🚀 ok" takes 2 + 2 + 1 + 2 + 1 + 2 = 10 columns: 20 - 4 - 10 - 2 = 4 free columns before " │".
  expect(lines.slice(1, -1)).toEqual(['│ □ 漢字 🚀 ok     │', '│ □ plain          │'])
})

test('C40: a tab and an escape character in a text each draw as one space', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a\tb\u001b[31mc :: x\u001by\n', 60)).slice(1, -1)).toEqual([agentOf('□ a b [31mc', 'x y', 3, 60)])
})

test('C41: a file with CRLF line ends and a byte order mark gives the same list as with LF', async ($, on) => {
  const lines = await frameFor($, on, '\uFEFF# Tasks\r\n- [~] a :: n\r\n- [ ] b\r\n', 60)
  expect(lines).toEqual([titleOf('Tasks', 60), agentOf('● a', 'n', 1, 60), agentOf('□ b', '', 1, 60), bottomOf(60)])
})

test('C42: a file with task lines and no heading gets the file name with no .md as its name', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a\n'))[0]).toBe(titleOf('list', 30))
})

test('C42: a file name with a dot keeps the part before .md: v1.2.md gives "v1.2"', async ($, on) => {
  engine(on, { [`${BAND}/v1.2.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['v1.2'])
  await ui.unmount()
})

test('C42: a file name with .md in its middle keeps it: release.md.review.md gives "release.md.review"', async ($, on) => {
  engine(on, { [`${BAND}/release.md.review.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['release.md.review'])
  await ui.unmount()
})

test('C41: a byte order mark that is not the first character stays in the name', async ($, on) => {
  // Two files joined into one: the second byte order mark is in the heading.
  engine(on, { [`${BAND}/a.md`]: `# ${'a'.repeat(12)}\uFEFF${'b'.repeat(12)}\n- [ ] a\n` })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual([`${'a'.repeat(12)}\uFEFF${'b'.repeat(12)}`])
  await ui.unmount()
})

test('C43: a file with a heading and no task line, or an empty file, is no list', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Heading only\n', [`${BAND}/b.md`]: '', [`${BAND}/c.md`]: '- [ ] c\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['c'])
  await ui.unmount()
})

test('C44: two lists with the same name both show, each with its rows', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Same\n- [ ] first\n', [`${BAND}/b.md`]: '# Same\n- [ ] second\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await frameOf(ui, 60)).toEqual([
    titleOf('Same', 60), taskOf('□ first', 60), titleOf('Same', 60, false), taskOf('□ second', 60), bottomOf(60),
  ])
  await ui.unmount()
})

test('C61: a name that is wider than the top line is cut, and the line keeps the control and its two corners; a name that fits exactly is not cut', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Acceptance criteria review\n- [ ] a\n' })
  await started($)
  // Beside the name are 7 columns of the frame, and the control with a space at each side. Below 34 columns, the control is its arrow.
  for (const [columns, line] of [
    [51, '╭─ Acceptance criteria review ─ ▸ Show completed ─╮'],
    [50, '╭─ Acceptance criteria revi… ─ ▸ Show completed ─╮'],
    [34, '╭─ Acceptan… ─ ▸ Show completed ─╮'],
    [33, '╭─ Acceptance criteria re… ─ ▸ ─╮'],
  ] as const) {
    const ui = await $.ui.mount(band(15, columns))
    expect((await frameOf(ui, columns))[0]).toBe(line)
    await ui.unmount()
  }
})

test('C46: a.md and x.MD are lists; a.md~, a.txt, .x.md, a folder sub.md, and a symbolic link link.md are ignored', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: '- [ ] a\n', [`${BAND}/x.MD`]: '- [ ] x\n', [`${BAND}/a.md~`]: '- [ ] tilde\n',
    [`${BAND}/a.txt`]: '- [ ] txt\n', [`${BAND}/.x.md`]: '- [ ] hidden\n', [`${BAND}/sub.md`]: { kind: 'dir' },
    [`${BAND}/link.md`]: { kind: 'other', text: '- [ ] link\n' },
  })
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await namesOf(ui)).toEqual(['a', 'x'])
  await ui.unmount()
})

test('C46: a file deploy.cmd or build.mk with a task line is no list', async ($, on) => {
  engine(on, { [`${BAND}/deploy.cmd`]: '- [ ] a\n', [`${BAND}/build.mk`]: '- [ ] a\n', [`${BAND}/a.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['a'])
  await ui.unmount()
})

test('C47: the lists are in the sequence of their file names by character code: 10, 2, B, a, é', async ($, on) => {
  const files: Record<string, string> = {}
  for (const name of ['é', 'a', 'B', '2', '10']) files[`${BAND}/${name}.md`] = '- [ ] row\n'
  engine(on, files)
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await namesOf(ui)).toEqual(['10', '2', 'B', 'a', 'é'])
  await ui.unmount()
})

test('C49: a session with no scratchpad directory has no frame', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/tasks.md`]: TASKS })
  seen.scratchpad = undefined
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await frameOf(ui, 86)).toEqual([])
  await ui.unmount()
})

test('C50: a run with -p has no timer', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await $.session.start({ cwd: '/home/u/app', surface: null, isInteractive: false })
  await clock.advance(3000)
  await $.session.load({ messages: [] })
  expect(seen.lists).toBe(0)
})

test('skill R3: an interactive session with a scratchpad directory: the mod adds no section to the system prompt', async ($, on) => {
  engine(on, {})
  await started($)
  expect((await $.prompt.compose(COMPOSE)).sections).toEqual([{ id: 'intro', text: 'Intro.', scope: 'shared' }])
})

// skill C5: the probe stands for the file system of Windows. It answers a list and a read only for a path with backslashes,
// so the frame shows only when the band builds the path of the folder band with the separator of the scratchpad
// directory. The probe loads apart from this file, so it has its own text of the list.
const WINDOWS = {
  name: 'probe',
  tier: 'prepend',
  register: (on: On) => {
    on('fs.list', async ($, e, next) => {
      if (!e.path.endsWith('\\scratchpad\\band')) return next(e)
      return { value: [{ name: 'tasks.md', kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false }] }
    })
    on('fs.read', async ($, e, next) => {
      if (!e.path.endsWith('\\scratchpad\\band\\tasks.md')) return next(e)
      return { value: '# Tasks\n- [x] a\n- [ ] b\n' }
    })
  },
} as const

test('skill C5: on Windows the band reads the folder band with the separator of the scratchpad directory', { plugins: [WINDOWS] }, async ($, on) => {
  const { seen } = engine(on, {})
  seen.scratchpad = 'C:\\Users\\u\\AppData\\Local\\Temp\\claude\\s\\1\\scratchpad'
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await namesOf(ui)).toEqual(['Tasks'])
  await ui.unmount()
})

test('C54: a band that permits no line for the body shows no frame', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await started($)
  for (const rows of [0, 2]) {
    const ui = await $.ui.mount(band(rows, 95))
    expect(await frameOf(ui, 95)).toEqual([])
    await ui.unmount()
  }
  const ui = await $.ui.mount(band(3, 95))
  expect((await frameOf(ui, 95)).length).toBe(5)
  await ui.unmount()
})

test('C57: "## Tasks", "#Tasks", and "# " give the file name; prose before "# Tasks" gives "Tasks"', async ($, on) => {
  const files: Record<string, string> = {}
  ;['## Tasks', '#Tasks', '# '].forEach((heading, at) => (files[`${BAND}/f${at}.md`] = `${heading}\n- [ ] a\n`))
  files[`${BAND}/f3.md`] = 'Some prose.\n# Tasks\n- [ ] a\n'
  files[`${BAND}/f4.md`] = '#  Two spaces\n- [ ] a\n'
  // A # inside a line of prose is no heading.
  files[`${BAND}/f5.md`] = 'Intro # Inline\n- [ ] a\n'
  // A heading of spaces only is no heading. A heading can start with a digit.
  files[`${BAND}/f6.md`] = '#  \n- [ ] a\n'
  files[`${BAND}/f7.md`] = '# 2. Plan\n- [ ] a\n'
  // A line with no # and a line with a tab after the # are no heading.
  files[`${BAND}/f8.md`] = ' Indented\n- [ ] a\n'
  files[`${BAND}/f9.md`] = '#\tTab\n- [ ] a\n'
  engine(on, files)
  await started($)
  const ui = await $.ui.mount(band(15, 140))
  expect(await namesOf(ui)).toEqual(['f0', 'f1', 'f2', 'Tasks', 'Two spaces', 'f5', 'f6', '2. Plan', 'f8', 'f9'])
  await ui.unmount()
})

// The frame above a dialog: the question dialog (AskUserQuestion) and the permission prompt (Ask).
// The real Claude Code refuses a tree of more than 12 rows above a dialog: 1 row for each Text and 1 more for each 40 cells.
// The kit does not refuse such a tree: it also draws 5 and 6 wide rows. So `linesOf` states the limit.
const questions = [{
  header: 'Layout', question: 'Which layout should the plan use?', multiSelect: false,
  options: [{ label: 'List', description: 'One item per row' }, { label: 'Table', description: 'Compare columns' }],
}]
const QUESTION = { plugin: 'sidecar', surface: 'terminal', component: 'AskUserQuestion', props: { tool: 'AskUserQuestion', questions } } as const
const PERMISSION = { plugin: 'sidecar', surface: 'terminal', component: 'Ask', props: { tool: 'Bash', input: { command: 'ls' }, tool_use_id: 'toolu_1' } } as const
const DIALOGS = [QUESTION, PERMISSION] as const
type Dialog = Mounted<'terminal', 'AskUserQuestion'> | Mounted<'terminal', 'Ask'>

// The lines in the box above a dialog, or none when the hook drew the dialog alone.
// The wrapper has two children: the box, then the dialog. The box has a round border in the color "subtle", 1 empty
// column inside each side border, and the width of its lines. Each child of the box is one Text, which never wraps.
// The box has at most the lines that the real Claude Code 2.1.358 draws: a name, 4 lines of 79 cells, and the line for the
// hidden rows. The kit accepts more, so this states the limit itself.
async function linesOf(ui: Dialog) {
  const root = (await ui.drawn()) as Node
  if (root.type === 'engine') return []
  // The box is above the dialog: the wrapper lays out its children in a column.
  expect(root.props?.flexDirection).toBe('column')
  const children = (root.children ?? []) as Node[]
  expect(children.map(child => child.type)).toEqual(['Box', 'engine'])
  const box = children[0] as Node
  expect(box.props).toEqual({ key: 'box', alignSelf: 'flex-start', borderStyle: 'round', borderColor: 'subtle', paddingX: 1, flexDirection: 'column' })
  const lines = (box.children ?? []) as Node[]
  for (const line of lines) expect([line.type, line.props?.wrap]).toEqual(['Text', 'truncate'])
  // The icons stand still: a line has only Texts, so no Client and no Button, and no block is behind an icon.
  const cellsIn = (node: Node): Node[] => ((node.children ?? []) as (Node | string)[]).flatMap(child => (typeof child === 'string' ? [] : [child, ...cellsIn(child)]))
  for (const cell of lines.flatMap(cellsIn)) expect([cell.type, cell.props?.backgroundColor]).toEqual(['Text', undefined])
  const [name, ...body] = lines.map(textOf) as [string, ...string[]]
  const more = body.at(-1)?.startsWith('↓') ? body.splice(-1) : []
  expect(body.length <= 4).toBe(true)
  for (const line of body) expect(cellsOf(line) <= 79).toBe(true)
  for (const line of [name, ...more]) expect(cellsOf(line) <= 39).toBe(true)
  return [name, ...body, ...more].map(line => line.trimEnd())
}

// The box above a dialog: list "Tasks", 30 rows, row 10 in progress, and a second list. The box has the name of the first
// list, 4 rows, and the count of the other rows.
const RESULT_DIALOG = [
  'Tasks',
  '✻ Draw the task list and its  in-progress  builder-1  sonnet-5-5',
  '□ Task 11                     to-do',
  '□ Task 12                     to-do',
  '□ Task 13                     to-do',
  '↓ 19 more',
]
const RESULT_FILE = thirty({ 1: 'x', 2: 'x', 3: 'x', 4: 'x', 5: 'x', 6: 'x', 7: 'x', 8: 'x', 9: 'x', 10: '~' }, { 10: 'builder-1 (sonnet-5-5)' })
  .replace('Task 10 ::', 'Draw the task list and its ::')

// A list of rows with the given texts, each at level 0 and open.
function rowsOf(texts: string[]) {
  return ['# Tasks', ...texts.map(text => `- [ ] ${text}`)].join('\n')
}

test('Result: the question dialog and the permission prompt show the frame of the sketch above the dialog', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: RESULT_FILE, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(RESULT_DIALOG)
    // The name is bold. The mark and the status have the color of the band. The text of the row in progress has the text color.
    const [name, mark, text, status] = await propsOf(ui, ['Tasks', '✻', 'Draw the task list and its', 'in-progress'])
    expect(name).toMatchObject({ bold: true })
    for (const props of [mark, status]) expect(props?.color).toBe('#ca80ff')
    expect([text !== undefined, text?.color, text?.bold === true, text?.dimColor === true]).toEqual([true, undefined, false, false])
    await ui.unmount()
  }
})

test('Result: the name of a second list has its own bold line in the box', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Tasks\n- [~] Draw\n', [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Tasks', boxLine('✻ Draw'), 'Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')])
    expect((await ui.findAll({ type: 'Text' })).filter(one => one.text === 'Review notes').some(one => one.props.bold === true)).toBe(true)
    await ui.unmount()
  }
})

test('C1: no list, no band folder, no scratchpad, or -p: each dialog shows alone', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/notes.md`]: '# Notes\n\nNo task line.\n' })
  await started($)
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
  seen.folders.clear()
  await clock.advance(1000)
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
  seen.folders.add(BAND)
  seen.files[`${BAND}/tasks.md`] = TASKS
  seen.scratchpad = undefined
  await clock.advance(1000)
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
})

test('C1: a run with -p shows each dialog alone', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await $.session.start({ cwd: '/home/u/app', surface: null, isInteractive: false })
  await clock.advance(3000)
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
})

test('C1: with or without a viewport, and for a forwarded ask, the frame shows the lists of this session', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const frame = ['Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')]
  const viewport = { columns: 43, rows: 20 }
  for (const dialog of [
    QUESTION, PERMISSION, { ...QUESTION, viewport }, { ...PERMISSION, viewport },
    { ...PERMISSION, props: { ...PERMISSION.props, reason: 'builder-2 asks to run ls', plugin: 'other' } },
  ]) {
    expect(await linesOf(await $.ui.mount(dialog))).toEqual(frame)
  }
})

test('C2: 4 lines of 79 cells show; a text 1 cell longer is cut in its line', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array(4).fill('x'.repeat(62))) })
  await started($)
  // "□ " (2), 62 cells of text, and the status (13). The last 2 cells are blank: the box has no arrow.
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(4).fill(`□ ${'x'.repeat(62)}  to-do`))
  await ui.unmount()
  seen.files[`${BAND}/tasks.md`] = rowsOf(Array(4).fill('x'.repeat(63)))
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(4).fill(`□ ${'x'.repeat(61)}…  to-do`))
  await ui.unmount()
})

// The question dialog in a chat column with room for a box row of 39 cells.
const NARROW = { ...QUESTION, viewport: { columns: 43, rows: 20 } } as const

// The lines of that box for a list with one row of the text `text`.
async function boxFor($: Engine, { seen, clock }: ReturnType<typeof engine>, text: string) {
  seen.files[`${BAND}/tasks.md`] = rowsOf([text])
  await clock.advance(1000)
  const ui = await $.ui.mount(NARROW)
  const lines = (await linesOf(ui)).slice(1)
  await ui.unmount()
  return lines
}

test('C3: emoji, ⚠️, fullwidth and CJK characters are 2 cells; ✔ and halfwidth ｱ are 1 cell; the texts are cut by cells', async ($, on) => {
  const kit = engine(on, {})
  await started($)
  // The name has 24 cells: 15 for the mark and this text, and 9 blank cells.
  expect(await boxFor($, kit, '✅ Build done')).toEqual([`□ ✅ Build done${' '.repeat(9)}  to-do`])
  // The text has 22 cells: 11 wide characters, or 22 narrow characters.
  for (const one of ['✅', '⚠️', 'Ａ', '漢']) {
    expect(await boxFor($, kit, one.repeat(11))).toEqual([`□ ${one.repeat(11)}  to-do`])
    // The cut keeps ⚠️ whole, with its selector.
    expect(await boxFor($, kit, one.repeat(12))).toEqual([`□ ${one.repeat(10)}…   to-do`])
  }
  for (const one of ['✔', 'ｱ']) {
    expect(await boxFor($, kit, one.repeat(22))).toEqual([`□ ${one.repeat(22)}  to-do`])
    expect(await boxFor($, kit, one.repeat(23))).toEqual([`□ ${one.repeat(21)}…  to-do`])
  }
})

test('C3: a watch and a victory hand with the text selector U+FE0E are 2 cells; the selector is 0 cells', async ($, on) => {
  const kit = engine(on, {})
  await started($)
  for (const one of ['⌚\uFE0E', '✌\uFE0E']) {
    expect(await boxFor($, kit, one.repeat(11))).toEqual([`□ ${one.repeat(11)}  to-do`])
    expect(await boxFor($, kit, one.repeat(12))).toEqual([`□ ${one.repeat(10)}…   to-do`])
  }
})

// Decomposed text (NFD), as in a copied file name: an accent or a voicing mark after its letter is 0 cells,
// and a Hangul vowel or final consonant after its first consonant is 0 cells.
const FRENCH = 'Vérifier les résultats'.normalize('NFD')

test('C3: decomposed text: 4 rows of 22 cells show whole; one cell more is cut', async ($, on) => {
  // A zero width space is 0 cells.
  const space = String.fromCodePoint(0x200b)
  const syllables = [('が'.repeat(10) + 'ab').normalize('NFD'), ('한'.repeat(10) + 'ab').normalize('NFD')]
  const exact = [FRENCH, `ab${space}`.repeat(11), ...syllables]
  const kit = engine(on, { [`${BAND}/tasks.md`]: rowsOf(exact) })
  await started($)
  const ui = await $.ui.mount(NARROW)
  expect((await linesOf(ui)).slice(1)).toEqual(exact.map(text => `□ ${text}  to-do`))
  await ui.unmount()
  for (const text of [FRENCH, ...syllables]) expect(await boxFor($, kit, `${text}x`)).toEqual([`□ ${text.slice(0, -1)}…  to-do`])
})

test('C4: a list name of 20 CJK characters is cut by cells in the top line', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: `# ${'名'.repeat(20)}\n- [ ] a\n` })
  await started($)
  // 19 characters (38) and "…" (1): 39 cells.
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe(`${'名'.repeat(19)}…`)
  await ui.unmount()
})

test('C4: a name that fills the top line exactly is not cut; one cell more cuts it', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: `# ${'名'.repeat(19)}x\n- [ ] a\n` })
  await started($)
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe(`${'名'.repeat(19)}x`)
  await ui.unmount()
  seen.files[`${BAND}/tasks.md`] = `# ${'名'.repeat(19)}xx\n- [ ] a\n`
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe(`${'名'.repeat(19)}…`)
  await ui.unmount()
})

test('C6: 30 rows with 10 rows in progress at the end: the first 4 rows, and the count of the other rows', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: thirty({ 21: '~', 22: '~', 23: '~', 24: '~', 25: '~', 26: '~', 27: '~', 28: '~', 29: '~', 30: '~' }) })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Tasks', ...Array.from({ length: 4 }, (_, at) => boxLine(`□ Task ${at + 1}`)), '↓ 26 more'])
    await ui.unmount()
  }
})

test('C8: a row at level 30 has the indent of 8 levels; its text has the 6 cells left', async ($, on) => {
  const deep = (count: number) => `${'  '.repeat(30)}- [ ] ${'x'.repeat(count)}`
  engine(on, { [`${BAND}/tasks.md`]: ['# Tasks', deep(7), deep(6)].join('\n') })
  await started($)
  // 16 spaces, "□ " (2), text (6), and the status (13).
  const ui = await $.ui.mount(NARROW)
  expect((await linesOf(ui)).slice(1)).toEqual([`${' '.repeat(16)}□ xxxxx…  to-do`, `${' '.repeat(16)}□ xxxxxx  to-do`])
  await ui.unmount()
})

test('C9: a list file changes while the question dialog is open: the frame changes after the next read', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  expect(await linesOf(ui)).toEqual(['Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')])
  seen.files[`${BAND}/tasks.md`] = REVIEW.replace('- [ ] Check the names', '- [x] Check the names')
  await clock.advance(999)
  expect(await linesOf(ui)).toEqual(['Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')])
  await clock.advance(1)
  expect(await linesOf(ui)).toEqual(['Review notes', boxLine('□ Check the colors')])
  await ui.unmount()
})

test('C10: while the band is collapsed, no frame shows above a dialog; after the band opens, the frame shows', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const frame = ['Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')]
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual(frame)
  const collapsed = band(15, 86)
  let ui = await $.ui.mount({ ...collapsed, props: { ...collapsed.props, isCollapsed: true } })
  await ui.unmount()
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
  ui = await $.ui.mount(band(15, 86))
  await ui.unmount()
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual(frame)
})

// C6 of the merge: the band step runs first after `next`, so a refusal of the sidecar step after it keeps the band.
test('C6: restore of the sidecar part refuses at the start: the band step ran before it, and the list shows', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Tasks\n- [ ] a\n' })
  on('state.get', (_, e, next) => (e.key === 'docs' ? { deny: 'C6: the kept tabs cannot be read' } : next(e)))
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Tasks'])
  await ui.unmount()
})

test('C6: the selector of the sidecar part refuses at a load: the band step ran before it, and the new list shows', async ($, on) => {
  const { seen } = engine(on, {})
  seen.storeDeny = 'C6: the store cannot be read'
  await started($)
  seen.files[`${BAND}/a.md`] = '# Tasks\n- [ ] a\n'
  await $.session.load({ messages: [] })
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Tasks'])
  await ui.unmount()
})

// Task T1 of the plan "band and pane changes": the styles of the rows, the columns, and the rows of a plan.

// The Texts of a drawn band or frame whose text is one of `texts`, with their props. A text of the
// band has blank cells up to the width of its column. A moving icon counts as its sign, with the style that it has while it stands still.
async function propsOf(ui: { findAll: (query: { type: 'Text' | 'Client' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }, texts: string[]) {
  const icons = (await ui.findAll({ type: 'Client' })).filter(one => String(one.props.key).startsWith('icon ')).map(({ props }) => ({ text: iconOf(props), props: (props.props as { still: { style: Record<string, unknown> } }).still.style }))
  const all = [...icons, ...(await ui.findAll({ type: 'Text' }))]
  return texts.map(text => all.find(one => one.text.trim() === text)?.props)
}

const STYLES = '# Styles\n- [~] T1 Build :: builder-1 (opus-5-5)\n- [x] T2 Check :: review-1 (gpt-6.1-sol)\n- [ ] T3 Wait :: builder-2 (opus-5-5)\n'

test('State colors: in progress is purple, only a row that needs the person is yellow and bold, done is green, and a row to do or on hold is dim', async ($, on) => {
  const rows = '- [!] Ask :: a-one (jev-1.16)\n- [~] Build :: a-two (jev-1.16)\n- [ ] Next :: a-three (jev-1.16)\n- [-] Later :: a-four (jev-1.16)\n- [x] Past :: a-five (jev-1.16)\n  - [~] Check\n'
  engine(on, { [`${BAND}/list.md`]: `# Styles\n${rows}` })
  await started($)
  const ui = await $.ui.mount(band(15, 90))
  const styleOf = (props?: Record<string, unknown>) => [props?.color, props?.bold === true, props?.dimColor === true, props?.strikethrough === true]
  const styles = async (texts: string[]) => (await propsOf(ui, texts)).map(styleOf)
  const [yellow, purple, green, plain, dim] = [['warning', true, false, false], ['#ca80ff', false, false, false], ['success', false, false, false], [undefined, false, false, false], [undefined, false, true, false]]
  expect(await styles(['▲', 'Ask', 'needs-you', 'a-one'])).toEqual([yellow, yellow, yellow, plain])
  expect(await styles(['●', 'Build', 'in-progress', 'a-two'])).toEqual([purple, plain, purple, plain])
  expect(await styles(['□', 'Next', 'to-do', 'a-three', '–', 'Later', 'on-hold', 'a-four'])).toEqual(Array(8).fill(dim))
  expect(await styles(['✓', 'Past', 'done', 'a-five'])).toEqual([green, [undefined, false, true, true], green, dim])
  // The model with no company color is dim in each row that is quiet.
  const models = (await ui.findAll({ type: 'Text' })).filter(one => one.text === 'jev-1.16').map(one => one.props.dimColor === true)
  expect(models).toEqual([false, false, true, true, true])
  await ui.unmount()
})

test('T1 C3: the frame above each dialog has the styles of the band', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: `${STYLES}- [!] T4 Ask\n` })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Styles', `${boxLine('✻ T1 Build')}  builder-1  opus-5-5`, `${boxLine('□ T3 Wait').padEnd(37)}  builder-2  opus-5-5`, boxLine('▲ T4 Ask')])
    for (const props of await propsOf(ui, ['✻', 'in-progress'])) expect(props?.color).toBe('#ca80ff')
    for (const props of await propsOf(ui, ['□', 'T3 Wait', 'to-do'])) expect([props?.color, props?.dimColor]).toEqual([undefined, true])
    for (const props of await propsOf(ui, ['▲', 'T4 Ask', 'needs-you'])) expect([props?.color, props?.bold]).toEqual(['warning', true])
    await ui.unmount()
  }
})

test('T1 C4: each agent starts at the same cell in each row; the width comes from the rows that show', async ($, on) => {
  const text = [
    '# Agents',
    '- [x] T1 :: review-band-1 (gpt-6.1-sol)',
    '- [~] T2 :: builder-10 (opus-5-5)',
    '- [ ] T3',
    '- [ ] T4 :: builder-1 (opus-5-5)',
  ].join('\n')
  const { clock } = engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(5, 60))
  expect(await rowsIn(ui, 60)).toEqual([agentOf('● T2', 'builder-10', 10, 60), agentOf('□ T3', '', 10, 60), agentOf('□ T4', 'builder-1', 10, 60)])
  // The done row has a longer agent and a longer model: with it, the columns are wider.
  await toggle(ui, clock)
  expect((await rowsIn(ui, 60)).slice(0, 2)).toEqual([agentOf('✓ T1', 'review-band-1', 13, 60), agentOf('● T2', 'builder-10', 13, 60)])
  await ui.unmount()
})
test('T1 C5: an agent of wide characters is measured in cells: the columns stay in line', async ($, on) => {
  const lines = await frameFor($, on, '# W\n- [ ] a :: ビルダー (opus-5-5)\n- [ ] b :: builder-1 (sonnet-5-5)\n', 60)
  expect(lines.slice(1, -1)).toEqual([agentOf('□ a', 'ビルダー ', 9, 60), agentOf('□ b', 'builder-1', 9, 60)])
})

test('T1 C6: a note that ends with a group with text in it gives the agent and the model; each other note is the agent', async ($, on) => {
  const text = '# N\n- [ ] one :: builder-1 (opus-5-5)\n- [ ] two :: builder-1\n- [ ] three :: a (b) (c)\n- [ ] four :: a ()\n'
  expect((parse('/l.md', 'l.md', text)?.rows ?? []).map(row => [row.agent, row.model])).toEqual([
    ['builder-1', 'opus-5-5'], ['builder-1', ''], ['a (b)', 'c'], ['a ()', ''],
  ])
  // A group of spaces is empty, a group in the middle is not at the end, and a group with no agent gives an empty agent.
  const more = '# N\n- [ ] x :: a ( )\n- [ ] x :: a (b) c\n- [ ] x :: (opus-5-5)\n- [ ] x :: a(b)\n'
  expect((parse('/l.md', 'l.md', more)?.rows ?? []).map(row => [row.agent, row.model])).toEqual([
    ['a ( )', ''], ['a (b) c', ''], ['', 'opus-5-5'], ['a', 'b'],
  ])
  const row = (name: string, agent: string, model: string) => columnsAt(name, 70, ['to-do      ', agent.padEnd(9), model.padEnd(8)])
  expect((await frameFor($, on, text, 70)).slice(1, -1)).toEqual([
    row('□ one', 'builder-1', 'opus-5-5'), row('□ two', 'builder-1', ''), row('□ three', 'a (b)', 'c'), row('□ four', 'a ()', ''),
  ])
})

test('T1 R7: the widths of the agent and model columns', async () => {
  const rows = (notes: string[]) => parse('/l.md', 'l.md', notes.map(note => `- [ ] t :: ${note}`).join('\n'))?.rows ?? []
  const m = (count: number) => 'm'.repeat(count)
  const a = (count: number) => 'a'.repeat(count)
  const widthsOf = (list: ReturnType<typeof rows>, inner: number) => {
    const [, agent, model] = columnsOf(list, inner)
    return { agent, model }
  }
  // C7: the cap is half of 56. The agent keeps its 10 cells; the model gets the rest: 28 - 10 - 2 = 16.
  expect(widthsOf(rows([`${a(10)} (${m(30)})`]), 56)).toEqual({ agent: 10, model: 16 })
  // An agent longer than half of the cap (14) keeps 14 cells when the model needs the rest.
  expect(widthsOf(rows([`${a(20)} (${m(20)})`]), 56)).toEqual({ agent: 14, model: 12 })
  // An agent longer than half of the cap takes the cells that a short model leaves: 28 - 5 - 2 = 21.
  expect(widthsOf(rows([`${a(30)} (${m(5)})`]), 56)).toEqual({ agent: 21, model: 5 })
  // With no model, the agent takes the whole cap; the values fit: each column has the width of its longest value.
  expect(widthsOf(rows([a(30)]), 56)).toEqual({ agent: 28, model: 0 })
  expect(widthsOf(rows([a(9), `${a(4)} (${m(6)})`, '']), 56)).toEqual({ agent: 9, model: 6 })
  // An odd inner width: the cap is 27 and its half is 13.
  expect(widthsOf(rows([`${a(20)} (${m(20)})`]), 55)).toEqual({ agent: 13, model: 12 })
  // No note: no agent column and no model column. Wide characters count 2 cells.
  expect(widthsOf(rows(['']), 56)).toEqual({ agent: 0, model: 0 })
  // A band too narrow for the columns has columns of 0 cells.
  expect(widthsOf(rows([`${a(4)} (${m(6)})`]), 1)).toEqual({ agent: 0, model: 0 })
  expect(widthsOf(rows([`${a(4)} (${m(6)})`]), 2)).toEqual({ agent: 0, model: 0 })
  expect(widthsOf(rows([`${a(4)} (${m(6)})`]), 4)).toEqual({ agent: 1, model: 0 })
  // A column is at least as wide as its header.
  expect(widthsOf(rows(['漢字漢 (模型模)']), 56)).toEqual({ agent: 6, model: 6 })
  expect(widthsOf(rows(['漢字 (模型)']), 56)).toEqual({ agent: 5, model: 5 })
  expect(cellsOf('漢字a')).toBe(5)
  expect(cutTo('abcdef', 4)).toBe('abc…')
})

// The plan of a list file in the tests of T1.
const PLAN_PATH = '/home/u/.claude/sidecar/-home-u-app/plan.md'
const PLAN_TEXT = [
  '# Plan: demo', '', '## Overview', '', '- [ ] Not a row: before the section', '',
  '## Tasks', '',
  '- [x] T1 Band :: builder-band (opus-5-5)',
  '  - [x] Review round 1 :: review-band-1 (gpt-6.1-sol)',
  '- [~] T2 Pane :: builder-pane (opus-5-5)',
  '- [ ] T3 Table :: builder-pane (opus-5-5)',
  '', '## Delivery', '', '- [ ] Not a row: after the section', '',
].join('\n')

// T1 C8: the probe stands for the file system of Windows: it answers a read of the two Windows forms of a plan path.
// The kit runs on the system of the test. On Linux and macOS it gives a path that is not absolute there after the folder
// of the mod. On Windows it gives the path in the form of the system, with backslashes. So the probe accepts each
// separator, and the two forms name two different files: p.md with backslashes and q.md with slashes.
const WINDOWS_PLANS = {
  name: 'probe',
  tier: 'prepend',
  register: (on: On) => {
    on('fs.read', async ($, e, next) => {
      if (/(?:^|[\\/])C:[\\/]U[\\/]p\.md$/.test(e.path)) return { value: '## Tasks\n- [ ] from the backslash path\n' }
      if (/(?:^|[\\/])C:[\\/]U[\\/]q\.md$/.test(e.path)) return { value: '## Tasks\n- [ ] from the slash path\n' }
      return next(e)
    })
  },
} as const

test('T1 C8: "plan: <path>" with an absolute path that ends with .md names a plan, in any case; only the first such line counts', { plugins: [WINDOWS_PLANS] }, async ($, on) => {
  const plan = (row: string) => `## Tasks\n- [ ] ${row}\n`
  engine(on, {
    [`${BAND}/a.md`]: '# A\nplan: /home/u/My Plan.md\n',
    [`${BAND}/b.md`]: '# B\nplan: C:\\U\\p.md\n',
    [`${BAND}/c.md`]: '# C\nPLAN: C:/U/q.md\nplan: /home/u/My Plan.md\n',
    [`${BAND}/d.md`]: '# D\nPlan: /home/u/Upper.MD\n',
    '/home/u/My Plan.md': plan('from my plan'),
    '/home/u/Upper.MD': plan('from upper'),
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await rowsIn(ui, 60)).toEqual(['□ from my plan', '□ from the backslash path', '□ from the slash path', '□ from upper'].map(row => taskOf(row, 60, '›')))
  expect(planOf('# A\nprose\nplan: /a/one.md\nplan: /a/two.md\n')).toBe('/a/one.md')
  expect(planOf('plan: /a/p.md\r\n- [ ] x\r\n')).toBe('/a/p.md')
  await ui.unmount()
})

test('T1 C9: "plan: p.md", "plan: /a/p.txt", "plan:/a/p.md", "plan: ", and a line that does not start with "plan:" name no plan: the list file draws its own rows', async ($, on) => {
  const files: Record<string, string> = { 'p.md': PLAN_TEXT, '/a/p.txt': PLAN_TEXT, '/a/p.md': PLAN_TEXT, '/a/p.md.bak': PLAN_TEXT }
  const lines = ['plan: p.md', 'plan: /a/p.txt', 'plan:/a/p.md', 'plan: ', ' plan: /a/p.md', 'the plan: /a/p.md', 'plan:  /a/p.md', 'plan: a/p.md', 'plan: C:p.md', 'plan: /a/p.md.bak']
  lines.forEach((line, at) => (files[`${BAND}/f${at}.md`] = `# F${at}\n${line}\n- [ ] own row\n`))
  engine(on, files)
  await started($)
  const ui = await $.ui.mount(band(15, 200))
  for (const line of lines) expect(planOf(`${line}\n`)).toBe(undefined)
  expect(await namesOf(ui)).toEqual(lines.map((_, at) => `F${at}`))
  expect(await rowsIn(ui, 200)).toEqual(lines.map(() => taskOf('□ own row', 200)))
  await ui.unmount()
})

test('T1 C10: a list file that names a plan draws the rows of the plan section, not its own rows; its name is its heading; a change of the plan shows at the next read', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/tasks-demo.md`]: `# Band demo\nplan: ${PLAN_PATH}\n- [ ] Own row of the list file\n`,
    [PLAN_PATH]: PLAN_TEXT,
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  // The file of the plan is there, so each row opens it.
  const table = agentOf('□ T3 Table', 'builder-pane', 12, 60, '›')
  expect(await frameOf(ui, 60)).toEqual([titleOf('Band demo', 60), agentOf('● T2 Pane', 'builder-pane', 12, 60, '›'), table, bottomOf(60)])
  seen.files[PLAN_PATH] = PLAN_TEXT.replace('- [~] T2 Pane', '- [x] T2 Pane')
  await clock.advance(1000)
  expect(await rowsIn(ui, 60)).toEqual([table])
  await ui.unmount()
})

test('T1 C11: the section starts at the first "## Tasks" outside a code block; a fence closes only at a fence of its character that is at least as long; "### T1" stays in the section', async ($, on) => {
  const text = [
    '# Plan: the plan form', '',
    '````md', '## Tasks', '```', '- [ ] Example row in the fence', '````', '',
    '## Tasks', '',
    '- [x] T1 Real :: builder-1 (opus-5-5)',
    '### T1', '',
    '- [~] T2 Under a heading of level 3',
    '~~~', '- [ ] In a tilde fence in the section', '~~~',
    '## Overview', '- [ ] After the section',
  ].join('\n')
  expect(sectionOf(text)).toEqual({ start: 8, end: 17 })
  expect(planRows(text).map(row => row.text)).toEqual(['T1 Real', 'T2 Under a heading of level 3'])
  engine(on, { [`${BAND}/l.md`]: `# Form\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: text })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await frameOf(ui, 60)).toEqual([titleOf('Form', 60), taskOf('● T2 Under a heading of level 3', 60, '›'), bottomOf(60)])
  await ui.unmount()
})

test('T1 R10: the parts of the fence rule and of the section rule', async () => {
  const rows = (lines: string[]) => planRows(lines.join('\n')).map(row => row.text)
  const fenced = (open: string, close: string) => rows(['## Tasks', open, '- [ ] in', close, '- [ ] out'])
  // A fence closes at the same character, at least as long, with only spaces after it.
  expect(fenced('```', '```')).toEqual(['out'])
  expect(fenced('```', '~~~')).toEqual([])
  expect(fenced('~~~', '```')).toEqual([])
  expect(fenced('~~~~', '~~~')).toEqual([])
  expect(fenced('~~~', '~~~~~')).toEqual(['out'])
  expect(fenced('```', '```md')).toEqual([])
  expect(fenced('```', '```   ')).toEqual(['out'])
  expect(fenced('```ts', '   ```')).toEqual(['out'])
  // A fence has 3 or more characters after blank characters of any count: a fence in a list item is a fence, as in
  // mermaid-render. A tab counts as a blank character, before the fence and after a fence that closes.
  expect(fenced('\t```', '\t```\t')).toEqual(['out'])
  // Text before the backticks: no fence.
  expect(fenced('Wrap it in a ```', '- [ ] next')).toEqual(['in', 'next', 'out'])
  expect(fenced('   ```', '```')).toEqual(['out'])
  expect(fenced('    ```', '- [ ] next')).toEqual([])
  expect(fenced('      ~~~', '        ~~~')).toEqual(['out'])
  expect(fenced('~~~', '          ~~~~')).toEqual(['out'])
  expect(fenced('``', '- [ ] next')).toEqual(['in', 'next', 'out'])
  expect(fenced('~~', '- [ ] next')).toEqual(['in', 'next', 'out'])
  // A fence with no close goes to the end.
  expect(rows(['## Tasks', '- [ ] a', '~~~', '- [ ] b'])).toEqual(['a'])
  // The section starts only at "## Tasks"; it ends at a heading of level 1 or 2 with up to 3 spaces; a level 3 heading stays in it.
  for (const start of ['## tasks', '### Tasks', '# Tasks', '## Tasks list', ' ## Tasks']) expect(rows([start, '- [ ] a'])).toEqual([])
  for (const end of ['# Next', '## Next', '   ## Next', '##', '## ', '##\tNext']) expect(rows(['## Tasks', '- [ ] a', end, '- [ ] b'])).toEqual(['a'])
  for (const kept of ['### Next', '    ## Next', '##Next', '#Next', '####### Next']) expect(rows(['## Tasks', '- [ ] a', kept, '- [ ] b'])).toEqual(['a', 'b'])
  // A heading in a code block does not end the section.
  expect(rows(['## Tasks', '- [ ] a', '~~~', '## Example', '~~~', '- [ ] b'])).toEqual(['a', 'b'])
  // The first "## Tasks" outside a code block counts.
  expect(sectionOf('## Tasks\n- [ ] a\n## Tasks\n- [ ] b\n')).toEqual({ start: 0, end: 2 })
  expect(sectionOf('# Plan\n')).toBe(undefined)
  expect(sectionOf('## Tasks')).toEqual({ start: 0, end: 1 })
  // A byte order mark before the first line is not a part of the line.
  expect(rows(['\uFEFF## Tasks', '- [ ] a'])).toEqual(['a'])
})

test('T1 C12: a named plan that is missing, or that has no task line in its section, gives no list; the other lists draw', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: '# Missing\nplan: /home/u/gone.md\n- [ ] Own row\n',
    [`${BAND}/b.md`]: `# Empty\nplan: ${PLAN_PATH}\n- [ ] Own row\n`,
    [`${BAND}/c.md`]: '# Other\n- [ ] Row\n',
    [PLAN_PATH]: '# Plan: x\n\n- [ ] Before the section\n\n## Tasks\n\nNo task line.\n\n## Next\n- [ ] After the section\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Other'])
  for (const dialog of DIALOGS) expect((await linesOf(await $.ui.mount(dialog)))[0]).toBe('Other')
  await ui.unmount()
})

test('T1 C12: a plan whose read fails gives no list', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/a.md`]: `# A\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: PLAN_TEXT })
  seen.failing.add(PLAN_PATH)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await frameOf(ui, 60)).toEqual([])
  await ui.unmount()
})

test('T1 C13: a plan with only [ ] and [x] draws its open rows', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: `# A\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: '## Tasks\n- [x] One\n- [X] Two\n- [ ] Three\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 30))
  expect((await frameOf(ui, 30)).slice(1, -1)).toEqual([taskOf('□ Three', 30, '›')])
  await ui.unmount()
})

test('T1 C14: "* [ ] x", "   - [ ] x", and "- [ ]" with no text are no task lines of a plan; "- [-] x" is one', async ($, on) => {
  const text = '## Tasks\n* [ ] star\n+ [ ] plus\n   - [ ] three\n - [ ] one\n- [-] dash\n- [ ]\n- [ ] \n- [ ]text\n- [ ] Real\n'
  expect(planRows(text).map(row => row.text)).toEqual(['dash', 'Real'])
  engine(on, { [`${BAND}/a.md`]: `# A\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: text })
  await started($)
  const ui = await $.ui.mount(band(15, 30))
  expect((await frameOf(ui, 30)).slice(1, -1)).toEqual([taskOf('– dash', 30, '›'), taskOf('□ Real', 30, '›')])
  await ui.unmount()
})

test('T1 C15: a plan with CRLF line ends gives the same rows and section as with LF', async ($, on) => {
  const crlf = PLAN_TEXT.replaceAll('\n', '\r\n')
  expect(planRows(crlf)).toEqual(planRows(PLAN_TEXT))
  expect(sectionOf(crlf)).toEqual(sectionOf(PLAN_TEXT))
  expect(planRows(crlf).length).toBe(4)
  // A list file with CRLF line ends names its plan.
  engine(on, { [`${BAND}/a.md`]: `# A\r\nplan: ${PLAN_PATH}\r\n`, [PLAN_PATH]: crlf })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['A'])
  await ui.unmount()
})

test('T1 C17: after /clear or /resume, a list that names a plan goes with its old band folder', async ($, on) => {
  const second = '/tmp/claude-1000/s/000000000000/scratchpad'
  const { seen } = engine(on, {
    [`${BAND}/a.md`]: `# Old plan list\nplan: ${PLAN_PATH}\n`,
    [`${second}/band/x.md`]: '# New X\n- [ ] x\n',
    [PLAN_PATH]: PLAN_TEXT,
  })
  seen.folders.add(`${second}/band`)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Old plan list'])
  seen.scratchpad = second
  await $.session.load({ id: 'second-session' })
  expect(await namesOf(ui)).toEqual(['New X'])
  seen.scratchpad = '/tmp/claude-1000/s/333333333333/scratchpad'
  await $.session.load({ messages: [] })
  expect(await frameOf(ui, 60)).toEqual([])
  await ui.unmount()
})

test('T1 C18: while a question dialog or a permission prompt is open, the frame shows the rows of the plan; a change of the plan shows at the next read', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: `# Demo\nplan: ${PLAN_PATH}\n- [ ] Own row\n`, [PLAN_PATH]: PLAN_TEXT })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Demo', `${boxLine('✻ T2 Pane')}  builder-pane  opus-5-5`, `${boxLine('□ T3 Table').padEnd(37)}  builder-pane  opus-5-5`])
    await ui.unmount()
  }
  const ui = await $.ui.mount(QUESTION)
  seen.files[PLAN_PATH] = PLAN_TEXT.replace('- [ ] T3 Table', '- [~] T3 Table')
  await clock.advance(1000)
  expect((await linesOf(ui))[2]).toBe(`${boxLine('✻ T3 Table')}  builder-pane  opus-5-5`)
  await ui.unmount()
})

test('T1 F1: a task line whose text is blank after the note split and the clean is no task line, in the band, the plan rows, and the count', async ($, on) => {
  // One space, two spaces, a tab, a control character, and a note only. The box with nothing after it is no task line already (C14).
  const blanks = ['- [ ]  ', '- [ ]   ', '- [ ] \t', '- [ ] \u001b', '- [ ]  :: builder-1 (opus-5-5)', '- [~] \t :: builder-1', '  - [x]  ']
  for (const blank of blanks) {
    expect(planRows(`## Tasks\n- [x] Real\n${blank}\n`).map(row => row.text)).toEqual(['Real'])
    expect(parse('/l.md', 'l.md', `# L\n${blank}\n`)).toBe(undefined)
  }
  // Text of one character, and text before a note, stay rows.
  expect(planRows('## Tasks\n- [ ] a\n- [ ] b :: builder-1\n').map(row => row.text)).toEqual(['a', 'b'])
  // A list file with only blank rows is no list; a plan with only blank rows gives no list.
  engine(on, {
    [`${BAND}/a.md`]: '# Blank\n- [ ]  \n- [ ]  :: builder-1 (opus-5-5)\n',
    [`${BAND}/b.md`]: `# Plan list\nplan: ${PLAN_PATH}\n`,
    [`${BAND}/c.md`]: '# Other\n- [ ] Row\n',
    [PLAN_PATH]: '## Tasks\n- [ ]  \n- [ ] \t\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Other'])
  await ui.unmount()
})

// Task T3: the plan table of the pane. A tab whose title starts with "Plan: " draws the task lines of its `## Tasks`
// section as a table with no borders, in the columns and styles of the band, below the heading `## Tasks`.

// The Boxes of a drawn tree whose key matches `keys`, in the order of the tree.
function boxesOf(node: unknown, keys: RegExp): Node[] {
  if (!node || typeof node !== 'object') return []
  const { type, props = {}, children = [] } = node as Node
  const own = type === 'Box' && typeof props.key === 'string' && keys.test(props.key) ? [node as Node] : []
  return [...own, ...children.flatMap(child => boxesOf(child, keys))]
}

// The lines of the plan table of a pane, laid in `width` columns: the text, and the paint map (see paintOf).
async function tableOf(ui: { drawn: () => Promise<unknown> }, width: number) {
  const lines = boxesOf(await ui.drawn(), /^(header|task \d+)$/)
  return { text: lines.map(line => lay(line, width)), paint: lines.map(line => lay(paintOf(line), width)) }
}

// The Box of a drawn tree that holds the Box with the key `key`.
function parentOf(node: unknown, key: string): Node | undefined {
  if (!node || typeof node !== 'object') return undefined
  const children = (node as Node).children ?? []
  if (children.some(child => (child as Node | null)?.props?.key === key)) return node as Node
  for (const child of children) {
    const found = parentOf(child, key)
    if (found) return found
  }
  return undefined
}

// The texts of the Markdown parts of a pane, in their order.
async function markdownsOf(ui: { findAll: (query: { type: 'Markdown' }) => Promise<{ props: Record<string, unknown> }[]> }) {
  return (await ui.findAll({ type: 'Markdown' })).map(one => one.props.text)
}

type PaneUi = Mounted<'terminal', 'Pane'>

// A pane with the plan in a tab "Plan: Demo". The table has `width` columns.
async function planPane($: Engine, on: On, plan: string, width: number, title = 'Plan: Demo') {
  const { seen, clock } = engine(on, { [PLAN_PATH]: plan })
  await started($)
  return { ui: await drawPlan($, seen, plan, width, title), seen, clock }
}

// A show of the plan with a new text or title, then its pane.
async function drawPlan($: Engine, seen: { files: Record<string, Entry> }, plan: string, width: number, title = 'Plan: Demo') {
  seen.files[PLAN_PATH] = plan
  await show($, PLAN_PATH, title)
  return (await $.ui.mount(pane(width + 3))) as PaneUi
}

// A line of a table of `width` columns, with an agent column of `agent` cells and a model column of `model` cells, and with
// a status column when `status` is given. 2 cells are before each column.
function tableLine(width: number, agent: number, model: number, values: [string, string?, string?], status?: string) {
  const [task, agentText = '', modelText = ''] = values
  const columns = '  ' + agentText.padEnd(agent) + '  ' + modelText.padEnd(model)
  const rest = status === undefined ? columns : '  ' + status.padEnd(11) + columns
  return task.padEnd(width - rest.length) + rest
}

const DEMO = [
  '# Plan: demo', '', '## Overview', '', 'Text.', '',
  '## Tasks', '',
  '- [x] T1 Band :: builder-band (opus-5-5)',
  '  - [x] Review round 1 :: review-band-1 (gpt-6.1-sol)',
  '- [~] T2 Pane :: builder-pane (opus-5-5)',
  '- [ ] T3 Table :: builder-pane (opus-5-5)',
  '', '## Delivery', '', 'More text.', '',
].join('\n')

test('T3 R14: a plan tab draws a dim header row and one row for each task line, with the columns Agent and Model', async ($, on) => {
  const { ui } = await planPane($, on, DEMO, 60)
  const table = await tableOf(ui, 60)
  // 60 columns: the cap of the agent and model columns is 30. "builder-band" and "review-band-1" (13) and the model
  // "gpt-6.1-sol" (11) fit.
  const line = (task: string, agent?: string, model?: string) => tableLine(60, 13, 11, [task, agent, model])
  expect(table.text).toEqual([
    line('  Task', 'Agent', 'Model'),
    line('✓ T1 Band', 'builder-band', 'opus-5-5'),
    line('  ✓ Review round 1', 'review-band-1', 'gpt-6.1-sol'),
    line('● T2 Pane', 'builder-pane', 'opus-5-5'),
    line('□ T3 Table', 'builder-pane', 'opus-5-5'),
  ])
  // The header is dim.
  const texts = await ui.findAll({ type: 'Text' })
  expect(['Task', 'Agent', 'Model'].map(text => texts.find(one => one.text === text)?.props.dimColor)).toEqual([true, true, true])
  // The text up to the heading `## Tasks` and the text after the section draw as Markdown, each heading section by itself.
  // The section has only blank lines besides its task lines: no Markdown is between the table and the text after it.
  const markdowns = await markdownsOf(ui)
  expect(markdowns).toEqual(['# Plan: demo\n', '## Overview\n\nText.\n', '## Tasks', '## Delivery\n\nMore text.\n'])
  // The sections together are the text of today: the split loses no line and adds no line.
  expect([markdowns.slice(0, 3).join('\n'), ...markdowns.slice(3)]).toEqual(['# Plan: demo\n\n## Overview\n\nText.\n\n## Tasks', '## Delivery\n\nMore text.\n'])
  await ui.unmount()
})

test('T3 C19: a tab "Plan: x" with "## Tasks" draws the table; a tab with another title draws the plain Markdown', async ($, on) => {
  const { ui: first, seen } = await planPane($, on, DEMO, 60, 'Plan: x')
  expect((await tableOf(first, 60)).text.length).toBe(5)
  await first.unmount()
  for (const title of ['Notes', 'plan: x', 'Plan x', 'Plan:x', ' Plan: x']) {
    const ui = await drawPlan($, seen, DEMO, 60, title)
    expect([title, (await tableOf(ui, 60)).text]).toEqual([title, []])
    // Each heading section draws by itself. The sections together are the text of the plan.
    const markdowns = await markdownsOf(ui)
    expect([title, markdowns.length, markdowns.join('\n')]).toEqual([title, 4, DEMO])
    await ui.unmount()
  }
})

test('T3 R14: a plan with no section "## Tasks" draws as today; a section at the end draws no empty Markdown after the table', async ($, on) => {
  const plain = await planPane($, on, '# Plan\n\n## Overview\n- [ ] Not a row\n', 60)
  const markdowns = await markdownsOf(plain.ui)
  expect([(await tableOf(plain.ui, 60)).text, markdowns]).toEqual([[], ['# Plan\n', '## Overview\n- [ ] Not a row\n']])
  // The sections together are the text of the plan.
  expect(markdowns.join('\n')).toBe('# Plan\n\n## Overview\n- [ ] Not a row\n')
  await plain.ui.unmount()
  const ui = await drawPlan($, plain.seen, '## Tasks\n- [ ] T1 :: a\n', 60)
  expect([(await tableOf(ui, 60)).text.length, await markdownsOf(ui)]).toEqual([2, ['## Tasks']])
  await ui.unmount()
})

test('T3 C20: the lines of the section that are not task lines draw as Markdown below the table, in their order', async ($, on) => {
  const plan = [
    '## Tasks', '- [ ] T1 First :: builder-1 (opus-5-5)', 'Text between.', '- [ ]  ', '- [ ] T2 Second', '',
    '| A | B |', '| - | - |', '| a | b |', '', '## After', 'End.',
  ].join('\n')
  const { ui } = await planPane($, on, plan, 60)
  const line = (task: string, status: string, agent?: string, model?: string) => tableLine(60, 9, 8, [task, agent, model], status)
  expect((await tableOf(ui, 60)).text).toEqual([line('  Task', 'Status', 'Agent', 'Model'), line('□ T1 First', 'to-do', 'builder-1', 'opus-5-5'), line('□ T2 Second', 'to-do')])
  // A task line with blank text is no row: it draws as Markdown too.
  expect(await markdownsOf(ui)).toEqual(['## Tasks', 'Text between.\n- [ ]  \n\n| A | B |\n| - | - |\n| a | b |\n', '## After\nEnd.'])
  // The Markdown of the section is below the table, and the text after the section is below it.
  // Each part of the drawing is in a Box with the ruler of the part as its last child.
  const body = parentOf(await ui.drawn(), 'part 0') as Node
  const drawnParts = (body.children ?? []).flatMap(part => ((part as Node).children ?? []).slice(0, -1))
  expect(drawnParts.map(child => ((child as Node).type === 'Box' ? String((child as Node).props?.key) : (child as Node).type))).toEqual([
    'Markdown', 'header', 'task 0', 'task 1', 'Markdown', 'Markdown',
  ])
  await ui.unmount()
})

test('T3 C2: a task that needs the person has its mark, its name and its status in the color of the state and bold, and the status needs-you', async ($, on) => {
  const { ui } = await planPane($, on, '## Tasks\n- [!] T1 Ask :: builder-1 (jev-1.16)\n- [~] T2 Build :: builder-2 (jev-1.16)\n', 70)
  await tableOf(ui, 70)
  const texts = await ui.findAll({ type: 'Text' })
  const props = (text: string) => texts.find(one => one.text === text)?.props
  for (const text of ['▲', 'T1 Ask', 'needs-you']) expect(props(text)).toMatchObject({ color: 'warning', bold: true })
  expect(props('T2 Build')?.color).toBe(undefined)
  await ui.unmount()
})

test('T3 C1, C2: the rows of the table have the styles of their states: in progress purple and bold, done green, open dim, the text with no color of a state, and the agent and the model with their own styles', async ($, on) => {
  const plan = '## Tasks\n- [~] T1 Build :: builder-1 (opus-5-5)\n- [x] T2 Check :: review-1 (gpt-6.1-sol)\n- [ ] T3 Wait :: builder-2 (opus-5-5)\n'
  const { ui } = await planPane($, on, plan, 70)
  const table = await tableOf(ui, 70)
  const texts = await ui.findAll({ type: 'Text' })
  const props = (text: string) => texts.filter(one => one.text === text).map(one => one.props)
  for (const one of [props('●')[0], props('in-progress')[0]]) expect(one).toMatchObject({ color: '#ca80ff', bold: true })
  expect(props('T1 Build')[0]).toMatchObject({ bold: true })
  expect(props('✓')[0]).toMatchObject({ color: 'success' })
  expect(props('✓')[0]?.strikethrough).not.toBe(true)
  expect(props('T2 Check')[0]).toMatchObject({ strikethrough: true })
  for (const name of ['T1 Build', 'T2 Check']) expect(props(name)[0]?.color).toBe(undefined)
  for (const one of [props('done')[0], props('review-1')[0], props('gpt-6.1-sol')[0]]) expect(one?.strikethrough).not.toBe(true)
  for (const one of [props('builder-1')[0], props('opus-5-5')[0]]) expect(one?.color).not.toBe('#ca80ff')
  for (const one of [props('□')[0], props('T3 Wait')[0], props('builder-2')[0]]) expect([one?.color, one?.strikethrough === true, one?.bold === true]).toEqual([undefined, false, false])
  // The header is dim, the agent of the done row, and the mark, the text, the status and the agent of the open row.
  const dim = boxesOf(await ui.drawn(), /^task \d+$/).flatMap(line => JSON.stringify(line).match(/"dimColor":true/g) ?? [])
  expect(dim.length).toBe(5)
  // The strikethrough of a done row is only on its text: the blank cells after it are spaces with a color.
  const done = table.paint[2] as string
  expect(done).toMatch(/S[Ss]*S/)
  expect(done.slice(done.lastIndexOf('S') + 1)).not.toMatch(/[Ss ]/)
  await ui.unmount()
})

test('T3 C4: agents of 10 and 13 cells and a row with no note: each column starts at the same cell in each row, also after a scroll', async ($, on) => {
  on('ui.scroll', () => ({}))
  const lines = ['## Tasks']
  for (let n = 1; n <= 30; n++) lines.push(`- [ ] Task ${n}${n === 1 ? ' :: review-band-1 (gpt-6.1-sol)' : n === 2 ? '' : ' :: builder-12 (opus-5-5)'}`)
  const { ui } = await planPane($, on, lines.join('\n'), 60)
  const before = await tableOf(ui, 60)
  const line = (task: string, agent?: string, model?: string) => tableLine(60, 13, 11, [task, agent, model])
  expect(before.text.slice(0, 4)).toEqual([
    line('  Task', 'Agent', 'Model'), line('□ Task 1', 'review-band-1', 'gpt-6.1-sol'), line('□ Task 2'), line('□ Task 3', 'builder-12', 'opus-5-5'),
  ])
  // The rows in view after a scroll have only agents of 10 cells: the columns keep their cells.
  await ui.post({ rows: 40 }, { in: 'pane-ruler' })
  await scroll($, 20)
  expect(await topOf(ui)).toBe(20)
  expect(await tableOf(ui, 60)).toEqual(before)
  await ui.unmount()
})

test('T3 C6, R7: the note split and the cap of the columns: half of the width of the table', async ($, on) => {
  const plan = ['## Tasks', '- [ ] a :: builder-1 (opus-5-5)', '- [ ] b :: builder-1', '- [ ] c :: a (b) (c)', '- [ ] d :: a ()', '- [ ] e :: an-agent-with-a-long-name (a-long-model-name)'].join('\n')
  const { ui } = await planPane($, on, plan, 60)
  // 60 columns: the cap is 30. The agent column keeps 15 cells (half of the cap); the model column gets 13.
  const line = (task: string, agent?: string, model?: string) => tableLine(60, 15, 13, [task, agent, model])
  expect((await tableOf(ui, 60)).text).toEqual([
    line('  Task', 'Agent', 'Model'),
    line('□ a', 'builder-1', 'opus-5-5'),
    line('□ b', 'builder-1'),
    line('□ c', 'a (b)', 'c'),
    line('□ d', 'a ()'),
    line('□ e', 'an-agent-with-…', 'a-long-model…'),
  ])
  await ui.unmount()
})

test('T3 C11, D5: a "## Tasks" in a code example does not count; the real section counts, and "### T1" in it stays in it', async ($, on) => {
  const plan = [
    '# Plan', '', '````markdown', '```', '## Tasks', '- [ ] Example row', '```', '````', '',
    // A line of both fence characters does not close a fence, as in mermaid-render (C23).
    '```text', '```~~~', '## Tasks', '- [ ] Code row', '```', '',
    '## Tasks', '', '### T1', '- [ ] Real row :: builder-1 (opus-5-5)', '```', '- [ ] Row in code', '```', '', '## Next', '',
  ].join('\n')
  const { ui } = await planPane($, on, plan, 60)
  const table = await tableOf(ui, 60)
  const line = (task: string, status: string, agent?: string, model?: string) => tableLine(60, 9, 8, [task, agent, model], status)
  expect(table.text).toEqual([line('  Task', 'Status', 'Agent', 'Model'), line('□ Real row', 'to-do', 'builder-1', 'opus-5-5')])
  const markdowns = await markdownsOf(ui)
  // The text up to the real heading `## Tasks` is two sections: the headings in the code blocks are no headings.
  expect([markdowns.slice(0, 2).join('\n'), markdowns[1]]).toEqual([plan.slice(0, plan.indexOf('\n\n### T1')), '## Tasks'])
  // Each heading in the other lines of the section is a part: its empty line above is the gap of the part.
  expect(markdowns.slice(2)).toEqual(['### T1\n```\n- [ ] Row in code\n```\n', '## Next\n'])
  await ui.unmount()
})

test('T3 C15: a plan with CRLF line ends draws the same table and Markdown as with LF', async ($, on) => {
  const lf = await planPane($, on, DEMO, 60)
  const expected = [await tableOf(lf.ui, 60), await markdownsOf(lf.ui)]
  await lf.ui.unmount()
  const crlfUi = await drawPlan($, lf.seen, DEMO.replaceAll('\n', '\r\n'), 60)
  expect([await tableOf(crlfUi, 60), await markdownsOf(crlfUi)]).toEqual(expected)
  await crlfUi.unmount()
})

test('T3 C21: a different program changes a row of the plan in view: the table shows it within 1 second', async ($, on) => {
  const { ui, seen, clock } = await planPane($, on, DEMO, 60)
  seen.files[PLAN_PATH] = DEMO.replace('- [ ] T3 Table', '- [~] T3 Table')
  await clock.advance(999)
  const line = (task: string) => tableLine(60, 13, 11, [task, 'builder-pane', 'opus-5-5'])
  expect((await tableOf(ui, 60)).text[4]).toBe(line('□ T3 Table'))
  await clock.advance(1)
  expect((await tableOf(ui, 60)).text[4]).toBe(line('● T3 Table'))
  const texts = await ui.findAll({ type: 'Text' })
  expect(texts.find(one => one.text === 'T3 Table')?.props).toMatchObject({ bold: true, dimColor: false })
  await ui.unmount()
})

// The component `document` of mermaid-render draws a text as one Box of parts. The key of each part is the prop `id`
// and then the index of the part. Claude Code refuses a tree in which two parts have the same key.
const KEYED_DOCUMENT = {
  name: 'keyed-document',
  tier: 'prepend',
  register: (on: On) => {
    on('ui.render', { plugin: 'mermaid-render', component: 'document' }, ($, e) => {
      const { Box, Markdown } = $.ui.resolve(e)
      const parts = e.props.text.split(/\n\n+/).filter(part => part.trim() !== '')
      return (
        <Box flexDirection="column" rowGap={1}>
          {parts.map((part, at) => <Markdown key={`${e.props.id ?? ''}${at}`} text={part} />)}
        </Box>
      )
    })
  },
} as const

test('T3 fix 1: a plan whose text before, in, and after the section has 2 or more parts each draws, with each part once', { plugins: [KEYED_DOCUMENT] }, async ($, on) => {
  const plan = [
    '# Plan: keys', '', 'Intro.', '', '## Overview', '', 'Text.', '',
    '## Tasks', '', '- [ ] T1 :: builder-1 (opus-5-5)', '', 'Between.', '', 'More.', '',
    '## Checks', '', 'Run them.', '', '| A |', '| - |', '| a |', '',
  ].join('\n')
  const { ui } = await planPane($, on, plan, 60)
  // Each heading section draws by itself: a section ends with the line break before the next heading.
  const markdowns = await markdownsOf(ui)
  expect(markdowns).toEqual([
    '# Plan: keys', 'Intro.\n', '## Overview', 'Text.\n', '## Tasks', 'Between.', 'More.\n', '## Checks', 'Run them.', '| A |\n| - |\n| a |\n',
  ])
  // With no line break at their ends, the parts are the parts of today.
  expect(markdowns.map(one => String(one).trimEnd())).toEqual([
    '# Plan: keys', 'Intro.', '## Overview', 'Text.', '## Tasks', 'Between.', 'More.', '## Checks', 'Run them.', '| A |\n| - |\n| a |',
  ])
  expect((await tableOf(ui, 60)).text.length).toBe(2)
  await ui.unmount()
})


// The plan "Sidecar band and pane" (Band plan), T1: the mod reads only the folder `band`.
test('Band plan C2: a list file in the folder ledger of a session that started before the update shows no list; the band reads no file of it', async ($, on) => {
  const { seen, clock } = engine(on, { [`${DIR}/ledger/tasks.md`]: TASKS })
  seen.folders.add(`${DIR}/ledger`)
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  await clock.advance(1000)
  expect(await frameOf(ui, 86)).toEqual([])
  expect(seen.reads).toEqual([])
  await ui.unmount()
})

// T2 of the band plan: the command /band and the hide of the band.

// The person types /band, with `args` after the name.
function bandCommand(args = '') {
  return { command: 'band', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as const
}
// The line of /band as Claude Code gets it: the text, and whether only the person sees it.
async function runBand($: Engine, args = '') {
  const { text, isTextDisplayOnly } = await $.command.run(bandCommand(args))
  return { text, isTextDisplayOnly }
}
const HIDDEN = { text: 'the band is hidden. A new list, a new document that is not on the screen, or /band shows it again.', isTextDisplayOnly: true }
const SHOWN = { text: 'the band is shown.', isTextDisplayOnly: true }
const NO_LIST = { text: 'there is no task list and nothing new to read.', isTextDisplayOnly: true }
const ARGUMENT = { text: 'the command /band takes no argument.', isTextDisplayOnly: true }
const COLLAPSED = { text: 'Ctrl+X Ctrl+A collapsed the band. Press Ctrl+X Ctrl+A to expand it.', isTextDisplayOnly: true }
// Whether the band draws a frame, and whether each dialog has a frame above it.
async function drawsOf($: Engine, ui: Band) {
  const dialogs: boolean[] = []
  for (const dialog of DIALOGS) dialogs.push((await linesOf(await $.ui.mount(dialog))).length > 0)
  return { band: (await frameOf(ui, 60)).length > 0, dialogs }
}
// Each value that the mod writes to the hide.
function hideWrites(on: On) {
  const writes: unknown[] = []
  on('state.set', { plugin: 'sidecar', key: 'hidden' }, ($, e, next) => {
    writes.push(e.value)
    return next(e)
  })
  return writes
}
const ALL = { band: true, dialogs: [true, true] }
const NONE = { band: false, dialogs: [false, false] }

test('Band plan C4, C14: /band with one list hides the band and the frame above each dialog; the line says "hidden" and only the person sees it', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await drawsOf($, ui)).toEqual(ALL)
  expect(await runBand($)).toEqual(HIDDEN)
  expect(await drawsOf($, ui)).toEqual(NONE)
  expect(await runBand($)).toEqual(SHOWN)
  expect(await drawsOf($, ui)).toEqual(ALL)
  await ui.unmount()
})

test('Band plan C5: hidden, and a row of that list changes: the band stays hidden', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  seen.files[`${BAND}/tasks.md`] = REVIEW.replace('- [ ] Check the names', '- [x] Check the names') + '- [ ] A new row\n'
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(NONE)
  await ui.unmount()
})

test('Band plan C6: hidden, and a new list file appears: the band shows each list', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(NONE)
  seen.files[`${BAND}/b.md`] = '# B\n- [ ] b\n'
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(ALL)
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  await ui.unmount()
})

test('Band plan C7: hidden, and a file with only its title gets its first task line: the band shows', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(NONE)
  seen.files[`${BAND}/b.md`] = '# B\n- [ ] b\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  await ui.unmount()
})

test('Band plan C8: hidden with tasks.md; the file is emptied, then gets rows again: the band shows', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  seen.files[`${BAND}/tasks.md`] = ''
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(NONE)
  seen.files[`${BAND}/tasks.md`] = REVIEW
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(ALL)
  await ui.unmount()
})

test('Band plan C9: hidden with list X; list Y appears, then Y is emptied: the band shows X and Y, then X', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/x.md`]: '# X\n- [ ] x\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  seen.files[`${BAND}/y.md`] = '# Y\n- [ ] y\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['X', 'Y'])
  seen.files[`${BAND}/y.md`] = ''
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['X'])
  expect(await drawsOf($, ui)).toEqual(ALL)
  await ui.unmount()
})

test('Band plan C10: the hide is a value that Claude Code keeps over a reload of the mod; after a reload (session.start again) the band stays hidden', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  const writes = hideWrites(on)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  expect(writes).toEqual([[`${BAND}/a.md`, `${BAND}/b.md`]])
  await started($)
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(NONE)
  await ui.unmount()
})

test('Band plan C11: hidden, then /clear and a new list: the band shows', async ($, on) => {
  const second = '/tmp/claude-1000/s/444444444444/scratchpad'
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  seen.folders.add(`${second}/band`)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await runBand($)
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  expect(await drawsOf($, ui)).toEqual(NONE)
  seen.files[`${second}/band/a.md`] = '# New\n- [ ] a\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['New'])
  await ui.unmount()
})

test('Band plan C12: /band with no list, or with no scratchpad, says that there is no task list and changes nothing', async ($, on) => {
  const { seen, clock } = engine(on, {})
  const writes = hideWrites(on)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await runBand($)).toEqual(NO_LIST)
  seen.scratchpad = undefined
  await clock.advance(1000)
  expect(await runBand($)).toEqual(NO_LIST)
  expect(writes).toEqual([])
  seen.scratchpad = DIR
  seen.files[`${BAND}/a.md`] = '# A\n- [ ] a\n'
  await clock.advance(1000)
  expect(await drawsOf($, ui)).toEqual(ALL)
  await ui.unmount()
})

test('Band plan C13: /band with an argument says that the command takes no argument and changes nothing', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await runBand($, 'off')).toEqual(ARGUMENT)
  expect(await drawsOf($, ui)).toEqual(ALL)
  await runBand($)
  expect(await runBand($, 'on')).toEqual(ARGUMENT)
  expect(await drawsOf($, ui)).toEqual(NONE)
  // Blank characters alone are no argument.
  expect(await runBand($, ' ')).toEqual(SHOWN)
  await ui.unmount()
})

test('Band plan C15, C21: while Ctrl+X Ctrl+A collapsed the band, /band names the key and changes nothing; no frame shows above a dialog', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  await started($)
  const collapsed = band(15, 60)
  let ui = await $.ui.mount({ ...collapsed, props: { ...collapsed.props, isCollapsed: true } })
  expect(await runBand($)).toEqual(COLLAPSED)
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
  await ui.unmount()
  ui = await $.ui.mount(band(15, 60))
  expect(await drawsOf($, ui)).toEqual(ALL)
  await ui.unmount()
})

test('Band plan C21: while the band is hidden, no frame shows above a dialog, also after a read', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  await started($)
  await runBand($)
  await clock.advance(1000)
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
})

test('Band plan C16: /band is registered to run at once, also during a turn', async ($, on) => {
  const specs: unknown[] = []
  on('command.register', { name: 'band' }, (_, e) => {
    specs.push(e)
    return { value: { command: e.name } }
  })
  engine(on, {})
  await started($)
  expect(specs).toEqual([{ name: 'band', description: 'Hide or show the band of Sidecar above the prompt', immediate: true }])
})

test('Band plan R5: /band during a read of the folder wins over the hide that the read writes', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  // The next read of the hide gets its value at once, and its reply waits until the test lets it go.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.get', { plugin: 'sidecar', key: 'hidden' }, async ($, e, next) => {
    const value = await next(e)
    if (holding) {
      holding = false
      reached()
      await new Promise<void>(resolve => (release = resolve))
    }
    return value
  })
  const writes = hideWrites(on)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await runBand($)).toEqual(HIDDEN)
  expect(await frameOf(ui, 60)).toEqual([])
  // The read sees the hide with a and b, and b goes empty: the read has a new hide to write.
  seen.files[`${BAND}/b.md`] = ''
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const tick = clock.advance(1000)
  await there
  expect(await runBand($)).toEqual(SHOWN)
  release()
  await tick
  await clock.settle()
  expect(await drawsOf($, ui)).toEqual(ALL)
  // The read wrote no hide of its own: each write after the one of /band is null.
  expect(writes.filter(one => one !== null)).toEqual([[`${BAND}/a.md`, `${BAND}/b.md`]])
  expect(writes.at(-1)).toBe(null)
  await ui.unmount()
})


// T3 of the band plan: the closed box above a dialog.
test('Band plan C17: a dialog and a list of 12 rows with no agent: a closed box with the name, 4 rows, and ↓ 8 more', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array.from({ length: 12 }, (_, at) => `Row ${at + 1}`)) })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Tasks', ...Array.from({ length: 4 }, (_, at) => boxLine(`□ Row ${at + 1}`)), '↓ 8 more'])
    await ui.unmount()
  }
})

// The rows "Task 1" to "Task `count`". `marks` gives the box of each row by its number; the others are open.
function rowsUpTo(count: number, marks: Record<number, string>, notes: Record<number, string> = {}) {
  const lines = ['# Tasks']
  for (let n = 1; n <= count; n++) lines.push(`- [${marks[n] ?? ' '}] Task ${n}${notes[n] ? ` :: ${notes[n]}` : ''}`)
  return lines.join('\n')
}

test('R8: a list closes when its last task is done, and the other list stays', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [x] a1\n- [ ] a2\n', [`${BAND}/b.md`]: '# B\n- [ ] b1\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['A', 'B'])
  seen.files[`${BAND}/a.md`] = '# A\n- [x] a1\n- [x] a2\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 40)).toEqual([titleOf('B', 40), taskOf('□ b1', 40), bottomOf(40)])
  expect(seen.changes).toEqual([])
  await ui.unmount()
})

test('R8: with the only list finished, there is no band, no box above a dialog, and no list for /band; an added open task shows the list again', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [x] a1\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await frameOf(ui, 40)).toEqual([])
  expect(await linesOf(await $.ui.mount(QUESTION))).toEqual([])
  expect(await runBand($)).toEqual(NO_LIST)
  seen.files[`${BAND}/a.md`] = '# A\n- [x] a1\n- [ ] a2\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 40)).toEqual([titleOf('A', 40), taskOf('□ a2', 40), bottomOf(40)])
  expect(seen.changes).toEqual([])
  await ui.unmount()
})

test('R8: a list that names a plan closes when all task lines of the plan are done', async ($, on) => {
  const plan = '/home/u/plan.md'
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: `# A\nplan: ${plan}\n- [ ] Own row of the list file\n`,
    [plan]: '# Plan\n\n## Tasks\n- [x] T1\n- [ ] T2\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['A'])
  seen.files[plan] = '# Plan\n\n## Tasks\n- [x] T1\n- [x] T2\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 40)).toEqual([])
  expect(seen.changes).toEqual([])
  await ui.unmount()
})

test('C15: a list of 6 rows with 1 row done: a frame with 5 rows', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: '# Tasks\n- [x] A\n- [~] B\n- [ ] C\n- [ ] D\n- [ ] E\n- [ ] F\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await frameOf(ui, 40)).toEqual([titleOf('Tasks', 40), ...['● B', '□ C', '□ D', '□ E', '□ F'].map(row => taskOf(row, 40)), bottomOf(40)])
  await ui.unmount()
})

test('C19: Claude Code gives 3 rows: a list of 30 rows shows the frame with each row', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: thirty({ 10: '~' }) })
  await started($)
  const ui = await $.ui.mount(band(3, 56))
  const lines = await frameOf(ui, 56)
  expect([lines.length, lines[1], lines[10], lines.at(-2)]).toEqual([32, taskOf('□ Task 1', 56), taskOf('● Task 10', 56), taskOf('□ Task 30', 56)])
  await ui.unmount()
})

test('C20: Claude Code gives 2 rows: no task list, also for a list with each row done', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: thirty({ 10: '~' }) })
  await started($)
  let ui = await $.ui.mount(band(2, 56))
  expect(await frameOf(ui, 56)).toEqual([])
  await ui.unmount()
  seen.files[`${BAND}/tasks.md`] = '# Tasks\n- [x] First\n- [x] Last\n'
  await clock.advance(1000)
  ui = await $.ui.mount(band(2, 56))
  expect(await frameOf(ui, 56)).toEqual([])
  await ui.unmount()
})

test('C24: a list name and a row with characters of 2 columns: the right border stays in line', async ($, on) => {
  const lines = await frameFor($, on, '# 漢字リスト\n- [ ] 漢字 🚀 ok\n- [ ] plain\n', 30)
  expect(lines).toEqual([
    `╭─ 漢字リスト ${'─'.repeat(11)} ▸ ─╮`,
    '│ □ 漢字 🚀 ok               │',
    '│ □ plain                    │',
    bottomOf(30),
  ])
  expect(lines.map(line => cells(line))).toEqual([30, 30, 30, 30])
})

test('C25: a question dialog of one line has the whole box with the list above it', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  expect(await linesOf(ui)).toEqual(['Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')])
  await ui.unmount()
})

// 6 requests, as in the band of a session with many agents.
const REQUESTS = [
  '# Dispatch',
  '- [~] Shop cart survives a sign-out :: shop-cart (Opus 5.6, claude)',
  '- [!] Only search and the invoice page remain in this step :: invoice-trim (Opus 5.6, claude)',
  '- [~] Plain names for agents and tasks :: plain-names (GPT-6.3 Astra, pi)',
  '- [ ] Theme with more contrast :: theme-contrast (Sonnet 5.6, claude)',
  '- [!] Choose the date format :: date-format (Opus 5.6, claude)',
  '- [-] Export as a spreadsheet :: export (Opus 5.6, claude)',
]
const MORE = '↓ 2 more, 1 needs-you'

test('Box rows: a dialog that opens before the band drew has 4 of 6 rows with the agent and the model, then the count; 4 rows have no count', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/l.md`]: REQUESTS.join('\n') })
  await started($)
  const rows = [
    '✻ Shop cart survives a sign-out    in-progress  shop-cart       Opus 5.6',
    '▲ Only search and the invoice pa…  needs-you    invoice-trim    Opus 5.6',
    '✻ Plain names for agents and tas…  in-progress  plain-names     GPT-6.3 Astra',
    '□ Theme with more contrast         to-do        theme-contrast  Sonnet 5.6',
  ]
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Dispatch', ...rows, MORE])
    await ui.unmount()
  }
  seen.files[`${BAND}/l.md`] = REQUESTS.slice(0, 5).join('\n')
  await clock.advance(1000)
  const ui = await $.ui.mount(QUESTION)
  expect(await linesOf(ui)).toEqual(['Dispatch', ...rows])
  await ui.unmount()
})

test('Box width: no line is wider than the chat column; a narrow column leaves out the model first, then the status, then the agent', async ($, on) => {
  engine(on, { [`${BAND}/l.md`]: REQUESTS.join('\n') })
  await started($)
  for (const [columns, first] of [
    [120, '✻ Shop cart survives a sign-out    in-progress  shop-cart       Opus 5.6'],
    [82, '✻ Shop cart survives a sign-out   in-progress  shop-cart       Opus 5.6'],
    [64, '✻ Shop cart survives a sign-…  in-progress  shop-cart'],
    [46, '✻ Shop cart survives a …  shop-cart'],
    [36, '✻ Shop cart survives a sign-o…'],
  ] as const) {
    for (const dialog of DIALOGS) {
      const ui = await $.ui.mount({ ...dialog, viewport: { columns, rows: 50 } })
      const lines = await linesOf(ui)
      expect([lines[1], lines.at(-1), lines.length]).toEqual([first, MORE, 6])
      // The 2 borders and the 2 empty columns inside them take 4 columns. The blank cells at the end of a line count.
      const box = ((await ui.drawn()) as Node).children?.[0] as Node
      for (const line of (box.children ?? []) as Node[]) expect(cellsOf(textOf(line)) + 4 <= columns).toBe(true)
      await ui.unmount()
    }
  }
})

// The edits and the other changes of the prompt, as Claude Code makes them.
function promptOf($: Engine, on: On, seen: { prompt: string }) {
  // Claude Code writes the prompt at the end of an edit.
  on('prompt.edit', (_, e) => {
    seen.prompt = e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end)
    return { text: seen.prompt, cursor: e.start + e.inputText.length }
  })
  on('prompt.change', (_, e) => ({ text: e.text }))
  const edit = (start: number, end: number, inputText: string) =>
    ($.prompt as never as { edit: (e: object) => Promise<unknown> }).edit({ origin: { kind: 'composer' }, text: seen.prompt, cursor: end, start, end, inputText })
  // A clear, a stash, a send and a text from the history write the prompt first, then tell of the change.
  const change = (kind: string, text: string) => {
    seen.prompt = text
    return ($.prompt as never as { change: (e: object) => Promise<unknown> }).change({ origin: { kind }, text })
  }
  return { edit, change }
}

test('One list: while the prompt has text, a dialog has no box; only spaces are no text, and the box comes back when the text goes', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/l.md`]: REQUESTS.join('\n') })
  const { edit, change } = promptOf($, on, seen)
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    const count = async () => (await linesOf(ui)).length
    expect(await count()).toBe(6)
    await edit(0, 0, '  ')
    expect(await count()).toBe(6)
    // The edit gives the text and the cursor of Claude Code.
    expect(await edit(2, 2, 'd')).toEqual({ text: '  d', cursor: 3 })
    expect(await count()).toBe(0)
    await edit(2, 3, '')
    expect(await count()).toBe(6)
    await edit(0, 2, 'd')
    expect(await count()).toBe(0)
    await change('clear', '')
    expect(await count()).toBe(6)
    await change('history', 'An earlier text')
    expect(await count()).toBe(0)
    await change('clear', '')
    await ui.unmount()
  }
  // A dialog that opens over a draft.
  seen.prompt = 'd'
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
})

test('Draft draws: with no dialog, a draft that starts or ends asks for no new draw; with a dialog, each start and end asks for one', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/l.md`]: REQUESTS.join('\n') })
  const { edit, change } = promptOf($, on, seen)
  let draws = 0
  on('ui.invalidate', ($, e, next) => {
    draws += 1
    return next(e)
  })
  await started($)
  const top = await $.ui.mount(band(15, 120))
  const drawsOf = async (act: () => Promise<unknown>) => {
    draws = 0
    await act()
    return draws
  }
  const steps = [() => edit(0, 0, 'd'), () => edit(0, 1, ''), () => change('history', 'An earlier text'), () => change('clear', '')]
  for (const step of steps) expect(await drawsOf(step)).toBe(0)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    for (const [at, step] of steps.entries()) {
      expect(await drawsOf(step)).toBe(1)
      expect((await linesOf(ui)).length).toBe(at % 2 === 0 ? 0 : 6)
    }
    await ui.unmount()
    // After the dialog closes, at most one draw follows.
    expect(await drawsOf(async () => { for (const step of steps) await step() })).toBe(1)
  }
  await top.unmount()
})

test('C27: a question dialog after /band, or with a collapsed list, has no box', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const collapsed = band(15, 60)
  let ui = await $.ui.mount({ ...collapsed, props: { ...collapsed.props, isCollapsed: true } })
  expect(await linesOf(await $.ui.mount(QUESTION))).toEqual([])
  await ui.unmount()
  ui = await $.ui.mount(band(15, 60))
  await $.command.run(bandCommand())
  expect(await linesOf(await $.ui.mount(QUESTION))).toEqual([])
  await ui.unmount()
})

test('C33: a question dialog of 4 options has the box above the dialog', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const tall = [{
    header: 'Setup', question: 'Two files have local edits. How should setup handle them?', multiSelect: false,
    options: [
      { label: 'Keep', description: 'Keep the local edits and skip the files' },
      { label: 'Replace', description: 'Replace the files with the managed copies' },
      { label: 'Merge', description: 'Merge the managed copies into the files' },
      { label: 'Stop', description: 'Stop the setup and change nothing' },
    ],
  }]
  const ui = await $.ui.mount({ ...QUESTION, props: { ...QUESTION.props, questions: tall } })
  // linesOf checks that the wrapper lays out the box first and the dialog below it.
  expect(await linesOf(ui)).toEqual(['Review notes', boxLine('□ Check the names'), boxLine('□ Check the colors')])
  await ui.unmount()
})

test('C31: after a change of the row in progress, the rows and the column of the agents keep their place', async ($, on) => {
  const long = 'review-band-1 (a-very-long-model-name-x)'
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: rowsUpTo(40, { 25: '~' }, { 2: long, 25: 'builder-1 (opus-5-5)', 26: long }) })
  await started($)
  const ui = await $.ui.mount(band(8, 60))
  const row = (text: string, agent: string) => agentOf(text, agent, 13, 60)
  const lines = await frameOf(ui, 60)
  expect([lines[25], lines[26], lines[30]]).toEqual([row('● Task 25', 'builder-1'), row('□ Task 26', 'review-band-1'), row('□ Task 30', '')])
  seen.files[`${BAND}/tasks.md`] = rowsUpTo(40, { 25: '-', 30: '~' }, { 2: long, 25: 'builder-1 (opus-5-5)', 30: 'builder-2 (opus-5-5)', 26: long })
  await clock.advance(1000)
  const after = await frameOf(ui, 60)
  expect([after[25], after[26], after[30]]).toEqual([row('– Task 25', 'builder-1'), row('□ Task 26', 'review-band-1'), row('● Task 30', 'builder-2')])
  expect(after.length).toBe(lines.length)
  await ui.unmount()
})

// The plan Q6: the columns Status and Harness, and the colors of the models. The rows of its scenes.
const Q4 = [
  '# Q4',
  '- [~] T1 The new rules in interrogate and dispatch :: q4-builder-plan (claude-opus-5-6, Claude Code)',
  '  - [ ] Review :: q4-reviewer (gpt-6.3-astra, Codex)',
  '- [x] T2 The new pull request body and its script :: q4-builder-pr (claude-opus-5-6, Claude Code)',
  '- [ ] T3 Trials of the new rules on real cases :: q4-trial (deepseek-v4-pro, Pi)',
].join('\n')
// The lines of the plan table for each width.
const Q4_ROWS: Record<number, string[]> = {
  56: [
    '● T1 The new rules in int…  q4-builder-pl…  claude-opus…',
    '  □ Review                  q4-reviewer     gpt-6.3-ast…',
    '✓ T2 The new pull request…  q4-builder-pr   claude-opus…',
    '□ T3 Trials of the new ru…  q4-trial        deepseek-v4…',
  ],
  76: [
    '● T1 The new rules in interr…  in-progress  q4-builder-plan  claude-opus-5-6',
    '  □ Review                     to-do        q4-reviewer      gpt-6.3-astra  ',
    '✓ T2 The new pull request bo…  done         q4-builder-pr    claude-opus-5-6',
    '□ T3 Trials of the new rules…  to-do        q4-trial         deepseek-v4-pro',
  ],
  84: [
    '● T1 The new rules in i…  in-progress  q4-builder-plan  claude-opus-5-6  Claude Code',
    '  □ Review                to-do        q4-reviewer      gpt-6.3-astra    Codex      ',
    '✓ T2 The new pull reque…  done         q4-builder-pr    claude-opus-5-6  Claude Code',
    '□ T3 Trials of the new …  to-do        q4-trial         deepseek-v4-pro  Pi         ',
  ],
  96: [
    '● T1 The new rules in interrogate a…  in-progress  q4-builder-plan  claude-opus-5-6  Claude Code',
    '  □ Review                            to-do        q4-reviewer      gpt-6.3-astra    Codex      ',
    '✓ T2 The new pull request body and …  done         q4-builder-pr    claude-opus-5-6  Claude Code',
    '□ T3 Trials of the new rules on rea…  to-do        q4-trial         deepseek-v4-pro  Pi         ',
  ],
}
// The rows of the plan as the section `## Tasks` of a plan document.
const planWith = (lines: string) => lines.replace(/^# .*$/m, '## Tasks')

test('Q6 R1: the text after the last comma of the group is the harness, and the box above a dialog has the agent and the model, not the harness, of the rows of the first level', async ($, on) => {
  const notes = ['q4-reviewer (gpt-6.3-astra, Codex)', 'q4-builder (claude-opus-5-6)', 'a (b, c, Pi)', 'a, b', '(gpt, Pi)', 'a (gpt, )']
  const rows = parse('/l.md', 'l.md', notes.map(note => `- [ ] t :: ${note}`).join('\n'))?.rows ?? []
  expect(rows.map(row => [row.agent, row.model, row.harness])).toEqual([
    ['q4-reviewer', 'gpt-6.3-astra', 'Codex'],
    ['q4-builder', 'claude-opus-5-6', ''],
    ['a', 'b, c', 'Pi'],
    ['a, b', '', ''],
    ['', 'gpt', 'Pi'],
    ['a', 'gpt', ''],
  ])
  engine(on, { [`${BAND}/q4.md`]: Q4 })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect((await linesOf(ui)).slice(1)).toEqual([
      '✻ T1 The new rules in interro…  in-progress  q4-builder-plan  claude-opus-5-6',
      '□ T3 Trials of the new rules …  to-do        q4-trial         deepseek-v4-pro',
    ])
    await ui.unmount()
  }
})

test('Q6 R2: a plan table with no agent has the column Status, as wide as "in-progress"', async ($, on) => {
  const { ui } = await planPane($, on, '## Tasks\n- [~] Two\n- [ ] One\n- [x] Three\n- [X] Four\n', 56)
  expect((await tableOf(ui, 56)).text).toEqual([
    '  Task'.padEnd(45) + 'Status     ', '● Two'.padEnd(45) + 'in-progress', '□ One'.padEnd(45) + 'to-do      ', '✓ Three'.padEnd(45) + 'done       ', '✓ Four'.padEnd(45) + 'done       ',
  ])
  await ui.unmount()
})

test('Q6 R3: the rows of Q4 in a plan table of 56, 76, 84 and 96 columns; Harness goes below 84 columns, and Status below 71', async ($, on) => {
  const { ui: first, seen } = await planPane($, on, planWith(Q4), 56)
  await first.unmount()
  for (const width of [56, 76, 84, 96]) {
    const ui = await drawPlan($, seen, planWith(Q4), width)
    const table = await tableOf(ui, width)
    expect([width, table.text.slice(1)]).toEqual([width, Q4_ROWS[width]])
    await ui.unmount()
  }
  for (const [width, hasStatus, hasHarness] of [[84, true, true], [83, true, false], [71, true, false], [70, false, false]] as const) {
    const ui = await drawPlan($, seen, planWith(Q4), width)
    const lines = (await tableOf(ui, width)).text.join('\n')
    expect([width, lines.includes('in-progress'), lines.includes('Claude Code')]).toEqual([width, hasStatus, hasHarness])
    await ui.unmount()
  }
})

test('Q6 R3: a plan table with no harness has no column Harness', async ($, on) => {
  const { ui } = await planPane($, on, '## Tasks\n- [ ] One :: builder (gpt-6.3-astra)\n', 96)
  expect((await tableOf(ui, 96)).text[1]).toBe('□ One'.padEnd(61) + 'to-do        builder  gpt-6.3-astra')
  await ui.unmount()
})

test('Q6 R4: no word of the header of a plan table is cut, also with each harness "Pi" and short models', async ($, on) => {
  const plan = '## Tasks\n- [ ] One :: a (gpt, Pi)\n- [ ] Two :: b (opus, Pi)\n'
  const { ui } = await planPane($, on, plan, 80)
  expect((await tableOf(ui, 80)).text).toEqual([
    '  Task'.padEnd(80 - 13 - 7 - 7 - 9) + '  Status       Agent  Model  Harness',
    '□ One'.padEnd(80 - 13 - 7 - 7 - 9) + '  to-do        a      gpt    Pi     ',
    '□ Two'.padEnd(80 - 13 - 7 - 7 - 9) + '  to-do        b      opus   Pi     ',
  ])
  const texts = await ui.findAll({ type: 'Text' })
  for (const word of ['Task', 'Status', 'Agent', 'Model', 'Harness']) expect([word, texts.find(one => one.text === word)?.props.dimColor]).toEqual([word, true])
  await ui.unmount()
})

test('Q6 R5: the name after the last "/" gives the color of the model, in any case; each other model has no color', async ($, on) => {
  const colors: [string, string | undefined][] = [
    ['claude-opus-5-6', '#d97757'], ['opus-5-5', '#d97757'], ['sonnet-5-5', '#d97757'], ['haiku-5-5', '#d97757'], ['fable-5-2', '#d97757'],
    ['Opus 5.6', '#d97757'], ['anthropic/claude-x', '#d97757'], ['deepseek-v4-pro', '#5c9dff'], ['openrouter/deepseek/DeepSeek-V4', '#5c9dff'],
    ['gpt-6.3', '#7ad67a'], ['GPT 6.3', '#7ad67a'], ['openrouter/openai/gpt-6', '#7ad67a'], ['anthropic/deepseek-v4', '#5c9dff'], ['openai-codex/gpt-6.3-astra', '#7ad67a'], ['my-gpt', undefined], ['gpt/other', undefined],
    ['kimi-k3', '#3d97ff'], ['Kimi K3.1', '#3d97ff'], ['alibaba/qwen4-max', '#6f7dff'], ['longcat-2.5', '#29e154'], ['beam-contributor', '#dcef54'],
    ['ergo-1-0', '#ff9900'], ['Amazon Ergo', '#ff9900'], ['aws-bedrock-ergo-1-0-medium', '#ff9900'],
    ['hy4', '#00bcff'], ['hy-4', '#00bcff'], ['Hy 4', '#00bcff'], ['step5', '#00a9ff'], ['step-5', '#00a9ff'], ['Step 5', '#00a9ff'],
    ['hybrid-1', undefined], ['stepwise', undefined], ['jev-1.16', undefined], ['my-ergo', undefined],
    ['Codex 5.3', '#7ad67a'], ['Codex 5.3 Extra High Fast', '#7ad67a'], ['codex-5.3', '#7ad67a'], ['codex5', '#7ad67a'], ['Codex', undefined], ['codex-mini', undefined],
  ]
  const { ui } = await planPane($, on, ['## Tasks', ...colors.map(([model]) => `- [ ] t :: a (${model}, Pi)`)].join('\n'), 116)
  const props = await propsOf(ui, colors.map(([model]) => model))
  // The rows are tasks to do: a model with no color is dim.
  expect(colors.map(([model], at) => [model, props[at]?.color, props[at]?.dimColor === true])).toEqual(colors.map(([model, color]) => [model, color, color === undefined]))
  await ui.unmount()
})

test('Q6 R6: the style of each cell of a row in progress, a done row and an open row, in the plan table', async ($, on) => {
  const row = (mark: string, name: string) => `- [${mark}] ${name} :: agent (opus-5-5, Claude Code)\n- [${mark}] ${name} :: agent (jev-1.16, Pi)\n- [${mark}] ${name} :: agent (kimi, CODEX)\n`
  const plan = `## Tasks\n${row('~', 'Doing')}${row('x', 'Did')}${row(' ', 'Open')}`
  const plain = { bold: false, dim: false, struck: false }
  const orange = { ...plain, color: '#d97757' }
  const green = { ...plain, color: '#7ad67a' }
  const blue = { ...plain, color: '#3d97ff' }
  const bold = { ...plain, bold: true }
  const struck = { ...plain, struck: true }
  const purple = { ...plain, color: '#ca80ff', bold: true }
  const teal = { ...plain, color: 'success' }
  const dim = { ...plain, dim: true }
  // The Texts of a line with a value, in their order, with their styles.
  const cellsIn = (node: unknown): [string, object][] => {
    if (!node || typeof node !== 'object') return []
    const { type, props = {}, children = [] } = node as Node
    if (type === 'Text' && children.every(child => typeof child === 'string')) {
      const text = textOf(node)
      if (text.trim() === '' || /^ ?│ ?$/.test(text)) return []
      return [[text, { ...(props.color === undefined ? {} : { color: props.color }), bold: props.bold === true, dim: props.dimColor === true, struck: props.strikethrough === true }]]
    }
    return children.flatMap(cellsIn)
  }
  const rowOf = (values: string[], styles: object[]) => values.map((value, at) => [value, styles[at]])
  const expected = [
    rowOf(['●', 'Doing', 'in-progress', 'agent', 'opus-5-5', 'Claude Code'], [purple, bold, purple, plain, orange, orange]),
    rowOf(['●', 'Doing', 'in-progress', 'agent', 'jev-1.16', 'Pi'], [purple, bold, purple, plain, plain, plain]),
    rowOf(['●', 'Doing', 'in-progress', 'agent', 'kimi', 'CODEX'], [purple, bold, purple, plain, blue, green]),
    rowOf(['✓', 'Did', 'done', 'agent', 'opus-5-5', 'Claude Code'], [teal, struck, teal, dim, orange, orange]),
    rowOf(['✓', 'Did', 'done', 'agent', 'jev-1.16', 'Pi'], [teal, struck, teal, dim, dim, dim]),
    rowOf(['✓', 'Did', 'done', 'agent', 'kimi', 'CODEX'], [teal, struck, teal, dim, blue, green]),
    rowOf(['□', 'Open', 'to-do', 'agent', 'opus-5-5', 'Claude Code'], [dim, dim, dim, dim, orange, orange]),
    rowOf(['□', 'Open', 'to-do', 'agent', 'jev-1.16', 'Pi'], [dim, dim, dim, dim, dim, dim]),
    rowOf(['□', 'Open', 'to-do', 'agent', 'kimi', 'CODEX'], [dim, dim, dim, dim, blue, green]),
  ]
  const { ui } = await planPane($, on, plan, 90)
  expect(boxesOf(await ui.drawn(), /^task \d+$/).map(cellsIn)).toEqual(expected)
  await ui.unmount()
})

test('Q6 R4: a plan table of 24 or 25 cells, where half of the view holds "Agent" and "Model", cuts neither word; below 24 cells the model gives its cells first', async ($, on) => {
  const plan = '## Tasks\n- [~] Build :: builder (opus-5-5, Pi)\n  - [ ] Review :: reviewer (gpt-6, Codex)\n'
  const { ui: first, seen } = await planPane($, on, plan, 24)
  await first.unmount()
  for (const [width, lines] of [
    [25, ['  Task       Agent  Model', '● Build      buil…  opus…', '  □ Review   revi…  gpt-6']],
    [24, ['  Task      Agent  Model', '● Build     buil…  opus…', '  □ Review  revi…  gpt-6']],
    [23, ['  Task      Agent  Mod…', '● Build     buil…  opu…', '  □ Review  revi…  gpt…']],
  ] as const) {
    const ui = await drawPlan($, seen, plan, width)
    expect([width, (await tableOf(ui, width)).text]).toEqual([width, lines])
    await ui.unmount()
  }
})

test('Q6 R3: in a list with no agent, the model takes half of the view, with no gap for an agent column', async ($, on) => {
  const { ui } = await planPane($, on, '## Tasks\n- [~] Build :: (claude-opus-5-6)\n- [ ] Check :: (claude-opus-5-5)\n', 32)
  const lines = ['● Build          claude-opus-5-6', '□ Check          claude-opus-5-5']
  expect((await tableOf(ui, 32)).text).toEqual(['  Task           Model          ', ...lines])
  await ui.unmount()
})

test('Q6 R3: in a view of 14 cells, the indent of a nested row stays in the task column: each column starts at the same cell in each row', async ($, on) => {
  const plan = '## Tasks\n- [~] Parent :: builder (opus-5-5, Pi)\n  - [ ] Review :: reviewer (gpt-6, Codex)\n    - [ ] Fix :: builder (opus-5-5, Pi)\n'
  const { ui } = await planPane($, on, plan, 14)
  // The task column has 5 cells: the row of the second level has 3 cells of indent, the mark and a space.
  const lines = ['● Pa…  bu…  o…', '  □ …  re…  g…', '   □   bu…  o…']
  expect((await tableOf(ui, 14)).text.slice(1)).toEqual(lines)
  await ui.unmount()
})

// The plan Q7: the tasks of a request, and the lines of a row with more than one agent.
const Q6_TASKS = '## Tasks\n- [ ] T1 The new columns and colors in the band :: q6-builder (claude-opus-5-6, Claude Code)\n'

test('Q7 R8: a task with two agents has one line for each agent while the agent column shows, else one line', async ($, on) => {
  engine(on, { [`${BAND}/l.md`]: '# L\n- [~] Trial of the new rules :: trial-plan, trial-pr (claude-opus-5-6, Claude Code)\n- [ ] Next\n' })
  await started($)
  const lines: [number, string[]][] = [
    [80, [
      '│ ● Trial of the new rules          in-progress  trial-plan  claude-opus-5-6   │',
      '│                                                trial-pr    claude-opus-5-6   │',
      '│ □ Next                            to-do                                      │',
    ]],
    [42, [
      '│ ● Trial of the new rules  trial-plan   │',
      '│                           trial-pr     │',
      '│ □ Next                                 │',
    ]],
    [41, ['│ ● Trial of the new rules              │', '│ □ Next                                │']],
  ]
  for (const [columns, rows] of lines) {
    const ui = await $.ui.mount(band(15, columns))
    expect([columns, await rowsIn(ui, columns)]).toEqual([columns, rows])
    await ui.unmount()
  }
})

test('Q7 R1: a plan with no tasks or that cannot be read adds no row; only an indented absolute path that ends with .md names a plan, for the task row above it', async ($, on) => {
  engine(on, {
    [`${BAND}/list.md`]: [
      '    plan: /plans/q6.md', '# L',
      '- [~] A', '    plan: /plans/gone.md',
      '- [~] B', '    plan: /plans/empty.md',
      '- [~] C', '    plan: q6.md', '    plan: /plans/q6.txt', '  plan:/plans/q6.md',
      '- [~] D', '  - [~] E', '    plan: /plans/deep.md', '  - [ ] F',
    ].join('\n'),
    '/plans/q6.md': Q6_TASKS, '/plans/q6.txt': Q6_TASKS, '/plans/empty.md': '# Empty\n- [ ] Not in a section\n',
    '/plans/deep.md': '## Tasks\n- [~] T1\n    plan: /plans/q6.md\n  - [~] T2\n  - [ ] T3\n',
  })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  expect((await frameOf(ui, 56)).slice(1, -1)).toEqual([
    task56('● A'), task56('● B', '›'), task56('● C'), task56('● D'), task56('  ● E', '›'),
    task56('    ● T1', '›'), task56('      ● T2', '›'), task56('      □ T3', '›'), task56('  □ F'),
  ])
  await ui.unmount()
})

test('Q7 R2, R4: a changed mark in a plan shows at the next read; the list ends when each request is done, and stays while a request is in progress', async ($, on) => {
  const list = `${BAND}/list.md`
  const { seen, clock } = engine(on, { [list]: '# L\n- [~] A\n    plan: /plans/a.md\n', '/plans/a.md': '## Tasks\n- [~] T1\n- [ ] T2\n' })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  const rows = (...texts: string[]) => texts.map(text => task56(text, '›'))
  expect(await rowsIn(ui, 56)).toEqual(rows('● A', '  ● T1', '  □ T2'))
  seen.files['/plans/a.md'] = '## Tasks\n- [x] T1\n- [~] T2\n'
  await clock.advance(1000)
  expect(await rowsIn(ui, 56)).toEqual(rows('● A', '  ● T2'))
  seen.files['/plans/a.md'] = '## Tasks\n- [x] T1\n- [x] T2\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 56)).toEqual([titleOf('L', 56), ...rows('● A'), bottomOf(56)])
  seen.files['/plans/a.md'] = '## Tasks\n- [~] T1\n'
  seen.files[list] = '# L\n- [x] A\n    plan: /plans/a.md\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 56)).toEqual([])
  await ui.unmount()
})

test('Tasks: a done row shows while a row below it is not done, in a request, in a plain list, and in a list that names a plan; each other done row does not show', async ($, on) => {
  const rows = '- [x] A\n  - [x] A1\n    - [ ] A2\n  - [x] A3\n- [x] B\n- [ ] C\n  - [x] C1\n'
  engine(on, {
    [`${BAND}/a.md`]: `# A\n${rows}`, [`${BAND}/b.md`]: '# B\nplan: /plans/b.md\n', '/plans/b.md': `## Tasks\n${rows}`,
    [`${BAND}/c.md`]: '# C\n- [~] One\n    plan: /plans/c.md\n- [!] Two\n    plan: /plans/c.md\n', '/plans/c.md': `## Tasks\n${rows}`,
  })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  const shown = ['✓ A', '  ✓ A1', '    □ A2', '□ C']
  const below = shown.map(row => task56(`  ${row}`, '›'))
  expect(await frameOf(ui, 56)).toEqual([
    titleOf('A', 56), ...shown.map(row => task56(row)),
    titleOf('B', 56, false), ...shown.map(row => task56(row, '›')),
    titleOf('C', 56, false), task56('● One', '›'), ...below, task56('▲ Two', '›'), ...below,
    bottomOf(56),
  ])
  await ui.unmount()
})

test('Tasks: a row to do, on hold or done shows no task of its plan, also with "Show completed"', async ($, on) => {
  const row = (mark: string) => `- [${mark}] Row\n    plan: /plans/q6.md\n`
  const { clock } = engine(on, { [`${BAND}/l.md`]: `# L\n${[' ', '-', 'x'].map(row).join('')}`, '/plans/q6.md': Q6_TASKS })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  const quiet = [task56('□ Row', '›'), task56('– Row', '›')]
  expect(await rowsIn(ui, 56)).toEqual(quiet)
  await toggle(ui, clock)
  expect(await rowsIn(ui, 56)).toEqual([...quiet, task56('✓ Row', '›')])
  await ui.unmount()
})

test('Q7 R5: the box above a dialog has one line for each of the two agents of a row, and no tasks of a request; a list that names a plan shows its tasks of the first level', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# A\n- [~] One :: x, y (gpt, Pi)\n    plan: /plans/b.md\n- [ ] Two\n',
    '/plans/b.md': '## Tasks\n- [ ] T1 :: x, y (gpt, Pi)\n  - [ ] Review\n',
  })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['A', `${boxLine('✻ One')}  x  gpt`, `${' '.repeat(39)}y  gpt`, boxLine('□ Two')])
    await ui.unmount()
  }
  delete seen.files[`${BAND}/a.md`]
  seen.files[`${BAND}/b.md`] = '# B\nplan: /plans/b.md\n'
  await clock.advance(1000)
  const ui = await $.ui.mount(QUESTION)
  expect(await linesOf(ui)).toEqual(['B', `${boxLine('□ T1').padEnd(37)}  x  gpt`, `${' '.repeat(39)}y  gpt`])
  await ui.unmount()
})

test('Q7 R5: the box above a dialog leaves out a done row, also while a row below it is not done', async ($, on) => {
  engine(on, { [`${BAND}/b.md`]: '# B\nplan: /plans/b.md\n', '/plans/b.md': '## Tasks\n- [x] Build\n  - [!] Review\n- [ ] Test\n' })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['B', boxLine('□ Test')])
    await ui.unmount()
  }
  // The band keeps the done row above its open row.
  const ui = await $.ui.mount(band(15, 56))
  expect(await rowsIn(ui, 56)).toEqual(['✓ Build', '  ▲ Review', '□ Test'].map(row => taskOf(row, 56, '›')))
  await ui.unmount()
})

test('Cut: a name that is cut keeps an emoji whole, in the band, in the line with the name of a list and in the box above a dialog', async ($, on) => {
  const name = 'Review the change to 👩🏽‍💻 icons'
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: `# A\n- [!] ${name}\n`, [`${BAND}/b.md`]: '# The flag of the team 🏳️‍🌈 and more\n- [ ] Row\n' })
  await started($)
  const has = async (columns: number, text: string) => {
    const ui = await $.ui.mount(band(15, columns))
    // The layout of `frameOf` has no joined emoji, so this reads the text of each line.
    const lines = (((await ui.drawn()) as Node).children ?? []).map(textOf)
    expect(lines.filter(line => line.includes(text)).length).toBe(1)
    await ui.unmount()
  }
  await has(31, '▲ Review the change to … ')
  await has(32, '▲ Review the change to 👩🏽‍💻… ')
  await has(30, '├─ The flag of the team … ─')
  await has(31, '├─ The flag of the team 🏳️‍🌈… ─')
  const ui = await $.ui.mount(NARROW)
  expect((await linesOf(ui))[1]).toBe('▲ Review the change to …  needs-you')
  await ui.unmount()
  // The names of the lists in the box have at most 39 cells.
  const long = `${'x'.repeat(36)}👩🏽‍💻 team`
  for (const file of ['a', 'b']) seen.files[`${BAND}/${file}.md`] = `# ${long}\n- [ ] Row\n`
  await clock.advance(1000)
  const box = await $.ui.mount(QUESTION)
  expect((await linesOf(box)).filter(line => line.startsWith('x'))).toEqual(Array(2).fill(`${'x'.repeat(36)}👩🏽‍💻…`))
  await box.unmount()
})

test('Q7 R8: one line for each agent in the plan table: only the first has the mark, the task and the status; in a done row and in a row to do, the agent and the harness are dim in each line', async ($, on) => {
  const plan = '## Tasks\n- [x] Did :: a-one, a-two (opus-5-5, Pi)\n  - [ ] Wait :: b-one, b-two (jev-1.16, Pi)\n'
  const { ui } = await planPane($, on, plan, 70)
  const line = (task: string, status: string, agent: string, model: string) => `${task.padEnd(36)}  ${status.padEnd(11)}  ${agent}  ${model.padEnd(8)}  Pi`
  const lines = [
    line('✓ Did', 'done', 'a-one', 'opus-5-5'), line('', '', 'a-two', 'opus-5-5'),
    line('  □ Wait', 'to-do', 'b-one', 'jev-1.16'), line('', '', 'b-two', 'jev-1.16'),
  ]
  const table = await tableOf(ui, 70)
  // The header word "Harness" makes that column wider in the table.
  expect(table.text.slice(1).map(one => one.replace(/ +/g, ' ').trim())).toEqual(lines.map(one => one.replace(/ +/g, ' ').trim()))
  const texts = await ui.findAll({ type: 'Text' })
  const dims = (text: string) => texts.filter(one => one.text === text).map(one => one.props.dimColor === true)
  expect([dims('a-one'), dims('a-two'), dims('b-two'), dims('jev-1.16'), dims('Pi')]).toEqual([[true], [true], [true], [true, true], [true, true, true, true]])
  expect(texts.filter(one => one.text === 'opus-5-5').map(one => one.props.color)).toEqual(['#d97757', '#d97757'])
  await ui.unmount()
})

test('Q7 R8: the lines of the agents are no tasks: the count of the tool show does not count them', () => {
  const text = '- [~] One :: a, b, c (gpt, Pi)\n- [~] Two :: d, e (gpt, Pi)\n- [x] Three :: f, g (gpt, Pi)\n'
  expect(planTasks(`## Tasks\n${text}`)).toEqual({ tasks: 3, open: 2 })
})

// The groups of the models with a gradient in the lines of a tree: each text with its color, for each Text with nested Texts.
function gradientsOf(node: unknown): [string, unknown][][] {
  if (!node || typeof node !== 'object') return []
  const { type, props = {}, children = [] } = node as Node
  if (type === 'Text' && props.wrap === 'truncate' && children.some(child => typeof child === 'object')) return [children.map(child => [textOf(child), (child as Node).props?.color])]
  return children.flatMap(gradientsOf)
}

// The colors are the colors of the plan Q9, at equal steps through the stops: 0, 1/3, 2/3 and 1 for 4 groups, and 0, 1/2 and
// 1 for 3 groups.
const GRADIENTS: [string, [string, string][]][] = [
  ['gemini-4-argon', [['gemi', '#4c95ff'], ['ni-', '#898ae8'], ['4-ar', '#bd7fbc'], ['gon', '#e8747d']]],
  ['minimax-m4', [['min', '#f23a94'], ['im', '#f64c7a'], ['ax-', '#fb5e5f'], ['m4', '#ff7045']]],
  ['muse-ember-1.1', [['muse', '#2e98ff'], ['-em', '#5b8eff'], ['ber-', '#8785ff'], ['1.1', '#b47bff']]],
  ['Grok-4.7', [['Gr', '#ffffff'], ['ok', '#dadce0'], ['-4', '#b4b9c2'], ['.7', '#8f96a3']]],
  ['cursor-grok-4.6-high', [['curso', '#ffffff'], ['r-gro', '#dadce0'], ['k-4.6', '#b4b9c2'], ['-high', '#8f96a3']]],
  ['composer-2.5', [['com', '#ffffff'], ['pos', '#dadce0'], ['er-', '#b4b9c2'], ['2.5', '#8f96a3']]],
  // The whole text is divided, with the provider.
  ['xiaomi/mimo-v2.6-pro', [['xiaom', '#fff3e2'], ['i/mim', '#e2d3bf'], ['o-v2.', '#c5b39d'], ['6-pro', '#a8937a']]],
  ['glm-5.4', [['gl', '#e8f4ff'], ['m-', '#c5d5e6'], ['5.', '#a2b6ce'], ['4', '#7f97b5']]],
  // Fewer than 4 letters: one group for each letter.
  ['glm', [['g', '#e8f4ff'], ['l', '#b4c6da'], ['m', '#7f97b5']]],
  // A joined emoji is one letter.
  ['模👩‍🔬/gemini-4-argon', [['模👩‍🔬/ge', '#4c95ff'], ['mini', '#898ae8'], ['-4-a', '#bd7fbc'], ['rgon', '#e8747d']]],
]

test('Q9 R1, R2: a model of a company with a gradient has 4 groups of letters, in the plan table, in each state', async ($, on) => {
  const plan = ['## Tasks', ...GRADIENTS.map(([model], at) => `- [${' x~'[at % 3]}] t :: a (${model}, Pi)`)].join('\n')
  const { ui } = await planPane($, on, plan, 90)
  const expected = GRADIENTS.map(([, groups]) => groups)
  expect(boxesOf(await ui.drawn(), /^task \d+$/).flatMap(gradientsOf)).toEqual(expected)
  // A company color is never dim.
  const models = (await ui.findAll({ type: 'Text' })).filter(one => GRADIENTS.some(([model]) => model === one.text))
  expect(models.map(one => [one.text, one.props.dimColor === true])).toEqual(GRADIENTS.map(([model]) => [model, false]))
  await ui.unmount()
})

test('Q9 R2: a cut name with a gradient keeps the groups of the whole name, and its column keeps its width', async ($, on) => {
  const { ui } = await planPane($, on, '## Tasks\n- [ ] One :: agent (gemini-4-argon, Pi)\n- [ ] Two :: agent (jev-1.16-long-x, Pi)\n', 36)
  expect((await tableOf(ui, 36)).text.slice(1)).toEqual(['□ One'.padEnd(16) + '  agent  gemini-4-a…', '□ Two'.padEnd(16) + '  agent  jev-1.16-l…'])
  expect(gradientsOf(await ui.drawn())).toEqual([[['gemi', '#4c95ff'], ['ni-', '#898ae8'], ['4-ar', '#bd7fbc'], ['gon', '#e8747d']]])
  await ui.unmount()
})

test('Q9 R3: only the whole name "Claude Code" or "Codex", in any case, gives a harness a color', async ($, on) => {
  const colors: [string, string | undefined][] = [
    ['Claude Code', '#d97757'], ['claude code', '#d97757'], ['Codex', '#7ad67a'], ['codex', '#7ad67a'],
    ['Pi', undefined], ['Cursor', undefined], ['OpenCode', undefined], ['Grok', undefined], ['Codex 2', undefined],
  ]
  const { ui } = await planPane($, on, ['## Tasks', ...colors.map(([harness]) => `- [ ] t :: a (gpt, ${harness})`)].join('\n'), 116)
  const props = await propsOf(ui, colors.map(([harness]) => harness))
  expect(colors.map(([harness], at) => [harness, props[at]?.color, props[at]?.dimColor === true])).toEqual(colors.map(([harness, color]) => [harness, color, color === undefined]))
  await ui.unmount()
})

test('Q9 R7: an added line of a task in progress is not dim, and an added line of a task to do or of a done task is', async ($, on) => {
  const plan = '## Tasks\n- [~] Now :: a-one, a-two (jev-1.16, Pi)\n- [ ] Next :: b-one, b-two (jev-1.16, Pi)\n- [x] Past :: c-one, c-two (jev-1.16, Pi)\n'
  const { ui } = await planPane($, on, plan, 80)
  const isDim = async (one: { findAll: Band['findAll'] }) => {
    const texts = (await one.findAll({ type: 'Text' })).filter(text => /^(?:[abc]-(?:one|two)|jev-1\.16|Pi)$/.test(text.text))
    return texts.map(text => [text.text, text.props.dimColor === true])
  }
  const expected = [['a', false], ['b', true], ['c', true]].flatMap(([name, dim]) => ['one', 'two'].flatMap(n => [[`${name}-${n}`, dim], ['jev-1.16', dim], ['Pi', dim]]))
  expect(await isDim(ui as never)).toEqual(expected)
  await ui.unmount()
})

// The plan Q10: the order of the rows by state, and the state on hold.
const Q10 = '# Dispatch\n- [-] Q5 Skill\n- [~] Q9 Colors\n- [x] Q1 Icon\n- [ ] Q12 Example\n- [~] Q10 Order\n- [x] Q2 Setup\n- [ ] Q13 Second\n- [-] Q6 Later\n'

test('Order: the rows have the sequence of the file, and "Show completed" shows each done row in its place', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/list.md`]: `${Q10}- [!] Q7 Answer\n` })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  const all = ['– Q5 Skill', '● Q9 Colors', '✓ Q1 Icon', '□ Q12 Example', '● Q10 Order', '✓ Q2 Setup', '□ Q13 Second', '– Q6 Later', '▲ Q7 Answer']
  expect(await rowsIn(ui, 56)).toEqual(all.filter(row => !row.startsWith('✓')).map(row => task56(row)))
  await toggle(ui, clock)
  expect(await rowsIn(ui, 56)).toEqual(all.map(row => task56(row)))
  await ui.unmount()
})

test('Q10 R3: a first subrow that skips a level stays below its own row', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: '# Work\n- [~] Release\n    - [-] Check docs\n  - [x] Build\n  - [~] Test\n- [ ] Publish\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  expect(await rowsIn(ui, 56)).toEqual(['● Release', '    – Check docs', '  ● Test', '□ Publish'].map(row => task56(row)))
  await ui.unmount()
})

test('Q10 R4: a list that names a plan, the box above a dialog and the plan table keep the sequence of the plan', async ($, on) => {
  const plan = '## Tasks\n- [-] T1 Docs\n- [ ] T2 Harness\n- [~] T3 Gradient\n'
  const { ui, seen, clock } = await planPane($, on, plan, 52)
  const rows = ['– T1 Docs', '□ T2 Harness', '● T3 Gradient']
  expect((await tableOf(ui, 52)).text.slice(1).map(line => line.slice(0, 14).trim())).toEqual(rows)
  await ui.unmount()
  seen.files[`${BAND}/list.md`] = `# Plan list\nplan: ${PLAN_PATH}\n`
  await clock.advance(1000)
  const bandUi = await $.ui.mount(band(15, 56))
  expect(await rowsIn(bandUi, 56)).toEqual(rows.map(row => task56(row, '›')))
  await bandUi.unmount()
  for (const dialog of DIALOGS) {
    const box = await $.ui.mount(dialog)
    expect(await linesOf(box)).toEqual(['Plan list', ...rows.map(row => boxLine(row.replace('●', '✻')))])
    await box.unmount()
  }
})

test('Q10 R5: a row on hold is dim, also its added agent lines; it keeps the list open and shows no tasks of its plan', async ($, on) => {
  engine(on, {
    [`${BAND}/list.md`]: '# L\n- [x] Did\n- [-] Later :: a-one, a-two (jev-1.16, Pi)\n    plan: /plans/q6.md\n',
    '/plans/q6.md': Q6_TASKS,
  })
  await started($)
  const ui = await $.ui.mount(band(15, 80))
  expect(await frameOf(ui, 80)).toEqual([
    titleOf('L', 80), columnsAt('– Later', 80, ['on-hold    ', 'a-one', 'jev-1.16'], '›'), columnsAt('', 80, ['           ', 'a-two', 'jev-1.16'], '›'), bottomOf(80),
  ])
  for (const props of await propsOf(ui, ['–', 'Later', 'a-one', 'a-two'])) {
    expect([props?.dimColor === true, props?.color, props?.bold === true, props?.strikethrough === true]).toEqual([true, undefined, false, false])
  }
  await ui.unmount()
  expect(planTasks('## Tasks\n- [x] T1\n- [-] T2\n- [ ] T3\n')).toEqual({ tasks: 3, open: 2 })
})

test('Order: a changed mark moves no row: the mark and the status change in their place at the next read', async ($, on) => {
  const text = '# L\n- [~] One\n  - [ ] One a\n- [ ] Two\n'
  const { seen, clock } = engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  const before = ['● One', '  □ One a', '□ Two'].map(row => task56(row))
  expect(await rowsIn(ui, 56)).toEqual(before)
  seen.files[`${BAND}/list.md`] = text.replace('[~] One', '[-] One').replace('[ ] Two', '[!] Two')
  await clock.advance(999)
  expect(await rowsIn(ui, 56)).toEqual(before)
  await clock.advance(1)
  expect(await rowsIn(ui, 56)).toEqual(['– One', '  □ One a', '▲ Two'].map(row => task56(row)))
  await ui.unmount()
})

test('Q10 R7: the box above a dialog has the rows of the first level in the sequence of the file', async ($, on) => {
  const text = ['# L', '- [x] T1 :: a (gpt)', '- [-] T2 :: a (gpt)', '  - [~] Review :: b (opus)', ...['T3', 'T4'].map(name => `- [ ] ${name} :: a (gpt)`)].join('\n')
  engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['L', ...['– T2', '□ T3', '□ T4'].map(row => `${boxLine(row).padEnd(37)}  a  gpt`)])
    await ui.unmount()
  }
})

test('Q10 R8: the status texts are in-progress, to-do, done and on-hold, in the plan table', async ($, on) => {
  const { ui } = await planPane($, on, '## Tasks\n- [~] A\n- [ ] B\n- [x] C\n- [-] D\n', 52)
  const lines = [['● A', 'in-progress'], ['□ B', 'to-do'], ['✓ C', 'done'], ['– D', 'on-hold']].map(([task, status]) => (task as string).padEnd(41) + (status as string).padEnd(11))
  expect((await tableOf(ui, 52)).text.slice(1)).toEqual(lines)
  await ui.unmount()
})

// The plan Q3: the requests of the band.

test('Row content: the text of a line "now:" does not show at any width, and the harness does not show', async ($, on) => {
  engine(on, { [`${BAND}/l.md`]: '# L\n- [!] Q3 Band :: a-one (jev-1.16, Harness)\n    now: Waits\n  - [~] Task\n    now: Waits\n- [ ] Q4 Next\n    now: Waits\n' })
  await started($)
  for (const columns of [30, 60, 90, 200]) {
    const ui = await $.ui.mount(band(15, columns))
    const rows = await rowsIn(ui, columns)
    expect(rows.length).toBe(3)
    expect(rows.join('\n')).not.toMatch(/Waits|now|Harness/)
    await ui.unmount()
  }
})

test('Own rows: four requests with the same mark and the same "now:" text give four rows, each with its own press', async ($, on) => {
  const names = ['One', 'Two', 'Three', 'Four']
  const files = Object.fromEntries(names.map(name => [`/plans/${name}.md`, '# Plan\n']))
  engine(on, { [`${BAND}/l.md`]: `# L\n${names.map(name => `- [ ] ${name}\n    now: Waits\n    plan: /plans/${name}.md\n`).join('')}`, ...files })
  await started($)
  const ui = await $.ui.mount(band(15, 90))
  expect(await rowsIn(ui, 90)).toEqual(names.map(name => taskOf(`□ ${name}`, 90, '›')))
  expect((await ui.findAll({ type: 'Button' })).map(one => one.key)).toEqual(['completed', ...names.map(name => `plan /plans/${name}.md`)])
  await ui.unmount()
})

test('Q3 R3: a list that names a plan does not show while a row of a different list names that plan', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: '# Requests\n- [~] Q3 Band\n    plan: /plans/q3.md\n', [`${BAND}/b.md`]: '# Q3\nplan: /plans/q3.md\n',
    '/plans/q3.md': '## Tasks\n- [~] T2 Claude Code :: q3-claude\n- [ ] T4 Texts\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  const row = (text: string, agent: string) => agentOf(text, agent, 9, 56, '›')
  expect(await frameOf(ui, 56)).toEqual([titleOf('Requests', 56), row('● Q3 Band', ''), row('  ● T2 Claude Code', 'q3-claude'), row('  □ T4 Texts', ''), bottomOf(56)])
  await ui.unmount()
})

test('Status: the band runs no process, and no row has the state of an agent', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/l.md`]: '# L\n- [~] One :: a-one\n- [~] Two :: a-two\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  await clock.advance(11000)
  expect(seen.runs).toEqual([])
  expect(await rowsIn(ui, 56)).toEqual([agentOf('● One', 'a-one', 5, 56), agentOf('● Two', 'a-two', 5, 56)])
  await ui.unmount()
})

// The requirements of the band as a table: one line for each row at each size.

// The widths of the terminal in the tests of each size.
const SIZES = Array.from({ length: 171 }, (_, at) => at + 30)

for (const { columns, isCompletedShown, lines } of BAND_EXAMPLE.frames) {
  test(`Scene 1: the whole frame of the example list at ${columns} columns${isCompletedShown ? ', with the finished rows' : ''}`, async ($, on) => {
    const plans = Object.fromEntries(Object.entries(BAND_EXAMPLE.plans).map(([name, text]) => [`/plans/${name}`, text]))
    const { clock } = engine(on, { [`${BAND}/0-requests.md`]: BAND_EXAMPLE.list, ...plans })
    await started($)
    const ui = await $.ui.mount(band(20, columns))
    if (isCompletedShown) await toggle(ui, clock)
    expect(await frameOf(ui, columns)).toEqual(lines)
    await ui.unmount()
  })
}

for (const [from, to] of [[30, 86], [87, 143], [144, 200]] as const) {
  test(`One line: from ${from} to ${to} columns, with names of 5 to 80 characters, each row has one line, and each line has the width of the band`, async ($, on) => {
    const marks = ['~', '!', ' ', '-']
    const rows = Array.from({ length: 16 }, (_, at) => `${'  '.repeat(at % 3)}- [${marks[at % 4]}] ${'n'.repeat(5 * at + 5)} :: importer-reviewer (claude-opus-5-6)`)
    engine(on, { [`${BAND}/l.md`]: ['# Names', ...rows].join('\n') })
    await started($)
    for (const columns of SIZES.filter(one => from <= one && one <= to)) {
      const ui = await $.ui.mount(band(15, columns))
      const lines = await frameOf(ui, columns)
      expect([columns, lines.length, lines.filter(line => cells(line) !== columns)]).toEqual([columns, 18, []])
      await ui.unmount()
    }
  })
}

test('Narrow sequence: the model goes first, then the status, then the agent, and none comes back at a smaller width', async ($, on) => {
  engine(on, { [`${BAND}/l.md`]: '# L\n- [~] Import limits :: importer-reviewer (gpt-6.2-sol)\n- [ ] Next :: page-owner (sonnet-5-6)\n' })
  await started($)
  const shown: string[] = []
  for (const columns of [...SIZES].reverse()) {
    const ui = await $.ui.mount(band(15, columns))
    const line = (await rowsIn(ui, columns))[0] as string
    const now = ['importer-reviewer', 'in-progress', 'gpt-6.2-sol'].filter(text => line.includes(text)).join(' ')
    if (now !== shown.at(-1)?.slice(4)) shown.push(`${String(columns).padStart(3)} ${now}`)
    await ui.unmount()
  }
  // The name has 24 cells at the last width of each column: 30 cells of name, arrow and borders, and the columns with 2 cells before each.
  expect(shown).toEqual(['200 importer-reviewer in-progress gpt-6.2-sol', ' 74 importer-reviewer in-progress', ' 61 importer-reviewer', ' 48 '])
})

// One test for each length, because the test kit stops a test after 5 seconds.
for (const length of [3, 9, 10, 15, 16, 17, 27, 40]) {
  test(`Top line: from 30 to 200 columns, with a list name of ${length} characters, the line has the control or its arrow, and the full width`, async ($, on) => {
    engine(on, { [`${BAND}/l.md`]: `# ${'N'.repeat(length)}\n- [ ] a\n` })
    await started($)
    for (const columns of SIZES) {
      const ui = await $.ui.mount(band(15, columns))
      const line = (await frameOf(ui, columns))[0] as string
      const end = columns < 34 ? ' ▸ ─╮' : ' ▸ Show completed ─╮'
      expect([columns, cells(line), line.startsWith('╭─ N'), line.endsWith(end)]).toEqual([columns, columns, true, true])
      await ui.unmount()
    }
  })
}

test('Marks: each state has a different mark of one cell with no emoji form, and the columns after it start at the same place', async ($, on) => {
  const glyphs = Object.values(MARKS).map(mark => mark.glyph)
  expect([...glyphs].sort()).toEqual(['–', '□', '▲', '●', '✓'].sort())
  for (const glyph of glyphs) expect([glyph, cellsOf(glyph), /\p{Emoji}/u.test(glyph)]).toEqual([glyph, 1, false])
  const rows = ['~', '!', ' ', '-', 'x'].map(mark => `- [${mark}] Row :: owner (gpt-6)`)
  engine(on, { [`${BAND}/l.md`]: ['# L', ...rows, '  - [ ] Open'].join('\n') })
  await started($)
  const ui = await $.ui.mount(band(15, 90))
  const places = (await rowsIn(ui, 90)).slice(0, 5).map(line => [line.indexOf('Row'), line.indexOf('owner'), line.indexOf('gpt-6')])
  expect(places).toEqual(Array(5).fill(places[0]))
  await ui.unmount()
})

test('Highlight: the mark, the name and the status of each row that needs the person are yellow and bold at each width, also as a task, and no other row has it', async ($, on) => {
  engine(on, {
    [`${BAND}/l.md`]: '# L\n- [~] Doing :: a-one\n    plan: /plans/p.md\n- [!] Request :: a-two\n- [ ] Open\n- [-] Hold\n- [x] Past\n  - [ ] Check\n',
    '/plans/p.md': '## Tasks\n- [!] Task\n- [~] Other\n',
  })
  await started($)
  // The texts of the rows, then the moving icons: each of them has its style in its own tree.
  const yellow = async (ui: { findAll: Band['findAll'] }) => {
    const styled = (await ui.findAll({ type: 'Text' })).filter(one => one.props.color === 'warning' || (one.props.bold === true && one.text !== 'L')).map(one => [one.text.trim(), one.props.color, one.props.bold])
    const icons = (await ui.findAll({ type: 'Client' })).filter(one => iconOf(one.props).trim() === '▲')
    return [...styled, ...icons.map(one => (one.props.props as { still: { text: string; style: Record<string, unknown> } }).still).map(({ text, style }) => [text, style.color, style.bold])]
  }
  const of = (...texts: string[]) => texts.map(text => [text, 'warning', true])
  for (const [columns, texts] of [[200, ['Task', 'needs-you', 'Request', 'needs-you', '▲', '▲']], [60, ['Task', 'needs-you', 'Request', 'needs-you', '▲', '▲']], [30, ['Task', 'Request', '▲', '▲']]] as const) {
    const ui = await $.ui.mount(band(15, columns))
    expect([columns, await yellow(ui)]).toEqual([columns, of(...texts)])
    await ui.unmount()
  }
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await yellow(ui as never)).toEqual(of('▲', 'Request', 'needs-you'))
    await ui.unmount()
  }
})

test('Hidden rows: the line for the hidden rows of the box above a dialog counts the rows among them that need the person', async ($, on) => {
  engine(on, { [`${BAND}/l.md`]: thirty({ 3: '!', 9: '!', 30: '!' }) })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect((await linesOf(ui)).at(-1)).toBe('↓ 26 more, 2 needs-you')
    await ui.unmount()
  }
})

const FINISHED = '# L\n- [x] One\n- [ ] Two\n'

test('Show completed: a press shows the done rows of each list, and a second press hides them; the done rows have their style', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: FINISHED, [`${BAND}/b.md`]: '# M\n- [ ] Three\n- [x] Four\n', [`${BAND}/c.md`]: '# Done\n- [x] Five\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  const frame = (first: string[], second: string[], control: string) => [
    titleOf('L', 60, true, control), ...first.map(row => taskOf(row, 60)), titleOf('M', 60, false), ...second.map(row => taskOf(row, 60)), bottomOf(60),
  ]
  const closed = frame(['□ Two'], ['□ Three'], '▸ Show completed')
  // A list in which each row is done does not show.
  const open = frame(['✓ One', '□ Two'], ['□ Three', '✓ Four'], '▾ Hide completed')
  expect(await frameOf(ui, 60)).toEqual(closed)
  await toggle(ui, clock)
  expect(await frameOf(ui, 60)).toEqual(open)
  const [mark, name, status] = await propsOf(ui, ['✓', 'One', 'done'])
  for (const props of [mark, status]) expect([props?.color, props?.strikethrough === true]).toEqual(['success', false])
  expect(name).toMatchObject({ dimColor: true, strikethrough: true })
  // The strikethrough is only on the text: the blank cells after it have a color.
  const line = lay(paintOf(((await ui.drawn()) as Node).children?.[1]), 60)
  expect(line.slice(4, 12)).toBe('SSSccccc')
  // A read keeps the choice.
  await clock.advance(1000)
  expect(await frameOf(ui, 60)).toEqual(open)
  await toggle(ui, clock)
  expect(await frameOf(ui, 60)).toEqual(closed)
  expect(seen.changes).toEqual([])
  await ui.unmount()
})

test('Show completed: a new session starts with the last choice, also in a different project, and the key of the store names neither', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: FINISHED })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await toggle(ui, clock)
  const kept = Object.entries(seen.store).filter(([, held]) => held.value === true).map(([key]) => key)
  expect(kept).toEqual(['show completed'])
  // A session in which the value of the store is the one of the other session: the choice comes from the store and not from this session.
  await $.session.start({ ...START, cwd: '/home/u/other' })
  expect((await rowsIn(ui, 60)).length).toBe(2)
  seen.store['show completed'] = { value: false, version: 9 }
  await $.session.start({ ...START, cwd: '/home/u/other' })
  await ui.unmount()
  const next = await $.ui.mount(band(15, 60))
  expect((await rowsIn(next, 60)).length).toBe(1)
  await next.unmount()
})

test('Show completed: with a store that cannot be read, the band shows with the finished rows hidden, and a press works', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: FINISHED })
  seen.storeDeny = 'the disk is full'
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await rowsIn(ui, 60)).toEqual([taskOf('□ Two', 60)])
  await toggle(ui, clock)
  expect(await rowsIn(ui, 60)).toEqual([taskOf('✓ One', 60), taskOf('□ Two', 60)])
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toContain('the disk is full')
  expect(seen.store['show completed']).toBe(undefined)
  await ui.unmount()
})

test('Arrow: a row has the arrow while the file of its plan is there, in each state; a read shows a file that comes or goes', async ($, on) => {
  const row = (mark: string, name: string) => `- [${mark}] ${name}\n    plan: /plans/${name}.md\n`
  const { seen, clock } = engine(on, {
    [`${BAND}/l.md`]: `# L\n${row('~', 'a')}${row('!', 'b')}${row(' ', 'c')}${row('-', 'd')}${row('x', 'e')}${row('~', 'gone')}- [ ] plain\n`,
    ...Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map(name => [`/plans/${name}.md`, '# Plan\n'])),
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await toggle(ui, clock)
  const rows = (gone: string, first = '›') => [
    taskOf('● a', 60, first), taskOf('▲ b', 60, '›'), taskOf('□ c', 60, '›'), taskOf('– d', 60, '›'), taskOf('✓ e', 60, '›'), taskOf('● gone', 60, gone), taskOf('□ plain', 60),
  ]
  expect(await rowsIn(ui, 60)).toEqual(rows(' '))
  seen.files['/plans/gone.md'] = '# Plan\n'
  delete seen.files['/plans/a.md']
  await clock.advance(1000)
  expect(await rowsIn(ui, 60)).toEqual(rows('›', ' '))
  await ui.unmount()
})

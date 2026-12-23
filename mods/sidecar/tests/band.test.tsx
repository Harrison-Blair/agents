import { expect, mock, test } from 'claude-code/testing'
import type { Engine, Mounted } from 'claude-code/testing'
import type { On } from 'claude-code'
import { DIR, BAND, normal, pane, scroll, show, standIn, topOf } from './helpers'
import { columnsOf, cellsOf, cutTo, MARKS, moreTexts, parse, partOf, planOf, planRows, planTasks, readLists, rowsInBand, sectionOf } from '../hooks/list.ts'
import type { List } from '../hooks/list.ts'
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

// The parts of the frame: the top line with the names and the control, a line between the side borders, and the
// bottom line. The line of the top line takes the columns that the names and the control leave.
const SHOW = '▸ Show completed'
const HIDE = '▾ Hide completed'
const frameTop = (names: string, control: string, columns: number) =>
  `╭─ ${names} ${'─'.repeat(columns - 8 - cells(names) - cells(control))} ${control} ─╮`
const sideOf = (text: string, columns: number) => `│ ${text}${' '.repeat(columns - 4 - cells(text))} │`
// The line of a list with no agents, which also has the column Status.
const STATUS: Record<string, string> = { '□': 'to-do', '●': 'in-progress', '✔': 'done', '–': 'on-hold' }
const taskOf = (text: string, columns: number) => {
  const status = STATUS[text.trim()[0] as string]
  return sideOf(`${text}${' '.repeat(columns - 15 - cells(text))}${status}`, columns)
}
const bottomOf = (columns: number) => `╰${'─'.repeat(columns - 2)}╯`

// The sketches of "Result" in the plan, in the columns of the band: task, agent, and model, and the status in the wide one.
const RESULT_TWO_LISTS = [
  '╭─ Tasks 1/3 ── Review notes 0/2 ──── ▸ Show completed ─╮',
  '│ ● Draw the task list            builder-1  sonnet-5-5 │',
  '│   ● Indented rows               builder-1  sonnet-5-5 │',
  '│ □ Review the mod                                      │',
  '╰───────────────────────────────────────────────────────╯',
]
const RESULT_THREE_LISTS = [
  '╭─ Review notes for PR 1234 0/1 ── Questions to the builder 1/3 ── +1 ───── ▸ Show completed ─╮',
  '│ □ Check the names                                      to-do        review-1  gpt-6.2-astra │',
  '╰─────────────────────────────────────────────────────────────────────────────────────────────╯',
]

// 30 rows "Task 1" to "Task 30". `marks` gives the box of each row by its number; the others are open.
function thirty(marks: Record<number, string>, notes: Record<number, string> = {}) {
  const lines = ['# Tasks']
  for (let n = 1; n <= 30; n++) lines.push(`- [${marks[n] ?? ' '}] Task ${n}${notes[n] ? ` :: ${notes[n]}` : ''}`)
  return lines.join('\n')
}

// The part of a list that Pi and the box above a dialog show in a body of `lines` lines, with the lines ↑ and ↓. The band of
// Claude Code draws all rows.
function partIn(text: string, lines: number, isExpanded = true) {
  return partOfList(parse('/l.md', 'l.md', text) as List, lines, isExpanded)
}
// The same part of the list as a harness reads it: the rows are in the order of their states.
async function partRead(text: string, lines: number, isExpanded = true) {
  const [list] = await readLists('', '/', async () => [{ name: 'l.md', isFile: true }], async () => text)
  return partOfList(list as List, lines, isExpanded)
}
function partOfList(list: List, lines: number, isExpanded: boolean) {
  const rows = rowsInBand(list, isExpanded)
  const part = partOf(rows.map(row => row.mark), lines)
  const { up, down } = moreTexts(part)
  const shown = rows.slice(part.start, part.end).map(row => `${'  '.repeat(row.level)}${MARKS[row.mark].glyph} ${row.text}`)
  return [up, ...shown, down].filter(line => line !== '')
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
function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  if (!node || typeof node !== 'object') return ''
  const { type, props = {}, children = [] } = node as Node
  // A Button with no children draws its label.
  if (type === 'Button' && children.length === 0) return String(props.label ?? '')
  return children.map(textOf).join('')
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
const BOX_PROPS = new Set(['key', 'flexDirection', 'width', 'height', 'flexGrow', 'flexShrink', 'overflow', 'paddingLeft'])
// The values that the layout models. Another value throws. flexGrow 1: each growing Box gets an equal part.
// flexShrink 0: no Box shrinks. overflow "hidden": the text is cut. A width, a height, and a paddingLeft are whole columns or lines.
const BOX_VALUES: Record<string, (value: unknown) => boolean> = {
  key: () => true,
  flexDirection: value => value === 'row' || value === 'column',
  flexGrow: value => value === 1,
  flexShrink: value => value === 0,
  overflow: value => value === 'hidden',
  width: value => Number.isInteger(value) && (value as number) >= 0,
  height: value => Number.isInteger(value) && (value as number) >= 0,
  paddingLeft: value => Number.isInteger(value) && (value as number) >= 0,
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
  const kids = children.filter(child => child !== null && child !== undefined && child !== false)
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
  if (type === 'Box') return { ...(node as Node), children: children.map(child => paintOf(child, style)) }
  const own: Style = { color: props.color ?? style.color, strikethrough: props.strikethrough ?? style.strikethrough }
  return { type: 'Text', props: { wrap: props.wrap }, children: [children.map(child => textOf(paintOf(child, own))).join('')] }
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

// The names of the top line, and the name in view (bold).
async function namesOf(ui: Band) {
  return (await ui.findAll({ type: 'Button' })).filter(one => one.props.key !== 'completed').map(one => one.text)
}
async function inViewOf(ui: Band) {
  return (await ui.findAll({ type: 'Text' })).filter(one => one.props.bold === true && /\d+\/\d+$/.test(one.text)).map(one => one.text)
}

async function started($: Engine) {
  await $.session.start(START)
}

test('Both views show status, agent and model columns sized to the rows in that view', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  const lines = () => frameOf(ui, 86)
  const unfinished = [
    frameTop('Tasks 1/3', SHOW, 86),
    sideOf('● Draw the task list'.padEnd(46) + '  in-progress  builder-1  sonnet-5-5', 86),
    sideOf('  ● Indented rows'.padEnd(46) + '  in-progress  builder-1  sonnet-5-5', 86),
    sideOf('□ Review the mod'.padEnd(46) + '  to-do', 86),
    bottomOf(86),
  ]
  expect(await lines()).toEqual(unfinished)
  await ui.press({ key: 'completed' })
  expect(await lines()).toEqual([
    frameTop('Tasks 1/3', HIDE, 86),
    sideOf('● Draw the task list'.padEnd(45) + '  in-progress  builder-1   sonnet-5-5', 86),
    sideOf('  ● Indented rows'.padEnd(45) + '  in-progress  builder-1   sonnet-5-5', 86),
    sideOf('  ✔ Frame with names'.padEnd(45) + '  done         builder-1   sonnet-5-5', 86),
    sideOf('□ Review the mod'.padEnd(45) + '  to-do', 86),
    sideOf('✔ Read the band API'.padEnd(45) + '  done         explorer-1  haiku-5-5', 86),
    sideOf('  ✔ Find the row limits'.padEnd(45) + '  done         explorer-1  haiku-5-5', 86),
    bottomOf(86),
  ])
  // The marks have the colors of the theme. The text of a done task is struck through, the text of a task in progress is
  // bold, and the text of a task to do is dim. No text has the color of a state.
  const texts = await ui.findAll({ type: 'Text' })
  expect(texts.filter(one => one.text === '✔').map(one => one.props.color)).toEqual(['success', 'success', 'success'])
  expect(texts.filter(one => one.text === '●').map(one => one.props.color)).toEqual(['warning', 'warning'])
  expect(texts.find(one => one.text === '□')?.props.color).toBe(undefined)
  expect(texts.find(one => one.text === 'Read the band API')?.props).toMatchObject({ strikethrough: true, bold: false, dimColor: false })
  expect(texts.find(one => one.text === 'Draw the task list')?.props).toMatchObject({ strikethrough: false, bold: true, dimColor: false })
  expect(texts.find(one => one.text === 'Review the mod')?.props).toMatchObject({ strikethrough: false, bold: false, dimColor: true })
  for (const name of ['Read the band API', 'Draw the task list', 'Review the mod']) expect(texts.find(one => one.text === name)?.props.color).toBe(undefined)
  await ui.press({ key: 'completed' })
  expect(await lines()).toEqual(unfinished)
  await ui.unmount()
})

test('A hidden model leaves the full label width for unfinished agents on a narrow terminal', async ($, on) => {
  const file = '# Tasks\n- [x] Read :: explorer (haiku-5-5)\n- [~] Write :: agents-coordinator\n'
  engine(on, { [`${BAND}/tasks.md`]: file })
  await started($)
  const ui = await $.ui.mount(band(3, 30))
  expect((await frameOf(ui, 30))[1]).toBe(sideOf('● Write'.padEnd(13) + 'agents-coord…', 30))
  await ui.unmount()
})

test('C1: two lists draw the first sketch of "Result": the name in view is bold, the other name is dim', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 57))
  expect(await frameOf(ui, 57)).toEqual(RESULT_TWO_LISTS)
  expect(await inViewOf(ui)).toEqual(['Tasks 1/3'])
  expect((await ui.findAll({ type: 'Button' })).map(one => one.props.dimColor)).toEqual([false, true, true])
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

test('C11: a second list comes: its name comes in the top line, and the view stays', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/b.md`]: '# Second\n- [ ] b\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await inViewOf(ui)).toEqual(['Second 0/1'])
  seen.files[`${BAND}/a.md`] = '# First\n- [ ] a\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['First 0/1', 'Second 0/1'])
  expect(await inViewOf(ui)).toEqual(['Second 0/1'])
  await ui.press({ key: `${BAND}/a.md` })
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['First 0/1'])
  await ui.unmount()
})

test('C12: the first list that comes is in view', async ($, on) => {
  const { seen, clock } = engine(on, {})
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await frameOf(ui, 60)).toEqual([])
  seen.files[`${BAND}/b.md`] = '# Second\n- [ ] b\n'
  seen.files[`${BAND}/a.md`] = '# First\n- [ ] a\n'
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['First 0/1'])
  expect((await frameOf(ui, 60))[1]).toBe(taskOf('□ a', 60))
  await ui.unmount()
})

test('C13: the list in view goes away: the next list comes in view, else the list before it; with no list, the frame goes', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n', [`${BAND}/c.md`]: '# C\n- [ ] c\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: `${BAND}/b.md` })
  expect(await inViewOf(ui)).toEqual(['B 0/1'])
  // The agent writes the file with no content.
  seen.files[`${BAND}/b.md`] = ''
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['C 0/1'])
  delete seen.files[`${BAND}/c.md`]
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['A 0/1'])
  seen.files[`${BAND}/a.md`] = ''
  await clock.advance(1000)
  expect(await frameOf(ui, 60)).toEqual([])
  await ui.unmount()
})

test('R22: all files change in one read: while the view names a list that is not drawn yet, the frame stays', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  // The write of the view waits until the test lets it go. Then the view names b.md and the lists that show have only a.md.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.set', async ($, e, next) => {
    const done = await next(e)
    if (holding) {
      reached()
      await new Promise<void>(resolve => (release = resolve))
    }
    return done
  })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  delete seen.files[`${BAND}/a.md`]
  seen.files[`${BAND}/b.md`] = '# B\n- [ ] b\n'
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const tick = clock.advance(1000)
  await there
  holding = false
  expect(await frameOf(ui, 40)).toEqual([frameTop('A 0/1', SHOW, 40), `│ □ a${' '.repeat(33)} │`, `╰${'─'.repeat(38)}╯`])
  release()
  await tick
  expect(await frameOf(ui, 40)).toEqual([frameTop('B 0/1', SHOW, 40), `│ □ b${' '.repeat(33)} │`, `╰${'─'.repeat(38)}╯`])
  await ui.unmount()
})

test('C13: the last list in view goes away: the list before it comes in view', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n', [`${BAND}/c.md`]: '# C\n- [ ] c\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: `${BAND}/c.md` })
  seen.files[`${BAND}/c.md`] = ''
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['B 0/1'])
  await ui.unmount()
})

test('C14: a write through a temporary file and a rename keeps the view; the band ignores a.md~', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n- [ ] z\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: `${BAND}/b.md` })
  // The tool writes b.md~, then renames it over b.md.
  seen.files[`${BAND}/b.md~`] = '# B\n- [x] b\n- [ ] z\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['A 0/1', 'B 0/2'])
  seen.files[`${BAND}/b.md`] = '# B\n- [x] b\n- [ ] z\n'
  delete seen.files[`${BAND}/b.md~`]
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['B 1/2'])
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
  expect(await namesOf(ui)).toEqual(['B 0/1'])
  seen.failing.clear()
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['A 0/1', 'B 0/1'])
  await ui.unmount()
})

test('C18: after /clear or /resume, the band shows the lists of that session, first list in view', async ($, on) => {
  // The new folder sorts before the old folder.
  const second = '/tmp/claude-1000/s/000000000000/scratchpad'
  const { seen } = engine(on, {
    [`${BAND}/a.md`]: '# Old A\n- [ ] a\n', [`${BAND}/b.md`]: '# Old B\n- [ ] b\n',
    [`${second}/band/x.md`]: '# New X\n- [ ] x\n', [`${second}/band/y.md`]: '# New Y\n- [ ] y\n',
  })
  seen.folders.add(`${second}/band`)
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: `${BAND}/b.md` })
  expect(await inViewOf(ui)).toEqual(['Old B 0/1'])
  seen.scratchpad = second
  await $.session.load({ id: 'second-session' })
  expect(await namesOf(ui)).toEqual(['New X 0/1', 'New Y 0/1'])
  expect(await inViewOf(ui)).toEqual(['New X 0/1'])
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
  expect(await namesOf(ui)).toEqual(['New 0/1'])
  await ui.unmount()
})

test('R24: during the first read after /clear, the frame shows no list of the session before', async ($, on) => {
  const old = '/tmp/claude-1000/s/999999999999/scratchpad'
  const { seen } = engine(on, { [`${old}/band/a.md`]: '# Old\n- [ ] a\n', [`${BAND}/x.md`]: '# New\n- [ ] x\n' })
  seen.folders.add(`${old}/band`)
  seen.scratchpad = old
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['Old 0/1'])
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
  expect(await namesOf(ui)).toEqual(['New 0/1'])
  await ui.unmount()
})

test('C62: a switch that Claude Code refuses changes nothing: the second list stays in view with its rows', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  await ui.press({ key: `${BAND}/b.md` })
  // The stand-in refuses the load, and the band folder of the session stays.
  expect(await $.session.load({ messages: [] })).toEqual({ skip: 'the test binds no conversation' })
  expect(await inViewOf(ui)).toEqual(['B 0/1'])
  expect((await frameOf(ui, 40)).slice(1, -1)).toEqual([`│ □ b${' '.repeat(33)} │`])
  await ui.unmount()
})

test('C10: a list shows, then the band folder goes away: the frame goes', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['A 0/1'])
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
  expect(await inViewOf(ui)).toEqual(['A 0/2'])
  await clock.advance(1)
  expect(await inViewOf(ui)).toEqual(['A 1/2'])
  await ui.unmount()
})

test('R3: a read that finds no change asks for no new draw and writes no view; a read that finds a change asks for one draw', async ($, on) => {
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
  await ui.press({ key: `${BAND}/a.md` })
  expect(writes).toBe(1)
  await ui.unmount()
})

test('C65: a read of the old folder that waits for the read of the view during /clear draws no list of the old session', async ($, on) => {
  const second = '/tmp/claude-1000/s/444444444444/scratchpad'
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# Old\n- [ ] a\n', [`${second}/band/x.md`]: '# New\n- [ ] x\n' })
  seen.folders.add(`${second}/band`)
  // The next read of the view waits until the test lets it go.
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
  seen.files[`${BAND}/a.md`] = '# Old\n- [x] a\n'
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const tick = clock.advance(1000)
  await there
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  expect(await namesOf(ui)).toEqual(['New 0/1'])
  release()
  await tick
  await clock.settle()
  expect(await namesOf(ui)).toEqual(['New 0/1'])
  await ui.unmount()
})

test('C65: a read of the old folder that waits in the write of the view during /clear draws no list of the old session', async ($, on) => {
  const second = '/tmp/claude-1000/s/555555555555/scratchpad'
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# Old A\n- [ ] a\n', [`${BAND}/b.md`]: '# Old B\n- [ ] b\n', [`${second}/band/x.md`]: '# New\n- [ ] x\n',
  })
  seen.folders.add(`${second}/band`)
  // The next write of the view waits until the test lets it go.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.set', async ($, e, next) => {
    if (holding) {
      holding = false
      reached()
      await new Promise<void>(resolve => (release = resolve))
    }
    return next(e)
  })
  await started($)
  const ui = await $.ui.mount(band(15, 50))
  await ui.press({ key: `${BAND}/b.md` })
  // The list in view goes away: the old read writes a new view.
  seen.files[`${BAND}/b.md`] = ''
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const tick = clock.advance(1000)
  await there
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  expect(await namesOf(ui)).toEqual(['New 0/1'])
  release()
  await tick
  await clock.settle()
  expect(await namesOf(ui)).toEqual(['New 0/1'])
  await ui.unmount()
})

// G1: the draw of the band reads the list in view first, then looks at the lists. A read of the band folder can
// change the lists during that wait: the list file is written with no content at the end of the work.
test('G1: lists that go empty while the band reads the list in view end the draw with no frame and no error', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/a.md`]: '# Tasks\n- [ ] a\n' })
  // The next read of the view waits until the test lets it go.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.get', async ($, e, next) => {
    if (holding && e.key === 'view') {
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

test('C66: a late write of the view from a read of the old session keeps the list that the user selected after /resume', async ($, on) => {
  const second = '/tmp/claude-1000/s/666666666666/scratchpad'
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# Old A\n- [ ] a\n', [`${BAND}/b.md`]: '# Old B\n- [ ] b\n',
    [`${second}/band/x.md`]: '# New\n- [ ] x\n', [`${second}/band/y.md`]: '# Selected\n- [ ] y\n',
  })
  seen.folders.add(`${second}/band`)
  // The next read of the view gets its value at once, and its reply waits until the test lets it go.
  let release = () => {}
  let reached = () => {}
  let holding = false
  on('state.get', async ($, e, next) => {
    const value = await next(e)
    if (holding) {
      holding = false
      reached()
      await new Promise<void>(resolve => (release = resolve))
    }
    return value
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: `${BAND}/b.md` })
  // The list in view goes away: the old read has a new view to write.
  seen.files[`${BAND}/b.md`] = ''
  holding = true
  const there = new Promise<void>(resolve => (reached = resolve))
  const tick = clock.advance(1000)
  await there
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  await ui.press({ key: `${second}/band/y.md` })
  expect(await inViewOf(ui)).toEqual(['Selected 0/1'])
  release()
  await tick
  await clock.settle()
  expect(await inViewOf(ui)).toEqual(['Selected 0/1'])
  await ui.unmount()
})

test('C20: after a reload of the mod (session.start again) the timer reads, and the view stays', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n- [ ] z\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: `${BAND}/b.md` })
  await started($)
  expect(await inViewOf(ui)).toEqual(['B 0/2'])
  seen.files[`${BAND}/b.md`] = '# B\n- [x] b\n- [ ] z\n'
  await clock.advance(1000)
  expect(await inViewOf(ui)).toEqual(['B 1/2'])
  await ui.unmount()
})

test('C24: while a survey is in the band, the band draws nothing', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS })
  await started($)
  const ui = await $.ui.mount(band(15, 86, true))
  expect(await frameOf(ui, 86)).toEqual([])
  await ui.unmount()
})

test('C27: with Sidecar, the frame has the width of the band, and all lines of the list also when the band permits fewer', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  for (const [rows, columns] of [[17, 83], [12, 95], [4, 95]] as const) {
    const ui = await $.ui.mount(band(rows, columns))
    const lines = await frameOf(ui, columns)
    expect(lines.length).toBe(5)
    expect(lines.every(line => cells(line) === columns)).toBe(true)
    expect(lines.at(-1)).toBe(`╰${'─'.repeat(columns - 2)}╯`)
    await ui.unmount()
  }
})

test('C28, C53: 30 rows, rows 1 to 9 done, a band of 7 lines: the band draws each row that is not done, and after "Show completed" each row; no line ↑ or ↓', async ($, on) => {
  const marks: Record<number, string> = { 10: '~' }
  for (let n = 1; n <= 9; n++) marks[n] = 'x'
  engine(on, { [`${BAND}/tasks.md`]: thirty(marks, { 10: 'builder-1 (sonnet-5-5)' }) })
  await started($)
  const ui = await $.ui.mount(band(7, 56))
  const open = [
    sideOf('● Task 10'.padEnd(31) + 'builder-1  sonnet-5-5', 56),
    ...Array.from({ length: 20 }, (_, at) => sideOf(`□ Task ${at + 11}`, 56)),
  ]
  expect(await frameOf(ui, 56)).toEqual([frameTop('Tasks 9/30', SHOW, 56), ...open, bottomOf(56)])
  await ui.press({ key: 'completed' })
  const done = Array.from({ length: 9 }, (_, at) => sideOf(`✔ Task ${at + 1}`, 56))
  expect(await frameOf(ui, 56)).toEqual([frameTop('Tasks 9/30', HIDE, 56), ...open, ...done, bottomOf(56)])
  await ui.unmount()
})

// A body line of 56 columns.
const task56 = (text: string) => taskOf(text, 56)

test('C29: 30 rows, each row done but the last, 5 body lines: the open row; with "Show completed" ↑ 26 more and the rows 27 to 30', () => {
  const marks: Record<number, string> = {}
  for (let n = 1; n <= 29; n++) marks[n] = 'x'
  expect(partIn(thirty(marks), 5, false)).toEqual(['□ Task 30'])
  expect(partIn(thirty(marks), 5)).toEqual(['↑ 26 more', '✔ Task 27', '✔ Task 28', '✔ Task 29', '□ Task 30'])
})

test('C30: 30 rows, row 10 in focus, with "Show completed", 5, 3, 2, and 1 body lines', () => {
  const marks: Record<number, string> = { 10: '~' }
  for (let n = 1; n <= 9; n++) marks[n] = 'x'
  expect(partIn(thirty(marks), 5)).toEqual(['↑ 7 more', '✔ Task 8', '✔ Task 9', '● Task 10', '↓ 20 more'])
  expect(partIn(thirty(marks), 3)).toEqual(['↑ 9 more', '● Task 10', '↓ 20 more'])
  expect(partIn(thirty(marks), 2)).toEqual(['● Task 10', '↓ 20 more'])
  expect(partIn(thirty(marks), 1)).toEqual(['● Task 10'])
})

test('C51: 30 rows, row 1 in focus, 3 and 4 body lines', () => {
  expect(partIn(thirty({}), 3)).toEqual(['□ Task 1', '□ Task 2', '↓ 28 more'])
  expect(partIn(thirty({}), 4)).toEqual(['□ Task 1', '□ Task 2', '□ Task 3', '↓ 27 more'])
})

test('C52: 6 rows, 5 body lines, no row in progress; row 1, 2, 4, or 6 is the first row that is not done', () => {
  const six = (open: number) => [1, 2, 3, 4, 5, 6].map(n => `- [${n < open ? 'x' : ' '}] R${n}`).join('\n')
  expect(partIn(six(1), 5)).toEqual(['□ R1', '□ R2', '□ R3', '□ R4', '↓ 2 more'])
  expect(partIn(six(2), 5)).toEqual(['✔ R1', '□ R2', '□ R3', '□ R4', '↓ 2 more'])
  expect(partIn(six(4), 5)).toEqual(['↑ 1 more', '✔ R2', '✔ R3', '□ R4', '↓ 2 more'])
  expect(partIn(six(6), 5)).toEqual(['↑ 2 more', '✔ R3', '✔ R4', '✔ R5', '□ R6'])
})

test('C52: 6 rows in a body of 6 lines show with no line ↑ or ↓', async ($, on) => {
  engine(on, { [`${BAND}/six.md`]: [1, 2, 3, 4, 5, 6].map(n => `- [${n < 5 ? 'x' : ' '}] R${n}`).join('\n') })
  await started($)
  const ui = await $.ui.mount(band(8, 56))
  await expand(ui)
  expect((await frameOf(ui, 56)).slice(1, -1)).toEqual([5, 6, 1, 2, 3, 4].map(n => task56(`${n < 5 ? '✔' : '□'} R${n}`)))
  await ui.unmount()
})

test('C55: with "Show completed", rows in progress come in view before an open row above them in the file', async () => {
  // A: the list of "Result" in 5 body lines. D: in 2 body lines, without the done rows.
  expect(await partRead(TASKS, 5)).toEqual(['● Draw the task list', '  ● Indented rows', '  ✔ Frame with names', '□ Review the mod', '↓ 2 more'])
  expect(await partRead(TASKS, 2, false)).toEqual(['● Draw the task list', '↓ 2 more, 1 in-progress'])
  // B and C: T1 done, T2 open, T3 to T6 in progress.
  const six = '- [x] T1\n- [ ] T2\n- [~] T3\n- [~] T4\n- [~] T5\n- [~] T6'
  expect(await partRead(six, 5)).toEqual(['● T3', '● T4', '● T5', '● T6', '↓ 2 more'])
  expect(await partRead(six, 4)).toEqual(['● T3', '● T4', '● T5', '↓ 3 more, 1 in-progress'])
})

// The lines of the frame of one list file.
async function frameFor($: Engine, on: On, text: string, columns = 30, rows = 15) {
  engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(rows, columns))
  await ui.press({ key: 'completed' })
  const lines = await frameOf(ui, columns)
  await ui.unmount()
  return lines
}
const line30 = (text: string) => `│ ${text}${' '.repeat(26 - cells(text))} │`

test('A band of 20 columns has the arrow alone as its control, and the frame keeps its corners', async ($, on) => {
  const lines = await frameFor($, on, '# Tasks\n- [~] Task 1\n- [ ] Task 2\n', 20, 3)
  expect(lines).toEqual(['╭─ Tasks 0/2 ── ▾ ─╮', '│ ● Task 1         │', '│ □ Task 2         │', '╰──────────────────╯'])
})

// The part of a list with "Show completed" on: the control is pressed only when it shows "▸".
async function expand(ui: Band) {
  if ((await ui.find({ key: 'completed' }))?.text.startsWith('▸')) await ui.press({ key: 'completed' })
}

test('C30: the marks done and open in a body of 1 line show the open row', () => {
  expect(partIn('- [x] a\n- [ ] b\n', 1)).toEqual(['□ b'])
})

test('C30: 7 rows, rows 4 and 5 in progress, 5 body lines: the body starts 1 row above row 4, because that start shows both', async () => {
  // Only done rows can be above the first row that is not done: a done row shows while a row below it is not done.
  const text = ['- [x] T1', '  - [x] T2', '    - [x] T3', '      - [~] T4', '      - [~] T5', '- [ ] T6', '- [ ] T7'].join('\n')
  expect(await partRead(text, 5)).toEqual(['↑ 2 more', '    ✔ T3', '      ● T4', '      ● T5', '↓ 2 more'])
})

test('C30: in a band of 18 columns the name in view is cut more, and each line keeps its borders', async ($, on) => {
  expect(await frameFor($, on, '# Tasks\n- [ ] Task 1\n- [~] A long task name\n', 18, 5)).toEqual([
    '╭─ Ta… 0/2 ── ▾ ─╮',
    '│ ● A long task… │',
    '│ □ Task 1       │',
    `╰${'─'.repeat(16)}╯`,
  ])
})

test('C46: a file name with a carriage return before .md is a list', async ($, on) => {
  engine(on, { [`${BAND}/a\rb.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['a b 0/1'])
  await ui.unmount()
})

test('C37: a long text with no note ends with … at the right border', async ($, on) => {
  expect((await frameFor($, on, `- [ ] ${'a'.repeat(40)}\n`)).slice(1, -1)).toEqual([`│ □ ${'a'.repeat(23)}… │`])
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

test('C33: a row at level 3 directly below a row at level 1 draws at its indent; the count has only level 1', async ($, on) => {
  const lines = await frameFor($, on, '# L\n- [x] a\n    - [ ] deep\n')
  expect(lines[0]).toBe(frameTop('L 1/1', '▾', 30))
  expect(lines.slice(1, -1)).toEqual([line30('✔ a'), line30('    □ deep')])
})

test('C34: [ ], [x], [X], [~], [-] draw their marks; "* [ ] a", "-  [ ] a", "- [ ]a", "see - [ ] mid", "-  ] a", and "- [x a" are ignored', async ($, on) => {
  const text = '- [ ] open\n- [x] done\n- [X] big\n- [~] doing\n- [-] dash\n* [ ] star\n-  [ ] two\n- [ ]tight\nsee - [ ] mid\n-  ] nob\n- [x nob\n'
  expect((await frameFor($, on, text)).slice(1, -1)).toEqual([line30('● doing'), line30('□ open'), line30('✔ done'), line30('✔ big'), line30('– dash')])
})

test('C35: prose, an empty line, and a second heading are ignored', async ($, on) => {
  const lines = await frameFor($, on, '# First\nSome prose.\n\n# Second\n- [ ] a\n')
  expect(lines[0]).toBe(frameTop('First 0/1', '▾', 30))
  expect(lines.slice(1, -1)).toEqual([line30('□ a')])
})

test('C36: "- [ ] " with no text is ignored', async ($, on) => {
  expect((await frameFor($, on, '- [ ] \n- [ ] a\n')).slice(1, -1)).toEqual([line30('□ a')])
})

test('C37: a text of 300 characters and a note of 205 characters each end with …; the two borders stay', async ($, on) => {
  const lines = await frameFor($, on, `- [ ] ${'t'.repeat(300)} :: ${'n'.repeat(205)}\n`, 86)
  // 82 columns between the borders: the mark and a space (2), the text (24), the status
  // (2 + 11), and the note (2 + 41).
  expect(lines[1]).toBe(`│ □ ${'t'.repeat(23)}…  to-do        ${'n'.repeat(40)}… │`)
})

test('C37: at 30 columns a note has at most 13 characters: a note of 13 shows whole, a note of 14 ends with …', async ($, on) => {
  // 26 columns between the borders, half of them is 13. Each line: the mark (2), the text (10), a space, the note (13).
  const lines = await frameFor($, on, `- [ ] a :: ${'n'.repeat(13)}\n- [ ] a :: ${'m'.repeat(14)}\n`)
  expect(lines.slice(1, -1)).toEqual([`│ □ a${' '.repeat(9)} ${'n'.repeat(13)} │`, `│ □ a${' '.repeat(9)} ${'m'.repeat(12)}… │`])
})

test('C37: at 31 columns a note has at most 13 characters: 27 columns are between the borders, and half of them is 13', async ($, on) => {
  const lines = await frameFor($, on, `- [ ] a :: ${'n'.repeat(13)}\n- [ ] a :: ${'m'.repeat(14)}\n`, 31)
  expect(lines.slice(1, -1)).toEqual([`│ □ a${' '.repeat(10)} ${'n'.repeat(13)} │`, `│ □ a${' '.repeat(10)} ${'m'.repeat(12)}… │`])
})

test('C63: a carriage return in a heading, a text, or a note draws as one space; CRLF stays a line end', async ($, on) => {
  const lines = await frameFor($, on, '# Delivery\rstatus\r\n- [~] Before\rAfter :: worker\r\n- [ ] a :: x\ry\r\n', 50)
  expect(lines).toEqual([
    frameTop('Delivery status 0/2', HIDE, 50),
    sideOf('● Before After'.padEnd(25) + '  in-progress  worker', 50),
    sideOf('□ a'.padEnd(25) + '  to-do        x y', 50),
    bottomOf(50),
  ])
})

test('C38: the last " :: " divides the text and the note; "a::b" is text with no note', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a :: b :: c\n- [ ] a::b\n')).slice(1, -1)).toEqual([`│ □ a :: b${' '.repeat(17)}c │`, line30('□ a::b')])
})

test('C39: a text with CJK characters and emoji keeps the right border in line with the other rows', async ($, on) => {
  const lines = await frameFor($, on, '- [ ] 漢字 🚀 ok\n- [ ] plain\n', 20)
  // "漢字 🚀 ok" takes 2 + 2 + 1 + 2 + 1 + 2 = 10 columns: 20 - 4 - 10 - 2 = 4 free columns before " │".
  expect(lines.slice(1, -1)).toEqual(['│ □ 漢字 🚀 ok     │', '│ □ plain          │'])
})

test('C40: a tab and an escape character in a text each draw as one space', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a\tb\u001b[31mc :: x\u001by\n')).slice(1, -1)).toEqual([`│ □ a b [31mc${' '.repeat(12)}x y │`])
})

test('C41: a file with CRLF line ends and a byte order mark gives the same list as with LF', async ($, on) => {
  const lines = await frameFor($, on, '\uFEFF# Tasks\r\n- [x] a :: n\r\n- [ ] b\r\n')
  expect(lines[0]).toBe(frameTop('Tasks 1/2', '▾', 30))
  expect(lines.slice(1, -1)).toEqual([line30('□ b'), `│ ✔ a${' '.repeat(22)}n │`])
})

test('C42: a file with task lines and no heading gets the file name with no .md as its name', async ($, on) => {
  expect((await frameFor($, on, '- [ ] a\n'))[0]).toBe(frameTop('list 0/1', '▾', 30))
})

test('C42: a file name with a dot keeps the part before .md: v1.2.md gives "v1.2"', async ($, on) => {
  engine(on, { [`${BAND}/v1.2.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['v1.2 0/1'])
  await ui.unmount()
})

test('C42: a file name with .md in its middle keeps it: release.md.review.md gives "release.md.review"', async ($, on) => {
  engine(on, { [`${BAND}/release.md.review.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['release.md.review 0/1'])
  await ui.unmount()
})

test('C41: a byte order mark that is not the first character stays: it counts in the 24 characters of a name', async ($, on) => {
  // Two files joined into one: the second byte order mark is in the heading. With it, the name has 25 characters.
  engine(on, { [`${BAND}/a.md`]: `# ${'a'.repeat(12)}\uFEFF${'b'.repeat(12)}\n- [ ] a\n` })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual([`${'a'.repeat(12)}\uFEFF${'b'.repeat(11)}… 0/1`])
  await ui.unmount()
})

test('C43: a file with a heading and no task line, or an empty file, is no list', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Heading only\n', [`${BAND}/b.md`]: '', [`${BAND}/c.md`]: '- [ ] c\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['c 0/1'])
  await ui.unmount()
})

test('C44: two lists with the same name both show, and a press reaches the list that was pressed', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Same\n- [ ] first\n', [`${BAND}/b.md`]: '# Same\n- [ ] second\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['Same 0/1', 'Same 0/1'])
  await ui.press({ key: `${BAND}/b.md` })
  expect((await frameOf(ui, 60))[1]).toBe(taskOf('□ second', 60))
  await ui.press({ key: `${BAND}/a.md` })
  expect((await frameOf(ui, 60))[1]).toBe(taskOf('□ first', 60))
  await ui.unmount()
})

test('C61: at 53 columns the name in view is cut more; the top line keeps its two corners and the control', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Acceptance criteria review\n- [ ] a\n', [`${BAND}/b.md`]: '# Contract compatibility\n- [ ] b\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 53))
  expect((await frameOf(ui, 53))[0]).toBe('╭─ Acceptance crite… 0/1 ── +1 ── ▸ Show completed ─╮')
  await ui.press({ key: '+more' })
  expect((await frameOf(ui, 53))[0]).toBe('╭─ Contract compati… 0/1 ── +1 ── ▸ Show completed ─╮')
  await ui.unmount()
})

test('C61: one list at 53 columns: the name is cut more and the top line keeps its two corners and the control', async ($, on) => {
  expect((await frameFor($, on, '# Acceptance criteria review\n- [ ] a\n', 53))[0]).toBe('╭─ Acceptance criteria re… 0/1 ── ▾ Hide completed ─╮')
})

test('C45: a name of 25 characters ends with … after 24 characters', async ($, on) => {
  expect((await frameFor($, on, '# Acceptance criteria revie\n- [ ] a\n', 86))[0]).toBe(frameTop('Acceptance criteria revi… 0/1', HIDE, 86))
})

test('C61: a name in view that fits exactly with +n is not cut; one column less cuts one character', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Contract compatibility\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  await started($)
  const wide = await $.ui.mount(band(15, 58))
  expect((await frameOf(wide, 58))[0]).toBe('╭─ Contract compatibility 0/1 ── +1 ── ▸ Show completed ─╮')
  await wide.unmount()
  const narrow = await $.ui.mount(band(15, 57))
  expect((await frameOf(narrow, 57))[0]).toBe('╭─ Contract compatibili… 0/1 ── +1 ── ▸ Show completed ─╮')
  await narrow.unmount()
})

test('C45: 4 lists, 2 names fit: +n puts the next hidden list in view; after the last list, the first hidden list', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: '# Aaaaaaaaaa\n- [ ] a\n', [`${BAND}/b.md`]: '# Bbbbbbbbbb\n- [ ] b\n',
    [`${BAND}/c.md`]: '# Cccccccccc\n- [ ] c\n', [`${BAND}/d.md`]: '# Dddddddddd\n- [ ] d\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 71))
  const seen: string[] = []
  for (let press = 0; press < 3; press++) {
    await ui.press({ key: '+more' })
    seen.push(...(await inViewOf(ui)))
  }
  expect(seen).toEqual(['Cccccccccc 0/1', 'Dddddddddd 0/1', 'Bbbbbbbbbb 0/1'])
  await ui.unmount()
})

test('C45: a name of 60 characters ends with … after 24 characters', async ($, on) => {
  const lines = await frameFor($, on, `# ${'abcdefghij'.repeat(6)}\n- [ ] a\n`, 60)
  expect(lines[0]).toBe(frameTop('abcdefghijabcdefghijabcd… 0/1', HIDE, 60))
})

test('C45: 12 lists at 108 columns: the first names that fit, then +n; the 12th list in view is the last name before +n', async ($, on) => {
  const files: Record<string, string> = {}
  for (let n = 1; n <= 12; n++) files[`${BAND}/${String(n).padStart(2, '0')}.md`] = `# List ${String(n).padStart(2, '0')}\n- [ ] a\n`
  engine(on, files)
  await started($)
  const ui = await $.ui.mount(band(15, 108))
  const top = async () => (await frameOf(ui, 108))[0]
  expect(await top()).toBe(frameTop('List 01 0/1 ── List 02 0/1 ── List 03 0/1 ── List 04 0/1 ── List 05 0/1 ── +7', SHOW, 108))
  // Each press on +n puts the next hidden list in view: 06, 07, ..., 12. It takes the place of List 05.
  for (let n = 6; n <= 12; n++) {
    await ui.press({ key: '+more' })
    const name = `List ${String(n).padStart(2, '0')}`
    expect(await top()).toBe(frameTop(`List 01 0/1 ── List 02 0/1 ── List 03 0/1 ── List 04 0/1 ── ${name} 0/1 ── +7`, SHOW, 108))
  }
  expect(await inViewOf(ui)).toEqual(['List 12 0/1'])
  expect(await top()).toBe(frameTop('List 01 0/1 ── List 02 0/1 ── List 03 0/1 ── List 04 0/1 ── List 12 0/1 ── +7', SHOW, 108))
  await ui.unmount()
})

test('C45: names that fill the top line exactly all show; one column less gives +n', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  await started($)
  // "╭─ " (3), "A 0/1" (5), " ── " (4), "B 0/1" (5), " ── " (4), "▸" (1), " ─╮" (3): 25 columns.
  let ui = await $.ui.mount(band(15, 25))
  expect((await frameOf(ui, 25))[0]).toBe('╭─ A 0/1 ── B 0/1 ── ▸ ─╮')
  await ui.unmount()
  ui = await $.ui.mount(band(15, 24))
  expect((await frameOf(ui, 24))[0]).toBe('╭─ A 0/1 ── +1 ──── ▸ ─╮')
  await ui.unmount()
})

test('C45: a part of the names with +n that fills the top line exactly shows; one column less shows fewer names', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n', [`${BAND}/c.md`]: '# C\n- [ ] c\n' })
  await started($)
  // "╭─ " (3), "A 0/1 ── B 0/1 ── +1" (20), " ── " (4), "▸" (1), " ─╮" (3): 31 columns.
  let ui = await $.ui.mount(band(15, 31))
  expect((await frameOf(ui, 31))[0]).toBe('╭─ A 0/1 ── B 0/1 ── +1 ── ▸ ─╮')
  await ui.unmount()
  ui = await $.ui.mount(band(15, 30))
  expect((await frameOf(ui, 30))[0]).toBe('╭─ A 0/1 ── +2 ────────── ▸ ─╮')
  await ui.unmount()
})

test('C46: a.md and x.MD are lists; a.md~, a.txt, .x.md, a folder sub.md, and a symbolic link link.md are ignored', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: '- [ ] a\n', [`${BAND}/x.MD`]: '- [ ] x\n', [`${BAND}/a.md~`]: '- [ ] tilde\n',
    [`${BAND}/a.txt`]: '- [ ] txt\n', [`${BAND}/.x.md`]: '- [ ] hidden\n', [`${BAND}/sub.md`]: { kind: 'dir' },
    [`${BAND}/link.md`]: { kind: 'other', text: '- [ ] link\n' },
  })
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await namesOf(ui)).toEqual(['a 0/1', 'x 0/1'])
  await ui.unmount()
})

test('C46: a file deploy.cmd or build.mk with a task line is no list', async ($, on) => {
  engine(on, { [`${BAND}/deploy.cmd`]: '- [ ] a\n', [`${BAND}/build.mk`]: '- [ ] a\n', [`${BAND}/a.md`]: '- [ ] a\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect(await namesOf(ui)).toEqual(['a 0/1'])
  await ui.unmount()
})

test('C47: the lists are in the sequence of their file names by character code: 10, 2, B, a, é', async ($, on) => {
  const files: Record<string, string> = {}
  for (const name of ['é', 'a', 'B', '2', '10']) files[`${BAND}/${name}.md`] = '- [ ] row\n'
  engine(on, files)
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  expect(await namesOf(ui)).toEqual(['10 0/1', '2 0/1', 'B 0/1', 'a 0/1', 'é 0/1'])
  await ui.unmount()
})

test('C48: a press on a name puts its list in view', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  await ui.press({ key: `${BAND}/x-review.md` })
  expect(await inViewOf(ui)).toEqual(['Review notes 0/2'])
  expect((await frameOf(ui, 86))[1]).toBe(taskOf('□ Check the names', 86))
  await ui.press({ key: `${BAND}/tasks.md` })
  expect(await inViewOf(ui)).toEqual(['Tasks 1/3'])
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
  expect(await inViewOf(ui)).toEqual(['Tasks 1/2'])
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

test('C56: three names of 24 characters at 95 columns: the fourth sketch; +1 puts list 3 in view, a second press list 2', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: '# Review notes for PR 1234\n- [ ] Check the names :: review-1 (gpt-6.2-astra)\n',
    [`${BAND}/b.md`]: '# Questions to the builder\n- [x] One\n- [ ] Two\n- [ ] Three\n',
    [`${BAND}/c.md`]: '# Answers from the builder\n- [ ] Wait\n',
  })
  await started($)
  const ui = await $.ui.mount(band(15, 95))
  expect(await frameOf(ui, 95)).toEqual(RESULT_THREE_LISTS)
  await ui.press({ key: '+more' })
  expect(await inViewOf(ui)).toEqual(['Answers from the builder 0/1'])
  expect((await frameOf(ui, 95))[0]).toBe(frameTop('Review notes for PR 1234 0/1 ── Answers from the builder 0/1 ── +1', SHOW, 95))
  await ui.press({ key: '+more' })
  expect(await inViewOf(ui)).toEqual(['Questions to the builder 1/3'])
  expect((await frameOf(ui, 95))[0]).toBe(RESULT_THREE_LISTS[0])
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
  expect(await namesOf(ui)).toEqual(['f0 0/1', 'f1 0/1', 'f2 0/1', 'Tasks 0/1', 'Two spaces 0/1', 'f5 0/1', 'f6 0/1', '2. Plan 0/1', 'f8 0/1', 'f9 0/1'])
  await ui.unmount()
})

// The frame above a dialog: the question dialog (AskUserQuestion) and the permission prompt (Ask).
// The kit refuses a tree of more than 12 rows above the question dialog, as Claude Code counts them:
// 1 row for each Text and 1 more for each 40 cells. So each mount of the question dialog also checks the widths.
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
// column inside each side border, and no width: Claude Code sizes it. Each child of the box is one Text, one line.
async function linesOf(ui: Dialog) {
  const root = (await ui.drawn()) as Node
  if (root.type === 'engine') return []
  // The box is above the dialog: the wrapper lays out its children in a column.
  expect(root.props?.flexDirection).toBe('column')
  const children = (root.children ?? []) as Node[]
  expect(children.map(child => child.type)).toEqual(['Box', 'engine'])
  const box = children[0] as Node
  expect(box.props).toEqual({ key: 'box', borderStyle: 'round', borderColor: 'subtle', paddingX: 1, flexDirection: 'column' })
  const lines = (box.children ?? []) as Node[]
  for (const line of lines) expect(line.type).toBe('Text')
  return lines.map(textOf)
}

// The Result sketch of the plan above the permission prompt: list "Tasks", 30 rows, row 10 in progress. The box has the
// line of the names and 9 body lines: the row in progress with its note counts 2 lines.
const RESULT_DIALOG = [
  'Tasks 9/30 ── Review notes 0/2',
  '● Draw the task list and its  builder-1 (sonnet-5-5)',
  '□ Task 11',
  '□ Task 12',
  '□ Task 13',
  '□ Task 14',
  '□ Task 15',
  '□ Task 16',
  '↓ 23 more',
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
    // The name in view is bold, the other name is dim. The mark has the color of the band.
    const texts = await ui.findAll({ type: 'Text' })
    expect(texts.find(one => one.text === 'Tasks 9/30')?.props).toMatchObject({ bold: true, dimColor: false })
    expect(texts.find(one => one.text === 'Review notes 0/2')?.props).toMatchObject({ bold: false, dimColor: true })
    expect(texts.find(one => one.text === '●')?.props.color).toBe('warning')
    // The text and the note of the row in progress are bold, with the text color.
    for (const part of ['Draw the task list and its', 'builder-1 (sonnet-5-5)']) {
      const props = texts.find(one => one.text === part)?.props
      expect(props).toMatchObject({ bold: true, strikethrough: false, dimColor: false })
      expect(props?.color).toBe(undefined)
    }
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
  const frame = ['Review notes 0/2', '□ Check the names', '□ Check the colors']
  const viewport = { columns: 30, rows: 20 }
  for (const dialog of [
    QUESTION, PERMISSION, { ...QUESTION, viewport }, { ...PERMISSION, viewport },
    { ...PERMISSION, props: { ...PERMISSION.props, reason: 'builder-2 asks to run ls', plugin: 'other' } },
  ]) {
    expect(await linesOf(await $.ui.mount(dialog))).toEqual(frame)
  }
})

test('C2: 9 body lines of 39 cells show; a text 1 cell longer is cut to 39 cells with …', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array(9).fill('x'.repeat(37))) })
  await started($)
  // "□ " (2) and 37 cells of text: 39 cells. The border of the box is no part of a line.
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(9).fill(`□ ${'x'.repeat(37)}`))
  await ui.unmount()
  seen.files[`${BAND}/tasks.md`] = rowsOf(Array(9).fill('x'.repeat(38)))
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(9).fill(`□ ${'x'.repeat(36)}…`))
  await ui.unmount()
})

test('C3: emoji, ⚠️, fullwidth and CJK characters are 2 cells; ✔ and halfwidth ｱ are 1 cell; the rows are cut by cells', async ($, on) => {
  engine(on, {
    [`${BAND}/tasks.md`]: rowsOf([
      '✅ Build done',
      '✅'.repeat(19),
      'a' + '✅'.repeat(18),
      '⚠️'.repeat(19),
      'Ａ'.repeat(19),
      '漢'.repeat(19),
      'a' + '❌⭐'.repeat(9) + '❌',
      '✔'.repeat(38),
      'ｱ'.repeat(38),
    ]),
  })
  await started($)
  // The text has 37 cells: 18 wide characters and …, or 'a' and 18 wide characters, or 37 narrow characters and ….
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([
    '□ ✅ Build done',
    `□ ${'✅'.repeat(18)}…`,
    `□ a${'✅'.repeat(18)}`,
    `□ ${'⚠️'.repeat(18)}…`,
    `□ ${'Ａ'.repeat(18)}…`,
    `□ ${'漢'.repeat(18)}…`,
    `□ a${'❌⭐'.repeat(8)}❌…`,
    `□ ${'✔'.repeat(36)}…`,
    `□ ${'ｱ'.repeat(36)}…`,
  ])
  await ui.unmount()
})

test('C3: a watch and a victory hand with the text selector U+FE0E are 2 cells; the selector is 0 cells', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array(4).fill('⌚\uFE0E'.repeat(19)).concat(Array(5).fill('✌\uFE0E'.repeat(19)))) })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([
    ...Array(4).fill(`□ ${'⌚\uFE0E'.repeat(18)}…`),
    ...Array(5).fill(`□ ${'✌\uFE0E'.repeat(18)}…`),
  ])
  await ui.unmount()
})

// Decomposed text (NFD), as in a copied file name: an accent or a voicing mark after its letter is 0 cells,
// and a Hangul vowel or final consonant after its first consonant is 0 cells.
const FRENCH = 'Vérifier les résultats de la phase 2!'.normalize('NFD')
const TEAM = 'équipe-intégration-vérification-de-la-version (opus-5-5)'.normalize('NFD')

test('C3: decomposed text: 9 rows of 37 cells show whole; one cell more is cut', async ($, on) => {
  // A zero width space is 0 cells.
  const space = String.fromCodePoint(0x200b)
  const exact = [...Array(6).fill(FRENCH), `ab${space}`.repeat(18) + 'a', ('が'.repeat(18) + 'a').normalize('NFD'), ('한'.repeat(18) + 'a').normalize('NFD')]
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: rowsOf(exact) })
  await started($)
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(exact.map(text => `□ ${text}`))
  await ui.unmount()
  seen.files[`${BAND}/tasks.md`] = rowsOf(exact.map(text => `${text}x`))
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([
    ...Array(6).fill(`□ ${'Vérifier les résultats de la phase 2…'.normalize('NFD')}`),
    `□ ${`ab${space}`.repeat(18)}…`,
    `□ ${('が'.repeat(18) + '…').normalize('NFD')}`,
    `□ ${('한'.repeat(18) + '…').normalize('NFD')}`,
  ])
  await ui.unmount()
})

test('C7: a decomposed note of 56 cells at level 8 keeps the task XYZ and the whole model in 79 cells', async ($, on) => {
  const row = (task: string) => `${'  '.repeat(8)}- [ ] ${task} :: ${TEAM}`
  // 4 rows with a note use 8 of the 9 body lines.
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: ['# Tasks', ...Array(4).fill(row('XYZ'))].join('\n') })
  await started($)
  // 16 spaces, "□ " (2), "XYZ" (3), "  " (2), note (56): 79 cells.
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(4).fill(`${' '.repeat(16)}□ XYZ  ${TEAM}`))
  await ui.unmount()
  // A task of 4 cells is 1 cell too long: it is cut to "XY…", and the note stays whole.
  seen.files[`${BAND}/tasks.md`] = ['# Tasks', ...Array(4).fill(row('XYZW'))].join('\n')
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(4).fill(`${' '.repeat(16)}□ XY…  ${TEAM}`))
  await ui.unmount()
})

test('C4: a list name of 20 CJK characters is cut by cells in the top line', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: `# ${'名'.repeat(20)}\n${rowsOf(Array(10).fill('a')).replace('# Tasks\n', '')}` })
  await started($)
  // The name can use 34 cells: 16 characters (32) and "…" (1), then " 0/10" (5).
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe(`${'名'.repeat(16)}… 0/10`)
  await ui.unmount()
})

test('C4: a name that fills the top line exactly is not cut; one cell more cuts it', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: `# ${'名'.repeat(16)}xx\n${rowsOf(Array(10).fill('a')).replace('# Tasks\n', '')}` })
  await started($)
  // 16 characters and xx (34), " 0/10" (5): 39 cells.
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe(`${'名'.repeat(16)}xx 0/10`)
  await ui.unmount()
  // With xxx the name has 35 cells: it is cut to 34 cells, 16 characters, x, and ….
  seen.files[`${BAND}/tasks.md`] = seen.files[`${BAND}/tasks.md`]!.toString().replace('xx\n', 'xxx\n')
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe(`${'名'.repeat(16)}x… 0/10`)
  await ui.unmount()
})

test('C5: the lists Tasks 9/30 and Release checklist 0/4 both show in the top line, with no +1', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: RESULT_FILE,
    [`${BAND}/b.md`]: '# Release checklist\n- [ ] One\n- [ ] Two\n- [ ] Three\n- [ ] Four\n',
  })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect((await linesOf(ui))[0]).toBe('Tasks 9/30 ── Release checklist 0/4')
    await ui.unmount()
  }
})

test('C5: three lists that do not fit show +n in 39 cells', async ($, on) => {
  engine(on, {
    [`${BAND}/a.md`]: RESULT_FILE,
    [`${BAND}/b.md`]: '# Release checklist\n- [ ] One\n- [ ] Two\n- [ ] Three\n- [ ] Four\n',
    [`${BAND}/c.md`]: '# C\n- [ ] c\n',
  })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui))[0]).toBe('Tasks 9/30 ── +2')
  await ui.unmount()
})

test('C6: 30 rows with 2 rows in progress below the window: ↓ n more, 2 in-progress', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: thirty({ 21: '~', 22: '~', 23: '~', 24: '~', 25: '~', 26: '~', 27: '~', 28: '~', 29: '~', 30: '~' }) })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual([
      'Tasks 0/30',
      '● Task 21',
      '● Task 22',
      '● Task 23',
      '● Task 24',
      '● Task 25',
      '● Task 26',
      '● Task 27',
      '● Task 28',
      '↓ 22 more, 2 in-progress',
    ])
    await ui.unmount()
  }
})

const COORDINATOR = 'agents-coordinator (opus-5-5)'

test('C7: 4 rows with a note of 29 cells use 8 body lines: the text gets the 46 cells left, and each line is 79 cells', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array(4).fill(`${'x'.repeat(46)} :: ${COORDINATOR}`)) })
  await started($)
  // "□ " (2), text (46), "  " (2), note (29): 79 cells.
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(4).fill(`□ ${'x'.repeat(46)}  ${COORDINATOR}`))
  await ui.unmount()
  seen.files[`${BAND}/tasks.md`] = rowsOf(Array(4).fill(`${'x'.repeat(47)} :: ${COORDINATOR}`))
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual(Array(4).fill(`□ ${'x'.repeat(45)}…  ${COORDINATOR}`))
  await ui.unmount()
})

test('C7: a sixth row with a note does not fit: 4 rows and ↓ 2 more', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array(6).fill(`Task :: ${COORDINATOR}`)) })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([...Array(4).fill(`□ Task  ${COORDINATOR}`), '↓ 2 more'])
  await ui.unmount()
})

test('C7: the text is cut to nothing first; a note too long for the row alone is cut to 79 cells with …', async ($, on) => {
  const { seen, clock } = engine(on, {
    // 4 rows with a note use 8 of the 9 body lines.
    [`${BAND}/tasks.md`]: rowsOf([
      // A note of 74 cells: 1 cell is left for the text, which is cut to "…".
      `Task :: ${'n'.repeat(74)}`,
      // A note of 76 cells: no cell is left for the text, and the note is cut to 75 cells.
      `Task :: ${'n'.repeat(76)}`,
    ]) + `\n${'  '.repeat(8)}- [ ] Task :: ${'n'.repeat(59)}\n${'  '.repeat(8)}- [ ] Task :: ${'n'.repeat(60)}`,
  })
  await started($)
  let ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([
    `□ …  ${'n'.repeat(74)}`,
    `□   ${'n'.repeat(74)}…`,
    // At level 8 a note of 59 cells fits with no text; a note of 60 cells is cut.
    `${'  '.repeat(8)}□   ${'n'.repeat(59)}`,
    `${'  '.repeat(8)}□   ${'n'.repeat(58)}…`,
  ])
  await ui.unmount()
  // A note of 205 characters, as in the band test C37.
  seen.files[`${BAND}/tasks.md`] = rowsOf([`Task :: ${'n'.repeat(205)}`])
  await clock.advance(1000)
  ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([`□   ${'n'.repeat(74)}…`])
  await ui.unmount()
})

test('C8: a row at level 30 has the indent of 8 levels; its text is cut to the 21 cells left', async ($, on) => {
  const deep = `${'  '.repeat(30)}- [ ] ${'x'.repeat(22)}`
  const fits = `${'  '.repeat(30)}- [ ] ${'x'.repeat(21)}`
  engine(on, { [`${BAND}/tasks.md`]: ['# Tasks', ...Array(4).fill(deep), ...Array(5).fill(fits)].join('\n') })
  await started($)
  // 16 spaces, "□ " (2), text (21): 39 cells.
  const ui = await $.ui.mount(QUESTION)
  expect((await linesOf(ui)).slice(1)).toEqual([
    ...Array(4).fill(`${' '.repeat(16)}□ ${'x'.repeat(20)}…`),
    ...Array(5).fill(`${' '.repeat(16)}□ ${'x'.repeat(21)}`),
  ])
  await ui.unmount()
})

test('C9: a list file changes while the question dialog is open: the frame changes after the next read', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  expect(await linesOf(ui)).toEqual(['Review notes 0/2', '□ Check the names', '□ Check the colors'])
  seen.files[`${BAND}/tasks.md`] = REVIEW.replace('- [ ] Check the names', '- [x] Check the names')
  await clock.advance(999)
  expect(await linesOf(ui)).toEqual(['Review notes 0/2', '□ Check the names', '□ Check the colors'])
  await clock.advance(1)
  expect(await linesOf(ui)).toEqual(['Review notes 1/2', '□ Check the colors', '✔ Check the names'])
  await ui.unmount()
})

test('C10: while the band is collapsed, no frame shows above a dialog; after the band opens, the frame shows', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: REVIEW })
  await started($)
  const frame = ['Review notes 0/2', '□ Check the names', '□ Check the colors']
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual(frame)
  const collapsed = band(15, 86)
  let ui = await $.ui.mount({ ...collapsed, props: { ...collapsed.props, isCollapsed: true } })
  await ui.unmount()
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual([])
  ui = await $.ui.mount(band(15, 86))
  await ui.unmount()
  for (const dialog of DIALOGS) expect(await linesOf(await $.ui.mount(dialog))).toEqual(frame)
})

test('R8: a list that the user selects in the band is the list in view above each dialog', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: TASKS, [`${BAND}/x-review.md`]: REVIEW })
  await started($)
  const ui = await $.ui.mount(band(15, 86))
  await ui.press({ key: `${BAND}/x-review.md` })
  await ui.unmount()
  for (const dialog of DIALOGS) {
    const frame = await $.ui.mount(dialog)
    expect(await linesOf(frame)).toEqual(['Tasks 1/3 ── Review notes 0/2', '□ Check the names', '□ Check the colors'])
    const texts = await frame.findAll({ type: 'Text' })
    expect(texts.find(one => one.text === 'Review notes 0/2')?.props).toMatchObject({ bold: true, dimColor: false })
    expect(texts.find(one => one.text === 'Tasks 1/3')?.props).toMatchObject({ bold: false, dimColor: true })
    await frame.unmount()
  }
})

// C6 of the merge: the band step runs first after `next`, so a refusal of the sidecar step after it keeps the band.
test('C6: restore of the sidecar part refuses at the start: the band step ran before it, and the list is in view', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Tasks\n- [ ] a\n' })
  on('state.get', (_, e, next) => (e.key === 'docs' ? { deny: 'C6: the kept tabs cannot be read' } : next(e)))
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 60))
  expect(await inViewOf(ui)).toEqual(['Tasks 0/1'])
  await ui.unmount()
})

test('C6: the selector of the sidecar part refuses at a load: the band step ran before it, and the new list is in view', async ($, on) => {
  const { seen } = engine(on, {})
  seen.storeDeny = 'C6: the store cannot be read'
  await started($)
  seen.files[`${BAND}/a.md`] = '# Tasks\n- [ ] a\n'
  await $.session.load({ messages: [] })
  const ui = await $.ui.mount(band(15, 60))
  expect(await inViewOf(ui)).toEqual(['Tasks 0/1'])
  await ui.unmount()
})

// Task T1 of the plan "band and pane changes": the styles of the rows, the columns, and the rows of a plan.

// The Texts of a drawn band or frame whose text is one of \`texts\`, with their props.
async function propsOf(ui: { findAll: (query: { type: 'Text' }) => Promise<{ text: string; props: Record<string, unknown> }[]> }, texts: string[]) {
  const all = await ui.findAll({ type: 'Text' })
  return texts.map(text => all.find(one => one.text === text)?.props)
}

const STYLES = '# Styles\n- [~] T1 Build :: builder-1 (opus-5-5)\n- [x] T2 Check :: review-1 (gpt-6.1-sol)\n- [ ] T3 Wait :: builder-2 (opus-5-5)\n'

test('T1 C1: the mark and the status of a task in progress are yellow and bold, and its text is bold; its agent and model are neither', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: STYLES })
  await started($)
  const ui = await $.ui.mount(band(15, 90))
  await ui.press({ key: 'completed' })
  for (const props of await propsOf(ui, ['●', 'in-progress'])) expect(props).toMatchObject({ color: 'warning', bold: true })
  const [name] = await propsOf(ui, ['T1 Build'])
  expect([name?.bold, name?.color, name?.dimColor === true]).toEqual([true, undefined, false])
  for (const props of await propsOf(ui, ['builder-1', 'opus-5-5'])) {
    expect(props?.color).not.toBe('warning')
    expect(props?.bold).not.toBe(true)
    expect(props?.strikethrough).not.toBe(true)
  }
  expect((await ui.findAll({ type: 'Text' })).find(one => one.text === '● ')?.props).toMatchObject({ bold: true })
  await ui.unmount()
})

test('T1 C2: the mark and the status of a done task are green; only its text is struck through, and only its agent is dim', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: STYLES })
  await started($)
  const ui = await $.ui.mount(band(15, 90))
  await ui.press({ key: 'completed' })
  const [mark, text, status, agent, model] = await propsOf(ui, ['✔', 'T2 Check', 'done', 'review-1', 'gpt-6.1-sol'])
  for (const props of [mark, status]) expect(props).toMatchObject({ color: 'success' })
  expect(text).toMatchObject({ strikethrough: true })
  expect(text?.color).toBe(undefined)
  for (const props of [mark, status, agent, model]) expect(props?.strikethrough).not.toBe(true)
  // A model with the color of its family is not dim. The other dim texts are the cells of the row to do.
  expect((await ui.findAll({ type: 'Text' })).filter(one => one.props.dimColor === true).map(one => one.text)).toEqual(['□', 'T3 Wait', 'to-do', 'builder-2', 'review-1'])
  await ui.unmount()
})

test('T1 R3: the mark, the text and the agent of an open row are dim, with no color', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: STYLES })
  await started($)
  const ui = await $.ui.mount(band(15, 70))
  await ui.press({ key: 'completed' })
  for (const props of await propsOf(ui, ['□', 'T3 Wait', 'builder-2'])) {
    expect(props?.dimColor).toBe(true)
    expect(props?.color).toBe(undefined)
    expect(props?.bold).not.toBe(true)
    expect(props?.strikethrough).not.toBe(true)
  }
  await ui.unmount()
})

test('T1 C3: the frame above each dialog has its own styles, where only the mark has the color of the state and the note has the style of the text, and its layout of today: text, two spaces, note', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: STYLES })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual([
      'Styles 1/3',
      '● T1 Build  builder-1 (opus-5-5)',
      '□ T3 Wait  builder-2 (opus-5-5)',
      '✔ T2 Check  review-1 (gpt-6.1-sol)',
    ])
    const [doing, doingText, doingNote, done, doneText, doneNote, open, openText, openNote] = await propsOf(ui, [
      '●', 'T1 Build', 'builder-1 (opus-5-5)', '✔', 'T2 Check', 'review-1 (gpt-6.1-sol)', '□', 'T3 Wait', 'builder-2 (opus-5-5)',
    ])
    expect(doing).toMatchObject({ color: 'warning', bold: true })
    for (const props of [doingText, doingNote]) expect(props).toMatchObject({ bold: true, strikethrough: false })
    expect(done).toMatchObject({ color: 'success' })
    expect(done?.strikethrough).not.toBe(true)
    for (const props of [doneText, doneNote]) expect(props).toMatchObject({ strikethrough: true, bold: false })
    // No company color, and no color of the state on a text or a note.
    for (const props of [doingText, doingNote, doneText, doneNote, open, openText, openNote]) expect([props !== undefined, props?.color]).toEqual([true, undefined])
    expect(openText?.strikethrough).not.toBe(true)
    expect((await ui.findAll({ type: 'Text' })).filter(one => one.props.dimColor === true).map(one => one.text)).toEqual(['□', 'T3 Wait', 'builder-2 (opus-5-5)'])
    await ui.unmount()
  }
})

test('T1 C4: each column starts at the same cell in each row, also a row with no note; the widths come from all rows that show', async ($, on) => {
  const text = [
    '# Agents',
    '- [x] T1 :: review-band-1 (gpt-6.1-sol)',
    '- [~] T2 :: builder-10 (opus-5-5)',
    '- [ ] T3',
    '- [ ] T4 :: builder-10 (opus-5-5)',
  ].join('\n')
  engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(5, 60))
  const row = (agents: number, models: number) => (task: string, agent = '', model = '') =>
    sideOf(`${task.padEnd(56 - agents - models - 4)}  ${agent.padEnd(agents)}  ${model.padEnd(models)}`, 60)
  const rows = (line: ReturnType<typeof row>) => [line('● T2', 'builder-10', 'opus-5-5'), line('□ T3'), line('□ T4', 'builder-10', 'opus-5-5')]
  expect((await frameOf(ui, 60)).slice(1, -1)).toEqual(rows(row(10, 8)))
  // The done row has the longest agent and the longest model.
  await ui.press({ key: 'completed' })
  expect((await frameOf(ui, 60)).slice(1, -1)).toEqual([...rows(row(13, 11)), row(13, 11)('✔ T1', 'review-band-1', 'gpt-6.1-sol')])
  await ui.unmount()
})
test('T1 C5: an agent of wide characters is measured in cells: the columns stay in line', async ($, on) => {
  const lines = await frameFor($, on, '# W\n- [ ] a :: ビルダー (opus-5-5)\n- [ ] b :: builder-1 (sonnet-5-5)\n', 60)
  expect(lines.slice(1, -1)).toEqual([
    '│ □ a                                ビルダー   opus-5-5   │',
    '│ □ b                                builder-1  sonnet-5-5 │',
  ])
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
  // The note stays whole for the frame above a dialog.
  expect(parse('/l.md', 'l.md', text)?.rows[0]?.note).toBe('builder-1 (opus-5-5)')
  expect((await frameFor($, on, text, 70)).slice(1, -1)).toEqual([
    '│ □ one                             to-do        builder-1  opus-5-5 │',
    '│ □ two                             to-do        builder-1           │',
    '│ □ three                           to-do        a (b)      c        │',
    '│ □ four                            to-do        a ()                │',
  ])
})

test('T1 C7: a band of 60 columns: the agent of 10 cells shows whole, the model of 30 cells is cut to 16 cells with …', async ($, on) => {
  const lines = await frameFor($, on, `# W\n- [ ] Task :: builder-10 (${'m'.repeat(30)})\n`, 60)
  expect(lines[1]).toBe('│ □ Task                      builder-10  mmmmmmmmmmmmmmm… │')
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
  expect(widthsOf(rows(['漢字 (模型)']), 56)).toEqual({ agent: 4, model: 4 })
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
  const rows = []
  for (const path of ['a', 'b', 'c', 'd']) {
    await ui.press({ key: `${BAND}/${path}.md` })
    rows.push((await frameOf(ui, 60))[1])
  }
  expect(rows).toEqual([taskOf('□ from my plan', 60), taskOf('□ from the backslash path', 60), taskOf('□ from the slash path', 60), taskOf('□ from upper', 60)])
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
  for (const [at, line] of lines.entries()) {
    expect(planOf(`${line}\n`)).toBe(undefined)
    await ui.press({ key: `${BAND}/f${at}.md` })
    expect((await frameOf(ui, 200)).slice(1, -1)).toEqual([taskOf('□ own row', 200)])
  }
  await ui.unmount()
})

test('T1 C10: a list file that names a plan draws the rows of the plan section, not its own rows; its name is its heading; a change of the plan shows at the next read', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/tasks-demo.md`]: `# Band demo\nplan: ${PLAN_PATH}\n- [ ] Own row of the list file\n`,
    [PLAN_PATH]: PLAN_TEXT,
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  // The done rows are hidden: the widths come from the rows T2 and T3.
  expect((await frameOf(ui, 60)).slice(1, -1)).toEqual([
    sideOf('● T2 Pane'.padEnd(34) + 'builder-pane  opus-5-5', 60),
    sideOf('□ T3 Table'.padEnd(34) + 'builder-pane  opus-5-5', 60),
  ])
  await ui.press({ key: 'completed' })
  const r = (mark: string, task: string, agent: string, model: string, lead = '') =>
    `│ ${lead}${mark} ${task.padEnd(26 - lead.length)}  ${agent.padEnd(13)}  ${model.padEnd(11)} │`
  expect(await frameOf(ui, 60)).toEqual([
    frameTop('Band demo 1/3', HIDE, 60),
    r('●', 'T2 Pane', 'builder-pane', 'opus-5-5'),
    r('□', 'T3 Table', 'builder-pane', 'opus-5-5'),
    r('✔', 'T1 Band', 'builder-band', 'opus-5-5'),
    r('✔', 'Review round 1', 'review-band-1', 'gpt-6.1-sol', '  '),
    `╰${'─'.repeat(58)}╯`,
  ])
  seen.files[PLAN_PATH] = PLAN_TEXT.replace('- [~] T2 Pane', '- [x] T2 Pane')
  await clock.advance(1000)
  expect((await frameOf(ui, 60))[4]).toBe(r('✔', 'T2 Pane', 'builder-pane', 'opus-5-5'))
  expect(await namesOf(ui)).toEqual(['Band demo 2/3'])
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
  expect(await namesOf(ui)).toEqual(['Form 1/2'])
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
  expect(await namesOf(ui)).toEqual(['Other 0/1'])
  for (const dialog of DIALOGS) expect((await linesOf(await $.ui.mount(dialog)))[0]).toBe('Other 0/1')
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

test('T1 C13: a plan with only [ ] and [x] draws the marks of today', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: `# A\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: '## Tasks\n- [x] One\n- [X] Two\n- [ ] Three\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 30))
  await ui.press({ key: 'completed' })
  expect((await frameOf(ui, 30)).slice(1, -1)).toEqual([line30('□ Three'), line30('✔ One'), line30('✔ Two')])
  await ui.unmount()
})

test('T1 C14: "* [ ] x", "   - [ ] x", and "- [ ]" with no text are no task lines of a plan; "- [-] x" is one', async ($, on) => {
  const text = '## Tasks\n* [ ] star\n+ [ ] plus\n   - [ ] three\n - [ ] one\n- [-] dash\n- [ ]\n- [ ] \n- [ ]text\n- [ ] Real\n'
  expect(planRows(text).map(row => row.text)).toEqual(['dash', 'Real'])
  engine(on, { [`${BAND}/a.md`]: `# A\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: text })
  await started($)
  const ui = await $.ui.mount(band(15, 30))
  expect((await frameOf(ui, 30)).slice(1, -1)).toEqual([line30('□ Real'), line30('– dash')])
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
  expect(await namesOf(ui)).toEqual(['A 1/3'])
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
  expect(await namesOf(ui)).toEqual(['Old plan list 1/3'])
  seen.scratchpad = second
  await $.session.load({ id: 'second-session' })
  expect(await namesOf(ui)).toEqual(['New X 0/1'])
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
    expect(await linesOf(ui)).toEqual([
      'Demo 1/3',
      '● T2 Pane  builder-pane (opus-5-5)',
      '□ T3 Table  builder-pane (opus-5-5)',
      '✔ T1 Band  builder-band (opus-5-5)',
      '  ✔ Review round 1  review-band-1 (gpt-6.1-sol)',
    ])
    await ui.unmount()
  }
  const ui = await $.ui.mount(QUESTION)
  seen.files[PLAN_PATH] = PLAN_TEXT.replace('- [ ] T3 Table', '- [~] T3 Table')
  await clock.advance(1000)
  expect((await linesOf(ui))[2]).toBe('● T3 Table  builder-pane (opus-5-5)')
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
  expect(await namesOf(ui)).toEqual(['Other 0/1'])
  await ui.unmount()
})

test('T1 fix 1: the strikethrough of a done row is only on its text; each blank cell of the row is a space with a color', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: '# P\n- [x] T1 Done :: builder-band (opus-5-5)\n- [x] T2 Done too :: review-1 (gpt-6.1-sol)\n- [ ] T3 :: a (b)\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  await ui.press({ key: 'completed' })
  const root = (await ui.drawn()) as Node
  const painted = (root.children ?? []).map(line => lay(paintOf(line), 60))
  // The rows T1 and T2, after the open row T3: the text is the one struck run, a space in it is struck with it, and each blank cell after it, up
  // to the right border, has a color.
  for (const line of painted.slice(2, 4)) {
    expect(line).toMatch(/S[Ss]*S/)
    const after = line.slice(line.lastIndexOf('S') + 1)
    expect(after).not.toMatch(/[Ss ]/)
    expect(after).toMatch(/^c/)
    expect(line.slice(0, line.indexOf('S'))).not.toContain('s')
  }
  await ui.unmount()
  // The frame above a dialog: the two spaces between the text and the note have a color.
  for (const dialog of DIALOGS) {
    const frame = await $.ui.mount(dialog)
    // The lines are the children of the box, the first child of the wrapper.
    const lines = (((await frame.drawn()) as Node).children?.[0] as Node).children ?? []
    const row = textOf(paintOf(lines[2]))
    expect(row.slice(row.indexOf('S'), row.lastIndexOf('S') + 1)).toMatch(/^S[Ss]*SccS[Ss]*S$/)
    await frame.unmount()
  }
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

// The row lines of a band, laid in `columns` columns, with no borders: the text and the paint map.
async function bandRowsOf(ui: Band, columns: number) {
  const lines = (((await ui.drawn()) as Node).children ?? []).slice(1, -1)
  return { text: lines.map(line => lay(line, columns).slice(2, -2)), paint: lines.map(line => lay(paintOf(line), columns).slice(2, -2)) }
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

// A pane with the plan in a tab "Plan: Demo", and a band whose list file names the plan. The table has `width` columns,
// and the band the same inner width: its borders take 4 more columns.
async function tableAndBand($: Engine, on: On, plan: string, width: number, title = 'Plan: Demo') {
  const { seen, clock } = engine(on, { [PLAN_PATH]: plan, [`${BAND}/list.md`]: `# Plan list\nplan: ${PLAN_PATH}\n` })
  await started($)
  return { ...(await drawPlan($, seen, plan, width, title)), seen, clock }
}

// A show of the plan with a new text or title, then the pane and the band of `tableAndBand`.
async function drawPlan($: Engine, seen: { files: Record<string, Entry> }, plan: string, width: number, title = 'Plan: Demo') {
  seen.files[PLAN_PATH] = plan
  await show($, PLAN_PATH, title)
  const ui = (await $.ui.mount(pane(width + 3))) as PaneUi
  const bandUi = await $.ui.mount(band(40, width + 4))
  await expand(bandUi)
  const rows = await bandRowsOf(bandUi, width + 4)
  await bandUi.unmount()
  return { ui, rows }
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
// The lines of the plan table that are the rows of the band, in the sequence of the band. Line 0 is the header.
const DEMO_ORDER = [3, 4, 1, 2]
const inOrder = (lines: string[], order: number[]) => order.map(at => lines[at])

test('T3 R14: a plan tab draws a dim header row and one row for each task line, in the columns of the band', async ($, on) => {
  const { ui, rows } = await tableAndBand($, on, DEMO, 60)
  const table = await tableOf(ui, 60)
  // 60 columns: the cap of the agent and model columns is 30. "builder-band" and "review-band-1" (13) and the model
  // "gpt-6.1-sol" (11) fit.
  const line = (task: string, agent?: string, model?: string) => tableLine(60, 13, 11, [task, agent, model])
  expect(table.text).toEqual([
    line('  Task', 'Agent', 'Model'),
    line('✔ T1 Band', 'builder-band', 'opus-5-5'),
    line('  ✔ Review round 1', 'review-band-1', 'gpt-6.1-sol'),
    line('● T2 Pane', 'builder-pane', 'opus-5-5'),
    line('□ T3 Table', 'builder-pane', 'opus-5-5'),
  ])
  // The rows are the rows of the band, with the same styles, and the header is dim. The band has the done rows last.
  expect(inOrder(table.text, DEMO_ORDER)).toEqual(rows.text)
  expect(inOrder(table.paint, DEMO_ORDER)).toEqual(rows.paint)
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
  const { ui: first, seen } = await tableAndBand($, on, DEMO, 60, 'Plan: x')
  expect((await tableOf(first, 60)).text.length).toBe(5)
  await first.unmount()
  for (const title of ['Notes', 'plan: x', 'Plan x', 'Plan:x', ' Plan: x']) {
    const { ui } = await drawPlan($, seen, DEMO, 60, title)
    expect([title, (await tableOf(ui, 60)).text]).toEqual([title, []])
    // Each heading section draws by itself. The sections together are the text of the plan.
    const markdowns = await markdownsOf(ui)
    expect([title, markdowns.length, markdowns.join('\n')]).toEqual([title, 4, DEMO])
    await ui.unmount()
  }
})

test('T3 R14: a plan with no section "## Tasks" draws as today; a section at the end draws no empty Markdown after the table', async ($, on) => {
  const plain = await tableAndBand($, on, '# Plan\n\n## Overview\n- [ ] Not a row\n', 60)
  const markdowns = await markdownsOf(plain.ui)
  expect([(await tableOf(plain.ui, 60)).text, markdowns]).toEqual([[], ['# Plan\n', '## Overview\n- [ ] Not a row\n']])
  // The sections together are the text of the plan.
  expect(markdowns.join('\n')).toBe('# Plan\n\n## Overview\n- [ ] Not a row\n')
  await plain.ui.unmount()
  const { ui } = await drawPlan($, plain.seen, '## Tasks\n- [ ] T1 :: a\n', 60)
  expect([(await tableOf(ui, 60)).text.length, await markdownsOf(ui)]).toEqual([2, ['## Tasks']])
  await ui.unmount()
})

test('T3 C20: the lines of the section that are not task lines draw as Markdown below the table, in their order', async ($, on) => {
  const plan = [
    '## Tasks', '- [ ] T1 First :: builder-1 (opus-5-5)', 'Text between.', '- [ ]  ', '- [ ] T2 Second', '',
    '| A | B |', '| - | - |', '| a | b |', '', '## After', 'End.',
  ].join('\n')
  const { ui } = await tableAndBand($, on, plan, 60)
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

test('T3 C1, C2: the rows of the table have the styles of the band: in progress yellow and bold, done green, open dim, the text with no color of a state, and the agent and the model with their own styles', async ($, on) => {
  const plan = '## Tasks\n- [~] T1 Build :: builder-1 (opus-5-5)\n- [x] T2 Check :: review-1 (gpt-6.1-sol)\n- [ ] T3 Wait :: builder-2 (opus-5-5)\n'
  const { ui, rows } = await tableAndBand($, on, plan, 70)
  const table = await tableOf(ui, 70)
  // The band has the open row before the done row.
  expect(inOrder(table.text, [1, 3, 2])).toEqual(rows.text)
  expect(inOrder(table.paint, [1, 3, 2])).toEqual(rows.paint)
  const texts = await ui.findAll({ type: 'Text' })
  const props = (text: string) => texts.filter(one => one.text === text).map(one => one.props)
  for (const one of [props('●')[0], props('in-progress')[0]]) expect(one).toMatchObject({ color: 'warning', bold: true })
  expect(props('T1 Build')[0]).toMatchObject({ bold: true })
  expect(props('✔')[0]).toMatchObject({ color: 'success' })
  expect(props('✔')[0]?.strikethrough).not.toBe(true)
  expect(props('T2 Check')[0]).toMatchObject({ strikethrough: true })
  for (const name of ['T1 Build', 'T2 Check']) expect(props(name)[0]?.color).toBe(undefined)
  for (const one of [props('done')[0], props('review-1')[0], props('gpt-6.1-sol')[0]]) expect(one?.strikethrough).not.toBe(true)
  for (const one of [props('builder-1')[0], props('opus-5-5')[0]]) expect(one?.color).not.toBe('warning')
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
  const { ui, rows } = await tableAndBand($, on, lines.join('\n'), 60)
  const before = await tableOf(ui, 60)
  expect(before.text.slice(1)).toEqual(rows.text)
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

test('T3 C6, R7: the note split and the cap of the band: half of the width of the table', async ($, on) => {
  const plan = ['## Tasks', '- [ ] a :: builder-1 (opus-5-5)', '- [ ] b :: builder-1', '- [ ] c :: a (b) (c)', '- [ ] d :: a ()', '- [ ] e :: an-agent-with-a-long-name (a-long-model-name)'].join('\n')
  const { ui, seen } = await tableAndBand($, on, plan, 60)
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
  for (const width of [60, 30]) {
    const drawn = await drawPlan($, seen, plan, width)
    const table = await tableOf(drawn.ui, width)
    expect([width, table.text.slice(1)]).toEqual([width, drawn.rows.text])
    expect([width, table.paint.slice(1)]).toEqual([width, drawn.rows.paint])
    await drawn.ui.unmount()
  }
})

test('T3 C11, D5: a "## Tasks" in a code example does not count; the real section counts, and "### T1" in it stays in it', async ($, on) => {
  const plan = [
    '# Plan', '', '````markdown', '```', '## Tasks', '- [ ] Example row', '```', '````', '',
    // A line of both fence characters does not close a fence, as in mermaid-render (C23).
    '```text', '```~~~', '## Tasks', '- [ ] Code row', '```', '',
    '## Tasks', '', '### T1', '- [ ] Real row :: builder-1 (opus-5-5)', '```', '- [ ] Row in code', '```', '', '## Next', '',
  ].join('\n')
  const { ui, rows } = await tableAndBand($, on, plan, 60)
  const table = await tableOf(ui, 60)
  const line = (task: string, status: string, agent?: string, model?: string) => tableLine(60, 9, 8, [task, agent, model], status)
  expect(table.text).toEqual([line('  Task', 'Status', 'Agent', 'Model'), line('□ Real row', 'to-do', 'builder-1', 'opus-5-5')])
  expect(table.text.slice(1)).toEqual(rows.text)
  const markdowns = await markdownsOf(ui)
  // The text up to the real heading `## Tasks` is two sections: the headings in the code blocks are no headings.
  expect([markdowns.slice(0, 2).join('\n'), markdowns[1]]).toEqual([plan.slice(0, plan.indexOf('\n\n### T1')), '## Tasks'])
  // Each heading in the other lines of the section is a part: its empty line above is the gap of the part.
  expect(markdowns.slice(2)).toEqual(['### T1\n```\n- [ ] Row in code\n```\n', '## Next\n'])
  await ui.unmount()
})

test('T3 C15: a plan with CRLF line ends draws the same table and Markdown as with LF', async ($, on) => {
  const lf = await tableAndBand($, on, DEMO, 60)
  const expected = [await tableOf(lf.ui, 60), await markdownsOf(lf.ui)]
  await lf.ui.unmount()
  const crlf = await drawPlan($, lf.seen, DEMO.replaceAll('\n', '\r\n'), 60)
  expect([await tableOf(crlf.ui, 60), await markdownsOf(crlf.ui)]).toEqual(expected)
  expect(inOrder((await tableOf(crlf.ui, 60)).text, DEMO_ORDER)).toEqual(crlf.rows.text)
  await crlf.ui.unmount()
})

test('T3 C21: a different program changes a row of the plan in view: the table shows it within 1 second', async ($, on) => {
  const { ui, seen, clock } = await tableAndBand($, on, DEMO, 60)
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
  const { ui } = await tableAndBand($, on, plan, 60)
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

test('Band plan C3: the stored list in view has a path in the folder ledger: the first list of the folder band comes in view, with no error', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  // The value that a session before the update stored, until the mod writes the view.
  let stored: string | undefined = `${DIR}/ledger/b.md`
  on('state.get', ($, e, next) => (e.plugin === 'sidecar' && e.key === 'view' && stored !== undefined ? { value: { value: stored, version: 0 } } : next(e)))
  on('state.set', ($, e, next) => {
    if (e.plugin === 'sidecar' && e.key === 'view') stored = undefined
    return next(e)
  })
  await started($)
  const ui = await $.ui.mount(band(15, 60))
  expect(await namesOf(ui)).toEqual(['A 0/1', 'B 0/1'])
  expect(await inViewOf(ui)).toEqual(['A 0/1'])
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
const HIDDEN = { text: 'the band is hidden. A new list, a new document, or /band shows it again.', isTextDisplayOnly: true }
const SHOWN = { text: 'the band is shown.', isTextDisplayOnly: true }
const NO_LIST = { text: 'there is no task list.', isTextDisplayOnly: true }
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
  expect(await namesOf(ui)).toEqual(['A 0/1', 'B 0/1'])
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
  expect(await namesOf(ui)).toEqual(['A 0/1', 'B 0/1'])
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
  expect(await namesOf(ui)).toEqual(['X 0/1', 'Y 0/1'])
  seen.files[`${BAND}/y.md`] = ''
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['X 0/1'])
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
  expect(await namesOf(ui)).toEqual(['New 0/1'])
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
test('Band plan C17: a dialog and a list of 12 rows with no agent: a closed box with the names line, 8 rows, and ↓ 4 more', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array.from({ length: 12 }, (_, at) => `Row ${at + 1}`)) })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Tasks 0/12', ...Array.from({ length: 8 }, (_, at) => `□ Row ${at + 1}`), '↓ 4 more'])
    await ui.unmount()
  }
})

test('Band plan C18: the same list with an agent on each row: 4 rows and ↓ 8 more', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array.from({ length: 12 }, (_, at) => `Row ${at + 1} :: builder-1 (opus-5-5)`)) })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['Tasks 0/12', ...Array.from({ length: 4 }, (_, at) => `□ Row ${at + 1}  builder-1 (opus-5-5)`), '↓ 8 more'])
    await ui.unmount()
  }
})

// The rows "Task 1" to "Task `count`". `marks` gives the box of each row by its number; the others are open.
function rowsUpTo(count: number, marks: Record<number, string>, notes: Record<number, string> = {}) {
  const lines = ['# Tasks']
  for (let n = 1; n <= count; n++) lines.push(`- [${marks[n] ?? ' '}] Task ${n}${notes[n] ? ` :: ${notes[n]}` : ''}`)
  return lines.join('\n')
}

test('R7: "Show completed" stays on and off when the user switches lists', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [x] a1\n- [ ] a2\n', [`${BAND}/b.md`]: '# B\n- [x] b1\n- [ ] b2\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  const view = async () => [(await ui.find({ key: 'completed' }))?.text, ...(await frameOf(ui, 40)).slice(1, -1)]
  await ui.press({ key: 'completed' })
  expect(await view()).toEqual([HIDE, sideOf('□ a2', 40), sideOf('✔ a1', 40)])
  await ui.press({ key: `${BAND}/b.md` })
  expect(await view()).toEqual([HIDE, sideOf('□ b2', 40), sideOf('✔ b1', 40)])
  await ui.press({ key: 'completed' })
  expect(await view()).toEqual([SHOW, sideOf('□ b2', 40)])
  await ui.press({ key: `${BAND}/a.md` })
  expect(await view()).toEqual([SHOW, sideOf('□ a2', 40)])
  await ui.unmount()
})

test('R7: "Show completed" is a value that Claude Code keeps over a reload of the mod: a new module reads it', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# A\n- [x] a1\n- [ ] a2\n' })
  // The state that Claude Code holds from before the reload.
  on('state.get', ($, e, next) => (e.plugin === 'sidecar' && e.key === 'completed' ? { value: { value: BAND, version: 0 } } : next(e)))
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect((await ui.find({ key: 'completed' }))?.text).toBe(HIDE)
  expect((await frameOf(ui, 40)).slice(1, -1)).toEqual([sideOf('□ a2', 40), sideOf('✔ a1', 40)])
  await ui.unmount()
})

test('R7: after /clear, "Show completed" is off again', async ($, on) => {
  const second = '/tmp/claude-1000/s/555555555555/scratchpad'
  const { seen } = engine(on, { [`${BAND}/a.md`]: '# A\n- [x] a1\n- [ ] a2\n', [`${second}/band/x.md`]: '# X\n- [x] x1\n- [ ] x2\n' })
  seen.folders.add(`${second}/band`)
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  await ui.press({ key: 'completed' })
  seen.scratchpad = second
  await $.session.load({ messages: [] })
  expect((await ui.find({ key: 'completed' }))?.text).toBe(SHOW)
  expect((await frameOf(ui, 40)).slice(1, -1)).toEqual([sideOf('□ x2', 40)])
  await ui.unmount()
})

test('R8: the list in view closes when its last task is done, also with "Show completed" on, and the next list shows', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/a.md`]: '# A\n- [x] a1\n- [ ] a2\n', [`${BAND}/b.md`]: '# B\n- [ ] b1\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  await ui.press({ key: 'completed' })
  seen.files[`${BAND}/a.md`] = '# A\n- [x] a1\n- [x] a2\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['B 0/1'])
  expect((await frameOf(ui, 40)).slice(1, -1)).toEqual([sideOf('□ b1', 40)])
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
  expect(await frameOf(ui, 40)).toEqual([frameTop('A 1/2', SHOW, 40), sideOf('□ a2', 40), bottomOf(40)])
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
  expect(await namesOf(ui)).toEqual(['A 1/2'])
  seen.files[plan] = '# Plan\n\n## Tasks\n- [x] T1\n- [x] T2\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 40)).toEqual([])
  expect(seen.changes).toEqual([])
  await ui.unmount()
})

test('C15: a list of 6 rows with 1 row done: a frame with 5 rows; "Show completed" gives the 6 rows', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: '# Tasks\n- [x] A\n- [~] B\n- [ ] C\n- [ ] D\n- [ ] E\n- [ ] F\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  const rows = ['● B', '□ C', '□ D', '□ E', '□ F'].map(row => sideOf(row, 40))
  expect(await frameOf(ui, 40)).toEqual([frameTop('Tasks 1/6', SHOW, 40), ...rows, bottomOf(40)])
  await ui.press({ key: 'completed' })
  expect(await frameOf(ui, 40)).toEqual([frameTop('Tasks 1/6', HIDE, 40), ...rows, sideOf('✔ A', 40), bottomOf(40)])
  await ui.unmount()
})

test('C16: 40 open rows, row 25 in progress, 6 body lines: row 25, 4 open rows, and ↓ 35 more', async () => {
  expect(await partRead(rowsUpTo(40, { 25: '~' }), 6)).toEqual(['● Task 25', '□ Task 1', '□ Task 2', '□ Task 3', '□ Task 4', '↓ 35 more'])
})

test('C17: 40 rows, 38 done, with "Show completed": a part with the row in progress; the other rows are in the two counts', () => {
  const marks: Record<number, string> = { 20: '~' }
  for (let n = 1; n <= 39; n++) if (n !== 20) marks[n] = 'x'
  expect(partIn(rowsUpTo(40, marks), 6, false)).toEqual(['● Task 20', '□ Task 40'])
  expect(partIn(rowsUpTo(40, marks), 6)).toEqual(['↑ 17 more', '✔ Task 18', '✔ Task 19', '● Task 20', '✔ Task 21', '↓ 19 more'])
})

test('C19: Claude Code gives 3 rows: a list of 30 rows shows the frame with each row', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: thirty({ 10: '~' }) })
  await started($)
  const ui = await $.ui.mount(band(3, 56))
  const lines = await frameOf(ui, 56)
  expect([lines.length, lines[1], lines[2], lines.at(-2)]).toEqual([32, taskOf('● Task 10', 56), taskOf('□ Task 1', 56), taskOf('□ Task 30', 56)])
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

test('C21, C22: a list of 34 columns has the control "▸ Show completed"; a list of 33 columns has the arrow alone', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: '# T\n- [ ] a\n' })
  await started($)
  for (const [columns, label] of [[34, '▸ Show completed'], [33, '▸']] as const) {
    const ui = await $.ui.mount(band(15, columns))
    expect([columns, (await ui.find({ key: 'completed' }))?.text]).toEqual([columns, label])
    await ui.unmount()
  }
})

test('C23: two lists and a name of 25 characters: both names are in the top line, and the long name ends with …', async ($, on) => {
  engine(on, { [`${BAND}/a.md`]: '# Acceptance criteria revie\n- [ ] a\n', [`${BAND}/b.md`]: '# B\n- [ ] b\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 70))
  expect(await namesOf(ui)).toEqual(['Acceptance criteria revi… 0/1', 'B 0/1'])
  expect((await frameOf(ui, 70))[0]).toBe(`╭─ Acceptance criteria revi… 0/1 ── B 0/1 ${'─'.repeat(8)} ▸ Show completed ─╮`)
  await ui.unmount()
})

test('C24: a list name and a row with characters of 2 columns: the right border stays in line', async ($, on) => {
  const lines = await frameFor($, on, '# 漢字リスト\n- [ ] 漢字 🚀 ok\n- [ ] plain\n', 30)
  expect(lines).toEqual([
    `╭─ 漢字リスト 0/2 ${'─'.repeat(7)} ▾ ─╮`,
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
  expect(await linesOf(ui)).toEqual(['Review notes 0/2', '□ Check the names', '□ Check the colors'])
  await ui.unmount()
})

test('C26: a question dialog and a list of 10 rows: the box has 8 rows and ↓ 2 more, 12 lines with its border', async ($, on) => {
  engine(on, { [`${BAND}/tasks.md`]: rowsOf(Array.from({ length: 10 }, (_, at) => `Row ${at + 1}`)) })
  await started($)
  const ui = await $.ui.mount(QUESTION)
  const lines = await linesOf(ui)
  expect(lines).toEqual(['Tasks 0/10', ...Array.from({ length: 8 }, (_, at) => `□ Row ${at + 1}`), '↓ 2 more'])
  expect(lines.length + 2).toBe(12)
  await ui.unmount()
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
  expect(await linesOf(ui)).toEqual(['Review notes 0/2', '□ Check the names', '□ Check the colors'])
  await ui.unmount()
})

test('C29: 150 rows with row 141 in progress: the part shows row 141', async () => {
  expect(await partRead(rowsUpTo(150, { 141: '~' }), 6)).toEqual(['● Task 141', '□ Task 1', '□ Task 2', '□ Task 3', '□ Task 4', '↓ 145 more'])
})

test('C30: 40 rows, row 25 done and row 30 in progress: the part shows row 30', async () => {
  expect(await partRead(rowsUpTo(40, { 25: 'x', 30: '~' }), 6, false)).toEqual(['● Task 30', '□ Task 1', '□ Task 2', '□ Task 3', '□ Task 4', '↓ 34 more'])
})

test('C31: after a change of the row in progress, the agent and model columns keep their place; they use at most half of the width between the borders', async ($, on) => {
  const long = 'review-band-1 (a-very-long-model-name-x)'
  const { seen, clock } = engine(on, { [`${BAND}/tasks.md`]: rowsUpTo(40, { 25: '~' }, { 2: long, 25: 'builder-1 (opus-5-5)', 26: long }) })
  await started($)
  const ui = await $.ui.mount(band(8, 56))
  // 52 columns between the borders: the agent (13), the model (11) and the 2 cells between them use 26.
  const row = (task: string, agent = '', model = '') => sideOf(`${task.padEnd(24)}  ${agent.padEnd(13)}  ${model.padEnd(11)}`, 56)
  const lines = await frameOf(ui, 56)
  // Row 25 is the first row. The rows 1 to 24 are between it and row 26.
  expect([lines[1], lines[26]]).toEqual([row('● Task 25', 'builder-1', 'opus-5-5'), row('□ Task 26', 'review-band-1', 'a-very-lon…')])
  seen.files[`${BAND}/tasks.md`] = rowsUpTo(40, { 25: 'x', 30: '~' }, { 2: long, 30: 'builder-2 (opus-5-5)', 26: long })
  await clock.advance(1000)
  expect((await frameOf(ui, 56))[1]).toBe(row('● Task 30', 'builder-2', 'opus-5-5'))
  await ui.unmount()
})

test('C32: 40 rows, the 20 even rows done and hidden: ↓ n counts only the rows that are not hidden', async () => {
  const marks: Record<number, string> = { 21: '~' }
  for (let n = 2; n <= 40; n += 2) marks[n] = 'x'
  expect(await partRead(rowsUpTo(40, marks), 5, false)).toEqual(['● Task 21', '□ Task 1', '□ Task 3', '□ Task 5', '↓ 16 more'])
})

// Two lists at the width of the control limit: "Tasks" with 40 rows, in view, and "Review notes".
function twoLists(on: On, marks: Record<number, string>) {
  return engine(on, { [`${BAND}/a.md`]: rowsUpTo(40, marks), [`${BAND}/b.md`]: REVIEW })
}
const thirtyEightDone = () => {
  const marks: Record<number, string> = { 39: '~' }
  for (let n = 1; n <= 38; n++) marks[n] = 'x'
  return marks
}

test('C34: 34 columns, two lists, 38 of 40 rows done: the top line has 34 cells with the name, the count, +1, the arrow alone, and both corners', async ($, on) => {
  twoLists(on, thirtyEightDone())
  await started($)
  const ui = await $.ui.mount(band(8, 34))
  const lines = await frameOf(ui, 34)
  expect(lines).toEqual([`╭─ Tasks 38/40 ── +1 ${'─'.repeat(8)} ▸ ─╮`, sideOf('● Task 39', 34), sideOf('□ Task 40', 34), bottomOf(34)])
  expect(lines.map(line => cells(line))).toEqual([34, 34, 34, 34])
  await ui.unmount()
})

test('C34: 34 columns, the same two lists with 40 open rows: each row, and the last line is the bottom border', async ($, on) => {
  twoLists(on, { 39: '~' })
  await started($)
  const ui = await $.ui.mount(band(8, 34))
  const lines = await frameOf(ui, 34)
  expect(lines[0]).toBe(`╭─ Tasks 0/40 ── +1 ${'─'.repeat(9)} ▸ ─╮`)
  expect(lines.length).toBe(42)
  expect(lines.at(-1)).toBe(bottomOf(34))
  expect(lines.every(line => cells(line) === 34)).toBe(true)
  await ui.unmount()
})

test('C34: 33 columns, the same two lists: the same form of the top line', async ($, on) => {
  twoLists(on, thirtyEightDone())
  await started($)
  const ui = await $.ui.mount(band(8, 33))
  expect(await frameOf(ui, 33)).toEqual([`╭─ Tasks 38/40 ── +1 ${'─'.repeat(7)} ▸ ─╮`, sideOf('● Task 39', 33), sideOf('□ Task 40', 33), bottomOf(33)])
  await ui.unmount()
})

test('C34: 37 columns, the same two lists: the counts and +1 need 1 cell more than the whole control leaves, so the control is the arrow alone', async ($, on) => {
  twoLists(on, thirtyEightDone())
  await started($)
  const ui = await $.ui.mount(band(8, 37))
  expect((await frameOf(ui, 37))[0]).toBe(`╭─ Tasks 38/40 ── +1 ${'─'.repeat(11)} ▸ ─╮`)
  await ui.unmount()
})

test('C34: 38 and 39 columns, the same two lists: the whole control would leave no character of the name in view, so the control is the arrow alone', async ($, on) => {
  twoLists(on, thirtyEightDone())
  await started($)
  for (const [columns, fill] of [[38, 12], [39, 13]] as const) {
    const ui = await $.ui.mount(band(8, columns))
    expect((await frameOf(ui, columns))[0]).toBe(`╭─ Tasks 38/40 ── +1 ${'─'.repeat(fill)} ▸ ─╮`)
    await ui.unmount()
  }
})

test('C34: 40 columns, the same two lists: the whole control leaves "T…" of the name in view and shows', async ($, on) => {
  twoLists(on, thirtyEightDone())
  await started($)
  const ui = await $.ui.mount(band(8, 40))
  expect((await frameOf(ui, 40))[0]).toBe('╭─ T… 38/40 ── +1 ── ▸ Show completed ─╮')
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
const Q4_FRAMES: Record<number, string[]> = {
  60: [
    '│ ● T1 The new rules in int…  q4-builder-pl…  claude-opus… │',
    '│   □ Review                  q4-reviewer     gpt-6.3-ast… │',
    '│ □ T3 Trials of the new ru…  q4-trial        deepseek-v4… │',
    '│ ✔ T2 The new pull request…  q4-builder-pr   claude-opus… │',
  ],
  80: [
    '│ ● T1 The new rules in interr…  in-progress  q4-builder-plan  claude-opus-5-6 │',
    '│   □ Review                     to-do        q4-reviewer      gpt-6.3-astra   │',
    '│ □ T3 Trials of the new rules…  to-do        q4-trial         deepseek-v4-pro │',
    '│ ✔ T2 The new pull request bo…  done         q4-builder-pr    claude-opus-5-6 │',
  ],
  88: [
    '│ ● T1 The new rules in i…  in-progress  q4-builder-plan  claude-opus-5-6  Claude Code │',
    '│   □ Review                to-do        q4-reviewer      gpt-6.3-astra    Codex       │',
    '│ □ T3 Trials of the new …  to-do        q4-trial         deepseek-v4-pro  Pi          │',
    '│ ✔ T2 The new pull reque…  done         q4-builder-pr    claude-opus-5-6  Claude Code │',
  ],
  100: [
    '│ ● T1 The new rules in interrogate a…  in-progress  q4-builder-plan  claude-opus-5-6  Claude Code │',
    '│   □ Review                            to-do        q4-reviewer      gpt-6.3-astra    Codex       │',
    '│ □ T3 Trials of the new rules on rea…  to-do        q4-trial         deepseek-v4-pro  Pi          │',
    '│ ✔ T2 The new pull request body and …  done         q4-builder-pr    claude-opus-5-6  Claude Code │',
  ],
}
// The rows of the plan as the section `## Tasks` of a plan document.
const planWith = (lines: string) => lines.replace(/^# .*$/m, '## Tasks')

test('Q6 R1: the text after the last comma of the group is the harness; the note for the box above a dialog has no harness', async ($, on) => {
  const notes = ['q4-reviewer (gpt-6.3-astra, Codex)', 'q4-builder (claude-opus-5-6)', 'a (b, c, Pi)', 'a, b', '(gpt, Pi)', 'a (gpt, )']
  const rows = parse('/l.md', 'l.md', notes.map(note => `- [ ] t :: ${note}`).join('\n'))?.rows ?? []
  expect(rows.map(row => [row.agent, row.model, row.harness, row.note])).toEqual([
    ['q4-reviewer', 'gpt-6.3-astra', 'Codex', 'q4-reviewer (gpt-6.3-astra)'],
    ['q4-builder', 'claude-opus-5-6', '', 'q4-builder (claude-opus-5-6)'],
    ['a', 'b, c', 'Pi', 'a (b, c)'],
    ['a, b', '', '', 'a, b'],
    ['', 'gpt', 'Pi', '(gpt)'],
    ['a', 'gpt', '', 'a (gpt)'],
  ])
  engine(on, { [`${BAND}/q4.md`]: Q4 })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect((await linesOf(ui)).slice(1)).toEqual([
      '● T1 The new rules in interrogate and dispa…  q4-builder-plan (claude-opus-5-6)',
      '  □ Review  q4-reviewer (gpt-6.3-astra)',
      '□ T3 Trials of the new rules on real cases  q4-trial (deepseek-v4-pro)',
      '✔ T2 The new pull request body and its script  q4-builder-pr (claude-opus-5-6)',
    ])
    await ui.unmount()
  }
})

test('Q6 R2: a list with no agent has the column Status, as wide as "in-progress"', async ($, on) => {
  const lines = await frameFor($, on, '# S\n- [ ] One\n- [~] Two\n- [x] Three\n- [X] Four\n', 60)
  expect(lines.slice(1, -1)).toEqual([
    sideOf('● Two'.padEnd(45) + 'in-progress', 60),
    sideOf('□ One'.padEnd(45) + 'to-do', 60),
    sideOf('✔ Three'.padEnd(45) + 'done', 60),
    sideOf('✔ Four'.padEnd(45) + 'done', 60),
  ])
})

test('Q6 R3: the rows of Q4 at 60, 80, 88 and 100 columns, in the band and in the plan table; Harness goes below 88 columns, and Status below 75', async ($, on) => {
  const { seen } = engine(on, { [`${BAND}/list.md`]: `# Q4\nplan: ${PLAN_PATH}\n`, [PLAN_PATH]: planWith(Q4) })
  await started($)
  for (const columns of [60, 80, 88, 100]) {
    const { ui, rows } = await drawPlan($, seen, planWith(Q4), columns - 4)
    expect([columns, rows.text]).toEqual([columns, (Q4_FRAMES[columns] as string[]).map(line => line.slice(2, -2))])
    const table = await tableOf(ui, columns - 4)
    // The table keeps the sequence of the plan: T2 is before T3.
    expect([columns, inOrder(table.text, [1, 2, 4, 3])]).toEqual([columns, rows.text])
    expect([columns, inOrder(table.paint, [1, 2, 4, 3])]).toEqual([columns, rows.paint])
    await ui.unmount()
  }
  for (const [columns, hasStatus, hasHarness] of [[88, true, true], [87, true, false], [75, true, false], [74, false, false]] as const) {
    const ui = await $.ui.mount(band(15, columns))
    const lines = (await frameOf(ui, columns)).join('\n')
    expect([columns, lines.includes('in-progress'), lines.includes('Claude Code')]).toEqual([columns, hasStatus, hasHarness])
    await ui.unmount()
  }
})

test('Q6 R3: a list with no harness has no column Harness', async ($, on) => {
  const lines = await frameFor($, on, '# N\n- [ ] One :: builder (gpt-6.3-astra)\n', 100)
  expect(lines[1]).toBe(sideOf('□ One'.padEnd(61) + 'to-do        builder  gpt-6.3-astra', 100))
})

test('Q6 R4: no word of the header of a plan table is cut, also with each harness "Pi" and short models; the band has no header', async ($, on) => {
  const plan = '## Tasks\n- [ ] One :: a (gpt, Pi)\n- [ ] Two :: b (opus, Pi)\n'
  const { ui, rows } = await tableAndBand($, on, plan, 80)
  expect((await tableOf(ui, 80)).text).toEqual([
    '  Task'.padEnd(80 - 13 - 7 - 7 - 9) + '  Status       Agent  Model  Harness',
    '□ One'.padEnd(80 - 13 - 7 - 7 - 9) + '  to-do        a      gpt    Pi     ',
    '□ Two'.padEnd(80 - 13 - 7 - 7 - 9) + '  to-do        b      opus   Pi     ',
  ])
  const texts = await ui.findAll({ type: 'Text' })
  for (const word of ['Task', 'Status', 'Agent', 'Model', 'Harness']) expect([word, texts.find(one => one.text === word)?.props.dimColor]).toEqual([word, true])
  expect(rows.text.map(line => line.slice(0, 5))).toEqual(['□ One', '□ Two'])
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
  engine(on, { [`${BAND}/l.md`]: ['# M', ...colors.map(([model]) => `- [ ] t :: a (${model}, Pi)`)].join('\n') })
  await started($)
  const ui = await $.ui.mount(band(50, 120))
  const props = await propsOf(ui, colors.map(([model]) => model))
  // The rows are tasks to do: a model with no color is dim.
  expect(colors.map(([model], at) => [model, props[at]?.color, props[at]?.dimColor === true])).toEqual(colors.map(([model, color]) => [model, color, color === undefined]))
  await ui.unmount()
})

test('Q6 R6: the style of each cell of a row in progress, a done row and an open row, in the band and in the plan table', async ($, on) => {
  const row = (mark: string, name: string) => `- [${mark}] ${name} :: agent (opus-5-5, Claude Code)\n- [${mark}] ${name} :: agent (jev-1.16, Pi)\n- [${mark}] ${name} :: agent (kimi, CODEX)\n`
  const plan = `## Tasks\n${row('~', 'Doing')}${row('x', 'Did')}${row(' ', 'Open')}`
  const plain = { bold: false, dim: false, struck: false }
  const orange = { ...plain, color: '#d97757' }
  const green = { ...plain, color: '#7ad67a' }
  const blue = { ...plain, color: '#3d97ff' }
  const bold = { ...plain, bold: true }
  const struck = { ...plain, struck: true }
  const yellow = { ...plain, color: 'warning', bold: true }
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
    rowOf(['●', 'Doing', 'in-progress', 'agent', 'opus-5-5', 'Claude Code'], [yellow, bold, yellow, plain, orange, orange]),
    rowOf(['●', 'Doing', 'in-progress', 'agent', 'jev-1.16', 'Pi'], [yellow, bold, yellow, plain, plain, plain]),
    rowOf(['●', 'Doing', 'in-progress', 'agent', 'kimi', 'CODEX'], [yellow, bold, yellow, plain, blue, green]),
    rowOf(['✔', 'Did', 'done', 'agent', 'opus-5-5', 'Claude Code'], [teal, struck, teal, dim, orange, orange]),
    rowOf(['✔', 'Did', 'done', 'agent', 'jev-1.16', 'Pi'], [teal, struck, teal, dim, dim, dim]),
    rowOf(['✔', 'Did', 'done', 'agent', 'kimi', 'CODEX'], [teal, struck, teal, dim, blue, green]),
    rowOf(['□', 'Open', 'to-do', 'agent', 'opus-5-5', 'Claude Code'], [dim, dim, dim, dim, orange, orange]),
    rowOf(['□', 'Open', 'to-do', 'agent', 'jev-1.16', 'Pi'], [dim, dim, dim, dim, dim, dim]),
    rowOf(['□', 'Open', 'to-do', 'agent', 'kimi', 'CODEX'], [dim, dim, dim, dim, blue, green]),
  ]
  const { ui } = await tableAndBand($, on, plan, 90)
  expect(boxesOf(await ui.drawn(), /^task \d+$/).map(cellsIn)).toEqual(expected)
  await ui.unmount()
  const bandUi = await $.ui.mount(band(15, 94))
  await expand(bandUi)
  expect((((await bandUi.drawn()) as Node).children ?? []).slice(1, -1).map(cellsIn)).toEqual([...expected.slice(0, 3), ...expected.slice(6), ...expected.slice(3, 6)])
  await bandUi.unmount()
})

test('Q6 R4: a plan table of 24 or 25 cells, where half of the view holds "Agent" and "Model", cuts neither word; below 24 cells the model gives its cells first', async ($, on) => {
  const plan = '## Tasks\n- [~] Build :: builder (opus-5-5, Pi)\n  - [ ] Review :: reviewer (gpt-6, Codex)\n'
  const { ui: first, seen } = await tableAndBand($, on, plan, 24)
  await first.unmount()
  for (const [width, lines] of [
    [25, ['  Task       Agent  Model', '● Build      buil…  opus…', '  □ Review   revi…  gpt-6']],
    [24, ['  Task      Agent  Model', '● Build     buil…  opus…', '  □ Review  revi…  gpt-6']],
    [23, ['  Task      Agent  Mod…', '● Build     buil…  opu…', '  □ Review  revi…  gpt…']],
  ] as const) {
    const { ui } = await drawPlan($, seen, plan, width)
    expect([width, (await tableOf(ui, width)).text]).toEqual([width, lines])
    await ui.unmount()
  }
})

test('Q6 R3: in a list with no agent, the model takes half of the view, with no gap for an agent column', async ($, on) => {
  const { ui, rows } = await tableAndBand($, on, '## Tasks\n- [~] Build :: (claude-opus-5-6)\n- [ ] Check :: (claude-opus-5-5)\n', 32)
  const lines = ['● Build          claude-opus-5-6', '□ Check          claude-opus-5-5']
  expect(rows.text).toEqual(lines)
  expect((await tableOf(ui, 32)).text).toEqual(['  Task           Model          ', ...lines])
  await ui.unmount()
})

test('Q6 R3: in a view of 14 cells, the indent of a nested row stays in the task column: each column starts at the same cell in each row', async ($, on) => {
  const plan = '## Tasks\n- [~] Parent :: builder (opus-5-5, Pi)\n  - [ ] Review :: reviewer (gpt-6, Codex)\n    - [ ] Fix :: builder (opus-5-5, Pi)\n'
  const { ui, rows } = await tableAndBand($, on, plan, 14)
  // The task column has 5 cells: the row of the second level has 3 cells of indent, the mark and a space.
  const lines = ['● Pa…  bu…  o…', '  □ …  re…  g…', '   □   bu…  o…']
  expect(rows.text).toEqual(lines)
  expect((await tableOf(ui, 14)).text.slice(1)).toEqual(lines)
  await ui.unmount()
})

// The plan Q7: the scene of the list "Dispatch" at 107 columns. The frames are the sketches of the plan.
const DISPATCH = [
  '# Dispatch',
  '- [x] Q1 Settled',
  '    plan: @Q6@',
  '- [x] Q2 Settled',
  '- [x] Q3 Settled',
  '- [~] Q4 More trust in agents: building :: q4-agent-trust (claude-opus-5-6, Claude Code)',
  '    > The words of the person.',
  '    plan: @Q4@',
  '- [ ] Q5 Orchestration skill as the third skill',
  '    plan: @Q6@',
  '- [~] Q6 Task columns, status and model colors: building :: q6-task-columns (claude-opus-5-6, Claude Code)',
  '    plan: @Q6@',
].join('\n').replaceAll('@Q4@', '/plans/q4.md').replaceAll('@Q6@', '/plans/q6.md')
const Q4_TASKS = [
  '# Plan: Q4', '- [ ] Not in the section', '## Tasks',
  '- [x] T1 The new rules in interrogate, dispatch and more :: q4-builder-plan (claude-opus-5-6, Claude Code)',
  '  - [ ] Review :: q4-reviewer (gpt-6.3-astra, Codex)',
  '- [x] T2 The new pull request body: skill, helper and more :: q4-builder-pr (claude-opus-5-6, Claude Code)',
  '  - [x] Review :: q4-reviewer (gpt-6.3-astra, Codex)',
  '- [~] T3 Three trials of the new rules on real cases :: q4-trial-plan, q4-trial-pr, q4-trial-ci (claude-opus-5-6, Claude Code)',
  '## Delivery', '- [ ] Not in the section',
].join('\n')
const Q6_TASKS = '## Tasks\n- [ ] T1 The new columns and colors in the band :: q6-builder (claude-opus-5-6, Claude Code)\n'
const DISPATCH_ROWS = [
  '│ ● Q4 More trust in agents: building          in-progress  q4-agent-trust   claude-opus-5-6  Claude Code │',
  '│   ✔ T1 The new rules in interrogate, dispa…  done         q4-builder-plan  claude-opus-5-6  Claude Code │',
  '│     □ Review                                 to-do        q4-reviewer      gpt-6.3-astra    Codex       │',
  '│   ● T3 Three trials of the new rules on re…  in-progress  q4-trial-plan    claude-opus-5-6  Claude Code │',
  '│                                                           q4-trial-pr      claude-opus-5-6  Claude Code │',
  '│                                                           q4-trial-ci      claude-opus-5-6  Claude Code │',
  '│ ● Q6 Task columns, status and model colors…  in-progress  q6-task-columns  claude-opus-5-6  Claude Code │',
  '│   □ T1 The new columns and colors in the b…  to-do        q6-builder       claude-opus-5-6  Claude Code │',
  '│ □ Q5 Orchestration skill as the third skill  to-do                                                      │',
]
const DISPATCH_FILES = { [`${BAND}/0-dispatch.md`]: DISPATCH, '/plans/q4.md': Q4_TASKS, '/plans/q6.md': Q6_TASKS }

test('Q7 R1, R4, R8: at 107 columns, the open tasks of each request in progress show below its row, with one line for each agent; the count has only the requests', async ($, on) => {
  engine(on, DISPATCH_FILES)
  await started($)
  const ui = await $.ui.mount(band(10, 107))
  expect(await frameOf(ui, 107)).toEqual([frameTop('Dispatch 3/6', SHOW, 107), ...DISPATCH_ROWS, bottomOf(107)])
  // A done request shows its row alone, and the done tasks of a request in progress show.
  await ui.press({ key: 'completed' })
  const all = (await frameOf(ui, 107)).slice(1, -1).map(line => line.slice(2, 14).trimEnd())
  expect(all).toEqual([
    '● Q4 More tr', '  ✔ T1 The n', '    □ Review', '  ● T3 Three', '', '', '  ✔ T2 The n', '    ✔ Review', '● Q6 Task co', '  □ T1 The n',
    '□ Q5 Orchest', '✔ Q1 Settled', '✔ Q2 Settled', '✔ Q3 Settled',
  ])
  await ui.unmount()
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
    '/plans/deep.md': '## Tasks\n- [ ] T1\n    plan: /plans/q6.md\n  - [ ] T2\n',
  })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  expect((await frameOf(ui, 56)).slice(1, -1)).toEqual(['● A', '● B', '● C', '● D', '  ● E', '    □ T1', '      □ T2', '  □ F'].map(line => taskOf(line, 56)))
  await ui.unmount()
})

test('Q7 R2, R4: a changed mark in a plan shows at the next read; the list ends when each request is done, and stays while a request is in progress', async ($, on) => {
  const list = `${BAND}/list.md`
  const { seen, clock } = engine(on, { [list]: '# L\n- [~] A\n    plan: /plans/a.md\n', '/plans/a.md': '## Tasks\n- [ ] T1\n- [ ] T2\n' })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  const lines = async () => (await frameOf(ui, 56)).slice(1, -1)
  expect(await lines()).toEqual([taskOf('● A', 56), taskOf('  □ T1', 56), taskOf('  □ T2', 56)])
  seen.files['/plans/a.md'] = '## Tasks\n- [x] T1\n- [~] T2\n'
  await clock.advance(1000)
  expect(await lines()).toEqual([taskOf('● A', 56), taskOf('  ● T2', 56)])
  seen.files['/plans/a.md'] = '## Tasks\n- [x] T1\n- [x] T2\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 56)).toEqual([frameTop('L 0/1', SHOW, 56), taskOf('● A', 56), bottomOf(56)])
  seen.files['/plans/a.md'] = '## Tasks\n- [ ] T1\n'
  seen.files[list] = '# L\n- [x] A\n    plan: /plans/a.md\n'
  await clock.advance(1000)
  expect(await frameOf(ui, 56)).toEqual([])
  await ui.unmount()
})

test('Q7 R3: a done row stays while a row below it at a deeper level is not done, in a list file and in a list that names a plan', async ($, on) => {
  const rows = '- [x] A\n  - [x] A1\n    - [ ] A2\n  - [x] A3\n- [x] B\n- [ ] C\n  - [x] C1\n'
  engine(on, { [`${BAND}/a.md`]: `# A\n${rows}`, [`${BAND}/b.md`]: '# B\nplan: /plans/b.md\n', '/plans/b.md': `## Tasks\n${rows}` })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  const shown = ['✔ A', '  ✔ A1', '    □ A2', '□ C'].map(line => taskOf(line, 56))
  expect((await frameOf(ui, 56)).slice(1, -1)).toEqual(shown)
  await ui.press({ key: `${BAND}/b.md` })
  expect((await frameOf(ui, 56)).slice(1, -1)).toEqual(shown)
  await ui.unmount()
})

test('Q7 R5, R8: the box above a dialog shows the rows of the list file with the names in one text, without the rows of their plans; a list that names a plan shows its tasks', async ($, on) => {
  const { seen, clock } = engine(on, {
    [`${BAND}/a.md`]: '# A\n- [~] One :: x, y (gpt, Pi)\n    plan: /plans/b.md\n- [ ] Two\n',
    '/plans/b.md': '## Tasks\n- [ ] T1 :: x, y (gpt, Pi)\n',
  })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['A 0/2', '● One  x, y (gpt)', '□ Two'])
    await ui.unmount()
  }
  delete seen.files[`${BAND}/a.md`]
  seen.files[`${BAND}/b.md`] = '# B\nplan: /plans/b.md\n'
  await clock.advance(1000)
  const ui = await $.ui.mount(QUESTION)
  expect(await linesOf(ui)).toEqual(['B 0/1', '□ T1  x, y (gpt)'])
  await ui.unmount()
})

test('Q7 R8: one line for each agent in the band and in the plan table: only the first has the mark, the task and the status; in a done row and in a row to do, the agent and the harness are dim in each line', async ($, on) => {
  const plan = '## Tasks\n- [x] Did :: a-one, a-two (opus-5-5, Pi)\n  - [ ] Wait :: b-one, b-two (jev-1.16, Pi)\n'
  const { ui, rows } = await tableAndBand($, on, plan, 70)
  const line = (task: string, status: string, agent: string, model: string) => `${task.padEnd(36)}  ${status.padEnd(11)}  ${agent}  ${model.padEnd(8)}  Pi`
  expect(rows.text).toEqual([
    line('✔ Did', 'done', 'a-one', 'opus-5-5'), line('', '', 'a-two', 'opus-5-5'),
    line('  □ Wait', 'to-do', 'b-one', 'jev-1.16'), line('', '', 'b-two', 'jev-1.16'),
  ])
  const table = await tableOf(ui, 70)
  // The header word "Harness" makes that column wider in the table.
  expect(table.text.slice(1).map(one => one.replace(/ +/g, ' ').trim())).toEqual(rows.text.map(one => one.replace(/ +/g, ' ').trim()))
  const texts = await ui.findAll({ type: 'Text' })
  const dims = (text: string) => texts.filter(one => one.text === text).map(one => one.props.dimColor === true)
  expect([dims('a-one'), dims('a-two'), dims('b-two'), dims('jev-1.16'), dims('Pi')]).toEqual([[true], [true], [true], [true, true], [true, true, true, true]])
  expect(texts.filter(one => one.text === 'opus-5-5').map(one => one.props.color)).toEqual(['#d97757', '#d97757'])
  await ui.unmount()
})

test('Q7 R8: the lines of the agents are no tasks: the counts of the name, of the tool show and of "in-progress" do not count them', async ($, on) => {
  const text = '- [~] One :: a, b, c (gpt, Pi)\n- [~] Two :: d, e (gpt, Pi)\n- [x] Three :: f, g (gpt, Pi)\n'
  engine(on, { [`${BAND}/l.md`]: `# L\n${text}` })
  await started($)
  const ui = await $.ui.mount(band(30, 80))
  expect(await namesOf(ui)).toEqual(['L 1/3'])
  await ui.unmount()
  expect(planTasks(`## Tasks\n${text}`)).toEqual({ tasks: 3, open: 2 })
  expect(partIn(text, 2, false).at(-1)).toBe('↓ 4 more, 1 in-progress')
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

test('Q9 R1, R2: a model of a company with a gradient has 4 groups of letters, in the band and in the plan table, in each state', async ($, on) => {
  const plan = ['## Tasks', ...GRADIENTS.map(([model], at) => `- [${' x~'[at % 3]}] t :: a (${model}, Pi)`)].join('\n')
  const { ui } = await tableAndBand($, on, plan, 90)
  const expected = GRADIENTS.map(([, groups]) => groups)
  expect(boxesOf(await ui.drawn(), /^task \d+$/).flatMap(gradientsOf)).toEqual(expected)
  // A company color is never dim.
  const models = (await ui.findAll({ type: 'Text' })).filter(one => GRADIENTS.some(([model]) => model === one.text))
  expect(models.map(one => [one.text, one.props.dimColor === true])).toEqual(GRADIENTS.map(([model]) => [model, false]))
  await ui.unmount()
  const bandUi = await $.ui.mount(band(15, 94))
  await expand(bandUi)
  // The rows in progress, the open rows, the done rows.
  expect(gradientsOf(await bandUi.drawn())).toEqual([2, 5, 8, 0, 3, 6, 9, 1, 4, 7].map(at => expected[at]))
  await bandUi.unmount()
})

test('Q9 R2: a cut name with a gradient keeps the groups of the whole name, and its column keeps its width', async ($, on) => {
  engine(on, { [`${BAND}/l.md`]: '# L\n- [ ] One :: agent (gemini-4-argon, Pi)\n- [ ] Two :: agent (jev-1.16-long-x, Pi)\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 40))
  expect((await frameOf(ui, 40)).slice(1, 3)).toEqual([
    sideOf('□ One'.padEnd(16) + '  agent  gemini-4-a…', 40), sideOf('□ Two'.padEnd(16) + '  agent  jev-1.16-l…', 40),
  ])
  expect(gradientsOf(await ui.drawn())).toEqual([[['gemi', '#4c95ff'], ['ni-', '#898ae8'], ['4-ar', '#bd7fbc'], ['gon', '#e8747d']]])
  await ui.unmount()
})

test('Q9 R3: only the whole name "Claude Code" or "Codex", in any case, gives a harness a color', async ($, on) => {
  const colors: [string, string | undefined][] = [
    ['Claude Code', '#d97757'], ['claude code', '#d97757'], ['Codex', '#7ad67a'], ['codex', '#7ad67a'],
    ['Pi', undefined], ['Cursor', undefined], ['OpenCode', undefined], ['Grok', undefined], ['Codex 2', undefined],
  ]
  engine(on, { [`${BAND}/l.md`]: ['# L', ...colors.map(([harness]) => `- [ ] t :: a (gpt, ${harness})`)].join('\n') })
  await started($)
  const ui = await $.ui.mount(band(15, 120))
  const props = await propsOf(ui, colors.map(([harness]) => harness))
  expect(colors.map(([harness], at) => [harness, props[at]?.color, props[at]?.dimColor === true])).toEqual(colors.map(([harness, color]) => [harness, color, color === undefined]))
  await ui.unmount()
})

test('Q9 R7: an added line of a task in progress is not dim, and an added line of a task to do or of a done task is', async ($, on) => {
  const plan = '## Tasks\n- [~] Now :: a-one, a-two (jev-1.16, Pi)\n- [ ] Next :: b-one, b-two (jev-1.16, Pi)\n- [x] Past :: c-one, c-two (jev-1.16, Pi)\n'
  const { ui } = await tableAndBand($, on, plan, 80)
  const isDim = async (one: { findAll: Band['findAll'] }) => {
    const texts = (await one.findAll({ type: 'Text' })).filter(text => /^(?:[abc]-(?:one|two)|jev-1\.16|Pi)$/.test(text.text))
    return texts.map(text => [text.text, text.props.dimColor === true])
  }
  const expected = [['a', false], ['b', true], ['c', true]].flatMap(([name, dim]) => ['one', 'two'].flatMap(n => [[`${name}-${n}`, dim], ['jev-1.16', dim], ['Pi', dim]]))
  expect(await isDim(ui as never)).toEqual(expected)
  await ui.unmount()
  const bandUi = await $.ui.mount(band(15, 84))
  await expand(bandUi)
  expect(await isDim(bandUi)).toEqual(expected)
  await bandUi.unmount()
})

// The plan Q10: the order of the rows by state, and the state on hold.
const Q10 = '# Dispatch\n- [-] Q5 Skill\n- [~] Q9 Colors\n- [x] Q1 Icon\n- [ ] Q12 Example\n- [~] Q10 Order\n- [x] Q2 Setup\n- [ ] Q13 Second\n- [-] Q6 Later\n'

test('Q10 R1: the rows are in the groups in progress, to do, done and on hold; the rows of a group keep the sequence of the file', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: Q10 })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  const rows = async () => (await frameOf(ui, 56)).slice(1, -1)
  const open = ['● Q9 Colors', '● Q10 Order', '□ Q12 Example', '□ Q13 Second']
  expect(await rows()).toEqual([...open, '– Q5 Skill', '– Q6 Later'].map(task56))
  await ui.press({ key: 'completed' })
  expect(await rows()).toEqual([...open, '✔ Q1 Icon', '✔ Q2 Setup', '– Q5 Skill', '– Q6 Later'].map(task56))
  await ui.unmount()
})

test('Q10 R2, R3: a row and the rows below it move together, by the state of the group; the rows below a row have the same order', async ($, on) => {
  const text = [
    '# L',
    // On hold, also with a review in progress.
    '- [-] Hold', '  - [~] Hold review',
    // Done: each row is done.
    '- [x] Done', '  - [x] Done review',
    // To do: no row is in progress or done.
    '- [ ] Open', '  - [-] Open b', '  - [ ] Open a',
    // In progress: a done row with an open review, an open row with a done row below it, an open row with a row in progress below it.
    '- [x] Built', '  - [ ] Built review',
    '- [ ] Part', '  - [ ] Part b', '  - [x] Part c', '  - [~] Part a', '    - [x] Deep b', '    - [ ] Deep a',
  ].join('\n')
  engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(30, 56))
  await expand(ui)
  expect((await frameOf(ui, 56)).slice(1, -1)).toEqual([
    '✔ Built', '  □ Built review',
    '□ Part', '  ● Part a', '    □ Deep a', '    ✔ Deep b', '  □ Part b', '  ✔ Part c',
    '□ Open', '  □ Open a', '  – Open b',
    '✔ Done', '  ✔ Done review',
    '– Hold', '  ● Hold review',
  ].map(task56))
  await ui.unmount()
})

test('Q10 R3: a first subrow that skips a level stays below its own row, and the done row after it stays hidden', async ($, on) => {
  engine(on, { [`${BAND}/list.md`]: '# Work\n- [~] Release\n    - [-] Check docs\n  - [x] Build\n  - [~] Test\n- [ ] Publish\n' })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  const rows = async () => (await frameOf(ui, 56)).slice(1, -1)
  expect(await rows()).toEqual(['● Release', '    – Check docs', '  ● Test', '□ Publish'].map(task56))
  await ui.press({ key: 'completed' })
  expect(await rows()).toEqual(['● Release', '    – Check docs', '  ● Test', '  ✔ Build', '□ Publish'].map(task56))
  await ui.unmount()
})

test('Q10 R4: a list that names a plan, nested tasks and the box above a dialog have the order; the plan table keeps the sequence of the plan', async ($, on) => {
  const plan = '## Tasks\n- [-] T1 Docs\n- [ ] T2 Harness\n- [~] T3 Gradient\n'
  const { ui, rows, seen, clock } = await tableAndBand($, on, plan, 52)
  expect(rows.text).toEqual(['● T3 Gradient', '□ T2 Harness', '– T1 Docs'].map(line => task56(line).slice(2, -2)))
  expect((await tableOf(ui, 52)).text.slice(1)).toEqual(['– T1 Docs', '□ T2 Harness', '● T3 Gradient'].map(line => task56(line).slice(2, -2)))
  await ui.unmount()
  for (const dialog of DIALOGS) {
    const box = await $.ui.mount(dialog)
    expect(await linesOf(box)).toEqual(['Plan list 0/3', '● T3 Gradient', '□ T2 Harness', '– T1 Docs'])
    await box.unmount()
  }
  seen.files[`${BAND}/list.md`] = `# L\n- [ ] Next\n- [~] Now\n    plan: ${PLAN_PATH}\n`
  await clock.advance(1000)
  const nested = await $.ui.mount(band(15, 56))
  expect((await frameOf(nested, 56)).slice(1, -1)).toEqual(['● Now', '  ● T3 Gradient', '  □ T2 Harness', '  – T1 Docs', '□ Next'].map(task56))
  await nested.unmount()
})

test('Q10 R5: a row on hold is dim, also its added agent lines; it counts as not done, keeps the list open, and shows no tasks of its plan', async ($, on) => {
  engine(on, {
    [`${BAND}/list.md`]: '# L\n- [x] Did\n- [-] Later :: a-one, a-two (jev-1.16, Pi)\n    plan: /plans/q6.md\n',
    '/plans/q6.md': Q6_TASKS,
  })
  await started($)
  const ui = await $.ui.mount(band(15, 80))
  const row = (task: string, status: string, agent: string) => sideOf(`${task.padEnd(76 - 13 - 7 - 10 - 4)}  ${status.padEnd(11)}  ${agent}  jev-1.16  Pi`, 80)
  expect(await frameOf(ui, 80)).toEqual([frameTop('L 1/2', SHOW, 80), row('– Later', 'on-hold', 'a-one'), row('', '', 'a-two'), bottomOf(80)])
  const texts = (await ui.findAll({ type: 'Text' })).filter(one => ['–', 'Later', 'on-hold', 'a-one', 'a-two', 'jev-1.16', 'Pi'].includes(one.text))
  expect(texts.map(one => [one.text, one.props.dimColor === true, one.props.color, one.props.bold === true, one.props.strikethrough === true])).toEqual(
    ['–', 'Later', 'on-hold', 'a-one', 'jev-1.16', 'Pi', 'a-two', 'jev-1.16', 'Pi'].map(text => [text, true, undefined, false, false]),
  )
  await ui.unmount()
  expect(planTasks('## Tasks\n- [x] T1\n- [-] T2\n- [ ] T3\n')).toEqual({ tasks: 3, open: 2 })
})

test('Q10 R6: a changed mark moves the row and the rows below it at the next read', async ($, on) => {
  const text = '# L\n- [~] One\n  - [ ] One a\n- [ ] Two\n'
  const { seen, clock } = engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  const ui = await $.ui.mount(band(15, 56))
  const rows = async () => (await frameOf(ui, 56)).slice(1, -1)
  const before = ['● One', '  □ One a', '□ Two'].map(task56)
  expect(await rows()).toEqual(before)
  seen.files[`${BAND}/list.md`] = text.replace('[~] One', '[-] One').replace('[ ] Two', '[~] Two')
  await clock.advance(999)
  expect(await rows()).toEqual(before)
  await clock.advance(1)
  expect(await rows()).toEqual(['● Two', '– One', '  □ One a'].map(task56))
  await ui.unmount()
})

test('Q10 R7: with a task on hold whose review is in progress, the box above a dialog starts at the next task', async ($, on) => {
  const text = ['# L', '- [x] T1 :: a (gpt)', '- [-] T2 :: a (gpt)', '  - [~] Review :: b (opus)', ...['T3', 'T4', 'T5', 'T6'].map(name => `- [ ] ${name} :: a (gpt)`)].join('\n')
  engine(on, { [`${BAND}/list.md`]: text })
  await started($)
  for (const dialog of DIALOGS) {
    const ui = await $.ui.mount(dialog)
    expect(await linesOf(ui)).toEqual(['L 1/6', '□ T3  a (gpt)', '□ T4  a (gpt)', '□ T5  a (gpt)', '□ T6  a (gpt)', '↓ 3 more, 1 in-progress'])
    await ui.unmount()
  }
})

test('Q10 R8: the status texts are in-progress, to-do, done and on-hold, in the band and in the plan table', async ($, on) => {
  const { ui, rows } = await tableAndBand($, on, '## Tasks\n- [~] A\n- [ ] B\n- [x] C\n- [-] D\n', 52)
  const lines = [['● A', 'in-progress'], ['□ B', 'to-do'], ['✔ C', 'done'], ['– D', 'on-hold']].map(([task, status]) => (task as string).padEnd(41) + (status as string).padEnd(11))
  expect(rows.text).toEqual(lines)
  expect((await tableOf(ui, 52)).text.slice(1)).toEqual(lines)
  await ui.unmount()
})

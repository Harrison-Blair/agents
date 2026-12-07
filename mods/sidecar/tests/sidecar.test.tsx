import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { register } from '../hooks/register.tsx'

const FOLDER = '/home/u/.claude/sidecar/-home-u-app'
const PLAN = `${FOLDER}/plan.md`
const NOTES = `${FOLDER}/notes.md`
const SHOW = 'mcp__sidecar__show'

function pane(bodyColumns: number) {
  return {
    plugin: 'sidecar', surface: 'terminal', component: 'Pane', requestId: 'sidecar',
    props: {
      title: 'Sidecar', isFocused: false, bodyColumns, placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 }, view: {},
    },
  } as const
}

// The model calls the tool.
function show($: Engine, path: string, title: string) {
  return $.tool.run({ tool: SHOW, tool_use_id: 'call', path, title })
}

// The person types the command in a terminal of this width.
function command(columns: number) {
  return {
    command: 'sidecar', args: '', origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns },
  } as const
}

// The engine can give `fs.read` a path in the form of the operating system.
function nameOf(path: string) {
  return path.replace(/^.*[\\/]/, '')
}

// The ledger part of the mod at the start of an interactive session. The session has no scratchpad, so no list file:
// the folder is empty. A test moves no time, so the timer of the ledger never comes due.
function ledgerAtRest(on: On) {
  on('clock.every', () => ({ deny: 'the test moves no time' }))
  on('fs.list', () => ({ value: [] }))
}

// Stands for the engine and for the mod mermaid-render. Records what the mod asked of each.
function engine(on: On, files: Record<string, string>, isPlaced = true) {
  const seen = {
    opens: [] as unknown[], columns: [] as number[], reads: [] as string[],
    // The reason of an open that Claude Code does not place.
    reason: 'the terminal is narrow',
    // The time of the next show, and the environment of the process.
    now: new Date(2026, 11, 3, 14, 57).getTime(), env: { HOME: '/home/u' } as Record<string, string | undefined>,
    store: {} as Record<string, { value: unknown; version: number }>,
    transcript: '/home/u/.claude/projects/-home-u-app/s1.jsonl',
    // What a different session does between a read and a write of this session.
    race: () => {},
    // The answer of Claude Code to a move of the ring: a `deny` reason, or none.
    ringDeny: undefined as string | undefined,
    // What Claude Code does while the mod reads a file.
    duringRead: async () => {},
    // The entry of the pane in `$.ui.panes()`: an open puts it there (placed or waiting for room), a close takes it away.
    pane: undefined as { isPlaced: boolean; isShown: boolean } | undefined,
    // What the test does at a close of the pane.
    onClose: (_: unknown) => {},
    // What Claude Code does while mermaid-render draws the document.
    duringDraw: async () => {},
    // What Claude Code does while it opens the pane (a press asks for the keyboard).
    duringOpen: async () => {},
  }
  on('ui.focus', () => {
    return seen.ringDeny === undefined ? {} : { deny: seen.ringDeny }
  })
  on('fs.read', async (_, e) => {
    const path = Object.keys(files).find(one => nameOf(one) === nameOf(e.path)) ?? e.path
    seen.reads.push(path)
    await seen.duringRead()
    const text = files[path]
    return text === undefined ? { deny: 'no such file' } : { value: text }
  })
  on('ui.panes', () => ({ value: seen.pane ? [{ id: 'sidecar', title: 'Sidecar', isFocused: false, ...seen.pane }] : [] }))
  on('ui.close', (_, e) => {
    seen.pane = undefined
    seen.onClose(e)
    return { value: undefined }
  })
  on('ui.open', async (_, e) => {
    seen.opens.push(e)
    await seen.duringOpen()
    // An open of a pane that Claude Code holds neither places it nor brings it to the front.
    seen.pane ??= { isPlaced, isShown: isPlaced }
    return { value: isPlaced ? { isPlaced: true } : { isPlaced: false, reason: seen.reason } }
  })
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, async ($, e) => {
    const { Markdown } = $.ui.resolve(e)
    await seen.duringDraw()
    seen.columns.push(e.props.columns)
    return <Markdown text={e.props.text} />
  })
  on('tool.call', () => ({ result: {} }))
  on('clock.now', () => ({ value: seen.now }))
  ledgerAtRest(on)
  on('session.info', () => ({ value: { transcriptPath: seen.transcript } }))
  on('env.get', (_, e) => ({ value: seen.env[e.name] }))
  // The store on disk that the sessions of the person share.
  on('store.get', (_, e) => {
    const held = seen.store[e.key] ?? { value: undefined, version: 0 }
    return e.isVersioned ? held : { value: held.value }
  })
  on('store.set', (_, e) => {
    seen.race()
    const version = seen.store[e.key]?.version ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    seen.store[e.key] = { value: e.value, version: version + 1 }
    return { value: { isSet: true, version: version + 1 } }
  })
  return seen
}

test('mermaid-render draws a shown document three columns narrower than the pane', async ($, on) => {
  const seen = engine(on, { [PLAN]: '# Plan\n\nStep one.' })
  const ran = await show($, PLAN, 'Plan')
  expect(ran.result).toBe('The display area shows "Plan".')
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])

  const ui = await $.ui.mount(pane(60))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('# Plan\n\nStep one.')
  // One empty column is before the document. One empty column and the scroll bar are after it.
  expect(new Set(seen.columns)).toEqual(new Set([57]))
  // The text of the document stays out of the empty column and the column of the scroll bar.
  expect(((await ui.drawn()) as Drawn).props).toMatchObject({ paddingRight: 2 })
  expect((await partsOf(ui)).document?.props).toMatchObject({ paddingLeft: 1 })
  // One document has one tab, with its close mark.
  expect(await labelsOf(ui)).toEqual(['+', 'Plan', '✕'])
  await ui.unmount()
})

test('the tool refuses a file that the display area cannot show', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'x'.repeat(100_001), '/home/u/app/main.py': 'print()' })
  for (const [path, reason] of [
    ['plan.md', 'is not the absolute path of a .md file'],
    ['/home/u/app/main.py', 'is not the absolute path of a .md file'],
    [`${FOLDER}/gone.md`, 'cannot read'],
    [PLAN, 'has 100001 characters'],
  ] as const) {
    const ran = await show($, path, 'Plan')
    expect(ran.deny).toContain(reason)
  }
  expect(seen.opens).toEqual([])
})

type Drawn = { type: string; props?: Record<string, unknown>; hover?: unknown; children?: Drawn[] }
type Mount = { drawn: () => Promise<unknown>; find: (query: never) => Promise<unknown> }

// The parts of the pane: the tab row, then the Box that cuts the document, with the document in it.
async function partsOf(ui: Mount) {
  const [tabRow, cut, ...rest] = ((await ui.drawn()) as Drawn).children ?? []
  return { tabRow, cut, document: cut?.children?.[0], rest }
}

// The first row of the document that is in view.
async function topOf(ui: Mount) {
  return 0 - Number((await partsOf(ui)).document?.props?.marginTop)
}

// One drawn part of a line of the tab row: its first column, its text, its columns, and the props of its text.
// A Box with a width is one part of that width: Claude Code cuts the text in it. Each other character is one column,
// as each border character is.
type Part = { x: number; text: string; width: number; isBox: boolean; props: Record<string, unknown> }
function textOf(node: Drawn | string): string {
  return typeof node === 'string' ? node : (node.children ?? []).map(child => textOf(child as Drawn | string)).join('')
}
function partsOfLine(line: Drawn) {
  const parts: Part[] = []
  let x = 0
  const walk = (node: Drawn | string, props: Record<string, unknown>) => {
    if (typeof node === 'string') {
      parts.push({ x, text: node, width: [...node].length, isBox: false, props })
      x += [...node].length
      return
    }
    if (node.type === 'Box' && typeof node.props?.width === 'number') {
      const text = (node.children?.[0] ?? {}) as Drawn
      parts.push({ x, text: textOf(node), width: node.props.width, isBox: true, props: text.props ?? {} })
      x += node.props.width
      return
    }
    if (node.type === 'Box' && typeof node.props?.height === 'number' && !node.children?.length) return
    for (const child of node.children ?? []) walk(child as Drawn | string, node.type === 'Text' ? node.props ?? {} : props)
  }
  walk(line, {})
  return { parts, columns: x }
}

// The four lines of the tab row as drawn: the bar, the top borders, the titles, the bottom borders.
async function linesOf(ui: { find: (query: { type: string; in: string }) => Promise<unknown> }) {
  const root = (await ui.find({ type: 'Box', in: 'tab-row' })) as Drawn
  return (root.children ?? []).map(line => partsOfLine(line as Drawn))
}

// The marks of the tabs from the left: "+", each title, and each close mark.
async function labelsOf(ui: Mount) {
  const [, , titles] = await linesOf(ui as never)
  return (titles?.parts ?? []).filter(part => part.isBox || /^(\+|✕)$/.test(part.text)).map(part => part.text.trim())
}

// Waits until the work of each post before it has ended. The mod handles the posts one at a time, and it ignores this
// post, so the post ends after that work. The kit ends an act early when a hook of the test reads the drawing during
// the work of the act, so a read right after a press can see the middle of the press work.
async function settled(ui: Mount) {
  await (ui as unknown as { post: (data: object, scope: { in: string }) => Promise<void> }).post({}, { in: 'tab-row' })
}

// A press with the left button at a column of the line of the titles.
async function pressAt(ui: Mount, x: number, y = 2) {
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x, y, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x, y, button: 'left', in: 'tab-row' })
}

// A press on the "+" tab ('pick'), on the title of a tab (its path), or on its close mark ('close ' and its path),
// at the column where the tab row draws it.
async function press(ui: Mount, key: string) {
  const [, , titles] = await linesOf(ui as never)
  const parts = titles?.parts ?? []
  const row = (await (ui as never as { find: (query: object) => Promise<Drawn> }).find({ type: 'Client', key: 'tab-row' }))
  const tabs = ((row.props?.props ?? {}) as { tabs: { path: string }[] }).tabs
  if (key === 'pick') return pressAt(ui, (parts.find(part => part.text === '+') as Part).x)
  const index = tabs.findIndex(tab => tab.path === key.replace(/^close /, ''))
  if (index < 0) throw new Error(`no tab in the row for ${key}`)
  const title = parts.filter(part => part.isBox)[index] as Part
  if (!key.startsWith('close ')) return pressAt(ui, title.x)
  return pressAt(ui, (parts.find(part => part.x > title.x && part.text === '✕') as Part).x)
}

// The pane with a window of 20 rows, after the ruler measured a document of `rows` rows.
// The tab row has 4 rows of the window. The document has the other 16 rows.
async function measured($: Engine, rows: number) {
  const ui = await $.ui.mount(pane(60))
  await ui.post({ rows }, { in: 'pane-ruler' })
  return ui
}

// The wheel or a scroll key asks Claude Code to move the window of the pane by `by` rows.
// A document that does not fit gives the pane 21 rows. Only the wheel gives the cell of the pointer.
function scroll($: Engine, by: number, from: 'wheel' | 'key' = 'wheel') {
  return $.ui.scroll({
    component: 'Pane', requestId: 'sidecar', offset: by > 0 ? 1 : 0, by, bodyRows: 20, contentRows: 21,
    origin: { kind: 'person' }, ...(from === 'wheel' ? { pointer: { row: 10, column: 5 } } : {}),
  })
}

test('the tab area stays at the first rows of the pane, and the document moves below it', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  const moved: unknown[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e)
    return {}
  })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  for (const top of [0, 30]) {
    await scroll($, top)
    const { tabRow, cut, document, rest } = await partsOf(ui)
    // The tab area is the first part of the pane: five rows, with the tab row in its first four.
    expect(tabRow?.props).toEqual({ height: 5, paddingLeft: 1 })
    expect(tabRow?.children?.[0]?.props).toMatchObject({ key: 'tab-row', width: 57, height: 4 })
    // The document shows in the 15 rows below the tab area, from the row `top`.
    expect(cut?.props).toMatchObject({ overflow: 'hidden', height: 15 })
    expect(document?.children?.[0]?.type).toBe('Markdown')
    expect(await topOf(ui)).toBe(top)
    // One more row than the window: Claude Code then sends an arrow key as a scroll step.
    expect(rest[0]).toEqual({ type: 'Box', props: { height: 1 } })
    // The scroll bar is beside the document: from the first row below the tab area to the last row of the pane.
    expect(rest[1]?.props).toMatchObject({ position: 'absolute', top: 5, right: 0, width: 1 })
    expect(rest[1]?.children?.[0]?.props).toMatchObject({ key: 'pane-bar', height: 15 })
  }
  // The window of Claude Code did not move.
  expect(moved).toEqual([])
  await ui.unmount()
})

test('the wheel, the page keys, Home, and End move the document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  // The first row in view can be row 0 to row 81: 96 rows less the 15 rows in view.
  // One page is 13 rows: the 15 rows in view, less 2 rows that repeat.
  for (const [from, by, top] of [
    ['wheel', 3, 3],
    // Fast steps of the wheel come as one sum.
    ['wheel', 25, 28],
    // An arrow key asks for one row.
    ['key', 1, 29],
    // A page key asks for the 20 rows of the window.
    ['key', 20, 42],
    // End asks for all 21 rows of the pane.
    ['key', 21, 81],
    ['wheel', 5, 81],
    ['key', -20, 68],
    // Home.
    ['key', -21, 0],
    ['key', -1, 0],
  ] as const) {
    await scroll($, by, from)
    expect(await topOf(ui)).toBe(top)
  }
  await ui.unmount()
})

test('the scroll bar shows which part of the document is in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  // The bar is beside the document: the 15 rows below the tab area. It has an arrow at each end and 13 rows of track.
  // The pane shows 15 of 96 rows, so the thumb has 2 of the 13 rows of the track: 13 × 15 / 96 = 2.03.
  // The first row in view can be row 0 to row 81. At row 32, the thumb is at 11 × 32 / 81 = 4.3.
  for (const [by, before, after] of [[0, 0, 11], [32, 4, 7], [48, 11, 0]] as const) {
    await scroll($, by)
    const cells = (await ui.findAll({ type: 'Text', in: 'pane-bar' })).map(cell => cell.text).join('')
    expect(cells).toBe(`▲${'│'.repeat(before)}██${'│'.repeat(after)}▼`)
  }
  await ui.unmount()
})

test('a press on an arrow moves one page, and a press or a drag on the track moves to that position', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  const pointer = async (type: 'down' | 'move', y: number, button?: 'left') => {
    await ui.pointer({ type, x: 0, y, ...(button ? { button } : {}), in: 'pane-bar' })
    return topOf(ui)
  }
  // The bar has the 15 rows below the tab area: an arrow at row 0 and at row 14, and 13 rows of track.
  // One page is 13 rows: the 15 rows in view, less 2 rows that repeat.
  expect(await pointer('down', 14, 'left')).toBe(13)
  expect(await pointer('down', 14, 'left')).toBe(26)
  expect(await pointer('down', 0, 'left')).toBe(13)
  // The 13 rows of the track divide rows 0 to 81 in equal steps: 81 × 8 / 12 = 54.
  expect(await pointer('down', 9, 'left')).toBe(54)
  expect(await pointer('move', 13, 'left')).toBe(81)
  // A drag can go past the ends of the bar.
  expect(await pointer('move', 25, 'left')).toBe(81)
  expect(await pointer('move', -3, 'left')).toBe(0)
  expect(await pointer('move', 5, 'left')).toBe(27)
  // The pointer moves with no button down.
  expect(await pointer('move', 12)).toBe(27)
  await ui.unmount()
})

test('a document that fits has no scroll bar, and Claude Code moves its window', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  await show($, PLAN, 'Plan')
  // The 15 rows below the tab area hold the document.
  const ui = await measured($, 15)
  expect(await ui.find({ type: 'Client', key: 'pane-bar' })).toBeUndefined()
  const { cut, rest } = await partsOf(ui)
  expect(cut?.props?.height).toBeUndefined()
  expect(rest).toEqual([])
  await scroll($, 1)
  expect(moved).toEqual([1])
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

// The mobile app and VS Code have no `Client` element. They draw an empty Box for it.
test('a surface with no Client element draws the document and its tab', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(60), surface })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
    expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕'])
    await ui.unmount()
  }
})

test('each document has a tab, and a press shows that document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // A second call for a shown file keeps one tab for it.
  await show($, NOTES, 'Notes')

  const ui = await $.ui.mount(pane(60))
  // The "+" tab is the first tab. Each tab has its title and its close mark.
  expect(await labelsOf(ui)).toEqual(['+', 'Plan', '✕', 'Notes', '✕'])
  const texts = async (line: number) => (await linesOf(ui))[line]?.parts.map(part => part.text)
  // The two tabs share the 57 columns of the document. After the "+" tab and its two columns (7), each tab has 25
  // columns: a title room of 18, 6 columns of borders, spaces, and close mark, and one column after it.
  expect(await texts(1)).toEqual([' ', '╭───╮ ', `╭${'─'.repeat(22)}╮ `, `╭${'─'.repeat(22)}╮ `])
  expect(await texts(2)).toEqual([' ', '│', ' ', '+', ' ', '│ ', '│ ', 'Plan', ' ', '✕', ' │ ', '│ ', 'Notes', ' ', '✕', ' │ '])
  // The tab in view is open to the document. The line fills the row.
  expect(await texts(3)).toEqual([`─┴───┴─┴${'─'.repeat(22)}┴─╯${' '.repeat(22)}╰─`])
  expect((await linesOf(ui)).map(line => line.columns)).toEqual([0, 57, 57, 57])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await press(ui, PLAN)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('the tabs in the row share the row in equal parts: title rooms 77, 35, 21, and 14 at a pane of 94 columns', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 6; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  const titles = ['Plan', 'A longer title of the second tab', 'C', 'D', 'E', 'F']
  // The pane of 94 columns has 91 columns for the tab row. The "+" tab and its two columns use 7. The tabs share the
  // other 84 columns: each tab is its title room, 6 columns of borders, spaces, and close mark, and one column after it.
  for (const [count, room] of [[1, 77], [2, 35], [3, 21], [4, 14]] as const) {
    await show($, paths[count - 1] as string, titles[count - 1] as string)
    const ui = await $.ui.mount(pane(94))
    const [bar, top, middle, bottom] = await linesOf(ui)
    const boxes = (middle?.parts ?? []).filter(part => part.isBox)
    // Each title box has the same width, at the same distance from the box before it.
    expect(boxes.map(box => box.width)).toEqual(Array(count).fill(room))
    expect(boxes.map(box => box.x)).toEqual(Array.from({ length: count }, (_, index) => 9 + index * (room + 7)))
    // Claude Code cuts a long title at the end of its box.
    expect(boxes.map(box => box.props.wrap)).toEqual(Array(count).fill('truncate-end'))
    // The close mark is at the right of each tab. The last tab ends at the last column of the row.
    const closes = (middle?.parts ?? []).filter(part => part.text === '✕').map(part => part.x)
    expect(closes).toEqual(boxes.map(box => box.x + room + 1))
    expect([top?.columns, middle?.columns, bottom?.columns]).toEqual([91, 91, 91])
    // The tabs fit: the bar row is empty.
    expect(bar?.parts).toEqual([])
    await ui.unmount()
  }
  // With 5 and 6 tabs, the row shows 4 tabs with a title room of 14, and the bar.
  for (const count of [5, 6]) {
    await show($, paths[count - 1] as string, titles[count - 1] as string)
    const ui = await $.ui.mount(pane(94))
    const [bar, , middle] = await linesOf(ui)
    expect((middle?.parts ?? []).filter(part => part.isBox).map(box => box.width)).toEqual(Array(4).fill(14))
    expect(bar?.columns).toBe(91)
    expect(await inView(ui)).toEqual([titles[count - 1]])
    await ui.unmount()
  }
})

test('at a pane of 71 columns the title rooms are 54, 23, and 13, and 4 or more tabs show 3 tabs in the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 6; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  // The tab row has 68 columns, 61 after the "+" tab. 4 tabs of 15 columns would have a title room of 8, less than 12.
  // 3 tabs have 20 columns each, and the one column that is left follows the last tab.
  for (const [count, shown, room, bar] of [[1, 1, 54, 0], [2, 2, 23, 0], [3, 3, 13, 0], [4, 3, 13, 68], [6, 3, 13, 68]] as const) {
    for (const path of paths.slice(0, count)) await show($, path, 'Doc')
    const ui = await $.ui.mount(pane(71))
    const [barLine, top, middle] = await linesOf(ui)
    const boxes = (middle?.parts ?? []).filter(part => part.isBox)
    expect([count, boxes.map(box => box.width), barLine?.columns]).toEqual([count, Array(shown).fill(room), bar])
    expect(top?.columns).toBe(7 + shown * (room + 7))
    await ui.unmount()
  }
})

test('the title of each tab is in the center of its title room', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  const titles = ['Plan', 'B', 'C', 'A longer title of the fourth tab']
  // The pane of 109 columns has 99 columns after the "+" tab: one tab has a title room of 92, each of 4 tabs one of 17.
  for (const [count, room] of [[1, 92], [4, 17]] as const) {
    for (let index = 0; index < count; index++) await show($, paths[index] as string, titles[index] as string)
    const ui = await $.ui.mount(pane(109))
    const root = (await ui.find({ type: 'Box', in: 'tab-row' })) as Drawn
    // The line of the titles: each document tab is a Box, and the Box with a width in it is the title room.
    const rooms = (root.children?.[2]?.children ?? [])
      .flatMap(tab => (tab.type === 'Box' ? tab.children ?? [] : []))
      .filter(node => node.type === 'Box' && typeof node.props?.width === 'number')
    expect(rooms.map(one => textOf(one))).toEqual(titles.slice(0, count))
    // Claude Code puts the spare columns of each room on the two sides of its title.
    expect(rooms.map(one => [one.props?.width, one.props?.justifyContent])).toEqual(Array(count).fill([room, 'center']))
    await ui.unmount()
  }
})

test('the row shows at most 4 tabs, and fewer tabs when a title room would be less than 12 columns', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // A pane of 86 columns has 83 columns for the tab row: the "+" tab and its two columns (7), and 4 tabs of 19 with a
  // title room of 12. One column less gives 4 tabs a title room of 11, so the row shows 3. The same at 3 and at 2 tabs.
  for (const [columns, count] of [[200, 4], [86, 4], [85, 3], [67, 3], [66, 2], [48, 2], [47, 1]] as const) {
    const ui = await $.ui.mount(pane(columns))
    const [, , middle] = await linesOf(ui)
    expect([columns, (middle?.parts ?? []).filter(part => part.isBox).length]).toEqual([columns, count])
    await ui.unmount()
  }
})

test('a pane too narrow for one whole tab shows one narrower tab with its close mark, and the bar moves the row by one tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 3; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The docked pane at its least width of 23 columns has 20 columns for the tab row. A tab needs 23 after the "+" tab.
  // The one tab gets the 13 columns that are left: "│ " (columns 7 and 8), a title room of 6 (9 to 14), " ✕ │" (15 to 18),
  // and one column after it (19).
  const ui = await $.ui.mount(pane(23))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect([await row(), await inView(ui)]).toEqual([['Doc 2'], ['Doc 2']])
  const [bar, , middle] = await linesOf(ui)
  expect((middle?.parts ?? []).filter(part => part.isBox).map(box => [box.x, box.width])).toEqual([[9, 6]])
  // The close mark and the right border are in the row.
  expect((middle?.parts ?? []).filter(part => part.text === '✕').map(part => part.x)).toEqual([16])
  expect(middle?.columns).toBe(20)
  // The bar: "◀" at column 7, a track of columns 8 to 18, "▶" at column 19. The thumb has 1 / 3 of the 11 columns
  // of the track: 4 (rounded). It is at the end: 7 columns before it. The track is a thin line, the thumb a heavy line.
  expect(bar?.parts.map(part => part.text)).toEqual([' '.repeat(7), '◀', '─'.repeat(7), '━'.repeat(4), '', '▶'])
  expect(bar?.parts.map(part => part.props.dimColor)).toEqual([undefined, undefined, true, undefined, true, undefined])
  await pressAt(ui, 7, 0)
  expect(await row()).toEqual(['Doc 1'])
  // The row shows Doc 1, the second of 3 places: 7 × 1 / 2 = 3.5, so 4 columns of track before the thumb, 3 after it.
  expect((await linesOf(ui))[0]?.parts.map(part => part.text)).toEqual([' '.repeat(7), '◀', '─'.repeat(4), '━'.repeat(4), '─'.repeat(3), '▶'])
  await pressAt(ui, 19, 0)
  expect(await row()).toEqual(['Doc 2'])
  await press(ui, 'pick')
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('an edit of a shown file changes the document, and other files are not read', async ($, on) => {
  const files = { [PLAN]: 'First text.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('First text.')

  files[PLAN] = 'Second text.'
  await $.tool.call({ tool: 'Edit', file_path: PLAN, old_string: 'First', new_string: 'Second' })
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Second text.')

  await $.tool.call({ tool: 'Write', file_path: '/home/u/app/README.md', content: 'x' })
  expect(seen.reads).toEqual([PLAN, PLAN])
  await ui.unmount()
})

test('on a narrow terminal the result names the command, and the command opens the full window', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' }, false)
  const ran = await show($, PLAN, 'Plan')
  expect(ran.result).toBe('"Plan" is ready in a tab, but the display area is not on the screen. In a terminal, the command /sidecar opens it: tell the person.')

  await $.command.run(command(109))
  expect(seen.opens.at(-1)).toEqual({ id: 'sidecar', title: 'Sidecar', placement: 'full', closeOnEscape: true })
})

// A plan with 3 open and 2 done task lines.
const TASKS = '# Plan: Demo\n\n## Tasks\n\n- [ ] One\n- [x] Two\n- [ ] Three\n- [X] Four\n- [ ] Five\n'

test('the reply for a plan states the number of open tasks', async ($, on) => {
  const files: Record<string, string> = {
    [PLAN]: TASKS,
    [NOTES]: '# Plan: Demo\n\n## Tasks\n\n- [x] One\n- [ ] Two\n',
  }
  engine(on, files)
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 3 open tasks.')
  expect((await show($, NOTES, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 1 open task.')
  // A line in Windows form ends with \r\n. Each of its task lines counts, also a box at the end of the line.
  files[NOTES] = '## Tasks\r\n\r\n- [ ] One\r\n- [ ]\r\n- [x] Two\r\n'
  expect((await show($, NOTES, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 2 open tasks.')
})

test('the reply for a plan says when each task is done or when the plan has no task list', async ($, on) => {
  const files: Record<string, string> = {}
  engine(on, files)
  for (const text of ['## Tasks\n\n- [x] One\n', '## Tasks\n\n- [X] One\n']) {
    files[PLAN] = text
    expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". Each task of the plan is done.')
  }
  // A box with no space after it, and a box in a sentence, are not task lines.
  for (const text of ['# Plan: Demo\n\nStep one.\n', '- [x]text\nWrite each step as - [ ] <step> in the list.\n']) {
    files[PLAN] = text
    expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has no task list. Add a section `Tasks` with one line `- [ ] <step>` for each step of the work.')
  }
})

test('the count of a plan uses each task line outside a fenced code block', async ($, on) => {
  const text = [
    '## Tasks', '',
    '- [x] Done',
    '  - [ ] Nested open',
    '* [ ] Star open',
    '+ [ ] Plus open',
    '    - [ ] Deep nested open',
    '~~Dropped step~~',
    '- [x] Wrap each example in a ``` fence',
    '- [ ]text',
    '-[ ] No space',
    'Write each step as - [ ] <step> in the list.',
    '',
    '```md', '- [ ] In a backtick fence', '```',
    '',
    // A fence in a list item has spaces before it.
    '  ~~~', '  - [ ] In a tilde fence', '  ~~~',
    '',
    '- [ ] After the fences',
  ].join('\n')
  engine(on, { [PLAN]: text })
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 5 open tasks.')
})

test('a call whose title does not start with "Plan: " gets the reply with no task text', async ($, on) => {
  engine(on, { [PLAN]: TASKS })
  for (const title of ['Demo', 'Plan', 'Plan:Demo', 'My Plan: Demo']) {
    expect((await show($, PLAN, title)).result).toBe(`The display area shows "${title}".`)
  }
})

test('the task text of a plan follows the reply of a pane that is not on the screen', async ($, on) => {
  engine(on, { [PLAN]: TASKS }, false)
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('"Plan: Demo" is ready in a tab, but the display area is not on the screen. In a terminal, the command /sidecar opens it: tell the person. The plan has 3 open tasks.')
})

test('the task text of a plan follows the note about the pane', async ($, on) => {
  const seen = engine(on, { [PLAN]: TASKS, [NOTES]: TASKS })
  await show($, PLAN, 'Plan: Demo')
  // The pane waits for room.
  seen.pane = { isPlaced: false, isShown: false }
  const ui = await $.ui.mount(pane(100))
  await ui.drawn()
  expect((await show($, NOTES, 'Plan: Demo')).result).toBe('"Plan: Demo" is the tab that the display area shows. The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person. The plan has 3 open tasks.')
  await ui.unmount()
})

test('a pane that the fullscreen terminal moved above the prompt draws one line', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const

  const narrow = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect((await narrow.find({ type: 'Text' }))?.text).toBe('1 tab open in /sidecar')
  // A narrow pane does not make the line wrap to a second row.
  expect((await narrow.find({ type: 'Text' }))?.props).toMatchObject({ dimColor: true })
  expect((await narrow.find({ type: 'Text' }))?.props).toMatchObject({ wrap: 'truncate-end' })
  expect(await narrow.find({ type: 'Markdown' })).toBeUndefined()
  await narrow.unmount()

  // The main screen has no dock: the pane above the prompt is the display area.
  const main = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: false } })
  expect((await main.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await main.unmount()
})

test('from 110 columns the command opens the pane beside the chat, with the newest text', async ($, on) => {
  const files = { [PLAN]: 'First text.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  files[PLAN] = 'Second text.'

  await $.command.run(command(110))
  expect(seen.opens.at(-1)).toEqual({ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' })
  const ui = await $.ui.mount(pane(48))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Second text.')
  await ui.unmount()
})

test('with no document in the project, the command opens the pane, and the selector says "No documents"', async ($, on) => {
  const seen = engine(on, {})
  expect((await $.command.run(command(200))).text).toBeUndefined()
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  const ui = await $.ui.mount(pane(60))
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.props?.dimColor).toBe(true)
  expect(await labelsOf(ui)).toEqual(['+'])
  await ui.unmount()
})

const START = { cwd: '/home/u/app', surface: 'terminal', isInteractive: true } as const

// The Box around the text "No documents".
async function emptyOf(ui: Mount) {
  const find = (node: Drawn | string): Drawn | undefined => {
    if (typeof node === 'string') return undefined
    if (node.type === 'Box' && (node.children ?? []).some(kid => typeof kid !== 'string' && kid.type === 'Text' && textOf(kid) === 'No documents')) return node
    return (node.children ?? []).map(kid => find(kid as Drawn | string)).find(one => one !== undefined)
  }
  return find((await ui.drawn()) as Drawn)?.props
}

test('"No documents" is in the center of the area below the tab area, with no document and with all documents open', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  // A pane of 60 columns and 20 rows: the area below the tab area is 57 columns and 15 rows.
  const center = { width: 57, height: 15, justifyContent: 'center', alignItems: 'center' }
  await $.command.run(command(200))
  const empty = await $.ui.mount(pane(60))
  expect(await emptyOf(empty)).toEqual(center)
  await empty.unmount()
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  await press(ui, 'pick')
  expect(await emptyOf(ui)).toEqual(center)
  await ui.unmount()
})

test('the engine runs the command at once during a turn', async ($, on) => {
  const commands: unknown[] = []
  on('command.register', (_, e) => {
    commands.push(e)
    return { value: { command: e.name } }
  })
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.info', () => ({ value: { transcriptPath: '/home/u/.claude/projects/-home-u-app/s1.jsonl' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  ledgerAtRest(on)
  await $.session.start(START)
  expect(commands).toEqual([{ name: 'sidecar', description: 'Open the display area of Sidecar', immediate: true }])
})

test('the tool description gives the procedure and the document folder of the project', async ($, on) => {
  const paths = [
    '/home/u/.claude/projects/-home-u-app/s1.jsonl',
    'C:\\Users\\u\\.claude\\projects\\C--Users-u-app\\s1.jsonl',
    // A subagent has its transcript below the session folder.
    '/home/u/projects/.claude/projects/-home-u-app/s1/subagents/a1.jsonl',
  ]
  // Each start is a session of the next path. The sidecar part asks for the path before the start, the ledger part after it.
  let started = 0
  const descriptions: string[] = []
  on('session.info', () => ({ value: { transcriptPath: paths[started] } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => {
    if (e.name === 'show') descriptions.push(e.description)
    return { value: { tool: e.name } }
  })
  on('session.start', (_, e) => {
    started += 1
    return { cwd: e.cwd }
  })
  ledgerAtRest(on)
  for (const _ of paths) await $.session.start(START)

  expect(descriptions[0]).toContain('Procedure:')
  expect(descriptions[0]).toContain(`Put a new document in ${FOLDER}.`)
  expect(descriptions[1]).toContain('Put a new document in C:\\Users\\u\\.claude\\sidecar\\C--Users-u-app.')
  expect(descriptions[2]).toContain('Put a new document in /home/u/projects/.claude/sidecar/-home-u-app.')
  // The title rule and the task list of a plan.
  expect(descriptions[0]).toContain('A plan gets the title `Plan: <plan name>`. A plan has a section `Tasks` with one line `- [ ] <step>` for each step of the work. When a step is done, change its line to `- [x] <step>`.')
})

test('the mod adds no section to the system prompt', async ($, on) => {
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'Intro.', scope: 'shared' }] }))
  const composed = await $.prompt.compose({
    model: 'fixture', promptModel: 'fixture', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [],
  })
  expect(composed.sections).toEqual([{ id: 'intro', text: 'Intro.', scope: 'shared' }])
})

const THIRD = `${FOLDER}/third.md`

// The title of the tab in view: its title is bold.
async function inView(ui: { findAll: (query: { type: string; in: string }) => Promise<{ text: string; props?: Record<string, unknown> }[]> }) {
  return (await ui.findAll({ type: 'Text', in: 'tab-row' })).filter(one => one.props?.bold === true).map(one => one.text.trim())
}

test('the close mark of a tab closes only that tab, and the tab on its right comes into view', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(80))
  const titles = async () => (await labelsOf(ui)).filter(text => text !== '✕')

  // A press on a title still shows its tab.
  await press(ui, NOTES)
  expect(await inView(ui)).toEqual(['Notes'])
  // The tab in view closes: the tab on its right comes into view.
  await press(ui, `close ${NOTES}`)
  expect(await titles()).toEqual(['+', 'Plan', 'Third'])
  expect(await inView(ui)).toEqual(['Third'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  // A tab that is not in view closes: the tab in view stays.
  await press(ui, `close ${PLAN}`)
  expect(await titles()).toEqual(['+', 'Third'])
  expect(await inView(ui)).toEqual(['Third'])
  expect(closes).toEqual([])
  // The close of the last tab closes the pane.
  await press(ui, `close ${THIRD}`)
  expect(closes).toEqual([{ id: 'sidecar', origin: { kind: 'plugin' } }])
  expect(seen.reads.filter(path => path === NOTES).length).toBe(2)
  await ui.unmount()
})

test('the close of the tab on the right end shows the tab on its left', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(80))
  await press(ui, `close ${NOTES}`)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

// The test kit raises no close by the person, so the test calls the `ui.close` hook of the mod with a stand-in for
// `$` and for the rest of the chain. Claude Code takes a pane off its list of the panes that the person asked for only
// when the close by the person reaches it. Claude Code does not run the hook again for the close that the hook makes,
// so the hook itself keeps with the conversation that the pane is closed.
test('the mod stops a close by the person, keeps that the pane is closed, and closes the pane itself; the close of a different pane goes on', async () => {
  const hooks: Record<string, (...all: unknown[]) => unknown> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event] ??= rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const calls: unknown[] = []
  const $ = {
    ui: { close: async (e: unknown) => void calls.push(['close by the mod', e]) },
    state: {
      get: async () => ({ value: true, version: 1 }),
      set: async (ref: { key: string }, value: unknown, options: { lasts?: string }) => {
        calls.push(['kept', ref.key, value, options.lasts])
        return { isSet: true, version: 2 }
      },
    },
  }
  const next = (e: unknown) => {
    calls.push(['next', e])
    return { value: undefined }
  }
  await hooks['ui.close']?.($, { id: 'sidecar', origin: { kind: 'person' } }, next)
  expect(calls).toEqual([['kept', 'open', false, 'transcript'], ['close by the mod', { id: 'sidecar' }]])
  const other = { id: 'other', origin: { kind: 'person' } }
  await hooks['ui.close']?.($, other, next)
  expect(calls.slice(2)).toEqual([['next', other]])
})

// Records each write of the mod that Claude Code keeps with the conversation, by key.
function kept(on: On) {
  const values: Record<string, unknown> = {}
  on('state.set', ($, e, next) => {
    if (e.lasts === 'transcript') values[e.key] = e.value
    else delete values[e.key]
    return next(e)
  })
  return values
}

test('the conversation keeps the paths and titles, the tab in view, and whether the pane is open', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // The text is not kept: one document can fill the size of a kept value.
  expect(values).toEqual({
    docs: { shape: 'docs-2', value: [{ path: PLAN, title: 'Plan' }, { path: NOTES, title: 'Notes' }] },
    shown: NOTES,
    open: true,
  })
  const ui = await $.ui.mount(pane(80))
  await press(ui, PLAN)
  expect(values.shown).toBe(PLAN)
  await press(ui, `close ${NOTES}`)
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: PLAN, title: 'Plan' }] })
  // After the close of the last tab, a continued conversation has no tabs.
  await press(ui, `close ${PLAN}`)
  expect(values).toMatchObject({ docs: { shape: 'docs-2', value: [] }, shown: '' })
  await ui.unmount()
  // The command opens the pane, so a continued conversation opens it too.
  delete values.open
  await show($, PLAN, 'Plan')
  delete values.open
  await $.command.run(command(170))
  expect(values.open).toBe(true)
})

// A continued conversation: Claude Code gives back the kept values, then raises `session.start`.
// The test makes the values with the tool, and `closed` gives back a pane that the person closed.
function resumable(on: On) {
  const toasts: unknown[] = []
  const restored = { closed: false }
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  on('state.get', ($, e, next) => {
    if (!restored.closed || e.plugin !== 'sidecar' || e.key !== 'open') return next(e)
    restored.closed = false
    return { value: { value: false, version: 1 } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return { toasts, restored }
}

test('a continued conversation with the pane open opens it with its tabs and the text of the files as they are now', async ($, on) => {
  const files = { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(80))
  await press(ui, PLAN)
  await ui.unmount()
  files[PLAN] = 'The plan, edited.'
  seen.opens.length = 0

  await $.session.start(START)
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  expect(toasts).toEqual([])
  const again = await $.ui.mount(pane(80))
  expect(await labelsOf(again)).toEqual(['+', 'Plan', '✕', 'Notes', '✕'])
  expect(await inView(again)).toEqual(['Plan'])
  expect((await again.find({ type: 'Markdown' }))?.text).toBe('The plan, edited.')
  await again.unmount()
})

test('a continued conversation on a narrow terminal gives a notice that there is no room', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, false)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  seen.opens.length = 0
  await $.session.start(START)
  expect(seen.opens.length).toBe(1)
  expect(toasts).toEqual([{
    text: 'Sidecar has 2 documents. The terminal has no room for the pane: /sidecar shows them.',
    place: 'bar', key: 'restore', timeoutMs: 10000,
  }])
})

test('the notice of one document on a narrow terminal speaks of one document', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' }, false)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  seen.opens.length = 0
  await $.session.start(START)
  expect(toasts).toEqual([{
    text: 'Sidecar has one document. The terminal has no room for the pane: /sidecar shows it.',
    place: 'bar', key: 'restore', timeoutMs: 10000,
  }])
})

test('a continued conversation with the pane closed gives a notice, and the command opens the pane', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  const { toasts, restored } = resumable(on)
  await show($, PLAN, 'Plan')
  seen.opens.length = 0
  restored.closed = true
  await $.session.start(START)
  expect(seen.opens).toEqual([])
  expect(toasts).toEqual([{
    text: 'Sidecar has one document. The pane is closed: /sidecar opens it.',
    place: 'bar', key: 'restore', timeoutMs: 10000,
  }])
  await $.command.run(command(170))
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
})

test('a new conversation has no tabs, no notice, and no pane', async ($, on) => {
  const seen = engine(on, {})
  const { toasts } = resumable(on)
  await $.session.start(START)
  expect(seen.opens).toEqual([])
  expect(toasts).toEqual([])
})

test('a tab whose file cannot be read does not come back, and the tab on its right comes into view', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(80))
  await press(ui, NOTES)
  await ui.unmount()
  delete files[NOTES]
  seen.opens.length = 0

  await $.session.start(START)
  expect(seen.opens.length).toBe(1)
  expect(toasts).toEqual([])
  const again = await $.ui.mount(pane(80))
  expect(await labelsOf(again)).toEqual(['+', 'Plan', '✕', 'Third', '✕'])
  expect(await inView(again)).toEqual(['Third'])
  expect((await again.find({ type: 'Markdown' }))?.text).toBe('The third.')
  await again.unmount()
})

test('a conversation whose files are all gone gives no notice and opens nothing', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.' }
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  delete files[PLAN]
  seen.opens.length = 0
  await $.session.start(START)
  expect(seen.opens).toEqual([])
  expect(toasts).toEqual([])
})

// The text that one row of the tab area shows, in columns.
function columnsOf(node: Drawn | string): number {
  if (typeof node === 'string') return [...node].length
  return (node.children ?? []).reduce((sum: number, child) => sum + columnsOf(child as Drawn | string), 0)
}

test('tabs that do not fit slide by whole tabs, and a bar above them shows the part in view', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 12; index++) files[`${FOLDER}/doc${index}.md`] = `Document ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Document ${path.replace(/\D/g, '')}`)
  // The document has 127 columns. After the "+" tab, 120 columns hold 4 tabs of 30 columns.
  const ui = await $.ui.mount(pane(130))
  const lines = await linesOf(ui)
  for (const line of lines.slice(1)) expect(line.columns).toBeLessThanOrEqual(127)
  expect(lines[3]?.columns).toBe(127)
  // The new tab is in view: the row shows the last 4 tabs, and the "+" tab stays first.
  expect(await labelsOf(ui)).toEqual(['+', ...[8, 9, 10, 11].flatMap(index => [`Document ${index}`, '✕'])])
  expect(await inView(ui)).toEqual(['Document 11'])
  // The bar is above the tabs: from the column after the "+" tab to the edge. An arrow at each end.
  // The thumb has 4 / 12 of the 118 columns of the track: 39. It is at the end: 79 columns before it.
  expect(lines[0]?.parts.map(part => part.text)).toEqual([' '.repeat(7), '◀', '─'.repeat(79), '━'.repeat(39), '', '▶'])
  expect(lines[0]?.columns).toBe(127)
  await ui.unmount()
})

test('the arrows of the bar move the row by one tab, and a press or a drag on its track moves it to that position', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 12; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const firstTab = async () => (await labelsOf(ui))[1]
  // The row shows tabs 8 to 11. The left arrow is in column 7, the right arrow in column 126.
  await pressAt(ui, 7, 0)
  expect(await firstTab()).toBe('Doc 7')
  await pressAt(ui, 7, 0)
  expect(await firstTab()).toBe('Doc 6')
  await pressAt(ui, 126, 0)
  expect(await firstTab()).toBe('Doc 7')
  // The columns before the left arrow do nothing.
  await pressAt(ui, 0, 0)
  await pressAt(ui, 6, 0)
  expect(await firstTab()).toBe('Doc 7')
  // The track is columns 8 to 125, for the first tabs 0 to 8.
  await pressAt(ui, 8, 0)
  expect(await firstTab()).toBe('Doc 0')
  await pressAt(ui, 7, 0)
  expect(await firstTab()).toBe('Doc 0')
  // A drag: the row follows the pointer, also past the ends of the bar and below it.
  const pointer = (type: 'down' | 'move' | 'up', x: number, y: number) =>
    ui.pointer({ type, x, y, button: 'left', in: 'tab-row' })
  await pointer('down', 20, 0)
  // 8 × 12 / 117 = 0.8
  expect(await firstTab()).toBe('Doc 1')
  await pointer('move', 58, 2)
  // 8 × 50 / 117 = 3.4
  expect(await firstTab()).toBe('Doc 3')
  await pointer('move', 140, 5)
  expect(await firstTab()).toBe('Doc 8')
  await pointer('up', 140, 5)
  // After the drag, a move with the button down does not move the row.
  await pointer('move', 20, 0)
  expect(await firstTab()).toBe('Doc 8')
  // The right arrow at the end and the thumb under the pointer.
  await pressAt(ui, 126, 0)
  expect(await firstTab()).toBe('Doc 8')
  // The tab in view can be out of the row after a move of the bar.
  await pressAt(ui, 8, 0)
  expect(await inView(ui)).toEqual([])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text.')
  await ui.unmount()
})

// The rows of the selector, from the top: the text of each column, and the background of the row.
async function rowsOf(ui: Mount) {
  const rows: { cells: string[]; background: unknown; hover: unknown }[] = []
  const textOf = (node: Drawn | string): string =>
    typeof node === 'string' ? node : (node.children ?? []).map(child => textOf(child as Drawn | string)).join('')
  const walk = (node: Drawn | string) => {
    if (typeof node === 'string') return
    const kids = (node.children ?? []) as (Drawn | string)[]
    const isRow = kids.some(kid => typeof kid !== 'string' && JSON.stringify(kid).includes('"key":"pick '))
    if (isRow && node.props?.columnGap !== undefined) {
      const cells = kids.filter(kid => typeof kid !== 'string' && kid.props?.position !== 'absolute').map(textOf)
      rows.push({ cells, background: node.props?.backgroundColor, hover: node.hover })
      return
    }
    kids.forEach(walk)
  }
  walk((await ui.drawn()) as Drawn)
  return rows
}

// A press anywhere on a row of the selector: the module that lies over the row posts.
function pressRow(ui: { post: (data: never, scope: { in: string }) => Promise<void> }, path: string) {
  return ui.post({} as never, { in: `pick ${path}` })
}

const HOUR = 60 * 60 * 1000

test('the "+" tab is the first tab, and a press shows the closed documents of the project, newest first', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  seen.now += HOUR
  await show($, NOTES, 'Notes')
  seen.now += HOUR
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  expect(await labelsOf(ui)).toEqual(['+', 'Third', '✕'])
  await press(ui, 'pick')
  // The header row names the columns. The open document is not in the selector.
  expect((await ui.findAll({ type: 'Text', text: /^(Document|Path|Last shown)$/ })).map(one => one.text)).toEqual(['Document', 'Path', 'Last shown'])
  expect((await rowsOf(ui)).map(row => row.cells)).toEqual([
    ['Notes', `~/.claude/sidecar/-home-u-app/notes.md`, '2026-12-03 15:57'],
    ['Plan', `~/.claude/sidecar/-home-u-app/plan.md`, '2026-12-03 14:57'],
  ])
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.unmount()
})

test('a press on a row opens its document as a tab at the right end, in view, and the row leaves the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  seen.now += HOUR
  await pressRow(ui, PLAN)
  expect(await labelsOf(ui)).toEqual(['+', 'Notes', '✕', 'Plan', '✕'])
  // The conversation keeps the new tab, in view.
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: NOTES, title: 'Notes' }, { path: PLAN, title: 'Plan' }] })
  expect(values.shown).toBe(PLAN)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await press(ui, 'pick')
  expect(await rowsOf(ui)).toEqual([])
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  // The open counts as a show: the list of the project has the new time.
  expect(seen.store['documents -home-u-app']?.value).toEqual([
    { path: PLAN, title: 'Plan', shown: new Date(2026, 11, 3, 15, 57).getTime() },
    { path: NOTES, title: 'Notes', shown: new Date(2026, 11, 3, 14, 57).getTime() },
  ])
  // A press on a title leaves the selector.
  await press(ui, NOTES)
  expect(await inView(ui)).toEqual(['Notes'])
  await ui.unmount()
})

test('each second row of the selector has the tint', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, path.replace(/^.*[\\/]/, ''))
  const ui = await $.ui.mount(pane(130))
  // The row shows 4 tabs, from the tab in view at the right end: each close from the right is of a tab in the row.
  for (const path of Object.keys(files).reverse()) await press(ui, `close ${path}`)
  await ui.unmount()
  // The close of the last tab closes the pane. The command opens it with the selector.
  await $.command.run(command(200))
  const again = await $.ui.mount(pane(100))
  expect((await rowsOf(again)).map(row => row.background)).toEqual([undefined, '#2b2640', undefined, '#2b2640', undefined])
  // The pointer highlights the whole row.
  expect((await rowsOf(again)).map(row => row.hover)).toEqual(Array(5).fill({ backgroundColor: '#3d3558' }))
  await again.unmount()
})

test('each document of the selector has 3 lines, and its title and path stop after 3 lines', async ($, on) => {
  const long = `/home/u/${'archive/'.repeat(20)}plan.md`
  const seen = engine(on, { [PLAN]: 'Text.', [long]: 'Text.' })
  seen.store['documents -home-u-app'] = {
    value: [{ path: long, title: 'A title that needs more than three lines in its column', shown: 1 }, { path: PLAN, title: 'Plan', shown: 0 }],
    version: 1,
  }
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(60))
  // The Box of each row, and the props of the Text of each column.
  const rows: [unknown, unknown[]][] = []
  const walk = (node: Drawn | string) => {
    if (typeof node === 'string') return
    const kids = (node.children ?? []) as Drawn[]
    if (node.props?.columnGap !== undefined && kids.some(kid => JSON.stringify(kid).includes('"key":"pick '))) {
      const columns = kids.filter(kid => kid.props?.position !== 'absolute').map(kid => (kid.children?.[0] as Drawn | undefined)?.props?.maxLines)
      rows.push([node.props?.height, columns])
      return
    }
    kids.forEach(walk)
  }
  walk((await ui.drawn()) as Drawn)
  // Claude Code ends the third line of a longer text with "…". The date has one line.
  expect(rows).toEqual([[3, [3, 3, undefined]], [3, [3, 3, undefined]]])
  await ui.unmount()
})

test('a document whose file cannot be read leaves the list of the project when the selector opens', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  delete files[NOTES]
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  // The file comes back: the document stays out of the list until its next show.
  files[NOTES] = 'The notes.'
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([THIRD, PLAN])
  await ui.unmount()
})

test('a press on a row whose file is gone opens no tab, removes the row, and gives a notice', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  const toasts: unknown[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  delete files[PLAN]
  await pressRow(ui, PLAN)
  expect(await labelsOf(ui)).toEqual(['+', 'Third', '✕'])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Notes'])
  expect(toasts).toEqual([{ text: 'Sidecar: the file of "Plan" is gone.', place: 'bar', key: 'gone', timeoutMs: 10000 }])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([THIRD, NOTES])
  // The selector stays usable.
  await pressRow(ui, NOTES)
  expect(await inView(ui)).toEqual(['Notes'])
  await ui.unmount()
})

test('a new conversation in the project lists the documents of the project, and the command shows the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  // A different session showed the plan.
  seen.store['documents -home-u-app'] = { value: [{ path: PLAN, title: 'Plan', shown: seen.now }], version: 4 }
  await $.command.run(command(200))
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  const ui = await $.ui.mount(pane(100))
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await pressRow(ui, PLAN)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('a different project has its own list', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  seen.store['documents -home-u-app'] = { value: [{ path: PLAN, title: 'Plan', shown: seen.now }], version: 1 }
  // Claude Code starts in a different project folder.
  seen.transcript = '/home/u/.claude/projects/-home-u-other/s2.jsonl'
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(100))
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  await ui.unmount()
})

test('two sessions that show a document at the same time keep both documents in the list', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  const key = 'documents -home-u-app'
  // A different session writes after this session read the list, before it writes.
  seen.race = () => {
    seen.race = () => {}
    seen.store[key] = { value: [{ path: NOTES, title: 'Notes', shown: seen.now }], version: 7 }
  }
  await show($, PLAN, 'Plan')
  expect((seen.store[key]?.value as { path: string }[]).map(one => one.path)).toEqual([PLAN, NOTES])
})

test('the Path column shows ~ for the home folder and else the complete path, on Unix and on Windows', async ($, on) => {
  const paths = [
    '/home/u/docs/plan.md', '/srv/docs/plan.md', '/home/u2/plan.md',
    'C:\\Users\\u\\source\\notes.md', 'D:\\work\\plan.md', 'C:\\Users\\u2\\plan.md',
  ]
  const seen = engine(on, Object.fromEntries(paths.map(path => [path, 'Text.'])))
  seen.env = { HOME: '/home/u', USERPROFILE: 'C:\\Users\\u' }
  for (const path of paths) await show($, path, 'Doc')
  const ui = await $.ui.mount(pane(154))
  // The row shows 4 tabs, from the tab in view at the right end: each close from the right is of a tab in the row.
  for (const path of [...paths].reverse()) await press(ui, `close ${path}`)
  await ui.unmount()
  await $.command.run(command(200))
  const again = await $.ui.mount(pane(120))
  expect((await rowsOf(again)).map(row => row.cells[1]).reverse()).toEqual([
    '~/docs/plan.md', '/srv/docs/plan.md', '/home/u2/plan.md',
    '~\\source\\notes.md', 'D:\\work\\plan.md', 'C:\\Users\\u2\\plan.md',
  ])
  await again.unmount()
})

test('the selector does not come back after a restart', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  expect(Object.keys(values).sort()).toEqual(['docs', 'open', 'shown'])
  expect(values.shown).toBe(NOTES)
  await ui.unmount()
})

test('with open tabs, the command shows the document in view and leaves the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.unmount()
})

test('each tab keeps its own scroll position, and a new tab starts at its top', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await press(ui, PLAN)
  expect(await topOf(ui)).toBe(0)
  await scroll($, 10)
  await press(ui, NOTES)
  expect(await topOf(ui)).toBe(30)
  await press(ui, PLAN)
  expect(await topOf(ui)).toBe(10)
  // A closed tab loses its position: shown again, it starts at its top.
  await press(ui, `close ${NOTES}`)
  await show($, NOTES, 'Notes')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('the selector opens at its top, and a document keeps its position after a visit to the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  expect(await topOf(ui)).toBe(0)
  await scroll($, 20)
  expect(await topOf(ui)).toBe(20)
  await press(ui, NOTES)
  expect(await topOf(ui)).toBe(30)
  await press(ui, 'pick')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('a tab that opens from the selector starts at its top, also when it was scrolled before its close', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  await scroll($, 20)
  await pressRow(ui as never, NOTES)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('a show by Claude while the selector is in view puts the document in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await show($, NOTES, 'Notes')
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.unmount()
})

test('entries of a wrong form in the store are left out of the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', '/home/u/app/notes.txt': 'x' })
  seen.store['documents -home-u-app'] = {
    value: [
      { path: 5, title: 'Number', shown: 1 },
      null,
      { path: '/home/u/app/notes.txt', title: 'Text file', shown: 1 },
      { path: NOTES, title: 'No time' },
      { path: PLAN, title: 'Plan', shown: seen.now },
    ],
    version: 3,
  }
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(100))
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await ui.unmount()
})

test('a conversation that /clear or /resume binds shows the selector with no tab, else the tab in view', async ($, on) => {
  const files = { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }
  const seen = engine(on, files)
  // The kit has no conversation to bind: the stand-in answers as a load that Claude Code refused,
  // and the hook of the mod runs after it all the same.
  on('session.load', () => ({ skip: 'the test binds no conversation' }))
  seen.store['documents -home-u-app'] = { value: [{ path: PLAN, title: 'Plan', shown: seen.now }], version: 1 }
  const ui = await $.ui.mount(pane(100))
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  await $.session.load({})
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  // With a tab, the document in view stays, with the text of its file as it is now.
  await show($, NOTES, 'Notes')
  files[NOTES] = 'The notes, edited.'
  await $.session.load({})
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes, edited.')
  // The load opens no pane.
  expect(seen.opens.length).toBe(1)
  await ui.unmount()
})

test('a close of a tab while the selector is in view leaves the selector in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  await press(ui, `close ${PLAN}`)
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  expect(await inView(ui)).toEqual(['+'])
  await press(ui, `close ${NOTES}`)
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('a document closed in the selector joins the list at its place by time, and the list keeps its position', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  seen.now += HOUR
  await show($, NOTES, 'Notes')
  seen.now += HOUR
  await show($, THIRD, 'Third')
  const ui = await measured($, 96)
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  await scroll($, 3)
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Notes'])
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${THIRD}`)
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Third', 'Notes', 'Plan'])
  expect(await topOf(ui)).toBe(3)
  await ui.unmount()
})

test('a close in the selector of the tab that was in view makes its neighbor the tab in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, NOTES)
  await press(ui, 'pick')
  await press(ui, `close ${NOTES}`)
  expect(values.shown).toBe(THIRD)
  expect(await inView(ui)).toEqual(['+'])
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  await ui.unmount()
})

test('the close of the last tab in the selector keeps the pane open with the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  await press(ui, `close ${PLAN}`)
  expect(closes).toEqual([])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await ui.unmount()
})

test('a dim line is below the header row of the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  // The header row is dim.
  expect((await ui.findAll({ type: 'Text', text: /^(Document|Path|Last shown)$/ })).map(one => one.props?.dimColor)).toEqual([true, true, true])
  // The document has 97 columns. The line has 96, so that it does not touch the scroll bar.
  const lines = (await ui.findAll({ type: 'Text', text: /^─+$/ })).filter(one => one.text.length === 96)
  expect(lines.map(one => one.props?.dimColor)).toEqual([true])
  await ui.unmount()
})

test('the "+" tab is open to the selector and closed to a document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  // The "+" tab: its top and its two sides [text, dim], the "+" sign [text, color, dim, bold, underline], and its part
  // of the line below the tabs [text, dim].
  const plusOf = async () => {
    const [, top, middle, bottom] = await linesOf(ui)
    const parts = middle?.parts ?? []
    const sign = parts.find(part => part.text === '+') as Part
    return [
      [top?.parts[1]?.text, top?.parts[1]?.props.dimColor],
      [parts[1]?.text, parts[1]?.props.dimColor], [parts[5]?.text, parts[5]?.props.dimColor],
      [sign.text, sign.props.color, sign.props.dimColor, sign.props.bold, sign.props.underline],
      [bottom?.parts[0]?.text.slice(1, 6), bottom?.parts[0]?.props.dimColor],
    ]
  }
  expect(await plusOf()).toEqual([
    ['╭───╮ ', true], ['│', true], ['│ ', true], ['+', undefined, true, undefined, undefined], ['┴───┴', true],
  ])
  expect(await inView(ui)).toEqual(['Plan'])
  await press(ui, 'pick')
  expect(await plusOf()).toEqual([['╭───╮ ', true], ['│', true], ['│ ', true], ['+', 'text', undefined, true, true], ['╯   ╰', true]])
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

// The look of each part of the tab row that shows: its theme color, "dim", or "none", and "b" for bold and "u" for
// underlined. A part with a theme color that is also dim gets "dim" after the color: Claude Code then draws the dim
// color in place of the theme color. The parts of only spaces are left out.
async function colorsOf(ui: Mount) {
  const [, top, middle, bottom] = await linesOf(ui as never)
  const colorOf = (part: Part) => {
    const color = part.props.color as string | undefined
    const isDim = part.props.dimColor === true
    return [color ?? (isDim ? 'dim' : 'none'), color !== undefined && isDim && 'dim', part.props.bold && 'b', part.props.underline && 'u']
      .filter(Boolean).join('+')
  }
  const shown = (line: { parts: Part[] } | undefined) => (line?.parts ?? []).filter(part => part.text.trim() !== '')
  return {
    top: shown(top).map(colorOf),
    titles: shown(middle).map(colorOf),
    line: shown(bottom).map(colorOf),
    inverse: [top, middle, bottom].flatMap(line => line?.parts ?? []).filter(part => part.props.inverse === true).length,
  }
}

test('the title in view is bright, bold, and underlined; each border, close mark, and other title is dim; the marked title has the accent color', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // A pane of 94 columns shows Doc 1 to Doc 4 and the bar. Doc 4 is in view.
  const ui = await $.ui.mount(fullPane(94))
  const dim = (count: number) => Array(count).fill('dim')
  // The top line: "+" and 4 tabs. The title line: "│", "+", "│" of "+", then "│", the title, "✕", "│" of each tab.
  const looks = (titles: Record<number, string>) => ({
    top: dim(5),
    titles: Array.from({ length: 19 }, (_, index) => titles[index] ?? 'dim'),
    line: ['dim'],
    inverse: 0,
  })
  expect(await colorsOf(ui)).toEqual(looks({ 16: 'text+b+u' }))
  // The keys come to the tab row with no press: the title in view has the accent color, and stays bold and underlined.
  await ring($, 'keys-tabs')
  expect(await colorsOf(ui)).toEqual(looks({ 16: 'suggestion+b+u' }))
  // Left marks Doc 3, which is not in view: its title has the accent color, with no bold and no underline.
  await stopKey(ui, 'left')
  expect(await colorsOf(ui)).toEqual(looks({ 12: 'suggestion', 16: 'text+b+u' }))
  // The selector is in view and the keys are on "+": "+" has the accent color, bold and underlined.
  for (let step = 0; step < 4; step++) await stopKey(ui, 'left')
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['+'])
  expect(await colorsOf(ui)).toEqual(looks({ 1: 'suggestion+b+u' }))
  await ring($)
  expect(await colorsOf(ui)).toEqual(looks({ 1: 'text+b+u' }))
  await ui.unmount()
})

test('a press gives the keys to the tab row with no mark; a key that the mod uses, or a ring move with no press, shows the mark', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 3; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  await press(ui, paths[0] as string)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 0'], []])
  // Up and Down go on: they scroll the document, and show no mark.
  await stopKey(ui, 'down')
  await stopKey(ui, 'up')
  expect(await markedOf(ui)).toEqual([])
  // The first Right shows the mark and moves it from the pressed tab.
  await stopKey(ui, 'right')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await press(ui, 'pick')
  expect(await markedOf(ui)).toEqual([])
  // The keys leave the pane, and the focus chord puts the ring on the tab row again: the mark shows at once.
  await ring($)
  await ringToTabs($)
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

test('a show of a tab that is open keeps its scroll position', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await show($, NOTES, 'Notes')
  expect(await topOf(ui)).toBe(30)
  await ui.unmount()
})

test('a press with the left button anywhere on a row opens its document, and other pointer events do not', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  const at = { x: 40, y: 1, in: `pick ${PLAN}` }
  await ui.pointer({ type: 'move', ...at })
  await ui.pointer({ type: 'down', button: 'right', ...at } as never)
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.pointer({ type: 'down', button: 'left', ...at })
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('the line above the prompt counts no tab when the selector is in view with no tab', async ($, on) => {
  engine(on, {})
  await $.command.run(command(200))
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('0 tabs open in /sidecar')
  await ui.unmount()
})

test('the line above the prompt counts the open tabs when the selector is in view', async ($, on) => {
  const files = docsOf(2)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, 'Doc')
  const docked = await $.ui.mount(pane(100))
  await press(docked, 'pick')
  // The selector is in view: the pane draws no document.
  expect(await docked.find({ type: 'Markdown' })).toBeUndefined()
  await docked.unmount()
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('2 tabs open in /sidecar')
  await ui.unmount()
})

test('the line above the prompt counts three tabs with a document in view', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, 'Doc')
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('3 tabs open in /sidecar')
  await ui.unmount()
})

test('a store value that is not a list stops the command, and the pane does not open', async ($, on) => {
  const seen = engine(on, {})
  seen.store['documents -home-u-app'] = { value: { path: PLAN }, version: 1 }
  let failed = false
  await $.command.run(command(200)).catch(() => {
    failed = true
  })
  expect(failed).toBe(true)
  expect(seen.opens).toEqual([])
})

test('with no home folder in the environment, the Path column shows the complete path', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  for (const env of [{}, { HOME: '' }]) {
    seen.env = env
    await show($, PLAN, 'Plan')
    await show($, NOTES, 'Notes')
    const ui = await $.ui.mount(pane(120))
    await press(ui, `close ${PLAN}`)
    await press(ui, 'pick')
    expect((await rowsOf(ui)).map(row => row.cells[1])).toEqual([PLAN])
    await ui.unmount()
  }
})

test('a document that becomes shorter shows its last rows, and the wheel moves from there', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  await scroll($, 80)
  expect(await topOf(ui)).toBe(80)
  // The file is rewritten, and the ruler measures 30 rows: the last first row is 30 - 15 = 15.
  await ui.post({ rows: 30 }, { in: 'pane-ruler' })
  expect(await topOf(ui)).toBe(15)
  await scroll($, -3)
  expect(await topOf(ui)).toBe(12)
  await ui.unmount()
})

test('a show with a new title changes the title in the list of the project', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  await show($, PLAN, 'Plan, second draft')
  expect(seen.store['documents -home-u-app']?.value).toEqual([{ path: PLAN, title: 'Plan, second draft', shown: seen.now }])
})

test('in the selector, the tab that was in view is drawn closed and dim like the other tabs', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  // The one tab has a title room of 83 (the 90 columns after the "+" tab, less 7). Each part of the tab of the plan on
  // its top and its title line: [text, color, dim, bold, underline]. Then its part of the line below the tabs: [text, dim].
  const tabOf = async () => {
    const [, top, middle, bottom] = await linesOf(ui)
    const parts = [...(top?.parts ?? []), ...(middle?.parts ?? [])].filter(part => part.x >= 7)
    return [
      ...parts.map(part => [part.text, part.props.color, part.props.dimColor, part.props.bold, part.props.underline]),
      [bottom?.parts[0]?.text.slice(7, 96), bottom?.parts[0]?.props.dimColor],
    ]
  }
  const dim = [undefined, true, undefined, undefined]
  const none = [undefined, undefined, undefined, undefined]
  // In view: the title is bright, bold, and underlined. The borders and the close mark are dim.
  expect(await tabOf()).toEqual([
    [`╭${'─'.repeat(87)}╮ `, ...dim],
    ['│ ', ...dim], ['Plan', 'text', undefined, true, true], [' ', ...none], ['✕', ...dim], [' │ ', ...dim],
    [`╯${' '.repeat(87)}╰`, true],
  ])
  await press(ui, 'pick')
  expect(await tabOf()).toEqual([
    [`╭${'─'.repeat(87)}╮ `, ...dim],
    ['│ ', ...dim], ['Plan', ...dim], [' ', ...none], ['✕', ...dim], [' │ ', ...dim],
    [`┴${'─'.repeat(87)}┴`, true],
  ])
  await ui.unmount()
})

test('the scroll bar moves the selector too', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(60))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  await ui.post({ rows: 96 }, { in: 'pane-ruler' })
  await ui.post({ top: 5 }, { in: 'pane-bar' })
  expect(await topOf(ui)).toBe(5)
  await ui.unmount()
})

test('a close in the selector of a tab that was not in view keeps the tab in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, PLAN)
  await press(ui, 'pick')
  await press(ui, `close ${THIRD}`)
  expect(values.shown).toBe(PLAN)
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('a press on the title or a border of a tab shows it, and a press in a gap, with another button, or on the empty bar row does nothing', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // The document has 57 columns. The tab of the plan is columns 7 to 30, the tab of the notes 32 to 55.
  const ui = await $.ui.mount(pane(60))
  const text = async () => (await ui.find({ type: 'Markdown' }))?.text
  // The top border, the left border, and the bottom border of the tab of the plan.
  for (const [x, y] of [[7, 1], [7, 2], [30, 3]] as const) {
    await press(ui, NOTES)
    await pressAt(ui, x, y)
    expect(await text()).toBe('The plan.')
  }
  // The column between the two tabs, the column after the last tab, the columns before and after "+", and the bar row.
  for (const [x, y] of [[31, 2], [56, 2], [0, 2], [6, 2], [34, 0]] as const) {
    await pressAt(ui, x, y)
    expect(await labelsOf(ui)).toEqual(['+', 'Plan', '✕', 'Notes', '✕'])
    expect(await text()).toBe('The plan.')
  }
  await ui.pointer({ type: 'down', x: 34, y: 2, button: 'right', in: 'tab-row' })
  expect(await text()).toBe('The plan.')
  // The border of the "+" tab opens the selector.
  await pressAt(ui, 1, 3)
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('the part of the tab row under the pointer has the highlight', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(60))
  const lit = async () => (await linesOf(ui)).flatMap(line => line.parts)
    .filter(part => part.props.backgroundColor === '#3d3558').map(part => [part.text, part.x])
  expect(await lit()).toEqual([])
  // Each tab has a title room of 18: the title of the plan is columns 9 to 26, its close mark column 28.
  for (const [x, expected] of [[3, [[' ', 2], ['+', 3], [' ', 4]]], [12, [['Plan', 9]]], [28, [['✕', 28]]], [53, [['✕', 53]]], [31, []]] as const) {
    await ui.pointer({ type: 'move', x, y: 2, in: 'tab-row' })
    expect(await lit()).toEqual(expected)
  }
  await ui.pointer({ type: 'enter', x: 35, y: 1, in: 'tab-row' })
  expect(await lit()).toEqual([['Notes', 34]])
  await ui.pointer({ type: 'leave', x: 35, y: 1, in: 'tab-row' })
  expect(await lit()).toEqual([])
  await ui.unmount()
})

test('a new tab, a tab from the selector, and a tab that Claude shows come into the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 9; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths.slice(0, 8)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The row holds 4 tabs: it shows tabs 4 to 7.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // The bar moves the row to tabs 0 to 3. A show of tab 1 by Claude keeps the row.
  await pressAt(ui, 8, 0)
  await show($, paths[1] as string, 'Doc 1')
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  // A show by Claude of a tab out of the row puts it in the row: on the left, and on the right.
  await pressAt(ui, 126, 0)
  await pressAt(ui, 126, 0)
  expect(await row()).toEqual(['Doc 2', 'Doc 3', 'Doc 4', 'Doc 5'])
  await show($, paths[0] as string, 'Doc 0')
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await show($, paths[6] as string, 'Doc 6')
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  await pressAt(ui, 8, 0)
  // A new tab goes to the right end, in the row.
  await show($, paths[8] as string, 'Doc 8')
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 8'])
  // A close of a tab that is not in view keeps the first tab of the row.
  await pressAt(ui, 8, 0)
  await press(ui, `close ${paths[0]}`)
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4'])
  await pressAt(ui, 8, 0)
  await press(ui, paths[2] as string)
  for (let step = 0; step < 4; step++) await pressAt(ui, 126, 0)
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 8'])
  expect(await inView(ui)).toEqual([])
  // A close of a tab that is not in view does not slide the row to the tab in view. The row keeps its 4 tabs.
  await press(ui, `close ${paths[8]}`)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // A tab from the selector goes to the right end, in the row.
  await pressAt(ui, 8, 0)
  await press(ui, 'pick')
  await pressRow(ui, paths[0] as string)
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 0'])
  await ui.unmount()
})

test('when the tabs fit again, the bar goes, its row stays empty, and the tabs keep their rows', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, 'Doc')
  const ui = await $.ui.mount(pane(130))
  expect((await linesOf(ui))[0]?.columns).toBe(127)
  await press(ui, `close ${paths[4]}`)
  const lines = await linesOf(ui)
  expect(lines[0]?.parts).toEqual([])
  expect(lines.map(line => line.columns)).toEqual([0, 127, 127, 127])
  expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 5, paddingLeft: 1 })
  expect(await labelsOf(ui)).toEqual(['+', ...Array(4).fill(['Doc', '✕']).flat()])
  await ui.unmount()
})

test('on a surface with no Client element, a press on a tab button shows it, and a press on its close mark closes it', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(60), surface })
    await ui.press({ key: PLAN })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
    await ui.press({ key: 'pick' })
    expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
    await ui.press({ key: NOTES })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...pane(60), surface: 'mobile' })
  await ui.press({ key: `close ${NOTES}` })
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('a press on the tab row or on a row of the selector asks for the keyboard for the docked pane, before it acts', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const closes: unknown[] = []
  seen.onClose = e => closes.push({ e, opens: seen.opens.length })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const asked = { id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent', focus: true }
  const ui = await $.ui.mount(pane(100))
  seen.opens.length = 0
  await press(ui, PLAN)
  await press(ui, 'pick')
  await press(ui, `close ${PLAN}`)
  await pressRow(ui, PLAN)
  expect(seen.opens).toEqual([asked, asked, asked, asked])
  // The close of the last tab: the ask comes first, so it does not open the closed pane again.
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  expect(closes).toEqual([{ e: { id: 'sidecar', origin: { kind: 'plugin' } }, opens: 6 }])
  await ui.unmount()
})

test('a press in the pane of the full window asks for no keyboard: that pane has it', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const full = { ...pane(100), props: { ...pane(100).props, placement: 'full' } } as const
  const ui = await $.ui.mount(full)
  seen.opens.length = 0
  await press(ui, PLAN)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  expect(seen.opens).toEqual([])
  await ui.unmount()
})

test('after a continue, a /resume, or /sidecar, the tab in view is in the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 7; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  resumable(on)
  on('session.load', () => ({ skip: 'the test binds no conversation' }))
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The row holds 4 tabs. The last tab is in view.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  for (const restart of [() => $.session.start(START), () => $.session.load({}), () => $.command.run(command(200))]) {
    // The bar moves the row to its start, as the first tab of a new process is.
    await pressAt(ui, 8, 0)
    expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
    await restart()
    expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
    expect(await inView(ui)).toEqual(['Doc 6'])
  }
  await ui.unmount()
})

// The pane in the full window, with the keyboard.
function fullPane(bodyColumns: number) {
  return { ...pane(bodyColumns), props: { ...pane(bodyColumns).props, placement: 'full', isFocused: true } } as const
}

// The person moves the ring of the pane onto an element of the mod (a stop), or onto a stop of Claude Code (no element).
function ring($: Engine, element?: string) {
  return $.ui.focus({ component: 'Pane', requestId: 'sidecar', element, origin: { kind: 'person' } } as never)
}

// A key that a hidden stop of the full window hears. The ring is on that stop: the tab row or the rows of the selector.
function stopKey(ui: Mount, key: string, stop: 'keys-tabs' | 'keys-rows' = 'keys-tabs') {
  return (ui as unknown as { key: (e: object) => Promise<void> }).key({ key, in: stop })
}

// The tab that the keys chose: its "+" or its title has the accent color of the theme.
async function markedOf(ui: Mount) {
  const [, , titles] = await linesOf(ui as never)
  return (titles?.parts ?? []).filter(part => (part.isBox || part.text === '+') && part.props.color === 'suggestion').map(part => part.text.trim())
}

test('in the full window, the keys of the tab row choose a tab with Left and Right, and Enter shows it', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The row holds 4 tabs: Doc 4 to Doc 7.
  const ui = await $.ui.mount(fullPane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await markedOf(ui)).toEqual([])
  // The bar moves the row away from the tab in view. The first key marks the tab in view, and the row slides to it.
  await pressAt(ui, 8, 0)
  await ring($, 'keys-tabs')
  await stopKey(ui, 'x')
  expect(await markedOf(ui)).toEqual(['Doc 7'])
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // Left chooses the tab on its left, and the row slides to it.
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 6'])
  for (let step = 0; step < 4; step++) await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  expect(await row()).toEqual(['Doc 2', 'Doc 3', 'Doc 4', 'Doc 5'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text 7.')
  await stopKey(ui, 'return')
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text 2.')
  expect(await inView(ui)).toEqual(['Doc 2'])
  await stopKey(ui, 'right')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  // A key that the row does not use changes nothing.
  await stopKey(ui, 'x')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  // The "+" tab is first: Left stops there, and Enter opens the selector.
  for (let step = 0; step < 6; step++) await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['+'])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['+'])
  // Right stops at the last tab, and the row slides to it.
  for (let step = 0; step < 10; step++) await stopKey(ui, 'right')
  expect(await markedOf(ui)).toEqual(['Doc 7'])
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await ui.unmount()
})

test('in the full window, the scroll keys that the tab row does not use move the document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(fullPane(60))
  await ui.post({ rows: 96 }, { in: 'pane-ruler' })
  // The first row in view can be row 0 to row 81. One page is 13 rows.
  for (const [key, top] of [['down', 1], ['down', 2], ['up', 1], ['pagedown', 14], ['end', 81], ['down', 81], ['pageup', 68], ['home', 0], ['up', 0]] as const) {
    await ring($, 'keys-tabs')
    await stopKey(ui, key)
    expect(await topOf(ui)).toBe(top)
  }
  // Left and Right choose a tab, and do not move the document.
  await stopKey(ui, 'pagedown')
  await stopKey(ui, 'left')
  expect(await topOf(ui)).toBe(13)
  // A document that fits does not move.
  await ui.post({ rows: 15 }, { in: 'pane-ruler' })
  await stopKey(ui, 'down')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('in the full window, the keys of the selector rows choose a row with Up and Down, and Enter opens it', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  seen.now += HOUR
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(fullPane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  // With no selector, there is no stop for its rows.
  expect(await ui.find({ type: 'Client', key: 'keys-rows' })).toBeUndefined()
  await press(ui, 'pick')
  expect(await ui.find({ type: 'Client', key: 'keys-rows' })).toBeDefined()
  const lit = async () => (await rowsOf(ui)).map(one => one.background)
  expect((await rowsOf(ui)).map(one => one.cells[0])).toEqual(['Notes', 'Plan'])
  expect(await lit()).toEqual([undefined, '#2b2640'])
  // The first key starts at the first row. The chosen row has the highlight of the pointer.
  for (const [key, expected] of [
    ['up', ['#3d3558', '#2b2640']],
    ['down', [undefined, '#3d3558']],
    ['down', [undefined, '#3d3558']],
    ['up', ['#3d3558', '#2b2640']],
    ['left', ['#3d3558', '#2b2640']],
    ['down', [undefined, '#3d3558']],
  ] as const) {
    await ring($, 'keys-rows')
    await stopKey(ui, key, 'keys-rows')
    expect(await lit()).toEqual(expected)
  }
  // The keys of the rows put no mark in the tab row.
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'return', 'keys-rows')
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  expect(await labelsOf(ui)).toEqual(['+', 'Third', '✕', 'Plan', '✕'])
  // The selector went away. Its stop stays while the ring is on it, and the keys are in the tab row, on the opened tab.
  expect(await ui.find({ type: 'Client', key: 'keys-rows' })).toBeDefined()
  expect(await markedOf(ui)).toEqual(['Plan'])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Third'])
  await ui.unmount()
})

test('a row that the keys choose comes completely into view: each row has 3 lines', async ($, on) => {
  const entries = Array.from({ length: 20 }, (_, index) => ({ path: `${FOLDER}/doc${index}.md`, title: `Doc ${index}`, shown: index }))
  const seen = engine(on, Object.fromEntries(entries.map(one => [one.path, 'Text.'])))
  seen.store['documents -home-u-app'] = { value: entries, version: 1 }
  await $.command.run(command(200))
  const ui = await $.ui.mount(fullPane(100))
  // The header row and the line, then 20 rows of 3 lines: 62 rows. The window shows 15 rows.
  await ui.post({ rows: 62 }, { in: 'pane-ruler' })
  // The first key puts the keys on row 0.
  await ring($, 'keys-rows')
  await stopKey(ui, 'up', 'keys-rows')
  expect(await topOf(ui)).toBe(0)
  // Row 4 is on rows 14 to 16: the first row in view is 2.
  for (let step = 0; step < 4; step++) await stopKey(ui, 'down', 'keys-rows')
  expect(await topOf(ui)).toBe(2)
  // Row 7 is on rows 23 to 25.
  for (let step = 0; step < 3; step++) await stopKey(ui, 'down', 'keys-rows')
  expect(await topOf(ui)).toBe(11)
  // Up to row 1, on rows 5 to 7.
  for (let step = 0; step < 6; step++) await stopKey(ui, 'up', 'keys-rows')
  expect(await topOf(ui)).toBe(5)
  // A row in view does not move the list.
  await stopKey(ui, 'down', 'keys-rows')
  expect(await topOf(ui)).toBe(5)
  await ui.unmount()
})

test('the pane has hidden stops of the ring: Buttons in the docked pane, Clients in the full window', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  for (const [mount, type, other] of [[pane(100), 'Button', 'Client'], [fullPane(100), 'Client', 'Button']] as const) {
    const ui = await $.ui.mount(mount)
    const stops = async () => [type, other].map(async one => [one, (await ui.find({ type: one, key: 'keys-tabs' })) !== undefined])
    expect(await Promise.all(await stops())).toEqual([[type, true], [other, false]])
    expect(await ui.find({ type, key: 'keys-rows' })).toBeUndefined()
    await press(ui, `close ${PLAN}`)
    await press(ui, 'pick')
    expect(await ui.find({ type, key: 'keys-rows' })).toBeDefined()
    // The stops take no room: they are in a Box of no width over the tab area.
    const box = (await partsOf(ui)).tabRow?.children?.[1]
    expect(box?.props).toMatchObject({ position: 'absolute', width: 0, overflow: 'hidden' })
    await ui.unmount()
    await show($, PLAN, 'Plan')
  }
  // The mobile app and VS Code have no stops.
  const mobile = await $.ui.mount({ ...pane(100), surface: 'mobile' })
  expect(await mobile.find({ type: 'Button', key: 'keys-tabs' })).toBeUndefined()
  await mobile.unmount()
})

test('a show by Claude while the keys are in the tab row moves the mark to the shown tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(110))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 6'])
  await show($, paths[1] as string, 'Doc 1')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  expect(await inView(ui)).toEqual(['Doc 1'])
  // The next key starts from the shown tab, and the tab stays in the row.
  await stopKey(ui, 'right')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  expect(await inView(ui)).toEqual(['Doc 1'])
  await ui.unmount()
})

test('the mark of the keys stays on a tab of the list, in the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(130))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 6'])
  // The bar moves the row to its start: the mark goes to the nearest tab in the row.
  await pressAt(ui, 8, 0)
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  // A press on a title moves the keys to that tab, and the mark shows at the next Left or Right.
  await press(ui, paths[2] as string)
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'right')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  // The close of the marked tab: the keys go to the tab in view, its neighbor. Left goes on from there.
  await press(ui, `close ${paths[2]}`)
  expect(await inView(ui)).toEqual(['Doc 3'])
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await ui.unmount()
})

test('when the pane gets narrower or wider, the tab in view comes into the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  await show($, paths[4] as string, 'Doc 4')
  // At 202 columns the row shows 4 tabs, and Doc 4 is in view: the row is Doc 1 to Doc 4.
  const ui = await $.ui.mount(pane(202))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4'])
  // The bar moves the row away from the tab in view. A narrower pane brings the tab in view back into the row.
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  // At 82 columns 4 tabs have a title room of 11: the row shows 3 tabs.
  await ui.redraw({ ...pane(82).props })
  expect(await row()).toEqual(['Doc 2', 'Doc 3', 'Doc 4'])
  // The same number of tabs at a new width keeps the row.
  await pressAt(ui, 8, 0)
  await ui.redraw({ ...pane(84).props })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2'])
  await ui.unmount()
})

test('after a continue with a tab in view whose file is gone, its neighbor is in the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 7; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  resumable(on)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  await pressAt(ui, 8, 0)
  await ui.unmount()
  delete files[paths[6] as string]
  await $.session.start(START)
  const again = await $.ui.mount(pane(130))
  expect((await labelsOf(again)).filter(one => one !== '✕').slice(1)).toEqual(['Doc 2', 'Doc 3', 'Doc 4', 'Doc 5'])
  expect(await inView(again)).toEqual(['Doc 5'])
  await again.unmount()
})

test('the desktop app draws the tab row as a pointer area', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount({ ...pane(60), surface: 'desktop' })
  expect(await ui.find({ type: 'Client', key: 'tab-row' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: PLAN })).toBeUndefined()
  // The hidden stops of the ring are for the terminal: the desktop app draws a Button as a button.
  expect(await ui.find({ type: 'Button', key: 'keys-tabs' })).toBeUndefined()
  await ui.unmount()
})

test('a pane that loses the keyboard draws no mark, and the keys start again at the tab in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Plan'])
  await ui.redraw({ ...fullPane(100).props, isFocused: false })
  expect(await markedOf(ui)).toEqual([])
  await ui.redraw({ ...fullPane(100).props })
  expect(await markedOf(ui)).toEqual([])
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Notes'])
  await ui.unmount()
})

test('a selector that comes back chooses its first row while the ring is on its stop, and no row while the ring is on the tab row', async ($, on) => {
  const FOURTH = `${FOLDER}/fourth.md`
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.', [FOURTH]: 'The fourth.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  await show($, FOURTH, 'Fourth')
  const ui = await $.ui.mount(fullPane(116))
  for (const path of [PLAN, NOTES, THIRD]) await press(ui, `close ${path}`)
  await press(ui, 'pick')
  await ring($, 'keys-rows')
  await stopKey(ui, 'down', 'keys-rows')
  expect((await rowsOf(ui)).map(one => one.background)).toEqual([undefined, '#3d3558', undefined])
  // Claude shows a document: the selector goes, and the keys are in the tab row, on the shown tab.
  await show($, FOURTH, 'Fourth')
  expect(await markedOf(ui)).toEqual(['Fourth'])
  await stopKey(ui, 'left', 'keys-rows')
  expect(await markedOf(ui)).toEqual(['+'])
  // Enter on "+" brings the selector back. The ring is still on the stop of the rows: the first row is chosen.
  await stopKey(ui, 'return', 'keys-rows')
  expect(await markedOf(ui)).toEqual([])
  expect((await rowsOf(ui)).map(one => one.background)).toEqual(['#3d3558', '#2b2640', undefined])
  await stopKey(ui, 'down', 'keys-rows')
  expect((await rowsOf(ui)).map(one => one.background)).toEqual([undefined, '#3d3558', undefined])
  // With the ring on the tab row, Enter on "+" leaves the mark on "+", and no row is chosen until the ring is on the rows.
  await show($, FOURTH, 'Fourth')
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  await stopKey(ui, 'return')
  expect(await markedOf(ui)).toEqual(['+'])
  expect((await rowsOf(ui)).map(one => one.background)).toEqual([undefined, '#2b2640', undefined])
  await ring($, 'keys-rows')
  expect((await rowsOf(ui)).map(one => one.background)).toEqual(['#3d3558', '#2b2640', undefined])
  await ui.unmount()
})

test('the ring moves the keys: onto the tab row it marks the tab in view, off the stops it marks nothing', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(fullPane(100))
  expect(await markedOf(ui)).toEqual([])
  expect(await ring($, 'keys-tabs')).toEqual({})
  expect(await markedOf(ui)).toEqual(['Third'])
  // The ring goes on to the close mark of the pane: one mark, the one of Claude Code.
  await ring($)
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual([])
  // With the selector in view, the ring onto the tab row marks "+".
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  await ring($, 'keys-tabs')
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

test('a ring move that Claude Code refuses changes nothing', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(fullPane(100))
  seen.ringDeny = 'another move came first'
  expect(await ring($, 'keys-tabs')).toEqual({ deny: 'another move came first' })
  expect(await markedOf(ui)).toEqual([])
  seen.ringDeny = undefined
  await ring($, 'keys-tabs')
  seen.ringDeny = 'another move came first'
  await ring($)
  expect(await markedOf(ui)).toEqual(['Notes'])
  await ui.unmount()
})

test('the ring onto the selector rows brings the first row into view', async ($, on) => {
  const entries = Array.from({ length: 20 }, (_, index) => ({ path: `${FOLDER}/doc${index}.md`, title: `Doc ${index}`, shown: index }))
  const seen = engine(on, Object.fromEntries(entries.map(one => [one.path, 'Text.'])))
  seen.store['documents -home-u-app'] = { value: entries, version: 1 }
  await $.command.run(command(200))
  const ui = await $.ui.mount(fullPane(100))
  await ui.post({ rows: 62 }, { in: 'pane-ruler' })
  await ui.post({ top: 20 }, { in: 'pane-bar' })
  expect(await topOf(ui)).toBe(20)
  // Row 0 is on rows 2 to 4, below the header and the line.
  await ring($, 'keys-rows')
  expect(await topOf(ui)).toBe(2)
  await ui.unmount()
})

test('after Enter on a row whose file is gone, the chosen row stays in the list', async ($, on) => {
  const FOURTH = `${FOLDER}/fourth.md`
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.', [FOURTH]: 'The fourth.' }
  const seen = engine(on, files)
  for (const [path, title] of [[PLAN, 'Plan'], [NOTES, 'Notes'], [THIRD, 'Third'], [FOURTH, 'Fourth']] as const) {
    seen.now += HOUR
    await show($, path, title)
  }
  const ui = await $.ui.mount(fullPane(116))
  for (const path of [PLAN, NOTES, THIRD]) await press(ui, `close ${path}`)
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(one => one.cells[0])).toEqual(['Third', 'Notes', 'Plan'])
  await ring($, 'keys-rows')
  await stopKey(ui, 'down', 'keys-rows')
  await stopKey(ui, 'down', 'keys-rows')
  delete files[PLAN]
  await stopKey(ui, 'return', 'keys-rows')
  // The row of the gone file leaves the selector. The last row is chosen.
  expect((await rowsOf(ui)).map(one => [one.cells[0], one.background])).toEqual([['Third', undefined], ['Notes', '#3d3558']])
  await ui.unmount()
})

// Five documents: Doc 0 to Doc 4. Doc 3 and Doc 4 are open, Doc 4 is in view, and the selector lists Doc 2, Doc 1, Doc 0.
// The ring is on the stop of the rows, and the first row is chosen.
async function rowsWithKeys($: Engine, on: On) {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  resumable(on)
  const paths = Object.keys(files)
  for (const path of paths) {
    seen.now += HOUR
    await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  }
  const ui = await $.ui.mount(fullPane(130))
  // The row shows Doc 1 to Doc 4. After the close of Doc 2, the 4 tabs that are left fit.
  for (const path of paths.slice(0, 3).reverse()) await press(ui, `close ${path}`)
  await press(ui, 'pick')
  await ring($, 'keys-rows')
  expect((await rowsOf(ui)).map(one => [one.cells[0], one.background])).toEqual([['Doc 2', '#3d3558'], ['Doc 1', '#2b2640'], ['Doc 0', undefined]])
  return { ui, files, paths }
}

test('when the selector goes while the keys are in its rows, the keys are in the tab row, on the tab in view', async ($, on) => {
  const { ui, files, paths } = await rowsWithKeys($, on)
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕')
  // Each way the rows go. After each: the keys are on the tab in view; Left moves them, Enter shows the marked tab.
  const ways: [string, () => Promise<unknown>, string][] = [
    ['Enter on a row', () => stopKey(ui, 'return', 'keys-rows'), 'Doc 2'],
    ['a press on a row', () => ui.post({}, { in: `pick ${paths[1]}` }), 'Doc 1'],
    ['a show by Claude', () => show($, paths[3] as string, 'Doc 3'), 'Doc 3'],
    ['a press on a tab', () => press(ui, paths[4] as string), 'Doc 4'],
    // The step before left Doc 3 in view.
    ['/sidecar', () => $.command.run(command(200)), 'Doc 3'],
  ]
  for (const [way, act, marked] of ways) {
    await press(ui, 'pick')
    if ((await rowsOf(ui)).length === 0) throw new Error(`no rows before ${way}`)
    await act()
    // Enter is a key, and the mark shows. A press gives the keys with no mark. A show and /sidecar leave the mark
    // hidden after the press on "+". Left shows the mark and moves it.
    expect([way, await markedOf(ui)]).toEqual([way, way === 'Enter on a row' ? [marked] : []])
    expect([way, await inView(ui)]).toEqual([way, [marked]])
    await stopKey(ui, 'left', 'keys-rows')
    await stopKey(ui, 'return', 'keys-rows')
    const left = (await row())[(await row()).indexOf(marked) - 1]
    expect([way, await inView(ui)]).toEqual([way, [left]])
  }
  expect(Object.keys(files).length).toBe(5)
  await ui.unmount()
})

test('when the last row goes because its file is gone, the keys are in the tab row, on "+"', async ($, on) => {
  const { ui, files, paths } = await rowsWithKeys($, on)
  for (const path of paths.slice(0, 2)) {
    await press(ui, 'pick')
    await ui.post({}, { in: `pick ${path}` })
  }
  await press(ui, 'pick')
  await ring($, 'keys-rows')
  expect((await rowsOf(ui)).map(one => one.cells[0])).toEqual(['Doc 2'])
  delete files[paths[2] as string]
  await stopKey(ui, 'return', 'keys-rows')
  expect((await ui.find({ type: 'Text', text: 'No documents' }))).toBeDefined()
  expect(await markedOf(ui)).toEqual(['+'])
  await stopKey(ui, 'right', 'keys-rows')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await stopKey(ui, 'left', 'keys-rows')
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

test('the stop of the rows is drawn while the selector shows rows or the ring is on it, and not else', async ($, on) => {
  const { ui, paths } = await rowsWithKeys($, on)
  const stops = async () => (await ui.find({ type: 'Client', key: 'keys-rows' })) !== undefined
  expect(await stops()).toBe(true)
  // The rows go: the stop stays while the ring is on it.
  await stopKey(ui, 'return', 'keys-rows')
  expect(await stops()).toBe(true)
  // The ring leaves it: the stop goes at the next draw.
  await ring($)
  expect(await stops()).toBe(false)
  // A selector with no rows has no stop.
  for (const path of paths.slice(0, 2)) {
    await press(ui, 'pick')
    await ui.post({}, { in: `pick ${path}` })
  }
  await press(ui, 'pick')
  expect((await ui.find({ type: 'Text', text: 'No documents' }))).toBeDefined()
  expect(await stops()).toBe(false)
  await ui.unmount()
})

test('a press on the close mark of a tab that is not marked keeps the place of the mark, with no mark', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Notes'])
  await press(ui, `close ${PLAN}`)
  expect(await markedOf(ui)).toEqual([])
  // Left goes on from Notes, not from Third, the tab in view.
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

test('after a scroll, the chosen row is a row that is completely in view', async ($, on) => {
  const entries = Array.from({ length: 20 }, (_, index) => ({ path: `${FOLDER}/doc${index}.md`, title: `Doc ${index}`, shown: index }))
  const seen = engine(on, Object.fromEntries(entries.map(one => [one.path, 'Text.'])))
  seen.store['documents -home-u-app'] = { value: entries, version: 1 }
  await $.command.run(command(200))
  const ui = await $.ui.mount(fullPane(100))
  // Row i is on rows 2 + 3 i to 4 + 3 i: 2 + 60 = 62 rows. The window shows 15 rows.
  await ui.post({ rows: 62 }, { in: 'pane-ruler' })
  const chosen = async () => (await rowsOf(ui)).findIndex(one => one.background === '#3d3558')
  await ring($, 'keys-rows')
  expect(await chosen()).toBe(0)
  // PageDown: rows 13 to 27 are in view. Row 0 went out above: row 4 (rows 14 to 16) is the first row in view.
  await stopKey(ui, 'pagedown', 'keys-rows')
  expect(await topOf(ui)).toBe(13)
  expect(await chosen()).toBe(4)
  // Down goes on from there.
  await stopKey(ui, 'down', 'keys-rows')
  expect(await chosen()).toBe(5)
  // Home: rows 0 to 14 are in view. Row 5 (rows 17 to 19) went out below: row 3 (rows 11 to 13) is the last
  // row completely in view, because row 4 is on rows 14 to 16.
  await stopKey(ui, 'home', 'keys-rows')
  expect(await topOf(ui)).toBe(0)
  expect(await chosen()).toBe(3)
  // The bar moves the list to row 47, the end: rows 47 to 61. Row 3 went out above: row 15 (rows 47 to 49) is first.
  await ui.post({ top: 47 }, { in: 'pane-bar' })
  expect(await chosen()).toBe(15)
  // Enter opens the chosen row, which the person sees.
  await stopKey(ui, 'return', 'keys-rows')
  expect(await inView(ui)).toEqual(['Doc 15'])
  await ui.unmount()
})

// A drag in the tab row: the button goes down at the first point, the pointer moves through the others,
// and the button comes up at the last point.
async function dragAt(ui: Mount, points: [number, number][]) {
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const [x0, y0] = points[0] as [number, number]
  await pointer({ type: 'down', x: x0, y: y0, button: 'left', in: 'tab-row' })
  for (const [x, y] of points.slice(1)) await pointer({ type: 'move', x, y, button: 'left', in: 'tab-row' })
  const [x1, y1] = points[points.length - 1] as [number, number]
  await pointer({ type: 'up', x: x1, y: y1, button: 'left', in: 'tab-row' })
}

// Four tabs, Doc 0 to Doc 3, at a pane of 103 columns: the tab row has 100 columns, and 4 tabs share 93 of them.
// Each tab is 23 columns wide (a title room of 16), and the title of tab i starts at column 9 + 23 i. Doc 3 is in view.
async function fourTabs($: Engine, on: On) {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(103))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  return { ui, row, seen, paths, files }
}
const titleX = (index: number) => 10 + 23 * index

test('a drag moves a tab: the tabs change places while the pointer moves, and the order stays after the release', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  // To the right, one place at a time. The press shows the tab.
  await pointer({ type: 'down', x: titleX(0), y: 2, button: 'left', in: 'tab-row' })
  expect(await inView(ui)).toEqual(['Doc 0'])
  await pointer({ type: 'move', x: titleX(0) + 15, y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(1), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(2), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await pointer({ type: 'up', x: titleX(2), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  // A move after the release moves nothing.
  await pointer({ type: 'move', x: titleX(0), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  // To the left, over two places in one move.
  await dragAt(ui, [[titleX(3), 2], [titleX(1), 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  // Back to the start place: the old order.
  await dragAt(ui, [[titleX(1), 2], [titleX(3), 2], [titleX(1), 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  // A press with no move shows the tab and moves nothing.
  await dragAt(ui, [[titleX(2), 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('a drag stops after "+" and at the last tab of the row, also with the pointer outside the row', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Over "+", and left of the pane: the tab stops at the first place.
  await dragAt(ui, [[titleX(2), 2], [3, 2], [-20, 2]])
  expect(await row()).toEqual(['Doc 2', 'Doc 0', 'Doc 1', 'Doc 3'])
  // Past the last tab, and right of the pane: the tab stops at the last place.
  await dragAt(ui, [[titleX(1), 2], [110, 2], [400, 2]])
  expect(await row()).toEqual(['Doc 2', 'Doc 1', 'Doc 3', 'Doc 0'])
  // The pointer above and below the row, over the document and the chat: the column chooses the place.
  await dragAt(ui, [[titleX(3), 2], [titleX(2), -5], [titleX(1), 0], [titleX(0), 30]])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 1', 'Doc 3'])
  await ui.unmount()
})

test('a press on "+" or on a close mark starts no drag', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await dragAt(ui, [[3, 2], [titleX(2), 2]])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  expect(await inView(ui)).toEqual(['+'])
  // The close mark of Doc 1 is at column 7 + 23 + 19. The close acts at the press, and the move moves nothing.
  await dragAt(ui, [[7 + 23 + 19, 2], [titleX(3), 2]])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  expect(paths.length).toBe(4)
  await ui.unmount()
})

test('in a row that slid, a drag moves the tab among the tabs in view, to the right place of the list, and the row does not slide', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  resumable(on)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // At 130 columns the row shows 4 tabs, each 30 columns wide. The bar moves the row to start at Doc 3.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await pressAt(ui, 7, 0)
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  // Drag Doc 3, the first tab in view, to the last place in view, past the edge.
  await dragAt(ui, [[10, 2], [40, 2], [80, 2], [130, 2]])
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 3'])
  // The whole list: Doc 3 is at the place of Doc 6, before Doc 7.
  await pressAt(ui, 127, 0)
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 3', 'Doc 7'])
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 4'])
  // The order is a fact of the conversation: it comes back after a continue.
  await ui.unmount()
  await $.session.start(START)
  const again = await $.ui.mount(pane(130))
  await pressAt(again, 8, 0)
  await pressAt(again, 8, 0)
  const order: string[] = []
  for (let step = 0; step < 4; step++) {
    order.push(...(await labelsOf(again)).filter(one => one !== '✕').slice(1))
    await pressAt(again, 127, 0)
  }
  expect([...new Set(order)]).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 4', 'Doc 5', 'Doc 6', 'Doc 3', 'Doc 7'])
  await again.unmount()
})

test('the list can change under a drag: the drag goes on with the tab by path, and a tab that went is not moved', async ($, on) => {
  const { ui, row, paths, files } = await fourTabs($, on)
  files[PLAN] = 'The plan.'
  // The row holds 4 tabs: with Doc 3 closed, a new tab fits.
  await press(ui, `close ${paths[3]}`)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: titleX(0), y: 2, button: 'left', in: 'tab-row' })
  // Claude shows a new document: it comes in at the end, and the 4 tabs have a title room of 16 again.
  // The drag goes on with Doc 0.
  await show($, PLAN, 'Plan')
  await pointer({ type: 'move', x: titleX(1), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Plan'])
  // The pane gets narrower: the drag goes on.
  await ui.redraw({ ...pane(99).props })
  await pointer({ type: 'move', x: 7 + 1, y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Plan'])
  // The pane loses the keyboard: the drag goes on.
  await ui.redraw({ ...pane(99).props, isFocused: false })
  // Another tab closes: the drag goes on.
  await press(ui, `close ${paths[2]}`)
  // The dragged tab closes: the moves after it move nothing, and nothing breaks.
  await press(ui, `close ${paths[0]}`)
  await pointer({ type: 'move', x: 60, y: 2, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: 60, y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Plan'])
  await ui.unmount()
})

test('a drag writes the tabs of the conversation, not the list of the project, and a reopened tab comes in at the end', async ($, on) => {
  const values = kept(on)
  const { ui, row, seen, paths } = await fourTabs($, on)
  const project = JSON.stringify(seen.store['documents -home-u-app'])
  await dragAt(ui, [[titleX(3), 2], [titleX(0), 2]])
  expect(await row()).toEqual(['Doc 3', 'Doc 0', 'Doc 1', 'Doc 2'])
  // The conversation keeps the new order. The list of the project, which the sessions share, does not change.
  expect((values.docs as { value: { path: string }[] }).value.map(one => one.path)).toEqual([paths[3], paths[0], paths[1], paths[2]])
  expect(JSON.stringify(seen.store['documents -home-u-app'])).toBe(project)
  // Doc 0 closes, and opens again from the selector: at the right end.
  await press(ui, `close ${paths[0]}`)
  await press(ui, 'pick')
  await ui.post({}, { in: `pick ${paths[0]}` })
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2', 'Doc 0'])
  await ui.unmount()
})

test('the mark of the keys follows the dragged document', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(103))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  // A drag of Doc 0 to the end: the press puts the mark on Doc 0, and the mark stays on it at its new place.
  await dragAt(ui, [[titleX(0), 2], [titleX(3), 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  // The drag is a press with the pointer: the keys are on Doc 0 with no mark, and Left goes on from Doc 0.
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['Doc 3'])
  await ui.unmount()
})

test('a dragged tab that a show moves out of the row is not moved, and a move for a tab that is gone changes nothing', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths.slice(0, 7)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // At 130 columns the row shows 4 tabs: Doc 3 to Doc 6.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: 10, y: 2, button: 'left', in: 'tab-row' })
  // Claude shows Doc 7: the row slides to it, and Doc 3 leaves the row.
  await show($, paths[7] as string, 'Doc 7')
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await pointer({ type: 'move', x: 60, y: 2, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: 60, y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // A move that the tab row posts for a tab that closed in the meantime.
  await press(ui, `close ${paths[4]}`)
  const before = await row()
  expect(before).toEqual(['Doc 3', 'Doc 5', 'Doc 6', 'Doc 7'])
  await ui.post({ move: paths[4] as string, to: 0, drag: (await nextDrag(ui)) - 1 }, { in: 'tab-row' })
  expect(await row()).toEqual(before)
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

// The number that the next drag of the tab row gets: one more than the last drag whose press the hook handled.
async function nextDrag(ui: Mount) {
  const row = await (ui as never as { find: (query: object) => Promise<{ props: { props: { drags: number } } }> }).find({ type: 'Client', key: 'tab-row' })
  return row.props.props.drags + 1
}

// Holds the next read of a state of the mod until `open` runs, or fails it with `error`.
// `arm` gives a promise that resolves when the read is held.
function holdRead(on: On) {
  const hold = {
    open: () => {},
    error: undefined as Error | undefined,
    held: undefined as (() => void) | undefined,
    arm: () => new Promise<void>(resolve => (hold.held = resolve)),
  }
  on('state.get', async ($, e, next) => {
    const error = hold.error
    hold.error = undefined
    if (error) return { deny: error.message }
    const held = hold.held
    hold.held = undefined
    if (held) await new Promise<void>(resolve => ((hold.open = resolve), held()))
    return next(e)
  })
  return hold
}

// Counts the writes of the tabs of the conversation.
function docWrites(on: On) {
  const writes = { count: 0 }
  on('state.set', ($, e, next) => {
    if (e.key === 'docs') writes.count++
    return next(e)
  })
  return writes
}

test('quick moves: the last move decides the place, and a shake over a border ends on the side of the pointer', async ($, on) => {
  const writes = docWrites(on)
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 2, button: 'left', in: 'tab-row' })
  // Two moves that reach the module before the next draw, then the release.
  await event('down', titleX(1))
  await Promise.all([event('move', titleX(2)), event('move', titleX(1))])
  await event('up', titleX(1))
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  // A shake of 8 moves over the border between place 1 and place 2 (columns 52 and 53), ending on each side.
  for (const [end, order] of [[52, ['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3']], [53, ['Doc 0', 'Doc 2', 'Doc 1', 'Doc 3']]] as const) {
    await event('down', titleX(1))
    const shake = [53, 52, 53, 52, 53, 52, 53, end]
    await Promise.all(shake.map(x => event('move', x)))
    await event('up', end)
    expect([end, await row()]).toEqual([end, order])
    await dragAt(ui, [[titleX(order.indexOf('Doc 1')), 2], [titleX(1), 2]])
  }
  // A slow drag over three places writes the list three times. Moves over the place of the tab write nothing.
  writes.count = 0
  await dragAt(ui, [[titleX(0), 2], [titleX(0) + 5, 2], [titleX(1), 2], [titleX(1) + 5, 2], [titleX(2), 2], [titleX(3), 2], [titleX(3) + 5, 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  expect(writes.count).toBe(3)
  await ui.unmount()
})

test('a move for a tab that is not in view does what the press does, then moves the tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(116), props: { ...pane(116).props, isFocused: true } })
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await ring($, 'keys-tabs')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  seen.opens.length = 0
  // The press of the same frame did not arrive: only the move of Doc 0 to place 2, with the number of a new drag.
  const number = await nextDrag(ui)
  await ui.post({ move: paths[0] as string, to: 2, drag: number }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 0'])
  // A drag is a press with the pointer: the keys are on Doc 0, with no mark.
  expect(await markedOf(ui)).toEqual([])
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent', focus: true }])
  // The next move of the same drag asks for nothing again.
  await ui.post({ move: paths[0] as string, to: 3, drag: number }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  expect(seen.opens.length).toBe(1)
  await ui.unmount()
})

test('a down and a move that reach the module before the next draw start the drag', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 2, button: 'left', in: 'tab-row' })
  await Promise.all([event('down', titleX(0)), event('move', titleX(0) + 1)])
  await event('move', titleX(2))
  await event('up', titleX(2))
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await ui.unmount()
})

test('a move with no button ends a drag whose release did not arrive', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: titleX(0), y: 2, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: titleX(1), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(3), y: 2, in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  // The drag is over: a later move with the button moves nothing.
  await pointer({ type: 'move', x: titleX(2), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('during a drag and after the release, the part under the pointer has the highlight', async ($, on) => {
  const { ui } = await fourTabs($, on)
  const lit = async () => (await linesOf(ui as never)).flatMap(line => line.parts).filter(part => part.props.backgroundColor === '#3d3558').map(part => part.text.trim())
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'move', x: titleX(0), y: 2, in: 'tab-row' })
  expect(await lit()).toEqual(['Doc 0'])
  await pointer({ type: 'down', x: titleX(0), y: 2, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: titleX(2), y: 2, button: 'left', in: 'tab-row' })
  expect(await lit()).toEqual(['Doc 0'])
  await pointer({ type: 'up', x: titleX(2) + 16, y: 2, button: 'left', in: 'tab-row' })
  expect(await lit()).toEqual(['✕'])
  await ui.unmount()
})

test('the column between two tabs belongs to the tab on its left, and the border column after it to the next tab', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Tab 1 starts at column 30. Column 29 is the gap after tab 0.
  await dragAt(ui, [[titleX(0), 2], [29, 2]])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await dragAt(ui, [[titleX(0), 2], [30, 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('a down on the bar and a move that reach the module before the next draw drag the thumb', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await Promise.all([
    pointer({ type: 'down', x: 9, y: 0, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: 120, y: 0, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: 120, y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await ui.unmount()
})

test('in the full window, two keys that reach a stop before the next draw both act', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'x')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await Promise.all([stopKey(ui, 'left'), stopKey(ui, 'left')])
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  // A key of a post that the hook had comes again in the next post when no draw came between: it acts once.
  await ui.post({ keys: [{ n: 4, key: 'left' }] }, { in: 'keys-tabs' })
  await ui.post({ keys: [{ n: 4, key: 'left' }, { n: 5, key: 'right' }] }, { in: 'keys-tabs' })
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await ui.unmount()
})

test('a press on a close mark or on "+" with a move in the same frame still acts', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 2, button: 'left', in: 'tab-row' })
  // The close mark of Doc 1, then a move over Doc 2.
  await Promise.all([event('down', 7 + 23 + 19), event('move', titleX(2))])
  await event('up', titleX(2))
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  await Promise.all([event('down', 3), event('move', titleX(1))])
  await event('up', titleX(1))
  // The selector shows the closed Doc 1, and no tab moved.
  expect((await rowsOf(ui)).map(one => one.cells[0])).toEqual(['Doc 1'])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('a show by Claude during a drag stays in view: the next move moves the tab and does not show it again', async ($, on) => {
  const { ui, row, seen, paths } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await ring($, 'keys-tabs')
  await pointer({ type: 'down', x: titleX(0), y: 2, button: 'left', in: 'tab-row' })
  const pressed = seen.opens.length
  await pointer({ type: 'move', x: titleX(1), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  // The press did the press work: the moves of its drag do not ask for the keyboard again.
  expect(seen.opens.length).toBe(pressed)
  expect(await inView(ui)).toEqual(['Doc 0'])
  // Claude shows Doc 3 while the button is held.
  await show($, paths[3] as string, 'Doc 3')
  expect(await inView(ui)).toEqual(['Doc 3'])
  const marked = await markedOf(ui)
  const opens = seen.opens.length
  await pointer({ type: 'move', x: titleX(2), y: 2, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: titleX(2), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 3'])
  expect(await markedOf(ui)).toEqual(marked)
  expect(seen.opens.length).toBe(opens)
  // A second drag of the same tab whose press does not arrive shows it again.
  await Promise.all([
    pointer({ type: 'down', x: titleX(2), y: 2, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: titleX(1), y: 2, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: titleX(1), y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 0'])
  await ui.unmount()
})

test('a new tab row numbers its drags on from the hook: a lost press of its first drag still shows the tab', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  await dragAt(ui, [[titleX(0), 2], [titleX(1), 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
  // The pane opens again: a new instance of the tab row. Its first drag of Doc 2 loses its press.
  const again = await $.ui.mount(pane(103))
  const rowAgain = async () => (await labelsOf(again)).filter(one => one !== '✕').slice(1)
  expect(await inView(again)).toEqual(['Doc 0'])
  const pointer = (again as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await Promise.all([
    pointer({ type: 'down', x: titleX(2), y: 2, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: titleX(3), y: 2, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: titleX(3), y: 2, button: 'left', in: 'tab-row' })
  expect(await rowAgain()).toEqual(['Doc 1', 'Doc 0', 'Doc 3', 'Doc 2'])
  expect(await inView(again)).toEqual(['Doc 2'])
  await again.unmount()
})

test('with the selector in view, a move whose press did not arrive shows the dragged tab', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await press(ui, 'pick')
  expect(await inView(ui)).toEqual(['+'])
  await ui.post({ move: paths[3] as string, to: 3, drag: await nextDrag(ui) }, { in: 'tab-row' })
  expect(await inView(ui)).toEqual(['Doc 3'])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('a dragged tab that a show moves out of the row at the right is not moved', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // At 130 columns the row shows 4 tabs: Doc 4 to Doc 7.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  const tabRow = await (ui as never as { find: (query: object) => Promise<{ props: { props: { room: number } } }> }).find({ type: 'Client', key: 'tab-row' })
  const span = tabRow.props.props.room + 7
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: 7 + span * 2 + 3, y: 2, button: 'left', in: 'tab-row' })
  // Claude shows Doc 0: the row slides to it, and Doc 6 leaves the row at the right, just after its last tab.
  await show($, paths[0] as string, 'Doc 0')
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: 10, y: 2, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: 10, y: 2, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pressAt(ui, 127, 0)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await ui.unmount()
})

test('a move with no button ends the hold of the thumb: a later move with the button does not slide the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: 9, y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: 40, y: 0, in: 'tab-row' })
  await pointer({ type: 'move', x: 70, y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('in the full window, the stops hear the count of the keys that the hook handled', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  for (let step = 0; step < 6; step++) await stopKey(ui, step % 2 ? 'left' : 'right')
  const stop = (await ui.find({ type: 'Client', key: 'keys-tabs' })) as unknown as { props: { props: { handled: number } } }
  // The stop posts only the keys after this count, so its posts do not grow with the keys.
  expect(stop.props.props.handled).toBe(6)
  await ui.unmount()
})

test('the posts are handled in the order that they came: a slow first move does not write after the next one', async ($, on) => {
  const hold = holdRead(on)
  const { ui, row, paths } = await fourTabs($, on)
  const number = await nextDrag(ui)
  // The first move of a drag whose press did not arrive: its press work reads the state, and the read is slow.
  const held = hold.arm()
  const first = ui.post({ move: paths[0] as string, to: 2, drag: number }, { in: 'tab-row' })
  // The next post comes in a later frame, while the first one waits for its read: a move of the next drag.
  await held
  const second = ui.post({ move: paths[3] as string, to: 0, drag: number + 1 }, { in: 'tab-row' })
  // The draw delivers the second post: without the order of the posts, it would act now.
  await ui.drawn()
  hold.open()
  await Promise.all([first, second])
  // In order: Doc 0 to place 2, then Doc 3 to place 0. The second move alone would give Doc 3, Doc 0, Doc 1, Doc 2.
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2', 'Doc 0'])
  await ui.unmount()
})

test('in the full window, Right then Enter in two posts: Enter shows the tab that Right chose, also when Right is slow', async ($, on) => {
  const hold = holdRead(on)
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  const held = hold.arm()
  const right = ui.post({ keys: [{ n: 3, key: 'right' }] }, { in: 'keys-tabs' })
  await held
  const enter = ui.post({ keys: [{ n: 4, key: 'return' }] }, { in: 'keys-tabs' })
  // The draw delivers the second post: without the order of the posts, it would act now.
  await ui.drawn()
  hold.open()
  await Promise.all([right, enter])
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('after a post whose handling fails, the posts after it are still handled', async ($, on) => {
  const hold = holdRead(on)
  const { ui, row, paths } = await fourTabs($, on)
  hold.error = new Error('the read failed')
  await ui.post({ move: paths[0] as string, to: 1, drag: await nextDrag(ui) }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await dragAt(ui, [[titleX(0), 2], [titleX(2), 2]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await ui.unmount()
})

// Claude Code puts the ring on the tab row (`autoFocus`) when the pane takes the keyboard, origin the plugin.
function ringToTabs($: Engine) {
  return $.ui.focus({ component: 'Pane', requestId: 'sidecar', element: 'keys-tabs', origin: { kind: 'plugin' } } as never)
}

test('the tab row is the first stop of the ring, in the docked pane and in the full window', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  const docked = await $.ui.mount(pane(100))
  const stops = async (ui: Mount, type: string) => {
    const find = (ui as never as { find: (query: object) => Promise<{ props: { autoFocus?: true } } | undefined> }).find
    return [(await find({ type, key: 'keys-tabs' }))?.props.autoFocus, (await find({ type, key: 'keys-rows' }))?.props.autoFocus]
  }
  // The selector shows the closed Notes: both stops are drawn.
  await press(docked, `close ${NOTES}`)
  await press(docked, 'pick')
  expect(await stops(docked, 'Button')).toEqual([true, undefined])
  await docked.unmount()
  const full = await $.ui.mount(fullPane(100))
  expect(await stops(full, 'Client')).toEqual([true, undefined])
  await full.unmount()
})

test('a click on a title gives the keys to the tab row on the clicked tab with no mark, whether the ring or the press comes first', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(103), props: { ...pane(103).props, isFocused: true } })
  // The ring comes while the mod reads the file of the clicked tab, before the tab shows (as live).
  seen.duringRead = async () => void (await ringToTabs($))
  await pressAt(ui, titleX(1), 2)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], []])
  // The pane loses the keyboard. The ring comes before the press: the press work hides the mark.
  await ring($)
  seen.duringRead = async () => {}
  await ringToTabs($)
  await pressAt(ui, titleX(2), 2)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 2'], []])
  await ui.unmount()
})

test('after one or two clicks that get no keyboard (text in the prompt, a dialog), the focus chord shows the mark at once', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(103), props: { ...pane(103).props, isFocused: true } })
  // Claude Code refuses the keyboard: no ring move follows the click. The tab shows.
  await pressAt(ui, titleX(1), 2)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], []])
  // The focus chord: the ring comes to the tab row, and the mark shows on the tab in view.
  await ringToTabs($)
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  // Two refused clicks, then the chord.
  await ring($)
  await pressAt(ui, titleX(2), 2)
  await pressAt(ui, titleX(3), 2)
  await ringToTabs($)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 3'], ['Doc 3']])
  // A refused close, a refused press on "+", and a refused press on a row of the list, then the chord: the mark is on
  // the opened tab.
  await ring($)
  await press(ui, `close ${Object.keys(files)[0]}`)
  await press(ui, 'pick')
  await pressRow(ui as never, Object.keys(files)[0] as string)
  await ringToTabs($)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 0'], ['Doc 0']])
  await ui.unmount()
})

test('a click on "+", on a row of the selector, or on a close mark shows no mark, also while the press work runs', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(100), props: { ...pane(100).props, isFocused: true } })
  // The marks that the tab row draws while the press work runs, after the ring came. The ring comes once in each press.
  // The read of the drawing during the press work can end the press before the work: see `settled`.
  const during: string[][] = []
  let rung = Promise.resolve()
  const ringNow = () => {
    seen.duringOpen = async () => {}
    seen.duringRead = async () => {}
    rung = (async () => {
      await ringToTabs($)
      during.push(await markedOf(ui))
    })()
    return rung
  }
  const afterRing = async () => {
    await rung
    await settled(ui)
  }
  // A close of Doc 1, the tab in view is Doc 3. A close of a tab out of view reads no file: the ring comes while
  // Claude Code gives the pane the keyboard, during the press work (as live).
  seen.duringOpen = ringNow
  await press(ui, `close ${paths[1]}`)
  await afterRing()
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 3'], []])
  // For "+" and a row, the ring comes while the mod reads a file, during the press work (as live).
  await ring($)
  seen.duringRead = ringNow
  await press(ui, 'pick')
  await afterRing()
  expect([await inView(ui), await markedOf(ui)]).toEqual([['+'], []])
  await ring($)
  seen.duringRead = ringNow
  await pressRow(ui as never, paths[1] as string)
  await afterRing()
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], []])
  // No mark showed during the press work either: the close, "+", and the row each brought one ring move.
  expect(during.length).toBeGreaterThanOrEqual(3)
  expect(during.filter(one => one.length > 0)).toEqual([])
  await ui.unmount()
})

test('after a click on a title, on "+", or on a row, the first key moves the mark from the tab in view; after a click on a close mark, from where the keys were', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The full window keeps the keys in the tab row. The row: "+", Doc 0, Doc 1, Doc 2, Doc 3; Doc 3 is in view.
  const ui = await $.ui.mount(fullPane(103))
  await ring($, 'keys-tabs')
  // A click on Doc 1: the keys are on Doc 1, and Right marks the tab after it.
  await press(ui, paths[1] as string)
  await stopKey(ui, 'right')
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], ['Doc 2']])
  // A click on the close mark of Doc 0 keeps the keys on Doc 2 (commit 3): Left marks Doc 1.
  await press(ui, `close ${paths[0]}`)
  await stopKey(ui, 'left')
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], ['Doc 1']])
  // A click on "+": the keys are on "+", and Right marks the first tab, Doc 1.
  await press(ui, 'pick')
  await stopKey(ui, 'right')
  expect([await inView(ui), await markedOf(ui)]).toEqual([['+'], ['Doc 1']])
  // A click on the row of Doc 0 opens it at the right end, in view: Left marks the tab before it, Doc 3.
  await press(ui, 'pick')
  await pressRow(ui as never, paths[0] as string)
  await stopKey(ui, 'left')
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 0'], ['Doc 3']])
  await ui.unmount()
})

test('after a click on "+" and Tab onto the rows, a show by Claude puts the keys on the shown tab, with the mark', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths.slice(0, 3)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(103))
  await ring($, 'keys-tabs')
  // The close puts Doc 0 in the list. A click on "+" shows the list, with no mark.
  await press(ui, `close ${paths[0]}`)
  await press(ui, 'pick')
  expect(await markedOf(ui)).toEqual([])
  // Tab moves the ring onto the rows: a key that the pane uses. Then Claude shows Doc 3: the selector goes, and the
  // keys come to the tab row on Doc 3, with the mark.
  await ring($, 'keys-rows')
  await show($, paths[3] as string, 'Doc 3')
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 3'], ['Doc 3']])
  await ui.unmount()
})

test('a click on a row of the selector whose file is gone leaves the keys on "+", and Enter shows no tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 3; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await press(ui, `close ${paths[0]}`)
  await press(ui, 'pick')
  // The file of Doc 0 goes. The ring comes while the mod reads it.
  delete files[paths[0] as string]
  seen.duringRead = async () => void (await ringToTabs($))
  await pressRow(ui as never, paths[0] as string)
  seen.duringRead = async () => {}
  expect([await inView(ui), await markedOf(ui)]).toEqual([['+'], []])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('the close of the tab in view keeps the tab row and its stops drawn while the mod reads the next tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 3; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  const find = (ui as never as { find: (query: object) => Promise<unknown> }).find
  const during: boolean[][] = []
  seen.duringRead = async () => {
    during.push([(await find({ type: 'Client', key: 'keys-tabs' })) !== undefined, (await find({ type: 'Text', text: 'No document.' })) !== undefined])
  }
  await press(ui, `close ${paths[2]}`)
  seen.duringRead = async () => {}
  expect([during, await inView(ui), await markedOf(ui)]).toEqual([[[true, false]], ['Doc 1'], []])
  await ui.unmount()
})

// /resume in a running process: Claude Code binds the conversation and gives back its kept values. The text of the tabs
// is not kept, so the mod has none until it reads the files. The kit has no conversation to bind: the stand-in answers
// as a load that Claude Code refused, and the hook of the mod runs after it all the same.
function resumeLater(on: On) {
  const lost = { isLost: false }
  // Claude Code changes the values when it binds the conversation, before the hooks of the mods run.
  on('session.load', () => {
    lost.isLost = true
    return { skip: 'the test binds no conversation' }
  })
  on('state.get', async ($, e, next) => {
    const got = await next(e)
    if (!lost.isLost || e.plugin !== 'sidecar' || e.key !== 'texts' || got.value === undefined) return got
    return { value: { ...got.value, value: {} } }
  })
  on('state.set', ($, e, next) => {
    if (e.plugin === 'sidecar' && e.key === 'texts') lost.isLost = false
    return next(e)
  })
  return async ($: Engine) => {
    await $.session.load({})
  }
}

const docsOf = (count: number) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < count; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  return files
}

for (const [where, mount] of [['in the full window', fullPane(100)], ['docked', { ...pane(100), props: { ...pane(100).props, isFocused: true } }]] as const) {
  test(`after /resume, the close of the tab in view keeps the tab row and its stops drawn, ${where}`, async ($, on) => {
    const files = docsOf(3)
    const seen = engine(on, files)
    const resume = resumeLater(on)
    const paths = Object.keys(files)
    for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
    await resume($)
    const ui = await $.ui.mount(mount)
    await ring($, 'keys-tabs')
    const find = (ui as never as { find: (query: object) => Promise<unknown> }).find
    const during: boolean[][] = []
    seen.duringRead = async () => {
      during.push([(await find({ key: 'keys-tabs' })) !== undefined, (await find({ type: 'Text', text: 'No document.' })) !== undefined])
    }
    await press(ui, `close ${paths[2]}`)
    seen.duringRead = async () => {}
    expect([during, await inView(ui), await markedOf(ui)]).toEqual([[[true, false]], ['Doc 1'], []])
    await ui.unmount()
  })
}

test('after /resume, a tab whose file is gone is not in the row, and the tab in view has its document', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const resume = resumeLater(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  delete files[paths[1] as string]
  delete files[paths[2] as string]
  await resume($)
  const ui = await $.ui.mount(pane(100))
  expect(await labelsOf(ui)).toEqual(['+', 'Doc 0', '✕'])
  expect(await inView(ui)).toEqual(['Doc 0'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text 0.')
  await ui.unmount()
})

test('after /resume with the file of each tab gone, the selector shows', async ($, on) => {
  const files = docsOf(2)
  engine(on, files)
  const resume = resumeLater(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  for (const path of paths) delete files[path]
  await resume($)
  const ui = await $.ui.mount(pane(100))
  expect([await labelsOf(ui), await inView(ui)]).toEqual([['+'], ['+']])
  expect(await ui.find({ type: 'Text', text: 'No document.' })).toBeUndefined()
  await ui.unmount()
})

test('the close of the tab in view moves the tab in view before the row loses the tab', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  // Live, Claude Code can draw the pane between two writes of the mod. A hook beneath the writes gives the kit that draw,
  // up to the write that takes the tab from the row, and reads the tab in view there.
  const drawn = { after: async (_: string) => {} }
  on('state.set', async ($, e, next) => {
    const done = await next(e)
    await drawn.after((e as { key: string }).key)
    return done
  })
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  let inViewThen: string[] = []
  let isRead = () => {}
  const read = new Promise<void>(resolve => (isRead = resolve))
  drawn.after = async key => {
    await ui.drawn()
    if (key !== 'docs') return
    drawn.after = async () => {}
    inViewThen = await inView(ui)
    isRead()
  }
  await ring($, 'keys-tabs')
  await press(ui, `close ${paths[2]}`)
  // The hook reads the drawing during the press work, so the press can end before the work: see `settled`.
  await read
  await settled(ui)
  // When the row lost Doc 2, Doc 1 was in view. After the press work Doc 1 is in view, with no mark: a click shows none.
  expect([inViewThen, await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], ['Doc 1'], []])
  await ui.unmount()
})

const TABS = 'mcp__sidecar__tabs'

// The model calls the tool `tabs`.
function tabsCall($: Engine, input: Record<string, unknown>) {
  return $.tool.run({ tool: TABS, tool_use_id: 'call', ...input } as never) as Promise<{ result?: string; deny?: string }>
}

// Twelve tabs in a pane of 130 columns: the row shows four of them, Doc 8 to Doc 11, and Doc 11 is in view.
async function twelveTabs($: Engine, on: On, mount: object = pane(130)) {
  const files = docsOf(12)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(mount as never)
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 8', 'Doc 9', 'Doc 10', 'Doc 11'])
  return { ui, row, seen, paths, files }
}

test('the tool tabs waits behind the tool search, with the words of the requests at the start of its description and in its hint', async ($, on) => {
  engine(on, {})
  const specs: Record<string, Record<string, unknown>> = {}
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => {
    specs[e.name] = e as never
    return { value: { tool: e.name } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start(START)
  const spec = specs.tabs as Record<string, unknown>
  expect(String(spec.description).startsWith('Tab, close, rename, order, pane:')).toBe(true)
  expect([spec.isDeferred, spec.searchHint, spec.isReadOnly, spec.isDestructive]).toEqual([true, 'tab close rename order move pane sidecar', undefined, undefined])
  expect((spec.inputSchema as { properties: { action: { enum: string[] } } }).properties.action.enum).toEqual(['list', 'close', 'rename', 'move', 'view', 'open_pane', 'close_pane'])
  expect(specs.show?.isDeferred).toBe(false)
})

test('list gives the tabs in the order of the row, the tab in view, and whether the pane is open, with no "+"', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  expect((await tabsCall($, { action: 'list' })).result).toBe([
    'The pane is open. The open tabs, in the order of the row:',
    `1. "Doc 0", ${paths[0]}`,
    `2. "Doc 1", ${paths[1]}`,
    `3. "Doc 2", ${paths[2]} (in view)`,
  ].join('\n'))
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'list' })).result).toBe([
    'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person. The open tabs, in the order of the row:',
    `1. "Doc 0", ${paths[0]}`,
    `2. "Doc 1", ${paths[1]}`,
    `3. "Doc 2", ${paths[2]}`,
    'The list of closed documents ("+") is in view.',
  ].join('\n'))
  for (const path of paths) await tabsCall($, { action: 'close', path })
  expect((await tabsCall($, { action: 'list' })).result).toBe('The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person. No tab is open.')
  await ui.unmount()
})

// A close by the tool and a close by a press give the same result in each state.
for (const by of ['press', 'tool'] as const) {
  test(`a close by the ${by}: the tab in view, another tab, a tab in the selector, and the last tab`, async ($, on) => {
    const files = docsOf(4)
    const seen = engine(on, files)
    const closes: unknown[] = []
    seen.onClose = e => closes.push(e)
    const values = kept(on)
    const paths = Object.keys(files) as string[]
    for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
    const ui = await $.ui.mount(pane(100))
    const shut = (path: string) => (by === 'press' ? press(ui, `close ${path}`) : tabsCall($, { action: 'close', path }))
    const state = async () => [await labelsOf(ui), await inView(ui), values.shown, closes.length]
    await press(ui, paths[1] as string)
    await shut(paths[1] as string)
    expect(await state()).toEqual([['+', 'Doc 0', '✕', 'Doc 2', '✕', 'Doc 3', '✕'], ['Doc 2'], paths[2], 0])
    await shut(paths[0] as string)
    expect(await state()).toEqual([['+', 'Doc 2', '✕', 'Doc 3', '✕'], ['Doc 2'], paths[2], 0])
    await press(ui, 'pick')
    await shut(paths[2] as string)
    expect(await state()).toEqual([['+', 'Doc 3', '✕'], ['+'], paths[3], 0])
    expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Doc 2', 'Doc 1', 'Doc 0'])
    await press(ui, paths[3] as string)
    await shut(paths[3] as string)
    expect([...(await state()).slice(2), values.docs]).toEqual(['', 1, { shape: 'docs-2', value: [] }])
    expect(Object.keys(files).length).toBe(4)
    await ui.unmount()
  })

  test(`a close by the ${by} while the selector shows a chosen row keeps the place of the chosen row`, async ($, on) => {
    const { ui, paths } = await rowsWithKeys($, on)
    await stopKey(ui, 'down', 'keys-rows')
    if (by === 'press') await press(ui, `close ${paths[3]}`)
    else await tabsCall($, { action: 'close', path: paths[3] })
    expect((await rowsOf(ui)).map(one => [one.cells[0], one.background])).toEqual([['Doc 3', undefined], ['Doc 2', '#3d3558'], ['Doc 1', undefined], ['Doc 0', '#2b2640']])
    await ui.unmount()
  })
}

test('a close by the tool with the pane closed changes the tabs and opens no pane', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  await tabsCall($, { action: 'close_pane' })
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'close', path: paths[2] })).result).toBe(`The tab ${paths[2]} is closed. The file stays on disk.`)
  expect([seen.opens.length, seen.pane?.isPlaced === true]).toEqual([opens, false])
  const ui = await $.ui.mount(pane(100))
  expect([await labelsOf(ui), await inView(ui)]).toEqual([['+', 'Doc 0', '✕', 'Doc 1', '✕'], ['Doc 1']])
  await ui.unmount()
})

test('a close by the tool of the tab in view while the row shows other tabs brings the next tab in view into the row', async ($, on) => {
  const { ui, row, paths } = await twelveTabs($, on)
  await pressAt(ui, 8, 0)
  expect([await row(), await inView(ui)]).toEqual([['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'], []])
  await tabsCall($, { action: 'close', path: paths[11] })
  expect([await row(), await inView(ui)]).toEqual([['Doc 7', 'Doc 8', 'Doc 9', 'Doc 10'], ['Doc 10']])
  // A tab that is not in the row: the row keeps the tab in view.
  await tabsCall($, { action: 'close', path: paths[0] })
  expect([await row(), await inView(ui)]).toEqual([['Doc 7', 'Doc 8', 'Doc 9', 'Doc 10'], ['Doc 10']])
  await ui.unmount()
})

test('a close by the tool of the marked tab moves the mark to the tab in view', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await tabsCall($, { action: 'close', path: paths[1] })
  expect([await markedOf(ui), await inView(ui)]).toEqual([['Doc 2'], ['Doc 2']])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('rename gives the tab a new title in the row, in the kept values, and in the list of the project', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  expect((await tabsCall($, { action: 'rename', path: paths[0], title: 'Design' })).result).toBe(`The tab ${paths[0]} has the title "Design".`)
  expect(await labelsOf(ui)).toEqual(['+', 'Design', '✕', 'Doc 1', '✕'])
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: paths[0], title: 'Design' }, { path: paths[1], title: 'Doc 1' }] })
  // The list of the project is the file that each session of the project reads.
  expect((seen.store['documents -home-u-app']?.value as { title: string }[]).map(one => one.title)).toEqual(['Doc 1', 'Design'])
  await press(ui, `close ${paths[0]}`)
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Design'])
  // A later show of the file with a different title changes the title again.
  await show($, paths[1] as string, 'Notes')
  expect(await labelsOf(ui)).toEqual(['+', 'Notes', '✕'])
  await ui.unmount()
})

test('move puts a tab at a place of the row; the tab in view, the mark and the place in the document go with the document', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ui.post({ rows: 60 }, { in: 'pane-ruler' })
  await scroll($, 4)
  const top = await topOf(ui)
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect((await tabsCall($, { action: 'move', path: paths[2], position: 1 })).result).toBe(`The tab ${paths[2]} is at position 1.`)
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect([await row(), await inView(ui), await markedOf(ui), await topOf(ui)]).toEqual([['Doc 2', 'Doc 0', 'Doc 1'], ['Doc 2'], ['Doc 1'], top])
  expect((values.docs as { value: Tab[] }).value.map(one => one.title)).toEqual(['Doc 2', 'Doc 0', 'Doc 1'])
  await tabsCall($, { action: 'move', path: paths[1], position: 2 })
  expect([await row(), await markedOf(ui)]).toEqual([['Doc 2', 'Doc 1', 'Doc 0'], ['Doc 1']])
  await ui.unmount()
})

test('a move by the tool moves a tab that is not in the row, and the tab in view stays in the row', async ($, on) => {
  const { ui, row, paths } = await twelveTabs($, on)
  await tabsCall($, { action: 'move', path: paths[11], position: 1 })
  expect([await row(), await inView(ui)]).toEqual([['Doc 11', 'Doc 0', 'Doc 1', 'Doc 2'], ['Doc 11']])
  await tabsCall($, { action: 'move', path: paths[5], position: 12 })
  expect([await row(), await inView(ui)]).toEqual([['Doc 11', 'Doc 0', 'Doc 1', 'Doc 2'], ['Doc 11']])
  for (let step = 0; step < 8; step++) await pressAt(ui, 126, 0)
  expect(await row()).toEqual(['Doc 8', 'Doc 9', 'Doc 10', 'Doc 5'])
  await ui.unmount()
})

test('view shows the document of a tab and slides the row to it; with the keys in the tab row the mark goes to it', async ($, on) => {
  const { ui, row, seen, paths } = await twelveTabs($, on, { ...pane(130), props: { ...pane(130).props, isFocused: true } })
  await ring($, 'keys-tabs')
  await tabsCall($, { action: 'close_pane' })
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'view', path: paths[1] })).result).toBe(`The tab ${paths[1]} is the tab that the pane shows. The pane is closed. The action \`open_pane\` asks Claude Code to open it, and its reply says what to tell the person.`)
  expect([await row(), await inView(ui), await markedOf(ui)]).toEqual([['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4'], ['Doc 1'], ['Doc 1']])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text 1.')
  // The tool opens no closed pane.
  expect(seen.opens.length).toBe(opens)
  // From the selector, after a press on "+": the keys go to Doc 3, with no mark after the press.
  await press(ui, 'pick')
  await tabsCall($, { action: 'view', path: paths[3] })
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 3'], []])
  await ui.unmount()
})

test('open_pane opens a closed pane as /sidecar does, with the tab in view; a pane on the screen gets no open', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  expect((await tabsCall($, { action: 'close_pane' })).result).toBe('The pane is closed. The tabs stay.')
  expect([seen.pane?.isPlaced === true, values.open, await labelsOf(ui)]).toEqual([false, false, ['+', 'Doc 0', '✕', 'Doc 1', '✕']])
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is open.')
  expect([seen.opens.slice(opens), values.open, await inView(ui)]).toEqual([[{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }], true, ['Doc 1']])
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is open.')
  expect(seen.opens.length).toBe(opens + 1)
  await ui.unmount()
})

test('open_pane on a terminal with no room for the pane says so and names /sidecar', async ($, on) => {
  const files = docsOf(1)
  engine(on, files, false)
  await show($, Object.keys(files)[0] as string, 'Doc 0')
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.')
  // The pane waits for the person: list says so.
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person. The open tabs, in the order of the row:')
})

test('each wrong input gives an error that says what to send, and changes nothing', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  const before = [JSON.stringify(values), JSON.stringify(seen.store), seen.opens.length, await labelsOf(ui), await inView(ui)]
  const gone = `${FOLDER}/gone.md`
  const actions = '`list`, `close`, `rename`, `move`, `view`, `open_pane`, `close_pane`'
  const cases: [Record<string, unknown>, string][] = [
    [{}, `give \`action\` as one of ${actions}.`],
    [{ action: 'shuffle' }, `give \`action\` as one of ${actions}.`],
    [{ action: 7 }, `give \`action\` as one of ${actions}.`],
    [{ action: 'list', path: paths[0] }, 'the action `list` takes no other field, not `path`.'],
    [{ action: 'close_pane', force: true }, 'the action `close_pane` takes no other field, not `force`.'],
    [{ action: 'close', path: paths[0], title: 'X' }, 'the action `close` takes `path`, not `title`.'],
    [{ action: 'close' }, 'the action `close` needs `path`.'],
    [{ action: 'rename', path: paths[0] }, 'the action `rename` needs `path` and `title`.'],
    [{ action: 'move', position: 1 }, 'the action `move` needs `path` and `position`.'],
    [{ action: 'view', path: 5 }, 'give `path` as text.'],
    ...(['close', 'view'] as const).map(action => [{ action, path: gone }, `no open tab has the path ${gone}. Call the action \`list\` for the paths of the open tabs.`] as [Record<string, unknown>, string]),
    [{ action: 'rename', path: gone, title: 'X' }, `no open tab has the path ${gone}. Call the action \`list\` for the paths of the open tabs.`],
    [{ action: 'move', path: gone, position: 1 }, `no open tab has the path ${gone}. Call the action \`list\` for the paths of the open tabs.`],
    [{ action: 'rename', path: paths[0], title: '' }, 'give `title` as text that is not empty.'],
    [{ action: 'rename', path: paths[0], title: '   ' }, 'give `title` as text that is not empty.'],
    [{ action: 'rename', path: paths[0], title: 3 }, 'give `title` as text that is not empty.'],
    ...[0, 4, 1.5, '1', -1].map(position => [{ action: 'move', path: paths[0], position }, 'give `position` as a whole number from 1 to 3, the number of open tabs.'] as [Record<string, unknown>, string]),
  ]
  for (const [input, error] of cases) expect([input, (await tabsCall($, input)).deny]).toEqual([input, `sidecar: ${error}`])
  expect([JSON.stringify(values), JSON.stringify(seen.store), seen.opens.length, await labelsOf(ui), await inView(ui)]).toEqual(before)
  await ui.unmount()
})

test('a new title, a new order, and a pane closed by the tool stay after a continue', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  await tabsCall($, { action: 'rename', path: paths[0], title: 'Design' })
  await tabsCall($, { action: 'move', path: paths[2], position: 1 })
  await tabsCall($, { action: 'close_pane' })
  seen.opens.length = 0
  await $.session.start(START)
  expect([seen.opens, toasts]).toEqual([[], [{ text: 'Sidecar has 3 documents. The pane is closed: /sidecar opens it.', place: 'bar', key: 'restore', timeoutMs: 10000 }]])
  const ui = await $.ui.mount(pane(100))
  expect(await labelsOf(ui)).toEqual(['+', 'Doc 2', '✕', 'Design', '✕', 'Doc 1', '✕'])
  await ui.unmount()
})

test('in the full window each action but close_pane leaves the window open, and takes no keyboard', async ($, on) => {
  const files = docsOf(4)
  const seen = engine(on, files)
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  const opens = seen.opens.length
  for (const input of [
    { action: 'list' },
    { action: 'rename', path: paths[0], title: 'Design' },
    { action: 'move', path: paths[3], position: 1 },
    { action: 'view', path: paths[1] },
    { action: 'close', path: paths[2] },
    { action: 'open_pane' },
  ]) expect([input, (await tabsCall($, input)).deny]).toEqual([input, undefined])
  expect([seen.opens.length, closes.length, await inView(ui)]).toEqual([opens, 0, ['Doc 1']])
  await tabsCall($, { action: 'close_pane' })
  expect(closes.length).toBe(1)
  await ui.unmount()
})

test('a change by the tool during a drag stays, and the drag moves its tab', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const at = (type: string, x: number) => pointer({ type, x, y: 2, button: 'left', in: 'tab-row' })
  // A move of another tab, and a rename, while the drag holds Doc 0.
  await at('down', titleX(0))
  await at('move', titleX(1))
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await tabsCall($, { action: 'move', path: paths[3], position: 1 })
  await tabsCall($, { action: 'rename', path: paths[0], title: 'Zero' })
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Zero', 'Doc 2'])
  await at('move', titleX(3))
  await at('up', titleX(3))
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2', 'Zero'])
  // A move of the held tab: the pointer moves it on from where the tool put it.
  await at('down', titleX(3))
  await tabsCall($, { action: 'move', path: paths[0], position: 1 })
  expect(await row()).toEqual(['Zero', 'Doc 3', 'Doc 1', 'Doc 2'])
  await at('move', titleX(1))
  await at('up', titleX(1))
  expect(await row()).toEqual(['Doc 3', 'Zero', 'Doc 1', 'Doc 2'])
  // A close of the held tab: the drag moves nothing after it.
  await at('down', titleX(1))
  await tabsCall($, { action: 'close', path: paths[0] })
  await at('move', titleX(0))
  await at('up', titleX(0))
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2'])
  await ui.unmount()
})

test('with the pane as one line above the prompt, list and open_pane say so and name /sidecar; move and view say what the pane shows', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } as const
  const ui = await $.ui.mount(inline)
  expect((await ui.find({ type: 'Text' }))?.text).toBe('2 tabs open in /sidecar')
  const line = 'The pane shows only one line above the prompt, because the terminal has no room for it. Tell the person that the command /sidecar opens it in the full window.'
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe(line)
  expect(seen.opens.length).toBe(opens)
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${line} The open tabs, in the order of the row:`)
  expect((await tabsCall($, { action: 'view', path: paths[0] })).result).toBe(`The tab ${paths[0]} is the tab that the pane shows. ${line}`)
  expect((await tabsCall($, { action: 'move', path: paths[0], position: 2 })).result).toBe(`The tab ${paths[0]} is at position 2. ${line}`)
  await ui.unmount()
  // The docked pane shows its tabs: no note.
  const docked = await $.ui.mount(pane(100))
  expect((await tabsCall($, { action: 'move', path: paths[0], position: 1 })).result).toBe(`The tab ${paths[0]} is at position 1.`)
  expect((await tabsCall($, { action: 'view', path: paths[1] })).result).toBe(`The tab ${paths[1]} is in view.`)
  // A closed pane.
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'move', path: paths[0], position: 2 })).result).toBe(`The tab ${paths[0]} is at position 2. The pane is closed. The action \`open_pane\` asks Claude Code to open it, and its reply says what to tell the person.`)
  await docked.unmount()
})

test('while the selector is in view, a move by the tool keeps the row where the person slid it', async ($, on) => {
  const { ui, row, paths } = await twelveTabs($, on)
  await press(ui, 'pick')
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await tabsCall($, { action: 'move', path: paths[5], position: 1 })
  expect([await row(), await inView(ui)]).toEqual([['Doc 5', 'Doc 0', 'Doc 1', 'Doc 2'], ['+']])
  await ui.unmount()
})

test('while the selector is in view, a close by the tool of the tab that was in view keeps the row where the person slid it', async ($, on) => {
  const { ui, row, paths } = await twelveTabs($, on)
  await press(ui, 'pick')
  await pressAt(ui, 8, 0)
  await tabsCall($, { action: 'close', path: paths[11] })
  expect([await row(), await inView(ui)]).toEqual([['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'], ['+']])
  await ui.unmount()
})

// The state of the pane as the person sees it, and the note that each reply about the pane gives in it.
const PANE_NOTES: [string, string][] = [
  ['closed', 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'],
  ['waiting', 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'],
  ['behind', 'The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area.'],
  ['one line', 'The pane shows only one line above the prompt, because the terminal has no room for it. Tell the person that the command /sidecar opens it in the full window.'],
  ['open', ''],
]
for (const [state, note] of PANE_NOTES) {
  test(`with the pane ${state}, list, view, open_pane, and show say what the person sees`, async ($, on) => {
    const files = docsOf(3)
    const seen = engine(on, files)
    const paths = Object.keys(files) as string[]
    for (const path of paths.slice(0, 2)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
    const ui = await $.ui.mount(state === 'one line' ? { ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } : pane(100))
    await ui.drawn()
    if (state === 'closed') await tabsCall($, { action: 'close_pane' })
    if (state === 'waiting') seen.pane = { isPlaced: false, isShown: false }
    if (state === 'behind') seen.pane = { isPlaced: true, isShown: false }
    const opens = seen.opens.length
    expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${note || 'The pane is open.'} The open tabs, in the order of the row:`)
    expect((await tabsCall($, { action: 'view', path: paths[0] })).result).toBe(note === '' ? `The tab ${paths[0]} is in view.` : `The tab ${paths[0]} is the tab that the pane shows. ${note}`)
    if (state !== 'closed') {
      expect((await tabsCall($, { action: 'open_pane' })).result).toBe(note || 'The pane is open.')
      expect(seen.opens.length).toBe(opens)
      expect((await show($, paths[2] as string, 'Doc 2')).result).toBe(note === '' ? 'The display area shows "Doc 2".' : `"Doc 2" is the tab that the display area shows. ${note}`)
    } else {
      // A closed pane opens; then it is open.
      expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is open.')
      expect(seen.opens.length).toBe(opens + 1)
    }
    await ui.unmount()
  })
}

test('after a close, a pane that an open creates is not the one line of the draw before the close', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths.slice(0, 2)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } as const
  const narrow = await $.ui.mount(inline)
  await narrow.drawn()
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The pane shows only one line above the prompt, because the terminal has no room for it. Tell the person that the command /sidecar opens it in the full window. The open tabs, in the order of the row:')
  // The entry decides before the last draw: closed, then waiting.
  await tabsCall($, { action: 'close_pane' })
  await narrow.unmount()
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person. The open tabs, in the order of the row:')
  seen.pane = { isPlaced: false, isShown: false }
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person. The open tabs, in the order of the row:')
  // A wider terminal: the open of show places the pane, before its first draw.
  seen.pane = undefined
  expect((await show($, paths[2] as string, 'Doc 2')).result).toBe('The display area shows "Doc 2".')
  // The same for open_pane, after one line again.
  const again = await $.ui.mount(inline)
  await again.drawn()
  await tabsCall($, { action: 'close_pane' })
  await again.unmount()
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is open.')
})

test('with no surface, show and open_pane give no reason text of Claude Code, and list says only what is true', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files, false)
  seen.reason = 'no-surface: no surface is attached'
  const paths = Object.keys(files) as string[]
  expect((await show($, paths[0] as string, 'Doc 0')).result).toBe('"Doc 0" is ready in a tab, but the display area is not on the screen. In a terminal, the command /sidecar opens it: tell the person.')
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.')
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person. The open tabs, in the order of the row:')
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.')
})

test('after a continue on a narrow terminal the pane waits, and a show asks for the open and names the command', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files, false)
  const paths = Object.keys(files) as string[]
  await show($, paths[0] as string, 'Doc 0')
  // The last draw was not docked (a new process draws nothing docked), and the entry of the pane waits.
  const full = await $.ui.mount(fullPane(100))
  await full.drawn()
  await full.unmount()
  expect(seen.pane).toEqual({ isPlaced: false, isShown: false })
  const opens = seen.opens.length
  expect((await show($, paths[1] as string, 'Doc 1')).result).toBe('"Doc 1" is ready in a tab, but the display area is not on the screen. In a terminal, the command /sidecar opens it: tell the person.')
  expect(seen.opens.length).toBe(opens + 1)
})

test('a call from a subagent, or with a request meta, works: Claude Code puts these keys beside the input', async ($, on) => {
  const files = docsOf(1)
  engine(on, files)
  await show($, Object.keys(files)[0] as string, 'Doc 0')
  for (const extra of [{ agentId: 'a1' }, { requestMeta: { note: 'x' } }]) {
    const ran = await tabsCall($, { action: 'list', ...extra })
    expect([extra, ran.deny, ran.result?.split('\n')[0]]).toEqual([extra, undefined, 'The pane is open. The open tabs, in the order of the row:'])
  }
})

test('a move by the tool of a tab that a press closes during the call leaves the list as the close made it', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const values = kept(on)
  // The move reads the list twice before it writes: for the check of its input, then in `moveTab`.
  // The second read waits until the press closed the tab.
  const hold = { reads: -1, isHeld: () => {}, go: () => {} }
  const isHeld = new Promise<void>(resolve => (hold.isHeld = resolve))
  const go = new Promise<void>(resolve => (hold.go = resolve))
  on('state.get', async ($, e, next) => {
    if (hold.reads >= 0 && e.plugin === 'sidecar' && e.key === 'docs' && ++hold.reads === 2) {
      hold.isHeld()
      await go
    }
    return next(e)
  })
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  hold.reads = 0
  const moving = tabsCall($, { action: 'move', path: paths[1], position: 1 })
  await isHeld
  hold.reads = -1
  await press(ui, `close ${paths[1]}`)
  hold.go()
  await moving
  await ui.unmount()
  expect((values.docs as { value: Tab[] }).value).toEqual([{ path: paths[0], title: 'Doc 0' }, { path: paths[2], title: 'Doc 2' }])
})

test('a path names the tab that show opened with that path; a second form of the same file is a tab of its own', async ($, on) => {
  const files = docsOf(1)
  engine(on, files)
  const path = Object.keys(files)[0] as string
  const other = path.replace('/doc0.md', '/./doc0.md')
  await show($, path, 'Doc 0')
  expect((await tabsCall($, { action: 'view', path: other })).deny).toBe(`sidecar: no open tab has the path ${other}. Call the action \`list\` for the paths of the open tabs.`)
  await show($, other, 'Again')
  await tabsCall($, { action: 'close', path })
  expect((await tabsCall($, { action: 'list' })).result).toBe(`The pane is open. The open tabs, in the order of the row:\n1. "Again", ${other} (in view)`)
})

test('a show by Claude while the pane draws: the next draw has the new tab in the row', async ($, on) => {
  const files = docsOf(13)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths.slice(0, 12)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 8', 'Doc 9', 'Doc 10', 'Doc 11'])
  // A draw that read the tabs before the show ends after it.
  let reached = () => {}
  let go = () => {}
  const isReached = new Promise<void>(resolve => (reached = resolve))
  seen.duringDraw = () => {
    seen.duringDraw = async () => {}
    reached()
    return new Promise<void>(resolve => (go = resolve))
  }
  await ring($, 'keys-rows')
  const drawing = ui.drawn()
  await isReached
  await show($, paths[12] as string, 'Doc 12')
  go()
  await drawing
  await ui.drawn()
  expect([await row(), await inView(ui)]).toEqual([['Doc 9', 'Doc 10', 'Doc 11', 'Doc 12'], ['Doc 12']])
  await ui.unmount()
})

test('after the keys slid the row, a change of the width brings the tab in view into the row', async ($, on) => {
  const { ui, row } = await twelveTabs($, on, fullPane(130))
  await ring($, 'keys-tabs')
  for (let i = 0; i < 6; i++) await stopKey(ui, 'left')
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 8'])
  await ring($)
  // At 82 columns the row shows 3 tabs.
  await ui.redraw({ ...fullPane(82).props })
  expect([await row(), await inView(ui)]).toEqual([['Doc 9', 'Doc 10', 'Doc 11'], ['Doc 11']])
  await ui.unmount()
})

test('a change of the row by the tool while the pane draws: the next draw has the tab in view in the row', async ($, on) => {
  const { ui, row, seen, paths } = await twelveTabs($, on)
  // A draw that read the tabs before the move ends after it.
  let reached = () => {}
  let go = () => {}
  const isReached = new Promise<void>(resolve => (reached = resolve))
  seen.duringDraw = () => {
    seen.duringDraw = async () => {}
    reached()
    return new Promise<void>(resolve => (go = resolve))
  }
  await ring($, 'keys-rows')
  const drawing = ui.drawn()
  await isReached
  await tabsCall($, { action: 'move', path: paths[11], position: 1 })
  go()
  await drawing
  await ui.drawn()
  expect([await row(), await inView(ui)]).toEqual([['Doc 11', 'Doc 0', 'Doc 1', 'Doc 2'], ['Doc 11']])
  await ui.unmount()
})

test('a show by Claude while the pane is in the full window keeps the window and shows the document there', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  const paths = Object.keys(files) as string[]
  await show($, paths[0] as string, 'Doc 0')
  const ui = await $.ui.mount(fullPane(100))
  const opens = seen.opens.length
  expect((await show($, paths[1] as string, 'Doc 1')).result).toBe('The display area shows "Doc 1".')
  expect([seen.opens.length, closes.length, await inView(ui)]).toEqual([opens, 0, ['Doc 1']])
  await ui.unmount()
  // Docked, a show opens the pane as before.
  const docked = await $.ui.mount(pane(100))
  await show($, paths[0] as string, 'Doc 0')
  expect(seen.opens.slice(opens)).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  await docked.unmount()
})

test('show and rename refuse a title with a control character, and change nothing', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  await show($, paths[0] as string, 'Doc 0')
  const ui = await $.ui.mount(pane(100))
  const before = [JSON.stringify(values), JSON.stringify(seen.store), await labelsOf(ui)]
  const error = 'sidecar: give `title` as one line of text, with no line break, tab character, or other control character.'
  for (const title of ['Red \u001b[31mtitle', 'Two\nlines', 'A\ttab', 'Bell\u0007', 'Del\u007f', 'C1 \u009b', 'Line\u2028sep', 'Para\u2029sep']) {
    expect([title, (await show($, paths[1] as string, title)).deny]).toEqual([title, error])
    expect([title, (await tabsCall($, { action: 'rename', path: paths[0], title })).deny]).toEqual([title, error])
  }
  expect([JSON.stringify(values), JSON.stringify(seen.store), await labelsOf(ui)]).toEqual(before)
  // Letters of other scripts and emoji are one line.
  expect((await tabsCall($, { action: 'rename', path: paths[0], title: 'Plan 計画 ✓' })).deny).toBeUndefined()
  await ui.unmount()
})

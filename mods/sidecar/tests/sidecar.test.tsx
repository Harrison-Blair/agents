import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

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

// Stands for the engine and for the mod mermaid-render. Records what the mod asked of each.
function engine(on: On, files: Record<string, string>, isPlaced = true) {
  const seen = {
    opens: [] as unknown[], columns: [] as number[], reads: [] as string[],
    // The time of the next show, and the environment of the process.
    now: new Date(2026, 11, 3, 14, 57).getTime(), env: { HOME: '/home/u' } as Record<string, string | undefined>,
    store: {} as Record<string, { value: unknown; version: number }>,
    transcript: '/home/u/.claude/projects/-home-u-app/s1.jsonl',
    // What a different session does between a read and a write of this session.
    race: () => {},
  }
  on('fs.read', (_, e) => {
    const path = Object.keys(files).find(one => nameOf(one) === nameOf(e.path)) ?? e.path
    seen.reads.push(path)
    const text = files[path]
    return text === undefined ? { deny: 'no such file' } : { value: text }
  })
  on('ui.open', (_, e) => {
    seen.opens.push(e)
    return { value: isPlaced ? { isPlaced: true } : { isPlaced: false, reason: 'the terminal is narrow' } }
  })
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, ($, e) => {
    const { Markdown } = $.ui.resolve(e)
    seen.columns.push(e.props.columns)
    return <Markdown text={e.props.text} />
  })
  on('tool.call', () => ({ result: {} }))
  on('clock.now', () => ({ value: seen.now }))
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
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕'])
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
type Mount = { drawn: () => Promise<unknown> }

// The parts of the pane: the tab row, then the Box that cuts the document, with the document in it.
async function partsOf(ui: Mount) {
  const [tabRow, cut, ...rest] = ((await ui.drawn()) as Drawn).children ?? []
  return { tabRow, cut, document: cut?.children?.[0], rest }
}

// The first row of the document that is in view.
async function topOf(ui: Mount) {
  return 0 - Number((await partsOf(ui)).document?.props?.marginTop)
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

test('the tab row stays at the first row of the pane, and the document moves below it', async ($, on) => {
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
    // The tab row is the first part of the pane, at its place in the layout.
    expect(JSON.stringify(tabRow)).toContain('"Button"')
    expect(tabRow?.props).toEqual({ height: 4, paddingLeft: 1, flexDirection: 'column' })
    // The document shows in the 16 rows below the tab row, from the row `top`.
    expect(cut?.props).toMatchObject({ overflow: 'hidden', height: 16 })
    expect(document?.children?.[0]?.type).toBe('Markdown')
    expect(await topOf(ui)).toBe(top)
    // One more row than the window: Claude Code then sends an arrow key as a scroll step.
    expect(rest[0]).toEqual({ type: 'Box', props: { height: 1 } })
  }
  // The window of Claude Code did not move.
  expect(moved).toEqual([])
  await ui.unmount()
})

test('the wheel, the page keys, Home, and End move the document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  // The first row in view can be row 0 to row 80: 96 rows less the 16 rows in view.
  // One page is 14 rows: the 16 rows in view, less 2 rows that repeat.
  for (const [from, by, top] of [
    ['wheel', 3, 3],
    // Fast steps of the wheel come as one sum.
    ['wheel', 25, 28],
    // An arrow key asks for one row.
    ['key', 1, 29],
    // A page key asks for the 20 rows of the window.
    ['key', 20, 43],
    // End asks for all 21 rows of the pane.
    ['key', 21, 80],
    ['wheel', 5, 80],
    ['key', -20, 66],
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
  // The pane shows 16 of 96 rows, so the thumb has 3 of the 18 rows of the track: 18 × 16 / 96 = 3.
  // The first row in view can be row 0 to row 80. At row 32, the thumb is at 15 × 32 / 80 = 6.
  for (const [by, before, after] of [[0, 0, 15], [32, 6, 9], [48, 15, 0]] as const) {
    await scroll($, by)
    const cells = (await ui.findAll({ type: 'Text', in: 'pane-bar' })).map(cell => cell.text).join('')
    expect(cells).toBe(`▲${'│'.repeat(before)}███${'│'.repeat(after)}▼`)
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
  // The bar has the 20 rows of the window: an arrow at row 0 and at row 19, and 18 rows of track.
  expect(await pointer('down', 19, 'left')).toBe(14)
  expect(await pointer('down', 19, 'left')).toBe(28)
  expect(await pointer('down', 0, 'left')).toBe(14)
  // The 18 rows of the track divide rows 0 to 80 in equal steps: 80 × 8 / 17 = 37.6.
  expect(await pointer('down', 9, 'left')).toBe(38)
  expect(await pointer('move', 18, 'left')).toBe(80)
  // A drag can go past the ends of the bar.
  expect(await pointer('move', 25, 'left')).toBe(80)
  expect(await pointer('move', -3, 'left')).toBe(0)
  expect(await pointer('move', 5, 'left')).toBe(19)
  // The pointer moves with no button down.
  expect(await pointer('move', 12)).toBe(19)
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
  const ui = await measured($, 16)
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
  const texts = async (text: RegExp) => (await ui.findAll({ type: 'Text', text })).map(one => one.text)
  // The button of a tab is its title with one space on each side. The close mark is a second button.
  // The borders are text.
  // The "+" tab is the first tab.
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕', ' Notes ', '✕'])
  expect(await texts(/│/)).toEqual(['│', '│ ', '│', ' │ ', '│', ' │ '])
  expect(await texts(/╭/)).toEqual(['╭───╮ ', '╭────────╮ ', '╭─────────╮ '])
  // The tab in view is open to the document. The rule fills the 57 columns of the document.
  expect(await texts(/[┴╯]/)).toEqual(['┴───┴', '┴────────┴', '╯         ╰'])
  expect(await texts(/^─{2,}$/)).toEqual(['─'.repeat(27)])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.press({ key: PLAN })
  expect(await texts(/[┴╯]/)).toEqual(['┴───┴', '╯        ╰', '┴─────────┴'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('tabs that do not fit in one row have cut titles', async ($, on) => {
  const THIRD = `${FOLDER}/third.md`
  engine(on, { [PLAN]: 'One.', [NOTES]: 'Two.', [THIRD]: 'Three.' })
  await show($, PLAN, 'Alpha document one')
  await show($, NOTES, 'Beta')
  await show($, THIRD, 'Gamma document three')

  // The document has 43 columns, and the "+" tab uses 6 of them.
  // 37 columns hold the three tabs when each long title has 5 characters: 1 + 12 + 11 + 12 = 36.
  const ui = await $.ui.mount(pane(46))
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Alph… ', '✕', ' Beta ', '✕', ' Gamm… ', '✕'])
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
  expect(ran.result).toContain('/sidecar opens "Plan"')

  await $.command.run(command(109))
  expect(seen.opens.at(-1)).toEqual({ id: 'sidecar', title: 'Sidecar', placement: 'full', closeOnEscape: true })
})

test('a pane that the fullscreen terminal moved above the prompt draws one line', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const

  const narrow = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect((await narrow.find({ type: 'Text' }))?.text).toBe('Plan: /sidecar opens the document in the full window.')
  // A long title does not make the line wrap to a second row.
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
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + '])
  await ui.unmount()
})

const START = { cwd: '/home/u/app', surface: 'terminal', isInteractive: true } as const

test('the engine runs the command at once during a turn', async ($, on) => {
  const commands: unknown[] = []
  on('command.register', (_, e) => {
    commands.push(e)
    return { value: { command: e.name } }
  })
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.info', () => ({ value: { transcriptPath: '/home/u/.claude/projects/-home-u-app/s1.jsonl' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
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
  let asked = 0
  const descriptions: string[] = []
  on('session.info', () => ({ value: { transcriptPath: paths[asked++] } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => {
    descriptions.push(e.description)
    return { value: { tool: e.name } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  for (const _ of paths) await $.session.start(START)

  expect(descriptions[0]).toContain('Procedure:')
  expect(descriptions[0]).toContain(`Put a new document in ${FOLDER}.`)
  expect(descriptions[1]).toContain('Put a new document in C:\\Users\\u\\.claude\\sidecar\\C--Users-u-app.')
  expect(descriptions[2]).toContain('Put a new document in /home/u/projects/.claude/sidecar/-home-u-app.')
})

test('the mod adds no section to the system prompt', async ($, on) => {
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'Intro.', scope: 'shared' }] }))
  const composed = await $.prompt.compose({
    model: 'fixture', promptModel: 'fixture', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [],
  })
  expect(composed.sections).toEqual([{ id: 'intro', text: 'Intro.', scope: 'shared' }])
})

const THIRD = `${FOLDER}/third.md`

// The title of the tab in view: its title button is bold.
async function inView(ui: { findAll: (query: { type: string }) => Promise<{ text: string; props?: Record<string, unknown> }[]> }) {
  return (await ui.findAll({ type: 'Text' })).filter(one => one.props?.bold === true).map(one => one.text)
}

test('the close mark of a tab closes only that tab, and the tab on its right comes into view', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const closes: unknown[] = []
  on('ui.close', (_, e) => {
    closes.push(e)
    return { value: undefined }
  })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(80))
  const titles = async () => (await ui.findAll({ type: 'Button' })).map(tab => tab.text).filter(text => text !== '✕')

  // A press on a title still shows its tab.
  await ui.press({ key: NOTES })
  expect(await inView(ui)).toEqual([' Notes '])
  // The tab in view closes: the tab on its right comes into view.
  await ui.press({ key: `close ${NOTES}` })
  expect(await titles()).toEqual([' + ', ' Plan ', ' Third '])
  expect(await inView(ui)).toEqual([' Third '])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  // A tab that is not in view closes: the tab in view stays.
  await ui.press({ key: `close ${PLAN}` })
  expect(await titles()).toEqual([' + ', ' Third '])
  expect(await inView(ui)).toEqual([' Third '])
  expect(closes).toEqual([])
  // The close of the last tab closes the pane.
  await ui.press({ key: `close ${THIRD}` })
  expect(closes).toEqual([{ id: 'sidecar', origin: { kind: 'plugin' } }])
  expect(seen.reads.filter(path => path === NOTES).length).toBe(2)
  await ui.unmount()
})

test('the close of the tab on the right end shows the tab on its left', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(80))
  await ui.press({ key: `close ${NOTES}` })
  expect(await inView(ui)).toEqual([' Plan '])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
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
  on('ui.close', () => ({ value: undefined }))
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
  await ui.press({ key: PLAN })
  expect(values.shown).toBe(PLAN)
  await ui.press({ key: `close ${NOTES}` })
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: PLAN, title: 'Plan' }] })
  // After the close of the last tab, a continued conversation has no tabs.
  await ui.press({ key: `close ${PLAN}` })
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
  await ui.press({ key: PLAN })
  await ui.unmount()
  files[PLAN] = 'The plan, edited.'
  seen.opens.length = 0

  await $.session.start(START)
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  expect(toasts).toEqual([])
  const again = await $.ui.mount(pane(80))
  expect((await again.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕', ' Notes ', '✕'])
  expect(await inView(again)).toEqual([' Plan '])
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
  await ui.press({ key: NOTES })
  await ui.unmount()
  delete files[NOTES]
  seen.opens.length = 0

  await $.session.start(START)
  expect(seen.opens.length).toBe(1)
  expect(toasts).toEqual([])
  const again = await $.ui.mount(pane(80))
  expect((await again.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕', ' Third ', '✕'])
  expect(await inView(again)).toEqual([' Third '])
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

test('many tabs keep the tab row on its rows, and no row of the tab area is wider than the pane', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 12; index++) files[`${FOLDER}/doc${index}.md`] = `Document ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const [count, from] of [[8, 0], [12, 8]] as const) {
    for (const path of paths.slice(from, count)) await show($, path, `Document ${path.replace(/\D/g, '')}`)
    // The document has 72 columns.
    const ui = await $.ui.mount(pane(75))
    const { tabRow, document } = await partsOf(ui)
    expect(tabRow?.props).toEqual({ height: 4, paddingLeft: 1, flexDirection: 'column' })
    const rows = tabRow?.children ?? []
    expect(rows.length).toBe(3)
    for (const row of rows) expect(columnsOf(row)).toBeLessThanOrEqual(72)
    // The top border and the titles of the drawn tabs end in the same column. The rule below fills the row.
    expect(columnsOf(rows[0] as Drawn)).toBe(columnsOf(rows[1] as Drawn))
    expect(columnsOf(rows[2] as Drawn)).toBe(72)
    expect(document?.children?.[0]?.type).toBe('Markdown')
    // The "+" tab stays in view.
    expect((await ui.findAll({ type: 'Button' }))[0]?.text).toBe(' + ')
    await ui.unmount()
  }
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
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: `close ${NOTES}` })
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Third ', '✕'])
  await ui.press({ key: 'pick' })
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
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
  seen.now += HOUR
  await pressRow(ui, PLAN)
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Notes ', '✕', ' Plan ', '✕'])
  // The conversation keeps the new tab, in view.
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: NOTES, title: 'Notes' }, { path: PLAN, title: 'Plan' }] })
  expect(values.shown).toBe(PLAN)
  expect(await inView(ui)).toEqual([' Plan '])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.press({ key: 'pick' })
  expect(await rowsOf(ui)).toEqual([])
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  // The open counts as a show: the list of the project has the new time.
  expect(seen.store['documents -home-u-app']?.value).toEqual([
    { path: PLAN, title: 'Plan', shown: new Date(2026, 11, 3, 15, 57).getTime() },
    { path: NOTES, title: 'Notes', shown: new Date(2026, 11, 3, 14, 57).getTime() },
  ])
  // A press on a title leaves the selector.
  await ui.press({ key: NOTES })
  expect(await inView(ui)).toEqual([' Notes '])
  await ui.unmount()
})

test('each second row of the selector has the tint', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  on('ui.close', () => ({ value: undefined }))
  for (const path of Object.keys(files)) await show($, path, path.replace(/^.*[\\/]/, ''))
  const ui = await $.ui.mount(pane(100))
  for (const path of Object.keys(files)) await ui.press({ key: `close ${path}` })
  await ui.unmount()
  // The close of the last tab closes the pane. The command opens it with the selector.
  await $.command.run(command(200))
  const again = await $.ui.mount(pane(100))
  expect((await rowsOf(again)).map(row => row.background)).toEqual([undefined, '#2b2640', undefined, '#2b2640', undefined])
  // The pointer highlights the whole row.
  expect((await rowsOf(again)).map(row => row.hover)).toEqual(Array(5).fill({ backgroundColor: '#3d3558' }))
  await again.unmount()
})

test('a document whose file cannot be read leaves the list of the project when the selector opens', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: `close ${NOTES}` })
  delete files[NOTES]
  await ui.press({ key: 'pick' })
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  // The file comes back: the document stays out of the list until its next show.
  files[NOTES] = 'The notes.'
  await ui.press({ key: 'pick' })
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
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: `close ${NOTES}` })
  await ui.press({ key: 'pick' })
  delete files[PLAN]
  await pressRow(ui, PLAN)
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Third ', '✕'])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Notes'])
  expect(toasts).toEqual([{ text: 'Sidecar: the file of "Plan" is gone.', place: 'bar', key: 'gone', timeoutMs: 10000 }])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([THIRD, NOTES])
  // The selector stays usable.
  await pressRow(ui, NOTES)
  expect(await inView(ui)).toEqual([' Notes '])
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
  on('ui.close', () => ({ value: undefined }))
  seen.env = { HOME: '/home/u', USERPROFILE: 'C:\\Users\\u' }
  for (const path of paths) await show($, path, 'Doc')
  const ui = await $.ui.mount(pane(120))
  for (const path of paths) await ui.press({ key: `close ${path}` })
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
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
  expect(Object.keys(values).sort()).toEqual(['docs', 'open', 'shown'])
  expect(values.shown).toBe(NOTES)
  await ui.unmount()
})

test('with open tabs, the command shows the document in view and leaves the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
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
  await ui.press({ key: PLAN })
  expect(await topOf(ui)).toBe(0)
  await scroll($, 10)
  await ui.press({ key: NOTES })
  expect(await topOf(ui)).toBe(30)
  await ui.press({ key: PLAN })
  expect(await topOf(ui)).toBe(10)
  // A closed tab loses its position: shown again, it starts at its top.
  await ui.press({ key: `close ${NOTES}` })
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
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
  expect(await topOf(ui)).toBe(0)
  await scroll($, 20)
  expect(await topOf(ui)).toBe(20)
  await ui.press({ key: NOTES })
  expect(await topOf(ui)).toBe(30)
  await ui.press({ key: 'pick' })
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('a tab that opens from the selector starts at its top, also when it was scrolled before its close', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await ui.press({ key: `close ${NOTES}` })
  await ui.press({ key: 'pick' })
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
  await ui.press({ key: 'pick' })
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
  await ui.press({ key: 'pick' })
  await ui.press({ key: `close ${PLAN}` })
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  expect(await inView(ui)).toEqual([' + '])
  await ui.press({ key: `close ${NOTES}` })
  expect(await inView(ui)).toEqual([' + '])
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
  await ui.press({ key: `close ${NOTES}` })
  await ui.press({ key: 'pick' })
  await scroll($, 3)
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Notes'])
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: `close ${THIRD}` })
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
  await ui.press({ key: NOTES })
  await ui.press({ key: 'pick' })
  await ui.press({ key: `close ${NOTES}` })
  expect(values.shown).toBe(THIRD)
  expect(await inView(ui)).toEqual([' + '])
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  await ui.unmount()
})

test('the close of the last tab in the selector keeps the pane open with the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  const closes: unknown[] = []
  on('ui.close', (_, e) => {
    closes.push(e)
    return { value: undefined }
  })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  await ui.press({ key: 'pick' })
  await ui.press({ key: `close ${PLAN}` })
  expect(closes).toEqual([])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await ui.unmount()
})

test('a dim line is below the header row of the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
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
  const plusOf = async () =>
    (await ui.findAll({ type: 'Text', text: /^(╭───╮ |╯   ╰|┴───┴)$/ })).map(one => [one.text, one.props?.dimColor])
  // The side borders of the "+" tab are the first two border texts of the title row. Then the button.
  const sidesOf = async () => {
    const sides = (await ui.findAll({ type: 'Text', text: /^│ ?$/ })).slice(0, 2).map(one => one.props?.dimColor)
    const button = (await ui.findAll({ type: 'Button' }))[0]
    return [...sides, button?.props?.dimColor]
  }
  expect(await plusOf()).toEqual([['╭───╮ ', true], ['┴───┴', true]])
  expect(await sidesOf()).toEqual([true, true, true])
  expect(await inView(ui)).toEqual([' Plan '])
  await ui.press({ key: 'pick' })
  expect(await plusOf()).toEqual([['╭───╮ ', false], ['╯   ╰', false]])
  expect(await sidesOf()).toEqual([false, false, false])
  expect(await inView(ui)).toEqual([' + '])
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
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
  const at = { x: 40, y: 1, in: `pick ${PLAN}` }
  await ui.pointer({ type: 'move', ...at })
  await ui.pointer({ type: 'down', button: 'right', ...at } as never)
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.pointer({ type: 'down', button: 'left', ...at })
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('the line above the prompt names the pane when the selector is in view', async ($, on) => {
  engine(on, {})
  await $.command.run(command(200))
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('Documents: /sidecar opens the pane in the full window.')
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
    await ui.press({ key: `close ${PLAN}` })
    await ui.press({ key: 'pick' })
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
  // The file is rewritten, and the ruler measures 30 rows: the last first row is 30 - 16 = 14.
  await ui.post({ rows: 30 }, { in: 'pane-ruler' })
  expect(await topOf(ui)).toBe(14)
  await scroll($, -3)
  expect(await topOf(ui)).toBe(11)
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
  // The three rows of the tab of the plan, and its two buttons: [text, dim].
  const tabOf = async () => [
    // The first '│' is the left side of the "+" tab.
    ...(await ui.findAll({ type: 'Text', text: /^(╭────────╮ |│| │ |╯        ╰|┴────────┴)$/ }))
      .filter(one => one.text !== '│')
      .map(one => [one.text, one.props?.dimColor])
      .concat((await ui.findAll({ type: 'Text', text: /^│$/ })).slice(1).map(one => [one.text, one.props?.dimColor])),
    ...(await ui.findAll({ type: 'Button' })).slice(1).map(one => [one.text, one.props?.dimColor]),
  ]
  expect(await tabOf()).toEqual([
    ['╭────────╮ ', false], [' │ ', false], ['╯        ╰', false], ['│', false], [' Plan ', false], ['✕', false],
  ])
  await ui.press({ key: 'pick' })
  expect(await tabOf()).toEqual([
    ['╭────────╮ ', true], [' │ ', true], ['┴────────┴', true], ['│', true], [' Plan ', true], ['✕', true],
  ])
  await ui.unmount()
})

test('the scroll bar moves the selector too', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(60))
  await ui.press({ key: `close ${PLAN}` })
  await ui.press({ key: 'pick' })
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
  await ui.press({ key: PLAN })
  await ui.press({ key: 'pick' })
  await ui.press({ key: `close ${THIRD}` })
  expect(values.shown).toBe(PLAN)
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

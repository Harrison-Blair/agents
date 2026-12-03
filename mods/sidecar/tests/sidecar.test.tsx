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
  const seen = { opens: [] as unknown[], columns: [] as number[], reads: [] as string[] }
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
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan ', '✕'])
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

type Drawn = { type: string; props?: Record<string, unknown>; children?: Drawn[] }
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
    expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan ', '✕'])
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
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan ', '✕', ' Notes ', '✕'])
  expect(await texts(/│/)).toEqual(['│', ' │ ', '│', ' │ '])
  expect(await texts(/╭/)).toEqual(['╭────────╮ ', '╭─────────╮ '])
  // The tab in view is open to the document. The rule fills the 57 columns of the document.
  expect(await texts(/[┴╯]/)).toEqual(['┴────────┴', '╯         ╰'])
  expect(await texts(/^─{2,}$/)).toEqual(['─'.repeat(33)])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.press({ key: PLAN })
  expect(await texts(/[┴╯]/)).toEqual(['╯        ╰', '┴─────────┴'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('tabs that do not fit in one row have cut titles', async ($, on) => {
  const THIRD = `${FOLDER}/third.md`
  engine(on, { [PLAN]: 'One.', [NOTES]: 'Two.', [THIRD]: 'Three.' })
  await show($, PLAN, 'Alpha document one')
  await show($, NOTES, 'Beta')
  await show($, THIRD, 'Gamma document three')

  // 37 columns hold the three tabs when each long title has 5 characters: 1 + 12 + 11 + 12 = 36.
  const ui = await $.ui.mount(pane(40))
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Alph… ', '✕', ' Beta ', '✕', ' Gamm… ', '✕'])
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

test('the command says when the session has no document', async ($, on) => {
  const seen = engine(on, {})
  expect((await $.command.run(command(200))).text).toBe('Sidecar has no document in this session.')
  expect(seen.opens).toEqual([])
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
  expect(await titles()).toEqual([' Plan ', ' Third '])
  expect(await inView(ui)).toEqual([' Third '])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  // A tab that is not in view closes: the tab in view stays.
  await ui.press({ key: `close ${PLAN}` })
  expect(await titles()).toEqual([' Third '])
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
  on('session.info', () => ({ value: { transcriptPath: '/home/u/.claude/projects/-home-u-app/s1.jsonl' } }))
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
  expect((await again.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan ', '✕', ' Notes ', '✕'])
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
  expect((await $.command.run(command(200))).text).toBe('Sidecar has no document in this session.')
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
  expect((await again.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan ', '✕', ' Third ', '✕'])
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
    await ui.unmount()
  }
})

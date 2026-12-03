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
  expect(((await ui.drawn()) as Drawn).props).toMatchObject({ paddingLeft: 1, paddingRight: 2 })
  // One document has one tab.
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan '])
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

test('the tab row stays at the first row of the pane while the document scrolls', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  for (const offset of [0, 30]) {
    const ui = await $.ui.mount({ ...pane(60), props: { ...pane(60).props, scroll: { offset, bodyRows: 20 } } })
    const parts = ((await ui.drawn()) as Drawn).children ?? []
    const tabRow = parts.findIndex(part => JSON.stringify(part).includes('"Button"'))
    expect(parts[tabRow]?.props).toMatchObject({ position: 'absolute', top: offset })
    // The tab row is after the document, so it paints over the rows that scroll below it.
    expect(tabRow).toBeGreaterThan(parts.findIndex(part => part.type === 'Markdown'))
    // Four empty rows hold the place of the tab row at the start of the document.
    expect(parts[0]).toEqual({ type: 'Box', props: { height: 4 } })
    await ui.unmount()
  }
})

// The pane with a window of 20 rows, after the ruler measured a document of `contentRows` rows.
async function measured($: Engine, offset: number, contentRows: number) {
  const ui = await $.ui.mount({ ...pane(60), props: { ...pane(60).props, scroll: { offset, bodyRows: 20 } } })
  await ui.post({ rows: contentRows }, { in: 'pane-ruler' })
  return ui
}

test('the scroll bar shows which part of the document is in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  // The window shows 20 of 100 rows, so the thumb has 4 of the 18 rows of the track: 18 × 20 / 100 = 3.6.
  // The window can start at rows 0 to 80. At row 40, the thumb is in the middle of the track.
  for (const [offset, before, after] of [[0, 0, 14], [40, 7, 7], [80, 14, 0]] as const) {
    const ui = await measured($, offset, 100)
    const cells = (await ui.findAll({ type: 'Text', in: 'pane-bar' })).map(cell => cell.text).join('')
    expect(cells).toBe(`▲${'│'.repeat(before)}████${'│'.repeat(after)}▼`)
    await ui.unmount()
  }
})

test('a document that fits in the pane has no scroll bar', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 0, 20)
  expect(await ui.find({ type: 'Client', key: 'pane-bar' })).toBeUndefined()
  await ui.unmount()
})

// The mobile app and VS Code have no `Client` element. They draw an empty Box for it.
test('a surface with no Client element draws the document and its tab', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(60), surface })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
    expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan '])
    await ui.unmount()
  }
})

// The test kit of Claude Code 2.1.334 cannot answer `$.ui.scroll`, so no test sees the scroll that a press asks for.
// The scroll bar asks for an element at the first row of the window. This test checks the row of each such element.
test('the pane has a mark at each row that the scroll bar can ask for', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const rowsOf = async (offset: number) => {
    const ui = await measured($, offset, 100)
    const parts = ((await ui.drawn()) as Drawn).children ?? []
    await ui.unmount()
    return Object.fromEntries(parts.filter(part => part.props?.key).map(part => [part.props?.key, part.props?.top]))
  }
  // One page is 14 rows: the 20 rows of the window, less the 4 rows of the tab row, less 2 rows that repeat.
  expect(await rowsOf(40)).toMatchObject({ 'pane-prev': 26, 'pane-next': 54 })
  // The window can start at rows 0 to 80. A page does not go out of that range.
  expect(await rowsOf(5)).toMatchObject({ 'pane-prev': 0, 'pane-next': 19 })
  expect(await rowsOf(75)).toMatchObject({ 'pane-prev': 61, 'pane-next': 80 })
  // The 18 rows of the track divide rows 0 to 80 in equal steps: 80 × 8 / 17 = 37.6.
  expect(await rowsOf(40)).toMatchObject({ 'pane-at-0': 0, 'pane-at-8': 38, 'pane-at-17': 80 })
})

test('each document has a tab, and a press shows that document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // A second call for a shown file keeps one tab for it.
  await show($, NOTES, 'Notes')

  const ui = await $.ui.mount(pane(60))
  const texts = async (text: RegExp) => (await ui.findAll({ type: 'Text', text })).map(one => one.text)
  // The button of a tab is its title with one space on each side. The borders are text.
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Plan ', ' Notes '])
  expect(await texts(/│/)).toEqual(['│', '│ ', '│', '│ '])
  expect(await texts(/╭/)).toEqual(['╭──────╮ ', '╭───────╮ '])
  // The tab in view is open to the document. The rule fills the 57 columns of the document.
  expect(await texts(/[┴╯]/)).toEqual(['┴──────┴', '╯       ╰'])
  expect(await texts(/^─{2,}$/)).toEqual(['─'.repeat(37)])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.press({ key: PLAN })
  expect(await texts(/[┴╯]/)).toEqual(['╯      ╰', '┴───────┴'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('tabs that do not fit in one row have cut titles', async ($, on) => {
  const THIRD = `${FOLDER}/third.md`
  engine(on, { [PLAN]: 'One.', [NOTES]: 'Two.', [THIRD]: 'Three.' })
  await show($, PLAN, 'Alpha document one')
  await show($, NOTES, 'Beta')
  await show($, THIRD, 'Gamma document three')

  // 37 columns hold the three tabs when each long title has 8 characters: 1 + 13 + 9 + 13 = 36.
  const ui = await $.ui.mount(pane(40))
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' Alpha d… ', ' Beta ', ' Gamma d… '])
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

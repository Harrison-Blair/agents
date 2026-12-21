import { expect, mock, test } from 'claude-code/testing'
import type { Engine, Plugin } from 'claude-code/testing'
import type { On } from 'claude-code'
import { drawings, register } from '../hooks/register'

const DIAGRAM = 'flowchart LR\n A --> B'
const SOURCE = `Before.\n\`\`\` mermaid\n${DIAGRAM}\n\`\`\`\nAfter.`
// The styled lines that the script gives for DIAGRAM, and their text.
const LINES = [
  [{ text: '┌───┐ ', style: 'node' }],
  [{ text: '│ A ├', style: 'node' }, { text: '►', style: 'arrow' }, { text: ' B', style: 'label' }],
  [],
  [{ text: '└───┘', style: 'node' }],
]
const ART = ['┌───┐ ', '│ A ├► B', ' ', '└───┘']

function block(source: string, isClosed = true, columns = 80) {
  return {
    plugin: 'mermaid-render', surface: 'terminal', component: 'CodeBlock',
    requestId: 'c1', props: { language: 'mermaid', source, isClosed }, viewport: { columns, rows: 24 },
  } as const
}

function message(text: string) {
  return {
    plugin: 'mermaid-render', surface: 'terminal', component: 'AssistantMessage',
    requestId: 'm1', props: { text, isFirstOfReply: true }, viewport: { columns: 80, rows: 24 },
  } as const
}

// Claude Code draws a code block that no hook answers as its source, and a reply as its text.
function engine(on: On) {
  on('ui.render', { component: 'CodeBlock' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{`source: ${e.props.source}`}</Text>
  })
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.text}</Text>
  })
}

type Run = { argv: readonly string[]; source: string; columns: number }

// The script answers `answer` for each run, and each run is recorded.
function script(on: On, answer: unknown = { lines: LINES, styles: {} }) {
  const runs: Run[] = []
  on('process.run', (_, e) => {
    const { source, columns } = JSON.parse(e.init?.stdin ?? '{}')
    runs.push({ argv: e.argv, source, columns })
    return { value: { exitCode: 0, stdout: JSON.stringify(answer), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return runs
}

// The text of an element and of the elements in it.
function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  return ((node as Drawn | undefined)?.children ?? []).map(textOf).join('')
}

// The outer Text elements of a tree: one for each line of a drawing.
function linesOf(node: unknown): Drawn[] {
  if (!node || typeof node !== 'object') return []
  const element = node as Drawn
  return element.type === 'Text' ? [element] : (element.children ?? []).flatMap(linesOf)
}

async function textsOf(ui: { drawn(): Promise<unknown> }) {
  return linesOf(await ui.drawn()).map(textOf)
}

test('R1: a closed mermaid fence shows the drawing of the script, one Text for each line, two columns narrower than the reply', async ($, on) => {
  engine(on)
  const runs = script(on)
  const ui = await $.ui.mount(block(DIAGRAM))
  expect(await textsOf(ui)).toEqual(ART)
  expect(runs).toEqual([{ argv: ['python3', '-I', '-B', expect.stringMatching(/scripts\/display\.py$/)], source: DIAGRAM, columns: 78 }])
  await ui.unmount()
})

test('R2: an open mermaid fence shows one dim line and starts no process', async ($, on) => {
  engine(on)
  const runs = script(on)
  const ui = await $.ui.mount(block('', false))
  const line = await ui.find({ type: 'Text' })
  expect(line?.text).toBe('drawing…')
  expect(line?.props.dimColor).toBe(true)
  expect(runs).toEqual([])
  await ui.unmount()
})

test('R4: a new width draws the fence again at that width; a repaint at a width already drawn starts no process', async ($, on) => {
  engine(on)
  const runs = script(on)
  for (const columns of [120, 60, 120]) {
    const ui = await $.ui.mount(block(DIAGRAM, true, columns))
    expect(await textsOf(ui)).toEqual(ART)
    await ui.unmount()
  }
  expect(runs.map(run => run.columns)).toEqual([118, 58])
})

test('R6: a machine without Python shows the source, and the note gives the error of python3', async ($, on) => {
  engine(on)
  const session = mock.session(on)
  const tried: string[] = []
  on('process.run', (_, e) => {
    tried.push(e.argv[0] ?? '')
    return { deny: 'not installed' }
  })
  const ui = await $.ui.mount(block(DIAGRAM))
  expect(await textsOf(ui)).toEqual([`source: ${DIAGRAM}`])
  expect(tried).toEqual(['python3', 'python'])
  await ui.unmount()
  await stream($)
  await (await $.ui.mount(block(DIAGRAM))).unmount()
  expect(notesOf(session)).toEqual([expect.stringContaining('Reason: python3: ')])
})

test('R3: a diagram that the script cannot draw shows the source', async ($, on) => {
  engine(on)
  script(on, { reason: 'the drawing needs 120 columns and 78 are available' })
  const ui = await $.ui.mount(block(DIAGRAM))
  expect(await textsOf(ui)).toEqual([`source: ${DIAGRAM}`])
  await ui.unmount()
})

// A drawing with each role of termaid, and one `==>` edge: `━` is its heavy line.
const ROLES_DRAWING = {
  lines: [
    [{ text: '┌─┐', style: 'node' }, { text: ' ', style: 'default' }, { text: 'A', style: 'label' }, { text: '─', style: 'edge' },
      { text: '━━', style: 'edge' }, { text: '►', style: 'arrow' }, { text: 'ok', style: 'edge_label' }],
    [{ text: '┌┐', style: 'subgraph' }, { text: 'S', style: 'subgraph_label' }, { text: '██', style: 'section:0' }, { text: 'x', style: 'sectionfg:1' }],
  ],
  styles: {},
}

// Each run of a drawn line: its text and the look on its Text.
async function runsOf(ui: { drawn(): Promise<unknown> }) {
  return linesOf(await ui.drawn()).flatMap(line => (line.children ?? []) as Drawn[]).map(run => {
    const { key: _, ...look } = run.props ?? {}
    return [textOf(run), look]
  })
}

test('R8: each role of a drawing has its theme color; the heavy line of a `==>` edge takes the accent; the characters stay', async ($, on) => {
  engine(on)
  script(on, ROLES_DRAWING)
  const ui = await $.ui.mount(block(DIAGRAM))
  expect(await runsOf(ui)).toEqual([
    ['┌─┐', { color: 'suggestion' }], [' ', {}], ['A', { bold: true }], ['─', { color: 'subtle' }],
    ['━━', { color: 'suggestion' }], ['►', { color: 'claude' }], ['ok', { color: 'claude' }],
    ['┌┐', { color: 'inactive' }], ['S', { color: 'remember', bold: true }], ['██', { color: 'suggestion' }], ['x', { color: 'claude' }],
  ])
  expect(await textsOf(ui)).toEqual(['┌─┐ A─━━►ok', '┌┐S██x'])
  await ui.unmount()
})

test('R8a: the colors of the diagram replace the theme colors of their keys; an edge label and a link with no color keep their theme colors', async ($, on) => {
  engine(on)
  script(on, {
    lines: [[
      { text: '┌─┐', style: 'nodestyle:A' }, { text: 'Build', style: 'nodestyle:A:text' }, { text: '━', style: 'linkstyle:0' },
      { text: '▼', style: 'linkstyle:0' }, { text: 'ok', style: 'edge_label' }, { text: '┌┐', style: 'subgraphstyle:S' },
      { text: 'Stage', style: 'subgraphstyle:S:text' }, { text: '┌┐', style: 'class:hot' }, { text: '─━►', style: 'linkstyle:1' },
    ]],
    styles: {
      'nodestyle:A': { color: '#e5534b', background: '#333333' },
      'nodestyle:A:text': { color: '#ffffff', background: '#333333' },
      'linkstyle:0': { color: '#57ab5a', bold: true },
      'subgraphstyle:S': { color: '#008000' },
      'class:hot': { bold: true },
      'linkstyle:1': { bold: true },
    },
  })
  const ui = await $.ui.mount(block(DIAGRAM))
  expect(await runsOf(ui)).toEqual([
    ['┌─┐', { color: '#e5534b', backgroundColor: '#333333' }], ['Build', { bold: true, color: '#ffffff', backgroundColor: '#333333' }],
    ['━', { color: '#57ab5a', bold: true }], ['▼', { color: '#57ab5a', bold: true }], ['ok', { color: 'claude' }],
    ['┌┐', { color: '#008000' }], ['Stage', { color: 'remember', bold: true }], ['┌┐', { color: 'suggestion', bold: true }],
    ['─', { color: 'subtle', bold: true }], ['━', { color: 'suggestion', bold: true }], ['►', { color: 'claude', bold: true }],
  ])
  await ui.unmount()
})

// The model streams a mermaid fence: Claude Code asks for it as it opens.
async function stream($: Engine) {
  const open = await $.ui.mount(block('', false))
  await open.unmount()
}

// The text of each note for the model.
function notesOf(session: ReturnType<typeof mock.session>) {
  return session.appended().map(row => row.message.content.map(block => ('text' in block ? block.text : '')).join(''))
}

test('R10: a fence that does not draw adds one note for the model in each turn, with the reason', async ($, on) => {
  engine(on)
  script(on, { reason: 'the drawing needs 120 columns and 78 are available.' })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  const session = mock.session(on)
  const draw = async (columns = 80) => (await $.ui.mount(block(DIAGRAM, true, columns))).unmount()
  await stream($)
  for (const columns of [80, 80, 60]) await draw(columns)
  expect(notesOf(session)).toEqual([
    'A Mermaid diagram of your reply did not draw in the terminal, so the person sees its source. '
      + 'Reason: the drawing needs 120 columns and 78 are available. The diagram starts with: flowchart LR',
  ])
  // A subagent's turn is part of the main turn.
  await $.turn.start({ text: 'task', turnId: 't1', agentId: 'a1' })
  await draw(70)
  expect(notesOf(session)).toHaveLength(1)
  // In a new turn, the old reply is drawn again at a new width: it is not new.
  await $.turn.start({ text: 'again', turnId: 't2' })
  await draw(50)
  expect(notesOf(session)).toHaveLength(1)
  // The new reply has another fence that fails. Then the old fence is drawn again at a new width.
  await stream($)
  const other = await $.ui.mount(block('flowchart TD\n X --> Y'))
  await other.unmount()
  await draw(60)
  expect(notesOf(session).map(text => text.split('starts with: ')[1])).toEqual(['flowchart LR', 'flowchart TD'])
  // The next reply has the same failed fence as the first.
  await $.turn.start({ text: 'once more', turnId: 't3' })
  await stream($)
  await draw()
  expect(notesOf(session)).toHaveLength(3)
})

test('R10: the reason is the error of the script: the last line of a traceback, else the first line', async ($, on) => {
  engine(on)
  // The first diagram gives a traceback, the second the help of a Python version manager.
  const traceback = 'Traceback (most recent call last):\n  File "display.py"\nValueError: bad input\n'
  const manager = 'pyenv: python3: command not found\n\nThe python3 command exists in these versions:\n'
  on('process.run', (_, e) => {
    const stderr = JSON.parse(e.init?.stdin ?? '{}').source === DIAGRAM ? traceback : manager
    return { value: { exitCode: 1, stdout: '', stderr, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const session = mock.session(on)
  await stream($)
  const ui = await $.ui.mount(block(DIAGRAM))
  expect(await textsOf(ui)).toEqual([`source: ${DIAGRAM}`])
  await ui.unmount()
  await stream($)
  const other = await $.ui.mount(block('flowchart TD\n X --> Y'))
  await other.unmount()
  expect(notesOf(session).map(text => /Reason: (.*)\. The diagram/.exec(text)?.[1])).toEqual(['ValueError: bad input', 'pyenv: python3: command not found'])
})

test('R10: a drawn fence adds no note', async ($, on) => {
  engine(on)
  const session = mock.session(on)
  script(on)
  await stream($)
  const drawn = await $.ui.mount(block(DIAGRAM))
  await drawn.unmount()
  expect(session.appended()).toEqual([])
})

test('a fence of another language and a reply are not drawn by the mod', async ($, on) => {
  engine(on)
  const runs = script(on)
  const code = await $.ui.mount({ ...block('print(1)'), props: { language: 'python', source: 'print(1)', isClosed: true } })
  expect(await textsOf(code)).toEqual(['source: print(1)'])
  await code.unmount()
  const reply = await $.ui.mount(message(SOURCE))
  expect(await textsOf(reply)).toEqual([SOURCE])
  await reply.unmount()
  expect(runs).toEqual([])
})

// A second mod that draws a document in its pane through the component.
// The test kit loads `register` apart from this file, so the pane title carries the text.
const HOST: Plugin = {
  name: 'host',
  register: on => {
    on('ui.render', { component: 'Pane', requestId: 'host' }, async ($, e) => {
      const { Box } = $.ui.resolve(e)
      const document = await $.ui.render({
        plugin: 'mermaid-render', component: 'document',
        props: { text: e.props.title, columns: e.props.bodyColumns },
      })
      return <Box flexDirection="column">{document}</Box>
    })
  },
}

function hostPane(surface: 'terminal' | 'desktop', text = SOURCE, bodyColumns = 60) {
  return {
    plugin: 'host', surface, component: 'Pane', requestId: 'host',
    props: {
      title: text, isFocused: false, bodyColumns, placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 }, view: {},
    },
  } as const
}

test('another mod draws a document through the component: the text around a diagram, and the diagram at the width of the pane', { plugins: [HOST] }, async ($, on) => {
  const runs = script(on)
  const ui = await $.ui.mount(hostPane('terminal'))
  const tree = elementsOf(await ui.drawn())
  const parts = tree.find(element => element.props?.rowGap === 1)?.children as Drawn[]
  expect(parts.map(part => part.type === 'Markdown' ? part.props?.text : part.type)).toEqual(['Before.', 'Box', 'After.'])
  expect(await textsOf(ui)).toEqual(ART)
  expect(runs.map(({ source, columns }) => ({ source, columns }))).toEqual([{ source: DIAGRAM, columns: 60 }])
  await ui.unmount()
})

test('the component draws an indented diagram with its indent, and a diagram that it cannot draw as its fence', { plugins: [HOST] }, async ($, on) => {
  const runs = script(on, { reason: 'the diagram has no content' })
  const fenced = '  ~~~mermaid\n  flowchart TD\n  ~~~'
  const ui = await $.ui.mount(hostPane('terminal', `- Item.\n\n${fenced}`))
  expect(elementsOf(await ui.drawn()).filter(element => element.type === 'Markdown').map(element => element.props?.text)).toEqual(['- Item.\n', fenced])
  expect(runs.map(({ source, columns }) => ({ source, columns }))).toEqual([{ source: 'flowchart TD', columns: 58 }])
  await ui.unmount()
})

test('a fence that does not close stays text of the document', { plugins: [HOST] }, async ($, on) => {
  const runs = script(on)
  const text = `Before.\n\`\`\`mermaid\n${DIAGRAM}`
  const ui = await $.ui.mount(hostPane('terminal', text))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(text)
  expect(runs).toEqual([])
  await ui.unmount()
})

test('the component passes the document through on a surface that is not the terminal', { plugins: [HOST] }, async ($, on) => {
  let calls = 0
  on('process.run', () => {
    calls += 1
    return { deny: 'unexpected process' }
  })
  const ui = await $.ui.mount(hostPane('desktop'))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(SOURCE)
  expect(calls).toBe(0)
  await ui.unmount()
})

// Claude Code abandons a draw when a newer draw of the same place starts, for example after each change of a pane, and
// stops the run of the script of the old draw. The test kit does not abandon a draw, so this test calls the hook of the
// component itself, with a signal that it aborts as Claude Code does.
test('a drawing that Claude Code abandons is not kept: a newer draw that waited for it runs the script again and shows the diagram', async () => {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    const matcher = rest.length > 1 ? JSON.stringify(rest[0]) : ''
    hooks[event + matcher] = rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const draw = hooks['ui.render{"plugin":"mermaid-render","component":"document"}']
  if (!draw) throw new Error('no hook draws the component document')
  const runs: string[] = []
  // Each draw has its own `$`. Claude Code stops a run of an abandoned draw, and refuses each later run of that draw.
  const dollarOf = (signal: AbortSignal) => ({
    plugin: { root: '/mod' },
    ui: { resolve: () => ({ Box: 'Box', Markdown: 'Markdown', Text: 'Text' }) },
    process: {
      run: (argv: string[]) => {
        runs.push(argv[0] as string)
        const cut = () => new Error(`mermaid-render: $.process.run(${argv[0]}) aborted`)
        if (signal.aborted) return Promise.reject(cut())
        if (runs.length === 1) return new Promise((_, reject) => signal.addEventListener('abort', () => reject(cut())))
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ lines: LINES, styles: {} }), stderr: '', isStdoutTruncated: false })
      },
    },
  })
  const input = { plugin: 'mermaid-render', surface: 'terminal', component: 'document', props: { text: SOURCE, columns: 60, id: 'abandoned' } }
  const first = new AbortController()
  const second = new AbortController()
  const old = draw(dollarOf(first.signal), input, { signal: first.signal })
  const newer = draw(dollarOf(second.signal), input, { signal: second.signal })
  first.abort()
  await old
  const tree = (await newer) as Drawn
  expect(elementsOf(tree).filter(element => element.type === 'Markdown').map(element => element.props?.text)).toEqual(['Before.', 'After.'])
  expect(linesOf(tree).map(textOf)).toEqual(ART)
  expect(runs).toEqual(['python3', 'python', 'python3'])
})

// A run that ended is kept as it ended: a later abort of the draw that started it changes nothing.
test('a drawing that the script could not draw stays kept when Claude Code abandons its draw after the run ended', async () => {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event + (rest.length > 1 ? JSON.stringify(rest[0]) : '')] = rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const draw = hooks['ui.render{"plugin":"mermaid-render","component":"document"}']
  if (!draw) throw new Error('no hook draws the component document')
  const runs: string[] = []
  const $ = {
    plugin: { root: '/mod' },
    ui: { resolve: () => ({ Box: 'Box', Markdown: 'Markdown', Text: 'Text' }) },
    process: {
      run: (argv: string[]) => {
        runs.push(argv[0] as string)
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ reason: 'the diagram has no content' }), stderr: '', isStdoutTruncated: false })
      },
    },
  }
  const input = { plugin: 'mermaid-render', surface: 'terminal', component: 'document', props: { text: SOURCE, columns: 61, id: 'ended' } }
  const first = new AbortController()
  await draw($, input, { signal: first.signal })
  first.abort()
  const tree = (await draw($, input, { signal: new AbortController().signal })) as Drawn
  expect(elementsOf(tree).filter(element => element.type === 'Markdown').map(element => element.props?.text)).toEqual(['Before.', `\`\`\` mermaid\n${DIAGRAM}\n\`\`\``, 'After.'])
  expect(runs).toEqual(['python3'])
})

// A draw that Claude Code abandons tells the model nothing: the newer draw of the same fence shows the diagram.
test('review 3-6: an abandoned draw of a fence in a reply adds no note for the model when the newer draw shows the diagram', async () => {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event + (rest.length > 1 ? JSON.stringify(rest[0]) : '')] = rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const draw = hooks['ui.render{"component":"CodeBlock","props":{"language":"mermaid"}}']
  if (!draw) throw new Error('no hook draws a Mermaid fence')
  const runs: string[] = []
  const notes: unknown[] = []
  const dollarOf = (signal: AbortSignal) => ({
    plugin: { root: '/mod' },
    ui: { resolve: () => ({ Box: 'Box', Markdown: 'Markdown', Text: 'Text' }) },
    session: { append: async (entry: unknown) => void notes.push(entry) },
    process: {
      run: (argv: string[]) => {
        runs.push(argv[0] as string)
        const cut = () => new Error(`mermaid-render: $.process.run(${argv[0]}) aborted`)
        if (signal.aborted) return Promise.reject(cut())
        if (runs.length === 1) return new Promise((_, reject) => signal.addEventListener('abort', () => reject(cut())))
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ lines: LINES, styles: {} }), stderr: '', isStdoutTruncated: false })
      },
    },
  })
  const input = (isClosed: boolean) => ({ component: 'CodeBlock', props: { language: 'mermaid', source: `${DIAGRAM}\n%% abandoned`, isClosed }, viewport: { columns: 64 } })
  const next = () => ({ type: 'source' })
  const streaming = new AbortController()
  await draw(dollarOf(streaming.signal), input(false), Object.assign(next, { signal: streaming.signal }))
  const first = new AbortController()
  const second = new AbortController()
  const old = draw(dollarOf(first.signal), input(true), Object.assign(next, { signal: first.signal }))
  const newer = draw(dollarOf(second.signal), input(true), Object.assign(() => ({ type: 'source' }), { signal: second.signal }))
  first.abort()
  await old
  const tree = (await newer) as Drawn
  expect([notes, tree.type === 'source']).toEqual([[], false])
})

// The newer draw of a new fence whose first draw Claude Code abandoned tells the model when the diagram cannot draw.
test('review 4-2: after an abandoned draw of a new fence, the newer draw adds one note for the model when the diagram cannot draw', async () => {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event + (rest.length > 1 ? JSON.stringify(rest[0]) : '')] = rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const draw = hooks['ui.render{"component":"CodeBlock","props":{"language":"mermaid"}}']
  if (!draw) throw new Error('no hook draws a Mermaid fence')
  const runs: string[] = []
  const notes: unknown[] = []
  const dollarOf = (signal: AbortSignal) => ({
    plugin: { root: '/mod' },
    ui: { resolve: () => ({ Box: 'Box', Markdown: 'Markdown', Text: 'Text' }) },
    session: { append: async (entry: unknown) => void notes.push(entry) },
    process: {
      run: (argv: string[]) => {
        runs.push(argv[0] as string)
        const cut = () => new Error(`mermaid-render: $.process.run(${argv[0]}) aborted`)
        if (signal.aborted) return Promise.reject(cut())
        if (runs.length === 1) return new Promise((_, reject) => signal.addEventListener('abort', () => reject(cut())))
        return Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ reason: 'the diagram needs 120 columns and has 62' }), stderr: '', isStdoutTruncated: false })
      },
    },
  })
  const input = (isClosed: boolean) => ({ component: 'CodeBlock', props: { language: 'mermaid', source: `${DIAGRAM}\n%% too wide`, isClosed }, viewport: { columns: 64 } })
  const next = () => ({ type: 'source' })
  const streaming = new AbortController()
  await draw(dollarOf(streaming.signal), input(false), Object.assign(next, { signal: streaming.signal }))
  const first = new AbortController()
  const second = new AbortController()
  const old = draw(dollarOf(first.signal), input(true), Object.assign(next, { signal: first.signal }))
  const newer = draw(dollarOf(second.signal), input(true), Object.assign(() => ({ type: 'source' }), { signal: second.signal }))
  first.abort()
  await old
  const tree = (await newer) as Drawn
  expect([notes.length, tree.type]).toEqual([1, 'source'])
})

// The cache holds the drawings only: a draw that ended keeps no signal of Claude Code. The test kit has no collection of
// garbage, so the test looks at what the cache holds.
test('review 3, check of review 1-10: the cache holds a drawing for each source and width, and no signal', async () => {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event + (rest.length > 1 ? JSON.stringify(rest[0]) : '')] = rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const draw = hooks['ui.render{"plugin":"mermaid-render","component":"document"}']
  if (!draw) throw new Error('no hook draws the component document')
  const $ = {
    plugin: { root: '/mod' },
    ui: { resolve: () => ({ Box: 'Box', Markdown: 'Markdown', Text: 'Text' }) },
    process: { run: () => Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ lines: LINES, styles: {} }), stderr: '', isStdoutTruncated: false }) },
  }
  drawings.clear()
  for (let columns = 40; columns < 50; columns += 1) {
    const signal = new AbortController().signal
    await draw($, { plugin: 'mermaid-render', surface: 'terminal', component: 'document', props: { text: SOURCE, columns, id: 'kept' } }, { signal })
  }
  const kept = await Promise.all([...drawings.values()].map(async one => [one instanceof Promise, Object.keys(one), Object.values(await one).some(value => value instanceof AbortSignal)]))
  expect(kept).toEqual(Array.from({ length: 10 }, () => [true, [], false]))
})

// An element of a drawn tree, as plain data.
type Drawn = { type: string; props?: Record<string, unknown>; children?: unknown[] }

// Each element of a tree, in document order.
function elementsOf(node: unknown): Drawn[] {
  if (!node || typeof node !== 'object') return []
  const element = node as Drawn
  return [element, ...(element.children ?? []).flatMap(elementsOf)]
}

// The lines of each Text and the text of each Markdown, in document order.
async function shown($: Engine, on: On, text: string, bodyColumns: number) {
  const ui = await drawn($, on, 'terminal', text, bodyColumns)
  const elements = elementsOf(await ui.drawn())
  await ui.unmount()
  return elements.flatMap(element =>
    element.type === 'Markdown' ? [element.props?.text as string]
    : element.type === 'Text' ? [(element.children ?? []).join('')]
    : [])
}

// The texts of the cells of a table, and its rules. A cell is a Markdown that is not a text part.
async function tableOf($: Engine, on: On, text: string, bodyColumns: number) {
  const ui = await drawn($, on, 'terminal', text, bodyColumns)
  const elements = elementsOf(await ui.drawn())
  const rows = await Promise.all(elements.filter(element => /^(head|r\d+)$/.test(String(element.props?.key))).map(async row => {
    const children = (row.children ?? []) as Drawn[]
    return {
      cells: children.filter(cell => !String(cell.props?.key).startsWith('b')).map(cell => elementsOf(cell).find(one => one.type === 'Markdown')?.props?.text),
      borders: children.filter(cell => String(cell.props?.key).startsWith('b')).map(border => elementsOf(border).find(one => one.type === 'Text')?.children?.join('')),
    }
  }))
  const rules = elementsOf(await ui.drawn()).filter(element => element.type === 'Text').map(element => (element.children ?? []).join('')).filter(line => /^[┌╞├└]/.test(line))
  await ui.unmount()
  return { rows, rules }
}

// A test that draws a table starts no process. A test registers its hooks once, before it draws.
const denied = new WeakSet<On>()

function drawn($: Engine, on: On, surface: 'terminal' | 'desktop', text: string, bodyColumns: number) {
  if (!denied.has(on)) on('process.run', () => ({ deny: 'unexpected process' }))
  denied.add(on)
  return $.ui.mount(hostPane(surface, text, bodyColumns))
}

// The least widths of this table are 7 and 7: "Setting" and "changes" are its longest words.
// With 3 columns for each column and 1 more, it needs 21 columns.
const TABLE = [
  '| Setting | What it changes |',
  '| --- | :-- |',
  '| Dock width | The width for the pane \\| chat split |',
  '| Limit | 45 percent |',
].join('\n')

test('a table that cannot fit in the pane becomes one list for each row', { plugins: [HOST] }, async ($, on) => {
  const ui = await drawn($, on, 'terminal', `Before.\n\n${TABLE}\n\nAfter.`, 20)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe([
    'Before.',
    '',
    '- **Setting:** Dock width',
    '- **What it changes:** The width for the pane | chat split',
    '',
    // The second row has a different marker. Claude Code draws two lists with the same marker as one list.
    '* **Setting:** Limit',
    '* **What it changes:** 45 percent',
    '',
    'After.',
  ].join('\n'))
  await ui.unmount()
})

test('a table whose cells fit on one line has columns as wide as their longest cells', { plugins: [HOST] }, async ($, on) => {
  // The longest cells have 10 and 35 characters: 10 + 3 + 35 + 3 + 1 = 52 columns, also in a pane of 60.
  expect(await tableOf($, on, TABLE, 60)).toEqual({
    rows: [
      { cells: ['**Setting**', '**What it changes**'], borders: ['│', '│', '│'] },
      { cells: ['Dock width', 'The width for the pane | chat split'], borders: ['│', '│', '│'] },
      { cells: ['Limit', '45 percent'], borders: ['│', '│', '│'] },
    ],
    rules: [
      '┌────────────┬─────────────────────────────────────┐',
      '╞════════════╪═════════════════════════════════════╡',
      '├────────────┼─────────────────────────────────────┤',
      '└────────────┴─────────────────────────────────────┘',
    ],
  })
})

// The first column has words of one character: its least width is 3. The longest word of the second
// column has 9 characters: its least width is 8. With 3 columns for each column and 1 more, it needs 18.
const NARROW = [
  '| A | B |',
  '| --- | --- |',
  '| a b | abcdefghi and more words that make the cell long |',
].join('\n')

test('a table fits from its least widths, with 3 columns for each column and 1 more', { plugins: [HOST] }, async ($, on) => {
  const fits = await tableOf($, on, NARROW, 18)
  expect(fits.rules[0]).toBe('┌─────┬──────────┐')
  expect(fits.rows[1]?.cells).toEqual(['a b', 'abcdefgh\ni and\nmore\nwords\nthat\nmake the\ncell\nlong'])
  expect(await shown($, on, NARROW, 17)).toEqual([
    '- **A:** a b\n- **B:** abcdefghi and more words that make the cell long',
  ])
})

// Room 40 - 3 * 3 - 1 = 30. The least widths are 8, 5 and 6. A column whose longest word is cut grows to
// that word, up to 30 / 3 = 10: the first column gets 10. The 9 columns left go by what each column lacks for
// its longest cell (6, 0 and 51 of 57): 0 and 8, and the 1 that is left goes to the first column.
const SPLIT = [
  '| Key | Value | Note |',
  '| --- | --- | --- |',
  '| alpha | short | This note is long enough to need line breaks in its cell. |',
  '| beta-gamma-delta | x | y |',
].join('\n')

test('the room goes first to a cut word, up to an equal part, then by the text each column lacks', { plugins: [HOST] }, async ($, on) => {
  const table = await tableOf($, on, SPLIT, 40)
  expect(table.rules[0]).toBe('┌─────────────┬───────┬────────────────┐')
  expect(table.rows.map(row => row.cells)).toEqual([
    ['**Key**', '**Value**', '**Note**'],
    ['alpha', 'short', 'This note is\nlong enough to\nneed line\nbreaks in its\ncell.'],
    ['beta-gamma-\ndelta', 'x', 'y'],
  ])
  // Each border is as tall as the tallest cell of its row.
  expect(table.rows.map(row => row.borders[0])).toEqual(['│', '│\n│\n│\n│\n│', '│\n│'])
})

// Room 46 - 3 * 3 - 1 = 36. The least widths are 4, 8 and 8, and the path can grow to 36 / 3 = 12.
// The 12 columns left go by what each column lacks (0, 52 and 46 of 98): 6 and 5, and the 1 that is left
// goes to the path. With the path first until its word fits, the path gets 24 and the note 7 lines.
const PATH = [
  '| Kind | Example | Note |',
  '| --- | --- | --- |',
  '| Path | `/srv/projects/example-team/handbook/chapters/setup-and-checks.md` | The note explains why this path is long and must wrap. |',
].join('\n')

test('one long path does not take the room from the other columns', { plugins: [HOST] }, async ($, on) => {
  const table = await tableOf($, on, PATH, 46)
  expect(table.rules[0]).toBe('┌──────┬─────────────────────┬───────────────┐')
  expect(table.rows[1]?.cells).toEqual([
    'Path',
    '`/srv/projects/`\n`example-team/`\n`handbook/chapters/`\n`setup-and-checks.md`',
    'The note\nexplains why\nthis path is\nlong and must\nwrap.',
  ])
})

// Room 23 - 2 * 3 - 1 = 16. The least widths are 6 and 8, and the second column grows by the 2 that are left: 10.
const BREAKS = [
  '| How | Text |',
  '| --- | --- |',
  '| path | /usr/local/share/doc |',
  '| hyphen | session-start-hook |',
  '| dots | mods.mermaid.render |',
  '| under | snake_case_name_here |',
  '| edge | abcdefghijklmnop |',
  '| bold | **bold words here** |',
  '| code | `git diff --check` |',
  '| link | [the docs page](https://example.com/docs) |',
  '| cpath | `/usr/local/share/doc` |',
  '| fill | check them again later |',
  '| list | - not a list |',
  '| number | 1. not a list |',
  '| head | # not a heading |',
  '| quote | > not a quote |',
  '| mid | one - two - three |',
  '| open | pathx/`codepartlong` |',
].join('\n')

async function cellsOf($: Engine, on: On) {
  const table = await tableOf($, on, BREAKS, 23)
  expect(table.rules[0]).toBe('┌────────┬────────────┐')
  return Object.fromEntries(table.rows.slice(1).map(row => [row.cells[0], row.cells[1]]))
}

test('a long word breaks after the last slash, hyphen, dot or underscore that fits, else at the edge', { plugins: [HOST] }, async ($, on) => {
  const cells = await cellsOf($, on)
  expect(cells.path).toBe('/usr/\nlocal/\nshare/doc')
  expect(cells.hyphen).toBe('session-\nstart-hook')
  expect(cells.dots).toBe('mods.\nmermaid.\nrender')
  expect(cells.under).toBe('snake_\ncase_name_\nhere')
  expect(cells.edge).toBe('abcdefghij\nklmnop')
})

test('bold text, inline code and a link keep their marks on each line', { plugins: [HOST] }, async ($, on) => {
  const cells = await cellsOf($, on)
  expect(cells.bold).toBe('**bold words\nhere**')
  // Markdown makes a newline in code a space, so each line of code is code of its own.
  expect(cells.code).toBe('`git diff`\n`--check`')
  expect(cells.link).toBe('[the docs\npage](https://example.com/docs)')
  expect(cells.cpath).toBe('`/usr/`\n`local/`\n`share/doc`')
  // A mark that opens after a break place goes to the next line.
  expect(cells.open).toBe('pathx/\n`codepartlo`\n`ng`')
})

// Claude Code puts the space after a word that fills a cell on a line of its own: an empty line.
test('the mod breaks each line itself, also after a line that fills the cell', { plugins: [HOST] }, async ($, on) => {
  expect((await cellsOf($, on)).fill).toBe('check them\nagain\nlater')
})

test('a line of a cell does not start a list, a heading or a quote', { plugins: [HOST] }, async ($, on) => {
  const cells = await cellsOf($, on)
  // A zero-width space starts such a line. It takes no column.
  expect(cells.list).toBe('\u200b- not a\nlist')
  expect(cells.number).toBe('\u200b1. not a\nlist')
  expect(cells.head).toBe('\u200b# not a\nheading')
  expect(cells.quote).toBe('\u200b> not a\nquote')
  expect(cells.mid).toBe('one - two\n\u200b- three')
})

// Room 23 - 2 * 3 - 1 = 16, as in BREAKS: the least widths are 6 and 8, and the second column gets the 2 that are left.
const LINKS = [
  '| How | Text |',
  '| --- | --- |',
  '| bare | https://example.com/pull/16 |',
  '| auto | <https://example.com/a/b> |',
  '| bold | **https://example.com/a/b** |',
  '| punct | (https://example.com/a/b). |',
  '| code | `https://example.com/a/b` |',
  '| text | [https://example.com/a/b](https://example.com/a/b) |',
  '| www | www.example.com/a/b |',
  '| mail | mailto:someone@example.com |',
  '| single | http://a.b |',
  '| http | http://example.com/a/b |',
  '| bal | https://ex.io/w/T_(x) |',
  '| comma | https://ex.io/a/b, then |',
  '| colon | https://ex.io/a/b: note |',
  '| tick | https://ex.io/a/b` x |',
  '| lone | press the ` key to open |',
  '| stars | a ** b and more |',
].join('\n')

async function linkCellsOf($: Engine, on: On) {
  const table = await tableOf($, on, LINKS, 23)
  expect(table.rules[0]).toBe('┌────────┬────────────┐')
  return Object.fromEntries(table.rows.slice(1).map(row => [row.cells[0], row.cells[1]]))
}

// Claude Code links a bare URL by itself. A newline in it would cut the target, so it is a link on each line.
test('a URL that Claude Code links keeps its full target on each line', { plugins: [HOST] }, async ($, on) => {
  const cells = await linkCellsOf($, on)
  expect(cells.bare).toBe('[https://\nexample.\ncom/pull/\n16](https://example.com/pull/16)')
  expect(cells.auto).toBe('[https://\nexample.\ncom/a/b](https://example.com/a/b)')
  expect(cells.bold).toBe('**[https://\nexample.\ncom/a/b](https://example.com/a/b)**')
  // A dot and a closing parenthesis with no opening one after a URL are not part of it.
  expect(cells.punct).toBe('([https://\nexample.\ncom/a/b](https://example.com/a/b)).')
  expect(cells.code).toBe('`https://`\n`example.`\n`com/a/b`')
  expect(cells.text).toBe('[https://\nexample.\ncom/a/b](https://example.com/a/b)')
  expect(cells.www).toBe('[www.\nexample.\ncom/a/b](http://www.example.com/a/b)')
  expect(cells.mail).toBe('mailto:som\neone@examp\nle.com')
  expect(cells.single).toBe('http://a.b')
  expect(cells.http).toBe('[http://\nexample.\ncom/a/b](http://example.com/a/b)')
  // A closing parenthesis with an opening one in the URL is part of it.
  expect(cells.bal).toBe('[https://\nex.io/w/T_\n(x)](https://ex.io/w/T_(x))')
  expect(cells.comma).toBe('[https://\nex.io/a/b](https://ex.io/a/b),\nthen')
  expect(cells.colon).toBe('[https://\nex.io/a/b](https://ex.io/a/b):\nnote')
  // A backtick in the target would pair with a backtick of the link marks and show them as code.
  expect(cells.tick).toBe('[https://\nex.io/a/b](https://ex.io/a/b)`\nx')
})

test('a backtick or two stars with no partner are text', { plugins: [HOST] }, async ($, on) => {
  const cells = await linkCellsOf($, on)
  expect(cells.lone).toBe('press the\n` key to\nopen')
  expect(cells.stars).toBe('a ** b and\nmore')
})

// The longest cells have 5 and 21 characters, and the table fits in 60: 5 + 3 + 21 + 3 + 1 = 33 columns.
const MARKS = [
  '| Mark | Cell |',
  '| --- | --- |',
  '| none | - |',
  '| step | 1. Step |',
  '| plus | + x |',
  '| star | * x |',
  '| paren | 7) x |',
  '| head | ## x |',
  '| box | [ ] open and [x] done |',
  '| wip | [WIP] draft |',
].join('\n')

test('a cell of one line does not start a list or a heading, and a [ or ** with no partner is text', { plugins: [HOST] }, async ($, on) => {
  const table = await tableOf($, on, MARKS, 60)
  expect(table.rules[0]).toBe('┌───────┬───────────────────────┐')
  expect(Object.fromEntries(table.rows.slice(1).map(row => [row.cells[0], row.cells[1]]))).toEqual({
    none: '\u200b-',
    step: '\u200b1. Step',
    plus: '\u200b+ x',
    star: '\u200b* x',
    paren: '\u200b7) x',
    head: '\u200b## x',
    box: '[ ] open and [x] done',
    wip: '[WIP] draft',
  })
  // Two stars with no partner count in the width: the cell has 25 characters.
  expect((await tableOf($, on, '| Pow |\n| --- |\n| 2 ** 10 is 1024 in a cell |', 60)).rules[0]).toBe('┌───────────────────────────┐')
})

test('a table on the first line has no empty line above it', { plugins: [HOST] }, async ($, on) => {
  const ui = await drawn($, on, 'terminal', '| A | B |\n| --- | --- |\n| a | b |\n\nAfter.', 40)
  const parts = elementsOf(await ui.drawn()).find(element => element.props?.rowGap === 1)?.children as Drawn[]
  expect(parts.map(part => part.type)).toEqual(['Box', 'Markdown'])
  await ui.unmount()
})

test('a table with no body row ends with the bottom rule after its header', { plugins: [HOST] }, async ($, on) => {
  expect((await tableOf($, on, '| A | B |\n| --- | --- |', 40)).rules).toEqual(['┌─────┬─────┐', '└─────┴─────┘'])
})

test('a table, a diagram, and a table in a code block keep the text around them', { plugins: [HOST] }, async ($, on) => {
  script(on)
  const fenced = '~~~text\n| Key | Value |\n| --- | --- |\n| one | two |\n~~~'
  const ui = await $.ui.mount(hostPane('terminal', `Before.\n\n${TABLE}\n\nBetween.\n\n${SOURCE}\n\n${fenced}\n\nAfter.`, 52))
  const tree = elementsOf(await ui.drawn())
  // Each Markdown drops its outer empty lines. One empty line is between the parts.
  const parts = tree.find(element => element.props?.rowGap === 1)?.children as Drawn[]
  expect(parts.map(part => (part.type === 'Markdown' ? part.props?.text : part.type)))
    .toEqual(['Before.\n', 'Box', '\nBetween.\n\nBefore.', 'Box', `After.\n\n${fenced}\n\nAfter.`])
  await ui.unmount()
})

test('a wide table in a code block does not change', { plugins: [HOST] }, async ($, on) => {
  const text = `~~~text\n${TABLE}\n~~~`
  const ui = await drawn($, on, 'terminal', text, 20)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(text)
  await ui.unmount()
})

test('a wide table does not change on a surface that is not the terminal', { plugins: [HOST] }, async ($, on) => {
  const ui = await drawn($, on, 'desktop', TABLE, 20)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(TABLE)
  await ui.unmount()
})

// The parts of a drawn document, from the top: a heading as its text, its style, and its top margin; each other part as
// its Markdown text, or its type. The style is B bold, U underlined, A the accent of the theme, D dim.
async function partsOfDocument($: Engine, on: On, text: string) {
  const ui = await drawn($, on, 'terminal', text, 60)
  const parts = elementsOf(await ui.drawn()).find(element => element.props?.rowGap === 1)?.children as Drawn[]
  await ui.unmount()
  return parts.map(part => {
    // Claude Code draws no empty line at the start or the end of a Markdown.
    if (part.type === 'Markdown') return (part.props?.text as string).replace(/^\n+|\n+$/g, '')
    const title = part.children?.[0] as Drawn | undefined
    // A heading part has a top margin. A table is a Box with no margin.
    if (typeof part.props?.marginTop !== 'number' || title?.type !== 'Text') return part.type
    const style = title.props ?? {}
    const marks = `${style.bold ? 'B' : ''}${style.underline ? 'U' : ''}${style.color === 'suggestion' ? 'A' : ''}${style.dimColor ? 'D' : ''}`
    return { heading: (title.children ?? []).join(''), style: marks, marginTop: part.props?.marginTop }
  })
}

const heading = (text: string, style: string, marginTop = 0) => ({ heading: text, style, marginTop })

test('C22: each heading level has its style: 1 bold, underlined, accent; 2 bold, accent; 3 bold; 4 to 6 bold and dim', { plugins: [HOST] }, async ($, on) => {
  expect(await partsOfDocument($, on, '# One\n## Two\n### Three\n#### Four\n##### Five\n###### Six')).toEqual([
    heading('One', 'BUA'), heading('Two', 'BA'), heading('Three', 'B'), heading('Four', 'BD'), heading('Five', 'BD'), heading('Six', 'BD'),
  ])
})

test('C22: "# T", "   ## T" and "## T ##" are headings; "#T", "####### T" and "    # T" are text', { plugins: [HOST] }, async ($, on) => {
  expect(await partsOfDocument($, on, '# T1\n\n   ## T2\n\n## T3 ##\n\n## T4#\n\n#\n\n#T5\n\n####### T6\n\n    # T7')).toEqual([
    heading('T1', 'BUA'), heading('T2', 'BA'), heading('T3', 'BA'), heading('T4#', 'BA'), heading('', 'BUA'),
    '#T5\n\n####### T6\n\n    # T7',
  ])
})

test('C23: a "#" line in a backtick or tilde fence is not a heading; a fence closes only at a fence of its character that is at least as long', { plugins: [HOST] }, async ($, on) => {
  const text = [
    '```', '# a', '```',
    '~~~', '# b', '```', '# c', '~~~',
    '````', '```', '# d', '````',
    '```', '``` x', '# e', '```',
    '   ~~~', '# f', '   ~~~',
    '# g',
  ].join('\n')
  const parts = await partsOfDocument($, on, text)
  expect(parts.slice(1)).toEqual([heading('g', 'BUA', -1)])
  expect(parts[0]).toBe(text.slice(0, text.lastIndexOf('\n# g')))
})

test('C23: a fence after any indent, as under a list item, is a fence: a "#" line or a table in it is text; two backticks open no fence', { plugins: [HOST] }, async ($, on) => {
  const listed = '- item\n\n    ```\n    # in\n    | A |\n    | - |\n    | a |\n    ```'
  expect(await partsOfDocument($, on, listed + '\n# After')).toEqual([listed, heading('After', 'BUA', -1)])
  // A close after a different indent, and with spaces after it, closes the fence.
  expect(await partsOfDocument($, on, '```\n# in\n      ```   \n# After')).toEqual(['```\n# in\n      ```   ', heading('After', 'BUA', -1)])
  // Backticks after text open no fence. A tab after a close is a blank character, so the fence closes.
  expect(await partsOfDocument($, on, 'Text ```\n# After')).toEqual(['Text ```', heading('After', 'BUA', -1)])
  expect(await partsOfDocument($, on, '```\n# in\n```\t\n# x')).toEqual(['```\n# in\n```\t', heading('x', 'BUA', -1)])
  // Two backticks do not open a fence.
  expect(await partsOfDocument($, on, '``\n# After')).toEqual(['``', heading('After', 'BUA', -1)])
})

test('C23: a line of both fence characters does not close a fence, so a "#" line after it stays code', { plugins: [HOST] }, async ($, on) => {
  const backticks = '```text\n```~~~\n# This stays in code\n```'
  expect(await partsOfDocument($, on, backticks + '\n# After')).toEqual([backticks, heading('After', 'BUA', -1)])
  const tildes = '~~~\n~~~```\n# This stays in code\n~~~'
  expect(await partsOfDocument($, on, tildes + '\n# After')).toEqual([tildes, heading('After', 'BUA', -1)])
  // A fence run after other text does not close the fence.
  const after = '```\nx ```\n# in\n```'
  expect(await partsOfDocument($, on, after + '\n# After')).toEqual([after, heading('After', 'BUA', -1)])
  // A close of the fence character and then the other character is text too.
  const mixed = '```\n````~\n# in\n```'
  expect(await partsOfDocument($, on, mixed + '\n# After')).toEqual([mixed, heading('After', 'BUA', -1)])
})

test('C24: a heading shows no marks of emphasis, strikethrough, code, or links; the text in code and an "_" in a word stay', { plugins: [HOST] }, async ($, on) => {
  const cases: [string, string][] = [
    ['## Use *italic* and __bold__ and ~~gone~~', 'Use italic and bold and gone'],
    ['## An _a_ and **b** and `c` and [d](https://x.y)', 'An a and b and c and d'],
    ['## Code `*a* __b__` stays', 'Code *a* __b__ stays'],
    ['## The snake_case_name and 2 * 3 * 4', 'The snake_case_name and 2 * 3 * 4'],
    ['## A my__var__x name', 'A my__var__x name'],
  ]
  for (const [text, shown] of cases) expect([text, await partsOfDocument($, on, text)]).toEqual([text, [heading(shown, 'BA')]])
})

test('C24: a mark around code, a link around code, nested marks, longer code spans and escaped marks show no marks', { plugins: [HOST] }, async ($, on) => {
  const cases: [string, string][] = [
    ['## Use **the `Input` field**', 'Use the Input field'],
    ['## Read [the `Input` guide](https://example.test/guide)', 'Read the Input guide'],
    ['## A *`x`* and ~~`y`~~ and __`z`__', 'A x and y and z'],
    ['## A ***x*** here', 'A x here'],
    ['## The **a _b_ c** part', 'The a b c part'],
    ['## A _b **c** d_ e', 'A b c d e'],
    ['## The ``a`b`` mark', 'The a`b mark'],
    ['## The `` `x` `` mark', 'The `x` mark'],
    ['## A \\*star\\* and \\_under\\_', 'A *star* and _under_'],
    ['## Code `**a**` in **b**', 'Code **a** in b'],
  ]
  for (const [text, shown] of cases) expect([text, await partsOfDocument($, on, text)]).toEqual([text, [heading(shown, 'BA')]])
})

test('C24: a heading shows its text with no inline marks, in the style of its level', { plugins: [HOST] }, async ($, on) => {
  expect(await partsOfDocument($, on, '## Use `code` and **bold**\n\n#### A [link](https://x.y) here')).toEqual([
    heading('Use code and bold', 'BA'), heading('A link here', 'BD'),
  ])
})

test('C25: one empty row below each heading; none above a heading directly below text, a list or a code block; one below a quote or a table', { plugins: [HOST] }, async ($, on) => {
  // The column has one empty row between its parts. A margin of -1 takes that row away.
  expect(await partsOfDocument($, on, '# H\nText below.\n## H2\n### H3')).toEqual([
    heading('H', 'BUA'), 'Text below.', heading('H2', 'BA', -1), heading('H3', 'B'),
  ])
  expect(await partsOfDocument($, on, 'Text.\n\n## H')).toEqual(['Text.', heading('H', 'BA')])
  expect(await partsOfDocument($, on, '- item\n## H')).toEqual(['- item', heading('H', 'BA', -1)])
  expect(await partsOfDocument($, on, '```\ncode\n```\n## H')).toEqual(['```\ncode\n```', heading('H', 'BA', -1)])
  expect(await partsOfDocument($, on, '> quote\nmore\n## H')).toEqual(['> quote\nmore', heading('H', 'BA')])
  expect(await partsOfDocument($, on, '| A |\n| - |\n| a |\n## H')).toEqual(['Box', heading('H', 'BA')])
})

test('C22: a document with CRLF line ends gives the same parts as with LF', { plugins: [HOST] }, async ($, on) => {
  expect(await partsOfDocument($, on, '# T\r\nText.\r\n\r\n## U\r\n')).toEqual([heading('T', 'BUA'), 'Text.', heading('U', 'BA')])
})

test('C26: a heading in a chat message does not change', async ($, on) => {
  engine(on)
  on('process.run', () => ({ deny: 'unexpected process' }))
  const ui = await $.ui.mount(message('# T\n\nText.'))
  expect((await ui.find({ type: 'Text' }))?.text).toBe('# T\n\nText.')
  await ui.unmount()
})

// A second mod that draws two documents in one pane, each with its own id, as the plan tab of sidecar does.
const TWO_DOCUMENTS: Plugin = {
  name: 'two',
  register: on => {
    on('ui.render', { component: 'Pane', requestId: 'two' }, async ($, e) => {
      const { Box } = $.ui.resolve(e)
      const draw = (id: string) =>
        $.ui.render({ plugin: 'mermaid-render', component: 'document', props: { text: e.props.title, columns: e.props.bodyColumns, id } })
      return <Box flexDirection="column">{await draw('a')}{await draw('b')}</Box>
    })
  },
}

test('R9: the component draws a diagram in the same colors, and two documents with diagrams in one pane have their own keys', { plugins: [HOST, TWO_DOCUMENTS] }, async ($, on) => {
  script(on, ROLES_DRAWING)
  const one = await $.ui.mount(hostPane('terminal'))
  const chat = (await runsOf(one)).filter(([text]) => text === '━━' || text === 'ok')
  expect(chat).toEqual([['━━', { color: 'suggestion' }], ['ok', { color: 'claude' }]])
  await one.unmount()
  const keysOf = (tree: unknown) =>
    elementsOf(tree).filter(element => element.props?.rowGap === 1).map(box => (box.children as Drawn[]).map(part => part.props?.key))
  const two = await $.ui.mount({ ...hostPane('terminal'), plugin: 'two', requestId: 'two' } as never)
  expect(keysOf(await two.drawn())).toEqual([['a0', 'a1', 'a2'], ['b0', 'b1', 'b2']])
  await two.unmount()
})

test('the prop id puts its text before the key of each part, so two documents draw in one pane; with no id the keys are the indexes', { plugins: [HOST, TWO_DOCUMENTS] }, async ($, on) => {
  on('process.run', () => ({ deny: 'unexpected process' }))
  const text = '# One\n\nText.\n\n| A |\n| - |\n| a |\n\nMore text.'
  const keysOf = (tree: unknown) =>
    elementsOf(tree).filter(element => element.props?.rowGap === 1).map(box => (box.children as Drawn[]).map(part => part.props?.key))
  const two = await $.ui.mount({ ...hostPane('terminal', text, 60), plugin: 'two', requestId: 'two' } as never)
  expect(keysOf(await two.drawn())).toEqual([['a0', 'a1', 'a2', 'a3'], ['b0', 'b1', 'b2', 'b3']])
  await two.unmount()
  const one = await $.ui.mount(hostPane('terminal', text, 60))
  expect(keysOf(await one.drawn())).toEqual([['0', '1', '2', '3']])
  await one.unmount()
})

import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, SessionMessage } from 'claude-code'

// The engine beneath the mod: the stored transcript, the store of the mod, and the stock rows.
function engine(on: On, messages: SessionMessage[], stored: Record<string, unknown> = {}) {
  const seen = { messages, store: stored, toasts: [] as string[], invalidations: 0 }
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'quiet' } }))
  on('session.messages', () => ({ value: seen.messages }))
  on('store.get', (_, e) => ({ value: seen.store[e.key] }))
  on('store.set', (_, e) => {
    seen.store[e.key] = e.value
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.invalidate', ($, e, next) => {
    seen.invalidations += 1
    return next(e)
  })
  // The stock drawing of a row: its component and instance.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>stock {e.component} {e.requestId}</Text>
  })
  return seen
}

const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const
const QUIET = { command: 'quiet', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as const

const said = (role: 'user' | 'assistant', text: string): SessionMessage => ({ role, text, toolUses: [] })
const calls = (...uses: [id: string, tool: string, input?: Record<string, unknown>][]): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: uses.map(([tool_use_id, tool, input = {}]) => ({ tool_use_id, tool, input })),
})

const use = (id: string, tool: string, more: { isExpanded?: boolean; isErrored?: boolean; input?: unknown } = {}) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolUse', requestId: id,
  props: { tool_use_id: id, tool, input: more.input ?? {}, isRunning: false, isErrored: more.isErrored ?? false, isInterrupted: false, isExpanded: more.isExpanded ?? false },
} as const)
const result = (id: string, tool: string, more: { isExpanded?: boolean; isErrored?: boolean } = {}) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolResult', requestId: id,
  props: { tool_use_id: id, tool, output: { stdout: 'out', stderr: 'no such file' }, isErrored: more.isErrored ?? false, isExpanded: more.isExpanded ?? false },
} as const)
const group = (id: string, ids: [id: string, tool: string, input?: unknown][], more: { isCallsOnly?: boolean; isExpanded?: boolean } = {}) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolGroup', requestId: id,
  props: {
    calls: ids.map(([tool_use_id, tool, input = {}]) => ({ tool_use_id, tool, input, isRunning: false, isErrored: false, isInterrupted: false })),
    isActive: false, isExpanded: more.isExpanded ?? false, isCallsOnly: more.isCallsOnly ?? true,
  },
} as const)

// What a mounted row shows: its text, or "hidden" for a zero-height Box.
async function shown(ui: { drawn: () => Promise<unknown> }) {
  const tree = (await ui.drawn()) as { type: string; props?: Record<string, unknown>; children?: unknown }
  if (tree.type === 'Box' && tree.props?.display === 'none') return 'hidden'
  return JSON.stringify(tree.children ?? tree.props?.children)
}

async function quietOn($: Engine) {
  await $.session.start(START)
  await $.command.run(QUIET)
}

const R1 = [
  said('user', 'Fix the bug.'),
  calls(['r1', 'Read', { file_path: 'a.ts' }], ['r2', 'Read', { file_path: 'b.ts' }], ['r3', 'Read', { file_path: 'a.ts' }]),
  calls(['e1', 'Edit', { file_path: 'a.ts' }], ['b1', 'Bash', { command: 'ls' }], ['b2', 'Bash', { command: 'cat x' }]),
  said('assistant', 'Fixed.'),
]

test('R1, R4: the first row of a run draws the count line; each other row and each result take no space', async ($, on) => {
  engine(on, R1)
  await quietOn($)
  const first = await $.ui.mount(use('r1', 'Read'))
  expect(await first.find({ type: 'Text' })).toMatchObject({ text: 'Read 2 files, edited 1 file, ran 2 commands' })
  for (const [id, tool] of [['r2', 'Read'], ['e1', 'Edit'], ['b2', 'Bash']] as const) {
    expect(await shown(await $.ui.mount(use(id, tool)))).toBe('hidden')
    expect(await shown(await $.ui.mount(result(id, tool)))).toBe('hidden')
  }
  expect(await shown(await $.ui.mount(result('r1', 'Read')))).toBe('hidden')
})

test('R2: a text of the agent ends a run, and a question draws as stock and ends a run', async ($, on) => {
  engine(on, [
    said('user', 'Go.'),
    calls(['b1', 'Bash']),
    said('assistant', 'I check the tests.'),
    calls(['e1', 'Edit', { file_path: 'a.ts' }], ['q1', 'AskUserQuestion'], ['r1', 'Read', { file_path: 'a.ts' }]),
  ])
  await quietOn($)
  expect((await (await $.ui.mount(use('b1', 'Bash'))).find({ type: 'Text' }))?.text).toBe('Ran 1 command')
  expect((await (await $.ui.mount(use('e1', 'Edit'))).find({ type: 'Text' }))?.text).toBe('Edited 1 file')
  expect((await (await $.ui.mount(use('q1', 'AskUserQuestion'))).find({ type: 'Text' }))?.text).toBe('stock ToolUse q1')
  expect((await (await $.ui.mount(result('q1', 'AskUserQuestion'))).find({ type: 'Text' }))?.text).toBe('stock ToolResult q1')
  expect((await (await $.ui.mount(use('r1', 'Read'))).find({ type: 'Text' }))?.text).toBe('Read 1 file')
})

test('R2: a group that is not calls-only draws as stock and ends the run', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['r1', 'Read', { file_path: 'a' }], ['g1', 'Grep'], ['e1', 'Edit', { file_path: 'a' }])])
  await quietOn($)
  const edit = await $.ui.mount(use('e1', 'Edit'))
  expect(await shown(edit)).toBe('hidden')
  const folded = await $.ui.mount(group('grp', [['r1', 'Read', { file_path: 'a' }], ['g1', 'Grep']], { isCallsOnly: false }))
  expect((await folded.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  // The edit now starts a run of its own, and the mod redrew it.
  expect((await edit.find({ type: 'Text' }))?.text).toBe('Edited 1 file')
})

test('R3: a calls-only group that starts a run draws the count line of the run, and the next row draws nothing', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['r1', 'Read', { file_path: 'a' }], ['r2', 'Read', { file_path: 'b' }]), calls(['e1', 'Edit', { file_path: 'a' }])])
  await quietOn($)
  const folded = await $.ui.mount(group('grp', [['r1', 'Read', { file_path: 'a' }], ['r2', 'Read', { file_path: 'b' }]]))
  expect((await folded.find({ type: 'Text' }))?.text).toBe('Read 2 files, edited 1 file')
  expect(await shown(await $.ui.mount(use('e1', 'Edit')))).toBe('hidden')
  // A second calls-only group inside the run draws nothing.
  expect(await shown(await $.ui.mount(group('grp2', [['r2', 'Read', { file_path: 'b' }]])))).toBe('hidden')
})

test('R5: with isExpanded (ctrl+o) each row draws as stock', async ($, on) => {
  engine(on, R1)
  await quietOn($)
  expect((await (await $.ui.mount(use('r1', 'Read', { isExpanded: true }))).find({ type: 'Text' }))?.text).toBe('stock ToolUse r1')
  expect((await (await $.ui.mount(use('e1', 'Edit', { isExpanded: true }))).find({ type: 'Text' }))?.text).toBe('stock ToolUse e1')
  expect((await (await $.ui.mount(result('e1', 'Edit', { isExpanded: true }))).find({ type: 'Text' }))?.text).toBe('stock ToolResult e1')
  const expanded = await $.ui.mount(group('grp', [['r1', 'Read'], ['r2', 'Read']], { isExpanded: true }))
  expect((await expanded.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
})

test('R6: quiet is off until /quiet; a second /quiet draws the rows on the screen as stock again', async ($, on) => {
  const seen = engine(on, R1)
  await $.session.start(START)
  const first = await $.ui.mount(use('r1', 'Read'))
  const other = await $.ui.mount(use('e1', 'Edit'))
  expect((await first.find({ type: 'Text' }))?.text).toBe('stock ToolUse r1')
  await $.command.run(QUIET)
  expect((await first.find({ type: 'Text' }))?.text).toBe('Read 2 files, edited 1 file, ran 2 commands')
  expect(await shown(other)).toBe('hidden')
  await $.command.run(QUIET)
  expect((await first.find({ type: 'Text' }))?.text).toBe('stock ToolUse r1')
  expect((await other.find({ type: 'Text' }))?.text).toBe('stock ToolUse e1')
  expect(seen.toasts).toEqual(['Quiet on', 'Quiet off'])
})

test('R7, R12: /quiet answers no text and stores the choice; a new session starts with the stored choice', async ($, on) => {
  const seen = engine(on, R1)
  await $.session.start(START)
  expect(await $.command.run(QUIET)).toEqual({})
  expect(seen.store).toEqual({ quiet: true })
  await $.session.start(START)
  expect((await (await $.ui.mount(use('r1', 'Read'))).find({ type: 'Text' }))?.text).toBe('Read 2 files, edited 1 file, ran 2 commands')
})

test('R7: a stored choice of on draws quiet from the first row', async ($, on) => {
  engine(on, R1, { quiet: true })
  await $.session.start(START)
  expect(await shown(await $.ui.mount(use('e1', 'Edit')))).toBe('hidden')
})

test('R8: a failed call counts like any other, and its result does not draw', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['b1', 'Bash'], ['b2', 'Bash'])])
  await quietOn($)
  expect((await (await $.ui.mount(use('b1', 'Bash'))).find({ type: 'Text' }))?.text).toBe('Ran 2 commands')
  expect(await shown(await $.ui.mount(use('b2', 'Bash', { isErrored: true })))).toBe('hidden')
  expect(await shown(await $.ui.mount(result('b2', 'Bash', { isErrored: true })))).toBe('hidden')
})

// The model steps that the engine streams: each one text block and the calls. Hooks beneath the mod are
// registered before the first call on $, so the test sets the next step in the object that this returns.
function steps(on: On) {
  const next = { text: '', uses: [] as [id: string, name: string, input: unknown][] }
  on('turn.step', async function* (_, e) {
    const { text, uses } = next
    if (text !== '') yield { kind: 'text', index: 0, text, ref: 0 }
    for (const [index, [id, name]] of uses.entries()) yield { kind: 'tool', index: index + 1, id, name, ref: index + 1 }
    return { turnId: e.turnId, index: e.index, answer: text, toolUses: uses.map(([, name, input]) => ({ name, input })), stopReason: 'tool_use', usage: null }
  })
  return next
}

async function runStep($: Engine, index: number) {
  const stream = $.turn.step({ turnId: 't1', index, model: 'm', messageCount: 1 })
  for await (const _ of stream) { /* the chunks reach the screen */ }
  return stream.result
}

test('R9: while a run grows over two steps, its line changes from one command to two', async ($, on) => {
  const seen = engine(on, [said('user', 'Go.')])
  const step = steps(on)
  await quietOn($)
  step.uses = [['b1', 'Bash', { command: 'ls' }]]
  await runStep($, 0)
  const first = await $.ui.mount(use('b1', 'Bash'))
  expect((await first.find({ type: 'Text' }))?.text).toBe('Ran 1 command')
  // The transcript holds the first step now; the second step streams another call.
  seen.messages = [said('user', 'Go.'), calls(['b1', 'Bash', { command: 'ls' }])]
  step.uses = [['b2', 'Bash', { command: 'pwd' }]]
  await runStep($, 1)
  expect((await first.find({ type: 'Text' }))?.text).toBe('Ran 2 commands')
  expect(await shown(await $.ui.mount(use('b2', 'Bash')))).toBe('hidden')
})

test('R9: a step that streams a text before its call starts a new run', async ($, on) => {
  const seen = engine(on, [said('user', 'Go.'), calls(['b1', 'Bash'])])
  const step = steps(on)
  await quietOn($)
  const first = await $.ui.mount(use('b1', 'Bash'))
  Object.assign(step, { text: 'Now the edit.', uses: [['e1', 'Edit', { file_path: 'a.ts' }]] })
  await runStep($, 1)
  expect((await first.find({ type: 'Text' }))?.text).toBe('Ran 1 command')
  expect((await (await $.ui.mount(use('e1', 'Edit'))).find({ type: 'Text' }))?.text).toBe('Edited 1 file')
  expect(seen.invalidations).toBeGreaterThan(0)
})

test('A row that the transcript does not hold yet joins the end of the session', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['b1', 'Bash'])])
  await quietOn($)
  const first = await $.ui.mount(use('b1', 'Bash'))
  expect(await shown(await $.ui.mount(use('w1', 'Write', { input: { file_path: 'n.md' } })))).toBe('hidden')
  expect((await first.find({ type: 'Text' }))?.text).toBe('Edited 1 file, ran 1 command')
})

test('R2, R6: /resume binds another conversation, and its runs come from its own rows', async ($, on) => {
  const seen = engine(on, R1)
  // The kit cannot answer { id }: the stand-in refuses the load, and the hooks of the mod run after it all the same.
  on('session.load', () => ({ skip: 'the test binds no conversation' }))
  await quietOn($)
  const old = await $.ui.mount(use('r1', 'Read'))
  expect((await old.find({ type: 'Text' }))?.text).toBe('Read 2 files, edited 1 file, ran 2 commands')
  // The resume replaces the rows on the screen.
  await old.unmount()
  seen.messages = [
    said('user', 'Run them.'),
    calls(['b1', 'Bash'], ['b2', 'Bash']),
    said('assistant', 'Done.'),
    said('user', 'Again.'),
    calls(['b3', 'Bash']),
    said('assistant', 'Now the last one.'),
    calls(['b4', 'Bash']),
  ]
  await $.session.load({ id: 'other' })
  const lines = []
  for (const id of ['b1', 'b3', 'b4']) lines.push((await (await $.ui.mount(use(id, 'Bash'))).find({ type: 'Text' }))?.text)
  expect(lines).toEqual(['Ran 2 commands', 'Ran 1 command', 'Ran 1 command'])
  expect(await shown(await $.ui.mount(use('b2', 'Bash')))).toBe('hidden')
})

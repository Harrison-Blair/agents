import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, SessionMessage } from 'claude-code'

import { SPINNER } from '../hooks/rules'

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
// The calls of a stored assistant message, each with the outcome that the transcript holds once the call ended.
const calls = (...uses: [id: string, tool: string, input?: Record<string, unknown>][]): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: uses.map(([tool_use_id, tool, input = {}]) => ({ tool_use_id, tool, input, text: 'out' })),
})
// The calls of an assistant message whose outcome the transcript does not hold yet.
const inFlight = (...uses: [id: string, tool: string, input?: Record<string, unknown>][]): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: uses.map(([tool_use_id, tool, input = {}]) => ({ tool_use_id, tool, input })),
})

// A tool row. An ended call has its output; `running` draws the row of an open call (no output yet).
const use = (id: string, tool: string, more: { isExpanded?: boolean; isErrored?: boolean; isInterrupted?: boolean; input?: unknown; running?: boolean } = {}) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolUse', requestId: id,
  props: {
    tool_use_id: id, tool, input: more.input ?? {}, isRunning: more.running ?? false, isErrored: more.isErrored ?? false,
    isInterrupted: more.isInterrupted ?? false, isExpanded: more.isExpanded ?? false, output: more.running ? undefined : 'out',
  },
} as const)
const result = (id: string, tool: string, more: { isExpanded?: boolean; isErrored?: boolean } = {}) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolResult', requestId: id,
  props: { tool_use_id: id, tool, output: { stdout: 'out', stderr: 'no such file' }, isErrored: more.isErrored ?? false, isExpanded: more.isExpanded ?? false },
} as const)
// A group; the calls in `running` are open (no output yet).
const group = (id: string, ids: [id: string, tool: string, input?: unknown][], more: { isCallsOnly?: boolean; isExpanded?: boolean; running?: string[] } = {}) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolGroup', requestId: id,
  props: {
    calls: ids.map(([tool_use_id, tool, input = {}]) => {
      const running = more.running?.includes(tool_use_id) ?? false
      return { tool_use_id, tool, input, isRunning: running, isErrored: false, isInterrupted: false, output: running ? undefined : 'out' }
    }),
    isActive: false, isExpanded: more.isExpanded ?? false, isCallsOnly: more.isCallsOnly ?? true,
  },
} as const)

// What a mounted row shows: its text, or "hidden" for a zero-height Box.
async function shown(ui: { drawn: () => Promise<unknown> }) {
  const tree = (await ui.drawn()) as { type: string; props?: Record<string, unknown>; children?: unknown }
  if (tree.type === 'Box' && tree.props?.display === 'none') return 'hidden'
  return JSON.stringify(tree.children ?? tree.props?.children)
}

// The text of each line that a mounted row shows.
async function linesOf(ui: { findAll: (query: { type: 'Text' }) => Promise<{ text?: string }[]> }) {
  return (await ui.findAll({ type: 'Text' })).map(found => found.text)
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
  // Q8: the streamed call is open until its row reports its end.
  expect(await linesOf(first)).toEqual(['Ran 1 command', 'Running 1 command…'])
  expect(await shown(await $.ui.mount(use('b2', 'Bash')))).toBe('hidden')
  expect(await linesOf(first)).toEqual(['Ran 2 commands'])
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

// ---- Q8: the running line of the open calls ----

const SLEEP = [said('user', 'Go.'), calls(['r1', 'Read', { file_path: 'a.ts' }], ['r2', 'Read', { file_path: 'b.ts' }]), inFlight(['b1', 'Bash', { command: 'sleep 15' }])]

test('Q8 R1, R2: the first row draws the count line and the running line directly under it; the other rows take no space', async ($, on) => {
  engine(on, SLEEP)
  await quietOn($)
  const first = await $.ui.mount(use('r1', 'Read'))
  expect(await linesOf(first)).toEqual(['Read 2 files', 'Running 1 command…'])
  const tree = (await first.drawn()) as { type: string; props: Record<string, unknown> }
  expect(tree).toMatchObject({ type: 'Box', props: { marginTop: 1, flexDirection: 'column' } })
  expect(await shown(await $.ui.mount(use('r2', 'Read')))).toBe('hidden')
  expect(await shown(await $.ui.mount(use('b1', 'Bash', { running: true })))).toBe('hidden')
})

for (const [how, ended] of [
  ['its output', { isRunning: false, output: { stdout: '', stderr: '' } }],
  ['an error', { isRunning: false, isErrored: true, output: 'Exit code 1' }],
  ['an interrupt', { isRunning: false, isInterrupted: true }],
] as const) {
  test(`Q8 R3, R4: a hidden running row that reports ${how} redraws the first row: the call joins the count line`, async ($, on) => {
    const seen = engine(on, SLEEP)
    await quietOn($)
    const first = await $.ui.mount(use('r1', 'Read'))
    const sleep = use('b1', 'Bash', { running: true, input: { command: 'sleep 15' } })
    const row = await $.ui.mount(sleep)
    expect(await linesOf(first)).toEqual(['Read 2 files', 'Running 1 command…'])
    const before = seen.invalidations
    await row.redraw({ ...sleep.props, ...ended })
    expect(seen.invalidations).toBeGreaterThan(before)
    expect(await linesOf(first)).toEqual(['Read 2 files, ran 1 command'])
    expect(await shown(row)).toBe('hidden')
  })
}

test('Q8 R1a: a call whose input streams (a tool chunk, no row yet) is open', async ($, on) => {
  const seen = engine(on, [said('user', 'Go.'), calls(['r1', 'Read', { file_path: 'a.ts' }])])
  const step = steps(on)
  await quietOn($)
  const first = await $.ui.mount(use('r1', 'Read'))
  expect(await linesOf(first)).toEqual(['Read 1 file'])
  const before = seen.invalidations
  step.uses = [['w1', 'Write', { file_path: 'n.md' }]]
  await runStep($, 1)
  expect(seen.invalidations).toBeGreaterThan(before)
  expect(await linesOf(first)).toEqual(['Read 1 file', 'Editing 1 file…'])
})

test('Q8 R3, R4: a calls-only group draws the running line of its open call, and redraws when the call ends', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['r1', 'Read', { file_path: 'a' }]), inFlight(['g1', 'Grep', { pattern: 'x' }])])
  await quietOn($)
  const running = group('grp', [['r1', 'Read', { file_path: 'a' }], ['g1', 'Grep', { pattern: 'x' }]], { running: ['g1'] })
  const folded = await $.ui.mount(running)
  expect(await linesOf(folded)).toEqual(['Read 1 file', 'Running 1 search…'])
  await folded.redraw(group('grp', [['r1', 'Read', { file_path: 'a' }], ['g1', 'Grep', { pattern: 'x' }]]).props)
  expect(await linesOf(folded)).toEqual(['Read 1 file, searched 1 time'])
})

test('Q8 R3a: a calls-only group with an open Bash that turns into a stock group leaves the run, and the first row redraws', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['e1', 'Edit', { file_path: 'a' }]), inFlight(['r1', 'Read', { file_path: 'b' }], ['b1', 'Bash', { command: 'false' }])])
  await quietOn($)
  const edit = await $.ui.mount(use('e1', 'Edit'))
  const calling = group('grp', [['r1', 'Read', { file_path: 'b' }], ['b1', 'Bash', { command: 'false' }]], { running: ['b1'] })
  const folded = await $.ui.mount(calling)
  expect(await linesOf(edit)).toEqual(['Read 1 file, edited 1 file', 'Running 1 command…'])
  expect(await shown(folded)).toBe('hidden')
  // The command fails: the group holds an errored call, so it is not calls-only and draws as stock.
  const failed = { ...calling.props, isCallsOnly: false, calls: calling.props.calls.map(call => ({ ...call, isRunning: false, isErrored: call.tool_use_id === 'b1', output: 'out' })) }
  await folded.redraw(failed)
  expect((await folded.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  expect(await linesOf(edit)).toEqual(['Edited 1 file'])
})

test('Q8 R7: a resumed session has no running line: the stored transcript holds the end of each call', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['b1', 'Bash'], ['b2', 'Bash'], ['a1', 'Agent'])])
  await quietOn($)
  // Only the first row has drawn: the ends of b2 and a1 come from the stored transcript.
  expect(await linesOf(await $.ui.mount(use('b1', 'Bash')))).toEqual(['Ran 2 commands, ran 1 agent'])
})

test('Q8 R7: ctrl+o draws a running row as stock', async ($, on) => {
  engine(on, SLEEP)
  await quietOn($)
  expect((await (await $.ui.mount(use('b1', 'Bash', { running: true, isExpanded: true }))).find({ type: 'Text' }))?.text).toBe('stock ToolUse b1')
})

test('Q8 R9: a live group whose script (REPL) runs draws as stock, then folds into the count line when its nested calls arrive', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['r0', 'Read', { file_path: 'c.ts' }]), said('assistant', 'Now the script.'), inFlight(['x1', 'REPL', { code: '...' }])])
  await quietOn($)
  const earlier = await $.ui.mount(use('r0', 'Read'))
  const live = { ...group('grp', [['x1', 'REPL', { code: '...' }]]), props: { ...group('grp', [['x1', 'REPL', { code: '...' }]]).props, isActive: true } }
  const folded = await $.ui.mount(live)
  expect((await folded.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  // The stock group does not hide the count line of an earlier run.
  expect(await linesOf(earlier)).toEqual(['Read 1 file'])
  // The script ends: Claude Code adds its nested calls to the group, each with its output.
  const ended = group('grp', [['x1', 'REPL', { code: '...' }], ['r1', 'Read', { file_path: 'a' }], ['r2', 'Read', { file_path: 'b' }], ['b1', 'Bash', { command: 'sleep 15' }]])
  await folded.redraw({ ...ended.props, isActive: true })
  expect(await linesOf(folded)).toEqual(['Read 2 files, ran 1 command'])
  expect(await linesOf(earlier)).toEqual(['Read 1 file'])
})

test('Q8 R9: a script group joins the run of the calls before it once the script ends', async ($, on) => {
  engine(on, [said('user', 'Go.'), calls(['r0', 'Read', { file_path: 'c.ts' }]), inFlight(['x1', 'REPL', { code: '...' }])])
  await quietOn($)
  const first = await $.ui.mount(use('r0', 'Read'))
  const live = group('grp', [['x1', 'REPL', { code: '...' }]])
  const row = await $.ui.mount({ ...live, props: { ...live.props, isActive: true } })
  expect((await row.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  expect(await linesOf(first)).toEqual(['Read 1 file'])
  // A group that is no longer live folds, also with the script as its last call.
  await row.redraw({ ...live.props, isActive: false })
  expect(await shown(row)).toBe('hidden')
  await row.redraw(group('grp', [['x1', 'REPL', { code: '...' }], ['b1', 'Bash', { command: 'ls' }]]).props)
  expect(await linesOf(first)).toEqual(['Read 1 file, ran 1 command'])
  expect(await shown(row)).toBe('hidden')
})

test('Q8 R9: a live group whose last call is Poll (it waits for a dispatched script) draws as stock, then folds when the nested calls arrive', async ($, on) => {
  engine(on, [said('user', 'Go.'), inFlight(['x1', 'REPL'], ['r1', 'Read', { file_path: 'README.md' }], ['x2', 'REPL'], ['p1', 'Poll'])])
  await quietOn($)
  const calls = [['x1', 'REPL', { code: '...' }], ['r1', 'Read', { file_path: 'README.md' }], ['x2', 'REPL', { code: '...' }], ['p1', 'Poll', {}]] as [string, string, unknown][]
  const waiting = group('grp', calls, { running: ['p1'] })
  // Poll joins the group before it runs: isRunning false, no output.
  const idle = { ...waiting.props, isActive: true, calls: waiting.props.calls.map(call => (call.tool_use_id === 'p1' ? { ...call, isRunning: false } : call)) }
  const row = await $.ui.mount({ ...waiting, props: idle })
  expect((await row.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  await row.redraw({ ...waiting.props, isActive: true })
  expect((await row.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  // The sleep ends: Poll has its output and the nested Bash of the second script joins the group.
  const ended = group('grp', [...calls, ['b1', 'Bash', { command: 'sleep 10' }]])
  await row.redraw({ ...ended.props, isActive: true })
  expect(await linesOf(row)).toEqual(['Read 1 file, ran 1 command'])
  await row.redraw({ ...ended.props, isActive: false })
  expect(await linesOf(row)).toEqual(['Read 1 file, ran 1 command'])
})

test('Q8 R10: the count line draws dim and the running line in the spinner color (claude)', async ($, on) => {
  engine(on, SLEEP)
  await quietOn($)
  const first = await $.ui.mount(use('r1', 'Read'))
  const [count, running] = (await first.findAll({ type: 'Text' })).map(found => ({ text: found.text, dimColor: found.props.dimColor, color: found.props.color }))
  expect(count).toEqual({ text: 'Read 2 files', dimColor: true, color: undefined })
  expect(running).toEqual({ text: 'Running 1 command…', dimColor: undefined, color: 'claude' })
})

test('Q8 R10: a run with only open calls draws its running line alone, in the spinner color', async ($, on) => {
  engine(on, [said('user', 'Go.'), inFlight(['b1', 'Bash', { command: 'sleep 10' }], ['b2', 'Bash', { command: 'sleep 10' }])])
  await quietOn($)
  const first = await $.ui.mount(use('b1', 'Bash', { running: true }))
  expect((await first.findAll({ type: 'Text' })).map(found => [found.text, found.props.color, found.props.dimColor])).toEqual([['Running 2 commands…', 'claude', undefined]])
})

// ---- Q12: the icon and the run-in-background hint of the running line ----

type Node = { type: string; props?: Record<string, unknown>; children?: unknown }
// The types of the children of the row Box of the running line, in order: one line, side by side.
async function runningRowOf(ui: { drawn: () => Promise<unknown> }) {
  const rows: string[][] = []
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (typeof node !== 'object' || node === null) return
    const { type, props, children } = node as Node
    const kids = ([] as unknown[]).concat(children ?? props?.children ?? []).filter(kid => typeof kid === 'object' && kid !== null)
    if (type === 'Box' && props?.flexDirection === 'row') rows.push(kids.map(kid => (kid as Node).type))
    kids.forEach(walk)
  }
  walk(await ui.drawn())
  return rows
}

test('Q12 R2: on the terminal the running line starts with the animated icon of Claude Code', async ($, on) => {
  engine(on, SLEEP)
  await quietOn($)
  const first = await $.ui.mount(use('r1', 'Read'))
  const icons = await first.findAll({ type: 'Client' })
  expect(icons.map(icon => icon.props)).toEqual([expect.objectContaining({ module: 'hooks/spinner.ts', props: SPINNER.claude })])
  expect(await linesOf(first)).toEqual(['Read 2 files', 'Running 1 command…'])
  expect(await runningRowOf(first)).toEqual([['Client', 'Text']])
})

test('Q12 R2: on another surface the running line is its text alone', async ($, on) => {
  engine(on, SLEEP)
  await quietOn($)
  const first = await $.ui.mount({ ...use('r1', 'Read'), surface: 'vscode' })
  expect(await first.findAll({ type: 'Client' })).toEqual([])
  expect(await linesOf(first)).toEqual(['Read 2 files', 'Running 1 command…'])
})

const HINT = '(ctrl+b to run in background)'
// The run-in-background pill of Claude Code under a running call.
const pill = (id: string) => ({
  plugin: 'quiet', surface: 'terminal', component: 'ToolProgress', requestId: `pill-${id}`,
  props: { tool_use_id: id, kind: 'background_hint', hint: HINT },
} as const)
const SILENT = [said('user', 'Go.'), calls(['r1', 'Read', { file_path: 'a.ts' }]), inFlight(['b1', 'Bash', { command: 'sleep 10' }])]
const sleeping = (more: { isExpanded?: boolean; isCallsOnly?: boolean } = {}) =>
  group('grp', [['r1', 'Read', { file_path: 'a.ts' }], ['b1', 'Bash', { command: 'sleep 10' }]], { running: ['b1'], ...more })

test('Q12 R3: a pill that comes after the row moves its hint to the end of the running line; the hint goes when the call ends', async ($, on) => {
  const seen = engine(on, SILENT)
  await quietOn($)
  const row = await $.ui.mount(sleeping())
  expect(await linesOf(row)).toEqual(['Read 1 file', 'Running 1 command…'])
  const before = seen.invalidations
  const hint = await $.ui.mount(pill('b1'))
  // The row gets no new props (a silent command): the mod redraws it.
  expect(seen.invalidations).toBeGreaterThan(before)
  expect(await linesOf(row)).toEqual(['Read 1 file', 'Running 1 command…', ` ${HINT}`])
  expect((await row.findAll({ type: 'Text' })).map(found => [found.props.color, found.props.dimColor])).toEqual([[undefined, true], ['claude', undefined], [undefined, true]])
  expect(await runningRowOf(row)).toEqual([['Client', 'Text', 'Text']])
  expect(await shown(hint)).toBe('hidden')
  await row.redraw(group('grp', [['r1', 'Read', { file_path: 'a.ts' }], ['b1', 'Bash', { command: 'sleep 10' }]]).props)
  expect(await linesOf(row)).toEqual(['Read 1 file, ran 1 command'])
})

test('Q12 R3: the hint of the terminal shows only on the terminal; a row of another surface leaves it there', async ($, on) => {
  const seen = engine(on, SILENT)
  await quietOn($)
  const row = await $.ui.mount(sleeping())
  const hint = await $.ui.mount(pill('b1'))
  const remote = await $.ui.mount({ ...sleeping(), surface: 'vscode', requestId: 'grp-remote' })
  expect(await linesOf(remote)).toEqual(['Read 1 file', 'Running 1 command…'])
  const before = seen.invalidations
  await remote.redraw(sleeping({ isExpanded: true }).props)
  expect(seen.invalidations).toBe(before)
  expect(await linesOf(row)).toEqual(['Read 1 file', 'Running 1 command…', ` ${HINT}`])
  expect(await shown(hint)).toBe('hidden')
})

test('Q12 R4: ctrl+o brings the pill back; folded again, the hint returns to the line', async ($, on) => {
  engine(on, SILENT)
  await quietOn($)
  const row = await $.ui.mount(sleeping())
  const hint = await $.ui.mount(pill('b1'))
  expect(await shown(hint)).toBe('hidden')
  await row.redraw(sleeping({ isExpanded: true }).props)
  expect((await hint.find({ type: 'Text' }))?.text).toBe('stock ToolProgress pill-b1')
  await row.redraw(sleeping().props)
  expect(await shown(hint)).toBe('hidden')
  expect(await linesOf(row)).toEqual(['Read 1 file', 'Running 1 command…', ` ${HINT}`])
})

test('Q12 R4: with quiet off, and after /quiet turns it off, the pill draws as stock', async ($, on) => {
  engine(on, SILENT)
  await $.session.start(START)
  const row = await $.ui.mount(sleeping())
  const hint = await $.ui.mount(pill('b1'))
  expect((await row.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  expect((await hint.find({ type: 'Text' }))?.text).toBe('stock ToolProgress pill-b1')
  await $.command.run(QUIET)
  expect(await shown(hint)).toBe('hidden')
  await $.command.run(QUIET)
  expect((await hint.find({ type: 'Text' }))?.text).toBe('stock ToolProgress pill-b1')
})

test('Q12 R4: the pill of a call in a stock group draws as stock', async ($, on) => {
  engine(on, SILENT)
  await quietOn($)
  const row = await $.ui.mount(sleeping({ isCallsOnly: false }))
  const hint = await $.ui.mount(pill('b1'))
  expect((await row.find({ type: 'Text' }))?.text).toBe('stock ToolGroup grp')
  expect((await hint.find({ type: 'Text' }))?.text).toBe('stock ToolProgress pill-b1')
})

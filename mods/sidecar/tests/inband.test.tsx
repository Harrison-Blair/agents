import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { BAND, DIR, FOLDER, NOTES, PLAN, START, TRANSCRIPT, command, labelsOf, normal, pane, press, resumable, show, standIn } from './helpers'
import { planParts } from '../hooks/list'
import { band as bandMoves, readDocs, readShown, target } from '../hooks/state'
import { close, openPane, openTab, restore, select } from '../hooks/actions'
import { bandDocuments, endBandTarget } from '../hooks/inband'
import { piecesOf } from '../hooks/pane'
import { bandNote } from '../hooks/replies'
import { keepTarget, runAction } from '../hooks/tool'
import { bandState, drawBand, startBand } from '../hooks/band'
import { register } from '../hooks/register'
import type { Entry } from './helpers'

// Q2: the documents in the band above the prompt while the pane has no seat. The session has a scratchpad, so the band
// part reads its band folder. `isPlaced` is whether Claude Code places an open of the pane. The test kit of Claude Code
// 2.1.353 has no implementation of a plugin's `$.ui.scroll`: the moves of the band to its top and to a heading are
// checked in a real session. These tests check the keyed parts that a move goes to.

const TABS = 'mcp__sidecar__tabs'
const LIST = `${BAND}/tasks.md`
const TASKS = '# Tasks\n- [ ] Draw the band :: builder (opus)\n'

function engine(on: On, files: Record<string, Entry>, isPlaced = false) {
  const seen = standIn(on, files, { scratchpad: DIR, isPlaced })
  on('fs.read', (_, e) => {
    const path = normal(e.path)
    seen.reads.push(path)
    const entry = seen.files[path]
    const text = typeof entry === 'string' ? entry : entry?.text
    if (text === undefined) return { deny: `ENOENT: no such file or directory, open '${e.path}'` }
    return { value: text }
  })
  const clock = mock.clock(on)
  return { seen, clock }
}

// The band of a fullscreen terminal of `columns + 5` columns, as Claude Code asks for it.
function band(maxRows: number, bodyColumns: number, props: Record<string, unknown> = {}, isFullscreen = true) {
  return {
    plugin: 'sidecar', surface: 'terminal', component: 'AbovePrompt', requestId: 'above-prompt',
    viewport: { columns: bodyColumns + 5, rows: 40, isFullscreen },
    props: {
      hasSurvey: false, isCollapsed: false, isWorking: false, maxRows, bodyColumns,
      scroll: { offset: 0, bodyRows: Math.max(0, maxRows - 1) }, view: {}, ...props,
    },
  } as const
}

function inline(isFullscreen: boolean) {
  return { ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 40, isFullscreen } } as const
}

function tabsCall($: Engine, input: Record<string, unknown>) {
  return $.tool.run({ tool: TABS, tool_use_id: 'call', ...input } as never) as Promise<{ result?: string; deny?: string }>
}
function showAt($: Engine, path: string, title: string, place: Record<string, unknown>) {
  return $.tool.run({ tool: 'mcp__sidecar__show', tool_use_id: 'call', path, title, ...place } as never) as Promise<{ result?: string; deny?: string }>
}

type Band = { findAll: (query: { type: string }) => Promise<{ text: string; props: Record<string, unknown> }[]>; drawn: () => Promise<unknown>; keepsBeneath: () => Promise<boolean> }

// The names of the top line, the name in view (bold), and the texts of the document.
async function namesOf(ui: Band) {
  const other = ['completed', 'close', '+more']
  return (await ui.findAll({ type: 'Button' })).filter(one => !other.includes(String(one.props.key))).map(one => one.text)
}
async function inViewOf(ui: Band) {
  const names = await namesOf(ui)
  return (await ui.findAll({ type: 'Text' })).filter(one => one.props.bold === true && names.includes(one.text)).map(one => one.text)
}
async function textsOf(ui: Band) {
  return (await ui.findAll({ type: 'Markdown' })).map(one => String(one.props.text).trim())
}
// The keys of the parts of the document in the band.
function partKeys(node: unknown): string[] {
  const one = node as { props?: { key?: unknown }; children?: unknown[] }
  const own = typeof one?.props?.key === 'string' && one.props.key.startsWith('part ') ? [one.props.key] : []
  return [...own, ...(one?.children ?? []).flatMap(partKeys)]
}

test('R1: at 88 columns a show with no seat for the pane puts the document and its tab in the band at once, and the reply says so', async ($, on) => {
  engine(on, { [PLAN]: '# Plan: Q2\n\nThe plan text.' })
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 83))
  expect(await ui.keepsBeneath()).toBe(true)
  const ran = await show($, PLAN, 'Plan: Q2')
  expect(ran.result).toBe('The band above the prompt shows "Plan: Q2". The plan has no task list. The skill `sidecar:tasks` gives the form of a task list.')
  expect(await namesOf(ui)).toEqual(['Plan: Q2'])
  expect(await inViewOf(ui)).toEqual(['Plan: Q2'])
  expect(await textsOf(ui)).toEqual(['# Plan: Q2\n\nThe plan text.'])
  await ui.unmount()
})

test('R1, R6: with the pane in the dock the band shows only the task lists, as before', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  expect((await show($, PLAN, 'Plan')).result).toBe('The display area shows "Plan".')
  const docked = await $.ui.mount(pane(60))
  await docked.drawn()
  const ui = await $.ui.mount(band(15, 83))
  expect(await namesOf(ui)).toEqual(['Tasks 0/1'])
  expect(await textsOf(ui)).toEqual([])
  await docked.unmount()
  await ui.unmount()
})

test('R2: the top line has the titles of the documents, then the task lists; a press puts a tab in view, in bold', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [LIST]: TASKS })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(band(15, 83))
  expect(await namesOf(ui)).toEqual(['Notes', 'Plan', 'Tasks 0/1'])
  expect([await inViewOf(ui), await textsOf(ui)]).toEqual([['Plan'], ['The plan.']])
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  expect(await inViewOf(ui)).toEqual(['Tasks 0/1'])
  expect(await textsOf(ui)).toEqual([])
  expect((await ui.findAll({ type: 'Text' })).some(one => one.text === 'Draw the band')).toBe(true)
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: `document ${NOTES}` })
  expect([await inViewOf(ui), await textsOf(ui)]).toEqual([['Notes'], ['The notes.']])
  await ui.unmount()
})

test('R2: a show by Claude puts its document in view; a new or changed task list adds or updates its tab and does not take the view', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS })
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 83))
  expect(await inViewOf(ui)).toEqual(['Tasks 0/1'])
  await show($, PLAN, 'Plan')
  expect(await inViewOf(ui)).toEqual(['Plan'])
  seen.files[`${BAND}/more.md`] = '# More\n- [ ] a\n'
  seen.files[LIST] = '# Tasks\n- [x] Draw the band :: builder (opus)\n- [ ] Review\n'
  await clock.advance(1000)
  expect(await namesOf(ui)).toEqual(['Plan', 'More 0/1', 'Tasks 1/2'])
  expect([await inViewOf(ui), await textsOf(ui)]).toEqual([['Plan'], ['The plan.']])
  await ui.unmount()
})

test('R2: with no task list the top line has no "Show completed"; with a list it has it; "+n" shows the next hidden tab', async ($, on) => {
  const files: Record<string, Entry> = {}
  for (const at of [0, 1, 2]) files[`${FOLDER}/d${at}.md`] = `Document ${at}.`
  const { seen, clock } = engine(on, files)
  await $.session.start(START)
  for (const at of [0, 1, 2]) await show($, `${FOLDER}/d${at}.md`, `Document number ${at}`)
  const ui = await $.ui.mount(band(15, 40))
  expect((await ui.findAll({ type: 'Button' })).some(one => one.props.key === 'completed')).toBe(false)
  // 40 columns: one title and "+2" fit.
  expect(await namesOf(ui)).toEqual(['Document number 2'])
  expect((await ui.findAll({ type: 'Button' })).find(one => one.props.key === '+more')?.text).toBe('+2')
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: '+more' })
  expect(await inViewOf(ui)).toEqual(['Document number 0'])
  expect(await textsOf(ui)).toEqual(['Document 0.'])
  seen.files[LIST] = TASKS
  await clock.advance(1000)
  expect((await ui.findAll({ type: 'Button' })).some(one => one.props.key === 'completed')).toBe(true)
  await ui.unmount()
})

test('R3: each heading section of the document in the band has a key for the move to a heading; a show with a heading names it', async ($, on) => {
  engine(on, { [NOTES]: '# Guide\n\nIntro.\n\n## Checks\n\nRun them.\n\n## Notes\n\nEnd.' })
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 83))
  expect((await showAt($, NOTES, 'Guide', { heading: 'Checks' })).result).toBe('The band above the prompt shows "Guide" at the heading "Checks".')
  expect(partKeys(await ui.drawn())).toEqual([`part ${NOTES} 0`, `part ${NOTES} 4`, `part ${NOTES} 8`])
  await ui.unmount()
})

test('R3: a scroll of the band by the person goes to Claude Code, which moves the band', async ($, on) => {
  engine(on, { [NOTES]: 'Text.' })
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(band(15, 83))
  const answer = await $.ui.scroll({ component: 'AbovePrompt', requestId: 'above-prompt', offset: 3, by: 3, bodyRows: 14, contentRows: 40, origin: { kind: 'person' }, pointer: { row: 4, column: 10 } })
  expect([answer, moved]).toEqual([{}, [3]])
  await ui.unmount()
})

test('R5: the close mark of the document in view closes its tab, also after a scroll; the file stays; the tool closes too', async ($, on) => {
  const { seen } = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [LIST]: TASKS })
  on('ui.scroll', () => ({}))
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(band(15, 83))
  await $.ui.scroll({ component: 'AbovePrompt', requestId: 'above-prompt', offset: 5, by: 5, bodyRows: 14, contentRows: 40, origin: { kind: 'person' }, pointer: { row: 4, column: 10 } })
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: 'close' })
  expect([await namesOf(ui), await inViewOf(ui), await textsOf(ui)]).toEqual([['Notes', 'Tasks 0/1'], ['Notes'], ['The notes.']])
  expect((await tabsCall($, { action: 'close', path: NOTES })).result).toBe(`The tab ${NOTES} is closed. The file stays on disk.`)
  expect([await namesOf(ui), await inViewOf(ui)]).toEqual([['Tasks 0/1'], ['Tasks 0/1']])
  expect([seen.files[PLAN], seen.files[NOTES], seen.changes.filter(one => one.startsWith('remove'))]).toEqual(['The plan.', 'The notes.', []])
  await ui.unmount()
})

test('R4: after /sidecar and Escape the band shows the document, and a change by another program shows in the band', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'First text.' }, true)
  await $.session.start(START)
  await $.command.run(command(80))
  await show($, PLAN, 'Plan')
  // Escape in the full window closes the pane, and the mod keeps that the pane is closed (`open` false). The kit has no
  // close by the person: the action close_pane leaves the same state.
  await tabsCall($, { action: 'close_pane' })
  const ui = await $.ui.mount(band(15, 75))
  expect(await textsOf(ui)).toEqual(['First text.'])
  seen.files[PLAN] = 'Second text.'
  await clock.advance(1000)
  expect(await textsOf(ui)).toEqual(['Second text.'])
  await ui.unmount()
})

test('R6: 88, then 120, then 88 columns with a pane that the person never opened: the documents stay in the band', async ($, on) => {
  // Claude Code places an unasked pane of an id that the person never opened from 144 columns: at 120 it waits.
  const { seen } = engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  for (const columns of [83, 115, 83]) {
    if (columns === 83) expect((await show($, PLAN, 'Plan')).result).toBe('The band above the prompt shows "Plan".')
    const ui = await $.ui.mount(band(15, columns))
    expect([seen.pane, await textsOf(ui)]).toEqual([{ isPlaced: false, isShown: false }, ['The plan.']])
    await ui.unmount()
  }
})

test('R6: 88, then 120, then 88 columns with a pane that the person opened: the dock at 120, the band again at 88', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  const narrow = await $.ui.mount(band(15, 83))
  expect(await textsOf(narrow)).toEqual(['The plan.'])
  await narrow.unmount()
  // 120 columns: Claude Code places the pane of an id that the person opened from 110 columns, in the dock.
  seen.pane = { isPlaced: true, isShown: true }
  const docked = await $.ui.mount(pane(50))
  expect((await docked.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  const wide = await $.ui.mount(band(15, 65))
  expect(await textsOf(wide)).toEqual([])
  await wide.unmount()
  await docked.unmount()
  // 88 columns: Claude Code moves the pane above the prompt. The pane draws nothing, and the mod closes it and opens it
  // again with no ask, so that Claude Code keeps it off the screen until the dock has room.
  const above = await $.ui.mount(inline(true))
  expect(await above.find({ type: 'Text' })).toBeUndefined()
  const opens = seen.opens.length
  // The surface draws no pane that Claude Code keeps off the screen.
  await above.unmount()
  await clock.settle()
  expect(seen.opens.slice(opens)).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  expect(seen.pane).toEqual({ isPlaced: false, isShown: false })
  const again = await $.ui.mount(band(15, 83))
  expect(await textsOf(again)).toEqual(['The plan.'])
  await again.unmount()
})

test('R7: the reply says that /band hid the band; a show by Claude shows the band again', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(band(15, 83))
  expect((await $.command.run({ command: 'band', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 88 } })).text).toBe('the band is hidden. A new list, a new document, or /band shows it again.')
  expect(await ui.keepsBeneath()).toBe(true)
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The person hid the band above the prompt with /band. The command /band or a new call of `show` shows it again. The open tabs, in the order of the band:')
  expect((await show($, PLAN, 'Plan')).result).toBe('The band above the prompt shows "Plan".')
  expect(await textsOf(ui)).toEqual(['The plan.'])
  await ui.unmount()
})

test('R7: the reply says that the band is collapsed, and that a survey holds the band', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  const collapsed = await $.ui.mount(band(15, 83, { isCollapsed: true }))
  await collapsed.drawn()
  expect((await show($, PLAN, 'Plan')).result).toBe('"Plan" is the tab that the band above the prompt shows. The person collapsed the band above the prompt. Tell the person that Ctrl+X Ctrl+A expands it. A mod cannot expand it.')
  await collapsed.unmount()
  const survey = await $.ui.mount(band(15, 83, { hasSurvey: true }))
  expect(await survey.keepsBeneath()).toBe(true)
  expect((await show($, PLAN, 'Plan')).result).toBe('"Plan" is the tab that the band above the prompt shows. A survey holds the band above the prompt now. The band shows the document again after the survey.')
  await survey.unmount()
})

const QUESTION = {
  plugin: 'sidecar', surface: 'terminal', component: 'AskUserQuestion',
  props: { tool: 'AskUserQuestion', questions: [{ header: 'Layout', question: 'Which layout?', multiSelect: false, options: [{ label: 'List', description: 'Rows' }, { label: 'Table', description: 'Columns' }] }] },
} as const

// The texts of the box above the dialog, or none.
async function boxOf(ui: { drawn: () => Promise<unknown> }) {
  const root = (await ui.drawn()) as { type: string; children?: { type: string; children?: unknown[] }[] }
  if (root.type === 'engine') return []
  const text = (node: unknown): string => (typeof node === 'string' ? node : ((node as { children?: unknown[] }).children ?? []).map(text).join(''))
  return ((root.children?.[0]?.children ?? []) as unknown[]).map(text)
}

test('R8: with a document in view the box above a question dialog shows the first task list of the top line; with no list there is no box', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.', [`${BAND}/a.md`]: '# Alpha\n- [ ] a\n', [`${BAND}/b.md`]: '# Beta\n- [ ] b\n' })
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 83))
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: `${BAND}/b.md` })
  await show($, PLAN, 'Plan')
  expect(await inViewOf(ui)).toEqual(['Plan'])
  const dialog = await $.ui.mount(QUESTION)
  expect((await boxOf(dialog))[0]).toBe('Alpha 0/1 ── Beta 0/1')
  expect((await boxOf(dialog)).slice(1)).toEqual(['□ a'])
  await dialog.unmount()
  delete seen.files[`${BAND}/a.md`]
  delete seen.files[`${BAND}/b.md`]
  await clock.advance(1000)
  const alone = await $.ui.mount(QUESTION)
  expect(await boxOf(alone)).toEqual([])
  await alone.unmount()
  await ui.unmount()
})

test('R9: /band hides the whole band, documents included, and shows it again', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(band(15, 83))
  const run = async () => (await $.command.run({ command: 'band', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 88 } })).text
  expect(await run()).toBe('the band is hidden. A new list, a new document, or /band shows it again.')
  expect(await ui.keepsBeneath()).toBe(true)
  expect(await run()).toBe('the band is shown.')
  expect(await textsOf(ui)).toEqual(['The plan.'])
  await ui.unmount()
})

test('R9: while /sidecar seats the pane in the full window, the band shows only task lists', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  await $.command.run(command(80))
  const full = await $.ui.mount({ ...pane(80), props: { ...pane(80).props, placement: 'full' } } as never)
  expect((await full.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  const ui = await $.ui.mount(band(15, 75))
  expect([await namesOf(ui), await textsOf(ui)]).toEqual([['Tasks 0/1'], []])
  await full.unmount()
  await ui.unmount()
})

test('R9: on the main screen a show by Claude opens no pane and the band shows the document; /sidecar seats the pane above the prompt, and the band shows only task lists', async ($, on) => {
  const { seen } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 115, {}, false))
  await ui.drawn()
  expect((await show($, PLAN, 'Plan')).result).toBe('The band above the prompt shows "Plan".')
  expect(seen.opens).toEqual([])
  expect(await textsOf(ui)).toEqual(['The plan.'])
  await $.command.run({ ...command(120), presentation: { isFullscreen: false, columns: 120 } })
  expect(seen.opens.length).toBe(1)
  const seat = await $.ui.mount(inline(false))
  expect((await seat.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
  const again = await $.ui.mount(band(15, 115, {}, false))
  expect([await namesOf(again), await textsOf(again)]).toEqual([['Tasks 0/1'], []])
  await seat.unmount()
  await again.unmount()
})


// Fixes after the review of Q2.

// The moves of the band, and the work of a press on a frame that a read of the lists made old. The test kit has no
// implementation of a plugin's `$.ui.scroll`, and it draws again before each press, so these tests call the modules with
// a stand-in `$`. It records each move. Its clock runs a callback when the test flushes it.
function standInEngine(files: Record<string, string>) {
  const store = new Map<string, unknown>()
  const scrolls: unknown[] = []
  const timers: (() => unknown)[] = []
  const every: (() => unknown)[] = []
  let late = (text: string) => text
  // The count of the next moves that Claude Code refuses.
  let denials = 0
  // A gate holds the next call of a kind until the test opens it.
  const gates: Record<string, { gate: Promise<void>; arrive: () => void } | undefined> = {}
  // `hold` gives the open of the gate, and `arrived`: a call waits at the gate.
  const hold = (kind: string) => {
    let open = () => {}
    let arrive = () => {}
    const arrived = new Promise<void>(resolve => (arrive = resolve))
    gates[kind] = { gate: new Promise<void>(resolve => (open = resolve)), arrive }
    return Object.assign(() => {
      gates[kind] = undefined
      open()
    }, { arrived })
  }
  const pass = async (kind: string) => {
    const one = gates[kind]
    if (!one) return
    one.arrive()
    await one.gate
  }
  const $ = {
    state: {
      get: async (ref: { key: string }) => (store.has(ref.key) ? { value: store.get(ref.key), version: 1 } : { value: undefined, version: 0 }),
      set: async (ref: { key: string }, value: unknown) => {
        store.set(ref.key, value)
        return { isSet: true, version: 2 }
      },
    },
    store: { get: async () => ({ value: undefined, version: 0 }), set: async () => ({ isSet: true }) },
    ui: {
      resolve: () => ({ Box: 'Box', Button: 'Button', Client: 'Client', Markdown: 'Markdown', Text: 'Text' }),
      // A Mermaid diagram that draws late: `late` changes the drawing of a text.
      render: async (args: { props: { text: string } }) => {
        await pass('render')
        return { type: 'Markdown', props: { text: late(args.props.text) } }
      },
      scroll: async (args: unknown) => {
        scrolls.push(args)
        await pass('scroll')
        if (denials > 0) {
          denials -= 1
          return { deny: 'the key is not drawn' }
        }
        return {}
      },
      invalidate: () => {},
      panes: async () => [],
      open: async () => ({ isPlaced: false }),
      close: async () => ({}),
    },
    clock: { after: (_: number, run: () => unknown) => void timers.push(run), every: (_: number, run: () => unknown) => void every.push(run), now: () => 0 },
    command: { register: async () => ({}) },
    fs: {
      read: async (path: string) => {
        await pass(`read ${path}`)
        return files[path] ?? Promise.reject(new Error('ENOENT'))
      },
      list: async (folder: string) => Object.keys(files).filter(path => path.startsWith(`${folder}/`)).map(path => ({ name: path.slice(folder.length + 1), kind: 'file' })),
    },
    session: { info: async () => ({ transcriptPath: TRANSCRIPT, scratchpadDir: DIR }) },
  }
  const flush = async () => {
    while (timers.length > 0) await (timers.shift() as () => unknown)()
  }
  // The state of the modules stays between two tests of this file: each test starts with no target and no move.
  Object.assign(target, { path: '', line: 0, text: '' })
  Object.assign(bandMoves, { id: '', top: '', wanted: '', sign: '', reached: '', tries: 0, isDrawn: false })
  // The next callback of the clock, started and not awaited.
  const runNext = () => (timers.shift() as () => Promise<unknown>)()
  return { $: $ as never, store, scrolls, flush, every, hold, runNext, deny: (count: number) => void (denials = count), setLate: (change: (text: string) => string) => void (late = change) }
}

const ABOVE = band(15, 83)
const GUIDE = `${FOLDER}/guide.md`
const GUIDE_TEXT = '# Guide\n\nIntro.\n\n## Checks\n\nRun them.\n\n## Notes\n\nEnd.'
const OTHER = `${FOLDER}/other.md`

// Open the tab `path` as a show does, with a place or none, and draw the band once. The moves that the draw asks go out.
async function showIn(engine: ReturnType<typeof standInEngine>, path: string, title: string, text: string, place?: { heading: string }) {
  await openTab(engine.$, path, title, text, list => (list.some(one => one.path === path) ? list : [...list, { path, title }]))
  keepTarget(path, text, place)
  await drawOnce(engine)
}
async function drawOnce(engine: ReturnType<typeof standInEngine>, maxRows = 15) {
  const docs = await bandDocuments(engine.$, { ...ABOVE, props: { ...ABOVE.props, maxRows } } as never)
  await docs.draw(81)
  await engine.flush()
}
const toKey = (path: string, line: number) => ({ to: { key: `part ${path} ${line}` }, in: 'above-prompt', block: 'start' })
const TO_START = { to: 'start', in: 'above-prompt' }

test('review 2: a new request for the same heading moves the band again, also after the person scrolled the band', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Checks' })
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Checks' })
  await drawOnce(engine)
  endBandTarget()
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Checks' })
  await drawOnce(engine)
  // A redraw with no new request does not move the band.
  await drawOnce(engine)
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4), toKey(GUIDE, 4), toKey(GUIDE, 4)])
})

test('review 2: a drawing above the target that changes its rows after the move, as a late Mermaid diagram, moves the band again', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Notes' })
  await drawOnce(engine)
  engine.setLate(text => (text.startsWith('## Checks') ? `${text}\n\nA diagram.` : text))
  await drawOnce(engine)
  expect(engine.scrolls).toEqual([toKey(GUIDE, 8), toKey(GUIDE, 8)])
})

test('review 3: a return to a tab after a different tab, and a close of the tab in view, put the band at its top, not at an old heading', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.' })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Checks' })
  await showIn(engine, OTHER, 'Other', 'Other.')
  await select(engine.$, GUIDE)
  await drawOnce(engine)
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Checks' })
  await select(engine.$, OTHER)
  await close(engine.$, OTHER)
  await drawOnce(engine)
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4), TO_START, TO_START, toKey(GUIDE, 4), TO_START])
})

test('review 4: a heading on the first line, and a heading in the section "## Tasks" of a plan, are the first row of the band', async () => {
  const plan = '# Plan: Foo\n\n## Tasks\n\n- [ ] One\n\n### Details\n\nText.\n\n- [ ] Two\n\n## After\n\nEnd.'
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [PLAN]: plan })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Guide' })
  await showIn(engine, PLAN, 'Plan: Foo', plan, { heading: 'Details' })
  expect(engine.scrolls).toEqual([toKey(GUIDE, 0), toKey(PLAN, 6)])
})

test('review 9: a press on a task list keeps the list that the band drew, also after a read changed the order of the lists', async () => {
  const files = { [`${BAND}/b.md`]: '# B\n- [ ] b\n', [`${BAND}/c.md`]: '# C\n- [ ] c\n' } as Record<string, string>
  const engine = standInEngine(files)
  await startBand(engine.$, { isInteractive: true } as never)
  const tree = await drawBand(engine.$, ABOVE as never, (() => ({ type: 'Box' })) as never, { tabs: [], view: '', draw: async () => null as never, select: async () => {}, close: async () => {} })
  const button = elementsOf(tree).find(one => one.props?.key === `${BAND}/c.md`)
  files[`${BAND}/a.md`] = '# A\n- [ ] a\n'
  await (engine.every[0] as () => unknown)()
  await (button as { onPress: () => Promise<void> }).onPress()
  expect(engine.store.get('view')).toBe(`${BAND}/c.md`)
})

// Each element of a tree, in document order.
function elementsOf(node: unknown): { type?: string; props?: Record<string, unknown> }[] {
  if (!node || typeof node !== 'object') return []
  const element = node as { props?: Record<string, unknown>; children?: unknown[] }
  const children = element.children ?? (element.props?.children as unknown[] | undefined) ?? []
  return [element, ...(Array.isArray(children) ? children : [children]).flatMap(elementsOf)]
}

test('review 7: a scroll of the band by the person ends the target only while the band shows a document', async () => {
  const hooks: ((...all: unknown[]) => Promise<unknown>)[] = []
  register(((event: string, ...rest: unknown[]) => {
    if (event === 'ui.scroll' && rest.length === 1) hooks.push(rest[0] as never)
    return { catch: () => {} }
  }) as never, {} as never)
  const hook = hooks[0] as (...all: unknown[]) => Promise<unknown>
  const engine = standInEngine({})
  const scroll = { component: 'AbovePrompt', requestId: 'above-prompt', origin: { kind: 'person' } }
  Object.assign(target, { path: GUIDE, line: 4, text: GUIDE_TEXT })
  bandMoves.isDrawn = false
  await hook(engine.$, scroll, () => ({}))
  expect(target.path).toBe(GUIDE)
  bandMoves.isDrawn = true
  await hook(engine.$, scroll, () => ({}))
  expect(target.path).toBe('')
})

test('review 1: view from a task list puts the document in view in the band, and the reply and list say so', async ($, on) => {
  engine(on, { [GUIDE]: GUIDE_TEXT, [PLAN]: 'The plan.', [LIST]: TASKS })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  await show($, GUIDE, 'Guide')
  const ui = await $.ui.mount(band(15, 83))
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  const listed = (await tabsCall($, { action: 'list' })).result?.split('\n') ?? []
  expect([await inViewOf(ui), listed.filter(line => line.includes('(in view)'))]).toEqual([['Tasks 0/1'], []])
  expect((await tabsCall($, { action: 'view', path: GUIDE, heading: 'Checks' })).result).toBe(`The band above the prompt shows the tab ${GUIDE} at the heading "Checks".`)
  expect([await inViewOf(ui), (await textsOf(ui))[1]]).toEqual([['Guide'], '## Checks\n\nRun them.'])
  await ui.unmount()
})

test('review 5: a task list does not take the view from a document after the last list ended, nor after a press while the pane was docked', async ($, on) => {
  const { seen, clock } = engine(on, { [NOTES]: 'The notes.', [LIST]: TASKS }, true)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const docked = await $.ui.mount(pane(60))
  await docked.drawn()
  const ui = await $.ui.mount(band(15, 83))
  // Docked: the band shows only the list. A press on it.
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  await docked.unmount()
  seen.pane = { isPlaced: false, isShown: false }
  await ui.redraw()
  expect([await inViewOf(ui), await textsOf(ui)]).toEqual([['Notes'], ['The notes.']])
  // In the band: a press on the list, the last task ends, then a new list comes.
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  seen.files[LIST] = '# Tasks\n- [x] Draw the band :: builder (opus)\n'
  await clock.advance(1000)
  expect(await textsOf(ui)).toEqual(['The notes.'])
  seen.files[`${BAND}/more.md`] = '# More\n- [ ] a\n'
  await clock.advance(1000)
  expect([await inViewOf(ui), await textsOf(ui)]).toEqual([['Notes'], ['The notes.']])
  await ui.unmount()
})

test('review 6: a press on a tab in the band puts that tab in the tab row of the pane when the pane is docked again', async ($, on) => {
  const files: Record<string, Entry> = {}
  for (const at of [0, 1, 2, 3]) files[`${FOLDER}/doc${at}.md`] = `Text ${at}.`
  const { seen } = engine(on, files, true)
  await $.session.start(START)
  for (const at of [0, 1, 2, 3]) await show($, `${FOLDER}/doc${at}.md`, `Doc ${at}`)
  const row = async (ui: Awaited<ReturnType<typeof $.ui.mount>>) => (await labelsOf(ui as never)).filter(one => one !== '✕' && one !== '+')
  const docked = await $.ui.mount(pane(50))
  const before = await row(docked)
  await docked.unmount()
  seen.pane = { isPlaced: false, isShown: false }
  const ui = await $.ui.mount(band(15, 83))
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: `document ${FOLDER}/doc0.md` })
  await ui.unmount()
  seen.pane = { isPlaced: true, isShown: true }
  const again = await $.ui.mount(pane(50))
  expect([before.includes('Doc 0'), (await row(again)).includes('Doc 0')]).toEqual([false, true])
  await again.unmount()
})

test('review 8: with no room for a line of the band, the replies of show and list say so', async ($, on) => {
  engine(on, { [NOTES]: 'The notes.' })
  await $.session.start(START)
  const ui = await $.ui.mount(band(2, 83))
  await ui.drawn()
  const note = 'The terminal has no room for the band above the prompt now. The band shows the document again when the terminal is taller or the prompt is shorter.'
  expect((await show($, NOTES, 'Notes')).result).toBe(`"Notes" is the tab that the band above the prompt shows. ${note}`)
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${note} The open tabs, in the order of the band:`)
  await ui.unmount()
})

test('review 12: /sidecar on the main screen asks for the full placement, the tallest seat above the prompt', async ($, on) => {
  const { seen } = engine(on, { [NOTES]: 'The notes.' }, true)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await $.command.run({ ...command(120), presentation: { isFullscreen: false, columns: 120 } })
  expect(seen.opens.at(-1)).toEqual({ id: 'sidecar', title: 'Sidecar', placement: 'full', closeOnEscape: true })
})


// Fixes after review 2.

test('review 2-1, review 3-5: a document that the person selects in the dock is in view in the band after a narrow terminal, also after an earlier press on a task list', async ($, on) => {
  const { seen } = engine(on, { [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.', [LIST]: TASKS })
  await $.session.start(START)
  await show($, GUIDE, 'Guide')
  await show($, OTHER, 'Other')
  const ui = await $.ui.mount(band(15, 83))
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  expect(await inViewOf(ui)).toEqual(['Tasks 0/1'])
  await ui.unmount()
  // The terminal is wide: the pane takes the documents, and the band shows only the task list.
  seen.pane = { isPlaced: true, isShown: true }
  const lists = await $.ui.mount(band(15, 83))
  await lists.unmount()
  const docked = await $.ui.mount(pane(60))
  await press(docked as never, GUIDE)
  await docked.unmount()
  seen.pane = { isPlaced: false, isShown: false }
  const again = await $.ui.mount(band(15, 83))
  const listed = (await tabsCall($, { action: 'list' })).result?.split('\n') ?? []
  expect([await inViewOf(again), listed.filter(line => line.includes('(in view)'))]).toEqual([['Guide'], [`1. "Guide", ${GUIDE} (in view)`]])
  await again.unmount()
})

test('review 3-5: after the pane took the documents, the document in view comes back in view in the band, also when the person chose it again in the dock; a new press on the task list covers it again', async ($, on) => {
  const { seen } = engine(on, { [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.', [LIST]: TASKS })
  await $.session.start(START)
  await show($, OTHER, 'Other')
  await show($, GUIDE, 'Guide')
  const ui = await $.ui.mount(band(15, 83))
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  expect(await inViewOf(ui)).toEqual(['Tasks 0/1'])
  await ui.unmount()
  seen.pane = { isPlaced: true, isShown: true }
  const lists = await $.ui.mount(band(15, 83))
  await lists.unmount()
  // The person compares two reports in the dock: Other, then Guide again.
  const docked = await $.ui.mount(pane(60))
  await press(docked as never, OTHER)
  await press(docked as never, GUIDE)
  await docked.unmount()
  seen.pane = { isPlaced: false, isShown: false }
  const again = await $.ui.mount(band(15, 83))
  const listed = (await tabsCall($, { action: 'list' })).result?.split('\n') ?? []
  expect([await inViewOf(again), listed.filter(line => line.includes('(in view)'))]).toEqual([['Guide'], [`2. "Guide", ${GUIDE} (in view)`]])
  await (again as never as { press: (target: object) => Promise<unknown> }).press({ key: LIST })
  expect(await inViewOf(again)).toEqual(['Tasks 0/1'])
  await again.unmount()
})

test('review 2-2: a press on a document after a task list, and a close of a different tab, end the kept target and put the band at its top', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.' })
  await showIn(engine, OTHER, 'Other', 'Other.')
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Checks' })
  // The press on the tab of Guide after a press on a task list.
  await (await bandDocuments(engine.$, ABOVE as never)).select(GUIDE)
  await drawOnce(engine)
  // A new width and height: no move to the old heading.
  await drawOnce(engine, 12)
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Checks' })
  await close(engine.$, OTHER)
  await drawOnce(engine)
  expect(engine.scrolls).toEqual([TO_START, toKey(GUIDE, 4), TO_START, toKey(GUIDE, 4), TO_START])
})

test('review 2-3: a draw that started before an edit does not end the new target, and a move that ends late does not take a later request', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
  // A draw of the old text waits for its drawing. The file changes, and a show names a new heading.
  const open = engine.hold('render')
  const old = (await bandDocuments(engine.$, ABOVE as never)).draw(81)
  await open.arrived
  const edited = `${GUIDE_TEXT}\n\n## More\n\nLast.`
  await openTab(engine.$, GUIDE, 'Guide', edited, list => list)
  keepTarget(GUIDE, edited, { heading: 'More' })
  open()
  await old
  await drawOnce(engine)
  // The move to "More" ends late. A request for "Notes" comes during it.
  const slow = engine.hold('scroll')
  keepTarget(GUIDE, edited, { heading: 'Checks' })
  await (await bandDocuments(engine.$, ABOVE as never)).draw(81)
  const first = engine.runNext()
  keepTarget(GUIDE, edited, { heading: 'Notes' })
  await (await bandDocuments(engine.$, ABOVE as never)).draw(81)
  slow()
  await first
  await engine.flush()
  expect(engine.scrolls).toEqual([TO_START, toKey(GUIDE, 12), toKey(GUIDE, 4), toKey(GUIDE, 8)])
})

test('review 2-4: a drawing that changes the rows of the target part or below it, and a new height of the band, move the band again', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Notes' })
  engine.setLate(text => (text.startsWith('## Notes') ? `${text}\n\nA diagram.` : text))
  await drawOnce(engine)
  await drawOnce(engine, 10)
  expect(engine.scrolls).toEqual([toKey(GUIDE, 8), toKey(GUIDE, 8), toKey(GUIDE, 8)])
})

test('review 2-5: a scroll of the band while /band hides it keeps the target, and the band moves to it when it shows again', async () => {
  const hooks: ((...all: unknown[]) => Promise<unknown>)[] = []
  register(((event: string, ...rest: unknown[]) => {
    if (event === 'ui.scroll' && rest.length === 1) hooks.push(rest[0] as never)
    return { catch: () => {} }
  }) as never, {} as never)
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await openTab(engine.$, GUIDE, 'Guide', GUIDE_TEXT, list => [...list, { path: GUIDE, title: 'Guide' }])
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Checks' })
  const draw = async () => {
    await drawBand(engine.$, ABOVE as never, (() => ({ type: 'Box' })) as never, await bandDocuments(engine.$, ABOVE as never))
    await engine.flush()
  }
  await engine.$.state.set({ key: 'hidden' } as never, [] as never)
  await draw()
  await (hooks[0] as (...all: unknown[]) => Promise<unknown>)(engine.$, { component: 'AbovePrompt', requestId: 'above-prompt', origin: { kind: 'person' } }, () => ({}))
  await engine.$.state.set({ key: 'hidden' } as never, null as never)
  await draw()
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4)])
})

test('review 2-6: a close of a tab during the read of its press leaves the document in view', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.' })
  await showIn(engine, OTHER, 'Other', 'Other.')
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
  const open = engine.hold(`read ${OTHER}`)
  const pressed = (await bandDocuments(engine.$, ABOVE as never)).select(OTHER)
  await close(engine.$, OTHER)
  open()
  await pressed
  expect([await readShown(engine.$), (await readDocs(engine.$)).map(one => one.path)]).toEqual([GUIDE, [GUIDE]])
})

test('review 2-8: the parts of a plan give the first line after the section "## Tasks"', () => {
  const plan = '# Plan\n\n## Tasks\n\n- [ ] One\n\n## After\n\nEnd.'
  expect(planParts(plan)?.end).toBe(6)
})

test('review 2-9: on the main screen a continued conversation with the pane open keeps the documents in the band', async ($, on) => {
  const { seen, clock } = engine(on, { [GUIDE]: GUIDE_TEXT }, true)
  resumable(on)
  await show($, GUIDE, 'Guide')
  await $.session.start(START)
  const seat = await $.ui.mount({ ...inline(false), viewport: { columns: 150, rows: 40, isFullscreen: false } } as never)
  expect(await seat.find({ type: 'Markdown' })).toBeUndefined()
  await seat.unmount()
  await clock.advance(0)
  expect(seen.pane).toBeUndefined()
  const ui = await $.ui.mount(band(15, 145, {}, false))
  expect([(await show($, GUIDE, 'Guide')).result, await textsOf(ui)]).toEqual(['The band above the prompt shows "Guide".', [GUIDE_TEXT.split('\n\n## Checks')[0], '## Checks\n\nRun them.', '## Notes\n\nEnd.']])
  await ui.unmount()
})

test('review 2-10: with no screen, list with no tab gives no instructions for a person', async ($, on) => {
  engine(on, {})
  await $.session.start({ ...START, isInteractive: false })
  expect((await tabsCall($, { action: 'list' })).result).toBe('No person sees this session: it has no screen. No tab is open.')
})


// Fixes after review 3.

// The handlers of register for the draw of the band and for a scroll, with the stand-in engine.
function bandHandlers() {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event + (rest.length > 1 ? JSON.stringify(rest[0]) : '')] = rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const render = hooks['ui.render{"component":"AbovePrompt"}'] as (...all: unknown[]) => Promise<unknown>
  const scroll = hooks['ui.scroll'] as (...all: unknown[]) => Promise<unknown>
  return {
    draw: (engine: ReturnType<typeof standInEngine>, props: Record<string, unknown> = {}) =>
      render(engine.$, { ...ABOVE, props: { ...ABOVE.props, ...props } }, () => ({ type: 'Box' })),
    wheel: (engine: ReturnType<typeof standInEngine>) => scroll(engine.$, { component: 'AbovePrompt', requestId: 'above-prompt', origin: { kind: 'person' } }, () => ({})),
  }
}

test('review 3-4: a wheel move during a draw of the document ends the target; an old draw that ends after a draw of the hidden band does not make the band drawn', async () => {
  const { draw, wheel } = bandHandlers()
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await openTab(engine.$, GUIDE, 'Guide', GUIDE_TEXT, list => [...list, { path: GUIDE, title: 'Guide' }])
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Checks' })
  await draw(engine)
  await engine.flush()
  // The person scrolls while a draw waits for its drawing. The next band is one row lower.
  const open = engine.hold('render')
  const held = draw(engine)
  await open.arrived
  await wheel(engine)
  open()
  await held
  await draw(engine, { maxRows: 14 })
  await engine.flush()
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4)])
  // A draw of the document waits. /band hides the band, and its draw ends. Then the old draw ends.
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Notes' })
  await draw(engine)
  await engine.flush()
  const late = engine.hold('render')
  const old = draw(engine)
  await late.arrived
  await engine.$.state.set({ key: 'hidden' } as never, [] as never)
  await draw(engine)
  late()
  await old
  await engine.flush()
  // The old draw asks for no move: the band is hidden.
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4), toKey(GUIDE, 8)])
  // The band is hidden: a scroll keeps the target, and the band moves to it when it shows again.
  await wheel(engine)
  await engine.$.state.set({ key: 'hidden' } as never, null as never)
  await draw(engine)
  await engine.flush()
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4), toKey(GUIDE, 8), toKey(GUIDE, 8)])
})

test('review 3-7: after the band was hidden, the band moves again to the kept target when it shows the document again', async () => {
  const { draw } = bandHandlers()
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await openTab(engine.$, GUIDE, 'Guide', GUIDE_TEXT, list => [...list, { path: GUIDE, title: 'Guide' }])
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Checks' })
  await draw(engine)
  await engine.flush()
  // While Sidecar is hidden, the rows of a different mod can move the window of the band.
  await engine.$.state.set({ key: 'hidden' } as never, [] as never)
  await draw(engine)
  await engine.$.state.set({ key: 'hidden' } as never, null as never)
  await draw(engine)
  await engine.flush()
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4), toKey(GUIDE, 4)])
})

test('review 3-8: a change of the text ends a move that waits for a new try', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await openTab(engine.$, GUIDE, 'Guide', GUIDE_TEXT, list => [...list, { path: GUIDE, title: 'Guide' }])
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Notes' })
  engine.deny(1)
  await (await bandDocuments(engine.$, ABOVE as never)).draw(81)
  // The first move is refused: the key is not drawn yet. Then "Notes" becomes "Costs" at the same line.
  await engine.runNext()
  await openTab(engine.$, GUIDE, 'Guide', GUIDE_TEXT.replace('## Notes', '## Costs'), list => list)
  await engine.flush()
  expect(engine.scrolls).toEqual([toKey(GUIDE, 8)])
})

test('review 3-9: view of a tab that closes during the read of its file says that the tab is not in view', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.' })
  await showIn(engine, OTHER, 'Other', 'Other.')
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
  await select(engine.$, OTHER)
  const open = engine.hold(`read ${GUIDE}`)
  const viewed = runAction(engine.$, { action: 'view', path: GUIDE } as never, async () => ({ isInteractive: true }) as never)
  await open.arrived
  await close(engine.$, GUIDE)
  open()
  expect(await viewed).toBe(`The tab ${GUIDE} closed during the call: it is not in view. Call the action \`list\` for the open tabs.`)
})

// The parts of a plan come from one scan of the plan: 2000 headings after the task list take far less than a second.
// With a scan of the plan for each heading, the parts take some seconds.
test('review 3, check of review 2-8: the parts of a long plan come from one scan of the plan', () => {
  const headings = Array.from({ length: 2000 }, (_, at) => `## Part ${at}\n\nText ${at}.`).join('\n\n')
  const plan = `# Plan: Long\n\n## Tasks\n\n- [ ] One\n\n${headings}`
  const start = performance.now()
  const pieces = piecesOf({ ui: { render: async () => ({}) } } as never, { Box: 'Box', Text: 'Text' } as never, 'Plan: Long', plan, 80)
  expect([pieces.length > 2000, performance.now() - start < 1000]).toEqual([true, true])
})

test('review 3-3: a collapsed band asks for no move, and it moves to the kept target when it expands', async () => {
  const { draw } = bandHandlers()
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await openTab(engine.$, GUIDE, 'Guide', GUIDE_TEXT, list => [...list, { path: GUIDE, title: 'Guide' }])
  keepTarget(GUIDE, GUIDE_TEXT, { heading: 'Checks' })
  await draw(engine, { isCollapsed: true })
  await engine.flush()
  await draw(engine, { isCollapsed: true })
  await engine.flush()
  expect(engine.scrolls).toEqual([])
  await draw(engine)
  await engine.flush()
  expect(engine.scrolls).toEqual([toKey(GUIDE, 4)])
})

// Fixes after review 4.

test('review 4-3: a draw of the band during the read of a view with no place keeps the request for the top', async () => {
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT, { heading: 'Notes' })
  const open = engine.hold(`read ${GUIDE}`)
  const viewed = runAction(engine.$, { action: 'view', path: GUIDE } as never, async () => ({ isInteractive: true }) as never)
  await open.arrived
  // A new task list makes the band draw again while the file is read.
  await (await bandDocuments(engine.$, ABOVE as never)).draw(81)
  open()
  await viewed
  await drawOnce(engine)
  expect(engine.scrolls).toEqual([toKey(GUIDE, 8), TO_START])
})

test('review 4-4: the reply of view gives the state of the band after the read of the file', async () => {
  const { draw } = bandHandlers()
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.' })
  await startBand(engine.$, { isInteractive: true } as never)
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
  await showIn(engine, OTHER, 'Other', 'Other.')
  await draw(engine)
  const open = engine.hold(`read ${GUIDE}`)
  const viewed = runAction(engine.$, { action: 'view', path: GUIDE } as never, () => bandState(engine.$))
  await open.arrived
  // The person collapses the band with Ctrl+X Ctrl+A during the read.
  await draw(engine, { isCollapsed: true })
  open()
  expect(await viewed).toBe(`The tab ${GUIDE} is the tab that the band shows. ${bandNote({ isInteractive: true, isHidden: false, isCollapsed: true, hasSurvey: false, isTooShort: false, isListInView: false })}`)
})

test('review 5-1: a press on a task list during the read of view: the reply says that the band shows the task list', async () => {
  const { draw } = bandHandlers()
  const engine = standInEngine({ [GUIDE]: GUIDE_TEXT, [OTHER]: 'Other.', [`${BAND}/tasks.md`]: '# Tasks\n- [ ] One\n' })
  await startBand(engine.$, { isInteractive: true } as never)
  for (const run of engine.every) await run()
  await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
  await showIn(engine, OTHER, 'Other', 'Other.')
  await draw(engine)
  const open = engine.hold(`read ${GUIDE}`)
  const viewed = runAction(engine.$, { action: 'view', path: GUIDE } as never, () => bandState(engine.$))
  await open.arrived
  // The press on Tasks in the band covers the document.
  await engine.$.state.set({ key: 'covered' } as never, true as never)
  open()
  expect(await viewed).toBe(`The tab ${GUIDE} is the document tab of the band. ${bandNote({ isInteractive: true, isHidden: false, isCollapsed: false, hasSurvey: false, isTooShort: false, isListInView: true })}`)
})

// A close of the pane beside the chat (Q3): it only closes the pane, and the band does not take the documents.

const LIST_ONLY = [['Tasks 0/1'], ['Tasks 0/1'], []]
const seenIn = async (ui: Band) => [await namesOf(ui), await inViewOf(ui), await textsOf(ui)]
const WAITING = { isPlaced: false, isShown: false }

test('Q3 R1, R2, R7: after close_pane the band draws the task list and no document, also on a narrow terminal and after a resume', async ($, on) => {
  const { seen } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  resumable(on)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  expect((await tabsCall($, { action: 'close_pane' })).result).toBe('The pane is closed. The tabs stay.')
  for (const columns of [115, 83]) {
    const ui = await $.ui.mount(band(15, columns))
    expect(await seenIn(ui)).toEqual(LIST_ONLY)
    expect((await ui.findAll({ type: 'Text' })).some(one => one.text === 'Draw the band')).toBe(true)
    await ui.unmount()
  }
  const opens = seen.opens.length
  await $.session.start(START)
  const again = await $.ui.mount(band(15, 83))
  expect([await seenIn(again), seen.opens.length]).toEqual([LIST_ONLY, opens])
  await again.unmount()
})

for (const [name, open] of [
  ['/sidecar', ($: Engine) => $.command.run(command(120))],
  ['open_pane', ($: Engine) => tabsCall($, { action: 'open_pane' })],
  ['show', ($: Engine) => show($, PLAN, 'Plan')],
] as [string, ($: Engine) => Promise<unknown>][]) {
  test(`Q3 R3: ${name} after a close opens the pane, and the documents are in the band again when the pane has no room`, async ($, on) => {
    const { seen } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
    await $.session.start(START)
    await show($, PLAN, 'Plan')
    await tabsCall($, { action: 'close_pane' })
    await open($)
    expect(seen.pane).toEqual({ isPlaced: true, isShown: true })
    seen.pane = WAITING
    const ui = await $.ui.mount(band(15, 83))
    expect(await seenIn(ui)).toEqual([['Plan', 'Tasks 0/1'], ['Plan'], ['The plan.']])
    await ui.unmount()
  })
}

test('Q3 R4: a pane that was docked, then a narrow terminal, then close_pane: the band keeps the documents, before and after the mod seats the pane again', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  for (const isSeated of [false, true]) {
    await show($, PLAN, 'Plan')
    seen.pane = { isPlaced: true, isShown: true }
    const docked = await $.ui.mount(pane(50))
    await docked.drawn()
    await docked.unmount()
    const above = await $.ui.mount(inline(true))
    await above.drawn()
    if (isSeated) {
      await above.unmount()
      await clock.settle()
      expect(seen.pane).toEqual(WAITING)
    }
    await tabsCall($, { action: 'close_pane' })
    if (!isSeated) await above.unmount()
    const ui = await $.ui.mount(band(15, 83))
    expect(await textsOf(ui)).toEqual(['The plan.'])
    await ui.unmount()
  }
})

test('Q3 R5: on the main screen a close of the pane above the prompt puts the documents in the band', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' }, true)
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 115, {}, false))
  await ui.drawn()
  await show($, PLAN, 'Plan')
  await tabsCall($, { action: 'open_pane' })
  await tabsCall($, { action: 'close_pane' })
  await ui.redraw()
  expect(await textsOf(ui)).toEqual(['The plan.'])
  await ui.unmount()
})

// The test kit raises no close by the person: the test calls the hook of the mod with the stand-in for `$`.
test('Q3 R1, R5: the X of the docked pane leaves the band with no document; Escape in the full window gives the band the documents', async () => {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event] ??= rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  for (const [isFull, tabs] of [[false, []], [true, [{ path: GUIDE, title: 'Guide' }]]] as const) {
    const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
    const { ui } = engine.$ as unknown as { ui: { panes: () => Promise<unknown[]> } }
    await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
    await openPane(engine.$, isFull)
    ui.panes = async () => [{ id: 'sidecar', isPlaced: true, isShown: true }]
    await hooks['ui.close']?.(engine.$, { id: 'sidecar', origin: { kind: 'person' } }, () => ({}))
    ui.panes = async () => []
    expect((await bandDocuments(engine.$, ABOVE as never)).tabs).toEqual(tabs)
  }
})

// /resume in a running session binds a conversation with its own kept values, and neither opens nor closes the pane. The
// kit binds no conversation: the test calls the hook of the mod with the stand-in for `$`, and the load gives the value.
// Both conversations kept their pane open. `opens`: the opens of the pane at the next restart of the resumed conversation.
for (const [name, isOpen, before, after, tabs, opens] of [
  ['Q3 R4: /resume with an open pane to a conversation whose pane was closed: the documents are in the band when the pane has no room', true, false, true, 1, 1],
  ['Q3 R7: /resume after a close to a conversation whose pane was not closed: the band shows no document, and a restart opens no pane', false, true, false, 0, 0],
  ['Q3 R7: /resume with no close to a conversation whose pane was not closed: the band shows the documents', false, false, false, 1, 1],
] as const) {
  test(name, async () => {
    const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
    register(((event: string, ...rest: unknown[]) => {
      hooks[event] ??= rest.at(-1) as never
      return { catch: () => {} }
    }) as never, {} as never)
    const engine = standInEngine({ [GUIDE]: GUIDE_TEXT })
    const { ui } = engine.$ as unknown as { ui: Record<string, unknown> }
    if (isOpen) ui.panes = async () => [{ id: 'sidecar', ...WAITING }]
    await showIn(engine, GUIDE, 'Guide', GUIDE_TEXT)
    engine.store.set('dismissed', before)
    await hooks['session.load']?.(engine.$, {}, async () => {
      engine.store.set('dismissed', after)
      engine.store.set('open', true)
      return {}
    })
    expect((await bandDocuments(engine.$, ABOVE as never)).tabs.length).toBe(tabs)
    let count = 0
    ui.open = async () => {
      count += 1
      return { isPlaced: true }
    }
    ui.toast = () => {}
    await restore(engine.$)
    expect(count).toBe(opens)
  })
}

test('Q7 R6: the band moves to its first row when a different list comes into view, after a document and after the end of a list; a change in the list in view keeps the position', async () => {
  const [A, B] = [`${BAND}/a.md`, `${BAND}/b.md`]
  const files: Record<string, string> = { [A]: '# A\n- [ ] a1\n- [ ] a2\n', [B]: '# B\n- [ ] b1\n' }
  const engine = standInEngine(files)
  const { $, store, scrolls } = engine
  await startBand($, { isInteractive: true } as never)
  const none = { tabs: [], view: '', draw: async () => null, select: async () => {}, close: async () => {} }
  const withDocument = { ...none, tabs: [{ path: GUIDE, title: 'Guide' }], view: GUIDE }
  // The moves that a draw asks for. They go out after the draw.
  const movesOf = async (docs: typeof none = none, props: Record<string, unknown> = {}) => {
    scrolls.length = 0
    await drawBand($, { ...ABOVE, props: { ...ABOVE.props, ...props } } as never, (() => null) as never, docs as never)
    expect(scrolls).toEqual([])
    await engine.flush()
    return [...scrolls]
  }
  const read = () => (engine.every[0] as () => Promise<unknown>)()
  expect(await movesOf()).toEqual([TO_START])
  expect(await movesOf()).toEqual([])
  files[A] = '# A\n- [x] a1\n- [~] a2\n- [ ] a3\n'
  await read()
  expect(await movesOf()).toEqual([])
  // A press on the other list. While Claude Code collapsed the band, the move waits.
  store.set('view', B)
  expect(await movesOf(none, { isCollapsed: true })).toEqual([])
  expect(await movesOf()).toEqual([TO_START])
  // The end of the list in view: the list before it comes into view.
  delete files[B]
  await read()
  expect(await movesOf()).toEqual([TO_START])
  // A document, then the same list again.
  expect(await movesOf(withDocument)).toEqual([])
  expect(await movesOf()).toEqual([TO_START])
})

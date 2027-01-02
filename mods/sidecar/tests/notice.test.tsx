import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { BAND, DIR, NOTES, PLAN, START, TRANSCRIPT, command, fullPane, normal, pane, resumable, show, standIn } from './helpers'
import { shownTabIn } from '../hooks/helpers'
import { documentParts, planParts } from '../hooks/list'
import { band as bandDrawing, readDocs, readShown, readTexts, updateChoices, updatePicking } from '../hooks/state'
import { choose, close, openByPerson, openFromBand, openTab, restore, select, selectTab } from '../hooks/actions'
import { runAction } from '../hooks/tool'
import { drawBand, refreshBand } from '../hooks/band'
import { register } from '../hooks/register'
import type { Entry } from './helpers'

// The line "New to read" of the band, and the presses in the band that open a document. The session has a scratchpad, so the
// band part reads its band folder. `isPlaced` is whether Claude Code places an open of the pane.

const TABS = 'mcp__sidecar__tabs'
const LIST = `${BAND}/tasks.md`
const TASKS = '# Tasks\n- [ ] Draw the band :: builder (opus)\n'
const ON_SCREEN = { isPlaced: true, isShown: true }
const WAITING = { isPlaced: false, isShown: false }
const DOCKED = { id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }
const FULL = { id: 'sidecar', title: 'Sidecar', placement: 'full', closeOnEscape: true }
// The note of a pane that waits for room.
const NO_ROOM = 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'

function engine(on: On, files: Record<string, Entry>, isPlaced = false) {
  const seen = standIn(on, files, { scratchpad: DIR, isPlaced })
  on('fs.read', (_, e) => {
    const path = normal(e.path)
    seen.reads.push(path)
    const entry = seen.files[path]
    const text = typeof entry === 'string' ? entry : entry?.text
    // The end of the text is the code, as Claude Code gives it.
    if (text === undefined) return { deny: `read of ${e.path} failed: ENOENT` }
    return { value: text }
  })
  const clock = mock.clock(on)
  return { seen, clock }
}

// The band of a terminal of `columns + 5` columns, as Claude Code asks for it.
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
const runBand = async ($: Engine) =>
  (await $.command.run({ command: 'band', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 88 } })).text

type Band = { findAll: (query: { type: string }) => Promise<{ text: string; props: Record<string, unknown> }[]>; drawn: () => Promise<unknown>; press: (target: { key: string }) => Promise<unknown> }

// The line "New to read" with one space for each gap, or none.
async function lineOf(ui: Band) {
  return (await ui.findAll({ type: 'Button' })).find(one => one.props.key === 'new to read')?.text.trim().replace(/ {2,}/g, '  ')
}
async function keysOf(ui: Band) {
  return (await ui.findAll({ type: 'Button' })).map(one => one.props.key)
}
const hasTasks = async (ui: Band) => (await ui.findAll({ type: 'Text' })).some(one => one.text.trim() === '□ Draw the band' || one.text.trim() === 'Draw the band')
// The text of a document in the band: the band never has one.
const textsOf = async (ui: Band) => (await ui.findAll({ type: 'Markdown' })).map(one => one.text)
// The open tabs, and which of them are unread.
const tabsNow = async ($: Engine) =>
  ((await tabsCall($, { action: 'list' })).result ?? '').split('\n').filter(line => /^\d+\. /.test(line)).map(line => line.replace(/^\d+\. "(.*)", \S+/, '$1'))

test('Q3 R10: at 88 columns a show with no seat for the pane puts the line "New to read" above the prompt at once, with no text of the document, and the reply says so', async ($, on) => {
  engine(on, { [PLAN]: '# Plan: Q2\n\nThe plan text.' })
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 83))
  expect(await ui.keepsBeneath()).toBe(true)
  const ran = await show($, PLAN, 'Plan: Q2')
  expect(ran.result).toBe(`"Plan: Q2" is the tab that the display area shows. ${NO_ROOM} The band above the prompt has the line "New to read: Q2". The plan has no task list. The skill \`sidecar:tasks\` gives the form of a task list.`)
  // With no task list, the line has no frame: the band is one line of its whole width.
  const root = (await ui.drawn()) as { props?: Record<string, unknown>; children?: unknown[] }
  expect([root.props?.width, root.props?.borderStyle, root.children?.length]).toEqual([83, undefined, 1])
  expect((await ui.findAll({ type: 'Button' })).map(one => one.text)).toEqual([`${'• New to read: Q2'.padEnd(73)}  /sidecar`])
  expect(await textsOf(ui)).toEqual([])
  await ui.unmount()
})

test('Q3 R10: the line is the last line in the frame of the task lists; it names the document in view, and counts the other unread documents', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [LIST]: TASKS })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(band(15, 83))
  const lines = (((await ui.drawn()) as { children?: { children?: unknown[] }[] }).children ?? []).length
  // The name, the task, the line "New to read", and the bottom line.
  expect([lines, await hasTasks(ui), await lineOf(ui)]).toEqual([4, true, '• New to read: Plan and 1 more  /sidecar'])
  // The line has the look of an unread tab: bold, in the unread color.
  const text = (await ui.findAll({ type: 'Text' })).find(one => one.text.startsWith('• New to read'))
  expect([text?.props.bold, text?.props.color]).toEqual([true, 'bashBorder'])
  await tabsCall($, { action: 'view', path: NOTES })
  expect(await lineOf(ui)).toBe('• New to read: Notes and 1 more  /sidecar')
  // A changed list keeps the line.
  seen.files[LIST] = `${TASKS}- [ ] Review\n`
  await clock.advance(1000)
  expect(await lineOf(ui)).toBe('• New to read: Notes and 1 more  /sidecar')
  await ui.unmount()
})

test('Q3 R10: with the pane in the dock the band shows only the task lists', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  expect((await show($, PLAN, 'Plan')).result).toBe('The display area shows "Plan".')
  const docked = await $.ui.mount(pane(60))
  await docked.drawn()
  const ui = await $.ui.mount(band(15, 83))
  expect([await hasTasks(ui), await lineOf(ui)]).toEqual([true, undefined])
  await docked.unmount()
  await ui.unmount()
})

test('Q3 R10: while the pane is behind the pane of another mod, the line comes within a second, and it goes when the pane comes to the front', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.' }, true)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(band(15, 145))
  expect(await lineOf(ui)).toBeUndefined()
  seen.pane = { isPlaced: true, isShown: false }
  await clock.advance(1000)
  expect(await lineOf(ui)).toBe('• New to read: Plan  /sidecar')
  seen.pane = ON_SCREEN
  await clock.advance(1000)
  expect(await lineOf(ui)).toBeUndefined()
  await ui.unmount()
})

test('R6: 88, then 120, then 88 columns with a pane that the person never opened: the line "New to read" stays', async ($, on) => {
  // Claude Code places an unasked pane of an id that the person never opened from 144 columns: at 120 it waits.
  const { seen } = engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  for (const columns of [83, 115, 83]) {
    const ui = await $.ui.mount(band(15, columns))
    expect([seen.pane, await lineOf(ui)]).toEqual([WAITING, '• New to read: Plan  /sidecar'])
    await ui.unmount()
  }
})

test('R6: 88, then 120, then 88 columns with a pane that the person opened: the dock at 120, and the line again at 88 while the document is unread', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  // 120 columns: Claude Code places the pane of an id that the person opened from 110 columns, in the dock.
  seen.pane = ON_SCREEN
  const docked = await $.ui.mount(pane(50))
  expect((await docked.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  const wide = await $.ui.mount(band(15, 65))
  expect(await lineOf(wide)).toBeUndefined()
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
  expect(seen.opens.slice(opens)).toEqual([DOCKED])
  expect(seen.pane).toEqual(WAITING)
  const again = await $.ui.mount(band(15, 83))
  expect([await lineOf(again), await textsOf(again)]).toEqual(['• New to read: Plan  /sidecar', []])
  await again.unmount()
})

test('R7: the reply says that /band hid the band; a show by Claude shows the band again, and a view does not', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(band(15, 83))
  expect(await runBand($)).toBe('the band is hidden. A new list, a new document that is not on the screen, or /band shows it again.')
  expect(await ui.keepsBeneath()).toBe(true)
  const hidden = 'The person hid the band above the prompt with /band, so the line "New to read: Notes" is not on the screen.'
  expect((await tabsCall($, { action: 'view', path: NOTES })).result).toContain(hidden)
  expect(await ui.keepsBeneath()).toBe(true)
  expect((await show($, PLAN, 'Plan')).result).toBe(`"Plan" is the tab that the display area shows. ${NO_ROOM} The band above the prompt has the line "New to read: Plan".`)
  expect(await lineOf(ui)).toBe('• New to read: Plan and 1 more  /sidecar')
  await ui.unmount()
})

test('Q3 R10: a show while the pane is in the dock leaves the band hidden', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 83))
  await ui.drawn()
  await runBand($)
  await show($, PLAN, 'Plan')
  expect(await ui.keepsBeneath()).toBe(true)
  await ui.unmount()
})

test('R7: the reply says that the band is collapsed, and that a survey holds the band', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  const collapsed = await $.ui.mount(band(15, 83, { isCollapsed: true }))
  await collapsed.drawn()
  expect((await show($, PLAN, 'Plan')).result).toBe(`"Plan" is the tab that the display area shows. ${NO_ROOM} The person collapsed the band above the prompt, so the line "New to read: Plan" is not on the screen. Tell the person that Ctrl+X Ctrl+A expands it.`)
  await collapsed.unmount()
  const survey = await $.ui.mount(band(15, 83, { hasSurvey: true }))
  expect(await survey.keepsBeneath()).toBe(true)
  expect((await show($, PLAN, 'Plan')).result).toBe(`"Plan" is the tab that the display area shows. ${NO_ROOM} A survey holds the band above the prompt now. After the survey, the band has the line "New to read: Plan".`)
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
  return ((root.children?.[0]?.children ?? []) as unknown[]).map(node => text(node).trim())
}

test('R8: the box above a question dialog has the task lists and not the line "New to read"; with no list there is no box', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.', [`${BAND}/a.md`]: '# Alpha\n- [ ] a\n', [`${BAND}/b.md`]: '# Beta\n- [ ] b\n' })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  const dialog = await $.ui.mount(QUESTION)
  expect(await boxOf(dialog)).toEqual(['Alpha', `${'□ a'.padEnd(24)}  to-do`, 'Beta', `${'□ b'.padEnd(24)}  to-do`])
  await dialog.unmount()
  delete seen.files[`${BAND}/a.md`]
  delete seen.files[`${BAND}/b.md`]
  await clock.advance(1000)
  const alone = await $.ui.mount(QUESTION)
  expect(await boxOf(alone)).toEqual([])
  await alone.unmount()
})

test('R9: /band hides the whole band, also when the line "New to read" is its only line, and shows it again', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(band(15, 83))
  await ui.drawn()
  expect(await runBand($)).toBe('the band is hidden. A new list, a new document that is not on the screen, or /band shows it again.')
  expect(await ui.keepsBeneath()).toBe(true)
  expect(await runBand($)).toBe('the band is shown.')
  expect(await lineOf(ui)).toBe('• New to read: Plan  /sidecar')
  await ui.unmount()
})

test('R9: while /sidecar seats the pane in the full window, the band shows only task lists', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  await $.command.run(command(80))
  const full = await $.ui.mount(fullPane(80))
  expect((await full.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  const ui = await $.ui.mount(band(15, 75))
  expect([await hasTasks(ui), await lineOf(ui)]).toEqual([true, undefined])
  await full.unmount()
  await ui.unmount()
})

test('R9: on the main screen a show by Claude opens no pane and the band has the line; /sidecar seats the pane above the prompt, and the band shows only task lists', async ($, on) => {
  const { seen } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  await $.session.start(START)
  const ui = await $.ui.mount(band(15, 115, {}, false))
  await ui.drawn()
  expect((await show($, PLAN, 'Plan')).result).toBe('"Plan" is the tab that the display area shows. The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person. The band above the prompt has the line "New to read: Plan".')
  expect(seen.opens).toEqual([])
  expect(await lineOf(ui)).toBe('• New to read: Plan  /sidecar')
  await $.command.run({ ...command(120), presentation: { isFullscreen: false, columns: 120 } })
  expect(seen.opens.length).toBe(1)
  const seat = await $.ui.mount(inline(false))
  expect((await seat.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
  const again = await $.ui.mount(band(15, 115, {}, false))
  expect([await hasTasks(again), await lineOf(again)]).toEqual([true, undefined])
  await seat.unmount()
  await again.unmount()
})

test('review 8: in 1 row the line "New to read" shows alone; with no row, the replies of show and list say so', async ($, on) => {
  engine(on, { [NOTES]: 'The notes.', [LIST]: TASKS })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const one = await $.ui.mount(band(1, 83))
  expect([await lineOf(one), await hasTasks(one)]).toEqual(['• New to read: Notes  /sidecar', false])
  await one.unmount()
  const none = await $.ui.mount(band(0, 83))
  expect(await none.keepsBeneath()).toBe(true)
  const note = 'The terminal has no room for the line "New to read: Notes" in the band above the prompt now.'
  expect((await show($, NOTES, 'Notes')).result).toBe(`"Notes" is the tab that the display area shows. ${NO_ROOM} ${note}`)
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${NO_ROOM} ${note} The open tabs, in the order of the row:`)
  await none.unmount()
})

test('review 12: /sidecar on the main screen asks for the full placement, the tallest seat above the prompt', async ($, on) => {
  const { seen } = engine(on, { [NOTES]: 'The notes.' }, true)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await $.command.run({ ...command(120), presentation: { isFullscreen: false, columns: 120 } })
  expect(seen.opens.at(-1)).toEqual(FULL)
})

// A press in the band: on the line "New to read", or on a row with a plan (Q3 R10, R11).

const LISTED = '# Requests\n- [~] Q3 Band\n    plan: /plans/q3.md\n'
const Q3 = '# Plan: Band\n\nThe plan of the band.'

// The notices of the mod.
function toastsOf(on: On) {
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  return toasts
}

for (const [name, key, title, path] of [['a row with a plan', 'plan /plans/q3.md', 'Plan: Q3 Band', '/plans/q3.md'], ['the line "New to read"', 'new to read', 'Notes', NOTES]] as const) {
  test(`Q3 R10, R11: where the dock has room, a press on ${name} opens the document beside the chat, also with a draft, and it is read`, async ($, on) => {
    const { seen, clock } = engine(on, { [LIST]: LISTED, '/plans/q3.md': Q3, [NOTES]: 'The notes.' }, true)
    const toasts = toastsOf(on)
    await $.session.start(START)
    await show($, NOTES, 'Notes')
    seen.pane = undefined
    seen.prompt = 'a draft'
    const ui = await $.ui.mount(band(15, 115))
    await ui.press({ key })
    expect([seen.opens.at(-1), seen.pane, toasts]).toEqual([DOCKED, ON_SCREEN, []])
    const docked = await $.ui.mount(pane(60))
    expect((await docked.find({ type: 'Markdown' }))?.text).toBe(seen.files[path])
    // The end of the open reads the document.
    await clock.advance(200)
    expect((await tabsNow($)).find(line => line.startsWith(title))).toBe(`${title} (in view)`)
    await docked.unmount()
    await ui.unmount()
  })

  test(`Q3 R10, R11: on a narrow terminal with a draft, a press on ${name} opens nothing, and a notice says why`, async ($, on) => {
    const { seen } = engine(on, { [LIST]: LISTED, '/plans/q3.md': Q3, [NOTES]: 'The notes.' })
    const toasts = toastsOf(on)
    await $.session.start(START)
    await show($, NOTES, 'Notes')
    const [opens, tabs] = [seen.opens.length, await tabsNow($)]
    seen.prompt = 'a draft'
    const ui = await $.ui.mount(band(15, 83))
    await ui.press({ key })
    expect([seen.opens.length, await tabsNow($), toasts]).toEqual([opens, tabs, ['Clear the prompt first']])
    expect(await keysOf(ui)).toContain(key)
    await ui.unmount()
  })

  test(`Q3 R10, R11: on a narrow terminal with an empty prompt, a press on ${name} takes the buttons of the band away for 100 ms, then opens the full window`, async ($, on) => {
    const { seen, clock } = engine(on, { [LIST]: LISTED, '/plans/q3.md': Q3, [NOTES]: 'The notes.' })
    const toasts = toastsOf(on)
    await $.session.start(START)
    await show($, NOTES, 'Notes')
    const opens = seen.opens.length
    const ui = await $.ui.mount(band(15, 83))
    const before = await keysOf(ui)
    seen.duringOpen = async () => {
      seen.pane = ON_SCREEN
    }
    const pressed = ui.press({ key })
    await clock.advance(99)
    expect([await keysOf(ui), seen.opens.length]).toEqual([[], opens])
    await clock.advance(1)
    await pressed
    // Claude Code draws the pane above the prompt first, and then in the full window: the pane stays open.
    const above = await $.ui.mount(inline(true))
    expect(await above.find({ type: 'Markdown' })).toBeUndefined()
    await above.unmount()
    await clock.advance(50)
    const full = await $.ui.mount(fullPane(83))
    expect((await full.find({ type: 'Markdown' }))?.text).toBe(seen.files[path])
    await clock.advance(150)
    expect([seen.opens.slice(opens), toasts]).toEqual([[FULL], []])
    expect((await tabsNow($)).find(line => line.startsWith(title))).toBe(`${title} (in view)`)
    await full.unmount()
    seen.pane = WAITING
    await clock.advance(1000)
    expect((await keysOf(ui)).filter(one => one !== 'new to read')).toEqual(before.filter(one => one !== 'new to read'))
    await ui.unmount()
  })
}

test('Q3 R10: a full window that Claude Code puts above the prompt draws no text, goes back to the dock, and a notice says so', async ($, on) => {
  const { seen, clock } = engine(on, { [NOTES]: 'The notes.' }, true)
  const toasts = toastsOf(on)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  seen.pane = WAITING
  const ui = await $.ui.mount(band(15, 83))
  const pressed = ui.press({ key: 'new to read' })
  await clock.advance(100)
  await pressed
  const above = await $.ui.mount(inline(true))
  expect(await above.find({ type: 'Markdown' })).toBeUndefined()
  await above.unmount()
  await clock.advance(199)
  expect([seen.opens.at(-1), toasts]).toEqual([FULL, []])
  seen.pane = WAITING
  await clock.advance(1)
  expect([seen.opens.at(-1), toasts]).toEqual([DOCKED, ['Press again to open it']])
  seen.pane = WAITING
  await clock.advance(1000)
  expect([await tabsNow($), await lineOf(ui)]).toEqual([['Notes (unread)'], '• New to read: Notes  /sidecar'])
  await ui.unmount()
})

test('Q3 R11: a press on a row whose plan has a tab shows that tab with its title; a plan whose file is gone opens nothing, and a notice names it', async ($, on) => {
  const { seen, clock } = engine(on, { [LIST]: LISTED, '/plans/q3.md': Q3, [NOTES]: 'The notes.' }, true)
  const toasts = toastsOf(on)
  await $.session.start(START)
  await show($, '/plans/q3.md', 'Plan: The band')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(band(15, 115))
  const docked = await $.ui.mount(pane(60))
  const press = async () => {
    await ui.press({ key: 'plan /plans/q3.md' })
    await docked.drawn()
    await clock.advance(200)
  }
  await press()
  // The press is an act of the person: Notes, which was on the screen, is read too.
  expect(await tabsNow($)).toEqual(['Plan: The band (in view)', 'Notes'])
  await tabsCall($, { action: 'close', path: '/plans/q3.md' })
  // The list of the project has the title of the closed plan.
  await press()
  expect(await tabsNow($)).toEqual(['Notes', 'Plan: The band (in view)'])
  await tabsCall($, { action: 'close', path: '/plans/q3.md' })
  delete seen.files['/plans/q3.md']
  await press()
  expect([await tabsNow($), toasts]).toEqual([['Notes (in view)'], ['Sidecar: the file of "Plan: The band" is gone.']])
  await docked.unmount()
  await ui.unmount()
})

test('Q3 R8, R11: after `replaces`, a press on a row that still names the version before opens the new version, and the count of the tabs stays', async ($, on) => {
  const { seen, clock } = engine(on, { [LIST]: LISTED, '/plans/q3.md': Q3, '/plans/q3-2.md': 'The second round.' }, true)
  await $.session.start(START)
  await show($, '/plans/q3.md', 'Plan: Band')
  await $.tool.run({ tool: 'mcp__sidecar__show', tool_use_id: 'call', path: '/plans/q3-2.md', title: 'Plan: Band 2', replaces: '/plans/q3.md' } as never)
  expect(await tabsNow($)).toEqual(['Plan: Band 2 (in view, unread)'])
  const ui = await $.ui.mount(band(15, 115))
  await ui.press({ key: 'plan /plans/q3.md' })
  const docked = await $.ui.mount(pane(60))
  await docked.drawn()
  await clock.advance(200)
  expect([await tabsNow($), (await docked.find({ type: 'Markdown' }))?.text]).toEqual([['Plan: Band 2 (in view)'], seen.files['/plans/q3-2.md']])
  await docked.unmount()
  await ui.unmount()
})

test('Arrow and click: a row that names the version before keeps its arrow while the tab of the new version is open, also with the file of the version before gone', async ($, on) => {
  const { seen, clock } = engine(on, { [LIST]: '# L\n- [!] Q3 Band\n    plan: /plans/q3.md\n', '/plans/q3.md': Q3, '/plans/q3-2.md': 'The second round.' }, true)
  await $.session.start(START)
  await show($, '/plans/q3.md', 'Plan: Band')
  await $.tool.run({ tool: 'mcp__sidecar__show', tool_use_id: 'call', path: '/plans/q3-2.md', title: 'Plan: Band 2', replaces: '/plans/q3.md' } as never)
  delete seen.files['/plans/q3.md']
  await clock.advance(1000)
  const ui = await $.ui.mount(band(15, 115))
  const arrow = async () => (await ui.findAll({ type: 'Button' })).find(one => one.props.key === 'plan /plans/q3.md')?.text.endsWith(' ›')
  expect(await arrow()).toBe(true)
  const pressed = ui.press({ key: 'plan /plans/q3.md' })
  await clock.advance(200)
  await pressed
  expect(await tabsNow($)).toEqual(['Plan: Band 2 (in view)'])
  // With no tab of a version, the press opens nothing: no arrow.
  await tabsCall($, { action: 'close', path: '/plans/q3-2.md' })
  expect(await arrow()).toBe(false)
  await ui.unmount()
})

for (const [mark, state] of [['~', 'in progress'], ['!', 'that needs the person'], [' ', 'to do'], ['-', 'on hold'], ['x', 'that is done']] as const) {
  test(`Arrow and click: a press on a row ${state} opens its plan, and a press on a row of a list that names one plan opens that plan`, async ($, on) => {
    const { clock } = engine(on, {
      [LIST]: `# L\n- [${mark}] Q3 Band\n    plan: /plans/q3.md\n- [ ] Q4 Next\n`, '/plans/q3.md': '# Plan\n',
      [`${BAND}/one.md`]: '# One\nplan: /plans/one.md\n', '/plans/one.md': `## Tasks\n- [${mark}] T1\n- [ ] T2\n`,
    }, true)
    await $.session.start(START)
    const ui = await $.ui.mount(band(15, 115))
    const press = async (key: string) => {
      const pressed = ui.press({ key })
      await clock.advance(200)
      await pressed
    }
    await press('completed')
    const rows = (await ui.findAll({ type: 'Button' })).slice(1).map(one => [one.props.key, one.text.trim().split(/ {2,}/)[0], one.text.endsWith(' ›')])
    // A moving icon is below its button and not in it (icon.test.tsx).
    const glyph = { '~': '', '!': '', ' ': '□ ', '-': '– ', x: '✓ ' }[mark]
    // Two rows of one plan have two keys.
    expect(rows).toEqual([
      ['plan /plans/one.md', `${glyph}T1`, true], ['plan /plans/one.md 1', '□ T2', true], ['plan /plans/q3.md', `${glyph}Q3 Band`, true],
    ])
    await press('plan /plans/q3.md')
    await press('plan /plans/one.md 1')
    expect((await tabsNow($)).map(tab => tab.replace(/ \(.*/, ''))).toEqual(['Plan: Q3 Band', 'Plan: One'])
    await ui.unmount()
  })
}

test('Q3 R10: /sidecar opens the document that the line names, and the action open_pane opens it and leaves it unread', async ($, on) => {
  const { seen, clock } = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, true)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // The end of the open reads the document that the person opened.
  const sidecar = async (columns: number) => {
    await $.command.run(command(columns))
    const drawn = await $.ui.mount(columns < 110 ? fullPane(columns) : pane(60))
    await drawn.drawn()
    await clock.advance(200)
    await drawn.unmount()
  }
  await sidecar(120)
  // Notes was in view: it is read. Plan is the document that the line names now.
  expect(await tabsNow($)).toEqual(['Plan (unread)', 'Notes (in view)'])
  await tabsCall($, { action: 'close_pane' })
  const ui = await $.ui.mount(band(15, 83))
  expect(await lineOf(ui)).toBe('• New to read: Plan  /sidecar')
  await tabsCall($, { action: 'open_pane' })
  expect(await tabsNow($)).toEqual(['Plan (in view, unread)', 'Notes'])
  await tabsCall($, { action: 'close_pane' })
  await sidecar(80)
  expect([seen.opens.at(-1), await tabsNow($)]).toEqual([FULL, ['Plan (in view)', 'Notes']])
  await ui.unmount()
})

test('Keyboard: a press on "Show completed" reads the document on the screen, and gives the keys back to the prompt: for 100 ms the band has no button', async ($, on) => {
  const { clock } = engine(on, { [LIST]: '# L\n- [x] Q4 One\n- [ ] Q5 Two\n    plan: /plans/q3.md\n', '/plans/q3.md': Q3, [NOTES]: 'The notes.' }, true)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const docked = await $.ui.mount(pane(60))
  await docked.drawn()
  const ui = await $.ui.mount(band(15, 115))
  const keys = ['completed', 'plan /plans/q3.md']
  expect([await tabsNow($), await keysOf(ui)]).toEqual([['Notes (in view, unread)'], keys])
  const pressed = ui.press({ key: 'completed' })
  await clock.advance(99)
  // The control and the rows stay, as text.
  const label = async () => (await ui.findAll({ type: 'Text' })).some(one => one.text === '▾ Hide completed')
  expect([await keysOf(ui), await label()]).toEqual([[], true])
  await clock.advance(1)
  await pressed
  expect([await tabsNow($), await keysOf(ui), await label()]).toEqual([['Notes (in view)'], keys, true])
  await ui.unmount()
  await docked.unmount()
})

test('Keyboard: a press on "Show completed" reads the document that was on the screen at the press, also while the store is slow', async ($, on) => {
  const { seen, clock } = engine(on, { [LIST]: '# L\n- [x] One\n- [ ] Two\n', [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, true)
  let release = () => {}
  seen.duringSet = async key => {
    if (key === 'show completed') await new Promise<void>(resolve => (release = resolve))
  }
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  const docked = await $.ui.mount(pane(60))
  await docked.drawn()
  const ui = await $.ui.mount(band(15, 115))
  const pressed = ui.press({ key: 'completed' })
  await clock.advance(100)
  // A new document comes on the screen before the store has the choice.
  await show($, NOTES, 'Notes')
  await docked.drawn()
  release()
  await clock.advance(100)
  await pressed
  expect(await tabsNow($)).toEqual(['Plan', 'Notes (in view, unread)'])
  await ui.unmount()
  await docked.unmount()
})

// An open by the person belongs to one document in one delivery.

for (const [name, path, title, after] of [
  ['a different document', PLAN, 'Plan', ['Notes (unread)', 'Plan (in view, unread)']],
  ['the same document', NOTES, 'Notes', ['Notes (in view, unread)']],
] as const) {
  test(`Q3 R6: a show of ${name} before the end of /sidecar stays unread`, async ($, on) => {
    const { clock } = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, true)
    await $.session.start(START)
    await show($, NOTES, 'Notes')
    await tabsCall($, { action: 'close_pane' })
    await $.command.run(command(120))
    const docked = await $.ui.mount(pane(60))
    await docked.drawn()
    await clock.advance(100)
    await show($, path, title)
    await docked.drawn()
    await clock.advance(100)
    expect(await tabsNow($)).toEqual(after)
    await docked.unmount()
  })
}

test('Q3 R11: a close of the tab in the 100 ms after its press in the band opens nothing and reads nothing', async ($, on) => {
  const { seen, clock } = engine(on, { [LIST]: LISTED, '/plans/q3.md': Q3, [NOTES]: 'The notes.' })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await show($, '/plans/q3.md', 'Plan: Band')
  const opens = seen.opens.length
  const ui = await $.ui.mount(band(15, 83))
  const keys = await keysOf(ui)
  const pressed = ui.press({ key: 'plan /plans/q3.md' })
  await clock.advance(50)
  await tabsCall($, { action: 'close', path: '/plans/q3.md' })
  await clock.advance(50)
  await pressed
  await clock.advance(200)
  expect([seen.opens.length, await tabsNow($), await keysOf(ui)]).toEqual([opens, ['Notes (unread)'], keys])
  await ui.unmount()
})

test('Q3 R10: while /band hides the band or the person collapses it, /sidecar opens the tab that was in view', async ($, on) => {
  const { clock } = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, true)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const sidecar = async () => {
    await $.command.run(command(120))
    const docked = await $.ui.mount(pane(60))
    await docked.drawn()
    await clock.advance(200)
    await docked.unmount()
    return tabsNow($)
  }
  expect(await sidecar()).toEqual(['Plan (unread)', 'Notes (in view)'])
  for (const isCollapsed of [false, true]) {
    await tabsCall($, { action: 'close_pane' })
    const ui = await $.ui.mount(band(15, 115, { isCollapsed }))
    await ui.drawn()
    if (!isCollapsed) await runBand($)
    await ui.unmount()
    expect(await sidecar()).toEqual(['Plan (unread)', 'Notes (in view)'])
    if (!isCollapsed) {
      await tabsCall($, { action: 'close_pane' })
      const shown = await $.ui.mount(band(15, 115))
      await shown.drawn()
      await runBand($)
      await shown.unmount()
    }
  }
})

// The restarts, and a close of the pane beside the chat.

test('review 2-9: on the main screen a continued conversation with the pane open keeps the pane closed, and the band has the line', async ($, on) => {
  const { seen, clock } = engine(on, { [NOTES]: 'The notes.' }, true)
  resumable(on)
  await show($, NOTES, 'Notes')
  await $.session.start(START)
  const seat = await $.ui.mount({ ...inline(false), viewport: { columns: 150, rows: 40, isFullscreen: false } } as never)
  expect(await seat.find({ type: 'Markdown' })).toBeUndefined()
  await seat.unmount()
  await clock.advance(0)
  expect(seen.pane).toBeUndefined()
  const ui = await $.ui.mount(band(15, 145, {}, false))
  expect([await lineOf(ui), await textsOf(ui)]).toEqual(['• New to read: Notes  /sidecar', []])
  await ui.unmount()
})

test('review 2-10: with no screen, list with no tab gives no instructions for a person', async ($, on) => {
  engine(on, {})
  await $.session.start({ ...START, isInteractive: false })
  expect((await tabsCall($, { action: 'list' })).result).toBe('No person sees this session: it has no screen. No tab is open.')
})

test('Q3 R1, R2, R7: after close_pane the band has the task list and the line, also on a narrow terminal, and a restart opens no pane', async ($, on) => {
  const { seen } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
  resumable(on)
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  expect((await tabsCall($, { action: 'close_pane' })).result).toBe('The pane is closed. The band above the prompt has the line "New to read: Plan". The tabs stay.')
  const opens = seen.opens.length
  for (const columns of [115, 83]) {
    const ui = await $.ui.mount(band(15, columns))
    expect([await hasTasks(ui), await lineOf(ui), await textsOf(ui)]).toEqual([true, '• New to read: Plan  /sidecar', []])
    await ui.unmount()
  }
  await $.session.start(START)
  expect([seen.pane, seen.opens.length]).toEqual([undefined, opens])
})

for (const [name, open] of [
  ['/sidecar', ($: Engine) => $.command.run(command(120))],
  ['open_pane', ($: Engine) => tabsCall($, { action: 'open_pane' })],
  ['show', ($: Engine) => show($, PLAN, 'Plan')],
] as [string, ($: Engine) => Promise<unknown>][]) {
  test(`Q3 R3: ${name} after a close opens the pane`, async ($, on) => {
    const { seen } = engine(on, { [PLAN]: 'The plan.', [LIST]: TASKS }, true)
    await $.session.start(START)
    await show($, PLAN, 'Plan')
    await tabsCall($, { action: 'close_pane' })
    await open($)
    expect(seen.pane).toEqual(ON_SCREEN)
  })
}

// The tests below call the modules with a stand-in `$`: the test kit raises no close by the person, binds no conversation at
// a load, and draws again before each press. `hold` holds the next read of a file until the test opens it.
function standInEngine(files: Record<string, string>) {
  const store = new Map<string, unknown>()
  let gate: { path: string; opened: Promise<void>; arrive: () => void } | undefined
  const waitPoint = () => {
    let open = () => {}
    let arrive = () => {}
    const arrived = new Promise<void>(resolve => (arrive = resolve))
    const opened = new Promise<void>(resolve => (open = resolve))
    return { opened, arrive, release: Object.assign(() => open(), { arrived }) }
  }
  const hold = (path: string) => {
    const { release, ...point } = waitPoint()
    gate = { path, ...point }
    return release
  }
  // The wait of a press on a narrow terminal, with an empty prompt.
  const sleep = waitPoint()
  const timers: (() => unknown)[] = []
  const scrolls: unknown[] = []
  // The moves of the band since the last call, after the work of the clock.
  const moves = async () => {
    for (const run of timers.splice(0)) await run()
    return scrolls.splice(0)
  }
  const $ = {
    state: {
      get: async (ref: { key: string }) => (store.has(ref.key) ? { value: store.get(ref.key), version: 1 } : { value: undefined, version: 0 }),
      set: async (ref: { key: string }, value: unknown) => {
        store.set(ref.key, value)
        return { isSet: true, version: 2 }
      },
    },
    store: { get: async (_: string, options?: object) => (options ? { value: undefined, version: 0 } : undefined), set: async () => ({ isSet: true }) },
    ui: {
      resolve: () => ({ Box: 'Box', Button: 'Button', Text: 'Text' }), invalidate: () => {}, toast: () => {},
      panes: async () => [] as unknown[], open: async () => ({ isPlaced: false }), close: async () => ({}), scroll: async (args: unknown) => void scrolls.push(args),
    },
    clock: { after: (_: number, run: () => unknown) => void timers.push(run), every: () => {}, now: () => 0, sleep: () => (sleep.arrive(), sleep.opened) },
    prompt: { read: async () => ({ text: '' }) },
    fs: {
      read: async (path: string) => {
        const held = gate
        const text = files[path]
        if (held?.path === path) {
          gate = undefined
          held.arrive()
          await held.opened
        }
        return text ?? Promise.reject(new Error('ENOENT'))
      },
      list: async (folder: string) => Object.keys(files).filter(path => path.startsWith(`${folder}/`)).map(path => ({ name: path.slice(folder.length + 1), kind: 'file' })),
    },
    session: { info: async () => ({ transcriptPath: TRANSCRIPT, scratchpadDir: DIR }) },
  }
  return { $: $ as never, ui: $.ui as Record<string, unknown>, state: $.state, prompt: $.prompt, store, hold, asleep: sleep.release, moves }
}
type StandIn = ReturnType<typeof standInEngine>

// Open the tab `path` as a show does.
const showIn = (engine: StandIn, path: string, title: string, text: string) =>
  openTab(engine.$, path, title, text, list => (list.some(one => one.path === path) ? list : [...list, { path, title }]))

// The band has the line "New to read" at an open.
const LINE = async () => ({ isHidden: false, isCollapsed: false })

// The hooks of the mod, by event.
function hooksOf() {
  const hooks: Record<string, (...all: unknown[]) => Promise<unknown>> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event] ??= rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  return hooks
}
// The opens of the pane at the next restart.
async function opensAtRestart(engine: StandIn) {
  let count = 0
  engine.ui.open = async () => {
    count += 1
    return { isPlaced: true }
  }
  await restore(engine.$)
  return count
}

test('Q3 R1, R5: the X of the docked pane keeps the pane closed also after a load; Escape in the full window does not', async () => {
  const hooks = hooksOf()
  for (const [isFull, opens] of [[false, 0], [true, 1]] as const) {
    const engine = standInEngine({ [NOTES]: 'The notes.' })
    await showIn(engine, NOTES, 'Notes', 'The notes.')
    await openByPerson(engine.$, isFull, LINE)
    engine.ui.panes = async () => [{ id: 'sidecar', ...ON_SCREEN }]
    await hooks['ui.close']?.(engine.$, { id: 'sidecar', origin: { kind: 'person' } }, () => ({}))
    engine.ui.panes = async () => []
    expect(engine.store.get('open')).toBe(false)
    await hooks['session.load']?.(engine.$, {}, async () => {
      engine.store.set('open', true)
      return {}
    })
    expect(await opensAtRestart(engine)).toBe(opens)
  }
})

// Both conversations kept their pane open. `opens`: the opens of the pane at the next restart of the resumed conversation.
for (const [name, isOpen, before, after, opens] of [
  ['Q3 R4: /resume with an open pane to a conversation whose pane was closed: a restart opens the pane', true, false, true, 1],
  ['Q3 R7: /resume after a close to a conversation whose pane was not closed: a restart opens no pane', false, true, false, 0],
  ['Q3 R7: /resume with no close to a conversation whose pane was not closed: a restart opens the pane', false, false, false, 1],
] as const) {
  test(name, async () => {
    const engine = standInEngine({ [NOTES]: 'The notes.' })
    if (isOpen) engine.ui.panes = async () => [{ id: 'sidecar', ...WAITING }]
    await showIn(engine, NOTES, 'Notes', 'The notes.')
    engine.store.set('dismissed', before)
    await hooksOf()['session.load']?.(engine.$, {}, async () => {
      engine.store.set('dismissed', after)
      engine.store.set('open', true)
      return {}
    })
    expect(await opensAtRestart(engine)).toBe(opens)
  })
}

test('review 9: a press on a row opens the plan that the band drew, also after a read changed the order of the lists', async () => {
  const files: Record<string, string> = { '/plans/b.md': 'B', '/plans/c.md': 'C' }
  for (const name of ['b', 'c']) files[`${BAND}/${name}.md`] = `# ${name}\n- [ ] row\n    plan: /plans/${name}.md\n`
  const engine = standInEngine(files)
  await refreshBand(engine.$)
  const opened: string[] = []
  const tree = await drawBand(engine.$, band(15, 83) as never, (() => ({ type: 'Box' })) as never, { tabs: [], isBare: false, leave: async () => {}, open: async doc => void opened.push(doc.path) })
  files[`${BAND}/a.md`] = '# a\n- [ ] row\n'
  await refreshBand(engine.$)
  await elementsOf(tree).find(one => one.props?.key === 'plan /plans/c.md')?.onPress?.()
  expect(opened).toEqual(['/plans/c.md'])
})

// Each element of a tree, in document order.
function elementsOf(node: unknown): { props?: Record<string, unknown>; onPress?: () => Promise<void> }[] {
  if (!node || typeof node !== 'object') return []
  const element = node as { props?: Record<string, unknown>; children?: unknown[] }
  const children = element.children ?? (element.props?.children as unknown[] | undefined) ?? []
  return [element, ...(Array.isArray(children) ? children : [children]).flatMap(elementsOf)]
}

test('Q3 R10: the band moves to its end when the line comes, and not at a later draw; while the band is collapsed, the move waits', async () => {
  const engine = standInEngine({ [LIST]: TASKS })
  await refreshBand(engine.$)
  const doc = { path: NOTES, title: 'Notes', unread: 1 }
  // The moves that a draw asks for. They go out after the draw.
  const movesOf = async (unread: typeof doc | undefined, props: Record<string, unknown> = {}) => {
    await drawBand(engine.$, band(15, 83, props) as never, (() => ({ type: 'Box' })) as never, { tabs: [doc], unread, isBare: false, leave: async () => {}, open: async () => {} })
    return engine.moves()
  }
  const TO_END = { to: 'end', in: 'above-prompt' }
  expect(await movesOf(undefined)).toEqual([])
  expect(await movesOf(doc, { isCollapsed: true })).toEqual([])
  expect(await movesOf(doc)).toEqual([TO_END])
  expect(await movesOf(doc)).toEqual([])
  expect(await movesOf(undefined)).toEqual([])
  expect(await movesOf(doc)).toEqual([TO_END])
})

test('review 2-6: a close of a tab during the read of its press leaves the document in view', async () => {
  const engine = standInEngine({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await showIn(engine, NOTES, 'Notes', 'The notes.')
  await showIn(engine, PLAN, 'Plan', 'The plan.')
  const open = engine.hold(NOTES)
  const pressed = selectTab(engine.$, NOTES)
  await open.arrived
  await close(engine.$, NOTES)
  open()
  await pressed
  expect([await readShown(engine.$), (await readDocs(engine.$)).map(one => one.path)]).toEqual([PLAN, [PLAN]])
})

// Two unread tabs with the pane on the screen, and an open of the newer one that waits for its file. `opens` are the opens of the pane.
async function heldOpen(open: (engine: StandIn) => Promise<unknown>) {
  const engine = standInEngine({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const opens: unknown[] = []
  engine.ui.open = async (args: unknown) => ({ isPlaced: opens.push(args) > 0 })
  engine.ui.panes = async () => [{ id: 'sidecar', ...ON_SCREEN }]
  for (const [path, title, text] of [[PLAN, 'Plan', 'The plan.'], [NOTES, 'Notes', 'The notes.']] as const) {
    await openTab(engine.$, path, title, text, list => shownTabIn(list, { path, title }))
  }
  const release = engine.hold(NOTES)
  const opened = open(engine)
  await release.arrived
  return {
    engine, opens,
    end: async () => {
      release()
      await opened
      await engine.moves()
      return { tabs: (await readDocs(engine.$)).map(one => [one.path, one.unread]), shown: await readShown(engine.$), opens: opens.length }
    },
  }
}

for (const [name, open] of [
  ['/sidecar', engine => {
    engine.ui.panes = async () => []
    const opened = openByPerson(engine.$, false, LINE)
    engine.ui.panes = async () => [{ id: 'sidecar', ...ON_SCREEN }]
    return opened
  }],
  ['a press on a tab', engine => selectTab(engine.$, NOTES)],
] as [string, (engine: StandIn) => Promise<unknown>][]) {
  test(`Q3 R6: a close of the tab during the read of its file by ${name} reads no other tab and opens nothing`, async () => {
    const { engine, end } = await heldOpen(open)
    await close(engine.$, NOTES)
    expect(await end()).toEqual({ tabs: [[PLAN, 1]], shown: PLAN, opens: 0 })
  })

  test(`Q3 R6: a new show of the document during the read of its file by ${name} stays unread`, async () => {
    const { engine, end } = await heldOpen(open)
    await openTab(engine.$, NOTES, 'Notes', 'The notes.', list => shownTabIn(list, { path: NOTES, title: 'Notes' }))
    expect((await end()).tabs).toEqual([[PLAN, 1], [NOTES, 3]])
  })

  test(`Q3 R6: a close of the pane during the read of the file by ${name} leaves the pane closed and the tab unread`, async () => {
    const { engine, end } = await heldOpen(open)
    await hooksOf()['ui.close']?.(engine.$, { id: 'sidecar', origin: { kind: 'person' } }, () => ({}))
    expect(await end()).toEqual({ tabs: [[PLAN, 1], [NOTES, 2]], shown: NOTES, opens: 0 })
    expect([engine.store.get('open'), engine.store.get('dismissed')]).toEqual([false, true])
  })
}

test('Q3 R6: a show of a closed document during the read of its file by a press in the "+" list stays unread', async () => {
  const engine = standInEngine({ [NOTES]: 'The notes.' })
  engine.ui.panes = async () => [{ id: 'sidecar', ...ON_SCREEN }]
  await updateChoices(engine.$, () => [{ path: NOTES, title: 'Notes', shown: 0 }])
  const release = engine.hold(NOTES)
  const opened = choose(engine.$, NOTES)
  await release.arrived
  await openTab(engine.$, NOTES, 'The new title', 'The notes.', list => shownTabIn(list, { path: NOTES, title: 'The new title' }))
  release()
  await opened
  await engine.moves()
  expect((await readDocs(engine.$)).map(one => [one.title, one.unread])).toEqual([['The new title', 1]])
})

// The pane is on the screen, and `opens` are its opens. The documents `docs` came with a show each, the newest last.
async function engineWith(files: Record<string, string>, docs: { path: string; title: string }[]) {
  const engine = standInEngine(files)
  const opens: unknown[] = []
  engine.ui.open = async (args: unknown) => ({ isPlaced: opens.push(args) > 0 })
  engine.ui.panes = async () => [{ id: 'sidecar', ...ON_SCREEN }]
  for (const doc of docs) await openTab(engine.$, doc.path, doc.title, files[doc.path] as string, list => shownTabIn(list, doc))
  return { engine, opens }
}
const [PLAN_DOC, NOTES_DOC] = [{ path: PLAN, title: 'Plan' }, { path: NOTES, title: 'Notes' }]
const closePane = (engine: StandIn) => hooksOf()['ui.close']?.(engine.$, { id: 'sidecar', origin: { kind: 'person' } }, () => ({}))

for (const [name, act, tabs] of [
  ['a close of the document', (engine: StandIn) => close(engine.$, NOTES), [{ ...PLAN_DOC, unread: 1 }]],
  ['a close of the pane', closePane, [{ ...PLAN_DOC, unread: 1 }, { ...NOTES_DOC, unread: 2 }]],
] as const) {
  test(`Q3 R1, R6: ${name} while /sidecar looks for its document ends the open`, async () => {
    const { engine, opens } = await engineWith({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, [PLAN_DOC, NOTES_DOC])
    let arrive = () => {}
    let release = () => {}
    const arrived = new Promise<void>(resolve => (arrive = resolve))
    const released = new Promise<void>(resolve => (release = resolve))
    engine.ui.panes = async () => {
      arrive()
      await released
      return []
    }
    const opened = openByPerson(engine.$, false, LINE)
    await arrived
    engine.ui.panes = async () => []
    await act(engine)
    release()
    await opened
    await engine.moves()
    expect([opens.length, await readDocs(engine.$)]).toEqual([0, tabs])
  })
}

// The close comes directly after the press: the open did not get an answer from Claude Code yet.
for (const [name, open] of [
  ['/sidecar', async engine => openByPerson(engine.$, false, LINE)],
  ['a press on the line', async engine => {
    const docs = { tabs: [], unread: { ...NOTES_DOC, unread: 2 }, isBare: false, leave: async () => {}, open: (doc: typeof NOTES_DOC) => openFromBand(engine.$, doc, 120) }
    const tree = await drawBand(engine.$, band(15, 120) as never, (() => ({ type: 'Box' })) as never, docs)
    return elementsOf(tree).find(one => one.props?.key === 'new to read')?.onPress
  }],
] as [string, (engine: StandIn) => Promise<unknown>][]) {
  test(`Q3 R1, R6: a close of the pane directly after ${name} ends the open`, async () => {
    const { engine, opens } = await engineWith({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, [PLAN_DOC, NOTES_DOC])
    const press = name === '/sidecar' ? () => open(engine) : ((await open(engine)) as () => Promise<void>)
    const pressed = press()
    await closePane(engine)
    await pressed
    await engine.moves()
    expect([opens.length, engine.store.get('open'), (await readDocs(engine.$)).map(one => one.unread)]).toEqual([0, false, [1, 2]])
  })
}

test('Q3 R6: a press that fails does not end a newer press', async () => {
  const { engine, opens } = await engineWith({ [PLAN]: 'The plan.' }, [PLAN_DOC])
  const missing = engine.hold(NOTES)
  const first = openFromBand(engine.$, NOTES_DOC, 120)
  await missing.arrived
  const good = engine.hold(PLAN)
  const second = openFromBand(engine.$, PLAN_DOC, 120)
  await good.arrived
  missing()
  await first
  good()
  await second
  await engine.moves()
  expect([opens.length, await readDocs(engine.$)]).toEqual([1, [PLAN_DOC]])
})

test('Q3 R1: on a narrow terminal, a press that ends late leaves the band of a newer press with no button', async () => {
  const { engine } = await engineWith({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, [PLAN_DOC])
  engine.ui.panes = async () => []
  const late = engine.hold(NOTES)
  const first = openFromBand(engine.$, NOTES_DOC, 90)
  await late.arrived
  const second = openFromBand(engine.$, PLAN_DOC, 90)
  await engine.asleep.arrived
  late()
  await first
  expect(bandDrawing.isBare).toBe(true)
  engine.asleep()
  await second
  expect(bandDrawing.isBare).toBe(false)
})

test('Q3 R1: a press with a draft that ends late does not end a newer /sidecar', async () => {
  const { engine, opens } = await engineWith({ [PLAN]: 'The plan.' }, [PLAN_DOC])
  engine.ui.panes = async () => []
  let answer = (_: { text: string }) => {}
  let arrive = () => {}
  const arrived = new Promise<void>(resolve => (arrive = resolve))
  engine.prompt.read = () => {
    arrive()
    return new Promise(resolve => (answer = resolve))
  }
  const pressed = openFromBand(engine.$, PLAN_DOC, 90)
  await arrived
  const release = engine.hold(PLAN)
  const opened = openByPerson(engine.$, true, LINE)
  await release.arrived
  answer({ text: 'a draft' })
  await pressed
  release()
  await opened
  expect(opens).toEqual([FULL])
})

test('Q3 R1: a close of the pane ends an open before the answer of Claude Code to the close, and during the writes of the open', async () => {
  const { engine, opens } = await engineWith({ [PLAN]: 'The plan.' }, [PLAN_DOC])
  const release = engine.hold(PLAN)
  const opened = openByPerson(engine.$, false, LINE)
  await release.arrived
  let answer = (_: unknown[]) => {}
  engine.ui.panes = () => new Promise(resolve => (answer = resolve))
  const closed = closePane(engine)
  release()
  await opened
  expect(opens).toEqual([])
  engine.ui.panes = async () => [{ id: 'sidecar', ...ON_SCREEN }]
  answer([])
  await closed
  const set = engine.state.set
  engine.state.set = async (ref, value) => {
    const isSet = await set(ref, value)
    if (ref.key === 'open' && value === true) await closePane(engine)
    return isSet
  }
  await openByPerson(engine.$, false, LINE)
  expect([opens, engine.store.get('open')]).toEqual([[], false])
})

test('Q3 R8: a press on a closed plan that a new version replaces during the read of its file opens the new version', async () => {
  const { engine, opens } = await engineWith({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, [])
  const release = engine.hold(PLAN)
  const pressed = openFromBand(engine.$, PLAN_DOC, 120)
  await release.arrived
  await openTab(engine.$, NOTES, 'Notes', 'The notes.', list => shownTabIn(list, NOTES_DOC, { path: PLAN, isReadable: true }))
  release()
  await pressed
  await engine.moves()
  expect([opens.length, await readShown(engine.$), await readDocs(engine.$)]).toEqual([1, NOTES, [{ ...NOTES_DOC, unread: 1, versions: [PLAN] }]])
})

// Two rounds of a document, both in the "+" list, and a third one that `third` shows.
async function twoRounds() {
  const THIRD_DOC = { path: '/d/third.md', title: 'Third' }
  const { engine, opens } = await engineWith({ [PLAN]: 'Round one.', [NOTES]: 'Round two.', [THIRD_DOC.path]: 'Round three.' }, [PLAN_DOC])
  await openTab(engine.$, NOTES, 'Notes', 'Round two.', list => shownTabIn(list, NOTES_DOC, { path: PLAN, isReadable: true }))
  await updateChoices(engine.$, () => [{ ...NOTES_DOC, shown: 1 }, { ...PLAN_DOC, shown: 0 }])
  // A choice has the list in view: a close of the last tab then keeps the pane open.
  const chooseFirst = async () => {
    await updatePicking(engine.$, () => true)
    await choose(engine.$, PLAN)
  }
  const third = () => openTab(engine.$, THIRD_DOC.path, 'Third', 'Round three.', list => shownTabIn(list, THIRD_DOC, { path: NOTES, isReadable: true }))
  const marks = async () => [await readShown(engine.$), (await readDocs(engine.$)).map(one => [one.title, one.unread])]
  return { engine, opens, chooseFirst, third, marks }
}

test('Q3 R8: a choice of an earlier round in the "+" list opens that round, and the newer round stays unread', async () => {
  const { engine, chooseFirst, marks } = await twoRounds()
  await chooseFirst()
  expect(await marks()).toEqual([PLAN, [['Notes', 2], ['Plan', undefined]]])
  expect((await readTexts(engine.$))[PLAN]).toBe('Round one.')
})

for (const [name, act, tabs] of [
  ['a third round', rounds => rounds.third(), [['Third', 3], ['Plan', undefined]]],
  ['a close of the newer round', rounds => close(rounds.engine.$, NOTES), [['Plan', undefined]]],
] as [string, (rounds: Awaited<ReturnType<typeof twoRounds>>) => Promise<unknown>, unknown[]][]) {
  test(`Q3 R8: ${name} during a choice of an earlier round in the "+" list does not change the choice`, async () => {
    const rounds = await twoRounds()
    const release = rounds.engine.hold(PLAN)
    const chosen = rounds.chooseFirst()
    await release.arrived
    await act(rounds)
    release()
    await chosen
    expect(await rounds.marks()).toEqual([PLAN, tabs])
  })
}

test('Q3 R8, R11: a press on a row that names an earlier round opens the newest round of the press, and reads it; a round that comes during the press stays unread', async () => {
  const { engine, opens, third, marks } = await twoRounds()
  await openFromBand(engine.$, PLAN_DOC, 120)
  await engine.moves()
  expect([opens.length, await marks()]).toEqual([1, [NOTES, [['Notes', undefined]]]])
  const release = engine.hold(NOTES)
  const pressed = openFromBand(engine.$, PLAN_DOC, 120)
  await release.arrived
  await third()
  release()
  await pressed
  await engine.moves()
  expect(await marks()).toEqual(['/d/third.md', [['Third', 1]]])
})

for (const [name, open] of [
  ['a press on a tab', engine => selectTab(engine.$, NOTES)],
  ['a press in the band', engine => openFromBand(engine.$, NOTES_DOC, 120)],
] as [string, (engine: StandIn) => Promise<unknown>][]) {
  test(`Q3 R6: a show of a different document during the read of ${name} leaves the pressed document read`, async () => {
    const { engine, end } = await heldOpen(async engine => {
      await selectTab(engine.$, PLAN)
      await open(engine)
    })
    await openTab(engine.$, '/d/other.md', 'Other', 'New.', list => shownTabIn(list, { path: '/d/other.md', title: 'Other' }))
    const { shown, tabs } = await end()
    expect([shown, tabs]).toEqual([NOTES, [[PLAN, undefined], [NOTES, undefined], ['/d/other.md', 3]]])
  })
}

test('Q3 R8: a close of the document during a press on a row with its version before ends the open', async () => {
  const { engine, opens } = await engineWith({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, [])
  await openTab(engine.$, NOTES, 'Notes', 'The notes.', list => shownTabIn(list, NOTES_DOC, { path: PLAN, isReadable: true }))
  engine.ui.panes = async () => []
  const pressed = openFromBand(engine.$, PLAN_DOC, 90)
  await engine.asleep.arrived
  await close(engine.$, NOTES)
  engine.asleep()
  await pressed
  await engine.moves()
  expect([opens.length, await readDocs(engine.$)]).toEqual([0, []])
})

test('Q3 R6: a show of a rewritten document during the read of its file by a press keeps the new text', async () => {
  const files = { [PLAN]: 'The plan.', [NOTES]: 'The old notes.' }
  const { engine } = await engineWith(files, [NOTES_DOC, PLAN_DOC])
  files[NOTES] = 'The notes before the last write.'
  const release = engine.hold(NOTES)
  const pressed = selectTab(engine.$, NOTES)
  await release.arrived
  files[NOTES] = 'The new notes.'
  await openTab(engine.$, NOTES, 'Notes', 'The new notes.', list => shownTabIn(list, NOTES_DOC))
  release()
  await pressed
  expect([(await readTexts(engine.$))[NOTES], (await readDocs(engine.$))[0]?.unread]).toEqual(['The new notes.', 3])
})

test('Q3 R7: /clear during the read of a press in the "+" list opens no tab in the new conversation', async () => {
  const { engine } = await engineWith({ [NOTES]: 'The notes.' }, [])
  await updateChoices(engine.$, () => [{ ...NOTES_DOC, shown: 0 }])
  const release = engine.hold(NOTES)
  const pressed = choose(engine.$, NOTES)
  await release.arrived
  await hooksOf()['session.load']?.(engine.$, {}, async () => ({}))
  release()
  await pressed
  expect(await readDocs(engine.$)).toEqual([])
})

test('Q3 R1: a close of the pane while Claude Code opens it for /sidecar stays', async () => {
  const engine = standInEngine({ [NOTES]: 'The notes.' })
  await showIn(engine, NOTES, 'Notes', 'The notes.')
  engine.ui.open = async () => {
    await hooksOf()['ui.close']?.(engine.$, { id: 'sidecar', origin: { kind: 'person' } }, () => ({}))
    return { isPlaced: true }
  }
  await openByPerson(engine.$, false, LINE)
  await engine.moves()
  expect(engine.store.get('open')).toBe(false)
})

test('review 3-9: view of a tab that closes during the read of its file says that the tab is not in view', async () => {
  const engine = standInEngine({ [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await showIn(engine, NOTES, 'Notes', 'The notes.')
  await showIn(engine, PLAN, 'Plan', 'The plan.')
  await select(engine.$, NOTES)
  const open = engine.hold(PLAN)
  const viewed = runAction(engine.$, { action: 'view', path: PLAN } as never, async () => ({}) as never)
  await open.arrived
  await close(engine.$, PLAN)
  open()
  expect(await viewed).toBe(`The tab ${PLAN} closed during the call: it is not in view. Call the action \`list\` for the open tabs.`)
})

test('review 2-8: the parts of a plan give the first line after the section "## Tasks"', () => {
  const plan = '# Plan\n\n## Tasks\n\n- [ ] One\n\n## After\n\nEnd.'
  expect(planParts(plan)?.end).toBe(6)
})

test('review 3, check of review 2-8: the parts of a long plan come from one scan of the plan', () => {
  const headings = Array.from({ length: 2000 }, (_, at) => `## Part ${at}\n\nText ${at}.`).join('\n\n')
  const plan = `# Plan: Long\n\n## Tasks\n\n- [ ] One\n\n${headings}`
  const start = performance.now()
  const parts = documentParts('Plan: Long', plan)
  expect([parts.length > 2000, performance.now() - start < 1000]).toEqual([true, true])
})

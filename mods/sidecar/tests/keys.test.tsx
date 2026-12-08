import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { FOLDER, PLAN, NOTES, pane, show, command, engine, partsOf, topOf, labelsOf, pressAt, press, START, THIRD, inView, resumable, rowsOf, pressRow, HOUR, fullPane, ring, stopKey, markedOf, rowsWithKeys, titleX, ringToTabs, docsOf } from './helpers'
import type { Mount } from './helpers'

// Waits until the work of each post before it has ended. The mod handles the posts one at a time, and it ignores this
// post, so the post ends after that work. The kit ends an act early when a hook of the test reads the drawing during
// the work of the act, so a read right after a press can see the middle of the press work.
async function settled(ui: Mount) {
  await (ui as unknown as { post: (data: object, scope: { in: string }) => Promise<void> }).post({}, { in: 'tab-row' })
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
  // The search field, the header row and the line, then 20 rows of 3 lines: 63 rows. The window shows 15 rows.
  await ui.post({ rows: 63 }, { in: 'pane-ruler' })
  // The first key puts the keys on row 0. (Up on row 0 goes to the search field.)
  await ring($, 'keys-rows')
  await stopKey(ui, 'left', 'keys-rows')
  expect(await topOf(ui)).toBe(0)
  // Row 4 is on rows 15 to 17: the first row in view is 3.
  for (let step = 0; step < 4; step++) await stopKey(ui, 'down', 'keys-rows')
  expect(await topOf(ui)).toBe(3)
  // Row 7 is on rows 24 to 26.
  for (let step = 0; step < 3; step++) await stopKey(ui, 'down', 'keys-rows')
  expect(await topOf(ui)).toBe(12)
  // Up to row 1, on rows 6 to 8.
  for (let step = 0; step < 6; step++) await stopKey(ui, 'up', 'keys-rows')
  expect(await topOf(ui)).toBe(6)
  // A row in view does not move the list.
  await stopKey(ui, 'down', 'keys-rows')
  expect(await topOf(ui)).toBe(6)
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
  await ui.post({ rows: 63 }, { in: 'pane-ruler' })
  await ui.post({ top: 20 }, { in: 'pane-bar' })
  expect(await topOf(ui)).toBe(20)
  // Row 0 is on rows 3 to 5, below the search field, the header and the line.
  await ring($, 'keys-rows')
  expect(await topOf(ui)).toBe(3)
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
  // A click on "+": the keys go to the search field (Claude Code moves the ring there; the test stands in for it).
  // Shift+Tab puts them on "+", and Right marks the first tab, Doc 1.
  await press(ui, 'pick')
  await ring($, 'search')
  await ring($, 'keys-tabs')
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
  on('state.get', async ($, e, next) => {
    const got = await next(e)
    if (!lost.isLost || e.plugin !== 'sidecar' || e.key !== 'texts' || got.value === undefined) return got
    return { value: { ...got.value, value: {} } }
  })
  on('state.set', ($, e, next) => {
    if (e.plugin === 'sidecar' && e.key === 'texts') lost.isLost = false
    return next(e)
  })
  // Claude Code changes the values when it binds the conversation, before the hooks of the mods run.
  return async ($: Engine) => {
    lost.isLost = true
    await $.session.load({})
  }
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

// G1: an open of a tab puts the tab in the list before it puts the tab in view, as a close moves the tab in view
// before the list loses the tab. A draw between the two writes then finds the document of the tab in view.
test('a show by Claude puts the tab in the row before the tab in view: a draw between the writes keeps the tab row', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  // Live, Claude Code can draw the pane between two writes of the mod. A hook beneath the writes gives the kit that draw,
  // at the write that puts the new tab in view, and reads the tab in view there.
  const drawn = { after: async (_: string) => {} }
  on('state.set', async ($, e, next) => {
    const done = await next(e)
    await drawn.after((e as { key: string }).key)
    return done
  })
  const paths = Object.keys(files)
  for (const path of paths.slice(0, 2)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  let inViewThen: string[] = []
  drawn.after = async key => {
    await ui.drawn()
    if (key !== 'shown') return
    drawn.after = async () => {}
    inViewThen = await inView(ui)
  }
  await show($, paths[2] as string, 'Doc 2')
  expect([inViewThen, await inView(ui)]).toEqual([['Doc 2'], ['Doc 2']])
  await ui.unmount()
})

import { expect, mock, test } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'
import type { On } from 'claude-code'
import { FOLDER, pane, fullPane, show, command, engine, press, rowsOf, inView, ring, stopKey, markedOf, topOf } from './helpers'
import type { Drawn, Mount } from './helpers'

// The search field of the + menu (R19 to R22).
// Claude Code moves the ring onto the field when the mod asks ($.ui.focus) after a click on "+", Enter on "+", Down in
// the tab row, and Up on the first row. The test kit answers no $.ui.focus of a plugin: it reports the hook of that act
// as skipped. So each test stands for Claude Code: after such an act it moves the ring with `ring($, 'search')`. The mod
// asks last in each act, so the state of the act is complete. The live check shows the ask itself.

const PLAN_DOC = `${FOLDER}/plan.md`
const NOTES_DOC = `${FOLDER}/notes.md`
const THIRD_DOC = `${FOLDER}/third.md`
const OPEN_DOC = `${FOLDER}/open.md`
const WIN_DOC = 'C:\\U\\win.md'
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

// Four documents of the project that are not open, newest first: "Plan: ledger skill" (2026-12-07 14:03),
// "Third" (2026-12-07 08:00), "Win" (C:\U\win.md, 2026-12-06 10:00), "Demo notes" (2026-12-05 09:00).
// The tab "Open" stays open. The person clicks "+".
// With `clock`, a `mock.clock` of the test gives the time.
async function menu($: Engine, on: On, view = pane(100), clock?: MockClock) {
  const files: Record<string, string> = { [PLAN_DOC]: 'Plan.', [NOTES_DOC]: 'Notes.', [WIN_DOC]: 'Win.', [THIRD_DOC]: 'Third.', [OPEN_DOC]: 'Open.' }
  const seen = engine(on, files, true, clock !== undefined)
  const shows: [string, string, number][] = [
    [NOTES_DOC, 'Demo notes', at(5, 9)], [WIN_DOC, 'Win', at(6, 10)], [THIRD_DOC, 'Third', at(7, 8)],
    [PLAN_DOC, 'Plan: ledger skill', at(7, 14, 3)], [OPEN_DOC, 'Open', at(7, 15)],
  ]
  for (const [path, title, now] of shows) {
    if (clock) await clock.set(now)
    else seen.now = now
    await show($, path, title)
  }
  const ui = await $.ui.mount({ ...view, props: { ...view.props, isFocused: true } })
  await ring($, 'keys-tabs')
  for (const path of [THIRD_DOC, PLAN_DOC, WIN_DOC, NOTES_DOC]) await press(ui, `close ${path}`)
  await press(ui, 'pick')
  return { ui, seen, files }
}

const titlesOf = async (ui: Mount) => (await rowsOf(ui)).map(row => row.cells[0])
const fieldOf = async (ui: Mount) => (await (ui as never as { find: (query: object) => Promise<{ props?: Record<string, unknown> } | undefined> }).find({ type: 'Input', key: 'search' }))?.props
function typeText(ui: Mount, text: string, kind: 'change' | 'submit' = 'change') {
  return (ui as never as { input: (target: object) => Promise<unknown> }).input({ key: 'search', text, kind })
}

// Claude Code empties the field at Enter and takes a value only from a frame where the value changed. So after an Enter
// that opens nothing, the pane draws the field empty, and 100 ms later with the text: the text shows again.
async function expectTextBack(ui: Mount, clock: MockClock, text: string) {
  expect((await fieldOf(ui))?.value).toBe('')
  await clock.advance(99)
  expect((await fieldOf(ui))?.value).toBe('')
  await clock.advance(1)
  expect((await fieldOf(ui))?.value).toBe(text)
}

// The keys of each element of the drawing, in document order.
function keysOf(node: Drawn | string): string[] {
  if (typeof node === 'string') return []
  const key = node.props?.key
  return [...(typeof key === 'string' ? [`${node.type} ${key}`] : []), ...(node.children ?? []).flatMap(child => keysOf(child as Drawn | string))]
}

for (const [where, view] of [['docked', pane(100)], ['in the full window', fullPane(100)]] as const) {
  test(`C32: a click on "+" with documents shows the search field above the table, with no text, ${where}`, async ($, on) => {
    const { ui } = await menu($, on, view)
    expect(await fieldOf(ui)).toMatchObject({ label: 'Search', value: '' })
    const order = keysOf((await ui.drawn()) as Drawn)
    expect(order.indexOf('Input search')).toBeLessThan(order.findIndex(key => key.startsWith('Client pick ')))
    expect(await titlesOf(ui)).toEqual(['Plan: ledger skill', 'Third', 'Win', 'Demo notes'])
    await ui.unmount()
  })

  test(`C37: the ring goes through the tab row, the field and the rows in this order, ${where}`, async ($, on) => {
    // Tab and Down from the field move the ring to the next stop in the order of the drawing, and Shift+Tab and Up to
    // the stop before it: the stop of the tab row, the field, then the stop of the rows.
    const { ui } = await menu($, on, view)
    const order = keysOf((await ui.drawn()) as Drawn).filter(key => / (keys-tabs|search|keys-rows)$/.test(key))
    expect(order.map(key => key.replace(/^\w+ /, ''))).toEqual(['keys-tabs', 'search', 'keys-rows'])
    await ui.unmount()
  })

  test(`C37: Enter in the field opens the first row that shows, ${where}`, async ($, on) => {
    const { ui } = await menu($, on, view)
    await ring($, 'search')
    await typeText(ui, 'i')
    expect(await titlesOf(ui)).toEqual(['Plan: ledger skill', 'Third', 'Win', 'Demo notes'])
    await typeText(ui, 'in', 'submit')
    expect(await inView(ui)).toEqual(['Win'])
    expect(await ui.find({ type: 'Input' })).toBeUndefined()
    await ui.unmount()
  })

  test(`C38: Enter in the field with "No documents match your search" opens nothing, and the text stays, ${where}`, async ($, on) => {
    const clock = mock.clock(on)
    const { ui } = await menu($, on, view, clock)
    await ring($, 'search')
    await typeText(ui, 'zzz')
    await typeText(ui, 'zzz', 'submit')
    expect(await inView(ui)).toEqual(['+'])
    await expectTextBack(ui, clock, 'zzz')
    expect((await ui.find({ type: 'Text', text: 'No documents match your search' }))?.text).toBe('No documents match your search')
    // A second Enter with the same text shows it again too.
    await typeText(ui, 'zzz', 'submit')
    await expectTextBack(ui, clock, 'zzz')
    await ui.unmount()
  })

  test(`C38: typing draws no new value of the field, so a late draw cannot take back a key, ${where}`, async ($, on) => {
    const clock = mock.clock(on)
    const { ui } = await menu($, on, view, clock)
    await ring($, 'search')
    for (const text of ['a', 'ab', 'a', 'abc']) {
      await typeText(ui, text)
      expect([text, (await fieldOf(ui))?.value]).toEqual([text, ''])
    }
    // The filter follows the typed text.
    expect(await titlesOf(ui)).toEqual([])
    await typeText(ui, 'abc', 'submit')
    await expectTextBack(ui, clock, 'abc')
    await typeText(ui, 'ab')
    expect((await fieldOf(ui))?.value).toBe('abc')
    await ui.unmount()
  })

  test(`C38: Enter in the field on a row whose file is gone opens nothing; the field shows the text, which still filters, ${where}`, async ($, on) => {
    const clock = mock.clock(on)
    const { ui, files, seen } = await menu($, on, view, clock)
    await ring($, 'search')
    await typeText(ui, 'demo')
    expect(await titlesOf(ui)).toEqual(['Demo notes'])
    delete files[NOTES_DOC]
    const opens = seen.opens.length
    await typeText(ui, 'demo', 'submit')
    expect(seen.opens.length).toBe(opens)
    await expectTextBack(ui, clock, 'demo')
    // The filter is the text that shows: no row matches "demo" now, and the other documents stay in the menu.
    expect(await titlesOf(ui)).toEqual([])
    expect((await ui.find({ type: 'Text', text: 'No documents match your search' }))?.text).toBe('No documents match your search')
    await typeText(ui, '')
    expect(await titlesOf(ui)).toEqual(['Plan: ledger skill', 'Third', 'Win'])
    await ui.unmount()
  })
}

test('C32: a click on "+" with no document shows "No documents" and no field', async ($, on) => {
  engine(on, { [OPEN_DOC]: 'Open.' })
  await show($, OPEN_DOC, 'Open')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  expect(await ui.find({ type: 'Input' })).toBeUndefined()
  await ui.unmount()
})

test('C35: a row stays when its title, its path as shown, or its date as shown contains the text, in any case', async ($, on) => {
  const { ui } = await menu($, on)
  await ring($, 'search')
  const cases: [string, string[]][] = [
    ['plan', ['Plan: ledger skill']],
    ['DEMO', ['Demo notes']],
    ['~/.claude', ['Plan: ledger skill', 'Third', 'Demo notes']],
    ['2026-12-07', ['Plan: ledger skill', 'Third']],
    ['C:\\U', ['Win']],
    ['c:\\u', ['Win']],
    // Only the title, only the path, only the date.
    ['skill', ['Plan: ledger skill']],
    ['win.md', ['Win']],
    ['12-06', ['Win']],
    ['14:03', ['Plan: ledger skill']],
    // A space at the start counts.
    [' ledger', ['Plan: ledger skill']],
    // The text is not a pattern.
    ['.', ['Plan: ledger skill', 'Third', 'Win', 'Demo notes']],
    ['p.*', []],
    ['', ['Plan: ledger skill', 'Third', 'Win', 'Demo notes']],
  ]
  for (const [text, titles] of cases) {
    await typeText(ui, text)
    expect([text, await titlesOf(ui)]).toEqual([text, titles])
  }
  await ui.unmount()
})

test('C36: "pl an", "zzz" and "skill " match no row: "No documents match your search" is in the center below the field, with no table', async ($, on) => {
  const { ui } = await menu($, on)
  await ring($, 'search')
  for (const text of ['pl an', 'zzz', 'skill ']) {
    await typeText(ui, text)
    expect([text, await titlesOf(ui)]).toEqual([text, []])
    expect(await ui.find({ type: 'Text', text: 'Document' })).toBeUndefined()
    const order = keysOf((await ui.drawn()) as Drawn)
    expect(order).toContain('Input search')
    // The area below the field: the 15 rows below the tab area, less the row of the field.
    const centered = (await ui.findAll({ type: 'Box' })).find(box => box.props?.justifyContent === 'center')
    expect(centered?.props).toMatchObject({ height: 14, justifyContent: 'center', alignItems: 'center' })
    // Dim, as "No documents".
    expect((await ui.find({ type: 'Text', text: 'No documents match your search' }))?.props).toMatchObject({ dimColor: true })
  }
  // No stop of the rows while no row shows.
  expect(keysOf((await ui.drawn()) as Drawn).filter(key => key.endsWith('keys-rows'))).toEqual([])
  await ui.unmount()
})

test('C34: each open of the menu starts with no text', async ($, on) => {
  const { ui } = await menu($, on, fullPane(100))
  await ring($, 'search')
  await typeText(ui, 'zzz')
  // A click on the tab "Open" closes the menu; a click on "+" opens it again.
  await press(ui, OPEN_DOC)
  await press(ui, 'pick')
  expect(await fieldOf(ui)).toMatchObject({ value: '' })
  expect(await titlesOf(ui)).toEqual(['Plan: ledger skill', 'Third', 'Win', 'Demo notes'])
  // Enter on "+" opens it again too.
  await ring($, 'search')
  await typeText(ui, 'zzz')
  await ring($, 'keys-tabs')
  await stopKey(ui, 'return')
  expect(await fieldOf(ui)).toMatchObject({ value: '' })
  await ui.unmount()
})

test('C34: an open of the menu after an Enter that showed the text again starts with no text', async ($, on) => {
  const clock = mock.clock(on)
  const { ui } = await menu($, on, fullPane(100), clock)
  await ring($, 'search')
  await typeText(ui, 'zzz')
  await typeText(ui, 'zzz', 'submit')
  await expectTextBack(ui, clock, 'zzz')
  await press(ui, OPEN_DOC)
  await press(ui, 'pick')
  expect(await fieldOf(ui)).toMatchObject({ value: '' })
  expect(await titlesOf(ui)).toEqual(['Plan: ledger skill', 'Third', 'Win', 'Demo notes'])
  await ui.unmount()
})

test('C33: /clear with no tab, /sidecar with no tab, and open_pane open the menu with no text', async ($, on) => {
  const { ui, seen } = await menu($, on)
  await ring($, 'search')
  // The close of the last tab leaves the menu in view, with its text.
  await press(ui, `close ${OPEN_DOC}`)
  const opens: [string, () => Promise<unknown>][] = [
    ['/clear', () => $.session.load({ messages: [] } as never)],
    ['/sidecar', () => $.command.run(command(200))],
    ['open_pane', async () => {
      seen.pane = undefined
      return $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', action: 'open_pane' } as never)
    }],
  ]
  for (const [name, open] of opens) {
    await typeText(ui, 'zzz')
    expect([name, await titlesOf(ui)]).toEqual([name, []])
    await open()
    expect([name, await fieldOf(ui)]).toMatchObject([name, { value: '' }])
    expect([name, await titlesOf(ui)]).toEqual([name, ['Open', 'Plan: ledger skill', 'Third', 'Win', 'Demo notes']])
  }
  await ui.unmount()
})

test('C37: Down and Tab from the field go to the first row, Up on the first row goes back to the field; the keys work over the rows that show', async ($, on) => {
  const { ui } = await menu($, on, fullPane(100))
  await ring($, 'search')
  await typeText(ui, 'e')
  expect(await titlesOf(ui)).toEqual(['Plan: ledger skill', 'Third', 'Demo notes'])
  // Down or Tab in the field: Claude Code moves the ring to the stop of the rows. The first row is chosen.
  await ring($, 'keys-rows')
  const chosen = async () => (await rowsOf(ui)).filter(row => row.background === '#3d3558').map(row => row.cells[0])
  expect(await chosen()).toEqual(['Plan: ledger skill'])
  await stopKey(ui, 'down', 'keys-rows')
  await stopKey(ui, 'down', 'keys-rows')
  expect(await chosen()).toEqual(['Demo notes'])
  // Down on the last row that shows stays on it.
  await stopKey(ui, 'down', 'keys-rows')
  expect(await chosen()).toEqual(['Demo notes'])
  await stopKey(ui, 'up', 'keys-rows')
  await stopKey(ui, 'up', 'keys-rows')
  expect(await chosen()).toEqual(['Plan: ledger skill'])
  // Up on the first row: the mod asks for the field, and Claude Code moves the ring there. No row is chosen.
  await stopKey(ui, 'up', 'keys-rows')
  expect(await chosen()).toEqual(['Plan: ledger skill'])
  await ring($, 'search')
  expect(await chosen()).toEqual([])
  // Enter on a row opens the row that shows there: the third row that shows is "Demo notes".
  await ring($, 'keys-rows')
  await stopKey(ui, 'down', 'keys-rows')
  await stopKey(ui, 'down', 'keys-rows')
  await stopKey(ui, 'return', 'keys-rows')
  expect(await inView(ui)).toEqual(['Demo notes'])
  await ui.unmount()
})

test('C37: the field brings the top of the menu into view', async ($, on) => {
  const { ui } = await menu($, on, fullPane(100))
  // The menu has 15 rows in view. The ruler measures 20 rows: the field, the header, the line, and 4 rows of 3 lines... and more.
  await ui.post({ rows: 30 }, { in: 'pane-ruler' })
  await ui.post({ top: 6 }, { in: 'pane-bar' })
  expect(await topOf(ui)).toBe(6)
  await ring($, 'search')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('C37: Down in the tab row asks for the field and does not move the menu', async ($, on) => {
  const { ui } = await menu($, on, fullPane(100))
  await ui.post({ rows: 30 }, { in: 'pane-ruler' })
  await ring($, 'keys-tabs')
  await stopKey(ui, 'down')
  expect(await topOf(ui)).toBe(0)
  // With a document in view, Down in the tab row moves the document as before.
  await press(ui, OPEN_DOC)
  await ui.post({ rows: 30 }, { in: 'pane-ruler' })
  await ring($, 'keys-tabs')
  await stopKey(ui, 'down')
  expect(await topOf(ui)).toBe(1)
  await ui.unmount()
})

test('C37: after Enter in the field opens a row, the keys are in the tab row on the opened tab', async ($, on) => {
  const { ui } = await menu($, on, fullPane(100))
  await ring($, 'search')
  // While the field shows, it is the only element with its key.
  expect(keysOf((await ui.drawn()) as Drawn).filter(key => key.endsWith(' search'))).toEqual(['Input search'])
  await typeText(ui, 'third', 'submit')
  expect(await inView(ui)).toEqual(['Third'])
  // The field is gone, and a hidden stop keeps its key while the ring is on it.
  expect(keysOf((await ui.drawn()) as Drawn).filter(key => key.endsWith(' search'))).toEqual(['Client search'])
  expect(await markedOf(ui)).toEqual(['Third'])
  await stopKey(ui, 'left', 'search' as never)
  expect(await markedOf(ui)).toEqual(['Open'])
  await ui.unmount()
})

test('C37: when the last row goes because its file is gone, Enter in the field leaves the keys in the tab row, on "+"', async ($, on) => {
  const { ui, files } = await menu($, on, fullPane(100))
  await ring($, 'search')
  for (const path of [PLAN_DOC, THIRD_DOC, WIN_DOC]) {
    delete files[path]
    await typeText(ui, '', 'submit')
  }
  expect(await titlesOf(ui)).toEqual(['Demo notes'])
  delete files[NOTES_DOC]
  await typeText(ui, '', 'submit')
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  expect(keysOf((await ui.drawn()) as Drawn).filter(key => key.endsWith(' search'))).toEqual(['Client search'])
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

test('C37: when the file of the only row that shows is gone, Enter on it leaves the keys in the tab row, on "+"', async ($, on) => {
  const { ui, files } = await menu($, on, fullPane(100))
  await ring($, 'search')
  await typeText(ui, 'notes')
  await ring($, 'keys-rows')
  delete files[NOTES_DOC]
  await stopKey(ui, 'return', 'keys-rows')
  expect(await titlesOf(ui)).toEqual([])
  expect((await ui.find({ type: 'Text', text: 'No documents match your search' }))?.text).toBe('No documents match your search')
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

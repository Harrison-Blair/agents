import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { partsOf, pressAt, FOLDER, pane, show, engine, labelsOf, topOf, scroll, docsOf } from './helpers'
import type { Mount } from './helpers'

// The wheel over the tab area moves the tab row (R17); the wheel below it and the scroll keys move the document (R18).

// The person's wheel asks Claude Code to move the window of the pane by `by` rows, with the pointer over the row `row` of
// the pane. The tab area is rows 0 to 2 and, when the tabs do not fit, rows 0 to 3: the bar, then the 3 lines of the tabs.
// A document that does not fit gives the pane 19 rows.
function wheelAt($: Engine, by: number, row: number) {
  return $.ui.scroll({
    component: 'Pane', requestId: 'sidecar', offset: by > 0 ? 1 : 0, by, bodyRows: 18, contentRows: 19,
    origin: { kind: 'person' }, pointer: { row, column: 5 },
  })
}

// `count` tabs in a pane of 103 columns, whose row shows 4 tabs, and a document of 40 rows in view in the last tab.
// It records each move of the window of Claude Code.
async function tabs($: Engine, on: On, count: number) {
  const files = docsOf(count)
  engine(on, files)
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(103))
  await ui.post({ rows: 40 }, { in: 'pane-ruler' })
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  return { ui, row, moved }
}

const docs = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => `Doc ${from + index}`)

test('C28: with 12 tabs, the wheel at row 3 moves the tab row by one tab, and at row 4 it moves the document', async ($, on) => {
  const { ui, row, moved } = await tabs($, on, 12)
  expect(await row()).toEqual(docs(8, 11))
  await wheelAt($, -1, 3)
  expect([await row(), await topOf(ui)]).toEqual([docs(7, 10), 0])
  await wheelAt($, -1, 0)
  expect([await row(), await topOf(ui)]).toEqual([docs(6, 9), 0])
  await wheelAt($, 1, 3)
  expect([await row(), await topOf(ui)]).toEqual([docs(7, 10), 0])
  await wheelAt($, 1, 4)
  expect([await row(), await topOf(ui)]).toEqual([docs(7, 10), 1])
  // Above the body of the pane, the wheel moves the document.
  await wheelAt($, 1, -1)
  expect([await row(), await topOf(ui)]).toEqual([docs(7, 10), 2])
  // The mod moved each one itself: Claude Code did not move its window.
  expect(moved).toEqual([])
  await ui.unmount()
})

test('C30: the wheel moves the tab row by "by" tabs, and stops at the first and the last tab', async ($, on) => {
  const { ui, row } = await tabs($, on, 12)
  await wheelAt($, -3, 1)
  expect(await row()).toEqual(docs(5, 8))
  await wheelAt($, -20, 1)
  expect(await row()).toEqual(docs(0, 3))
  await wheelAt($, -1, 1)
  expect(await row()).toEqual(docs(0, 3))
  await wheelAt($, 3, 1)
  expect(await row()).toEqual(docs(3, 6))
  await wheelAt($, 20, 1)
  expect(await row()).toEqual(docs(8, 11))
  await wheelAt($, 1, 1)
  expect(await row()).toEqual(docs(8, 11))
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('with 7 tabs, the wheel over the bar and over each of the 3 lines of the tabs moves the tab row by one tab, and the document stays', async ($, on) => {
  const { ui, row, moved } = await tabs($, on, 7)
  expect(await row()).toEqual(docs(3, 6))
  for (const [at, first] of [[0, 2], [1, 1], [2, 0]] as const) {
    await wheelAt($, -1, at)
    expect([at, await row(), await topOf(ui)]).toEqual([at, docs(first, first + 3), 0])
  }
  await wheelAt($, 1, 3)
  expect([await row(), await topOf(ui)]).toEqual([docs(1, 4), 0])
  expect(moved).toEqual([])
  await ui.unmount()
})

test('with 3 tabs, which all fit, the wheel over each of the 3 lines of the tabs moves the document, and the tab row stays', async ($, on) => {
  const { ui, row, moved } = await tabs($, on, 3)
  for (const at of [0, 1, 2]) {
    await wheelAt($, 1, at)
    expect([at, await row(), await topOf(ui)]).toEqual([at, docs(0, 2), at + 1])
  }
  expect(moved).toEqual([])
  await ui.unmount()
})

test('C29: with 2 tabs and a long document, the wheel at row 0 moves the document', async ($, on) => {
  const { ui, row } = await tabs($, on, 2)
  await wheelAt($, 1, 0)
  expect([await row(), await topOf(ui)]).toEqual([docs(0, 1), 1])
  await ui.unmount()
})

test('C29: with 4 tabs, which all fit, the wheel at row 0 moves the document', async ($, on) => {
  const { ui, row } = await tabs($, on, 4)
  await wheelAt($, 1, 0)
  expect([await row(), await topOf(ui)]).toEqual([docs(0, 3), 1])
  await ui.unmount()
})

test('C29: on a surface with no tab row, the wheel at row 1 goes to Claude Code, which moves its window', async ($, on) => {
  const files = docsOf(6)
  engine(on, files)
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(103), surface: 'vscode' } as never) as Mount & { unmount: () => Promise<void> }
  await wheelAt($, 1, 1)
  expect(moved).toEqual([1])
  await ui.unmount()
})

test('C31: with 12 tabs, the scroll keys move the document, and the tab row stays', async ($, on) => {
  const { ui, row } = await tabs($, on, 12)
  await scroll($, 1, 'key')
  expect([await row(), await topOf(ui)]).toEqual([docs(8, 11), 1])
  await ui.unmount()
})

test('C30: two ticks before the next draw: the row stops at the first tab, then the second tick moves it', async ($, on) => {
  const { ui, row } = await tabs($, on, 12)
  await Promise.all([wheelAt($, -20, 1), wheelAt($, 1, 1)])
  expect(await row()).toEqual(docs(1, 4))
  await Promise.all([wheelAt($, 20, 1), wheelAt($, -1, 1)])
  expect(await row()).toEqual(docs(7, 10))
  await ui.unmount()
})

test('a resize adds and removes only the overflow track, moving the tab targets and first document row together', async ($, on) => {
  const { ui, row } = await tabs($, on, 4)
  const geometry = async () => {
    const { tabRow, cut, rest } = await partsOf(ui)
    return [tabRow?.props?.height, tabRow?.children?.[0]?.props?.height, cut?.props?.height, rest.at(-1)?.props?.top]
  }
  expect(await geometry()).toEqual([3, 3, 15, 3])
  await ui.redraw(pane(71).props)
  expect(await geometry()).toEqual([4, 4, 14, 4])
  expect(await row()).toEqual(docs(1, 3))
  await wheelAt($, -1, 3)
  expect(await row()).toEqual(docs(0, 2))
  await wheelAt($, 1, 4)
  expect(await topOf(ui)).toBe(1)
  // A page keeps 2 rows of the 14 document rows.
  await scroll($, 18, 'key')
  expect(await topOf(ui)).toBe(13)
  // Close Doc 0 on the line of the titles, below the bar. The three remaining tabs fit.
  await pressAt(ui, 23, 2)
  expect(await row()).toEqual(docs(1, 3))
  expect(await geometry()).toEqual([3, 3, 15, 3])
  await wheelAt($, 1, 3)
  expect(await topOf(ui)).toBe(14)
  // After a resize in height, 22 rows are available. 3 rows belong to the lines of the tabs.
  await ui.redraw({ ...pane(71).props, scroll: { offset: 0, bodyRows: 22 } })
  expect(await geometry()).toEqual([3, 3, 19, 3])
  await ui.unmount()
})

test('at 47 columns with 3 tabs, the row shows 1 tab and the bar, and the wheel over the tab lines moves the row by one tab', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(47))
  await ui.post({ rows: 40 }, { in: 'pane-ruler' })
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect([await row(), (await partsOf(ui)).tabRow?.props?.height]).toEqual([['Doc 2'], 4])
  // The line of the titles (row 2) and the top border (row 1): the row moves by one tab, and the document stays at its top.
  for (const [at, shown] of [[2, 'Doc 1'], [1, 'Doc 0']] as const) {
    await wheelAt($, -1, at)
    expect([at, await row(), await topOf(ui)]).toEqual([at, [shown], 0])
  }
  await ui.unmount()
})

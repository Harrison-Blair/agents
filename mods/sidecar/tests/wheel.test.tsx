import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { FOLDER, pane, show, engine, labelsOf, topOf, scroll, docsOf } from './helpers'
import type { Mount } from './helpers'

// The wheel over the tab area moves the tab row (R17); the wheel below it and the scroll keys move the document (R18).

// The person's wheel asks Claude Code to move the window of the pane by `by` rows, with the pointer over the row `row` of
// the pane. The tab area is rows 0 to 4. A document that does not fit gives the pane 21 rows.
function wheelAt($: Engine, by: number, row: number) {
  return $.ui.scroll({
    component: 'Pane', requestId: 'sidecar', offset: by > 0 ? 1 : 0, by, bodyRows: 20, contentRows: 21,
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

test('C28: with 12 tabs, the wheel at row 4 moves the tab row by one tab, and at row 5 it moves the document', async ($, on) => {
  const { ui, row, moved } = await tabs($, on, 12)
  expect(await row()).toEqual(docs(8, 11))
  await wheelAt($, -1, 4)
  expect([await row(), await topOf(ui)]).toEqual([docs(7, 10), 0])
  await wheelAt($, -1, 0)
  expect([await row(), await topOf(ui)]).toEqual([docs(6, 9), 0])
  await wheelAt($, 1, 4)
  expect([await row(), await topOf(ui)]).toEqual([docs(7, 10), 0])
  await wheelAt($, 1, 5)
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
  await wheelAt($, -3, 2)
  expect(await row()).toEqual(docs(5, 8))
  await wheelAt($, -20, 2)
  expect(await row()).toEqual(docs(0, 3))
  await wheelAt($, -1, 2)
  expect(await row()).toEqual(docs(0, 3))
  await wheelAt($, 3, 2)
  expect(await row()).toEqual(docs(3, 6))
  await wheelAt($, 20, 2)
  expect(await row()).toEqual(docs(8, 11))
  await wheelAt($, 1, 2)
  expect(await row()).toEqual(docs(8, 11))
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('C29: with 2 tabs and a long document, the wheel at row 2 moves the document', async ($, on) => {
  const { ui, row } = await tabs($, on, 2)
  await wheelAt($, 1, 2)
  expect([await row(), await topOf(ui)]).toEqual([docs(0, 1), 1])
  await ui.unmount()
})

test('C29: with 4 tabs, which all fit, the wheel at row 2 moves the document', async ($, on) => {
  const { ui, row } = await tabs($, on, 4)
  await wheelAt($, 1, 2)
  expect([await row(), await topOf(ui)]).toEqual([docs(0, 3), 1])
  await ui.unmount()
})

test('C29: on a surface with no tab row, the wheel at row 2 goes to Claude Code, which moves its window', async ($, on) => {
  const files = docsOf(6)
  engine(on, files)
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(103), surface: 'vscode' } as never) as Mount & { unmount: () => Promise<void> }
  await wheelAt($, 1, 2)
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
  await Promise.all([wheelAt($, -20, 2), wheelAt($, 1, 2)])
  expect(await row()).toEqual(docs(1, 4))
  await Promise.all([wheelAt($, 20, 2), wheelAt($, -1, 2)])
  expect(await row()).toEqual(docs(7, 10))
  await ui.unmount()
})

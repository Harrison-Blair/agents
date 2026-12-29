import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { partsOf, press, FOLDER, pane, show, engine, rowOf, tabsOf, topOf, scroll, docsOf } from './helpers'
import type { Mount } from './helpers'

// The wheel over the tab row, the wheel below it, and the scroll keys move the document (R18). The row shows each tab.

// The person's wheel asks Claude Code to move the window of the pane by `by` rows, with the pointer over the row `row` of
// the pane. The tab area has one row for each line of the tabs. A document that does not fit gives the pane 17 rows.
function wheelAt($: Engine, by: number, row: number) {
  return $.ui.scroll({
    component: 'Pane', requestId: 'sidecar', offset: by > 0 ? 1 : 0, by, bodyRows: 16, contentRows: 17,
    origin: { kind: 'person' }, pointer: { row, column: 5 },
  })
}

// `count` tabs in a pane of `columns` columns, and a document of 40 rows in view in the last tab.
// It records each move of the window of Claude Code.
async function tabs($: Engine, on: On, count: number, columns = 103) {
  const files = docsOf(count)
  engine(on, files)
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(columns))
  await ui.post({ rows: 40 }, { in: 'pane-ruler' })
  const row = () => rowOf(ui)
  return { ui, row, moved }
}

const docs = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => `Doc ${from + index}`)

test('C28: with 12 tabs on 5 lines, the wheel over each line of the tabs moves the document, as below them, and each tab stays in the row', async ($, on) => {
  const { ui, row, moved } = await tabs($, on, 12, 30)
  expect((await tabsOf(ui)).at(-1)).toMatchObject({ line: 4, isView: true })
  for (const at of [0, 1, 2, 3, 4, 5]) {
    await wheelAt($, 1, at)
    expect([at, await row(), await topOf(ui)]).toEqual([at, docs(0, 11), at + 1])
  }
  // Above the body of the pane, the wheel moves the document too.
  await wheelAt($, -1, -1)
  expect([await row(), await topOf(ui)]).toEqual([docs(0, 11), 5])
  // The mod moved each one itself: Claude Code did not move its window.
  expect(moved).toEqual([])
  await ui.unmount()
})

test('with 3 tabs on one line, the wheel over the line and over the first rows of the document moves the document, and the tab row stays', async ($, on) => {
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
  expect([await row(), await topOf(ui)]).toEqual([docs(0, 11), 1])
  await ui.unmount()
})

test('a resize or a close adds and removes only lines of the tabs, moving the first document row together', async ($, on) => {
  const { ui, row } = await tabs($, on, 4)
  const paths = Object.keys(docsOf(4))
  const geometry = async () => {
    const { tabRow, cut, rest } = await partsOf(ui)
    return [tabRow?.props?.height, tabRow?.children?.[0]?.props?.height, cut?.props?.height, rest.at(-1)?.props?.top]
  }
  expect(await geometry()).toEqual([1, 1, 15, 1])
  // 22 columns hold "+" and 2 tabs of 8 columns, then a tab of 8 columns and the tab in view of 10 columns.
  await ui.redraw(pane(25).props)
  expect([await geometry(), await row()]).toEqual([[2, 2, 14, 2], docs(0, 3)])
  // A page keeps 2 rows of the 14 document rows.
  await scroll($, 16, 'key')
  expect(await topOf(ui)).toBe(12)
  // The two tabs that are left fit on one line.
  await press(ui, `close ${paths[3]}`)
  await press(ui, `close ${paths[2]}`)
  expect([await geometry(), await row()]).toEqual([[1, 1, 15, 1], docs(0, 1)])
  // After a resize in height, 22 rows are available. 1 row belongs to the line of the tabs.
  await ui.redraw({ ...pane(25).props, scroll: { offset: 0, bodyRows: 22 } })
  expect(await geometry()).toEqual([1, 1, 21, 1])
  await ui.unmount()
})

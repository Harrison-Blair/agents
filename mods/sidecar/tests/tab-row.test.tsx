import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { openDocked } from '../hooks/actions'
import { register } from '../hooks/register.tsx'
import Tabs from '../hooks/tabs.tsx'
import { FOLDER, PLAN, NOTES, pane, show, engine, linesOf, labelsOf, rowOf, tabsOf, pressAt, press, closeTab, START, THIRD, inView, kept, resumable, rowsOf, fullPane, ring, stopKey, markedOf, fourTabs, titleX, partsOf, docsOf } from './helpers'
import type { Mount } from './helpers'

// The text of each line of the tab row.
const textsOf = async (ui: Mount) => (await linesOf(ui as never)).map(line => line.parts.map(part => part.text).join(''))

// The mobile app and VS Code have no `Client` element. They draw an empty Box for it.
test('a surface with no Client element draws the document and its tab', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(60), surface })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
    // One close mark, for the tab in view.
    expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', '•Notes ', '•Plan ', '✕'])
    // The color of an unread document is the color of the terminal.
    expect((await ui.findAll({ type: 'Text' })).filter(one => one.props.color === 'bashBorder').map(one => one.text)).toEqual(['•Notes ', '•Plan '])
    await ui.unmount()
  }
})

test('each document has a tab, and a press shows that document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // A second call for a shown file keeps one tab for it.
  await show($, NOTES, 'Notes')

  const ui = await $.ui.mount(pane(60))
  // The "+" tab is the first tab. Each tab has its title, and only the tab in view has a close mark.
  expect(await labelsOf(ui)).toEqual(['+', 'Plan', 'Notes', '✕'])
  // A tab is a line, a cell for the dot of an unread document, the title and a space. The tab in view has "✕ " after it.
  expect(await textsOf(ui)).toEqual([' + │•Plan │•Notes ✕ '])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await press(ui, PLAN)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  expect(await textsOf(ui)).toEqual([' + │ Plan ✕ │ Notes '])
  // With the selector in view, no tab has a close mark.
  await press(ui, 'pick')
  expect(await textsOf(ui)).toEqual([' + │ Plan │ Notes '])
  await ui.unmount()
})

test('with no open tab, the row shows "+" alone', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  await press(ui, `close ${PLAN}`)
  expect(await inView(ui)).toEqual(['+'])
  expect(await textsOf(ui)).toEqual([' + '])
  expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 1, paddingLeft: 1 })
  await ui.unmount()
})

test('a pane of 23 columns cuts the title of its one tab, and keeps the close mark', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'A long plan title')
  const ui = await $.ui.mount(pane(23))
  // The tab row has 20 columns: 3 for "+", 5 for the line, the dot, the space and the close mark, and 12 for the title.
  expect(await textsOf(ui)).toEqual([' + │•A long plan… ✕ '])
  expect((await linesOf(ui))[0]?.columns).toBe(20)
  await ui.unmount()
})

test('the close mark closes only the tab in view, and the tab on its right comes into view', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(80))
  const titles = async () => (await labelsOf(ui)).filter(text => text !== '✕')

  // A press on a title still shows its tab.
  await press(ui, NOTES)
  expect(await inView(ui)).toEqual(['Notes'])
  // The tab in view closes: the tab on its right comes into view.
  await press(ui, `close ${NOTES}`)
  expect(await titles()).toEqual(['+', 'Plan', 'Third'])
  expect(await inView(ui)).toEqual(['Third'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  await press(ui, `close ${THIRD}`)
  expect(await titles()).toEqual(['+', 'Plan'])
  expect(await inView(ui)).toEqual(['Plan'])
  expect(closes).toEqual([])
  // The close of the last tab closes the pane.
  await press(ui, `close ${PLAN}`)
  expect(closes).toEqual([{ id: 'sidecar', origin: { kind: 'plugin' } }])
  expect(seen.reads.filter(path => path === NOTES).length).toBe(2)
  await ui.unmount()
})

test('the close of the tab on the right end shows the tab on its left', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(80))
  await press(ui, `close ${NOTES}`)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

// The test kit raises no close by the person, so the test calls the `ui.close` hook of the mod with a stand-in for
// `$` and for the rest of the chain. Claude Code takes a pane off its list of the panes that the person asked for only
// when the close by the person reaches it. Claude Code does not run the hook again for the close that the hook makes,
// so the hook itself keeps with the conversation that the pane is closed.
test('the mod stops a close by the person, keeps that the pane is closed and that the person closed it, and closes the pane itself; the close of a different pane goes on', async () => {
  const hooks: Record<string, (...all: unknown[]) => unknown> = {}
  register(((event: string, ...rest: unknown[]) => {
    hooks[event] ??= rest.at(-1) as never
    return { catch: () => {} }
  }) as never, {} as never)
  const calls: unknown[] = []
  const $ = {
    ui: {
      close: async (e: unknown) => void calls.push(['close by the mod', e]),
      open: async () => ({ isPlaced: true }),
      invalidate: () => {},
      panes: async () => [{ id: 'sidecar', isPlaced: true, isShown: true }],
    },
    state: {
      get: async (ref: { key: string }) => ({ value: ref.key === 'open', version: 1 }),
      set: async (ref: { key: string }, value: unknown, options: { lasts?: string }) => {
        calls.push(['kept', ref.key, value, options.lasts])
        return { isSet: true, version: 2 }
      },
    },
  }
  const next = (e: unknown) => {
    calls.push(['next', e])
    return { value: undefined }
  }
  await openDocked($ as never)
  await hooks['ui.close']?.($, { id: 'sidecar', origin: { kind: 'person' } }, next)
  expect(calls).toEqual([['kept', 'dismissed', true, 'transcript'], ['kept', 'open', false, 'transcript'], ['close by the mod', { id: 'sidecar' }]])
  const other = { id: 'other', origin: { kind: 'person' } }
  await hooks['ui.close']?.($, other, next)
  expect(calls.slice(3)).toEqual([['next', other]])
})

// The person sees every tab: a tab that does not fit starts a new line, below the first tab.
test('25 tabs in a pane of 60 columns and 40 rows are all in view, on 5 lines', async ($, on) => {
  const files = docsOf(25)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const props = { ...pane(60).props, scroll: { offset: 0, bodyRows: 40 } }
  const ui = await $.ui.mount({ ...pane(60), props })
  // The row has 57 columns: 3 for "+", then 6 tabs on each full line.
  expect(await textsOf(ui)).toEqual([
    ' + │•Doc 0 │•Doc 1 │•Doc 2 │•Doc 3 │•Doc 4 │•Doc 5 ',
    '   │•Doc 6 │•Doc 7 │•Doc 8 │•Doc 9 │•Doc 10 │•Doc 11 ',
    '   │•Doc 12 │•Doc 13 │•Doc 14 │•Doc 15 │•Doc 16 │•Doc 17 ',
    '   │•Doc 18 │•Doc 19 │•Doc 20 │•Doc 21 │•Doc 22 │•Doc 23 ',
    '   │•Doc 24 ✕ ',
  ])
  expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 5, paddingLeft: 1 })
  // The document has the other 35 rows.
  await ui.post({ rows: 100 }, { in: 'pane-ruler' })
  expect((await partsOf(ui)).cut?.props?.height).toBe(35)
  await ui.unmount()
})

test('a wider pane puts the tabs on fewer lines', async ($, on) => {
  const files = docsOf(7)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // 7 tabs need 3 + 7 × 8 + 2 columns, and the pane keeps 3 columns.
  for (const [columns, lines] of [[64, 1], [63, 2], [30, 3], [16, 7]] as const) {
    const ui = await $.ui.mount(pane(columns))
    expect([columns, (await textsOf(ui)).length, (await rowOf(ui)).length]).toEqual([columns, lines, 7])
    await ui.unmount()
  }
})

// A drag in the tab row: the button goes down at the first point, the pointer moves through the others,
// and the button comes up at the last point.
async function dragAt(ui: Mount, points: [number, number][]) {
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const [x0, y0] = points[0] as [number, number]
  await pointer({ type: 'down', x: x0, y: y0, button: 'left', in: 'tab-row' })
  for (const [x, y] of points.slice(1)) await pointer({ type: 'move', x, y, button: 'left', in: 'tab-row' })
  const [x1, y1] = points[points.length - 1] as [number, number]
  await pointer({ type: 'up', x: x1, y: y1, button: 'left', in: 'tab-row' })
}
test('a drag moves a tab: the tabs change places while the pointer moves, and the order stays after the release', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  // A person drags a tab by its title.
  // To the right, one place at a time. The press shows the tab.
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  expect(await inView(ui)).toEqual(['Doc 0'])
  await pointer({ type: 'move', x: titleX(0) + 5, y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(1), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await pointer({ type: 'up', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  // A move after the release moves nothing.
  await pointer({ type: 'move', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  // To the left, over two places in one move.
  await dragAt(ui, [[titleX(3), 0], [titleX(1), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  // Back to the start place: the old order.
  await dragAt(ui, [[titleX(1), 0], [titleX(3), 0], [titleX(1), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  // A press with no move shows the tab and moves nothing.
  await dragAt(ui, [[titleX(2), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('a drag stops after "+" and at the last tab of the row, also with the pointer outside the row', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Over "+", and left of the pane: the tab stops at the first place.
  await dragAt(ui, [[titleX(2), 0], [1, 0], [-20, 0]])
  expect(await row()).toEqual(['Doc 2', 'Doc 0', 'Doc 1', 'Doc 3'])
  // Past the last tab, and right of the pane: the tab stops at the last place.
  await dragAt(ui, [[titleX(1), 0], [90, 0], [400, 0]])
  expect(await row()).toEqual(['Doc 2', 'Doc 1', 'Doc 3', 'Doc 0'])
  // The pointer above and below the row, over the document and the chat: the column chooses the place.
  await dragAt(ui, [[titleX(3), 0], [titleX(2), -5], [titleX(1), 0], [titleX(0), 30]])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 1', 'Doc 3'])
  await ui.unmount()
})

test('a press on "+" or on a close mark starts no drag', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await dragAt(ui, [[1, 0], [titleX(2), 0]])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  expect(await inView(ui)).toEqual(['+'])
  // The close mark of Doc 1, in view, is at the columns 19 and 20. The close acts at the press, and the move moves nothing.
  await press(ui, paths[1] as string)
  await dragAt(ui, [[19, 0], [titleX(3), 0]])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  expect(paths.length).toBe(4)
  await ui.unmount()
})

test('a drag moves a tab to a different line of the row, and past the last tab of a line', async ($, on) => {
  const files = docsOf(7)
  engine(on, files)
  resumable(on)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(60))
  expect(await textsOf(ui)).toEqual([' + │•Doc 0 │•Doc 1 │•Doc 2 │•Doc 3 │•Doc 4 │•Doc 5 ', '   │•Doc 6 ✕ '])
  // Doc 0 to the second line, after Doc 6.
  await dragAt(ui, [[titleX(0), 0], [titleX(1), 1]])
  expect(await textsOf(ui)).toEqual([' + │•Doc 1 │•Doc 2 │•Doc 3 │•Doc 4 │•Doc 5 │ Doc 6 ', '   │ Doc 0 ✕ '])
  // Back to the first line, between Doc 2 and Doc 3.
  await dragAt(ui, [[titleX(0), 1], [titleX(2), 0]])
  expect(await rowOf(ui)).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  // Right of the last tab of the first line: after that tab, Doc 5.
  await dragAt(ui, [[titleX(2), 0], [56, 0]])
  expect(await rowOf(ui)).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4', 'Doc 5', 'Doc 0', 'Doc 6'])
  // The order is a fact of the conversation: it comes back after a continue.
  await ui.unmount()
  await $.session.start(START)
  const again = await $.ui.mount(pane(60))
  expect(await rowOf(again)).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4', 'Doc 5', 'Doc 0', 'Doc 6'])
  await again.unmount()
})

test('the list can change under a drag: the drag goes on with the tab by path, and a tab that went is not moved', async ($, on) => {
  const { ui, row, paths, files } = await fourTabs($, on)
  files[PLAN] = 'The plan.'
  await press(ui, `close ${paths[3]}`)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  // Claude shows a new document: it comes in at the end.
  // The drag goes on with Doc 0.
  await show($, PLAN, 'Plan')
  await pointer({ type: 'move', x: titleX(1), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Plan'])
  // The pane gets narrower: the drag goes on.
  await ui.redraw({ ...pane(99).props })
  await pointer({ type: 'move', x: 7 + 1, y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Plan'])
  // The pane loses the keyboard: the drag goes on.
  await ui.redraw({ ...pane(99).props, isFocused: false })
  // Another tab closes: the drag goes on.
  await closeTab($, paths[2] as string)
  // The dragged tab closes: the moves after it move nothing, and nothing breaks.
  await closeTab($, paths[0] as string)
  await pointer({ type: 'move', x: 60, y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: 60, y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Plan'])
  await ui.unmount()
})

test('a drag writes the tabs of the conversation, not the list of the project, and a reopened tab comes in at the end', async ($, on) => {
  const values = kept(on)
  const { ui, row, seen, paths } = await fourTabs($, on)
  const project = JSON.stringify(seen.store['documents -home-u-app'])
  await dragAt(ui, [[titleX(3), 0], [titleX(0), 0]])
  expect(await row()).toEqual(['Doc 3', 'Doc 0', 'Doc 1', 'Doc 2'])
  // The conversation keeps the new order. The list of the project, which the sessions share, does not change.
  expect((values.docs as { value: { path: string }[] }).value.map(one => one.path)).toEqual([paths[3], paths[0], paths[1], paths[2]])
  expect(JSON.stringify(seen.store['documents -home-u-app'])).toBe(project)
  // Doc 0 closes, and opens again from the selector: at the right end.
  await closeTab($, paths[0] as string)
  await press(ui, 'pick')
  await ui.post({}, { in: `pick ${paths[0]}` })
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2', 'Doc 0'])
  await ui.unmount()
})

test('the mark of the keys follows the dragged document', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(103))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  // A drag of Doc 0 to the end: the press puts the mark on Doc 0, and the mark stays on it at its new place.
  await dragAt(ui, [[titleX(0), 0], [titleX(3), 0]])
  expect(await rowOf(ui)).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  // The drag is a press with the pointer: the keys are on Doc 0 with no mark, and Left goes on from Doc 0.
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['Doc 3'])
  await ui.unmount()
})

test('a move for a tab that is gone changes nothing', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await closeTab($, paths[1] as string)
  await ui.post({ move: paths[1] as string, line: 0, column: titleX(0), drag: (await nextDrag(ui)) - 1 }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

// The number that the next drag of the tab row gets: one more than the last drag whose press the hook handled.
async function nextDrag(ui: Mount) {
  const row = await (ui as never as { find: (query: object) => Promise<{ props: { props: { drags: number } } }> }).find({ type: 'Client', key: 'tab-row' })
  return row.props.props.drags + 1
}

// Holds the next read of a state of the mod until `open` runs, or fails it with `error`.
// `arm` gives a promise that resolves when the read is held.
function holdRead(on: On) {
  const hold = {
    open: () => {},
    error: undefined as Error | undefined,
    held: undefined as (() => void) | undefined,
    arm: () => new Promise<void>(resolve => (hold.held = resolve)),
  }
  on('state.get', async ($, e, next) => {
    const error = hold.error
    hold.error = undefined
    if (error) return { deny: error.message }
    const held = hold.held
    hold.held = undefined
    if (held) await new Promise<void>(resolve => ((hold.open = resolve), held()))
    return next(e)
  })
  return hold
}

// Counts the writes of the tabs of the conversation.
function docWrites(on: On) {
  const writes = { count: 0 }
  on('state.set', ($, e, next) => {
    if (e.key === 'docs') writes.count++
    return next(e)
  })
  return writes
}

test('quick moves: the last move decides the place, and a shake over a border ends on the side of the pointer', async ($, on) => {
  const writes = docWrites(on)
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 0, button: 'left', in: 'tab-row' })
  // Two moves that reach the module before the next draw, then the release.
  await event('down', titleX(1))
  await Promise.all([event('move', titleX(2)), event('move', titleX(1))])
  await event('up', titleX(1))
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  // Doc 1 has the columns 11 to 20 at place 1, and 19 to 28 at place 2. A shake of 8 moves between the columns 18 and 21,
  // ending on each side.
  for (const [end, order] of [[18, ['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3']], [21, ['Doc 0', 'Doc 2', 'Doc 1', 'Doc 3']]] as const) {
    await event('down', titleX(1))
    const shake = [21, 18, 21, 18, 21, 18, 21, end]
    await Promise.all(shake.map(x => event('move', x)))
    await event('up', end)
    expect([end, await row()]).toEqual([end, order])
    await dragAt(ui, [[titleX(order.indexOf('Doc 1')), 0], [titleX(1), 0]])
  }
  // A slow drag over three places writes the list three times. Moves over the place of the tab write nothing.
  // The first press on Doc 0 reads it, which is one more write.
  await pressAt(ui, titleX(0), 0)
  writes.count = 0
  await dragAt(ui, [[titleX(0), 0], [titleX(0) + 3, 0], [titleX(1), 0], [titleX(1) + 3, 0], [titleX(2), 0], [titleX(3), 0], [titleX(3) + 3, 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  expect(writes.count).toBe(3)
  await ui.unmount()
})

test('a move for a tab that is not in view does what the press does, then moves the tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(116), props: { ...pane(116).props, isFocused: true } })
  const row = () => rowOf(ui)
  await ring($, 'keys-tabs')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  seen.opens.length = 0
  // The press of the same frame did not arrive: only the move of Doc 0 to the title of Doc 2, with the number of a new drag.
  const number = await nextDrag(ui)
  await ui.post({ move: paths[0] as string, line: 0, column: titleX(2), drag: number }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 0'])
  // A drag is a press with the pointer: the keys are on Doc 0, with no mark.
  expect(await markedOf(ui)).toEqual([])
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent', focus: true }])
  // The next move of the same drag asks for nothing again.
  await ui.post({ move: paths[0] as string, line: 0, column: titleX(3), drag: number }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  expect(seen.opens.length).toBe(1)
  await ui.unmount()
})

test('a down and a move that reach the module before the next draw start the drag', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 0, button: 'left', in: 'tab-row' })
  await Promise.all([event('down', titleX(0)), event('move', titleX(0) + 1)])
  await event('move', titleX(2))
  await event('up', titleX(2))
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await ui.unmount()
})

test('a move with no button ends a drag whose release did not arrive', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: titleX(1), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(3), y: 0, in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  // The drag is over: a later move with the button moves nothing.
  await pointer({ type: 'move', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('during a drag and after the release, the part under the pointer has the highlight', async ($, on) => {
  const { ui } = await fourTabs($, on)
  const lit = async () => (await linesOf(ui as never)).flatMap(line => line.parts).filter(part => part.props.backgroundColor === '#3d3558').map(part => part.text.trim().replace(/^•/, '')).filter(text => text !== '')
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'move', x: titleX(0), y: 0, in: 'tab-row' })
  expect(await lit()).toEqual(['Doc 0'])
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  expect(await lit()).toEqual(['Doc 0'])
  await pointer({ type: 'up', x: titleX(2) + 4, y: 0, button: 'left', in: 'tab-row' })
  expect(await lit()).toEqual(['✕'])
  await ui.unmount()
})

test('a drag moves the tab only to a place that puts the tab below the pointer', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Doc 0 has the columns 3 to 12, and at the next place the columns 11 to 20.
  await dragAt(ui, [[titleX(0), 0], [12, 0]])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await dragAt(ui, [[titleX(0), 0], [13, 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('in the full window, two keys that reach a stop before the next draw both act', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'x')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await Promise.all([stopKey(ui, 'left'), stopKey(ui, 'left')])
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  // A key of a post that the hook had comes again in the next post when no draw came between: it acts once.
  await ui.post({ keys: [{ n: 4, key: 'left' }] }, { in: 'keys-tabs' })
  await ui.post({ keys: [{ n: 4, key: 'left' }, { n: 5, key: 'right' }] }, { in: 'keys-tabs' })
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await ui.unmount()
})

test('a press on a close mark or on "+" with a move in the same frame still acts', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 0, button: 'left', in: 'tab-row' })
  // The close mark of Doc 1, in view, then a move over Doc 2.
  await press(ui, paths[1] as string)
  await Promise.all([event('down', 19), event('move', titleX(2))])
  await event('up', titleX(2))
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  await Promise.all([event('down', 1), event('move', titleX(1))])
  await event('up', titleX(1))
  // The selector shows the closed Doc 1, and no tab moved.
  expect((await rowsOf(ui)).filter(one => one.group !== 'Open').map(one => one.cells[0])).toEqual(['Doc 1'])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('a show by Claude during a drag stays in view: the next move moves the tab and does not show it again', async ($, on) => {
  const { ui, row, seen, paths } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await ring($, 'keys-tabs')
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  const pressed = seen.opens.length
  await pointer({ type: 'move', x: titleX(1), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  // The press did the press work: the moves of its drag do not ask for the keyboard again.
  expect(seen.opens.length).toBe(pressed)
  expect(await inView(ui)).toEqual(['Doc 0'])
  // Claude shows Doc 3 while the button is held.
  await show($, paths[3] as string, 'Doc 3')
  expect(await inView(ui)).toEqual(['Doc 3'])
  const marked = await markedOf(ui)
  const opens = seen.opens.length
  await pointer({ type: 'move', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 3'])
  expect(await markedOf(ui)).toEqual(marked)
  expect(seen.opens.length).toBe(opens)
  // A second drag of the same tab whose press does not arrive shows it again.
  await Promise.all([
    pointer({ type: 'down', x: titleX(2), y: 0, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: titleX(1), y: 0, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: titleX(1), y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 0'])
  await ui.unmount()
})

test('a new tab row numbers its drags on from the hook: a lost press of its first drag still shows the tab', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  await dragAt(ui, [[titleX(0), 0], [titleX(1), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
  // The pane opens again: a new instance of the tab row. Its first drag of Doc 2 loses its press.
  const again = await $.ui.mount(pane(103))
  expect(await inView(again)).toEqual(['Doc 0'])
  const pointer = (again as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await Promise.all([
    pointer({ type: 'down', x: titleX(2), y: 0, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: titleX(3), y: 0, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: titleX(3), y: 0, button: 'left', in: 'tab-row' })
  expect(await rowOf(again)).toEqual(['Doc 1', 'Doc 0', 'Doc 3', 'Doc 2'])
  expect(await inView(again)).toEqual(['Doc 2'])
  await again.unmount()
})

test('with the selector in view, a move whose press did not arrive shows the dragged tab', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await press(ui, 'pick')
  expect(await inView(ui)).toEqual(['+'])
  await ui.post({ move: paths[3] as string, line: 0, column: titleX(3), drag: await nextDrag(ui) }, { in: 'tab-row' })
  expect(await inView(ui)).toEqual(['Doc 3'])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('in the full window, the stops hear the count of the keys that the hook handled', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  for (let step = 0; step < 6; step++) await stopKey(ui, step % 2 ? 'left' : 'right')
  const stop = (await ui.find({ type: 'Client', key: 'keys-tabs' })) as unknown as { props: { props: { handled: number } } }
  // The stop posts only the keys after this count, so its posts do not grow with the keys.
  expect(stop.props.props.handled).toBe(6)
  await ui.unmount()
})

test('the posts are handled in the order that they came: a slow first move does not write after the next one', async ($, on) => {
  const hold = holdRead(on)
  const { ui, row, paths } = await fourTabs($, on)
  const number = await nextDrag(ui)
  // The first move of a drag whose press did not arrive: its press work reads the state, and the read is slow.
  const held = hold.arm()
  const first = ui.post({ move: paths[0] as string, line: 0, column: titleX(2), drag: number }, { in: 'tab-row' })
  // The next post comes in a later frame, while the first one waits for its read: a move of the next drag.
  await held
  const second = ui.post({ move: paths[3] as string, line: 0, column: titleX(0), drag: number + 1 }, { in: 'tab-row' })
  // The draw delivers the second post: without the order of the posts, it would act now.
  await ui.drawn()
  hold.open()
  await Promise.all([first, second])
  // In order: Doc 0 to place 2, then Doc 3 to place 0. The second move alone would give Doc 3, Doc 0, Doc 1, Doc 2.
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2', 'Doc 0'])
  await ui.unmount()
})

test('Q3 R2: a press on a tab that waits while close_pane closes the pane does not open the pane again', async ($, on) => {
  const { ui, seen, paths } = await fourTabs($, on)
  // The read of the file for the first press is slow.
  let open = () => {}
  const held = new Promise<void>(arrive => {
    seen.duringRead = () => {
      seen.duringRead = async () => {}
      return new Promise<void>(resolve => ((open = resolve), arrive()))
    }
  })
  const first = ui.post({ press: 'show', path: paths[0] as string }, { in: 'tab-row' })
  await held
  const second = ui.post({ press: 'show', path: paths[1] as string }, { in: 'tab-row' })
  await ui.drawn()
  await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'close', action: 'close_pane' } as never)
  const opens = seen.opens.length
  open()
  await Promise.all([first, second])
  expect([seen.opens.slice(opens), seen.pane?.isPlaced === true]).toEqual([[], false])
  await ui.unmount()
})

test('in the full window, Right then Enter in two posts: Enter shows the tab that Right chose, also when Right is slow', async ($, on) => {
  const hold = holdRead(on)
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  const held = hold.arm()
  const right = ui.post({ keys: [{ n: 3, key: 'right' }] }, { in: 'keys-tabs' })
  await held
  const enter = ui.post({ keys: [{ n: 4, key: 'return' }] }, { in: 'keys-tabs' })
  // The draw delivers the second post: without the order of the posts, it would act now.
  await ui.drawn()
  hold.open()
  await Promise.all([right, enter])
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('after a post whose handling fails, the posts after it are still handled', async ($, on) => {
  const hold = holdRead(on)
  const { ui, row, paths } = await fourTabs($, on)
  hold.error = new Error('the read failed')
  await ui.post({ move: paths[0] as string, line: 0, column: titleX(1), drag: await nextDrag(ui) }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await dragAt(ui, [[titleX(0), 0], [titleX(2), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await ui.unmount()
})

test('a press on the line before a tab or on its title shows the tab, and a press on the two columns of "✕" closes it', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Doc 1 has the columns 11 to 18: the line, a space, the title and a space.
  for (const x of [11, 12, 17, 18]) {
    await pressAt(ui, titleX(3), 0)
    await pressAt(ui, x, 0)
    expect([x, await inView(ui)]).toEqual([x, ['Doc 1']])
  }
  // In view, Doc 1 has "✕ " at the columns 19 and 20. After its close, Doc 2 has the same place.
  for (const [x, left] of [[19, ['Doc 0', 'Doc 2', 'Doc 3']], [20, ['Doc 0', 'Doc 3']]] as const) {
    await pressAt(ui, x, 0)
    expect([x, await row()]).toEqual([x, left])
  }
  await ui.unmount()
})

test('a press on a tab of the second line shows it or closes it, and a press beside the tabs does nothing', async ($, on) => {
  const files = docsOf(8)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // Doc 0 to Doc 5 are on the first line, Doc 6 and Doc 7 on the second line.
  const ui = await $.ui.mount(pane(60))
  await pressAt(ui, titleX(0), 1)
  expect(await inView(ui)).toEqual(['Doc 6'])
  // Below "+", right of the last tab, and below the row.
  for (const [x, y] of [[1, 1], [50, 1], [titleX(0), 2]] as const) await pressAt(ui, x, y)
  expect([await inView(ui), (await rowOf(ui)).length]).toEqual([['Doc 6'], 8])
  await pressAt(ui, 11, 1)
  expect([await inView(ui), await rowOf(ui)]).toEqual([['Doc 7'], ['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3', 'Doc 4', 'Doc 5', 'Doc 7']])
  await ui.unmount()
})

test('a title that is wider than a line is cut, and a character of 2 columns counts for 2', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'A title that is much longer than the room of its tab')
  // 11 characters of 2 columns each: 22 columns.
  await show($, NOTES, '計画と資料の一覧と説明')
  const ui = await $.ui.mount(pane(60))
  // A line has 57 columns, 51 of them for a title that is not in view.
  expect(await textsOf(ui)).toEqual([' + │•A title that is much longer than the room of its t… ', '   │•計画と資料の一覧と説明 ✕ '])
  expect((await tabsOf(ui)).map(one => [one.line, one.at, one.width])).toEqual([[0, 0, 3], [0, 3, 54], [1, 3, 27]])
  // The close mark is after the 22 columns of the title.
  await pressAt(ui, 28, 1)
  expect((await rowOf(ui)).length).toBe(1)
  await ui.unmount()
})

test('the full window of /sidecar and the desktop app draw the same tab row as the docked pane', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const docked = await $.ui.mount(pane(60))
  const expected = await textsOf(docked)
  expect(expected).toEqual([' + │•Plan │•Notes ✕ '])
  await docked.unmount()
  for (const props of [fullPane(60), { ...pane(60), surface: 'desktop' } as const]) {
    const ui = await $.ui.mount(props)
    expect([props.surface, props.props.placement, await textsOf(ui)]).toEqual([props.surface, props.props.placement, expected])
    expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 1, paddingLeft: 1 })
    await ui.unmount()
  }
})

test('the pointer over a tab of the second line lights its title, and over the space below "+" no title', async ($, on) => {
  const files = docsOf(8)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(60))
  const lit = async () => (await linesOf(ui as never)).flatMap(line => line.parts).filter(part => part.props.backgroundColor === '#3d3558').map(part => part.text.trim().replace(/^•/, '')).filter(text => text !== '')
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  for (const [x, y, titles] of [[titleX(0), 0, ['Doc 0']], [titleX(0), 1, ['Doc 6']], [1, 1, []]] as const) {
    await pointer({ type: 'move', x, y, in: 'tab-row' })
    expect([x, y, await lit()]).toEqual([x, y, titles])
  }
  await ui.unmount()
})

// After /reload-plugins, Claude Code first draws the new module with the props of the old drawing. A throw there takes the
// tab row away until the pane closes.
test('Q4 R1: with the props of the version before the lines, the module draws an empty box', () => {
  const before = { tabs: [{ path: PLAN, title: 'Plan' }], first: 0, count: 1, room: 20, columns: 57, view: PLAN, mark: '', drags: 0 }
  const elements = { Box: 'Box', Text: 'Text' }
  const drawn = Tabs(before as never, { elements, onPointer: () => undefined } as never) as unknown as { type: string; children?: unknown[] }
  expect([drawn.type, drawn.children ?? []]).toEqual(['Box', []])
})

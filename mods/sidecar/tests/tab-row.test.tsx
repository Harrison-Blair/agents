import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { openDocked } from '../hooks/actions'
import { register } from '../hooks/register.tsx'
import { FOLDER, PLAN, NOTES, pane, show, engine, textOf, linesOf, labelsOf, pressAt, press, START, THIRD, inView, kept, resumable, rowsOf, fullPane, ring, stopKey, markedOf, fourTabs, titleX, partsOf, docsOf, titlesOf } from './helpers'
import type { Drawn, Mount } from './helpers'

// The mobile app and VS Code have no `Client` element. They draw an empty Box for it.
test('a surface with no Client element draws the document and its tab', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(60), surface })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
    expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕'])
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
  // The "+" tab is the first tab. Each tab has its title and its close mark.
  expect(await labelsOf(ui)).toEqual(['+', 'Plan', '✕', 'Notes', '✕'])
  const texts = async (line: number) => (await linesOf(ui))[line]?.parts.map(part => part.text)
  // The two tabs share the 57 columns of the document. After the "+" tab and its two columns (7), each tab has 25
  // columns: a title room of 18, 6 columns of borders, spaces, and close mark, and one column after it.
  // The tabs fit: the 3 lines of the tabs, with no bar.
  expect(await texts(0)).toEqual([' ', '╭───╮ ', `╭${'─'.repeat(22)}╮ `, `╭${'─'.repeat(22)}╮ `])
  expect(await texts(1)).toEqual([' ', '│', ' ', '+', ' ', '│ ', '│ ', 'Plan', ' ', '✕', ' │ ', '│ ', 'Notes', ' ', '✕', ' │ '])
  // The tab in view is open to the document. The line fills the row.
  expect(await texts(2)).toEqual([`─┴───┴─┴${'─'.repeat(22)}┴─╯${' '.repeat(22)}╰─`])
  expect((await linesOf(ui)).map(line => line.columns)).toEqual([57, 57, 57])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await press(ui, PLAN)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  // With the selector in view, the line is open below "+" and closed below the two tabs.
  await press(ui, 'pick')
  expect(await texts(2)).toEqual([`─╯   ╰─┴${'─'.repeat(22)}┴─┴${'─'.repeat(22)}┴─`])
  await ui.unmount()
})

test('with no open tab, the 3 lines show "+" alone, open below it', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  await press(ui, `close ${PLAN}`)
  expect(await inView(ui)).toEqual(['+'])
  const lines = await linesOf(ui)
  expect(lines.map(line => line.parts.map(part => part.text).join(''))).toEqual([
    ' ╭───╮ ',
    ' │ + │ ',
    `─╯   ╰─${'─'.repeat(50)}`,
  ])
  expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 3, paddingLeft: 1 })
  await ui.unmount()
})

test('the tabs in the row share the row in equal parts: title rooms 77, 35, 21, and 14 at a pane of 94 columns', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 6; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  const titles = ['Plan', 'A longer title of the second tab', 'C', 'D', 'E', 'F']
  // The pane of 94 columns has 91 columns for the tab row. The "+" tab and its two columns use 7. The tabs share the
  // other 84 columns: each tab is its title room, 6 columns of borders, spaces, and close mark, and one column after it.
  for (const [count, room] of [[1, 77], [2, 35], [3, 21], [4, 14]] as const) {
    await show($, paths[count - 1] as string, titles[count - 1] as string)
    const ui = await $.ui.mount(pane(94))
    const lines = await linesOf(ui)
    const [top, middle, bottom] = lines
    const boxes = (middle?.parts ?? []).filter(part => part.isBox)
    // Each title box has the same width, at the same distance from the box before it.
    expect(boxes.map(box => box.width)).toEqual(Array(count).fill(room))
    expect(boxes.map(box => box.x)).toEqual(Array.from({ length: count }, (_, index) => 9 + index * (room + 7)))
    // Claude Code cuts a long title at the end of its box.
    expect(boxes.map(box => box.props.wrap)).toEqual(Array(count).fill('truncate-end'))
    // The close mark is at the right of each tab. The last tab ends at the last column of the row.
    const closes = (middle?.parts ?? []).filter(part => part.text === '✕').map(part => part.x)
    expect(closes).toEqual(boxes.map(box => box.x + room + 1))
    // The tabs fit: the 3 lines of the tabs, with no bar.
    expect(lines.map(line => line.columns)).toEqual([91, 91, 91])
    expect([top?.parts[1]?.text, bottom?.parts[0]?.text.slice(0, 7)]).toEqual(['╭───╮ ', '─┴───┴─'])
    await ui.unmount()
  }
  // With 5 and 6 tabs, the row shows 4 tabs with a title room of 14, and the bar above the 3 lines of the tabs.
  for (const count of [5, 6]) {
    await show($, paths[count - 1] as string, titles[count - 1] as string)
    const ui = await $.ui.mount(pane(94))
    const lines = await linesOf(ui)
    const [bar, top, middle] = lines
    expect((middle?.parts ?? []).filter(part => part.isBox).map(box => box.width)).toEqual(Array(4).fill(14))
    expect(lines.map(line => line.columns)).toEqual([91, 91, 91, 91])
    expect([bar?.parts[1]?.text, top?.parts[1]?.text]).toEqual(['◀', '╭───╮ '])
    expect(await inView(ui)).toEqual([titles[count - 1]])
    await ui.unmount()
  }
})

test('at a pane of 71 columns the title rooms are 54, 23, and 13, and 4 or more tabs show 3 tabs in the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 6; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  // The tab row has 68 columns, 61 after the "+" tab. 4 tabs of 15 columns would have a title room of 8, less than 12.
  // 3 tabs have 20 columns each, and the one column that is left follows the last tab.
  for (const [count, shown, room, bar] of [[1, 1, 54, 0], [2, 2, 23, 0], [3, 3, 13, 0], [4, 3, 13, 68], [6, 3, 13, 68]] as const) {
    for (const path of paths.slice(0, count)) await show($, path, 'Doc')
    const ui = await $.ui.mount(pane(71))
    const lines = await linesOf(ui)
    const [top, middle] = lines.slice(-3)
    const boxes = (middle?.parts ?? []).filter(part => part.isBox)
    // The bar is a 4th line, above the 3 lines of the tabs.
    const barColumns = lines.length === 4 ? lines[0]?.columns : 0
    expect([count, boxes.map(box => box.width), barColumns, lines.length]).toEqual([count, Array(shown).fill(room), bar, bar ? 4 : 3])
    expect(top?.columns).toBe(7 + shown * (room + 7))
    await ui.unmount()
  }
})

test('the title of each tab is in the center of its title room', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  const titles = ['Plan', 'B', 'C', 'A longer title of the fourth tab']
  // The pane of 109 columns has 99 columns after the "+" tab: one tab has a title room of 92, each of 4 tabs one of 17.
  for (const [count, room] of [[1, 92], [4, 17]] as const) {
    for (let index = 0; index < count; index++) await show($, paths[index] as string, titles[index] as string)
    const ui = await $.ui.mount(pane(109))
    const root = (await ui.find({ type: 'Box', in: 'tab-row' })) as Drawn
    // The line of the titles: each document tab is a Box, and the Box with a width in it is the title room.
    const rooms = (root.children?.[1]?.children ?? [])
      .flatMap(tab => (tab.type === 'Box' ? tab.children ?? [] : []))
      .filter(node => node.type === 'Box' && typeof node.props?.width === 'number')
    expect(rooms.map(one => textOf(one))).toEqual(titles.slice(0, count))
    // Claude Code puts the spare columns of each room on the two sides of its title.
    expect(rooms.map(one => [one.props?.width, one.props?.justifyContent])).toEqual(Array(count).fill([room, 'center']))
    await ui.unmount()
  }
})

test('the row shows at most 4 tabs, and fewer tabs when a title room would be less than 12 columns', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // A pane of 86 columns has 83 columns for the tab row: the "+" tab and its two columns (7), and 4 tabs of 19 with a
  // title room of 12. One column less gives 4 tabs a title room of 11, so the row shows 3. The same at 3 and at 2 tabs.
  for (const [columns, count] of [[200, 4], [86, 4], [85, 3], [67, 3], [66, 2], [48, 2], [47, 1]] as const) {
    const ui = await $.ui.mount(pane(columns))
    const middle = (await titlesOf(ui)).titles
    expect([columns, (middle?.parts ?? []).filter(part => part.isBox).length]).toEqual([columns, count])
    await ui.unmount()
  }
})

test('with 4 tabs, a pane of 86 columns shows the 4 tabs with no bar, and a pane of 85 columns 3 tabs and the bar', async ($, on) => {
  const files = docsOf(4)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  for (const [columns, count, hasBar] of [[86, 4, false], [85, 3, true]] as const) {
    const ui = await $.ui.mount(pane(columns))
    const lines = await linesOf(ui)
    const titles = (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
    const isBar = lines.some(line => line.parts.some(part => part.text === '◀'))
    expect([columns, titles.length, isBar]).toEqual([columns, count, hasBar])
    await ui.unmount()
  }
})

test('a pane too narrow for one whole tab shows one narrower tab with its close mark, and the bar moves the row by one tab', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 3; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The docked pane at its least width of 23 columns has 20 columns for the tab row. A tab needs 23 after the "+" tab.
  // The one tab gets the 13 columns that are left: "│ " (columns 7 and 8), a title room of 6 (9 to 14), " ✕ │" (15 to 18),
  // and one column after it (19).
  const ui = await $.ui.mount(pane(23))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect([await row(), await inView(ui)]).toEqual([['Doc 2'], ['Doc 2']])
  // The bar, then the 3 lines of the tabs.
  const lines = await linesOf(ui)
  const [bar, , middle] = lines
  expect(lines.map(line => line.columns)).toEqual([20, 20, 20, 20])
  expect((middle?.parts ?? []).filter(part => part.isBox).map(box => [box.x, box.width])).toEqual([[9, 6]])
  // The close mark and the right border are in the row.
  expect((middle?.parts ?? []).filter(part => part.text === '✕').map(part => part.x)).toEqual([16])
  expect(middle?.columns).toBe(20)
  // The bar: "◀" at column 7, a track of columns 8 to 18, "▶" at column 19. The thumb has 1 / 3 of the 11 columns
  // of the track: 4 (rounded). It is at the end: 7 columns before it. The track is a thin line, the thumb a heavy line.
  expect(bar?.parts.map(part => part.text)).toEqual([' '.repeat(7), '◀', '─'.repeat(7), '━'.repeat(4), '', '▶'])
  expect(bar?.parts.map(part => part.props.dimColor)).toEqual([undefined, undefined, true, undefined, true, undefined])
  await pressAt(ui, 7, 0)
  expect(await row()).toEqual(['Doc 1'])
  // The row shows Doc 1, the second of 3 places: 7 × 1 / 2 = 3.5, so 4 columns of track before the thumb, 3 after it.
  expect((await linesOf(ui))[0]?.parts.map(part => part.text)).toEqual([' '.repeat(7), '◀', '─'.repeat(4), '━'.repeat(4), '─'.repeat(3), '▶'])
  await pressAt(ui, 19, 0)
  expect(await row()).toEqual(['Doc 2'])
  await press(ui, 'pick')
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('a pane of 23 columns with one tab shows one framed tab with a title room of 6', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'A long plan title')
  const ui = await $.ui.mount(pane(23))
  const lines = await linesOf(ui)
  // The tab row has 20 columns: the "+" tab and its two columns (7), and the tab of 13: "│ ", a room of 6, " ✕ │".
  expect(lines.map(line => line.parts.filter(part => !part.isBox).map(part => part.text).join(''))).toEqual([
    ` ╭───╮ ╭${'─'.repeat(10)}╮ `,
    ' │ + │ │  ✕ │ ',
    `─┴───┴─╯${' '.repeat(10)}╰─`,
  ])
  expect(lines[1]?.parts.filter(part => part.isBox).map(box => [box.x, box.width, box.text])).toEqual([[9, 6, 'A long plan title']])
  expect(lines.map(line => line.columns)).toEqual([20, 20, 20])
  await ui.unmount()
})

test('the close mark of a tab closes only that tab, and the tab on its right comes into view', async ($, on) => {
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
  // A tab that is not in view closes: the tab in view stays.
  await press(ui, `close ${PLAN}`)
  expect(await titles()).toEqual(['+', 'Third'])
  expect(await inView(ui)).toEqual(['Third'])
  expect(closes).toEqual([])
  // The close of the last tab closes the pane.
  await press(ui, `close ${THIRD}`)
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

// The text that one row of the tab area shows, in columns.
function columnsOf(node: Drawn | string): number {
  if (typeof node === 'string') return [...node].length
  return (node.children ?? []).reduce((sum: number, child) => sum + columnsOf(child as Drawn | string), 0)
}

test('tabs that do not fit slide by whole tabs, and a bar above them shows the part in view', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 12; index++) files[`${FOLDER}/doc${index}.md`] = `Document ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Document ${path.replace(/\D/g, '')}`)
  // The document has 127 columns. After the "+" tab, 120 columns hold 4 tabs of 30 columns.
  const ui = await $.ui.mount(pane(130))
  const lines = await linesOf(ui)
  for (const line of lines.slice(1)) expect(line.columns).toBeLessThanOrEqual(127)
  // The bar and the 3 lines of the tabs: 4 lines.
  expect(lines.map(line => line.columns)).toEqual([127, 127, 127, 127])
  // The new tab is in view: the row shows the last 4 tabs, and the "+" tab stays first.
  expect(await labelsOf(ui)).toEqual(['+', ...[8, 9, 10, 11].flatMap(index => [`Document ${index}`, '✕'])])
  expect(await inView(ui)).toEqual(['Document 11'])
  // The bar is above the tabs: from the column after the "+" tab to the edge. An arrow at each end.
  // The thumb has 4 / 12 of the 118 columns of the track: 39. It is at the end: 79 columns before it.
  expect(lines[0]?.parts.map(part => part.text)).toEqual([' '.repeat(7), '◀', '─'.repeat(79), '━'.repeat(39), '', '▶'])
  expect(lines[0]?.columns).toBe(127)
  await ui.unmount()
})

test('the arrows of the bar move the row by one tab, and a press or a drag on its track moves it to that position', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 12; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const firstTab = async () => (await labelsOf(ui))[1]
  // The row shows tabs 8 to 11. The left arrow is in column 7, the right arrow in column 126.
  await pressAt(ui, 7, 0)
  expect(await firstTab()).toBe('Doc 7')
  await pressAt(ui, 7, 0)
  expect(await firstTab()).toBe('Doc 6')
  await pressAt(ui, 126, 0)
  expect(await firstTab()).toBe('Doc 7')
  // The columns before the left arrow do nothing.
  await pressAt(ui, 0, 0)
  await pressAt(ui, 6, 0)
  expect(await firstTab()).toBe('Doc 7')
  // The track is columns 8 to 125, for the first tabs 0 to 8.
  await pressAt(ui, 8, 0)
  expect(await firstTab()).toBe('Doc 0')
  await pressAt(ui, 7, 0)
  expect(await firstTab()).toBe('Doc 0')
  // A drag: the row follows the pointer, also past the ends of the bar and below it.
  const pointer = (type: 'down' | 'move' | 'up', x: number, y: number) =>
    ui.pointer({ type, x, y, button: 'left', in: 'tab-row' })
  await pointer('down', 20, 0)
  // 8 × 12 / 117 = 0.8
  expect(await firstTab()).toBe('Doc 1')
  await pointer('move', 58, 2)
  // 8 × 50 / 117 = 3.4
  expect(await firstTab()).toBe('Doc 3')
  await pointer('move', 140, 5)
  expect(await firstTab()).toBe('Doc 8')
  await pointer('up', 140, 5)
  // After the drag, a move with the button down does not move the row.
  await pointer('move', 20, 0)
  expect(await firstTab()).toBe('Doc 8')
  // The right arrow at the end and the thumb under the pointer.
  await pressAt(ui, 126, 0)
  expect(await firstTab()).toBe('Doc 8')
  // The tab in view can be out of the row after a move of the bar.
  await pressAt(ui, 8, 0)
  expect(await inView(ui)).toEqual([])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text.')
  await ui.unmount()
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
  // A person drags a tab by its title: each press and move is on the line of the titles (row 1).
  // To the right, one place at a time. The press shows the tab.
  await pointer({ type: 'down', x: titleX(0), y: 1, button: 'left', in: 'tab-row' })
  expect(await inView(ui)).toEqual(['Doc 0'])
  await pointer({ type: 'move', x: titleX(0) + 15, y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(1), y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: titleX(2), y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await pointer({ type: 'up', x: titleX(2), y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  // A move after the release moves nothing.
  await pointer({ type: 'move', x: titleX(0), y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  // To the left, over two places in one move.
  await dragAt(ui, [[titleX(3), 1], [titleX(1), 1]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  // Back to the start place: the old order.
  await dragAt(ui, [[titleX(1), 1], [titleX(3), 1], [titleX(1), 1]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  // A press with no move shows the tab and moves nothing.
  await dragAt(ui, [[titleX(2), 1]])
  expect(await row()).toEqual(['Doc 1', 'Doc 3', 'Doc 2', 'Doc 0'])
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('a drag stops after "+" and at the last tab of the row, also with the pointer outside the row', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Over "+", and left of the pane: the tab stops at the first place.
  await dragAt(ui, [[titleX(2), 0], [3, 0], [-20, 0]])
  expect(await row()).toEqual(['Doc 2', 'Doc 0', 'Doc 1', 'Doc 3'])
  // Past the last tab, and right of the pane: the tab stops at the last place.
  await dragAt(ui, [[titleX(1), 0], [110, 0], [400, 0]])
  expect(await row()).toEqual(['Doc 2', 'Doc 1', 'Doc 3', 'Doc 0'])
  // The pointer above and below the row, over the document and the chat: the column chooses the place.
  await dragAt(ui, [[titleX(3), 0], [titleX(2), -5], [titleX(1), 0], [titleX(0), 30]])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 1', 'Doc 3'])
  await ui.unmount()
})

test('a press on "+" or on a close mark starts no drag', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await dragAt(ui, [[3, 0], [titleX(2), 0]])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  expect(await inView(ui)).toEqual(['+'])
  // The close mark of Doc 1 is at column 7 + 23 + 19. The close acts at the press, and the move moves nothing.
  await dragAt(ui, [[7 + 23 + 19, 0], [titleX(3), 0]])
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  expect(paths.length).toBe(4)
  await ui.unmount()
})

test('in a row that slid, a drag moves the tab among the tabs in view, to the right place of the list, and the row does not slide', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  resumable(on)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // At 130 columns the row shows 4 tabs, each 30 columns wide. The bar moves the row to start at Doc 3.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await pressAt(ui, 7, 0)
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  // Drag Doc 3, the first tab in view, to the last place in view, past the edge.
  await dragAt(ui, [[10, 1], [40, 1], [80, 1], [130, 1]])
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 3'])
  // The whole list: Doc 3 is at the place of Doc 6, before Doc 7.
  await pressAt(ui, 127, 0)
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 3', 'Doc 7'])
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 4'])
  // The order is a fact of the conversation: it comes back after a continue.
  await ui.unmount()
  await $.session.start(START)
  const again = await $.ui.mount(pane(130))
  await pressAt(again, 8, 0)
  await pressAt(again, 8, 0)
  const order: string[] = []
  for (let step = 0; step < 4; step++) {
    order.push(...(await labelsOf(again)).filter(one => one !== '✕').slice(1))
    await pressAt(again, 127, 0)
  }
  expect([...new Set(order)]).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 4', 'Doc 5', 'Doc 6', 'Doc 3', 'Doc 7'])
  await again.unmount()
})

test('the list can change under a drag: the drag goes on with the tab by path, and a tab that went is not moved', async ($, on) => {
  const { ui, row, paths, files } = await fourTabs($, on)
  files[PLAN] = 'The plan.'
  // The row holds 4 tabs: with Doc 3 closed, a new tab fits.
  await press(ui, `close ${paths[3]}`)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  // Claude shows a new document: it comes in at the end, and the 4 tabs have a title room of 16 again.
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
  await press(ui, `close ${paths[2]}`)
  // The dragged tab closes: the moves after it move nothing, and nothing breaks.
  await press(ui, `close ${paths[0]}`)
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
  await press(ui, `close ${paths[0]}`)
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
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  // A drag of Doc 0 to the end: the press puts the mark on Doc 0, and the mark stays on it at its new place.
  await dragAt(ui, [[titleX(0), 0], [titleX(3), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 0'])
  // The drag is a press with the pointer: the keys are on Doc 0 with no mark, and Left goes on from Doc 0.
  expect(await markedOf(ui)).toEqual([])
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['Doc 3'])
  await ui.unmount()
})

test('a dragged tab that a show moves out of the row is not moved, and a move for a tab that is gone changes nothing', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths.slice(0, 7)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // At 130 columns the row shows 4 tabs: Doc 3 to Doc 6.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: 10, y: 1, button: 'left', in: 'tab-row' })
  // Claude shows Doc 7: the row slides to it, and Doc 3 leaves the row.
  await show($, paths[7] as string, 'Doc 7')
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await pointer({ type: 'move', x: 60, y: 1, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: 60, y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // A move that the tab row posts for a tab that closed in the meantime.
  await press(ui, `close ${paths[4]}`)
  const before = await row()
  expect(before).toEqual(['Doc 3', 'Doc 5', 'Doc 6', 'Doc 7'])
  await ui.post({ move: paths[4] as string, to: 0, drag: (await nextDrag(ui)) - 1 }, { in: 'tab-row' })
  expect(await row()).toEqual(before)
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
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
  // A shake of 8 moves over the border between place 1 and place 2 (columns 52 and 53), ending on each side.
  for (const [end, order] of [[52, ['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3']], [53, ['Doc 0', 'Doc 2', 'Doc 1', 'Doc 3']]] as const) {
    await event('down', titleX(1))
    const shake = [53, 52, 53, 52, 53, 52, 53, end]
    await Promise.all(shake.map(x => event('move', x)))
    await event('up', end)
    expect([end, await row()]).toEqual([end, order])
    await dragAt(ui, [[titleX(order.indexOf('Doc 1')), 0], [titleX(1), 0]])
  }
  // A slow drag over three places writes the list three times. Moves over the place of the tab write nothing.
  writes.count = 0
  await dragAt(ui, [[titleX(0), 0], [titleX(0) + 5, 0], [titleX(1), 0], [titleX(1) + 5, 0], [titleX(2), 0], [titleX(3), 0], [titleX(3) + 5, 0]])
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
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await ring($, 'keys-tabs')
  expect(await markedOf(ui)).toEqual(['Doc 3'])
  seen.opens.length = 0
  // The press of the same frame did not arrive: only the move of Doc 0 to place 2, with the number of a new drag.
  const number = await nextDrag(ui)
  await ui.post({ move: paths[0] as string, to: 2, drag: number }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  expect(await inView(ui)).toEqual(['Doc 0'])
  // A drag is a press with the pointer: the keys are on Doc 0, with no mark.
  expect(await markedOf(ui)).toEqual([])
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent', focus: true }])
  // The next move of the same drag asks for nothing again.
  await ui.post({ move: paths[0] as string, to: 3, drag: number }, { in: 'tab-row' })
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
  const lit = async () => (await linesOf(ui as never)).flatMap(line => line.parts).filter(part => part.props.backgroundColor === '#3d3558').map(part => part.text.trim())
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'move', x: titleX(0), y: 0, in: 'tab-row' })
  expect(await lit()).toEqual(['Doc 0'])
  await pointer({ type: 'down', x: titleX(0), y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: titleX(2), y: 0, button: 'left', in: 'tab-row' })
  expect(await lit()).toEqual(['Doc 0'])
  await pointer({ type: 'up', x: titleX(2) + 16, y: 0, button: 'left', in: 'tab-row' })
  expect(await lit()).toEqual(['✕'])
  await ui.unmount()
})

test('the column between two tabs belongs to the tab on its left, and the border column after it to the next tab', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // Tab 1 starts at column 30. Column 29 is the gap after tab 0.
  await dragAt(ui, [[titleX(0), 0], [29, 0]])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await dragAt(ui, [[titleX(0), 0], [30, 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('a down on the bar and a move that reach the module before the next draw drag the thumb', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await Promise.all([
    pointer({ type: 'down', x: 9, y: 0, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: 120, y: 0, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: 120, y: 0, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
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
  const { ui, row } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const event = (type: string, x: number) => pointer({ type, x, y: 0, button: 'left', in: 'tab-row' })
  // The close mark of Doc 1, then a move over Doc 2.
  await Promise.all([event('down', 7 + 23 + 19), event('move', titleX(2))])
  await event('up', titleX(2))
  expect(await row()).toEqual(['Doc 0', 'Doc 2', 'Doc 3'])
  await Promise.all([event('down', 3), event('move', titleX(1))])
  await event('up', titleX(1))
  // The selector shows the closed Doc 1, and no tab moved.
  expect((await rowsOf(ui)).map(one => one.cells[0])).toEqual(['Doc 1'])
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
  const rowAgain = async () => (await labelsOf(again)).filter(one => one !== '✕').slice(1)
  expect(await inView(again)).toEqual(['Doc 0'])
  const pointer = (again as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await Promise.all([
    pointer({ type: 'down', x: titleX(2), y: 0, button: 'left', in: 'tab-row' }),
    pointer({ type: 'move', x: titleX(3), y: 0, button: 'left', in: 'tab-row' }),
  ])
  await pointer({ type: 'up', x: titleX(3), y: 0, button: 'left', in: 'tab-row' })
  expect(await rowAgain()).toEqual(['Doc 1', 'Doc 0', 'Doc 3', 'Doc 2'])
  expect(await inView(again)).toEqual(['Doc 2'])
  await again.unmount()
})

test('with the selector in view, a move whose press did not arrive shows the dragged tab', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  await press(ui, 'pick')
  expect(await inView(ui)).toEqual(['+'])
  await ui.post({ move: paths[3] as string, to: 3, drag: await nextDrag(ui) }, { in: 'tab-row' })
  expect(await inView(ui)).toEqual(['Doc 3'])
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await ui.unmount()
})

test('a dragged tab that a show moves out of the row at the right is not moved', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // At 130 columns the row shows 4 tabs: Doc 4 to Doc 7.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  const tabRow = await (ui as never as { find: (query: object) => Promise<{ props: { props: { room: number } } }> }).find({ type: 'Client', key: 'tab-row' })
  const span = tabRow.props.props.room + 7
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: 7 + span * 2 + 3, y: 1, button: 'left', in: 'tab-row' })
  // Claude shows Doc 0: the row slides to it, and Doc 6 leaves the row at the right, just after its last tab.
  await show($, paths[0] as string, 'Doc 0')
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pointer({ type: 'move', x: 10, y: 1, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x: 10, y: 1, button: 'left', in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await pressAt(ui, 127, 0)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  await ui.unmount()
})

test('a move with no button ends the hold of the thumb: a later move with the button does not slide the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 8; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  await pressAt(ui, 8, 0)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x: 9, y: 0, button: 'left', in: 'tab-row' })
  await pointer({ type: 'move', x: 40, y: 0, in: 'tab-row' })
  await pointer({ type: 'move', x: 70, y: 0, button: 'left', in: 'tab-row' })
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
  const first = ui.post({ move: paths[0] as string, to: 2, drag: number }, { in: 'tab-row' })
  // The next post comes in a later frame, while the first one waits for its read: a move of the next drag.
  await held
  const second = ui.post({ move: paths[3] as string, to: 0, drag: number + 1 }, { in: 'tab-row' })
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
  await ui.post({ move: paths[0] as string, to: 1, drag: await nextDrag(ui) }, { in: 'tab-row' })
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await dragAt(ui, [[titleX(0), 0], [titleX(2), 0]])
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 0', 'Doc 3'])
  await ui.unmount()
})

// The column of "✕" of the tab `index` of the row, as the line of the titles draws it.
async function closeX(ui: Mount, index: number) {
  return ((await titlesOf(ui)).titles?.parts.filter(part => part.text === '✕')[index] as { x: number }).x
}

test('a press on each of the 3 lines of a tab: in a title column it shows the tab, in the column of "✕" it closes the tab', async ($, on) => {
  const { ui, row } = await fourTabs($, on)
  // The top border (line 0), the line of the titles (line 1), and the bottom line (line 2), in the column of a title.
  for (const y of [0, 1, 2]) {
    await pressAt(ui, titleX(y), y)
    expect([y, await inView(ui)]).toEqual([y, [`Doc ${y}`]])
  }
  // The column of "✕" of the first tab, on each of the 3 lines.
  for (const [y, left] of [[0, ['Doc 1', 'Doc 2', 'Doc 3']], [1, ['Doc 2', 'Doc 3']], [2, ['Doc 3']]] as const) {
    await pressAt(ui, await closeX(ui, 0), y)
    expect([y, await row()]).toEqual([y, left])
  }
  await ui.unmount()
})

test('with the bar, the 3 lines of the tabs start 1 row lower: a press on each of them shows or closes the tab', async ($, on) => {
  const files = docsOf(7)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(103))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  for (const [y, index] of [[1, 0], [2, 1], [3, 2]] as const) {
    await pressAt(ui, titleX(index), y)
    expect([y, await inView(ui)]).toEqual([y, [`Doc ${3 + index}`]])
  }
  // Below the 3 lines, a press does nothing.
  await pressAt(ui, titleX(0), 4)
  expect([await row(), await inView(ui)]).toEqual([['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'], ['Doc 5']])
  // The column of "✕" of Doc 6 on the bottom line closes it.
  await pressAt(ui, await closeX(ui, 3), 3)
  expect(await row()).toEqual(['Doc 2', 'Doc 3', 'Doc 4', 'Doc 5'])
  await ui.unmount()
})

test('a long title and a title with characters of 2 columns keep the room of their tab, and the close marks stay in their columns', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'A title that is much longer than the room of its tab')
  // 11 characters of 2 columns each: 22 columns, more than the room of 18.
  await show($, NOTES, '計画と資料の一覧と説明')
  const ui = await $.ui.mount(pane(60))
  const middle = (await titlesOf(ui)).titles
  const boxes = (middle?.parts ?? []).filter(part => part.isBox)
  // Each title is in a box of the room of the tab, 18 columns. Claude Code cuts the title at the end of its box with "…".
  expect(boxes.map(box => [box.x, box.width, box.props.wrap])).toEqual([[9, 18, 'truncate-end'], [34, 18, 'truncate-end']])
  expect((middle?.parts ?? []).filter(part => part.text === '✕').map(part => part.x)).toEqual([28, 53])
  expect(middle?.columns).toBe(57)
  await ui.unmount()
})

test('the full window of /sidecar and the desktop app draw the same 3 lines of the tabs as the docked pane', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const textsOf = async (ui: Mount) => (await linesOf(ui as never)).map(line => line.parts.map(part => part.text).join(''))
  const docked = await $.ui.mount(pane(60))
  const expected = await textsOf(docked)
  expect(expected).toEqual([
    ` ╭───╮ ╭${'─'.repeat(22)}╮ ╭${'─'.repeat(22)}╮ `,
    ' │ + │ │ Plan ✕ │ │ Notes ✕ │ ',
    `─┴───┴─┴${'─'.repeat(22)}┴─╯${' '.repeat(22)}╰─`,
  ])
  await docked.unmount()
  for (const props of [fullPane(60), { ...pane(60), surface: 'desktop' } as const]) {
    const ui = await $.ui.mount(props)
    expect([props.surface, props.props.placement, await textsOf(ui)]).toEqual([props.surface, props.props.placement, expected])
    expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 3, paddingLeft: 1 })
    await ui.unmount()
  }
})

test('with the bar, the pointer over the bar lights no tab, and the pointer over a line of the tabs lights its title', async ($, on) => {
  const files = docsOf(7)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(103))
  const lit = async () => (await linesOf(ui as never)).flatMap(line => line.parts).filter(part => part.props.backgroundColor === '#3d3558').map(part => part.text.trim())
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'move', x: titleX(0), y: 0, in: 'tab-row' })
  expect(await lit()).toEqual([])
  for (const y of [1, 2, 3]) {
    await pointer({ type: 'move', x: titleX(0), y, in: 'tab-row' })
    expect([y, await lit()]).toEqual([y, ['Doc 3']])
  }
  await ui.unmount()
})

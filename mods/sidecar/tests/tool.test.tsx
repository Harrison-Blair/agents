import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { FOLDER, pane, show, engine, topOf, labelsOf, rowOf, press, scroll, START, inView, kept, resumable, rowsOf, fullPane, ring, stopKey, markedOf, rowsWithKeys, fourTabs, titleX, docsOf } from './helpers'

const TABS = 'mcp__sidecar__tabs'
// The note of a closed pane.
const CLOSED = 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'

// The note of a pane that is not on the screen, and the note of the line of the band that names an unread document.
const NOT_SHOWN = 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'
const newToRead = (title: string) => `The band above the prompt has the line "New to read: ${title}".`

// The model calls the tool `tabs`.
function tabsCall($: Engine, input: Record<string, unknown>) {
  return $.tool.run({ tool: TABS, tool_use_id: 'call', ...input } as never) as Promise<{ result?: string; deny?: string }>
}

// The titles of documents by number.
const docs = (...numbers: number[]) => numbers.map(one => `Doc ${one}`)

// Twelve tabs, Doc 0 to Doc 11. Doc 11 is in view.
async function twelveTabs($: Engine, on: On, mount: object = pane(130)) {
  const files = docsOf(12)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(mount as never)
  const row = () => rowOf(ui)
  expect(await row()).toEqual(docs(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11))
  return { ui, row, seen, paths, files }
}

test('the tool tabs waits behind the tool search, with the words of the requests at the start of its description and in its hint', async ($, on) => {
  const specs = engine(on, {}).tools
  await $.session.start(START)
  const spec = specs.tabs as Record<string, unknown>
  expect(String(spec.description).startsWith('Tab, close, rename, order, pane:')).toBe(true)
  expect([spec.isDeferred, spec.searchHint, spec.isReadOnly, spec.isDestructive]).toEqual([true, 'tab close rename order move pane sidecar', undefined, undefined])
  expect((spec.inputSchema as { properties: { action: { enum: string[] } } }).properties.action.enum).toEqual(['list', 'close', 'rename', 'move', 'view', 'open_pane', 'close_pane'])
  expect(specs.show?.isDeferred).toBe(false)
})

test('list gives the tabs in the order of the row, the tab in view, and whether the pane is open, with no "+"', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  await $.session.start(START)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  expect((await tabsCall($, { action: 'list' })).result).toBe([
    'The pane is open. The open tabs, in the order of the row:',
    `1. "Doc 0", ${paths[0]} (unread)`,
    `2. "Doc 1", ${paths[1]} (unread)`,
    `3. "Doc 2", ${paths[2]} (in view, unread)`,
    'The part of the document on the screen is not known: the pane did not measure it.',
  ].join('\n'))
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  // With the pane closed, the person sees no document and no selector, also after a visit to "+".
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'list' })).result).toBe([
    `${CLOSED} ${newToRead('Doc 1')} The open tabs, in the order of the row:`,
    `1. "Doc 0", ${paths[0]} (unread)`,
    `2. "Doc 1", ${paths[1]} (unread)`,
    `3. "Doc 2", ${paths[2]}`,
  ].join('\n'))
  for (const path of paths) await tabsCall($, { action: 'close', path })
  expect((await tabsCall($, { action: 'list' })).result).toBe('The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person. No tab is open.')
  await ui.unmount()
})

// A close by the tool and a close by a press give the same result in each state.
for (const by of ['press', 'tool'] as const) {
  test(`a close by the ${by}: the tab in view, another tab, a tab in the selector, and the last tab`, async ($, on) => {
    const files = docsOf(4)
    const seen = engine(on, files)
    const closes: unknown[] = []
    seen.onClose = e => closes.push(e)
    const values = kept(on)
    const paths = Object.keys(files) as string[]
    for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
    const ui = await $.ui.mount(pane(100))
    // Only the tab in view has a close mark, so the person first shows the tab.
    const shut = async (path: string) => {
      if (by === 'tool') return tabsCall($, { action: 'close', path })
      await press(ui, path)
      await press(ui, `close ${path}`)
    }
    const state = async () => [await labelsOf(ui), await inView(ui), values.shown, closes.length]
    await press(ui, paths[1] as string)
    await shut(paths[1] as string)
    expect(await state()).toEqual([['+', 'Doc 0', 'Doc 2', '✕', 'Doc 3'], ['Doc 2'], paths[2], 0])
    await shut(paths[0] as string)
    expect(await state()).toEqual([['+', 'Doc 2', '✕', 'Doc 3'], ['Doc 2'], paths[2], 0])
    await press(ui, 'pick')
    await tabsCall($, { action: 'close', path: paths[2] })
    expect(await state()).toEqual([['+', 'Doc 3'], ['+'], paths[3], 0])
    expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Doc 3', 'Doc 2', 'Doc 1', 'Doc 0'])
    await press(ui, paths[3] as string)
    await shut(paths[3] as string)
    expect([...(await state()).slice(2), values.docs]).toEqual(['', 1, { shape: 'docs-2', value: [] }])
    expect(Object.keys(files).length).toBe(4)
    await ui.unmount()
  })
}

test('a close by the tool while the selector shows a chosen row keeps the place of the chosen row', async ($, on) => {
  const { ui, paths } = await rowsWithKeys($, on)
  await stopKey(ui, 'down', 'keys-rows')
  await tabsCall($, { action: 'close', path: paths[4] })
  expect((await rowsOf(ui)).map(one => [one.group, one.cells[0], one.background])).toEqual([
    ['Open', 'Doc 3', undefined],
    ['Finished or closed', 'Doc 4', '#3d3558'], ['Finished or closed', 'Doc 2', undefined], ['Finished or closed', 'Doc 1', '#2b2640'], ['Finished or closed', 'Doc 0', undefined],
  ])
  await ui.unmount()
})

test('a close by the tool with the pane closed changes the tabs and opens no pane', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  await tabsCall($, { action: 'close_pane' })
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'close', path: paths[2] })).result).toBe(`The tab ${paths[2]} is closed. The file stays on disk.`)
  expect([seen.opens.length, seen.pane?.isPlaced === true]).toEqual([opens, false])
  const ui = await $.ui.mount(pane(100))
  expect([await labelsOf(ui), await inView(ui)]).toEqual([['+', 'Doc 0', 'Doc 1', '✕'], ['Doc 1']])
  await ui.unmount()
})

test('a close by the tool of the tab in view in a row of 12 tabs shows the next tab', async ($, on) => {
  const { ui, row, paths } = await twelveTabs($, on)
  await tabsCall($, { action: 'close', path: paths[11] })
  expect([await row(), await inView(ui)]).toEqual([docs(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10), docs(10)])
  await tabsCall($, { action: 'close', path: paths[0] })
  expect([await row(), await inView(ui)]).toEqual([docs(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), docs(10)])
  await ui.unmount()
})

test('a close by the tool of the marked tab moves the mark to the tab in view', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await tabsCall($, { action: 'close', path: paths[1] })
  expect([await markedOf(ui), await inView(ui)]).toEqual([['Doc 2'], ['Doc 2']])
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['Doc 2'])
  await ui.unmount()
})

test('rename gives the tab a new title in the row, in the kept values, and in the list of the project', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  expect((await tabsCall($, { action: 'rename', path: paths[0], title: 'Design' })).result).toBe(`The tab ${paths[0]} has the title "Design".`)
  expect(await labelsOf(ui)).toEqual(['+', 'Design', 'Doc 1', '✕'])
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: paths[0], title: 'Design', unread: 1 }, { path: paths[1], title: 'Doc 1', unread: 2 }] })
  // The list of the project is the file that each session of the project reads.
  expect((seen.store['documents -home-u-app']?.value as { title: string }[]).map(one => one.title)).toEqual(['Doc 1', 'Design'])
  await tabsCall($, { action: 'close', path: paths[0] })
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Doc 1', 'Design'])
  // A later show of the file with a different title changes the title again.
  await show($, paths[1] as string, 'Notes')
  expect(await labelsOf(ui)).toEqual(['+', 'Notes', '✕'])
  await ui.unmount()
})

test('move puts a tab at a place of the row; the tab in view, the mark and the place in the document go with the document', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ui.post({ rows: 60 }, { in: 'pane-ruler' })
  await scroll($, 4)
  const top = await topOf(ui)
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  expect((await tabsCall($, { action: 'move', path: paths[2], position: 1 })).result).toBe(`The tab ${paths[2]} is at position 1.`)
  const row = () => rowOf(ui)
  expect([await row(), await inView(ui), await markedOf(ui), await topOf(ui)]).toEqual([['Doc 2', 'Doc 0', 'Doc 1'], ['Doc 2'], ['Doc 1'], top])
  expect((values.docs as { value: Tab[] }).value.map(one => one.title)).toEqual(['Doc 2', 'Doc 0', 'Doc 1'])
  await tabsCall($, { action: 'move', path: paths[1], position: 2 })
  expect([await row(), await markedOf(ui)]).toEqual([['Doc 2', 'Doc 1', 'Doc 0'], ['Doc 1']])
  await ui.unmount()
})

test('a move by the tool in a row of 12 tabs moves the tab, and the tab in view stays', async ($, on) => {
  const { ui, row, paths } = await twelveTabs($, on)
  await tabsCall($, { action: 'move', path: paths[11], position: 1 })
  expect([await row(), await inView(ui)]).toEqual([docs(11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10), docs(11)])
  await tabsCall($, { action: 'move', path: paths[5], position: 12 })
  expect([await row(), await inView(ui)]).toEqual([docs(11, 0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 5), docs(11)])
  await ui.unmount()
})

test('view shows the document of a tab; with the keys in the tab row the mark goes to it', async ($, on) => {
  const { ui, seen, paths } = await twelveTabs($, on, { ...pane(130), props: { ...pane(130).props, isFocused: true } })
  await ring($, 'keys-tabs')
  await tabsCall($, { action: 'close_pane' })
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'view', path: paths[1] })).result).toBe(`The tab ${paths[1]} is the tab that the pane shows. ${CLOSED} ${newToRead('Doc 1')}`)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 1'], ['Doc 1']])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text 1.')
  // The tool opens no closed pane.
  expect(seen.opens.length).toBe(opens)
  // From the selector, after a press on "+": the keys go to Doc 3, with no mark after the press.
  await press(ui, 'pick')
  await tabsCall($, { action: 'view', path: paths[3] })
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 3'], []])
  await ui.unmount()
})

test('review 5-3: a view that the place check refuses after the second read of the file leaves the tab in view', async ($, on) => {
  const { ui, seen, paths, files } = await twelveTabs($, on)
  const path = paths[1] as string
  files[path] = '# Doc 1\n\n## Checks\n\nText 1.'
  // The first read of the call checks the place. A different program changes the heading before the second read.
  let reads = -1
  seen.duringRead = async () => {
    if (reads >= 0 && seen.reads.at(-1) === path && ++reads === 2) files[path] = '# Doc 1\n\n## Costs\n\nText 1.'
  }
  reads = 0
  const viewed = await tabsCall($, { action: 'view', path, heading: 'Checks' })
  expect([viewed.deny?.endsWith(`The tab ${path} is in view.`), await inView(ui)]).toEqual([true, ['Doc 1']])
  await ui.unmount()
})

test('open_pane opens a closed pane as /sidecar does, with the document that is new to read; a pane on the screen gets no open', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  expect((await tabsCall($, { action: 'close_pane' })).result).toBe(`The pane is closed. ${newToRead('Doc 0')} The tabs stay.`)
  expect([seen.pane?.isPlaced === true, values.open, await labelsOf(ui)]).toEqual([false, false, ['+', 'Doc 0', 'Doc 1']])
  const opens = seen.opens.length
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is open.')
  expect([seen.opens.slice(opens), values.open, await inView(ui)]).toEqual([[{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }], true, ['Doc 0']])
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('The pane is open.')
  expect(seen.opens.length).toBe(opens + 1)
  await ui.unmount()
})

test('open_pane on a terminal with no room for the pane says so and names /sidecar; the replies name the line of the band', async ($, on) => {
  const files = docsOf(1)
  engine(on, files, false)
  await $.session.start(START)
  await show($, Object.keys(files)[0] as string, 'Doc 0')
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe(`${NOT_SHOWN} ${newToRead('Doc 0')}`)
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${NOT_SHOWN} ${newToRead('Doc 0')} The open tabs, in the order of the row:`)
})

test('each wrong input gives an error that says what to send, and changes nothing', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  const before = [JSON.stringify(values), JSON.stringify(seen.store), seen.opens.length, await labelsOf(ui), await inView(ui)]
  const gone = `${FOLDER}/gone.md`
  const actions = '`list`, `close`, `rename`, `move`, `view`, `open_pane`, `close_pane`'
  const cases: [Record<string, unknown>, string][] = [
    [{}, `give \`action\` as one of ${actions}.`],
    [{ action: 'shuffle' }, `give \`action\` as one of ${actions}.`],
    [{ action: 7 }, `give \`action\` as one of ${actions}.`],
    [{ action: 'list', path: paths[0] }, 'the action `list` takes no other field, not `path`.'],
    [{ action: 'close_pane', force: true }, 'the action `close_pane` takes no other field, not `force`.'],
    [{ action: 'close', path: paths[0], title: 'X' }, 'the action `close` takes `path`, not `title`.'],
    [{ action: 'close' }, 'the action `close` needs `path`.'],
    [{ action: 'rename', path: paths[0] }, 'the action `rename` needs `path` and `title`.'],
    [{ action: 'move', position: 1 }, 'the action `move` needs `path` and `position`.'],
    [{ action: 'view', path: 5 }, 'give `path` as text.'],
    ...(['close', 'view'] as const).map(action => [{ action, path: gone }, `no open tab has the path ${gone}. Call the action \`list\` for the paths of the open tabs.`] as [Record<string, unknown>, string]),
    [{ action: 'rename', path: gone, title: 'X' }, `no open tab has the path ${gone}. Call the action \`list\` for the paths of the open tabs.`],
    [{ action: 'move', path: gone, position: 1 }, `no open tab has the path ${gone}. Call the action \`list\` for the paths of the open tabs.`],
    [{ action: 'rename', path: paths[0], title: '' }, 'give `title` as text that is not empty.'],
    [{ action: 'rename', path: paths[0], title: '   ' }, 'give `title` as text that is not empty.'],
    [{ action: 'rename', path: paths[0], title: 3 }, 'give `title` as text that is not empty.'],
    ...[0, 4, 1.5, '1', -1].map(position => [{ action: 'move', path: paths[0], position }, 'give `position` as a whole number from 1 to 3, the number of open tabs.'] as [Record<string, unknown>, string]),
  ]
  for (const [input, error] of cases) expect([input, (await tabsCall($, input)).deny]).toEqual([input, `sidecar: ${error}`])
  expect([JSON.stringify(values), JSON.stringify(seen.store), seen.opens.length, await labelsOf(ui), await inView(ui)]).toEqual(before)
  await ui.unmount()
})

test('a new title, a new order, and a pane closed by the tool stay after a continue', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  await tabsCall($, { action: 'rename', path: paths[0], title: 'Design' })
  await tabsCall($, { action: 'move', path: paths[2], position: 1 })
  await tabsCall($, { action: 'close_pane' })
  seen.opens.length = 0
  await $.session.start(START)
  expect([seen.opens, toasts]).toEqual([[], [{ text: 'Sidecar has 3 documents. The pane is closed: /sidecar opens it.', place: 'bar', key: 'restore', timeoutMs: 10000 }]])
  const ui = await $.ui.mount(pane(100))
  expect(await labelsOf(ui)).toEqual(['+', 'Doc 2', '✕', 'Design', 'Doc 1'])
  await ui.unmount()
})

test('in the full window each action but close_pane leaves the window open, and takes no keyboard', async ($, on) => {
  const files = docsOf(4)
  const seen = engine(on, files)
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  const opens = seen.opens.length
  for (const input of [
    { action: 'list' },
    { action: 'rename', path: paths[0], title: 'Design' },
    { action: 'move', path: paths[3], position: 1 },
    { action: 'view', path: paths[1] },
    { action: 'close', path: paths[2] },
    { action: 'open_pane' },
  ]) expect([input, (await tabsCall($, input)).deny]).toEqual([input, undefined])
  expect([seen.opens.length, closes.length, await inView(ui)]).toEqual([opens, 0, ['Doc 1']])
  await tabsCall($, { action: 'close_pane' })
  expect(closes.length).toBe(1)
  await ui.unmount()
})

test('a change by the tool during a drag stays, and the drag moves its tab', async ($, on) => {
  const { ui, row, paths } = await fourTabs($, on)
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  const at = (type: string, x: number) => pointer({ type, x, y: 0, button: 'left', in: 'tab-row' })
  // A move of another tab, and a rename, while the drag holds Doc 0.
  await at('down', titleX(0))
  await at('move', titleX(1))
  expect(await row()).toEqual(['Doc 1', 'Doc 0', 'Doc 2', 'Doc 3'])
  await tabsCall($, { action: 'move', path: paths[3], position: 1 })
  await tabsCall($, { action: 'rename', path: paths[0], title: 'Zero' })
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Zero', 'Doc 2'])
  await at('move', titleX(3))
  await at('up', titleX(3))
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2', 'Zero'])
  // A move of the held tab: the pointer moves it on from where the tool put it.
  await at('down', titleX(3))
  await tabsCall($, { action: 'move', path: paths[0], position: 1 })
  expect(await row()).toEqual(['Zero', 'Doc 3', 'Doc 1', 'Doc 2'])
  await at('move', titleX(1))
  await at('up', titleX(1))
  expect(await row()).toEqual(['Doc 3', 'Zero', 'Doc 1', 'Doc 2'])
  // A close of the held tab: the drag moves nothing after it.
  await at('down', titleX(1))
  await tabsCall($, { action: 'close', path: paths[0] })
  await at('move', titleX(0))
  await at('up', titleX(0))
  expect(await row()).toEqual(['Doc 3', 'Doc 1', 'Doc 2'])
  await ui.unmount()
})

test('R6, R7: with the pane moved above the prompt, list, view, and move say that the pane is not on the screen; docked again, the notes go', async ($, on) => {
  const files = docsOf(2)
  engine(on, files)
  await $.session.start(START)
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount({ ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } as const)
  await ui.drawn()
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${NOT_SHOWN} ${newToRead('Doc 1')} The open tabs, in the order of the row:`)
  expect((await tabsCall($, { action: 'view', path: paths[0] })).result).toBe(`The tab ${paths[0]} is the tab that the pane shows. ${NOT_SHOWN} ${newToRead('Doc 0')}`)
  expect((await tabsCall($, { action: 'move', path: paths[0], position: 2 })).result).toBe(`The tab ${paths[0]} is at position 2. ${NOT_SHOWN} ${newToRead('Doc 0')}`)
  await ui.unmount()
  // The docked pane shows its tabs: no note.
  const docked = await $.ui.mount(pane(100))
  await docked.drawn()
  expect((await tabsCall($, { action: 'move', path: paths[0], position: 1 })).result).toBe(`The tab ${paths[0]} is at position 1.`)
  expect((await tabsCall($, { action: 'view', path: paths[1] })).result).toBe(`The tab ${paths[1]} is in view.`)
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${CLOSED} ${newToRead('Doc 1')} The open tabs, in the order of the row:`)
  await docked.unmount()
})

// The state of the pane as the person sees it, and the note that each reply about the pane gives in it. While the
// pane has its seat, the pane shows the documents.
const PANE_NOTES: [string, string][] = [
  ['behind', 'The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area.'],
  ['open', ''],
]
for (const [state, note] of PANE_NOTES) {
  test(`with the pane ${state}, list, view, open_pane, and show say what the person sees`, async ($, on) => {
    const files = docsOf(3)
    const seen = engine(on, files)
    const paths = Object.keys(files) as string[]
    for (const path of paths.slice(0, 2)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
    const ui = await $.ui.mount(pane(100))
    await ui.drawn()
    if (state === 'behind') seen.pane = { isPlaced: true, isShown: false }
    const opens = seen.opens.length
    // While the pane is not on the screen, the note also names the document that is new to read.
    const noteOf = (title: string) => (note === '' ? '' : `${note} ${newToRead(title)}`)
    expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${noteOf('Doc 1') || 'The pane is open.'} The open tabs, in the order of the row:`)
    expect((await tabsCall($, { action: 'view', path: paths[0] })).result).toBe(note === '' ? `The tab ${paths[0]} is in view.` : `The tab ${paths[0]} is the tab that the pane shows. ${noteOf('Doc 0')}`)
    expect((await tabsCall($, { action: 'open_pane' })).result).toBe(noteOf('Doc 0') || 'The pane is open.')
    expect(seen.opens.length).toBe(opens)
    expect((await show($, paths[2] as string, 'Doc 2')).result).toBe(note === '' ? 'The display area shows "Doc 2".' : `"Doc 2" is the tab that the display area shows. ${noteOf('Doc 2')}`)
    await ui.unmount()
  })
}

// While the pane is not on the screen (waiting for room, moved above the prompt of a narrow fullscreen terminal), the replies
// say so and name the line "New to read" of the band.
for (const state of ['waiting', 'above the prompt'] as const) {
  test(`with the pane ${state}, list, view, and show say that the pane is not on the screen, and name the line of the band`, async ($, on) => {
    const files = docsOf(3)
    const seen = engine(on, files)
    await $.session.start(START)
    const paths = Object.keys(files) as string[]
    for (const path of paths.slice(0, 2)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
    const ui = await $.ui.mount(state === 'above the prompt' ? { ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } as const : pane(100))
    await ui.drawn()
    if (state === 'waiting') seen.pane = { isPlaced: false, isShown: false }
    expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${NOT_SHOWN} ${newToRead('Doc 1')} The open tabs, in the order of the row:`)
    expect((await tabsCall($, { action: 'view', path: paths[0] })).result).toBe(`The tab ${paths[0]} is the tab that the pane shows. ${NOT_SHOWN} ${newToRead('Doc 0')}`)
    expect((await show($, paths[2] as string, 'Doc 2')).result).toBe(`"Doc 2" is the tab that the display area shows. ${NOT_SHOWN} ${newToRead('Doc 2')}`)
    await ui.unmount()
  })
}

test('after a close, a pane that an open creates is not in the seat above the prompt of the draw before the close', async ($, on) => {
  const files = docsOf(3)
  const seen = engine(on, files)
  await $.session.start(START)
  const paths = Object.keys(files) as string[]
  for (const path of paths.slice(0, 2)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const narrow = await $.ui.mount({ ...pane(98), props: { ...pane(98).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } as const)
  await narrow.drawn()
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe(`${NOT_SHOWN} ${newToRead('Doc 1')} The open tabs, in the order of the row:`)
  await tabsCall($, { action: 'close_pane' })
  await narrow.unmount()
  // A wider terminal: the open of show places the pane in the dock, before its first draw.
  seen.pane = undefined
  expect((await show($, paths[2] as string, 'Doc 2')).result).toBe('The display area shows "Doc 2".')
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('The pane is open. The open tabs, in the order of the row:')
})

test('R7: with no surface and no person, show says that no person sees the session, open_pane gives no reason text of Claude Code, and list says only what is true', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files, false)
  seen.reason = 'no-surface: no surface is attached'
  await $.session.start({ ...START, isInteractive: false })
  const paths = Object.keys(files) as string[]
  expect((await show($, paths[0] as string, 'Doc 0')).result).toBe('"Doc 0" is the tab that the display area shows. No person sees this session: it has no screen.')
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('No person sees this session: it has no screen.')
  expect((await tabsCall($, { action: 'list' })).result?.split('\n')[0]).toBe('No person sees this session: it has no screen. The open tabs, in the order of the row:')
  expect((await tabsCall($, { action: 'open_pane' })).result).toBe('No person sees this session: it has no screen.')
})

test('after a continue on a narrow terminal the pane waits, a show asks for the open, and the band names the document', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files, false)
  await $.session.start(START)
  const paths = Object.keys(files) as string[]
  await show($, paths[0] as string, 'Doc 0')
  // The last draw was not docked (a new process draws nothing docked), and the entry of the pane waits.
  const full = await $.ui.mount(fullPane(100))
  await full.drawn()
  await full.unmount()
  expect(seen.pane).toEqual({ isPlaced: false, isShown: false })
  const opens = seen.opens.length
  expect((await show($, paths[1] as string, 'Doc 1')).result).toBe(`"Doc 1" is the tab that the display area shows. ${NOT_SHOWN} ${newToRead('Doc 1')}`)
  expect(seen.opens.length).toBe(opens + 1)
})

test('a call from a subagent, or with a request meta, works: Claude Code puts these keys beside the input', async ($, on) => {
  const files = docsOf(1)
  engine(on, files)
  await show($, Object.keys(files)[0] as string, 'Doc 0')
  for (const extra of [{ agentId: 'a1' }, { requestMeta: { note: 'x' } }]) {
    const ran = await tabsCall($, { action: 'list', ...extra })
    expect([extra, ran.deny, ran.result?.split('\n')[0]]).toEqual([extra, undefined, 'The pane is open. The open tabs, in the order of the row:'])
  }
})

test('a move by the tool of a tab that a press closes during the call leaves the list as the close made it', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  const values = kept(on)
  // The move reads the list twice before it writes: for the check of its input, then in `moveTab`.
  // The second read waits until the press closed the tab.
  const hold = { reads: -1, isHeld: () => {}, go: () => {} }
  const isHeld = new Promise<void>(resolve => (hold.isHeld = resolve))
  const go = new Promise<void>(resolve => (hold.go = resolve))
  on('state.get', async ($, e, next) => {
    if (hold.reads >= 0 && e.plugin === 'sidecar' && e.key === 'docs' && ++hold.reads === 2) {
      hold.isHeld()
      await go
    }
    return next(e)
  })
  const paths = Object.keys(files) as string[]
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(100))
  hold.reads = 0
  const moving = tabsCall($, { action: 'move', path: paths[1], position: 1 })
  await isHeld
  hold.reads = -1
  await press(ui, paths[1] as string)
  await press(ui, `close ${paths[1]}`)
  hold.go()
  await moving
  await ui.unmount()
  expect((values.docs as { value: Tab[] }).value).toEqual([{ path: paths[0], title: 'Doc 0', unread: 1 }, { path: paths[2], title: 'Doc 2' }])
})

test('a path names the tab that show opened with that path; a second form of the same file is a tab of its own', async ($, on) => {
  const files = docsOf(1)
  engine(on, files)
  const path = Object.keys(files)[0] as string
  const other = path.replace('/doc0.md', '/./doc0.md')
  await show($, path, 'Doc 0')
  expect((await tabsCall($, { action: 'view', path: other })).deny).toBe(`sidecar: no open tab has the path ${other}. Call the action \`list\` for the paths of the open tabs.`)
  await show($, other, 'Again')
  await tabsCall($, { action: 'close', path })
  expect((await tabsCall($, { action: 'list' })).result).toBe(`The pane is open. The open tabs, in the order of the row:\n1. "Again", ${other} (in view, unread)\nThe part of the document on the screen is not known: the pane did not measure it.`)
})

test('a show by Claude while the pane draws: the next draw has the new tab in the row', async ($, on) => {
  const files = docsOf(13)
  const seen = engine(on, files)
  const paths = Object.keys(files) as string[]
  for (const path of paths.slice(0, 12)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(130))
  expect(await rowOf(ui)).toEqual(docs(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11))
  // A draw that read the tabs before the show ends after it.
  let reached = () => {}
  let go = () => {}
  const isReached = new Promise<void>(resolve => (reached = resolve))
  seen.duringDraw = () => {
    seen.duringDraw = async () => {}
    reached()
    return new Promise<void>(resolve => (go = resolve))
  }
  await ring($, 'keys-rows')
  const drawing = ui.drawn()
  await isReached
  await show($, paths[12] as string, 'Doc 12')
  go()
  await drawing
  await ui.drawn()
  expect([await rowOf(ui), await inView(ui)]).toEqual([docs(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12), docs(12)])
  await ui.unmount()
})

test('a change of the row by the tool while the pane draws: the next draw has the new order', async ($, on) => {
  const { ui, row, seen, paths } = await twelveTabs($, on)
  // A draw that read the tabs before the move ends after it.
  let reached = () => {}
  let go = () => {}
  const isReached = new Promise<void>(resolve => (reached = resolve))
  seen.duringDraw = () => {
    seen.duringDraw = async () => {}
    reached()
    return new Promise<void>(resolve => (go = resolve))
  }
  await ring($, 'keys-rows')
  const drawing = ui.drawn()
  await isReached
  await tabsCall($, { action: 'move', path: paths[11], position: 1 })
  go()
  await drawing
  await ui.drawn()
  expect([await row(), await inView(ui)]).toEqual([docs(11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10), docs(11)])
  await ui.unmount()
})

test('a show by Claude while the pane is in the full window keeps the window and shows the document there', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  const paths = Object.keys(files) as string[]
  await show($, paths[0] as string, 'Doc 0')
  const ui = await $.ui.mount(fullPane(100))
  const opens = seen.opens.length
  expect((await show($, paths[1] as string, 'Doc 1')).result).toBe('The display area shows "Doc 1".')
  expect([seen.opens.length, closes.length, await inView(ui)]).toEqual([opens, 0, ['Doc 1']])
  await ui.unmount()
  // Docked, a show opens the pane as before.
  const docked = await $.ui.mount(pane(100))
  await show($, paths[0] as string, 'Doc 0')
  expect(seen.opens.slice(opens)).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  await docked.unmount()
})

test('show and rename refuse a title with a control character, and change nothing', async ($, on) => {
  const files = docsOf(2)
  const seen = engine(on, files)
  const values = kept(on)
  const paths = Object.keys(files) as string[]
  await show($, paths[0] as string, 'Doc 0')
  const ui = await $.ui.mount(pane(100))
  const before = [JSON.stringify(values), JSON.stringify(seen.store), await labelsOf(ui)]
  const error = 'sidecar: give `title` as one line of text, with no line break, tab character, or other control character.'
  for (const title of ['Red \u001b[31mtitle', 'Two\nlines', 'A\ttab', 'Bell\u0007', 'Del\u007f', 'C1 \u009b', 'Line\u2028sep', 'Para\u2029sep']) {
    expect([title, (await show($, paths[1] as string, title)).deny]).toEqual([title, error])
    expect([title, (await tabsCall($, { action: 'rename', path: paths[0], title })).deny]).toEqual([title, error])
  }
  expect([JSON.stringify(values), JSON.stringify(seen.store), await labelsOf(ui)]).toEqual(before)
  // Letters of other scripts and emoji are one line.
  expect((await tabsCall($, { action: 'rename', path: paths[0], title: 'Plan 計画 ✓' })).deny).toBeUndefined()
  await ui.unmount()
})

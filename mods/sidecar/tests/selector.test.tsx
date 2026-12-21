import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { FOLDER, PLAN, NOTES, pane, show, command, engine, partsOf, topOf, linesOf, labelsOf, pressAt, press, measured, scroll, START, THIRD, inView, kept, resumable, rowsOf, pressRow, HOUR, fullPane, ring, stopKey, markedOf, ringToTabs, docsOf } from './helpers'
import type { Drawn, Mount, Part } from './helpers'

test('the "+" tab is the first tab, and a press shows the closed documents of the project, newest first', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  seen.now += HOUR
  await show($, NOTES, 'Notes')
  seen.now += HOUR
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  expect(await labelsOf(ui)).toEqual(['+', 'Third', '✕'])
  await press(ui, 'pick')
  // The header row names the columns. The open document is not in the selector.
  expect((await ui.findAll({ type: 'Text', text: /^(Document|Path|Last shown)$/ })).map(one => one.text)).toEqual(['Document', 'Path', 'Last shown'])
  expect((await rowsOf(ui)).map(row => row.cells)).toEqual([
    ['Notes', `~/.claude/sidecar/-home-u-app/notes.md`, '2026-12-03 15:57'],
    ['Plan', `~/.claude/sidecar/-home-u-app/plan.md`, '2026-12-03 14:57'],
  ])
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.unmount()
})

test('a press on a row opens its document as a tab at the right end, in view, and the row leaves the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  seen.now += HOUR
  await pressRow(ui, PLAN)
  expect(await labelsOf(ui)).toEqual(['+', 'Notes', '✕', 'Plan', '✕'])
  // The conversation keeps the new tab, in view.
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: NOTES, title: 'Notes' }, { path: PLAN, title: 'Plan' }] })
  expect(values.shown).toBe(PLAN)
  expect(await inView(ui)).toEqual(['Plan'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await press(ui, 'pick')
  expect(await rowsOf(ui)).toEqual([])
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  // The open counts as a show: the list of the project has the new time.
  expect(seen.store['documents -home-u-app']?.value).toEqual([
    { path: PLAN, title: 'Plan', shown: new Date(2026, 11, 3, 15, 57).getTime() },
    { path: NOTES, title: 'Notes', shown: new Date(2026, 11, 3, 14, 57).getTime() },
  ])
  // A press on a title leaves the selector.
  await press(ui, NOTES)
  expect(await inView(ui)).toEqual(['Notes'])
  await ui.unmount()
})

test('each second row of the selector has the tint', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, path.replace(/^.*[\\/]/, ''))
  const ui = await $.ui.mount(pane(130))
  // The row shows 4 tabs, from the tab in view at the right end: each close from the right is of a tab in the row.
  for (const path of Object.keys(files).reverse()) await press(ui, `close ${path}`)
  await ui.unmount()
  // The close of the last tab closes the pane. The command opens it with the selector.
  await $.command.run(command(200))
  const again = await $.ui.mount(pane(100))
  expect((await rowsOf(again)).map(row => row.background)).toEqual([undefined, '#2b2640', undefined, '#2b2640', undefined])
  // The pointer highlights the whole row.
  expect((await rowsOf(again)).map(row => row.hover)).toEqual(Array(5).fill({ backgroundColor: '#3d3558' }))
  await again.unmount()
})

test('each document of the selector has 3 lines, and its title and path stop after 3 lines', async ($, on) => {
  const long = `/home/u/${'archive/'.repeat(20)}plan.md`
  const seen = engine(on, { [PLAN]: 'Text.', [long]: 'Text.' })
  seen.store['documents -home-u-app'] = {
    value: [{ path: long, title: 'A title that needs more than three lines in its column', shown: 1 }, { path: PLAN, title: 'Plan', shown: 0 }],
    version: 1,
  }
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(60))
  // The Box of each row, and the props of the Text of each column.
  const rows: [unknown, unknown[]][] = []
  const walk = (node: Drawn | string) => {
    if (typeof node === 'string') return
    const kids = (node.children ?? []) as Drawn[]
    if (node.props?.columnGap !== undefined && kids.some(kid => JSON.stringify(kid).includes('"key":"pick '))) {
      const columns = kids.filter(kid => kid.props?.position !== 'absolute').map(kid => (kid.children?.[0] as Drawn | undefined)?.props?.maxLines)
      rows.push([node.props?.height, columns])
      return
    }
    kids.forEach(walk)
  }
  walk((await ui.drawn()) as Drawn)
  // Claude Code ends the third line of a longer text with "…". The date has one line.
  expect(rows).toEqual([[3, [3, 3, undefined]], [3, [3, 3, undefined]]])
  await ui.unmount()
})

test('a document whose file is not there leaves the list of the project when the selector opens', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  delete files[NOTES]
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  // The file comes back: the document stays out of the list until its next show.
  files[NOTES] = 'The notes.'
  await press(ui, 'pick')
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([THIRD, PLAN])
  await ui.unmount()
})

// A file that is there but cannot be read: each read of it fails with the code of a file with no read permission. A live
// probe of Claude Code 2.1.334 and 2.1.354 gives "failed: EACCES" for a file with mode 000, and "failed: ENOENT" for a
// file that is not there. The probe loads apart from this file, so it uses no name of this file.
const LOCKED = {
  name: 'locked',
  tier: 'prepend',
  register: (on: On) => {
    on('fs.read', async ($, e, next) => (/[\\/]locked\.md$/.test(e.path) ? { deny: 'EACCES' } : next(e)))
  },
} as const

test('a document whose file is there but cannot be read stays in the list of the project when the selector opens', { plugins: [LOCKED] }, async ($, on) => {
  const locked = `${FOLDER}/locked.md`
  const seen = engine(on, { [PLAN]: 'The plan.', [locked]: 'The locked file.' })
  seen.store['documents -home-u-app'] = { value: [{ path: locked, title: 'Locked', shown: seen.now }, { path: PLAN, title: 'Plan', shown: seen.now - HOUR }], version: 4 }
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(100))
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Locked', 'Plan'])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([locked, PLAN])
  await ui.unmount()
})

test('Enter on a row whose file is there but cannot be read opens no tab, keeps the row, and shows the error', { plugins: [LOCKED] }, async ($, on) => {
  const locked = `${FOLDER}/locked.md`
  const seen = engine(on, { [PLAN]: 'The plan.', [locked]: 'The locked file.' })
  const toasts: unknown[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  seen.store['documents -home-u-app'] = { value: [{ path: locked, title: 'Locked', shown: seen.now }, { path: PLAN, title: 'Plan', shown: seen.now - HOUR }], version: 4 }
  await $.command.run(command(200))
  const ui = await $.ui.mount(fullPane(116))
  await ring($, 'keys-rows')
  await stopKey(ui, 'return', 'keys-rows')
  expect(await labelsOf(ui)).toEqual(['+'])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Locked', 'Plan'])
  // The error of the read, in the notice that Pi gives for it.
  expect(toasts).toEqual([{ text: 'Sidecar: the list of closed documents failed: sidecar: $.fs.read: EACCES', place: 'bar', key: 'read', timeoutMs: 10000 }])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([locked, PLAN])
  await ui.unmount()
})

test('a press on a row whose file is gone opens no tab, removes the row, and gives a notice', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  const toasts: unknown[] = []
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  delete files[PLAN]
  await pressRow(ui, PLAN)
  expect(await labelsOf(ui)).toEqual(['+', 'Third', '✕'])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Notes'])
  expect(toasts).toEqual([{ text: 'Sidecar: the file of "Plan" is gone.', place: 'bar', key: 'gone', timeoutMs: 10000 }])
  expect((seen.store['documents -home-u-app']?.value as { path: string }[]).map(one => one.path)).toEqual([THIRD, NOTES])
  // The selector stays usable.
  await pressRow(ui, NOTES)
  expect(await inView(ui)).toEqual(['Notes'])
  await ui.unmount()
})

test('a new conversation in the project lists the documents of the project, and the command shows the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  // A different session showed the plan.
  seen.store['documents -home-u-app'] = { value: [{ path: PLAN, title: 'Plan', shown: seen.now }], version: 4 }
  await $.command.run(command(200))
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  const ui = await $.ui.mount(pane(100))
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await pressRow(ui, PLAN)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('a different project has its own list', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  seen.store['documents -home-u-app'] = { value: [{ path: PLAN, title: 'Plan', shown: seen.now }], version: 1 }
  // Claude Code starts in a different project folder.
  seen.transcript = '/home/u/.claude/projects/-home-u-other/s2.jsonl'
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(100))
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  await ui.unmount()
})

test('two sessions that show a document at the same time keep both documents in the list', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  const key = 'documents -home-u-app'
  // A different session writes after this session read the list, before it writes.
  seen.race = () => {
    seen.race = () => {}
    seen.store[key] = { value: [{ path: NOTES, title: 'Notes', shown: seen.now }], version: 7 }
  }
  await show($, PLAN, 'Plan')
  expect((seen.store[key]?.value as { path: string }[]).map(one => one.path)).toEqual([PLAN, NOTES])
})

test('the Path column shows ~ for the home folder and else the complete path, on Unix and on Windows', async ($, on) => {
  const paths = [
    '/home/u/docs/plan.md', '/srv/docs/plan.md', '/home/u2/plan.md',
    'C:\\Users\\u\\source\\notes.md', 'D:\\work\\plan.md', 'C:\\Users\\u2\\plan.md',
  ]
  const seen = engine(on, Object.fromEntries(paths.map(path => [path, 'Text.'])))
  seen.env = { HOME: '/home/u', USERPROFILE: 'C:\\Users\\u' }
  for (const path of paths) await show($, path, 'Doc')
  const ui = await $.ui.mount(pane(154))
  // The row shows 4 tabs, from the tab in view at the right end: each close from the right is of a tab in the row.
  for (const path of [...paths].reverse()) await press(ui, `close ${path}`)
  await ui.unmount()
  await $.command.run(command(200))
  const again = await $.ui.mount(pane(120))
  expect((await rowsOf(again)).map(row => row.cells[1]).reverse()).toEqual([
    '~/docs/plan.md', '/srv/docs/plan.md', '/home/u2/plan.md',
    '~\\source\\notes.md', 'D:\\work\\plan.md', 'C:\\Users\\u2\\plan.md',
  ])
  await again.unmount()
})

test('the selector does not come back after a restart', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  expect(Object.keys(values).sort()).toEqual(['docs', 'open', 'shown'])
  expect(values.shown).toBe(NOTES)
  await ui.unmount()
})

test('with open tabs, the command shows the document in view and leaves the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.unmount()
})

test('each tab keeps its own scroll position, and a new tab starts at its top', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await press(ui, PLAN)
  expect(await topOf(ui)).toBe(0)
  await scroll($, 10)
  await press(ui, NOTES)
  expect(await topOf(ui)).toBe(30)
  await press(ui, PLAN)
  expect(await topOf(ui)).toBe(10)
  // A closed tab loses its position: shown again, it starts at its top.
  await press(ui, `close ${NOTES}`)
  await show($, NOTES, 'Notes')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('the selector opens at its top, and a document keeps its position after a visit to the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  expect(await topOf(ui)).toBe(0)
  await scroll($, 20)
  expect(await topOf(ui)).toBe(20)
  await press(ui, NOTES)
  expect(await topOf(ui)).toBe(30)
  await press(ui, 'pick')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('a tab that opens from the selector starts at its top, also when it was scrolled before its close', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  await scroll($, 20)
  await pressRow(ui as never, NOTES)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('a show by Claude while the selector is in view puts the document in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await show($, NOTES, 'Notes')
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
  await ui.unmount()
})

test('entries of a wrong form in the store are left out of the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', '/home/u/app/notes.txt': 'x' })
  seen.store['documents -home-u-app'] = {
    value: [
      { path: 5, title: 'Number', shown: 1 },
      null,
      { path: '/home/u/app/notes.txt', title: 'Text file', shown: 1 },
      { path: NOTES, title: 'No time' },
      { path: PLAN, title: 'Plan', shown: seen.now },
    ],
    version: 3,
  }
  await $.command.run(command(200))
  const ui = await $.ui.mount(pane(100))
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await ui.unmount()
})

test('a conversation that /clear or /resume binds shows the selector with no tab, else the tab in view', async ($, on) => {
  const files = { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }
  // The kit has no conversation to bind: the stand-in answers as a load that Claude Code refused,
  // and the hook of the mod runs after it all the same.
  const seen = engine(on, files)
  seen.store['documents -home-u-app'] = { value: [{ path: PLAN, title: 'Plan', shown: seen.now }], version: 1 }
  const ui = await $.ui.mount(pane(100))
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.text).toBe('No documents')
  await $.session.load({})
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  // With a tab, the document in view stays, with the text of its file as it is now.
  await show($, NOTES, 'Notes')
  files[NOTES] = 'The notes, edited.'
  await $.session.load({})
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes, edited.')
  // The load opens no pane.
  expect(seen.opens.length).toBe(1)
  await ui.unmount()
})

test('a close of a tab while the selector is in view leaves the selector in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  await press(ui, `close ${PLAN}`)
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  expect(await inView(ui)).toEqual(['+'])
  await press(ui, `close ${NOTES}`)
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('a document closed in the selector joins the list at its place by time, and the list keeps its position', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  await show($, PLAN, 'Plan')
  seen.now += HOUR
  await show($, NOTES, 'Notes')
  seen.now += HOUR
  await show($, THIRD, 'Third')
  const ui = await measured($, 96)
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  await scroll($, 3)
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Notes'])
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${THIRD}`)
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Third', 'Notes', 'Plan'])
  expect(await topOf(ui)).toBe(3)
  await ui.unmount()
})

test('a close in the selector of the tab that was in view makes its neighbor the tab in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, NOTES)
  await press(ui, 'pick')
  await press(ui, `close ${NOTES}`)
  expect(values.shown).toBe(THIRD)
  expect(await inView(ui)).toEqual(['+'])
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The third.')
  await ui.unmount()
})

test('the close of the last tab in the selector keeps the pane open with the selector', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  const closes: unknown[] = []
  seen.onClose = e => closes.push(e)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  await press(ui, 'pick')
  await press(ui, `close ${PLAN}`)
  expect(closes).toEqual([])
  expect((await rowsOf(ui)).map(row => row.cells[0])).toEqual(['Plan'])
  await ui.unmount()
})

test('a dim line is below the header row of the selector', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  // The header row is dim.
  expect((await ui.findAll({ type: 'Text', text: /^(Document|Path|Last shown)$/ })).map(one => one.props?.dimColor)).toEqual([true, true, true])
  // The document has 97 columns. The line has 96, so that it does not touch the scroll bar.
  const lines = (await ui.findAll({ type: 'Text', text: /^─+$/ })).filter(one => one.text.length === 96)
  expect(lines.map(one => one.props?.dimColor)).toEqual([true])
  await ui.unmount()
})

test('the "+" tab is open to the selector and closed to a document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  // The "+" tab: its top and its two sides [text, dim], the "+" sign [text, color, dim, bold, underline], and its part
  // of the line below the tabs [text, dim].
  const plusOf = async () => {
    const [top, middle, bottom] = await linesOf(ui)
    const parts = middle?.parts ?? []
    const sign = parts.find(part => part.text === '+') as Part
    return [
      [top?.parts[1]?.text, top?.parts[1]?.props.dimColor],
      [parts[1]?.text, parts[1]?.props.dimColor], [parts[5]?.text, parts[5]?.props.dimColor],
      [sign.text, sign.props.color, sign.props.dimColor, sign.props.bold, sign.props.underline],
      [bottom?.parts[0]?.text.slice(1, 6), bottom?.parts[0]?.props.dimColor],
    ]
  }
  expect(await plusOf()).toEqual([
    ['╭───╮ ', true], ['│', true], ['│ ', true], ['+', undefined, true, undefined, undefined], ['┴───┴', true],
  ])
  expect(await inView(ui)).toEqual(['Plan'])
  await press(ui, 'pick')
  expect(await plusOf()).toEqual([['╭───╮ ', true], ['│', true], ['│ ', true], ['+', 'text', undefined, true, true], ['╯   ╰', true]])
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

// The look of each part of the tab row that shows: its theme color, "dim", or "none", and "b" for bold and "u" for
// underlined. A part with a theme color that is also dim gets "dim" after the color: Claude Code then draws the dim
// color in place of the theme color. The parts of only spaces are left out.
async function colorsOf(ui: Mount) {
  // The bar, when it shows, is above the 3 lines of the tabs.
  const [top, middle, bottom] = (await linesOf(ui as never)).slice(-3)
  const colorOf = (part: Part) => {
    const color = part.props.color as string | undefined
    const isDim = part.props.dimColor === true
    return [color ?? (isDim ? 'dim' : 'none'), color !== undefined && isDim && 'dim', part.props.bold && 'b', part.props.underline && 'u']
      .filter(Boolean).join('+')
  }
  const shown = (line: { parts: Part[] } | undefined) => (line?.parts ?? []).filter(part => part.text.trim() !== '')
  return {
    top: shown(top).map(colorOf),
    titles: shown(middle).map(colorOf),
    line: shown(bottom).map(colorOf),
    inverse: [top, middle, bottom].flatMap(line => line?.parts ?? []).filter(part => part.props.inverse === true).length,
  }
}

test('the title in view is bright, bold, and underlined; each border, close mark, and other title is dim; the marked title has the accent color', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // A pane of 94 columns shows Doc 1 to Doc 4 and the bar. Doc 4 is in view.
  const ui = await $.ui.mount(fullPane(94))
  const dim = (count: number) => Array(count).fill('dim')
  // The top line: "+" and 4 tabs. The title line: "│", "+", "│" of "+", then "│", the title, "✕", "│" of each tab.
  const looks = (titles: Record<number, string>) => ({
    top: dim(5),
    titles: Array.from({ length: 19 }, (_, index) => titles[index] ?? 'dim'),
    line: ['dim'],
    inverse: 0,
  })
  expect(await colorsOf(ui)).toEqual(looks({ 16: 'text+b+u' }))
  // The keys come to the tab row with no press: the title in view has the accent color, and stays bold and underlined.
  await ring($, 'keys-tabs')
  expect(await colorsOf(ui)).toEqual(looks({ 16: 'suggestion+b+u' }))
  // Left marks Doc 3, which is not in view: its title has the accent color, with no bold and no underline.
  await stopKey(ui, 'left')
  expect(await colorsOf(ui)).toEqual(looks({ 12: 'suggestion', 16: 'text+b+u' }))
  // The selector is in view and the keys are on "+": "+" has the accent color, bold and underlined.
  for (let step = 0; step < 4; step++) await stopKey(ui, 'left')
  await stopKey(ui, 'return')
  expect(await inView(ui)).toEqual(['+'])
  expect(await colorsOf(ui)).toEqual(looks({ 1: 'suggestion+b+u' }))
  await ring($)
  expect(await colorsOf(ui)).toEqual(looks({ 1: 'text+b+u' }))
  await ui.unmount()
})

test('a press gives the keys to the tab row with no mark; a key that the mod uses, or a ring move with no press, shows the mark', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 3; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(fullPane(100))
  await ring($, 'keys-tabs')
  expect(await markedOf(ui)).toEqual(['Doc 2'])
  await press(ui, paths[0] as string)
  expect([await inView(ui), await markedOf(ui)]).toEqual([['Doc 0'], []])
  // Up and Down go on: they scroll the document, and show no mark.
  await stopKey(ui, 'down')
  await stopKey(ui, 'up')
  expect(await markedOf(ui)).toEqual([])
  // The first Right shows the mark and moves it from the pressed tab.
  await stopKey(ui, 'right')
  expect(await markedOf(ui)).toEqual(['Doc 1'])
  await press(ui, 'pick')
  expect(await markedOf(ui)).toEqual([])
  // The keys leave the pane, and the focus chord puts the ring on the tab row again: the mark shows at once.
  await ring($)
  await ringToTabs($)
  expect(await markedOf(ui)).toEqual(['+'])
  await ui.unmount()
})

test('a show of a tab that is open keeps its scroll position', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await measured($, 96)
  await scroll($, 30)
  await show($, NOTES, 'Notes')
  expect(await topOf(ui)).toBe(30)
  await ui.unmount()
})

test('a press with the left button anywhere on a row opens its document, and other pointer events do not', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(100))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  const at = { x: 40, y: 1, in: `pick ${PLAN}` }
  await ui.pointer({ type: 'move', ...at })
  await ui.pointer({ type: 'down', button: 'right', ...at } as never)
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.pointer({ type: 'down', button: 'left', ...at })
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('the pane above the prompt of a narrow fullscreen terminal draws nothing when the selector is in view with no tab', async ($, on) => {
  engine(on, {})
  await $.command.run(command(200))
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  await ui.unmount()
})

test('the pane above the prompt of a narrow fullscreen terminal draws nothing when the selector is in view', async ($, on) => {
  const files = docsOf(2)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, 'Doc')
  const docked = await $.ui.mount(pane(100))
  await press(docked, 'pick')
  // The selector is in view: the pane draws no document.
  expect(await docked.find({ type: 'Markdown' })).toBeUndefined()
  await docked.unmount()
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  await ui.unmount()
})

test('the pane above the prompt of a narrow fullscreen terminal draws nothing with a document in view', async ($, on) => {
  const files = docsOf(3)
  engine(on, files)
  for (const path of Object.keys(files)) await show($, path, 'Doc')
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const ui = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect(await ui.find({ type: 'Text' })).toBeUndefined()
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.unmount()
})

test('a store value that is not a list stops the command, and the pane does not open', async ($, on) => {
  const seen = engine(on, {})
  seen.store['documents -home-u-app'] = { value: { path: PLAN }, version: 1 }
  let failed = false
  await $.command.run(command(200)).catch(() => {
    failed = true
  })
  expect(failed).toBe(true)
  expect(seen.opens).toEqual([])
})

test('with no home folder in the environment, the Path column shows the complete path', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  for (const env of [{}, { HOME: '' }]) {
    seen.env = env
    await show($, PLAN, 'Plan')
    await show($, NOTES, 'Notes')
    const ui = await $.ui.mount(pane(120))
    await press(ui, `close ${PLAN}`)
    await press(ui, 'pick')
    expect((await rowsOf(ui)).map(row => row.cells[1])).toEqual([PLAN])
    await ui.unmount()
  }
})

test('a document that becomes shorter shows its last rows, and the wheel moves from there', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  await scroll($, 80)
  expect(await topOf(ui)).toBe(80)
  // The file is rewritten, and the ruler measures 30 rows: the last first row is 30 - 15 = 15.
  await ui.post({ rows: 30 }, { in: 'pane-ruler' })
  expect(await topOf(ui)).toBe(15)
  await scroll($, -3)
  expect(await topOf(ui)).toBe(12)
  await ui.unmount()
})

test('a show with a new title changes the title in the list of the project', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  await show($, PLAN, 'Plan, second draft')
  expect(seen.store['documents -home-u-app']?.value).toEqual([{ path: PLAN, title: 'Plan, second draft', shown: seen.now }])
})

test('in the selector, the tab that was in view is drawn closed and dim like the other tabs', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(100))
  // The one tab has a title room of 83 (the 90 columns after the "+" tab, less 7). Each part of the tab of the plan on
  // its top and its title line: [text, color, dim, bold, underline]. Then its part of the line below the tabs: [text, dim].
  const tabOf = async () => {
    const [top, middle, bottom] = await linesOf(ui)
    const parts = [...(top?.parts ?? []), ...(middle?.parts ?? [])].filter(part => part.x >= 7)
    return [
      ...parts.map(part => [part.text, part.props.color, part.props.dimColor, part.props.bold, part.props.underline]),
      [bottom?.parts[0]?.text.slice(7, 96), bottom?.parts[0]?.props.dimColor],
    ]
  }
  const dim = [undefined, true, undefined, undefined]
  const none = [undefined, undefined, undefined, undefined]
  // In view: the title is bright, bold, and underlined. The borders and the close mark are dim.
  expect(await tabOf()).toEqual([
    [`╭${'─'.repeat(87)}╮ `, ...dim],
    ['│ ', ...dim], ['Plan', 'text', undefined, true, true], [' ', ...none], ['✕', ...dim], [' │ ', ...dim],
    [`╯${' '.repeat(87)}╰`, true],
  ])
  await press(ui, 'pick')
  expect(await tabOf()).toEqual([
    [`╭${'─'.repeat(87)}╮ `, ...dim],
    ['│ ', ...dim], ['Plan', ...dim], [' ', ...none], ['✕', ...dim], [' │ ', ...dim],
    [`┴${'─'.repeat(87)}┴`, true],
  ])
  await ui.unmount()
})

test('the scroll bar moves the selector too', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(60))
  await press(ui, `close ${PLAN}`)
  await press(ui, 'pick')
  await ui.post({ rows: 96 }, { in: 'pane-ruler' })
  await ui.post({ top: 5 }, { in: 'pane-bar' })
  expect(await topOf(ui)).toBe(5)
  await ui.unmount()
})

test('a close in the selector of a tab that was not in view keeps the tab in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(100))
  await press(ui, PLAN)
  await press(ui, 'pick')
  await press(ui, `close ${THIRD}`)
  expect(values.shown).toBe(PLAN)
  await $.command.run(command(200))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('a press on the title or a border of a tab shows it, and a press in a gap, with another button, or below the tab lines does nothing', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // The document has 57 columns. The tab of the plan is columns 7 to 30, the tab of the notes 32 to 55.
  const ui = await $.ui.mount(pane(60))
  const text = async () => (await ui.find({ type: 'Markdown' }))?.text
  // The top border, the left border, and the bottom border of the tab of the plan.
  for (const [x, y] of [[7, 0], [7, 1], [30, 2]] as const) {
    await press(ui, NOTES)
    await pressAt(ui, x, y)
    expect(await text()).toBe('The plan.')
  }
  // The column between the two tabs, the column after the last tab, the columns before and after "+", and below the lines.
  for (const [x, y] of [[31, 1], [56, 1], [0, 1], [6, 1], [34, 3]] as const) {
    await pressAt(ui, x, y)
    expect(await labelsOf(ui)).toEqual(['+', 'Plan', '✕', 'Notes', '✕'])
    expect(await text()).toBe('The plan.')
  }
  await ui.pointer({ type: 'down', x: 34, y: 1, button: 'right', in: 'tab-row' })
  expect(await text()).toBe('The plan.')
  // The border of the "+" tab opens the selector.
  await pressAt(ui, 1, 2)
  expect(await inView(ui)).toEqual(['+'])
  await ui.unmount()
})

test('the part of the tab row under the pointer has the highlight', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(60))
  const lit = async () => (await linesOf(ui)).flatMap(line => line.parts)
    .filter(part => part.props.backgroundColor === '#3d3558').map(part => [part.text, part.x])
  expect(await lit()).toEqual([])
  // Each tab has a title room of 18: the title of the plan is columns 9 to 26, its close mark column 28.
  for (const [x, expected] of [[3, [[' ', 2], ['+', 3], [' ', 4]]], [12, [['Plan', 9]]], [28, [['✕', 28]]], [53, [['✕', 53]]], [31, []]] as const) {
    await ui.pointer({ type: 'move', x, y: 0, in: 'tab-row' })
    expect(await lit()).toEqual(expected)
  }
  await ui.pointer({ type: 'enter', x: 35, y: 0, in: 'tab-row' })
  expect(await lit()).toEqual([['Notes', 34]])
  await ui.pointer({ type: 'leave', x: 35, y: 0, in: 'tab-row' })
  expect(await lit()).toEqual([])
  await ui.unmount()
})

test('a new tab, a tab from the selector, and a tab that Claude shows come into the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 9; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths.slice(0, 8)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The row holds 4 tabs: it shows tabs 4 to 7.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // The bar moves the row to tabs 0 to 3. A show of tab 1 by Claude keeps the row.
  await pressAt(ui, 8, 0)
  await show($, paths[1] as string, 'Doc 1')
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  // A show by Claude of a tab out of the row puts it in the row: on the left, and on the right.
  await pressAt(ui, 126, 0)
  await pressAt(ui, 126, 0)
  expect(await row()).toEqual(['Doc 2', 'Doc 3', 'Doc 4', 'Doc 5'])
  await show($, paths[0] as string, 'Doc 0')
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  await show($, paths[6] as string, 'Doc 6')
  expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
  await pressAt(ui, 8, 0)
  // A new tab goes to the right end, in the row.
  await show($, paths[8] as string, 'Doc 8')
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 8'])
  // A close of a tab that is not in view keeps the first tab of the row.
  await pressAt(ui, 8, 0)
  await press(ui, `close ${paths[0]}`)
  expect(await row()).toEqual(['Doc 1', 'Doc 2', 'Doc 3', 'Doc 4'])
  await pressAt(ui, 8, 0)
  await press(ui, paths[2] as string)
  for (let step = 0; step < 4; step++) await pressAt(ui, 126, 0)
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 8'])
  expect(await inView(ui)).toEqual([])
  // A close of a tab that is not in view does not slide the row to the tab in view. The row keeps its 4 tabs.
  await press(ui, `close ${paths[8]}`)
  expect(await row()).toEqual(['Doc 4', 'Doc 5', 'Doc 6', 'Doc 7'])
  // A tab from the selector goes to the right end, in the row.
  await pressAt(ui, 8, 0)
  await press(ui, 'pick')
  await pressRow(ui, paths[0] as string)
  expect(await row()).toEqual(['Doc 5', 'Doc 6', 'Doc 7', 'Doc 0'])
  await ui.unmount()
})

test('when the tabs fit again, the bar goes, and the document gains its row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = 'Text.'
  engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, 'Doc')
  const ui = await $.ui.mount(pane(130))
  expect((await linesOf(ui))[0]?.columns).toBe(127)
  await press(ui, `close ${paths[4]}`)
  const lines = await linesOf(ui)
  expect(lines.map(line => line.columns)).toEqual([127, 127, 127])
  expect((await partsOf(ui)).tabRow?.props).toEqual({ height: 3, paddingLeft: 1 })
  expect(await labelsOf(ui)).toEqual(['+', ...Array(4).fill(['Doc', '✕']).flat()])
  await ui.unmount()
})

test('on a surface with no Client element, a press on a tab button shows it, and a press on its close mark closes it', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  for (const surface of ['mobile', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(60), surface })
    await ui.press({ key: PLAN })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
    await ui.press({ key: 'pick' })
    expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
    await ui.press({ key: NOTES })
    expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The notes.')
    await ui.unmount()
  }
  const ui = await $.ui.mount({ ...pane(60), surface: 'mobile' })
  await ui.press({ key: `close ${NOTES}` })
  expect((await ui.findAll({ type: 'Button' })).map(tab => tab.text)).toEqual([' + ', ' Plan ', '✕'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await ui.unmount()
})

test('a press on the tab row or on a row of the selector asks for the keyboard for the docked pane, before it acts', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const closes: unknown[] = []
  seen.onClose = e => closes.push({ e, opens: seen.opens.length })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const asked = { id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent', focus: true }
  const ui = await $.ui.mount(pane(100))
  seen.opens.length = 0
  await press(ui, PLAN)
  await press(ui, 'pick')
  await press(ui, `close ${PLAN}`)
  await pressRow(ui, PLAN)
  expect(seen.opens).toEqual([asked, asked, asked, asked])
  // The close of the last tab: the ask comes first, so it does not open the closed pane again.
  await press(ui, `close ${PLAN}`)
  await press(ui, `close ${NOTES}`)
  expect(closes).toEqual([{ e: { id: 'sidecar', origin: { kind: 'plugin' } }, opens: 6 }])
  await ui.unmount()
})

test('a press in the pane of the full window asks for no keyboard: that pane has it', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const full = { ...pane(100), props: { ...pane(100).props, placement: 'full' } } as const
  const ui = await $.ui.mount(full)
  seen.opens.length = 0
  await press(ui, PLAN)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  expect(seen.opens).toEqual([])
  await ui.unmount()
})

test('after a continue, a /resume, or /sidecar, the tab in view is in the row', async ($, on) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 7; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  engine(on, files)
  resumable(on)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  // The row holds 4 tabs. The last tab is in view.
  const ui = await $.ui.mount(pane(130))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  for (const restart of [() => $.session.start(START), () => $.session.load({}), () => $.command.run(command(200))]) {
    // The bar moves the row to its start, as the first tab of a new process is.
    await pressAt(ui, 8, 0)
    expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
    await restart()
    expect(await row()).toEqual(['Doc 3', 'Doc 4', 'Doc 5', 'Doc 6'])
    expect(await inView(ui)).toEqual(['Doc 6'])
  }
  await ui.unmount()
})

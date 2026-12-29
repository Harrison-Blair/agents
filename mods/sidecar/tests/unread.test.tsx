import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { BAND, DIR, START, command, docsOf, fullPane, kept, linesOf, normal, pane, press, ring, rowOf, scroll, show, standIn, stopKey } from './helpers'
import type { Entry, Mount } from './helpers'

// The unread documents (Q3 R6), the versions of a document (R8), and the tabs of finished plans (R9).

const DOCS = docsOf(3)
const [ZERO, ONE, TWO] = Object.keys(DOCS) as [string, string, string]
const UNREAD = 'bashBorder'

function engine(on: On, files: Record<string, Entry>, isPlaced = true) {
  const seen = standIn(on, files, { scratchpad: DIR, isPlaced })
  on('fs.read', (_, e) => {
    const entry = seen.files[normal(e.path)]
    // An entry with no text is there, and cannot be read.
    return typeof entry === 'string' ? { value: entry } : { deny: `read of ${e.path} failed: ${entry ? 'EACCES' : 'ENOENT'}` }
  })
  on('ui.scroll', () => ({}))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.edit', (_, e) => ({ text: e.text + e.inputText, cursor: e.start + 1 }))
  return { seen, clock: mock.clock(on) }
}
const call = async ($: Engine, input: Record<string, unknown>) =>
  (await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', ...input } as never)) as { result?: string; deny?: string }
const showAs = async ($: Engine, path: string, title: string, replaces?: string) =>
  (await $.tool.run({ tool: 'mcp__sidecar__show', tool_use_id: 'call', path, title, ...(replaces ? { replaces } : {}) } as never)) as { result?: string; deny?: string }
// The open tabs, each with its marks.
const tabsNow = async ($: Engine) =>
  ((await call($, { action: 'list' })).result ?? '').split('\n').filter(line => /^\d+\. /.test(line)).map(line => line.replace(/^\d+\. "(.*)", \S+/, '$1'))
// The titles in the row that have the dot and the color of an unread document.
const dotsOf = async (ui: Mount) =>
  (await linesOf(ui as never)).flatMap(line => line.parts).filter(part => part.text.startsWith('•') && part.props.color === UNREAD && part.props.bold === true).map(part => part.text.trim().slice(1))
const typeKey = ($: Engine) =>
  ($.prompt as never as { edit: (e: object) => Promise<unknown> }).edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText: 'a' })

test('Q3 R6: six shows in a row leave each title unread, also the document in view; an edit of a file changes nothing', async ($, on) => {
  const files = docsOf(6)
  const { seen, clock } = engine(on, files)
  await $.session.start(START)
  const ui = await $.ui.mount(pane(103))
  for (const path of Object.keys(files)) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const all = [0, 1, 2, 3, 4, 5].map(index => `Doc ${index}`)
  expect(await dotsOf(ui)).toEqual(all)
  await clock.advance(5000)
  expect(await dotsOf(ui)).toEqual(all)
  // Read the document in view, then edit it: it stays read.
  await typeKey($)
  expect(await dotsOf(ui)).toEqual(all.slice(0, 5))
  seen.files[Object.keys(files)[5] as string] = 'A new text.'
  await $.tool.call({ tool: 'Edit', tool_use_id: 'edit', file_path: Object.keys(files)[5] } as never)
  await clock.advance(1000)
  expect(await dotsOf(ui)).toEqual(all.slice(0, 5))
  await ui.unmount()
})

for (const [name, act, title] of [
  ['show', ($: Engine) => show($, ZERO, 'A2'), 'A2'],
  ['view', ($: Engine) => call($, { action: 'view', path: ZERO }), 'A'],
] as [string, ($: Engine) => Promise<unknown>, string][]) test(`Q3 R6: a new ${name} of the document at the end of its open stays unread, also when the person read the show before it`, async ($, on) => {
  const { clock, seen } = engine(on, { ...DOCS })
  await $.session.start(START)
  await show($, ZERO, 'A')
  await call($, { action: 'close_pane' })
  await $.command.run(command(120))
  const ui = await $.ui.mount(pane(60))
  await ui.drawn()
  await clock.advance(80)
  await typeKey($)
  expect(await tabsNow($)).toEqual(['A (in view)'])
  await clock.advance(20)
  seen.files[ZERO] = 'New plan'
  await act($)
  await ui.drawn()
  await clock.advance(100)
  expect(await tabsNow($)).toEqual([`${title} (in view, unread)`])
  await ui.unmount()
})

// Each act of the person reads the document in view, and no other document.
for (const [name, act] of [
  ['the wheel', ($: Engine) => scroll($, 1)],
  ['a scroll key', ($: Engine) => scroll($, 1, 'key')],
  ['a press on its title', (_: Engine, ui: Mount) => press(ui, TWO)],
  ['a key in the pane', (_: Engine, ui: Mount) => stopKey(ui, 'down')],
  ['a key in the prompt', ($: Engine) => typeKey($)],
] as [string, ($: Engine, ui: Mount) => Promise<unknown>][]) {
  test(`Q3 R6: ${name} reads the document in view`, async ($, on) => {
    engine(on, DOCS)
    await $.session.start(START)
    for (const path of [ZERO, ONE, TWO]) await show($, path, path.slice(-7, -3))
    const ui = await $.ui.mount(fullPane(83))
    expect((await dotsOf(ui)).length).toBe(3)
    await act($, ui)
    expect(await dotsOf(ui)).toEqual(['doc0', 'doc1'])
    // A view by Claude makes it unread again.
    await call($, { action: 'view', path: TWO })
    expect(await dotsOf(ui)).toEqual(['doc0', 'doc1', 'doc2'])
    await ui.unmount()
  })
}

test('Q3 R6: a press on a tab reads the tab that comes into view; Left and Right in the row read only the document in view', async ($, on) => {
  engine(on, DOCS)
  await $.session.start(START)
  for (const path of [ZERO, ONE, TWO]) await show($, path, path.slice(-7, -3))
  const ui = await $.ui.mount(fullPane(83))
  await ring($, 'keys-tabs')
  await stopKey(ui, 'left')
  await stopKey(ui, 'left')
  // The mark is on Doc 0. The keys read Doc 2, which was in view.
  expect(await tabsNow($)).toEqual(['doc0 (unread)', 'doc1 (unread)', 'doc2 (in view)'])
  await press(ui, ONE)
  expect(await tabsNow($)).toEqual(['doc0 (unread)', 'doc1 (in view)', 'doc2'])
  await ui.unmount()
})

test('Q3 R6: a key in the prompt at 120 columns reads no document while its pane waits, and none while it is behind the pane of another mod', async ($, on) => {
  const { seen } = engine(on, DOCS)
  await $.session.start(START)
  await show($, ZERO, 'Doc 0')
  const ui = await $.ui.mount(pane(60))
  await ui.drawn()
  for (const state of [{ isPlaced: false, isShown: false }, { isPlaced: true, isShown: false }]) {
    seen.pane = state
    await typeKey($)
    expect(await tabsNow($)).toEqual(['Doc 0 (unread)'])
  }
  seen.pane = { isPlaced: true, isShown: true }
  await typeKey($)
  expect(await tabsNow($)).toEqual(['Doc 0 (in view)'])
  await ui.unmount()
})

test('Q3 R6: with no row for the text in the pane, a key in the prompt reads nothing', async ($, on) => {
  engine(on, DOCS)
  await $.session.start(START)
  await show($, ZERO, 'Doc 0')
  const low = pane(60)
  const ui = await $.ui.mount({ ...low, props: { ...low.props, scroll: { offset: 0, bodyRows: 1 } } })
  await ui.drawn()
  await typeKey($)
  expect(await tabsNow($)).toEqual(['Doc 0 (in view, unread)'])
  await ui.unmount()
})

test('Q3 R6: a key in the prompt before the first draw of a new show reads nothing, with a new text and with the same text', async ($, on) => {
  const { seen } = engine(on, { ...DOCS })
  await $.session.start(START)
  await show($, ZERO, 'Doc 0')
  for (const text of ['A new text.', 'A new text.']) {
    const ui = await $.ui.mount(pane(60))
    await ui.drawn()
    await ui.unmount()
    await call($, { action: 'close_pane' })
    seen.files[ZERO] = text
    await show($, ZERO, 'Doc 0')
    await typeKey($)
    expect(await tabsNow($)).toEqual(['Doc 0 (in view, unread)'])
  }
  // A change of the file while the pane stays open: the draw of the old text does not count.
  const ui = await $.ui.mount(pane(60))
  await ui.drawn()
  await ui.unmount()
  seen.files[ZERO] = 'A newer text.'
  await show($, ZERO, 'Doc 0')
  await typeKey($)
  expect(await tabsNow($)).toEqual(['Doc 0 (in view, unread)'])
})

test('Q3 R6: the read state stays over a restart', async ($, on) => {
  engine(on, DOCS)
  const values = kept(on)
  await $.session.start(START)
  await show($, ZERO, 'Doc 0')
  await show($, ONE, 'Doc 1')
  const ui = await $.ui.mount(pane(60))
  await ui.drawn()
  await typeKey($)
  expect((values.docs as { value: unknown }).value).toEqual([{ path: ZERO, title: 'Doc 0', unread: 1 }, { path: ONE, title: 'Doc 1' }])
  await $.session.start(START)
  expect(await dotsOf(ui)).toEqual(['Doc 0'])
  await ui.unmount()
})

// The versions.

// The line above the text, from the left: the version that shows, and the links.
async function versionsOf(ui: Mount) {
  const all = await (ui as never as { findAll: (query: object) => Promise<{ text: string }[]> }).findAll({ type: 'Text' })
  return [...new Set(all.map(one => one.text).filter(text => /^(Version|Open version|Back to version) \d/.test(text)))]
}

test('Q3 R8: a show with `replaces` takes the place of the version before; the line above the text opens that version and the document again', async ($, on) => {
  engine(on, DOCS)
  await $.session.start(START)
  await show($, ZERO, 'Plan: Band')
  await show($, ONE, 'Notes')
  await showAs($, TWO, 'Plan: Band', ZERO)
  const ui = await $.ui.mount(pane(80))
  const text = async () => (await ui.find({ type: 'Markdown' }))?.text
  expect([await rowOf(ui), await text()]).toEqual([['Band', 'Notes'], 'Text 2.'])
  expect(await versionsOf(ui)).toEqual(['Version 2 of 2', 'Open version 1'])
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: 'version 0' })
  expect([await rowOf(ui), await text(), await versionsOf(ui)]).toEqual([['Band', 'Notes'], 'Text 0.', ['Version 1 of 2', 'Back to version 2']])
  expect((await call($, { action: 'list' })).result).toContain(`\nThe tab in view shows an older version of its document: ${ZERO}.\n`)
  await (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: 'version 0' })
  expect(await text()).toBe('Text 2.')
  // The tab with no version before it has no line.
  await press(ui, ONE)
  expect(await versionsOf(ui)).toEqual([])
  await ui.unmount()
})

test('Q3 R8: a version whose file is gone leaves the versions of its tab at its press, and the version in view stays; a different error of the read keeps the version', async ($, on) => {
  const { seen } = engine(on, { ...DOCS })
  await $.session.start(START)
  await show($, ZERO, 'Plan: Band')
  await showAs($, ONE, 'Plan: Band', ZERO)
  await showAs($, TWO, 'Plan: Band', ONE)
  const ui = await $.ui.mount(pane(80))
  const pressLink = () => (ui as never as { press: (target: object) => Promise<unknown> }).press({ key: 'version 0' })
  await pressLink()
  expect(await versionsOf(ui)).toEqual(['Version 2 of 3', 'Open version 1', 'Back to version 3'])
  seen.files[ZERO] = { kind: 'other' }
  await pressLink()
  expect(await versionsOf(ui)).toEqual(['Version 2 of 3', 'Open version 1', 'Back to version 3'])
  delete seen.files[ZERO]
  await pressLink()
  expect(await versionsOf(ui)).toEqual(['Version 1 of 2', 'Back to version 2'])
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Text 1.')
  await ui.unmount()
})

test('Q3 R8: a `replaces` with no file and no tab is an error, and changes nothing; a wrong type too', async ($, on) => {
  engine(on, DOCS)
  await $.session.start(START)
  await show($, ZERO, 'Doc 0')
  for (const replaces of ['/no/such.md', 'relative.md', 5]) {
    const ran = await showAs($, ONE, 'Doc 1', replaces as string)
    expect(ran.deny).toContain('replaces')
  }
  expect(await tabsNow($)).toEqual(['Doc 0 (in view, unread)'])
})

// The finished tabs.

const LISTED = `# Requests\n- [~] Band\n    plan: ${ZERO}\n- [ ] Next\n`

test('Q3 R9: the tab of a done plan leaves the row when the person read it and looks at a different tab; an unread tab stays, and an empty list or a restart keeps the mark', async ($, on) => {
  const { seen, clock } = engine(on, { ...DOCS, [`${BAND}/a.md`]: LISTED })
  await $.session.start(START)
  await show($, ONE, 'Notes')
  await show($, ZERO, 'Plan: Band')
  const ui = await $.ui.mount(pane(80))
  await ui.drawn()
  seen.files[`${BAND}/a.md`] = LISTED.replace('[~]', '[x]')
  await clock.advance(1000)
  // The list goes: the mark stays.
  delete seen.files[`${BAND}/a.md`]
  await clock.advance(1000)
  await $.session.start(START)
  await call($, { action: 'view', path: ONE })
  expect(await rowOf(ui)).toEqual(['Notes', 'Band'])
  await press(ui, ZERO)
  await clock.advance(1000)
  // It is read and in view: it stays.
  expect(await rowOf(ui)).toEqual(['Notes', 'Band'])
  await press(ui, ONE)
  expect(await rowOf(ui)).toEqual(['Notes'])
  // It is in the "+" list, and a press there opens it.
  await press(ui, 'pick')
  await ui.post({} as never, { in: `pick ${ZERO}` })
  expect(await rowOf(ui)).toEqual(['Notes', 'Band'])
  await ui.unmount()
})

for (const [name, read] of [
  ['a start', ($: Engine) => $.session.start(START)],
  ['a load of a session', ($: Engine) => $.session.load({})],
] as [string, ($: Engine) => Promise<unknown>][]) {
  test(`Q3 R9: the read of the lists at ${name} gives the mark to the tab of a done plan`, async ($, on) => {
    const { seen, clock } = engine(on, { ...DOCS })
    await $.session.start(START)
    await show($, ONE, 'Notes')
    await show($, ZERO, 'Plan: Band')
    seen.files[`${BAND}/a.md`] = LISTED.replace('[~]', '[x]')
    await read($)
    delete seen.files[`${BAND}/a.md`]
    await clock.advance(1000)
    const ui = await $.ui.mount(pane(80))
    await press(ui, ZERO)
    await press(ui, ONE)
    expect(await rowOf(ui)).toEqual(['Notes'])
    await ui.unmount()
  })
}

test('Q3 R9: a plan that is in progress again keeps its tab', async ($, on) => {
  const { seen, clock } = engine(on, { ...DOCS, [`${BAND}/a.md`]: LISTED.replace('[~]', '[x]') })
  await $.session.start(START)
  await show($, ONE, 'Notes')
  await show($, ZERO, 'Plan: Band')
  const ui = await $.ui.mount(pane(80))
  await ui.drawn()
  await clock.advance(1000)
  seen.files[`${BAND}/a.md`] = LISTED
  await clock.advance(1000)
  await press(ui, ZERO)
  await press(ui, ONE)
  expect(await rowOf(ui)).toEqual(['Notes', 'Band'])
  await ui.unmount()
})

import { expect, mock, test } from 'claude-code/testing'
import { BAND, command, DIR, engine, FOLDER, fullPane, inView, kept, normal, NOTES, PLAN, ring, rowsOf, scroll, show, standIn, START, topOf } from './helpers'

// The order of the reads of the tools and of the selector. The person and Claude Code act while the mod waits for a read,
// so a read that moves before a check or a decision changes what the mod does.

// The tool `tabs` reads the tabs only when a check needs a path. An action that needs no path works also while the kept
// tabs cannot be read, and an input error of a field before the path comes first.
for (const item of [
  { input: { action: 'close_pane' }, wanted: { result: 'The pane is closed. The tabs stay.' } },
  { input: { action: 'rename', path: NOTES }, wanted: { deny: 'sidecar: the action `rename` needs `path` and `title`.' } },
  { input: { action: 'close', path: 42 }, wanted: { deny: 'sidecar: give `path` as text.' } },
  { input: { action: 'open_pane' }, wanted: { result: 'The pane is open.' } },
]) {
  test(`tabs gives its result while the kept tabs cannot be read: ${JSON.stringify(item.input)}`, async ($, on) => {
    const seen = engine(on, { [NOTES]: '# Notes' })
    const values = kept(on)
    let denied = false
    on('state.get', (_, e, next) => (denied && e.key === 'docs' ? { deny: 'the kept tabs cannot be read' } : next(e)))
    await $.session.start(START)
    expect((await show($, NOTES, 'Notes')).result).toBe('The display area shows "Notes".')
    denied = true
    const done = await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', ...item.input } as never)
    const isOpen = item.input.action !== 'close_pane'
    expect([done, seen.pane?.isPlaced === true, values.open]).toEqual([item.wanted, isOpen, isOpen])
  })
}

// `list` reads whether the selector is in view before the state of the pane: the reply has the state of the pane after
// the last wait.
test('list says that the pane is behind another pane when that pane comes to the front during the read of the selector', async ($, on) => {
  const seen = engine(on, { [NOTES]: '# Notes' })
  let cover = false
  on('state.get', (_, e, next) => {
    if (cover && e.key === 'picking') seen.pane = { isPlaced: true, isShown: false }
    return next(e)
  })
  await $.session.start(START)
  expect((await show($, NOTES, 'Notes')).result).toBe('The display area shows "Notes".')
  cover = true
  const done = await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', action: 'list' } as never)
  expect([seen.pane?.isShown, done.result?.split('.')[0]]).toEqual([false, 'The pane is behind the pane of another mod'])
})

// The selector takes the first row in view before it reads its rows: a wheel move down and back during the read keeps
// the row that the keys chose.
test('a wheel move down and back during a draw of the selector keeps the row that the keys chose', async ($, on) => {
  const entries = Array.from({ length: 20 }, (_, index) => ({ path: `${FOLDER}/doc${index}.md`, title: `Doc ${index}`, shown: index }))
  const seen = engine(on, Object.fromEntries(entries.map(one => [one.path, 'Text.'])))
  seen.store['documents -home-u-app'] = { value: entries, version: 1 }
  let count = -1
  on('state.get', async (_, e, next) => {
    if (count >= 0 && e.key === 'choices') {
      count++
      if (count === 5) await scroll($, 6)
      if (count === 6) await scroll($, -6)
    }
    return next(e)
  })
  await $.command.run(command(200))
  const ui = await $.ui.mount(fullPane(100))
  await ui.post({ rows: 63 }, { in: 'pane-ruler' })
  const chosen = async () => (await rowsOf(ui)).findIndex(one => one.background === '#3d3558')
  await ring($, 'keys-rows')
  expect(await chosen()).toBe(0)
  count = 0
  await ring($, 'keys-rows')
  const row = await chosen()
  expect(count).toBeGreaterThan(5)
  expect([row, await topOf(ui), await chosen()]).toEqual([0, 0, 0])
  await ui.unmount()
})

// The check of a place refuses `heading` with `line` before it reads the text: after a resume the tab can have no text.
test('view with heading and line during a resume with a missing file gives the input error', async ($, on) => {
  const files: Record<string, string> = { [NOTES]: '# Notes' }
  const seen = engine(on, files)
  let lost = false
  // As in keys.test.tsx: the resumed conversation has the kept tabs, and no text, until the mod reads the files.
  on('state.get', async (_, e, next) => {
    const got = await next(e)
    if (!lost || e.plugin !== 'sidecar' || e.key !== 'texts' || got.value === undefined) return got
    return { value: { ...got.value, value: {} } }
  })
  await $.session.start(START)
  expect((await show($, NOTES, 'Notes')).result).toBe('The display area shows "Notes".')
  delete files[NOTES]
  let done: unknown
  seen.duringRead = async () => {
    seen.duringRead = async () => {}
    done = await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', action: 'view', path: NOTES, heading: 'Notes', line: 1 } as never)
  }
  lost = true
  await $.session.load({})
  expect(done).toEqual({ deny: 'sidecar: give `heading` or `line`, not the two.' })
})

// A press on the tab of the kept target compares the tab with the target before it reads the tab in view. A show with a
// place during that read keeps a new target: the press does not end it.
test('a press on the tab in view keeps the target of a show with a place that comes during the read of the tab in view', async ($, on) => {
  const text = '# Doc\n\nNotes\n\n## Later\n\nText.'
  const seen = engine(on, { [NOTES]: text, [PLAN]: text })
  const at = (path: string, title: string) => $.tool.run({ tool: 'mcp__sidecar__show', tool_use_id: 'call', path, title, heading: 'Later' } as never)
  let act = false
  let release = () => {}
  let arrived = () => {}
  const wait = new Promise<void>(ok => (release = ok))
  const pending = new Promise<void>(ok => (arrived = ok))
  on('state.get', async (_, e, next) => {
    const read = await next(e)
    if (act && e.key === 'shown') {
      act = false
      arrived()
      await wait
    }
    return read
  })
  await $.session.start(START)
  await at(NOTES, 'Notes')
  const ui = await $.ui.mount(fullPane(100))
  await ui.post({ rows: 10 }, { in: 'ruler 0' })
  await ui.post({ rows: 20 }, { in: 'ruler 1' })
  await ui.post({ rows: 31 }, { in: 'pane-ruler' })
  expect(await topOf(ui)).toBe(11)
  act = true
  const press = ui.post({ press: 'show', path: NOTES }, { in: 'tab-row' })
  await pending
  expect((await at(PLAN, 'Plan')).result).toBe('The display area shows "Plan" at the heading "Later".')
  const states: unknown[] = []
  let draw = () => {}
  const drawn = new Promise<void>(ok => (draw = ok))
  seen.duringRead = async () => {
    seen.duringRead = async () => {}
    states.push([await inView(ui), await topOf(ui)])
    draw()
  }
  release()
  await press
  await drawn
  expect(states).toEqual([[['Plan'], 11]])
  await ui.unmount()
})

// The band reads whether a press on a task list covers the document, then looks at the lists. A read of the band folder
// during that wait can remove the last list: the band then draws the document.
test('the last task of the list in view ends while the band reads the cover: the band draws the document', async ($, on) => {
  const path = `${BAND}/tasks.md`
  const files: Record<string, string> = { [path]: '# Tasks\n- [ ] Build\n', [NOTES]: 'Notes text.' }
  standIn(on, files, { scratchpad: DIR, isPlaced: false })
  on('fs.read', (_, e) => ({ value: files[normal(e.path)] }))
  on('ui.scroll', { plugin: '*' }, () => ({}))
  const clock = mock.clock(on)
  let act = false
  on('state.get', async (_, e, next) => {
    const value = await next(e)
    if (act && e.key === 'covered') {
      act = false
      files[path] = '# Tasks\n- [x] Build\n'
      await clock.advance(1000)
    }
    return value
  })
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount({
    plugin: 'sidecar', surface: 'terminal', component: 'AbovePrompt', requestId: 'above-prompt',
    viewport: { columns: 88, rows: 40, isFullscreen: true },
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 15, bodyColumns: 83, scroll: { offset: 0, bodyRows: 14 }, view: {} },
  } as never)
  await ui.press({ key: path })
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  act = true
  await ui.redraw()
  expect([(await ui.find({ type: 'Markdown' }))?.text, act]).toEqual(['Notes text.', false])
  await ui.unmount()
})

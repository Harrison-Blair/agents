import { expect, test } from 'claude-code/testing'
import { PLAN, NOTES, pane, show, command, engine, labelsOf, press, START, THIRD, inView, kept, resumable } from './helpers'

test('the conversation keeps the paths and titles, the tab in view, and whether the pane is open', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' })
  const values = kept(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  // The text is not kept: one document can fill the size of a kept value.
  expect(values).toEqual({
    docs: { shape: 'docs-2', value: [{ path: PLAN, title: 'Plan', unread: 1 }, { path: NOTES, title: 'Notes', unread: 2 }] },
    shown: NOTES,
    open: true,
  })
  const ui = await $.ui.mount(pane(80))
  await press(ui, PLAN)
  expect(values.shown).toBe(PLAN)
  // The person read the two documents.
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: PLAN, title: 'Plan' }, { path: NOTES, title: 'Notes' }] })
  await press(ui, NOTES)
  await press(ui, `close ${NOTES}`)
  expect(values.docs).toEqual({ shape: 'docs-2', value: [{ path: PLAN, title: 'Plan' }] })
  // After the close of the last tab, a continued conversation has no tabs.
  await press(ui, `close ${PLAN}`)
  expect(values).toMatchObject({ docs: { shape: 'docs-2', value: [] }, shown: '' })
  await ui.unmount()
  // The command opens the pane, so a continued conversation opens it too.
  delete values.open
  await show($, PLAN, 'Plan')
  delete values.open
  await $.command.run(command(170))
  expect(values.open).toBe(true)
})

test('a continued conversation with the pane open opens it with its tabs and the text of the files as they are now', async ($, on) => {
  const files = { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(80))
  await press(ui, PLAN)
  await ui.unmount()
  files[PLAN] = 'The plan, edited.'
  seen.opens.length = 0

  await $.session.start(START)
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  expect(toasts).toEqual([])
  const again = await $.ui.mount(pane(80))
  expect(await labelsOf(again)).toEqual(['+', 'Plan', '✕', 'Notes'])
  expect(await inView(again)).toEqual(['Plan'])
  expect((await again.find({ type: 'Markdown' }))?.text).toBe('The plan, edited.')
  await again.unmount()
})

test('a continued conversation on a narrow terminal gives a notice that there is no room', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.', [NOTES]: 'The notes.' }, false)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  seen.opens.length = 0
  await $.session.start(START)
  expect(seen.opens.length).toBe(1)
  expect(toasts).toEqual([{
    text: 'Sidecar has 2 documents. The terminal has no room for the pane: /sidecar shows them.',
    place: 'bar', key: 'restore', timeoutMs: 10000,
  }])
})

test('the notice of one document on a narrow terminal speaks of one document', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' }, false)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  seen.opens.length = 0
  await $.session.start(START)
  expect(toasts).toEqual([{
    text: 'Sidecar has one document. The terminal has no room for the pane: /sidecar shows it.',
    place: 'bar', key: 'restore', timeoutMs: 10000,
  }])
})

test('a continued conversation with the pane closed gives a notice, and the command opens the pane', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' })
  const { toasts, restored } = resumable(on)
  await show($, PLAN, 'Plan')
  seen.opens.length = 0
  restored.closed = true
  await $.session.start(START)
  expect(seen.opens).toEqual([])
  expect(toasts).toEqual([{
    text: 'Sidecar has one document. The pane is closed: /sidecar opens it.',
    place: 'bar', key: 'restore', timeoutMs: 10000,
  }])
  await $.command.run(command(170))
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
})

test('a new conversation has no tabs, no notice, and no pane', async ($, on) => {
  const seen = engine(on, {})
  const { toasts } = resumable(on)
  await $.session.start(START)
  expect(seen.opens).toEqual([])
  expect(toasts).toEqual([])
})

test('a tab whose file cannot be read does not come back, and the tab on its right comes into view', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.', [NOTES]: 'The notes.', [THIRD]: 'The third.' }
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  await show($, NOTES, 'Notes')
  await show($, THIRD, 'Third')
  const ui = await $.ui.mount(pane(80))
  await press(ui, NOTES)
  await ui.unmount()
  delete files[NOTES]
  seen.opens.length = 0

  await $.session.start(START)
  expect(seen.opens.length).toBe(1)
  expect(toasts).toEqual([])
  const again = await $.ui.mount(pane(80))
  expect(await labelsOf(again)).toEqual(['+', 'Plan', 'Third', '✕'])
  expect(await inView(again)).toEqual(['Third'])
  expect((await again.find({ type: 'Markdown' }))?.text).toBe('The third.')
  await again.unmount()
})

test('a conversation whose files are all gone gives no notice and opens nothing', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: 'The plan.' }
  const seen = engine(on, files)
  const { toasts } = resumable(on)
  await show($, PLAN, 'Plan')
  delete files[PLAN]
  seen.opens.length = 0
  await $.session.start(START)
  expect(seen.opens).toEqual([])
  expect(toasts).toEqual([])
})

test('the conversation keeps that the pane beside the chat was closed; a show and /sidecar end it, a view does not', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  const values = kept(on)
  const tabs = (input: Record<string, unknown>) => $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', ...input } as never)
  await show($, PLAN, 'Plan')
  await tabs({ action: 'close_pane' })
  expect(values.dismissed).toBe(true)
  await tabs({ action: 'view', path: PLAN })
  expect(values.dismissed).toBe(true)
  await show($, PLAN, 'Plan')
  expect(values.dismissed).toBe(false)
  await tabs({ action: 'close_pane' })
  expect(values.dismissed).toBe(true)
  await $.command.run(command(170))
  expect(values.dismissed).toBe(false)
  await tabs({ action: 'close_pane' })
  await tabs({ action: 'open_pane' })
  expect(values.dismissed).toBe(false)
})

import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const SOURCE = 'Before.\n``` mermaid\nflowchart LR\n A --> B\n```\nAfter.'
const SHOWN = 'Before.\n```\n A ──► B\n```\nAfter.'

function message(text: string) {
  return {
    plugin: 'mermaid-render', surface: 'terminal', component: 'AssistantMessage',
    requestId: 'm1', props: { text, isFirstOfReply: true }, viewport: { columns: 80, rows: 24 },
  } as const
}

function engine(on: On) {
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.text}</Text>
  })
}

test('a transcript block renders at the viewport width, once across repaints', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  const calls: string[] = []
  on('process.run', (_, e) => {
    calls.push(e.argv[0] ?? '')
    expect(JSON.parse(e.init?.stdin ?? '{}').delta).toBe(SOURCE)
    expect(e.init?.env?.COLUMNS).toBe('80')
    return { value: {
      exitCode: 0, stdout: JSON.stringify({ hookSpecificOutput: { displayContent: SHOWN } }),
      stderr: '', isStdoutTruncated: false, isStderrTruncated: false,
    } }
  })

  const ui = await $.ui.mount(message(SOURCE))
  await clock.advance(1)
  expect((await ui.find({ type: 'Text' }))?.text).toBe(SHOWN)
  await ui.unmount()
  const reopened = await $.ui.mount({ ...message(SOURCE), requestId: 'reopen' })
  expect((await reopened.find({ type: 'Text' }))?.text).toBe(SHOWN)
  expect(calls).toEqual(['python3'])
  await reopened.unmount()
})

test('a drawing that MessageDisplay already replaced passes through', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  let calls = 0
  on('process.run', () => {
    calls += 1
    return { deny: 'unexpected process' }
  })
  const ui = await $.ui.mount(message(SHOWN))
  await clock.advance(1)
  expect((await ui.find({ type: 'Text' }))?.text).toBe(SHOWN)
  expect(calls).toBe(0)
  await ui.unmount()
})

test('a machine without Python displays the transcript source', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  const calls: string[] = []
  on('process.run', (_, e) => {
    calls.push(e.argv[0] ?? '')
    return { deny: 'not installed' }
  })
  const ui = await $.ui.mount(message(SOURCE))
  await clock.advance(1)
  expect((await ui.find({ type: 'Text' }))?.text).toBe(SOURCE)
  expect(calls).toEqual(['python3', 'python'])
  await ui.unmount()
})

test('a resized live drawing uses the original Mermaid and preserves surrounding prose', async ($, on) => {
  const clock = mock.clock(on)
  engine(on)
  const widths: string[] = []
  on('process.run', (_, e) => {
    const width = e.init?.env?.COLUMNS ?? ''
    widths.push(width)
    expect(JSON.parse(e.init?.stdin ?? '{}').delta).toBe(SOURCE)
    return { value: {
      exitCode: 0, stdout: JSON.stringify({ hookSpecificOutput: { displayContent: width === '80' ? SHOWN : SOURCE } }),
      stderr: '', isStdoutTruncated: false, isStderrTruncated: false,
    } }
  })
  await $.session.append({
    door: 'response', uuid: 'm1', origin: { kind: 'model', model: 'fixture' },
    message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text: SOURCE }] },
  })
  const wide = await $.ui.mount(message(SHOWN))
  await clock.advance(1)
  expect((await wide.find({ type: 'Text' }))?.text).toBe(SHOWN)
  await wide.unmount()
  const narrow = await $.ui.mount({ ...message(SHOWN), viewport: { columns: 48, rows: 24 } })
  await clock.advance(1)
  expect((await narrow.find({ type: 'Text' }))?.text).toBe(SOURCE)
  expect(widths).toEqual(['80', '48'])
  await narrow.unmount()
  const partial = SHOWN.slice(0, SHOWN.indexOf('After.'))
  const stillStreaming = await $.ui.mount({ ...message(partial), viewport: { columns: 48, rows: 24 } })
  expect((await stillStreaming.find({ type: 'Text' }))?.text).toBe(partial)
  await stillStreaming.unmount()
})

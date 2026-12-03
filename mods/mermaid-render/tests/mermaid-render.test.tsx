import { expect, mock, test } from 'claude-code/testing'
import type { Engine, Plugin } from 'claude-code/testing'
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

// A second mod that draws a document in its pane through the component.
// The test kit loads `register` apart from this file, so the pane title carries the text.
const HOST: Plugin = {
  name: 'host',
  register: on => {
    on('ui.render', { component: 'Pane', requestId: 'host' }, async ($, e) => {
      const { Box } = $.ui.resolve(e)
      const document = await $.ui.render({
        plugin: 'mermaid-render', component: 'document',
        props: { text: e.props.title, columns: e.props.bodyColumns },
      })
      return <Box flexDirection="column">{document}</Box>
    })
  },
}

function hostPane(surface: 'terminal' | 'desktop', text = SOURCE, bodyColumns = 60) {
  return {
    plugin: 'host', surface, component: 'Pane', requestId: 'host',
    props: {
      title: text, isFocused: false, bodyColumns, placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 }, view: {},
    },
  } as const
}

test('another mod draws a document through the component, at its own width', { plugins: [HOST] }, async ($, on) => {
  const clock = mock.clock(on)
  const widths: string[] = []
  on('process.run', (_, e) => {
    widths.push(e.init?.env?.COLUMNS ?? '')
    expect(JSON.parse(e.init?.stdin ?? '{}').delta).toBe(SOURCE)
    return { value: {
      exitCode: 0, stdout: JSON.stringify({ hookSpecificOutput: { displayContent: SHOWN } }),
      stderr: '', isStdoutTruncated: false, isStderrTruncated: false,
    } }
  })
  const ui = await $.ui.mount(hostPane('terminal'))
  await clock.advance(1)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(SHOWN)
  expect(widths).toEqual(['60'])
  await ui.unmount()
})

test('the component passes the document through on a surface that is not the terminal', { plugins: [HOST] }, async ($, on) => {
  let calls = 0
  on('process.run', () => {
    calls += 1
    return { deny: 'unexpected process' }
  })
  const ui = await $.ui.mount(hostPane('desktop'))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(SOURCE)
  expect(calls).toBe(0)
  await ui.unmount()
})

// With its borders, this table is 52 columns wide: (10 + 3) + (35 + 3) + 1.
// "Dock width" has 10 characters. The longest cell has 35 characters as Claude Code draws it.
const TABLE = [
  '| Setting | What it changes |',
  '| --- | :-- |',
  '| Dock width | The width for the pane \\| chat split |',
  '| Limit | 45 percent |',
].join('\n')

function drawn($: Engine, on: On, surface: 'terminal' | 'desktop', text: string, bodyColumns: number) {
  on('process.run', () => ({ deny: 'unexpected process' }))
  return $.ui.mount(hostPane(surface, text, bodyColumns))
}

test('a table that is wider than the pane becomes one list for each row', { plugins: [HOST] }, async ($, on) => {
  const ui = await drawn($, on, 'terminal', `Before.\n\n${TABLE}\n\nAfter.`, 51)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe([
    'Before.',
    '',
    '- **Setting:** Dock width',
    '- **What it changes:** The width for the pane | chat split',
    '',
    // The second row has a different marker. Claude Code draws two lists with the same marker as one list.
    '* **Setting:** Limit',
    '* **What it changes:** 45 percent',
    '',
    'After.',
  ].join('\n'))
  await ui.unmount()
})

test('a table that fits in the pane does not change', { plugins: [HOST] }, async ($, on) => {
  const ui = await drawn($, on, 'terminal', TABLE, 52)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(TABLE)
  await ui.unmount()
})

test('a wide table in a code block does not change', { plugins: [HOST] }, async ($, on) => {
  const text = `~~~text\n${TABLE}\n~~~`
  const ui = await drawn($, on, 'terminal', text, 20)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(text)
  await ui.unmount()
})

test('a wide table does not change on a surface that is not the terminal', { plugins: [HOST] }, async ($, on) => {
  const ui = await drawn($, on, 'desktop', TABLE, 20)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe(TABLE)
  await ui.unmount()
})

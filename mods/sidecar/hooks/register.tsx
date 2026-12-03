import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const PANE = 'sidecar'
const TITLE = 'Sidecar'
// The fullscreen terminal docks a pane beside the chat from this width.
const DOCK_COLUMNS = 110
// A drawing shows the first 100,000 characters of its text.
const MAX_CHARACTERS = 100_000
// The docked pane has the background of the chat. The line of the dock is the only separator.
// One empty column keeps the document, and the border of a diagram, away from that line.

// The documents that this session showed, one tab each, and the path of the one in view.
const docs = atom({ plugin: 'sidecar', key: 'docs' } as const, [], { shape: 'docs-1' })
const shown = atom({ plugin: 'sidecar', key: 'shown' } as const, '')

// Claude Code keeps one transcript folder for each project path. The
// documents of a project go in the folder of that name below `sidecar`.
function folderOf(transcriptPath: string) {
  const folder = transcriptPath.replace(/^(.*[\\/])projects([\\/][^\\/]+)[\\/].*$/, '$1sidecar$2')
  if (folder === transcriptPath) throw new Error(`sidecar: no project folder in ${transcriptPath}`)
  return folder
}

// The system prompt holds the rule. With Code Mode on, the model does not read a tool description.
function rule(folder: string) {
  return [
    '# Display area',
    '',
    'The tool `mcp__sidecar__show` shows a Markdown document in a pane beside the chat. The person reads the document there while the conversation continues.',
    '',
    'Use the tool for a document that is complete in itself, is longer than about 15 lines, and that the person will probably read again. Examples are a plan, a design, a report, and a long reference. Always use it for a plan. Also use it when the person asks for it. Keep a short answer, a question, and a step of a conversation in the chat.',
    '',
    'An instruction from the person or from a skill about where to write has priority over this rule.',
    '',
    'Procedure:',
    `1. Write the document as a Markdown file. Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    '2. Call `mcp__sidecar__show` with the absolute `path` of the file and a short `title`.',
    '3. In the chat, write one line that names the document. Do not repeat its content.',
    '',
    'To change a document that is shown, edit its file. The display area then shows the new text. A Mermaid block in the document shows as a diagram.',
  ].join('\n')
}

// The tab row has the look of browser tabs: three lines, and the tab in view is open to the document.
// The button of a tab is its title with one space on each side, so the pointer highlights only that.
// All tabs stay in one row. Titles that do not fit are cut, the longest first.
function tabsOf(list: { path: string; title: string }[], width: number) {
  let cap = Math.max(...list.map(one => [...one.title].length))
  const cut = (title: string) => ([...title].length > cap ? `${[...title].slice(0, cap - 1).join('')}…` : title)
  // One column before the first tab. Each tab adds its title, two borders, two spaces, and one column after it.
  while (cap > 2 && list.reduce((used, one) => used + [...cut(one.title)].length + 5, 1) > width) cap--
  return list.map(one => {
    const label = cut(one.title)
    return { path: one.path, label, span: [...label].length + 2 }
  })
}

// Read the file of a shown document again. A file that is gone keeps the text on the screen.
async function refresh($: EngineInterface, path: string) {
  if (!(await read($, docs)).some(doc => doc.path === path)) return
  const text = await $.fs.read(path).catch(() => undefined)
  if (text === undefined) return
  await update($, docs, list => list.map(doc => (doc.path === path ? { ...doc, text } : doc)))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // The command runs at once, also during a turn. It adds no text to the conversation.
    await $.command.register({ name: 'sidecar', description: 'Open the display area of Sidecar', immediate: true })
    await $.tool.register({
      name: 'show',
      description: 'Show a Markdown file in the display area beside the chat. The section "Display area" of the system prompt gives the rule and the procedure.',
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'The absolute path of a .md file.' },
          title: { type: 'string', description: 'A short name for the tab of the document.' },
        },
        required: ['path', 'title'],
      },
      isDeferred: false,
    })
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)
    const { transcriptPath } = await $.session.info()
    return { sections: [...sections, { id: 'sidecar:rule', text: rule(folderOf(transcriptPath)), scope: 'session' }] }
  })

  on('tool.run', { tool: 'mcp__sidecar__show' }, async ($, e) => {
    const { path, title } = e as unknown as { path: unknown; title: unknown }
    if (typeof path !== 'string' || typeof title !== 'string' || title === '') {
      return { deny: 'sidecar: give `path` and `title` as text.' }
    }
    if (!/^(?:\/|[A-Za-z]:[\\/])/.test(path) || !/\.md$/i.test(path)) {
      return { deny: `sidecar: ${path} is not the absolute path of a .md file.` }
    }
    const text = await $.fs.read(path).catch(() => undefined)
    if (text === undefined) return { deny: `sidecar: cannot read ${path}.` }
    if (text.length > MAX_CHARACTERS) {
      return { deny: `sidecar: ${path} has ${text.length} characters. The display area shows a maximum of ${MAX_CHARACTERS}.` }
    }
    const doc = { path, title, text }
    await update($, docs, list =>
      list.some(one => one.path === path) ? list.map(one => (one.path === path ? doc : one)) : [...list, doc],
    )
    await update($, shown, () => path)
    const opened = await $.ui.open({ id: PANE, title: TITLE, backgroundColor: 'transparent' })
    return {
      result: opened.isPlaced
        ? `The display area shows "${title}".`
        : `The display area is not on the screen (${opened.reason}). Tell the person that the command /sidecar opens "${title}".`,
    }
  })

  // A write or an edit of a shown file changes the document on the screen.
  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) await refresh($, e.file_path)
    return ran
  }).catch((_, e, next) => next(e))
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) await refresh($, e.file_path)
    return ran
  }).catch((_, e, next) => next(e))

  // Below the dock width, the person reads the document in the full window. Escape goes back to the chat.
  on('command.run', { command: 'sidecar' }, async ($, e) => {
    const path = await read($, shown)
    if (path === '') return { text: 'Sidecar has no document in this session.' }
    await refresh($, path)
    if (e.presentation.columns < DOCK_COLUMNS) {
      await $.ui.open({ id: PANE, title: TITLE, placement: 'full', closeOnEscape: true })
    } else {
      await $.ui.open({ id: PANE, title: TITLE, backgroundColor: 'transparent' })
    }
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const list = await read($, docs)
    const path = await read($, shown)
    const doc = list.find(one => one.path === path)
    if (!doc) return <Text dimColor>No document.</Text>
    // A terminal that became too narrow for the dock moves the pane above the prompt.
    // One line there keeps the room for the chat.
    if (e.props.placement === 'inline' && e.viewport?.isFullscreen) {
      return <Text dimColor>{doc.title}: /sidecar opens the document in the full window.</Text>
    }
    const width = e.props.bodyColumns - 1
    // The mod `mermaid-render` draws the document, so that Mermaid has one renderer.
    const body = await $.ui.render({
      plugin: 'mermaid-render', component: 'document',
      props: { text: doc.text, columns: width },
    })
    const tabs = tabsOf(list, width)
    const rest = width - tabs.reduce((used, tab) => used + tab.span + 3, 1)
    const select = async (next: string) => {
      await refresh($, next)
      await update($, shown, () => next)
    }
    return (
      <Box flexDirection="column" paddingLeft={1}>
        {list.length > 1 && (
          <Box flexDirection="column" marginBottom={1}>
            <Box>
              <Text> </Text>
              {tabs.map(tab => (
                <Box key={tab.path}>
                  <Text dimColor={tab.path !== path}>{`╭${'─'.repeat(tab.span)}╮ `}</Text>
                </Box>
              ))}
            </Box>
            <Box>
              <Text> </Text>
              {tabs.map(tab => (
                <Box key={tab.path}>
                  <Text dimColor={tab.path !== path}>│</Text>
                  <Button key={tab.path} plain dimColor={tab.path !== path} onPress={() => select(tab.path)}>
                    <Text bold={tab.path === path}>{` ${tab.label} `}</Text>
                  </Button>
                  <Text dimColor={tab.path !== path}>│ </Text>
                </Box>
              ))}
            </Box>
            <Box>
              <Text dimColor>─</Text>
              {tabs.map(tab => (
                <Box key={tab.path}>
                  <Text dimColor={tab.path !== path}>
                    {tab.path === path ? `╯${' '.repeat(tab.span)}╰` : `┴${'─'.repeat(tab.span)}┴`}
                  </Text>
                  <Text dimColor>─</Text>
                </Box>
              ))}
              <Text dimColor>{'─'.repeat(Math.max(0, rest))}</Text>
            </Box>
          </Box>
        )}
        {body}
      </Box>
    )
  })
}

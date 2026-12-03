import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Register } from 'claude-code'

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

// The description of the tool gives the procedure and the document folder of the project.
// The rule for when to use the tool is in the instruction file of the person.
// The mod adds no text to the system prompt.
function procedure(folder: string) {
  return [
    'Show a Markdown file in the display area beside the chat. Procedure:',
    `1. Write the document as a Markdown file. Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    '2. Call this tool with the absolute `path` of the file and a short `title`.',
    '3. In the chat, write one line that names the document. Do not repeat its content.',
    '',
    'To change a document that is shown, edit its file. The display area then shows the new text. A Mermaid block in the document shows as a diagram.',
  ].join('\n')
}

// The rows of the document as the pane last drew it. The ruler measures them.
let contentRows = 0
// The first row of the document that is in view. The mod moves the document below the tab row.
// The window of Claude Code stays at the first row of the pane, so the tab row and the scroll bar do not move.
let top = 0

// The tab row and the empty row below it.
const TAB_ROWS = 4

// The tab row has the look of browser tabs: three lines, and the tab in view is open to the document.
// Each document has a tab, also when the session has only one document.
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
    const { transcriptPath } = await $.session.info()
    await $.tool.register({
      name: 'show',
      description: procedure(folderOf(transcriptPath)),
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

  // The two modules of the scroll bar post here. Claude Code sends clicks and drags to them
  // also while a question dialog is open. It sends no wheel and no keys to the pane then.
  on('ui.message', async ($, e) => {
    const data = (e.data ?? {}) as { rows?: unknown; top?: unknown }
    if (e.element === 'pane-ruler' && typeof data.rows === 'number') contentRows = data.rows
    else if (e.element === 'pane-bar' && typeof data.top === 'number') top = data.top
    else return {}
    $.ui.invalidate('ui.render')
    return {}
  })

  // The wheel and the scroll keys ask Claude Code to move its window. The mod moves the document instead.
  // Claude Code moves its window when the mod did not measure the document, or the document fits.
  on('ui.scroll', { requestId: PANE }, async ($, e, next) => {
    const viewRows = e.bodyRows - TAB_ROWS
    const last = contentRows - viewRows
    if (last <= 0) return next(e)
    // Only the wheel gives a pointer. A page key asks for the rows of the window, and the mod moves one page.
    // One page keeps two rows of the page before it. Home and End ask for all rows of the pane.
    const rows = Math.abs(e.by)
    const step = e.pointer ? rows : rows >= e.contentRows ? last : rows >= e.bodyRows ? Math.max(1, viewRows - 2) : rows
    top = Math.max(0, Math.min(last, top + Math.sign(e.by) * step))
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    // The types give `Client` to the terminal and the desktop app. Each other surface draws an empty Box for it.
    const { Box, Button, Client, Text } = $.ui.resolve(e) as Elements['terminal']
    const list = await read($, docs)
    const path = await read($, shown)
    const doc = list.find(one => one.path === path)
    if (!doc) return <Text dimColor>No document.</Text>
    // A terminal that became too narrow for the dock moves the pane above the prompt.
    // One line there keeps the room for the chat.
    if (e.props.placement === 'inline' && e.viewport?.isFullscreen) {
      return <Text dimColor>{doc.title}: /sidecar opens the document in the full window.</Text>
    }
    // The scroll bar has the last column. One empty column is between the document and the bar.
    const width = e.props.bodyColumns - 3
    // The mod `mermaid-render` draws the document, so that Mermaid has one renderer.
    const body = await $.ui.render({
      plugin: 'mermaid-render', component: 'document',
      props: { text: doc.text, columns: width },
    })
    const tabs = tabsOf(list, width)
    const rest = Math.max(0, width - tabs.reduce((used, tab) => used + tab.span + 3, 1))
    const select = async (next: string) => {
      await refresh($, next)
      await update($, shown, () => next)
    }
    const { bodyRows } = e.props.scroll
    // The rows of the pane below the tab row.
    const viewRows = bodyRows - TAB_ROWS
    // The last row that can be the first row in view. The document fits when this is 0.
    const last = Math.max(0, contentRows - viewRows)
    top = Math.min(top, last)
    return (
      <Box flexDirection="column" paddingRight={2}>
        <Box height={TAB_ROWS} paddingLeft={1} flexDirection="column">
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
            <Text dimColor>{'─'.repeat(rest)}</Text>
          </Box>
        </Box>
        {/* This Box cuts the document at the rows of the pane. The document moves up in it. */}
        <Box flexDirection="column" overflow="hidden" height={last > 0 ? viewRows : undefined}>
          <Box flexDirection="column" flexShrink={0} marginTop={0 - top} paddingLeft={1}>
            {body}
            <Box position="absolute" top={0} bottom={0} left={0} width={1}>
              <Client key="pane-ruler" module="./ruler.tsx" width={1} height="100%" />
            </Box>
          </Box>
        </Box>
        {/* Claude Code sends an arrow key as a scroll step only when the pane has more rows than the window. */}
        {last > 0 && <Box height={1} />}
        {last > 0 && (
          <Box position="absolute" top={0} right={0} width={1}>
            <Client key="pane-bar" module="./bar.tsx" props={{ top, viewRows, contentRows, barRows: bodyRows }} width={1} height={bodyRows} />
          </Box>
        )}
      </Box>
    )
  })
}

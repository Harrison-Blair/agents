import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Next, On, RenderChildren, RenderInput, SessionStartInput } from 'claude-code'
import { byFile, columnsOf, dialogOf, isListFile, labelOf, moreTexts, namesOf, nextHidden, parse, partOf, planOf } from './list'
import type { List, Mark, Row } from './list'

// The path of the file of the list in view. Claude Code keeps it over a reload of the mod.
const listInView = atom({ plugin: 'sidecar', key: 'view' } as const, '')

// The ledger folder, the folder `ledger` in the scratchpad directory of the session, and the separator of the paths
// of the session: a backslash on Windows.
function ledgerOf(scratchpadDir: string) {
  const separator = scratchpadDir.includes('\\') ? '\\' : '/'
  return { folder: `${scratchpadDir}${separator}ledger`, separator }
}

// The lists of the last read, the ledger folder of these lists ('' with no scratchpad), and whether a person is at the prompt (`session.start`).
let lists: List[] = []
let listsFolder = ''
let isInteractive = false
// Whether the person collapsed the band at its last draw. Then the frame above a dialog is not drawn either.
let isCollapsed = false

// Read each list file of the ledger folder. A file that cannot be read is skipped.
// A list file that names a plan gets the rows of the plan. A plan that cannot be read gives no list.
async function readLists($: EngineInterface, { folder, separator }: { folder: string; separator: string }) {
  const entries = await $.fs.list(folder).catch(() => [])
  const found = await Promise.all(
    entries
      .filter(entry => entry.kind === 'file' && isListFile(entry.name))
      .map(async entry => {
        const path = `${folder}${separator}${entry.name}`
        const text = await $.fs.read(path).catch(() => undefined)
        if (text === undefined) return undefined
        const plan = planOf(text)
        if (plan === undefined) return parse(path, entry.name, text)
        const planText = await $.fs.read(plan).catch(() => undefined)
        return planText === undefined ? undefined : parse(path, entry.name, text, planText)
      }),
  )
  return byFile(found.filter((one): one is List => one !== undefined))
}

// Read the lists and keep the view. The first list comes in view. When the list in view goes away,
// the next list in the sequence comes in view, else the list before it.
// The ledger folder of the session changes at /clear and /resume: then the old lists go away before the read.
async function readLedger($: EngineInterface) {
  const { scratchpadDir } = await $.session.info()
  const { folder, separator } = scratchpadDir ? ledgerOf(scratchpadDir) : { folder: '', separator: '' }
  if (folder !== listsFolder) {
    listsFolder = folder
    lists = []
    $.ui.invalidate('ui.render')
  }
  const found = await readLists($, { folder, separator })
  // A path in view that is not in this folder counts as no list in view.
  const stored = await read($, listInView)
  const path = stored.startsWith(`${folder}${separator}`) ? stored : ''
  const next = found.some(one => one.path === path) ? path : (found.find(one => one.path > path) ?? found.at(-1))?.path ?? ''
  // The view changes only when it still has the value that this read saw: the user can select a list during a wait.
  if (next !== stored) await update($, listInView, now => (now === stored ? next : now))
  // A read of a folder that is no longer the folder of the session is dropped. This check is after the last wait.
  if (folder !== listsFolder) return
  if (JSON.stringify(found) === JSON.stringify(lists)) return
  lists = found
  $.ui.invalidate('ui.render')
}

// The mark of each state, and the style of its row. The whole row of a task in progress is yellow and bold. The whole
// row of a done task is green; its text, agent, and model are struck through, and its mark is not.
const MARKS: Record<Mark, { glyph: string; color?: 'success' | 'warning'; bold: boolean; strikethrough: boolean }> = {
  done: { glyph: '✔', color: 'success', bold: false, strikethrough: true },
  doing: { glyph: '●', color: 'warning', bold: true, strikethrough: false },
  open: { glyph: '□', bold: false, strikethrough: false },
}

// The Texts of the frame above a dialog, or undefined with no list or a collapsed band.
// A Text is one line: Claude Code counts each Text as 1 row and 1 more row for each 40 cells.
async function dialogFrame($: EngineInterface, e: RenderInput<'AskUserQuestion' | 'Ask'>) {
  const path = await read($, listInView)
  if (isCollapsed || lists.length === 0) return undefined
  const { Text } = $.ui.resolve(e)
  const index = Math.max(0, lists.findIndex(one => one.path === path))
  const { names, more, body } = dialogOf(lists, index)
  const top: RenderChildren[] = [<Text key="corner" color="subtle">╭─ </Text>]
  names.forEach(({ label, isView }, place) => {
    if (place > 0) top.push(<Text key={`gap ${place}`} color="subtle"> ── </Text>)
    top.push(<Text key={`name ${place}`} bold={isView} dimColor={!isView}>{label}</Text>)
  })
  if (more !== '') top.push(<Text key="gap more" color="subtle"> ── </Text>, <Text key="more" dimColor>{more}</Text>)
  const lines = body.map((line, at) => {
    if (line.kind === 'more') return <Text key={`line ${at}`}><Text color="subtle">│ </Text>{line.text}</Text>
    const { glyph, color, bold, strikethrough } = MARKS[line.mark]
    return (
      <Text key={`line ${at}`}>
        <Text color="subtle">│ </Text>{line.indent}<Text color={color} bold={bold}>{glyph}</Text>{' '}
        <Text color={color} bold={bold} strikethrough={strikethrough}>{line.text}</Text>
        {line.note === '' ? null : <Text color={GAP}>{'  '}</Text>}
        {line.note === '' ? null : <Text color={color} bold={bold} strikethrough={strikethrough}>{line.note}</Text>}
      </Text>
    )
  })
  return [<Text key="top">{top}</Text>, ...lines, <Text key="bottom" color="subtle">╰─</Text>]
}

// The frame above the question dialog and above a permission prompt: the Texts of the frame, then the dialog.
async function withFrame<C extends 'AskUserQuestion' | 'Ask'>($: EngineInterface, e: RenderInput<C>, next: Next<'ui.render', RenderInput<C>>) {
  const frame = await dialogFrame($, e)
  if (!frame) return next(e)
  const { Box } = $.ui.resolve(e)
  return <Box flexDirection="column">{frame}{await next(e)}</Box>
}

// The elements of the band that its draw uses.
type Parts = Pick<Elements['terminal'], 'Box' | 'Button' | 'Text'>

// The names of the top line of the band: a Button for each name that shows, the name in view in bold, and `+n` for the
// hidden names. A press puts that list in view.
function topLineOf($: EngineInterface, { Button, Text }: Parts, index: number, columns: number) {
  const { shown, hidden, labels } = namesOf(lists.map(labelOf), index, columns)
  const show = (to: string) => update($, listInView, () => to)
  const top: RenderChildren[] = [<Text key="corner" color="subtle">╭─ </Text>]
  shown.forEach((at, place) => {
    const one = lists[at] as List
    if (place > 0) top.push(<Text key={`gap ${place}`} color="subtle"> ── </Text>)
    top.push(
      <Button key={one.path} plain label={labels[at]} dimColor={at !== index} onPress={() => show(one.path)}>
        <Text bold={at === index}>{labels[at]}</Text>
      </Button>,
    )
  })
  if (hidden > 0) {
    top.push(<Text key="gap more" color="subtle"> ── </Text>)
    top.push(<Button key="+more" plain label={`+${hidden}`} dimColor onPress={() => show((lists[nextHidden(lists.length, shown, index)] as List).path)} />)
  }
  return top
}

// A line of the body between the two side borders. A Box that grows starts at width 0, so it takes only the free columns.
function side({ Box, Text }: Parts, columns: number, key: string, child: RenderChildren) {
  return (
    <Box key={key} width={columns}>
      <Text color="subtle">│ </Text>
      <Box flexGrow={1} width={0}>{child}</Box>
      <Text color="subtle"> │</Text>
    </Box>
  )
}

// The widths in cells of the agent column and of the model column of a list.
type Widths = { agent: number; model: number }

// Blank cells between the values of a row: a Text of spaces with a color. Claude Code moves the cursor over blank cells
// that no Text draws, and over spaces with no style. A terminal such as herdr then draws the strikethrough of the text
// before them over those cells. A space with a color is drawn, and the strikethrough ends before it.
const GAP = 'subtle'

// The blank cells that a growing Box leaves after a value, at most `count`. The Box has 1 line: with no height, the
// spaces that do not fit wrap, and the row gets more lines.
function blankOf({ Box, Text }: Parts, count: number) {
  return (
    <Box key="blank" flexGrow={1} width={0} height={1} overflow="hidden">
      <Text color={GAP}>{' '.repeat(count)}</Text>
    </Box>
  )
}

// A row of the list in the body, in three columns: the task, the agent, and the model. Each column starts at the same
// cell in each row of the list. 1 cell is before the agent column and before the model column. A value that is too
// long ends with …. The style of the row is only on the values, not on the blank cells.
function rowOf(parts: Parts, columns: number, row: Row, at: number, widths: Widths) {
  const { Box, Text } = parts
  const { glyph, color, bold, strikethrough } = MARKS[row.mark]
  const style = { color, bold, strikethrough }
  const column = (key: string, value: string, width: number) =>
    width === 0 ? null : (
      <Box key={key} flexShrink={0} width={width + 1}>
        <Text color={GAP}> </Text>
        <Text wrap="truncate" {...style}>{value}</Text>
        {blankOf(parts, width)}
      </Box>
    )
  return side(parts, columns, `row ${at}`, [
    <Text key="mark" bold={bold}>
      {'  '.repeat(row.level)}
      <Text color={color} bold={bold}>{glyph}</Text>{' '}
    </Text>,
    <Box key="text" flexGrow={1} width={0}>
      <Text wrap="truncate" {...style}>{row.text}</Text>
      {blankOf(parts, columns)}
    </Box>,
    column('agent', row.agent, widths.agent),
    column('model', row.model, widths.model),
  ])
}

// The body of the band: the part of the rows of the list that fits in `lines` lines, with the lines `↑ n more` and `↓ n more`.
function bodyOf(parts: Parts, list: List, lines: number, columns: number) {
  const { Text } = parts
  const part = partOf(list.rows.map(row => row.mark), lines)
  const more = moreTexts(part)
  // The widths come from all rows of the list, also the rows out of view. 4 columns are the borders.
  const widths = columnsOf(list.rows, columns - 4)
  const body: RenderChildren[] = []
  if (more.up !== '') body.push(side(parts, columns, 'up', <Text wrap="truncate">{more.up}</Text>))
  list.rows.slice(part.start, part.end).forEach((row, at) => body.push(rowOf(parts, columns, row, part.start + at, widths)))
  if (more.down !== '') body.push(side(parts, columns, 'down', <Text wrap="truncate">{more.down}</Text>))
  return body
}

// The ledger step of `session.start`. The entry module calls it after `next`.
export async function startLedger($: EngineInterface, e: SessionStartInput) {
  isInteractive = e.isInteractive
  if (isInteractive) {
    $.clock.every(1000, () => readLedger($))
    await readLedger($)
  }
}

// The ledger step of `session.load`. The entry module calls it after `next`.
// /clear and /resume can bind a conversation with a different ledger folder. The read after the load finds it.
export async function loadLedger($: EngineInterface) {
  if (isInteractive) await readLedger($)
}

// The handlers of the ledger for the events that only the ledger uses.
export function registerLedger(on: On) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    isCollapsed = e.props.isCollapsed
    // The frame and its bottom border take 2 lines. The rest is the body.
    const lines = e.props.maxRows - 2
    // The draw reads the view first. After that wait, it looks at the lists: a read can change them during the wait.
    const path = await read($, listInView)
    if (e.props.hasSurvey || lists.length === 0 || lines < 1) return next(e)
    const parts = $.ui.resolve(e)
    const { Box, Text } = parts
    const columns = e.props.bodyColumns
    const index = Math.max(0, lists.findIndex(one => one.path === path))
    return (
      <Box flexDirection="column" width={columns}>
        <Box key="top" width={columns}>
          {topLineOf($, parts, index, columns)}
          <Text color="subtle"> </Text>
          <Box flexGrow={1} width={0} height={1} overflow="hidden">
            <Text color="subtle">{'─'.repeat(columns)}</Text>
          </Box>
          <Text color="subtle">╮</Text>
        </Box>
        {bodyOf(parts, lists[index] as List, lines, columns)}
        <Text color="subtle">{`╰${'─'.repeat(columns - 2)}╯`}</Text>
      </Box>
    )
  })

  // The frame above the question dialog and above a permission prompt.
  on('ui.render', { component: 'AskUserQuestion' }, withFrame)
  on('ui.render', { component: 'Ask' }, withFrame)
}

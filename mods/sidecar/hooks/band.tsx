import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Next, On, RenderChildren, RenderInput, SessionStartInput } from 'claude-code'
import { byFile, columnsOf, dialogOf, isFinished, isListFile, labelOf, MARKS, moreTexts, namesCells, namesOf, nextHidden, parse, partOf, planOf } from './list'
import type { List, Row } from './list'

// The path of the file of the list in view. Claude Code keeps it over a reload of the mod.
const listInView = atom({ plugin: 'sidecar', key: 'view' } as const, '')
// The hide of the band: while the band is hidden, the paths of the lists at the last read, else null.
// Claude Code keeps it over a reload of the mod. A variable of the module does not stay over a reload.
const hidden = atom({ plugin: 'sidecar', key: 'hidden' } as const, null)

// The band folder for which "Show completed" is on, or '' while it is off. Claude Code keeps it over a reload of the mod.
const completedIn = atom({ plugin: 'sidecar', key: 'completed' } as const, '')

// The lines of the command /band. Only the person sees them. Claude Code puts "sidecar: " before each line.
export const BAND_LINES = {
  hidden: 'the band is hidden. A new list or /band shows it again.',
  shown: 'the band is shown.',
  none: 'there is no task list.',
  argument: 'the command /band takes no argument.',
  collapsed: 'Ctrl+X Ctrl+A collapsed the band. Press Ctrl+X Ctrl+A to expand it.',
}

// The band folder, the folder `band` in the scratchpad directory of the session, and the separator of the paths
// of the session: a backslash on Windows.
function bandOf(scratchpadDir: string) {
  const separator = scratchpadDir.includes('\\') ? '\\' : '/'
  return { folder: `${scratchpadDir}${separator}band`, separator }
}

// The lists of the last read, the band folder of these lists ('' with no scratchpad), and whether a person is at the prompt (`session.start`).
let lists: List[] = []
let listsFolder = ''
let isInteractive = false
// Whether the person collapsed the band at its last draw. Then the frame above a dialog is not drawn either.
let isCollapsed = false

// Read each list file of the band folder. A file that cannot be read is skipped.
// A list file that names a plan gets the rows of the plan. A plan that cannot be read gives no list.
// A finished list is left out: the view, the names, and the hide use the lists that stay.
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
  return byFile(found.filter((one): one is List => one !== undefined && !isFinished(one)))
}

// Read the lists and keep the view. The first list comes in view. When the list in view goes away,
// the next list in the sequence comes in view, else the list before it.
// The band folder of the session changes at /clear and /resume: then the old lists go away before the read.
async function readBand($: EngineInterface) {
  const { scratchpadDir } = await $.session.info()
  const { folder, separator } = scratchpadDir ? bandOf(scratchpadDir) : { folder: '', separator: '' }
  if (folder !== listsFolder) {
    listsFolder = folder
    lists = []
    $.ui.invalidate('ui.render')
    // A different folder turns "Show completed" off. After a reload of the mod, the first read finds the same folder.
    await update($, completedIn, now => (now === folder ? now : ''))
  }
  const found = await readLists($, { folder, separator })
  // A path in view that is not in this folder counts as no list in view.
  const stored = await read($, listInView)
  const path = stored.startsWith(`${folder}${separator}`) ? stored : ''
  const next = found.some(one => one.path === path) ? path : (found.find(one => one.path > path) ?? found.at(-1))?.path ?? ''
  // The view changes only when it still has the value that this read saw: the user can select a list during a wait.
  if (next !== stored) await update($, listInView, now => (now === stored ? next : now))
  // While the band is hidden, the hide gets the paths of this read. A path that the last read did not have ends the hide.
  const hide = await read($, hidden)
  if (hide !== null) {
    const paths = found.map(one => one.path)
    const after = paths.some(path => !hide.includes(path)) ? null : paths
    const same = (one: string[] | null, two: string[] | null) => JSON.stringify(one) === JSON.stringify(two)
    // The hide changes only when it still has the value that this read saw: /band can change it during a wait.
    if (!same(after, hide)) await update($, hidden, now => (same(now, hide) ? after : now))
  }
  // A read of a folder that is no longer the folder of the session is dropped. This check is after the last wait.
  if (folder !== listsFolder) return
  if (JSON.stringify(found) === JSON.stringify(lists)) return
  lists = found
  $.ui.invalidate('ui.render')
}

// The box above a dialog, or undefined with no list, a hidden band, or a collapsed band. Claude Code draws its round
// border and gives it the width of the dialog. In the box, a Text is one line: Claude Code counts each Text as 1 row and
// 1 more row for each 40 cells.
async function dialogFrame($: EngineInterface, e: RenderInput<'AskUserQuestion' | 'Ask'>) {
  const path = await read($, listInView)
  const hide = await read($, hidden)
  if (hide !== null || isCollapsed || lists.length === 0) return undefined
  const { Box, Text } = $.ui.resolve(e)
  const index = Math.max(0, lists.findIndex(one => one.path === path))
  const { names, more, body } = dialogOf(lists, index)
  const top: RenderChildren[] = []
  names.forEach(({ label, isView }, place) => {
    if (place > 0) top.push(<Text key={`gap ${place}`} color="subtle"> ── </Text>)
    top.push(<Text key={`name ${place}`} bold={isView} dimColor={!isView}>{label}</Text>)
  })
  if (more !== '') top.push(<Text key="gap more" color="subtle"> ── </Text>, <Text key="more" dimColor>{more}</Text>)
  const lines = body.map((line, at) => {
    if (line.kind === 'more') return <Text key={`line ${at}`}>{line.text}</Text>
    const { glyph, color, bold, strikethrough } = MARKS[line.mark]
    return (
      <Text key={`line ${at}`}>
        {line.indent}<Text color={color} bold={bold}>{glyph}</Text>{' '}
        <Text color={color} bold={bold} strikethrough={strikethrough}>{line.text}</Text>
        {line.note === '' ? null : <Text color={GAP}>{'  '}</Text>}
        {line.note === '' ? null : <Text color={color} bold={bold} strikethrough={strikethrough}>{line.note}</Text>}
      </Text>
    )
  })
  return (
    <Box key="box" borderStyle="round" borderColor="subtle" paddingX={1} flexDirection="column">
      <Text key="top">{top}</Text>
      {lines}
    </Box>
  )
}

// The box above the question dialog and above a permission prompt, then the dialog.
async function withFrame<C extends 'AskUserQuestion' | 'Ask'>($: EngineInterface, e: RenderInput<C>, next: Next<'ui.render', RenderInput<C>>) {
  const frame = await dialogFrame($, e)
  if (!frame) return next(e)
  const { Box } = $.ui.resolve(e)
  return <Box flexDirection="column">{frame}{await next(e)}</Box>
}

// The elements of the band that its draw uses.
type Parts = Pick<Elements['terminal'], 'Box' | 'Button' | 'Text'>

// The columns of the top line that are not names: "╭─ " before the names, at least " ── " between the names and the
// control, and " ─╮" after the control.
const TOP_FRAME = 3 + 4 + 3

// The top line of the frame: a Button for each name that shows, the name in view in bold, and `+n` for the hidden
// names, then the line, the control "Show completed" or "Hide completed", and the corner. A press on a name puts that
// list in view. The control is its arrow alone below 34 columns, when the top line with the whole control is wider than
// the frame (the names with their counts and `+n` cannot be cut more than to the counts), and when the whole control
// leaves no character of the name in view: the name is cut to nothing or to "…" alone.
function topLineOf($: EngineInterface, { Box, Button, Text }: Parts, index: number, columns: number, expanded: boolean) {
  const arrow = expanded ? '▾' : '▸'
  const whole = arrow + (expanded ? ' Hide completed' : ' Show completed')
  const namesFor = (control: string) => namesOf(lists.map(labelOf), index, columns - TOP_FRAME - control.length)
  const names = namesFor(whole)
  const label = names.labels[index] as string
  const name = label.slice(0, label.lastIndexOf(' '))
  const fits = columns >= 34 && namesCells(names) <= columns - TOP_FRAME - whole.length && name !== '' && name !== '…'
  const toggle = fits ? whole : arrow
  const { shown, hidden, labels } = namesFor(toggle)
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
  top.push(<Text key="fill start" color="subtle"> </Text>)
  top.push(
    <Box key="fill" flexGrow={1} width={0} height={1} overflow="hidden">
      <Text color="subtle">{'─'.repeat(columns)}</Text>
    </Box>,
  )
  top.push(<Text key="fill end" color="subtle"> </Text>)
  top.push(
    <Button key="completed" plain label={toggle} dimColor onPress={() => update($, completedIn, now => (now === listsFolder ? '' : listsFolder))} />,
  )
  top.push(<Text key="corner end" color="subtle"> ─╮</Text>)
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

// The body of the band: the part of the rows that are not hidden that fits in `lines` lines, with the lines `↑ n more`
// and `↓ n more`. The two counts count only the rows that are not hidden.
function bodyOf(parts: Parts, rows: Row[], lines: number, columns: number) {
  const { Text } = parts
  const part = partOf(rows.map(row => row.mark), lines)
  const more = moreTexts(part)
  // The widths come from each row that is not hidden, also the rows out of the part. 4 columns are the borders.
  const widths = columnsOf(rows, columns - 4)
  const body: RenderChildren[] = []
  if (more.up !== '') body.push(side(parts, columns, 'up', <Text wrap="truncate">{more.up}</Text>))
  rows.slice(part.start, part.end).forEach((row, at) => body.push(rowOf(parts, columns, row, part.start + at, widths)))
  if (more.down !== '') body.push(side(parts, columns, 'down', <Text wrap="truncate">{more.down}</Text>))
  return body
}

// The band step of `session.start`. The entry module calls it after `next`.
export async function startBand($: EngineInterface, e: SessionStartInput) {
  // The command runs at once, also during a turn. Its line is for the person alone.
  await $.command.register({ name: 'band', description: 'Hide or show the task lists of Sidecar above the prompt', immediate: true })
  isInteractive = e.isInteractive
  if (isInteractive) {
    $.clock.every(1000, () => readBand($))
    await readBand($)
  }
}

// The band step of `session.load`. The entry module calls it after `next`.
// /clear and /resume can bind a conversation with a different band folder. The read after the load finds it.
export async function loadBand($: EngineInterface) {
  if (isInteractive) await readBand($)
}

// The handlers of the band for the events that only the band uses.
export function registerBand(on: On) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    isCollapsed = e.props.isCollapsed
    // The top line and the bottom line take 2 lines. The rest is the body.
    const lines = e.props.maxRows - 2
    // The draw reads the view and the hide first. After those waits, it looks at the lists: a read can change them during a wait.
    const path = await read($, listInView)
    const hide = await read($, hidden)
    const completed = await read($, completedIn)
    if (hide !== null || e.props.hasSurvey || lists.length === 0 || lines < 1) return next(e)
    const parts = $.ui.resolve(e)
    const { Box, Text } = parts
    const columns = e.props.bodyColumns
    const index = Math.max(0, lists.findIndex(one => one.path === path))
    const list = lists[index] as List
    const expanded = completed === listsFolder
    const rows = expanded ? list.rows : list.rows.filter(row => row.mark !== 'done')
    return (
      <Box flexDirection="column" width={columns}>
        <Box key="top" width={columns}>{topLineOf($, parts, index, columns, expanded)}</Box>
        {bodyOf(parts, rows, lines, columns)}
        <Text key="bottom" color="subtle">{`╰${'─'.repeat(columns - 2)}╯`}</Text>
      </Box>
    )
  })

  // The box above the question dialog and above a permission prompt.
  on('ui.render', { component: 'AskUserQuestion' }, withFrame)
  on('ui.render', { component: 'Ask' }, withFrame)

  // /band hides the band and the frame above a dialog, or shows them again. With no list, with an argument, or while
  // Ctrl+X Ctrl+A of Claude Code collapsed the band, it changes nothing. A mod cannot expand a collapsed band.
  on('command.run', { command: 'band' }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    if (e.args.trim() !== '') return say(BAND_LINES.argument)
    if (lists.length === 0) return say(BAND_LINES.none)
    if (isCollapsed) return say(BAND_LINES.collapsed)
    const paths = lists.map(one => one.path)
    const after = await update($, hidden, now => (now === null ? paths : null))
    return say(after === null ? BAND_LINES.shown : BAND_LINES.hidden)
  })
}

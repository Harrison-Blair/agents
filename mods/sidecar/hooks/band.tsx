import { atom, read, update } from 'claude-code'
import type { Elements, EngineInterface, Next, On, RenderChildren, RenderInput } from 'claude-code'
import {
  BAND_COMMAND, bandCommandOf, bandDialogOf, bandLinesOf, bandTitleOf, completedNotice, framesOf, hideAfterRead, hideLineOf, newToReadLine, NOTICE_BAND_LINES, readBand,
  stillOf, toggledHide, UNREAD_COLOR,
} from './list'
import type { BandLine, BandList, Cell } from './list'
import type { Tab } from '../types/index.d.ts'

// The hide of the band: while the band is hidden, the paths of the lists at the last read, else null.
// Claude Code keeps it over a reload of the mod. A variable of the module does not stay over a reload.
const hidden = atom({ plugin: 'sidecar', key: 'hidden' } as const, null)

// The documents for the band, from the entry module: the open tabs, the document of the line "New to read" (none while the
// pane is on the screen), whether the lines draw with no button, the work after a press that opens nothing (`leave`: the
// document on the screen is read, and the keys go back to the prompt), and the work of a press on a document, which does
// both itself.
export type BandDocuments = { tabs: Tab[]; unread?: Tab; isBare: boolean; leave: () => Promise<void>; open: (doc: { path: string; title: string }) => Promise<void> }

// The band folder, the folder `band` in the scratchpad directory of the session, and the separator of the paths
// of the session: a backslash on Windows.
function bandOf(scratchpadDir: string) {
  const separator = scratchpadDir.includes('\\') ? '\\' : '/'
  return { folder: `${scratchpadDir}${separator}band`, separator }
}

// The lists of the last read, and the band folder of these lists ('' with no scratchpad).
let lists: BandList[] = []
let listsFolder = ''
// The choice of "Show completed", for all lists. The store of the mod keeps it under one key for all sessions and projects.
// It is no atom: Claude Code gives the atoms of a resumed conversation back, and the choice belongs to the machine.
let isCompletedShown = false
const COMPLETED = 'show completed'
// Whether the person collapsed the band at its last draw. Then the frame above a dialog is not drawn either.
let isCollapsed = false
// Whether a survey held the band at its last draw, whether the band had no room for the line "New to read" then, and whether
// that line had a document then.
let hasSurvey = false
let isTooShort = false
let hasNotice = false
// Whether the band is at the line "New to read", or was there: the band moves to it only when the line comes.
let isAtNotice = false

// Read the lists. The band folder of the session changes at /clear and /resume: then the old lists go away before the
// read. It gives the plans of the done rows and of the other rows, or undefined when the folder changed during the read.
export async function refreshBand($: EngineInterface) {
  const { scratchpadDir } = await $.session.info()
  const { folder, separator } = scratchpadDir ? bandOf(scratchpadDir) : { folder: '', separator: '' }
  if (folder !== listsFolder) {
    listsFolder = folder
    lists = []
    $.ui.invalidate('ui.render')
  }
  const { lists: found, ...plans } = await readBand(
    folder,
    separator,
    one => $.fs.list(one).then(entries => entries.map(entry => ({ name: entry.name, isFile: entry.kind === 'file' }))).catch(() => []),
    path => $.fs.read(path).catch(() => undefined),
  )
  // While the band is hidden, the hide gets the paths of this read. A path that the last read did not have ends the hide.
  const hide = await read($, hidden)
  if (hide !== null) {
    const after = hideAfterRead(hide, found.map(one => one.path))
    const same = (one: string[] | null, two: string[] | null) => JSON.stringify(one) === JSON.stringify(two)
    // The hide changes only when it still has the value that this read saw: /band can change it during a wait.
    if (!same(after, hide)) await update($, hidden, now => (same(now, hide) ? after : now))
  }
  // A read of a folder that is no longer the folder of the session is dropped. This check is after the last wait.
  if (folder !== listsFolder) return undefined
  if (JSON.stringify(found) !== JSON.stringify(lists)) {
    lists = found
    $.ui.invalidate('ui.render')
  }
  return plans
}

// A press on "Show completed": the finished rows show or hide, and the store keeps the choice.
async function toggleCompleted($: EngineInterface, docs: BandDocuments) {
  isCompletedShown = !isCompletedShown
  $.ui.invalidate('ui.render')
  // A slow store does not delay `leave`: the document on the screen at the press is the one that the person read.
  const kept = $.store.set(COMPLETED, isCompletedShown).catch(error => {
    $.ui.toast(completedNotice(error instanceof Error ? error.message : String(error)), { place: 'bar', key: 'completed', timeoutMs: 10000 })
  })
  await Promise.all([docs.leave(), kept])
}

// Whether a text of the prompt is more than spaces. While it is, Claude Code keeps the prompt and the band below a dialog.
// Claude Code 2.1.337 and 2.1.338 hide them: there, no list shows with a draft until the dialog closes.
function isDraft(text: string) {
  return text.trim() !== ''
}

// Whether the prompt had a draft at the last draw of the box above a dialog. It is undefined before the first such draw and
// while a new draw is due.
let drawnDraft: boolean | undefined

// The prompt has the text `text` now. When a draft starts or ends, the box above a dialog draws again. With no dialog, a new
// draw would only draw the whole band again. After a dialog closes, one such draw can follow.
export function noteDraft($: EngineInterface, text: string) {
  if (drawnDraft === undefined || drawnDraft === isDraft(text)) return
  drawnDraft = undefined
  $.ui.invalidate('ui.render')
}

// The box above a dialog, or undefined with no list, a hidden band, a collapsed band, or a draft in the prompt: then the band
// has the lists. Claude Code draws its round border, as wide as its lines. In the box, a Text is one line: Claude Code counts
// each Text as 1 row and 1 more row for each 40 cells. The viewport of a dialog is the column of the chat, also beside a
// docked pane. 4 of its columns are the borders.
async function dialogFrame($: EngineInterface, e: RenderInput<'AskUserQuestion' | 'Ask'>) {
  const hide = await read($, hidden)
  if (hide !== null || isCollapsed || lists.length === 0) return undefined
  const { text } = await $.prompt.read()
  drawnDraft = isDraft(text)
  if (drawnDraft) return undefined
  const { Box, Text } = $.ui.resolve(e)
  const { name, body } = bandDialogOf(lists, (e.viewport?.columns ?? Infinity) - 4)
  return (
    <Box key="box" alignSelf="flex-start" borderStyle="round" borderColor="subtle" paddingX={1} flexDirection="column">
      <Text key="top" bold wrap="truncate">{name}</Text>
      {body.map(({ cells }, at) => <Text key={`line ${at}`} wrap="truncate">{textsOf({ Text }, cells)}</Text>)}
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

// The cells of a line, one Text for each. Blank cells have a color: a terminal such as herdr draws the strikethrough of the
// text before them over spaces with no style (see `GAP` in table.tsx).
function textsOf({ Text }: Pick<Parts, 'Text'>, cells: Cell[]) {
  return cells.map(({ text, style }, at) => <Text key={`cell ${at}`} {...(text.trim() === '' ? { color: 'subtle' } : style)}>{text}</Text>)
}

// The line with the name of a list: the top line of the frame, or a line between two lists (`bandTitleOf`). `controlOf` gives
// the element of the control "Show completed", which only the top line has.
function titleOf({ Box, Text }: Parts, name: string, at: number, columns: number, controlOf: (label: string) => RenderChildren) {
  return (
    <Box key={`name ${at}`} width={columns}>
      {bandTitleOf(name, columns, at === 0, isCompletedShown).map(cell => {
        if (cell.kind === 'name') return <Text key="name" bold>{cell.label}</Text>
        if (cell.kind === 'frame') return <Text key={cell.key} color="subtle">{cell.text}</Text>
        if (cell.kind === 'control') return controlOf(cell.label)
        return (
          <Box key="fill" flexGrow={1} width={0} height={1} overflow="hidden">
            <Text color="subtle">{'─'.repeat(columns)}</Text>
          </Box>
        )
      })}
    </Box>
  )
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

// The band: for each task list a line with its name and its rows, then the line "New to read", in one frame. With no task
// list, or with no room for a line in the frame, the line "New to read" has no frame. Claude Code scrolls the band.
export async function drawBand($: EngineInterface, e: RenderInput<'AbovePrompt'>, next: Next<'ui.render', RenderInput<'AbovePrompt'>>, docs: BandDocuments) {
  isCollapsed = e.props.isCollapsed
  hasSurvey = e.props.hasSurvey
  isTooShort = e.props.maxRows < 1
  hasNotice = docs.unread !== undefined
  // The draw reads the hide first. After that wait, it looks at the lists: a read can change them during a wait.
  const hide = await read($, hidden)
  // The top line and the bottom line take 2 lines.
  const isFramed = lists.length > 0 && e.props.maxRows > 2
  const isNoticeDrawn = docs.unread !== undefined && !isTooShort
  if (hide !== null || e.props.hasSurvey || (!isFramed && !isNoticeDrawn)) {
    isAtNotice = false
    return next(e)
  }
  const parts = $.ui.resolve(e)
  const { Box, Button, Text } = parts
  // VS Code and the mobile app have no Client: there each icon stands still, and the button has the whole row.
  const Client = e.surface === 'terminal' || e.surface === 'desktop' ? $.ui.resolve(e).Client : undefined
  const columns = e.props.bodyColumns
  // A line that a press works on is a Button. Its key has the thing that the press opens and not the place of the line: a read
  // can change the order before the press. A plan can have more than one line.
  const counts = new Map<string, number>()
  const keyOf = (name: string) => {
    const count = counts.get(name) ?? 0
    counts.set(name, count + 1)
    return count === 0 ? name : `${name} ${count}`
  }
  const buttonOf = (press: string, onPress: () => Promise<unknown>, children: RenderChildren) => {
    if (docs.isBare) return <Text key={press}>{children}</Text>
    return <Button key={keyOf(press)} plain onPress={onPress}>{children}</Button>
  }
  const lineOf = ({ cells, press }: BandLine) => {
    const rowOf = (children: RenderChildren) => (press ? buttonOf(`plan ${press.path}`, () => docs.open(press), children) : <Text key="row">{children}</Text>)
    if (!Client) return rowOf(textsOf(parts, cells))
    const at = cells.findIndex(cell => cell.motion !== undefined)
    const icon = cells[at]
    const moving = icon && framesOf(icon, 'claude')
    const left = cells.slice(0, Math.max(0, at)).reduce((sum, cell) => sum + cell.text.length, 0)
    // The key has the motion: a changed mark starts a new icon.
    const client = moving && (
      <Box key="icon" paddingLeft={left}>
        <Client key={keyOf(`icon ${icon.motion} ${press?.path ?? ''}`)} module="./icon.tsx" props={{ ...moving, still: stillOf(icon) }} width={1} height={1} />
      </Box>
    )
    const rest = textsOf(parts, cells.slice(at + 1))
    if (!press || docs.isBare) return [client, rowOf(rest)]
    // Each button of a row holds a Box: under the pointer, the terminal then draws a bar before the row and no reverse video. The
    // terminal keeps one column for the bar: that column is the blank cell after the border.
    // A Button refuses a Client inside it, and a post of a Client is no press of the person: it cannot open the full window. So
    // the button of the whole row is over the icon, with a gap that shows it.
    const card = <Box key="card">{moving && <Box key="gap" width={left + 1} height={1} />}<Text key="rest">{rest}</Text></Box>
    return [client, <Box key="press" position="absolute" top={0} left={e.surface === 'terminal' ? -1 : 0}>{rowOf([card])}</Box>]
  }
  const controlOf = (label: string) => buttonOf('completed', () => toggleCompleted($, docs), [<Text key="label" dimColor>{label}</Text>])
  const noticeOf = (doc: Tab, width: number) => {
    const { text, command } = newToReadLine(docs.tabs, doc, width)
    return buttonOf('new to read', () => docs.open(doc), [<Text key="text" bold color={UNREAD_COLOR.claude}>{text}</Text>, <Text key="command" dimColor>{command}</Text>])
  }
  // The band moves to the line "New to read" when the line comes. The move is after this draw. A collapsed band does not scroll,
  // so there the move waits.
  if (!isNoticeDrawn) isAtNotice = false
  else if (!isAtNotice && !isCollapsed) {
    isAtNotice = true
    $.clock.after(0, () => $.ui.scroll({ to: 'end', in: e.requestId }))
  }
  if (!isFramed) return <Box width={columns}>{noticeOf(docs.unread as Tab, columns)}</Box>
  return (
    <Box flexDirection="column" width={columns}>
      {lists.flatMap((list, at) => [
        titleOf(parts, list.name, at, columns, controlOf),
        // 4 columns are the borders.
        ...bandLinesOf(list, { width: columns - 4, isCompletedShown, tabs: docs.tabs }).map((line, row) => side(parts, columns, `line ${at} ${row}`, lineOf(line))),
      ])}
      {docs.unread && side(parts, columns, 'notice', noticeOf(docs.unread, columns - 4))}
      <Text key="bottom" color="subtle">{`╰${'─'.repeat(columns - 2)}╯`}</Text>
    </Box>
  )
}

// The band step of `session.start`. The entry module calls it after `next`.
export async function startBand($: EngineInterface) {
  // The command runs at once, also during a turn. Its line is for the person alone.
  await $.command.register({ name: 'band', description: BAND_COMMAND, immediate: true })
  // A store that cannot be read does not stop the band: the finished rows do not show.
  isCompletedShown = (await $.store.get(COMPLETED).catch(() => false)) === true
}

// The state of the band for the replies of the tools: whether /band hid the band, whether the person collapsed it, and whether
// a survey held it or it had no room for the line "New to read" at its last draw.
export async function bandState($: EngineInterface) {
  return { isHidden: (await read($, hidden)) !== null, isCollapsed, hasSurvey, isTooShort }
}

// A show by Claude while the pane is not on the screen shows the band again after /band hid it, as a new list does.
export async function showBand($: EngineInterface) {
  if ((await read($, hidden)) !== null) await update($, hidden, () => null)
}

// The handlers of the band for the events that only the band uses.
export function registerBand(on: On) {
  // The box above the question dialog and above a permission prompt.
  on('ui.render', { component: 'AskUserQuestion' }, withFrame)
  on('ui.render', { component: 'Ask' }, withFrame)

  // The prompt changed with no edit, for example by a clear, a stash, a send or the history: the box above a dialog goes or
  // comes back.
  on('prompt.change', async ($, e, next) => {
    noteDraft($, e.text)
    return next(e)
  })

  // /band hides the band and the frame above a dialog, or shows them again. With no list and no line "New to read", with an
  // argument, or while Ctrl+X Ctrl+A of Claude Code collapsed the band, it changes nothing. A mod cannot expand a
  // collapsed band.
  on('command.run', { command: 'band' }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    const answer = bandCommandOf(e.args, lists.length, hasNotice ? 1 : 0, isCollapsed, NOTICE_BAND_LINES)
    if (answer !== 'toggle') return say(answer)
    const paths = lists.map(one => one.path)
    const after = await update($, hidden, now => toggledHide(now, paths))
    return say(hideLineOf(after, NOTICE_BAND_LINES))
  })
}

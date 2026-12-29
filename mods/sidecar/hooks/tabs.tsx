import type { ClientElements, ClientModule, ClientSurface } from 'claude-code'

// A cell of the tab row: "+" or a tab (`TabCell` of hooks/list.ts).
type Cell = { path: string; at: number; width: number; isUnread: boolean; isView: boolean; pieces: { kind: 'line' | 'title' | 'close'; text: string }[] }
type Props = {
  // The lines of the tab row, the first one with "+", and the color of an unread document.
  lines: Cell[][]
  unread: string
  // The tab that the keys chose, or "" when the keys are not in the row.
  mark: string
  // The number of the last drag whose press the hook handled.
  drags: number
}
// `dragged`: the path of the tab that a drag moves, and the number of the drag.
type State = { hover?: { x: number; y: number }; dragged?: { path: string; number: number } }

const PLUS = '+'
// The background of the part under the pointer.
const HIGHLIGHT = '#3d3558'
// The theme colors: the background and the bright text of the tab in view, and the accent of the title that the keys chose.
const RAISED = 'userMessageBackground'
const BRIGHT = 'text'
const ACCENT = 'suggestion'

// The part of the tab row at a cell: "+", the title or the close mark of a tab, or nothing. The close mark has the last two
// columns of its tab.
function partAt({ lines }: Props, x: number, y: number) {
  const cell = lines[y]?.find(one => x >= one.at && x < one.at + one.width)
  if (!cell) return undefined
  if (cell.path === PLUS) return { part: 'pick', path: PLUS }
  return { part: cell.pieces.some(one => one.kind === 'close') && x >= cell.at + cell.width - 2 ? 'close' : 'show', path: cell.path }
}

// A write of the state keeps the other fields as they are now.
function write(surface: ClientSurface<State>, fields: State) {
  return surface.setState({ ...(surface.state ?? {}), ...fields })
}

// A press with the left button posts the press of the part.
function down(surface: ClientSurface<State>, props: Props, e: { x: number; y: number }) {
  const at = partAt(props, e.x, e.y)
  if (!at) return
  // Only a title or the line before it starts a drag. After a press on "+" or on a close mark no move posts, so no move
  // post can replace the press.
  if (at.part !== 'show') return surface.post({ press: at.part, path: at.path })
  const number = props.drags + 1
  write(surface, { dragged: { path: at.path, number } })
  surface.post({ press: at.part, path: at.path, drag: number })
}

// The pointer events of the row.
function listen(surface: ClientSurface<State>, props: Props) {
  surface.onPointer(e => {
    const { dragged } = surface.state ?? {}
    if (e.type === 'leave') return write(surface, { hover: undefined })
    // After the release, the part under the pointer has the highlight.
    if (e.type === 'up') return write(surface, { dragged: undefined, hover: { x: e.x, y: e.y } })
    // A move with no button: the release did not reach the pane, and the drag is over.
    if (e.type === 'move' && e.button !== 'left' && dragged) write(surface, { dragged: undefined })
    else if (e.type === 'move' && dragged) surface.post({ move: dragged.path, line: e.y, column: e.x, drag: dragged.number })
    if (e.type === 'move' || e.type === 'enter') return write(surface, { hover: { x: e.x, y: e.y } })
    if (e.type !== 'down' || e.button !== 'left') return
    down(surface, props, e)
  })
}

// The title in view ("+" with the selector) is bright, bold, and underlined. An unread title is bold in its color, and each
// other title is dim. The title that the keys chose has the accent color in the place of each other color.
function titleStyle({ path, isUnread, isView }: Cell, { mark, unread }: Props) {
  const color = path === mark ? ACCENT : isUnread ? unread : isView ? BRIGHT : undefined
  if (isView) return { color, bold: true, underline: true }
  if (isUnread) return { color, bold: true }
  return color === undefined ? { dimColor: true } : { color }
}

// A cell of a line. The line before a tab and the close mark are dim. The tab in view has a raised background, and `hover` is
// the part under the pointer.
function cellOf({ Box, Text }: ClientElements, props: Props, cell: Cell, hover: string | undefined) {
  const raised = cell.isView ? RAISED : undefined
  return (
    <Box key={cell.path} flexShrink={0}>
      {cell.pieces.map(({ kind, text }) => {
        if (kind === 'line') return <Text key={kind} dimColor>{text}</Text>
        if (kind === 'close') return <Text key={kind} dimColor backgroundColor={hover === 'close' ? HIGHLIGHT : raised}>{text}</Text>
        // The blank cells beside the title have no underline.
        const title = text.trim()
        const [before, after] = text.split(title) as [string, string]
        const background = hover === 'pick' || hover === 'show' ? HIGHLIGHT : raised
        return (
          <Text key={kind} backgroundColor={background}>
            {before}<Text {...titleStyle(cell, props)} backgroundColor={background}>{title}</Text>{after}
          </Text>
        )
      })}
    </Box>
  )
}

// The tab row: "+", then each open tab, on as many lines as the tabs need. The hook gives the cells, so the module counts no
// text width.
// A press on a title or on the line before it shows the tab, a press on "✕" closes it, a press on "+" opens the selector.
// A drag of a title moves the tab. Each move posts the dragged path and the place of the pointer in the row. The hook has
// the true list and decides: Claude Code delivers one post for each frame, and a later post replaces an earlier one. Each
// pointer event reads the state of now, because two events can reach the module before the next draw. The press and the
// moves of a drag carry its number, so the hook does the press work once for each drag, also when a move replaced the press
// post. The numbers go on from the number of the hook, also in a new instance of the module.
const Tabs: ClientModule<Props, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  // After /reload-plugins, the first draw has the props of the version before, which had no `lines`. The next draw has them.
  if (!props.lines) return <Box />
  listen(surface, props)
  const { hover } = surface.state ?? {}
  const at = hover && partAt(props, hover.x, hover.y)
  return (
    <Box flexDirection="column">
      {props.lines.map((line, index) => (
        <Box key={`line ${index}`} height={1}>
          {index > 0 && <Text>{' '.repeat(line[0]?.at ?? 0)}</Text>}
          {line.map(cell => cellOf(surface.elements, props, cell, at?.path === cell.path ? at.part : undefined))}
        </Box>
      ))}
    </Box>
  )
}

export default Tabs

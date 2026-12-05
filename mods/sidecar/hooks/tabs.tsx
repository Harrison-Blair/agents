import type { ClientModule } from 'claude-code'

type Tab = { path: string; title: string }
type Props = {
  // The tabs in the row, from the tab `first` of the `count` tabs.
  tabs: Tab[]
  first: number
  count: number
  // The columns of the title of each tab, and of the region.
  room: number
  columns: number
  // The path in view, or "+" for the selector. The tab that the keys chose, or "" when the keys are not in the row.
  view: string
  mark: string
  // The number of the last drag whose press the hook handled.
  drags: number
}
// `held`: the thumb of the bar is held. `dragged`: the path of the tab that a drag moves, and the number of the drag.
type State = { hover?: { x: number; y: number }; held?: 'bar'; dragged?: { path: string; number: number } }

const PLUS = '+'
// The background of the part under the pointer.
const HIGHLIGHT = '#3d3558'
// The theme colors: the bright text of the title in view, and the accent of the title that the keys chose.
const BRIGHT = 'text'
const ACCENT = 'suggestion'
// One column before the "+" tab, the "+" tab, and one column after it. The document tabs start there.
const START = 7

// The tab row: the bar row, then the three lines of the tabs.
// The "+" tab is always first. Each document tab is the title room and six columns: "│ ", the title, " ✕ │".
// One column follows each tab. The module counts no text width: Claude Code cuts each title in its box.
// A press on a title or a border shows the tab, a press on "✕" closes it, a press on "+" opens the selector.
// The bar above the tabs shows only when the tabs do not fit. It moves the row by whole tabs.
// A drag of a title moves the tab. Each move posts the dragged path and the place of the pointer in the whole list,
// read from the column only and kept between the first and the last tab of the row. The hook has the true list and
// decides: Claude Code delivers one post for each frame, and a later post replaces an earlier one. Each pointer event
// reads the state of now, because two events can reach the module before the next draw. The press and the moves of a
// drag carry its number, so the hook does the press work once for each drag, also when a move replaced the press post.
// The numbers go on from the number of the hook, also in a new instance of the module.
const Tabs: ClientModule<Props, State> = ({ tabs, first, count, room, columns, view, mark, drags }, surface) => {
  const { Box, Text } = surface.elements
  const span = room + 7
  const hasBar = count > tabs.length
  const track = columns - START - 2
  const last = count - tabs.length
  const thumb = Math.max(1, Math.round((track * tabs.length) / count))
  const thumbAt = last > 0 ? Math.round(((track - thumb) * first) / last) : 0
  // The part of the tab row at a cell: "+", the title or the close mark of a tab, or nothing.
  const partAt = (x: number, y: number) => {
    if (y < 1 || y > 3) return undefined
    if (x >= 1 && x < START - 1) return { part: 'pick', path: PLUS }
    const index = Math.floor((x - START) / span)
    const tab = x >= START ? tabs[index] : undefined
    const at = (x - START) % span
    if (!tab || at >= room + 6) return undefined
    return { part: at === room + 3 ? 'close' : 'show', path: tab.path }
  }
  const slide = (x: number) => surface.post({ first: Math.round((last * (x - START - 1)) / (track - 1)) })
  // A write of the state keeps the other fields as they are now.
  const write = (fields: State) => surface.setState({ ...(surface.state ?? {}), ...fields })
  surface.onPointer(e => {
    const state = surface.state ?? {}
    if (e.type === 'leave') return write({ hover: undefined })
    // After the release, the part under the pointer has the highlight.
    if (e.type === 'up') return write({ held: undefined, dragged: undefined, hover: { x: e.x, y: e.y } })
    // A move with no button: the release did not reach the pane, and the hold is over.
    if (e.type === 'move' && e.button !== 'left' && (state.held || state.dragged)) write({ held: undefined, dragged: undefined })
    else if (e.type === 'move' && state.held === 'bar') return slide(e.x)
    else if (e.type === 'move' && state.dragged !== undefined) {
      const to = Math.max(0, Math.min(tabs.length - 1, Math.floor((e.x - START) / span)))
      surface.post({ move: state.dragged.path, to: first + to, drag: state.dragged.number })
    }
    if (e.type === 'move' || e.type === 'enter') return write({ hover: { x: e.x, y: e.y } })
    if (e.type !== 'down' || e.button !== 'left') return
    if (e.y === 0 && hasBar) {
      // The mod keeps the first tab between the first and the last position.
      if (e.x === START) return surface.post({ first: first - 1 })
      if (e.x === columns - 1) return surface.post({ first: first + 1 })
      if (e.x < START) return
      write({ held: 'bar' })
      return slide(e.x)
    }
    const at = partAt(e.x, e.y)
    if (!at) return
    // Only a title or a border starts a drag. After a press on "+" or on a close mark no move posts, so no move
    // post can replace the press.
    if (at.part !== 'show') return surface.post({ press: at.part, path: at.path })
    const number = drags + 1
    write({ dragged: { path: at.path, number } })
    surface.post({ press: at.part, path: at.path, drag: number })
  })
  const state = surface.state ?? {}
  const hover = state.hover && partAt(state.hover.x, state.hover.y)
  const isHover = (part: string, path: string) => hover?.part === part && hover.path === path
  const isPicking = view === PLUS
  // Each border and each close mark is dim. The title in view ("+" with the selector) is bright, bold, and underlined,
  // and each other title is dim. The title that the keys chose has the accent color in the place of either.
  const title = (path: string) => {
    const color = path === mark ? ACCENT : path === view ? BRIGHT : undefined
    if (path === view) return { color, bold: true, underline: true }
    return color === undefined ? { dimColor: true } : { color }
  }
  const rest = Math.max(0, columns - START - tabs.length * span)
  return (
    <Box flexDirection="column">
      {hasBar ? (
        <Box>
          <Text>{' '.repeat(START)}</Text>
          <Text>◀</Text>
          <Text dimColor>{'─'.repeat(thumbAt)}</Text>
          <Text>{'━'.repeat(thumb)}</Text>
          <Text dimColor>{'─'.repeat(track - thumbAt - thumb)}</Text>
          <Text>▶</Text>
        </Box>
      ) : (
        <Box height={1} />
      )}
      <Box>
        <Text> </Text>
        <Text dimColor>╭───╮ </Text>
        {tabs.map(tab => (
          <Text key={tab.path} dimColor>{`╭${'─'.repeat(room + 4)}╮ `}</Text>
        ))}
      </Box>
      <Box>
        <Text> </Text>
        <Text dimColor>│</Text>
        <Text backgroundColor={isHover('pick', PLUS) ? HIGHLIGHT : undefined}>
          {' '}
          <Text {...title(PLUS)} backgroundColor={isHover('pick', PLUS) ? HIGHLIGHT : undefined}>
            +
          </Text>
          {' '}
        </Text>
        <Text dimColor>│ </Text>
        {tabs.map(tab => (
          <Box key={tab.path}>
            <Text dimColor>│ </Text>
            <Box width={room} flexShrink={0} justifyContent="center">
              <Text wrap="truncate-end" {...title(tab.path)} backgroundColor={isHover('show', tab.path) ? HIGHLIGHT : undefined}>
                {tab.title}
              </Text>
            </Box>
            <Text> </Text>
            <Text dimColor backgroundColor={isHover('close', tab.path) ? HIGHLIGHT : undefined}>✕</Text>
            <Text dimColor> │ </Text>
          </Box>
        ))}
      </Box>
      <Text dimColor>
        {[
          '─',
          isPicking ? '╯   ╰' : '┴───┴',
          '─',
          ...tabs.map(tab => `${tab.path === view ? `╯${' '.repeat(room + 4)}╰` : `┴${'─'.repeat(room + 4)}┴`}─`),
          '─'.repeat(rest),
        ].join('')}
      </Text>
    </Box>
  )
}

export default Tabs

import type { ClientElements, ClientModule, ClientSurface } from 'claude-code'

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

// The sizes of the row: the columns of a tab, whether the bar shows, its track, the last first tab, and the thumb.
function sizesOf({ tabs, first, count, room, columns }: Props) {
  const span = room + 7
  const hasBar = count > tabs.length
  const track = columns - START - 2
  const last = count - tabs.length
  const thumb = Math.max(1, Math.round((track * tabs.length) / count))
  const thumbAt = last > 0 ? Math.round(((track - thumb) * first) / last) : 0
  return { span, hasBar, track, last, thumb, thumbAt }
}
type Sizes = ReturnType<typeof sizesOf>

// The part of the tab row at a cell: "+", the title or the close mark of a tab, or nothing.
// The three lines of the tabs start below the bar, when it shows.
function partAt({ tabs, room }: Props, { span, hasBar }: Sizes, x: number, y: number) {
  const top = hasBar ? 1 : 0
  if (y < top || y > top + 2) return undefined
  if (x >= 1 && x < START - 1) return { part: 'pick', path: PLUS }
  const index = Math.floor((x - START) / span)
  const tab = x >= START ? tabs[index] : undefined
  const at = (x - START) % span
  if (!tab || at >= room + 6) return undefined
  return { part: at === room + 3 ? 'close' : 'show', path: tab.path }
}

// A write of the state keeps the other fields as they are now.
function write(surface: ClientSurface<State>, fields: State) {
  return surface.setState({ ...(surface.state ?? {}), ...fields })
}

// The bar asks for the first tab that its column `x` shows.
function slide(surface: ClientSurface<State>, { last, track }: Sizes, x: number) {
  return surface.post({ first: Math.round((last * (x - START - 1)) / (track - 1)) })
}

// A press with the left button: on the bar it moves the row, on a part of a tab it posts the press.
function down(surface: ClientSurface<State>, props: Props, sizes: Sizes, e: { x: number; y: number }) {
  const { first, columns, drags } = props
  if (e.y === 0 && sizes.hasBar) {
    // The mod keeps the first tab between the first and the last position.
    if (e.x === START) return surface.post({ first: first - 1 })
    if (e.x === columns - 1) return surface.post({ first: first + 1 })
    if (e.x < START) return
    write(surface, { held: 'bar' })
    return slide(surface, sizes, e.x)
  }
  const at = partAt(props, sizes, e.x, e.y)
  if (!at) return
  // Only a title or a border starts a drag. After a press on "+" or on a close mark no move posts, so no move
  // post can replace the press.
  if (at.part !== 'show') return surface.post({ press: at.part, path: at.path })
  const number = drags + 1
  write(surface, { dragged: { path: at.path, number } })
  surface.post({ press: at.part, path: at.path, drag: number })
}

// The pointer events of the row.
function listen(surface: ClientSurface<State>, props: Props, sizes: Sizes) {
  surface.onPointer(e => {
    const state = surface.state ?? {}
    if (e.type === 'leave') return write(surface, { hover: undefined })
    // After the release, the part under the pointer has the highlight.
    if (e.type === 'up') return write(surface, { held: undefined, dragged: undefined, hover: { x: e.x, y: e.y } })
    // A move with no button: the release did not reach the pane, and the hold is over.
    if (e.type === 'move' && e.button !== 'left' && (state.held || state.dragged)) write(surface, { held: undefined, dragged: undefined })
    else if (e.type === 'move' && state.held === 'bar') return slide(surface, sizes, e.x)
    else if (e.type === 'move' && state.dragged !== undefined) {
      const to = Math.max(0, Math.min(props.tabs.length - 1, Math.floor((e.x - START) / sizes.span)))
      surface.post({ move: state.dragged.path, to: props.first + to, drag: state.dragged.number })
    }
    if (e.type === 'move' || e.type === 'enter') return write(surface, { hover: { x: e.x, y: e.y } })
    if (e.type !== 'down' || e.button !== 'left') return
    down(surface, props, sizes, e)
  })
}

// Each border and each close mark is dim. The title in view ("+" with the selector) is bright, bold, and underlined,
// and each other title is dim. The title that the keys chose has the accent color in the place of either.
function titleStyle(path: string, { view, mark }: Props) {
  const color = path === mark ? ACCENT : path === view ? BRIGHT : undefined
  if (path === view) return { color, bold: true, underline: true }
  return color === undefined ? { dimColor: true } : { color }
}

// The bar above the tabs when they do not fit.
function barRow({ Box, Text }: ClientElements, { track, thumb, thumbAt }: Sizes) {
  return (
    <Box>
      <Text>{' '.repeat(START)}</Text>
      <Text>◀</Text>
      <Text dimColor>{'─'.repeat(thumbAt)}</Text>
      <Text>{'━'.repeat(thumb)}</Text>
      <Text dimColor>{'─'.repeat(track - thumbAt - thumb)}</Text>
      <Text>▶</Text>
    </Box>
  )
}

// The top line of the tabs.
function topLine({ Box, Text }: ClientElements, { tabs, room }: Props) {
  return (
    <Box>
      <Text> </Text>
      <Text dimColor>╭───╮ </Text>
      {tabs.map(tab => (
        <Text key={tab.path} dimColor>{`╭${'─'.repeat(room + 4)}╮ `}</Text>
      ))}
    </Box>
  )
}

// The line of the titles: "+", then the title and the close mark of each tab. `isHover` names the part under the pointer.
function titleLine({ Box, Text }: ClientElements, props: Props, isHover: (part: string, path: string) => boolean) {
  const { tabs, room } = props
  return (
    <Box>
      <Text> </Text>
      <Text dimColor>│</Text>
      <Text backgroundColor={isHover('pick', PLUS) ? HIGHLIGHT : undefined}>
        {' '}
        <Text {...titleStyle(PLUS, props)} backgroundColor={isHover('pick', PLUS) ? HIGHLIGHT : undefined}>
          +
        </Text>
        {' '}
      </Text>
      <Text dimColor>│ </Text>
      {tabs.map(tab => (
        <Box key={tab.path}>
          <Text dimColor>│ </Text>
          <Box width={room} flexShrink={0} justifyContent="center">
            <Text wrap="truncate-end" {...titleStyle(tab.path, props)} backgroundColor={isHover('show', tab.path) ? HIGHLIGHT : undefined}>
              {tab.title}
            </Text>
          </Box>
          <Text> </Text>
          <Text dimColor backgroundColor={isHover('close', tab.path) ? HIGHLIGHT : undefined}>✕</Text>
          <Text dimColor> │ </Text>
        </Box>
      ))}
    </Box>
  )
}

// The bottom line: open below the tab in view ("+" with the selector), closed below each other tab.
function bottomLine({ Text }: ClientElements, { tabs, room, columns, view }: Props, { span }: Sizes) {
  const isPicking = view === PLUS
  const rest = Math.max(0, columns - START - tabs.length * span)
  return (
    <Text dimColor>
      {[
        '─',
        isPicking ? '╯   ╰' : '┴───┴',
        '─',
        ...tabs.map(tab => `${tab.path === view ? `╯${' '.repeat(room + 4)}╰` : `┴${'─'.repeat(room + 4)}┴`}─`),
        '─'.repeat(rest),
      ].join('')}
    </Text>
  )
}

// The tab row: the bar when the tabs do not fit, then the three lines of the tabs.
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
const Tabs: ClientModule<Props, State> = (props, surface) => {
  const { Box } = surface.elements
  const sizes = sizesOf(props)
  listen(surface, props, sizes)
  const state = surface.state ?? {}
  const hover = state.hover && partAt(props, sizes, state.hover.x, state.hover.y)
  const isHover = (part: string, path: string) => hover?.part === part && hover.path === path
  return (
    <Box flexDirection="column">
      {sizes.hasBar && barRow(surface.elements, sizes)}
      {topLine(surface.elements, props)}
      {titleLine(surface.elements, props, isHover)}
      {bottomLine(surface.elements, props, sizes)}
    </Box>
  )
}

export default Tabs

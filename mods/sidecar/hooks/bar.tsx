import type { ClientModule } from 'claude-code'

type Props = { top: number; viewRows: number; contentRows: number; barRows: number }

// The scroll bar: an arrow at each end, and a thumb on the track between them.
// The thumb shows which part of the document is in view.
// A press on an arrow asks for one page. A press or a drag on the track asks for that position.
// The module posts the row of the document that goes to the first row in view.
const Bar: ClientModule<Props> = ({ top, viewRows, contentRows, barRows }, surface) => {
  const { Box, Text } = surface.elements
  const last = contentRows - viewRows
  const track = Math.max(1, barRows - 2)
  const thumb = Math.max(1, Math.min(track, Math.round((track * viewRows) / contentRows)))
  const thumbTop = Math.round(((track - thumb) * top) / last)
  // One page keeps two rows of the page before it.
  const page = Math.max(1, viewRows - 2)
  const show = (row: number) => surface.post({ top: Math.max(0, Math.min(last, row)) })
  surface.onPointer(e => {
    const isDrag = e.type === 'move' && e.button === 'left'
    if (e.type !== 'down' && !isDrag) return
    if (e.type === 'down' && e.y <= 0) return show(top - page)
    if (e.type === 'down' && e.y >= barRows - 1) return show(top + page)
    const at = Math.max(0, Math.min(track - 1, e.y - 1))
    show(track === 1 ? 0 : Math.round((last * at) / (track - 1)))
  })
  const cells = ['▲']
  for (let row = 0; row < track; row++) cells.push(row >= thumbTop && row < thumbTop + thumb ? '█' : '│')
  cells.push('▼')
  return (
    <Box flexDirection="column">
      {cells.map((cell, row) => (
        <Text key={String(row)} dimColor={cell === '│'}>{cell}</Text>
      ))}
    </Box>
  )
}

export default Bar

import type { ClientModule } from 'claude-code'

type Props = { offset: number; bodyRows: number; contentRows: number }

// The scroll bar: an arrow at each end, and a thumb on the track between them.
// The thumb shows which part of the document is in view.
// A press on an arrow asks for one page. A press or a drag on the track asks for that position.
const Bar: ClientModule<Props> = ({ offset, bodyRows, contentRows }, surface) => {
  const { Box, Text } = surface.elements
  const last = contentRows - bodyRows
  const track = Math.max(1, bodyRows - 2)
  const thumb = Math.max(1, Math.min(track, Math.round((track * bodyRows) / contentRows)))
  const top = Math.round(((track - thumb) * offset) / last)
  surface.onPointer(e => {
    const isDrag = e.type === 'move' && e.button === 'left'
    if (e.type !== 'down' && !isDrag) return
    if (e.type === 'down' && e.y <= 0) return surface.post({ page: -1 })
    if (e.type === 'down' && e.y >= bodyRows - 1) return surface.post({ page: 1 })
    surface.post({ at: Math.max(0, Math.min(track - 1, e.y - 1)) })
  })
  const cells = ['▲']
  for (let row = 0; row < track; row++) cells.push(row >= top && row < top + thumb ? '█' : '│')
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

import type { ClientModule } from 'claude-code'

// Lies over one row of the selector, so that a press anywhere on the row opens its document.
// It draws nothing. The key of the Client names the document.
// It posts the rows of its row when they change, so that the keys can bring the row into view.
const Pick: ClientModule<null, number> = (_, surface) => {
  const { Box } = surface.elements
  if (surface.state !== surface.rows) {
    surface.setState(surface.rows)
    surface.post({ rows: surface.rows })
  }
  surface.onPointer(e => {
    if (e.type === 'down' && e.button === 'left') surface.post({})
  })
  return <Box />
}

export default Pick

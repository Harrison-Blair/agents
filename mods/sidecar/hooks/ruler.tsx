import type { ClientModule } from 'claude-code'

// Measures the document. The region is as tall as all rows of the pane, also the rows out of view.
// The module posts that height when it changes. It draws nothing.
const Ruler: ClientModule<null, number> = (_, surface) => {
  const { Box } = surface.elements
  if (surface.state !== surface.rows) {
    surface.setState(surface.rows)
    surface.post({ rows: surface.rows })
  }
  return <Box />
}

export default Ruler

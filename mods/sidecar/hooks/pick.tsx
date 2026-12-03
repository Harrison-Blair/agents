import type { ClientModule } from 'claude-code'

// Lies over one row of the selector, so that a press anywhere on the row opens its document.
// It draws nothing. The key of the Client names the document.
const Pick: ClientModule<null> = (_, surface) => {
  const { Box } = surface.elements
  surface.onPointer(e => {
    if (e.type === 'down' && e.button === 'left') surface.post({})
  })
  return <Box />
}

export default Pick

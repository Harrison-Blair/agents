import type { ClientModule } from 'claude-code'

// A stop of the focus ring of the pane in the full window, where Claude Code sends the keys of the pane
// to no hook. It is hidden, and posts each key that it hears. The key of the Client names the stop.
const Keys: ClientModule<null> = (_, surface) => {
  const { Box } = surface.elements
  surface.onKey(e => surface.post({ key: e.key }))
  return <Box />
}

export default Keys

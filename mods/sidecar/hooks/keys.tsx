import type { ClientModule } from 'claude-code'

// A stop of the focus ring of the pane in the full window, where Claude Code sends the keys of the pane
// to no hook. It is hidden, and posts the keys that it hears. The key of the Client names the stop.
// Claude Code delivers one post for each frame, and a later post replaces an earlier one. So each post has all
// the keys that the hook has not handled (`handled`, a count), numbered, and the hook skips a number that it had.
type Heard = { n: number; key: string }[]
const Keys: ClientModule<{ handled: number }, Heard> = ({ handled }, surface) => {
  const { Box } = surface.elements
  surface.onKey(e => {
    // The state of now: two keys can reach the module before the next draw.
    const heard = (surface.state ?? []).filter(one => one.n > handled)
    const next = [...heard, { n: (heard.at(-1)?.n ?? handled) + 1, key: e.key }]
    surface.setState(next)
    surface.post({ keys: next })
  })
  return <Box />
}

export default Keys

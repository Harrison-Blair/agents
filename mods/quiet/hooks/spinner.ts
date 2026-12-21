import type { ClientModule } from 'claude-code'

// The animated icon before the running line of quiet mode: a surface module of a Client in the row.
// The frames come in the props (SPINNER.claude of rules.ts); this module imports only types.
type Props = { frames: string[]; ms: number; still: string }

// The state is the number of the frame in view. The first call sets it at once, so a second call before the
// first tick (a resize, a change of focus) starts no other timer. The timer stops when the row drops the Client.
const Spinner: ClientModule<Props, number> = (props, surface) => {
  if (surface.state === undefined) {
    surface.setState(0)
    surface.every(props.ms, () => surface.setState(((surface.state ?? 0) + 1) % props.frames.length))
  }
  const glyph = surface.isMotionReduced ? props.still : props.frames[surface.state ?? 0]
  return surface.elements.Text({ color: 'claude', children: `${glyph} ` })
}

export default Spinner

import type { ClientModule } from 'claude-code'

// A cell of the line (`Cell` of hooks/list.ts).
type Cell = { text: string; style: { color?: string; backgroundColor?: string; bold?: boolean; dimColor?: boolean } }
// `frames` and `ms` come from `framesOf` of hooks/list.ts, and `still` from `stillOf`.
type Props = { frames: Cell[]; ms: number; still: Cell }

// The cancel of the timer, while one runs.
type State = { stop?: () => void }

// The moving icon of a row of the band. The button of the row is over it and takes each press. The time alone gives the frame, as
// in `frameAt` of hooks/list.ts.
const Icon: ClientModule<Props, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  // After /reload-plugins, the first props can be of a different version of this module.
  if (!Array.isArray(props?.frames)) return <Box />
  const { frames, ms, still } = props
  // The timer ends at the next frame of the clock, and not one frame after the first draw: so all icons change together.
  const wait = () => {
    surface.state?.stop?.()
    surface.setState({ stop: surface.every(ms - (Date.now() % ms), wait) })
  }
  const stop = surface.state?.stop
  if (surface.isMotionReduced) {
    if (stop) {
      stop()
      surface.setState({})
    }
    return <Text {...still.style}>{still.text}</Text>
  }
  if (!stop) wait()
  const { text, style } = frames[Math.floor(Date.now() / ms) % frames.length] as Cell
  return <Text {...style}>{text}</Text>
}

export default Icon

import type { ClientModule } from 'claude-code'

// A cell of the line (`Cell` of hooks/list.ts).
type Cell = { text: string; style: { color?: string; backgroundColor?: string; bold?: boolean; dimColor?: boolean } }
// `frames` and `ms` come from `framesOf` of hooks/list.ts, and `still` from `stillOf`.
type Props = { frames: Cell[]; ms: number; still: Cell }

// The time between two looks at the clock. It divides the time of each frame, so an icon that came later stays in step.
const LOOK_MS = 40

// The moving icon of a row of the band. The button of the row is over it and takes each press. The state is the number of the
// frame in view: the time alone gives it, as in `frameAt` of hooks/list.ts. The first call sets it at once, so that a second
// call starts no other timer.
const Icon: ClientModule<Props, number> = (props, surface) => {
  const { Box, Text } = surface.elements
  // After /reload-plugins, the first props can be of a different version of this module.
  if (!Array.isArray(props?.frames)) return <Box />
  const { frames, ms, still } = props
  const frameNow = () => Math.floor(Date.now() / ms) % frames.length
  if (surface.state === undefined) {
    surface.setState(frameNow())
    surface.every(LOOK_MS, () => {
      const next = frameNow()
      if (next !== surface.state && !surface.isMotionReduced) surface.setState(next)
    })
  }
  const { text, style } = surface.isMotionReduced ? still : frames[surface.state ?? frameNow()] as Cell
  return <Text {...style}>{text}</Text>
}

export default Icon

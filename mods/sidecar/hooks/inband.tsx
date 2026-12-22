import type { Elements, EngineInterface, RenderInput } from 'claude-code'
import { hashOf } from './helpers'
import { LABELS } from './replies'
import { band, changeTarget, readDocs, readShown, readTexts, screen, target } from './state'
import { close, isInBand, putInView, select } from './actions'
import { piecesOf } from './pane'

// The documents in the band above the prompt: the tabs and the drawing of the document in view that the band part draws,
// the presses on the tabs, and the moves of the band to its top and to the target of a place. Claude Code scrolls the band.

// The most tries of a move to a part that Claude Code did not draw yet, and the time between two tries.
const MOST_TRIES = 40
const TRY_MS = 50

// The key of the part of the band that starts at the line `line` of the document `path`. The key names the document, so a
// move does not go to a part of a different document that the band drew before.
function partKey(path: string, line: number | string) {
  return `part ${path} ${line}`
}

// Move the band as `band.wanted` asks. Claude Code refuses a move to a key that it did not draw yet: the mod tries again.
// A move marks as reached only the sign that it sent: a new request during the move asks its own move.
export async function moveBand($: EngineInterface) {
  const { wanted, sign } = band
  if (wanted === '' || band.id === '') return
  const moved = wanted === 'start'
    ? await $.ui.scroll({ to: 'start', in: band.id })
    : await $.ui.scroll({ to: { key: wanted }, in: band.id, block: 'start' })
  const isSame = band.wanted === wanted && band.sign === sign
  if (moved.deny === undefined) {
    band.reached = sign
    if (isSame) band.wanted = ''
    return
  }
  if (!isSame) return
  if (band.tries >= MOST_TRIES) {
    band.wanted = ''
    return
  }
  band.tries += 1
  $.clock.after(TRY_MS, () => moveBand($))
}

// Ask for a move of the band after this draw. A move that waits already for the same draw is not asked again.
function want($: EngineInterface, wanted: string, sign: string) {
  if (band.wanted === wanted && band.sign === sign) return
  Object.assign(band, { wanted, sign, tries: 0 })
  $.clock.after(0, () => moveBand($))
}

// The person scrolled the band: the kept target ends, as in the pane, and a new call for the same target moves the band.
export function endBandTarget() {
  changeTarget({ kind: 'end' })
  band.wanted = ''
  band.reached = ''
}

// The parts of the document in view, each under its key.
function drawingOf(Box: Elements['terminal']['Box'], path: string, pieces: { gap: number; line?: number }[], bodies: unknown[]) {
  return (
    <Box flexDirection="column">
      {pieces.map((one, at) => (
        <Box key={partKey(path, one.line ?? `p${at}`)} flexDirection="column" marginTop={one.gap}>
          {bodies[at]}
        </Box>
      ))}
    </Box>
  )
}

// The document in view, `columns` wide. Each part of the document has a key, so that the band can move to a heading.
// The band moves to the heading of the kept target of the tab, else to its top after a change of the tab, a new show
// or a close. A change of the text ends the kept target where the mod keeps the text (keepText), not in a draw.
async function drawDocument($: EngineInterface, e: RenderInput<'AbovePrompt'>, columns: number, draw: number) {
  const els = $.ui.resolve(e) as Elements['terminal']
  const { Box, Text } = els
  const path = await readShown($)
  const doc = (await readDocs($)).find(one => one.path === path)
  const text = (await readTexts($))[path]
  if (!doc || text === undefined) return <Text dimColor>{LABELS.noDocument}</Text>
  const pieces = piecesOf($, els, doc.title, text, columns)
  const bodies = await Promise.all(pieces.map((one, at) => one.draw(`${at}-`)))
  // A collapsed band shows no part of the drawing: the moves wait until the band shows it. A draw that ends after a newer
  // draw started is old: it asks for no move.
  if (e.props.isCollapsed || draw !== band.draws) return drawingOf(Box, path, pieces, bodies)
  // A draw whose text is not the text of the kept target started before the call with the place: the next draw moves.
  if (target.path === path) {
    if (target.text !== text) return drawingOf(Box, path, pieces, bodies)
    // A target above the first heading is the top of the band, with the top line. A heading is the first row of the band.
    const piece = pieces.find(one => one.line === target.line)
    const wanted = piece?.heading === undefined ? 'start' : partKey(path, target.line)
    if (band.top === path) band.top = ''
    // The sign of the move: a new call, a new width, a new height of the band, or a drawing that changed its rows, as a
    // Mermaid diagram that comes after its source, moves the band again.
    const sign = `${wanted}\n${columns}\n${e.props.maxRows}\n${target.call}\n${hashOf(JSON.stringify(bodies))}`
    if (sign !== band.reached) want($, wanted, sign)
  }
  else if (band.top === path) {
    band.top = ''
    want($, 'start', '')
  }
  return drawingOf(Box, path, pieces, bodies)
}

// A press on the tab of a document in the band shows it, at the top of the band: it ends the kept target, also the
// target of that tab. The tab row of the pane shows that tab when the pane is docked again.
async function selectInBand($: EngineInterface, path: string) {
  changeTarget({ kind: 'end' })
  await select($, path)
  putInView($, path)
}

// A press on the close mark of the document in view closes its tab. The file stays on disk.
async function closeInBand($: EngineInterface, path: string) {
  await close($, path)
  putInView($, await readShown($))
}

// The documents that the band shows: none while the pane has its seat, and none after a close of the pane beside the chat.
// Each draw of the band keeps the id of the band and whether the terminal has the fullscreen layout.
export async function bandDocuments($: EngineInterface, e: RenderInput<'AbovePrompt'>, draw = startBandDraw()) {
  band.id = e.requestId
  if (e.viewport?.isFullscreen !== undefined) screen.isFullscreen = e.viewport.isFullscreen
  band.hasDocuments = await isInBand($)
  // Whether this draw drew a document that the person sees. `endBandDraw` gives it to `band.isDrawn`.
  let isDrawn = false
  return {
    tabs: band.hasDocuments ? await readDocs($) : [],
    view: await readShown($),
    draw: async (columns: number) => {
      const tree = await drawDocument($, e, columns, draw)
      isDrawn = !e.props.isCollapsed
      return tree
    },
    select: (path: string) => selectInBand($, path),
    close: (path: string) => closeInBand($, path),
    isDrawn: () => isDrawn,
  }
}

// The start of a draw of the band: its number in the order of the starts.
export function startBandDraw() {
  band.draws += 1
  return band.draws
}

// The end of the draw `draw` of the band. Only the draw that started last sets `band.isDrawn`: a draw that ends after
// a newer draw is old. A wheel move during a draw then has the state of the band that the person sees.
// While the band draws no document, the window of the band can move, as for the rows of a different mod: the next draw
// of the document moves the band to the kept target again.
export function endBandDraw(draw: number, isDrawn: boolean) {
  if (draw !== band.draws) return
  if (!isDrawn) band.reached = ''
  band.isDrawn = isDrawn
}

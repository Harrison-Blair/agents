import type { Elements, EngineInterface, Register } from 'claude-code'
import { errorLine, headingLook, headingTextOf, linesOf, partsOf, ruleOf, runsOf } from './model'
import type { Chunk, Drawing, Part, Styles } from './model'

// The drawing of `source` in `columns` columns, from the bundled renderer. Undefined when no Python 3.9 or later
// runs the script, or the script fails: the source then shows.
// The drawing of the script, or the error of the first interpreter that failed: Python 3 can be `python3` or `python`.
async function render($: EngineInterface, source: string, columns: number): Promise<Drawing> {
  const script = `${$.plugin.root}/scripts/display.py`
  const stdin = JSON.stringify({ source, columns })
  let error: string | undefined
  for (const python of ['python3', 'python']) {
    const result = await $.process.run([python, '-I', '-B', script], { stdin, timeoutMs: 10_000 })
      .catch((failure: unknown) => { error ??= errorLine(`${python}: ${failure instanceof Error ? failure.message : String(failure)}`) })
    if (!result) continue
    if (result.exitCode === 0 && !result.isStdoutTruncated) return JSON.parse(result.stdout) as Drawing
    error ??= errorLine(result.stderr) || `${python} stopped with exit code ${result.exitCode}`
  }
  return { reason: error ?? 'no Python ran the renderer' }
}

function cacheId(text: string, columns: number) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  }
  return `${hash >>> 0}-${text.length}-${columns}`
}

// Each source and width is drawn once: Claude Code asks again for a repaint, a new width, and the pane of another mod.
// `signal` aborts when Claude Code abandons the draw that started the run, for example for a newer draw of a pane.
// Claude Code then stops the run of the script. That drawing is not kept, and a draw that waits for it runs the script
// again. The check is at the end of the run: a drawing that ended keeps no signal.
export const drawings = new Map<string, Promise<Drawing>>()

async function drawingOf($: EngineInterface, source: string, columns: number, signal: AbortSignal): Promise<Drawing> {
  const id = cacheId(source, columns)
  let drawing = drawings.get(id)
  if (!drawing) {
    const run: Promise<Drawing> = render($, source, columns).then(done => {
      if ('reason' in done && signal.aborted && drawings.get(id) === run) drawings.delete(id)
      return done
    })
    drawing = run
    drawings.set(id, drawing)
  }
  const done = await drawing
  if (drawings.get(id) === drawing || signal.aborted) return done
  return drawingOf($, source, columns, signal)
}

// A drawing as one Text for each line, with a Text for each run of one look. An empty line is one space,
// so that it keeps its row. The characters are those of the drawing: the looks only color them.
function diagramOf({ Box, Text }: Pick<Elements['terminal'], 'Box' | 'Text'>, lines: Chunk[][], styles: Styles, key?: string) {
  return (
    <Box key={key} flexDirection="column" flexShrink={0}>
      {lines.map((line, row) => (
        <Text key={String(row)}>
          {line.length === 0 ? ' ' : line.flatMap(chunk => runsOf(chunk, styles)).map(([text, look], at) => <Text key={String(at)} {...look}>{text}</Text>)}
        </Text>
      ))}
    </Box>
  )
}

// The columns of a reply that are left of its text: the bullet and the space after it.
const GUTTER = 2

// The fences of this turn that already have a note for the model, by their source.
const noted = new Set<string>()
// The fences that opened in this turn and did not close yet. Claude Code asks for a fence as it opens only while it
// streams, and then as it closes. A fence of an older reply that is drawn again, at a new width, is not new.
let open = 0
// The sources of the new fences whose draw Claude Code abandoned: the draw of the same fence that ends next is new.
const handed = new Set<string>()

// Tells the model, once for each fence in a turn, that a diagram of its reply shows as source, and why.
async function note($: EngineInterface, source: string, reason: string) {
  if (noted.has(source)) return
  noted.add(source)
  const start = source.trim().split('\n')[0] ?? ''
  const text = `A Mermaid diagram of your reply did not draw in the terminal, so the person sees its source. Reason: ${reason.replace(/\.$/, '')}. The diagram starts with: ${start}`
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
}

export const register: Register = on => {
  // Claude Code asks for a top-level fence of a reply when it opens and when it closes, and again at a new width.
  // While it streams, one dim line holds the source back. A fence that cannot be drawn shows its source.
  on('ui.render', { component: 'CodeBlock', props: { language: 'mermaid' } }, async ($, e, next) => {
    const els = $.ui.resolve(e)
    if (!e.props.isClosed) {
      open += 1
      return <els.Text dimColor>drawing…</els.Text>
    }
    const isNew = open > 0
    if (isNew) open -= 1
    const drawing = await drawingOf($, e.props.source, (e.viewport?.columns ?? 80) - GUTTER, next.signal)
    // A draw that Claude Code abandoned tells the model nothing: a newer draw shows the fence, and its run can succeed. The
    // newer draw is then the new draw of the fence.
    if (next.signal.aborted) {
      if (isNew) handed.add(e.props.source)
      return next(e)
    }
    const isNewNow = isNew || handed.delete(e.props.source)
    if ('reason' in drawing) {
      if (isNewNow) await note($, e.props.source, drawing.reason)
      return next(e)
    }
    return diagramOf(els, drawing.lines, drawing.styles)
  })
  // A turn of the main loop starts over. A subagent's turn is part of the main turn.
  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      noted.clear()
      handed.clear()
      open = 0
    }
    return next(e)
  })
  // Another mod draws a Markdown document through this component, so that
  // each Mermaid block has one renderer. `columns` is the width it draws into.
  // The key of each part is `id` and then the index of the part. Claude Code
  // refuses two parts with the same key in one tree, so a mod that draws two
  // documents in one pane gives each its own `id`.
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, async ($, e, next) => {
    const { Box, Markdown, Text } = $.ui.resolve(e)
    const { text, columns, id = '' } = e.props
    if (e.surface !== 'terminal') return <Markdown text={text} />
    const table = ({ names, rows, widths }: Extract<Part, { names: string[] }>, key: string) => {
      // Each border is a column of `│` between the cells, as tall as the tallest cell of the row. The mod breaks
      // each line itself, so it knows the height. Claude Code draws at most 100,000 characters of text in a pane.
      const row = (cells: string[], key: string, isHead: boolean) => {
        const lines = widths.map((width, at) => linesOf(cells[at] ?? '', width))
        const height = Math.max(...lines.map(cell => cell.length))
        const border = (at: number) => (
          <Box key={`b${at}`} width={1} flexShrink={0}>
            <Text>{Array(height).fill('│').join('\n')}</Text>
          </Box>
        )
        return (
          <Box key={key}>
            {lines.flatMap((cell, at) => {
              const shown = cell.join('\n')
              return [
                border(at),
                <Box key={String(at)} width={(widths[at] as number) + 2} paddingX={1} flexShrink={0}>
                  <Markdown text={isHead && shown ? `**${shown}**` : shown} />
                </Box>,
              ]
            })}
            {border(widths.length)}
          </Box>
        )
      }
      return (
        <Box key={key} flexDirection="column">
          <Text>{ruleOf(widths, '┌─┬┐')}</Text>
          {row(names, 'head', true)}
          <Text>{rows.length ? ruleOf(widths, '╞═╪╡') : ruleOf(widths, '└─┴┘')}</Text>
          {rows.flatMap((cells, nth) => [
            row(cells, `r${nth}`, false),
            <Text key={`l${nth}`}>{ruleOf(widths, nth < rows.length - 1 ? '├─┼┤' : '└─┴┘')}</Text>,
          ])}
        </Box>
      )
    }
    const parts = await Promise.all(partsOf(text, columns).map(async (part, at) => {
      if ('level' in part) {
        // The heading has the look of its level (`headingLook`) and shows its text with no inline marks.
        return (
          <Box key={`${id}${at}`} marginTop={part.isTight ? -1 : 0}>
            <Text {...headingLook(part.level)}>
              {headingTextOf(part.title)}
            </Text>
          </Box>
        )
      }
      if ('source' in part) {
        const drawing = await drawingOf($, part.source, columns - part.indent, next.signal)
        if ('reason' in drawing) return <Markdown key={`${id}${at}`} text={part.fenced} />
        return <Box key={`${id}${at}`} marginLeft={part.indent}>{diagramOf({ Box, Text }, drawing.lines, drawing.styles)}</Box>
      }
      if (!('text' in part)) return table(part, `${id}${at}`)
      return <Markdown key={`${id}${at}`} text={part.text} />
    }))
    // Each part drops its outer empty lines, so one empty line is between the parts. A tight heading has none above it.
    return <Box flexDirection="column" rowGap={1}>{parts}</Box>
  })
}

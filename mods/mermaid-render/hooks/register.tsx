import type { Elements, EngineInterface, Register } from 'claude-code'

// A run of the characters of one line of a drawing, and its role (see `termaid.render_styled`).
type Chunk = { text: string; style: string }
// How a run of a drawing looks: a theme key or a hex color, bold, dim, and a background.
type Look = { color?: string; bold?: boolean; dimColor?: boolean; italic?: boolean; backgroundColor?: string }
// The colors that the diagram sets with its `classDef`, `class`, `style` and `linkStyle` lines, by style key.
type Styles = Record<string, { color?: string; bold?: boolean; background?: string }>
// The lines of a drawing and the colors of the diagram, or why the diagram cannot be drawn.
type Drawing = { lines: Chunk[][]; styles: Styles } | { reason: string }

// The drawing of `source` in `columns` columns, from the bundled renderer. Undefined when no Python 3.9 or later
// runs the script, or the script fails: the source then shows.
// The line of an error that says what went wrong: the last line of a Python traceback, else the first line.
function errorLine(text: string) {
  const lines = text.trim().split('\n')
  return (lines[0]?.startsWith('Traceback') ? lines.at(-1) : lines[0])?.trim() ?? ''
}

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

// The theme colors of the roles of termaid. The look follows the theme of the person.
const ROLES: Record<string, Look> = {
  node: { color: 'suggestion' },
  label: { bold: true },
  bold_label: { bold: true },
  italic_label: { bold: true, italic: true },
  edge: { color: 'subtle' },
  arrow: { color: 'claude' },
  edge_label: { color: 'claude' },
  subgraph: { color: 'inactive' },
  subgraph_label: { color: 'remember', bold: true },
}
// The colors of the sections of a chart (gantt, pie, kanban, xychart and others), in turn.
const SECTIONS = ['suggestion', 'claude', 'success', 'warning', 'remember', 'merged']
// The heavy lines of a `==>` edge: the main path of a diagram.
const HEAVY = /^[━┃┏┓┗┛┣┫┳┻╋┍┑┕┙┝┥┯┷┿]+$/
// The arrowheads and ends of a link. termaid gives them the key of a link that the diagram styles.
const HEADS = /^[►◄▼▲○×]+$/
// The runs of a link: heavy lines, heads, and the other characters.
const LINK_RUNS = /([━┃┏┓┗┛┣┫┳┻╋┍┑┕┙┝┥┯┷┿]+|[►◄▼▲○×]+)/

// The role under a key that the diagram styles: a class or a style of a node, of a subgraph, or of a link.
function roleOf(key: string) {
  const isText = key.endsWith(':text')
  if (key.startsWith('subgraphstyle:')) return isText ? 'subgraph_label' : 'subgraph'
  if (key.startsWith('class:') || key.startsWith('nodestyle:')) return isText ? 'label' : 'node'
  if (key.startsWith('linkstyle:')) return 'edge'
  return key
}

// The look of a style key: the colors that the diagram sets, else the theme color of its role.
function lookOf(key: string, styles: Styles): Look {
  const section = /^section(fg)?:(\d+)/.exec(key)
  if (section) return { color: SECTIONS[Number(section[2]) % SECTIONS.length] as string, ...(key.endsWith(':deep') ? { dimColor: true } : {}) }
  const role = ROLES[roleOf(key)] ?? {}
  const own = styles[key]
  if (!own) return role
  return {
    ...role,
    ...(own.color ? { color: own.color } : {}),
    ...(own.bold ? { bold: true } : {}),
    ...(own.background ? { backgroundColor: own.background } : {}),
  }
}

// The runs of one chunk. In a link that the diagram does not color, the heavy lines of a `==>` edge take the accent
// and the heads keep the color of an arrowhead.
function runsOf(chunk: Chunk, styles: Styles): [string, Look][] {
  const look = lookOf(chunk.style, styles)
  if (roleOf(chunk.style) !== 'edge' || styles[chunk.style]?.color) return [[chunk.text, look]]
  return chunk.text.split(LINK_RUNS).filter(Boolean).map((text): [string, Look] =>
    [text, HEAVY.test(text) ? { ...look, color: 'suggestion' } : HEADS.test(text) ? { ...look, color: ROLES.arrow?.color } : look])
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

// A fence is 3 or more backticks or tildes after any indent. It closes only at a line of any indent, then only the
// character of the fence, at least as many as the fence has, then only blank characters.
const fence = /^\s*(`{3,}|~{3,})/
// A heading: at most 3 spaces, 1 to 6 `#`, then a space or the end of the line.
const heading = /^ {0,3}(#{1,6})(?: (.*))?$/
const delimiterRow = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/

// The cells of a table row. A pipe after a backslash is text of the cell.
function cellsOf(row: string) {
  const inner = row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  return inner.split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'))
}

// A mark of bold text, inline code or a link, or one character that shows.
type Token = { mark: string; opens: boolean } | { char: string }

// A backtick or `**` with no partner, and `[` with no target, are text.
// A URL that Claude Code links by itself becomes a link, so that each of its lines keeps the full target.
function tokensOf(cell: string) {
  const tokens: Token[] = []
  let code = false
  let bold = false
  let link = false
  for (let at = 0; at < cell.length;) {
    const url = code || link ? undefined : urlAt(cell, at)
    if (url) {
      tokens.push({ mark: '[', opens: true }, ...[...url.shown].map(char => ({ char })), { mark: `](${url.target})`, opens: false })
      at += url.length
      continue
    }
    const text = /`|\*\*|\]\([^)]*\)|[^]/uy.exec(cell.slice(at))?.[0] as string
    at += text.length
    if (text === '`' && (code || cell.includes('`', at))) tokens.push({ mark: text, opens: (code = !code) })
    else if (code) tokens.push(...[...text].map(char => ({ char })))
    else if (text === '**' && (bold || cell.includes('**', at))) tokens.push({ mark: text, opens: (bold = !bold) })
    else if ((text === '[' && /^[^\]]*\]\([^)]*\)/.test(cell.slice(at))) || (text.startsWith('](') && link)) tokens.push({ mark: text, opens: (link = text === '[') })
    else tokens.push(...[...text].map(char => ({ char })))
  }
  return tokens
}

// The URL that Claude Code links at `at`, seen live: `<https://…>`, or `http://`, `https://` or `www.` up to a space,
// with no punctuation at its end and no `)` that has no `(`.
function urlAt(cell: string, at: number) {
  const auto = /<(https?:\/\/[^\s<>]+)>/y.exec(cell.slice(at))
  if (auto) return { shown: auto[1] as string, target: auto[1] as string, length: auto[0].length }
  let url = /(?:https?:\/\/|www\.)[^\s<`]+/y.exec(cell.slice(at))?.[0] ?? ''
  const isOpen = () => url.split('(').length < url.split(')').length
  while (/[?!.,:;*_~"']$/.test(url) || (url.endsWith(')') && isOpen())) url = url.slice(0, -1)
  return url ? { shown: url, target: url.startsWith('www.') ? `http://${url}` : url, length: url.length } : undefined
}

// The text of a heading with no marks: emphasis (`*x*`, `_x_`, `**x**`, `__x__`, nested too), strikethrough (`~~x~~`),
// code, and links. Each code span and each character after a backslash becomes a placeholder that no text has (a
// private-use character with an index), so a mark around code is removed, and the text in code stays as it is.
// An `_` inside a word is text.
function headingTextOf(title: string) {
  const kept: string[] = []
  const keep = (text: string) => `\uE000${kept.push(text) - 1}\uE001`
  return title
    .replace(/(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, (_, __, code: string) => keep(/^ .* $/.test(code) ? code.slice(1, -1) : code))
    .replace(/\\([!-/:-@[-`{-~])/g, (_, char: string) => keep(char))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*(?=\S)(.*?\S)\*\*/g, '$1')
    .replace(/(^|\W)__(?=\S)(.*?\S)__(?!\w)/g, '$1$2')
    .replace(/~~(?=\S)(.*?\S)~~/g, '$1')
    .replace(/\*(?=\S)([^*]*?\S)\*/g, '$1')
    .replace(/(^|\W)_(?=\S)([^_]*?\S)_(?!\w)/g, '$1$2')
    .replace(/\uE000(\d+)\uE001/g, (_, at: string) => kept[Number(at)] as string)
}

// The characters that show, with no marks.
function shownOf(cell: string) {
  return tokensOf(cell).flatMap(token => ('char' in token ? [token.char] : []))
}

// The lines of the shown characters at `width`, as [start, end) places. A word longer than
// `width` breaks after the last `/`, `-`, `.` or `_` that fits, else at the edge.
function spansOf(chars: string[], width: number) {
  const spans: [number, number][] = []
  for (let start = 0; start < chars.length;) {
    if (chars[start] === ' ') {
      start++
      continue
    }
    let end = start
    while (end < chars.length && chars[end] !== ' ') end++
    const last = spans[spans.length - 1]
    if (last && last[1] < start && end - last[0] <= width) {
      last[1] = end
    } else {
      while (end - start > width) {
        let cut = start + width
        for (let at = start + width - 1; at > start; at--) {
          if ('/-._'.includes(chars[at] as string)) {
            cut = at + 1
            break
          }
        }
        spans.push([start, cut])
        start = cut
      }
      spans.push([start, end])
    }
    start = end
  }
  return spans
}

// A cell holds text only. A line of its Markdown that would start a list, a heading or a quote starts with
// a zero-width space. A backslash before the dot of a number shows when the Markdown has no other mark.
function textOf(line: string) {
  return line.replace(/^(?=[-+*](?: |$)|\d+[.)](?: |$)|#{1,6}(?: |$)|>)/, '\u200b')
}

// Claude Code breaks a line that is wider than its cell at the edge, and puts the space after a
// word that fills the cell on a line of its own. So the mod breaks each line itself, with a newline.
// A mark that opens goes to the next line and a mark that closes stays. A line of code closes and
// opens again, because Markdown makes a newline in code a space.
function linesOf(cell: string, width: number) {
  const spans = spansOf(shownOf(cell), width)
  if (spans.length < 2) return [textOf(cell)]
  const lines: string[] = []
  let line = ''
  let shown = 0
  let at = 0
  let code = false
  const isAtBreak = () => at < spans.length - 1 && shown >= (spans[at] as [number, number])[1]
  const breakLine = () => {
    lines.push(code ? `${line}\`` : line)
    line = code ? '`' : ''
    at++
  }
  for (const token of tokensOf(cell)) {
    if ('mark' in token) {
      if (token.opens && isAtBreak()) breakLine()
      line += token.mark
      if (token.mark === '`') code = token.opens
      continue
    }
    if (isAtBreak()) breakLine()
    if (shown >= (spans[at] as [number, number])[0]) line += token.char
    shown++
  }
  lines.push(line)
  return lines.map(textOf)
}

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0)

// The text width of each column, or undefined when the table cannot fit in `columns`.
// A column takes 3 more columns for its border and spaces, and the table 1 more for its last border.
// When the longest cells fit, each column is as wide as its longest cell. Else each column starts at
// its least width: its longest word, at most 8 and at least 3. A column whose longest word is cut then
// grows to that word, up to an equal part of the room. The room that is left goes to the columns in
// proportion to how much each still lacks for its longest cell, the remainder from the left.
function widthsOf(names: string[], rows: string[][], columns: number) {
  const shown = [names, ...rows].map(row => names.map((_, at) => shownOf(row[at] ?? '').join('')))
  const longest = (at: number, parts: (cell: string) => string[]) =>
    Math.max(0, ...shown.flatMap(row => parts(row[at] as string).map(part => [...part].length)))
  const cells = names.map((_, at) => Math.max(3, longest(at, cell => [cell])))
  const words = names.map((_, at) => longest(at, cell => cell.split(' ')))
  const room = columns - 3 * names.length - 1
  const least = words.map(word => Math.max(3, Math.min(word, 8)))
  if (total(least) > room) return undefined
  if (total(cells) <= room) return cells
  const share = Math.floor(room / names.length)
  const widths = least.map((width, at) => Math.max(width, Math.min(words[at] as number, share)))
  const lacks = widths.map((width, at) => (cells[at] as number) - width)
  const left = room - total(widths)
  lacks.forEach((lack, at) => { widths[at] = (widths[at] as number) + Math.floor((left * lack) / total(lacks)) })
  for (let at = 0, rest = room - total(widths); rest > 0; at = (at + 1) % widths.length) {
    if ((widths[at] as number) < (cells[at] as number)) {
      widths[at] = (widths[at] as number) + 1
      rest--
    }
  }
  return widths
}

type Part =
  | { text: string }
  | { names: string[]; rows: string[][]; widths: number[] }
  | { level: number; title: string; isTight: boolean }
  | { source: string; indent: number; fenced: string }

// A fence whose info string starts with the word `mermaid`, and its indent.
const mermaidFence = /^([ \t]*)(?:`{3,}|~{3,})[ \t]*mermaid\b/i

// The text parts, the tables and the headings of a document. Claude Code draws a table for the width of the
// terminal, also in a pane that is narrower, so the mod draws each table that fits in `columns`.
// A table that cannot fit becomes one list for each row in its text part. A table in a code block
// does not change. A heading outside a code block is a part, so that it has the style of its level.
// A heading directly below a line of text that is not in a quote is tight: Claude Code draws no empty row between them.
// A closed `mermaid` fence is a part of its own, a diagram.
function partsOf(text: string, columns: number) {
  const lines = text.split(/\r?\n/)
  const parts: Part[] = []
  let out: string[] = []
  const endText = () => {
    if (out.some(line => line.trim())) parts.push({ text: out.join('\n') })
    out = []
  }
  let open = ''
  // Where the lines of an open `mermaid` fence start in `out`, and its indent.
  let diagram: { start: number; indent: number } | undefined
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const mark = fence.exec(line)?.[1]
    if (open) {
      const close = /^\s*(`+|~+)\s*$/.exec(line)?.[1]
      out.push(line)
      if (close && close[0] === open[0] && close.length >= open.length) {
        open = ''
        if (diagram) {
          const { start, indent } = diagram
          const held = out.splice(start)
          endText()
          const source = held.slice(1, -1).map(one => one.replace(new RegExp(`^[ \\t]{0,${indent}}`), '')).join('\n')
          parts.push({ source, indent, fenced: held.join('\n') })
          diagram = undefined
        }
      }
      continue
    }
    if (mark) {
      open = mark
      const indent = mermaidFence.exec(line)?.[1]
      if (indent !== undefined) diagram = { start: out.length, indent: indent.length }
      out.push(line)
      continue
    }
    const title = heading.exec(line)
    if (title) {
      // Claude Code draws one empty row between a quote and a heading below it.
      const block = out.slice(out.findLastIndex(one => one.trim() === '') + 1)
      const isTight = block.length > 0 && !/^ {0,3}>/.test(block[0] as string)
      endText()
      // A closing run of `#` after a space is not text of the heading.
      parts.push({ level: (title[1] as string).length, title: (title[2] ?? '').replace(/(?:^| +)#+ *$/, '').trim(), isTight })
      continue
    }
    const below = lines[i + 1] ?? ''
    const names = line.includes('|') && delimiterRow.test(below) ? cellsOf(line) : []
    if (names.length === 0 || cellsOf(below).length !== names.length) {
      out.push(line)
      continue
    }
    let end = i + 2
    while (end < lines.length && lines[end]?.trim() && lines[end]?.includes('|')) end++
    const rows = lines.slice(i + 2, end).map(cellsOf)
    const widths = widthsOf(names, rows, columns)
    if (widths) {
      endText()
      parts.push({ names, rows, widths })
    } else {
      const indent = /^\s*/.exec(line)?.[0] ?? ''
      // Claude Code draws two lists with the same marker as one list, with no empty line between them.
      // The marker changes with each row, so each row is a list of its own.
      out.push(rows.map((row, nth) =>
        names.map((name, at) =>
          `${indent}${nth % 2 ? '*' : '-'} ${name ? `**${name}:** ` : ''}${row[at] ?? ''}`.trimEnd(),
        ).join('\n'),
      ).join('\n\n'))
    }
    i = end - 1
  }
  endText()
  return parts
}

// A rule across the table: `marks` is the left end, the line, the cross and the right end, as `├─┼┤`.
function ruleOf(widths: number[], marks: string) {
  const [left, line, cross, right] = [...marks] as [string, string, string, string]
  return left + widths.map(width => line.repeat(width + 2)).join(cross) + right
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
        // Level 1 bold and underlined in the accent of the theme, level 2 bold in the accent, level 3 bold,
        // levels 4 to 6 bold and dim. The heading shows its text with no inline marks.
        return (
          <Box key={`${id}${at}`} marginTop={part.isTight ? -1 : 0}>
            <Text bold underline={part.level === 1} color={part.level <= 2 ? 'suggestion' : undefined} dimColor={part.level >= 4}>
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

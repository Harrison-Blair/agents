// The parsing and layout of the documents and diagrams of mermaid-render: the fences, the parts, the headings and
// their text, the table widths or a list for each row, and the colors of a diagram. Claude Code (`register.tsx`) and Pi
// (`pi/mermaid-render`) draw with them. This module imports nothing.

// A run of the characters of one line of a drawing, and its role (see `termaid.render_styled`).
export type Chunk = { text: string; style: string }
// How a run of a drawing looks: a theme key or a hex color, bold, dim, and a background.
export type Look = { color?: string; bold?: boolean; dimColor?: boolean; italic?: boolean; underline?: boolean; backgroundColor?: string }
// The colors that the diagram sets with its `classDef`, `class`, `style` and `linkStyle` lines, by style key.
export type Styles = Record<string, { color?: string; bold?: boolean; background?: string }>
// The lines of a drawing and the colors of the diagram, or why the diagram cannot be drawn.
export type Drawing = { lines: Chunk[][]; styles: Styles } | { reason: string }

// The line of an error that says what went wrong: the last line of a Python traceback, else the first line.
export function errorLine(text: string) {
  const lines = text.trim().split('\n')
  return (lines[0]?.startsWith('Traceback') ? lines.at(-1) : lines[0])?.trim() ?? ''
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
export function runsOf(chunk: Chunk, styles: Styles): [string, Look][] {
  const look = lookOf(chunk.style, styles)
  if (roleOf(chunk.style) !== 'edge' || styles[chunk.style]?.color) return [[chunk.text, look]]
  return chunk.text.split(LINK_RUNS).filter(Boolean).map((text): [string, Look] =>
    [text, HEAVY.test(text) ? { ...look, color: 'suggestion' } : HEADS.test(text) ? { ...look, color: ROLES.arrow?.color } : look])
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
export function headingTextOf(title: string) {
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

// A part of a document: a text, a table, a heading, or a diagram. Each harness draws each kind (`kind`) of part.
export type TextPart = { kind: 'text'; text: string }
export type TablePart = { kind: 'table'; names: string[]; rows: string[][]; widths: number[] }
export type HeadingPart = { kind: 'heading'; level: number; title: string; isTight: boolean }
export type DiagramPart = { kind: 'diagram'; source: string; indent: number; fenced: string }
export type Part = TextPart | TablePart | HeadingPart | DiagramPart

// The error of a part of a kind that a harness does not draw. No check of the types runs, so the drawing of a harness
// stops at run time when it gets a new kind of part.
export function unknownPart(part: never): never {
  throw new Error(`mermaid-render: no drawing for the part ${JSON.stringify(part)}`)
}

// A fence whose info string starts with the word `mermaid`, and its indent.
const mermaidFence = /^([ \t]*)(?:`{3,}|~{3,})[ \t]*mermaid\b/i

// The text parts, the tables and the headings of a document. Claude Code draws a table for the width of the
// terminal, also in a pane that is narrower, so the mod draws each table that fits in `columns`.
// A table that cannot fit becomes one list for each row in its text part. A table in a code block
// does not change. A heading outside a code block is a part, so that it has the style of its level.
// A heading directly below a line of text that is not in a quote is tight: Claude Code draws no empty row between them.
// A closed `mermaid` fence is a part of its own, a diagram.
export function partsOf(text: string, columns: number) {
  const lines = text.split(/\r?\n/)
  const parts: Part[] = []
  let out: string[] = []
  const endText = () => {
    if (out.some(line => line.trim())) parts.push({ kind: 'text', text: out.join('\n') })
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
          parts.push({ kind: 'diagram', source, indent, fenced: held.join('\n') })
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
      parts.push({ kind: 'heading', level: (title[1] as string).length, title: (title[2] ?? '').replace(/(?:^| +)#+ *$/, '').trim(), isTight })
      continue
    }
    const table = tableAt(lines, i, columns)
    if (!table) {
      out.push(line)
      continue
    }
    if ('part' in table) {
      endText()
      parts.push(table.part)
    } else out.push(table.text)
    i = table.end - 1
  }
  endText()
  return parts
}

// The table whose head is the line `at` of `lines`, or undefined when that line is no head of a table. `end` is the line
// after the table. A table that fits in `columns` is a table part. A table that cannot fit is the text of one list for
// each row.
function tableAt(lines: string[], at: number, columns: number): { part: TablePart; end: number } | { text: string; end: number } | undefined {
  const line = lines[at] ?? ''
  const below = lines[at + 1] ?? ''
  const names = line.includes('|') && delimiterRow.test(below) ? cellsOf(line) : []
  if (names.length === 0 || cellsOf(below).length !== names.length) return undefined
  let end = at + 2
  while (end < lines.length && lines[end]?.trim() && lines[end]?.includes('|')) end++
  const rows = lines.slice(at + 2, end).map(cellsOf)
  const widths = widthsOf(names, rows, columns)
  if (widths) return { part: { kind: 'table', names, rows, widths }, end }
  const indent = /^\s*/.exec(line)?.[0] ?? ''
  // Claude Code draws two lists with the same marker as one list, with no empty line between them.
  // The marker changes with each row, so each row is a list of its own.
  const text = rows.map((row, nth) =>
    names.map((name, column) =>
      `${indent}${nth % 2 ? '*' : '-'} ${name ? `**${name}:** ` : ''}${row[column] ?? ''}`.trimEnd(),
    ).join('\n'),
  ).join('\n\n')
  return { text, end }
}

// A rule across the table: `marks` is the left end, the line, the cross and the right end, as `├─┼┤`.
function ruleOf(widths: number[], marks: string) {
  const [left, line, cross, right] = [...marks] as [string, string, string, string]
  return left + widths.map(width => line.repeat(width + 2)).join(cross) + right
}

// The look of a heading of `level`: level 1 bold and underlined in the accent of the theme, level 2 bold in the accent,
// level 3 bold, levels 4 to 6 bold and dim.
export function headingLook(level: number) {
  return { bold: true, underline: level === 1, color: level <= 2 ? 'suggestion' : undefined, dimColor: level >= 4 }
}

// A line of a table: a rule, or a row with the Markdown of each cell for the width of its column and the count of the
// lines of its tallest cell.
export type TableLine = { rule: string } | { cells: string[]; height: number }

// The lines of a table from the top. The head has a top rule, its cells in bold, and then a double rule, or the bottom
// rule when the table has no body row. Each body row has a rule below it, and the last row the bottom rule. The cells
// have the lines of `linesOf`.
export function tableLinesOf({ names, rows, widths }: TablePart): TableLine[] {
  const row = (cells: string[], isHead: boolean) => {
    const lines = widths.map((width, at) => linesOf(cells[at] ?? '', width))
    const text = lines.map(cell => cell.join('\n')).map(shown => (isHead && shown ? `**${shown}**` : shown))
    return { cells: text, height: Math.max(...lines.map(cell => cell.length)) }
  }
  return [
    { rule: ruleOf(widths, '┌─┬┐') },
    row(names, true),
    { rule: rows.length ? ruleOf(widths, '╞═╪╡') : ruleOf(widths, '└─┴┘') },
    ...rows.flatMap((cells, nth) => [row(cells, false), { rule: ruleOf(widths, nth < rows.length - 1 ? '├─┼┤' : '└─┴┘') }]),
  ]
}

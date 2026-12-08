import type { EngineInterface, Register } from 'claude-code'

// A resumed session loads the original Markdown from the transcript. The
// MessageDisplay hook only sees new output, so render that Markdown again.
async function renderTranscript($: EngineInterface, text: string, columns: number) {
  const script = `${$.plugin.root}/scripts/display.py`
  const stdin = JSON.stringify({ hook_event_name: 'MessageDisplay', delta: text, final: true })
  for (const python of ['python3', 'python']) {
    const result = await $.process.run([python, '-I', '-B', script], {
      stdin, env: { COLUMNS: String(columns) }, timeoutMs: 10_000,
    }).catch(() => undefined)
    if (!result || result.exitCode !== 0 || result.isStdoutTruncated) continue
    if (!result.stdout.trim()) return text
    const output = JSON.parse(result.stdout).hookSpecificOutput?.displayContent
    return typeof output === 'string' ? output : text
  }
  return text
}

// Share the fitted drawing between live repaints and transcript replay.
function cacheId(text: string, columns: number) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  }
  return `${hash >>> 0}-${text.length}-${columns}`
}

const pending = new Set<string>()

const mermaidFence = /^[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid\b/im

// Every repaint of a width shares the same pending render. Show the readable
// source while a newly narrowed view waits for its fitted drawing.
async function displayAt($: EngineInterface, text: string, columns: number) {
  const id = cacheId(text, columns)
  const key = { plugin: 'mermaid-render', key: 'messages', id } as const
  const cached = (await $.state.get(key)).value
  if (cached?.source === text) return cached.display
  if (!pending.has(id)) {
    pending.add(id)
    $.clock.after(0, async () => {
      try {
        const display = await renderTranscript($, text, columns).catch(() => text)
        await $.state.set(key, { source: text, display })
      } finally {
        pending.delete(id)
      }
    })
  }
  return text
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

type Part = { text: string } | { names: string[]; rows: string[][]; widths: number[] } | { level: number; title: string; isTight: boolean }

// The text parts, the tables and the headings of a document. Claude Code draws a table for the width of the
// terminal, also in a pane that is narrower, so the mod draws each table that fits in `columns`.
// A table that cannot fit becomes one list for each row in its text part. A table in a code block
// does not change. A heading outside a code block is a part, so that it has the style of its level.
// A heading directly below a line of text that is not in a quote is tight: Claude Code draws no empty row between them.
function partsOf(text: string, columns: number) {
  const lines = text.split(/\r?\n/)
  const parts: Part[] = []
  let out: string[] = []
  const endText = () => {
    if (out.some(line => line.trim())) parts.push({ text: out.join('\n') })
    out = []
  }
  let open = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    const mark = fence.exec(line)?.[1]
    if (open) {
      const close = /^\s*(`+|~+)\s*$/.exec(line)?.[1]
      if (close && close[0] === open[0] && close.length >= open.length) open = ''
      out.push(line)
      continue
    }
    if (mark) {
      open = mark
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
  // A live row keeps MessageDisplay's drawing, even after a resize. The
  // response append and its terminal row share the same transcript UUID.
  const live = new Map<string, { source: string; columns?: number }>()
  on('session.append', { door: 'response' }, (_, e, next) => {
    for (const block of e.message.content) {
      if (block.type === 'text' && typeof block.text === 'string' && mermaidFence.test(block.text)) {
        live.set(e.uuid, { source: block.text })
      }
    }
    return next(e)
  })
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const columns = e.viewport?.columns ?? 80
    let { text } = e.props
    const original = live.get(e.requestId)
    if (original && text !== original.source) {
      original.columns ??= columns
      const previous = await displayAt($, original.source, original.columns)
      // Restore only an exact projection of the stored source. Claude can
      // filter text or still be streaming the response.
      if (columns !== original.columns && previous === text) text = original.source
    }
    if (!mermaidFence.test(text)) return next(e)
    const display = await displayAt($, text, columns)
    return next({ ...e, props: { ...e.props, text: display } })
  })
  // Another mod draws a Markdown document through this component, so that
  // each Mermaid block has one renderer. `columns` is the width it draws into.
  // The key of each part is `id` and then the index of the part. Claude Code
  // refuses two parts with the same key in one tree, so a mod that draws two
  // documents in one pane gives each its own `id`.
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, async ($, e) => {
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
      if (!('text' in part)) return table(part, `${id}${at}`)
      const isDrawn = mermaidFence.test(part.text)
      return <Markdown key={`${id}${at}`} text={isDrawn ? await displayAt($, part.text, columns) : part.text} />
    }))
    // Each part drops its outer empty lines, so one empty line is between the parts. A tight heading has none above it.
    return <Box flexDirection="column" rowGap={1}>{parts}</Box>
  })
}

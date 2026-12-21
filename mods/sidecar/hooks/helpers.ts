// The pure functions of the sidecar part. This module imports nothing, so code of another harness can use it.

// Claude Code keeps one transcript folder for each project path. The
// documents of a project go in the folder of that name below `sidecar`.
export function documentFolderOf(transcriptPath: string) {
  const folder = transcriptPath.replace(/^(.*[\\/])projects([\\/][^\\/]+)[\\/].*$/, '$1sidecar$2')
  if (folder === transcriptPath) throw new Error(`sidecar: no project folder in ${transcriptPath}`)
  return folder
}

// A heading of the drawing: at most 3 spaces, 1 to 6 `#`, then a space or the end of the line. A closing run of `#` after
// a space is not text of the heading. This is the heading rule of mermaid-render (`heading` in its hooks/register.tsx).
const HEADING = /^ {0,3}(#{1,6})(?: (.*))?$/
// A quote. The drawing has an empty row between a quote and a heading below it.
const QUOTE = /^ {0,3}>/

// The text of a heading line: the text of the source with no `#` marks and no spaces at its ends. The marks of the text
// stay. Undefined for each other line.
export function headingOf(line: string) {
  const title = HEADING.exec(line)
  return title ? (title[2] ?? '').replace(/(?:^| +)#+ *$/, '').trim() : undefined
}

// A part of a document: the lines from `start` (a line index) to the start of the next section.
// `heading` is the text of its first line, or undefined for the lines above the first heading.
// A tight heading is directly below a block of text that does not start with a quote: the drawing has no empty row above it.
export type Section = { start: number; heading?: string; isTight: boolean }

// The sections of the lines of a document. `isCode` gives for each line whether it is in a code block: a heading there
// is text. The first section is the lines above the first heading: it has no lines when the first line is a heading.
export function sectionsOf(lines: string[], isCode: boolean[]) {
  const sections: Section[] = [{ start: 0, isTight: false }]
  // The first line after the last heading, and the last blank line.
  let from = 0
  let blank = -1
  lines.forEach((line, at) => {
    const heading = isCode[at] ? undefined : headingOf(line)
    if (heading === undefined) {
      if (line.trim() === '') blank = at
      return
    }
    const first = Math.max(from, blank + 1)
    sections.push({ start: at, heading, isTight: first < at && !QUOTE.test(lines[first] as string) })
    from = at + 1
  })
  return sections
}

// The section of a place: the first section with the heading `heading`, or the section that has the line `line`
// (from 1). -1 when no section has that heading.
export function targetOf(sections: Section[], place: { heading: string } | { line: number }) {
  if ('heading' in place) return sections.findIndex(one => one.heading === place.heading)
  return sections.findLastIndex(one => one.start <= place.line - 1)
}

// The first row of each part of a drawing, from the empty rows above each part (`gaps`) and the rows of each part.
// Undefined when a part has no measure.
export function startsOf(gaps: number[], rows: (number | undefined)[]) {
  const starts: number[] = []
  let row = 0
  for (const [at, gap] of gaps.entries()) {
    const height = rows[at]
    if (height === undefined) return undefined
    starts.push(row + gap)
    row += gap + height
  }
  return starts
}

// One page keeps two rows of the page before it.
export function pageOf(viewRows: number) {
  return Math.max(1, viewRows - 2)
}

// The columns before the first document tab: one empty column, the "+" tab, and one column after it.
const PLUS_COLUMNS = 7
// The most tabs in the row, and the least title room of a tab when the row shows more than one tab.
const MOST_TABS = 4
const LEAST_ROOM = 12

// Each document has a tab, also when the session has only one document. The tabs in the row share the row in equal
// parts: each tab is its title room and six columns, and one column follows it. Claude Code cuts a long title with "…".
// The row shows at most 4 tabs, and fewer when the title room would be less than 12 columns. It always shows one tab.
// When more tabs are open, the row shows `fit` tabs from the tab `first`.
export function rowOf(count: number, width: number) {
  const roomOf = (fit: number) => Math.floor((width - PLUS_COLUMNS) / fit) - 7
  let fit = Math.max(1, Math.min(count, MOST_TABS))
  while (fit > 1 && roomOf(fit) < LEAST_ROOM) fit -= 1
  return { fit: Math.min(count, fit), room: roomOf(fit) }
}

// The three lines of the tabs, plus the bar above them when some document tabs are out of view.
export function tabRowsOf(count: number, fit: number) {
  return fit > 0 && count > fit ? 4 : 3
}

// A title is one line of text. A control character (a line break, a tab character, an escape sequence) breaks the tab
// row, and a line or paragraph separator (U+2028, U+2029) has no width on the screen.
export function isOneLine(title: string) {
  return !/[\p{Cc}\u2028\u2029]/u.test(title)
}

export function isDocument(path: string) {
  return /^(?:\/|[A-Za-z]:[\\/])/.test(path) && /\.md$/i.test(path)
}

// A value from a file that a person can edit (the store, the transcript) has the form of a tab: the path of a document and a title.
export function isTabShape(one: { path?: unknown; title?: unknown } | null | undefined) {
  return typeof one?.path === 'string' && typeof one.title === 'string' && isDocument(one.path)
}

// The Path column: `~` for the home folder, else the complete path. The path keeps its separators.
export function placeOf(path: string, home: string | undefined) {
  if (!home || !path.startsWith(home) || !/[\\/]/.test(path.charAt(home.length))) return path
  return `~${path.slice(home.length)}`
}

// The search of the selector keeps a row when a text that the row shows contains the search text, with no difference
// between upper and lower case. The search text is not a pattern, and its spaces count.
export function isMatch(shown: string[], text: string) {
  const wanted = text.toLowerCase()
  return shown.some(one => one.toLowerCase().includes(wanted))
}

// The local date and time, to the minute.
export function dateOf(time: number) {
  const at = new Date(time)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`
}

// The tab that comes into view when the tab `path` goes: the next tab on its right that stays, else on its left.
export function neighborOf(before: { path: string }[], after: { path: string }[], path: string) {
  const index = before.findIndex(one => one.path === path)
  const stays = new Set(after.map(one => one.path))
  return [...before.slice(index + 1), ...before.slice(0, index).reverse()].find(one => stays.has(one.path))?.path ?? ''
}

// A short hash of a text, to tell two drawings apart.
export function hashOf(text: string) {
  let hash = 0x811c9dc5
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193)
  return hash >>> 0
}

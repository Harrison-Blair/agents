import type { Args, Elements, EngineInterface, RenderElement, RenderInput } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { pageOf, rowOf, sectionsOf, tabRowsOf } from './helpers'
import {
  band, drawn, handledKeys, keys, moveView, partRows, readChoices, readDocs, readShown, readTexts, search, SEARCH, SELECTOR, target, tops,
} from './state'
import { choose, close, closeUnasked, followTarget, isSelectorInView, pick, reseat, select, shownRows } from './actions'
import { drag, key, markInView, openFirst, placeNow, pressTab, takeKeys } from './focus'
import { codeLinesOf, columnsOf, MARKS, planParts } from './list'
import type { Row } from './list'

// The pane of the sidecar part: its drawing with its Client elements, and the posts of those elements.

// The close mark that Claude Code draws on the pane.
const CLOSE = '✕'
// The background of each second row of the selector, and of the row under the pointer.
const TINT = '#2b2640'
const HIGHLIGHT = '#3d3558'
// The lines of each document in the selector.
const ROW_LINES = 3

// The data of a post of a module of the pane.
type Post = { rows?: unknown; top?: unknown; first?: unknown; press?: unknown; path?: unknown; keys?: unknown; move?: unknown; to?: unknown; drag?: unknown }

// A press on a row of the selector opens its document. As after a press on the tab row: the keys are on what the work
// put in view, with no mark.
async function pickPost($: EngineInterface, path: string) {
  await takeKeys($)
  await choose($, path)
  if ((await placeNow($)) === 'tabs') await markInView($)
  keys.isMarkShown = false
  keys.isClickTaking = false
}

// The tab row: the bar moved the row, a drag moved a tab, or a press on a part of a tab.
async function tabRowPost($: EngineInterface, data: Post) {
  if (typeof data.first === 'number') {
    drawn.first = data.first
    drawn.wanted = ''
  }
  else if (typeof data.move === 'string' && typeof data.to === 'number' && typeof data.drag === 'number') await drag($, data.move, data.to, data.drag)
  else if (typeof data.path === 'string' && typeof data.press === 'string') {
    if (typeof data.drag === 'number') keys.drags = data.drag
    await pressTab($, data.press, data.path)
  }
}

// The full window: a stop of the mod heard keys. The scroll keys that the mod does not use move the view,
// as they do in the docked pane.
async function keysPost($: EngineInterface, element: string, heard: { n: unknown; key: unknown }[]) {
  for (const one of heard) {
    if (typeof one.n !== 'number' || typeof one.key !== 'string' || one.n <= (handledKeys.get(element) ?? 0)) continue
    handledKeys.set(element, one.n)
    if (await key($, one.key)) continue
    const page = pageOf(drawn.rows)
    const by = { up: -1, down: 1, pageup: -page, pagedown: page, home: -drawn.contentRows, end: drawn.contentRows }[one.key]
    if (by !== undefined && drawn.contentRows > drawn.rows) moveView(drawn.rows, by)
  }
}

// The modules of the pane post here. Claude Code sends clicks and drags to them
// also while a question dialog is open. It sends no wheel and no keys to the pane then.
export async function message($: EngineInterface, e: Args<'ui.message'>) {
  const data = (e.data ?? {}) as Post
  if (e.element.startsWith('pick ')) await pickPost($, e.element.slice('pick '.length))
  else if (e.element === 'tab-row') await tabRowPost($, data)
  else if ((e.element === 'keys-tabs' || e.element === 'keys-rows' || e.element === SEARCH) && Array.isArray(data.keys)) await keysPost($, e.element, data.keys)
  else if (e.element === 'pane-ruler' && typeof data.rows === 'number') drawn.contentRows = data.rows
  else if (e.element.startsWith('ruler ') && typeof data.rows === 'number') partRows.set(e.element, data.rows)
  else if (e.element === 'pane-bar' && typeof data.top === 'number') {
    tops.set(drawn.view, data.top)
    target.path = ''
  }
  else return {}
  $.ui.invalidate('ui.render')
  return {}
}

// The first row of the pane of each row of the selector. The search field, the header and the line are the first three rows.
function startOf(index: number) {
  return 3 + index * ROW_LINES
}

// With the keys in the rows of the selector: the row that the keys chose comes completely into view. After a scroll
// (a page key, the wheel, the bar), the chosen row is a row that is completely in view: the first one when the chosen
// row went out above, the last one when it went out below.
async function followSelectorRow($: EngineInterface, viewRows: number) {
  if (keys.isRowWanted) {
    const now = tops.get(SELECTOR) ?? 0
    tops.set(SELECTOR, Math.max(Math.min(now, startOf(keys.row)), startOf(keys.row) + ROW_LINES - viewRows))
  }
  const top = tops.get(SELECTOR) ?? 0
  const shown = (await shownRows($)).map((_, index) => index).filter(index => startOf(index) >= top && startOf(index) + ROW_LINES <= top + viewRows)
  if (shown.length > 0 && !shown.includes(keys.row)) keys.row = startOf(keys.row) < top ? (shown[0] as number) : (shown[shown.length - 1] as number)
}

// The selector: a search field above a table of the documents of the project that are not open. A press on a row
// opens it. Each document has 3 lines. A long text continues on the next line, and Claude Code cuts it with "…" after
// 3 lines. The row that the keys chose has the highlight of the pointer. Each change of the search text keeps the rows
// that match it; with no such row, "No documents match your search" is in the center below the field.
// With no document, "No documents" is in the center of the area below the tab area, with no field.
async function selectorOf($: EngineInterface, { Box, Client, Input, Text }: Elements['terminal'], place: string, width: number, viewRows: number) {
  if ((await readChoices($)).length === 0) {
    return (
      <Box width={width} height={viewRows} justifyContent="center" alignItems="center">
        <Text dimColor>No documents</Text>
      </Box>
    )
  }
  const rows = await shownRows($)
  const field = (
    <Input
      key={SEARCH}
      label="Search"
      value={search.shown}
      onInput={text => {
        search.text = text
        $.ui.invalidate('ui.render')
      }}
      onSubmit={text => openFirst($, text)}
    />
  )
  if (rows.length === 0) {
    return (
      <Box flexDirection="column">
        {field}
        <Box width={width} height={viewRows - 1} justifyContent="center" alignItems="center">
          <Text dimColor>No documents match your search</Text>
        </Box>
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      {field}
      <Box columnGap={2}>
        <Box width="30%" flexShrink={0}><Text dimColor>Document</Text></Box>
        <Box flexGrow={1} flexShrink={1}><Text dimColor>Path</Text></Box>
        <Box width={16} flexShrink={0}><Text dimColor>Last shown</Text></Box>
      </Box>
      <Text dimColor>{'─'.repeat(width - 1)}</Text>
      {rows.map((one, index) => (
        <Box
          key={one.path}
          height={ROW_LINES}
          columnGap={2}
          backgroundColor={place === 'rows' && index === keys.row ? HIGHLIGHT : index % 2 === 1 ? TINT : undefined}
          hover={{ backgroundColor: HIGHLIGHT }}
        >
          <Box width="30%" flexShrink={0}><Text maxLines={ROW_LINES}>{one.cells[0]}</Text></Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text maxLines={ROW_LINES}>{one.cells[1]}</Text>
          </Box>
          <Box width={16} flexShrink={0}><Text>{one.cells[2]}</Text></Box>
          <Box position="absolute" top={0} bottom={0} left={0} right={0}>
            <Client key={`pick ${one.path}`} module="./pick.tsx" width="100%" height="100%" />
          </Box>
        </Box>
      ))}
    </Box>
  )
}

// The surfaces with no `Client` (the mobile app, VS Code) draw each tab as two buttons: its title and its close mark.
function buttonRowOf($: EngineInterface, { Box, Button, Text }: Elements['terminal'], list: Tab[], isPicking: boolean, path: string, body: RenderElement) {
  const isInView = (one: string) => !isPicking && one === path
  return (
    <Box flexDirection="column">
      <Box>
        <Button key="pick" plain dimColor={!isPicking} onPress={() => pick($)}>
          <Text bold={isPicking}> + </Text>
        </Button>
        {list.map(tab => (
          <Box key={tab.path}>
            <Button key={tab.path} plain dimColor={!isInView(tab.path)} onPress={() => select($, tab.path)}>
              <Text bold={isInView(tab.path)}>{` ${tab.title} `}</Text>
            </Button>
            <Button key={`close ${tab.path}`} plain dimColor={!isInView(tab.path)} onPress={() => close($, tab.path)}>
              <Text>{CLOSE}</Text>
            </Button>
          </Box>
        ))}
      </Box>
      {body}
    </Box>
  )
}

// The tab row slides by whole tabs. The tab in `wanted` is in the row.
// When the number of tabs that fit changes (the pane gets narrower or wider), the tab in view comes into the row.
function slideRow(list: Tab[], fit: number, isPicking: boolean, path: string) {
  if (fit !== drawn.fit && !isPicking) drawn.wanted = path
  drawn.fit = fit
  const index = list.findIndex(one => one.path === drawn.wanted)
  if (index >= 0) drawn.first = Math.max(Math.min(drawn.first, index), index - fit + 1)
  drawn.first = Math.max(0, Math.min(drawn.first, list.length - fit))
}

// The mark of the keys is on a tab of the list, in the row. A mark on a closed tab goes to the tab in view,
// and a mark that the bar moved out of the row goes to the nearest tab in the row.
function markInRow(list: Tab[], path: string, fit: number) {
  const at = list.findIndex(one => one.path === keys.mark)
  const target = at >= 0 ? at : list.findIndex(one => one.path === path)
  keys.mark = target < 0 ? SELECTOR : (list[Math.max(drawn.first, Math.min(drawn.first + fit - 1, target))] as Tab).path
}

// A hidden stop of the ring: a Button in the docked pane, where the mod hears the keys of the pane,
// and a Client that hears the keys in the full window, where Claude Code sends them to no hook.
// The ring starts on the tab row when the pane takes the keyboard (a click, the focus chord, the full window).
// The ring goes through the stops in the order of the drawing: the tab row, the search field, the rows. So the stop of
// the rows is drawn after the selector, and the stop `search` stays in the place of the field while the ring is on it.
function stopOf({ Button, Client }: Elements['terminal'], isFull: boolean, name: string) {
  const autoFocus = name === 'keys-tabs' ? true : undefined
  return isFull ? (
    <Client key={name} module="./keys.tsx" props={{ handled: handledKeys.get(name) ?? 0 }} width={1} height={1} autoFocus={autoFocus} />
  ) : (
    <Button key={name} plain autoFocus={autoFocus} onPress={() => undefined}>
      {name}
    </Button>
  )
}

// The blank cells between the values of a row of the plan table: a Text of spaces with a color, as in the band. Claude
// Code moves the cursor over spaces with no style, and a terminal such as herdr then draws the strikethrough of the text
// before them over those cells. A space with a color is drawn, and the strikethrough ends before it.
const GAP = 'subtle'

// The blank cells that a growing Box leaves after a value, at most `count`, on 1 line.
function blankOf({ Box, Text }: Elements['terminal'], count: number) {
  return (
    <Box key="blank" flexGrow={1} width={0} height={1} overflow="hidden">
      <Text color={GAP}>{' '.repeat(count)}</Text>
    </Box>
  )
}

type Style = { color?: 'success' | 'warning'; bold?: boolean; strikethrough?: boolean; dimColor?: boolean }

// A line of the plan table in the columns of the band: the mark, the task, the agent, and the model. 1 cell is before
// the agent column and before the model column. A value that is too long ends with …. The style is only on the values.
function tableLineOf(els: Elements['terminal'], key: string, mark: RenderElement, values: [string, string, string], style: Style, widths: { agent: number; model: number }, width: number) {
  const { Box, Text } = els
  const [text, agent, model] = values
  const column = (name: string, value: string, columns: number) =>
    columns === 0 ? null : (
      <Box key={name} flexShrink={0} width={columns + 1}>
        <Text color={GAP}> </Text>
        <Text wrap="truncate" {...style}>{value}</Text>
        {blankOf(els, columns)}
      </Box>
    )
  return (
    <Box key={key} width={width}>
      {mark}
      <Box key="text" flexGrow={1} width={0}>
        <Text wrap="truncate" {...style}>{text}</Text>
        {blankOf(els, width)}
      </Box>
      {column('agent', agent, widths.agent)}
      {column('model', model, widths.model)}
    </Box>
  )
}

// The plan table: a dim header row, then one row for each task line, with the marks and styles of the band. The widths
// of the columns come from all rows, with the cap of the band: half of the width of the table.
function tableOf(els: Elements['terminal'], rows: Row[], width: number) {
  const { Text } = els
  const widths = columnsOf(rows, width)
  const header = tableLineOf(els, 'header', <Text key="mark">{'  '}</Text>, ['Task', 'Agent', 'Model'], { dimColor: true }, widths, width)
  return [
    header,
    ...rows.map((row, at) => {
      const { glyph, color, bold, strikethrough } = MARKS[row.mark]
      const mark = (
        <Text key="mark" bold={bold}>
          {'  '.repeat(row.level)}
          <Text color={color} bold={bold}>{glyph}</Text>{' '}
        </Text>
      )
      return tableLineOf(els, `task ${at}`, mark, [row.text, row.agent, row.model], { color, bold, strikethrough }, widths, width)
    }),
  ]
}

// A part of the drawing of a document: what it draws, the empty rows above it, and for a section of the source, its
// first line and its heading.
export type Piece = { draw: (id: string) => Promise<RenderElement> | RenderElement[]; gap: number; line?: number; heading?: string }

// The sections of `lines` as parts. `lineOf` gives the line of the source of a line of `lines`. The first part has `above`
// empty rows above it. The drawing has one empty row between two parts, and none above a tight heading. A section of blank
// lines draws nothing, so it is no part.
function sectionPieces(lines: string[], lineOf: (at: number) => number, above: number, draw: (text: string, id: string) => Promise<RenderElement>) {
  const pieces: Piece[] = []
  sectionsOf(lines, codeLinesOf(lines)).forEach((one, at, all) => {
    const text = lines.slice(one.start, all[at + 1]?.start ?? lines.length).join('\n')
    if (text.trim() === '') return
    const gap = pieces.length === 0 ? above : one.isTight ? 0 : 1
    pieces.push({ draw: id => draw(text, id), gap, line: lineOf(one.start), ...(one.heading === undefined ? {} : { heading: one.heading }) })
  })
  return pieces
}

// The parts of a document of `width` columns, as the pane and the band draw them. The mod `mermaid-render` draws the text,
// so that Mermaid has one renderer. A tab whose title starts with "Plan: " draws the `## Tasks` section of its plan as a
// table: the text up to the heading `## Tasks`, the table, the other lines of the section, then the text after the
// section, with one empty row between these four. Each heading section is a part. The rows are the rows of one drawing of
// the whole text: mermaid-render has one empty row between two parts, and none above a tight heading. Claude Code refuses
// two parts with the same key in one tree, so each text has its own `id`: mermaid-render starts the key of each part with it.
export function piecesOf($: EngineInterface, els: Elements['terminal'], title: string, text: string, width: number) {
  const draw = (part: string, id: string) =>
    $.ui.render({ plugin: 'mermaid-render', component: 'document', props: { text: part, columns: width, id } })
  const parts = title.startsWith('Plan: ') ? planParts(text) : undefined
  return parts
    ? [
      ...sectionPieces(parts.before.split('\n'), at => at, 0, draw),
      { draw: () => tableOf(els, parts.rows, width), gap: 1 },
      // Each heading in the other lines of the section is a part, so that a place goes to it.
      ...sectionPieces(parts.rest.split('\n'), at => parts.restLines[at] as number, 1, draw),
      // A plan with parts has a section `## Tasks`.
      ...sectionPieces(parts.after.split('\n'), at => parts.end + at, 1, draw),
    ]
    : sectionPieces(text.split(/\r?\n/), at => at, 0, draw)
}

// The body of a document tab in the pane. The pane draws each heading section by itself, with a ruler, so that it knows
// the first row of each heading. The parts of the drawing go to `drawn.parts`.
// The ruler of each part is in the empty column left of the text, with the ruler of the pane. Claude Code does not draw
// the text under the region of a Client again while the document moves, so a ruler over the text kept old characters.
async function documentOf($: EngineInterface, els: Elements['terminal'], title: string, text: string, width: number) {
  const { Box, Client } = els
  const pieces = piecesOf($, els, title, text, width)
  drawn.parts = pieces.map(({ gap, line, heading }, at) => ({
    key: `ruler ${at}`, gap, ...(line === undefined ? {} : { line }), ...(heading === undefined ? {} : { heading }),
  }))
  const bodies = await Promise.all(pieces.map((one, at) => one.draw(`${at}-`)))
  return (
    <Box flexDirection="column">
      {pieces.map((one, at) => (
        <Box key={`part ${at}`} flexDirection="column" marginTop={one.gap}>
          {bodies[at]}
          <Box position="absolute" top={0} bottom={0} left={-1} width={1}>
            <Client key={(drawn.parts[at] as { key: string }).key} module="./ruler.tsx" width={1} height="100%" />
          </Box>
        </Box>
      ))}
    </Box>
  )
}

// The drawing of the pane: the tab row and its hidden stops, then the document or the selector, with the ruler and the
// scroll bar.
export async function drawPane($: EngineInterface, e: RenderInput<'Pane'>) {
  // The types give `Client` to the terminal and the desktop app. Each other surface draws an empty Box for it.
  const els = $.ui.resolve(e) as Elements['terminal']
  const { Box, Client, Text } = els
  // The pane lost the keyboard (Escape, a click in the chat): the keys are out of the tab row and the selector.
  if (!e.props.isFocused) keys.ring = ''
  const place = await placeNow($)
  const list = await readDocs($)
  const path = await readShown($)
  const doc = list.find(one => one.path === path)
  const text = (await readTexts($))[path]
  const isPicking = await isSelectorInView($, list)
  if (!isPicking && (!doc || text === undefined)) return <Text dimColor>No document.</Text>
  // A terminal that became too narrow for the dock moves the pane above the prompt. The documents go to the band, and
  // the mod seats the pane again after this draw (reseat).
  const isInline = e.props.placement === 'inline'
  drawn.isInline = isInline && e.viewport?.isFullscreen === true
  // On the main screen, Claude Code seats above the prompt also an open that nobody asked for, as at the start of a
  // continued conversation. The mod closes that pane after this draw, and the band shows the documents.
  // Each callback checks again the last draw: a draw in the dock before the callback keeps the pane.
  drawn.isUnasked = isInline && e.viewport?.isFullscreen === false && !drawn.isAsked
  if (drawn.isInline) {
    $.clock.after(0, () => reseat($))
    return <Box />
  }
  if (drawn.isUnasked) {
    $.clock.after(0, () => closeUnasked($))
    return <Box />
  }
  // The pane has its seat: the band draws the documents no more.
  if (band.hasDocuments) $.ui.invalidate('ui.render')
  // The scroll bar has the last column. One empty column is between the document and the bar.
  const width = e.props.bodyColumns - 3
  const { bodyRows } = e.props.scroll
  const { fit, room } = rowOf(list.length, width)
  const tabRows = tabRowsOf(list.length, fit)
  const viewRows = bodyRows - tabRows
  if (place === 'rows') await followSelectorRow($, viewRows)
  keys.isRowWanted = false
  drawn.parts = []
  const body = isPicking
    ? await selectorOf($, els, place, width, viewRows)
    : // The check above returns when the document has no text.
      await documentOf($, els, (doc as Tab).title, text as string, width)
  if (!isPicking) followTarget(path, text as string)
  // The last row that can be the first row in view. The document fits when this is 0.
  const last = Math.max(0, drawn.contentRows - viewRows)
  drawn.view = isPicking ? SELECTOR : path
  drawn.isDocked = e.props.placement === 'dock'
  drawn.rows = viewRows
  const rowCount = isPicking ? (await shownRows($)).length : 0
  const isSearchStop = keys.ring === SEARCH && !(isPicking && (await readChoices($)).length > 0)
  const isRowsStop = rowCount > 0 || keys.ring === 'keys-rows'
  // A document that became shorter shows its last rows.
  const top = Math.min(tops.get(drawn.view) ?? 0, last)
  if (e.surface !== 'terminal' && e.surface !== 'desktop') return buttonRowOf($, els, list, isPicking, path, body)
  slideRow(list, fit, isPicking, path)
  if (place === 'tabs' && keys.mark !== SELECTOR) markInRow(list, path, fit)
  const isFull = e.props.placement === 'full'
  return (
    <Box flexDirection="column" paddingRight={2}>
      <Box height={tabRows} paddingLeft={1}>
        <Client
          key="tab-row"
          module="./tabs.tsx"
          props={{
            tabs: list.slice(drawn.first, drawn.first + fit),
            first: drawn.first,
            count: list.length,
            room,
            columns: width,
            view: drawn.view,
            mark: place === 'tabs' && keys.isMarkShown ? keys.mark : '',
            drags: keys.drags,
          }}
          width={width}
          height={tabRows}
        />
        {e.surface === 'terminal' && (
          <Box position="absolute" top={0} left={0} width={0} height={1} overflow="hidden">
            {stopOf(els, isFull, 'keys-tabs')}
          </Box>
        )}
      </Box>
      {/* This Box cuts the document at the rows of the pane. The document moves up in it. */}
      <Box flexDirection="column" overflow="hidden" height={last > 0 ? viewRows : undefined}>
        {/* One empty column keeps the document, and the border of a diagram, away from the line of the dock. */}
        <Box flexDirection="column" flexShrink={0} marginTop={0 - top} paddingLeft={1}>
          {body}
          <Box position="absolute" top={0} bottom={0} left={0} width={1}>
            <Client key="pane-ruler" module="./ruler.tsx" width={1} height="100%" />
          </Box>
        </Box>
      </Box>
      {e.surface === 'terminal' && (isSearchStop || isRowsStop) && (
        <Box position="absolute" top={0} left={0} width={0} height={1} overflow="hidden">
          {isSearchStop && stopOf(els, isFull, SEARCH)}
          {isRowsStop && stopOf(els, isFull, 'keys-rows')}
        </Box>
      )}
      {/* Claude Code sends an arrow key as a scroll step only when the pane has more rows than the window. */}
      {last > 0 && <Box height={1} />}
      {/* The scroll bar is beside the document, below the tab area. */}
      {last > 0 && (
        <Box position="absolute" top={tabRows} right={0} width={1}>
          <Client key="pane-bar" module="./bar.tsx" props={{ top, viewRows, contentRows: drawn.contentRows, barRows: viewRows }} width={1} height={viewRows} />
        </Box>
      )}
    </Box>
  )
}

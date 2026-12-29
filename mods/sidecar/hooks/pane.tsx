import type { Args, Elements, EngineInterface, RenderElement, RenderInput } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { fileOf, lastTopOf, pageOf, ROW_LINES, rowInViewOf, rowTopOf, SELECTOR_COLUMNS } from './helpers'
import {
  drawn, handledKeys, keys, moveView, partRows, readChoices, readDocs, readShown, readTexts, search, SEARCH, SELECTOR, changeTarget, tops,
} from './state'
import { choose, close, closeUnasked, followTarget, isSelectorInView, openVersion, pick, reseat, see, selectTab, shownRows } from './actions'
import { drag, endPress, key, openFirst, placeNow, pressTab, takeKeys } from './focus'
import { documentParts, planTableOf, PLUS, tabLinesOf, UNREAD_COLOR, versionLineOf } from './list'
import { GROUP_LABELS, LABELS } from './replies'
import type { Row, TabCell, TableLine } from './list'
import { rowCells } from './table'

// The pane of the sidecar part: its drawing with its Client elements, and the posts of those elements.

// The background of each second row of the selector, and of the row under the pointer.
const TINT = '#2b2640'
const HIGHLIGHT = '#3d3558'

// The data of a post of a module of the pane.
type Post = { rows?: unknown; top?: unknown; press?: unknown; path?: unknown; keys?: unknown; move?: unknown; line?: unknown; column?: unknown; drag?: unknown }

// A press on a row of the selector opens its document. As after a press on the tab row: the keys are on what the work
// put in view, with no mark.
async function pickPost($: EngineInterface, path: string) {
  await takeKeys($)
  await choose($, path)
  await endPress($, true)
}

// The tab row: a drag moved a tab, or a press on a part of a tab.
async function tabRowPost($: EngineInterface, data: Post) {
  if (typeof data.move === 'string' && typeof data.line === 'number' && typeof data.column === 'number' && typeof data.drag === 'number') {
    await drag($, data.move, { line: data.line, column: data.column }, data.drag)
  }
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
  // Each post is from the person, but not the post of a ruler.
  if (typeof data.rows !== 'number') await see($)
  if (e.element.startsWith('pick ')) await pickPost($, e.element.slice('pick '.length))
  else if (e.element === 'tab-row') await tabRowPost($, data)
  else if ((e.element === 'keys-tabs' || e.element === 'keys-rows' || e.element === SEARCH) && Array.isArray(data.keys)) await keysPost($, e.element, data.keys)
  else if (e.element === 'pane-ruler' && typeof data.rows === 'number') drawn.contentRows = data.rows
  else if (e.element.startsWith('ruler ') && typeof data.rows === 'number') partRows.set(e.element, data.rows)
  else if (e.element === 'pane-bar' && typeof data.top === 'number') {
    tops.set(drawn.view, data.top)
    changeTarget({ kind: 'end' })
  }
  else return {}
  $.ui.invalidate('ui.render')
  return {}
}

// With the keys in the rows of the selector: the row that the keys chose comes completely into view. After a scroll
// (a page key, the wheel, the bar), the chosen row is a row that is completely in view: the first one when the chosen
// row went out above, the last one when it went out below.
async function followSelectorRow($: EngineInterface, viewRows: number) {
  // The first row in view is from before the read of the rows: a wheel move down and back during the read keeps the chosen row.
  const before = tops.get(SELECTOR) ?? 0
  const rows = await shownRows($)
  const openCount = rows.filter(one => one.isOpen).length
  const top = keys.isRowWanted ? rowTopOf(before, keys.row, viewRows, openCount) : before
  if (keys.isRowWanted) tops.set(SELECTOR, top)
  keys.row = rowInViewOf(rows.length, top, viewRows, keys.row, openCount)
}

// The selector: a search field above a table of the documents of the project, the open tabs first, with a name above each of
// the two groups. A press on a row opens it. An unread document has the color of its tab. Each document has 3 lines. A long text continues on the next line, and Claude Code cuts it with "…" after
// 3 lines. The row that the keys chose has the highlight of the pointer. Each change of the search text keeps the rows
// that match it; with no such row, "No documents match your search" is in the center below the field.
// With no document, "No documents" is in the center of the area below the tab area, with no field.
async function selectorOf($: EngineInterface, { Box, Client, Input, Text }: Elements['terminal'], place: string, width: number, viewRows: number) {
  if ((await readChoices($)).length === 0) {
    return (
      <Box width={width} height={viewRows} justifyContent="center" alignItems="center">
        <Text dimColor>{LABELS.noDocuments}</Text>
      </Box>
    )
  }
  const rows = await shownRows($)
  const field = (
    <Input
      key={SEARCH}
      label={LABELS.search}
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
        <Box width={width} height={Math.max(0, viewRows - 1)} justifyContent="center" alignItems="center">
          <Text dimColor>{LABELS.noMatch}</Text>
        </Box>
      </Box>
    )
  }
  const openCount = rows.filter(one => one.isOpen).length
  return (
    <Box flexDirection="column">
      {field}
      <Box columnGap={SELECTOR_COLUMNS.gap}>
        <Box width={`${SELECTOR_COLUMNS.titleShare}%`} flexShrink={0}><Text dimColor>{LABELS.columns[0]}</Text></Box>
        <Box flexGrow={1} flexShrink={1}><Text dimColor>{LABELS.columns[1]}</Text></Box>
        <Box width={SELECTOR_COLUMNS.date} flexShrink={0}><Text dimColor>{LABELS.columns[2]}</Text></Box>
      </Box>
      <Text dimColor>{'─'.repeat(width - 1)}</Text>
      {rows.flatMap((one, index) => [
        index === 0 || index === openCount ? <Text key={`group ${one.isOpen}`} dimColor>{one.isOpen ? GROUP_LABELS.open : GROUP_LABELS.closed}</Text> : null,
        <Box
          key={one.path}
          height={ROW_LINES}
          columnGap={SELECTOR_COLUMNS.gap}
          backgroundColor={place === 'rows' && index === keys.row ? HIGHLIGHT : index % 2 === 1 ? TINT : undefined}
          hover={{ backgroundColor: HIGHLIGHT }}
        >
          <Box width={`${SELECTOR_COLUMNS.titleShare}%`} flexShrink={0}><Text maxLines={ROW_LINES} bold={one.isUnread} color={one.isUnread ? UNREAD_COLOR.claude : undefined}>{one.cells[0]}</Text></Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text maxLines={ROW_LINES}>{one.cells[1]}</Text>
          </Box>
          <Box width={SELECTOR_COLUMNS.date} flexShrink={0}><Text>{one.cells[2]}</Text></Box>
          <Box position="absolute" top={0} bottom={0} left={0} right={0}>
            <Client key={`pick ${one.path}`} module="./pick.tsx" width="100%" height="100%" />
          </Box>
        </Box>,
      ])}
    </Box>
  )
}

// The line above the text of a document with versions before it: the version that shows, and a link to each version that
// `versionLineOf` gives. A link keeps its key when the version changes, so the ring stays on it.
function versionRowOf($: EngineInterface, { Box, Button, Text }: Elements['terminal'], doc: Tab) {
  const line = versionLineOf(doc)
  return line && (
    <Box height={1} overflow="hidden">
      <Text dimColor>{line.text}</Text>
      {line.links.map(({ label, path }, at) => (
        <Box key={`link ${at}`} flexShrink={0} marginLeft={2}>
          <Button key={`version ${at}`} plain label={label} onPress={() => openVersion($, doc.path, path)}>
            <Text underline>{label}</Text>
          </Button>
        </Box>
      ))}
    </Box>
  )
}

// The surfaces with no `Client` (the mobile app, VS Code) draw each tab as a button for its title, and the tab in view also
// as a button for its close mark. The surface breaks the row into lines.
function buttonRowOf($: EngineInterface, { Box, Button, Text }: Elements['terminal'], tabs: TabCell[], doc: Tab | undefined, body: RenderElement) {
  const press = async (path: string) => {
    await see($)
    if (path === PLUS) await pick($)
    else await selectTab($, path)
  }
  return (
    <Box flexDirection="column">
      <Box flexWrap="wrap">
        {tabs.map(({ path, isView, isUnread, pieces }) => (
          <Box key={path}>
            {pieces.map(({ kind, text }) => {
              if (kind === 'line') return null
              if (kind === 'close') {
                return (
                  <Button key={`close ${path}`} plain onPress={() => close($, path)}>
                    <Text>{text.trim()}</Text>
                  </Button>
                )
              }
              return (
                <Button key={path === PLUS ? 'pick' : path} plain dimColor={!isView && !isUnread} onPress={() => press(path)}>
                  <Text bold={isView || isUnread} color={isUnread ? UNREAD_COLOR.claude : undefined}>{text}</Text>
                </Button>
              )
            })}
          </Box>
        ))}
      </Box>
      {doc && versionRowOf($, { Box, Button, Text } as Elements['terminal'], doc)}
      {body}
    </Box>
  )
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

// The plan table: a dim header row, then one row for each task line, with the marks and styles of the band
// (`rowCells` of table.tsx). The widths of the columns come from the header and all rows, with the rules of the band
// (`columnsOf` of list.ts).
function tableOf(els: Elements['terminal'], rows: Row[], width: number) {
  const { Box } = els
  const { widths, header, lines } = planTableOf(rows, width)
  const line = (key: string, one: TableLine) => <Box key={key} width={width}>{rowCells(els, one, widths, width)}</Box>
  return [line('header', header), ...lines.map((one, at) => line(`task ${at}`, one))]
}

// A part of the drawing of a document: what it draws, the empty rows above it, and for a section of the source, its
// first line and its heading.
type Piece = { draw: (id: string) => Promise<RenderElement> | RenderElement[]; gap: number; line?: number; heading?: string }

// The parts of a document of `width` columns (`documentParts`). The mod
// `mermaid-render` draws the text, so that Mermaid has one renderer. The rows are the rows of one drawing of the whole text:
// mermaid-render has one empty row between two parts, and none above a tight heading. Claude Code refuses two parts with
// the same key in one tree, so each text has its own `id`: mermaid-render starts the key of each part with it.
function piecesOf($: EngineInterface, els: Elements['terminal'], title: string, text: string, width: number) {
  const draw = (part: string, id: string) =>
    $.ui.render({ plugin: 'mermaid-render', component: 'document', props: { text: part, columns: width, id } })
  return documentParts(title, text).map((part): Piece =>
    part.kind === 'table'
      ? { draw: () => tableOf(els, part.rows, width), gap: part.gap }
      : { draw: id => draw(part.text, id), gap: part.gap, line: part.line, ...(part.heading === undefined ? {} : { heading: part.heading }) },
  )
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

// The drawing of the pane: the tab row and its hidden stops, the line of the versions, then the document or the selector, with
// the ruler and the scroll bar.
export async function drawPane($: EngineInterface, e: RenderInput<'Pane'>) {
  // The types give `Client` to the terminal and the desktop app. Each other surface draws an empty Box for it.
  const els = $.ui.resolve(e) as Elements['terminal']
  const { Box, Client, Text } = els
  // The pane lost the keyboard (Escape, a click in the chat): the keys are out of the tab row and the selector.
  if (!e.props.isFocused) keys.ring = ''
  const place = await placeNow($)
  const list = await readDocs($)
  const shown = await readShown($)
  // A new version takes the tab of the version before it. A draw between the write of the tabs and the write of the tab in view
  // finds the tab by that version, and keeps the tab row and its stops.
  const doc = list.find(one => one.path === shown) ?? list.find(one => one.versions?.includes(shown))
  const text = doc && (await readTexts($))[fileOf(doc)]
  const isPicking = await isSelectorInView($, list)
  if (!isPicking && (!doc || text === undefined)) return <Text dimColor>{LABELS.noDocument}</Text>
  const path = doc?.path ?? ''
  // A terminal that became too narrow for the dock moves the pane above the prompt. The mod seats the pane
  // again after this draw (reseat).
  const isInline = e.props.placement === 'inline'
  drawn.isInline = isInline && e.viewport?.isFullscreen === true
  // On the main screen, Claude Code seats above the prompt also an open that nobody asked for, as at the start of a
  // continued conversation. The mod closes that pane after this draw.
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
  // The scroll bar has the last column. One empty column is between the document and the bar.
  const width = e.props.bodyColumns - 3
  const lines = tabLinesOf(list, isPicking ? PLUS : path, width)
  const versions = isPicking || !doc ? undefined : versionRowOf($, els, doc)
  const headRows = lines.length + (versions ? 1 : 0)
  const viewRows = Math.max(0, e.props.scroll.bodyRows - headRows)
  if (place === 'rows') await followSelectorRow($, viewRows)
  keys.isRowWanted = false
  drawn.parts = []
  const body = isPicking
    ? await selectorOf($, els, place, width, viewRows)
    : // The check above returns when the document has no text.
      await documentOf($, els, (doc as Tab).title, text as string, width)
  if (!isPicking) followTarget(path, text as string)
  // The last row that can be the first row in view. The document fits when this is 0.
  const last = lastTopOf(drawn.contentRows, viewRows)
  drawn.view = isPicking ? SELECTOR : path
  drawn.text = text ?? ''
  drawn.isDocked = e.props.placement === 'dock'
  drawn.headRows = headRows
  drawn.rows = viewRows
  drawn.width = width
  const rowCount = isPicking ? (await shownRows($)).length : 0
  const isSearchStop = keys.ring === SEARCH && !(isPicking && (await readChoices($)).length > 0)
  const isRowsStop = rowCount > 0 || keys.ring === 'keys-rows'
  // A document that became shorter shows its last rows.
  const top = Math.min(tops.get(drawn.view) ?? 0, last)
  if (e.surface !== 'terminal' && e.surface !== 'desktop') return buttonRowOf($, els, lines.flat(), isPicking ? undefined : doc, body)
  // A mark on a closed tab goes to the tab in view.
  if (place === 'tabs' && keys.mark !== SELECTOR && !list.some(one => one.path === keys.mark)) keys.mark = path || SELECTOR
  const isFull = e.props.placement === 'full'
  return (
    <Box flexDirection="column" paddingRight={2}>
      <Box height={lines.length} paddingLeft={1}>
        <Client
          key="tab-row"
          module="./tabs.tsx"
          props={{ lines, unread: UNREAD_COLOR.claude, mark: place === 'tabs' && keys.isMarkShown ? keys.mark : '', drags: keys.drags }}
          width={width}
          height={lines.length}
        />
        {e.surface === 'terminal' && (
          <Box position="absolute" top={0} left={0} width={0} height={1} overflow="hidden">
            {stopOf(els, isFull, 'keys-tabs')}
          </Box>
        )}
      </Box>
      {versions && <Box height={1} paddingLeft={1}>{versions}</Box>}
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
      {/* The scroll bar is beside the document, below the tab row and the line of the versions. */}
      {last > 0 && (
        <Box position="absolute" top={headRows} right={0} width={1}>
          <Client key="pane-bar" module="./bar.tsx" props={{ top, viewRows, contentRows: drawn.contentRows, barRows: viewRows }} width={1} height={viewRows} />
        </Box>
      )}
    </Box>
  )
}

import { expect } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

// The helpers of the tests. The test kit loads this file and does not run it as a test file.

// The transcript of the session, and the scratchpad directory and the band folder of the band tests.
export const TRANSCRIPT = '/home/u/.claude/projects/-home-u-app/s1.jsonl'
export const DIR = '/tmp/claude-1000/s/111111111111/scratchpad'
export const BAND = `${DIR}/band`

// The files of a test: a text is a file, a kind is an entry of that kind (the band folder lists it).
export type Entry = string | { kind: 'dir' | 'other'; text?: string }

// On Windows the engine gives a hook the path in the form of the system: a drive and backslashes, as C:\\tmp\\a.
// The stand-in compares that path in the form of the test paths. A path with no drive stays as it is,
// so a wrong separator from the mod still fails on Linux and macOS.
export function normal(path: string) {
  return /^[A-Za-z]:\\/.test(path) ? path.slice(2).replaceAll('\\', '/') : path
}

// Stands for Claude Code, for the two parts of the mod, and for the mod mermaid-render. Records what the mod asked of each.
// Each test file adds the read of a file and the clock: the document tests find a file by its name, the band tests by its path.
// `scratchpad` is the scratchpad directory of the session, or none. `isPlaced` is whether Claude Code places an open pane.
export function standIn(on: On, files: Record<string, Entry>, { scratchpad, isPlaced = true }: { scratchpad?: string; isPlaced?: boolean } = {}) {
  const seen = {
    opens: [] as unknown[], columns: [] as number[], reads: [] as string[],
    // The reason of an open that Claude Code does not place.
    reason: 'the terminal is narrow',
    // The time of the next show, and the environment of the process.
    now: new Date(2026, 11, 3, 14, 57).getTime(), env: { HOME: '/home/u' } as Record<string, string | undefined>,
    store: {} as Record<string, { value: unknown; version: number }>,
    transcript: TRANSCRIPT,
    // What a different session does between a read and a write of this session.
    race: () => {},
    // The answer of Claude Code to a move of the ring: a `deny` reason, or none.
    ringDeny: undefined as string | undefined,
    // What Claude Code does while the mod reads a file.
    duringRead: async () => {},
    // The entry of the pane in `$.ui.panes()`: an open puts it there (placed or waiting for room), a close takes it away.
    pane: undefined as { isPlaced: boolean; isShown: boolean } | undefined,
    // What the test does at a close of the pane.
    onClose: (_: unknown) => {},
    // What Claude Code does while mermaid-render draws the document.
    duringDraw: async () => {},
    // What Claude Code does while it opens the pane (a press asks for the keyboard).
    duringOpen: async () => {},
    // The scratchpad directory of the session, the files, the folders, and the count of the lists of a folder.
    scratchpad,
    files,
    folders: new Set([BAND]),
    lists: 0,
    // Files whose read fails.
    failing: new Set<string>(),
    // Each write and remove of a file.
    changes: [] as string[],
    // A list of the first band folder waits for this promise.
    hold: undefined as Promise<void> | undefined,
    reached: () => {},
    // The reason of a refusal of the store, or none.
    storeDeny: undefined as string | undefined,
    // The specs of the tools that the mod registered, by name.
    tools: {} as Record<string, Record<string, unknown>>,
  }
  on('session.info', () => ({
    value: { transcriptPath: seen.transcript, ...(seen.scratchpad ? { scratchpadDir: seen.scratchpad } : {}) },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // The kit cannot answer { id }: the stand-in answers each load as a load that Claude Code refused.
  // The hooks of the mod run after it all the same.
  on('session.load', () => ({ skip: 'the test binds no conversation' }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'Intro.', scope: 'shared' as const }] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => {
    seen.tools[e.name] = e as never
    return { value: { tool: e.name } }
  })
  // A folder lists its files. With no scratchpad, the band part lists the folder '', which is not a folder.
  on('fs.list', async (_, e) => {
    const path = normal(e.path)
    seen.lists += 1
    if (seen.hold && path === BAND) {
      seen.reached()
      await seen.hold
    }
    if (!seen.folders.has(path)) return { deny: `ENOENT: no such file or directory, scandir '${e.path}'` }
    const prefix = `${path}/`
    const value = Object.entries(seen.files)
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
      .map(([path, entry]) => {
        const name = path.slice(prefix.length)
        if (typeof entry === 'string') return { name, kind: 'file' as const, size: entry.length, mtimeMs: 1, isLink: false }
        return { name, kind: entry.kind, size: 0, mtimeMs: 0, isLink: entry.kind === 'other' }
      })
    return { value }
  })
  on('fs.write', (_, e) => {
    seen.changes.push(`write ${normal(e.path)}`)
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    seen.changes.push(`remove ${normal(e.path)}`)
    return { value: undefined }
  })
  on('ui.focus', () => {
    return seen.ringDeny === undefined ? {} : { deny: seen.ringDeny }
  })
  on('ui.panes', () => ({ value: seen.pane ? [{ id: 'sidecar', title: 'Sidecar', isFocused: false, ...seen.pane }] : [] }))
  on('ui.close', (_, e) => {
    seen.pane = undefined
    seen.onClose(e)
    return { value: undefined }
  })
  on('ui.open', async (_, e) => {
    seen.opens.push(e)
    await seen.duringOpen()
    // An open of a pane that Claude Code holds neither places it nor brings it to the front.
    seen.pane ??= { isPlaced, isShown: isPlaced }
    return { value: isPlaced ? { isPlaced: true } : { isPlaced: false, reason: seen.reason } }
  })
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, async ($, e) => {
    const { Markdown } = $.ui.resolve(e)
    await seen.duringDraw()
    seen.columns.push(e.props.columns)
    return <Markdown text={e.props.text} />
  })
  on('tool.call', () => ({ result: {} }))
  on('env.get', (_, e) => ({ value: seen.env[e.name] }))
  // The store on disk that the sessions of the person share.
  on('store.get', (_, e) => {
    if (seen.storeDeny !== undefined) return { deny: seen.storeDeny }
    const held = seen.store[e.key] ?? { value: undefined, version: 0 }
    return e.isVersioned ? held : { value: held.value }
  })
  on('store.set', (_, e) => {
    seen.race()
    const version = seen.store[e.key]?.version ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    seen.store[e.key] = { value: e.value, version: version + 1 }
    return { value: { isSet: true, version: version + 1 } }
  })
  return seen
}

// The helpers of the tests of the sidecar part.

export const FOLDER = '/home/u/.claude/sidecar/-home-u-app'
export const PLAN = `${FOLDER}/plan.md`
export const NOTES = `${FOLDER}/notes.md`
export const SHOW = 'mcp__sidecar__show'

export function pane(bodyColumns: number) {
  return {
    plugin: 'sidecar', surface: 'terminal', component: 'Pane', requestId: 'sidecar',
    props: {
      title: 'Sidecar', isFocused: false, bodyColumns, placement: 'dock',
      scroll: { offset: 0, bodyRows: 18 }, view: {},
    },
  } as const
}

// The model calls the tool.
export function show($: Engine, path: string, title: string) {
  return $.tool.run({ tool: SHOW, tool_use_id: 'call', path, title })
}

// The person types the command in a terminal of this width.
export function command(columns: number) {
  return {
    command: 'sidecar', args: '', origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns },
  } as const
}

// The engine can give `fs.read` a path in the form of the operating system.
export function nameOf(path: string) {
  return path.replace(/^.*[\\/]/, '')
}

// Stands for the engine and for the mod mermaid-render: the shared stand-in with no scratchpad, the read of a file, and the clock.
// With `hasMockClock`, the test's `mock.clock` answers the clock.
export function engine(on: On, files: Record<string, string>, isPlaced = true, hasMockClock = false) {
  const seen = standIn(on, files, { isPlaced })
  on('fs.read', async (_, e) => {
    const path = Object.keys(files).find(one => nameOf(one) === nameOf(e.path)) ?? e.path
    seen.reads.push(path)
    await seen.duringRead()
    const text = files[path]
    return text === undefined ? { deny: 'no such file' } : { value: text }
  })
  if (hasMockClock) return seen
  on('clock.now', () => ({ value: seen.now }))
  // A test moves no time, so the timer of the band never comes due.
  on('clock.every', () => ({ deny: 'the test moves no time' }))
  return seen
}

export type Drawn = { type: string; props?: Record<string, unknown>; hover?: unknown; children?: Drawn[] }
export type Mount = { drawn: () => Promise<unknown>; find: (query: never) => Promise<unknown> }

// The parts of the pane: the tab row, then the Box that cuts the document, with the document in it.
export async function partsOf(ui: Mount) {
  const [tabRow, cut, ...rest] = ((await ui.drawn()) as Drawn).children ?? []
  return { tabRow, cut, document: cut?.children?.[0], rest }
}

// The first row of the document that is in view.
export async function topOf(ui: Mount) {
  return 0 - Number((await partsOf(ui)).document?.props?.marginTop)
}

// One drawn part of a line of the tab row: its first column, its text, its columns, and the props of its text.
// A Box with a width is one part of that width: Claude Code cuts the text in it. Each other character is one column,
// as each border character is.
export type Part = { x: number; text: string; width: number; isBox: boolean; props: Record<string, unknown> }
export function textOf(node: Drawn | string): string {
  return typeof node === 'string' ? node : (node.children ?? []).map(child => textOf(child as Drawn | string)).join('')
}
export function partsOfLine(line: Drawn) {
  const parts: Part[] = []
  let x = 0
  const walk = (node: Drawn | string, props: Record<string, unknown>) => {
    if (typeof node === 'string') {
      parts.push({ x, text: node, width: [...node].length, isBox: false, props })
      x += [...node].length
      return
    }
    if (node.type === 'Box' && typeof node.props?.width === 'number') {
      const text = (node.children?.[0] ?? {}) as Drawn
      parts.push({ x, text: textOf(node), width: node.props.width, isBox: true, props: text.props ?? {} })
      x += node.props.width
      return
    }
    if (node.type === 'Box' && typeof node.props?.height === 'number' && !node.children?.length) return
    for (const child of node.children ?? []) walk(child as Drawn | string, node.type === 'Text' ? node.props ?? {} : props)
  }
  walk(line, {})
  return { parts, columns: x }
}

// The lines of the tab row as drawn: the bar when the tabs do not fit, the top borders, the titles, the bottom borders.
export async function linesOf(ui: { find: (query: { type: string; in: string }) => Promise<unknown> }) {
  const root = (await ui.find({ type: 'Box', in: 'tab-row' })) as Drawn
  return (root.children ?? []).map(line => partsOfLine(line as Drawn))
}

// The line of the titles, the line with the "+" sign, and its row in the tab row.
export async function titlesOf(ui: Mount) {
  const lines = await linesOf(ui as never)
  const y = lines.findIndex(line => line.parts.some(part => part.text === '+'))
  return { y, titles: lines[y] }
}

// The marks of the tabs from the left: "+", each title, and each close mark.
export async function labelsOf(ui: Mount) {
  const { titles } = await titlesOf(ui)
  return (titles?.parts ?? []).filter(part => part.isBox || /^(\+|✕)$/.test(part.text)).map(part => part.text.trim())
}

// A press with the left button at a column of the line of the titles.
export async function pressAt(ui: Mount, x: number, y: number) {
  const pointer = (ui as unknown as { pointer: (e: object) => Promise<void> }).pointer
  await pointer({ type: 'down', x, y, button: 'left', in: 'tab-row' })
  await pointer({ type: 'up', x, y, button: 'left', in: 'tab-row' })
}

// A press on the "+" tab ('pick'), on the title of a tab (its path), or on its close mark ('close ' and its path),
// at the column where the tab row draws it.
export async function press(ui: Mount, key: string) {
  const { y, titles } = await titlesOf(ui)
  const parts = titles?.parts ?? []
  const row = (await (ui as never as { find: (query: object) => Promise<Drawn> }).find({ type: 'Client', key: 'tab-row' }))
  const tabs = ((row.props?.props ?? {}) as { tabs: { path: string }[] }).tabs
  if (key === 'pick') return pressAt(ui, (parts.find(part => part.text === '+') as Part).x, y)
  const index = tabs.findIndex(tab => tab.path === key.replace(/^close /, ''))
  if (index < 0) throw new Error(`no tab in the row for ${key}`)
  const title = parts.filter(part => part.isBox)[index] as Part
  if (!key.startsWith('close ')) return pressAt(ui, title.x, y)
  return pressAt(ui, (parts.find(part => part.x > title.x && part.text === '✕') as Part).x, y)
}

// The pane with a window of 18 rows, after the ruler measured a document of `rows` rows.
// With all tabs in view, the tab row uses 3 lines. The document has the other 15 rows.
export async function measured($: Engine, rows: number) {
  const ui = await $.ui.mount(pane(60))
  await ui.post({ rows }, { in: 'pane-ruler' })
  return ui
}

// The wheel or a scroll key asks Claude Code to move the window of the pane by `by` rows.
// A document that does not fit gives the pane 19 rows. Only the wheel gives the cell of the pointer.
export function scroll($: Engine, by: number, from: 'wheel' | 'key' = 'wheel') {
  return $.ui.scroll({
    component: 'Pane', requestId: 'sidecar', offset: by > 0 ? 1 : 0, by, bodyRows: 18, contentRows: 19,
    origin: { kind: 'person' }, ...(from === 'wheel' ? { pointer: { row: 10, column: 5 } } : {}),
  })
}

export const START = { cwd: '/home/u/app', surface: 'terminal', isInteractive: true } as const


export const THIRD = `${FOLDER}/third.md`

// The title of the tab in view: its title is bold.
export async function inView(ui: { findAll: (query: { type: string; in: string }) => Promise<{ text: string; props?: Record<string, unknown> }[]> }) {
  return (await ui.findAll({ type: 'Text', in: 'tab-row' })).filter(one => one.props?.bold === true).map(one => one.text.trim())
}

// Records each write of the mod that Claude Code keeps with the conversation, by key.
export function kept(on: On) {
  const values: Record<string, unknown> = {}
  on('state.set', ($, e, next) => {
    if (e.lasts === 'transcript') values[e.key] = e.value
    else delete values[e.key]
    return next(e)
  })
  return values
}

// A continued conversation: Claude Code gives back the kept values, then raises `session.start`.
// The test makes the values with the tool, and `closed` gives back a pane that the person closed.
export function resumable(on: On) {
  const toasts: unknown[] = []
  const restored = { closed: false }
  on('ui.toast', (_, e) => {
    toasts.push(e)
    return { value: undefined }
  })
  on('state.get', ($, e, next) => {
    if (!restored.closed || e.plugin !== 'sidecar' || e.key !== 'open') return next(e)
    restored.closed = false
    return { value: { value: false, version: 1 } }
  })
  return { toasts, restored }
}

// The rows of the selector, from the top: the text of each column, and the background of the row.
export async function rowsOf(ui: Mount) {
  const rows: { cells: string[]; background: unknown; hover: unknown }[] = []
  const textOf = (node: Drawn | string): string =>
    typeof node === 'string' ? node : (node.children ?? []).map(child => textOf(child as Drawn | string)).join('')
  const walk = (node: Drawn | string) => {
    if (typeof node === 'string') return
    const kids = (node.children ?? []) as (Drawn | string)[]
    const isRow = kids.some(kid => typeof kid !== 'string' && JSON.stringify(kid).includes('"key":"pick '))
    if (isRow && node.props?.columnGap !== undefined) {
      const cells = kids.filter(kid => typeof kid !== 'string' && kid.props?.position !== 'absolute').map(textOf)
      rows.push({ cells, background: node.props?.backgroundColor, hover: node.hover })
      return
    }
    kids.forEach(walk)
  }
  walk((await ui.drawn()) as Drawn)
  return rows
}

// A press anywhere on a row of the selector: the module that lies over the row posts.
export function pressRow(ui: { post: (data: never, scope: { in: string }) => Promise<void> }, path: string) {
  return ui.post({} as never, { in: `pick ${path}` })
}

export const HOUR = 60 * 60 * 1000


// The pane in the full window, with the keyboard.
export function fullPane(bodyColumns: number) {
  return { ...pane(bodyColumns), props: { ...pane(bodyColumns).props, placement: 'full', isFocused: true } } as const
}

// The person moves the ring of the pane onto an element of the mod (a stop), or onto a stop of Claude Code (no element).
export function ring($: Engine, element?: string) {
  return $.ui.focus({ component: 'Pane', requestId: 'sidecar', element, origin: { kind: 'person' } } as never)
}

// A key that a hidden stop of the full window hears. The ring is on that stop: the tab row or the rows of the selector.
export function stopKey(ui: Mount, key: string, stop: 'keys-tabs' | 'keys-rows' = 'keys-tabs') {
  return (ui as unknown as { key: (e: object) => Promise<void> }).key({ key, in: stop })
}

// The tab that the keys chose: its "+" or its title has the accent color of the theme.
export async function markedOf(ui: Mount) {
  const { titles } = await titlesOf(ui)
  return (titles?.parts ?? []).filter(part => (part.isBox || part.text === '+') && part.props.color === 'suggestion').map(part => part.text.trim())
}

// Five documents: Doc 0 to Doc 4. Doc 3 and Doc 4 are open, Doc 4 is in view, and the selector lists Doc 2, Doc 1, Doc 0.
// The ring is on the stop of the rows, and the first row is chosen.
export async function rowsWithKeys($: Engine, on: On) {
  const files: Record<string, string> = {}
  for (let index = 0; index < 5; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  resumable(on)
  const paths = Object.keys(files)
  for (const path of paths) {
    seen.now += HOUR
    await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  }
  const ui = await $.ui.mount(fullPane(130))
  // The row shows Doc 1 to Doc 4. After the close of Doc 2, the 4 tabs that are left fit.
  for (const path of paths.slice(0, 3).reverse()) await press(ui, `close ${path}`)
  await press(ui, 'pick')
  await ring($, 'keys-rows')
  expect((await rowsOf(ui)).map(one => [one.cells[0], one.background])).toEqual([['Doc 2', '#3d3558'], ['Doc 1', '#2b2640'], ['Doc 0', undefined]])
  return { ui, files, paths }
}

// Four tabs, Doc 0 to Doc 3, at a pane of 103 columns: the tab row has 100 columns, and 4 tabs share 93 of them.
// Each tab is 23 columns wide (a title room of 16), and the title of tab i starts at column 9 + 23 i. Doc 3 is in view.
export async function fourTabs($: Engine, on: On) {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  const seen = engine(on, files)
  const paths = Object.keys(files)
  for (const path of paths) await show($, path, `Doc ${path.replace(/\D/g, '')}`)
  const ui = await $.ui.mount(pane(103))
  const row = async () => (await labelsOf(ui)).filter(one => one !== '✕').slice(1)
  expect(await row()).toEqual(['Doc 0', 'Doc 1', 'Doc 2', 'Doc 3'])
  return { ui, row, seen, paths, files }
}
export const titleX = (index: number) => 10 + 23 * index


// Claude Code puts the ring on the tab row (`autoFocus`) when the pane takes the keyboard, origin the plugin.
export function ringToTabs($: Engine) {
  return $.ui.focus({ component: 'Pane', requestId: 'sidecar', element: 'keys-tabs', origin: { kind: 'plugin' } } as never)
}

export const docsOf = (count: number) => {
  const files: Record<string, string> = {}
  for (let index = 0; index < count; index++) files[`${FOLDER}/doc${index}.md`] = `Text ${index}.`
  return files
}

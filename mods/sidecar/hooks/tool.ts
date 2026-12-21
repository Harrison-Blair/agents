import type { EngineInterface } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { isDocument, isOneLine, sectionsOf, startsOf, targetOf } from './helpers'
import { drawn, keys, PANE, partRows, readDocs, readPicking, readShown, readTexts, target, tops, updateDocs } from './state'
import { changeList } from './store'
import { close, isInBand, moveTab, openPane, putInView, select } from './actions'
import { placeNow } from './focus'
import { codeLinesOf } from './list'

// The tools of the sidecar part: their descriptions, the input checks, and the actions of the tool `tabs`.

// A drawing shows the first 100,000 characters of its text.
const MAX_CHARACTERS = 100_000

// The description of the tool says what the tool does, and gives the document folder of the project and the inputs.
// The skill `pane` gives the procedure and the rules of the tabs. The skill `tasks` gives the form of a task list.
// The mod adds no text to the system prompt.
function descriptionOf(folder: string) {
  return [
    'Show a Markdown file in a tab of the Sidecar display area: the pane beside the chat, or the band above the prompt when the pane has no room. A Mermaid block in the file shows as a diagram.',
    `Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    'Inputs: `path`, the absolute path of a .md file. `title`, a short name for the tab. As an option, one place: `heading`, the text of a heading of the file, or `line`, a line number of the file. The view then starts at that heading, or at the heading of the section that has the line.',
    'Before your first call of this tool, load the skill `sidecar:pane` and follow it.',
  ].join('\n')
}

const ONE_LINE = 'give `title` as one line of text, with no line break, tab character, or other control character.'

// Each open of a pane sets its seat anew, so an open that Claude asks for takes a full window away. The pane that is on
// the screen needs no open.
export async function isOnScreen($: EngineInterface) {
  return (await $.ui.panes()).some(one => one.id === PANE && one.isPlaced)
}

// The state of the pane as the person sees it, for each reply that speaks about the pane: '' when the pane shows its
// tabs, else what is true and what to tell the person. It reads the entry of `$.ui.panes()` (none: closed;
// `isPlaced` false: it waits for room; `isShown` false: behind the pane of another mod).
export async function paneNote($: EngineInterface) {
  const entry = (await $.ui.panes()).find(one => one.id === PANE)
  if (!entry) return 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'
  if (!entry.isPlaced) return 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'
  if (!entry.isShown) return 'The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area.'
  return ''
}

// The state of the band above the prompt, from the band part: whether a person sees the session, whether /band hid the
// band, whether the person collapsed it, whether a survey holds it, whether it had no room for one line of a document at
// its last draw, and whether a task list is in view in it.
export type BandState = { isInteractive: boolean; isHidden: boolean; isCollapsed: boolean; hasSurvey: boolean; isTooShort: boolean; isListInView: boolean }

// The state of the band as the person sees it, for each reply that speaks about a document in the band: '' when the band
// shows the document in view, else what is true and what to tell the person.
export function bandNote(band: BandState) {
  if (!band.isInteractive) return 'No person sees this session: it has no screen.'
  if (band.isHidden) return 'The person hid the band above the prompt with /band. The command /band or a new call of `show` shows it again.'
  if (band.isCollapsed) return 'The person collapsed the band above the prompt. Tell the person that Ctrl+X Ctrl+A expands it. A mod cannot expand it.'
  if (band.hasSurvey) return 'A survey holds the band above the prompt now. The band shows the document again after the survey.'
  if (band.isTooShort) return 'The terminal has no room for the band above the prompt now. The band shows the document again when the terminal is taller or the prompt is shorter.'
  if (band.isListInView) return 'The band above the prompt shows a task list. A press on the tab of a document shows the document.'
  return ''
}

// The reply note of a tool action: the note of the band while the documents show in the band, else the note of the pane.
async function placeNote($: EngineInterface, band: BandState) {
  return (await isInBand($)) ? bandNote(band) : paneNote($)
}

// The tool `tabs`. The search of the tools reads the start of the description: it starts with the words of the requests.
const TABS_DESCRIPTION = [
  'Tab, close, rename, order, pane: control the tabs and the pane of the Sidecar display area. One change for each call.',
  'A tab is named by the `path` of its file, as `show` was given it. The "+" tab opens the list of closed documents: it is not a tab of this tool.',
  'Actions and their fields:',
  '- `list`: the open tabs in the order of the row, with path and title, the tab in view, and what the person sees of the pane or the band. While the pane shows the documents, also the headings on the screen.',
  '- `close`, `path`: close the tab. The file stays on disk. The close of the last tab closes the pane.',
  '- `rename`, `path`, `title`: give the tab a new title. The list of closed documents shows it too.',
  '- `move`, `path`, `position`: put the tab at that place in the order that `list` gives. Position 1 is the first tab of `list`.',
  '- `view`, `path`, and as an option one place, `heading` or `line`: show the document of the tab. With a place, the view starts at that heading, or at the heading of the section that has the line. Give a heading as `list` or the error gives it. In the band, `list` gives no headings: give a heading of the file.',
  '`move` and `view` do not open a closed pane.',
  '- `open_pane`: open the pane. When only the person can bring it on the screen, the reply says what to tell the person.',
  '- `close_pane`: close the pane. The tabs stay.',
  'To open a document as a new tab, use the tool `show`.',
].join('\n')

// The keys of the call that Claude Code puts beside the input of the tool.
export const RESERVED = ['tool', 'tool_use_id', 'agentId', 'requestMeta']

export type Input = { action: string; path: string; title: string; position: number; heading?: string; line?: number }

// The place of a call: `heading` or `line`, or none.
export function placeIn(input: { heading?: unknown; line?: unknown }) {
  if (input.heading !== undefined) return { heading: input.heading as string }
  if (input.line !== undefined) return { line: input.line as number }
  return undefined
}

function sectionsOfText(text: string) {
  const lines = text.split(/\r?\n/)
  return { lines, sections: sectionsOf(lines, codeLinesOf(lines)) }
}

// The reason that the place of a call is wrong for the document `text`, or '' when the document has the place.
// The input comes from a model: say what is wrong and what to send.
export function placeError(text: string, input: { heading?: unknown; line?: unknown }) {
  const { heading, line } = input
  if (heading !== undefined && line !== undefined) return 'give `heading` or `line`, not the two.'
  const { lines, sections } = sectionsOfText(text)
  if (heading !== undefined) {
    if (typeof heading !== 'string') return 'give `heading` as text.'
    if (heading !== '' && targetOf(sections, { heading }) >= 0) return ''
    const names = [...new Set(sections.flatMap(one => (one.heading ? [JSON.stringify(one.heading)] : [])))]
    const known = names.length === 0 ? 'The document has no headings.' : `The headings of the document: ${names.join(', ')}.`
    return `the document has no heading ${JSON.stringify(heading)}. Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. ${known}`
  }
  if (line !== undefined && (!Number.isInteger(line) || (line as number) < 1 || (line as number) > lines.length)) {
    return `give \`line\` as a whole number from 1 to ${lines.length}, a line of the document.`
  }
  return ''
}

// Keep the target of the place of a call for the tab `path` with the text `text`, and give the words of the reply for the
// place. With no place, the kept target ends, also the target of a different tab, and the reply has no words for it.
// Each call with a place is a new request, also for the same target: `call` counts them.
export function keepTarget(path: string, text: string, place: { heading: string } | { line: number } | undefined) {
  if (!place) {
    target.path = ''
    return ''
  }
  const { sections } = sectionsOfText(text)
  // The check of the place gives '' only for a place that the text has.
  const one = sections[targetOf(sections, place)] as { start: number; heading?: string }
  Object.assign(target, { path, line: one.start, text, call: target.call + 1 })
  return one.heading === undefined ? ' at the top of the document' : ` at the heading ${JSON.stringify(one.heading)}`
}

// One action of the tool. Each action uses the code of the person's action, and takes no keyboard.

// `close`: a press closes a tab of the row. The tool can close the tab in view also while the row shows other tabs.
async function closeByTool($: EngineInterface, { path }: Input) {
  const wasInView = !(await readPicking($)) && (await readShown($)) === path
  await close($, path)
  if (wasInView) putInView($, await readShown($))
  return `The tab ${path} is closed. The file stays on disk.`
}

async function renameByTool($: EngineInterface, { path, title }: Input) {
  const rename = (list: Tab[]) => list.map(one => (one.path === path ? { ...one, title } : one))
  await updateDocs($, rename)
  await changeList($, all => all.map(one => (one.path === path ? { ...one, title } : one)))
  return `The tab ${path} has the title "${title}".`
}

// `move`: a drag moves a tab of the row. The tool moves each open tab. A close by the person during the call removes the tab.
async function moveByTool($: EngineInterface, { path, position }: Input, band: () => Promise<BandState>) {
  await moveTab($, path, position - 1, at => at >= 0)
  if (!(await readPicking($))) putInView($, await readShown($))
  return [`The tab ${path} is at position ${position}.`, await placeNote($, await band())].join(' ').trim()
}

async function viewByTool($: EngineInterface, input: Input, band: () => Promise<BandState>) {
  const { path } = input
  // A view with no place ends the kept target before the read of the file: a draw during the read keeps the request for
  // the top of the band.
  if (!placeIn(input)) target.path = ''
  if (!(await select($, path))) return `The tab ${path} closed during the call: it is not in view. Call the action \`list\` for the open tabs.`
  putInView($, path)
  // As for `show`: with the keys in the tab row, the mark goes to the shown tab.
  if ((await placeNow($)) === 'tabs') keys.mark = path
  // The file can change between the check of the place and this read. The tab is in view and in the row.
  const text = (await readTexts($))[path] as string
  const wrong = placeIn(input) ? placeError(text, input) : ''
  if (wrong) {
    target.path = ''
    return { deny: `${wrong} The file changed during the call. The tab ${path} is in view.` }
  }
  const at = keepTarget(path, text, placeIn(input))
  if (await isInBand($)) {
    const state = await band()
    const note = bandNote(state)
    if (note === '') return `The band above the prompt shows the tab ${path}${at}.`
    // A press on a task list during the read of the file: the band shows the task list, not the document.
    if (state.isListInView) return `The tab ${path} is the document tab of the band${at}. ${note}`
    return `The tab ${path} is the tab that the band shows${at}. ${note}`
  }
  const note = await paneNote($)
  return note === '' ? `The tab ${path} is in view${at}.` : `The tab ${path} is the tab that the pane shows${at}. ${note}`
}

// `open_pane`: an open of a pane that Claude Code holds neither places it nor brings it to the front: only the person
// does. So only a closed pane gets an open.
async function openPaneByTool($: EngineInterface) {
  if (!(await $.ui.panes()).some(one => one.id === PANE)) await openPane($, false)
  return (await paneNote($)) || 'The pane is open.'
}

async function closePaneByTool($: EngineInterface) {
  await $.ui.close({ id: PANE })
  return 'The pane is closed. The tabs stay.'
}

// The actions of the tool and the fields of each action. Each field that is not in the list of the action is an error.
// `view` also takes a place: one of the fields `heading` and `line`.
const PLACE = ['heading', 'line']
const ACTIONS: Record<string, { fields: string[]; hasPlace?: true }> = {
  list: { fields: [] },
  close: { fields: ['path'] },
  rename: { fields: ['path', 'title'] },
  move: { fields: ['path', 'position'] },
  view: { fields: ['path'], hasPlace: true },
  open_pane: { fields: [] },
  close_pane: { fields: [] },
}

// The work of each action. Claude Code loads a hooks module only when each call that passes `$` names its function,
// so the table holds no function.
// `band` gives the state of the band at the time of the reply.
export async function runAction($: EngineInterface, input: Input, band: () => Promise<BandState>): Promise<string | { deny: string }> {
  switch (input.action) {
    case 'list': return listOf($, await band())
    case 'close': return closeByTool($, input)
    case 'rename': return renameByTool($, input)
    case 'move': return moveByTool($, input, band)
    case 'view': return viewByTool($, input, band)
    case 'open_pane': return openPaneByTool($)
    default: return closePaneByTool($)
  }
}

// The input comes from a model: say what is wrong and what to send. An error changes nothing.
export async function wrongInput($: EngineInterface, input: Record<string, unknown>) {
  const names = Object.keys(ACTIONS).map(one => `\`${one}\``).join(', ')
  if (typeof input.action !== 'string' || !(input.action in ACTIONS)) return `give \`action\` as one of ${names}.`
  const { fields, hasPlace } = ACTIONS[input.action] as { fields: string[]; hasPlace?: true }
  const send = fields.length === 0 ? 'no other field' : fields.map(one => `\`${one}\``).join(' and ')
  const takes = hasPlace ? `${send}, and as an option \`heading\` or \`line\`` : send
  const extra = Object.keys(input).filter(one => one !== 'action' && !fields.includes(one) && !(hasPlace && PLACE.includes(one)))
  if (extra.length > 0) return `the action \`${input.action}\` takes ${takes}, not ${extra.map(one => `\`${one}\``).join(', ')}.`
  for (const one of fields) if (input[one] === undefined) return `the action \`${input.action}\` needs ${send}.`
  if (fields.includes('path')) {
    if (typeof input.path !== 'string') return 'give `path` as text.'
    const list = await readDocs($)
    if (!list.some(one => one.path === input.path)) return `no open tab has the path ${input.path}. Call the action \`list\` for the paths of the open tabs.`
    const position = input.position
    if (fields.includes('position') && (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > list.length)) {
      return `give \`position\` as a whole number from 1 to ${list.length}, the number of open tabs.`
    }
    // The place is checked on the file as it is now. A file that cannot be read shows the text that the tab has.
    if (hasPlace && placeIn(input)) {
      const text = (await $.fs.read(input.path).catch(() => undefined)) ?? ((await readTexts($))[input.path] as string)
      const wrong = placeError(text, input)
      if (wrong) return wrong
    }
  }
  if (fields.includes('title') && (typeof input.title !== 'string' || input.title.trim() === '')) return 'give `title` as text that is not empty.'
  if (fields.includes('title') && !isOneLine(input.title as string)) return ONE_LINE
  return ''
}

// The reply of the action `list`: short text for a model. While the documents show in the band, the band has no
// selector, and the band does not say which part of the document is on the screen.
async function listOf($: EngineInterface, band: BandState) {
  const list = await readDocs($)
  const path = await readShown($)
  if (list.length > 0 && (await isInBand($))) {
    const note = bandNote(band)
    return [
      `${note || 'The band above the prompt shows the documents.'} The open tabs, in the order of the band:`,
      ...list.map((one, index) => `${index + 1}. "${one.title}", ${one.path}${one.path === path && !band.isListInView ? ' (in view)' : ''}`),
      'The band does not say which part of the document is on the screen.',
    ].join('\n')
  }
  // No person sees a session with no screen: the reply gives no instructions for a person.
  if (list.length === 0 && !band.isInteractive) return `${bandNote(band)} No tab is open.`
  const isPicking = await readPicking($)
  const note = await paneNote($)
  const pane = note || 'The pane is open.'
  if (list.length === 0) return `${pane} No tab is open.`
  return [
    `${pane} The open tabs, in the order of the row:`,
    ...list.map((one, index) => `${index + 1}. "${one.title}", ${one.path}${!isPicking && one.path === path ? ' (in view)' : ''}`),
    ...(isPicking ? ['The list of closed documents ("+") is in view.'] : [screenNote(path, note === '')]),
  ].join('\n')
}

// The headings of the tab in view whose first row is on the screen, and whether the view cuts a section at the top or
// at the bottom. The pane knows them only when it is on the screen and measured each part of the document.
function screenNote(path: string, isOnScreen: boolean) {
  const unknown = 'The part of the document on the screen is not known: the pane did not measure it.'
  const starts = startsOf(drawn.parts.map(one => one.gap), drawn.parts.map(one => partRows.get(one.key)))
  if (!isOnScreen || drawn.view !== path || !starts) return unknown
  const top = Math.min(tops.get(path) ?? 0, Math.max(0, drawn.contentRows - drawn.rows))
  const bottom = top + drawn.rows
  const ends = drawn.parts.map((one, at) => (starts[at] as number) + (partRows.get(one.key) as number))
  const names = drawn.parts.filter((one, at) => one.heading && (starts[at] as number) >= top && (starts[at] as number) < bottom)
  return [
    `On the screen: ${names.length === 0 ? 'no heading' : names.map(one => JSON.stringify(one.heading)).join(', ')}.`,
    ...(starts.some((start, at) => start < top && (ends[at] as number) > top) ? ['Cut at the top: the view starts inside a section.'] : []),
    ...(starts.some((start, at) => start < bottom && (ends[at] as number) > bottom) ? ['Cut at the bottom: a section continues below the view.'] : []),
  ].join(' ')
}

// The place of `show` and `view`. The check of the mod gives the range of a line, so the schema has no minimum.
const HEADING_FIELD = { type: 'string', description: 'A place: the text of a heading of the file, with no # marks. Do not give it with `line`.' }
const LINE_FIELD = { type: 'integer', description: 'A place: a line number of the file, from 1. Do not give it with `heading`.' }

// The tools of the mod: `show`, whose description gives the document folder of the project, and `tabs`.
export async function registerTools($: EngineInterface, folder: string) {
  await $.tool.register({
    name: 'show',
    description: descriptionOf(folder),
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The absolute path of a .md file.' },
        title: { type: 'string', description: 'A short name for the tab of the document.' },
        heading: HEADING_FIELD,
        line: LINE_FIELD,
      },
      required: ['path', 'title'],
    },
    isDeferred: false,
  })
  // Claude finds the tool with the tool search, which reads the start of the description and the hint.
  // The tool is not read-only and not destructive: no action deletes a file.
  await $.tool.register({
    name: 'tabs',
    description: TABS_DESCRIPTION,
    searchHint: 'tab close rename order move pane sidecar',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: Object.keys(ACTIONS) },
        path: { type: 'string', description: 'The path of an open tab, as the action `list` gives it.' },
        title: { type: 'string', description: 'The new title of the tab.' },
        position: { type: 'integer', minimum: 1, description: 'The new place of the tab in the order that `list` gives. 1 is the first tab of `list`.' },
        heading: HEADING_FIELD,
        line: LINE_FIELD,
      },
      required: ['action'],
      additionalProperties: false,
    },
    isDeferred: true,
  })
}

// The reason that `show` refuses a call with a path and a title, or '' when it shows the file.
// `text` is the text of the file, or undefined when the mod did not read it or cannot read it.
export function showError(path: string, title: string, text: string | undefined) {
  if (!isOneLine(title)) return `sidecar: ${ONE_LINE}`
  if (!isDocument(path)) return `sidecar: ${path} is not the absolute path of a .md file.`
  if (text === undefined) return `sidecar: cannot read ${path}.`
  if (text.length > MAX_CHARACTERS) return `sidecar: ${path} has ${text.length} characters. The display area shows a maximum of ${MAX_CHARACTERS}.`
  return ''
}

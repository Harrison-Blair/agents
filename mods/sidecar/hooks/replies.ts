// The tool contract of the sidecar part: the descriptions and the input schemas of the tools, the check of each input,
// and the text of each reply and notice. It imports only the library module helpers.ts, so code of another harness and
// the Node tests can use it. The caller gives the state (the tabs, the text of a document, the state of the band or of
// the pane).
import { documentFactsOf, type Place } from './helpers.ts'

// A drawing shows the first 100,000 characters of its text.
export const MAX_CHARACTERS = 100_000

// The facts of a harness in the descriptions of the tools. The other text of the descriptions is the same in each
// harness.
export type HarnessFacts = {
  // The display area of the documents, and what the tool `tabs` controls.
  area: string
  controls: string
  // The sentences of the tabs, of `list`, of `close` and of `view` that are true only in that harness. Each starts with
  // a space.
  plus: string
  listScreen: string
  lastClose: string
  viewHeading: string
  // The lines of the pane actions.
  pane: string[]
}

export const CLAUDE_FACTS: HarnessFacts = {
  area: 'the pane beside the chat, or the band above the prompt when the pane has no room',
  controls: 'the tabs and the pane',
  plus: ' The "+" tab opens the list of closed documents: it is not a tab of this tool.',
  listScreen: ' While the pane shows the documents, also the headings on the screen.',
  lastClose: ' The close of the last tab closes the pane.',
  viewHeading: ' In the band, `list` gives no headings: give a heading of the file.',
  pane: [
    '`move` and `view` do not open a closed pane.',
    '- `open_pane`: open the pane. When only the person can bring it on the screen, the reply says what to tell the person.',
    '- `close_pane`: close the pane. The tabs stay.',
  ],
}

// In Pi, the pane beside the chat shows the documents in fullscreen mode from 110 columns. Else the band above the prompt
// shows them, and the full window of /sidecar shows them while it is open. Pi measures the pane, the band and the full
// window.
export const PI_FACTS: HarnessFacts = {
  area: 'the pane beside the chat in fullscreen mode from 110 columns, else the band above the prompt, or the full window of `/sidecar` while it is open',
  controls: 'the tabs, the pane and the full window',
  plus: ' The "+" name of the pane and of the full window opens the list of closed documents: it is not a tab of this tool.',
  listScreen: ' After a draw, also the headings on the screen.',
  lastClose: ' The close of the last tab closes the pane.',
  viewHeading: '',
  pane: [
    '`move` and `view` do not open a closed pane.',
    '- `open_pane`: open the pane beside the chat in fullscreen mode from 110 columns, else the full window of `/sidecar`. They show the tabs and the list of closed documents.',
    '- `close_pane`: close the pane or the full window. After a close of the full window, the band above the prompt shows the documents. The tabs stay.',
  ],
}

// The description of the tool `show` says what the tool does, and gives the document folder of the project and the
// inputs. The skill `pane` gives the procedure and the rules of the tabs. The skill `tasks` gives the form of a task
// list. `skill` is the name of the skill `pane` in the harness.
export function showDescription(folder: string, skill: string, facts: HarnessFacts = CLAUDE_FACTS) {
  return [
    `Show a Markdown file in a tab of the Sidecar display area: ${facts.area}. A Mermaid block in the file shows as a diagram.`,
    `Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    'Inputs: `path`, the absolute path of a .md file. `title`, a short name for the tab. As an option, one place: `heading`, the text of a heading of the file, or `line`, a line number of the file. The view then starts at that heading, or at the heading of the section that has the line.',
    `Before your first call of this tool, load the skill \`${skill}\` and follow it.`,
  ].join('\n')
}

export const ONE_LINE = 'give `title` as one line of text, with no line break, tab character, or other control character.'

// The tool `tabs`. The search of the tools reads the start of the description: it starts with the words of the requests.
export function tabsDescription(facts: HarnessFacts) {
  return [
    `Tab, close, rename, order, pane: control ${facts.controls} of the Sidecar display area. One change for each call.`,
    `A tab is named by the \`path\` of its file, as \`show\` was given it.${facts.plus}`,
    'Actions and their fields:',
    `- \`list\`: the open tabs in the order of the row, with path and title, the tab in view, and what the person sees of the pane or the band.${facts.listScreen}`,
    `- \`close\`, \`path\`: close the tab. The file stays on disk.${facts.lastClose}`,
    '- `rename`, `path`, `title`: give the tab a new title. The list of closed documents shows it too.',
    '- `move`, `path`, `position`: put the tab at that place in the order that `list` gives. Position 1 is the first tab of `list`.',
    `- \`view\`, \`path\`, and as an option one place, \`heading\` or \`line\`: show the document of the tab. With a place, the view starts at that heading, or at the heading of the section that has the line. Give a heading as \`list\` or the error gives it.${facts.viewHeading}`,
    ...facts.pane,
    'To open a document as a new tab, use the tool `show`.',
  ].join('\n')
}

export const TABS_DESCRIPTION = tabsDescription(CLAUDE_FACTS)
// Claude finds the tool `tabs` with the tool search, which reads the start of the description and the hint.
export const TABS_SEARCH_HINT = 'tab close rename order move pane sidecar'

// The actions of the tool `tabs` and the fields of each action. Each field that is not in the list of the action is an
// error. `view` also takes a place: one of the fields `heading` and `line`.
export const PLACE = ['heading', 'line']
export const ACTIONS: Record<string, { fields: string[]; hasPlace?: true }> = {
  list: { fields: [] },
  close: { fields: ['path'] },
  rename: { fields: ['path', 'title'] },
  move: { fields: ['path', 'position'] },
  view: { fields: ['path'], hasPlace: true },
  open_pane: { fields: [] },
  close_pane: { fields: [] },
}

// The place of `show` and `view`. The check of the mod gives the range of a line, so the schema has no minimum.
const HEADING_FIELD = { type: 'string', description: 'A place: the text of a heading of the file, with no # marks. Do not give it with `line`.' }
const LINE_FIELD = { type: 'integer', description: 'A place: a line number of the file, from 1. Do not give it with `heading`.' }

export const SHOW_SCHEMA = {
  type: 'object',
  properties: {
    path: { type: 'string', description: 'The absolute path of a .md file.' },
    title: { type: 'string', description: 'A short name for the tab of the document.' },
    heading: HEADING_FIELD,
    line: LINE_FIELD,
  },
  required: ['path', 'title'],
}

export const TABS_SCHEMA = {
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
}

export type Input = { action: string; path: string; title: string; position: number; heading?: string; line?: number }

// The place of a call: `heading` or `line`, or none.
export function placeIn(input: { heading?: unknown; line?: unknown }): Place | undefined {
  if (input.heading !== undefined) return { heading: input.heading as string }
  if (input.line !== undefined) return { line: input.line as number }
  return undefined
}

// The reason that the place of a call is wrong for the document `text`, or '' when the document has the place.
export function placeError(text: string, input: { heading?: unknown; line?: unknown }) {
  return placeErrorOf(input, () => documentFactsOf(text))
}

// The reason that the place of a call is wrong for a document, or '' when the document has the place. `documentOf` gives
// the count of the lines of the document and its headings (one for each section, undefined for the lines above the first
// heading). The check calls it only after the check of `heading` with `line`: a tab can have no text yet.
// The input comes from a model: say what is wrong and what to send.
function placeErrorOf(input: { heading?: unknown; line?: unknown }, documentOf: () => { lineCount: number; headings: (string | undefined)[] }) {
  const { heading, line } = input
  if (heading !== undefined && line !== undefined) return 'give `heading` or `line`, not the two.'
  const { lineCount, headings } = documentOf()
  if (heading !== undefined) {
    if (typeof heading !== 'string') return 'give `heading` as text.'
    if (heading !== '' && headings.includes(heading)) return ''
    const names = [...new Set(headings.flatMap(one => (one ? [JSON.stringify(one)] : [])))]
    const known = names.length === 0 ? 'The document has no headings.' : `The headings of the document: ${names.join(', ')}.`
    return `the document has no heading ${JSON.stringify(heading)}. Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. ${known}`
  }
  if (line !== undefined && (!Number.isInteger(line) || (line as number) < 1 || (line as number) > lineCount)) {
    return `give \`line\` as a whole number from 1 to ${lineCount}, a line of the document.`
  }
  return ''
}

// The words of a reply for the place of a call: the heading of the target section, or the top of the document. A call
// with no place has no words for it.
export function placeWords(place: { heading?: string } | undefined) {
  if (!place) return ''
  return place.heading === undefined ? ' at the top of the document' : ` at the heading ${JSON.stringify(place.heading)}`
}

// The reason that `show` refuses a call before it reads the file, or '' when it reads the file. `isOneLine` and
// `isDocument` are the checks of the title and of the path.
export function showInputError(path: unknown, title: unknown, isOneLine: (title: string) => boolean, isDocument: (path: string) => boolean) {
  if (typeof path !== 'string' || typeof title !== 'string' || title === '') return toolError('give `path` and `title` as text.')
  if (!isOneLine(title)) return toolError(ONE_LINE)
  if (!isDocument(path)) return toolError(`${path} is not the absolute path of a .md file.`)
  return ''
}

// The reason that `show` refuses the text of the file `path`, or '' when it shows the file. `text` is undefined when the
// file cannot be read.
function showTextError(path: string, text: string | undefined) {
  if (text === undefined) return toolError(`cannot read ${path}.`)
  if (text.length > MAX_CHARACTERS) return toolError(`${path} has ${text.length} characters. The display area shows a maximum of ${MAX_CHARACTERS}.`)
  return ''
}

// The reason that `show` refuses the file `path` with the text `text` (undefined when the file cannot be read), or ''
// when it shows the file: the check of the text, then the check of the place of the call.
export function showFileError(path: string, text: string | undefined, input: { heading?: unknown; line?: unknown }) {
  const wrongText = showTextError(path, text)
  if (wrongText) return wrongText
  const wrongPlace = placeError(text as string, input)
  return wrongPlace ? toolError(wrongPlace) : ''
}

// The reason that the fields of the input of the tool `tabs` are wrong, before a look at the tabs, or ''.
function tabsFieldError(input: Record<string, unknown>) {
  const names = Object.keys(ACTIONS).map(one => `\`${one}\``).join(', ')
  if (typeof input.action !== 'string' || !(input.action in ACTIONS)) return `give \`action\` as one of ${names}.`
  const { fields, hasPlace } = ACTIONS[input.action] as { fields: string[]; hasPlace?: true }
  const send = fields.length === 0 ? 'no other field' : fields.map(one => `\`${one}\``).join(' and ')
  const takes = hasPlace ? `${send}, and as an option \`heading\` or \`line\`` : send
  const extra = Object.keys(input).filter(one => one !== 'action' && !fields.includes(one) && !(hasPlace && PLACE.includes(one)))
  if (extra.length > 0) return `the action \`${input.action}\` takes ${takes}, not ${extra.map(one => `\`${one}\``).join(', ')}.`
  for (const one of fields) if (input[one] === undefined) return `the action \`${input.action}\` needs ${send}.`
  if (fields.includes('path') && typeof input.path !== 'string') return 'give `path` as text.'
  return ''
}

// The reason that the rest of the input is wrong, after `tabsFieldError`: `tabs` are the open tabs, `isOneLine` is the
// check of a title, and `wrongPlace` gives the place error of the file of an open tab.
function tabsRestError(input: Record<string, unknown>, tabs: { path: string }[], isOneLine: (title: string) => boolean, wrongPlace: (path: string) => string) {
  const { fields, hasPlace } = ACTIONS[input.action as string] as { fields: string[]; hasPlace?: true }
  if (fields.includes('path')) {
    if (!tabs.some(one => one.path === input.path)) return `no open tab has the path ${input.path}. Call the action \`list\` for the paths of the open tabs.`
    const position = input.position
    if (fields.includes('position') && (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > tabs.length)) {
      return `give \`position\` as a whole number from 1 to ${tabs.length}, the number of open tabs.`
    }
    if (hasPlace && placeIn(input)) {
      const wrong = wrongPlace(input.path as string)
      if (wrong) return wrong
    }
  }
  if (fields.includes('title') && (typeof input.title !== 'string' || input.title.trim() === '')) return 'give `title` as text that is not empty.'
  if (fields.includes('title') && !isOneLine(input.title as string)) return ONE_LINE
  return ''
}

// The reason that the input of the tool `tabs` is wrong, or '' when it is right. An error changes nothing. `tabs` are the
// open tabs. A harness that checks the input before it runs the tool, as Pi does, calls this check with no wait.
export function tabsErrorOf(input: Record<string, unknown>, tabs: { path: string }[], isOneLine: (title: string) => boolean, wrongPlace: (path: string) => string) {
  return tabsFieldError(input) || tabsRestError(input, tabs, isOneLine, wrongPlace)
}

// The same check for a harness that reads the tabs and the place error with a wait, as Claude Code does. `readTabs` gives
// the open tabs: the check calls it only for a `path` that is text. `wrongPlace` gives the place error of the file of a tab.
export async function tabsError(
  input: Record<string, unknown>,
  readTabs: () => Promise<{ path: string }[]>,
  isOneLine: (title: string) => boolean,
  wrongPlace: (path: string) => Promise<string>,
) {
  const wrong = tabsFieldError(input)
  if (wrong) return wrong
  const needsTabs = (ACTIONS[input.action as string] as { fields: string[] }).fields.includes('path')
  const tabs = needsTabs ? await readTabs() : []
  const isTab = tabs.some(one => one.path === input.path)
  const place = isTab && (ACTIONS[input.action as string] as { hasPlace?: true }).hasPlace && placeIn(input) ? await wrongPlace(input.path as string) : ''
  return tabsRestError(input, tabs, isOneLine, () => place)
}

// The state of the band above the prompt: whether a person sees the session, whether /band hid the band, whether the
// person collapsed it, whether a survey holds it, whether it had no room for one line of a document at its last draw, and
// whether a task list is in view in it.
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

// The state of the pane as the person sees it, for each reply that speaks about the pane: '' when the pane shows its
// tabs, else what is true and what to tell the person. `entry` is the entry of the pane in the list of the panes (none:
// closed; `isPlaced` false: it waits for room; `isShown` false: behind the pane of another mod).
export function paneNoteOf(entry: { isPlaced: boolean; isShown: boolean } | undefined) {
  if (!entry) return 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'
  if (!entry.isPlaced) return 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'
  if (!entry.isShown) return 'The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area.'
  return ''
}

// The sentence that tells the agent the state of the task list of a plan: the task lines of its section `## Tasks`.
// `skill` is the name of the skill `tasks` in the harness.
export function tasksNote({ tasks, open }: { tasks: number; open: number }, skill: string) {
  if (tasks === 0) return `The plan has no task list. The skill \`${skill}\` gives the form of a task list.`
  if (open === 0) return 'Each task of the plan is done.'
  return `The plan has ${open} open ${open === 1 ? 'task' : 'tasks'}.`
}

// The reply of `show`. `at` gives the words of the place, `note` the note of the band or of the pane, and `plan` the
// note of the tasks of a plan ('' for a document that is not a plan).
export function showReply(title: string, at: string, isInBand: boolean, note: string, plan: string) {
  const tail = plan === '' ? '' : ` ${plan}`
  if (isInBand) return (note === '' ? `The band above the prompt shows "${title}"${at}.` : `"${title}" is the tab that the band above the prompt shows${at}. ${note}`) + tail
  return (note === '' ? `The display area shows "${title}"${at}.` : `"${title}" is the tab that the display area shows${at}. ${note}`) + tail
}

// The replies of the actions of the tool `tabs`.
export function closeReply(path: string) {
  return `The tab ${path} is closed. The file stays on disk.`
}

export function renameReply(path: string, title: string) {
  return `The tab ${path} has the title "${title}".`
}

export function moveReply(path: string, position: number, note: string) {
  return [`The tab ${path} is at position ${position}.`, note].join(' ').trim()
}

// A close of the tab by the person during the call of `view`.
export function viewGoneReply(path: string) {
  return `The tab ${path} closed during the call: it is not in view. Call the action \`list\` for the open tabs.`
}

// The file of the tab changed during the call of `view`, and the place is wrong for the new text. After a close of the pane
// beside the chat (`isDismissed`), the person sees no document.
export function viewChangedError(wrong: string, path: string, isDismissed: boolean) {
  return `${wrong} The file changed during the call.${isDismissed ? '' : ` The tab ${path} is in view.`}`
}

// The reply of `view` in the band (`band` is its state) or in the pane (`band` undefined, `note` the note of the pane).
export function viewReply(path: string, at: string, band: BandState | undefined, paneNote: string) {
  if (band) {
    const note = bandNote(band)
    if (note === '') return `The band above the prompt shows the tab ${path}${at}.`
    // A press on a task list during the read of the file: the band shows the task list, not the document.
    if (band.isListInView) return `The tab ${path} is the document tab of the band${at}. ${note}`
    return `The tab ${path} is the tab that the band shows${at}. ${note}`
  }
  return paneNote === '' ? `The tab ${path} is in view${at}.` : `The tab ${path} is the tab that the pane shows${at}. ${paneNote}`
}

export function openPaneReply(paneNote: string) {
  return paneNote || 'The pane is open.'
}

export const CLOSE_PANE_REPLY = 'The pane is closed. The tabs stay.'

// The note of a closed pane in Pi, after a close of the pane beside the chat: the band does not show the documents. The
// description of `open_pane` says what it opens: that depends on the terminal.
export const PI_PANE_CLOSED = 'The pane is closed.'

// The full window of /sidecar in Pi takes the place of the pane while it is open. `open_pane` opens it and `close_pane`
// closes it.
export const WINDOW_OPEN = 'The full window of `/sidecar` is open.'

// The state of the full window, or of the pane of Pi, as the person sees it: no room for a body, the list of closed
// documents in view, or a task list in view.
export type WindowState = { isTooShort: boolean; isPicking: boolean; isListInView: boolean }

// '' when the full window (or the pane of Pi, `where`) shows the tab in view, else what the person sees in its place.
export function windowNote(window: WindowState, where: 'full window' | 'pane' = 'full window') {
  const taller = where === 'pane' ? 'the terminal is taller or the prompt is shorter' : 'the terminal is taller'
  if (window.isTooShort) return `The terminal has no room for a document in the ${where} now. The ${where} shows the document again when ${taller}.`
  if (window.isPicking) return `The ${where} shows the list of closed documents ("+"). A press on the tab of a document shows the document.`
  if (window.isListInView) return `The ${where} shows a task list. A press on the tab of a document shows the document.`
  return ''
}

export function openWindowReply(window: WindowState) {
  return [WINDOW_OPEN, windowNote(window)].filter(one => one !== '').join(' ')
}

// The reply of `view` while the full window is open.
export function windowViewReply(path: string, at: string, window: WindowState) {
  const note = windowNote(window)
  return note === '' ? `The tab ${path} is in view${at}.` : `The tab ${path} is the tab that the full window shows${at}. ${note}`
}

// The reply of `close_pane` in Pi: the full window, or a pane that waited for a wider terminal (`where`), is closed, and
// the band above the prompt shows the documents. `bandNote` is the note of the band. A close of the pane beside the chat
// gives CLOSE_PANE_REPLY, or with no tab this reply with no note of the band.
export function windowClosedReply(bandNote: string, hasTabs: boolean, where: 'full window' | 'pane' = 'full window') {
  const band = bandNote || (hasTabs ? 'The band above the prompt shows the documents.' : 'No tab is open.')
  const closed = where === 'pane' ? 'The pane is closed.' : 'The full window of `/sidecar` is closed.'
  return `${closed} ${band}${hasTabs ? ' The tabs stay.' : ''}`
}

// Pi: the screen of Pi does not have the layout that the pane beside the chat needs, so the full window opens.
export const SPLIT_NOTICE = 'Sidecar: the screen of Pi has a layout that the pane does not know. The full window shows the documents.'

// A read or a write of the list of the documents of the project failed. `reason` is the error of the system.
export function storeError(reason: string) {
  return `The list of the documents of this project cannot be saved: ${reason}. The tabs did not change.`
}

export function storeNotice(reason: string) {
  return `Sidecar: the list of closed documents failed: ${reason}`
}

// The part of the document on the screen: the headings whose first row is in view, and the cuts of the view. Undefined
// when the pane or the band (`where`) did not measure the document, or is not on the screen.
export function screenNote(screen: { headings: string[]; isCutAtTop: boolean; isCutAtBottom: boolean } | undefined, where: 'pane' | 'band' | 'full window' = 'pane') {
  if (!screen) return `The part of the document on the screen is not known: the ${where} did not measure it.`
  return [
    `On the screen: ${screen.headings.length === 0 ? 'no heading' : screen.headings.map(one => JSON.stringify(one)).join(', ')}.`,
    ...(screen.isCutAtTop ? ['Cut at the top: the view starts inside a section.'] : []),
    ...(screen.isCutAtBottom ? ['Cut at the bottom: a section continues below the view.'] : []),
  ].join(' ')
}

// The reply of the action `list`: short text for a model. `where` says what shows the documents:
// - `band`: the band (`band` is its state). The band has no list of closed documents. A harness that measures the band
//   view, as Pi does, gives the screen note (`screen`). Claude Code scrolls the band, so its band does not say which
//   part of the document is on the screen.
// - `none`: no tab is open and no person sees the session.
// - `pane`: the pane, with `paneNote`, whether the list of closed documents is in view, and the screen note. `screen`
//   of the pane is null when the pane is closed or has no room for the document (Pi).
// `screen` of the band: undefined when the harness does not measure the band (Claude Code), null when the person cannot see
// the document now (no screen, a hidden band, no room), else the part of the document on the screen.
export type ListPlace =
  | { where: 'band'; band: BandState; screen?: string | null }
  | { where: 'none'; band: BandState }
  | { where: 'pane'; paneNote: string; isPicking: boolean; screen: string | null }
  | { where: 'window'; window: WindowState; screen: string }

export function listReply(tabs: { path: string; title: string }[], shown: string, place: ListPlace) {
  const lines = (isInView: (path: string) => boolean) =>
    tabs.map((one, index) => `${index + 1}. "${one.title}", ${one.path}${isInView(one.path) ? ' (in view)' : ''}`)
  if (place.where === 'band') {
    return [
      `${bandNote(place.band) || 'The band above the prompt shows the documents.'} The open tabs, in the order of the band:`,
      ...lines(path => path === shown && !place.band.isListInView && place.screen !== null),
      ...(place.screen === undefined
        ? ['The band does not say which part of the document is on the screen.']
        : place.screen === null || place.band.isListInView ? [] : [place.screen]),
    ].join('\n')
  }
  // No person sees a session with no screen: the reply gives no instructions for a person.
  if (place.where === 'none') return `${bandNote(place.band)} No tab is open.`
  if (place.where === 'window') {
    const note = windowNote(place.window)
    const head = [WINDOW_OPEN, note].filter(one => one !== '').join(' ')
    if (tabs.length === 0) return `${head} No tab is open.`
    return [`${head} The open tabs, in the order of the row:`, ...lines(path => note === '' && path === shown), ...(note === '' ? [place.screen] : [])].join('\n')
  }
  const pane = openPaneReply(place.paneNote)
  if (tabs.length === 0) return `${pane} No tab is open.`
  return [
    `${pane} The open tabs, in the order of the row:`,
    ...lines(path => !place.isPicking && place.screen !== null && path === shown),
    ...(place.isPicking ? ['The list of closed documents ("+") is in view.'] : place.screen === null ? [] : [place.screen]),
  ].join('\n')
}

// The notices of a restart with open tabs, and of a document of the list of closed documents whose file is gone.
export function restoreNotice(count: number, isOpen: boolean) {
  const documents = count === 1 ? 'one document' : `${count} documents`
  if (!isOpen) return `Sidecar has ${documents}. The pane is closed: /sidecar opens it.`
  return `Sidecar has ${documents}. The terminal has no room for the pane: /sidecar shows ${count === 1 ? 'it' : 'them'}.`
}

export function goneNotice(title: string) {
  return `Sidecar: the file of "${title}" is gone.`
}

// The text of an error of a tool: the name of the mod, then the reason.
export function toolError(reason: string) {
  return `sidecar: ${reason}`
}

// The description of the command /sidecar.
export const SIDECAR_COMMAND = 'Open the display area of Sidecar'

// The texts of the drawing: a tab with no text, and the list of closed documents (its field, its column headers, and its
// two empty states).
export const LABELS = {
  noDocument: 'No document.',
  noDocuments: 'No documents',
  noMatch: 'No documents match your search',
  search: 'Search',
  columns: ['Document', 'Path', 'Last shown'],
}

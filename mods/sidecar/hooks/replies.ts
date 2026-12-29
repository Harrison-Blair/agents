// The tool contract of the sidecar part: the descriptions and the input schemas of the tools, the check of each input,
// and the text of each reply and notice. It imports only the library module helpers.ts, so code of another harness and
// the Node tests can use it. The caller gives the state (the tabs, the text of a document, the state of the band or of
// the pane).
import { documentFactsOf, type Place, type ReadTab, type Replaced } from './helpers.ts'

// A drawing shows the first 100,000 characters of its text.
export const MAX_CHARACTERS = 100_000

// The facts of a harness in the descriptions of the tools. The other text of the descriptions is the same in each
// harness.
export type HarnessFacts = {
  // The display area of the documents, and what the tool `tabs` controls.
  area: string
  controls: string
  // The sentences of the tabs, of `list` and of `close` that are true only in that harness. Each starts with
  // a space.
  plus: string
  listScreen: string
  lastClose: string
  // The lines of the pane actions.
  pane: string[]
}

export const ONE_LINE = 'give `title` as one line of text, with no line break, tab character, or other control character.'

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

// The input of `show`.
export const SHOW_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    path: { type: 'string', description: 'The absolute path of a .md file.' },
    title: { type: 'string', description: 'A short name for the tab of the document.' },
    heading: HEADING_FIELD,
    line: LINE_FIELD,
    replaces: { type: 'string', description: 'The absolute path of the version before this document. Only for a new version in a new file.' },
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

// The reply of `show`. `at` gives the words of the place, `note` the note of the pane, and `plan` the
// note of the tasks of a plan ('' for a document that is not a plan).
export function showReply(title: string, at: string, note: string, plan: string) {
  const tail = plan === '' ? '' : ` ${plan}`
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

// The reply of `view`. `paneNote` is the note of the pane.
export function viewReply(path: string, at: string, paneNote: string) {
  return paneNote === '' ? `The tab ${path} is in view${at}.` : `The tab ${path} is the tab that the pane shows${at}. ${paneNote}`
}

export function openPaneReply(paneNote: string) {
  return paneNote || 'The pane is open.'
}

// The note of a closed pane in Pi, after a close of the pane beside the chat. The description of `open_pane` says what it
// opens: that depends on the terminal.
export const PI_PANE_CLOSED = 'The pane is closed.'

// The full window of /sidecar in Pi takes the place of the pane while it is open. `open_pane` opens it and `close_pane`
// closes it.
const WINDOW_OPEN = 'The full window of `/sidecar` is open.'

// Pi: the screen of Pi does not have the layout that the pane beside the chat needs, so the full window opens.
export const SPLIT_NOTICE = 'Sidecar: the screen of Pi has a layout that the pane does not know. The full window shows the documents.'

// A read or a write of the list of the documents of the project failed. `reason` is the error of the system.
export function storeError(reason: string) {
  return `The list of the documents of this project cannot be saved: ${reason}. The tabs did not change.`
}

export function storeNotice(reason: string) {
  return `Sidecar: the list of documents failed: ${reason}`
}

// The part of the document on the screen: the headings whose first row is in view, and the cuts of the view. Undefined
// when the pane or the full window (`where`) did not measure the document, or is not on the screen.
export function screenNote(screen: { headings: string[]; isCutAtTop: boolean; isCutAtBottom: boolean } | undefined, where: 'pane' | 'full window' = 'pane') {
  if (!screen) return `The part of the document on the screen is not known: the ${where} did not measure it.`
  return [
    `On the screen: ${screen.headings.length === 0 ? 'no heading' : screen.headings.map(one => JSON.stringify(one)).join(', ')}.`,
    ...(screen.isCutAtTop ? ['Cut at the top: the view starts inside a section.'] : []),
    ...(screen.isCutAtBottom ? ['Cut at the bottom: a section continues below the view.'] : []),
  ].join(' ')
}

// The notices of a restart with open tabs, and of a document of the "+" list whose file is gone.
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

// The texts of the drawing: a tab with no text, and the "+" list (its field, its column headers, and its
// two empty states).
export const LABELS = {
  noDocument: 'No document.',
  noDocuments: 'No documents',
  noMatch: 'No documents match your search',
  search: 'Search',
  columns: ['Document', 'Path', 'Last shown'],
}

// The documents show in the pane beside the chat or in the full window, and not in the band. While they are not on the
// screen, the band can have the line "New to read" for one of them.

// The facts of each harness. In Pi, the pane beside the chat shows the documents in fullscreen mode from 110 columns. Else the
// full window of /sidecar shows them while it is open.
export const CLAUDE_TOOL_FACTS: HarnessFacts = {
  area: 'the pane beside the chat, or the full window that the person opens with `/sidecar` when the pane has no room',
  controls: 'the tabs and the pane',
  plus: ' The "+" tab opens the list of the documents of the project: it is not a tab of this tool.',
  listScreen: ' While the pane shows the documents, also the headings on the screen.',
  lastClose: ' The close of the last tab closes the pane.',
  pane: [
    '`move` and `view` do not open a closed pane.',
    '- `open_pane`: open the pane. When only the person can bring it on the screen, the reply says what to tell the person.',
    '- `close_pane`: close the pane. The tabs stay.',
  ],
}

export const PI_TOOL_FACTS: HarnessFacts = {
  area: 'the pane beside the chat in fullscreen mode from 110 columns, else the full window that the person opens with `/sidecar`',
  controls: 'the tabs, the pane and the full window',
  plus: ' The "+" name of the pane and of the full window opens the list of the documents of the project: it is not a tab of this tool.',
  listScreen: ' After a draw, also the headings on the screen.',
  lastClose: ' The close of the last tab closes the pane.',
  pane: [
    '`move` and `view` do not open a closed pane.',
    '- `open_pane`: open the pane beside the chat in fullscreen mode from 110 columns, else the full window of `/sidecar`.',
    '- `close_pane`: close the pane or the full window. The tabs stay.',
  ],
}

// The description of the tool `show` says what the tool does, and gives the document folder of the project and the
// inputs. The skill `pane` gives the procedure and the rules of the tabs. The skill `tasks` gives the form of a task
// list. `skill` is the name of the skill `pane` in the harness.
export function showToolText(folder: string, skill: string, facts: HarnessFacts) {
  return [
    `Show a Markdown file in a tab of the Sidecar display area: ${facts.area}. A Mermaid block in the file shows as a diagram.`,
    'The document is unread until the person looks at it. While an unread document is not on the screen, the band above the prompt has one line with its title, and not its text.',
    `Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    'Inputs: `path`, the absolute path of a .md file. `title`, a short name for the tab. As an option, `replaces`, the path of the version before this document: the document takes the tab of that version, and has a link to it when its file can be read. As an option, one place: `heading`, the text of a heading of the file, or `line`, a line number of the file. The view then starts at that heading, or at the heading of the section that has the line.',
    `Before your first call of this tool, load the skill \`${skill}\` and follow it.`,
  ].join('\n')
}

// The tool `tabs`. The search of the tools reads the start of the description: it starts with the words of the requests.
export function tabsToolText(facts: HarnessFacts) {
  return [
    `Tab, close, rename, order, pane: control ${facts.controls} of the Sidecar display area. One change for each call.`,
    `A tab is named by the \`path\` of its file, as \`show\` was given it.${facts.plus}`,
    'Actions and their fields:',
    `- \`list\`: the open tabs in the order of the row, with path and title, the tab in view, the unread tabs, and what the person sees of the pane.${facts.listScreen}`,
    `- \`close\`, \`path\`: close the tab. The file stays on disk.${facts.lastClose}`,
    '- `rename`, `path`, `title`: give the tab a new title. The "+" list shows it too.',
    '- `move`, `path`, `position`: put the tab at that place in the order that `list` gives. Position 1 is the first tab of `list`.',
    `- \`view\`, \`path\`, and as an option one place, \`heading\` or \`line\`: show the document of the tab and make it unread. With a place, the view starts at that heading, or at the heading of the section that has the line. Give a heading as \`list\` or the error gives it.`,
    ...facts.pane,
    'To open a document as a new tab, or a new version of a document in its tab, use the tool `show`.',
  ].join('\n')
}

// The reason that `show` refuses a call before it reads a file, or '' when it reads the files. `isOneLine` and `isDocument`
// are the checks of the title and of the paths.
export function showCallError(input: { path?: unknown; title?: unknown; replaces?: unknown }, isOneLine: (title: string) => boolean, isDocument: (path: string) => boolean) {
  const { path, title } = input
  if (typeof path !== 'string' || typeof title !== 'string' || title === '') return toolError('give `path` and `title` as text.')
  if (!isOneLine(title)) return toolError(ONE_LINE)
  if (!isDocument(path)) return toolError(`${path} is not the absolute path of a .md file.`)
  if (input.replaces === undefined) return ''
  if (typeof input.replaces === 'string' && isDocument(input.replaces)) return ''
  return toolError('give `replaces` as the absolute path of a .md file: the version before this document.')
}

// The reason that `show` refuses the version `replaces` after the read of its file, or ''. With no open tab and no file that
// can be read, the link to it would open nothing.
export function replacesError(replaces: Replaced, tabs: { path: string }[]) {
  if (replaces.isReadable || tabs.some(one => one.path === replaces.path)) return ''
  return toolError(`cannot read ${replaces.path}, the document of \`replaces\`. Give the path of the version before this document, or no \`replaces\`.`)
}

// The band while the documents are not on the screen: whether /band hid it, whether the person collapsed it, whether a survey
// holds it, whether it has no room for the line "New to read", and the title that the line names ('' with no line).
export type NoticeState = { isHidden: boolean; isCollapsed: boolean; hasSurvey: boolean; isTooShort: boolean; title: string }

// What the band says about the documents: '' when no document is unread.
export function noticeNote(band: NoticeState) {
  if (band.title === '') return ''
  const line = `the line "New to read: ${band.title}"`
  if (band.isHidden) return `The person hid the band above the prompt with /band, so ${line} is not on the screen.`
  if (band.isCollapsed) return `The person collapsed the band above the prompt, so ${line} is not on the screen. Tell the person that Ctrl+X Ctrl+A expands it.`
  if (band.hasSurvey) return `A survey holds the band above the prompt now. After the survey, the band has ${line}.`
  if (band.isTooShort) return `The terminal has no room for ${line} in the band above the prompt now.`
  return `The band above the prompt has ${line}.`
}

// The note of a document in Pi while the pane beside the chat has no room and the full window is closed.
export const PI_OFF_SCREEN = 'The document is not on the screen. The command /sidecar opens it in the full window.'

// The note for each reply that speaks about a document: '' while the pane or the full window shows it. `place` is the note of
// the pane or of the window (`paneNoteOf`, `PI_PANE_CLOSED`, `PI_OFF_SCREEN`, `documentWindowNote`), and `band` the state of the
// band while the documents are not on the screen. `showReply`, `moveReply`, `viewReply`
// and `openPaneReply` take this note. A session with no screen has no person, so its note gives no instructions.
export function documentNote(isInteractive: boolean, place: string, band?: NoticeState) {
  if (!isInteractive) return 'No person sees this session: it has no screen.'
  return [place, band ? noticeNote(band) : ''].filter(one => one !== '').join(' ')
}

// The file of the tab changed during the call of `view`, and the place is wrong for the new text. `note` is the
// `documentNote`: the reply says that the tab is in view only when the person sees it.
export function viewErrorReply(wrong: string, path: string, note: string) {
  return `${wrong} The file changed during the call. ${viewReply(path, '', note)}`
}

// '' when the full window (or the pane of Pi, `where`) shows the tab in view, else what the person sees in its place: no room
// for a body, or the "+" list.
export function documentWindowNote(window: { isTooShort: boolean; isPicking: boolean }, where: 'full window' | 'pane' = 'full window') {
  const taller = where === 'pane' ? 'the terminal is taller or the prompt is shorter' : 'the terminal is taller'
  if (window.isTooShort) return `The terminal has no room for a document in the ${where} now. The ${where} shows the document again when ${taller}.`
  return window.isPicking ? `The ${where} shows the list of the documents ("+"). A press on the tab of a document shows the document.` : ''
}

// The reply of `open_pane` that opens the full window of Pi. `note` is the `documentWindowNote`.
export function windowOpenReply(note: string) {
  return note === '' ? WINDOW_OPEN : `${WINDOW_OPEN} ${note}`
}

// The reply of `view` while the full window of Pi is open.
export function windowTabReply(path: string, at: string, note: string) {
  return note === '' ? `The tab ${path} is in view${at}.` : `The tab ${path} is the tab that the full window shows${at}. ${note}`
}

// The reply of `close_pane` in Pi for the full window, or for a pane (`where`). `note` is the `noticeNote` after the close.
export function closedReply(note: string, hasTabs: boolean, where: 'full window' | 'pane' = 'full window') {
  const closed = where === 'pane' ? 'The pane is closed.' : 'The full window of `/sidecar` is closed.'
  return [closed, note, hasTabs ? 'The tabs stay.' : 'No tab is open.'].filter(one => one !== '').join(' ')
}

// The reply of the action `list`. `head` says what the person sees: `openPaneReply` of the `documentNote`, or
// `windowOpenReply`. `isPicking`: the "+" list is in view. `screen` is the screen note (`screenNote`), or null when the person
// does not see the document.
export function tabListReply(tabs: ReadTab[], shown: string, { head, isPicking, screen }: { head: string; isPicking: boolean; screen: string | null }) {
  if (tabs.length === 0) return `${head} No tab is open.`
  const isSeen = screen !== null && !isPicking
  const lines = tabs.map((one, index) => {
    const marks = [...(isSeen && one.path === shown ? ['in view'] : []), ...(one.unread === undefined ? [] : ['unread'])]
    return `${index + 1}. "${one.title}", ${one.path}${marks.length > 0 ? ` (${marks.join(', ')})` : ''}`
  })
  const old = tabs.find(one => one.path === shown)?.old
  const version = old === undefined ? [] : [`The tab in view shows an older version of its document: ${old}.`]
  const end = isPicking ? ['The list of the documents ("+") is in view.'] : screen === null ? [] : [...version, screen]
  return [`${head} The open tabs, in the order of the row:`, ...lines, ...end].join('\n')
}

// The names of the two groups of the "+" list.
export const GROUP_LABELS = { open: 'Open', closed: 'Finished or closed' }

import type { EngineInterface } from 'claude-code'
import type { Tab } from '../types/index.d.ts'
import { isDocument, isOneLine } from './helpers'
import { drawn, keys, PANE, readDocs, readPicking, readShown, updateDocs } from './state'
import { changeList } from './store'
import { close, moveTab, openPane, putInView, select } from './actions'
import { placeNow } from './focus'

// The tools of the sidecar part: their descriptions, the input checks, and the actions of the tool `tabs`.

// A drawing shows the first 100,000 characters of its text.
const MAX_CHARACTERS = 100_000

// The description of the tool gives the procedure and the document folder of the project.
// The rule for when to use the tool is in the instruction file of the person.
// The mod adds no text to the system prompt. The skill `ledger` gives the rules of the ledger (skills/ledger/SKILL.md).
function procedure(folder: string) {
  return [
    'Show a Markdown file in the display area beside the chat. Procedure:',
    `1. Write the document as a Markdown file. Put a new document in ${folder}. To show a Markdown file that exists, use its path.`,
    '2. Call this tool with the absolute `path` of the file and a short `title`.',
    '3. In the chat, write one line that names the document. Do not repeat its content.',
    '',
    'To change a document that is shown, edit its file. The display area then shows the new text. A Mermaid block in the document shows as a diagram.',
    '',
    'A plan gets the title `Plan: <plan name>`. A plan has a section `## Tasks` with one line `- [ ] <step>` for each step of the work. To show who does a step, add ` :: <agent> (<model>)` at the end of its line. When a step starts, change its line to `- [~] <step>`. When a step is done, change its line to `- [x] <step>`.',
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
// `isPlaced` false: it waits for room; `isShown` false: behind the pane of another mod), and the last draw: a pane
// above the prompt of a narrow terminal draws one line (`isLine`). The entry comes first: `isLine` is not drawn anew
// while the pane is not drawn.
export async function paneNote($: EngineInterface) {
  const entry = (await $.ui.panes()).find(one => one.id === PANE)
  if (!entry) return 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'
  if (!entry.isPlaced) return 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'
  if (!entry.isShown) return 'The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area.'
  if (drawn.isLine) return 'The pane shows only one line above the prompt, because the terminal has no room for it. Tell the person that the command /sidecar opens it in the full window.'
  return ''
}

// The tool `tabs`. The search of the tools reads the start of the description: it starts with the words of the requests.
const TABS_DESCRIPTION = [
  'Tab, close, rename, order, pane: control the tabs and the pane of the Sidecar display area. One change for each call.',
  'A tab is named by the `path` of its file, as `show` was given it. The "+" tab opens the list of closed documents: it is not a tab of this tool.',
  'Actions and their fields:',
  '- `list`: the open tabs in the order of the row, with path and title, the tab in view, and what the person sees of the pane.',
  '- `close`, `path`: close the tab. The file stays on disk. The close of the last tab closes the pane.',
  '- `rename`, `path`, `title`: give the tab a new title. The list of closed documents shows it too.',
  '- `move`, `path`, `position`: put the tab at that place in the order that `list` gives. Position 1 is the first tab of `list`.',
  '- `view`, `path`: show the document of the tab.',
  '`move` and `view` do not open a closed pane.',
  '- `open_pane`: open the pane. When only the person can bring it on the screen, the reply says what to tell the person.',
  '- `close_pane`: close the pane. The tabs stay.',
  'To open a document as a new tab, use the tool `show`.',
].join('\n')

// The keys of the call that Claude Code puts beside the input of the tool.
export const RESERVED = ['tool', 'tool_use_id', 'agentId', 'requestMeta']

export type Input = { action: string; path: string; title: string; position: number }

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
async function moveByTool($: EngineInterface, { path, position }: Input) {
  await moveTab($, path, position - 1, at => at >= 0)
  if (!(await readPicking($))) putInView($, await readShown($))
  return [`The tab ${path} is at position ${position}.`, await paneNote($)].join(' ').trim()
}

async function viewByTool($: EngineInterface, { path }: Input) {
  await select($, path)
  putInView($, path)
  // As for `show`: with the keys in the tab row, the mark goes to the shown tab.
  if ((await placeNow($)) === 'tabs') keys.mark = path
  const note = await paneNote($)
  return note === '' ? `The tab ${path} is in view.` : `The tab ${path} is the tab that the pane shows. ${note}`
}

// `open_pane`: an open of a pane that Claude Code holds neither places it nor brings it to the front, nor gives the one
// line more room: only the person does. So only a closed pane gets an open. A new pane is not drawn yet: `isLine` of
// the last draw, before the close, is not true of it.
async function openPaneByTool($: EngineInterface) {
  if (!(await $.ui.panes()).some(one => one.id === PANE)) {
    drawn.isLine = false
    await openPane($, false)
  }
  return (await paneNote($)) || 'The pane is open.'
}

async function closePaneByTool($: EngineInterface) {
  await $.ui.close({ id: PANE })
  return 'The pane is closed. The tabs stay.'
}

// The actions of the tool and the fields of each action. Each field that is not in the list of the action is an error.
const ACTIONS: Record<string, { fields: string[] }> = {
  list: { fields: [] },
  close: { fields: ['path'] },
  rename: { fields: ['path', 'title'] },
  move: { fields: ['path', 'position'] },
  view: { fields: ['path'] },
  open_pane: { fields: [] },
  close_pane: { fields: [] },
}

// The work of each action. Claude Code loads a hooks module only when each call that passes `$` names its function,
// so the table holds no function.
export function runAction($: EngineInterface, input: Input) {
  switch (input.action) {
    case 'list': return listOf($)
    case 'close': return closeByTool($, input)
    case 'rename': return renameByTool($, input)
    case 'move': return moveByTool($, input)
    case 'view': return viewByTool($, input)
    case 'open_pane': return openPaneByTool($)
    default: return closePaneByTool($)
  }
}

// The input comes from a model: say what is wrong and what to send. An error changes nothing.
export async function wrongInput($: EngineInterface, input: Record<string, unknown>) {
  const names = Object.keys(ACTIONS).map(one => `\`${one}\``).join(', ')
  if (typeof input.action !== 'string' || !(input.action in ACTIONS)) return `give \`action\` as one of ${names}.`
  const fields = (ACTIONS[input.action] as { fields: string[] }).fields
  const send = fields.length === 0 ? 'no other field' : fields.map(one => `\`${one}\``).join(' and ')
  const extra = Object.keys(input).filter(one => one !== 'action' && !fields.includes(one))
  if (extra.length > 0) return `the action \`${input.action}\` takes ${send}, not ${extra.map(one => `\`${one}\``).join(', ')}.`
  for (const one of fields) if (input[one] === undefined) return `the action \`${input.action}\` needs ${send}.`
  if (fields.includes('path')) {
    if (typeof input.path !== 'string') return 'give `path` as text.'
    const list = await readDocs($)
    if (!list.some(one => one.path === input.path)) return `no open tab has the path ${input.path}. Call the action \`list\` for the paths of the open tabs.`
    const position = input.position
    if (fields.includes('position') && (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > list.length)) {
      return `give \`position\` as a whole number from 1 to ${list.length}, the number of open tabs.`
    }
  }
  if (fields.includes('title') && (typeof input.title !== 'string' || input.title.trim() === '')) return 'give `title` as text that is not empty.'
  if (fields.includes('title') && !isOneLine(input.title as string)) return ONE_LINE
  return ''
}

// The reply of the action `list`: short text for a model.
async function listOf($: EngineInterface) {
  const list = await readDocs($)
  const path = await readShown($)
  const isPicking = await readPicking($)
  const pane = (await paneNote($)) || 'The pane is open.'
  if (list.length === 0) return `${pane} No tab is open.`
  return [
    `${pane} The open tabs, in the order of the row:`,
    ...list.map((one, index) => `${index + 1}. "${one.title}", ${one.path}${!isPicking && one.path === path ? ' (in view)' : ''}`),
    ...(isPicking ? ['The list of closed documents ("+") is in view.'] : []),
  ].join('\n')
}

// The tools of the mod: `show`, whose description gives the document folder of the project, and `tabs`.
export async function registerTools($: EngineInterface, folder: string) {
  await $.tool.register({
    name: 'show',
    description: procedure(folder),
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'The absolute path of a .md file.' },
        title: { type: 'string', description: 'A short name for the tab of the document.' },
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

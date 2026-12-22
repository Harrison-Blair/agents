// The shared cases of the tool contract of the sidecar part: a call of the tool `show` or `tabs`, the tabs before it,
// and the reply or the error, and the tabs after it. Two suites run them: tests/cases.test.tsx of this mod (Claude Code),
// and the Node suite of the Pi extension. This module imports nothing: Node imports it without Claude Code.

// A tab: the path of its file and its title.
export type Doc = { path: string; title: string }

export type Case = {
  name: string
  // What shows the documents: `band`, the band above the prompt, or `pane`, the pane beside the chat: the docked pane of
  // Claude Code, or the pane of Pi in fullscreen mode from 110 columns.
  where: 'band' | 'pane'
  // A case with `harness` runs only in that harness: its text names a thing of that harness.
  harness?: 'claude' | 'pi'
  // The files, by path.
  files: Record<string, string>
  // The tabs before the call: one call of `show` for each, in this order. The last one is in view.
  before: Doc[]
  // The state of the pane before the call, when the case needs it: `closed` (a close of the pane after the calls of
  // `show`) or `open`.
  paneBefore?: 'closed' | 'open'
  // The call: the tool and its input.
  call: { tool: 'show' | 'tabs'; input: Record<string, unknown> }
  // The reply, or the text of the error.
  reply: { result: string } | { error: string }
  // The tabs after the call, in the order of the row, and the path of the tab in view. `pane`, when the case checks it:
  // `closed`, `open` (on the screen), or `waiting` (open, and the screen has no room for it).
  after: { tabs: Doc[]; view: string; pane?: 'closed' | 'open' | 'waiting' }
}

const NOTES = '/home/u/docs/notes.md'
const OTHER = '/home/u/docs/other.md'
const PLAN = '/home/u/docs/plan.md'
const DONE = '/home/u/docs/done.md'
const BARE = '/home/u/docs/bare.md'
const LONG = '/home/u/docs/long.md'

// A document of 11 lines with the headings "Notes", "Checks" and "Later".
const NOTES_TEXT = '# Notes\n\nIntro.\n\n## Checks\n\nText.\n\n## Later\n\nMore.'

const FILES: Record<string, string> = {
  [NOTES]: NOTES_TEXT,
  [OTHER]: 'Text only.',
  [PLAN]: '# Plan\n\nIntro.\n\n## Tasks\n\n- [ ] T1 Build :: builder (opus)\n- [x] T2 Review :: reviewer (gpt)\n\n## Notes\n\nEnd.',
  [DONE]: '# Plan\n\n## Tasks\n\n- [x] Done one\n',
  [BARE]: '# Plan\n\nNo tasks.',
  [LONG]: 'x'.repeat(100_001),
}

const notes = { path: NOTES, title: 'Notes' }
const other = { path: OTHER, title: 'Other' }

// The tabs after a call that changes nothing.
const same = (tabs: Doc[]) => ({ tabs, view: tabs.at(-1)?.path ?? '' })

// What the replies say after a close of the pane beside the chat, in each harness.
const CLOSED = [
  ['claude', 'Claude Code', 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'],
  ['pi', 'Pi', 'The pane is closed. The action `open_pane` opens it.'],
] as const

const HEADINGS_OF_NOTES = 'The headings of the document: "Notes", "Checks", "Later".'
const LINE_RANGE = 'sidecar: give `line` as a whole number from 1 to 11, a line of the document.'
const ONE_LINE = 'sidecar: give `title` as one line of text, with no line break, tab character, or other control character.'

// The cases of `show` and of `tabs` that each harness runs in the band, and the cases of the pane of Claude Code.
export const CASES: Case[] = [
  // show: the reply says where the document shows, and the place.
  {
    name: 'show opens a new tab in the band',
    where: 'band', files: FILES, before: [other],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes' } },
    reply: { result: 'The band above the prompt shows "Notes".' },
    after: { tabs: [other, notes], view: NOTES },
  },
  {
    name: 'show opens a new tab in the pane',
    where: 'pane', files: FILES, before: [other],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes' } },
    reply: { result: 'The display area shows "Notes".' },
    after: { tabs: [other, notes], view: NOTES },
  },
  {
    name: 'show of an open tab with a new title renames the tab and keeps its place',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'show', input: { path: NOTES, title: 'Renamed' } },
    reply: { result: 'The band above the prompt shows "Renamed".' },
    after: { tabs: [{ path: NOTES, title: 'Renamed' }, other], view: NOTES },
  },
  {
    name: 'show with a heading names the heading',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 'Checks' } },
    reply: { result: 'The band above the prompt shows "Notes" at the heading "Checks".' },
    after: same([notes]),
  },
  {
    name: 'show with a line names the heading of the section that has the line',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', line: 10 } },
    reply: { result: 'The band above the prompt shows "Notes" at the heading "Later".' },
    after: same([notes]),
  },
  {
    name: 'show with a line above the first heading gives the top of the document',
    where: 'band', files: { ...FILES, [OTHER]: 'Intro.\n\n## One\n\nText.' }, before: [],
    call: { tool: 'show', input: { path: OTHER, title: 'Other', line: 1 } },
    reply: { result: 'The band above the prompt shows "Other" at the top of the document.' },
    after: same([other]),
  },
  {
    name: 'show of a plan with an open task counts the open tasks',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: PLAN, title: 'Plan: Build' } },
    reply: { result: 'The band above the prompt shows "Plan: Build". The plan has 1 open task.' },
    after: same([{ path: PLAN, title: 'Plan: Build' }]),
  },
  {
    name: 'show of a plan whose tasks are all done says so',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: DONE, title: 'Plan: Done' } },
    reply: { result: 'The band above the prompt shows "Plan: Done". Each task of the plan is done.' },
    after: same([{ path: DONE, title: 'Plan: Done' }]),
  },
  {
    name: 'show of a plan with no task list names the skill tasks (Claude Code)',
    where: 'band', harness: 'claude', files: FILES, before: [],
    call: { tool: 'show', input: { path: BARE, title: 'Plan: Bare' } },
    reply: { result: 'The band above the prompt shows "Plan: Bare". The plan has no task list. The skill `sidecar:tasks` gives the form of a task list.' },
    after: same([{ path: BARE, title: 'Plan: Bare' }]),
  },
  {
    name: 'show of a plan with no task list names the skill tasks (Pi)',
    where: 'band', harness: 'pi', files: FILES, before: [],
    call: { tool: 'show', input: { path: BARE, title: 'Plan: Bare' } },
    reply: { result: 'The band above the prompt shows "Plan: Bare". The plan has no task list. The skill `tasks` gives the form of a task list.' },
    after: same([{ path: BARE, title: 'Plan: Bare' }]),
  },
  // show: each wrong input is refused, and the tabs stay.
  {
    name: 'show refuses a heading that the document does not have, with the list of the headings',
    where: 'band', files: FILES, before: [other],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 'Nope' } },
    reply: { error: `sidecar: the document has no heading "Nope". Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. ${HEADINGS_OF_NOTES}` },
    after: same([other]),
  },
  {
    name: 'show refuses a heading in a document with no headings',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: OTHER, title: 'Other', heading: 'Intro' } },
    reply: { error: 'sidecar: the document has no heading "Intro". Give `heading` as the text of a heading, with no `#` marks and no spaces at its ends. The document has no headings.' },
    after: same([]),
  },
  {
    name: 'show refuses a heading and a line in one call',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 'Checks', line: 5 } },
    reply: { error: 'sidecar: give `heading` or `line`, not the two.' },
    after: same([]),
  },
  {
    name: 'show refuses a heading that is not text',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 5 } },
    reply: { error: 'sidecar: give `heading` as text.' },
    after: same([]),
  },
  ...[0, 12, -1, 2.5, '3'].map(line => ({
    name: `show refuses the line ${JSON.stringify(line)} with the range of the lines`,
    where: 'band' as const, files: FILES, before: [other],
    call: { tool: 'show' as const, input: { path: NOTES, title: 'Notes', line } },
    reply: { error: LINE_RANGE },
    after: same([other]),
  })),
  {
    name: 'show refuses a title with a line break',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Two\nlines' } },
    reply: { error: ONE_LINE },
    after: same([]),
  },
  {
    name: 'show refuses a title that is not text',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 5 } },
    reply: { error: 'sidecar: give `path` and `title` as text.' },
    after: same([]),
  },
  {
    name: 'show refuses an empty title',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: '' } },
    reply: { error: 'sidecar: give `path` and `title` as text.' },
    after: same([]),
  },
  {
    name: 'show refuses a path that is not text',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: 5, title: 'Notes' } },
    reply: { error: 'sidecar: give `path` and `title` as text.' },
    after: same([]),
  },
  {
    name: 'show refuses a file that is not a .md file',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: '/home/u/docs/notes.txt', title: 'Notes' } },
    reply: { error: 'sidecar: /home/u/docs/notes.txt is not the absolute path of a .md file.' },
    after: same([]),
  },
  {
    name: 'show refuses a relative path',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: 'docs/notes.md', title: 'Notes' } },
    reply: { error: 'sidecar: docs/notes.md is not the absolute path of a .md file.' },
    after: same([]),
  },
  {
    name: 'show refuses a file that it cannot read',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: '/home/u/docs/gone.md', title: 'Gone' } },
    reply: { error: 'sidecar: cannot read /home/u/docs/gone.md.' },
    after: same([]),
  },
  {
    name: 'show refuses a file of more than 100,000 characters',
    where: 'band', files: FILES, before: [],
    call: { tool: 'show', input: { path: LONG, title: 'Long' } },
    reply: { error: `sidecar: ${LONG} has 100001 characters. The display area shows a maximum of 100000.` },
    after: same([]),
  },
  // tabs: each action.
  {
    // Pi measures its band view, so its reply in the band can give the headings on the screen (PARITY.md).
    name: 'list gives the tabs in the order of the band and the tab in view (Claude Code)',
    where: 'band', harness: 'claude', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'list' } },
    reply: { result: [
      'The band above the prompt shows the documents. The open tabs, in the order of the band:',
      `1. "Notes", ${NOTES}`,
      `2. "Other", ${OTHER} (in view)`,
      'The band does not say which part of the document is on the screen.',
    ].join('\n') },
    after: same([notes, other]),
  },
  {
    // Pi draws the band and measures its view: before the first draw, the part on the screen is not known.
    name: 'list gives the tabs in the order of the band and the tab in view (Pi)',
    where: 'band', harness: 'pi', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'list' } },
    reply: { result: [
      'The band above the prompt shows the documents. The open tabs, in the order of the band:',
      `1. "Notes", ${NOTES}`,
      `2. "Other", ${OTHER} (in view)`,
      'The part of the document on the screen is not known: the band did not measure it.',
    ].join('\n') },
    after: same([notes, other]),
  },
  {
    name: 'list gives the tabs in the order of the row of the pane',
    where: 'pane', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'list' } },
    reply: { result: [
      'The pane is open. The open tabs, in the order of the row:',
      `1. "Notes", ${NOTES}`,
      `2. "Other", ${OTHER} (in view)`,
      'The part of the document on the screen is not known: the pane did not measure it.',
    ].join('\n') },
    after: same([notes, other]),
  },
  {
    name: 'close of the tab in view shows its neighbor on the left when it has none on the right',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'close', path: OTHER } },
    reply: { result: `The tab ${OTHER} is closed. The file stays on disk.` },
    after: { tabs: [notes], view: NOTES },
  },
  {
    name: 'close of a tab that is not in view keeps the tab in view',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'close', path: NOTES } },
    reply: { result: `The tab ${NOTES} is closed. The file stays on disk.` },
    after: { tabs: [other], view: OTHER },
  },
  {
    name: 'rename gives the tab a new title',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: 'Guide' } },
    reply: { result: `The tab ${NOTES} has the title "Guide".` },
    after: { tabs: [{ path: NOTES, title: 'Guide' }, other], view: OTHER },
  },
  {
    name: 'move puts the tab at the position',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'move', path: OTHER, position: 1 } },
    reply: { result: `The tab ${OTHER} is at position 1.` },
    after: { tabs: [other, notes], view: OTHER },
  },
  {
    name: 'view with a heading shows the tab at the heading in the band',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Later' } },
    reply: { result: `The band above the prompt shows the tab ${NOTES} at the heading "Later".` },
    after: { tabs: [notes, other], view: NOTES },
  },
  {
    name: 'view with a heading shows the tab at the heading in the pane',
    where: 'pane', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Later' } },
    reply: { result: `The tab ${NOTES} is in view at the heading "Later".` },
    after: { tabs: [notes, other], view: NOTES },
  },
  {
    name: 'view with no place shows the tab',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES } },
    reply: { result: `The band above the prompt shows the tab ${NOTES}.` },
    after: { tabs: [notes, other], view: NOTES },
  },
  {
    name: 'close_pane closes the pane and keeps the tabs',
    where: 'pane', files: FILES, before: [notes], paneBefore: 'open',
    call: { tool: 'tabs', input: { action: 'close_pane' } },
    reply: { result: 'The pane is closed. The tabs stay.' },
    after: { ...same([notes]), pane: 'closed' },
  },
  {
    name: 'open_pane opens a closed pane with the tabs',
    where: 'pane', files: FILES, before: [notes, other], paneBefore: 'closed',
    call: { tool: 'tabs', input: { action: 'open_pane' } },
    reply: { result: 'The pane is open.' },
    after: { ...same([notes, other]), pane: 'open' },
  },
  {
    name: 'open_pane on an open pane says that it is open',
    where: 'pane', files: FILES, before: [notes], paneBefore: 'open',
    call: { tool: 'tabs', input: { action: 'open_pane' } },
    reply: { result: 'The pane is open.' },
    after: { ...same([notes]), pane: 'open' },
  },
  // A closed pane: no reply says that the band shows the documents, and `list` gives no tab in view.
  ...CLOSED.flatMap(([harness, name, note]): Case[] => [
    {
      name: `list with a closed pane gives the tabs and no tab in view (${name})`,
      where: 'pane', harness, files: FILES, before: [notes, other], paneBefore: 'closed',
      call: { tool: 'tabs', input: { action: 'list' } },
      reply: { result: [`${note} The open tabs, in the order of the row:`, `1. "Notes", ${NOTES}`, `2. "Other", ${OTHER}`].join('\n') },
      after: { ...same([notes, other]), pane: 'closed' },
    },
    {
      name: `view with a closed pane says that the pane is closed (${name})`,
      where: 'pane', harness, files: FILES, before: [notes, other], paneBefore: 'closed',
      call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Later' } },
      reply: { result: `The tab ${NOTES} is the tab that the pane shows at the heading "Later". ${note}` },
      after: { tabs: [notes, other], view: NOTES, pane: 'closed' },
    },
    {
      name: `move with a closed pane says that the pane is closed (${name})`,
      where: 'pane', harness, files: FILES, before: [notes, other], paneBefore: 'closed',
      call: { tool: 'tabs', input: { action: 'move', path: OTHER, position: 1 } },
      reply: { result: `The tab ${OTHER} is at position 1. ${note}` },
      after: { tabs: [other, notes], view: OTHER, pane: 'closed' },
    },
  ]),
  {
    name: 'close_pane on a closed pane gives the same reply',
    where: 'pane', files: FILES, before: [notes], paneBefore: 'closed',
    call: { tool: 'tabs', input: { action: 'close_pane' } },
    reply: { result: 'The pane is closed. The tabs stay.' },
    after: { ...same([notes]), pane: 'closed' },
  },
  {
    name: 'close of the last tab closes the pane',
    where: 'pane', files: FILES, before: [notes], paneBefore: 'open',
    call: { tool: 'tabs', input: { action: 'close', path: NOTES } },
    reply: { result: `The tab ${NOTES} is closed. The file stays on disk.` },
    after: { tabs: [], view: '', pane: 'closed' },
  },
  {
    name: 'open_pane on a screen with no room for the pane says what to tell the person (Claude Code)',
    where: 'band', harness: 'claude', files: FILES, before: [notes], paneBefore: 'closed',
    call: { tool: 'tabs', input: { action: 'open_pane' } },
    reply: { result: 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.' },
    after: { ...same([notes]), pane: 'waiting' },
  },
  {
    name: 'open_pane opens the full window of /sidecar (Pi)',
    where: 'band', harness: 'pi', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'open_pane' } },
    reply: { result: 'The full window of `/sidecar` is open.' },
    after: same([notes]),
  },
  {
    name: 'close_pane says that the band shows the documents and that the tabs stay (Pi)',
    where: 'band', harness: 'pi', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'close_pane' } },
    reply: { result: 'The full window of `/sidecar` is closed. The band above the prompt shows the documents. The tabs stay.' },
    after: same([notes, other]),
  },
  // tabs: each wrong input is refused, and the tabs stay.
  {
    name: 'view refuses a heading that the document does not have',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Nope' } },
    reply: { error: `sidecar: the document has no heading "Nope". Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. ${HEADINGS_OF_NOTES}` },
    after: same([notes, other]),
  },
  ...[0, 12, 2.5, '3'].map(line => ({
    name: `view refuses the line ${JSON.stringify(line)} with the range of the lines`,
    where: 'band' as const, files: FILES, before: [notes, other],
    call: { tool: 'tabs' as const, input: { action: 'view', path: NOTES, line } },
    reply: { error: LINE_RANGE },
    after: same([notes, other]),
  })),
  {
    name: 'tabs refuses an action that it does not have, with the list of the actions',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'delete', path: NOTES } },
    reply: { error: 'sidecar: give `action` as one of `list`, `close`, `rename`, `move`, `view`, `open_pane`, `close_pane`.' },
    after: same([notes]),
  },
  {
    name: 'tabs refuses a field that the action does not take',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'close', path: NOTES, title: 'X' } },
    reply: { error: 'sidecar: the action `close` takes `path`, not `title`.' },
    after: same([notes]),
  },
  {
    name: 'tabs refuses a place for an action that takes no place',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'list', heading: 'Notes' } },
    reply: { error: 'sidecar: the action `list` takes no other field, not `heading`.' },
    after: same([notes]),
  },
  {
    name: 'tabs refuses an action with a field missing',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES } },
    reply: { error: 'sidecar: the action `rename` needs `path` and `title`.' },
    after: same([notes]),
  },
  {
    name: 'tabs refuses a path that is not text',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'close', path: 5 } },
    reply: { error: 'sidecar: give `path` as text.' },
    after: same([notes]),
  },
  {
    name: 'tabs refuses a path of no open tab',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'close', path: OTHER } },
    reply: { error: `sidecar: no open tab has the path ${OTHER}. Call the action \`list\` for the paths of the open tabs.` },
    after: same([notes]),
  },
  ...[0, 3, 1.5, '1'].map(position => ({
    name: `move refuses the position ${JSON.stringify(position)} with the range of the positions`,
    where: 'band' as const, files: FILES, before: [notes, other],
    call: { tool: 'tabs' as const, input: { action: 'move', path: NOTES, position } },
    reply: { error: 'sidecar: give `position` as a whole number from 1 to 2, the number of open tabs.' },
    after: same([notes, other]),
  })),
  {
    name: 'view refuses a heading and a line in one call',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Checks', line: 5 } },
    reply: { error: 'sidecar: give `heading` or `line`, not the two.' },
    after: same([notes, other]),
  },
  {
    name: 'view refuses a heading that is not text',
    where: 'band', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 5 } },
    reply: { error: 'sidecar: give `heading` as text.' },
    after: same([notes, other]),
  },
  {
    name: 'rename refuses a title that is not text',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: 5 } },
    reply: { error: 'sidecar: give `title` as text that is not empty.' },
    after: same([notes]),
  },
  {
    name: 'rename refuses an empty title',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: ' ' } },
    reply: { error: 'sidecar: give `title` as text that is not empty.' },
    after: same([notes]),
  },
  {
    name: 'rename refuses a title with a tab character',
    where: 'band', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: 'A\tB' } },
    reply: { error: ONE_LINE },
    after: same([notes]),
  },
]

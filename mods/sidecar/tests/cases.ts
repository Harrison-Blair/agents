// The shared cases of the tool contract of the sidecar part: a call of the tool `show` or `tabs`, the tabs before it,
// and the reply or the error, and the tabs after it. Two suites run them: tests/cases.test.tsx of this mod (Claude Code),
// and the Node suite of the Pi extension. It also has the example list of the band, with its frames, for both harnesses.
// This module imports nothing: Node imports it without Claude Code.

// A tab: the path of its file and its title.
export type Doc = { path: string; title: string }

// A document of a tab after the call: `unread` counts the shows and the views, and `versions` are the paths of the versions
// before it.
export type ReadDoc = Doc & { unread?: number; versions?: string[] }

export type ReadCase = {
  name: string
  // What shows the documents: `pane`, the pane beside the chat (the docked pane of Claude Code, or the pane of Pi in
  // fullscreen mode from 110 columns), or `narrow`, a terminal where the pane is not on the screen: Claude Code while the
  // pane waits for room, and Pi in regular mode.
  where: 'narrow' | 'pane'
  // A case with `harness` runs only in that harness: its text names a thing of that harness.
  harness?: 'claude' | 'pi'
  // The files, by path.
  files: Record<string, string>
  // The tabs before the call: one call of `show` for each, in this order. The last one is in view.
  before: Doc[]
  // The file that goes away after those calls, with its tab open.
  gone?: string
  // The state of the pane before the call, when the case needs it: `closed` (a close of the pane after the calls of
  // `show`) or `open`.
  paneBefore?: 'closed' | 'open'
  // The call: the tool and its input.
  call: { tool: 'show' | 'tabs'; input: Record<string, unknown> }
  // The reply, or the text of the error.
  reply: { result: string } | { error: string }
  // The tabs after the call, in the order of the row, and the path of the tab in view. `pane`, when the case checks it:
  // `closed`, `open` (on the screen), or `waiting` (open, and the screen has no room for it).
  after: { tabs: ReadDoc[]; view: string; pane?: 'closed' | 'open' | 'waiting' }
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

// What the replies say after a close of the pane beside the chat, in each harness.
const CLOSED = [
  ['claude', 'Claude Code', 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'],
  ['pi', 'Pi', 'The pane is closed.'],
] as const

const HEADINGS_OF_NOTES = 'The headings of the document: "Notes", "Checks", "Later".'
const LINE_RANGE = 'sidecar: give `line` as a whole number from 1 to 11, a line of the document.'
const ONE_LINE = 'sidecar: give `title` as one line of text, with no line break, tab character, or other control character.'
// The tabs after a call that changes nothing: each has the number of its show. No person acts in a case, so each document
// of a show stays unread.
const unread = (doc: Doc, count: number): ReadDoc => ({ ...doc, unread: count })
const still = (tabs: Doc[]) => ({ tabs: tabs.map((one, at) => unread(one, at + 1)), view: tabs.at(-1)?.path ?? '' })

const NEXT = '/home/u/docs/next.md'
const READ_FILES = { ...FILES, [NEXT]: '# Notes, round 2' }
const next = { path: NEXT, title: 'Notes 2' }

// Why the document is not on the screen of a narrow terminal, in each harness.
const NARROW = [
  ['claude', 'Claude Code', 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'],
  ['pi', 'Pi', 'The document is not on the screen. The command /sidecar opens it in the full window.'],
] as const

export const READ_CASES: ReadCase[] = [
  // Each call that a tool refuses: the texts of the errors are the same in each harness, and no tab changes.
  // show: each wrong input is refused, and the tabs stay.
  {
    name: 'show refuses a heading that the document does not have, with the list of the headings',
    where: 'narrow', files: FILES, before: [other],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 'Nope' } },
    reply: { error: `sidecar: the document has no heading "Nope". Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. ${HEADINGS_OF_NOTES}` },
    after: still([other]),
  },
  {
    name: 'show refuses a heading in a document with no headings',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: OTHER, title: 'Other', heading: 'Intro' } },
    reply: { error: 'sidecar: the document has no heading "Intro". Give `heading` as the text of a heading, with no `#` marks and no spaces at its ends. The document has no headings.' },
    after: still([]),
  },
  {
    name: 'show refuses a heading and a line in one call',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 'Checks', line: 5 } },
    reply: { error: 'sidecar: give `heading` or `line`, not the two.' },
    after: still([]),
  },
  {
    name: 'show refuses a heading that is not text',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 5 } },
    reply: { error: 'sidecar: give `heading` as text.' },
    after: still([]),
  },
  ...[0, 12, -1, 2.5, '3'].map(line => ({
    name: `show refuses the line ${JSON.stringify(line)} with the range of the lines`,
    where: 'narrow' as const, files: FILES, before: [other],
    call: { tool: 'show' as const, input: { path: NOTES, title: 'Notes', line } },
    reply: { error: LINE_RANGE },
    after: still([other]),
  })),
  {
    name: 'show refuses a title with a line break',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 'Two\nlines' } },
    reply: { error: ONE_LINE },
    after: still([]),
  },
  {
    name: 'show refuses a title that is not text',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: 5 } },
    reply: { error: 'sidecar: give `path` and `title` as text.' },
    after: still([]),
  },
  {
    name: 'show refuses an empty title',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: NOTES, title: '' } },
    reply: { error: 'sidecar: give `path` and `title` as text.' },
    after: still([]),
  },
  {
    name: 'show refuses a path that is not text',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: 5, title: 'Notes' } },
    reply: { error: 'sidecar: give `path` and `title` as text.' },
    after: still([]),
  },
  {
    name: 'show refuses a file that is not a .md file',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: '/home/u/docs/notes.txt', title: 'Notes' } },
    reply: { error: 'sidecar: /home/u/docs/notes.txt is not the absolute path of a .md file.' },
    after: still([]),
  },
  {
    name: 'show refuses a relative path',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: 'docs/notes.md', title: 'Notes' } },
    reply: { error: 'sidecar: docs/notes.md is not the absolute path of a .md file.' },
    after: still([]),
  },
  {
    name: 'show refuses a file that it cannot read',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: '/home/u/docs/gone.md', title: 'Gone' } },
    reply: { error: 'sidecar: cannot read /home/u/docs/gone.md.' },
    after: still([]),
  },
  {
    name: 'show refuses a file of more than 100,000 characters',
    where: 'narrow', files: FILES, before: [],
    call: { tool: 'show', input: { path: LONG, title: 'Long' } },
    reply: { error: `sidecar: ${LONG} has 100001 characters. The display area shows a maximum of 100000.` },
    after: still([]),
  },
  // tabs: each wrong input is refused, and the tabs stay.
  {
    name: 'view refuses a heading that the document does not have',
    where: 'narrow', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Nope' } },
    reply: { error: `sidecar: the document has no heading "Nope". Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. ${HEADINGS_OF_NOTES}` },
    after: still([notes, other]),
  },
  ...[0, 12, 2.5, '3'].map(line => ({
    name: `view refuses the line ${JSON.stringify(line)} with the range of the lines`,
    where: 'narrow' as const, files: FILES, before: [notes, other],
    call: { tool: 'tabs' as const, input: { action: 'view', path: NOTES, line } },
    reply: { error: LINE_RANGE },
    after: still([notes, other]),
  })),
  {
    name: 'tabs refuses an action that it does not have, with the list of the actions',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'delete', path: NOTES } },
    reply: { error: 'sidecar: give `action` as one of `list`, `close`, `rename`, `move`, `view`, `open_pane`, `close_pane`.' },
    after: still([notes]),
  },
  {
    name: 'tabs refuses a field that the action does not take',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'close', path: NOTES, title: 'X' } },
    reply: { error: 'sidecar: the action `close` takes `path`, not `title`.' },
    after: still([notes]),
  },
  {
    name: 'tabs refuses a place for an action that takes no place',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'list', heading: 'Notes' } },
    reply: { error: 'sidecar: the action `list` takes no other field, not `heading`.' },
    after: still([notes]),
  },
  {
    name: 'tabs refuses an action with a field missing',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES } },
    reply: { error: 'sidecar: the action `rename` needs `path` and `title`.' },
    after: still([notes]),
  },
  {
    name: 'tabs refuses a path that is not text',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'close', path: 5 } },
    reply: { error: 'sidecar: give `path` as text.' },
    after: still([notes]),
  },
  {
    name: 'tabs refuses a path of no open tab',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'close', path: OTHER } },
    reply: { error: `sidecar: no open tab has the path ${OTHER}. Call the action \`list\` for the paths of the open tabs.` },
    after: still([notes]),
  },
  ...[0, 3, 1.5, '1'].map(position => ({
    name: `move refuses the position ${JSON.stringify(position)} with the range of the positions`,
    where: 'narrow' as const, files: FILES, before: [notes, other],
    call: { tool: 'tabs' as const, input: { action: 'move', path: NOTES, position } },
    reply: { error: 'sidecar: give `position` as a whole number from 1 to 2, the number of open tabs.' },
    after: still([notes, other]),
  })),
  {
    name: 'view refuses a heading and a line in one call',
    where: 'narrow', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Checks', line: 5 } },
    reply: { error: 'sidecar: give `heading` or `line`, not the two.' },
    after: still([notes, other]),
  },
  {
    name: 'view refuses a heading that is not text',
    where: 'narrow', files: FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 5 } },
    reply: { error: 'sidecar: give `heading` as text.' },
    after: still([notes, other]),
  },
  {
    name: 'rename refuses a title that is not text',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: 5 } },
    reply: { error: 'sidecar: give `title` as text that is not empty.' },
    after: still([notes]),
  },
  {
    name: 'rename refuses an empty title',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: ' ' } },
    reply: { error: 'sidecar: give `title` as text that is not empty.' },
    after: still([notes]),
  },
  {
    name: 'rename refuses a title with a tab character',
    where: 'narrow', files: FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: 'A\tB' } },
    reply: { error: ONE_LINE },
    after: still([notes]),
  },
  // show
  {
    name: 'show opens a new unread tab in the pane',
    where: 'pane', files: READ_FILES, before: [other],
    call: { tool: 'show', input: { path: NOTES, title: 'Notes' } },
    reply: { result: 'The display area shows "Notes".' },
    after: { tabs: [unread(other, 1), unread(notes, 2)], view: NOTES },
  },
  ...NARROW.flatMap(([harness, name, note]): ReadCase[] => [
    {
      name: `show in a narrow terminal says that the band has the line "New to read" (${name})`,
      where: 'narrow', harness, files: READ_FILES, before: [other],
      call: { tool: 'show', input: { path: NOTES, title: 'Notes', heading: 'Checks' } },
      reply: { result: `"Notes" is the tab that the display area shows at the heading "Checks". ${note} The band above the prompt has the line "New to read: Notes".` },
      after: { tabs: [unread(other, 1), unread(notes, 2)], view: NOTES },
    },
    {
      name: `show of a plan in a narrow terminal names it with no "Plan: ", and counts the open tasks (${name})`,
      where: 'narrow', harness, files: READ_FILES, before: [],
      call: { tool: 'show', input: { path: PLAN, title: 'Plan: Build' } },
      reply: { result: `"Plan: Build" is the tab that the display area shows. ${note} The band above the prompt has the line "New to read: Build". The plan has 1 open task.` },
      after: { tabs: [unread({ path: PLAN, title: 'Plan: Build' }, 1)], view: PLAN },
    },
    {
      name: `view in a narrow terminal makes the tab the newest unread tab (${name})`,
      where: 'narrow', harness, files: READ_FILES, before: [notes, other],
      call: { tool: 'tabs', input: { action: 'view', path: NOTES } },
      reply: { result: `The tab ${NOTES} is the tab that the pane shows. ${note} The band above the prompt has the line "New to read: Notes".` },
      after: { tabs: [unread(notes, 3), unread(other, 2)], view: NOTES },
    },
    {
      name: `list in a narrow terminal gives the unread tabs, and no tab in view (${name})`,
      where: 'narrow', harness, files: READ_FILES, before: [notes, other],
      call: { tool: 'tabs', input: { action: 'list' } },
      reply: { result: [
        `${note} The band above the prompt has the line "New to read: Other". The open tabs, in the order of the row:`,
        `1. "Notes", ${NOTES} (unread)`,
        `2. "Other", ${OTHER} (unread)`,
      ].join('\n') },
      after: still([notes, other]),
    },
    {
      name: `move in a narrow terminal says what the person sees (${name})`,
      where: 'narrow', harness, files: READ_FILES, before: [notes, other],
      call: { tool: 'tabs', input: { action: 'move', path: OTHER, position: 1 } },
      reply: { result: `The tab ${OTHER} is at position 1. ${note} The band above the prompt has the line "New to read: Other".` },
      after: { tabs: [unread(other, 2), unread(notes, 1)], view: OTHER },
    },
  ]),
  {
    name: 'show of an open tab again makes it the newest unread tab, with no version, and keeps its place',
    where: 'pane', files: READ_FILES, before: [notes, other],
    call: { tool: 'show', input: { path: NOTES, title: 'Renamed' } },
    reply: { result: 'The display area shows "Renamed".' },
    after: { tabs: [unread({ path: NOTES, title: 'Renamed' }, 3), unread(other, 2)], view: NOTES },
  },
  {
    name: 'show with `replaces` takes the place of the tab of the version before',
    where: 'pane', files: READ_FILES, before: [notes, other],
    call: { tool: 'show', input: { ...next, replaces: NOTES } },
    reply: { result: 'The display area shows "Notes 2".' },
    after: { tabs: [{ ...next, unread: 3, versions: [NOTES] }, unread(other, 2)], view: NEXT },
  },
  {
    name: 'show with `replaces` of a closed tab opens a tab at the end, with the version before',
    where: 'pane', files: READ_FILES, before: [other],
    call: { tool: 'show', input: { ...next, replaces: NOTES } },
    reply: { result: 'The display area shows "Notes 2".' },
    after: { tabs: [unread(other, 1), { ...next, unread: 2, versions: [NOTES] }], view: NEXT },
  },
  {
    name: 'show with `replaces` of an open tab whose file is gone takes its place, with no version before it',
    where: 'pane', files: READ_FILES, before: [notes, other], gone: NOTES,
    call: { tool: 'show', input: { ...next, replaces: NOTES } },
    reply: { result: 'The display area shows "Notes 2".' },
    after: { tabs: [{ ...next, unread: 3 }, unread(other, 2)], view: NEXT },
  },
  {
    name: 'show refuses a `replaces` that is not the path of a document',
    where: 'pane', files: READ_FILES, before: [notes],
    call: { tool: 'show', input: { ...next, replaces: 'notes.md' } },
    reply: { error: 'sidecar: give `replaces` as the absolute path of a .md file: the version before this document.' },
    after: still([notes]),
  },
  {
    name: 'show refuses a `replaces` with no open tab and no file',
    where: 'pane', files: READ_FILES, before: [notes],
    call: { tool: 'show', input: { ...next, replaces: '/home/u/docs/gone.md' } },
    reply: { error: 'sidecar: cannot read /home/u/docs/gone.md, the document of `replaces`. Give the path of the version before this document, or no `replaces`.' },
    after: still([notes]),
  },
  // tabs
  {
    name: 'list gives the tab in view and the unread tabs of the pane',
    where: 'pane', files: READ_FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'list' } },
    reply: { result: [
      'The pane is open. The open tabs, in the order of the row:',
      `1. "Notes", ${NOTES} (unread)`,
      `2. "Other", ${OTHER} (in view, unread)`,
      'The part of the document on the screen is not known: the pane did not measure it.',
    ].join('\n') },
    after: still([notes, other]),
  },
  {
    name: 'view in the pane makes the tab unread',
    where: 'pane', files: READ_FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'view', path: NOTES, heading: 'Later' } },
    reply: { result: `The tab ${NOTES} is in view at the heading "Later".` },
    after: { tabs: [unread(notes, 3), unread(other, 2)], view: NOTES },
  },
  {
    name: 'rename keeps the tab unread',
    where: 'pane', files: READ_FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'rename', path: NOTES, title: 'Renamed' } },
    reply: { result: `The tab ${NOTES} has the title "Renamed".` },
    after: { tabs: [unread({ path: NOTES, title: 'Renamed' }, 1), unread(other, 2)], view: OTHER },
  },
  {
    name: 'close of the tab in view shows its neighbor, which stays unread',
    where: 'narrow', files: READ_FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'close', path: OTHER } },
    reply: { result: `The tab ${OTHER} is closed. The file stays on disk.` },
    after: { tabs: [unread(notes, 1)], view: NOTES },
  },
  ...CLOSED.map(([harness, name, note]): ReadCase => ({
    name: `list after a close of the pane gives the line "New to read" of the band (${name})`,
    where: 'pane', harness, files: READ_FILES, before: [notes, other], paneBefore: 'closed',
    call: { tool: 'tabs', input: { action: 'list' } },
    reply: { result: [`${note} The band above the prompt has the line "New to read: Other". The open tabs, in the order of the row:`, `1. "Notes", ${NOTES} (unread)`, `2. "Other", ${OTHER} (unread)`].join('\n') },
    after: { ...still([notes, other]), pane: 'closed' },
  })),
  {
    name: 'close_pane closes the pane, and the band has the line "New to read"',
    where: 'pane', files: READ_FILES, before: [notes], paneBefore: 'open',
    call: { tool: 'tabs', input: { action: 'close_pane' } },
    reply: { result: 'The pane is closed. The band above the prompt has the line "New to read: Notes". The tabs stay.' },
    after: { ...still([notes]), pane: 'closed' },
  },
  {
    name: 'open_pane opens a closed pane, and the document stays unread',
    where: 'pane', files: READ_FILES, before: [notes], paneBefore: 'closed',
    call: { tool: 'tabs', input: { action: 'open_pane' } },
    reply: { result: 'The pane is open.' },
    after: { ...still([notes]), pane: 'open' },
  },
  {
    name: 'open_pane opens the full window of /sidecar, and the document stays unread (Pi)',
    where: 'narrow', harness: 'pi', files: READ_FILES, before: [notes],
    call: { tool: 'tabs', input: { action: 'open_pane' } },
    reply: { result: 'The full window of `/sidecar` is open.' },
    after: still([notes]),
  },
  {
    name: 'close_pane says that the band has the line "New to read" (Pi)',
    where: 'narrow', harness: 'pi', files: READ_FILES, before: [notes, other],
    call: { tool: 'tabs', input: { action: 'close_pane' } },
    reply: { result: 'The full window of `/sidecar` is closed. The band above the prompt has the line "New to read: Other". The tabs stay.' },
    after: still([notes, other]),
  },
]

// The example list of the band: the list file, the plans that it names (a plan that is not here is missing), and the whole frame
// of the band at two widths, without and with the finished rows. Claude Code and Pi draw the same frames.
export const BAND_EXAMPLE = {
  list: [
    '# Requests',
    '- [~] Import limits as a new filter :: importer-owner (opus-5-6, claude)',
    '    now: second review',
    '    plan: /plans/import.md',
    '- [x] Keep drafts out of the feed :: filters-owner (opus-5-6, claude)',
    '    now: merged',
    '- [!] Archive pages :: page-owner (opus-5-6, claude)',
    '    now: choose what Ctrl-C does with an open page',
    '    plan: /plans/page.md',
    '- [ ] Home page :: home-owner (opus-5-6, claude)',
    '    now: wait for the merge of Archive pages',
    '    plan: /plans/none.md',
    '- [~] Search results that start at the matched words :: search-owner (opus-5-6, claude)',
    '    now: first questions',
    '    plan: /plans/search.md',
    '- [!] Export to file :: export-owner (sonnet-5-6, claude)',
    '    now: choose the format',
    '    plan: /plans/export.md',
    '- [-] Color for the margins :: color-owner (opus-5-6, claude)',
    '    now: later',
    '    plan: /plans/none.md',
    '- [ ] Run on the test computer :: test-owner (opus-5-6, claude)',
    '    now: wait for the merge of Archive pages',
    '    plan: /plans/test.md',
  ].join('\n'),
  plans: {
    'import.md': [
      '## Tasks',
      '- [x] You pick a file once, and the server keeps the file open :: importer-builder (opus-5-6, claude)',
      '  - [~] Review :: importer-reviewer (gpt-6.2-sol, codex)',
      '- [~] Each import gives a report :: importer-builder (opus-5-6, claude)',
      '- [ ] The import limit shows in the app :: importer-builder (opus-5-6, claude)',
    ].join('\n'),
    'page.md': [
      '## Tasks',
      '- [~] The page keeps its history :: page-builder (opus-5-6, claude)',
      '- [ ] Ctrl-C leaves the page :: page-builder (opus-5-6, claude)',
      '- [ ] The page shows the owner :: page-builder (opus-5-6, claude)',
    ].join('\n'),
    'search.md': '# Plan\n\nNo tasks yet.\n',
    'export.md': '# Plan\n\nNo tasks yet.\n',
    'test.md': '# Plan\n\nNo tasks yet.\n',
  } as Record<string, string>,
  frames: [
    { columns: 107, isCompletedShown: false, lines: [
      '╭─ Requests ─────────────────────────────────────────────────────────────────────────── ▸ Show completed ─╮',
      '│ ● Import limits as a new filter                           in-progress  importer-owner     opus-5-6    › │',
      '│   ✓ You pick a file once, and the server keeps the file…  done         importer-builder   opus-5-6    › │',
      '│     ● Review                                              in-progress  importer-reviewer  gpt-6.2-sol › │',
      '│   ● Each import gives a report                            in-progress  importer-builder   opus-5-6    › │',
      '│   □ The import limit shows in the app                     to-do        importer-builder   opus-5-6    › │',
      '│ ▲ Archive pages                                           needs-you    page-owner         opus-5-6    › │',
      '│   ● The page keeps its history                            in-progress  page-builder       opus-5-6    › │',
      '│   □ Ctrl-C leaves the page                                to-do        page-builder       opus-5-6    › │',
      '│   □ The page shows the owner                              to-do        page-builder       opus-5-6    › │',
      '│ □ Home page                                               to-do        home-owner         opus-5-6      │',
      '│ ● Search results that start at the matched words          in-progress  search-owner       opus-5-6    › │',
      '│ ▲ Export to file                                          needs-you    export-owner       sonnet-5-6  › │',
      '│ – Color for the margins                                   on-hold      color-owner        opus-5-6      │',
      '│ □ Run on the test computer                                to-do        test-owner         opus-5-6    › │',
      '╰─────────────────────────────────────────────────────────────────────────────────────────────────────────╯',
    ] },
    { columns: 107, isCompletedShown: true, lines: [
      '╭─ Requests ─────────────────────────────────────────────────────────────────────────── ▾ Hide completed ─╮',
      '│ ● Import limits as a new filter                           in-progress  importer-owner     opus-5-6    › │',
      '│   ✓ You pick a file once, and the server keeps the file…  done         importer-builder   opus-5-6    › │',
      '│     ● Review                                              in-progress  importer-reviewer  gpt-6.2-sol › │',
      '│   ● Each import gives a report                            in-progress  importer-builder   opus-5-6    › │',
      '│   □ The import limit shows in the app                     to-do        importer-builder   opus-5-6    › │',
      '│ ✓ Keep drafts out of the feed                             done         filters-owner      opus-5-6      │',
      '│ ▲ Archive pages                                           needs-you    page-owner         opus-5-6    › │',
      '│   ● The page keeps its history                            in-progress  page-builder       opus-5-6    › │',
      '│   □ Ctrl-C leaves the page                                to-do        page-builder       opus-5-6    › │',
      '│   □ The page shows the owner                              to-do        page-builder       opus-5-6    › │',
      '│ □ Home page                                               to-do        home-owner         opus-5-6      │',
      '│ ● Search results that start at the matched words          in-progress  search-owner       opus-5-6    › │',
      '│ ▲ Export to file                                          needs-you    export-owner       sonnet-5-6  › │',
      '│ – Color for the margins                                   on-hold      color-owner        opus-5-6      │',
      '│ □ Run on the test computer                                to-do        test-owner         opus-5-6    › │',
      '╰─────────────────────────────────────────────────────────────────────────────────────────────────────────╯',
    ] },
    { columns: 60, isCompletedShown: false, lines: [
      '╭─ Requests ──────────────────────────── ▸ Show completed ─╮',
      '│ ● Import limits as a new filter      importer-owner    › │',
      '│   ✓ You pick a file once, and the …  importer-builder  › │',
      '│     ● Review                         importer-reviewer › │',
      '│   ● Each import gives a report       importer-builder  › │',
      '│   □ The import limit shows in the …  importer-builder  › │',
      '│ ▲ Archive pages                      page-owner        › │',
      '│   ● The page keeps its history       page-builder      › │',
      '│   □ Ctrl-C leaves the page           page-builder      › │',
      '│   □ The page shows the owner         page-builder      › │',
      '│ □ Home page                          home-owner          │',
      '│ ● Search results that start at the…  search-owner      › │',
      '│ ▲ Export to file                     export-owner      › │',
      '│ – Color for the margins              color-owner         │',
      '│ □ Run on the test computer           test-owner        › │',
      '╰──────────────────────────────────────────────────────────╯',
    ] },
    { columns: 60, isCompletedShown: true, lines: [
      '╭─ Requests ──────────────────────────── ▾ Hide completed ─╮',
      '│ ● Import limits as a new filter      importer-owner    › │',
      '│   ✓ You pick a file once, and the …  importer-builder  › │',
      '│     ● Review                         importer-reviewer › │',
      '│   ● Each import gives a report       importer-builder  › │',
      '│   □ The import limit shows in the …  importer-builder  › │',
      '│ ✓ Keep drafts out of the feed        filters-owner       │',
      '│ ▲ Archive pages                      page-owner        › │',
      '│   ● The page keeps its history       page-builder      › │',
      '│   □ Ctrl-C leaves the page           page-builder      › │',
      '│   □ The page shows the owner         page-builder      › │',
      '│ □ Home page                          home-owner          │',
      '│ ● Search results that start at the…  search-owner      › │',
      '│ ▲ Export to file                     export-owner      › │',
      '│ – Color for the margins              color-owner         │',
      '│ □ Run on the test computer           test-owner        › │',
      '╰──────────────────────────────────────────────────────────╯',
    ] },
  ],
}

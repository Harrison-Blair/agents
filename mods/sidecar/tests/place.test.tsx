import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { FOLDER, NOTES, PLAN, START, engine, pane, partsOf, press, scroll, show, topOf } from './helpers'
import type { Drawn, Mount } from './helpers'

// The place of the tool `show` and of the action `view`, the parts of the drawing, and the headings on the screen.
// The pane of `pane(60)` has 15 rows below the tab area. The test posts the rows of each part, as the rulers do.

const TABS = 'mcp__sidecar__tabs'
const SHOW = 'mcp__sidecar__show'

function tabsCall($: Engine, input: Record<string, unknown>) {
  return $.tool.run({ tool: TABS, tool_use_id: 'call', ...input } as never) as Promise<{ result?: string; deny?: string }>
}
function showAt($: Engine, path: string, title: string, place: Record<string, unknown>) {
  return $.tool.run({ tool: SHOW, tool_use_id: 'call', path, title, ...place } as never) as Promise<{ result?: string; deny?: string }>
}

// A guide of 26 lines. Sections (first line, heading): 1 "Guide", 5 "Checks", 8 "The \`show\` tool" (directly below text),
// 15 "Notes", 18 "Notes", 25 "Three" (3 spaces before ###, directly below text). The `# x` line is in a code block.
// The lines 21 to 24 are no headings: 4 spaces before #, no space after #, and a title with === below it.
const GUIDE = [
  '# Guide', '', 'Intro.', '', '## Checks', '', 'Run them.', '## The `show` tool', 'Text.', '', '```', '# x', '```', '',
  '## Notes', 'First notes.', '', '## Notes', 'Second notes.', '', '    # four spaces', '#x', 'Title', '===', '   ### Three', 'End.',
].join('\n')
// The empty rows above each part: none above the first part and above a heading directly below text.
const GAPS = [0, 1, 0, 1, 1, 0]
// Each part has 10 rows: the parts start at the rows 0, 11, 21, 32, 43, and 53. The document has 63 rows, so the last
// first row of the view is 48.
const STARTS = [0, 11, 21, 32, 43, 53]
const NAMES = '"Guide", "Checks", "The `show` tool", "Notes", "Three"'

// The rulers post the rows of each part, and the ruler of the pane the rows of the document.
async function measure(ui: Mount, rows: number[], gaps: number[]) {
  for (const [at, one] of rows.entries()) await (ui as never as { post: (data: object, scope: object) => Promise<void> }).post({ rows: one }, { in: `ruler ${at}` })
  const total = rows.reduce((sum, one, at) => sum + one + (gaps[at] as number), 0)
  await (ui as never as { post: (data: object, scope: object) => Promise<void> }).post({ rows: total }, { in: 'pane-ruler' })
}

// The guide in a tab, in a pane that measured it.
async function guide($: Engine, on: Parameters<typeof engine>[0], place: Record<string, unknown> = {}) {
  const files: Record<string, string> = { [NOTES]: GUIDE }
  const seen = engine(on, files)
  const shown = await showAt($, NOTES, 'Guide', place)
  const ui = await $.ui.mount(pane(60))
  await measure(ui, [10, 10, 10, 10, 10, 10], GAPS)
  return { ui, shown, files, seen }
}

// The document Box of the pane holds one Box for each part: the drawing of the part, then its ruler.
async function partBoxes(ui: Mount) {
  return ((await partsOf(ui)).document?.children?.[0]?.children ?? []) as Drawn[]
}

// The note of a pane that is not on the screen or that is closed, and the note of the line of the band that names an unread
// document.
const NOT_SHOWN = 'The pane is not on the screen: Claude Code shows it when the screen has room for it. In a terminal, the command /sidecar opens it now: tell the person.'
const CLOSED = 'The pane is closed. The action `open_pane` asks Claude Code to open it, and its reply says what to tell the person.'
const NEW_TO_READ = 'The band above the prompt has the line "New to read: Guide".'

test('R22, R25, C28: heading "Checks" puts the heading "## Checks" at the first row of the view', async ($, on) => {
  const { ui, shown } = await guide($, on, { heading: 'Checks' })
  expect(shown.result).toBe('The display area shows "Guide" at the heading "Checks".')
  expect(await topOf(ui)).toBe(11)
  await ui.unmount()
})

test('R25: a heading too near the end puts the view at its end', async ($, on) => {
  const { ui } = await guide($, on, { heading: 'Three' })
  expect(await topOf(ui)).toBe(48)
  await ui.unmount()
})

test('R22, R24, C29, C31, C32, C33, C35: a text that is no heading of the document is refused, the error names the headings, and nothing changes', async ($, on) => {
  const { ui, seen } = await guide($, on)
  const opens = seen.opens.length
  // C29: the marks of the text stay. C31: no such heading. C32: # marks, an empty text. C33: a # line in a code block.
  // C35: 4 spaces before #, no space after #, a title with === below it.
  for (const heading of ['The show tool', 'Nope', '## Checks', '', 'x', 'four spaces', '# four spaces', 'Title', ' Checks']) {
    const ran = await showAt($, NOTES, 'Other title', { heading })
    expect(ran.deny).toBe(`sidecar: the document has no heading ${JSON.stringify(heading)}. Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. The headings of the document: ${NAMES}.`)
  }
  expect((await tabsCall($, { action: 'view', path: NOTES, heading: 'Nope' })).deny).toBe(`sidecar: the document has no heading "Nope". Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. The headings of the document: ${NAMES}.`)
  // Nothing changed: the title, the opens, and the view.
  expect([(await tabsCall($, { action: 'list' })).result?.split('\n')[1], seen.opens.length, await topOf(ui)]).toEqual([`1. "Guide", ${NOTES} (in view, unread)`, opens, 0])
  // C35: a line with 3 spaces before ### is a heading.
  expect((await showAt($, NOTES, 'Guide', { heading: 'Three' })).result).toBe('The display area shows "Guide" at the heading "Three".')
  await ui.unmount()
})

test('R22: the heading rule of the drawing: 1 to 6 #, then a space or the end; a closing run of # and the end spaces are not text', async ($, on) => {
  engine(on, { [NOTES]: ['###### Six', 'text', '', '####### Seven', '', '#', '', '## Closed ##', '', '## Spaces   ', '', '#\tTab', '', '## Use C#'].join('\n') })
  for (const heading of ['Six', 'Closed', 'Spaces', 'Use C#']) {
    expect((await showAt($, NOTES, 'Doc', { heading })).result).toBe(`The display area shows "Doc" at the heading ${JSON.stringify(heading)}.`)
  }
  for (const heading of ['Seven', '', 'Closed ##', 'Spaces   ', 'Tab', 'Use C']) {
    expect((await showAt($, NOTES, 'Doc', { heading })).deny).toBe(`sidecar: the document has no heading ${JSON.stringify(heading)}. Give \`heading\` as the text of a heading, with no \`#\` marks and no spaces at its ends. The headings of the document: "Six", "Closed", "Spaces", "Use C#".`)
  }
  // The line "#" is a heading with no text: a section that no place names. Line 7 is in it.
  expect((await showAt($, NOTES, 'Doc', { line: 7 })).result).toBe('The display area shows "Doc" at the heading "".')
})

test('R22: a document with no heading says so in the error', async ($, on) => {
  engine(on, { [NOTES]: 'Only text.\n' })
  expect((await showAt($, NOTES, 'Text', { heading: 'Any' })).deny).toBe('sidecar: the document has no heading "Any". Give `heading` as the text of a heading, with no `#` marks and no spaces at its ends. The document has no headings.')
})

test('R22, C34: of two headings "Notes" the first is the target; a line in the second section selects the second', async ($, on) => {
  const { ui } = await guide($, on, { heading: 'Notes' })
  expect(await topOf(ui)).toBe(32)
  expect((await tabsCall($, { action: 'view', path: NOTES, line: 19 })).result).toBe(`The tab ${NOTES} is in view at the heading "Notes".`)
  expect(await topOf(ui)).toBe(43)
  await ui.unmount()
})

test('R23: a line selects the heading of its section; the heading line is in its own section', async ($, on) => {
  const { ui } = await guide($, on)
  for (const [line, top, name] of [[5, 11, 'Checks'], [7, 11, 'Checks'], [8, 21, 'The `show` tool'], [14, 21, 'The `show` tool'], [26, 48, 'Three'], [4, 0, 'Guide']] as const) {
    expect((await tabsCall($, { action: 'view', path: NOTES, line })).result).toBe(`The tab ${NOTES} is in view at the heading ${JSON.stringify(name)}.`)
    expect([line, await topOf(ui)]).toEqual([line, top])
  }
  await ui.unmount()
})

test('R23, C36: line 1 of a document that starts with text is the top of the document', async ($, on) => {
  const files: Record<string, string> = { [NOTES]: 'Intro.\n\n## Later\n\nText.' }
  engine(on, files)
  await show($, NOTES, 'Doc')
  const ui = await $.ui.mount(pane(60))
  await measure(ui, [30, 30], [0, 1])
  await scroll($, 20)
  expect(await topOf(ui)).toBe(20)
  for (const line of [1, 2]) {
    expect((await tabsCall($, { action: 'view', path: NOTES, line })).result).toBe(`The tab ${NOTES} is in view at the top of the document.`)
    expect(await topOf(ui)).toBe(0)
  }
  expect((await showAt($, NOTES, 'Doc', { line: 3 })).result).toBe('The display area shows "Doc" at the heading "Later".')
  expect(await topOf(ui)).toBe(31)
  // A document that starts with blank lines: the blank lines draw nothing, and line 1 is the top.
  files[NOTES] = '\n\n## First\n\nText.\n\n## Second\n\nText.'
  await show($, NOTES, 'Doc')
  await measure(ui, [30, 30], [0, 1])
  await scroll($, 20)
  expect((await showAt($, NOTES, 'Doc', { line: 1 })).result).toBe('The display area shows "Doc" at the top of the document.')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('R24, C37: line 0 and the line after the last line are refused with the range; the last line is accepted', async ($, on) => {
  const { ui, files } = await guide($, on)
  for (const line of [0, 27, -1, 2.5, '3']) {
    expect((await tabsCall($, { action: 'view', path: NOTES, line })).deny).toBe('sidecar: give `line` as a whole number from 1 to 26, a line of the document.')
    expect((await showAt($, NOTES, 'Guide', { line })).deny).toBe('sidecar: give `line` as a whole number from 1 to 26, a line of the document.')
  }
  expect(await topOf(ui)).toBe(0)
  expect((await tabsCall($, { action: 'view', path: NOTES, line: 26 })).result).toBe(`The tab ${NOTES} is in view at the heading "Three".`)
  // A text that ends with a line break has one more line: the empty line after it, as the band counts lines.
  files[PLAN] = 'a\r\nb\n'
  expect((await showAt($, PLAN, 'Two', { line: 4 })).deny).toBe('sidecar: give `line` as a whole number from 1 to 3, a line of the document.')
  await ui.unmount()
})

test('R21, C38: heading and line in one call are refused, a heading that is not text is refused, and other fields stay refused', async ($, on) => {
  const { ui } = await guide($, on)
  expect((await showAt($, NOTES, 'Guide', { heading: 'Checks', line: 5 })).deny).toBe('sidecar: give `heading` or `line`, not the two.')
  expect((await tabsCall($, { action: 'view', path: NOTES, heading: 'Checks', line: 5 })).deny).toBe('sidecar: give `heading` or `line`, not the two.')
  expect((await tabsCall($, { action: 'view', path: NOTES, heading: 5 })).deny).toBe('sidecar: give `heading` as text.')
  expect((await tabsCall($, { action: 'view', path: NOTES, top: 5 })).deny).toBe('sidecar: the action `view` takes `path`, and as an option `heading` or `line`, not `top`.')
  expect((await tabsCall($, { action: 'close', path: NOTES, heading: 'Checks' })).deny).toBe('sidecar: the action `close` takes `path`, not `heading`.')
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('R21: the input schema of show and of tabs has heading and line', async ($, on) => {
  const seen = engine(on, {})
  await $.session.start({ cwd: '/home/u/app', surface: 'terminal', isInteractive: false } as never)
  for (const name of ['show', 'tabs']) {
    const { properties } = (seen.tools[name] as { inputSchema: { properties: Record<string, { type: string }> } }).inputSchema
    expect([name, properties.heading?.type, properties.line?.type]).toEqual([name, 'string', 'integer'])
  }
})

test('R22, C30: list names the heading as the text that heading takes, and view accepts it', async ($, on) => {
  const { ui } = await guide($, on)
  await scroll($, 15)
  const listed = (await tabsCall($, { action: 'list' })).result as string
  expect(listed.split('\n').at(-1)).toBe('On the screen: "The `show` tool". Cut at the top: the view starts inside a section. Cut at the bottom: a section continues below the view.')
  const name = JSON.parse(/"The .*tool"/.exec(listed.split('\n').at(-1) as string)?.[0] as string) as string
  expect((await tabsCall($, { action: 'view', path: NOTES, heading: name })).result).toBe(`The tab ${NOTES} is in view at the heading "The \`show\` tool".`)
  expect(await topOf(ui)).toBe(21)
  await ui.unmount()
})

test('R28, C44: list names the headings whose first row is on the screen, and the cuts at the top and at the bottom', async ($, on) => {
  const { ui } = await guide($, on)
  const screen = async () => ((await tabsCall($, { action: 'list' })).result as string).split('\n').at(-1)
  // Rows 0 to 14: "Guide" and "Checks" start there. "Checks" goes on to row 20.
  expect(await screen()).toBe('On the screen: "Guide", "Checks". Cut at the bottom: a section continues below the view.')
  // C44: rows 5 to 19. The view starts inside "Guide".
  await scroll($, 5)
  expect(await screen()).toBe('On the screen: "Checks". Cut at the top: the view starts inside a section. Cut at the bottom: a section continues below the view.')
  // Rows 6 to 20: "Checks" ends at the last row, and "The \`show\` tool" starts on the row after the view.
  await scroll($, 1)
  expect(await screen()).toBe('On the screen: "Checks". Cut at the top: the view starts inside a section.')
  // Rows 11 to 25: the view starts at "Checks", and "The \`show\` tool" continues below it.
  await scroll($, 5)
  expect(await screen()).toBe('On the screen: "Checks", "The `show` tool". Cut at the bottom: a section continues below the view.')
  // Rows 10 to 24: the empty row above "Checks" is not in a section.
  await scroll($, -1)
  expect(await screen()).toBe('On the screen: "Checks", "The `show` tool". Cut at the bottom: a section continues below the view.')
  // Rows 48 to 62, the end: "Three" starts at row 53 and ends at the last row.
  await scroll($, 100)
  expect(await screen()).toBe('On the screen: "Three". Cut at the top: the view starts inside a section.')
  // Rows 44 to 58 with parts of 1 row less: no heading starts there.
  await scroll($, -4)
  await measure(ui, [10, 10, 10, 10, 30, 10], GAPS)
  expect(await screen()).toBe('On the screen: no heading. Cut at the top: the view starts inside a section. Cut at the bottom: a section continues below the view.')
  await ui.unmount()
})

test('R28: a document that fits names each heading with no cut; with no measure the part on the screen is not known', async ($, on) => {
  const FITS = `${FOLDER}/fits.md`
  // The line "#" is a heading with no text: no place names it, so list does not name it.
  engine(on, { [FITS]: '## A\n\nOne.\n\n#\n\n## B\n\nTwo.' })
  await show($, FITS, 'Doc')
  const screen = async () => ((await tabsCall($, { action: 'list' })).result as string).split('\n').at(-1)
  const unknown = 'The part of the document on the screen is not known: the pane did not measure it.'
  expect(await screen()).toBe(unknown)
  const ui = await $.ui.mount(pane(60))
  await measure(ui, [3, 1, 3], [0, 1, 1])
  expect(await screen()).toBe('On the screen: "A", "B".')
  // The pane is closed: no part of the document is on the screen.
  await tabsCall($, { action: 'close_pane' })
  expect(await screen()).toBe(`1. "Doc", ${FITS} (unread)`)
  await ui.unmount()
})

test('R26, C39, R3: a place by view while the pane is closed says that the pane is closed; the pane view starts at the target when the pane draws the document', async ($, on) => {
  engine(on, { [NOTES]: GUIDE })
  await $.session.start(START)
  await show($, NOTES, 'Guide')
  await tabsCall($, { action: 'close_pane' })
  expect((await tabsCall($, { action: 'view', path: NOTES, heading: 'Notes' })).result).toBe(`The tab ${NOTES} is the tab that the pane shows at the heading "Notes". ${CLOSED} ${NEW_TO_READ}`)
  await tabsCall($, { action: 'open_pane' })
  const ui = await $.ui.mount(pane(60))
  // The first draw has no measure: the view stays at the top.
  expect(await topOf(ui)).toBe(0)
  await measure(ui, [10, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(32)
  await ui.unmount()
})

test('R26, C39, R6: a place while Claude Code moved the pane above the prompt says that the pane is not on the screen; the view starts at the target when the pane is docked again', async ($, on) => {
  engine(on, { [NOTES]: GUIDE })
  await $.session.start(START)
  await show($, NOTES, 'Guide')
  const above = await $.ui.mount({ ...pane(60), props: { ...pane(60).props, placement: 'inline' }, viewport: { columns: 102, rows: 58, isFullscreen: true } } as never)
  await above.drawn()
  expect((await showAt($, NOTES, 'Guide', { heading: 'Checks' })).result).toBe(`"Guide" is the tab that the display area shows at the heading "Checks". ${NOT_SHOWN} ${NEW_TO_READ}`)
  await above.unmount()
  const ui = await $.ui.mount(pane(60))
  await measure(ui, [10, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(11)
  await ui.unmount()
})

test('R26, C39, R1: a show with a place on a terminal with no room for the pane says that the pane is not on the screen, and names the line of the band', async ($, on) => {
  engine(on, { [NOTES]: GUIDE }, false)
  await $.session.start(START)
  expect((await showAt($, NOTES, 'Guide', { heading: 'Checks' })).result).toBe(`"Guide" is the tab that the display area shows at the heading "Checks". ${NOT_SHOWN} ${NEW_TO_READ}`)
})

test('R26, C40: a drawing that arrives late above the target moves the view to the target after the new measure', async ($, on) => {
  const { ui } = await guide($, on, { heading: 'Notes' })
  expect(await topOf(ui)).toBe(32)
  // A Mermaid diagram in the first part: the part has 20 rows more.
  await measure(ui, [30, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(52)
  await ui.unmount()
})

test('review 3-2: in the pane, the close of a different tab keeps the target of the tab in view', async ($, on) => {
  const old = `${FOLDER}/old.md`
  engine(on, { [NOTES]: GUIDE, [old]: 'The old report.' })
  await show($, old, 'Old')
  await showAt($, NOTES, 'Guide', { heading: 'Notes' })
  const ui = await $.ui.mount(pane(60))
  await measure(ui, [10, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(32)
  await tabsCall($, { action: 'close', path: old })
  // A Mermaid diagram in the first part: the part has 20 rows more.
  await measure(ui, [30, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(52)
  await ui.unmount()
})

test('R26, C41: after the person scrolled, a late drawing does not move the view; also a drag of the bar and the scroll keys end the target', async ($, on) => {
  const { ui } = await guide($, on, { heading: 'Notes' })
  await scroll($, 2)
  expect(await topOf(ui)).toBe(34)
  await measure(ui, [30, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(34)
  // The bar posts a position.
  await tabsCall($, { action: 'view', path: NOTES, heading: 'Checks' })
  expect(await topOf(ui)).toBe(31)
  await (ui as never as { post: (data: object, scope: object) => Promise<void> }).post({ top: 5 }, { in: 'pane-bar' })
  await measure(ui, [40, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(5)
  await ui.unmount()
})

test('R26: a different tab that the person selects ends the target; a new call without a place ends it', async ($, on) => {
  const { ui, files } = await guide($, on, { heading: 'Notes' })
  files[PLAN] = 'Other.'
  await show($, PLAN, 'Other')
  // The person selects the guide again: the target ended, and the guide keeps its row.
  await tabsCall($, { action: 'view', path: NOTES })
  await measure(ui, [30, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(32)
  await showAt($, NOTES, 'Guide', { heading: 'Checks' })
  expect(await topOf(ui)).toBe(31)
  // A show with no place keeps the view, and the target ends.
  await show($, NOTES, 'Guide')
  await measure(ui, [10, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(31)
  await ui.unmount()
})

test('R26, C42: a change of the file after a call with a place keeps the row of the view, and the target ends', async ($, on) => {
  const { ui, files } = await guide($, on, { heading: 'Notes' })
  expect(await topOf(ui)).toBe(32)
  // The change keeps the lines of each heading, and the first part gets more rows.
  files[NOTES] = GUIDE.replace('Intro.', 'Intro, with more words.')
  await $.tool.call({ tool: 'Edit', file_path: NOTES, old_string: 'Intro.', new_string: 'Intro, with more words.', tool_use_id: 'edit' } as never)
  await measure(ui, [14, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(32)
  await ui.unmount()
})

test('review 4-5: a text that a restore reads ends the target: an undo of the change later does not move the view', async ($, on) => {
  const { ui, files } = await guide($, on, { heading: 'Checks' })
  expect(await topOf(ui)).toBe(11)
  // At /resume the file has "Costs" in place of "Checks".
  files[NOTES] = GUIDE.replace('## Checks', '## Costs')
  await $.session.start(START)
  // The person undoes the change, and the first part gets more rows.
  files[NOTES] = GUIDE
  await $.tool.call({ tool: 'Edit', file_path: NOTES, old_string: '## Costs', new_string: '## Checks', tool_use_id: 'edit' } as never)
  await measure(ui, [25, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(11)
  await ui.unmount()
})

for (const isClosed of [false, true]) {
  test(`review 4-6: a heading that the file loses between the check and the read of view gives the place error${isClosed ? ', and with the pane closed the note of the pane' : ''}`, async ($, on) => {
    const old = `${FOLDER}/old.md`
    const files: Record<string, string> = { [NOTES]: GUIDE, [old]: 'Old.' }
    const seen = engine(on, files)
    // The first read of the call checks the place. A different program changes the heading before the second read.
    let reads = -1
    seen.duringRead = async () => {
      if (reads >= 0 && seen.reads.at(-1) === NOTES && ++reads === 2) files[NOTES] = GUIDE.replace('## Checks', '## Costs')
    }
    await show($, NOTES, 'Guide')
    await show($, old, 'Old')
    if (isClosed) await tabsCall($, { action: 'close_pane' })
    reads = 0
    const viewed = await tabsCall($, { action: 'view', path: NOTES, heading: 'Checks' })
    expect([viewed.result, viewed.deny?.endsWith(`The file changed during the call.${isClosed ? ` The tab ${NOTES} is the tab that the pane shows. ${CLOSED} ${NEW_TO_READ}` : ` The tab ${NOTES} is in view.`}`), viewed.deny?.includes('Checks')]).toEqual([undefined, true, true])
  })
}

test('R27, C43: a show with no place for an open tab keeps the position', async ($, on) => {
  const { ui } = await guide($, on)
  await scroll($, 7)
  expect((await show($, NOTES, 'Guide')).result).toBe('The display area shows "Guide".')
  expect(await topOf(ui)).toBe(7)
  await ui.unmount()
})

// The plan with a task table: the parts are "Plan: demo", "Overview", "Tasks", the table, "Checks" below the table, and "Last".
const TABLE_PLAN = [
  '# Plan: demo', '', '## Overview', '', 'Text.', '', '## Tasks', '', '- [ ] T1 One', '- [ ] T2 Two', '', '## Checks', '', 'Run.', '', '## Last', '', 'End.',
].join('\n')

test('R9, R10, R25, R29, C45: in a plan tab with its task table, one empty row is above the table and one below it, and a heading below the table is the first row of the view', async ($, on) => {
  engine(on, { [PLAN]: TABLE_PLAN })
  expect((await showAt($, PLAN, 'Plan: demo', { heading: 'Checks' })).result).toBe('The display area shows "Plan: demo" at the heading "Checks". The plan has 2 open tasks.')
  const ui = await $.ui.mount(pane(60))
  // Parts: "Plan: demo" 1 row, "Overview" 3 rows, "Tasks" 1 row, the table 3 rows (one empty row above it and one below it),
  // "Checks" 3 rows, "Last" 30 rows. The parts start at the rows 0, 2, 6, 8, 12, and 16.
  const gaps = [0, 1, 1, 1, 1, 1]
  await measure(ui, [1, 3, 1, 3, 3, 30], gaps)
  expect(await topOf(ui)).toBe(12)
  expect((await tabsCall($, { action: 'view', path: PLAN, line: 16 })).result).toBe(`The tab ${PLAN} is in view at the heading "Last".`)
  expect(await topOf(ui)).toBe(16)
  // The parts of the drawing: their empty rows above, and the first part of the table is its header row.
  const boxes = await partBoxes(ui)
  expect(boxes.map(one => one.props?.marginTop)).toEqual(gaps)
  expect(boxes[3]?.children?.[0]?.props?.key).toBe('header')
  await ui.unmount()
})

test('R29: the parts of a document together are its text, each part has its own id and key, and each ruler is the last child of its part', async ($, on) => {
  // This hook is above the stand-in of mermaid-render, which the engine of the tests adds after it.
  const ids: unknown[] = []
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, ($, e, next) => {
    ids.push(e.props.id)
    return next(e)
  })
  const seen = engine(on, { [NOTES]: GUIDE, [PLAN]: TABLE_PLAN })
  await show($, NOTES, 'Guide')
  const ui = await $.ui.mount(pane(60))
  const texts = async () => (await ui.findAll({ type: 'Markdown' })).map(one => (one as { props: { text: string } }).props.text)
  // The split loses no line and adds no line.
  expect((await texts()).join('\n')).toBe(GUIDE)
  // Each draw draws each part once, with the id of its place.
  expect([...new Set(ids)]).toEqual(['0-', '1-', '2-', '3-', '4-', '5-'])
  expect(ids.length % 6).toBe(0)
  const boxes = await partBoxes(ui)
  expect(boxes.map(one => one.props?.key)).toEqual(['part 0', 'part 1', 'part 2', 'part 3', 'part 4', 'part 5'])
  expect(boxes.map(one => one.props?.marginTop)).toEqual(GAPS)
  expect(boxes.map(one => (one.children?.at(-1)?.children?.[0] as Drawn).props?.key)).toEqual(['ruler 0', 'ruler 1', 'ruler 2', 'ruler 3', 'ruler 4', 'ruler 5'])
  // A plan tab: the text up to the table, the text after it.
  ids.length = 0
  await show($, PLAN, 'Plan: demo')
  expect((await texts()).join('\n')).toBe('# Plan: demo\n\n## Overview\n\nText.\n\n## Tasks\n## Checks\n\nRun.\n\n## Last\n\nEnd.')
  expect([...new Set(ids)]).toEqual(['0-', '1-', '2-', '4-', '5-'])
  expect(seen.columns.every(one => one === 57)).toBe(true)
  await ui.unmount()
})

test('each ruler is in the empty column left of the text, so that no ruler lies over the first column of the text', async ($, on) => {
  // Claude Code does not draw the text under the region of a Client again while the document moves: the first column
  // of the text kept characters of other rows. The document Box has one empty column on the left, and the text is
  // right of it. The ruler of the pane and the ruler of each part are in that column.
  engine(on, { [NOTES]: GUIDE, [PLAN]: TABLE_PLAN })
  const ui = await $.ui.mount(pane(60))
  const place = (box: Drawn | undefined) => [box?.props?.position, box?.props?.left, box?.props?.width]
  for (const [path, title] of [[NOTES, 'Guide'], [PLAN, 'Plan: demo']] as const) {
    await show($, path, title)
    const { document } = await partsOf(ui)
    expect(document?.props?.paddingLeft).toBe(1)
    expect(place(document?.children?.at(-1))).toEqual(['absolute', 0, 1])
    const rulers = (await partBoxes(ui)).map(one => one.children?.at(-1))
    expect(rulers.length).toBeGreaterThan(1)
    for (const ruler of rulers) expect(place(ruler)).toEqual(['absolute', -1, 1])
  }
  await ui.unmount()
})

test('R29: a heading below a quote has an empty row above it; text before the first heading is a part; a blank start is no part', async ($, on) => {
  const files: Record<string, string> = { [NOTES]: '> Quote.\n## A\nText.\n  > not first\n## B' }
  engine(on, files)
  await show($, NOTES, 'Doc')
  const ui = await $.ui.mount(pane(60))
  expect((await partBoxes(ui)).map(one => one.props?.marginTop)).toEqual([0, 1, 0])
  files[NOTES] = '\n\n## A\n\nText.'
  await show($, NOTES, 'Doc')
  expect((await partBoxes(ui)).map(one => one.props?.marginTop)).toEqual([0])
  await ui.unmount()
})

test('R29: a quote with 3 spaces is a quote, with 4 spaces it is text; a heading directly below a heading has an empty row above it', async ($, on) => {
  engine(on, { [NOTES]: ['   > quote', '## A', 'x', '', '    > four', '## B', '## C', 'y', '   ', '## D'].join('\n') })
  await show($, NOTES, 'Doc')
  const ui = await $.ui.mount(pane(60))
  // A line of spaces is blank: "D" has an empty row above it.
  expect((await partBoxes(ui)).map(one => one.props?.marginTop)).toEqual([0, 1, 0, 1, 1])
  await ui.unmount()
})

test('R9, R10, R29, C11: in a plan tab one empty row is above the other lines of the section and one below them', async ($, on) => {
  engine(on, { [PLAN]: ['# Plan: x', '## Tasks', '- [ ] T1', 'Between.', '## After', 'End.', '## Last'].join('\n') })
  await show($, PLAN, 'Plan: x')
  const ui = await $.ui.mount(pane(60))
  // The parts: "Plan: x", "Tasks", the table, "Between.", "After", "Last". "After" and "Last" are directly below text: only
  // "After", the first section below the table, has an empty row above it.
  const gaps = [0, 1, 1, 1, 1, 0]
  expect((await partBoxes(ui)).map(one => one.props?.marginTop)).toEqual(gaps)
  // The parts start at the rows 0, 2, 4, 7, 9, and 11.
  await measure(ui, [1, 1, 2, 1, 2, 30], gaps)
  expect((await tabsCall($, { action: 'view', path: PLAN, heading: 'After' })).result).toBe(`The tab ${PLAN} is in view at the heading "After".`)
  expect(await topOf(ui)).toBe(9)
  await ui.unmount()
})

test('R9: in a plan tab a heading directly below the last task line has one empty row above it', async ($, on) => {
  engine(on, { [PLAN]: ['# Plan: x', '', '## Tasks', '- [ ] T1', '## After', 'End.'].join('\n') })
  await show($, PLAN, 'Plan: x')
  const ui = await $.ui.mount(pane(60))
  expect((await partBoxes(ui)).map(one => one.props?.marginTop)).toEqual([0, 1, 1, 1])
  await ui.unmount()
})

test('R9, C12: in a plan tab with the section "Tasks" at the end, no empty row is below the last part', async ($, on) => {
  const files: Record<string, string> = {}
  engine(on, files)
  // The table is the last part, also with blank lines below the task lines. Then the other text of the section is the last part.
  for (const [end, gaps] of [['', [0, 1, 1]], ['\n', [0, 1, 1]], ['\n\n\n', [0, 1, 1]], ['\n\nBelow.\n', [0, 1, 1, 1]]] as const) {
    files[PLAN] = `# Plan: x\n\n## Tasks\n\n- [ ] T1${end}`
    await show($, PLAN, 'Plan: x')
    const ui = await $.ui.mount(pane(60))
    const boxes = await partBoxes(ui)
    expect(boxes.map(one => one.props?.marginTop)).toEqual([...gaps])
    // The last child of each part is its ruler. The table has its header row and 1 task row, and no row below them.
    expect(boxes[2]?.children?.map(one => one.props?.key)).toEqual(['header', 'task 0', undefined])
    expect(boxes.map(one => [one.props?.marginBottom, one.props?.paddingBottom])).toEqual(gaps.map(() => [undefined, undefined]))
    await ui.unmount()
  }
})

test('R26: a press on a different tab ends the target; a press on the tab in view keeps it', async ($, on) => {
  const { ui, files } = await guide($, on, { heading: 'Notes' })
  files[PLAN] = 'Other.'
  await show($, PLAN, 'Other')
  await showAt($, NOTES, 'Guide', { heading: 'Notes' })
  // A press on the tab in view: the target stays, and a late drawing moves the view to it.
  await press(ui, NOTES)
  await measure(ui, [20, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(42)
  // A press on a different tab, then on the guide again: the target ended.
  await press(ui, PLAN)
  await press(ui, NOTES)
  await measure(ui, [30, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(42)
  await ui.unmount()
})

test('R26: the person opens the selector: the target ends', async ($, on) => {
  const { ui } = await guide($, on, { heading: 'Notes' })
  expect(await topOf(ui)).toBe(32)
  await press(ui, 'pick')
  await press(ui, NOTES)
  await measure(ui, [30, 10, 10, 10, 10, 10], GAPS)
  expect(await topOf(ui)).toBe(32)
  await ui.unmount()
})

test('R24: view checks the place on the file as it is now, also after a change by a different program', async ($, on) => {
  const { ui, files } = await guide($, on)
  files[NOTES] = `${GUIDE}\n\n## Added`
  expect((await tabsCall($, { action: 'view', path: NOTES, heading: 'Added' })).result).toBe(`The tab ${NOTES} is in view at the heading "Added".`)
  await ui.unmount()
})

test('C24: the reply for a plan with no section "## Tasks" says that it has no task list and names the skill sidecar:tasks, with no row form', async ($, on) => {
  engine(on, { [PLAN]: '# Plan: demo\n\n## Overview\n\nText.\n' })
  const ran = await show($, PLAN, 'Plan: demo')
  expect(ran.result).toBe('The display area shows "Plan: demo". The plan has no task list. The skill `sidecar:tasks` gives the form of a task list.')
  expect(ran.result).not.toContain('- [')
})

test('R16, review 3-1: the description of tabs names the place of view, and the headings of list while the pane shows the documents', async ($, on) => {
  const seen = engine(on, {})
  await $.session.start({ cwd: '/home/u/app', surface: 'terminal', isInteractive: false } as never)
  const text = String((seen.tools.tabs as { description: string }).description)
  expect(text).toContain('- `view`, `path`, and as an option one place, `heading` or `line`: show the document of the tab and make it unread. With a place, the view starts at that heading, or at the heading of the section that has the line.')
  expect(text).toContain('and what the person sees of the pane. While the pane shows the documents, also the headings on the screen.')
})

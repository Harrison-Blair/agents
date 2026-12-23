import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { FOLDER, PLAN, NOTES, pane, show, command, engine, partsOf, topOf, textOf, labelsOf, press, measured, scroll, START, standIn, nameOf } from './helpers'
import type { Drawn, Mount } from './helpers'

// The band part of the mod at the start of an interactive session. The session has no scratchpad, so no list file:
// the folder is empty. A test moves no time, so the timer of the band never comes due.
function bandAtRest(on: On) {
  on('clock.every', () => ({ deny: 'the test moves no time' }))
  on('fs.list', () => ({ value: [] }))
}

test('mermaid-render draws a shown document three columns narrower than the pane', async ($, on) => {
  const seen = engine(on, { [PLAN]: '# Plan\n\nStep one.' })
  const ran = await show($, PLAN, 'Plan')
  expect(ran.result).toBe('The display area shows "Plan".')
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])

  const ui = await $.ui.mount(pane(60))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('# Plan\n\nStep one.')
  // One empty column is before the document. One empty column and the scroll bar are after it.
  expect(new Set(seen.columns)).toEqual(new Set([57]))
  // The text of the document stays out of the empty column and the column of the scroll bar.
  expect(((await ui.drawn()) as Drawn).props).toMatchObject({ paddingRight: 2 })
  expect((await partsOf(ui)).document?.props).toMatchObject({ paddingLeft: 1 })
  // One document has one tab, with its close mark.
  expect(await labelsOf(ui)).toEqual(['+', 'Plan', '✕'])
  await ui.unmount()
})

test('the tool refuses a file that the display area cannot show', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'x'.repeat(100_001), '/home/u/app/main.py': 'print()' })
  for (const [path, reason] of [
    ['plan.md', 'is not the absolute path of a .md file'],
    ['/home/u/app/main.py', 'is not the absolute path of a .md file'],
    [`${FOLDER}/gone.md`, 'cannot read'],
    [PLAN, 'has 100001 characters'],
  ] as const) {
    const ran = await show($, path, 'Plan')
    expect(ran.deny).toContain(reason)
  }
  expect(seen.opens).toEqual([])
})

test('the tab area stays at the first rows of the pane, and the document moves below it', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  const moved: unknown[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e)
    return {}
  })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  for (const top of [0, 30]) {
    await scroll($, top)
    const { tabRow, cut, document, rest } = await partsOf(ui)
    // The tab area is the first part of the pane: the 3 lines of the tabs.
    expect(tabRow?.props).toEqual({ height: 3, paddingLeft: 1 })
    expect(tabRow?.children?.[0]?.props).toMatchObject({ key: 'tab-row', width: 57, height: 3 })
    // The document shows in the 15 rows below the tab area, from the row `top`.
    expect(cut?.props).toMatchObject({ overflow: 'hidden', height: 15 })
    // The document is one section: one part, with mermaid-render's drawing and the ruler of the part.
    expect(document?.children?.[0]?.children?.[0]?.children?.[0]?.type).toBe('Markdown')
    expect(await topOf(ui)).toBe(top)
    // One more row than the window: Claude Code then sends an arrow key as a scroll step.
    expect(rest[0]).toEqual({ type: 'Box', props: { height: 1 } })
    // The scroll bar is beside the document: from the first row below the tab area to the last row of the pane.
    expect(rest[1]?.props).toMatchObject({ position: 'absolute', top: 3, right: 0, width: 1 })
    expect(rest[1]?.children?.[0]?.props).toMatchObject({ key: 'pane-bar', height: 15 })
  }
  // The window of Claude Code did not move.
  expect(moved).toEqual([])
  await ui.unmount()
})

test('the wheel, the page keys, Home, and End move the document', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  // The first row in view can be row 0 to row 81: 96 rows less the 15 rows in view.
  // One page is 13 rows: the 15 rows in view, less 2 rows that repeat.
  for (const [from, by, top] of [
    ['wheel', 3, 3],
    // Fast steps of the wheel come as one sum.
    ['wheel', 25, 28],
    // An arrow key asks for one row.
    ['key', 1, 29],
    // A page key asks for the 18 rows of the window.
    ['key', 18, 42],
    // End asks for all 19 rows of the pane.
    ['key', 19, 81],
    ['wheel', 5, 81],
    ['key', -18, 68],
    // Home.
    ['key', -19, 0],
    ['key', -1, 0],
  ] as const) {
    await scroll($, by, from)
    expect(await topOf(ui)).toBe(top)
  }
  await ui.unmount()
})

test('the scroll bar shows which part of the document is in view', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  // The bar is beside the document: the 15 rows below the tab area. It has an arrow at each end and 13 rows of track.
  // The pane shows 15 of 96 rows, so the thumb has 2 of the 13 rows of the track: 13 × 15 / 96 = 2.03.
  // The first row in view can be row 0 to row 81. At row 32, the thumb is at 11 × 32 / 81 = 4.3.
  for (const [by, before, after] of [[0, 0, 11], [32, 4, 7], [48, 11, 0]] as const) {
    await scroll($, by)
    const cells = (await ui.findAll({ type: 'Text', in: 'pane-bar' })).map(cell => cell.text).join('')
    expect(cells).toBe(`▲${'│'.repeat(before)}██${'│'.repeat(after)}▼`)
  }
  await ui.unmount()
})

test('a press on an arrow moves one page, and a press or a drag on the track moves to that position', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const ui = await measured($, 96)
  const pointer = async (type: 'down' | 'move', y: number, button?: 'left') => {
    await ui.pointer({ type, x: 0, y, ...(button ? { button } : {}), in: 'pane-bar' })
    return topOf(ui)
  }
  // The bar has the 15 rows below the tab area: an arrow at row 0 and at row 14, and 13 rows of track.
  // One page is 13 rows: the 15 rows in view, less 2 rows that repeat.
  expect(await pointer('down', 14, 'left')).toBe(13)
  expect(await pointer('down', 14, 'left')).toBe(26)
  expect(await pointer('down', 0, 'left')).toBe(13)
  // The 13 rows of the track divide rows 0 to 81 in equal steps: 81 × 8 / 12 = 54.
  expect(await pointer('down', 9, 'left')).toBe(54)
  expect(await pointer('move', 13, 'left')).toBe(81)
  // A drag can go past the ends of the bar.
  expect(await pointer('move', 25, 'left')).toBe(81)
  expect(await pointer('move', -3, 'left')).toBe(0)
  expect(await pointer('move', 5, 'left')).toBe(27)
  // The pointer moves with no button down.
  expect(await pointer('move', 12)).toBe(27)
  await ui.unmount()
})

test('a document that fits has no scroll bar, and Claude Code moves its window', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  const moved: number[] = []
  on('ui.scroll', (_, e) => {
    moved.push(e.by)
    return {}
  })
  await show($, PLAN, 'Plan')
  // The 15 rows below the tab area hold the document.
  const ui = await measured($, 15)
  expect(await ui.find({ type: 'Client', key: 'pane-bar' })).toBeUndefined()
  const { cut, rest } = await partsOf(ui)
  expect(cut?.props?.height).toBeUndefined()
  expect(rest).toEqual([])
  await scroll($, 1)
  expect(moved).toEqual([1])
  expect(await topOf(ui)).toBe(0)
  await ui.unmount()
})

test('an edit of a shown file changes the document, and other files are not read', async ($, on) => {
  const files = { [PLAN]: 'First text.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('First text.')

  files[PLAN] = 'Second text.'
  await $.tool.call({ tool: 'Edit', file_path: PLAN, old_string: 'First', new_string: 'Second' })
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Second text.')

  await $.tool.call({ tool: 'Write', file_path: '/home/u/app/README.md', content: 'x' })
  expect(seen.reads).toEqual([PLAN, PLAN])
  await ui.unmount()
})

test('task edits leave the reader in another document, in search, or with the pane closed', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: '## Tasks\n- [ ] Check setup', [NOTES]: 'Release notes.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan: Upgrade')
  await show($, NOTES, 'Notes')
  const ui = await $.ui.mount(pane(60))
  async function editTask(old_string: string, new_string: string) {
    const opens = seen.opens.length
    files[PLAN] = files[PLAN]!.replace(old_string, new_string)
    await $.tool.call({ tool: 'Edit', file_path: PLAN, old_string, new_string })
    expect(seen.opens.length).toBe(opens)
  }
  await editTask('[ ]', '[~]')
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Release notes.')
  await press(ui, `close ${NOTES}`)
  await press(ui, 'pick')
  await ui.input({ key: 'search', text: 'missing', kind: 'change' })
  await editTask('[~]', '[x]')
  expect((await ui.find({ type: 'Text', text: 'No documents match your search' }))?.text).toBe('No documents match your search')
  const closed = await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'close', action: 'close_pane' } as never)
  expect(closed.result).toBe('The pane is closed. The tabs stay.')
  await editTask('Check setup', 'Check installation')
  await ui.unmount()
})

test('R1: on a narrow terminal the band shows the document, and the command opens the full window', async ($, on) => {
  const seen = engine(on, { [PLAN]: 'The plan.' }, false)
  await $.session.start(START)
  const ran = await show($, PLAN, 'Plan')
  expect(ran.result).toBe('The band above the prompt shows "Plan".')

  await $.command.run(command(109))
  expect(seen.opens.at(-1)).toEqual({ id: 'sidecar', title: 'Sidecar', placement: 'full', closeOnEscape: true })
})

// A plan with 3 open and 2 done task lines.
const TASKS = '# Plan: Demo\n\n## Tasks\n\n- [ ] One\n- [x] Two\n- [ ] Three\n- [X] Four\n- [ ] Five\n'

test('the reply for a plan states the number of open tasks', async ($, on) => {
  const files: Record<string, string> = {
    [PLAN]: TASKS,
    [NOTES]: '# Plan: Demo\n\n## Tasks\n\n- [x] One\n- [ ] Two\n',
  }
  engine(on, files)
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 3 open tasks.')
  expect((await show($, NOTES, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 1 open task.')
  // A line in Windows form ends with \r\n. Each of its task lines counts. A box at the end of the line has no text: it is no task line.
  files[NOTES] = '## Tasks\r\n\r\n- [ ] One\r\n- [ ]\r\n- [x] Two\r\n- [ ] Three\r\n'
  expect((await show($, NOTES, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 2 open tasks.')
})

test('the reply for a plan says when each task is done or when the plan has no task list', async ($, on) => {
  const files: Record<string, string> = {}
  engine(on, files)
  for (const text of ['## Tasks\n\n- [x] One\n', '## Tasks\n\n- [X] One\n']) {
    files[PLAN] = text
    expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". Each task of the plan is done.')
  }
  // A box with no space after it, and a box in a sentence, are not task lines. A task line outside the section `## Tasks`
  // does not count, and a section with no task line is no task list.
  const outside = '# Plan: Demo\n\n- [ ] Before\n\n## Tasks\n\nNo task line.\n\n## Next\n\n- [ ] After\n'
  for (const text of ['# Plan: Demo\n\nStep one.\n', '- [x]text\nWrite each step as - [ ] <step> in the list.\n', '- [ ] No section\n', outside]) {
    files[PLAN] = text
    expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has no task list. The skill `sidecar:tasks` gives the form of a task list.')
  }
})

test('the count of a plan uses each task line of its section `## Tasks` outside a fenced code block', async ($, on) => {
  // One task-line rule for the band and the count: a list mark other than "-" is no task line.
  const text = [
    '## Tasks', '',
    '- [x] Done',
    '  - [ ] Nested open',
    '* [ ] Star: no task line',
    '+ [ ] Plus: no task line',
    '    - [ ] Deep nested open',
    '~~Dropped step~~',
    '- [x] Wrap each example in a ``` fence',
    '- [ ]text',
    '-[ ] No space',
    'Write each step as - [ ] <step> in the list.',
    '',
    '```md', '- [ ] In a backtick fence', '```',
    '',
    // A fence in a list item has spaces before it.
    '  ~~~', '  - [ ] In a tilde fence', '  ~~~',
    '',
    '- [ ] After the fences',
  ].join('\n')
  engine(on, { [PLAN]: text })
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 3 open tasks.')
})

test('T1 C16: a task in progress counts as open: a plan with T1 done and T2 in progress has 1 open task', async ($, on) => {
  const files: Record<string, string> = { [PLAN]: '# Plan: Demo\n\n## Tasks\n\n- [x] T1 Band :: builder-band (opus-5-5)\n- [~] T2 Pane :: builder-pane (opus-5-5)\n' }
  engine(on, files)
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 1 open task.')
  files[PLAN] = '## Tasks\n- [~] T1\n  - [~] Review round 1\n- [x] T2\n'
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has 2 open tasks.')
})

test('T1 C11, C14, C15: the count uses the section rule, the task-line rule, and CRLF as the band does', async ($, on) => {
  const files: Record<string, string> = {}
  engine(on, files)
  const reply = async (text: string) => {
    files[PLAN] = text
    return (await show($, PLAN, 'Plan: Demo')).result.replace('The display area shows "Plan: Demo". ', '')
  }
  // C11: a "## Tasks" in a 4-backtick example with a 3-backtick line is not the section; "### T1" stays in the section.
  const fenced = ['````md', '## Tasks', '```', '- [ ] Example', '````', '## Tasks', '- [x] T1', '### T1', '- [~] T2', '## Next', '- [ ] After'].join('\n')
  expect(await reply(fenced)).toBe('The plan has 1 open task.')
  // C14: "* [ ] x", "   - [ ] x", and "- [ ]" with no text are no task lines. "- [-] x" is a task on hold: it is open.
  expect(await reply('## Tasks\n* [ ] x\n   - [ ] x\n- [-] x\n- [ ]\n- [x] Real\n')).toBe('The plan has 1 open task.')
  // A fence under a list item, with 4 or more spaces, is a fence: its task line does not count.
  expect(await reply('## Tasks\n- [ ] T1\n    ```md\n    - [ ] In a fence of a list item\n    ```\n- [x] T2\n')).toBe('The plan has 1 open task.')
  // C15: CRLF line ends give the same count as LF.
  expect(await reply('# Plan\r\n\r\n## Tasks\r\n\r\n- [x] T1\r\n- [~] T2\r\n- [ ] T3\r\n## Next\r\n- [ ] After\r\n')).toBe('The plan has 2 open tasks.')
})

test('a call whose title does not start with "Plan: " gets the reply with no task text', async ($, on) => {
  engine(on, { [PLAN]: TASKS })
  for (const title of ['Demo', 'Plan', 'Plan:Demo', 'My Plan: Demo']) {
    expect((await show($, PLAN, title)).result).toBe(`The display area shows "${title}".`)
  }
})

test('the task text of a plan follows the reply of the band', async ($, on) => {
  engine(on, { [PLAN]: TASKS }, false)
  await $.session.start(START)
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The band above the prompt shows "Plan: Demo". The plan has 3 open tasks.')
})

test('the task text of a plan follows the note about the pane', async ($, on) => {
  const seen = engine(on, { [PLAN]: TASKS, [NOTES]: TASKS })
  await show($, PLAN, 'Plan: Demo')
  // The pane is behind the pane of another mod.
  seen.pane = { isPlaced: true, isShown: false }
  const ui = await $.ui.mount(pane(100))
  await ui.drawn()
  expect((await show($, NOTES, 'Plan: Demo')).result).toBe('"Plan: Demo" is the tab that the display area shows. The pane is behind the pane of another mod. Tell the person to click the tab "Sidecar" at the top of the pane area. The plan has 3 open tasks.')
  await ui.unmount()
})

test('R6, R9: a pane that the fullscreen terminal moved above the prompt draws nothing; on the main screen a pane that nobody asked for closes, and the pane of /sidecar draws the document', async ($, on) => {
  const { seen, clock } = clocked(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const

  const narrow = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  expect(await narrow.find({ type: 'Text' })).toBeUndefined()
  expect(await narrow.find({ type: 'Markdown' })).toBeUndefined()
  await narrow.unmount()
  await clock.advance(0)

  // The main screen seats above the prompt also an open that nobody asked for, as at a continue: the mod closes it.
  const unasked = await $.ui.mount({ ...inline, viewport: { columns: 150, rows: 58, isFullscreen: false } })
  expect(await unasked.find({ type: 'Markdown' })).toBeUndefined()
  await unasked.unmount()
  await clock.advance(0)
  expect(seen.pane).toBeUndefined()
  // /sidecar asks for the seat: the pane above the prompt is the display area.
  await $.command.run({ ...command(150), presentation: { isFullscreen: false, columns: 150 } })
  const main = await $.ui.mount({ ...inline, viewport: { columns: 150, rows: 58, isFullscreen: false } })
  expect((await main.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await main.unmount()
})

test('review 4-1: on the main screen the pane of /sidecar reads the file each second, also after /clear lost the kept value of the open pane', async ($, on) => {
  const { seen, clock } = clocked(on, { [PLAN]: 'The plan.' })
  // /clear drops the values that last with the conversation. The test binds no conversation, so it gives no value of
  // `open` after the clear.
  let isCleared = false
  on('state.get', async ($, e, next) => {
    const key = (e as { key?: string }).key ?? (e as { ref?: { key?: string } }).ref?.key
    return isCleared && key === 'open' ? { value: { value: undefined, version: 0 } } : next(e)
  })
  await $.session.start(START)
  await show($, PLAN, 'Plan')
  await $.command.run({ ...command(150), presentation: { isFullscreen: false, columns: 150 } })
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  const main = await $.ui.mount({ ...inline, viewport: { columns: 150, rows: 58, isFullscreen: false } })
  seen.pane = { isPlaced: true, isShown: true }
  // /clear: the kept values of the conversation go. The pane stays on the screen.
  isCleared = true
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([PLAN, PLAN, PLAN])
  await main.unmount()
})

test('review 3-10: a draw in the dock before the callback of a draw above the prompt keeps the pane open', async ($, on) => {
  const { seen, clock } = clocked(on, { [PLAN]: 'The plan.' })
  await show($, PLAN, 'Plan')
  let closes = 0
  seen.onClose = () => void (closes += 1)
  const inline = { ...pane(98), props: { ...pane(98).props, placement: 'inline' } } as const
  // A resize: one frame above the prompt of the fullscreen terminal, then the dock again before the callback runs.
  const narrow = await $.ui.mount({ ...inline, viewport: { columns: 102, rows: 58, isFullscreen: true } })
  await narrow.unmount()
  const docked = await $.ui.mount({ ...pane(98), viewport: { columns: 150, rows: 58, isFullscreen: true } })
  expect((await docked.find({ type: 'Markdown' }))?.text).toBe('The plan.')
  await docked.unmount()
  await clock.advance(0)
  expect(closes).toBe(0)
})

test('from 110 columns the command opens the pane beside the chat, with the newest text', async ($, on) => {
  const files = { [PLAN]: 'First text.' }
  const seen = engine(on, files)
  await show($, PLAN, 'Plan')
  files[PLAN] = 'Second text.'

  await $.command.run(command(110))
  expect(seen.opens.at(-1)).toEqual({ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' })
  const ui = await $.ui.mount(pane(48))
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Second text.')
  await ui.unmount()
})

test('with no document in the project, the command opens the pane, and the selector says "No documents"', async ($, on) => {
  const seen = engine(on, {})
  expect((await $.command.run(command(200))).text).toBeUndefined()
  expect(seen.opens).toEqual([{ id: 'sidecar', title: 'Sidecar', backgroundColor: 'transparent' }])
  const ui = await $.ui.mount(pane(60))
  expect((await ui.find({ type: 'Text', text: 'No documents' }))?.props?.dimColor).toBe(true)
  expect(await labelsOf(ui)).toEqual(['+'])
  await ui.unmount()
})
// The Box around the text "No documents".
async function emptyOf(ui: Mount) {
  const find = (node: Drawn | string): Drawn | undefined => {
    if (typeof node === 'string') return undefined
    if (node.type === 'Box' && (node.children ?? []).some(kid => typeof kid !== 'string' && kid.type === 'Text' && textOf(kid) === 'No documents')) return node
    return (node.children ?? []).map(kid => find(kid as Drawn | string)).find(one => one !== undefined)
  }
  return find((await ui.drawn()) as Drawn)?.props
}

test('"No documents" is in the center of the area below the tab area, with no document and with all documents open', async ($, on) => {
  engine(on, { [PLAN]: 'The plan.' })
  // A pane of 60 columns and 16 rows: the area below the tab area is 57 columns and 15 rows.
  const center = { width: 57, height: 15, justifyContent: 'center', alignItems: 'center' }
  await $.command.run(command(200))
  const empty = await $.ui.mount(pane(60))
  expect(await emptyOf(empty)).toEqual(center)
  await empty.unmount()
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  await press(ui, 'pick')
  expect(await emptyOf(ui)).toEqual(center)
  await ui.unmount()
})

test('the engine runs the command at once during a turn', async ($, on) => {
  const commands: unknown[] = []
  on('command.register', (_, e) => {
    commands.push(e)
    return { value: { command: e.name } }
  })
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('session.info', () => ({ value: { transcriptPath: '/home/u/.claude/projects/-home-u-app/s1.jsonl' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  bandAtRest(on)
  await $.session.start(START)
  expect(commands).toEqual([
    { name: 'sidecar', description: 'Open the display area of Sidecar', immediate: true },
    { name: 'band', description: 'Hide or show the band of Sidecar above the prompt', immediate: true },
  ])
})

test('R16: the tool description says what the tool does, gives the document folder of the project and the inputs, and names the skill sidecar:pane', async ($, on) => {
  const paths = [
    '/home/u/.claude/projects/-home-u-app/s1.jsonl',
    'C:\\Users\\u\\.claude\\projects\\C--Users-u-app\\s1.jsonl',
    // A subagent has its transcript below the session folder.
    '/home/u/projects/.claude/projects/-home-u-app/s1/subagents/a1.jsonl',
  ]
  // Each start is a session of the next path. The sidecar part asks for the path before the start, the band part after it.
  let started = 0
  const descriptions: string[] = []
  on('session.info', () => ({ value: { transcriptPath: paths[started] } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => {
    if (e.name === 'show') descriptions.push(e.description)
    return { value: { tool: e.name } }
  })
  on('session.start', (_, e) => {
    started += 1
    return { cwd: e.cwd }
  })
  bandAtRest(on)
  for (const _ of paths) await $.session.start(START)

  expect(descriptions[0]).toBe([
    'Show a Markdown file in a tab of the Sidecar display area: the pane beside the chat, or the band above the prompt when the pane has no room. A Mermaid block in the file shows as a diagram.',
    `Put a new document in ${FOLDER}. To show a Markdown file that exists, use its path.`,
    'Inputs: `path`, the absolute path of a .md file. `title`, a short name for the tab. As an option, one place: `heading`, the text of a heading of the file, or `line`, a line number of the file. The view then starts at that heading, or at the heading of the section that has the line.',
    'Before your first call of this tool, load the skill `sidecar:pane` and follow it.',
  ].join('\n'))
  expect(descriptions[1]).toContain('Put a new document in C:\\Users\\u\\.claude\\sidecar\\C--Users-u-app.')
  expect(descriptions[2]).toContain('Put a new document in /home/u/projects/.claude/sidecar/-home-u-app.')
  // No procedure and no plan form: the skills give them.
  expect(descriptions[0]).not.toContain('Procedure')
  expect(descriptions[0]).not.toContain('## Tasks')
})


test('with no session started, the mod adds no section to the system prompt', async ($, on) => {
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'Intro.', scope: 'shared' }] }))
  const composed = await $.prompt.compose({
    model: 'fixture', promptModel: 'fixture', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [],
  })
  expect(composed.sections).toEqual([{ id: 'intro', text: 'Intro.', scope: 'shared' }])
})

// A stand-in whose clock moves only when the test moves it, for the read of the tab in view each second.
function clocked(on: On, files: Record<string, string>) {
  const seen = standIn(on, files)
  on('fs.read', (_, e) => {
    const path = Object.keys(files).find(one => nameOf(one) === nameOf(e.path)) ?? e.path
    seen.reads.push(path)
    const text = files[path]
    return text === undefined ? { deny: 'no such file' } : { value: text }
  })
  const clock = mock.clock(on)
  // Each write of the texts of the documents.
  const writes: string[] = []
  on('state.set', ($, e, next) => {
    if (e.key === 'texts') writes.push(e.key)
    return next(e)
  })
  return { seen, clock, writes }
}

test('C21: while a tab is in view, the pane reads its file each second and draws a text that a different program changed', async ($, on) => {
  const files = { [PLAN]: 'First text.', [NOTES]: 'Notes.' }
  const { seen, clock, writes } = clocked(on, files)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  files[PLAN] = 'Second text.'
  await clock.advance(999)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('First text.')
  seen.reads.length = 0
  writes.length = 0
  await clock.advance(1)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Second text.')
  // Only the file of the tab in view is read.
  expect([seen.reads, writes.length]).toEqual([[PLAN], 1])
  // The same text draws nothing again.
  await clock.advance(1000)
  expect([seen.reads, writes.length]).toEqual([[PLAN, PLAN], 1])
  // A file that cannot be read keeps its last text.
  delete (files as Record<string, string>)[PLAN]
  await clock.advance(1000)
  expect((await ui.find({ type: 'Markdown' }))?.text).toBe('Second text.')
  await ui.unmount()
})

test('C21, R4, review 2-7, review 3-3: the pane reads no file while the selector is in view; with a pane that waits for room the mod reads the file each second while the band draws the document, and not while the band is collapsed or /band hides it, or after a close of the pane', async ($, on) => {
  const files = { [PLAN]: 'First text.', [NOTES]: 'Notes.' }
  const { seen, clock } = clocked(on, files)
  await $.session.start(START)
  await show($, NOTES, 'Notes')
  await show($, PLAN, 'Plan')
  const ui = await $.ui.mount(pane(60))
  await press(ui, 'pick')
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([])
  await press(ui, PLAN)
  await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', action: 'close_pane' } as never)
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([])
  await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', action: 'open_pane' } as never)
  await ui.unmount()
  seen.pane = { isPlaced: false, isShown: false }
  // The band reads the file of the document that it draws. /band hides the band: no file is read.
  const band = await $.ui.mount(bandAt(83))
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([PLAN, PLAN, PLAN])
  await band.unmount()
  // Ctrl+X Ctrl+A collapsed the band: the person sees no part of the document, and no file is read.
  const collapsed = await $.ui.mount({ ...bandAt(83), props: { ...bandAt(83).props, isCollapsed: true } })
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([])
  await collapsed.unmount()
  const again = await $.ui.mount(bandAt(83))
  await $.command.run({ command: 'band', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 88 } })
  await again.redraw()
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([])
  await again.unmount()
})

// The band above the prompt of a fullscreen terminal, `bodyColumns` wide.
function bandAt(bodyColumns: number) {
  return {
    plugin: 'sidecar', surface: 'terminal', component: 'AbovePrompt', requestId: 'above-prompt',
    viewport: { columns: bodyColumns + 5, rows: 40, isFullscreen: true },
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 15, bodyColumns, scroll: { offset: 0, bodyRows: 14 }, view: {} },
  } as const
}

test('C21: a run with -p reads no file each second', async ($, on) => {
  const files = { [PLAN]: 'First text.' }
  const { seen, clock } = clocked(on, files)
  await $.session.start({ ...START, isInteractive: false })
  await show($, PLAN, 'Plan')
  seen.reads.length = 0
  await clock.advance(3000)
  expect(seen.reads).toEqual([])
})

test('T1 F1: a task line with blank text does not count: a plan whose only real task is done has each task done', async ($, on) => {
  const files: Record<string, string> = {}
  engine(on, files)
  for (const blank of ['- [ ]  ', '- [ ] \t', '- [ ]  :: builder-1 (opus-5-5)']) {
    files[PLAN] = `## Tasks\n- [x] Finished work\n${blank}\n`
    expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". Each task of the plan is done.')
  }
  files[PLAN] = '## Tasks\n- [ ]  \n'
  expect((await show($, PLAN, 'Plan: Demo')).result).toBe('The display area shows "Plan: Demo". The plan has no task list. The skill `sidecar:tasks` gives the form of a task list.')
})

import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'
import { BAND, DIR, normal, pane, standIn, START } from './helpers'
import { bandLinesOf, framesOf, parse, stillOf } from '../hooks/list.ts'
import type { Cell } from '../hooks/list.ts'
import Icon from '../hooks/icon'

// The moving icons of the band: the frames of one icon, and the button over an icon.

const PURPLE = { color: '#ca80ff', bold: false, dimColor: false }
const YELLOW = { color: 'warning', bold: true, dimColor: false }
const BLOCK = { color: '#1a1a1a', backgroundColor: 'warning', bold: true, dimColor: false }

// The props of the icon of a row with the mark `mark`, as the band gives them.
function propsOf(mark: string) {
  const list = parse('/l.md', 'l.md', `- [${mark}] Row`)
  const cells = bandLinesOf(list as NonNullable<typeof list>, { width: 60, isCompletedShown: false, tabs: [] })[0]?.cells as Cell[]
  const icon = cells.find(cell => cell.motion !== undefined) as Cell
  return { ...framesOf(icon, 'claude') as { frames: Cell[]; ms: number }, still: stillOf(icon) }
}

// Stands for Claude Code: a surface of one Client, whose state draws again at a change, and the clock.
let now = 0
function atClock(work: () => void) {
  const real = globalThis.Date
  // The test kit permits no change of `Date.now`.
  globalThis.Date = class extends real {
    static now() {
      return now
    }
  } as never
  try {
    work()
  } finally {
    globalThis.Date = real
  }
}
function surfaceOf(props: unknown, isMotionReduced = false) {
  const timers: { ms: number; tick: () => void }[] = []
  const seen = { changes: 0, timers }
  const surface = {
    state: undefined as number | undefined,
    isMotionReduced,
    elements: { Box: 'Box', Text: 'Text' },
    setState(next: number) {
      surface.state = next
      seen.changes += 1
    },
    every: (ms: number, tick: () => void) => void timers.push({ ms, tick }),
  }
  const draw = () => {
    const { type, props: style, children = [] } = Icon(props as never, surface as never) as unknown as { type: string; props?: object; children?: string[] }
    return { type, text: children.join(''), style }
  }
  // The time goes on by `ms`, and each timer runs.
  const wait = (ms: number) => {
    for (let at = 0; at < ms; at += 1) {
      now += 1
      for (const timer of timers) if (now % timer.ms === 0) timer.tick()
    }
  }
  return { ...seen, surface, draw, wait, changes: () => seen.changes }
}

test('Frames: the icon of a row in progress has a new frame of quiet mode each 120 ms, in purple', () => atClock(() => {
  now = 0
  const icon = surfaceOf(propsOf('~'))
  const drawn: unknown[] = []
  for (let at = 0; at < 9; at += 1) {
    drawn.push(icon.draw())
    icon.wait(119)
    expect(icon.draw()).toEqual(drawn.at(-1))
    icon.wait(1)
  }
  expect(drawn).toEqual(['·', '✢', '✶', '✻', '✽', '✻', '✶', '✢', '·'].map(text => ({ type: 'Text', text, style: PURPLE })))
  // The draws start one timer, and ask for one draw for each frame.
  expect([icon.timers.length, icon.changes()]).toEqual([1, 10])
}))

test('Block: the icon of a row that needs the person is a yellow ▲ and a dark ▲ on a yellow block, each for 600 ms and bold', () => atClock(() => {
  now = 0
  const icon = surfaceOf(propsOf('!'))
  const drawn: unknown[] = []
  for (let at = 0; at < 4; at += 1) {
    drawn.push(icon.draw())
    icon.wait(599)
    expect(icon.draw()).toEqual(drawn.at(-1))
    icon.wait(1)
  }
  expect(drawn).toEqual([BLOCK, YELLOW, BLOCK, YELLOW].map(style => ({ type: 'Text', text: '▲', style })))
  expect(icon.changes()).toBe(5)
}))

test('Frames: an icon that comes later is in step with the others', () => atClock(() => {
  now = 0
  const first = surfaceOf(propsOf('~'))
  first.draw()
  first.wait(290)
  const second = surfaceOf(propsOf('~'))
  second.draw()
  for (let at = 0; at < 20; at += 1) {
    now += 40 - (now % 40)
    for (const { timers } of [first, second]) for (const timer of timers) timer.tick()
    expect(second.draw()).toEqual(first.draw())
  }
}))

test('Less motion: with reduced motion each icon is one still icon, ✻ or ▲, and asks for no draw', () => atClock(() => {
  for (const [mark, text, style] of [['~', '✻', PURPLE], ['!', '▲', YELLOW]] as const) {
    now = 0
    const icon = surfaceOf(propsOf(mark), true)
    for (let at = 0; at < 12; at += 1) {
      expect(icon.draw()).toEqual({ type: 'Text', text, style })
      icon.wait(120)
    }
    expect(icon.changes()).toBe(1)
  }
}))

// After /reload-plugins, Claude Code can draw the module with the props of a different version. A throw there takes the icon away.
test('with no props or with the props of a different version, the module draws an empty box and starts no timer', () => {
  for (const props of [undefined, null, {}, { glyph: '●' }, { frames: 8, ms: 120 }]) {
    const icon = surfaceOf(props)
    expect([icon.draw().type, icon.draw().text, icon.timers.length]).toEqual(['Box', '', 0])
  }
})

function engine(on: On, files: Record<string, string>) {
  const seen = standIn(on, files, { scratchpad: DIR })
  on('fs.read', (_, e) => {
    const text = seen.files[normal(e.path)]
    return typeof text === 'string' ? { value: text } : { deny: `ENOENT: ${e.path}` }
  })
  return { seen, clock: mock.clock(on) }
}
function band(surface: 'terminal' | 'desktop' | 'mobile' | 'vscode' = 'terminal') {
  return {
    plugin: 'sidecar', surface, component: 'AbovePrompt', requestId: 'above-prompt', viewport: { columns: 125, rows: 40, isFullscreen: true },
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 15, bodyColumns: 120, scroll: { offset: 0, bodyRows: 14 }, view: {} },
  } as const
}
type Drawn = {
  findAll(query: { type: string }): Promise<{ key?: string; text: string; props: Record<string, unknown> }[]>
}
const iconsOf = async (ui: unknown) => (await (ui as Drawn).findAll({ type: 'Client' })).map(one => one.props)
const tabsNow = async ($: Engine) => {
  const { result } = (await $.tool.run({ tool: 'mcp__sidecar__tabs', tool_use_id: 'call', action: 'list' } as never)) as { result?: string }
  return [...(result ?? '').matchAll(/^\d+\. "(.*?)"/gm)].map(one => one[1])
}
const row = (mark: string, name: string, plan = name) => `- [${mark}] ${name}\n    plan: /plans/${plan}.md\n`
const PLANS = { '/plans/A.md': '# Plan A', '/plans/B.md': '# Plan B' }

type Node = { type: string; props?: Record<string, unknown>; children?: unknown[] }
// Each row with a moving icon: the row Box whose children are the Box of the icon and the Box with the button of the row.
function rowsOf(node: unknown): Node[][] {
  const { children = [] } = (node ?? {}) as Node
  const nodes = children.flat().filter(one => typeof one === 'object' && one !== null) as Node[]
  const isIcon = nodes.some(one => (one.children as Node[] | undefined)?.some(child => child?.type === 'Client'))
  return isIcon ? [nodes] : nodes.flatMap(rowsOf)
}

// The live check showed the rules of the terminal: a press goes to the element that is drawn last, an empty Box shows what is below
// it, and a button that holds a Box starts one column later.
for (const [surface, left] of [['terminal', -1], ['desktop', 0]] as const) {
  test(`Press: on the ${surface}, the button of a row is over its moving icon, with a gap of the indent and the icon`, async ($, on) => {
    engine(on, { [`${BAND}/l.md`]: '# L\nplan: /plans/P.md\n', '/plans/P.md': '## Tasks\n- [~] One\n  - [!] Two\n' })
    await $.session.start(START)
    const ui = await $.ui.mount(band(surface))
    const rows = rowsOf(await ui.drawn())
    expect(rows.length).toBe(2)
    for (const [at, [icon, press, ...others]] of rows.entries()) {
      const indent = at * 2
      expect([icon?.props?.paddingLeft, others]).toEqual([indent, []])
      expect(press?.props).toMatchObject({ position: 'absolute', top: 0, left })
      const button = press?.children?.[0] as Node
      const gap = (button.children?.[0] as Node).children?.[0] as Node
      expect([button.type, gap.type, gap.props?.width, gap.props?.height, gap.children ?? []]).toEqual(['Button', 'Box', indent + 1, 1, []])
    }
    await ui.unmount()
  })
}

test('Press: a press on a row with a moving icon opens its plan, also after a read changed the order of the rows; a row with no plan has no button', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/l.md`]: `# L\n${row('~', 'A')}${row('!', 'B')}- [~] None\n`, ...PLANS })
  await $.session.start(START)
  const ui = await $.ui.mount(band())
  const keys = async () => (await (ui as unknown as Drawn).findAll({ type: 'Button' })).map(one => one.props.key)
  const icons = (await iconsOf(ui)).map(one => one.key)
  expect([icons.length, new Set(icons).size]).toEqual([3, 3])
  expect(await keys()).toEqual(['completed', 'plan /plans/A.md', 'plan /plans/B.md'])
  seen.files[`${BAND}/l.md`] = `# L\n- [~] None\n${row('!', 'B')}${row('~', 'A')}`
  await clock.advance(1000)
  for (const name of ['B', 'A']) {
    const pressed = ui.press({ key: `plan /plans/${name}.md` })
    await clock.advance(200)
    await pressed
  }
  expect(await tabsNow($)).toEqual(['Plan: B', 'Plan: A'])
  await ui.unmount()
})

test('Press: while the band gives the keys back to the prompt, each icon stays and no row has a button', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/l.md`]: `# L\n${row('~', 'A')}- [x] Done\n`, ...PLANS })
  await $.session.start(START)
  const ui = await $.ui.mount(band())
  const keys = async (type: string) => (await (ui as unknown as Drawn).findAll({ type })).map(one => one.props.key)
  const icons = await keys('Client')
  const toggled = ui.press({ key: 'completed' })
  await clock.advance(50)
  expect([await keys('Button'), await keys('Client')]).toEqual([[], icons])
  await clock.advance(200)
  await toggled
  expect((await keys('Button'))[1]).toBe('plan /plans/A.md')
  await ui.unmount()
})

test('a changed mark changes the motion of the icon at the next read, and a row that is done or on hold has no moving icon', async ($, on) => {
  const { seen, clock } = engine(on, { [`${BAND}/l.md`]: `# L\n${row('~', 'A')}- [ ] Next\n`, ...PLANS })
  await $.session.start(START)
  const ui = await $.ui.mount(band())
  const signs = async () => Promise.all((await iconsOf(ui)).map(async one => JSON.stringify(await ui.drawn({ in: one.key as string })).includes('▲')))
  expect(await signs()).toEqual([false])
  seen.files[`${BAND}/l.md`] = `# L\n${row('!', 'A')}- [ ] Next\n`
  await clock.advance(1000)
  expect(await signs()).toEqual([true])
  seen.files[`${BAND}/l.md`] = `# L\n${row('-', 'A')}- [ ] Next\n`
  await clock.advance(1000)
  expect(await signs()).toEqual([])
  await ui.unmount()
})

test('the desktop app has the moving icons; in VS Code and the mobile app each icon stands still in the button of its row, and a press opens the plan', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/l.md`]: `# L\n${row('~', 'A')}${row('!', 'B')}`, ...PLANS })
  await $.session.start(START)
  const desktop = await $.ui.mount(band('desktop'))
  expect((await iconsOf(desktop)).length).toBe(2)
  await desktop.unmount()
  for (const surface of ['vscode', 'mobile'] as const) {
    const ui = await $.ui.mount(band(surface))
    expect(await iconsOf(ui)).toEqual([])
    const texts = (await (ui as unknown as Drawn).findAll({ type: 'Button' })).map(one => one.text.trim().split(/ {2,}/)[0])
    expect(texts.slice(1)).toEqual(['● A', '▲ B'])
    const pressed = ui.press({ key: 'plan /plans/A.md' })
    await clock.advance(200)
    await pressed
    expect(await tabsNow($)).toEqual(['Plan: A'])
    await ui.unmount()
  }
})

test('Still places: the box above a question and a permission prompt, and the plan table, draw no moving icon', async ($, on) => {
  const { clock } = engine(on, { [`${BAND}/l.md`]: `# L\n${row('~', 'A')}${row('!', 'B')}`, '/plans/A.md': '## Tasks\n- [~] One\n- [!] Two\n', '/plans/B.md': 'B' })
  await $.session.start(START)
  const textsOf = async (ui: unknown) => (await (ui as Drawn).findAll({ type: 'Text' })).map(one => one.text.trim())
  for (const dialog of [
    { component: 'AskUserQuestion', props: { questions: [{ question: 'Which color?', header: 'Color', options: [{ label: 'Red' }, { label: 'Blue' }], multiSelect: false }], current: 0, columns: 86, selections: {} } },
    { component: 'Ask', props: { tool: 'Bash', label: 'Bash', bodyColumns: 86, hasPersistentAllow: true } },
  ]) {
    const ui = await $.ui.mount({ plugin: 'core', surface: 'terminal', ...dialog } as never)
    expect(await iconsOf(ui)).toEqual([])
    expect((await textsOf(ui)).filter(text => /^[●✻▲]$/.test(text))).toEqual(['✻', '▲'])
    await ui.unmount()
  }
  const ui = await $.ui.mount(band())
  const pressed = ui.press({ key: 'plan /plans/A.md' })
  await clock.advance(200)
  await pressed
  await ui.unmount()
  const table = await $.ui.mount(pane(60))
  expect((await iconsOf(table)).filter(one => String(one.module).endsWith('icon.tsx'))).toEqual([])
  expect([...new Set((await textsOf(table)).filter(text => /^[●✻▲]$/.test(text)))]).toEqual(['●', '▲'])
  await table.unmount()
})

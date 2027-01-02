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
  const timers: { at: number; ms: number; tick: () => void }[] = []
  let shown: unknown
  let changes = 0
  let isChanged = false
  const surface = {
    state: undefined as { stop?: () => void } | undefined,
    isMotionReduced,
    elements: { Box: 'Box', Text: 'Text' },
    setState(next: { stop?: () => void }) {
      surface.state = next
      changes += 1
      isChanged = true
    },
    every(ms: number, tick: () => void) {
      const timer = { at: now + ms, ms, tick }
      timers.push(timer)
      return () => {
        if (timers.includes(timer)) timers.splice(timers.indexOf(timer), 1)
      }
    },
  }
  const draw = () => {
    isChanged = false
    const { type, props: style, children = [] } = Icon(props as never, surface as never) as unknown as { type: string; props?: object; children?: string[] }
    shown = { type, text: children.join(''), style }
  }
  // Each timer that is due runs, and a changed state draws again.
  const tick = () => {
    for (const timer of [...timers]) {
      if (now < timer.at) continue
      timer.at += timer.ms
      timer.tick()
    }
    if (isChanged) draw()
  }
  draw()
  return { surface, timers, draw, tick, shown: () => shown, changes: () => changes }
}
// The time goes on by `ms`, one millisecond after the other. `look` runs after each.
function wait(ms: number, icons: ReturnType<typeof surfaceOf>[], look = () => {}) {
  for (let at = 0; at < ms; at += 1) {
    now += 1
    for (const icon of icons) icon.tick()
    look()
  }
}

test('Frames: the icon of a row in progress has a new frame of quiet mode each 120 ms, in purple', () => atClock(() => {
  now = 0
  const icon = surfaceOf(propsOf('~'))
  const drawn: unknown[] = []
  for (let at = 0; at < 9; at += 1) {
    drawn.push(icon.shown())
    wait(119, [icon])
    expect(icon.shown()).toEqual(drawn.at(-1))
    wait(1, [icon])
  }
  expect(drawn).toEqual(['·', '✢', '✶', '✻', '✽', '✻', '✶', '✢', '·'].map(text => ({ type: 'Text', text, style: PURPLE })))
  // One timer runs, and it asks for one draw for each frame.
  expect([icon.timers.length, icon.changes()]).toEqual([1, 10])
}))

test('Block: the icon of a row that needs the person is a yellow ▲ and a dark ▲ on a yellow block, each for 600 ms and bold', () => atClock(() => {
  now = 0
  const icon = surfaceOf(propsOf('!'))
  const drawn: unknown[] = []
  for (let at = 0; at < 4; at += 1) {
    drawn.push(icon.shown())
    wait(599, [icon])
    expect(icon.shown()).toEqual(drawn.at(-1))
    wait(1, [icon])
  }
  expect(drawn).toEqual([BLOCK, YELLOW, BLOCK, YELLOW].map(style => ({ type: 'Text', text: '▲', style })))
  expect([icon.timers.length, icon.changes()]).toEqual([1, 5])
}))

test('Frames: icons that came at different times have their own timers, and change at the same millisecond', () => atClock(() => {
  for (const mark of ['~', '!']) {
    now = 1000
    const icons = [surfaceOf(propsOf(mark))]
    for (const later of [20, 133, 290]) {
      wait(later, icons)
      icons.push(surfaceOf(propsOf(mark)))
    }
    const seen = new Set<string>()
    wait(1300, icons, () => {
      for (const icon of icons) expect(icon.shown()).toEqual(icons[0]?.shown())
      seen.add(JSON.stringify(icons[0]?.shown()))
    })
    expect(seen.size).toBe(mark === '~' ? 5 : 2)
  }
}))

test('Less motion: with reduced motion each icon is one still icon, ✻ or ▲, and no timer runs; the motion starts again when the setting goes off', () => atClock(() => {
  for (const [mark, text, style] of [['~', '✻', PURPLE], ['!', '▲', YELLOW]] as const) {
    now = 0
    const icon = surfaceOf(propsOf(mark), true)
    const isStill = () => expect([icon.shown(), icon.timers.length]).toEqual([{ type: 'Text', text, style }, 0])
    isStill()
    wait(1300, [icon], isStill)
    expect(icon.changes()).toBe(0)
    // Claude Code draws the icon again when the setting changes.
    for (const isReduced of [false, true, false]) {
      icon.surface.isMotionReduced = isReduced
      icon.draw()
      wait(1, [icon])
      const seen = new Set<string>()
      const before = icon.changes()
      wait(1300, [icon], () => {
        seen.add(JSON.stringify(icon.shown()))
        if (isReduced) isStill()
      })
      if (!isReduced) expect([seen.size, icon.timers.length]).toEqual([mark === '~' ? 5 : 2, 1])
      else expect(icon.changes()).toBe(before)
    }
  }
}))

// After /reload-plugins, Claude Code can draw the module with the props of a different version. A throw there takes the icon away.
test('with no props or with the props of a different version, the module draws an empty box and starts no timer', () => {
  for (const props of [undefined, null, {}, { glyph: '●' }, { frames: 8, ms: 120 }]) {
    const icon = surfaceOf(props)
    expect([icon.shown(), icon.timers.length]).toEqual([{ type: 'Box', text: '', style: undefined }, 0])
  }
})

// `isPlaced` is whether Claude Code places an open of the pane.
function engine(on: On, files: Record<string, string>, isPlaced = true) {
  const seen = standIn(on, files, { scratchpad: DIR, isPlaced })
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
// Each button of the tree with the element that holds it.
function buttonsOf(node: unknown): { button: Node; holder: Node }[] {
  const holder = (node ?? {}) as Node
  const nodes = (holder.children ?? []).flat().filter(one => typeof one === 'object' && one !== null) as Node[]
  return nodes.flatMap(one => (one.type === 'Button' ? [{ button: one, holder }] : buttonsOf(one)))
}

// The live check showed the rules of the terminal: under the pointer, a button that holds a Box gets a bar before it, and each other
// button turns to reverse video. A press goes to the element that is drawn last, an empty Box shows what is below it, and a button
// that holds a Box starts one column later.
for (const [surface, left] of [['terminal', -1], ['desktop', 0]] as const) {
  test(`Bar: on the ${surface}, each row that a press opens has the button with the bar, with a gap only for a moving icon; "Show completed" and "New to read" do not`, async ($, on) => {
    const list = `# L\n- [~] A :: a-one, a-two\n    plan: /plans/A.md\n  - [!] Below\n      plan: /plans/A.md\n${row(' ', 'B')}- [ ] None\n- [~] Moves\n`
    engine(on, { [`${BAND}/l.md`]: list, ...PLANS }, false)
    await $.session.start(START)
    await $.tool.run({ tool: 'mcp__sidecar__show', tool_use_id: 'call', path: '/plans/B.md', title: 'B' } as never)
    const ui = await $.ui.mount(band(surface))
    const buttons = buttonsOf(await ui.drawn())
    const controls = buttons.filter(({ button }) => !String(button.props?.key).startsWith('plan '))
    expect(controls.map(({ button }) => button.props?.key)).toEqual(['completed', 'new to read'])
    for (const { button, holder } of controls) {
      expect((button.children as Node[]).filter(child => child.type === 'Box')).toEqual([])
      expect(holder.props?.position).toBe(undefined)
    }
    const rows = buttons.filter(one => !controls.includes(one))
    const gaps = rows.map(({ button, holder }) => {
      expect(holder.props).toMatchObject({ position: 'absolute', top: 0, left })
      const [card, ...others] = button.children as Node[]
      expect([card?.type, others]).toEqual(['Box', []])
      const parts = ((card?.children ?? []) as Node[]).filter(one => typeof one === 'object' && one !== null)
      expect(parts.at(-1)?.type).toBe('Text')
      return parts.slice(0, -1).map(gap => [gap.type, gap.props?.width, gap.props?.height, gap.children ?? []])
    })
    // The row A, its second agent, the row below it, and the row B. The rows with no plan have no button.
    expect(gaps).toEqual([[['Box', 1, 1, []]], [], [['Box', 3, 1, []]], []])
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

test('the desktop app has the moving icons; in VS Code and the mobile app each icon stands still in the button of its row, in plain text, and a press opens the plan', async ($, on) => {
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
    for (const { button } of buttonsOf(await ui.drawn())) expect((button.children as Node[]).filter(child => child.type === 'Box')).toEqual([])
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

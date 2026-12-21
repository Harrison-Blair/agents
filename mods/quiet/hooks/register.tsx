import type { EngineInterface, Register, RenderInput, SessionMessage } from 'claude-code'

import { type Draw, type Item, layout } from './rules'

// Quiet mode: /quiet folds each run of tool rows into one count line ("Read 2 files, edited 1 file, ran 2 commands").
// The row or calls-only group that holds the first call of a run draws the line; each other row of the run, each
// result and each other calls-only group of the run draw at zero height. ctrl+o (isExpanded) draws every row as stock.
// The hooks change the drawing only: the transcript, the model context and the stored rows stay as they are.

const COMMAND = 'quiet'
// The choice, in the store of the mod: the sessions of the person share it.
const KEY = 'quiet'

// The rows of the stored transcript in the order of the screen: the text of a message draws above its calls.
function itemsOf(messages: readonly SessionMessage[]): Item[] {
  const items: Item[] = []
  for (const message of messages) {
    if (message.text.trim() !== '') items.push({ kind: 'visible' })
    for (const use of message.toolUses) items.push({ kind: 'call', id: use.tool_use_id, tool: use.tool, input: use.input })
  }
  return items
}

const keyOf = (draws: Map<string, Draw>) => JSON.stringify([...draws])

// The count line, with the blank line above and the indent of a stock group line.
function countRow($: EngineInterface, e: RenderInput, text: string) {
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box marginTop={1} paddingLeft={2}>
      <Text dimColor>{text}</Text>
    </Box>
  )
}

// One module environment holds the state of one session; a reload starts it again.
let quiet = false
// The rows of $.session.messages(), and the calls and texts of the main loop that it does not hold yet.
let stored: Item[] = []
let live: Item[] = []
// The calls of each group that is not calls-only: such a group draws as stock and ends the run.
const stockCalls = new Set<string>()
let draws = new Map<string, Draw>()
let loading: Promise<void> | undefined

// Recompute the runs; redraw the hooked rows when a drawing changed.
function relayout($: EngineInterface) {
  const ids = new Set(stored.flatMap(item => (item.kind === 'call' ? [item.id] : [])))
  const pending = live.filter(item => item.kind === 'visible' || !ids.has(item.id))
  const items = [...stored, ...pending].map((item): Item =>
    item.kind === 'call' && stockCalls.has(item.id) ? { kind: 'visible' } : item)
  const next = layout('claude', items)
  const changed = keyOf(next) !== keyOf(draws)
  draws = next
  if (changed && quiet) $.ui.invalidate('ui.render')
}

async function readStored($: EngineInterface) {
  stored = itemsOf(await $.session.messages())
}

// A new conversation is bound (a start, a resume, a clear): read its rows and redraw.
async function rebind($: EngineInterface) {
  loading = undefined
  stored = []
  live = []
  stockCalls.clear()
  draws = new Map()
  await ensureLoaded($)
  $.ui.invalidate('ui.render')
}

function ensureLoaded($: EngineInterface) {
  loading ??= (async () => {
    quiet = (await $.store.get(KEY)) === true
    await readStored($)
    relayout($)
  })()
  return loading
}

// What the row of a call draws. A call that the tracker has not seen yet joins the end of the session.
function drawOf($: EngineInterface, id: string, tool: string, input: unknown): Draw {
  if (!draws.has(id)) {
    live.push({ kind: 'call', id, tool, input })
    relayout($)
  }
  return draws.get(id) ?? { kind: 'stock' }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await rebind($)
    // The command runs at once, also during a turn.
    await $.command.register({ name: COMMAND, description: 'Fold each run of tool rows into one count line (toggle; ctrl+o shows all)', immediate: true })
    return result
  })

  // /resume, /clear, /branch and a rewind bind another conversation without a session.start.
  // A refused load leaves the conversation as it was: reading it again changes nothing.
  on('session.load', async ($, e, next) => {
    const result = await next(e)
    await rebind($)
    return result
  })

  on('command.run', { command: COMMAND }, async $ => {
    await ensureLoaded($)
    await $.store.set(KEY, !quiet)
    quiet = !quiet
    $.ui.invalidate('ui.render')
    $.ui.toast(quiet ? 'Quiet on' : 'Quiet off')
    // No text: the toggle adds no transcript row and nothing reaches the model.
    return {}
  })

  // Follow the main loop as it streams: each text block and each call, in the order of the screen.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)
    await ensureLoaded($)
    await readStored($)
    live = []
    relayout($)
    const texts = new Set<number>()
    const stream = next(e)
    for await (const chunk of stream) {
      if (chunk.kind === 'text' && chunk.text.trim() !== '' && !texts.has(chunk.index)) {
        texts.add(chunk.index)
        live.push({ kind: 'visible' })
        relayout($)
      } else if (chunk.kind === 'tool') {
        live.push({ kind: 'call', id: chunk.id, tool: chunk.name })
        relayout($)
      }
      yield chunk
    }
    const result = await stream.result
    // The inputs arrive whole with the result: they give the paths of the reads and edits.
    const calls = live.filter(item => item.kind === 'call')
    result.toolUses.forEach((use, index) => {
      const call = calls[index]
      if (call?.kind === 'call' && call.tool === use.name) call.input = use.input
    })
    relayout($)
    return result
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    await ensureLoaded($)
    if (!quiet || e.props.isExpanded) return next(e)
    const draw = drawOf($, e.props.tool_use_id, e.props.tool, e.props.input)
    if (draw.kind === 'stock') return next(e)
    if (draw.kind === 'line') return countRow($, e, draw.text)
    const { Box } = $.ui.resolve(e)
    return <Box display="none" />
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    await ensureLoaded($)
    if (!quiet || e.props.isExpanded) return next(e)
    if (drawOf($, e.props.tool_use_id, e.props.tool, undefined).kind === 'stock') return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box display="none" />
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    await ensureLoaded($)
    const ids = e.props.calls.flatMap(call => (call.tool_use_id === undefined ? [] : [call.tool_use_id]))
    const isStock = e.props.isCallsOnly !== true || ids.length !== e.props.calls.length
    if (ids.some(id => stockCalls.has(id) !== isStock)) {
      for (const id of ids) {
        if (isStock) stockCalls.add(id)
        else stockCalls.delete(id)
      }
      relayout($)
    }
    if (!quiet || e.props.isExpanded || isStock) return next(e)
    const found = e.props.calls.map(call => drawOf($, call.tool_use_id!, call.tool, call.input))
    const line = found.find(draw => draw.kind === 'line')
    if (line?.kind === 'line') return countRow($, e, line.text)
    const { Box } = $.ui.resolve(e)
    return found.every(draw => draw.kind === 'none') ? <Box display="none" /> : next(e)
  })
}

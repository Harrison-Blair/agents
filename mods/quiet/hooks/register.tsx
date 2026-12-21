import type { EngineInterface, Register, RenderInput, SessionMessage, ToolGroupCall } from 'claude-code'

import { type Draw, holdsRunningScript, type Item, Runs } from './rules'

// Quiet mode: /quiet folds each run of tool rows into one count line ("Read 2 files, edited 1 file, ran 2 commands").
// A call is open until it ends; the open calls of a run leave the count line and go into a running line under it
// ("Running 1 command"). The row or calls-only group that holds the first call of a run draws the lines; each other
// row of the run, each result and each other calls-only group of the run draw at zero height. ctrl+o (isExpanded)
// draws every row as stock.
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

// The calls whose outcome the stored transcript holds: they have ended.
function endedOf(messages: readonly SessionMessage[]): string[] {
  return messages.flatMap(message => message.toolUses.flatMap(use => (use.text !== undefined || use.isError === true ? [use.tool_use_id] : [])))
}

// A row that has its output, an error or an interrupt shows a call that has ended.
const hasEnded = (call: Pick<ToolGroupCall, 'output' | 'isErrored' | 'isInterrupted'>) => call.output !== undefined || call.isErrored || call.isInterrupted

// The lines of a run: the count line (dim), then the running line directly under it in the spinner color, with the
// blank line above and the indent of a stock group line.
function countRow($: EngineInterface, e: RenderInput, draw: Extract<Draw, { kind: 'line' }>) {
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box marginTop={1} paddingLeft={2} flexDirection="column">
      {draw.count !== undefined && <Text dimColor>{draw.count}</Text>}
      {draw.running !== undefined && <Text color="claude">{draw.running}</Text>}
    </Box>
  )
}

// A row that takes no space.
function hidden($: EngineInterface, e: RenderInput) {
  const { Box } = $.ui.resolve(e)
  return <Box display="none" />
}

// One module environment holds the state of one session; a reload starts it again.
let quiet = false
// The rows of $.session.messages(), and the calls and texts of the main loop that it does not hold yet.
let runs = new Runs('claude')
// The calls of each group that draws as stock: a group that is not calls-only, or a live group that holds a running
// script of Code Mode (Claude Code's own live line shows what the script runs). Such a group ends the run.
const stockCalls = new Set<string>()
let loading: Promise<void> | undefined

// Recompute the runs; redraw the hooked rows when a drawing changed.
function relayout($: EngineInterface) {
  if (runs.recompute(stockCalls).length > 0 && quiet) $.ui.invalidate('ui.render')
}

async function readStored($: EngineInterface) {
  const messages = await $.session.messages()
  runs.setStored(itemsOf(messages))
  for (const id of endedOf(messages)) runs.end(id)
}

// A row reports the end of its call: redraw the first row of its run.
function noteEnded($: EngineInterface, id: string, call: Pick<ToolGroupCall, 'output' | 'isErrored' | 'isInterrupted'>) {
  if (hasEnded(call) && runs.end(id)) relayout($)
}

// A new conversation is bound (a start, a resume, a clear): read its rows and redraw.
async function rebind($: EngineInterface) {
  loading = undefined
  runs = new Runs('claude')
  stockCalls.clear()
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
  if (runs.draw(id) === undefined) {
    runs.add({ kind: 'call', id, tool, input })
    relayout($)
  }
  return runs.draw(id) ?? { kind: 'stock' }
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
    runs.clearPending()
    relayout($)
    const texts = new Set<number>()
    const stream = next(e)
    for await (const chunk of stream) {
      if (chunk.kind === 'text' && chunk.text.trim() !== '' && !texts.has(chunk.index)) {
        texts.add(chunk.index)
        runs.add({ kind: 'visible' })
        relayout($)
      } else if (chunk.kind === 'tool') {
        runs.add({ kind: 'call', id: chunk.id, tool: chunk.name })
        relayout($)
      }
      yield chunk
    }
    const result = await stream.result
    // The inputs arrive whole with the result: they give the paths of the reads and edits.
    const calls = runs.pendingCalls()
    result.toolUses.forEach((use, index) => {
      const call = calls[index]
      if (call?.tool === use.name) call.input = use.input
    })
    relayout($)
    return result
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    await ensureLoaded($)
    noteEnded($, e.props.tool_use_id, e.props)
    if (!quiet || e.props.isExpanded) return next(e)
    const draw = drawOf($, e.props.tool_use_id, e.props.tool, e.props.input)
    if (draw.kind === 'stock') return next(e)
    if (draw.kind === 'line') return countRow($, e, draw)
    return hidden($, e)
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    await ensureLoaded($)
    if (!quiet || e.props.isExpanded) return next(e)
    if (drawOf($, e.props.tool_use_id, e.props.tool, undefined).kind === 'stock') return next(e)
    return hidden($, e)
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    await ensureLoaded($)
    const ids = e.props.calls.flatMap(call => (call.tool_use_id === undefined ? [] : [call.tool_use_id]))
    for (const call of e.props.calls) if (call.tool_use_id !== undefined) noteEnded($, call.tool_use_id, call)
    const isStock = e.props.isCallsOnly !== true || ids.length !== e.props.calls.length || holdsRunningScript('claude', e.props.calls, e.props.isActive)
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
    if (line?.kind === 'line') return countRow($, e, line)
    return found.every(draw => draw.kind === 'none') ? hidden($, e) : next(e)
  })
}

import type { EngineInterface, Register, RenderInput, SessionMessage, ToolGroupCall } from 'claude-code'

import { COMMAND_DESCRIPTION, type Draw, holdsRunningScript, type Item, Runs, SPINNER, toggleNotice } from './rules'

// Quiet mode: /quiet folds each run of tool rows into one count line ("Read 2 files, edited 1 file, ran 2 commands").
// A call is open until it ends; the open calls of a run leave the count line and go into a running line under it
// ("Running 1 command"). The row or calls-only group that holds the first call of a run draws the lines; each other
// row of the run, each result and each other calls-only group of the run draw at zero height. ctrl+o (isExpanded)
// draws every row as stock. On the terminal the running line starts with an animated icon (spinner.ts) and ends with
// the run-in-background hint of an open call of the run, which then leaves its own row (the pill).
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

// The lines of a run whose first call is `first`: the count line (dim), then the running line directly under it in
// the spinner color, with the blank line above and the indent of a stock group line. Only the terminal raises the
// pill and has the icon (VS Code and mobile have no Client).
function countRow($: EngineInterface, e: RenderInput, draw: Extract<Draw, { kind: 'line' }>, first: string) {
  const Client = e.surface === 'terminal' ? $.ui.resolve(e).Client : undefined
  const hint = Client !== undefined && draw.running !== undefined ? hintOf(first) : undefined
  // Only a row of the terminal decides where the hint of the terminal draws.
  if (Client !== undefined) showHint($, first, hint?.id)
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box marginTop={1} paddingLeft={2} flexDirection="column">
      {draw.count !== undefined && <Text dimColor>{draw.count}</Text>}
      {draw.running !== undefined && (
        <Box flexDirection="row">
          {Client !== undefined && <Client key={`spin-${e.requestId}`} module="./spinner.ts" props={SPINNER.claude} />}
          <Text color="claude">{draw.running}</Text>
          {hint !== undefined && <Text dimColor> {hint.text}</Text>}
        </Box>
      )}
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
// The run-in-background hint of each call whose pill drew (`ToolProgress`), and for the first call of each run
// whose running line shows a hint, the call of that hint. A pill draws nothing only while its hint is on a line.
const hints = new Map<string, string>()
const lines = new Map<string, string>()

// The hint of the first open call of the run of `first` that has one.
function hintOf(first: string): { id: string; text: string } | undefined {
  for (const item of runs.items()) {
    if (item.kind !== 'call' || runs.first(item.id) !== first || runs.hasEnded(item.id)) continue
    const text = hints.get(item.id)
    if (text !== undefined) return { id: item.id, text }
  }
  return undefined
}

// The row of the run of `first` draws the hint of the call `id`, or no hint; a change redraws the pills.
function showHint($: EngineInterface, first: string, id: string | undefined) {
  if (lines.get(first) === id) return
  if (id === undefined) lines.delete(first)
  else lines.set(first, id)
  $.ui.invalidate('ui.render')
}

// A row of the terminal that draws no lines of a run (stock, ctrl+o, quiet off, nothing) shows no hint.
function showNoHint($: EngineInterface, e: RenderInput, ids: readonly string[]) {
  if (e.surface !== 'terminal') return
  for (const id of ids) showHint($, id, undefined)
}

// Recompute the runs; redraw the hooked rows when a drawing changed.
function relayout($: EngineInterface) {
  if (runs.recompute(stockCalls).length > 0 && quiet) $.ui.invalidate('ui.render')
}

// The end of a call: it leaves the running line, and its hint is not kept.
function endCall(id: string): boolean {
  hints.delete(id)
  return runs.end(id)
}

async function readStored($: EngineInterface) {
  const messages = await $.session.messages()
  runs.setStored(itemsOf(messages))
  for (const id of endedOf(messages)) endCall(id)
}

// A row reports the end of its call: redraw the first row of its run.
function noteEnded($: EngineInterface, id: string, call: Pick<ToolGroupCall, 'output' | 'isErrored' | 'isInterrupted'>) {
  if (hasEnded(call) && endCall(id)) relayout($)
}

// A new conversation is bound (a start, a resume, a clear): read its rows and redraw.
async function rebind($: EngineInterface) {
  loading = undefined
  runs = new Runs('claude')
  stockCalls.clear()
  hints.clear()
  lines.clear()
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
  if (runs.addCall({ id, tool, input })) relayout($)
  return runs.draw(id) ?? { kind: 'stock' }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await rebind($)
    // The command runs at once, also during a turn.
    await $.command.register({ name: COMMAND, description: COMMAND_DESCRIPTION, immediate: true })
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
    $.ui.toast(toggleNotice(quiet))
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
    const id = e.props.tool_use_id
    noteEnded($, id, e.props)
    const draw = quiet && !e.props.isExpanded ? drawOf($, id, e.props.tool, e.props.input) : undefined
    if (draw?.kind === 'line') return countRow($, e, draw, id)
    showNoHint($, e, [id])
    return draw?.kind === 'none' ? hidden($, e) : next(e)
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
    if (!quiet || e.props.isExpanded || isStock) {
      showNoHint($, e, ids)
      return next(e)
    }
    const found = e.props.calls.map(call => drawOf($, call.tool_use_id!, call.tool, call.input))
    const index = found.findIndex(draw => draw.kind === 'line')
    const line = found[index]
    if (line?.kind === 'line') return countRow($, e, line, ids[index]!)
    showNoHint($, e, ids)
    return found.every(draw => draw.kind === 'none') ? hidden($, e) : next(e)
  })

  // The run-in-background pill under a running call (terminal only). While quiet folds the run of the call, its hint
  // moves to the end of the running line and the pill draws nothing; else the pill draws as stock.
  on('ui.render', { component: 'ToolProgress', props: { kind: 'background_hint' } }, async ($, e, next) => {
    await ensureLoaded($)
    const id = e.props.tool_use_id
    if (e.props.hint !== '' && !runs.hasEnded(id) && hints.get(id) !== e.props.hint) {
      hints.set(id, e.props.hint)
      $.ui.invalidate('ui.render')
    }
    return [...lines.values()].includes(id) ? hidden($, e) : next(e)
  })
}

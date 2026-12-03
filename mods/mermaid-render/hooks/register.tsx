import type { EngineInterface, Register } from 'claude-code'

// A resumed session loads the original Markdown from the transcript. The
// MessageDisplay hook only sees new output, so render that Markdown again.
async function renderTranscript($: EngineInterface, text: string, columns: number) {
  const script = `${$.plugin.root}/scripts/display.py`
  const stdin = JSON.stringify({ hook_event_name: 'MessageDisplay', delta: text, final: true })
  for (const python of ['python3', 'python']) {
    const result = await $.process.run([python, '-I', '-B', script], {
      stdin, env: { COLUMNS: String(columns) }, timeoutMs: 10_000,
    }).catch(() => undefined)
    if (!result || result.exitCode !== 0 || result.isStdoutTruncated) continue
    if (!result.stdout.trim()) return text
    const output = JSON.parse(result.stdout).hookSpecificOutput?.displayContent
    return typeof output === 'string' ? output : text
  }
  return text
}

// Share the fitted drawing between live repaints and transcript replay.
function cacheId(text: string, columns: number) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  }
  return `${hash >>> 0}-${text.length}-${columns}`
}

const pending = new Set<string>()

const mermaidFence = /^[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid\b/im

// Every repaint of a width shares the same pending render. Show the readable
// source while a newly narrowed view waits for its fitted drawing.
async function displayAt($: EngineInterface, text: string, columns: number) {
  const id = cacheId(text, columns)
  const key = { plugin: 'mermaid-render', key: 'messages', id } as const
  const cached = (await $.state.get(key)).value
  if (cached?.source === text) return cached.display
  if (!pending.has(id)) {
    pending.add(id)
    $.clock.after(0, async () => {
      try {
        const display = await renderTranscript($, text, columns).catch(() => text)
        await $.state.set(key, { source: text, display })
      } finally {
        pending.delete(id)
      }
    })
  }
  return text
}

export const register: Register = on => {
  // A live row keeps MessageDisplay's drawing, even after a resize. The
  // response append and its terminal row share the same transcript UUID.
  const live = new Map<string, { source: string; columns?: number }>()
  on('session.append', { door: 'response' }, (_, e, next) => {
    for (const block of e.message.content) {
      if (block.type === 'text' && typeof block.text === 'string' && mermaidFence.test(block.text)) {
        live.set(e.uuid, { source: block.text })
      }
    }
    return next(e)
  })
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const columns = e.viewport?.columns ?? 80
    let { text } = e.props
    const original = live.get(e.requestId)
    if (original && text !== original.source) {
      original.columns ??= columns
      const previous = await displayAt($, original.source, original.columns)
      // Restore only an exact projection of the stored source. Claude can
      // filter text or still be streaming the response.
      if (columns !== original.columns && previous === text) text = original.source
    }
    if (!mermaidFence.test(text)) return next(e)
    const display = await displayAt($, text, columns)
    return next({ ...e, props: { ...e.props, text: display } })
  })
  // Another mod draws a Markdown document through this component, so that
  // each Mermaid block has one renderer. `columns` is the width it draws into.
  on('ui.render', { plugin: 'mermaid-render', component: 'document' }, async ($, e) => {
    const { Markdown } = $.ui.resolve(e)
    const { text, columns } = e.props
    const isDrawn = e.surface === 'terminal' && mermaidFence.test(text)
    return <Markdown text={isDrawn ? await displayAt($, text, columns) : text} />
  })
}

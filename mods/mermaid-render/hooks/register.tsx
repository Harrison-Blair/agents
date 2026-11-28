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

// Request IDs belong to render passes. Key the result by content and width
// so a repaint (or two blocks from the same reply) can reuse its own drawing.
function cacheId(text: string, columns: number) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  }
  return `${hash >>> 0}-${text.length}-${columns}`
}

const pending = new Set<string>()

export const register: Register = on => {
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const { text } = e.props
    if (e.surface !== 'terminal' || !/^[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid\b/im.test(text)) return next(e)
    const columns = e.viewport?.columns ?? 80
    const id = cacheId(text, columns)
    const key = { plugin: 'mermaid-render', key: 'messages', id } as const
    const cached = (await $.state.get(key)).value
    if (cached?.source === text) return next({ ...e, props: { ...e.props, text: cached.display } })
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
    return next(e)
  })
}

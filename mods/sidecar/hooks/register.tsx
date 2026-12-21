import type { Register } from 'claude-code'
import { bandState, drawBand, loadBand, registerBand, showDocument, startBand } from './band'
import { planTasks } from './list'
import { documentFolderOf, isDocument, isOneLine, pageOf, tabRowsOf } from './helpers'
import { band, drawn, keys, moveView, PANE, readDocs, readShown, screen, SEARCH, tops, updateOpen } from './state'
import { isInBand, openDocked, openPane, openTab, pick, putInView, readInView, readTabs, rereadAfter, restore } from './actions'
import { key, placeNow } from './focus'
import { bandNote, isOnScreen, keepTarget, paneNote, placeError, placeIn, registerTools, RESERVED, runAction, showError, wrongInput } from './tool'
import type { Input } from './tool'
import { drawPane, message } from './pane'
import { bandDocuments, endBandDraw, endBandTarget, startBandDraw } from './inband'

// The fullscreen terminal docks a pane beside the chat from this width.
const DOCK_COLUMNS = 110
// A document is a plan when its title starts with this text.
const PLAN = 'Plan: '

// The sentence that tells the agent the state of the task list of a plan: the task lines of its section `## Tasks`.
function tasksNote(text: string) {
  const { tasks, open } = planTasks(text)
  if (tasks === 0) return 'The plan has no task list. The skill `sidecar:tasks` gives the form of a task list.'
  if (open === 0) return 'Each task of the plan is done.'
  return `The plan has ${open} open ${open === 1 ? 'task' : 'tasks'}.`
}

// The documents of the band when the document part fails.
const NO_DOCUMENTS = { tabs: [], view: '', draw: async () => null, select: async () => {}, close: async () => {} }

// The end of the post that the mod handles last. See the hook `ui.message`.
let posts: Promise<unknown> = Promise.resolve()

export const register: Register = on => {
  registerBand(on)

  on('session.start', async ($, e, next) => {
    // The command runs at once, also during a turn. It adds no text to the conversation.
    await $.command.register({ name: 'sidecar', description: 'Open the display area of Sidecar', immediate: true })
    const { transcriptPath } = await $.session.info()
    await registerTools($, documentFolderOf(transcriptPath))
    const started = await next(e)
    await startBand($, e)
    // While a tab is in view, the pane reads its file each second.
    if (e.isInteractive) $.clock.every(1000, () => readInView($))
    await restore($)
    return started
  })

  // /clear and /resume bind a different conversation. With no tab, the pane shows the selector of the project.
  // The tabs of a resumed conversation come back with no text: the mod reads them as at the start of a process.
  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    await loadBand($)
    if ((await readTabs($)).length === 0) await pick($)
    else putInView($, await readShown($))
    return loaded
  })

  on('tool.run', { tool: 'mcp__sidecar__show' }, async ($, e) => {
    const { path, title } = e as unknown as { path: unknown; title: unknown }
    if (typeof path !== 'string' || typeof title !== 'string' || title === '') {
      return { deny: 'sidecar: give `path` and `title` as text.' }
    }
    // The file is read only for a title of one line and the path of a document.
    const text = isOneLine(title) && isDocument(path) ? await $.fs.read(path).catch(() => undefined) : undefined
    const wrong = showError(path, title, text)
    if (wrong !== '') return { deny: wrong }
    // The check gives '' only with the text of the file.
    const shownText = text as string
    const wrongPlace = placeError(shownText, e as { heading?: unknown; line?: unknown })
    if (wrongPlace !== '') return { deny: `sidecar: ${wrongPlace}` }
    const doc = { path, title }
    // A new tab starts at its top.
    if (!(await readDocs($)).some(one => one.path === path)) tops.delete(path)
    await openTab($, path, title, shownText, list =>
      list.some(one => one.path === path) ? list.map(one => (one.path === path ? doc : one)) : [...list, doc],
    )
    // A place puts the view at its target when the pane measured the document. With no place, an open tab keeps its view.
    const at = keepTarget(path, shownText, placeIn(e as { heading?: unknown; line?: unknown }))
    // With the keys in the tab row, the mark goes to the shown tab.
    if ((await placeNow($)) === 'tabs') keys.mark = path
    // An open by Claude would take the full window away: the pane that is on the screen in its full window stays there.
    // An open by Claude asks for the dock. Claude Code places it only in the dock of a fullscreen terminal from 110 columns,
    // and else keeps it off the screen. The main screen has no dock, so there the mod does not open the pane.
    if (screen.isFullscreen !== false && (drawn.isDocked || !(await isOnScreen($)))) {
      await openDocked($)
      await updateOpen($, () => true)
    }
    // With no seat for the pane, the band above the prompt shows the document.
    const inBand = await isInBand($)
    await showDocument($, inBand)
    const plan = title.startsWith(PLAN) ? ` ${tasksNote(shownText)}` : ''
    if (inBand) {
      const note = bandNote(await bandState($))
      return { result: (note === '' ? `The band above the prompt shows "${title}"${at}.` : `"${title}" is the tab that the band above the prompt shows${at}. ${note}`) + plan }
    }
    const note = await paneNote($)
    return { result: (note === '' ? `The display area shows "${title}"${at}.` : `"${title}" is the tab that the display area shows${at}. ${note}`) + plan }
  })

  on('tool.run', { tool: 'mcp__sidecar__tabs' }, async ($, e) => {
    const input = Object.fromEntries(Object.entries(e).filter(([name]) => !RESERVED.includes(name)))
    const wrong = await wrongInput($, input)
    if (wrong) return { deny: `sidecar: ${wrong}` }
    // The action `view` puts the document in view in the band, also in place of a task list.
    if (input.action === 'view') await showDocument($, false)
    const done = await runAction($, input as Input, () => bandState($))
    return typeof done === 'string' ? { result: done } : { deny: `sidecar: ${done.deny}` }
  })

  // A write or an edit of a shown file changes the document on the screen.
  on('tool.call', { tool: 'Write' }, async ($, e, next) => rereadAfter($, await next(e), e.file_path)).catch((_, e, next) => next(e))
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => rereadAfter($, await next(e), e.file_path)).catch((_, e, next) => next(e))

  // Below the dock width, the person reads the document in the full window. Escape goes back to the chat. On the main
  // screen, the full placement is the tallest seat above the prompt. With no tab, the pane shows the selector.
  on('command.run', { command: 'sidecar' }, async ($, e) => {
    await openPane($, e.presentation.columns < DOCK_COLUMNS || !e.presentation.isFullscreen)
    return {}
  })

  // The close mark of the pane, its key, and Escape in the full window.
  // Claude Code does not run this hook when it unloads the pane.
  // A close by the person takes the pane off the list of Claude Code of the panes that the person asked for, and an
  // open by Claude then waits below 144 columns. So the mod stops that close and closes the pane itself: the pane
  // stays on the list, and an open by Claude is placed from 110 columns. Claude Code does not run this hook for the
  // close that this hook makes.
  on('ui.close', async ($, e, next) => {
    if (e.id !== PANE) return next(e)
    // A pane that an open creates after this close is not in the seat of the last draw.
    drawn.isInline = false
    await updateOpen($, () => false)
    if (e.origin.kind !== 'person') return next(e)
    await $.ui.close({ id: PANE })
    return { value: undefined }
  })

  // Claude Code starts the hook of a post while the hook of the post before it still runs. The mod handles the posts
  // one at a time, in the order that they came, so that a later move or key does not act before an earlier one.
  // A post that fails gives its error to Claude Code, and the posts after it still run.
  on('ui.message', ($, e) => {
    const handled = posts.then(() => message($, e))
    posts = handled.then(
      () => undefined,
      () => undefined,
    )
    return handled
  })

  // The keys of the docked pane. Each key draws the pane again, also a key that goes on.
  on('ui.key', { requestId: PANE }, async ($, e, next) => {
    const isUsed = await key($, e.key)
    $.ui.invalidate('ui.render')
    return isUsed ? {} : next(e)
  })

  // The ring moves (Tab, a click, Escape): the place of the keys follows it.
  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    const moved = await next(e)
    if (moved.deny === undefined) {
      keys.ring = e.element === 'keys-tabs' || e.element === 'keys-rows' || e.element === SEARCH ? e.element : ''
      // A ring that came before the press work: the press work hides the mark (pressTab).
      if (keys.ring !== '') keys.isMarkShown = !keys.isClickTaking
      await placeNow($)
    }
    $.ui.invalidate('ui.render')
    return moved
  })

  // The wheel and the scroll keys ask Claude Code to move its window. The mod moves the document instead.
  // Claude Code moves its window when the mod did not measure the document, or the document fits.
  // The wheel over the tab lines or the bar moves the tab row when its tabs do not all fit: one tab for each row that the
  // wheel asks for, in its direction, from the first tab to the last. Only the wheel gives a pointer.
  on('ui.scroll', { requestId: PANE }, async ($, e, next) => {
    const count = (await readDocs($)).length
    const tabRows = tabRowsOf(count, drawn.fit)
    if (drawn.fit > 0 && count > drawn.fit && e.pointer && e.pointer.row >= 0 && e.pointer.row < tabRows) {
      drawn.first = Math.max(0, Math.min(count - drawn.fit, drawn.first + e.by))
      drawn.wanted = ''
      $.ui.invalidate('ui.render')
      return {}
    }
    const viewRows = e.bodyRows - tabRows
    const last = drawn.contentRows - viewRows
    if (last <= 0) return next(e)
    // Only the wheel gives a pointer. A page key asks for the rows of the window, and the mod moves one page.
    // Home and End ask for all rows of the pane.
    const rows = Math.abs(e.by)
    const step = e.pointer ? rows : rows >= e.contentRows ? last : rows >= e.bodyRows ? pageOf(viewRows) : rows
    moveView(viewRows, Math.sign(e.by) * step)
    $.ui.invalidate('ui.render')
    return {}
  })

  // The person scrolls the band while it draws a document: a kept target ends, as in the pane. Claude Code moves the band.
  // A scroll of the band while it draws no document (the pane shows the documents, a task list is in view, /band hid
  // the band) keeps the target.
  on('ui.scroll', async ($, e, next) => {
    if (e.component === 'AbovePrompt' && e.origin.kind === 'person' && band.isDrawn) endBandTarget()
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => drawPane($, e))

  // The band above the prompt: the task lists, and the documents while the pane has no seat. The band part works when the
  // document part fails (C6): then the band has no documents.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const draw = startBandDraw()
    const docs = await bandDocuments($, e, draw).catch(() => undefined)
    const tree = await drawBand($, e, next, docs ?? NO_DOCUMENTS)
    endBandDraw(draw, docs?.isDrawn() === true)
    return tree
  })
}

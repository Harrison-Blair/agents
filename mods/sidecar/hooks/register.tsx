import type { EngineInterface, Register } from 'claude-code'
import { bandState, drawBand, noteDraft, refreshBand, registerBand, showBand, startBand } from './band'
import { isPlan, planTasks } from './list'
import { DOCK_COLUMNS, documentFolderOf, isDocument, isOneLine, scrollStep, shownTabIn } from './helpers'
import { placeIn, replacesError, showCallError, showFileError, SIDECAR_COMMAND, showReply, tasksNote, toolError } from './replies'
import type { Input } from './replies'
import { band, drawn, keys, moveView, PANE, readDismissed, readDocs, screen, SEARCH, tops, updateOpen } from './state'
import {
  dismiss, finishTabs, followSeat, isPaneShown, keepDismissed, leaveBand, openByPerson, openDocked, openFromBand, openTab, paneEntryOf, pick, readInView, readTabs, rereadAfter,
  restore, see, unreadDocument,
} from './actions'
import { key, placeNow } from './focus'
import { isOnScreen, keepTarget, noteNow, registerTools, RESERVED, runAction, wrongInput } from './tool'
import { drawPane, message } from './pane'

// The end of the post that the mod handles last. See the hook `ui.message`.
let posts: Promise<unknown> = Promise.resolve()

// Read the task lists. A plan whose rows are all done finishes its tab.
async function readLists($: EngineInterface) {
  const plans = await refreshBand($)
  if (plans) await finishTabs($, plans)
}

export const register: Register = on => {
  registerBand(on)

  on('session.start', async ($, e, next) => {
    // The command runs at once, also during a turn. It adds no text to the conversation.
    await $.command.register({ name: 'sidecar', description: SIDECAR_COMMAND, immediate: true })
    const { transcriptPath } = await $.session.info()
    await registerTools($, documentFolderOf(transcriptPath))
    const started = await next(e)
    screen.isInteractive = e.isInteractive
    await startBand($)
    // The band comes first: it also works when the tabs do not come back.
    if (e.isInteractive) $.clock.every(1000, () => readLists($))
    const plans = e.isInteractive ? await refreshBand($) : undefined
    await restore($)
    if (plans) await finishTabs($, plans)
    if (e.isInteractive) {
      // While a tab is in view, the pane reads its file each second.
      $.clock.every(1000, () => readInView($))
      $.clock.every(1000, () => followSeat($))
    }
    return started
  })

  // /clear and /resume bind a different conversation. With no tab, the pane shows the selector of the project.
  // The tabs of a resumed conversation come back with no text: the mod reads them as at the start of a process.
  // The load neither opens nor closes the pane. So an open pane is not dismissed, and a pane that was closed beside the
  // chat before the load stays closed.
  on('session.load', async ($, e, next) => {
    // An open in the conversation before opens nothing in this one.
    drawn.opening = undefined
    const wasDismissed = await readDismissed($)
    const loaded = await next(e)
    // The conversation can have a different band folder.
    const plans = screen.isInteractive ? await refreshBand($) : undefined
    if (await paneEntryOf($)) await keepDismissed($, false)
    else if (wasDismissed) await keepDismissed($, true)
    if ((await readTabs($)).length === 0) await pick($)
    if (plans) await finishTabs($, plans)
    $.ui.invalidate('ui.render')
    return loaded
  })

  on('tool.run', { tool: 'mcp__sidecar__show' }, async ($, e) => {
    const input = e as unknown as { path: unknown; title: unknown; replaces?: unknown }
    const wrong = showCallError(input, isOneLine, isDocument)
    if (wrong !== '') return { deny: wrong }
    // The check gives '' only for a path and a title that are text, and for a `replaces` that is a path.
    const { path, title, replaces } = input as { path: string; title: string; replaces?: string }
    const text = await $.fs.read(path).catch(() => undefined)
    const wrongFile = showFileError(path, text, e as { heading?: unknown; line?: unknown })
    if (wrongFile !== '') return { deny: wrongFile }
    const tabs = await readDocs($)
    const version = replaces === undefined ? undefined : { path: replaces, isReadable: await $.fs.read(replaces).then(() => true, () => false) }
    const wrongVersion = version ? replacesError(version, tabs) : ''
    if (wrongVersion !== '') return { deny: wrongVersion }
    // The check gives '' only with the text of the file.
    const shownText = text as string
    // A new tab starts at its top, and so does a tab that showed a version before its document.
    const tab = tabs.find(one => one.path === path)
    if (!tab || tab.old !== undefined) tops.delete(path)
    await openTab($, path, title, shownText, list => shownTabIn(list, { path, title }, version))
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
    await keepDismissed($, false)
    // The band has the line "New to read" while the pane is not on the screen.
    if (!(await isPaneShown($))) await showBand($)
    const plan = isPlan(title) ? tasksNote(planTasks(shownText), 'sidecar:tasks') : ''
    return { result: showReply(title, at, await noteNow($, () => bandState($)), plan) }
  })

  on('tool.run', { tool: 'mcp__sidecar__tabs' }, async ($, e) => {
    const input = Object.fromEntries(Object.entries(e).filter(([name]) => !RESERVED.includes(name)))
    const wrong = await wrongInput($, input)
    if (wrong) return { deny: toolError(wrong) }
    const done = await runAction($, input as Input, () => bandState($))
    return typeof done === 'string' ? { result: done } : { deny: toolError(done.deny) }
  })

  // A write or an edit of a shown file changes the document on the screen.
  on('tool.call', { tool: 'Write' }, async ($, e, next) => rereadAfter($, await next(e), e.file_path)).catch((_, e, next) => next(e))
  on('tool.call', { tool: 'Edit' }, async ($, e, next) => rereadAfter($, await next(e), e.file_path)).catch((_, e, next) => next(e))

  // The person types in the prompt: the document on the screen is read.
  on('prompt.edit', async ($, e, next) => {
    await see($)
    const after = await next(e)
    noteDraft($, e.text, after.text)
    return after
  }).catch((_, e, next) => next(e))

  // Below the dock width, the person reads the document in the full window. Escape goes back to the chat. On the main
  // screen, the full placement is the tallest seat above the prompt. With no tab, the pane shows the selector.
  on('command.run', { command: 'sidecar' }, async ($, e) => {
    await openByPerson($, e.presentation.columns < DOCK_COLUMNS || !e.presentation.isFullscreen, () => bandState($))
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
    drawn.opening = undefined
    if (e.origin.kind === 'person') await dismiss($)
    // A pane that an open creates after this close is not in the seat of the last draw.
    drawn.isInline = false
    // The next pane shows no document before its first draw.
    drawn.view = ''
    await updateOpen($, () => false)
    $.ui.invalidate('ui.render')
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
    await see($)
    const isUsed = await key($, e.key)
    $.ui.invalidate('ui.render')
    return isUsed ? {} : next(e)
  })

  // The ring moves (Tab, a click, Escape): the place of the keys follows it.
  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    if (e.origin.kind === 'person') await see($)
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
  on('ui.scroll', { requestId: PANE }, async ($, e, next) => {
    if (e.origin.kind === 'person') await see($)
    const viewRows = e.bodyRows - drawn.headRows
    const last = drawn.contentRows - viewRows
    if (last <= 0) return next(e)
    moveView(viewRows, scrollStep(e.by, Boolean(e.pointer), e, viewRows, last))
    $.ui.invalidate('ui.render')
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => drawPane($, e))

  // The band above the prompt: the task lists, and the line "New to read" while the pane is not on the screen. The band part
  // works when the document part fails (C6): then the band has no such line.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.viewport?.isFullscreen !== undefined) screen.isFullscreen = e.viewport.isFullscreen
    const unread = await unreadDocument($).catch(() => undefined)
    const tabs = await readDocs($).catch(() => [])
    band.hasNotice = unread !== undefined
    const open = (doc: { path: string; title: string }) => openFromBand($, doc, e.viewport?.columns ?? e.props.bodyColumns)
    return drawBand($, e, next, { tabs, unread, isBare: band.isBare, leave: () => leaveBand($), open })
  })
}

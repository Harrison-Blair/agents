import { expect, test } from 'claude-code/testing'
import { engine, kept, show, START } from './helpers'
import { READ_CASES } from './cases'

// The shared cases of the tool contract (./cases.ts), against the tools of Claude Code. The Node suite of the Pi
// extension runs the same cases. In a narrow case, Claude Code has no room for the pane, so the pane waits.
// In a case of the pane, Claude Code places the pane in the dock.
const TOOLS = { show: 'mcp__sidecar__show', tabs: 'mcp__sidecar__tabs' }

for (const c of READ_CASES.filter(one => one.harness !== 'pi')) {
  test(`shared: ${c.name}`, async ($, on) => {
    const files = { ...c.files }
    const seen = engine(on, files, c.where === 'pane')
    // The tabs and the tab in view, as the mod keeps them with the conversation.
    const values = kept(on) as { docs?: { value: unknown }; shown?: string }
    // The state of the pane in the list of the panes of Claude Code.
    const paneNow = () => (!seen.pane ? 'closed' : seen.pane.isPlaced ? 'open' : 'waiting')
    await $.session.start(START)
    for (const doc of c.before) expect((await show($, doc.path, doc.title)).deny).toBeUndefined()
    if (c.gone) delete files[c.gone]
    if (c.paneBefore === 'closed') await $.tool.run({ tool: TOOLS.tabs, tool_use_id: 'close', action: 'close_pane' } as never)
    if (c.paneBefore) expect(paneNow()).toBe(c.paneBefore)
    const done = (await $.tool.run({ tool: TOOLS[c.call.tool], tool_use_id: 'call', ...c.call.input } as never)) as { result?: string; deny?: string }
    expect(done.deny === undefined ? { result: done.result } : { error: done.deny }).toEqual(c.reply)
    const after = { tabs: values.docs?.value ?? [], view: values.shown ?? '' }
    expect(c.after.pane === undefined ? after : { ...after, pane: paneNow() }).toEqual(c.after)
  })
}

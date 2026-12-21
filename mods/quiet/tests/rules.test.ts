import { expect, test } from 'claude-code/testing'

import { layout, Runs } from '../hooks/rules'
import { CASES, RUNS_CASES } from './cases'

// The shared cases, also run by tests/test_pi_quiet.ts of the repository.
for (const c of CASES) {
  test(`shared: ${c.name}`, () => {
    expect(Object.fromEntries(layout(c.harness, c.items, new Set(c.open)))).toEqual(c.draws)
  })
}

for (const c of RUNS_CASES) {
  test(`shared: ${c.name}`, () => {
    const runs = new Runs(c.harness)
    for (const step of c.steps) {
      if (step.stored) runs.setStored(step.stored)
      if (step.clear) runs.clearPending()
      for (const item of step.add ?? []) runs.add(item)
      if (step.calls) expect(step.calls.map(call => runs.addCall(call))).toEqual(step.joined)
      for (const id of step.ended ?? []) runs.end(id)
      expect(runs.recompute(new Set(step.visible)).sort()).toEqual(step.changed)
      expect(Object.fromEntries(runs.items().flatMap(item => (item.kind === 'call' && runs.draw(item.id) ? [[item.id, runs.draw(item.id)]] : [])))).toEqual(step.draws)
      if (step.firsts) expect(Object.fromEntries(runs.items().flatMap(item => (item.kind === 'call' && runs.first(item.id) ? [[item.id, runs.first(item.id)]] : [])))).toEqual(step.firsts)
    }
  })
}

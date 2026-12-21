import { expect, test } from 'claude-code/testing'

import { layout } from '../hooks/rules'
import { CASES } from './cases'

// The shared cases, also run by tests/test_pi_quiet.ts of the repository.
for (const c of CASES) {
  test(`shared: ${c.name}`, () => {
    expect(Object.fromEntries(layout(c.harness, c.items))).toEqual(c.draws)
  })
}

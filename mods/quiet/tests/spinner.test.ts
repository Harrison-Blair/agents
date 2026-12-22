import { expect, test } from 'claude-code/testing'

import { SPINNER } from '../hooks/rules'
import Spinner from '../hooks/spinner'

// A surface of one Client instance: its state, its timers and the Text element.
function surface(isMotionReduced = false) {
  const timers: { ms: number; fn: () => void }[] = []
  const fake = {
    state: undefined as number | undefined,
    setState(next: number) {
      fake.state = next
    },
    every(ms: number, fn: () => void) {
      timers.push({ ms, fn })
      return () => undefined
    },
    isMotionReduced,
    elements: { Text: (props: unknown) => ({ type: 'Text', props }) },
  }
  const draw = () => Spinner({ ...SPINNER.claude, frames: [...SPINNER.claude.frames] }, fake as never) as unknown as { props: { color: string; children: string } }
  return { fake, timers, draw }
}

test('Q12 R2: the icon starts one timer and shows the next frame of Claude Code at each tick, in the claude color', () => {
  const { timers, draw } = surface()
  expect(draw().props).toEqual({ color: 'claude', children: '· ' })
  // A second call before the first tick (a resize, a change of focus) starts no other timer.
  expect(draw().props.children).toBe('· ')
  expect(timers.map(timer => timer.ms)).toEqual([120])
  timers[0]!.fn()
  expect(draw().props.children).toBe('✢ ')
  for (let index = 0; index < 7; index += 1) timers[0]!.fn()
  expect(draw().props.children).toBe('· ')
  expect(timers.length).toBe(1)
})

test('Q12 R2: with reduced motion the icon stays still', () => {
  const { timers, draw } = surface(true)
  expect(draw().props.children).toBe('✻ ')
  timers[0]?.fn()
  expect(draw().props.children).toBe('✻ ')
})

test('no frame is an emoji: Windows draws an emoji as a color box, two columns wide', () => {
  const glyphs = [...SPINNER.claude.frames, SPINNER.claude.still, ...SPINNER.pi.frames]
  expect(glyphs.filter(glyph => /\p{Emoji}/u.test(glyph))).toEqual([])
})

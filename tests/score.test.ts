import { it, expect } from 'vitest'
import { points, score, weight } from '../lib/score'
import type { Question } from '../lib/model'
const one: Question = {
  topic: 'Cars',
  prompt: 'Where?',
  correct: [0],
  options: ['A', 'B', 'C', 'D'],
  evidence: 'A',
  explanation: 'A',
  impact: 'low',
  weight: 1,
}
const two = { ...one, correct: [0, 1] }
it('scores single choice and partial credit without a select-all loophole', () => {
  expect([[], [0], [1]].map((a) => points(one, a))).toEqual([0, 4, 0])
  expect([[], [0], [1, 0], [1, 2], [0, 1, 2], [0, 1, 2, 3]].map((a) => points(two, a))).toEqual([
    0, 2, 4, 0, 2, 0,
  ])
  for (const ids of [[0, 0], [5], [-1], [0, 1], [0.1]]) expect(() => points(one, ids)).toThrow()
})
it('keeps scores bounded for every subset, order and supported key size', () => {
  for (const k of [2, 3])
    for (let mask = 0; mask < 16; mask++) {
      const q = { ...one, correct: [0, 1, 2].slice(0, k) }
      const ids = [0, 1, 2, 3].filter((i) => mask & (1 << i))
      const p = points(q, ids)
      expect(p).toBeGreaterThanOrEqual(0)
      expect(p).toBeLessThanOrEqual(4)
      expect(points(q, [...ids].reverse())).toBe(p)
      for (const id of [0, 1, 2, 3].filter((i) => !ids.includes(i))) {
        const next = points(q, [...ids, id])
        expect(id < k ? next >= p : next <= p).toBe(true)
      }
    }
})
it('applies geometric weights, detects critical misses independently, and passes at 3.2', () => {
  const qs = Array.from({ length: 5 }, (_, i) => ({ ...one, weight: weight(i) }))
  expect(qs.map((q) => q.weight)).toEqual([1, 1.1, 1.21, 1.331, 1.4641])
  expect(score(qs, [[], [0], [0], [0], [0]]).score * 25).toBeCloseTo(83.62)
  expect(score(qs, [[0], [0], [0], [0], []]).score * 25).toBeCloseTo(76.02)
  expect(score([{ ...one, impact: 'high' }, one, one, one, one], [[], [0], [0], [0], [0]])).toMatchObject({
    score: 3.2,
    passed: true,
    critical: true,
  })
  expect(
    score(
      qs,
      qs.map(() => [0]),
    ).score,
  ).toBe(4)
  expect(
    score(
      qs,
      qs.map(() => []),
    ).score,
  ).toBe(0)
})

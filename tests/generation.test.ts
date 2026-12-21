import { it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildPrompt, generate, reviewed, validateBatch, readSource } from '../lib/generate'
import { fixtures, filenames } from '../lib/fixtures'
import type { Verifier } from '../lib/verify'
import { properties } from '../lib/model'
const source = readFileSync('public/rules/' + filenames.harbor, 'utf8')
const batch = fixtures.harbor.map((q) => ({ ...q, options: [...q.options] }))
// Model keys are extractive. Reviewed fallback options may paraphrase.
batch[0].options[1] = '6:00 AM to 11:00 PM'
batch[1].options[2] = 'the blue bins on level B1'
batch[2].options[0] = '$40 per hour'
batch[2].options[2] = 'before 8:00 PM the night before'
batch[3].options[1] = 'registered at the front desk with an ID'
batch[4].options[3] = '10:00 PM to 8:00 AM'
batch[5].options[0] = '$18 per night'
batch[5].options[1] = 'A spot must be booked in advance'
const approveBatch: Verifier = async ({ questions }) =>
  JSON.stringify({
    verdicts: questions.map(({ questionId, prompt }) => {
      const q = batch.find((item) => item.prompt === prompt)!
      return {
        questionId,
        correctOptions: q.correct,
        supported: true,
        unambiguous: true,
        missingConditions: false,
        evidence: q.evidence,
        reason: 'Matches rule',
      }
    }),
  })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('validates both original documents and keeps reviewed sets separate', () => {
  for (const p of properties) {
    const text = readFileSync('public/rules/' + filenames[p], 'utf8')
    expect(reviewed(p, text)).toHaveLength(7)
  }
  expect(() => reviewed('pine', source)).toThrow()
})
it('rejects malformed generation inputs before calling the provider', async () => {
  const spy = vi.fn()
  for (const text of [
    '',
    '<html>' + source,
    source.repeat(30),
    '# abc\0' + source,
    'plain text '.repeat(40),
  ]) {
    await expect(generate('harbor', text, 'coverage', spy)).rejects.toThrow()
  }
  expect(spy).not.toHaveBeenCalled()
  expect(JSON.parse(buildPrompt(source, 'risk')).houseRules).toContain('Harbor Lofts')
})
it('refuses broken or unbounded URL responses', async () => {
  for (const body of ['', 'bad', source.repeat(30)]) {
    vi.stubGlobal('fetch', async () => new Response(body))
    await expect(readSource('https://example.com/guide')).rejects.toThrow()
  }
  await expect(readSource('file:///not-a-web-source')).rejects.toThrow()
})
it('checks quotes, duplicate indices, option count, numbers, and duplicate prompts', () => {
  const q = batch[0]
  const bad = [
    null,
    {},
    { ...q, correct: [] },
    { ...q, correct: [5] },
    { ...q, correct: [1, 1] },
    { ...q, options: ['A', ' a ', 'B', 'C'] },
    { ...q, options: ['A', 'B', 'C'] },
    { ...q, options: ['A', 'B', 'C', 'D', 'E'] },
    { ...q, evidence: 'A fictional rule about a swimming pool' },
    { ...q, options: ['A', '99 AM', 'C', 'D'] },
  ]
  const result = validateBatch({ questions: [...bad, q, q] }, source)
  expect(result.questions).toHaveLength(1)
  expect(result.rejected).toHaveLength(bad.length + 1)
})
it('keeps five valid items, including multi-select, without calling again', async () => {
  const provider = vi.fn(async () => JSON.stringify({ questions: [...batch.slice(0, 5), null] }))
  const data = await generate('harbor', source, 'coverage', provider, 10000, approveBatch)
  expect(data.questions).toHaveLength(5)
  expect(data.mode).toBe('ai')
  expect(provider).toHaveBeenCalledTimes(1)
})
it('recovers after malformed JSON and retries only once', async () => {
  const provider = vi
    .fn()
    .mockResolvedValueOnce('{')
    .mockResolvedValue(JSON.stringify({ questions: batch }))
  expect((await generate('harbor', source, 'coverage', provider, 10000, approveBatch)).mode).toBe('ai')
  expect(provider).toHaveBeenCalledTimes(2)
})
it('falls back on missing or malformed output and refuses stale material', async () => {
  for (const text of ['[]', 'not JSON', 'null', JSON.stringify({ questions: batch.slice(0, 4) })]) {
    const provider = vi.fn(async () => text)
    expect((await generate('harbor', source, 'risk', provider, 10000, approveBatch)).mode).toBe('reviewed')
    expect(provider).toHaveBeenCalledTimes(2)
  }
  await expect(generate('harbor', source + '\n# Revised', 'coverage', async () => '{')).rejects.toThrow(
    /no reviewed/,
  )
})
it('bounds hung providers even if the SDK ignores abort', async () => {
  const signals: AbortSignal[] = []
  const quiz = await generate(
    'harbor',
    source,
    'coverage',
    (_s, _t, signal) => {
      signals.push(signal)
      return new Promise<string>(() => {})
    },
    10,
  )
  expect(signals).toHaveLength(2)
  expect(signals.every((s) => s.aborted)).toBe(true)
  expect(quiz.mode).toBe('reviewed')
}, 1000)
it('keeps an arrival prerequisite high impact when the model underrates it', () => {
  const item = { ...fixtures.harbor[5], impact: 'low' }
  expect(validateBatch({ questions: [item] }, source).questions[0].impact).toBe('high')
})
it('rejects an incorrect numerical key with a real citation', () => {
  const q = { ...fixtures.harbor[5], options: ['$20 per night', 'A', 'B', 'C'], correct: [0] }
  expect(validateBatch({ questions: [q] }, source, true).rejected).toEqual(['number'])
})
it('combines distinct supported questions across one retry', async () => {
  const provider = vi
    .fn()
    .mockResolvedValueOnce(JSON.stringify({ questions: batch.slice(0, 3) }))
    .mockResolvedValue(JSON.stringify({ questions: batch.slice(2, 5) }))
  const result = await generate('harbor', source, 'coverage', provider, 10000, approveBatch)
  expect(result.mode).toBe('ai')
  expect(result.questions.map((q) => q.weight)).toEqual([1, 1.1, 1.21, 1.331, 1.4641])
})

it('varies option positions without changing the key, score or an existing snapshot', async () => {
  const { arrangeChoices } = await import('../lib/generate')
  const { points } = await import('../lib/score')
  const questions = reviewed('harbor', source)
  const saved = JSON.stringify(questions)
  const firstPositions = new Set<number>()
  for (const q of questions) {
    const sorted = arrangeChoices(q)
    expect(sorted).toEqual(arrangeChoices(q))
    expect(sorted.correct.map((i) => sorted.options[i]).sort()).toEqual(
      q.correct.map((i) => q.options[i]).sort(),
    )
    firstPositions.add(sorted.correct[0])
    expect(points(sorted, sorted.correct)).toBe(4)
  }
  expect(firstPositions.size).toBeGreaterThan(1)
  expect(JSON.stringify(questions)).toBe(saved)
})

it('excludes a rejected question before activation and recomputes contiguous weights', async () => {
  const provider = async () => JSON.stringify({ questions: batch })
  const rejectFirst: Verifier = async (input, signal) => {
    const result = JSON.parse(await approveBatch(input, signal))
    const gym = input.questions.find((q) => q.prompt === batch[0].prompt)!
    result.verdicts[gym.questionId].unambiguous = false
    return JSON.stringify(result)
  }
  const result = await generate('harbor', source, 'coverage', provider, 1000, rejectFirst)
  expect(result.mode).toBe('ai')
  expect(result.questions.map((q) => q.prompt)).not.toContain(batch[0].prompt)
  expect(result.questions.map((q) => q.weight)).toEqual([1, 1.1, 1.21, 1.331, 1.4641, 1.61051])
})

it('retries when semantic filtering leaves too few questions, keeping only verified items', async () => {
  const provider = vi
    .fn()
    .mockResolvedValueOnce(JSON.stringify({ questions: batch.slice(0, 5) }))
    .mockResolvedValueOnce(JSON.stringify({ questions: batch.slice(5) }))
  const verify: Verifier = async (input, signal) => {
    const result = JSON.parse(await approveBatch(input, signal))
    const gym = input.questions.find((q) => q.prompt === batch[0].prompt)
    if (gym) result.verdicts[gym.questionId].supported = false
    return JSON.stringify(result)
  }
  const result = await generate('harbor', source, 'coverage', provider, 1000, verify)
  expect(provider).toHaveBeenCalledTimes(2)
  expect(result.mode).toBe('ai')
  expect(result.questions.map((q) => q.prompt).sort()).toEqual(
    batch
      .slice(1)
      .map((q) => q.prompt)
      .sort(),
  )
})

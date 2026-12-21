import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { filenames } from '../lib/fixtures'
import { generate, validateBatch } from '../lib/generate'
import type { Question } from '../lib/model'
import { verifyQuestions, type Verifier } from '../lib/verify'
import { cases } from './semantic-cases'

const guide = (property: keyof typeof filenames) =>
  readFileSync('public/rules/' + filenames[property], 'utf8')
const source = guide('harbor')
const checkout = cases[0].fixed
const visitor = cases[1].fixed

function verdict(q: Pick<Question, 'correct' | 'evidence'>, questionId: number) {
  return {
    questionId,
    correctOptions: q.correct,
    supported: true,
    unambiguous: true,
    missingConditions: false,
    evidence: q.evidence,
    reason: 'Supported by the guide',
  }
}

for (const { bad, fixed, property } of cases) {
  it('rejects the original ' + bad.topic + ' failure and accepts its correction', async () => {
    const text = guide(property)
    const candidate = (item: typeof bad) => {
      const result = validateBatch({ questions: [item] }, text, true)
      expect(result.rejected).toEqual([])
      return result.questions
    }
    // Even an overconfident reviewer that agrees on the visitor key should fail.
    const review: Verifier = async () => JSON.stringify({ verdicts: [verdict(fixed, 0)] })
    const wrong = await verifyQuestions(text, candidate(bad), review, 1000)
    expect(wrong.accepted).toHaveLength(0)
    expect(wrong.rejected).toEqual([bad.topic === 'Visitors' ? 'missing-condition' : 'answer-disagreement'])
    const good = candidate(fixed)
    expect((await verifyQuestions(text, good, review, 1000)).accepted).toEqual(good)
  })
}

it('sends one blind batch, matches reversed IDs and accepts reordered correct indices', async () => {
  const { questions } = validateBatch({ questions: [checkout, visitor] }, source, true)
  const verifier = vi.fn<Verifier>(async ({ houseRules, questions: visible }) => {
    expect(houseRules).toContain('Harbor Lofts')
    expect(visible).toEqual(
      questions.map(({ prompt, options }, questionId) => ({ prompt, options, questionId })),
    )
    const verdicts = questions.map((q, i) => ({
      ...verdict(q, i),
      correctOptions: [...q.correct].reverse(),
    }))
    return JSON.stringify({ verdicts: verdicts.reverse() })
  })
  expect((await verifyQuestions(source, questions, verifier, 1000)).accepted).toEqual(questions)
  expect(verifier).toHaveBeenCalledTimes(1)
})

it('checks both the independent evidence and the decision flags', async () => {
  const { questions } = validateBatch({ questions: [checkout] }, source, true)
  for (const patch of [
    { evidence: 'Guests must leave at 11:00 AM.' },
    { evidence: 'Check-in opens at 4:00 PM.' },
    { supported: false },
    { unambiguous: false },
    { missingConditions: true },
    { correctOptions: [1, 1] },
  ]) {
    const verifier = async () => JSON.stringify({ verdicts: [{ ...verdict(checkout, 0), ...patch }] })
    expect((await verifyQuestions(source, questions, verifier, 1000)).accepted).toEqual([])
  }
})

it('enforces a conditional obligation even when its citation starts after the condition', async () => {
  const short = {
    ...cases[1].bad,
    correct: [0],
    evidence: 'must be registered at the front desk with an ID.',
  }
  const { questions } = validateBatch({ questions: [short] }, source, true)
  const verifier = async () => JSON.stringify({ verdicts: [verdict(short, 0)] })
  expect((await verifyQuestions(source, questions, verifier, 1000)).rejected).toEqual(['missing-condition'])
  const scoped = { ...questions[0], prompt: 'What applies to anyone staying past 10 PM?' }
  expect((await verifyQuestions(source, [scoped], verifier, 1000)).accepted).toEqual([scoped])
})

it('fails safely on malformed, missing, duplicate or out-of-range verdicts and verifier errors', async () => {
  const provider = async () => JSON.stringify({ questions: [checkout, visitor] })
  const valid = verdict(checkout, 0)
  for (const raw of [
    '{',
    'x'.repeat(64001),
    JSON.stringify({ verdicts: [valid] }),
    JSON.stringify({ verdicts: [valid, valid] }),
    JSON.stringify({ verdicts: [valid, verdict(visitor, 3)] }),
    JSON.stringify({ verdicts: [{ ...valid, supported: 'true' }, verdict(visitor, 1)] }),
  ]) {
    const result = await generate('harbor', source, 'coverage', provider, 1000, async () => raw)
    expect(result.mode).toBe('reviewed')
  }
  const unavailable = async () => {
    throw Error('unavailable')
  }
  expect((await generate('harbor', source, 'coverage', provider, 1000, unavailable)).mode).toBe('reviewed')
  await expect(
    generate('harbor', source + '\n# New rules', 'coverage', provider, 1000, unavailable),
  ).rejects.toMatchObject({ status: 503 })
})

it('bounds a verifier that ignores cancellation', async () => {
  const blocked = vi.fn<Verifier>(() => new Promise<string>(() => {}))
  const provider = async () => JSON.stringify({ questions: [checkout] })
  expect((await generate('harbor', source, 'coverage', provider, 20, blocked)).mode).toBe('reviewed')
  expect(blocked.mock.calls[0][1].aborted).toBe(true)
}, 1000)

it.each([
  {
    property: 'pine' as const,
    prompt: 'Which statement describes the rule for footwear?',
    evidence: 'The floors are wood, so please no hard shoes indoors after 9:00 PM.',
    clipped: 'Hard shoes indoors after 9:00 PM',
    complete: 'No hard shoes indoors after 9:00 PM',
  },
  {
    property: 'harbor' as const,
    prompt: 'When must late check-out be requested?',
    evidence: 'Late check-out costs $40 per hour and must be requested before 8:00 PM the night before.',
    clipped: 'Must be requested before 8:00 PM',
    complete: 'Must be requested before 8:00 PM the night before',
  },
  {
    property: 'pine' as const,
    prompt: 'When should you call the emergency number?',
    evidence:
      'After 11:00 PM, the emergency number in your welcome message reaches the building manager for urgent issues only: no water, no power, a lockout or a safety problem.',
    clipped: 'After 11:00 PM',
    complete:
      'After 11:00 PM, the emergency number in your welcome message reaches the building manager for urgent issues only',
  },
])(
  'catches a truncated rule even if the verifier approves "$clipped"',
  async ({ property, prompt, evidence, clipped, complete }) => {
    const text = guide(property)
    for (const option of [clipped, complete]) {
      const q = {
        ...checkout,
        prompt,
        evidence,
        correct: [0],
        options: [option, 'Always', 'Never', 'On request only'],
      }
      const { questions } = validateBatch({ questions: [q] }, text, true)
      expect(questions).toHaveLength(1)
      const review = async () => JSON.stringify({ verdicts: [verdict(q, 0)] })
      const result = await verifyQuestions(text, questions, review, 1000)
      expect(result.accepted).toEqual(option === complete ? questions : [])
    }
  },
)

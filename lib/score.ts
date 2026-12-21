import { Problem, type Question, type Answers, type Result } from './model'

export const weight = (i: number) => 11 ** i / 10 ** i

export function validateSelection(q: Question, ids: number[]) {
  if (
    ids.some((id) => !Number.isInteger(id) || id < 0 || id >= q.options.length) ||
    new Set(ids).size !== ids.length ||
    (q.correct.length === 1 && ids.length > 1)
  ) {
    throw new Problem('Invalid option selection.')
  }
}

export function points(q: Question, ids: number[]) {
  validateSelection(q, ids)
  const hits = ids.filter((id) => q.correct.includes(id)).length
  const wrong = ids.length - hits
  const k = q.correct.length
  if (k === 1) return hits * 4
  // Subtract the fraction of distractors chosen. Selecting everything earns zero.
  return 4 * Math.max(0, hits / k - wrong / (4 - k))
}

export function score(questions: Question[], answers: Answers): Result {
  if (!questions.length || questions.length !== answers.length)
    throw new Problem('Expected one answer list per question.')
  const scores = questions.map((q, i) => points(q, answers[i]))
  const misses = scores.flatMap((s, i) => (s < 4 ? [i] : []))
  const total = questions.reduce((sum, q, i) => sum + q.weight * scores[i], 0)
  const max = questions.reduce((sum, q) => sum + q.weight, 0)
  const score = total / max
  return {
    score,
    passed: score >= 3.2,
    points: scores,
    misses,
    critical: misses.some((i) => questions[i].impact === 'high'),
  }
}

import { it, expect, vi, afterEach } from 'vitest'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../lib/store'
import { filenames, fixtures } from '../lib/fixtures'
import { validateBatch } from '../lib/generate'
import { GET, POST, PUT } from '../app/api/[...path]/route'
const rules = readFileSync('public/rules/' + filenames.harbor, 'utf8')
const setup = () => {
  vi.stubEnv('GEMINI_API_KEY', '')
  vi.stubGlobal('fetch', async () => new Response(rules))
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
it('preserves answers over a real database restart, freezes results and handles replays', async () => {
  setup()
  const dir = mkdtempSync(join(tmpdir(), 'arrival-'))
  try {
    const dbPath = join(dir, 'test.db')
    const store = new Store(dbPath, false)
    const [a, b] = await Promise.all([store.start('R101'), store.start('R101')])
    expect(a.id).toBe(b.id)
    expect(a.review).toBeUndefined()
    expect(a.questions[0]).not.toHaveProperty('correct')
    const parking = a.questions.findIndex((q) => q.topic === 'Parking')
    const draft = store.save(a.id, parking, [0], 0)
    expect(() => store.save(a.id, parking, [0, 1], 0)).toThrow(/changed/)
    store.db.close()
    const reopened = new Store(dbPath, false)
    expect(reopened.get(a.id)).toEqual(draft)
    expect(await reopened.start('R101')).toEqual(draft)
    const done = reopened.submit(a.id, draft.revision)
    expect(done.result?.points[parking]).toBe(2)
    expect(reopened.submit(a.id, 0)).toEqual(done)
    expect(() => reopened.save(a.id, 0, [0], draft.revision)).toThrow(/complete/)
    expect(() => reopened.db.exec("UPDATE attempts SET answers='[]'")).toThrow(/immutable/)
    expect(() => reopened.db.exec("UPDATE quizzes SET payload='{}'")).toThrow(/immutable/)
    expect(await reopened.start('R101')).toEqual(done)
    const retry = await reopened.start('R101', true)
    expect(retry.id).not.toBe(a.id)
    const questions = reopened.quiz(retry.quizId).questions
    questions.forEach((q, i) => reopened.save(retry.id, i, q.correct, i))
    reopened.submit(retry.id, questions.length)
    expect(reopened.arrivals()[0]).toMatchObject({ status: 'Ready', latest: { id: retry.id } })
    expect(reopened.metrics().find((m) => m.index === parking)).toMatchObject({ missed: 1, total: 1 })
    const old = reopened.quiz(a.quizId)
    const updated = reopened.addQuiz('harbor', rules + '\n# Updated', old.strategy, old.mode, old.questions)
    expect(updated.id).not.toBe(old.id)
    expect(reopened.get(a.id)).toEqual(done)
    vi.stubGlobal('fetch', async () => new Response(rules + '\n# Updated'))
    await expect(reopened.start('R101', true)).rejects.toThrow(/no reviewed/)
    reopened.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
it('protects guest keys, accepts documented routes and rejects invalid data', async () => {
  setup()
  vi.stubEnv('DATABASE_PATH', ':memory:')
  const send = async (path: string, method: 'GET' | 'POST' | 'PUT', payload?: unknown) => {
    const req = new Request('http://localhost/api/' + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return { GET, POST, PUT }[method](req, { params: Promise.resolve({ path: path.split('/') }) })
  }
  expect((await send('quizzes', 'POST', { property: 'unknown' })).status).toBe(400)
  expect((await send('quizzes', 'POST', { property: 'harbor', url: 'bad' })).status).toBe(400)
  const quiz = await (await send('quizzes', 'POST', { property: 'harbor' })).json()
  expect(quiz.mode).toBe('reviewed')
  const a = await (await send('attempts', 'POST', { reservation: 'R109' })).json()
  expect(a.quizId).toBe(quiz.id)
  const path = 'attempts/' + a.id
  const parking = a.questions.findIndex((q: { topic: string }) => q.topic === 'Parking')
  expect(JSON.stringify(a)).not.toContain('evidence')
  expect((await send(path + '/answers', 'PUT', { index: 3, selected: [9], revision: 0 })).status).toBe(400)
  const draft = await (
    await send(path + '/answers', 'PUT', { index: parking, selected: [1], revision: 0 })
  ).json()
  expect(draft.answers[parking]).toEqual([1])
  expect((await send(path + '/submit', 'POST', { revision: 0 })).status).toBe(409)
  const submitted = await (await send(path + '/submit', 'POST', { revision: 1 })).json()
  expect(submitted.result.points[parking]).toBe(2)
  expect((await (await send(path, 'GET')).json()).review).toHaveLength(7)
  expect(
    (await (await send('operations/arrivals', 'GET')).json()).find((r: { id: string }) => r.id === 'R109')
      .status,
  ).toBe('Review')
  expect((await (await send('operations/most-missed', 'GET')).json()).length).toBeGreaterThan(0)
})
it('rejects a changed qualifier even when the citation exists', () => {
  const q = {
    ...fixtures.pine[2],
    options: ['Visitors may come after 9:00 PM', 'A', 'B', 'C'],
    correct: [0],
  }
  expect(validateBatch({ questions: [q] }, q.evidence, true).rejected).toEqual(['key-quote'])
})

it('resumes a legacy attempt but never reuses its unchecked AI snapshot for a new guest', async () => {
  setup()
  const store = new Store(':memory:', false)
  try {
    const questions = validateBatch({ questions: fixtures.harbor }, rules).questions
    const current = store.addQuiz('harbor', rules, 'coverage', 'ai', questions)
    const legacy = { ...current, id: 'legacy', verification: undefined }
    store.db.prepare('INSERT INTO quizzes VALUES (?,?)').run(legacy.id, JSON.stringify(legacy))
    store.db.prepare('INSERT INTO active VALUES (?,?)').run('harbor', legacy.id)
    store.db
      .prepare('INSERT INTO attempts(id,reservation,quiz_id,created,answers) VALUES (?,?,?,?,?)')
      .run('old', 'R101', legacy.id, legacy.created, JSON.stringify(questions.map(() => [])))
    expect(store.active('harbor')).toBeNull()
    expect((await store.start('R101')).quizId).toBe('legacy')
    const next = await store.start('R109')
    expect(store.quiz(next.quizId).mode).toBe('reviewed')
    expect(store.get('old').quizId).toBe('legacy')
    store.db.prepare('UPDATE active SET quiz_id=? WHERE property=?').run(current.id, 'harbor')
    expect((await store.prepare('harbor', 'coverage')).id).toBe(current.id)
  } finally {
    store.db.close()
  }
})

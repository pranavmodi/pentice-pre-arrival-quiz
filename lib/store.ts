import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { filenames } from './fixtures'
import { defaultModel } from './llm'
import { verificationVersion } from './verify'
import { digest, gemini, generate, readSource, reviewed, sourceUrl } from './generate'
import {
  Problem,
  properties,
  type Arrival,
  type Attempt,
  type GuestView,
  type Metric,
  type Property,
  type Quiz,
  type Reservation,
  type Strategy,
  type Version,
} from './model'
import { score, validateSelection } from './score'

const now = () => new Date().toISOString()
const roster: [string, Property, string, string][] = [
  ['Emma Wilson', 'harbor', '804', '4:00 PM'],
  ['Daniel Kim', 'pine', '302', '4:00 PM'],
  ['Olivia Bennett', 'pine', '615', '4:00 PM'],
  ['James Walker', 'harbor', '1102', '4:00 PM'],
  ['Maya Patel', 'harbor', '407', '4:00 PM'],
  ['Lucas Rivera', 'pine', '508', '4:30 PM'],
  ['Sofia Rossi', 'harbor', '912', '5:00 PM'],
  ['Noah Brooks', 'pine', '205', '6:00 PM'],
  ['Ava Chen', 'harbor', '601', '6:30 PM'],
  ['Ethan Clark', 'pine', '410', '7:00 PM'],
]
export const reservations: Reservation[] = roster.map(([name, property, unit, arrival], i) => ({
  id: 'R' + (101 + i),
  name,
  property,
  unit,
  arrival,
}))
function reservation(id: string) {
  const guest = reservations.find((r) => r.id === id)
  if (!guest) throw new Problem('Reservation not found.', 404)
  return guest
}
const version = ({ questions, markdown, ...v }: Quiz): Version => v

export class Store {
  db: DatabaseSync
  constructor(path: string, seed = true) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA busy_timeout = 4000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS quizzes (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS active (
        property TEXT PRIMARY KEY, quiz_id TEXT REFERENCES quizzes(id)
      );
      CREATE TABLE IF NOT EXISTS attempts (
        id TEXT PRIMARY KEY, reservation TEXT NOT NULL, quiz_id TEXT NOT NULL REFERENCES quizzes(id),
        created TEXT NOT NULL, submitted TEXT, answers TEXT NOT NULL, result TEXT,
        revision INTEGER NOT NULL DEFAULT 0, scorer INTEGER NOT NULL DEFAULT 1
      );
      CREATE UNIQUE INDEX IF NOT EXISTS single_open ON attempts(reservation) WHERE submitted IS NULL;
      CREATE TRIGGER IF NOT EXISTS freeze_grade BEFORE UPDATE ON attempts WHEN OLD.submitted IS NOT NULL
        BEGIN SELECT RAISE(ABORT,'Completed attempt is immutable'); END;
      CREATE TRIGGER IF NOT EXISTS freeze_quiz BEFORE UPDATE ON quizzes
        BEGIN SELECT RAISE(ABORT,'Quiz is immutable'); END;
    `)
    if (seed)
      this.transaction(() => {
        if (!this.db.prepare('SELECT 1 FROM quizzes LIMIT 1').get()) this.seedDemo()
      })
  }

  transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = action()
      this.db.exec('COMMIT')
      return value
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  private seedDemo() {
    // Synthetic historical attempts never replace a newly prepared quiz.
    const misses: Record<string, string[]> = {
      R101: ['Parking'],
      R102: [],
      R104: ['Visitors', 'Quiet hours'],
      R105: ['Recycling'],
      R107: [],
      R108: ['Visitors', 'Check-in'],
      R110: ['Laundry'],
    }
    for (const property of properties) {
      const markdown = readFileSync(join(process.cwd(), 'public', 'rules', filenames[property]), 'utf8')
      const quiz = this.addQuiz(property, markdown, 'coverage', 'reviewed', reviewed(property, markdown))
      for (const r of reservations.filter((r) => r.property === property && misses[r.id])) {
        const a = this.insert(r.id, quiz)
        const answers = quiz.questions.map((q) =>
          misses[r.id].includes(q.topic)
            ? q.correct.length > 1
              ? [q.correct[0]]
              : [(q.correct[0] + 1) % 4]
            : q.correct,
        )
        this.db
          .prepare('UPDATE attempts SET answers=?, submitted=?, result=? WHERE id=?')
          .run(JSON.stringify(answers), now(), JSON.stringify(score(quiz.questions, answers)), a)
      }
    }
  }

  addQuiz(
    property: Property,
    markdown: string,
    strategy: Strategy,
    mode: Quiz['mode'],
    questions: Quiz['questions'],
  ): Quiz {
    const hash = digest(markdown)
    const model = mode === 'ai' ? process.env.QUIZ_MODEL || defaultModel : 'Reviewed'
    const verification = mode === 'ai' ? verificationVersion : undefined
    const identity = [property, hash, strategy, mode, model, questions]
    if (verification) identity.push(verification)
    const id = digest(JSON.stringify(identity)).slice(0, 20)
    const quiz: Quiz = {
      id,
      property,
      markdown,
      hash,
      source: filenames[property],
      mode,
      model,
      verification,
      strategy,
      created: now(),
      count: questions.length,
      questions,
    }
    this.db.prepare('INSERT OR IGNORE INTO quizzes VALUES (?,?)').run(id, JSON.stringify(quiz))
    return this.quiz(id)
  }
  quiz(id: string): Quiz {
    const row = this.db.prepare('SELECT payload FROM quizzes WHERE id=?').get(id)
    if (!row) throw new Problem('Quiz not found.', 404)
    return JSON.parse(String(row.payload))
  }
  active(property: Property) {
    const row = this.db.prepare('SELECT quiz_id FROM active WHERE property=?').get(property)
    if (!row) return null
    const quiz = this.quiz(String(row.quiz_id))
    // Older attempts still read their original snapshot by ID.
    if (quiz.mode === 'ai' && quiz.verification !== verificationVersion) return null
    return quiz
  }
  versions() {
    return properties.map((property) => {
      const current = this.active(property)
      return {
        property,
        active: current ? version(current) : null,
        configured: !!process.env.GEMINI_API_KEY,
        source: '/rules/' + filenames[property],
        custom: !!(property === 'harbor' ? process.env.HARBOR_RULES_URL : process.env.PINE_RULES_URL),
      }
    })
  }
  private pending = new Map<Property, Promise<Quiz>>()
  async prepare(property: Property, strategy: Strategy, force = false) {
    const existing = this.pending.get(property)
    if (existing) {
      const q = await existing
      if (q.strategy !== strategy) throw new Problem('Another strategy just finished. Please retry.', 409)
      return q
    }
    const work = this.load(property, strategy, force)
    this.pending.set(property, work)
    try {
      return await work
    } finally {
      this.pending.delete(property)
    }
  }
  private async load(property: Property, strategy: Strategy, force: boolean) {
    const markdown = await readSource(sourceUrl(property))
    const existing = this.active(property)
    if (!force && existing?.hash === digest(markdown) && existing.strategy === strategy) return existing
    const { mode, questions } = await generate(
      property,
      markdown,
      strategy,
      process.env.GEMINI_API_KEY ? gemini : undefined,
    )
    const quiz = this.addQuiz(property, markdown, strategy, mode, questions)
    this.db.prepare('INSERT OR REPLACE INTO active VALUES (?,?)').run(property, quiz.id)
    return quiz
  }
  private insert(booking: string, quiz: Quiz) {
    const id = randomUUID()
    this.db
      .prepare('INSERT INTO attempts(id,reservation,quiz_id,created,answers) VALUES (?,?,?,?,?)')
      .run(id, booking, quiz.id, now(), JSON.stringify(quiz.questions.map(() => [])))
    return id
  }
  private attempts(booking?: string): Attempt[] {
    const sql = 'SELECT * FROM attempts' + (booking ? ' WHERE reservation=?' : '') + ' ORDER BY rowid'
    return this.db
      .prepare(sql)
      .all(...(booking ? [booking] : []))
      .map((row) => this.decode(row))
  }
  private decode(row: Record<string, unknown>): Attempt {
    return {
      id: String(row.id),
      reservation: String(row.reservation),
      quizId: String(row.quiz_id),
      created: String(row.created),
      submitted: row.submitted as string | null,
      revision: Number(row.revision),
      answers: JSON.parse(String(row.answers)),
      result: JSON.parse(String(row.result)),
    }
  }
  private read(id: string) {
    const row = this.db.prepare('SELECT * FROM attempts WHERE id=?').get(id)
    if (!row) throw new Problem('Attempt not found.', 404)
    return this.decode(row)
  }
  private view(a: Attempt): GuestView {
    const { questions } = this.quiz(a.quizId)
    return {
      ...a,
      guest: reservation(a.reservation),
      number: this.attempts(a.reservation).findIndex((item) => item.id === a.id) + 1,
      questions: questions.map(({ topic, prompt, options, correct }) => ({
        topic,
        prompt,
        options,
        multiple: correct.length > 1,
      })),
      ...(a.result ? { review: questions } : {}),
    }
  }
  get(id: string) {
    return this.view(this.read(id))
  }

  async start(booking: string, retake = false) {
    const r = reservation(booking)
    const previous = this.attempts(booking).at(-1)
    if (previous && (!previous.result || !retake)) return this.view(previous)
    const quiz = await this.prepare(r.property, this.active(r.property)?.strategy ?? 'coverage')
    return this.transaction(() => {
      const last = this.attempts(booking).at(-1)
      if (last && last.id !== previous?.id) return this.view(last)
      return this.get(this.insert(booking, quiz))
    })
  }
  save(id: string, index: number, selected: number[], revision: number) {
    return this.transaction(() => {
      const a = this.read(id)
      if (a.result) throw new Problem('This attempt is already complete.', 409)
      if (a.revision !== revision) throw new Problem('Progress changed elsewhere. Reload to resume.', 409)
      const q = this.quiz(a.quizId).questions[index]
      if (!q) throw new Problem('Question not found.')
      validateSelection(q, selected)
      a.answers[index] = selected
      this.db
        .prepare('UPDATE attempts SET answers=?, revision=revision+1 WHERE id=?')
        .run(JSON.stringify(a.answers), id)
      return this.get(id)
    })
  }
  submit(id: string, revision: number) {
    return this.transaction(() => {
      const a = this.read(id)
      if (a.result) return this.view(a)
      if (a.revision !== revision) throw new Problem('Progress changed elsewhere. Reload to review.', 409)
      const result = score(this.quiz(a.quizId).questions, a.answers)
      this.db
        .prepare('UPDATE attempts SET submitted=?,result=? WHERE id=?')
        .run(now(), JSON.stringify(result), id)
      return this.get(id)
    })
  }
  arrivals(): Arrival[] {
    const all = this.attempts()
    return reservations.map((r) => {
      const attempts = all.filter((a) => a.reservation === r.id)
      const done = attempts.filter((a) => a.result)
      const current = attempts.find((a) => !a.result)
      const last = done.at(-1)
      return {
        ...r,
        latest: last ? this.view(last) : null,
        open: current?.id ?? null,
        progress: current?.answers.filter((ids) => ids.length).length ?? 0,
        status: !last ? 'Pending' : last.result?.passed && !last.result.critical ? 'Ready' : 'Review',
        history: done.map((a) => ({ id: a.id, submitted: a.submitted!, score: a.result!.score })),
      }
    })
  }
  metrics() {
    const first = new Set<string>()
    const rows = new Map<string, Metric>()
    for (const a of this.attempts()) {
      if (!a.result || first.has(a.reservation)) continue
      first.add(a.reservation)
      const q = this.quiz(a.quizId)
      q.questions.forEach(({ prompt, topic, evidence }, index) => {
        const key = q.id + '-' + index
        const row = rows.get(key) ?? {
          quizId: q.id,
          index,
          property: q.property,
          prompt,
          topic,
          evidence,
          total: 0,
          missed: 0,
          rate: 0,
        }
        row.total++
        if (a.result!.misses.includes(index)) row.missed++
        row.rate = row.missed / row.total
        rows.set(key, row)
      })
    }
    return [...rows.values()].sort((a, b) => b.rate - a.rate || b.missed - a.missed)
  }
}

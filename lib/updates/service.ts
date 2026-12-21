import { readFileSync } from 'node:fs'
import { filenames } from '../fixtures'
import { digest, readSource, sourceUrl } from '../generate'
import { Problem, type Property, type Result, type Quiz } from '../model'
import { reservations, type Store } from '../store'
import { compare, geminiChanges, sameWording, type Comparison, type Interpreter } from './compare'
import { applies, message, testsChange, type Decision, type Stay } from './match'
import { addDays, audiences, parseGuide, type Rules, type RuleId } from './rules'

type Release = Comparison & { id: number; hash: string }
type Delivery = { reservation: string; body: string; status: 'sent' | 'failed' }
type Options = {
  read?: (url: string) => Promise<string>
  interpret?: Interpreter
  today?: string
  // Synchronous local simulation only. Never call a network transport in this transaction.
  simulate?: (delivery: Pick<Delivery, 'reservation' | 'body'>) => boolean
}
const dateHere = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())
const ids = Object.keys(audiences) as RuleId[]

// Publications, initial messages and subsequent changes are independent of quiz generation.
export class Updates {
  constructor(private store: Store) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS publications (
        id INTEGER PRIMARY KEY, property TEXT NOT NULL, hash TEXT NOT NULL,
        markdown TEXT NOT NULL, analysis TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS property_versions ON publications(property,id);
      CREATE TABLE IF NOT EXISTS stays (
        reservation TEXT PRIMARY KEY, property TEXT NOT NULL, details TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS communications (
        id INTEGER PRIMARY KEY, reservation TEXT NOT NULL REFERENCES stays(reservation),
        version INTEGER NOT NULL REFERENCES publications(id), kind TEXT NOT NULL,
        status TEXT NOT NULL, body TEXT NOT NULL, known TEXT NOT NULL, created TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS guest_history ON communications(reservation,status,id);
      CREATE UNIQUE INDEX IF NOT EXISTS initial_once ON communications(reservation) WHERE kind='initial';
      CREATE TABLE IF NOT EXISTS latest_checks(property TEXT PRIMARY KEY, report TEXT NOT NULL);
    `)
  }
  private latest(property: Property): Release | undefined {
    const row = this.store.db
      .prepare('SELECT id,hash,analysis FROM publications WHERE property=? ORDER BY id DESC LIMIT 1')
      .get(property)
    return row && { id: Number(row.id), hash: String(row.hash), ...JSON.parse(String(row.analysis)) }
  }
  private publish(property: Property, markdown: string, analysis: Comparison): Release {
    const hash = digest(markdown)
    const result = this.store.db
      .prepare('INSERT INTO publications(property,hash,markdown,analysis) VALUES(?,?,?,?)')
      .run(property, hash, markdown, JSON.stringify(analysis))
    return { ...analysis, id: Number(result.lastInsertRowid), hash }
  }
  private record(
    reservation: string,
    version: number,
    kind: 'initial' | 'update' | 'quiz',
    status: Delivery['status'] | 'acknowledged',
    body: string,
    known: Rules,
    at = new Date().toISOString(),
  ) {
    this.store.db
      .prepare(
        'INSERT INTO communications(reservation,version,kind,status,body,known,created) VALUES(?,?,?,?,?,?,?)',
      )
      .run(reservation, version, kind, status, body, JSON.stringify(known), at)
  }
  saveStay(stay: Stay) {
    const result = this.store.db
      .prepare(
        'INSERT INTO stays VALUES(?,?,?) ON CONFLICT(reservation) DO UPDATE SET details=excluded.details WHERE property=excluded.property',
      )
      .run(stay.id, stay.property, JSON.stringify(stay))
    if (!result.changes) throw new Problem('Reservation belongs to another property.', 409)
  }
  // Invoked by the synthetic booking feed when the initial message is delivered.
  initial(reservation: string, sentAt?: string) {
    const stay = this.store.db.prepare('SELECT property FROM stays WHERE reservation=?').get(reservation)
    if (!stay) throw new Problem('Stay not found.', 404)
    const current = this.latest(stay.property as Property)
    if (!current || current.reviews.length)
      throw new Problem('Resolve outstanding rule reviews first.', 409)
    this.record(reservation, current.id, 'initial', 'sent', 'Pre-arrival guide', current.rules, sentAt)
  }
  seed(property: Property, original: string, bookings: Stay[], sent: string[], sentAt?: string) {
    this.store.transaction(() => {
      if (this.latest(property)) return
      const { rules, other, ambiguous, scoped } = parseGuide(original)
      if (ambiguous.length || Object.keys(scoped ?? {}).length)
        throw new Problem('Check the initial rule catalog.', 409)
      this.publish(property, original, { rules, other, reviews: [], mode: 'local' })
      for (const stay of bookings) {
        if (stay.property !== property) throw new Problem('Incorrect property.')
        this.saveStay(stay)
        if (sent.includes(stay.id)) this.initial(stay.id, sentAt)
      }
    })
  }
  seedDemo(property: Property) {
    if (this.latest(property)) return
    const today = dateHere()
    const stays: Stay[] = reservations
      .filter((r) => r.property === property)
      .map((r) => ({
        id: r.id,
        property,
        checkIn: addDays(today, 2),
        checkOut: addDays(today, 6),
        status: 'confirmed',
        parkingRequired: r.id === 'R105' ? undefined : r.id === 'R109',
        vehicleCount: r.id === 'R102' ? 2 : 1,
        bringingPet: r.id === 'R103',
        dogWeightKg: r.id === 'R103' ? 15 : undefined,
        lateCheckoutRequested: false,
        childrenAges: [],
        arrivalTime: r.id === 'R109' ? '18:30' : '16:00',
      }))
    this.seed(
      property,
      readFileSync('public/rules/' + filenames[property], 'utf8'),
      stays,
      stays.filter((s) => s.id !== 'R107').map((s) => s.id),
      // Historical invitations predate quizzes submitted before the first manual poll.
      new Date(Date.now() - 86400000).toISOString(),
    )
  }
  history(property: Property) {
    const report = this.store.db.prepare('SELECT report FROM latest_checks WHERE property=?').get(property)
    const messages = this.store.db
      .prepare(
        `SELECT reservation,version,kind,status,body,created FROM communications
      JOIN stays USING(reservation) WHERE property=? ORDER BY id`,
      )
      .all(property)
    return { lastCheck: report ? JSON.parse(String(report.report)) : null, messages }
  }

  async check(property: Property, options: Options = {}) {
    const previous = this.latest(property)
    if (!previous) throw new Problem('Missing initial guide.', 409)
    const markdown = await (options.read ?? readSource)(sourceUrl(property))
    const changed = previous.hash !== digest(markdown)
    const analysis = changed
      ? await compare({ ...previous, ambiguous: [] }, markdown, options.interpret)
      : previous
    return this.store.transaction(() => {
      // Do not let a slow request roll the property back or deliver an out-of-date message.
      if (this.latest(property)?.id !== previous.id)
        throw new Problem('Rules changed during check. Retry.', 409)
      const version =
        changed && analysis.mode !== 'review' ? this.publish(property, markdown, analysis) : previous
      const decisions: Decision[] = [],
        deliveries: Delivery[] = []
      const guests = this.store.db.prepare('SELECT details FROM stays WHERE property=?').all(property)
      if (analysis.mode !== 'review') {
        for (const row of guests) {
          const stay: Stay = JSON.parse(String(row.details))
          const delivery = this.evaluate(stay, version, options, decisions)
          if (delivery) deliveries.push(delivery)
        }
      }
      const report = {
        property,
        version: version.id,
        changed,
        mode: analysis.mode,
        reviews: analysis.reviews,
        decisions,
        deliveries,
      }
      this.store.db
        .prepare('INSERT OR REPLACE INTO latest_checks VALUES(?,?)')
        .run(property, JSON.stringify(report))
      return report
    })
  }
  private evaluate(
    stay: Stay,
    version: Release,
    options: Options,
    decisions: Decision[],
  ): Delivery | undefined {
    const reservation = stay.id
    const today = options.today ?? dateHere()
    const last = this.store.db
      .prepare(
        "SELECT known,created FROM communications WHERE reservation=? AND status IN ('sent','acknowledged') ORDER BY id DESC LIMIT 1",
      )
      .get(reservation)
    if (!last || stay.status !== 'confirmed' || stay.checkOut <= today) {
      decisions.push({
        reservation,
        rule: 'stay',
        action: 'skip',
        reason: !last ? 'NO_INITIAL' : stay.status !== 'confirmed' ? 'CANCELLED' : 'DEPARTED',
      })
      return
    }
    const known: Rules = JSON.parse(String(last.known))
    const changed = ids.filter(
      (id) =>
        !sameWording(known[id]?.text, version.rules[id]?.text) &&
        !version.reviews.some((r) => r.rule === id),
    )
    if (!changed.length) {
      decisions.push({
        reservation,
        rule: 'stay',
        action: 'skip',
        reason: version.reviews.length ? 'PENDING_PROPERTY_REVIEW' : 'ALREADY_INFORMED',
      })
      return
    }
    const attempts = this.store.db
      .prepare(
        `SELECT q.payload,a.result FROM attempts a JOIN quizzes q ON a.quiz_id=q.id
      WHERE a.reservation=? AND a.submitted IS NOT NULL AND a.submitted>=? ORDER BY a.rowid DESC`,
      )
      .all(reservation, String(last.created))
    const answers = attempts.flatMap((row) => {
      const quiz: Quiz = JSON.parse(String(row.payload))
      const result: Result = JSON.parse(String(row.result))
      if (quiz.property !== stay.property) return []
      const snapshot = parseGuide(quiz.markdown)
      return quiz.questions.filter((_, i) => result.points[i] === 4).map((q) => ({ q, snapshot }))
    })
    const lines: string[] = [],
      notified: RuleId[] = [],
      acknowledged: RuleId[] = []
    for (const id of changed) {
      const reason = applies(id, known, version.rules, stay, today)
      if (reason !== 'AFFECTED') {
        decisions.push({
          reservation,
          rule: id,
          action: reason === 'MISSING_DETAIL' ? 'review' : 'skip',
          reason,
        })
      } else if (
        answers.some(
          ({ q, snapshot }) =>
            !snapshot.ambiguous.includes(id) &&
            !snapshot.scoped?.[id] &&
            sameWording(snapshot.rules[id]?.text, version.rules[id]?.text) &&
            testsChange(q, known[id], version.rules[id]),
        )
      ) {
        acknowledged.push(id)
        decisions.push({ reservation, rule: id, action: 'acknowledged', reason: 'CORRECT_CURRENT_ANSWER' })
      } else {
        notified.push(id)
        lines.push(message(id, known[id], version.rules[id]))
        decisions.push({ reservation, rule: id, action: 'notify', reason })
      }
    }
    if (acknowledged.length) {
      for (const id of acknowledged) known[id] = version.rules[id]
      this.record(reservation, version.id, 'quiz', 'acknowledged', acknowledged.join(', '), known)
    }
    if (!lines.length) return
    const body = 'House rules for your stay have changed.\n' + lines.join('\n')
    const ok = options.simulate?.({ reservation, body }) ?? true
    if (ok) for (const id of notified) known[id] = version.rules[id]
    const status = ok ? 'sent' : 'failed'
    this.record(reservation, version.id, 'update', status, body, known)
    return { reservation, body, status }
  }
}

export function checkUpdates(store: Store, property: Property) {
  const service = new Updates(store)
  service.seedDemo(property)
  return service.check(property, { interpret: process.env.GEMINI_API_KEY ? geminiChanges : undefined })
}

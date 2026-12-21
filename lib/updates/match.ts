import type { Property, Question } from '../model'
import { normalize } from '../rules'
import { sameWording } from './compare'
import { audiences, type RuleId, type Rule, type Rules } from './rules'

export type Stay = {
  id: string
  property: Property
  checkIn: string
  checkOut: string
  status: 'confirmed' | 'cancelled'
  parkingRequired?: boolean
  vehicleCount?: number
  bringingPet?: boolean
  dogWeightKg?: number
  childrenAges?: number[]
  lateCheckoutRequested?: boolean
  arrivalTime?: string
}
export type Action = 'notify' | 'skip' | 'review' | 'acknowledged'
export type Decision = { reservation: string; rule: RuleId | 'stay'; action: Action; reason: string }
const eligible = (rule: Rule | undefined, kg: number) =>
  rule?.limit === undefined || (rule.inclusive ? kg <= rule.limit : kg < rule.limit)
function overlaps(id: RuleId, rule: Rule, stay: Stay, today: string) {
  const { from = '0001-01-01', until = '9999-12-31' } = rule
  if (id === 'checkIn' || id === 'lateArrival' || id === 'deposit')
    return stay.checkIn >= today && stay.checkIn >= from && stay.checkIn < until
  if (id === 'checkOut' || id === 'lateCheckout') return stay.checkOut >= from && stay.checkOut < until
  return stay.checkOut > from && stay.checkIn < until && today < until
}

export function applies(id: RuleId, previous: Rules, next: Rules, stay: Stay, today: string) {
  const old = previous[id],
    current = next[id],
    rule = current ?? old!
  const rescheduled = old?.from || old?.until
  if (!overlaps(id, rule, stay, today) && !(rescheduled && overlaps(id, old, stay, today)))
    return 'OUTSIDE_DATES'
  let applies: boolean | undefined
  switch (audiences[id]) {
    case 'all':
      applies = true
      break
    case 'parkingRequired':
      applies = stay.parkingRequired
      break
    case 'lateCheckoutRequested':
      applies = stay.lateCheckoutRequested
      break
    case 'vehicleCount':
      applies = stay.vehicleCount === undefined ? undefined : stay.vehicleCount >= 2
      break
    case 'bringingPet':
      applies = stay.bringingPet
      if (applies && next.petWeight) {
        if (stay.dogWeightKg === undefined) return 'MISSING_DETAIL'
        applies = eligible(next.petWeight, stay.dogWeightKg)
      }
      break
    case 'dogWeightKg':
      if (stay.bringingPet === false) return 'NOT_APPLICABLE'
      if (stay.dogWeightKg === undefined) return 'MISSING_DETAIL'
      applies = eligible(old, stay.dogWeightKg) !== eligible(current, stay.dogWeightKg)
      break
    case 'childrenAges':
      applies = stay.childrenAges?.some((age) => age < Math.max(old?.limit ?? 0, current?.limit ?? 0))
      break
    case 'nights': {
      const nights = (Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / 86400000
      applies = nights > Math.min(old?.limit ?? Infinity, current?.limit ?? Infinity)
      break
    }
    case 'arrivalTime':
      applies = stay.arrivalTime === undefined ? undefined : stay.arrivalTime < '06:00'
      break
  }
  return applies === undefined ? 'MISSING_DETAIL' : applies ? 'AFFECTED' : 'NOT_APPLICABLE'
}

// Never infer awareness from a topic, a passing total or a quote alone.
// Require a scored, correct option that actually states the changed fact.
export function testsChange(q: Question, old: Rule | undefined, current: Rule | undefined) {
  if (!current) return false
  const text = normalize(current.text)
  const quote = normalize(q.evidence)
  if (!quote.includes(text) && !text.includes(quote)) return false
  const answers = q.correct.map((i) => normalize(q.options[i]))
  if (answers.some((a) => sameWording(a, text))) return true
  if (!old) return false
  // An option may test just the changed amount or time. All other wording must match.
  const tokens = /\$\d+(?:\.\d+)?|\b\d{1,2}(?::\d\d)? [AP]M\b/gi
  const before = old.text.match(tokens) ?? [],
    after = text.match(tokens) ?? []
  if (before.length !== after.length || old.text.replace(tokens, '#') !== text.replace(tokens, '#'))
    return false
  const changed = after.filter((token, i) => token !== before[i])
  return (
    changed.length > 0 &&
    changed.every(
      (token) =>
        quote.includes(token) &&
        answers.some((answer) => answer.match(tokens)?.some((t) => sameWording(t, token))),
    )
  )
}

export function message(id: RuleId, old?: Rule, current?: Rule) {
  const describe = (rule: Rule) => {
    if (id === 'petWeight') return 'Dog eligibility: ' + rule.text + '.'
    if (id === 'pets' && rule.text.startsWith('are welcome')) return 'Eligible dogs ' + rule.text
    return rule.text
  }
  if (!current) return 'Removed rule: ' + describe(old!)
  const previous =
    old?.amount && current.amount && old.amount !== current.amount
      ? ' Previous fee: ' + old.amount + '.'
      : ''
  return (old ? 'Updated: ' : 'New: ') + describe(current) + previous
}

import { z } from 'zod'
import { normalize } from '../rules'

// Only these predicates may run automatically. New vocabulary stays visible to operations.
export const audiences = {
  parking: 'parkingRequired',
  secondCar: 'vehicleCount',
  pets: 'bringingPet',
  petWeight: 'dogWeightKg',
  checkIn: 'all',
  checkOut: 'all',
  lateCheckout: 'lateCheckoutRequested',
  quiet: 'all',
  emergency: 'all',
  fire: 'all',
  elevator: 'all',
  poolClosure: 'all',
  gymClosure: 'all',
  pool: 'all',
  cleaning: 'all',
  gym: 'all',
  deposit: 'all',
  children: 'childrenAges',
  longStay: 'nights',
  lateArrival: 'arrivalTime',
} as const
export type RuleId = keyof typeof audiences
export type Rule = {
  text: string
  from?: string
  until?: string
  limit?: number
  inclusive?: boolean
  // A changed amount can be tested without testing every clause of its source sentence.
  amount?: string
}
export type Rules = Partial<Record<RuleId, Rule>>
export type Guide = {
  rules: Rules
  other: string[]
  ambiguous: RuleId[]
  scoped?: Partial<Record<RuleId, string>>
}
export const day = z.iso.date()
export function addDays(date: string, n: number) {
  return new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10)
}

// Dates are local calendar dates. Only unambiguous, explicit ISO periods are automated.
function dates(text: string) {
  const start = text.match(/\b(?:from|starting|effective|on|begins?) (?:on )?(\d{4}-\d\d-\d\d)\b/i)?.[1]
  const end = text.match(/\b(until|through|to) (\d{4}-\d\d-\d\d)\b/i)
  const values = [start, end?.[2]].filter(Boolean)
  if (
    /\b(?:next|this) (?:week|month|year)|\b(?:tomorrow|today|yesterday|soon|TBD|temporarily|further notice)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d|\d+\/\d+|\b(?:effective|starting) (?!((?:on )?\d{4}-\d\d-\d\d))/i.test(
      text,
    ) ||
    values.length !== (text.match(/\d{4}-\d\d-\d\d/g) || []).length ||
    values.some((v) => !day.safeParse(v).success)
  )
    return null
  const until = end && (end[1].toLowerCase() === 'through' ? addDays(end[2], 1) : end[2])
  if (start && until && start >= until) return null
  return { from: start, until: until || undefined }
}

const patterns: [RuleId, RegExp][] = [
  ['secondCar', /\bsecond (car|vehicle)\b/i],
  [
    'parking',
    /(?<!street )\bparking (?:costs?|fees?|must|is|should|rates?|requires?)\b|\bspot (?:must|should) be booked|\breservations are required for parking/i,
  ],
  ['lateCheckout', /^late check[ -]?out\b/i],
  ['checkIn', /^check[ -]?in (?:opens|is|starts|begins)/i],
  ['checkOut', /^check[ -]?out (?:is|at|by|before|must)/i],
  ['quiet', /\bquiet hours (?:are|begin|start|run|end|from)/i],
  ['emergency', /^(?:for a building emergency|emergency number)/i],
  ['fire', /^fire exits/i],
  ['elevator', /^do not use the elevator during a fire alarm/i],
  ['cleaning', /pool is closed on Mondays for cleaning/i],
  [
    'poolClosure',
    /\bpool (?:is |will be |remains )?(?:closed|unavailable|closes) (?:on |from |starting |until |through |temporarily|for |next )/i,
  ],
  ['gymClosure', /\bgym (?:is |will be |remains )?(?:closed|unavailable|closes) /i],
  ['children', /children under \d+ (?:must|need|require)/i],
  ['pool', /\bpool (?:is |will be |remains )?(?:open|opens|closes|closed|unavailable)/i],
  [
    'gym',
    /\bgym (?:on the ground floor )?(?:is |will be |remains )?(?:open|opens|closes|closed|unavailable)/i,
  ],
  ['deposit', /\b(?:security deposit|hold a deposit)\b/i],
  ['longStay', /\b(?:longer than|more than|over) \d+ nights?\b/i],
  ['lateArrival', /arriv(?:ing|als?) after midnight/i],
  ['pets', /^(?:pets|dogs|pet fee)\b/i],
]
export const suspicious = (s: string) =>
  /\b(?:ignore|disregard|override|forget)\b.*\b(?:instructions?|prompt|rules?|previous|prior|above)\b|system prompt|<\/?script|\b(?:assistant|system):/i.test(
    s,
  )

// A sentence can inherit a condition from a heading. Only use familiar headings
// as context for automatic decisions. An unfamiliar section can narrow the audience.
const familiarSections = new Set([
  'harbor lofts \u2014 house rules',
  'pine court residences \u2014 guest guide and rules',
  'check-in and check-out',
  'guests and visitors',
  'noise',
  'parking',
  'smoking and pets',
  'deposits and damages',
  'trash and recycling',
  'amenities',
  'emergencies',
  'arrival',
  'who can stay',
  'quiet',
  'pool',
  'cars',
  'pets',
  'smoking',
  'money',
  'kitchen and laundry',
  'waste',
  'help',
  'house rules',
  'rules',
  'security deposit',
  'gym',
  'quiet hours',
  'check-in',
  'check-out',
])
function unknownScope(text: string) {
  // Drop known non-audience uses before checking for new qualifiers.
  const body = text.replace(
    /for (?:a \$[\d.]+ per stay fee|cleaning|maintenance|parking|all guests|more than four hours|a building emergency)\b/gi,
    '',
  )
  return /\b(?:for|except for|units? \d+|booked before|reservations made|members only|electric vehicles?|EVs?|bicycles?|guests with|guests who|only if|applies to|restricted to)\b/i.test(
    body,
  )
}

export function parseGuide(markdown: string): Guide {
  const rules: Rules = {},
    other: string[] = [],
    ambiguous = new Set<RuleId>()
  const seen = new Set<string>()
  const scoped: Partial<Record<RuleId, string>> = {}
  const headings: string[] = []
  let section = ''
  function add(id: RuleId, text: string, extra: Partial<Rule> = {}) {
    const period = dates(text)
    if (!period || rules[id] || text.length > 600) ambiguous.add(id)
    if (section || unknownScope(text)) scoped[id] = section || text
    const money = text.match(/\$\d+(?:\.\d+)?/g) || []
    rules[id] = { text, ...period, ...extra, amount: money.length === 1 ? money[0] : undefined }
  }
  const body = markdown.replace(/^(#{1,6}[ \t]+.*)$/gm, '\n\n$1\n\n').replace(/^\s*[-*]\s+/gm, '\n\n')
  for (const block of body.split(/\n\s*\n/)) {
    const heading = block.trim().match(/^(#{1,6})[ \t]+(.+)$/)
    if (heading) {
      headings.length = heading[1].length
      headings[headings.length - 1] = normalize(heading[2])
      section = headings.find((h) => h && !familiarSections.has(h.toLowerCase())) ?? ''
      continue
    }
    for (const text of normalize(block).split(/(?<=[.!?])\s+/)) {
      if (!text || seen.has(text)) continue
      seen.add(text)
      const dog = text.match(/^Dogs (?:weighing )?(up to|under|less than) (\d+(?:\.\d+)?) kg\b/i)
      if (dog) {
        add('petWeight', dog[0], { limit: Number(dog[2]), inclusive: dog[1].toLowerCase() === 'up to' })
        const conditions = text.slice(dog[0].length).trim()
        if (!/^are welcome/i.test(conditions) || !dates(text) || dates(text)?.from || dates(text)?.until) {
          ambiguous.add('petWeight')
          ambiguous.add('pets')
        }
        add('pets', conditions)
        continue
      }
      const subject = text.replace(/^(?:from|effective|starting)(?: on)? \d{4}-\d\d-\d\d,? /i, '')
      const id = patterns.find(([, pattern]) => pattern.test(subject))?.[0]
      if (!id) {
        other.push(text)
        continue
      }
      const limit = text.match(/(?:under|longer than|more than|over) (\d+)/i)
      add(id, text, limit ? { limit: Number(limit[1]) } : {})
    }
  }
  return { rules, other: other.sort(), ambiguous: [...ambiguous], scoped }
}

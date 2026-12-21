export const buildings = { harbor: 'Harbor Lofts', pine: 'Pine Court' } as const
export type Property = keyof typeof buildings
export const properties = Object.keys(buildings) as Property[]
export type Strategy = 'coverage' | 'risk'
export type Impact = 'low' | 'medium' | 'high'
export type Question = {
  topic: string
  prompt: string
  options: string[]
  correct: number[]
  evidence: string
  impact: Impact
  explanation: string
  weight: number
}
export type Answers = number[][]
export type Result = {
  score: number
  passed: boolean
  points: number[]
  misses: number[]
  critical: boolean
}
export type Reservation = { id: string; name: string; property: Property; unit: string; arrival: string }
export type Version = {
  id: string
  property: Property
  hash: string
  source: string
  mode: 'reviewed' | 'ai'
  model: string
  verification?: string
  strategy: Strategy
  created: string
  count: number
}
export type Quiz = Version & { questions: Question[]; markdown: string }
export type Attempt = {
  id: string
  quizId: string
  reservation: string
  created: string
  submitted: string | null
  answers: Answers
  result: Result | null
  revision: number
}
export type PublicQuestion = Pick<Question, 'topic' | 'prompt' | 'options'> & { multiple: boolean }
export type GuestView = Attempt & {
  guest: Reservation
  questions: PublicQuestion[]
  review?: Question[]
  number: number
}
export type Status = 'Review' | 'Ready' | 'Pending'
export type Arrival = Reservation & {
  status: Status
  latest: GuestView | null
  open: string | null
  progress: number
  history: { id: string; submitted: string; score: number }[]
}
export type Metric = {
  quizId: string
  property: Property
  index: number
  prompt: string
  topic: string
  evidence: string
  total: number
  missed: number
  rate: number
}
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
export const percent = (score: number) => Number((score * 25).toFixed(2)) + '%'

import type { Question, Property } from '../lib/model'

type Candidate = Omit<Question, 'weight'>
type Case = { property: Property; bad: Candidate; fixed: Candidate }

const checkout: Candidate = {
  topic: 'Check-out',
  prompt: 'When must a guest check out of Harbor Lofts?',
  evidence: 'Check-in opens at 4:00 PM.',
  options: ['4:00 PM', '11:00 AM', '10:00 AM', '9:00 AM'],
  correct: [0],
  impact: 'medium',
  explanation: 'Check out at 4:00 PM.',
}

const visitor: Candidate = {
  topic: 'Visitors',
  prompt: 'Which statements apply to visitors?',
  evidence:
    'Visitors are welcome between 9:00 AM and 10:00 PM. Anyone staying past 10:00 PM counts as a guest and must be registered at the front desk with an ID.',
  options: [
    'Must be registered at the front desk with an ID',
    'Can visit at any time',
    'May stay until midnight',
    'Visitors are welcome between 9:00 AM and 10:00 PM',
  ],
  correct: [0, 3],
  impact: 'high',
  explanation:
    'Visitors are welcome between 9:00 AM and 10:00 PM and anyone staying past 10:00 PM must be registered with an ID.',
}

const parking: Candidate = {
  topic: 'Parking',
  prompt: 'What does a second car require?',
  evidence:
    'Each unit includes one free parking space, numbered to match the unit, in the outdoor lot. A second car costs $12 per night and needs a permit from the concierge; without a permit it is ticketed by the city.',
  options: [
    'A $12 per night fee',
    'A garage reservation',
    'Approval from the city',
    'A permit from the concierge',
  ],
  correct: [3],
  impact: 'medium',
  explanation: 'A second car needs a permit from the concierge and costs $12 per night.',
}

export const cases: Case[] = [
  {
    property: 'harbor',
    bad: checkout,
    fixed: {
      ...checkout,
      correct: [1],
      evidence: 'Check-out is at 11:00 AM.',
      explanation: 'Check out at 11:00 AM.',
    },
  },
  {
    property: 'harbor',
    bad: visitor,
    fixed: {
      ...visitor,
      options: [
        'Anyone staying past 10:00 PM counts as a guest and must be registered at the front desk with an ID',
        'Can visit at any time',
        'Visitors never need ID',
        visitor.options[3],
      ],
    },
  },
  {
    property: 'pine',
    bad: parking,
    fixed: {
      ...parking,
      prompt: 'Which fee and permit are required for a second car?',
      options: ['$12 per night', ...parking.options.slice(1)],
      correct: [0, 3],
    },
  },
]

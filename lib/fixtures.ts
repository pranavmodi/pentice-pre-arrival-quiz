import type { Property, Question } from './model'

export const fingerprints: Record<Property, string> = {
  harbor: '49c87a6a823a24889302860f74faf810a9816dab1a64a63aabe6588e46cb9a71',
  pine: '2f5800b315c20cc18442f9b35ad776578b348ef5ad716ddccc1096d84655fd93',
}
export const filenames = { harbor: 'house-rules-harbor-lofts.md', pine: 'house-rules-pine-court.md' }

// Reviewed against the two supplied documents. Never serve these for a different hash.
export const fixtures: Record<Property, Omit<Question, 'weight'>[]> = {
  harbor: [
    {
      topic: 'Gym hours',
      impact: 'low',
      prompt: 'When can you use the gym with your door code?',
      options: ['5 AM to 9 PM', '6 AM to 11 PM', '8 AM to 10 PM', 'Any time of day'],
      correct: [1],
      evidence: 'The gym on the ground floor is open 6:00 AM to 11:00 PM with your door code.',
      explanation: 'Your door code opens the ground-floor gym from 6 AM to 11 PM.',
    },
    {
      topic: 'Recycling',
      impact: 'low',
      prompt: 'Where should you take glass and cardboard?',
      options: ['The chute on your floor', 'The hallway', 'The blue bins on B1', 'The lobby locker'],
      correct: [2],
      evidence: 'Glass and cardboard go to the blue bins on level B1, never in the chute.',
      explanation: 'Take glass and cardboard to the blue bins on B1. Keep them out of the trash chute.',
    },
    {
      topic: 'Late checkout',
      impact: 'medium',
      prompt: 'What should you know about checking out late?',
      options: [
        'It costs $40 per hour',
        'You can request it on departure day',
        'Request it before 8 PM the night before',
        'The first hour is free',
      ],
      correct: [0, 2],
      evidence: 'Late check-out costs $40 per hour and must be requested before 8:00 PM the night before.',
      explanation: 'Request late checkout before 8 PM the night before. The charge is $40 per hour.',
    },
    {
      topic: 'Visitors',
      impact: 'medium',
      prompt: 'A visitor wants to stay past 10 PM. What must they do?',
      options: [
        'Leave a note in the lobby',
        'Register at the front desk with ID',
        'Pay a parking fee',
        'Nothing until midnight',
      ],
      correct: [1],
      evidence:
        'Anyone staying past 10:00 PM counts as a guest and must be registered at the front desk with an ID.',
      explanation: 'Visitors staying past 10 PM count as guests and must register at the desk with ID.',
    },
    {
      topic: 'Quiet hours',
      impact: 'high',
      prompt: 'When are quiet hours at Harbor Lofts?',
      options: ['9 PM to 7 AM', '11 PM to 8 AM', 'Midnight to 6 AM', '10 PM to 8 AM'],
      correct: [3],
      evidence: 'Quiet hours are 10:00 PM to 8:00 AM every day.',
      explanation: 'Quiet hours run from 10 PM to 8 AM every day.',
    },
    {
      topic: 'Parking',
      impact: 'high',
      prompt: 'Which rules apply if you plan to park in the garage?',
      options: [
        'Parking costs $18 per night',
        'Reserve your spot in advance',
        'Parking is included in your stay',
        'Spaces are first come, first served',
      ],
      correct: [0, 1],
      evidence:
        'A spot must be booked in advance and costs $18 per night; it is not included in the reservation.',
      explanation:
        'Book a garage space before arrival. It costs $18 per night in addition to the reservation.',
    },
    {
      topic: 'Building access',
      impact: 'high',
      prompt: 'When will your door code arrive by text?',
      options: [
        'As soon as you book',
        'The night before arrival',
        'Two hours before check-in',
        'At checkout',
      ],
      correct: [2],
      evidence: 'Your door code arrives by SMS two hours before check-in.',
      explanation: 'Look for your code by text two hours before check-in.',
    },
  ],
  pine: [
    {
      topic: 'Laundry',
      impact: 'low',
      prompt: 'How do you pay for the shared laundry machines?',
      options: ['Coins', 'The building app', 'A parking pass', 'Cash at the desk'],
      correct: [1],
      evidence: 'The shared laundry room on the ground floor takes the building app, not coins',
      explanation: 'Use the building app. The concierge sets it up at check-in.',
    },
    {
      topic: 'Pool hours',
      impact: 'low',
      prompt: 'Which day is the pool closed for cleaning?',
      options: ['Sunday', 'Saturday', 'Monday', 'Friday'],
      correct: [2],
      evidence: 'The pool is closed on Mondays for cleaning.',
      explanation: 'The pool closes every Monday for cleaning.',
    },
    {
      topic: 'Visitors',
      impact: 'medium',
      prompt: 'What should you tell a friend planning a visit?',
      options: [
        'Sign in at the concierge desk',
        'Visitors can stay all night',
        'Visits end by 9 PM',
        'Sign-in is optional',
      ],
      correct: [0, 2],
      evidence: 'Visitors may come until 9:00 PM and must sign in at the concierge desk.',
      explanation: 'Visitors must sign in with the concierge and leave by 9 PM.',
    },
    {
      topic: 'Key return',
      impact: 'medium',
      prompt: 'Where should you leave both keys at checkout?',
      options: ['At the pool', 'On the kitchen counter', 'In the mailbox', 'In the front door'],
      correct: [1],
      evidence: 'Leave both keys on the kitchen counter and pull the door closed.',
      explanation: 'Leave both keys on the kitchen counter and pull the door closed.',
    },
    {
      topic: 'Quiet hours',
      impact: 'high',
      prompt: 'When are quiet hours at Pine Court?',
      options: ['10 PM to 8 AM', '11 PM to 7 AM', 'Midnight to 6 AM', '9 PM to 7 AM'],
      correct: [3],
      evidence: 'Quiet hours are 9:00 PM to 7:00 AM.',
      explanation: 'Keep noise down from 9 PM to 7 AM.',
    },
    {
      topic: 'Parking',
      impact: 'high',
      prompt: 'You are bringing two cars. Which parking rules apply?',
      options: [
        'One outdoor space is included',
        'The second car needs a permit and costs $12 per night',
        'Both spaces are free',
        'No permit is needed for a second car',
      ],
      correct: [0, 1],
      evidence:
        'Each unit includes one free parking space, numbered to match the unit, in the outdoor lot. A second car costs $12 per night and needs a permit from the concierge',
      explanation:
        'One space is free. Get a permit from the concierge for the second car at $12 per night.',
    },
    {
      topic: 'Check-in',
      impact: 'high',
      prompt: 'Whose ID does the concierge check at arrival?',
      options: [
        'Only the person who booked',
        'Only the driver',
        'Every adult on the reservation',
        'Nobody, check-in is self-service',
      ],
      correct: [2],
      evidence:
        'the concierge meets you, checks an ID for every adult on the reservation, and hands over two physical keys.',
      explanation: 'Meet the concierge and have ID ready for every adult on the reservation.',
    },
  ],
}

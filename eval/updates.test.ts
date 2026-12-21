import { expect, it } from 'vitest'
import { compare, geminiChanges } from '../lib/updates/compare'
import { fingerprints } from '../lib/fixtures'
import { digest } from '../lib/generate'
import { harbor, price, pine, pets, typo, ev } from '../tests/update-cases'
import { parseGuide } from '../lib/updates/rules'

for (const [name, original, updated, expected] of [
  ['parking price', harbor, price, ['parking']],
  ['eligibility and fee', pine, pets, ['petWeight', 'pets']],
  ['spelling', harbor, typo, []],
  ['new attribute', harbor, ev, []],
  [
    'check-in and quiet hours',
    harbor,
    harbor.replace('4:00 PM', '5:00 PM').replace('10:00 PM to 8:00 AM', '9:00 PM to 8:00 AM'),
    ['checkIn', 'quiet'],
  ],
] as const) {
  it(
    'interprets ' + name + ' with Gemini',
    async () => {
      expect(!!process.env.GEMINI_API_KEY).toBe(true)
      expect(digest(original)).toBe(original === pine ? fingerprints.pine : fingerprints.harbor)
      const result = await compare(original, updated, geminiChanges)
      console.info(
        name,
        result.mode,
        result.reviews.map((r) => [r.rule, r.reason]),
      )
      expect(result.mode, JSON.stringify(result.reviews)).toBe('gemini')
      const prior = parseGuide(original).rules
      const ids = Object.keys(result.rules) as (keyof typeof prior)[]
      expect(ids.filter((id) => prior[id]?.text !== result.rules[id]?.text).sort()).toEqual(
        [...expected].sort(),
      )
      if (updated === ev)
        expect(result.reviews).toEqual([expect.objectContaining({ reason: 'UNSUPPORTED_ATTRIBUTE' })])
      else expect(result.reviews).toEqual([])
    },
    25000,
  )
}

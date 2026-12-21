import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { filenames, fingerprints } from '../lib/fixtures'
import { digest, validateBatch } from '../lib/generate'
import { properties } from '../lib/model'
import { geminiVerifier, verifyQuestions } from '../lib/verify'
import { cases } from '../tests/semantic-cases'

for (const property of properties) {
  it(
    'rejects misleading keys and retains corrected controls for ' + property,
    async () => {
      expect(!!process.env.GEMINI_API_KEY).toBe(true)
      const text = readFileSync('public/rules/' + filenames[property], 'utf8')
      expect(digest(text)).toBe(fingerprints[property])
      const examples = cases.filter((item) => item.property === property)
      // Use separate requests so a corrected version cannot tip off the model.
      for (const variant of ['bad', 'fixed'] as const) {
        const batch = validateBatch({ questions: examples.map((item) => item[variant]) }, text, true)
        expect(batch.rejected).toEqual([])
        const result = await verifyQuestions(text, batch.questions, geminiVerifier, 10000)
        console.log(property, variant, {
          accepted: result.accepted.map((q) => q.topic),
          rejected: result.rejected,
        })
        expect(result.accepted).toEqual(variant === 'bad' ? [] : batch.questions)
      }
    },
    25000,
  )
}

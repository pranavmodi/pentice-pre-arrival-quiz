// Explicitly opt in. Send only the two synthetic, bundled rule documents.
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { generate, gemini, digest } from '../lib/generate'
import { properties } from '../lib/model'
import { filenames, fingerprints } from '../lib/fixtures'
for (const property of properties) {
  it(
    'generates a grounded ' + property + ' quiz with the real provider',
    async () => {
      expect(!!process.env.GEMINI_API_KEY).toBe(true)
      const text = readFileSync('public/rules/' + filenames[property], 'utf8')
      expect(digest(text)).toBe(fingerprints[property])
      const { questions, mode } = await generate(property, text, 'coverage', gemini)
      expect(mode).toBe('ai')
      expect(questions.length).toBeGreaterThanOrEqual(5)
      expect(questions.length).toBeLessThanOrEqual(8)
      console.log(JSON.stringify(questions, null, 1))
      expect(questions.some((q) => q.correct.length > 1)).toBe(true)
      expect(JSON.stringify(questions)).not.toMatch(
        property === 'pine' ? /Harbor Lofts|\$18\b/i : /Pine Court|\$12\b/i,
      )
    },
    45000,
  )
}

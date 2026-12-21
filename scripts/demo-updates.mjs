// End-to-end demo against a fresh production build. Only loopback and synthetic fixtures.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'
import next from 'next'

async function start(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}
const original = readFileSync('public/rules/house-rules-harbor-lofts.md', 'utf8')
let text = original
const rules = createServer((req, res) => res.end(text))
const url = await start(rules)
Object.assign(process.env, {
  NODE_ENV: 'production',
  DATABASE_PATH: ':memory:',
  HARBOR_RULES_URL: url,
  GEMINI_API_KEY: '',
})
const app = next({ dev: false, hostname: '127.0.0.1' })
const server = createServer(app.getRequestHandler())
try {
  await app.prepare()
  const base = (await start(server)) + '/api/properties/harbor'
  async function check(name) {
    const response = await fetch(base + '/check-updates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    const report = await response.json()
    assert.ok(response.ok, JSON.stringify(report))
    console.log(name)
    console.table(report.decisions)
    if (report.reviews.length) console.table(report.reviews)
    for (const d of report.deliveries) console.log(d.reservation, d.body)
    return report
  }
  assert.equal((await check('Original guide')).deliveries.length, 0)
  text = original.replace('$18', '$25')
  const first = await check('Parking now costs $25 per night')
  assert.deepEqual(
    first.deliveries.map((d) => d.reservation),
    ['R109'],
  )
  assert.ok(first.decisions.some((d) => d.reservation === 'R105' && d.action === 'review'))
  assert.equal((await check('Check again without changing the guide')).deliveries.length, 0)
  text += '\n\n## EV charging\n\nElectric vehicles must use designated charging bays.'
  const pending = await check('New requirement without vehicle type data')
  assert.equal(pending.deliveries.length, 0)
  assert.equal(pending.reviews.length, 1)
  assert.equal(pending.reviews[0].reason, 'UNSUPPORTED_ATTRIBUTE')
  const history = await (await fetch(base + '/updates')).json()
  assert.equal(history.messages.filter((m) => m.kind === 'update').length, 1)
  console.log('One simulated update, no duplicates. No real messages sent.')
} finally {
  server.close()
  rules.close()
  await app.close()
}

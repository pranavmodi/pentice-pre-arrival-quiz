import { z } from 'zod'
import { checkUpdates, Updates } from '../../../lib/updates/service'
import { Store } from '../../../lib/store'
import { Problem } from '../../../lib/model'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const state = globalThis as typeof globalThis & { arrivalDb?: Store }
const prepareSchema = z
  .object({
    property: z.enum(['harbor', 'pine']),
    strategy: z.enum(['coverage', 'risk']).default('coverage'),
    force: z.boolean().default(false),
  })
  .strict()
const startSchema = z.object({ reservation: z.string(), retake: z.boolean().default(false) }).strict()
const version = z.number().int().nonnegative()
const selection = z
  .object({
    index: z.number().int().nonnegative(),
    selected: z.array(z.number().int()).max(4),
    revision: version,
  })
  .strict()
const response = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'cache-control': 'private, no-store' } })
type Context = { params: Promise<{ path: string[] }> }
async function handler(req: Request, ctx: Context) {
  try {
    const parts = (await ctx.params).path
    const route = req.method + ' ' + parts.join('/')
    const id = parts[1]
    const db = (state.arrivalDb ??= new Store(process.env.DATABASE_PATH || 'arrival.sqlite'))
    const propertyRoute = parts.length === 3 && parts[0] === 'properties'
    const property = z.enum(['harbor', 'pine'])
    if (propertyRoute && req.method === 'GET' && parts[2] === 'updates')
      return response(new Updates(db).history(property.parse(id)))
    if (route === 'GET operations/arrivals') return response(db.arrivals())
    if (route === 'GET operations/most-missed') return response(db.metrics())
    if (route === 'GET quizzes') return response(db.versions())
    if (req.method === 'GET' && parts.length === 2) {
      if (parts[0] === 'attempts') return response(db.get(id))
      if (parts[0] === 'quizzes') return response(db.quiz(id))
    }
    if (req.method !== 'GET') {
      if (req.headers.get('sec-fetch-site') === 'cross-site')
        throw new Problem('Cross-site request rejected.', 403)
      if (!req.headers.get('content-type')?.startsWith('application/json'))
        throw new Problem('Use application/json.', 415)
      const body = await req.json().catch(() => null)
      if (propertyRoute && req.method === 'POST' && parts[2] === 'check-updates') {
        z.strictObject({}).parse(body)
        return response(await checkUpdates(db, property.parse(id)))
      }
      if (route === 'POST quizzes') {
        const { property, strategy, force } = prepareSchema.parse(body)
        const { questions, markdown, ...info } = await db.prepare(property, strategy, force)
        return response(info)
      }
      if (route === 'POST attempts') {
        const { reservation, retake } = startSchema.parse(body)
        return response(await db.start(reservation, retake))
      }
      if (parts[0] === 'attempts' && parts.length === 3) {
        if (req.method === 'PUT' && parts[2] === 'answers') {
          const { index, selected, revision } = selection.parse(body)
          return response(db.save(id, index, selected, revision))
        }
        if (req.method === 'POST' && parts[2] === 'submit') {
          return response(db.submit(id, z.object({ revision: version }).strict().parse(body).revision))
        }
      }
    }
    throw new Problem('Route not found.', 404)
  } catch (e) {
    if (e instanceof z.ZodError) return response({ error: 'Check the request fields and try again.' }, 400)
    if (e instanceof Problem) return response({ error: e.message }, e.status)
    console.error('Request failed', e instanceof Error ? e.name : 'Unknown')
    return response({ error: 'Could not complete the request. Please retry.' }, 500)
  }
}
export { handler as GET, handler as POST, handler as PUT }

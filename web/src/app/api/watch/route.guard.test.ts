import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {fromPglite, getWatchStatus, type Db} from '@/lib/watch-store'

const sendEmail = vi.fn(async () => {})
const state: {db: Db | null} = {db: null}
vi.mock('@/lib/watch-store', async (orig) => ({
  ...(await orig<typeof import('@/lib/watch-store')>()),
  getWatchDb: () => state.db,
}))
vi.mock('@/lib/watch', async (orig) => ({
  ...(await orig<typeof import('@/lib/watch')>()),
  sendEmail: (...a: unknown[]) => (sendEmail as (...x: unknown[]) => Promise<void>)(...a),
}))
vi.mock('@/lib/data', () => ({
  loadNetwork: async () => ({complexes: [{complexId: 'A', name: 'A St'}, {complexId: 'B', name: 'B St'}], outages: []}),
}))
vi.mock('@/lib/trip', () => ({createPlanner: () => ({}), planTrip: () => ({ok: true, places: [{complexId: 'A'}, {complexId: 'B'}]})}))

import {POST} from './route'

const MIGRATION = readFileSync(join(__dirname, '../../../../migrations/0001_watches.sql'), 'utf8')
let n = 0
const post = (): Promise<Response> =>
  POST(
    new Request('http://localhost/api/watch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-real-ip': `10.1.0.${++n}`},
      body: JSON.stringify({email: 'g@example.com', fromId: 'A', toId: 'B'}),
    }),
  )
const rows = async (): Promise<number> => (await state.db!.query('SELECT 1 FROM watches')).length

beforeEach(async () => {
  vi.unstubAllEnvs()
  const pg = new PGlite()
  await pg.exec(MIGRATION)
  state.db = fromPglite(pg)
  sendEmail.mockClear()
})

describe('POST /api/watch signup guard', () => {
  it('is off by default: 503, nothing stored, nothing sent', async () => {
    const res = await post()
    expect(res.status).toBe(503)
    expect(await rows()).toBe(0)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('refuses with 503 when WATCH_SIGNUP_ENABLED is anything but "true"', async () => {
    vi.stubEnv('WATCH_SIGNUP_ENABLED', '1')
    expect((await post()).status).toBe(503)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('refuses with 503 and sends nothing when DATABASE_URL is not configured', async () => {
    vi.stubEnv('WATCH_SIGNUP_ENABLED', 'true')
    state.db = null
    const res = await post()
    expect(res.status).toBe(503)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('stores a pending watch and sends the confirmation when enabled and configured', async () => {
    vi.stubEnv('WATCH_SIGNUP_ENABLED', 'true')
    const res = await post()
    expect(res.status).toBe(200)
    expect(await rows()).toBe(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const [{id}] = await state.db!.query<{id: string}>('SELECT id FROM watches')
    expect(await getWatchStatus(state.db!, id!)).toBe('pending')
  })
})

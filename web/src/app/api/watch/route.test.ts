import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {EmailRejectedError} from '@/lib/watch'
import {fromPglite, type Db} from '@/lib/watch-store'

const sendEmail = vi.fn(async () => {})
const state: {db: Db | null} = {db: null}

vi.mock('@/lib/watch-store', async (orig) => ({
  ...(await orig<typeof import('@/lib/watch-store')>()),
  getWatchDb: () => state.db,
}))
vi.mock('@/lib/watch', async (orig) => ({
  ...(await orig<typeof import('@/lib/watch')>()),
  watchSignupEnabled: () => true,
  sendEmail: (...a: unknown[]) => (sendEmail as (...x: unknown[]) => Promise<void>)(...a),
}))
vi.mock('@/lib/data', () => ({
  loadNetwork: async () => ({complexes: [{complexId: 'A', name: 'A St'}, {complexId: 'B', name: 'B St'}], outages: []}),
}))
vi.mock('@/lib/trip', () => ({createPlanner: () => ({}), planTrip: () => ({ok: true, places: [{complexId: 'A'}, {complexId: 'B'}]})}))

import {POST} from './route'

let ip = 0
const post = (email: string, fromId = 'A', toId = 'B', addr = `10.0.0.${++ip}`): Promise<Response> =>
  POST(
    new Request('http://localhost/api/watch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-real-ip': addr},
      body: JSON.stringify({email, fromId, toId}),
    }),
  )

const MIGRATION = readFileSync(join(__dirname, '../../../../migrations/0001_watches.sql'), 'utf8')

beforeEach(async () => {
  const pg = new PGlite()
  await pg.exec(MIGRATION)
  state.db = fromPglite(pg)
  sendEmail.mockClear()
  vi.useRealTimers()
})

describe('POST /api/watch abuse limits', () => {
  it('sends one confirmation and returns the generic reply', async () => {
    const res = await post('a@example.com')
    expect(res.status).toBe(200)
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it('does not re-send for a pending watch inside the cooldown, with an identical reply', async () => {
    const first = await (await post('a@example.com')).json()
    const second = await (await post('a@example.com')).json()
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(second).toEqual(first)
  })

  it('re-sends after the cooldown but stops at 3 confirmations per email per 24h', async () => {
    vi.useFakeTimers({toFake: ['Date']})
    vi.setSystemTime(new Date('2026-10-13T00:00:00Z'))
    for (let i = 0; i < 5; i++) {
      await post('a@example.com')
      vi.setSystemTime(Date.now() + 61 * 60_000)
    }
    expect(sendEmail).toHaveBeenCalledTimes(3)
  })

  it('frees the slot after a definite rejection, with the same reply as a success', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    sendEmail.mockRejectedValueOnce(new EmailRejectedError('Resend 422'))
    const failed = await post('a@example.com')
    const retried = await post('a@example.com')
    expect(failed.status).toBe(200)
    expect(await failed.json()).toEqual(await retried.json())
    expect(sendEmail).toHaveBeenCalledTimes(2)
    log.mockRestore()
  })

  it('keeps the slot when the outcome is unknown, so retries cannot pass the cap', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    sendEmail.mockRejectedValueOnce(new Error('timeout'))
    expect((await post('a@example.com')).status).toBe(200)
    await post('a@example.com')
    expect(sendEmail).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('counts the cap across different routes for the same address', async () => {
    await post('a@example.com', 'A', 'B')
    await post('a@example.com', 'B', 'A')
    await post('a@example.com', 'A', 'A')
    await post('a@example.com', 'B', 'B')
    expect(sendEmail).toHaveBeenCalledTimes(3)
  })

  it('rate limits one IP across many addresses with 429', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 8; i++) statuses.push((await post(`v${i}@example.com`, 'A', 'B', '9.9.9.9')).status)
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
    expect(sendEmail.mock.calls.length).toBeLessThanOrEqual(5)
  })

  it('parallel requests for one address and route send exactly one confirmation', async () => {
    await Promise.all(Array.from({length: 12}, () => post('race@example.com')))
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it('parallel requests across routes never send more than the 3 per day cap', async () => {
    const routes: [string, string][] = [['A', 'B'], ['B', 'A'], ['A', 'A'], ['B', 'B']]
    await Promise.all(Array.from({length: 16}, (_, i) => post('race2@example.com', ...routes[i % 4]!)))
    expect(sendEmail).toHaveBeenCalledTimes(3)
  })

  it('counts plus-addressing, case, and gmail dots as the same inbox', async () => {
    await post('Jane.Doe@gmail.com', 'A', 'B')
    await post('janedoe+1@gmail.com', 'B', 'A')
    await post('j.a.n.e.d.o.e+x@googlemail.com', 'A', 'A')
    await post(' JANEDOE+4@GMAIL.com ', 'B', 'B')
    expect(sendEmail).toHaveBeenCalledTimes(3)
  })

  it('rejects an oversized body even without Content-Length', async () => {
    const big = new TextEncoder().encode(JSON.stringify({email: 'a@example.com', fromId: 'A', toId: 'B', pad: 'x'.repeat(5_000)}))
    const body = new ReadableStream({start(c) { c.enqueue(big); c.close() }})
    const res = await POST(new Request('http://localhost/api/watch', {method: 'POST', headers: {'x-real-ip': '8.8.8.8'}, body, duplex: 'half'} as RequestInit))
    expect(res.status).toBe(413)
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

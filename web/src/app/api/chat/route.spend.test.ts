import {readFileSync} from 'node:fs'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import type {LiveNetwork} from '@/lib/data'
import {tripReport} from '@/lib/report'
import {readTimetable} from '@/lib/timetable'

const incr = vi.fn()
const expire = vi.fn()
const limit = vi.fn()
const streamText = vi.fn()

vi.mock('@upstash/redis', () => ({Redis: class {incr = incr; expire = expire}}))
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static fixedWindow = vi.fn(() => 'fw')
    limit = limit
  },
}))
vi.mock('ai', async (orig) => ({...(await orig<typeof import('ai')>()), streamText}))

const user = (text: string) => ({id: '1', role: 'user', parts: [{type: 'text', text}]})
const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const call = (output: unknown, i = 0) => ({
  id: `a${i}`,
  role: 'assistant',
  parts: [{type: 'tool-stepFreeRoute', toolCallId: `c${i}`, state: 'output-available', input: {from: '1 Av', to: 'Times Sq'}, output}],
})
const post = (messages: unknown[]) =>
  new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'x-real-ip': '5.5.5.5'},
    body: JSON.stringify({messages}),
  })

describe('POST /api/chat spend guard with Redis configured', () => {
  beforeEach(() => {
    vi.resetModules()
    ;[incr, expire, limit, streamText].forEach((m) => m.mockReset())
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.invalid')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'x')
    vi.stubEnv('SANITY_CONTEXT_TOKEN', 'tok')
    limit.mockResolvedValue({success: true})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.unstubAllEnvs())

  it('returns 503 and never reaches the model when the Redis counter throws', async () => {
    incr.mockRejectedValue(new Error('redis down'))
    const {POST} = await import('./route')
    expect((await POST(post([user('hi')]))).status).toBe(503)
    expect(streamText).not.toHaveBeenCalled()
  })

  it('does not count the daily budget when the body fails validation', async () => {
    const {POST} = await import('./route')
    expect((await POST(post([]))).status).toBe(400)
    expect((await POST(post([user('x'.repeat(2_001))]))).status).toBe(413)
    expect(incr).not.toHaveBeenCalled()
  })

  it('rejects a malformed or oversized tool result before it costs budget', async () => {
    const {POST} = await import('./route')
    for (const output of [null, 'text', {}, {result: null}, {ok: false, candidates: {}}]) {
      expect((await POST(post([user('hi'), call(output), user('and back?')]))).status).toBe(400)
    }
    expect((await POST(post([user('hi'), call({ok: false, reason: 'x'.repeat(20_001)}), user('and back?')]))).status).toBe(413)
    expect(incr).not.toHaveBeenCalled()
    expect(streamText).not.toHaveBeenCalled()
  })

  it('lets a rider keep asking after several full trip answers', async () => {
    const timetable = readTimetable(json('../../../data/schedule.json') as Parameters<typeof readTimetable>[0])
    const at = new Date(`${timetable.validFrom}T17:00:00Z`)
    const network = {...(json('../../../lib/fixtures/network.json') as object), outages: [], timetable, fetchedAt: at.toISOString(), sourceUpdatedAt: at.toISOString()} as unknown as LiveNetwork
    const trip = tripReport(network, [], {fromId: '119', toId: '611', at})
    expect(trip.ok).toBe(true)
    incr.mockRejectedValue(new Error('stop at the budget step'))
    const {POST} = await import('./route')
    const history = Array.from({length: 5}, (_, i) => [user('1 Av to Times Sq'), call(trip, i)]).flat()
    expect((await POST(post([...history, user('and back?')]))).status).toBe(503)
    expect(incr).toHaveBeenCalled()
  })

  it('returns 429 when the per-client daily cap is exceeded', async () => {
    incr.mockResolvedValue(61)
    const {POST} = await import('./route')
    expect((await POST(post([user('hi')]))).status).toBe(429)
    expect(streamText).not.toHaveBeenCalled()
  })
})

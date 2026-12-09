import {beforeEach, describe, expect, it, vi} from 'vitest'

const sendEmail = vi.fn(async () => {})
const createOrReplace = vi.fn(async () => ({}))
const client = {
  getDocument: vi.fn(async () => null),
  createOrReplace,
  create: vi.fn(async () => ({})),
  patch: () => ({ifRevisionId: () => ({set: () => ({commit: async () => ({})})}), set: () => ({commit: async () => ({})})}),
}
let priv = true
vi.mock('@/lib/watch', async (orig) => ({
  ...(await orig<typeof import('@/lib/watch')>()),
  watchesClient: () => client,
  watchesDatasetIsPrivate: async () => priv,
  sendEmail: (...a: unknown[]) => (sendEmail as (...x: unknown[]) => Promise<void>)(...a),
}))
vi.mock('@/lib/data', () => ({
  loadNetwork: async () => ({complexes: [{complexId: 'A', name: 'A St'}, {complexId: 'B', name: 'B St'}], outages: []}),
}))
vi.mock('@/lib/graph', () => ({findStepFreeRoute: () => ({ok: true, keyComplexes: ['A', 'B']})}))

import {POST} from './route'

let n = 0
const post = (): Promise<Response> =>
  POST(
    new Request('http://localhost/api/watch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-real-ip': `10.1.0.${++n}`},
      body: JSON.stringify({email: 'g@example.com', fromId: 'A', toId: 'B'}),
    }),
  )

beforeEach(() => {
  vi.unstubAllEnvs()
  priv = true
  createOrReplace.mockClear()
  sendEmail.mockClear()
})

describe('POST /api/watch signup guard', () => {
  it('is off by default: 503, nothing stored, nothing sent', async () => {
    const res = await post()
    expect(res.status).toBe(503)
    expect(createOrReplace).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('refuses with 503 and stores nothing when private storage cannot be confirmed', async () => {
    vi.stubEnv('WATCH_SIGNUP_ENABLED', 'true')
    priv = false
    const res = await post()
    expect(res.status).toBe(503)
    expect(createOrReplace).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('stores the watch when enabled and the dataset is confirmed private', async () => {
    vi.stubEnv('WATCH_SIGNUP_ENABLED', 'true')
    const res = await post()
    expect(res.status).toBe(200)
    expect(createOrReplace).toHaveBeenCalledTimes(1)
  })
})

import {afterEach, describe, expect, it, vi} from 'vitest'
import {_resetPrivacyCache, watchesDatasetIsPrivate, watchSignupEnabled} from './watch'

const reply = (status: number) => vi.fn(async () => new Response('{}', {status}))

afterEach(() => {
  _resetPrivacyCache()
  vi.unstubAllEnvs()
})

describe('watchSignupEnabled', () => {
  it('is off unless explicitly set to "true"', () => {
    vi.stubEnv('WATCH_SIGNUP_ENABLED', '')
    expect(watchSignupEnabled()).toBe(false)
    vi.stubEnv('WATCH_SIGNUP_ENABLED', '1')
    expect(watchSignupEnabled()).toBe(false)
    vi.stubEnv('WATCH_SIGNUP_ENABLED', 'true')
    expect(watchSignupEnabled()).toBe(true)
  })
})

describe('watchesDatasetIsPrivate', () => {
  it('confirms private when an anonymous read is rejected (401/403)', async () => {
    expect(await watchesDatasetIsPrivate(reply(401))).toBe(true)
    _resetPrivacyCache()
    expect(await watchesDatasetIsPrivate(reply(403))).toBe(true)
  })

  it('refuses when an anonymous read succeeds (dataset is public)', async () => {
    expect(await watchesDatasetIsPrivate(reply(200))).toBe(false)
  })

  it('refuses when it cannot be confirmed: server error, 404, or network failure', async () => {
    expect(await watchesDatasetIsPrivate(reply(500))).toBe(false)
    expect(await watchesDatasetIsPrivate(reply(404))).toBe(false)
    expect(await watchesDatasetIsPrivate(vi.fn(async () => { throw new Error('offline') }))).toBe(false)
  })

  it('sends no credentials with the probe', async () => {
    const f = reply(401)
    await watchesDatasetIsPrivate(f)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit | undefined]
    expect(url).toContain('/data/query/watches')
    expect(JSON.stringify(init ?? {})).not.toMatch(/authorization/i)
  })
})

import {afterEach, describe, expect, it, vi} from 'vitest'
import {_resetPrivacyCache, watchesDatasetIsPrivate, watchSignupEnabled} from './watch'

const TOKEN = 'sk-test-secret-token'
const list = (modes: Record<string, string>, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(Object.entries(modes).map(([name, aclMode]) => ({name, aclMode}))), {status}))
const check = (f: ReturnType<typeof vi.fn>, token: string | undefined = TOKEN): Promise<boolean> =>
  watchesDatasetIsPrivate(f as unknown as typeof fetch, token)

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
  it('is true only when the watches dataset has aclMode private', async () => {
    expect(await check(list({production: 'public', watches: 'private'}))).toBe(true)
  })

  it('is false for public or custom aclMode', async () => {
    expect(await check(list({watches: 'public'}))).toBe(false)
    expect(await check(list({watches: 'custom'}))).toBe(false)
  })

  it('is false when the watches dataset is missing', async () => {
    expect(await check(list({production: 'private'}))).toBe(false)
  })

  it('is false on 401, 403, 500, malformed body, or network failure', async () => {
    for (const s of [401, 403, 500]) expect(await check(list({watches: 'private'}, s))).toBe(false)
    expect(await check(vi.fn(async () => new Response('{"a":1}')))).toBe(false)
    expect(await check(vi.fn(async () => { throw new Error('offline') }))).toBe(false)
  })

  it('is false without a token and makes no request', async () => {
    const f = list({watches: 'private'})
    expect(await check(f, '')).toBe(false)
    expect(f).not.toHaveBeenCalled()
  })

  it('sends the bearer token to api.sanity.io and logs nothing', async () => {
    const spies = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')]
    const f = list({watches: 'private'})
    await check(f)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(new URL(url).host).toBe('api.sanity.io')
    expect(url).toContain('/datasets')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
    for (const sp of spies) {
      expect(JSON.stringify(sp.mock.calls)).not.toContain(TOKEN)
      sp.mockRestore()
    }
  })

  it('caches a confirmed result but never a failure', async () => {
    const f = list({watches: 'private'})
    await check(f)
    await check(f)
    expect(f).toHaveBeenCalledTimes(1)
    _resetPrivacyCache()
    const bad = list({watches: 'public'})
    await check(bad)
    await check(bad)
    expect(bad).toHaveBeenCalledTimes(2)
  })
})

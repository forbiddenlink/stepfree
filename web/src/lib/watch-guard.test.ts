import {afterEach, describe, expect, it, vi} from 'vitest'
import {watchSignupEnabled} from './watch'

afterEach(() => vi.unstubAllEnvs())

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

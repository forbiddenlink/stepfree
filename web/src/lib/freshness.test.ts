import {describe, expect, it} from 'vitest'
import {feedFreshness} from './freshness'

const now = Date.parse('2026-12-01T15:00:00Z')
const ago = (min: number, sec = 0): string => new Date(now - (min * 60 + sec) * 1000).toISOString()

describe('feedFreshness thresholds', () => {
  it('is fresh under 30 minutes', () => {
    expect(feedFreshness(ago(0), now)).toEqual({state: 'fresh', minutes: 0})
    expect(feedFreshness(ago(4), now)).toEqual({state: 'fresh', minutes: 4})
    expect(feedFreshness(ago(29, 59), now)).toEqual({state: 'fresh', minutes: 29})
  })

  it('turns amber from 30 up to and including 60 minutes', () => {
    expect(feedFreshness(ago(30), now)).toEqual({state: 'amber', minutes: 30})
    expect(feedFreshness(ago(45), now)).toEqual({state: 'amber', minutes: 45})
    expect(feedFreshness(ago(60), now)).toEqual({state: 'amber', minutes: 60})
  })

  it('refuses over 60 minutes, matching the planner stale-data rule', () => {
    expect(feedFreshness(ago(60, 1), now)).toEqual({state: 'refused', minutes: 60})
    expect(feedFreshness(ago(61), now)).toEqual({state: 'refused', minutes: 61})
    expect(feedFreshness(ago(600), now)).toEqual({state: 'refused', minutes: 600})
  })
})

describe('feedFreshness unknown state', () => {
  it.each([null, undefined, '', 'not a date'])('is unknown when no timestamp can be read (%s)', (value) => {
    expect(feedFreshness(value, now)).toEqual({state: 'unknown'})
  })

  it('is unknown for a timestamp more than 5 minutes in the future', () => {
    expect(feedFreshness(ago(-6), now)).toEqual({state: 'unknown'})
  })

  it('treats a few minutes of clock skew as fresh, not unknown', () => {
    expect(feedFreshness(ago(-3), now)).toEqual({state: 'fresh', minutes: 0})
  })
})

import {describe, expect, it} from 'vitest'
import {feedLabel} from './FeedStatus'

describe('feedLabel', () => {
  it('never says Live', () => {
    for (const f of [
      {state: 'fresh', minutes: 4},
      {state: 'amber', minutes: 40},
      {state: 'refused', minutes: 90},
      {state: 'unknown'},
    ] as const) expect(feedLabel(f)).not.toMatch(/live/i)
  })

  it('names the age or the unknown state', () => {
    expect(feedLabel({state: 'fresh', minutes: 4})).toBe('Outage data updated 4 min ago')
    expect(feedLabel({state: 'fresh', minutes: 0})).toBe('Outage data updated just now')
    expect(feedLabel({state: 'amber', minutes: 42})).toBe('Outage data updated 42 min ago')
    expect(feedLabel({state: 'unknown'})).toBe('Outage data status unknown')
  })
})

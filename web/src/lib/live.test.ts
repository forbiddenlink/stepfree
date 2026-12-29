// Runs against the live public dataset. Skipped unless LIVE=1 so CI stays offline-safe.
import {describe, expect, it, vi} from 'vitest'
import {loadNetwork} from './data'
import {matchStation} from './stations'
import {createPlanner, planTrip} from './trip'

// The Next cache only exists inside a Next server.
vi.mock('next/cache', () => ({unstable_cache: <T>(load: T): T => load}))

describe.runIf(process.env.LIVE === '1')('live MTA network', () => {
  it('routes step-free across real stations and reports what it used', async () => {
    const network = await loadNetwork()
    const {complexes} = network
    expect(complexes.length).toBeGreaterThan(400)
    const from = matchStation(complexes, '1 Av')[0]
    const to = matchStation(complexes, 'Times Sq')[0]
    const r = planTrip(createPlanner(network, new Date()), from.complexId, to.complexId)
    console.log(from.name, '->', to.name, JSON.stringify(r, null, 1).slice(0, 1500))
    expect(r.ok).toBe(true)
  }, 30_000)
})

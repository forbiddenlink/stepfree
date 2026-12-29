import {afterEach, describe, expect, it, vi} from 'vitest'
import {loadNetwork} from './data'
import {cleanStationName, matchStation, resolveStation} from './stations'

const {fetchNetwork, cached} = vi.hoisted(() => ({fetchNetwork: vi.fn(), cached: {entry: undefined as unknown}}))
// Stands in for the Next cache: returns the stored entry when a test sets one, however old it is.
vi.mock('next/cache', () => ({
  unstable_cache: (load: (...args: unknown[]) => Promise<unknown>) => async (...args: unknown[]) => cached.entry ?? load(...args),
}))
vi.mock('@sanity/client', () => ({createClient: () => ({fetch: fetchNetwork})}))
afterEach(() => {
  fetchNetwork.mockReset()
  cached.entry = undefined
})

describe('matchStation', () => {
  it('does not match an empty station query to every station', () => {
    expect(matchStation([{complexId: '1', name: '1 Av'}], '  ')).toEqual([])
  })
  it('prefers an exact station name without including looser matches', () => {
    const exact = {complexId: '1', name: '72 St'}
    expect(matchStation([exact, {complexId: '2', name: '172 St'}], '72 St')).toEqual([exact])
  })

  it('keeps stations whose name starts with an exact match, so the rider can choose', () => {
    const lStop = {complexId: '133', name: 'Atlantic Av'}
    const barclays = {complexId: '617', name: 'Atlantic Av/Pacific St', stopNames: ['Atlantic Av-Barclays Ctr']}
    expect(resolveStation([lStop, barclays], 'Atlantic Av')).toEqual({kind: 'ambiguous', candidates: [lStop, barclays]})
  })

  it('retains multiple stations with the same name for clarification', () => {
    const stations = [{complexId: '1', name: '72 St'}, {complexId: '2', name: '72 St'}]
    expect(matchStation(stations, '72 St')).toEqual(stations)
  })

  it('disambiguates stations with the same name when subway line is included in the query', () => {
    const qStation = {complexId: '1', name: '72 St', lines: ['Q']}
    const bwayStation = {complexId: '2', name: '72 St', lines: ['1', '2', '3']}
    expect(matchStation([qStation, bwayStation], '72 St Q')).toEqual([qStation])
    expect(matchStation([qStation, bwayStation], '72 St 1')).toEqual([bwayStation])
  })

  it('normalizes common transit contractions like Center -> Ctr', () => {
    const barclays = {complexId: '617', name: 'Atlantic Av-Barclays Ctr'}
    expect(matchStation([barclays], 'Barclays Center')).toEqual([barclays])
  })
})

describe('resolveStation', () => {
  const q = {complexId: '1', name: '72 St', lines: ['Q'], borough: 'M'}
  const bway = {complexId: '2', name: '72 St', lines: ['1', '2', '3'], borough: 'M'}
  const cpw = {complexId: '3', name: '72 St', lines: ['B', 'C'], borough: 'M'}
  const penn = {complexId: '4', name: '34 St-Penn Station', lines: ['A', 'C', 'E']}
  const herald = {complexId: '5', name: '34 St-Herald Sq', lines: ['B', 'D', 'F', 'M']}
  const all = [q, bway, cpw, penn, herald]

  it('asks instead of choosing when several stations share a name', () => {
    expect(resolveStation(all, '72 St')).toEqual({kind: 'ambiguous', candidates: [q, bway, cpw]})
  })

  it('asks instead of choosing between different loose matches', () => {
    const r = resolveStation(all, '34 st')
    expect(r.kind).toBe('ambiguous')
    expect(r.kind === 'ambiguous' && r.candidates.map((c) => c.complexId).sort()).toEqual(['4', '5'])
  })

  it('uses a single match directly', () => {
    expect(resolveStation(all, '72 St Q')).toEqual({kind: 'match', complex: q})
  })

  it('uses a chosen complexId so a clarification persists through follow-ups', () => {
    expect(resolveStation(all, '72 St', '2')).toEqual({kind: 'match', complex: bway})
  })

  it('ignores an unknown complexId rather than trusting it', () => {
    expect(resolveStation(all, '72 St', '999').kind).toBe('ambiguous')
  })

  it('finds a complex by the name of a station inside it', () => {
    const barclays = {complexId: '617', name: 'Atlantic Av/Pacific St', stopNames: ['Atlantic Av-Barclays Ctr']}
    const lStop = {complexId: '133', name: 'Atlantic Av'}
    expect(resolveStation([barclays, lStop], 'Barclays Center')).toEqual({kind: 'match', complex: barclays})
    expect(resolveStation([barclays, lStop], 'Atlantic Av-Barclays Ctr')).toEqual({kind: 'match', complex: barclays})
  })

  it('reports no match', () => {
    expect(resolveStation(all, 'Atlantis')).toEqual({kind: 'none'})
  })
})

describe('cleanStationName', () => {
  it('drops the generic "- Station" suffix so same-name stops match together', () => {
    expect(cleanStationName('72 St - Station')).toBe('72 St')
    expect(cleanStationName('Inwood-207 St - Station')).toBe('Inwood-207 St')
    expect(cleanStationName('34 St-Penn Station')).toBe('34 St-Penn Station')
  })
  it('drops line lists but keeps descriptive parentheses', () => {
    expect(cleanStationName('Fulton St (A,C,J,Z,2,3,4,5)')).toBe('Fulton St')
    expect(cleanStationName('Times Sq-42 St (N,Q,R,S,1,2,3,7)/42 St (A,C,E)')).toBe('Times Sq-42 St/42 St')
    expect(cleanStationName('Cathedral Pkwy (110 St)')).toBe('Cathedral Pkwy (110 St)')
  })
})

describe('loadNetwork', () => {
  function snapshot(updatedAt: string | null): void {
    fetchNetwork
      .mockResolvedValueOnce([]) // complexes
      .mockResolvedValueOnce([]) // outages
      .mockResolvedValueOnce([]) // equipment
      .mockResolvedValueOnce(updatedAt) // sourceUpdatedAt
  }

  it('cleans station names so "72 St" finds every 72 St', async () => {
    fetchNetwork
      .mockResolvedValueOnce([{complexId: '313', name: '72 St - Station'}, {complexId: '160', name: '72 St'}])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(new Date().toISOString())
    const {complexes} = await loadNetwork()
    expect(resolveStation(complexes, '72 St').kind).toBe('ambiguous')
  })

  it('reports the source refresh time separately from the request time', async () => {
    const updatedAt = new Date(Date.now() - 5 * 60_000).toISOString()
    snapshot(updatedAt)
    expect(await loadNetwork()).toMatchObject({sourceUpdatedAt: updatedAt})
  })

  it('refuses routing data older than an hour', async () => {
    snapshot(new Date(Date.now() - 61 * 60_000).toISOString())
    await expect(loadNetwork()).rejects.toThrow('outage data')
  })

  it('refuses routing data with an unknown refresh time', async () => {
    snapshot(null)
    await expect(loadNetwork()).rejects.toThrow('outage data')
  })

  const stored = (minutesAgo: number): void => {
    const then = new Date(Date.now() - minutesAgo * 60_000).toISOString()
    cached.entry = {complexes: [], outages: [], equipment: [], sourceUpdatedAt: then, fetchedAt: then}
  }

  it('answers from the shared copy without asking Sanity again', async () => {
    stored(4)
    await loadNetwork()
    expect(fetchNetwork).not.toHaveBeenCalled()
  })

  it('reads fresh data when the shared copy is left over from a quiet spell', async () => {
    stored(180)
    const updatedAt = new Date().toISOString()
    snapshot(updatedAt)
    expect(await loadNetwork()).toMatchObject({sourceUpdatedAt: updatedAt})
  })

  it('still refuses when the shared copy is recent but the feed behind it is not', async () => {
    stored(4)
    cached.entry = {...(cached.entry as object), sourceUpdatedAt: new Date(Date.now() - 61 * 60_000).toISOString()}
    await expect(loadNetwork()).rejects.toThrow('outage data')
  })
})

import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {openSteps, platformAccess, readDirections, readLevels} from './access'
import type {EquipmentInfo} from './network'
import {readTimetable, type Dir} from './timetable'

const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const equipment = (json('./fixtures/network.json') as {equipment: EquipmentInfo[]}).equipment
const t = readTimetable(json('../data/schedule.json'))
const at = (stop: string, line: string, dir: Dir) => platformAccess({stop, line, dir}, equipment.filter((e) => e.complexId === t.stops[stop].complex), t)

describe('readLevels', () => {
  it.each([
    ['E 14 St and Avenue A (NW corner) to 8 Av-bound platform', 'street', 'platform'],
    ['149 St & Grand Concourse (SW corner) to mezzanine for 2, 4, and 5 service in all directions.', 'street', 'mezzanine'],
    ['mezzanine to uptown N/Q/R/W platform', 'mezzanine', 'platform'],
    ['Upper mezzanine (184 St & Ft Washington Av) to lower mezzanine for service in both directions.', 'mezzanine', 'mezzanine'],
    ['NE corner of Southern Blvd and E 149 St for Manhattan-bound service.', 'street', 'platform'],
    ['uptown C/E platform to lower mezzanine for access to Penn Station concourse and rest of complex', 'platform', 'mezzanine'],
    ['One Vanderbilt mezzanine level to platform level for Shuttle service', 'mezzanine', 'platform'],
  ])('%s', (text, from, to) => expect(readLevels(text)).toMatchObject({from, to}))
})

describe('readDirections', () => {
  const dirs = (text: string, stop: string, line: string, lines?: string[]): string => readDirections(readLevels(text).about, stop, line, t, lines).dirs.join('')
  it('reads compass words, boroughs, and terminals', () => {
    expect(dirs('mezzanine to downtown platform', 'A15', 'A')).toBe('S')
    expect(dirs('mezzanine to platform for Far Rockaway - Mott Av and Rockaway Park - Beach 116 St-bound service', 'A61', 'A')).toBe('S')
    expect(dirs('Street (NW corner) to 8 Av-bound platform', 'L06', 'L')).toBe('N')
    expect(dirs('Westchester Ave & Simpson St (SW corner) to Bronx-bound platform', '217', '2')).toBe('N')
  })
  it('keeps each direction with its own line', () => {
    const text = 'mezzanine to platform for Manhattan-bound F and Queens-bound G service'
    expect(dirs(text, 'F26', 'F')).toBe('N')
    expect(dirs(text, 'F26', 'G')).toBe('N')
    expect(dirs('mezzanine to lower mezzanine A/C/E to downtown 1/2/3 platform and 7 platform for service in both directions', '725', '7')).toBe('NS')
    expect(dirs('mezzanine to lower mezzanine A/C/E to downtown 1/2/3 platform and 7 platform for service in both directions', '127', '1')).toBe('S')
  })
})

describe('platformAccess', () => {
  it('builds the chain from street to one side of the platform', () => {
    expect(at('L06', 'L', 'N')).toEqual({kind: 'elevators', steps: {street: [], middle: [], platform: [], direct: ['EL292']}})
    expect(at('127', '1', 'N')).toMatchObject({steps: {platform: ['EL233']}})
    expect(at('A06', 'A', 'N')).toMatchObject({steps: {middle: ['EL117', 'EL118', 'EL119'], platform: ['EL517']}})
  })
  it('closes the side the MTA does not list as accessible', () => {
    expect(at('R15', 'N', 'S')).toEqual({kind: 'closed', why: 'direction'})
    expect(at('626', '4', 'N')).toEqual({kind: 'closed', why: 'direction'})
    expect(at('R15', 'N', 'N')).toMatchObject({kind: 'elevators'})
  })
  it('does not send a rider up the uptown elevator for a downtown train', () => {
    // 137 St has a listed elevator on the uptown side only.
    expect(at('115', '1', 'S')).toEqual({kind: 'closed', why: 'unknown'})
  })
  it('finds a way in for all but a handful of platforms the MTA calls accessible', () => {
    const missing = new Set<string>()
    for (const p of t.patterns) for (const stop of p.stops) {
      if (!t.stops[stop].lines.includes(p.line)) continue
      const a = at(stop, p.line, p.dir)
      if (a.kind === 'closed' && a.why === 'unknown') missing.add(`${t.stops[stop].name} ${p.dir}`)
    }
    expect([...missing].sort()).toEqual(['137 St-City College S', 'Hoyt St S'])
  })
})

describe('openSteps', () => {
  const chain = {kind: 'elevators' as const, steps: {street: ['S1', 'S2'], middle: [], platform: ['P1'], direct: []}}
  it('needs one working elevator at every step', () => {
    expect(openSteps(chain, (n) => n === 'S1')).toMatchObject([{step: 'street', working: ['S2'], out: ['S1']}, {step: 'platform'}])
    expect(openSteps(chain, (n) => n.startsWith('S'))).toBeNull()
    expect(openSteps(chain, (n) => n === 'P1')).toBeNull()
  })
})

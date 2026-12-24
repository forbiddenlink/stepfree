import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import type {LiveNetwork} from './data'
import {MAP_SIZE, mapReport} from './map'
import type {Outage} from './network'
import {outReport, stationReport, tripReport} from './report'
import {nearestAccessible, stationOption} from './stations'
import {readTimetable} from './timetable'

const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const fixture = json('./fixtures/network.json') as Pick<LiveNetwork, 'complexes' | 'equipment'>
const timetable = readTimetable(json('../data/schedule.json') as Parameters<typeof readTimetable>[0])
const at = (() => {
  const d = new Date(`${timetable.validFrom}T17:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 14)
  while (d.getUTCDay() !== 2 || timetable.holidays[d.toISOString().slice(0, 10)]) d.setUTCDate(d.getUTCDate() + 1)
  return d
})()
const out = (...nos: string[]): Outage[] =>
  nos.map((equipmentNo) => ({equipmentNo, complexId: fixture.equipment.find((e) => e.equipmentNo === equipmentNo)!.complexId, status: 'active'}))
const network = (outages: Outage[] = []): LiveNetwork => ({...fixture, outages, timetable, fetchedAt: at.toISOString(), sourceUpdatedAt: at.toISOString()})
const [FIRST_AV, TIMES_SQ] = ['119', '611']

describe('outReport', () => {
  it('counts an outage as closing a platform only when nothing else gets there', () => {
    const r = outReport(network(out('EL292')), at)
    expect(r.closed.map((i) => i.elevator.equipmentNo)).toEqual(['EL292'])
    expect(r.closed[0].station.id).toBe(FIRST_AV)
    expect(r.working).toBe(r.total - 1)
  })
  it('lists a planned outage once it has begun, and never the same elevator twice', () => {
    const [active] = out('EL292')
    const begun: Outage = {...active, status: 'upcoming', startsAt: new Date(at.getTime() - 3_600_000).toISOString()}
    for (const outages of [[begun], [begun, active]]) {
      const r = outReport(network(outages), at)
      expect(r.closed.map((i) => i.elevator.equipmentNo)).toEqual(['EL292'])
      expect(r.working).toBe(r.total - 1)
      expect(r.planned).toEqual([])
    }
  })
  it('filters by line', () => {
    expect(outReport(network(out('EL292')), at, 'L').closed).toHaveLength(1)
    expect(outReport(network(out('EL292')), at, '7').closed).toHaveLength(0)
  })
})

describe('tripReport', () => {
  it('says what happens when each elevator with no spare fails', () => {
    const r = tripReport(network(), [], {fromId: FIRST_AV, toId: TIMES_SQ, at})
    expect(r.ok).toBe(true)
    expect(r.backups.flatMap((b) => b.elevators.map((e) => e.equipmentNo))).toContain('EL292')
  })
  it('points to open stations nearby when the start is closed', () => {
    const r = tripReport(network(out('EL292', 'EL293')), [], {fromId: FIRST_AV, toId: TIMES_SQ, at})
    expect(r.ok).toBe(false)
    expect(r.nearby[0].stations.length).toBeGreaterThan(0)
  })
  it('stays small enough to resend in a chat', () => {
    expect(JSON.stringify(tripReport(network(), [], {fromId: FIRST_AV, toId: TIMES_SQ, at})).length).toBeLessThan(40_000)
    expect(JSON.stringify(stationReport(network(), fixture.complexes.find((c) => c.complexId === TIMES_SQ)!, at)).length).toBeLessThan(40_000)
  })
})

describe('mapReport', () => {
  it('places every station inside the drawing', () => {
    const {stations} = mapReport(network(), at)
    expect(stations.length).toBe(fixture.complexes.filter((c) => c.location).length)
    for (const s of stations) expect(s.x > 0 && s.x < MAP_SIZE.width && s.y > 0 && s.y < MAP_SIZE.height, `${s.name} ${s.x},${s.y}`).toBe(true)
  })
  it('loses exactly the stations it warns about when that elevator fails', () => {
    const before = mapReport(network(), at, FIRST_AV)
    const worst = before.impacts[0]
    const after = mapReport(network(), at, FIRST_AV, worst.equipmentNo)
    const open = (r: typeof before): number => r.stations.filter((s) => s.state === 'open').length
    expect(open(before) - open(after)).toBe(worst.lost.length)
    expect(after.broken?.equipmentNo).toBe(worst.equipmentNo)
  })
  it('ignores an elevator that does not exist', () => expect(mapReport(network(), at, FIRST_AV, 'NOPE').broken).toBeUndefined())
})

describe('nearestAccessible', () => {
  it('skips stairs-only stations and starts with the closest', () => {
    const near = nearestAccessible(fixture.complexes.map(stationOption), 40.7308, -73.9817)
    expect(near[0].id).toBe(FIRST_AV)
    expect(near.every((s) => s.ada !== 'none')).toBe(true)
  })
})

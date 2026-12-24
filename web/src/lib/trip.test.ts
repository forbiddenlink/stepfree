import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import type {Outage} from './network'
import {readTimetable, nyClock} from './timetable'
import {backupFor, createPlanner, criticalElevators, elevatorImpacts, planTrip, reachableFrom, type Trip, type TripResult} from './trip'

// Real stations, elevators, and timetable, so these fail if the planner stops matching the subway.
const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const fixture = json('./fixtures/network.json') as Pick<Parameters<typeof createPlanner>[0], 'complexes' | 'equipment'>
const raw = json('../data/schedule.json') as {validFrom: string}
const timetable = readTimetable(raw)

/** First date on or after the timetable starts that falls on `weekday`, so a new timetable does not break the tests. */
function on(weekday: number, hourUtc: number): Date {
  const d = new Date(`${timetable.validFrom}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 14)
  while (d.getUTCDay() !== weekday || timetable.holidays[d.toISOString().slice(0, 10)]) d.setUTCDate(d.getUTCDate() + 1)
  d.setUTCHours(hourUtc)
  return d
}
const TUESDAY_NOON = on(2, 17)
const SUNDAY_3AM = on(0, 8)

const [FIRST_AV, SIXTH_AV, TIMES_SQ, ASTORIA_BLVD, YANKEE_STADIUM, DITMARS, WILSON_AV] = ['119', '601', '611', '2', '604', '1', '130']
const out = (...nos: string[]): Outage[] =>
  nos.map((equipmentNo) => ({equipmentNo, complexId: fixture.equipment.find((e) => e.equipmentNo === equipmentNo)!.complexId, status: 'active'}))
const planner = (at = TUESDAY_NOON, outages: Outage[] = []) => createPlanner({...fixture, outages, timetable}, at)
const plan = (from: string, to: string, at?: Date, outages?: Outage[]): TripResult => planTrip(planner(at, outages), from, to)
const trip = (from: string, to: string, at?: Date, outages?: Outage[]): Trip => {
  const r = plan(from, to, at, outages)
  if (!r.ok) throw new Error(`${from} to ${to}: ${r.reason}`)
  return r
}
const elevators = (t: Trip): string[] => t.places.flatMap((p) => p.steps.map((s) => s.use.equipmentNo))

describe('stops', () => {
  it('counts every stop the train makes, not only the accessible ones', () => {
    const t = trip(FIRST_AV, SIXTH_AV)
    expect(t.legs).toMatchObject([{line: 'L', stops: 3, via: ['3 Av', '14 St-Union Sq']}])
  })
})

describe('direction', () => {
  it('names the elevators for the side the rider uses', () => {
    const uptown = elevators(trip(FIRST_AV, TIMES_SQ))
    expect(uptown).toEqual(expect.arrayContaining(['EL292', 'EL616', 'EL233']))
    expect(uptown).not.toContain('EL617')
    expect(uptown).not.toContain('EL232')
  })

  it('is not stopped by an outage on the opposite platform', () => {
    const t = trip(FIRST_AV, TIMES_SQ, TUESDAY_NOON, out('EL293', 'EL617', 'EL232'))
    expect(elevators(t)).toEqual(expect.arrayContaining(['EL292', 'EL616', 'EL233']))
  })

  it('goes one way to a station that is step-free in one direction only', () => {
    expect(trip(TIMES_SQ, WILSON_AV).legs.at(-1)!.dir).toBe('N')
  })
})

describe('street to platform', () => {
  it('refuses a trip when every street elevator is out, though the platform elevators work', () => {
    const r = plan(ASTORIA_BLVD, TIMES_SQ, TUESDAY_NOON, out('EL464', 'EL465'))
    expect(r).toMatchObject({ok: false, code: 'outage'})
    expect(!r.ok && r.blockedBy.map((b) => b.equipmentNo).sort()).toEqual(['EL464', 'EL465'])
  })

  it('uses the other street elevator when one of two is out', () => {
    const t = trip(ASTORIA_BLVD, TIMES_SQ, TUESDAY_NOON, out('EL464'))
    expect(t.places[0].steps[0]).toMatchObject({step: 'street', use: {equipmentNo: 'EL465'}, spares: [], out: [{equipmentNo: 'EL464'}]})
  })

  it('lists a station with ramps as needing no elevator', () => {
    const t = trip('138', TIMES_SQ)
    expect(t.places[0]).toMatchObject({name: 'Canarsie-Rockaway Pkwy', steps: []})
  })
})

describe('service hours', () => {
  it('never sends a rider to a B, W, or Z at 3 AM on a Sunday', () => {
    const p = planner(SUNDAY_3AM)
    const ids = fixture.complexes.filter((c) => c.adaStatus === 'full').map((c) => c.complexId)
    const lines = new Set<string>()
    let found = 0
    for (let i = 0; i < ids.length; i++) {
      for (const j of [7, 31, 59]) {
        const r = planTrip(p, ids[i], ids[(i + j) % ids.length])
        if (!r.ok) continue
        found++
        r.legs.forEach((l) => [l.line, ...l.also].forEach((x) => lines.add(x)))
      }
    }
    expect(found).toBeGreaterThan(200)
    expect([...lines]).toEqual(expect.arrayContaining(['A', 'L', '1']))
    for (const day of ['B', 'W', 'Z', 'C']) expect(lines).not.toContain(day)
  })

  it('reads the clock in New York, not on the server', () => {
    expect(nyClock(new Date('2026-12-24T04:30:00Z'))).toEqual({date: '2026-12-23', minute: 23 * 60 + 30})
    expect(nyClock(new Date('2026-07-01T04:30:00Z'))).toEqual({date: '2026-07-01', minute: 30})
  })

  it('finds a train after midnight from the evening before', () => {
    const lastTuesdayMinute = new Date(TUESDAY_NOON.getTime() + 11.9 * 3600_000)
    expect(plan(FIRST_AV, SIXTH_AV, lastTuesdayMinute).ok).toBe(true)
  })
})

describe('outage timing', () => {
  it('counts a planned outage from when the rider would be there', () => {
    const starts = new Date(TUESDAY_NOON.getTime() + 10 * 60_000).toISOString()
    const planned: Outage[] = [{complexId: TIMES_SQ, equipmentNo: 'EL233', status: 'upcoming', startsAt: starts}]
    expect(elevators(trip(FIRST_AV, TIMES_SQ, TUESDAY_NOON, planned))).not.toContain('EL233')
    const later: Outage[] = [{...planned[0], startsAt: new Date(TUESDAY_NOON.getTime() + 5 * 3600_000).toISOString()}]
    expect(elevators(trip(FIRST_AV, TIMES_SQ, TUESDAY_NOON, later))).toContain('EL233')
  })

  it('keeps an active outage out past its estimated return', () => {
    const stale: Outage[] = [{complexId: FIRST_AV, equipmentNo: 'EL292', status: 'active', estimatedReturnAt: '2020-01-01T00:00:00Z'}]
    expect(elevators(trip(FIRST_AV, TIMES_SQ, TUESDAY_NOON, stale))).not.toContain('EL292')
  })
})

describe('refusals', () => {
  it('says why', () => {
    expect(plan(DITMARS, TIMES_SQ)).toMatchObject({ok: false, code: 'not-accessible'})
    expect(plan(TIMES_SQ, TIMES_SQ)).toMatchObject({ok: false, code: 'same-station'})
    expect(plan(TIMES_SQ, 'nope')).toMatchObject({ok: false, code: 'unknown-station'})
  })

  it('never uses an elevator with no description or lines', () => {
    const blank = {...fixture, equipment: fixture.equipment.map((e) => (e.complexId === FIRST_AV ? {...e, serving: undefined, lines: undefined} : e))}
    const p = createPlanner({...blank, outages: [], timetable}, TUESDAY_NOON)
    expect(elevatorsOrNone(planTrip(p, FIRST_AV, TIMES_SQ))).toEqual([])
  })
})
const elevatorsOrNone = (r: TripResult): string[] => (r.ok ? r.places[0].steps.map((s) => s.use.equipmentNo) : [])

describe('backups', () => {
  it('names the elevators with no spare and finds the next best trip around one', () => {
    const p = planner()
    const t = trip(FIRST_AV, TIMES_SQ)
    expect(criticalElevators(t).map((c) => c.elevator.equipmentNo)).toEqual(['EL292', 'EL616', 'EL233'])
    const around = backupFor(p, FIRST_AV, TIMES_SQ, 'EL616')
    expect(around.ok && elevators(around)).not.toContain('EL616')
    expect(backupFor(p, ASTORIA_BLVD, TIMES_SQ, 'EL467')).toMatchObject({ok: false, code: 'outage', blockedBy: [{equipmentNo: 'EL467', station: 'Astoria Blvd'}]})
  })

  it('rides one stop the other way when only the near platform is cut off', () => {
    const r = backupFor(planner(), FIRST_AV, TIMES_SQ, 'EL292')
    expect(r.ok && r.legs.slice(0, 2)).toMatchObject([{line: 'L', dir: 'S', to: {name: 'Bedford Av'}}, {line: 'L', dir: 'N', from: {name: 'Bedford Av'}}])
  })
})

describe('reach', () => {
  it('agrees with the trip planner for every destination', () => {
    const p = planner(TUESDAY_NOON, out('EL292', 'EL464', 'EL465', 'EL131'))
    for (const start of [TIMES_SQ, YANKEE_STADIUM]) {
      const {states} = reachableFrom(p, start)
      for (const c of fixture.complexes) {
        if (c.complexId === start) continue
        expect([c.name, planTrip(p, start, c.complexId).ok]).toEqual([c.name, states.get(c.complexId) === 'reachable'])
      }
    }
    expect(reachableFrom(p, TIMES_SQ).states.get(FIRST_AV)).toBe('reachable')
    expect(reachableFrom(p, TIMES_SQ).states.get(ASTORIA_BLVD)).toBe('cut')
  })

  it('ranks elevators by the stations they cut off', () => {
    const impacts = elevatorImpacts(planner(), ASTORIA_BLVD)
    expect(impacts[0].equipment.equipmentNo).toBe('EL467')
    expect(impacts[0].lost.length).toBeGreaterThan(100)
    expect(impacts.at(-1)!.lost.length).toBeLessThan(10)
  })
})

describe('an outage that starts during the trip', () => {
  it('names the elevator and says when it closes', () => {
    const startsAt = new Date(TUESDAY_NOON.getTime() + 5 * 60_000).toISOString()
    const planned: Outage[] = out(...fixture.equipment.filter((e) => e.complexId === TIMES_SQ).map((e) => e.equipmentNo)).map((o) => ({...o, status: 'upcoming', startsAt}))
    const r = plan(FIRST_AV, TIMES_SQ, TUESDAY_NOON, planned)
    if (r.ok) throw new Error('expected no trip')
    expect(r.code).toBe('outage')
    expect(r.blockedBy.length).toBeGreaterThan(0)
    expect(r.blockedBy[0]).toMatchObject({isOut: true, startsAt, station: expect.stringContaining('Times Sq')})
    expect(r.reason).toContain('will be out when you get there')
  })
})

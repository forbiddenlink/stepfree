import {describe, expect, it} from 'vitest'
import {findStepFreeRoute, type Complex, type EquipmentInfo, type Outage} from './graph'
import {asOutage, elevatorImpacts, reachableFrom} from './reachability'

const now = new Date('2026-12-22T12:00:00Z')

// A --1-- B --1-- C, B --L-- D; N has no elevator, P is partly accessible, X has no listed elevator.
const net: Complex[] = [
  {complexId: 'A', name: 'Alpha', adaStatus: 'full', edges: [{direction: 'north', to: 'B', lines: ['1']}]},
  {complexId: 'B', name: 'Bravo', adaStatus: 'full', edges: [{direction: 'north', to: 'C', lines: ['1']}, {direction: 'south', to: 'D', lines: ['L']}]},
  {complexId: 'C', name: 'Charlie', adaStatus: 'full', edges: [{direction: 'north', to: 'P', lines: ['1']}, {direction: 'south', to: 'X', lines: ['1']}]},
  {complexId: 'D', name: 'Delta', adaStatus: 'full', edges: []},
  {complexId: 'N', name: 'Nope', adaStatus: 'none', edges: []},
  {complexId: 'P', name: 'Partial', adaStatus: 'partial', edges: []},
  {complexId: 'X', name: 'Unlisted', adaStatus: 'full', edges: []},
]
const eq: EquipmentInfo[] = [['A', '1'], ['B', '1'], ['B', 'L'], ['C', '1'], ['D', 'L'], ['P', '1']].map(
  ([complexId, line]) => ({equipmentNo: `${complexId}${line}`, complexId, lines: [line]}),
)

describe('reachableFrom', () => {
  it('never counts partial, unlisted, or inaccessible stations as reachable', () => {
    const r = reachableFrom(net, [], 'A', now, eq)
    expect(Object.fromEntries(r.states)).toEqual({
      A: 'start', B: 'reachable', C: 'reachable', D: 'reachable', N: 'none', P: 'limited', X: 'unconfirmed',
    })
  })

  it('marks a station cut off by an outage, and still rides through the broken one', () => {
    const out: Outage[] = [{complexId: 'B', equipmentNo: 'B1', status: 'active'}]
    const r = reachableFrom(net, out, 'A', now, eq)
    expect(r.states.get('B')).toBe('cut')
    expect(r.states.get('D')).toBe('cut')
    expect(r.states.get('C')).toBe('reachable')
  })

  it('reaches nothing from a station that is not fully accessible', () => {
    expect(reachableFrom(net, [], 'P', now, eq).reachable.size).toBe(0)
  })
})

describe('elevatorImpacts', () => {
  it('ranks elevators by the stations they cut off, leaving harmless ones out', () => {
    const impacts = elevatorImpacts(net, [], 'A', now, eq)
    expect(impacts.map((i) => [i.equipment.equipmentNo, i.lost.sort().join('')])).toEqual([
      ['A1', 'BCD'], ['B1', 'BD'], ['BL', 'D'], ['C1', 'C'], ['D' + 'L', 'D'],
    ])
  })
})

describe('agreement with the trip planner', () => {
  // Small seeded generator so a failure repeats.
  const random = (seed: number) => (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  it('matches findStepFreeRoute for every pair on 40 random networks with outages', () => {
    let reachablePairs = 0
    let blockedPairs = 0
    for (let n = 1; n <= 40; n++) {
      const r = random(n)
      const ids = Array.from({length: 12}, (_, i) => `S${i}`)
      const lines = ['1', '2', 'L']
      const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)]
      const complexes: Complex[] = ids.map((id) => ({
        complexId: id,
        name: id,
        adaStatus: r() < 0.8 ? 'full' : pick(['partial', 'none']),
        edges: Array.from({length: 2}, () => ({direction: 'north' as const, to: pick(ids), lines: [pick(lines)]})).filter((e) => e.to !== id),
      }))
      const equipment: EquipmentInfo[] = Array.from({length: 36}, (_, i) => ({
        equipmentNo: `E${i}`,
        complexId: ids[i % 12],
        lines: r() < 0.1 ? undefined : [pick(lines)],
        isRedundant: r() < 0.2,
      }))
      const outages = equipment.filter(() => r() < 0.15).map(asOutage)
      for (const from of ids) {
        const {reachable} = reachableFrom(complexes, outages, from, now, equipment)
        for (const to of ids) {
          if (to === from) continue
          const ok = findStepFreeRoute(complexes, outages, from, to, now, equipment).ok
          expect(reachable.has(to), `network ${n}: ${from} to ${to}`).toBe(ok)
          if (ok) reachablePairs++
          else blockedPairs++
        }
      }
    }
    expect(reachablePairs).toBeGreaterThan(100)
    expect(blockedPairs).toBeGreaterThan(100)
  })
})

import {adjacency, nextStates, startStates, stepFreeNetwork, type Complex, type EquipmentInfo, type Network, type Outage} from './graph'

/**
 * reachable: a step-free candidate route exists now.
 * cut: one exists when every elevator works, but not now.
 * unconfirmed: fully accessible per the MTA, but no route is found even with every elevator working.
 * limited: partial or unknown accessibility, so never counted as step-free.
 */
export type StationState = 'start' | 'reachable' | 'cut' | 'unconfirmed' | 'limited' | 'none'

export type Reachability = {
  states: Map<string, StationState>
  reachable: Set<string>
  /** Ride segments used, as "a|b" with the ids in sorted order. */
  segments: Set<string>
}

export type ElevatorImpact = {equipment: EquipmentInfo; lost: string[]}

export const segmentKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

function flood(net: Network, fromId: string): {reachable: Set<string>; segments: Set<string>} {
  const reachable = new Set<string>()
  const segments = new Set<string>()
  if (net.byId.get(fromId)?.adaStatus !== 'full') return {reachable, segments}
  const stack = startStates(net, fromId)
  const seen = new Set(stack.map((s) => `${s.complex}|${s.line}`))
  while (stack.length) {
    const s = stack.pop()!
    if (s.complex !== fromId && net.byId.get(s.complex)?.adaStatus === 'full' && net.served(s.complex, s.line).length) {
      reachable.add(s.complex)
    }
    for (const {state} of nextStates(net, fromId, s)) {
      if (state.complex !== s.complex) segments.add(segmentKey(s.complex, state.complex))
      const k = `${state.complex}|${state.line}`
      if (seen.has(k)) continue
      seen.add(k)
      stack.push(state)
    }
  }
  return {reachable, segments}
}

/** Every station a rider can get to from `fromId`, by the same rules as findStepFreeRoute. */
export function reachableFrom(
  complexes: Complex[],
  outages: Outage[],
  fromId: string,
  at: Date,
  equipment: EquipmentInfo[],
): Reachability {
  const adj = adjacency(complexes)
  const {reachable, segments} = flood(stepFreeNetwork(complexes, outages, at, equipment, adj), fromId)
  const allWorking = flood(stepFreeNetwork(complexes, [], at, equipment, adj), fromId).reachable
  const states = new Map<string, StationState>()
  for (const c of complexes) {
    const id = c.complexId
    states.set(
      id,
      id === fromId ? 'start'
      : c.adaStatus === 'none' ? 'none'
      : c.adaStatus !== 'full' ? 'limited'
      : reachable.has(id) ? 'reachable'
      : allWorking.has(id) ? 'cut'
      : 'unconfirmed',
    )
  }
  return {states, reachable, segments}
}

export const asOutage = (e: EquipmentInfo): Outage => ({
  complexId: e.complexId,
  equipmentNo: e.equipmentNo,
  status: 'active',
  isRedundant: e.isRedundant,
})

/** Working elevators whose failure would cut stations off from `fromId`, worst first, then by station name. */
export function elevatorImpacts(
  complexes: Complex[],
  outages: Outage[],
  fromId: string,
  at: Date,
  equipment: EquipmentInfo[],
): ElevatorImpact[] {
  const adj = adjacency(complexes)
  const nameOf = new Map(complexes.map((c) => [c.complexId, c.name]))
  const sortName = (e: EquipmentInfo): string => `${nameOf.get(e.complexId) ?? ''} ${e.equipmentNo}`
  const now = flood(stepFreeNetwork(complexes, outages, at, equipment, adj), fromId).reachable
  // Riding through a station never needs its elevators, so only the start and the reachable stations matter.
  return equipment
    .filter((e) => e.complexId === fromId || now.has(e.complexId))
    .map((e) => {
      const after = flood(stepFreeNetwork(complexes, [...outages, asOutage(e)], at, equipment, adj), fromId).reachable
      return {equipment: e, lost: [...now].filter((id) => !after.has(id))}
    })
    .filter((i) => i.lost.length > 0)
    .sort((a, b) => b.lost.length - a.lost.length || sortName(a.equipment).localeCompare(sortName(b.equipment), 'en', {numeric: true}))
}

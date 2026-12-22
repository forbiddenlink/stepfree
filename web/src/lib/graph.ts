// Step-free routing over the MTA "next accessible station" graph.
//
// Riding THROUGH a station never needs its elevators, so an outage only matters where the
// rider boards, alights, or transfers. The search runs over (complex, line) states:
// riding one hop costs 1, changing lines inside a complex costs TRANSFER_COST and is only
// allowed where that complex's accessible elevators are expected to be working.
//
// Evidence rule: a line can be boarded, left, or changed at a complex only if a working ADA
// elevator there is listed by the MTA as serving that line. No listed elevator = unknown, and
// unknown is never treated as step-free. This still does not prove the in-station passage
// between two platforms, so every result is a CANDIDATE route that names its evidence.

export type Edge = {direction: 'north' | 'south'; to: string; lines: string[]}
export type Complex = {
  complexId: string
  name: string
  adaStatus?: 'full' | 'partial' | 'none'
  borough?: string
  lines?: string[]
  /** Names of the stations inside the complex, e.g. "Atlantic Av-Barclays Ctr" in "Atlantic Av/Pacific St". */
  stopNames?: string[]
  edges: Edge[]
  location?: {lat: number; lng: number}
}
export type Outage = {
  complexId: string
  equipmentNo: string
  status: 'active' | 'upcoming' | 'resolved'
  startsAt?: string
  estimatedReturnAt?: string
  reason?: string
  isRedundant?: boolean
  alternativeRoute?: string
}

export type EquipmentInfo = {
  equipmentNo: string
  serving?: string
  shortDescription?: string
  isRedundant?: boolean
  complexId: string
  lines?: string[]
  availability12mo?: number
  alternativeRoute?: string
}

export type EquipmentState = {
  equipmentNo: string
  serving?: string
  shortDescription?: string
  isRedundant?: boolean
  lines?: string[]
  availability12mo?: number
  isOut: boolean
  outageReason?: string
  estimatedReturnAt?: string
  alternativeRoute?: string
}

export type StationEquipment = {
  complexId: string
  stationName: string
  role: 'origin' | 'transfer' | 'destination'
  elevators: EquipmentState[]
  hasOutage: boolean
}

export type LineEvidence = {complexId: string; stationName: string; line: string; elevators: string[]}

export type Leg = {line: string; from: string; to: string; accessibleHops: number} // hops between ACCESSIBLE stations, not every stop
export type RouteResult =
  | {
      ok: true
      legs: Leg[]
      transfers: string[]
      warnings: string[]
      complexesUsed: string[]
      keyComplexes: string[]
      equipmentOnRoute?: StationEquipment[]
      /** Working ADA elevators that serve each line at each place the rider boards, changes, or alights. */
      evidence: LineEvidence[]
      basis: string
    }
  | {
      ok: false
      reason: string
      warnings: string[]
      equipmentOnRoute?: StationEquipment[]
    }

export const TRANSFER_COST = 3

export const ROUTE_BASIS =
  'Candidate route. Each boarding, transfer, and exit uses a working ADA elevator that the MTA lists for that line. ' +
  'The passage between platforms inside a station is not independently verified.'

/** complexId -> line -> working ADA elevators the MTA lists for that line. */
export function workingElevatorsByLine(equipment: EquipmentInfo[] | undefined, outages: Outage[], at: Date): Map<string, Map<string, string[]>> {
  const out = new Set(outages.filter((o) => isOutAt(o, at)).map((o) => o.equipmentNo))
  const index = new Map<string, Map<string, string[]>>()
  for (const eq of equipment ?? []) {
    if (out.has(eq.equipmentNo)) continue
    const byLine = index.get(eq.complexId) ?? new Map<string, string[]>()
    for (const line of eq.lines ?? []) byLine.set(line, [...(byLine.get(line) ?? []), eq.equipmentNo])
    index.set(eq.complexId, byLine)
  }
  return index
}

/** An elevator counts as out at `at` if active now, or scheduled to be out at that time. */
export function isOutAt(o: Outage, at: Date): boolean {
  if (o.status === 'resolved') return false
  const start = o.startsAt ? Date.parse(o.startsAt) : -Infinity
  const end = o.estimatedReturnAt ? Date.parse(o.estimatedReturnAt) : Infinity
  const t = at.getTime()
  // An estimated return is not evidence of repair; only ingestion can resolve an outage.
  if (o.status === 'active') return true
  return t >= start && t < end
}

/** Complexes where at least one non-redundant accessible elevator is out at `at`. */
export function degradedComplexes(outages: Outage[], at: Date): Map<string, Outage[]> {
  const out = new Map<string, Outage[]>()
  for (const o of outages) {
    if (o.isRedundant || !isOutAt(o, at)) continue
    out.set(o.complexId, [...(out.get(o.complexId) ?? []), o])
  }
  return out
}

export function buildEquipmentOnRoute(
  keyComplexes: string[],
  fromId: string,
  toId: string,
  byId: Map<string, Complex>,
  equipment: EquipmentInfo[] | undefined,
  outages: Outage[],
  at: Date,
): StationEquipment[] {
  if (!equipment || equipment.length === 0) return []
  const eqByComplex = new Map<string, EquipmentInfo[]>()
  for (const eq of equipment) {
    const list = eqByComplex.get(eq.complexId) ?? []
    list.push(eq)
    eqByComplex.set(eq.complexId, list)
  }
  const outageByNo = new Map<string, Outage>()
  for (const o of outages) {
    if (isOutAt(o, at)) outageByNo.set(o.equipmentNo, o)
  }

  const result: StationEquipment[] = []
  const seen = new Set<string>()

  for (const cid of keyComplexes) {
    if (seen.has(cid)) continue
    seen.add(cid)
    const c = byId.get(cid)
    const eqList = eqByComplex.get(cid) ?? []
    const role: 'origin' | 'transfer' | 'destination' =
      cid === fromId ? 'origin' : cid === toId ? 'destination' : 'transfer'
    const elevators: EquipmentState[] = eqList.map((eq) => {
      const out = outageByNo.get(eq.equipmentNo)
      return {
        equipmentNo: eq.equipmentNo,
        serving: eq.serving,
        shortDescription: eq.shortDescription,
        isRedundant: eq.isRedundant,
        lines: eq.lines,
        availability12mo: eq.availability12mo,
        isOut: Boolean(out),
        outageReason: out?.reason,
        estimatedReturnAt: out?.estimatedReturnAt,
        alternativeRoute: out?.alternativeRoute ?? eq.alternativeRoute,
      }
    })
    result.push({
      complexId: cid,
      stationName: c?.name ?? cid,
      role,
      elevators,
      hasOutage: elevators.some((e) => e.isOut),
    })
  }
  return result
}

export type State = {complex: string; line: string}
const key = (s: State): string => `${s.complex}|${s.line}`

/** Undirected adjacency: MTA lists "next accessible north/south"; riders can ride either way. */
export function adjacency(complexes: Complex[]): Map<string, Array<{to: string; line: string}>> {
  const adj = new Map<string, Array<{to: string; line: string}>>()
  const add = (a: string, b: string, line: string): void => {
    const list = adj.get(a) ?? []
    if (!list.some((e) => e.to === b && e.line === line)) list.push({to: b, line})
    adj.set(a, list)
  }
  for (const c of complexes) {
    for (const e of c.edges) {
      for (const line of e.lines) {
        add(c.complexId, e.to, line)
        add(e.to, c.complexId, line)
      }
    }
  }
  return adj
}

export type Network = {
  byId: Map<string, Complex>
  degraded: Map<string, Outage[]>
  adj: Map<string, Array<{to: string; line: string}>>
  /** Working ADA elevators for a line at a complex; empty when the rider cannot board, change, or alight there. */
  served: (complex: string, line: string) => string[]
}

/** The rules every step-free search shares: which lines can be boarded or left at each complex, and where they go. */
export function stepFreeNetwork(
  complexes: Complex[],
  outages: Outage[],
  at: Date,
  equipment: EquipmentInfo[] | undefined,
  adj: Network['adj'] = adjacency(complexes),
): Network {
  const degraded = degradedComplexes(outages, at)
  const working = workingElevatorsByLine(equipment, outages, at)
  // An outage blocks a line at a complex if the out elevator is listed for that line. An out elevator
  // with no known lines blocks every line there: unknown is never treated as unaffected.
  const linesOf = new Map((equipment ?? []).map((e) => [e.equipmentNo, e.lines ?? []]))
  const blocked = (complex: string, line: string): boolean =>
    (degraded.get(complex) ?? []).some((o) => {
      const lines = linesOf.get(o.equipmentNo)
      return !lines || lines.length === 0 || lines.includes(line)
    })
  return {
    byId: new Map(complexes.map((c) => [c.complexId, c])),
    degraded,
    adj,
    served: (complex, line) => (blocked(complex, line) ? [] : (working.get(complex)?.get(line) ?? [])),
  }
}

/** Where a trip from `fromId` can start: each line with a working elevator there. */
export function startStates(net: Network, fromId: string): State[] {
  const lines = new Set((net.adj.get(fromId) ?? []).map((e) => e.line))
  return [...lines].filter((line) => net.served(fromId, line).length > 0).map((line) => ({complex: fromId, line}))
}

/** Moves open to a rider: stay on the train, or change lines where both lines have working elevators. */
export function nextStates(net: Network, fromId: string, s: State): Array<{state: State; cost: number}> {
  const next: Array<{state: State; cost: number}> = []
  for (const e of net.adj.get(s.complex) ?? []) {
    if (e.line === s.line) next.push({state: {complex: e.to, line: e.line}, cost: 1})
    else if (
      s.complex !== fromId &&
      net.byId.get(s.complex)?.adaStatus === 'full' &&
      net.served(s.complex, s.line).length &&
      net.served(s.complex, e.line).length
    ) next.push({state: {complex: s.complex, line: e.line}, cost: TRANSFER_COST})
  }
  return next
}

export function findStepFreeRoute(
  complexes: Complex[],
  outages: Outage[],
  fromId: string,
  toId: string,
  at: Date,
  equipment?: EquipmentInfo[],
): RouteResult {
  if (!Number.isFinite(at.getTime())) return {ok: false, reason: 'Invalid departure time.', warnings: []}
  const net = stepFreeNetwork(complexes, outages, at, equipment)
  const {byId, degraded, served} = net
  const from = byId.get(fromId)
  const to = byId.get(toId)
  if (!from || !to) return {ok: false, reason: 'Unknown station.', warnings: []}

  const warnings: string[] = []
  for (const c of [from, to]) {
    if (c.adaStatus === 'none') {
      return {ok: false, reason: `${c.name} has no accessible entrance.`, warnings}
    }
    if (c.adaStatus !== 'full') {
      return {ok: false, reason: `Step-free platform access at ${c.name} is not confirmed by this network. Check the MTA station details.`, warnings}
    }
  }
  for (const c of [from, to]) {
    const outs = degraded.get(c.complexId)
    if (outs) {
      warnings.push(
        `${c.name}: elevator ${outs.map((o) => o.equipmentNo).join(', ')} expected out of service (${outs[0].reason ?? 'no reason given'}).` +
          (outs[0].alternativeRoute ? ` MTA detour: ${outs[0].alternativeRoute}` : ''),
      )
    }
  }
  const endpointOutage = degraded.has(fromId) || degraded.has(toId)
  const endpointFailure = (): RouteResult => ({
    ok: false,
    reason: 'An elevator outage affects boarding or leaving this route. Step-free access cannot be confirmed.',
    warnings,
    equipmentOnRoute: buildEquipmentOnRoute([fromId, toId], fromId, toId, byId, equipment, outages, at),
  })
  if (fromId === toId) {
    if (endpointOutage) return endpointFailure()
    const equipmentOnRoute = buildEquipmentOnRoute([fromId], fromId, toId, byId, equipment, outages, at)
    return {ok: true, legs: [], transfers: [], warnings, complexesUsed: [fromId], keyComplexes: [fromId], equipmentOnRoute, evidence: [], basis: 'Origin and destination are the same station. No trip is needed.'}
  }

  // Dijkstra over (complex, line). Small graph (~340 edges): a sorted array is plenty.
  const dist = new Map<string, number>()
  const prev = new Map<string, State>()
  const queue: Array<{s: State; d: number}> = []
  for (const s of startStates(net, fromId)) {
    dist.set(key(s), 0)
    queue.push({s, d: 0})
  }
  let goal: State | undefined
  while (queue.length) {
    queue.sort((a, b) => a.d - b.d)
    const {s, d} = queue.shift()!
    if (d > (dist.get(key(s)) ?? Infinity)) continue
    if (s.complex === toId && served(toId, s.line).length) {
      goal = s
      break
    }
    for (const {state: n, cost} of nextStates(net, fromId, s)) {
      const nd = d + cost
      if (nd < (dist.get(key(n)) ?? Infinity)) {
        dist.set(key(n), nd)
        prev.set(key(n), s)
        queue.push({s: n, d: nd})
      }
    }
  }
  if (!goal) {
    if (endpointOutage) return endpointFailure()
    const equipmentOnRoute = buildEquipmentOnRoute([fromId, toId], fromId, toId, byId, equipment, outages, at)
    return {
      ok: false,
      reason:
        'No step-free route found where every boarding, transfer, and exit has a working ADA elevator listed for that line.',
      warnings,
      equipmentOnRoute,
    }
  }

  const path: State[] = []
  for (let cur: State | undefined = goal; cur; cur = prev.get(key(cur))) path.unshift(cur)
  const evidenceAt = (s: State): LineEvidence => ({
    complexId: s.complex,
    stationName: byId.get(s.complex)?.name ?? s.complex,
    line: s.line,
    elevators: served(s.complex, s.line),
  })
  const evidence: LineEvidence[] = [evidenceAt(path[0])]
  const legs: Leg[] = []
  const transfers: string[] = []
  // Where the rider actually uses elevators: board, each transfer, alight. Watches alert on these.
  const keyComplexes = [fromId]
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    if (a.complex === b.complex) {
      evidence.push(evidenceAt(a), evidenceAt(b))
      transfers.push(byId.get(a.complex)?.name ?? a.complex)
      keyComplexes.push(a.complex)
      continue
    }
    const last = legs.at(-1)
    if (last && last.line === b.line && last.to === (byId.get(a.complex)?.name ?? a.complex)) {
      last.to = byId.get(b.complex)?.name ?? b.complex
      last.accessibleHops++
    } else {
      legs.push({line: b.line, from: byId.get(a.complex)?.name ?? a.complex, to: byId.get(b.complex)?.name ?? b.complex, accessibleHops: 1})
    }
  }
  keyComplexes.push(toId)
  evidence.push(evidenceAt(goal))
  for (const [complex, line] of [[fromId, path[0].line], [toId, goal.line]] as const) {
    if (degraded.has(complex)) {
      warnings.push(`${byId.get(complex)?.name ?? complex}: the elevator that is out is listed for other lines, not the ${line} this route uses.`)
    }
  }
  const equipmentOnRoute = buildEquipmentOnRoute(keyComplexes, fromId, toId, byId, equipment, outages, at)
  return {
    ok: true,
    legs,
    transfers,
    warnings,
    complexesUsed: [...new Set(path.map((p) => p.complex))],
    keyComplexes,
    equipmentOnRoute,
    evidence,
    basis: ROUTE_BASIS,
  }
}

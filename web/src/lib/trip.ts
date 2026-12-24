// Step-free trip planning over the published timetable.
//
// Riding through a station never needs its elevators. They matter where a rider goes in, changes trains, or comes
// out, so the search tracks platforms (stop, line, direction) and checks the elevators for each one at the time the
// rider would be there. Trains only run where and when the timetable says they do.
//
// Evidence rule: missing or unreadable elevator data is never treated as step-free. The MTA publishes no plan of the
// passages between platforms, so a change of trains relies on its accessible listing for the station.
import {openSteps, platformAccess, type Access, type Platform, type StepName} from './access'
import {isOutAt, type Complex, type EquipmentInfo, type Network, type Outage} from './network'
import {clockFor, nextDeparture, trainsPerHour, type Clock, type Dir, type Pattern} from './timetable'

/** Minutes from the street to the platform, and between platforms, by elevator. */
const ENTER = 3
const CHANGE = 5
/** Each change costs this many extra minutes when comparing trips: one more elevator that can fail. */
const CHANGE_PENALTY = 6

export type ElevatorState = {
  equipmentNo: string
  serving?: string
  availability12mo?: number | null
  recordMonths?: number | null
  recordTo?: string | null
  isOut: boolean
  reason?: string
  /** Set when the outage has not begun yet but will have by the time the rider needs the elevator. */
  startsAt?: string
  estimatedReturnAt?: string
}
/** One elevator ride. `use` is the working elevator with the best record; `spares` also do the job. */
export type ElevatorStep = {step: StepName; use: ElevatorState; spares: ElevatorState[]; out: ElevatorState[]}
export type Place = {
  role: 'start' | 'change' | 'end'
  complexId: string
  name: string
  /** Elevators in the order the rider meets them. Empty when the MTA lists level or ramp access. */
  steps: ElevatorStep[]
}
/** `structure` is how the station is built: Subway, Elevated, Open Cut, and so on. */
export type LegStop = {complexId: string; stop: string; name: string; structure: string}
export type Leg = {
  line: string
  /** The MTA route id, which tells the three S shuttles apart. */
  route: string
  /** Other lines that stop at the same platforms and also go to `to`. */
  also: string[]
  dir: Dir
  /** What the platform signs say, e.g. "Uptown & Queens". */
  toward?: string
  from: LegStop
  to: LegStop
  /** Stops the train makes, counting the one where the rider gets off. */
  stops: number
  via: string[]
  /** Every stop id from boarding to getting off, to match service alerts. */
  stopIds: string[]
  minutes: number
  /** Scheduled minutes between trains. */
  every?: number
  departAt: string
  arriveAt: string
}
export type Trip = {
  ok: true
  at: string
  legs: Leg[]
  places: Place[]
  minutes: number
  arriveAt: string
}
export type NoTrip = {
  ok: false
  code: 'unknown-station' | 'same-station' | 'not-accessible' | 'outage' | 'not-running' | 'no-route'
  reason: string
  /** Elevators whose outage is what stops this trip. */
  blockedBy: Array<ElevatorState & {station: string; alternativeRoute?: string}>
}
export type TripResult = Trip | NoTrip

type Boarding = {pattern: Pattern; index: number}
export type Planner = {
  net: Network
  at: Date
  clock: Clock
  complexes: Map<string, Complex>
  equipment: Map<string, EquipmentInfo>
  boardings: Map<string, Boarding[]>
  access: (p: Platform) => Access
  isOut: (no: string, minute: number) => boolean
  outage: (no: string, minute: number) => Outage | undefined
}

const platformKey = (p: Platform): string => `${p.stop}|${p.line}|${p.dir}`

/** Index a network once, then plan any number of trips on it. */
export function createPlanner(net: Network, at: Date): Planner {
  const clock = clockFor(at, net.timetable)
  const {stops, patterns} = net.timetable
  const boardings = new Map<string, Boarding[]>()
  for (const pattern of patterns) {
    pattern.stops.forEach((s, index) => {
      if (index === pattern.stops.length - 1) return
      const c = stops[s].complex
      const list = boardings.get(c)
      if (list) list.push({pattern, index})
      else boardings.set(c, [{pattern, index}])
    })
  }
  const equipmentAt = new Map<string, EquipmentInfo[]>()
  for (const e of net.equipment) equipmentAt.set(e.complexId, [...(equipmentAt.get(e.complexId) ?? []), e])
  const memo = new Map<string, Access>()
  const access = (p: Platform): Access => {
    const k = platformKey(p)
    let a = memo.get(k)
    if (!a) memo.set(k, (a = platformAccess(p, equipmentAt.get(stops[p.stop].complex) ?? [], net.timetable)))
    return a
  }
  const outages = new Map<string, Outage[]>()
  for (const o of net.outages) outages.set(o.equipmentNo, [...(outages.get(o.equipmentNo) ?? []), o])
  const dateAt = (minute: number): Date => new Date(at.getTime() + (minute - clock.start) * 60_000)
  const outage = (no: string, minute: number): Outage | undefined => outages.get(no)?.find((o) => isOutAt(o, dateAt(minute)))
  return {
    net, at, clock, access, outage, boardings,
    complexes: new Map(net.complexes.map((c) => [c.complexId, c])),
    equipment: new Map(net.equipment.map((e) => [e.equipmentNo, e])),
    isOut: (no, minute) => outages.has(no) && outage(no, minute) !== undefined,
  }
}

/** The same planner with different outages, reusing everything that does not depend on them. */
export function withOutages(p: Planner, outages: Outage[]): Planner {
  const next = createPlanner({...p.net, outages, timetable: {...p.net.timetable, patterns: []}}, p.at)
  return {...next, net: {...p.net, outages}, boardings: p.boardings, access: p.access}
}

/** Can a rider get between the street and this platform at `minute`? */
const reachesStreet = (p: Planner, platform: Platform, minute: number): boolean => openSteps(p.access(platform), (no) => p.isOut(no, minute)) !== null

function canChange(p: Planner, a: Platform, b: Platform, minute: number): boolean {
  const [x, y] = [p.access(a), p.access(b)]
  if (x.kind === 'closed' || y.kind === 'closed') return false
  const inside = (acc: Access): string[] | null => (acc.kind !== 'elevators' ? [] : acc.steps.platform.length ? acc.steps.platform : acc.steps.direct.length ? null : [])
  const works = (nos: string[]): boolean => nos.length === 0 || nos.some((n) => !p.isOut(n, minute))
  const [i, j] = [inside(x), inside(y)]
  if (i && j) return works(i) && works(j)
  // Each platform has its own street elevator and nothing joins them, unless it is one platform for both lines.
  if (a.stop !== b.stop || a.dir !== b.dir || x.kind !== 'elevators' || y.kind !== 'elevators') return false
  return x.steps.direct.some((n) => (y as typeof x).steps.direct.includes(n) && !p.isOut(n, minute))
}

type Label = {
  platform: Platform
  complex: string
  minute: number
  cost: number
  ride: {pattern: Pattern; from: number; to: number; depart: number}
  prev?: Label
}

/** Best arrival at every platform a rider can reach from `fromId`, cheapest first. Stops early once `toId` is reached. */
function search(p: Planner, fromId: string, toId?: string): {arrivals: Map<string, Label>; goal?: Label} {
  const {stops} = p.net.timetable
  const best = new Map<string, Label>()
  const settled = new Set<string>()
  // Costs are whole and half minutes under a few hundred, so a bucket queue beats a heap here.
  const buckets: Label[][] = []
  const arrivals = new Map<string, Label>()
  const push = (l: Label): void => {
    const k = platformKey(l.platform)
    const old = best.get(k)
    if (old && old.cost <= l.cost) return
    best.set(k, l)
    ;(buckets[Math.round(l.cost * 2)] ??= []).push(l)
  }
  const board = (complex: string, minute: number, allowed: (platform: Platform) => boolean, prev?: Label): void => {
    const verdicts = new Map<string, boolean>()
    for (const {pattern, index} of p.boardings.get(complex) ?? []) {
      const platform: Platform = {stop: pattern.stops[index], line: pattern.line, dir: pattern.dir}
      const k = platformKey(platform)
      let ok = verdicts.get(k)
      if (ok === undefined) verdicts.set(k, (ok = allowed(platform)))
      if (!ok) continue
      const depart = nextDeparture(pattern, index, minute, p.clock)
      if (depart === undefined) continue
      for (let to = index + 1; to < pattern.stops.length; to++) {
        const stop = pattern.stops[to]
        const s = stops[stop]
        if (!s.ada[0] && !s.ada[1]) continue
        const arrive = depart + pattern.mins[to] - pattern.mins[index]
        const cost = (prev ? prev.cost + (arrive - prev.minute) + CHANGE_PENALTY : arrive - p.clock.start)
        push({platform: {stop, line: pattern.line, dir: pattern.dir}, complex: s.complex, minute: arrive, cost, ride: {pattern, from: index, to, depart}, prev})
      }
    }
  }
  board(fromId, p.clock.start + ENTER, (platform) => reachesStreet(p, platform, p.clock.start))
  for (let b = 0; b < buckets.length; b++) {
    for (const l of buckets[b] ?? []) {
      const k = platformKey(l.platform)
      if (settled.has(k) || best.get(k) !== l) continue
      settled.add(k)
      if (l.complex === fromId) continue
      if (!arrivals.has(l.complex) && reachesStreet(p, l.platform, l.minute)) {
        arrivals.set(l.complex, l)
        if (l.complex === toId) return {arrivals, goal: l}
      }
      board(l.complex, l.minute + CHANGE, (next) => !(next.line === l.platform.line && next.dir === l.platform.dir) && canChange(p, l.platform, next, l.minute), l)
    }
  }
  return {arrivals}
}

export function elevatorState(p: Planner, no: string, minute: number = p.clock.start): ElevatorState {
  const e = p.equipment.get(no)
  const o = p.outage(no, minute)
  return {
    equipmentNo: no,
    serving: e?.serving,
    availability12mo: e?.availability12mo,
    recordMonths: e?.recordMonths,
    recordTo: e?.recordTo,
    isOut: Boolean(o),
    ...(o && {reason: o.reason, estimatedReturnAt: o.estimatedReturnAt, ...(o.startsAt && Date.parse(o.startsAt) > p.at.getTime() && {startsAt: o.startsAt})}),
  }
}

/** The elevator rides for one platform. `inside` leaves out the ride to the street, for a change of trains. */
function stepsFor(p: Planner, platform: Platform, minute: number, inside = false): ElevatorStep[] {
  const access = p.access(platform)
  if (access.kind !== 'elevators') return []
  const isOut = (no: string): boolean => p.isOut(no, minute)
  const views = inside
    ? [access.steps.platform.length ? ('platform' as const) : ('direct' as const)].map((step) => ({step, working: access.steps[step].filter((n) => !isOut(n)), out: access.steps[step].filter(isOut)}))
    : (openSteps(access, isOut) ?? [])
  return views
    .filter((v) => v.working.length)
    .map(({step, working, out}) => {
      const [use, ...spares] = working
        .map((n) => elevatorState(p, n, minute))
        .sort((a, b) => (b.availability12mo ?? -1) - (a.availability12mo ?? -1) || a.equipmentNo.localeCompare(b.equipmentNo))
      return {step, use, spares, out: out.map((n) => elevatorState(p, n, minute))}
    })
}

const nameOf = (p: Planner, complexId: string): string => p.complexes.get(complexId)?.name ?? complexId

function describe(p: Planner, goal: Label): Trip {
  const {stops} = p.net.timetable
  const chain: Label[] = []
  for (let l: Label | undefined = goal; l; l = l.prev) chain.unshift(l)
  const iso = (minute: number): string => new Date(p.at.getTime() + (minute - p.clock.start) * 60_000).toISOString()

  const boarded = (l: Label): Platform => ({stop: l.ride.pattern.stops[l.ride.from], line: l.platform.line, dir: l.platform.dir})
  const legs = chain.map((l): Leg => {
    const {pattern, from, to, depart} = l.ride
    const [a, b] = [pattern.stops[from], pattern.stops[to]]
    const same = JSON.stringify([p.access(boarded(l)), p.access(l.platform)])
    const serving = p.net.timetable.patterns.flatMap((q) => {
      const i = q.dir === pattern.dir ? q.stops.indexOf(a) : -1
      if (i < 0 || q.stops.indexOf(b, i + 1) < 0 || nextDeparture(q, i, depart, p.clock) === undefined) return []
      // A local that takes much longer is a different trip, not the same one.
      if (q.mins[q.stops.indexOf(b, i + 1)] - q.mins[i] > pattern.mins[to] - pattern.mins[from] + 4) return []
      return JSON.stringify([p.access({stop: a, line: q.line, dir: q.dir}), p.access({stop: b, line: q.line, dir: q.dir})]) === same ? [{q, i}] : []
    })
    const trains = serving.reduce((n, {q, i}) => n + trainsPerHour(q, i, depart, p.clock), 0)
    const place = (stop: string): Leg['from'] => ({complexId: stops[stop].complex, stop, name: nameOf(p, stops[stop].complex), structure: stops[stop].structure})
    return {
      line: pattern.line,
      route: pattern.route,
      also: [...new Set(serving.map(({q}) => q.line))].filter((x) => x !== pattern.line).sort(),
      dir: pattern.dir,
      toward: pattern.dir === 'N' ? stops[a].north : stops[a].south,
      from: place(a),
      to: place(b),
      stops: to - from,
      via: pattern.stops.slice(from + 1, to).map((s) => stops[s].name),
      stopIds: pattern.stops.slice(from, to + 1),
      minutes: Math.round(l.minute - depart),
      every: trains ? Math.max(1, Math.round(60 / trains)) : undefined,
      departAt: iso(depart),
      arriveAt: iso(l.minute),
    }
  })

  const places: Place[] = [{role: 'start', complexId: legs[0].from.complexId, name: legs[0].from.name, steps: stepsFor(p, boarded(chain[0]), p.clock.start)}]
  chain.slice(1).forEach((l, i) => {
    const off = chain[i]
    const on = stepsFor(p, boarded(l), off.minute, true)
    const steps = [...stepsFor(p, off.platform, off.minute, true), ...on]
    places.push({
      role: 'change',
      complexId: off.complex,
      name: nameOf(p, off.complex),
      // One elevator can serve both platforms; list it once.
      steps: steps.filter((s, j) => steps.findIndex((x) => x.use.equipmentNo === s.use.equipmentNo) === j),
    })
  })
  places.push({role: 'end', complexId: goal.complex, name: nameOf(p, goal.complex), steps: stepsFor(p, goal.platform, goal.minute).reverse()})
  return {ok: true, at: p.at.toISOString(), legs, places, minutes: Math.round(goal.minute - p.clock.start), arriveAt: iso(goal.minute)}
}

/** Elevators with no working spare: if one fails, this trip fails. */
export const criticalElevators = (t: Trip): Array<{elevator: ElevatorState; place: Place}> => {
  const all = t.places.flatMap((place) => place.steps.filter((s) => s.spares.length === 0).map((s) => ({elevator: s.use, place})))
  return all.filter((x, i) => all.findIndex((y) => y.elevator.equipmentNo === x.elevator.equipmentNo) === i)
}

/** Every elevator this trip can use, working or not. */
export const tripElevators = (t: Trip): string[] => [
  ...new Set(t.places.flatMap((p) => p.steps.flatMap((s) => [s.use, ...s.spares, ...s.out].map((e) => e.equipmentNo)))),
]

/** "L to 14 St-Union Sq, then 4 to 86 St" */
export const tripSummary = (t: Trip): string => t.legs.map((l) => `${[l.line, ...l.also].join('/')} to ${l.to.name}`).join(', then ')

export function planTrip(p: Planner, fromId: string, toId: string): TripResult {
  const fail = (code: NoTrip['code'], reason: string, blockedBy: NoTrip['blockedBy'] = []): NoTrip => ({ok: false, code, reason, blockedBy})
  const [from, to] = [p.complexes.get(fromId), p.complexes.get(toId)]
  if (!from || !to) return fail('unknown-station', 'StepFree does not know that station.')
  if (fromId === toId) return fail('same-station', 'Those are the same station.')
  for (const c of [from, to]) if (c.adaStatus === 'none') return fail('not-accessible', `${c.name} has no step-free entrance.`)

  const {goal} = search(p, fromId, toId)
  if (goal) return describe(p, goal)

  // Say which of the three reasons it is: an elevator, the hour, or the network itself.
  const allWorking = search(withOutages(p, []), fromId, toId).goal
  if (allWorking) {
    const usual = describe(withOutages(p, []), allWorking)
    // Judge each elevator when the rider would reach it, as the search does.
    const reached = (i: number): number => p.clock.start + (i ? (Date.parse(usual.legs[i - 1].arriveAt) - p.at.getTime()) / 60_000 : 0)
    const blockedBy = usual.places.flatMap((place, i) =>
      place.steps.flatMap((s) => [s.use, ...s.spares]).flatMap((e) => {
        const o = p.outage(e.equipmentNo, reached(i))
        return o ? [{...elevatorState(p, e.equipmentNo, reached(i)), station: place.name, alternativeRoute: o.alternativeRoute ?? p.equipment.get(e.equipmentNo)?.alternativeRoute}] : []
      }),
    )
    const where = [...new Set(blockedBy.map((b) => b.station))].join(' and ')
    if (!where) return fail('outage', 'Elevator outages block this trip.')
    return fail('outage', blockedBy.every((b) => b.startsAt) ? `An elevator at ${where} will be out when you get there.` : `An elevator outage at ${where} blocks this trip.`, blockedBy)
  }
  const daytime = search({...withOutages(p, []), clock: {start: 12 * 60, days: [0, 0, 0]}}, fromId, toId).goal
  if (daytime) return fail('not-running', 'No step-free trip runs at this time. It does run during the day on weekdays.')
  const partial = [from, to].find((c) => c.adaStatus === 'partial')
  return fail('no-route', partial ? `${partial.name} is step-free in one direction only, and no trip fits that direction.` : 'No step-free trip connects these stations.')
}

export type PlatformView = {
  stop: string
  stopName: string
  lines: string[]
  dir: Dir
  toward?: string
  /** `cut`: an outage closes it. `none`: no step-free access. `unknown`: StepFree cannot read the MTA's elevator listing. */
  state: 'open' | 'cut' | 'none' | 'unknown'
  /** Elevator rides from the street. Empty when the platform is level with the street or closed. */
  steps: ElevatorStep[]
  /** The outages that close a `cut` platform. */
  out: ElevatorState[]
}

/** Every platform at a station and whether a rider can get to it now. Lines that share elevators share an entry. */
export function platformsAt(p: Planner, complexId: string): PlatformView[] {
  const views = new Map<string, PlatformView>()
  for (const {pattern, index} of p.boardings.get(complexId) ?? []) {
    const stop = pattern.stops[index]
    const s = p.net.timetable.stops[stop]
    const platform: Platform = {stop, line: pattern.line, dir: pattern.dir}
    const access = p.access(platform)
    const key = `${stop}|${pattern.dir}|${JSON.stringify(access)}`
    const seen = views.get(key)
    if (seen) {
      if (!seen.lines.includes(pattern.line)) seen.lines.push(pattern.line)
      continue
    }
    const isOpen = reachesStreet(p, platform, p.clock.start)
    const elevators = access.kind === 'elevators' ? [...new Set(Object.values(access.steps).flat())] : []
    views.set(key, {
      stop,
      stopName: s.name,
      lines: [pattern.line],
      dir: pattern.dir,
      toward: pattern.dir === 'N' ? s.north : s.south,
      state: isOpen ? 'open' : access.kind === 'elevators' ? 'cut' : access.kind === 'closed' && access.why === 'unknown' ? 'unknown' : 'none',
      steps: isOpen ? stepsFor(p, platform, p.clock.start) : [],
      out: elevators.filter((no) => p.isOut(no, p.clock.start)).map((no) => elevatorState(p, no)),
    })
  }
  return [...views.values()]
    .map((v) => ({...v, lines: v.lines.sort()}))
    .sort((a, b) => a.lines[0].localeCompare(b.lines[0]) || a.stop.localeCompare(b.stop) || a.dir.localeCompare(b.dir))
}

/** What to do if one elevator on the trip fails: the next best trip, or none. */
export function backupFor(p: Planner, fromId: string, toId: string, elevator: string): TripResult {
  const e = p.equipment.get(elevator)
  const broken: Outage = {complexId: e?.complexId ?? '', equipmentNo: elevator, status: 'active', alternativeRoute: e?.alternativeRoute}
  return planTrip(withOutages(p, [...p.net.outages, broken]), fromId, toId)
}

export type StationState = 'start' | 'reachable' | 'cut' | 'limited' | 'unconfirmed' | 'none'
/** Every station a rider can get to from `fromId`, by the same search that plans trips. */
export function reachableFrom(p: Planner, fromId: string): {states: Map<string, StationState>; reachable: Map<string, number>} {
  const now = search(p, fromId).arrivals
  const usual = search(withOutages(p, []), fromId).arrivals
  const states = new Map<string, StationState>()
  for (const c of p.net.complexes) {
    const id = c.complexId
    states.set(id, id === fromId ? 'start' : c.adaStatus === 'none' ? 'none' : now.has(id) ? 'reachable' : usual.has(id) ? 'cut' : c.adaStatus === 'full' ? 'unconfirmed' : 'limited')
  }
  return {states, reachable: new Map([...now].map(([id, l]) => [id, Math.round(l.minute - p.clock.start)]))}
}

/** Working elevators at the start or at a change of trains whose failure would cut stations off, worst first. */
export function elevatorImpacts(p: Planner, fromId: string): Array<{equipment: EquipmentInfo; lost: string[]}> {
  const {arrivals} = search(p, fromId)
  // Only an elevator on some best trip can matter, and only when nothing else does its job.
  const used = new Set<string>()
  for (const l of arrivals.values()) criticalElevators(describe(p, l)).forEach((c) => c.place.role !== 'end' && used.add(c.elevator.equipmentNo))
  return [...used]
    .flatMap((no) => {
      const equipment = p.equipment.get(no)
      if (!equipment) return []
      const after = search(withOutages(p, [...p.net.outages, {complexId: equipment.complexId, equipmentNo: no, status: 'active'}]), fromId).arrivals
      const lost = [...arrivals.keys()].filter((id) => !after.has(id))
      return lost.length ? [{equipment, lost}] : []
    })
    .sort((a, b) => b.lost.length - a.lost.length || a.equipment.equipmentNo.localeCompare(b.equipment.equipmentNo, 'en', {numeric: true}))
}

// Everything a trip answer needs, worked out once for the trip page and the chat.
import {alertsFor, type ServiceAlert, type TripAlert} from './alerts'
import {nyWhen, recordText} from './format'
import type {Complex, Outage} from './network'
import type {LiveNetwork} from './data'
import {backupFor, createPlanner, criticalElevators, elevatorState, planTrip, platformsAt, tripSummary, type ElevatorState, type PlatformView, type Planner, type TripResult} from './trip'
import {nyClock} from './timetable'
import {stationOption, type StationOption} from './stations'

export type Backup = {
  /** Elevators whose failure leads to this same answer. */
  elevators: Array<{equipmentNo: string; station: string; availability12mo?: number | null}>
  result: TripResult
}
export type NearbyStation = StationOption & {meters: number}
export type TripReport = {
  ok: boolean
  from: StationOption
  to: StationOption
  at: string
  /** The rider picked a time, so links keep it. */
  timed: boolean
  result: TripResult
  backups: Backup[]
  /** Null when the MTA alert feed could not be read. */
  alerts: TripAlert[] | null
  /** Accessible stations near an end of the trip that has no way in. */
  nearby: Array<{near: string; end: 'from' | 'to'; stations: NearbyStation[]}>
  /** Elevators the rider asked to plan around, and lines to leave out. */
  without: string[]
  avoid: string[]
  sourceUpdatedAt: string
  /** The date is past the end of the published timetable, so train times are a guess. */
  outsideTimetable: boolean
}

function metersBetween(a: {lat: number; lng: number}, b: {lat: number; lng: number}): number {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.round(Math.hypot(x, y) * 6_371_000)
}

/** The closest stations with at least one platform a rider can reach now. */
export function nearbyAccessible(p: Planner, complex: Complex, limit = 3): NearbyStation[] {
  const here = complex.location
  if (!here) return []
  return p.net.complexes
    .filter((c) => c.complexId !== complex.complexId && c.location && c.adaStatus !== 'none')
    .map((c) => ({c, meters: metersBetween(here, c.location!)}))
    .sort((a, b) => a.meters - b.meters)
    .filter(({c}) => platformsAt(p, c.complexId).some((x) => x.state === 'open'))
    .slice(0, limit)
    .map(({c, meters}) => ({...stationOption(c), meters}))
}

export type TripQuery = {fromId: string; toId: string; at: Date; timed?: boolean; without?: string[]; avoid?: string[]}

export function tripReport(network: LiveNetwork, alerts: ServiceAlert[] | null, q: TripQuery): TripReport {
  const without = (q.without ?? []).filter((no) => network.equipment.some((e) => e.equipmentNo === no))
  const avoid = q.avoid ?? []
  const outages: Outage[] = [
    ...network.outages,
    ...without.map((equipmentNo): Outage => ({equipmentNo, status: 'active', reason: 'You asked to plan around it', complexId: network.equipment.find((e) => e.equipmentNo === equipmentNo)!.complexId})),
  ]
  const timetable = avoid.length ? {...network.timetable, patterns: network.timetable.patterns.filter((x) => !avoid.includes(x.line))} : network.timetable
  const p = createPlanner({...network, outages, timetable}, q.at)
  const result = planTrip(p, q.fromId, q.toId)

  const backups: Backup[] = []
  if (result.ok) {
    for (const {elevator, place} of criticalElevators(result)) {
      const next = backupFor(p, q.fromId, q.toId, elevator.equipmentNo)
      const entry = {equipmentNo: elevator.equipmentNo, station: place.name, availability12mo: elevator.availability12mo}
      const answer = (r: TripResult): string => (r.ok ? `${tripSummary(r)}|${r.minutes}` : 'none')
      const same = backups.find((b) => answer(b.result) === answer(next))
      if (same) same.elevators.push(entry)
      else backups.push({elevators: [entry], result: next})
    }
  }

  const ends = [{end: 'from' as const, complex: p.complexes.get(q.fromId)!}, {end: 'to' as const, complex: p.complexes.get(q.toId)!}]
  const nearby = result.ok || result.code === 'same-station'
    ? []
    : ends
        .filter(({complex}) => complex.adaStatus === 'none' || !platformsAt(p, complex.complexId).some((x) => x.state === 'open') || (result.code === 'outage' && result.blockedBy.some((b) => b.station === complex.name)))
        .map(({end, complex}) => ({near: complex.name, end, stations: nearbyAccessible(p, complex)}))
        .filter((n) => n.stations.length)

  const {date} = nyClock(q.at)
  return {
    ok: result.ok,
    from: stationOption(ends[0].complex),
    to: stationOption(ends[1].complex),
    at: q.at.toISOString(),
    timed: q.timed ?? false,
    result,
    backups,
    alerts: result.ok ? alerts && alertsFor(result, alerts) : [],
    nearby,
    without,
    avoid,
    sourceUpdatedAt: network.sourceUpdatedAt,
    outsideTimetable: date > network.timetable.validTo,
  }
}

export type StationReport = {
  station: StationOption
  platforms: PlatformView[]
  elevators: Array<ElevatorState & {alternativeRoute?: string; next?: {startsAt?: string; estimatedReturnAt?: string; reason?: string}}>
  nearby: NearbyStation[]
  sourceUpdatedAt: string
}

export function stationReport(network: LiveNetwork, complex: Complex, at: Date): StationReport {
  const p = createPlanner(network, at)
  const platforms = platformsAt(p, complex.complexId)
  return {
    station: stationOption(complex),
    platforms,
    elevators: network.equipment
      .filter((e) => e.complexId === complex.complexId)
      .map((e) => {
        const next = network.outages.filter((o) => o.equipmentNo === e.equipmentNo && o.status === 'upcoming' && Date.parse(o.startsAt ?? '') > at.getTime()).sort((a, b) => a.startsAt!.localeCompare(b.startsAt!))[0]
        return {...elevatorState(p, e.equipmentNo), alternativeRoute: e.alternativeRoute, ...(next && {next: {startsAt: next.startsAt, estimatedReturnAt: next.estimatedReturnAt, reason: next.reason}})}
      })
      .sort((a, b) => Number(b.isOut) - Number(a.isOut) || a.equipmentNo.localeCompare(b.equipmentNo, 'en', {numeric: true})),
    nearby: platforms.some((x) => x.state === 'open') ? [] : nearbyAccessible(p, complex),
    sourceUpdatedAt: network.sourceUpdatedAt,
  }
}

export type OutItem = {
  station: StationOption
  elevator: ElevatorState
  /** Platforms no step-free rider can reach while this elevator is out. */
  closes: PlatformView[]
  startsAt?: string
  alternativeRoute?: string
}
export type OutReport = {closed: OutItem[]; covered: OutItem[]; planned: OutItem[]; working: number; total: number; sourceUpdatedAt: string}

/** Every accessible elevator that is out, split by whether riders have another way in. */
export function outReport(network: LiveNetwork, at: Date, line?: string): OutReport {
  const p = createPlanner(network, at)
  const serves = (o: Outage): boolean => {
    if (!line) return true
    const lines = p.equipment.get(o.equipmentNo)?.lines
    return lines?.length ? lines.includes(line) : Boolean(p.complexes.get(o.complexId)?.lines?.includes(line))
  }
  const item = (o: Outage): OutItem[] => {
    const complex = p.complexes.get(o.complexId)
    if (!complex) return []
    return [{
      station: stationOption(complex),
      elevator: {...elevatorState(p, o.equipmentNo), reason: o.reason, estimatedReturnAt: o.estimatedReturnAt},
      closes: platformsAt(p, o.complexId).filter((x) => x.state === 'cut' && x.out.some((e) => e.equipmentNo === o.equipmentNo)),
      startsAt: o.startsAt,
      alternativeRoute: o.alternativeRoute,
    }]
  }
  const byName = (a: OutItem, b: OutItem): number => a.station.name.localeCompare(b.station.name, 'en', {numeric: true}) || a.elevator.equipmentNo.localeCompare(b.elevator.equipmentNo)
  // The same test as `working`, so a planned outage that has begun is listed and the two numbers agree.
  const out = network.equipment
    .flatMap((e) => p.outage(e.equipmentNo, p.clock.start) ?? [])
    .filter(serves)
    .flatMap(item)
    .sort(byName)
  const soon = at.getTime() + 14 * 864e5
  const inScope = line ? network.equipment.filter((e) => e.lines?.includes(line)) : network.equipment
  return {
    closed: out.filter((i) => i.closes.length),
    covered: out.filter((i) => !i.closes.length),
    planned: network.outages
      .filter((o) => o.status === 'upcoming' && o.startsAt && Date.parse(o.startsAt) > at.getTime() && Date.parse(o.startsAt) < soon && serves(o))
      .sort((a, b) => a.startsAt!.localeCompare(b.startsAt!))
      .flatMap(item)
      .map((i) => ({...i, closes: []})),
    working: inScope.filter((e) => !p.isOut(e.equipmentNo, p.clock.start)).length,
    total: inScope.length,
    sourceUpdatedAt: network.sourceUpdatedAt,
  }
}

const elevatorText = (e: ElevatorState): string => `${e.equipmentNo}${e.availability12mo != null ? ` (worked ${recordText(e)})` : ''}`

/** The trip in words, for the chat model. Times are New York times so the model cannot convert them wrongly. */
export function tripText(r: TripReport): string {
  const head = `${r.from.name} to ${r.to.name}, planned for ${nyWhen(r.at)} New York time. Elevator data from ${nyWhen(r.sourceUpdatedAt)}.`
  if (!r.result.ok) {
    return [
      head,
      `NO TRIP: ${r.result.reason}`,
      ...r.result.blockedBy.map((b) => `${b.startsAt ? `Closes ${nyWhen(b.startsAt)}` : 'Out'}: elevator ${b.equipmentNo} at ${b.station}. Expected back: ${b.estimatedReturnAt ? nyWhen(b.estimatedReturnAt) : 'unknown'}.${b.alternativeRoute ? ` MTA detour: ${b.alternativeRoute}` : ''}`),
      ...r.nearby.map((n) => `Working accessible stations near ${n.near}: ${n.stations.map((s) => `${s.name} (${s.lines.join(' ')})`).join('; ')}.`),
    ].join('\n')
  }
  const t = r.result
  return [
    head,
    `TRIP: ${tripSummary(t)}. About ${t.minutes} minutes, arriving about ${nyWhen(t.arriveAt)}.`,
    ...t.places.map((p) => `${p.role === 'start' ? 'Start' : p.role === 'end' ? 'Get out' : 'Change'} at ${p.name}: ${p.steps.length ? p.steps.map((s) => `elevator ${elevatorText(s.use)}${s.spares.length ? `, spare ${s.spares.map((x) => x.equipmentNo).join(', ')}` : ', no spare'}`).join('; ') : 'no elevator needed'}.`),
    ...r.backups.map((b) => `If ${b.elevators.map((e) => `${e.equipmentNo} (${e.station})`).join(' or ')} fails: ${b.result.ok ? `${tripSummary(b.result)}, about ${b.result.minutes} minutes` : 'no other step-free trip'}.`),
    ...(r.alerts === null ? ['Service alerts could not be read.'] : r.alerts.map((a) => `${a.blocks ? 'WARNING, may break this trip' : 'Service note'}: ${a.type}. ${a.text}`)),
    'The rider sees the full trip, elevators, and backups in a card.',
  ].join('\n')
}

export function stationText(r: StationReport): string {
  const {station, platforms, elevators} = r
  return [
    `${station.name} (${station.lines.join(' ')}), elevator data from ${nyWhen(r.sourceUpdatedAt)} New York time.`,
    ...platforms.map((x) => `${x.lines.join('/')} ${x.toward ?? (x.dir === 'N' ? 'northbound' : 'southbound')}: ${{open: 'step-free now', cut: `closed to step-free riders, out: ${x.out.map((e) => e.equipmentNo).join(', ')}`, none: 'no step-free access', unknown: 'step-free access not confirmed'}[x.state]}.`),
    ...elevators.map((e) => `Elevator ${elevatorText(e)}: ${e.isOut ? `OUT, ${e.reason ?? 'no reason given'}, expected back ${e.estimatedReturnAt ? nyWhen(e.estimatedReturnAt) : 'unknown'}` : 'working'}${e.next?.startsAt ? `; planned outage from ${nyWhen(e.next.startsAt)}` : ''}.`),
    ...(r.nearby.length ? [`Nearest working accessible stations: ${r.nearby.map((s) => s.name).join('; ')}.`] : []),
    'The rider sees this in a card.',
  ].join('\n')
}

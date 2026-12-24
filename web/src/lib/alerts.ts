// MTA service changes that affect a trip: skipped stops, suspensions, reroutes, delays.
// The timetable is what is published in advance, so without these a trip can look fine on a day the train skips the stop.
import type {Dir} from './timetable'
import type {Trip} from './trip'

const FEED = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fsubway-alerts.json'

export type ServiceAlert = {
  id: string
  /** The MTA's own label, e.g. "Stops Skipped". */
  type: string
  text: string
  periods: Array<{start: number; end: number}>
  affects: Array<{route?: string; stop?: string; dir?: Dir}>
}
/** `blocks`: the train may not run or may not stop where the rider needs it. */
export type TripAlert = {id: string; type: string; text: string; line: string; blocks: boolean}

type RawEntity = {
  id?: string
  alert?: {
    active_period?: Array<{start?: number; end?: number}>
    informed_entity?: Array<{route_id?: string; stop_id?: string; direction_id?: number}>
    header_text?: {translation?: Array<{language?: string; text?: string}>}
    'transit_realtime.mercury_alert'?: {alert_type?: string}
  }
}

/** Express variants run on the line riders know: 6X is the 6. */
const baseRoute = (r: string): string => r.replace(/^([67F])X$/, '$1')

export function readAlerts(feed: unknown): ServiceAlert[] {
  const entities = (feed as {entity?: RawEntity[]} | null)?.entity
  if (!Array.isArray(entities)) throw new Error('Unexpected MTA alert feed')
  return entities.flatMap(({id, alert}) => {
    const type = alert?.['transit_realtime.mercury_alert']?.alert_type?.replace(/^Planned - /, '')
    const text = alert?.header_text?.translation?.find((t) => t.language === 'en')?.text?.trim()
    // Station notices are about entrances and elevators, which StepFree reads from the elevator feed.
    if (!id || !type || !text || type === 'Station Notice') return []
    return [{
      id,
      type,
      text,
      periods: (alert?.active_period ?? []).map((p) => ({start: (p.start ?? 0) * 1000, end: p.end ? p.end * 1000 : Infinity})),
      affects: (alert?.informed_entity ?? []).map((e) => ({
        ...(e.route_id && {route: baseRoute(e.route_id)}),
        ...(e.stop_id && {stop: e.stop_id}),
        ...(e.direction_id !== undefined && {dir: e.direction_id === 0 ? ('N' as const) : ('S' as const)}),
      })),
    }]
  })
}

/** Alerts for the trains, stops, and times on this trip. The ones that can break it come first. */
export function alertsFor(trip: Trip, alerts: ServiceAlert[]): TripAlert[] {
  const found = new Map<string, TripAlert>()
  for (const leg of trip.legs) {
    const [from, to] = [Date.parse(leg.departAt), Date.parse(leg.arriveAt)]
    const ends = [leg.from.stop, leg.to.stop]
    for (const a of alerts) {
      if (found.get(a.id)?.blocks || !a.periods.some((p) => p.start <= to && p.end >= from)) continue
      const hits = a.affects.filter((e) => e.route === baseRoute(leg.route) && (!e.dir || e.dir === leg.dir) && (!e.stop || leg.stopIds.includes(e.stop)))
      if (!hits.length) continue
      const atEnds = hits.some((e) => e.stop && ends.includes(e.stop))
      const skipped = /skipped/i.test(a.type)
      // A stop the train passes through anyway makes no difference to this rider.
      if (skipped && !atEnds) continue
      found.set(a.id, {id: a.id, type: a.type, text: a.text, line: leg.line, blocks: skipped || /suspended|no scheduled service/i.test(a.type)})
    }
  }
  return [...found.values()].sort((a, b) => Number(b.blocks) - Number(a.blocks))
}

/** Null when the feed cannot be read, so the page can say so instead of implying there are no changes. */
export async function loadAlerts(): Promise<ServiceAlert[] | null> {
  try {
    const res = await fetch(FEED, {next: {revalidate: 60}, signal: AbortSignal.timeout(4000)})
    if (!res.ok) throw new Error(`MTA alerts ${res.status}`)
    return readAlerts(await res.json())
  } catch (err) {
    console.error('service alerts unavailable:', err instanceof Error ? err.message : err)
    return null
  }
}

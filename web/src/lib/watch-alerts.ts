// Which outages break a watched trip. The trip planner decides, so a street elevator counts, and an elevator with a
// working spare next to it does not. Relative imports only: ingest/notify.ts runs this without the web app.
import type {Complex, Network} from './network'
import {cleanStationName} from './stations'
import {createPlanner, criticalElevators, planTrip, withOutages, type Planner, type TripResult} from './trip'
import type {AlertOutage} from './watch'

/** `next` is the best trip while the elevator is out. */
export type BrokenTrip = {outage: AlertOutage; next: TripResult}

/** A watch keeps the station names from sign-up. Trip links carry the name, so a renamed station needs its current one. */
export function withCurrentNames<T extends {fromId: string; toId: string; fromName: string; toName: string}>(w: T, complexes: Pick<Complex, 'complexId' | 'name'>[]): T {
  const nameOf = (id: string, saved: string): string => {
    const now = complexes.find((c) => c.complexId === id)?.name
    return now ? cleanStationName(now) : saved
  }
  return {...w, fromName: nameOf(w.fromId, w.fromName), toName: nameOf(w.toId, w.toName)}
}

/** Midday in New York on the day of `now`: when most trains run, whatever hour the alert job happens to run. */
const midday = (now: Date): Date => new Date(`${now.toISOString().slice(0, 10)}T17:00:00Z`)

/** Returns a function so one run can check many watches without indexing the network again. */
export function tripBreaker(net: Network, now: Date = new Date()): (w: {fromId: string; toId: string}, outages: AlertOutage[]) => BrokenTrip[] {
  const planners = new Map<string, Planner>()
  const plannerAt = (at: Date): Planner => {
    const k = at.toISOString()
    const p = planners.get(k) ?? createPlanner(net, at)
    planners.set(k, p)
    return p
  }
  return ({fromId, toId}, outages) =>
    outages.flatMap((outage) => {
      const p = plannerAt(outage.status === 'upcoming' && outage.startsAt ? new Date(outage.startsAt) : midday(now))
      const others = planTrip(withOutages(p, net.outages.filter((o) => o.equipmentNo !== outage.equipmentNo)), fromId, toId)
      // When something else blocks the trip too, judge this elevator against the trip on a normal day.
      const usual = others.ok ? others : planTrip(withOutages(p, []), fromId, toId)
      if (!usual.ok || !criticalElevators(usual).some((c) => c.elevator.equipmentNo === outage.equipmentNo)) return []
      return [{outage, next: planTrip(p, fromId, toId)}]
    })
}

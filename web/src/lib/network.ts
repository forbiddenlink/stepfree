import type {Timetable} from './timetable'

export type Complex = {
  complexId: string
  name: string
  adaStatus?: 'full' | 'partial' | 'none'
  borough?: string
  lines?: string[]
  /** Names of the stations inside the complex, e.g. "Atlantic Av-Barclays Ctr" in "Atlantic Av/Pacific St". */
  stopNames?: string[]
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
  availability12mo?: number | null
  /** Months with data in the 12 behind `availability12mo`, and the last of the 12. */
  recordMonths?: number | null
  recordTo?: string | null
  alternativeRoute?: string
}
export type Network = {complexes: Complex[]; outages: Outage[]; equipment: EquipmentInfo[]; timetable: Timetable}

/** An elevator counts as out at `at` if active now, or scheduled to be out at that time. */
export function isOutAt(o: Outage, at: Date): boolean {
  if (o.status === 'resolved') return false
  // An estimated return is not evidence of repair; only ingestion can resolve an outage.
  if (o.status === 'active') return true
  const start = o.startsAt ? Date.parse(o.startsAt) : -Infinity
  const end = o.estimatedReturnAt ? Date.parse(o.estimatedReturnAt) : Infinity
  const t = at.getTime()
  return t >= start && t < end
}

/** Treat an elevator as broken, for "what if" questions. */
export const asOutage = (e: EquipmentInfo): Outage => ({complexId: e.complexId, equipmentNo: e.equipmentNo, status: 'active', isRedundant: e.isRedundant})

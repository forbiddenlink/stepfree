import {unstable_cache} from 'next/cache'
import {createClient} from '@sanity/client'
import {REFUSE_AFTER_MS, FUTURE_TOLERANCE_MS} from './freshness'
import type {Complex, EquipmentInfo, Network, Outage} from './network'
import {COMPLEX_QUERY, EQUIPMENT_QUERY, OUTAGE_QUERY} from './queries'
import {schedule} from './schedule'
import {cleanStationName} from './stations'

// Public dataset: anonymous reads. Bypass the CDN for current outage status.
export const sanity = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ?? '19mt1buh',
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET ?? 'production',
  apiVersion: '2026-09-01',
  useCdn: false,
  perspective: 'published',
})

// Last successful ingest run; falls back to the newest outage sighting for runs before the record existed.
export const OUTAGE_INGEST_QUERY =
  'coalesce(*[_id == "ingestrun-outages"][0].finishedAt, *[_type == "outage" && defined(lastSeenAt)] | order(lastSeenAt desc)[0].lastSeenAt)'

/** The network plus when its outage data was read and last confirmed by the MTA feed. */
export type LiveNetwork = Network & {fetchedAt: string; sourceUpdatedAt: string}

export async function loadNetwork(): Promise<LiveNetwork> {
  const [complexes, outages, equipment, sourceUpdatedAt] = await Promise.all([
    sanity.fetch<Complex[]>(COMPLEX_QUERY),
    sanity.fetch<Outage[]>(OUTAGE_QUERY),
    // No catch: without elevator data every route would look impossible, which is a failure, not an answer.
    sanity.fetch<EquipmentInfo[]>(EQUIPMENT_QUERY),
    sanity.fetch<string | null>(OUTAGE_INGEST_QUERY),
  ])
  const age = sourceUpdatedAt ? Date.now() - Date.parse(sourceUpdatedAt) : NaN
  if (!Number.isFinite(age) || age > REFUSE_AFTER_MS || age < -FUTURE_TOLERANCE_MS) {
    throw new Error('Current outage data is unavailable or more than an hour old. Check mta.info/elevators before planning a trip.')
  }
  return {complexes: complexes.map((c) => ({...c, name: cleanStationName(c.name)})), outages, equipment: equipment ?? [], timetable: schedule, fetchedAt: new Date().toISOString(), sourceUpdatedAt: sourceUpdatedAt!}
}

/** Stations without live data, for lists and search. */
export const loadStations = unstable_cache(
  async (): Promise<Complex[]> => (await sanity.fetch<Complex[]>(COMPLEX_QUERY)).map((c) => ({...c, name: cleanStationName(c.name)})),
  ['stations'],
  {revalidate: 86400},
)

export type Month = {month: string; availability24h?: number; unscheduledOutages?: number; entrapments?: number}
/** Up to 12 months of MTA availability figures per elevator at one station. */
export async function loadHistory(complexId: string): Promise<Record<string, Month[]>> {
  const rows = await sanity.fetch<Array<{equipmentNo: string; history?: Month[]}>>(
    `*[_type == "equipment" && kind == "elevator" && isAda == true && complex->complexId == $complexId]{
      equipmentNo, "history": history[]{month, availability24h, unscheduledOutages, entrapments}
    }`,
    {complexId},
  )
  return Object.fromEntries(rows.map((r) => [r.equipmentNo, [...(r.history ?? [])].sort((a, b) => a.month.localeCompare(b.month)).slice(-12)]))
}

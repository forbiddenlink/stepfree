import {unstable_cache} from 'next/cache'
import {createClient} from '@sanity/client'
import {REFUSE_AFTER_MS, FUTURE_TOLERANCE_MS} from './freshness'
import type {Complex, EquipmentInfo, Network, Outage} from './network'
import {COMPLEX_QUERY, EQUIPMENT_QUERY, OUTAGE_QUERY} from './queries'
import {schedule} from './schedule'
import {cleanStationName} from './stations'

const connection = {
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ?? '19mt1buh',
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET ?? 'production',
  apiVersion: '2026-09-01',
  perspective: 'published',
} as const

// Public dataset: anonymous reads. Bypass the CDN for current outage status.
export const sanity = createClient({...connection, useCdn: false})
// Stations, elevators and their history change rarely. The CDN has its own, larger quota, so these
// stay available when the live API's quota runs out.
const sanityCdn = createClient({...connection, useCdn: true})

// Last successful ingest run; falls back to the newest outage sighting for runs before the record existed.
export const OUTAGE_INGEST_QUERY =
  'coalesce(*[_id == "ingestrun-outages"][0].finishedAt, *[_type == "outage" && defined(lastSeenAt)] | order(lastSeenAt desc)[0].lastSeenAt)'

/** The network plus when its outage data was read and last confirmed by the MTA feed. */
export type LiveNetwork = Network & {fetchedAt: string; sourceUpdatedAt: string}

type Snapshot = {complexes: Complex[]; outages: Outage[]; equipment: EquipmentInfo[]; sourceUpdatedAt: string | null; fetchedAt: string}

async function fetchSnapshot(): Promise<Snapshot> {
  const [complexes, outages, equipment, sourceUpdatedAt] = await Promise.all([
    sanityCdn.fetch<Complex[]>(COMPLEX_QUERY),
    sanity.fetch<Outage[]>(OUTAGE_QUERY),
    // No catch: without elevator data every route would look impossible, which is a failure, not an answer.
    sanityCdn.fetch<EquipmentInfo[]>(EQUIPMENT_QUERY),
    sanity.fetch<string | null>(OUTAGE_INGEST_QUERY),
  ])
  return {complexes, outages, equipment, sourceUpdatedAt, fetchedAt: new Date().toISOString()}
}

// Shared by every visitor. The feed is read every 15 minutes, and one read per page view lets a
// crawler use up the month's Sanity requests, which stops the ingest and takes the site down.
const cachedSnapshot = unstable_cache(fetchSnapshot, ['network-snapshot'], {revalidate: 300})

// Next serves an expired entry while it refreshes, so the first visitor after a quiet spell could get
// outages from hours ago. Past this age, read the data directly instead.
const SNAPSHOT_MAX_AGE_MS = 10 * 60_000

export async function loadNetwork(): Promise<LiveNetwork> {
  let snapshot = await cachedSnapshot()
  if (Date.now() - Date.parse(snapshot.fetchedAt) > SNAPSHOT_MAX_AGE_MS) snapshot = await fetchSnapshot()
  const {complexes, outages, equipment, sourceUpdatedAt, fetchedAt} = snapshot
  const age = sourceUpdatedAt ? Date.now() - Date.parse(sourceUpdatedAt) : NaN
  if (!Number.isFinite(age) || age > REFUSE_AFTER_MS || age < -FUTURE_TOLERANCE_MS) {
    throw new Error('Current outage data is unavailable or more than an hour old. Check mta.info/elevators before planning a trip.')
  }
  return {complexes: complexes.map((c) => ({...c, name: cleanStationName(c.name)})), outages, equipment: equipment ?? [], timetable: schedule, fetchedAt, sourceUpdatedAt: sourceUpdatedAt!}
}

/** Stations without live data, for lists and search. */
export const loadStations = unstable_cache(
  async (): Promise<Complex[]> => (await sanityCdn.fetch<Complex[]>(COMPLEX_QUERY)).map((c) => ({...c, name: cleanStationName(c.name)})),
  ['stations'],
  {revalidate: 86400},
)

export type Month = {month: string; availability24h?: number; unscheduledOutages?: number; entrapments?: number}
/** Up to 12 months of MTA availability figures per elevator at one station. Published monthly, so a day-old copy is current. */
export const loadHistory = unstable_cache(async (complexId: string): Promise<Record<string, Month[]>> => {
  const rows = await sanityCdn.fetch<Array<{equipmentNo: string; history?: Month[]}>>(
    `*[_type == "equipment" && kind == "elevator" && isAda == true && complex->complexId == $complexId]{
      equipmentNo, "history": history[]{month, availability24h, unscheduledOutages, entrapments}
    }`,
    {complexId},
  )
  return Object.fromEntries(rows.map((r) => [r.equipmentNo, [...(r.history ?? [])].sort((a, b) => a.month.localeCompare(b.month)).slice(-12)]))
}, ['station-history'], {revalidate: 86400})

// Emails riders when an elevator their watched trip cannot do without goes out, and when it is back.
// Runs right after ingest/outages.ts on the same 15-minute schedule.
//
// Idempotent by design: each watch row records the outage ids it has already been told about, and
// the Resend idempotency key covers the gap if a send succeeds but the patch after it fails.
// Pass --dry-run to print what would be sent without sending or writing.
import {readFileSync} from 'node:fs'
import {sanity} from './lib'
import type {Complex, EquipmentInfo, Outage} from '../web/src/lib/network'
import {COMPLEX_QUERY, EQUIPMENT_QUERY, OUTAGE_QUERY} from '../web/src/lib/queries'
import {cleanStationName} from '../web/src/lib/stations'
import {readTimetable} from '../web/src/lib/timetable'
import {alertEmail, backInServiceEmail, sendEmail, sha256, watchLink, type AlertOutage} from '../web/src/lib/watch'
import {tripBreaker, withCurrentNames} from '../web/src/lib/watch-alerts'
import {getWatchDb, listActiveWatches, setNotified} from '../web/src/lib/watch-store'

const MAX_EMAILS_PER_RUN = 50 // a feed glitch that "breaks" every elevator must not become a mass mailing

// Active outages, plus planned ones starting within a day. The trip planner decides which ones matter to a trip.
const OUTAGES = `*[_type == "outage" && equipment->isAda && equipment->kind == "elevator"
  && (status == "active" || (status == "upcoming" && dateTime(startsAt) < dateTime(now()) + 60*60*24))]{
  _id, status, startsAt, estimatedReturnAt, reason,
  "equipmentNo": equipment->equipmentNo,
  "serving": equipment->serving,
  "alternativeRoute": equipment->alternativeRoute,
  "complexId": equipment->complex->complexId,
  "stationName": equipment->complex->name
}`

// Outages a rider was told about that ended recently. Older ones are dropped without an email.
const FIXED = `*[_type == "outage" && status == "resolved" && _id in $ids && dateTime(resolvedAt) > dateTime(now()) - 60*60*24]{
  _id, "equipmentNo": equipment->equipmentNo, "serving": equipment->serving, "stationName": equipment->complex->name
}`
type Fixed = {_id: string; equipmentNo: string; serving?: string; stationName: string}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run')
  const db = getWatchDb()
  if (!db) {
    // Fail closed: with no watch storage there is nobody to alert. Not an error, so the schedule stays green.
    console.warn('DATABASE_URL is not set; skipping alerts')
    return
  }
  const active = await listActiveWatches(db)
  if (!active.length) {
    console.log('no active watches')
    return
  }
  const client = sanity()
  const told = [...new Set(active.flatMap((w) => w.notified ?? []))]
  const [found, openIds, fixed, complexes, equipment, allOutages] = await Promise.all([
    client.fetch<AlertOutage[]>(OUTAGES),
    client.fetch<string[]>('*[_type == "outage" && status in ["active", "upcoming"]]._id').then((ids) => new Set(ids)),
    client.fetch<Fixed[]>(FIXED, {ids: told}),
    client.fetch<Complex[]>(COMPLEX_QUERY),
    client.fetch<EquipmentInfo[]>(EQUIPMENT_QUERY),
    client.fetch<Outage[]>(OUTAGE_QUERY),
  ])
  const named = <T extends {stationName: string}>(o: T): T => ({...o, stationName: cleanStationName(o.stationName)})
  const outages = found.map(named)
  const timetable = readTimetable(JSON.parse(readFileSync(new URL('../web/src/data/schedule.json', import.meta.url), 'utf8')))
  const broken = tripBreaker({complexes, equipment, outages: allOutages, timetable})

  let sent = 0
  let failed = 0
  for (const w of active) {
    const known = new Set(w.notified ?? [])
    const hits = broken(w, outages.filter((o) => !known.has(o._id)))
    const back = fixed.filter((f) => known.has(f._id)).map(named)
    const closed = [...known].filter((id) => !openIds.has(id))
    if (!hits.length && !closed.length) continue
    if ((hits.length || back.length) && sent + failed >= MAX_EMAILS_PER_RUN) {
      console.warn(`email cap ${MAX_EMAILS_PER_RUN} reached; remaining watches wait for the next run`)
      break
    }
    console.log(`${w.id}: ${hits.length} new outage(s), ${back.length} back in service ${dryRun ? '(dry run)' : ''}`)
    if (dryRun) continue
    const key = (ids: string[]): string => `${w.id}-${sha256([...ids].sort().join(',')).slice(0, 16)}`
    const stop = watchLink('stop', w.stopToken)
    const rider = withCurrentNames(w, complexes)
    const ids = hits.map((h) => h.outage._id)
    // One rejected address must not stop the alerts for everyone after it.
    try {
      if (hits.length) {
        await sendEmail(w.email, alertEmail(rider, hits), `alert-${key(ids)}`, stop)
        sent++
        // Saved before the next send, so a failure there cannot repeat this alert.
        await setNotified(db, w.id, [...known, ...ids])
      }
      if (back.length) {
        await sendEmail(w.email, backInServiceEmail(rider, back), `back-${key(back.map((f) => f._id))}`, stop)
        sent++
      }
      // Drop ids for outages that have closed so the list stays small; keep the new ones.
      if (closed.length) await setNotified(db, w.id, [...[...known].filter((id) => openIds.has(id)), ...ids])
    } catch (err) {
      failed++
      console.error(`${w.id}: ${err instanceof Error ? err.message : err}`)
    }
  }
  console.log(`watches ${active.length}, open outages ${outages.length}, emails ${dryRun ? 'skipped (dry run)' : sent}, failed ${failed}`)
  if (failed) process.exitCode = 1 // keep the scheduled run red so a mail outage is noticed
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})

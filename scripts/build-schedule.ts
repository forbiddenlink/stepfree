// Builds the two committed files the planner and the map read:
//   web/src/data/schedule.json  stopping patterns with every scheduled departure, plus stop facts
//   web/src/data/shapes.json    simplified track shapes for the map
//
// Run it when the MTA publishes a new timetable:
//   curl -o gtfs.zip https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip && unzip gtfs.zip -d gtfs
//   curl -o stations.json 'https://data.ny.gov/resource/39hk-dx4f.json?$limit=1000'
//   pnpm exec tsx scripts/build-schedule.ts gtfs stations.json
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

const [gtfsDir, stationsFile] = process.argv.slice(2)
if (!gtfsDir || !stationsFile) throw new Error('Usage: build-schedule.ts <gtfs directory> <stations.json>')

type Row = Record<string, string>
function* csv(name: string): Generator<Row> {
  const lines = readFileSync(join(gtfsDir, name), 'utf8').split(/\r?\n/)
  const head = lines[0].replace(/^\uFEFF/, '').split(',')
  for (const line of lines.slice(1)) {
    if (!line) continue
    const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, ''))
    yield Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']))
  }
}

/** GTFS route ids to the bullets riders see. */
const lineOf = (route: string): string => ({GS: 'S', FS: 'S', H: 'S', SI: 'SIR'})[route] ?? route.replace(/X$/, '')
const minutes = (t: string): number => {
  const [h, m, s] = t.split(':').map(Number)
  return h * 60 + m + s / 60
}
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const DAYS = ['Weekday', 'Saturday', 'Sunday'] as const

const calendar = [...csv('calendar.txt')]
for (const c of calendar) if (!DAYS.includes(c.service_id as never)) throw new Error(`Unknown service "${c.service_id}": teach this script about it first.`)
const holidays: Record<string, string> = {}
for (const d of csv('calendar_dates.txt')) if (d.exception_type === '1') holidays[d.date] = d.service_id

const trips = new Map([...csv('trips.txt')].map((t) => [t.trip_id, t]))
const calls = new Map<string, {stop: string; seq: number; at: number}[]>()
for (const s of csv('stop_times.txt')) {
  const list = calls.get(s.trip_id) ?? []
  list.push({stop: s.stop_id, seq: Number(s.stop_sequence), at: minutes(s.departure_time)})
  calls.set(s.trip_id, list)
}

type Group = {route: string; dir: string; stops: string[]; gaps: number[][]; departures: Record<string, number[]>}
const groups = new Map<string, Group>()
for (const [id, list] of calls) {
  const trip = trips.get(id)!
  list.sort((a, b) => a.seq - b.seq)
  const stops = list.map((c) => c.stop.slice(0, -1))
  const dir = list[0].stop.slice(-1)
  const key = `${trip.route_id}|${dir}|${stops.join(',')}`
  const g = groups.get(key) ?? {route: trip.route_id, dir, stops, gaps: stops.map(() => []), departures: {}}
  list.forEach((c, i) => g.gaps[i].push(c.at - list[0].at))
  ;(g.departures[trip.service_id] ??= []).push(Math.round(list[0].at))
  groups.set(key, g)
}

/** First value, then the gap to each next one: a third of the size of plain minutes. */
const delta = (xs: number[] = []): number[] => [...xs].sort((a, b) => a - b).map((x, i, all) => (i ? x - all[i - 1] : x))
const patterns = [...groups.values()]
  .map((g) => ({
    line: lineOf(g.route),
    route: g.route,
    dir: g.dir,
    stops: g.stops,
    mins: g.gaps.map((xs) => Math.round(median(xs) * 2) / 2),
    departures: DAYS.map((d) => delta(g.departures[d])),
  }))
  .sort((a, b) => a.route.localeCompare(b.route) || a.dir.localeCompare(b.dir) || b.stops.length - a.stops.length)

const stations = JSON.parse(readFileSync(stationsFile, 'utf8')) as Row[]
const label = (s?: string): string | undefined => (s && s !== 'NaN' && !/^last stop$/i.test(s) ? s : undefined)
const stops = Object.fromEntries(
  stations.map((s) => [
    s.gtfs_stop_id,
    {
      complex: s.complex_id,
      name: s.stop_name,
      lines: s.daytime_routes.split(' '),
      structure: s.structure,
      borough: s.borough,
      north: label(s.north_direction_label),
      south: label(s.south_direction_label),
      ada: [Number(s.ada_northbound) > 0, Number(s.ada_southbound) > 0],
      note: label(s.ada_notes),
    },
  ]),
)
for (const p of patterns) for (const s of p.stops) if (!stops[s]) throw new Error(`Stop ${s} is missing from the stations file.`)

const iso = (d: string): string => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`
const out = {
  validFrom: iso(calendar.map((c) => c.start_date).sort()[0]),
  validTo: iso(calendar.map((c) => c.end_date).sort().at(-1)!),
  holidays: Object.fromEntries(Object.entries(holidays).map(([d, s]) => [iso(d), s])),
  stops,
  patterns,
}
writeFileSync('web/src/data/schedule.json', JSON.stringify(out) + '\n')

// Shapes: the longest shape per route is enough to draw a line, plus any other shape that reaches a new stop.
type Point = [number, number]
const shapes = new Map<string, Point[]>()
for (const p of csv('shapes.txt')) {
  const list = shapes.get(p.shape_id) ?? []
  list.push([Number(p.shape_pt_lon), Number(p.shape_pt_lat)])
  shapes.set(p.shape_id, list)
}
/** Douglas-Peucker with longitude scaled to New York's latitude. Tolerance is about 20 m. */
function simplify(pts: Point[], tol = 0.0002): Point[] {
  if (pts.length < 3) return pts
  const [a, b] = [pts[0], pts.at(-1)!]
  const [dx, dy] = [(b[0] - a[0]) * 0.76, b[1] - a[1]]
  const len = Math.hypot(dx, dy)
  let far = 0
  let at = 0
  pts.forEach((p, i) => {
    const [px, py] = [(p[0] - a[0]) * 0.76, p[1] - a[1]]
    const d = len ? Math.abs(px * dy - py * dx) / len : Math.hypot(px, py)
    if (d > far) [far, at] = [d, i]
  })
  return far <= tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)]
}
const byRoute = new Map<string, Map<string, {stops: string[]; count: number}>>()
for (const t of trips.values()) {
  if (!t.shape_id || !shapes.has(t.shape_id)) continue
  const m = byRoute.get(t.route_id) ?? new Map()
  const cur = m.get(t.shape_id) ?? {stops: calls.get(t.trip_id)!.map((c) => c.stop.slice(0, -1)), count: 0}
  cur.count++
  m.set(t.shape_id, cur)
  byRoute.set(t.route_id, m)
}
const lines: {line: string; route: string; points: Point[]}[] = []
for (const [route, m] of byRoute) {
  if (route.endsWith('X')) continue
  const seen = new Set<string>()
  for (const [id, s] of [...m].filter(([, s]) => s.count >= 5).sort((a, b) => b[1].stops.length - a[1].stops.length)) {
    if (s.stops.filter((x) => !seen.has(x)).length < (seen.size ? 1 : 0)) continue
    s.stops.forEach((x) => seen.add(x))
    lines.push({line: lineOf(route), route, points: simplify(shapes.get(id)!).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])})
  }
}
writeFileSync('web/src/data/shapes.json', JSON.stringify(lines) + '\n')
console.log(`${patterns.length} patterns, ${trips.size} trips, ${Object.keys(stops).length} stops, ${lines.length} shapes, valid ${out.validFrom} to ${out.validTo}`)

// The published MTA timetable: which trains stop where, in which direction, and when.
// Data comes from scripts/build-schedule.ts. Import `schedule` on the server only; it is about 200 KB.
export type Dir = 'N' | 'S'
export type Stop = {
  complex: string
  name: string
  lines: string[]
  structure: string
  borough: string
  north?: string
  south?: string
  /** Step-free access for [northbound, southbound] trains, per the MTA. */
  ada: boolean[]
  note?: string
}
export type Pattern = {
  line: string
  route: string
  dir: Dir
  stops: string[]
  /** Median minutes from the first stop. */
  mins: number[]
  /** First-stop departures in minutes after midnight, for weekday, Saturday, and Sunday. Can pass 24:00. */
  departures: number[][]
}
export type Timetable = {
  validFrom: string
  validTo: string
  /** Dates that run another day's service, e.g. Christmas on the Sunday timetable. */
  holidays: Record<string, string>
  stops: Record<string, Stop>
  patterns: Pattern[]
}

/** Undo the gap encoding used to keep the file small. */
export function readTimetable(raw: unknown): Timetable {
  const t = raw as Timetable
  return {
    ...t,
    patterns: t.patterns.map((p) => ({
      ...p,
      departures: p.departures.map((gaps) => {
        let sum = 0
        return gaps.map((g) => (sum += g))
      }),
    })),
  }
}

const DAYS = ['Weekday', 'Saturday', 'Sunday']
const nyParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** New York calendar date and minutes after midnight. */
export function nyClock(at: Date): {date: string; minute: number} {
  const p = Object.fromEntries(nyParts.formatToParts(at).map((x) => [x.type, x.value]))
  return {date: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute)}
}

function serviceDay(date: string, t: Timetable): number {
  const named = t.holidays[date]
  if (named) return DAYS.indexOf(named)
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  return day === 0 ? 2 : day === 6 ? 1 : 0
}
const shiftDate = (date: string, days: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + days * 864e5).toISOString().slice(0, 10)

/** Service day for yesterday, today, and tomorrow, so a trip can cross midnight. */
export type Clock = {start: number; days: [number, number, number]}
export function clockFor(at: Date, t: Timetable): Clock {
  const {date, minute} = nyClock(at)
  return {start: minute, days: [-1, 0, 1].map((d) => serviceDay(shiftDate(date, d), t)) as Clock['days']}
}

/** Nobody waits longer than this for a train; past it, the line is not running. */
export const MAX_WAIT = 45

/** Minutes after today's midnight of the next departure from stop `i` at or after `minute`. */
export function nextDeparture(p: Pattern, i: number, minute: number, clock: Clock): number | undefined {
  let best: number | undefined
  clock.days.forEach((day, k) => {
    const offset = (k - 1) * 1440 + p.mins[i]
    const list = p.departures[day]
    let lo = 0
    let hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (list[mid] + offset < minute) lo = mid + 1
      else hi = mid
    }
    if (lo < list.length) {
      const t = list[lo] + offset
      if (t - minute <= MAX_WAIT && (best === undefined || t < best)) best = t
    }
  })
  return best
}

/** Trains from stop `i` in the hour from `minute`. */
export function trainsPerHour(p: Pattern, i: number, minute: number, clock: Clock): number {
  return clock.days.reduce((n, day, k) => {
    const offset = (k - 1) * 1440 + p.mins[i]
    return n + p.departures[day].filter((d) => d + offset >= minute && d + offset < minute + 60).length
  }, 0)
}

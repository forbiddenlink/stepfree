// Every time a rider sees is New York time, whatever the server or phone is set to.
import {nyClock} from './timetable'

const NY = 'America/New_York'
const day = (d: Date): string => d.toLocaleDateString('en-CA', {timeZone: NY})

/** "4:05 PM" */
export const nyTime = (iso: string): string => new Date(iso).toLocaleTimeString('en-US', {timeZone: NY, hour: 'numeric', minute: '2-digit'})

/** "Dec 24, 4:05 PM", with the year only when it is not this year. */
export function nyDateTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  const year = day(d).slice(0, 4) !== day(now).slice(0, 4)
  return `${d.toLocaleDateString('en-US', {timeZone: NY, month: 'short', day: 'numeric', ...(year && {year: 'numeric'})})}, ${nyTime(iso)}`
}

const UTC_TIME = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})(?!\w)/g

/** Rewrites every full timestamp inside a value as New York time. Plain dates have no time zone, so they stay as they are. */
export function withNyTimes(value: unknown, now: Date = new Date()): unknown {
  if (typeof value === 'string') return value.replace(UTC_TIME, (iso) => (Number.isNaN(Date.parse(iso)) ? iso : nyDateTime(iso, now)))
  if (Array.isArray(value)) return value.map((v) => withNyTimes(v, now))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withNyTimes(v, now)]))
  return value
}

/** The time alone when it is today, otherwise the date too. */
export const nyWhen = (iso: string, now: Date = new Date()): string => (day(new Date(iso)) === day(now) ? nyTime(iso) : nyDateTime(iso, now))

/** 0.984 is "98%". Never rounds up to 100% for an elevator that was out. */
export const percent = (x: number): string => `${x < 1 ? Math.min(99, Math.round(x * 100)) : 100}%`

/** "98% of the 12 months to July 2026". Names the months, because the MTA publishes late and leaves some blank. */
export function recordText(e: {availability12mo?: number | null; recordMonths?: number | null; recordTo?: string | null}): string | null {
  if (e.availability12mo == null) return null
  if (!e.recordTo) return `${percent(e.availability12mo)} of the MTA's 12-month record`
  const to = new Date(`${e.recordTo.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', {month: 'long', year: 'numeric', timeZone: 'UTC'})
  const partial = e.recordMonths != null && e.recordMonths < 12
  return `${percent(e.availability12mo)} of the ${partial ? `${plural(e.recordMonths!, 'month')} on record in the year` : '12 months'} to ${to}`
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

const pad = (n: number): string => String(n).padStart(2, '0')
/** The value a `datetime-local` field needs: "2026-12-24T16:05" in New York. */
export function toNyLocal(at: Date): string {
  const {date, minute} = nyClock(at)
  return `${date}T${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`
}

/** Reads that value back. Null when it is not a real date and time. */
export function fromNyLocal(value: string): Date | null {
  const wall = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? Date.parse(`${value}:00Z`) : NaN
  if (Number.isNaN(wall)) return null
  // New York is four or five hours behind; try the offset at that moment, then again in case it straddles a clock change.
  let at = wall
  for (let i = 0; i < 2; i++) at += wall - Date.parse(`${toNyLocal(new Date(at))}:00Z`)
  // A time the clock skips, or a date like February 29 in a common year, reads back as a different time.
  const result = new Date(at)
  return toNyLocal(result) === value ? result : null
}

// How old the last successful outage ingest may be before the site says so, and before it refuses to plan.
export const AMBER_AFTER_MS = 30 * 60_000
export const REFUSE_AFTER_MS = 60 * 60_000
// A timestamp this far in the future means a clock or data fault, not a fresh run.
export const FUTURE_TOLERANCE_MS = 5 * 60_000

export type FeedFreshness =
  | {state: 'fresh'; minutes: number}
  | {state: 'amber'; minutes: number}
  | {state: 'refused'; minutes: number}
  | {state: 'unknown'}

/** Classify the last successful outage ingest. Under 30 min fresh, 30 to 60 min amber, over 60 min refused. */
export function feedFreshness(finishedAt: string | null | undefined, now: number): FeedFreshness {
  const age = finishedAt ? now - Date.parse(finishedAt) : NaN
  if (!Number.isFinite(age) || age < -FUTURE_TOLERANCE_MS) return {state: 'unknown'}
  const minutes = Math.max(0, Math.floor(age / 60_000))
  if (age > REFUSE_AFTER_MS) return {state: 'refused', minutes}
  if (age >= AMBER_AFTER_MS) return {state: 'amber', minutes}
  return {state: 'fresh', minutes}
}

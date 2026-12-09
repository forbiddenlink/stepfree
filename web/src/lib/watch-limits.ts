// Confirmation-email limits for watch sign-up. Dependency-free so ingest/notify.ts can import it.

const HOUR = 3_600_000

export const WATCH_LIMITS = {
  /** Confirmation emails per address per rolling 24h, across every route that address signs up for. */
  maxConfirmationsPerDay: 3,
  /** A pending watch is not re-sent a confirmation inside this window. */
  cooldownMs: HOUR,
  dayMs: 24 * HOUR,
}

export type ConfirmDecision = 'send' | 'cooldown' | 'cap'

/** `sentAt`: every confirmation send for this email hash (all routes). `pendingLastSentAt`: last send for THIS pending watch. */
export function confirmDecision(input: {sentAt: string[]; pendingLastSentAt?: string; now: number}): ConfirmDecision {
  const {sentAt, pendingLastSentAt, now} = input
  if (pendingLastSentAt && now - Date.parse(pendingLastSentAt) < WATCH_LIMITS.cooldownMs) return 'cooldown'
  const recent = sentAt.filter((t) => now - Date.parse(t) < WATCH_LIMITS.dayMs).length
  return recent >= WATCH_LIMITS.maxConfirmationsPerDay ? 'cap' : 'send'
}

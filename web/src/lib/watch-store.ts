// Postgres storage for route-alert watches (subscriptions, confirm tokens, unsubscribe, send ledger).
//
// Shared by the web app and ingest/notify.ts, so this module uses relative imports only.
// Connection comes from DATABASE_URL. Callers must treat a null from getWatchDb() as "storage not
// configured" and fail closed (no sign-up, no alerts).
//
// Queries go through a tiny `Db` interface so the exact SQL runs against real Postgres in production
// (postgres.js) and against an in-process Postgres (PGlite) in tests.
import postgres from 'postgres'
import {confirmDecision, WATCH_LIMITS, type ConfirmDecision} from './watch-limits'

export type WatchStatus = 'pending' | 'active' | 'stopped'
export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>
export type Db = {query: Query; transaction: <T>(fn: (q: Query) => Promise<T>) => Promise<T>}

export type StoredWatch = {
  id: string
  email: string
  stopToken: string
  fromId: string
  toId: string
  fromName: string
  toName: string
  keyComplexes: string[]
  notified: string[]
}

export type NewWatch = {
  id: string
  email: string
  emailHash: string
  tokenHash: string
  stopToken: string
  fromId: string
  toId: string
  fromName: string
  toName: string
  keyComplexes: string[]
  createdAt: string
}

let cached: {url: string; db: Db} | undefined

/** The shared Postgres handle, or null when DATABASE_URL is unset. */
export function getWatchDb(): Db | null {
  const url = process.env.DATABASE_URL
  if (!url) return null
  if (cached?.url !== url) {
    const sql = postgres(url, {max: 3, idle_timeout: 20, connect_timeout: 10})
    const run = (s: {unsafe: (t: string, p?: never[]) => PromiseLike<unknown>}): Query =>
      (async (text: string, params: unknown[] = []) => (await s.unsafe(text, params as never[])) as never) as Query
    cached = {
      url,
      db: {
        query: run(sql),
        transaction: <T>(fn: (q: Query) => Promise<T>) => sql.begin((tx) => fn(run(tx as never))) as Promise<T>,
      },
    }
  }
  return cached.db
}

/** Test adapter: wraps a PGlite instance. */
export function fromPglite(pg: {
  query: <T>(text: string, params?: unknown[]) => Promise<{rows: T[]}>
  transaction: <T>(fn: (tx: {query: <R>(text: string, params?: unknown[]) => Promise<{rows: R[]}>}) => Promise<T>) => Promise<T>
}): Db {
  const wrap = (c: {query: <R>(text: string, params?: unknown[]) => Promise<{rows: R[]}>}): Query =>
    (async (text: string, params?: unknown[]) => (await c.query(text, params)).rows) as Query
  return {query: wrap(pg), transaction: (fn) => pg.transaction((tx) => fn(wrap(tx)))}
}

const iso = (v: unknown): string => new Date(v as string | Date).toISOString()

export async function getWatchStatus(db: Db, id: string): Promise<WatchStatus | null> {
  const rows = await db.query<{status: WatchStatus}>('SELECT status FROM watches WHERE id = $1', [id])
  return rows[0]?.status ?? null
}

/** Insert, or reset an existing row to a fresh pending watch (new tokens, notified cleared). */
export async function upsertPendingWatch(db: Db, w: NewWatch): Promise<void> {
  await db.query(
    `INSERT INTO watches (id, email, email_hash, token_hash, stop_token, status, from_id, to_id, from_name, to_name, key_complexes, created_at, confirmed_at, notified)
     VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8, $9, $10::jsonb, $11::timestamptz, NULL, '[]'::jsonb)
     ON CONFLICT (id) DO UPDATE SET
       email = EXCLUDED.email, email_hash = EXCLUDED.email_hash, token_hash = EXCLUDED.token_hash,
       stop_token = EXCLUDED.stop_token, status = 'pending', from_name = EXCLUDED.from_name,
       to_name = EXCLUDED.to_name, key_complexes = EXCLUDED.key_complexes, created_at = EXCLUDED.created_at,
       confirmed_at = NULL, notified = '[]'::jsonb`,
    [w.id, w.email, w.emailHash, w.tokenHash, w.stopToken, w.fromId, w.toId, w.fromName, w.toName, JSON.stringify(w.keyComplexes), w.createdAt],
  )
}

/** Look up a watch by the hash of its confirm token. Spent tokens are cleared, so they no longer match. */
export async function findPendingByTokenHash(db: Db, tokenHash: string): Promise<{id: string; status: WatchStatus; createdAt: string} | null> {
  const rows = await db.query<{id: string; status: WatchStatus; created_at: unknown}>(
    'SELECT id, status, created_at FROM watches WHERE token_hash = $1 LIMIT 1',
    [tokenHash],
  )
  const r = rows[0]
  return r ? {id: r.id, status: r.status, createdAt: iso(r.created_at)} : null
}

export async function confirmWatch(db: Db, id: string, confirmedAt: string): Promise<void> {
  await db.query(`UPDATE watches SET status = 'active', confirmed_at = $2::timestamptz, token_hash = NULL WHERE id = $1`, [id, confirmedAt])
}

/** Unsubscribe by stop token. Returns false when no watch has that token. */
export async function stopByToken(db: Db, stopToken: string): Promise<boolean> {
  const rows = await db.query(`UPDATE watches SET status = 'stopped', token_hash = NULL WHERE stop_token = $1 RETURNING id`, [stopToken])
  return rows.length > 0
}

/** Stops every watch for an address that bounced for good or reported spam. Safe to repeat. */
export async function stopByEmails(db: Db, emails: string[]): Promise<void> {
  for (const email of emails) {
    await db.query(`UPDATE watches SET status = 'stopped', token_hash = NULL WHERE email = $1 AND status <> 'stopped'`, [email])
  }
}

export async function listActiveWatches(db: Db): Promise<StoredWatch[]> {
  const rows = await db.query<{
    id: string
    email: string
    stop_token: string
    from_id: string
    to_id: string
    from_name: string
    to_name: string
    key_complexes: string[]
    notified: string[]
  }>(`SELECT id, email, stop_token, from_id, to_id, from_name, to_name, key_complexes, notified FROM watches WHERE status = 'active'`)
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    stopToken: r.stop_token,
    fromId: r.from_id,
    toId: r.to_id,
    fromName: r.from_name,
    toName: r.to_name,
    keyComplexes: r.key_complexes,
    notified: r.notified,
  }))
}

export async function setNotified(db: Db, id: string, notified: string[]): Promise<void> {
  await db.query('UPDATE watches SET notified = $2::jsonb WHERE id = $1', [id, JSON.stringify(notified)])
}

/**
 * Atomically reserves one confirmation send for (mailbox, watch). A transaction-scoped advisory lock
 * per mailbox serialises concurrent requests, so parallel sign-ups cannot all pass the check. Only a
 * request that recorded its send gets 'send'.
 */
export async function reserveConfirmation(db: Db, emailKey: string, watchId: string, now: number): Promise<ConfirmDecision> {
  return db.transaction(async (q) => {
    await q('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [emailKey])
    const since = new Date(now - WATCH_LIMITS.dayMs).toISOString()
    const rows = await q<{watch_id: string; sent_at: unknown}>(
      'SELECT watch_id, sent_at FROM watch_sends WHERE email_key = $1 AND sent_at > $2::timestamptz',
      [emailKey, since],
    )
    const sends = rows.map((r) => ({w: r.watch_id, t: iso(r.sent_at)}))
    const pendingLast = sends.filter((e) => e.w === watchId).map((e) => e.t).sort().at(-1)
    const decision = confirmDecision({sentAt: sends.map((e) => e.t), pendingLastSentAt: pendingLast, now})
    if (decision !== 'send') return decision
    await q('INSERT INTO watch_sends (email_key, watch_id, sent_at) VALUES ($1, $2, $3::timestamptz)', [emailKey, watchId, new Date(now).toISOString()])
    // Rows past the 24h window never affect a decision; drop them so the table stays small.
    await q('DELETE FROM watch_sends WHERE email_key = $1 AND sent_at <= $2::timestamptz', [emailKey, since])
    return 'send'
  })
}

/** Gives the slot back when the email was rejected, so the person can ask again without waiting an hour. */
export async function releaseConfirmation(db: Db, emailKey: string, watchId: string, now: number): Promise<void> {
  await db.query('DELETE FROM watch_sends WHERE email_key = $1 AND watch_id = $2 AND sent_at = $3::timestamptz', [
    emailKey,
    watchId,
    new Date(now).toISOString(),
  ])
}

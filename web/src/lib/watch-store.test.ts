import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {beforeEach, describe, expect, it} from 'vitest'
import {
  confirmWatch,
  fromPglite,
  getWatchStatus,
  listActiveWatches,
  findPendingByTokenHash,
  reserveConfirmation,
  setNotified,
  stopByToken,
  upsertPendingWatch,
  getWatchDb,
  type Db,
} from './watch-store'

const MIGRATION = readFileSync(join(__dirname, '../../migrations/0001_watches.sql'), 'utf8')
let db: Db

beforeEach(async () => {
  const pg = new PGlite()
  await pg.exec(MIGRATION)
  db = fromPglite(pg)
})

const base = {
  id: 'watch-1',
  email: 'a@example.com',
  emailHash: 'eh',
  tokenHash: 'th',
  stopToken: 'st',
  fromId: 'A',
  toId: 'B',
  fromName: 'A St',
  toName: 'B St',
  keyComplexes: ['A', 'B'],
  createdAt: '2026-12-01T00:00:00.000Z',
}

describe('getWatchDb', () => {
  it('is null when DATABASE_URL is unset', () => {
    const prev = process.env.DATABASE_URL
    delete process.env.DATABASE_URL
    expect(getWatchDb()).toBeNull()
    if (prev !== undefined) process.env.DATABASE_URL = prev
  })
})

describe('watch lifecycle', () => {
  it('creates pending, confirms once, then the token is spent', async () => {
    await upsertPendingWatch(db, base)
    expect(await getWatchStatus(db, 'watch-1')).toBe('pending')
    const found = await findPendingByTokenHash(db, 'th')
    expect(found).toMatchObject({id: 'watch-1', status: 'pending'})
    expect(new Date(found!.createdAt).toISOString()).toBe(base.createdAt)
    await confirmWatch(db, 'watch-1', '2026-12-01T01:00:00.000Z')
    expect(await getWatchStatus(db, 'watch-1')).toBe('active')
    expect(await findPendingByTokenHash(db, 'th')).toBeNull()
    const [w] = await listActiveWatches(db)
    expect(w).toMatchObject({id: 'watch-1', email: 'a@example.com', stopToken: 'st', keyComplexes: ['A', 'B'], notified: []})
  })

  it('stopping clears the confirm token so the old confirm link no longer resolves', async () => {
    await upsertPendingWatch(db, base)
    await stopByToken(db, 'st')
    expect(await findPendingByTokenHash(db, 'th')).toBeNull()
  })

  it('stop flips status, clears the confirm token, and reports unknown tokens', async () => {
    await upsertPendingWatch(db, base)
    await confirmWatch(db, 'watch-1', '2026-12-01T01:00:00.000Z')
    expect(await stopByToken(db, 'st')).toBe(true)
    expect(await getWatchStatus(db, 'watch-1')).toBe('stopped')
    expect(await listActiveWatches(db)).toEqual([])
    expect(await stopByToken(db, 'nope')).toBe(false)
  })

  it('a repeat sign-up resets a stopped watch to pending with fresh tokens', async () => {
    await upsertPendingWatch(db, base)
    await confirmWatch(db, 'watch-1', '2026-12-01T01:00:00.000Z')
    await setNotified(db, 'watch-1', ['o1'])
    await stopByToken(db, 'st')
    await upsertPendingWatch(db, {...base, tokenHash: 'th2', stopToken: 'st2'})
    expect(await getWatchStatus(db, 'watch-1')).toBe('pending')
    expect(await findPendingByTokenHash(db, 'th2')).toMatchObject({id: 'watch-1'})
    await confirmWatch(db, 'watch-1', '2026-12-02T00:00:00.000Z')
    expect((await listActiveWatches(db))[0]!.notified).toEqual([])
  })

  it('records notified outage ids', async () => {
    await upsertPendingWatch(db, base)
    await confirmWatch(db, 'watch-1', '2026-12-01T01:00:00.000Z')
    await setNotified(db, 'watch-1', ['o1', 'o2'])
    expect((await listActiveWatches(db))[0]!.notified).toEqual(['o1', 'o2'])
  })

  it('returns null status for an unknown watch', async () => {
    expect(await getWatchStatus(db, 'missing')).toBeNull()
  })
})

describe('reserveConfirmation', () => {
  const t0 = Date.parse('2026-12-01T00:00:00Z')
  const MIN = 60_000

  it('allows the first send and blocks a repeat inside the cooldown', async () => {
    expect(await reserveConfirmation(db, 'k', 'w1', t0)).toBe('send')
    expect(await reserveConfirmation(db, 'k', 'w1', t0 + MIN)).toBe('cooldown')
  })

  it('caps at 3 per 24h across routes', async () => {
    const out: string[] = []
    for (const w of ['w1', 'w2', 'w3', 'w4']) out.push(await reserveConfirmation(db, 'k', w, t0))
    expect(out).toEqual(['send', 'send', 'send', 'cap'])
  })

  it('does not count sends older than 24h', async () => {
    for (const w of ['w1', 'w2', 'w3']) await reserveConfirmation(db, 'k', w, t0)
    expect(await reserveConfirmation(db, 'k', 'w4', t0 + 25 * 60 * MIN)).toBe('send')
  })

  it('parallel reservations for one mailbox grant exactly one send per watch', async () => {
    const r = await Promise.all(Array.from({length: 12}, () => reserveConfirmation(db, 'k', 'w1', t0)))
    expect(r.filter((x) => x === 'send')).toHaveLength(1)
  })

  it('parallel reservations across routes never exceed the cap', async () => {
    const r = await Promise.all(Array.from({length: 16}, (_, i) => reserveConfirmation(db, 'k', `w${i % 4}`, t0)))
    expect(r.filter((x) => x === 'send')).toHaveLength(3)
  })

  it('keeps separate mailboxes independent', async () => {
    await reserveConfirmation(db, 'k1', 'w1', t0)
    expect(await reserveConfirmation(db, 'k2', 'w1', t0)).toBe('send')
  })
})

import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {confirmWatch, fromPglite, getWatchStatus, upsertPendingWatch, type Db} from '@/lib/watch-store'
import {sha256} from '@/lib/watch'

const state: {db: Db | null} = {db: null}
vi.mock('@/lib/watch-store', async (orig) => ({
  ...(await orig<typeof import('@/lib/watch-store')>()),
  getWatchDb: () => state.db,
}))

import {applyWatchAction} from './actions'

const MIGRATION = readFileSync(join(__dirname, '../../../migrations/0001_watches.sql'), 'utf8')
const mk = (createdAt: string) => ({
  id: 'w1',
  email: 'a@example.com',
  emailHash: 'eh',
  tokenHash: sha256('token123'),
  stopToken: 'stopToken123',
  fromId: 'A',
  toId: 'B',
  fromName: 'A St',
  toName: 'B St',
  keyComplexes: ['A', 'B'],
  createdAt,
})
const run = (a: string, t: string) => {
  const fd = new FormData()
  fd.set('a', a)
  fd.set('t', t)
  return applyWatchAction({done: false, message: ''}, fd)
}

beforeEach(async () => {
  const pg = new PGlite()
  await pg.exec(MIGRATION)
  state.db = fromPglite(pg)
})

describe('applyWatchAction', () => {
  it('rejects invalid action or token', async () => {
    const res = await run('unknown', 'valid-token')
    expect(res.done).toBe(false)
    expect(res.message).toContain('not valid')
  })

  it('refuses without touching storage when DATABASE_URL is not configured', async () => {
    state.db = null
    const res = await run('confirm', 'token123')
    expect(res.done).toBe(false)
    expect(res.message).toContain('not available')
  })

  it('rejects an unknown confirm token', async () => {
    const res = await run('confirm', 'nope')
    expect(res.done).toBe(false)
    expect(res.message).toContain('not valid')
  })

  it('rejects confirming an expired watch token (> 48 hours)', async () => {
    await upsertPendingWatch(state.db!, mk(new Date(Date.now() - 72 * 3600_000).toISOString()))
    const res = await run('confirm', 'token123')
    expect(res.done).toBe(false)
    expect(res.message).toContain('expired')
    expect(await getWatchStatus(state.db!, 'w1')).toBe('pending')
  })

  it('confirms a pending watch and spends the token', async () => {
    await upsertPendingWatch(state.db!, mk(new Date().toISOString()))
    const res = await run('confirm', 'token123')
    expect(res.done).toBe(true)
    expect(await getWatchStatus(state.db!, 'w1')).toBe('active')
    const again = await run('confirm', 'token123')
    expect(again.done).toBe(false)
  })

  it('stops an active watch', async () => {
    await upsertPendingWatch(state.db!, mk(new Date().toISOString()))
    await confirmWatch(state.db!, 'w1', new Date().toISOString())
    const res = await run('stop', 'stopToken123')
    expect(res.done).toBe(true)
    expect(await getWatchStatus(state.db!, 'w1')).toBe('stopped')
  })

  it('gives unknown stop tokens the same neutral reply', async () => {
    const res = await run('stop', 'unknown')
    expect(res.done).toBe(true)
  })
})

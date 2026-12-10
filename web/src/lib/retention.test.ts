import {describe, expect, it} from 'vitest'
import {RESOLVED_MAX_DOCS, RESOLVED_RETENTION_DAYS, pruneResolvedOutages, type PruneClient} from '../../../ingest/retention'

type Doc = {_id: string; status: string; resolvedAt?: string; lastSeenAt?: string; _updatedAt: string}
const NOW = '2026-12-09T12:00:00.000Z'
const daysAgo = (d: number): string => new Date(Date.parse(NOW) - d * 86_400_000).toISOString()

// Minimal in-memory stand-in that evaluates the two id queries the pruner issues.
function fakeClient(docs: Doc[]): PruneClient & {docs: Doc[]; commits: number} {
  const state = {docs: [...docs], commits: 0}
  const when = (d: Doc): string => d.resolvedAt ?? d.lastSeenAt ?? d._updatedAt
  const client = {
    get docs() { return state.docs },
    get commits() { return state.commits },
    async fetch<T>(query: string, params: Record<string, unknown> = {}): Promise<T> {
      const resolved = state.docs.filter((d) => d.status === 'resolved')
      if (query.includes('< $cutoff')) return resolved.filter((d) => when(d) < (params.cutoff as string)).map((d) => d._id) as T
      const keep = resolved.filter((d) => when(d) >= (params.cutoff as string)).sort((a, b) => when(b).localeCompare(when(a)))
      if (/\[\$\w+\.\.\.\]/.test(query)) throw new Error('GROQ has no open-ended slice')
      return keep.map((d) => d._id) as T
    },
    transaction() {
      const ids: string[] = []
      const tx = {
        delete(id: string) { ids.push(id); return tx },
        async commit() {
          state.commits++
          state.docs = state.docs.filter((d) => !ids.includes(d._id))
        },
      }
      return tx
    },
  }
  return client
}

const resolved = (id: string, ago: number, extra: Partial<Doc> = {}): Doc => ({_id: id, status: 'resolved', resolvedAt: daysAgo(ago), _updatedAt: daysAgo(ago), ...extra})

describe('pruneResolvedOutages', () => {
  it('uses a short window and a hard cap', () => {
    expect(RESOLVED_RETENTION_DAYS).toBeLessThanOrEqual(7)
    expect(RESOLVED_MAX_DOCS).toBeGreaterThan(0)
  })

  it('deletes resolved outages older than the window and keeps recent ones', async () => {
    const c = fakeClient([resolved('old', RESOLVED_RETENTION_DAYS + 1), resolved('new', 1)])
    const r = await pruneResolvedOutages(c, NOW)
    expect(r).toMatchObject({expired: 1, overflow: 0, deleted: 1})
    expect(c.docs.map((d) => d._id)).toEqual(['new'])
  })

  it('never deletes active or upcoming outages, however old', async () => {
    const c = fakeClient([
      {_id: 'a', status: 'active', lastSeenAt: daysAgo(400), _updatedAt: daysAgo(400)},
      {_id: 'u', status: 'upcoming', lastSeenAt: daysAgo(400), _updatedAt: daysAgo(400)},
    ])
    await pruneResolvedOutages(c, NOW)
    expect(c.docs).toHaveLength(2)
  })

  it('prunes resolved outages that have no resolvedAt, by lastSeenAt or _updatedAt', async () => {
    const c = fakeClient([
      {_id: 'noResolved', status: 'resolved', lastSeenAt: daysAgo(60), _updatedAt: daysAgo(60)},
      {_id: 'noDates', status: 'resolved', _updatedAt: daysAgo(60)},
      {_id: 'fresh', status: 'resolved', _updatedAt: daysAgo(0)},
    ])
    await pruneResolvedOutages(c, NOW)
    expect(c.docs.map((d) => d._id)).toEqual(['fresh'])
  })

  it('trims to the newest `maxDocs` when a burst leaves more than the cap inside the window', async () => {
    const docs = Array.from({length: 10}, (_, i) => resolved(`r${i}`, 0.5 + i * 0.01))
    const c = fakeClient(docs)
    const r = await pruneResolvedOutages(c, NOW, {maxDocs: 4})
    expect(r).toMatchObject({expired: 0, overflow: 6, deleted: 6})
    expect(c.docs.map((d) => d._id).sort()).toEqual(['r0', 'r1', 'r2', 'r3'])
  })

  it('deletes in bounded transactions', async () => {
    const docs = Array.from({length: 450}, (_, i) => resolved(`o${i}`, 30))
    const c = fakeClient(docs)
    await pruneResolvedOutages(c, NOW, {chunkSize: 200})
    expect(c.commits).toBe(3)
    expect(c.docs).toHaveLength(0)
  })

  it('dry run reports counts and deletes nothing', async () => {
    const c = fakeClient([resolved('old', 30), resolved('new', 1)])
    const r = await pruneResolvedOutages(c, NOW, {dryRun: true})
    expect(r).toMatchObject({expired: 1, deleted: 0})
    expect(c.docs).toHaveLength(2)
    expect(c.commits).toBe(0)
  })

  it('does nothing and opens no transaction when there is nothing to prune', async () => {
    const c = fakeClient([resolved('new', 1)])
    const r = await pruneResolvedOutages(c, NOW)
    expect(r).toEqual({expired: 0, overflow: 0, deleted: 0})
    expect(c.commits).toBe(0)
  })
})

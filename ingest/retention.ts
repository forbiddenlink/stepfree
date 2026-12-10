// Bounded retention for resolved outages. Pure of the Sanity client class so tests can fake it.
//
// Every outage that disappears from the MTA feed becomes a `resolved` document and the web app never
// reads those (only active and upcoming). They are history only, and the dataset has a hard document
// quota, so history must stay small. Two bounds apply:
//   1. age: resolved outages older than RESOLVED_RETENTION_DAYS are deleted;
//   2. count: at most RESOLVED_MAX_DOCS resolved outages are kept (newest first), so a burst of
//      outages inside the window cannot fill the quota either.
// Age is coalesce(resolvedAt, lastSeenAt, _updatedAt), so resolved docs missing resolvedAt are pruned too.

export const RESOLVED_RETENTION_DAYS = 7
export const RESOLVED_MAX_DOCS = 1_000
const CHUNK = 200

export type PruneClient = {
  fetch: <T>(query: string, params?: Record<string, unknown>) => Promise<T>
  transaction: () => {delete: (id: string) => unknown; commit: () => Promise<unknown>}
}

export type PruneResult = {expired: number; overflow: number; deleted: number}

const WHEN = 'coalesce(resolvedAt, lastSeenAt, _updatedAt)'
const EXPIRED = `*[_type == "outage" && status == "resolved" && ${WHEN} < $cutoff]._id`
// GROQ has no open-ended slice (`[$max...]` is a parse error), so fetch the window newest first and
// drop the newest `max` ids in code.
const IN_WINDOW = `*[_type == "outage" && status == "resolved" && ${WHEN} >= $cutoff] | order(${WHEN} desc)._id`

export async function pruneResolvedOutages(
  client: PruneClient,
  now: string,
  opts: {retentionDays?: number; maxDocs?: number; chunkSize?: number; dryRun?: boolean} = {},
): Promise<PruneResult> {
  const retentionDays = opts.retentionDays ?? RESOLVED_RETENTION_DAYS
  const max = opts.maxDocs ?? RESOLVED_MAX_DOCS
  const chunk = opts.chunkSize ?? CHUNK
  const cutoff = new Date(Date.parse(now) - retentionDays * 86_400_000).toISOString()
  const expired = await client.fetch<string[]>(EXPIRED, {cutoff})
  const overflow = (await client.fetch<string[]>(IN_WINDOW, {cutoff})).slice(max)
  const ids = [...expired, ...overflow]
  let deleted = 0
  if (!opts.dryRun) {
    for (let i = 0; i < ids.length; i += chunk) {
      const tx = client.transaction()
      for (const id of ids.slice(i, i + chunk)) tx.delete(id)
      await tx.commit()
      deleted += Math.min(chunk, ids.length - i)
    }
  }
  return {expired: expired.length, overflow: overflow.length, deleted}
}

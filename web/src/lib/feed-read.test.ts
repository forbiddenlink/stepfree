import {beforeEach, describe, expect, it, vi} from 'vitest'

const {fetchTimestamp} = vi.hoisted(() => ({fetchTimestamp: vi.fn<() => Promise<string | null | undefined>>()}))
vi.mock('@sanity/client', () => ({createClient: () => ({fetch: fetchTimestamp})}))

import {readOutageFinishedAt} from './feed-read'

describe('readOutageFinishedAt', () => {
  beforeEach(() => vi.resetAllMocks())

  it('returns the last ingest timestamp', async () => {
    fetchTimestamp.mockResolvedValue('2026-12-01T14:35:00Z')
    expect((await readOutageFinishedAt()).finishedAt).toBe('2026-12-01T14:35:00Z')
  })

  it.each([null, undefined])('returns null when no ingest record exists (%s)', async (value) => {
    fetchTimestamp.mockResolvedValue(value)
    expect((await readOutageFinishedAt()).finishedAt).toBeNull()
  })

  it('returns null when the read fails, so the page shows the unknown state', async () => {
    fetchTimestamp.mockRejectedValue(new Error('unavailable'))
    expect((await readOutageFinishedAt()).finishedAt).toBeNull()
  })
})

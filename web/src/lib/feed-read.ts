import {OUTAGE_INGEST_QUERY, sanity} from './data'

export interface FeedRead {
  finishedAt: string | null
  /** When the read happened (epoch ms), so the browser can age the timestamp from a known start. */
  readAt: number
}

/** Server-side read of the last successful outage ingest. finishedAt is null when it cannot be read, never a guess. */
export async function readOutageFinishedAt(): Promise<FeedRead> {
  try {
    return {finishedAt: (await sanity.fetch<string | null>(OUTAGE_INGEST_QUERY)) ?? null, readAt: Date.now()}
  } catch {
    return {finishedAt: null, readAt: Date.now()}
  }
}

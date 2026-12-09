'use server'

import {sha256} from '@/lib/watch'
import {confirmWatch, findPendingByTokenHash, getWatchDb, stopByToken} from '@/lib/watch-store'

export type ActionState = {done: boolean; message: string}

// Tokens are the only authorization here: confirm uses the hashed one-time token,
// stop uses the per-watch stop token. Unknown tokens get the same neutral reply.
export async function applyWatchAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const action = form.get('a')
  const token = String(form.get('t') ?? '')
  if (!token || token.length > 64 || (action !== 'confirm' && action !== 'stop')) {
    return {done: false, message: 'This link is not valid.'}
  }
  const db = getWatchDb()
  if (!db) return {done: false, message: 'Route alerts are not available right now.'}
  if (action === 'confirm') {
    const watch = await findPendingByTokenHash(db, sha256(token))
    if (!watch) return {done: false, message: 'This link is not valid or has expired.'}
    if (watch.status === 'stopped') {
      return {done: false, message: 'This alert was previously stopped. Please sign up again to start new alerts.'}
    }
    const ageMs = Date.now() - new Date(watch.createdAt).getTime()
    if (Number.isFinite(ageMs) && ageMs > 48 * 60 * 60 * 1000) {
      return {done: false, message: 'This confirmation link has expired. Please sign up again.'}
    }
    await confirmWatch(db, watch.id, new Date().toISOString())
    return {done: true, message: 'Alerts are on. We will email you once for each elevator that goes out on your route.'}
  }
  await stopByToken(db, token)
  return {done: true, message: 'Alerts are off for this route. You will not get more emails about it.'}
}

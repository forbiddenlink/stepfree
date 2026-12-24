import {z} from 'zod'
import {findStepFreeRoute} from '@/lib/graph'
import {loadNetwork} from '@/lib/data'
import {checkWatchIp, limitKeyEmail, readJsonLimited} from '@/lib/limits'
import {confirmEmail, newTokens, normalizeEmail, sendEmail, sha256, watchLink, watchSignupEnabled} from '@/lib/watch'
import {getWatchDb, getWatchStatus, releaseConfirmation, reserveConfirmation, upsertPendingWatch} from '@/lib/watch-store'

const Body = z.object({
  email: z.email().max(254),
  fromId: z.string().min(1).max(20),
  toId: z.string().min(1).max(20),
})

// Same reply whether or not the address is new, so the endpoint can't be used to probe who has alerts.
const ACCEPTED = {ok: true, message: 'Check your inbox and confirm to start alerts.'}

export async function POST(req: Request): Promise<Response> {
  if (!checkWatchIp(req)) {
    return Response.json({ok: false, message: 'Too many requests. Try again later.'}, {status: 429, headers: {'Retry-After': '3600'}})
  }
  // Fail closed: off by default, and never store an email unless sign-up is enabled and Postgres (DATABASE_URL) is configured.
  const closed = {ok: false, message: 'Route alerts are not available right now.'}
  if (!watchSignupEnabled()) return Response.json(closed, {status: 503})
  const db = getWatchDb()
  if (!db) return Response.json(closed, {status: 503})
  const raw = await readJsonLimited(req, 2_000)
  if (!raw.ok && raw.tooLarge) return Response.json({ok: false, message: 'Request too large.'}, {status: 413})
  const parsed = Body.safeParse(raw.ok ? raw.value : null)
  if (!parsed.success) return Response.json({ok: false, message: 'Enter a valid email address.'}, {status: 400})
  const {fromId, toId} = parsed.data
  const email = normalizeEmail(parsed.data.email)

  const {complexes, outages} = await loadNetwork()
  const route = findStepFreeRoute(complexes, outages, fromId, toId, new Date())
  const byId = new Map(complexes.map((c) => [c.complexId, c.name]))
  if (!route.ok || !byId.has(fromId) || !byId.has(toId)) {
    return Response.json({ok: false, message: 'There is no step-free route to watch between those stations right now.'}, {status: 422})
  }

  const emailHash = sha256(email)
  // One watch per address per route: a repeat sign-up re-sends the confirmation instead of duplicating.
  const id = `watch-${sha256(`${emailHash}:${fromId}:${toId}`).slice(0, 24)}`
  if ((await getWatchStatus(db, id)) === 'active') return Response.json(ACCEPTED)

  // Durable abuse limits. The reservation is atomic per canonical mailbox (a+tag@ and g.mail@gmail.com
  // count as the same inbox) and email is sent only if it succeeded. Every branch returns ACCEPTED,
  // so the reply never reveals known or throttled.
  const now = Date.now()
  const emailKey = sha256(limitKeyEmail(email)).slice(0, 32)
  if ((await reserveConfirmation(db, emailKey, id, now)) !== 'send') return Response.json(ACCEPTED)

  const {token, tokenHash, stopToken} = newTokens()
  const watch = {fromId, toId, fromName: byId.get(fromId)!, toName: byId.get(toId)!}
  await upsertPendingWatch(db, {
    id,
    ...watch,
    email,
    emailHash,
    tokenHash,
    stopToken,
    keyComplexes: route.keyComplexes,
    createdAt: new Date(now).toISOString(),
  })
  try {
    await sendEmail(email, confirmEmail(watch, token), `confirm-${tokenHash}`, watchLink('stop', stopToken))
  } catch (err) {
    console.error('[watch] confirmation email failed', err instanceof Error ? err.message : err)
    await releaseConfirmation(db, emailKey, id, now)
    return Response.json({ok: false, message: 'We could not send the confirmation email. Try again in a few minutes.'}, {status: 502})
  }
  return Response.json(ACCEPTED)
}

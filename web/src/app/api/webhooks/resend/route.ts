import {addressesToStop, verifyResendEvent} from '@/lib/resend-webhook'
import {FROM} from '@/lib/watch'
import {getWatchDb, stopByEmails} from '@/lib/watch-store'

/** Resend delivery events: stops elevator alerts after a permanent bounce or spam complaint. */
export async function POST(req: Request): Promise<Response> {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  const db = getWatchDb()
  if (!secret || !db) {
    console.error('[resend-webhook] not configured')
    return Response.json({ok: false}, {status: 500})
  }

  const event = verifyResendEvent(await req.text(), req.headers, secret)
  if (!event) return Response.json({ok: false}, {status: 401})

  const emails = addressesToStop(event, FROM)
  if (emails.length > 0) {
    try {
      await stopByEmails(db, emails)
    } catch {
      console.error('[resend-webhook] could not record', event.type, event.data?.email_id)
      return Response.json({ok: false}, {status: 500})
    }
  }
  return Response.json({ok: true})
}

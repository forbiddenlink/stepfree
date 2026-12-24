import {createHmac, timingSafeEqual} from 'node:crypto'

const TOLERANCE_SECONDS = 5 * 60

export type ResendEvent = {
  type?: string
  data?: {email_id?: string; from?: string; to?: string[]; bounce?: {type?: string} }
}

/**
 * Checks a Resend webhook signature (Svix scheme: HMAC-SHA256 over `id.timestamp.body`, keyed with
 * the base64 part of the `whsec_` secret). Returns the event, or null when it cannot be trusted.
 */
export function verifyResendEvent(
  body: string,
  headers: Headers,
  secret: string,
  now = Date.now()
): ResendEvent | null {
  const id = headers.get('svix-id')
  const timestamp = headers.get('svix-timestamp')
  const signatures = headers.get('svix-signature')
  if (!id || !timestamp || !signatures) return null
  if (!(Math.abs(now / 1000 - Number(timestamp)) <= TOLERANCE_SECONDS)) return null

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  if (key.length === 0) return null
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest()
  const valid = signatures.split(' ').some((entry) => {
    const [version, value] = entry.split(',')
    if (version !== 'v1' || !value) return false
    const given = Buffer.from(value, 'base64')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
  if (!valid) return null

  try {
    const event: unknown = JSON.parse(body)
    return event && typeof event === 'object' ? (event as ResendEvent) : null
  } catch {
    return null
  }
}

const mailbox = (from: string): string =>
  (from.match(/<([^<>]+)>\s*$/)?.[1] ?? from).trim().toLowerCase()

/**
 * The addresses to stop emailing: a permanent bounce or a spam complaint about mail this app sent.
 * The Resend account is shared, so every app's events arrive here and the sender must match exactly.
 */
export function addressesToStop(event: ResendEvent, ownSender: string): string[] {
  const {type, data} = event
  if (type !== 'email.bounced' && type !== 'email.complained') return []
  if (!data?.from || mailbox(data.from) !== mailbox(ownSender)) return []
  if (type === 'email.bounced' && (data.bounce?.type ?? 'Permanent') !== 'Permanent') return []
  return (data.to ?? []).map(mailbox).filter(Boolean)
}

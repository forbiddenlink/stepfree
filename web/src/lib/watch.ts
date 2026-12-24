// Commute watches: a rider saves a step-free route and gets one email when an accessible
// elevator that the trip cannot do without goes out, and one when it is back.
//
// Shared by the web app (sign-up, confirm, stop) and ingest/notify.ts (the alert sender), so
// this module uses relative imports only. Watches live in Postgres (see watch-store.ts, DATABASE_URL):
// the public Sanity dataset (and therefore the Context MCP agent) never sees an email.
import {createHash, randomBytes} from 'node:crypto'
import {nyDateTime} from './format'
import {stationSlug} from './stations'
import {tripSummary} from './trip'
import type {BrokenTrip} from './watch-alerts'
import type {StoredWatch} from './watch-store'

type Watch = StoredWatch

export type AlertOutage = {
  _id: string
  complexId: string
  stationName: string
  equipmentNo: string
  status: 'active' | 'upcoming'
  startsAt?: string
  estimatedReturnAt?: string
  reason?: string
  alternativeRoute?: string
}

export const SITE_URL = process.env.STEPFREE_SITE_URL ?? 'https://stepfree-alpha.vercel.app'
const FROM = process.env.STEPFREE_FROM ?? 'StepFree <alerts@elizabethannstein.com>'

/** Sign-up is opt-in: it stays closed until WATCH_SIGNUP_ENABLED=true is set deliberately. */
export const watchSignupEnabled = (): boolean => process.env.WATCH_SIGNUP_ENABLED === 'true'

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex')
export const normalizeEmail = (s: string): string => s.trim().toLowerCase()

/** Only the confirm token's hash is stored, so a leaked export cannot confirm alerts to someone else's inbox. */
export function newTokens(): {token: string; tokenHash: string; stopToken: string} {
  const token = randomBytes(24).toString('base64url')
  return {token, tokenHash: sha256(token), stopToken: randomBytes(24).toString('base64url')}
}

export const watchLink = (action: 'confirm' | 'stop', token: string): string =>
  `${SITE_URL}/watch?a=${action}&t=${encodeURIComponent(token)}`

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!)

const when = (iso?: string): string => (iso ? nyDateTime(iso) : 'unknown')

type Email = {subject: string; text: string; html: string}

export function confirmEmail(w: Pick<Watch, 'fromName' | 'toName'>, token: string): Email {
  const route = `${w.fromName} to ${w.toName}`
  const confirm = watchLink('confirm', token)
  return {
    subject: `Confirm your StepFree alert: ${route}`,
    text: `Someone (hopefully you) asked StepFree to email this address when an elevator breaks on the step-free route ${route}.\n\nConfirm: ${confirm}\n\nIf this wasn't you, ignore this email and nothing will be sent.`,
    html: `<p>Someone (hopefully you) asked StepFree to email this address when an elevator breaks on the step-free route <strong>${esc(route)}</strong>.</p><p><a href="${esc(confirm)}">Confirm the alert</a></p><p>If this wasn't you, ignore this email and nothing will be sent.</p>`,
  }
}

const tripLink = (w: Pick<Watch, 'fromId' | 'toId' | 'fromName' | 'toName'>): string =>
  `${SITE_URL}/trip?from=${stationSlug({name: w.fromName, complexId: w.fromId})}&to=${stationSlug({name: w.toName, complexId: w.toId})}`
type Rider = Pick<Watch, 'fromId' | 'toId' | 'fromName' | 'toName' | 'stopToken'>
const page = (paragraphs: string[]): string => paragraphs.map((p) => `<p>${p}</p>`).join('')
const stopNote = (stop: string): string => `<span style="color:#555;font-size:13px"><a href="${esc(stop)}">Stop these alerts</a></span>`

export function alertEmail(w: Rider, broken: BrokenTrip[]): Email {
  const route = `${w.fromName} to ${w.toName}`
  const stop = watchLink('stop', w.stopToken)
  const link = tripLink(w)
  const line = ({outage: o}: BrokenTrip): string =>
    `${o.stationName}: elevator ${o.equipmentNo} ${o.status === 'upcoming' ? `is planned to be out from ${when(o.startsAt)}` : 'is out now'}` +
    ` (${o.reason ?? 'no reason given'}). Expected back: ${when(o.estimatedReturnAt)}.` +
    (o.alternativeRoute ? `\nMTA detour: ${o.alternativeRoute}` : '')
  const {next, outage: first} = broken[0]
  const instead = next.ok
    ? `Step-free trip while it is out: ${tripSummary(next)}. About ${next.minutes} minutes at midday.`
    : 'StepFree finds no other step-free subway trip while it is out.'
  return {
    subject: `Elevator ${first.status === 'upcoming' ? 'outage planned' : 'out'} on your trip: ${first.stationName}${broken.length > 1 ? ` and ${broken.length - 1} more` : ''}`,
    text: `Your trip from ${route} needs an elevator that ${first.status === 'upcoming' ? 'will be' : 'is'} out of service.\n\n${broken.map(line).join('\n\n')}\n\n${instead}\n\nSee the trip now: ${link}\nCheck mta.info/elevators before you leave.\n\nStop these alerts: ${stop}`,
    html: page([
      `Your trip from <strong>${esc(route)}</strong> needs an elevator that ${first.status === 'upcoming' ? 'will be' : 'is'} out of service.`,
      ...broken.map((b) => esc(line(b)).replace(/\n/g, '<br>')),
      esc(instead),
      `<a href="${esc(link)}">See the trip now</a>. Check mta.info/elevators before you leave.`,
      stopNote(stop),
    ]),
  }
}

/** Closes the loop on an earlier alert, so riders do not have to keep checking. */
export function backInServiceEmail(w: Rider, fixed: Array<{equipmentNo: string; stationName: string}>): Email {
  const route = `${w.fromName} to ${w.toName}`
  const stop = watchLink('stop', w.stopToken)
  const link = tripLink(w)
  const list = fixed.map((f) => `Elevator ${f.equipmentNo} at ${f.stationName} is back in service.`)
  return {
    subject: `Elevator back in service: ${fixed[0].stationName}${fixed.length > 1 ? ` and ${fixed.length - 1} more` : ''}`,
    text: `${list.join('\n')}\n\nSee your trip from ${route}: ${link}\nCheck mta.info/elevators before you leave.\n\nStop these alerts: ${stop}`,
    html: page([...list.map(esc), `<a href="${esc(link)}">See your trip from ${esc(route)}</a>. Check mta.info/elevators before you leave.`, stopNote(stop)]),
  }
}

/** Resend over plain fetch. The idempotency key makes a retried run send at most once. */
export async function sendEmail(to: string, email: Email, idempotencyKey: string, stopUrl?: string): Promise<void> {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('RESEND_API_KEY is not set')
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey},
    body: JSON.stringify({
      from: FROM,
      to: [to],
      subject: email.subject,
      text: email.text,
      html: email.html,
      ...(stopUrl ? {headers: {'List-Unsubscribe': `<${stopUrl}>`}} : {}),
    }),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`)
}

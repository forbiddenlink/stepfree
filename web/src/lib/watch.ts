// Commute watches: a rider saves a step-free route and gets one email when an accessible
// elevator at a station where they board, transfer, or alight goes out.
//
// Shared by the web app (sign-up, confirm, stop) and ingest/notify.ts (the alert sender), so
// this module uses relative imports only. Watches live in Postgres (see watch-store.ts, DATABASE_URL):
// the public Sanity dataset (and therefore the Context MCP agent) never sees an email.
import {createHash, randomBytes} from 'node:crypto'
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

const nyTime = (iso?: string): string =>
  iso
    ? new Date(iso).toLocaleString('en-US', {timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short'})
    : 'unknown'

type Email = {subject: string; text: string; html: string}

const SANS = "'Atkinson Hyperlegible',Helvetica,Arial,sans-serif"

// Station-sign layout: white panel, black bar, one green action. The classes only carry dark-mode colors.
const DARK_CSS = `:root{color-scheme:light dark}@media (prefers-color-scheme:dark){.sf-bg{background-color:#111111!important}.sf-card{background-color:#1a1a1a!important;border-color:#8c8c8c!important}.sf-ink{color:#ffffff!important}.sf-muted{color:#b8b8b8!important}.sf-bad{border-color:#ff8a80!important}}`

const para = (html: string): string =>
  `<p class="sf-ink" style="margin:0 0 16px;font-family:${SANS};font-size:17px;line-height:1.55;color:#111111;">${html}</p>`

const button = (label: string, url: string): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="background-color:#0a7d4b;border-radius:4px;">` +
  `<a href="${esc(url)}" style="display:inline-block;padding:14px 24px;font-family:${SANS};font-size:17px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`

const small = (html: string): string =>
  `<p class="sf-muted" style="margin:0 0 16px;font-family:${SANS};font-size:14px;line-height:1.5;color:#4a4a4a;">${html}</p>`

const link = (label: string, url: string): string =>
  `<a class="sf-muted" href="${esc(url)}" style="color:#4a4a4a;text-decoration:underline;word-break:break-word;">${esc(label)}</a>`

function layout(o: {title: string; preheader: string; body: string; footer: string}): string {
  return `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.title)}</title>
<style>${DARK_CSS}</style>
</head>
<body class="sf-bg" style="margin:0;padding:0;background-color:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="sf-bg" style="background-color:#ffffff;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="sf-card" style="max-width:560px;border:2px solid #111111;background-color:#ffffff;">
<tr><td style="background-color:#111111;padding:14px 24px;font-family:${SANS};font-size:20px;line-height:1.2;font-weight:700;color:#ffffff;">StepFree</td></tr>
<tr><td style="padding:28px 24px 12px;">
<h1 class="sf-ink" style="margin:0 0 16px;font-family:${SANS};font-size:26px;line-height:1.25;font-weight:700;color:#111111;">${esc(o.title)}</h1>
${o.body}
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="padding:16px 4px 0;">${small(o.footer)}</td></tr></table>
</td></tr>
</table>
</body>
</html>`
}

export function confirmEmail(w: Pick<Watch, 'fromName' | 'toName'>, token: string): Email {
  const route = `${w.fromName} to ${w.toName}`
  const confirm = watchLink('confirm', token)
  return {
    subject: `Confirm your StepFree alert: ${route}`,
    text: `Someone (hopefully you) asked StepFree to email this address when an elevator breaks on the step-free route ${route}.\n\nConfirm: ${confirm}\n\nThe link works for 48 hours. If this wasn't you, ignore this email and nothing will be sent.`,
    html: layout({
      title: 'Confirm your elevator alert',
      preheader: `Get an email when an elevator breaks on ${route}.`,
      body:
        para(`Someone (hopefully you) asked StepFree to email this address when an elevator breaks on the step-free route <strong>${esc(route)}</strong>.`) +
        button('Confirm the alert', confirm) +
        small(`Button not working? Open this link:<br>${link(confirm, confirm)}`),
      footer: `The link works for 48 hours. If this wasn't you, ignore this email and nothing will be sent.`,
    }),
  }
}

export function alertEmail(w: Pick<Watch, 'fromName' | 'toName' | 'stopToken'>, outages: AlertOutage[]): Email {
  const route = `${w.fromName} to ${w.toName}`
  const stop = watchLink('stop', w.stopToken)
  const state = (o: AlertOutage): string => (o.status === 'upcoming' ? `planned out from ${nyTime(o.startsAt)}` : 'is out now')
  const line = (o: AlertOutage): string =>
    `${o.stationName}: elevator ${o.equipmentNo} ${state(o)}` +
    ` (${o.reason ?? 'no reason given'}). Expected back ${nyTime(o.estimatedReturnAt)}.` +
    (o.alternativeRoute ? `\nMTA detour: ${o.alternativeRoute}` : '')
  const block = (o: AlertOutage): string =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td class="sf-bad" style="border-left:5px solid #9c1a14;padding:2px 0 2px 14px;">` +
    `<h2 class="sf-ink" style="margin:0 0 4px;font-family:${SANS};font-size:19px;line-height:1.3;font-weight:700;color:#111111;">${esc(o.stationName)}</h2>` +
    `<p class="sf-ink" style="margin:0;font-family:${SANS};font-size:16px;line-height:1.55;color:#111111;">Elevator ${esc(o.equipmentNo)} ${esc(state(o))}<br>Reason: ${esc(o.reason ?? 'not given')}<br>Expected back: ${esc(nyTime(o.estimatedReturnAt))}` +
    (o.alternativeRoute ? `<br><strong>MTA detour:</strong> ${esc(o.alternativeRoute)}` : '') +
    `</p></td></tr></table>`
  const first = outages[0]
  return {
    subject: `Elevator out on your route: ${first.stationName}${outages.length > 1 ? ` and ${outages.length - 1} more` : ''}`,
    text: `An elevator you rely on for ${route} is out of service.\n\n${outages.map(line).join('\n\n')}\n\nPlan a new step-free route: ${SITE_URL}\nCheck mta.info/elevators before you leave.\n\nStop these alerts: ${stop}`,
    html: layout({
      title: outages.length > 1 ? 'Elevators out on your route' : 'Elevator out on your route',
      preheader: `${first.stationName}: elevator ${first.equipmentNo} ${state(first)}.`,
      body:
        para(`This affects your step-free route <strong>${esc(route)}</strong>.`) +
        outages.map(block).join('') +
        button('Plan a new step-free route', SITE_URL) +
        para('Check mta.info/elevators before you leave.'),
      footer: `You asked for alerts on this route. ${link('Stop these alerts', stop)}`,
    }),
  }
}

/** Resend answered 4xx, so the email was definitely not sent. Timeouts and 5xx replies leave that open. */
export class EmailRejectedError extends Error {}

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
  if (!res.ok) {
    const message = `Resend ${res.status}: ${(await res.text()).slice(0, 200)}`
    throw res.status < 500 ? new EmailRejectedError(message) : new Error(message)
  }
}

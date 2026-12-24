import {createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {confirmWatch, fromPglite, getWatchStatus, upsertPendingWatch, type Db} from '@/lib/watch-store'

let db: Db | null
vi.mock('@/lib/watch-store', async (orig) => ({...(await orig<object>()), getWatchDb: () => db}))

import {POST} from './route'

const SECRET = `whsec_${Buffer.from('test-signing-key').toString('base64')}`
const OWN = 'StepFree <alerts@elizabethannstein.com>'

function signed(payload: unknown, opts: {age?: number; tamper?: boolean} = {}): Request {
  const body = JSON.stringify(payload)
  const timestamp = String(Math.floor(Date.now() / 1000) - (opts.age ?? 0))
  const signature = createHmac('sha256', Buffer.from('test-signing-key'))
    .update(`msg_1.${timestamp}.${body}`)
    .digest('base64')
  return new Request('http://localhost/api/webhooks/resend', {
    method: 'POST',
    headers: {
      'svix-id': 'msg_1',
      'svix-timestamp': timestamp,
      'svix-signature': `v1,AAAA v1,${signature}`,
    },
    body: opts.tamper ? `${body} ` : body,
  })
}

const event = (type: string, over: Record<string, unknown> = {}) => ({
  type,
  data: {email_id: 'e1', from: OWN, to: ['Rider@Example.com'], ...over},
})

const watch = (id: string, email: string) => ({
  id, email, emailHash: 'eh', tokenHash: id, stopToken: id, fromId: 'A', toId: 'B', fromName: 'A St', toName: 'B St', keyComplexes: ['A'], createdAt: '2026-12-01T00:00:00.000Z',
})

beforeEach(async () => {
  process.env.RESEND_WEBHOOK_SECRET = SECRET
  const pg = new PGlite()
  await pg.exec(readFileSync(join(__dirname, '../../../../../migrations/0001_watches.sql'), 'utf8'))
  db = fromPglite(pg)
  await upsertPendingWatch(db, watch('mine', 'rider@example.com'))
  await confirmWatch(db, 'mine', '2026-12-01T01:00:00.000Z')
  await upsertPendingWatch(db, watch('other', 'else@example.com'))
})

describe('POST /api/webhooks/resend', () => {
  it.each([
    ['a permanent bounce', event('email.bounced', {bounce: {type: 'Permanent'}})],
    ['a bounce with no type', event('email.bounced')],
    ['a spam complaint', event('email.complained')],
  ])('stops email after %s', async (_name, payload) => {
    expect((await POST(signed(payload))).status).toBe(200)
    expect(await getWatchStatus(db!, 'mine')).toBe('stopped')
    expect(await getWatchStatus(db!, 'other')).toBe('pending')
  })

  it.each([
    ['a temporary bounce', event('email.bounced', {bounce: {type: 'Transient'}})],
    ['a delivery', event('email.delivered')],
    [
      'another app on the same domain',
      event('email.bounced', {from: 'Other <other@elizabethannstein.com>'}),
    ],
  ])('ignores %s', async (_name, payload) => {
    expect((await POST(signed(payload))).status).toBe(200)
    expect(await getWatchStatus(db!, 'mine')).toBe('active')
  })

  it('rejects a changed body, an old timestamp and a missing signature', async () => {
    const bounce = event('email.bounced')
    expect((await POST(signed(bounce, {tamper: true}))).status).toBe(401)
    expect((await POST(signed(bounce, {age: 600}))).status).toBe(401)
    expect((await POST(new Request('http://localhost', {method: 'POST', body: '{}'}))).status).toBe(401)
    expect(await getWatchStatus(db!, 'mine')).toBe('active')
  })

  it('fails so Resend retries when the secret is missing', async () => {
    delete process.env.RESEND_WEBHOOK_SECRET
    expect((await POST(signed(event('email.bounced')))).status).toBe(500)
  })

  it('returns 500 when storage is not configured or fails', async () => {
    db = null
    expect((await POST(signed(event('email.bounced')))).status).toBe(500)
    db = {query: async () => {throw new Error('down')}, transaction: async () => {throw new Error('down')}}
    expect((await POST(signed(event('email.bounced')))).status).toBe(500)
  })
})

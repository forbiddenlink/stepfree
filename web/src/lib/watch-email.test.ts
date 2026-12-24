import {describe, expect, it} from 'vitest'
import {alertEmail, backInServiceEmail, confirmEmail, type AlertOutage} from './watch'
import type {BrokenTrip} from './watch-alerts'

const watch = {fromId: 'A', toId: 'B', fromName: '14 St <Union Sq>', toName: '34 St', stopToken: 'stop&1'}
const outage: AlertOutage = {
  _id: 'o1',
  complexId: 'A',
  stationName: 'Herald Sq & 6 Av',
  equipmentNo: 'EL215',
  status: 'active',
  estimatedReturnAt: '2026-12-24T17:00:00Z',
  reason: 'Repair',
  alternativeRoute: 'Take the <M7> bus',
}
const broken = (...outages: AlertOutage[]): BrokenTrip[] => outages.map((o) => ({outage: o, next: {ok: false} as BrokenTrip['next']}))

describe('watch emails', () => {
  it('escapes feed and station text in the HTML', () => {
    const {html} = alertEmail(watch, broken(outage))
    expect(html).toContain('14 St &lt;Union Sq&gt; to 34 St')
    expect(html).toContain('Herald Sq &amp; 6 Av')
    expect(html).toContain('Take the &lt;M7&gt; bus')
    expect(html).not.toContain('<M7>')
  })

  it('gives every alert a stop link in both versions', () => {
    for (const {html, text} of [alertEmail(watch, broken(outage)), backInServiceEmail(watch, [outage])]) {
      expect(text).toContain('/watch?a=stop&t=stop%261')
      expect(html).toContain('/watch?a=stop&amp;t=stop%261')
    }
  })

  it('names every outage in the HTML and text', () => {
    const {html, text, subject} = alertEmail(watch, broken(outage, {...outage, _id: 'o2', stationName: 'Times Sq', status: 'upcoming', startsAt: '2026-12-24T14:00:00Z'}))
    for (const body of [html, text]) expect(body).toMatch(/Herald Sq[\s\S]*Times Sq/)
    expect(html).toMatch(/planned to be out from .*Dec 24.*9:00 AM/)
    expect(subject).toContain('and 1 more')
  })

  it('says what to do before the outage details', () => {
    for (const body of Object.values(alertEmail(watch, broken(outage))).slice(1)) expect(body).toMatch(/No other step-free subway trip found[\s\S]*See the trip now[\s\S]*Expected back/)
  })

  it('names the elevator by where it goes and the station in the subject', () => {
    const named = {...outage, serving: 'mezzanine to platform.'}
    const alert = alertEmail(watch, broken(named))
    expect(alert.subject).toBe('Elevator out at Herald Sq & 6 Av')
    for (const body of [alert.html, alert.text, backInServiceEmail(watch, [named]).text]) expect(body).toContain('Mezzanine to platform (elevator EL215) is')
  })

  it('confirmation carries the link and how long it works', () => {
    const {html, text} = confirmEmail(watch, 'tok')
    for (const body of [html, text]) expect(body).toContain('48 hours')
    expect(text).toContain('/watch?a=confirm&t=tok')
    expect(html).toContain('/watch?a=confirm&amp;t=tok')
  })
})

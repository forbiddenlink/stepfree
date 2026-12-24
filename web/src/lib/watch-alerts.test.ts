import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import type {Network, Outage} from './network'
import {readTimetable} from './timetable'
import {alertEmail, backInServiceEmail, type AlertOutage} from './watch'
import {tripBreaker, withCurrentNames} from './watch-alerts'

const json = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const fixture = json('./fixtures/network.json') as Pick<Network, 'complexes' | 'equipment'>
const timetable = readTimetable(json('../data/schedule.json'))
const TUESDAY = new Date(`${timetable.validFrom.slice(0, 7)}-17T15:00:00Z`)
const WATCH = {fromId: '119', toId: '611', fromName: '1 Av', toName: 'Times Sq-42 St', stopToken: 'stop'}

const outage = (equipmentNo: string): AlertOutage => {
  const e = fixture.equipment.find((x) => x.equipmentNo === equipmentNo)!
  return {_id: `o-${equipmentNo}`, equipmentNo, complexId: e.complexId, stationName: '1 Av', status: 'active', reason: 'Repair'}
}
const broken = (nos: string[], others: string[] = []): ReturnType<ReturnType<typeof tripBreaker>> => {
  const open = [...nos, ...others].map((n): Outage => ({equipmentNo: n, complexId: outage(n).complexId, status: 'active'}))
  return tripBreaker({...fixture, timetable, outages: open}, TUESDAY)(WATCH, nos.map(outage))
}

describe('tripBreaker', () => {
  it('alerts for the only elevator at the start of the trip', () => {
    expect(broken(['EL292']).map((b) => b.outage.equipmentNo)).toEqual(['EL292'])
  })
  it('stays quiet about an elevator the trip does not use', () => {
    const elsewhere = fixture.equipment.find((e) => !['119', '611', '601', '602'].includes(e.complexId))!
    expect(broken([elsewhere.equipmentNo])).toEqual([])
  })
})

describe('emails', () => {
  it('tells the rider what to do instead and links to the trip', () => {
    const mail = alertEmail(WATCH, broken(['EL292']))
    expect(mail.text).toContain('Elevator EL292 is out now')
    expect(mail.text).toMatch(/Take this step-free trip instead|No other step-free subway trip found/)
    expect(mail.text).toContain('/trip?from=1-av-119&to=times-sq-42-st-611')
  })
  it('links to a station by its current name after the MTA renames it', () => {
    const complexes = [{complexId: '611', name: 'New Name'}]
    const mail = alertEmail(withCurrentNames(WATCH, complexes), broken(['EL292']))
    expect(mail.text).toContain('/trip?from=1-av-119&to=new-name-611')
  })
  it('says when an elevator is back', () => {
    const mail = backInServiceEmail(WATCH, [{equipmentNo: 'EL292', stationName: '1 Av <b>'}])
    expect(mail.subject).toContain('back in service')
    expect(mail.html).toContain('1 Av &lt;b&gt;')
  })
})

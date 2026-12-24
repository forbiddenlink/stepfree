import {describe, expect, it} from 'vitest'
import {alertsFor, readAlerts} from './alerts'
import type {Trip} from './trip'

const T = Date.parse('2026-12-01T17:00:00Z') / 1000
const feed = (type: string, informed: object[], text = 'Text', period = {start: T - 600, end: T + 7200}): unknown => ({
  entity: [{id: 'a', alert: {active_period: [period], informed_entity: informed, header_text: {translation: [{language: 'en', text}]}, 'transit_realtime.mercury_alert': {alert_type: type}}}],
})
const trip = {
  legs: [{line: '6', route: '6', dir: 'N', from: {stop: '635'}, to: {stop: '626'}, stopIds: ['635', '631', '626'], departAt: new Date(T * 1000).toISOString(), arriveAt: new Date((T + 1200) * 1000).toISOString()}],
} as unknown as Trip
const match = (...args: Parameters<typeof feed>): ReturnType<typeof alertsFor> => alertsFor(trip, readAlerts(feed(...args)))

describe('alertsFor', () => {
  it('warns when the train skips the stop where the rider gets off', () => {
    expect(match('Planned - Stops Skipped', [{route_id: '6', stop_id: '626', direction_id: 0}])).toMatchObject([{type: 'Stops Skipped', blocks: true, line: '6'}])
  })
  it('ignores a skipped stop the rider only passes, and the other direction', () => {
    expect(match('Planned - Stops Skipped', [{route_id: '6', stop_id: '631'}])).toEqual([])
    expect(match('Planned - Stops Skipped', [{route_id: '6', stop_id: '626', direction_id: 1}])).toEqual([])
  })
  it('counts the express variant as the same line, and delays as a note', () => {
    expect(match('Delays', [{route_id: '6X'}])).toMatchObject([{blocks: false}])
  })
  it('ignores alerts for another line or another time', () => {
    expect(match('Suspended', [{route_id: '4'}])).toEqual([])
    expect(match('Suspended', [{route_id: '6'}], 'Text', {start: T + 90_000, end: T + 99_000})).toEqual([])
  })
  it('treats a suspension as able to break the trip', () => {
    expect(match('Planned - Suspended', [{route_id: '6'}])).toMatchObject([{blocks: true}])
  })
  it('fails loudly on a feed it does not understand', () => {
    expect(() => readAlerts({})).toThrow('Unexpected')
  })
})

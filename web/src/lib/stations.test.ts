import {readFileSync} from 'node:fs'
import {describe, expect, it} from 'vitest'
import {fromNyLocal, nyDateTime, percent, recordText, toNyLocal} from './format'
import type {Complex} from './network'
import {searchStations, stationFromParam, stationOption, stationSlug} from './stations'

const {complexes} = JSON.parse(readFileSync(new URL('./fixtures/network.json', import.meta.url), 'utf8')) as {complexes: Complex[]}
const options = complexes.map(stationOption)
const names = (q: string): string[] => searchStations(options, q).map((o) => o.name)

describe('searchStations', () => {
  it('finds a station from the start of any word', () => {
    expect(names('yank')[0]).toContain('Yankee')
    expect(names('times')[0]).toContain('Times Sq')
  })
  it('narrows by line', () => {
    const all = searchStations(options, '125')
    const q = searchStations(options, '125 a')
    expect(all.length).toBeGreaterThan(q.length)
    expect(q.every((o) => o.lines.includes('A') || /\ba/i.test(o.name))).toBe(true)
  })
  it('returns nothing for an empty box', () => expect(names('  ')).toEqual([]))
})

describe('stationFromParam', () => {
  it('reads its own links', () => {
    for (const c of complexes) expect(stationFromParam(complexes, stationSlug(c))).toEqual({kind: 'match', complex: c})
  })
  it('reads a bare number as a street, never a station id', () => {
    const r = stationFromParam(complexes, '125')
    expect(r.kind === 'match' && r.complex.complexId === '125').toBe(false)
  })
})

describe('New York time', () => {
  it('round-trips through the date field in winter and summer', () => {
    expect(fromNyLocal('2026-12-24T16:05')?.toISOString()).toBe('2026-12-24T21:05:00.000Z')
    expect(fromNyLocal('2027-07-01T00:30')?.toISOString()).toBe('2027-07-01T04:30:00.000Z')
    expect(toNyLocal(new Date('2026-12-24T21:05:00Z'))).toBe('2026-12-24T16:05')
  })
  it('refuses times the clock skips and dates that do not exist', () => {
    expect(fromNyLocal('2027-03-14T02:30')).toBeNull()
    expect(fromNyLocal('2027-02-29T12:00')).toBeNull()
    expect(fromNyLocal('2027-03-14T03:00')?.toISOString()).toBe('2027-03-14T07:00:00.000Z')
    expect(fromNyLocal('2027-11-07T01:30')).not.toBeNull()
  })
  it('refuses nonsense', () => {
    for (const s of ['', 'now', '2026-13-40T99:99', '2026-12-24']) expect(fromNyLocal(s)).toBeNull()
  })
  it('shows the date in New York', () => expect(nyDateTime('2026-12-25T03:30:00Z', new Date('2026-12-20T00:00:00Z'))).toBe('Dec 24, 10:30 PM'))
  it('never rounds an imperfect record to 100%', () => expect(percent(0.999)).toBe('99%'))
})

describe('recordText', () => {
  it('names the months the figure covers', () => {
    expect(recordText({availability12mo: 0.984, recordMonths: 12, recordTo: '2026-07-01'})).toBe('98% of the 12 months to July 2026')
  })
  it('says when the MTA left months blank', () => {
    expect(recordText({availability12mo: 0.66, recordMonths: 4, recordTo: '2026-07-01'})).toBe('66% of the 4 months on record in the year to July 2026')
  })
  it('says nothing without a record', () => expect(recordText({})).toBeNull())
})

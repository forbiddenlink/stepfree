// What the map draws: every station's place and access, worked out on the server.
import land from '../data/land.json'
import shapes from '../data/shapes.json'
import type {Network, Outage} from './network'
import {stationSlug} from './stations'
import {createPlanner, elevatorImpacts, platformsAt, reachableFrom, withOutages, type Planner} from './trip'

export type MapState = 'start' | 'open' | 'some' | 'cut' | 'unconfirmed' | 'none'
export type MapStation = {id: string; slug: string; name: string; borough: string; lines: string[]; x: number; y: number; state: MapState; minutes?: number}
export type Impact = {equipmentNo: string; station: string; serving?: string; lost: string[]}
export type MapReport = {stations: MapStation[]; impacts: Impact[]; broken?: {equipmentNo: string; station: string}}

const LAND = land as unknown as Array<{name: string; rings: Array<Array<[number, number]>>}>
const SHAPES = shapes as unknown as Array<{line: string; points: Array<[number, number]>}>
const WEST = -74.262
const NORTH = 40.921
const SCALE = 1900
const SQUASH = Math.cos((40.7 * Math.PI) / 180)
export const MAP_SIZE = {width: Math.round(0.565 * SCALE * SQUASH), height: Math.round(0.43 * SCALE)}
const project = ([lng, lat]: [number, number]): [number, number] => [Math.round((lng - WEST) * SQUASH * SCALE * 10) / 10, Math.round((NORTH - lat) * SCALE * 10) / 10]
const path = (points: Array<[number, number]>): string => `M${points.map((p) => project(p).join(' ')).join('L')}`

export const LAND_PATHS: string[] = LAND.map((b) => b.rings.map((r) => `${path(r)}Z`).join(''))
export const LINE_PATHS: Array<{line: string; d: string}> = SHAPES.map((s) => ({line: s.line, d: path(s.points)}))

/** With no start, a station's own access. A closed platform anywhere in it counts as cut. */
function ownState(p: Planner, id: string): MapState {
  const views = platformsAt(p, id)
  if (views.some((v) => v.state === 'cut')) return 'cut'
  const open = views.filter((v) => v.state === 'open').length
  if (open) return open === views.length ? 'open' : 'some'
  return views.some((v) => v.state === 'unknown') ? 'unconfirmed' : 'none'
}

export function mapReport(network: Network, at: Date, fromId?: string, brokenNo?: string): MapReport {
  const base = createPlanner(network, at)
  const equipment = brokenNo ? base.equipment.get(brokenNo) : undefined
  const outage: Outage | undefined = equipment && {complexId: equipment.complexId, equipmentNo: equipment.equipmentNo, status: 'active'}
  const p = outage ? withOutages(base, [...network.outages, outage]) : base
  const reach = fromId ? reachableFrom(p, fromId) : undefined
  const nameOf = (id: string): string => base.complexes.get(id)?.name ?? id
  const stations = network.complexes.flatMap((c): MapStation[] => {
    if (!c.location) return []
    const s = reach?.states.get(c.complexId)
    const state: MapState = !reach ? ownState(p, c.complexId) : s === 'reachable' ? 'open' : s === 'limited' ? 'some' : (s ?? 'none')
    const [x, y] = project([c.location.lng, c.location.lat])
    const minutes = state === 'open' ? reach?.reachable.get(c.complexId) : undefined
    return [{id: c.complexId, slug: stationSlug(c), name: c.name, borough: c.borough ?? '', lines: c.lines ?? [], x, y, state, ...(minutes !== undefined && {minutes})}]
  })
  return {
    stations,
    impacts: fromId ? elevatorImpacts(base, fromId).slice(0, 5).map(({equipment: e, lost}) => ({equipmentNo: e.equipmentNo, station: nameOf(e.complexId), serving: e.serving, lost: lost.map(nameOf)})) : [],
    ...(equipment && {broken: {equipmentNo: equipment.equipmentNo, station: nameOf(equipment.complexId)}}),
  }
}

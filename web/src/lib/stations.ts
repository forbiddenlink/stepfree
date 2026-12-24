// Station names, links, and lookup. No server imports, so the search box in the browser uses the same rules.
import type {Complex} from './network'

/**
 * data.ny.gov names complexes "72 St - Station" or "Fulton St (A,C,J,Z,2,3,4,5)". Riders say neither, and the
 * suffixes hide same-name stops from each other: "Fulton St" matched only the G stop with no elevator. The
 * lines are shown separately, so drop line-list parentheses ("(110 St)" is kept) and the "- Station" suffix.
 */
export const cleanStationName = (name: string): string =>
  name
    .replace(/\s*\([A-Z0-9]{1,2}(?:,[A-Z0-9]{1,2})*\)/g, '')
    .replace(/\s*-\s*Station$/i, '')
    .trim() || name

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/\bcenter\b/g, 'ctr')
    .replace(/\bbroadway\b/g, 'bway')
    .replace(/\bterminal\b/g, 'term')
    .replace(/\bturnpike\b/g, 'tpke')
    .replace(/\bparkway\b/g, 'pkwy')
    .replace(/\bjunction\b/g, 'jct')
    .replace(/\bheights\b/g, 'hts')
    .replace(/\bstreet\b/g, 'st')
    .replace(/\bavenue\b/g, 'av')
    .replace(/\bsquare\b/g, 'sq')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Loose station-name match: "72 st", "72nd", "times sq", "72 st q" -> candidate complexes, best first. */
export function matchStation(complexes: Complex[], query: string): Complex[] {
  const q = norm(query)
  if (!q) return []
  // A complex is known by its own name and by the names of the stations inside it.
  const namesOf = (c: Complex): string[] => [c.name, ...(c.stopNames ?? [])]
  const exact = complexes.filter((c) => namesOf(c).some((n) => norm(n) === q))
  // "Atlantic Av" is exactly the L stop, but "Atlantic Av-Barclays Ctr" starts the same way and is what
  // most riders mean. An exact match is decisive only when no other station name begins with it.
  const extended = complexes.filter((c) => !exact.includes(c) && namesOf(c).some((n) => norm(n).startsWith(`${q} `)))
  if (exact.length === 1) return [...exact, ...extended]

  const tokens = q.split(' ').filter(Boolean)
  function scoreName(c: Complex, n: string): number {
    const nameTokens = n.split(' ')
    const lines = (c.lines ?? []).map((l) => l.toLowerCase())
    const boro = (c.borough ?? '').toLowerCase()

    if (n === q) return 100

    const lineMatches = tokens.filter((t) => lines.includes(t)).length
    const allTokensMatch = tokens.every(
      (t) => nameTokens.includes(t) || lines.includes(t) || boro.includes(t),
    )

    let score = 0
    if (allTokensMatch && nameTokens.some((t) => tokens.includes(t))) {
      score = 80 + lineMatches * 15 + (c.adaStatus === 'full' ? 5 : 0)
    } else if (n.startsWith(q)) {
      score = 50 + (c.adaStatus === 'full' ? 5 : 0)
    } else if (tokens.every((t) => nameTokens.includes(t))) {
      score = 20 + (c.adaStatus === 'full' ? 5 : 0)
    } else if (tokens.filter((t) => nameTokens.includes(t)).length >= 2) {
      score = 10 + tokens.filter((t) => nameTokens.includes(t)).length
    }
    return score
  }

  const scored = complexes
    .map((c) => ({c, score: Math.max(...namesOf(c).map((name) => scoreName(c, norm(name))))}))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)

  if (scored.length === 0) return []
  const maxScore = scored[0].score
  return scored
    .filter((x) => (maxScore >= 80 ? x.score >= maxScore - 10 : x.score > 0))
    .map((x) => x.c)
}

export type StationResolution =
  | {kind: 'match'; complex: Complex}
  | {kind: 'ambiguous'; candidates: Complex[]}
  | {kind: 'none'}

/**
 * Resolve a rider's station reference without guessing. A known complexId (from an earlier
 * clarification) wins; a single name match is used; anything else goes back to the rider.
 * Never pick the "best" of several matches: an accessible look-alike is a different trip.
 */
export function resolveStation(complexes: Complex[], query: string, complexId?: string): StationResolution {
  const byId = complexId ? complexes.find((c) => c.complexId === complexId) : undefined
  if (byId) return {kind: 'match', complex: byId}
  const matches = matchStation(complexes, query)
  if (matches.length === 0) return {kind: 'none'}
  if (matches.length === 1) return {kind: 'match', complex: matches[0]}
  return {kind: 'ambiguous', candidates: matches.slice(0, 6)}
}

export const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** "times-sq-42-st-611". The id keeps the four different 125 St stations apart. */
export const stationSlug = (c: {name: string; complexId: string}): string => `${slugify(c.name)}-${c.complexId}`

/** What the search box needs to know about a station. */
export type StationOption = {
  id: string
  slug: string
  name: string
  lines: string[]
  borough: string
  ada: 'full' | 'partial' | 'none'
  /** Other names riders use, for search only. */
  aka?: string[]
  /** Latitude and longitude, for "use my location". */
  at?: [number, number]
}

export const ADA_LABEL: Record<StationOption['ada'], string> = {full: 'Step-free', partial: 'Some platforms step-free', none: 'Stairs only'}

export const stationOption = (c: Complex): StationOption => ({
  id: c.complexId,
  slug: stationSlug(c),
  name: c.name,
  lines: c.lines ?? [],
  borough: c.borough ?? '',
  ada: c.adaStatus ?? 'none',
  ...(c.stopNames?.some((n) => n !== c.name) && {aka: c.stopNames.filter((n) => n !== c.name)}),
  ...(c.location && {at: [c.location.lat, c.location.lng] as [number, number]}),
})

/** Search-as-you-type: every word must start a word of the name, name a line, or start the borough. */
export function searchStations(options: StationOption[], query: string, limit = 8): StationOption[] {
  const q = norm(query)
  if (!q) return []
  const tokens = q.split(' ')
  const ADA = {full: 0, partial: 1, none: 2}
  return options
    .flatMap((o) => {
      const names = [o.name, ...(o.aka ?? [])].map(norm)
      const lines = o.lines.map((l) => l.toLowerCase())
      const boro = norm(o.borough).split(' ')
      const hit = names.some((n) => {
        const words = n.split(' ')
        return tokens.some((t) => words.some((w) => w.startsWith(t))) && tokens.every((t) => words.some((w) => w.startsWith(t)) || lines.includes(t) || boro.some((w) => w.startsWith(t)))
      })
      if (!hit) return []
      const rank = names.includes(q) ? 0 : names.some((n) => n.startsWith(q)) ? 1 : 2
      return [{o, rank}]
    })
    .sort((a, b) => a.rank - b.rank || ADA[a.o.ada] - ADA[b.o.ada] || b.o.lines.length - a.o.lines.length || a.o.name.localeCompare(b.o.name, 'en', {numeric: true}))
    .slice(0, limit)
    .map((x) => x.o)
}

/** A station from a link: its slug, or whatever a rider typed. A bare number is a street, never an id. */
export function stationFromParam(complexes: Complex[], value: string): StationResolution {
  const linked = complexes.find((c) => stationSlug(c) === value)
  return linked ? {kind: 'match', complex: linked} : resolveStation(complexes, value)
}

export type TripLink = {from: string; to: string; at?: string; without?: string[]; avoid?: string[]}
/** The address of a trip. `from` and `to` are station slugs, `at` a New York local time. */
export function tripHref({from, to, at, without, avoid}: TripLink): string {
  const q = new URLSearchParams({from, to})
  if (at) q.set('at', at)
  if (without?.length) q.set('without', without.join(','))
  if (avoid?.length) q.set('avoid', avoid.join(','))
  return `/trip?${q.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')}`
}
export const stationHref = (slug: string): string => `/station/${slug}`

/** Accessible stations nearest a point, closest first. Runs in the browser, so a rider's location never leaves it. */
export function nearestAccessible(options: StationOption[], lat: number, lng: number, limit = 5): StationOption[] {
  const squash = Math.cos((lat * Math.PI) / 180)
  const away = ([a, b]: [number, number]): number => Math.hypot(a - lat, (b - lng) * squash)
  return options
    .filter((o): o is StationOption & {at: [number, number]} => o.at !== undefined && o.ada !== 'none')
    .sort((a, b) => away(a.at) - away(b.at))
    .slice(0, limit)
}

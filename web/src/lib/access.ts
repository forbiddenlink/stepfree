// Which elevators a rider needs to get from the street to one platform.
//
// The MTA describes each elevator in a sentence ("mezzanine to uptown 1/2/3 platform"), not as data. This file
// reads those sentences into the two ends of the ride and the platforms it serves, then groups a station's
// elevators into the steps between street and train. A platform is open when every step has a working elevator.
//
// Text that cannot be read is never treated as a way in: it can only make an answer more cautious.
import type {EquipmentInfo} from './network'
import type {Dir, Timetable} from './timetable'

export type Platform = {stop: string; line: string; dir: Dir}
export type StepName = 'street' | 'middle' | 'platform' | 'direct'
type Level = 'street' | 'mezzanine' | 'platform'

export type Access =
  /** The MTA lists the station as accessible and it has no elevator to break. */
  | {kind: 'level'}
  | {kind: 'closed'; why: 'not-accessible' | 'direction' | 'unknown'}
  | {kind: 'elevators'; steps: Record<StepName, string[]>}

/** Accessible in one direction, but through an elevator the MTA publishes no status for (Hoyt St, EL744X). */
const NO_STATUS = new Set(['233'])

/** Places where the MTA's sentence does not say enough. Keyed by stop, line, and direction; {} means level access. */
const KNOWN: Record<string, Partial<Record<StepName, string[]>>> = {
  // Coney Island: the N platform is level with the concourse. The D is reached from it over the overpass.
  'D43|D|N': {middle: ['EL701'], platform: ['EL702']},
  'D43|D|S': {middle: ['EL701'], platform: ['EL702']},
  'D43|N|N': {},
  'D43|N|S': {},
  // Beach 67 St: one sentence describes both the street elevator and the Manhattan-bound platform.
  'H06|A|N': {direct: ['EL480']},
  // Prospect Park: "Manhattan-bound B/Q service and Franklin Shuttle".
  'D26|S|N': {direct: ['EL382']},
  'D26|S|S': {direct: ['EL382']},
  // Roosevelt Island is in Manhattan, so "Manhattan-bound" cannot be told from the borough.
  'B06|F|S': {direct: ['EL403']},
  'B06|M|S': {direct: ['EL403']},
}

const LINE = '(?:SIR|[1-7ABCDEFGJLMNQRSWZ])'
const LINES = `${LINE}(?:\\s*(?:/|,\\s*and\\s|,|\\band\\b|&)\\s*${LINE})*`
const MENTION = new RegExp(`(uptown|downtown|northbound|southbound|(?:both|all) directions|[- ]bound)`, 'gi')

/** Both ends of an elevator ride, and the part of the sentence that says which platforms it serves. */
export function readLevels(serving: string): {from: Level; to: Level; about: string; alsoMezzanine: boolean} {
  const [, head, tail] = serving.trim().match(/^(.*?)\s*\bto\b\s*(.*)$/is) ?? [, serving, '']
  const corner = /corner|\b(?:st|street|av|ave|blvd|pl|rd|hwy)\b.*(?:&|\band\b|between)|\bplaza\b|^street/i.test(head.replace(/\([^)]*\)/g, (p) => (/corner/i.test(p) ? 'corner' : '')))
  const from: Level = /\bplatform\b/i.test(head) ? 'platform' : !corner && /mezzanine|concourse|passageway|overpass|underpass|balcony|\blevel\b/i.test(head) ? 'mezzanine' : 'street'
  const target = tail.split(/\bfor\b|\bwith\b|\band access\b/i)[0]
  const to: Level = /\bplat(?:form)?s?\b/i.test(target)
    ? 'platform'
    : /mezzanine|concourse|passageway|overpass|underpass|balcony|level|landing|control area/i.test(target)
      ? 'mezzanine'
      : /corner.*bound|(?:uptown|downtown) [A-Z1-7]\b/i.test(serving)
        ? 'platform'
        : 'mezzanine'
  // "... and access to 4/5 via the 2/3 platform" describes where the ride can lead, not where this elevator stops.
  const own = (from === 'platform' ? serving : tail || serving).replace(/\s+(?:and|for|with|providing) access\b.*$/is, '')
  const about = own.search(MENTION) >= 0 || from === 'platform' ? own : tail || serving
  // One elevator can stop at both: "to Flushing-bound 7 platform & E/F/M/R/7 mezzanines".
  const alsoMezzanine = from === 'street' && to === 'platform' && /mezzanine/i.test(target)
  return {from, to, alsoMezzanine, about: alsoMezzanine ? target.split(/&|\band\b/).filter((x) => /\bplat/i.test(x)).join(' and ') : about}
}

const words = (s: string): string =>
  s.toLowerCase().replace(/(\d+)(?:st|nd|rd|th)\b/g, '$1').replace(/\bavenue\b|\bave\b/g, 'av').replace(/\bpk\b/g, 'park').replace(/\bmn\b/g, 'main').replace(/^\s*the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim()

const BOROUGH: Record<string, string> = {manhattan: 'M', brooklyn: 'Bk', queens: 'Q', bronx: 'Bx'}

/** "Manhattan-bound" or "Canarsie-bound" as a direction for one line at one stop. Empty when it cannot be told. */
function boundFor(name: string, stop: string, line: string, t: Timetable): Dir[] {
  const n = words(name)
  if (!n) return []
  const here = t.stops[stop]
  const labelled = (['N', 'S'] as const).filter((d) => {
    const l = words((d === 'N' ? here.north : here.south) ?? '')
    return l && (l === n || l.split(' ').join(' ').startsWith(n) || n.startsWith(l))
  })
  if (labelled.length === 1) return labelled
  const after = (d: Dir): string[] =>
    t.patterns.flatMap((p) => {
      const i = p.line === line && p.dir === d ? p.stops.indexOf(stop) : -1
      return i < 0 ? [] : p.stops.slice(i + 1)
    })
  const only = (test: (d: Dir) => boolean): Dir[] => {
    const hit = (['N', 'S'] as const).filter(test)
    return hit.length === 1 ? hit : []
  }
  const code = BOROUGH[n]
  if (code) {
    const passes = here.borough === code ? [] : only((d) => after(d).some((s) => t.stops[s].borough === code))
    return passes.length ? passes : only((d) => { const last = after(d).at(-1); return last !== undefined && t.stops[last].borough === code })
  }
  // Trains "bound" for the stop you are standing at arrive in the direction that ends here.
  if (words(here.name).startsWith(n)) return only((d) => after(d).length === 0)
  return only((d) => after(d).some((s) => { const name = words(t.stops[s].name); return ` ${name} `.includes(` ${n} `) || n.startsWith(name) }))
}

/** Directions of `line` at `stop` that this sentence covers. `unread` means it names a direction we cannot resolve. */
export function readDirections(about: string, stop: string, line: string, t: Timetable, lines: string[] = [line]): {dirs: Dir[]; unread: boolean; otherLines?: boolean} {
  const text = about.replace(/bound-platform/gi, '-bound platform').replace(/\([^)]*\)/g, ' ')
  const mentions = [...text.matchAll(MENTION)]
  if (mentions.length === 0) return {dirs: ['N', 'S'], unread: false}
  const dirs = new Set<Dir>()
  let unread = false
  let named = false
  let from = 0
  for (const [i, m] of mentions.entries()) {
    const word = m[0].toLowerCase().trim()
    const end = m.index + m[0].length
    const before = text.slice(from, m.index)
    const afterText = text.slice(end, mentions[i + 1]?.index)
    const following = afterText.match(new RegExp(`^\\s*(?:platforms? for )?(${LINES})\\b(?!\\s*(?:St|Av|Ave)\\b)`))
    const both = /directions/.test(word)
    const preceding = both ? before.match(new RegExp(`(?:^|\\s)(${LINES})(?:\\s+(?:train|platforms?|service|mezzanine|for|in))*\\s*(?:in\\s*)?$`)) : null
    const list = (following && !both ? following[1] : preceding?.[1])?.match(new RegExp(LINE, 'g'))
    from = following && !both ? end + following[0].length : end
    if (list) named = true
    if (list && !list.includes(line)) continue
    if (both) ['N', 'S'].forEach((d) => dirs.add(d as Dir))
    else if (/uptown|north/.test(word)) dirs.add('N')
    else if (/downtown|south/.test(word)) dirs.add('S')
    else {
      const names = before
        .split(/\b(?:to|for|platforms?|service)\b/i)
        .at(-1)!
        .replace(/^\s*(?:and|the|,)\s+/i, '')
        .split(/,|\/|&|\band\b/)
        .filter((x) => x.trim())
      // The M does not go to Jamaica, but it shares the platform of an F that does.
      const found = names.flatMap((x) => [line, ...(list ?? lines)].map((l) => boundFor(x, stop, l, t)).find((d) => d.length) ?? [])
      found.forEach((d) => dirs.add(d))
      if (names.length && !found.length) unread = true
    }
  }
  if (dirs.size === 0 && named && !unread) {
    const everyLine = [...text.matchAll(new RegExp(`(?:^|\\s)(${LINES})(?=\\s|$|[.,])`, 'g'))].flatMap((m) => m[1].match(new RegExp(LINE, 'g')) ?? [])
    // "Jamaica-bound E/F service and M/R terminal" serves the M with no direction given; "uptown 6 platform" does not serve the F.
    return everyLine.includes(line) ? {dirs: ['N', 'S'], unread: false} : {dirs: [], unread: false, otherLines: true}
  }
  return {dirs: [...dirs], unread}
}

const EMPTY = (): Record<StepName, string[]> => ({street: [], middle: [], platform: [], direct: []})

/** The steps between street and one platform, from the elevators at its complex. */
export function platformAccess({stop, line, dir}: Platform, atComplex: EquipmentInfo[], t: Timetable): Access {
  const s = t.stops[stop]
  if (!s || (!s.ada[0] && !s.ada[1])) return {kind: 'closed', why: 'not-accessible'}
  // One-direction stations: the MTA says which side has access. 86 St is uptown local only, so the 4 and 5 stay out.
  if (!s.ada[dir === 'N' ? 0 : 1]) return {kind: 'closed', why: 'direction'}
  if (/local/i.test(s.note ?? '') && (line === '4' || line === '5')) return {kind: 'closed', why: 'direction'}
  const known = KNOWN[`${stop}|${line}|${dir}`]
  if (known) return Object.keys(known).length ? {kind: 'elevators', steps: {...EMPTY(), ...known}} : {kind: 'level'}
  if (atComplex.length === 0) return NO_STATUS.has(stop) ? {kind: 'closed', why: 'unknown'} : {kind: 'level'}

  // Elevators list daytime lines. A night or rerouted train uses the platform of the lines that normally stop here,
  // which is only certain when those lines all share one.
  if (!s.lines.includes(line) && !atComplex.some((e) => e.lines?.includes(line))) {
    const usual = s.lines.map((l) => platformAccess({stop, line: l, dir}, atComplex, t))
    return usual.length && usual.every((a) => JSON.stringify(a) === JSON.stringify(usual[0])) ? usual[0] : {kind: 'closed', why: 'unknown'}
  }

  const serves = (e: EquipmentInfo): boolean => {
    if (e.lines?.includes(line)) return true
    // The MTA's line list can miss a platform its own sentence names: "downtown A/C/E platform to ..." lists only B/D/F/M.
    const named = readLevels(e.serving ?? '').about.matchAll(new RegExp(`(${LINES})\\s+platforms?\\b`, 'g'))
    return [...named].some((m) => m[1].match(new RegExp(LINE, 'g'))?.includes(line))
  }
  const mine = atComplex.filter(serves)
  // Accessible per the MTA, with elevators for other lines only: this platform is reached by ramp or at street level.
  if (mine.length === 0 && s.lines.includes(line)) return {kind: 'level'}
  const read = mine.map((e) => {
      const levels = readLevels(e.serving ?? e.shortDescription ?? '')
      return {no: e.equipmentNo, ...levels, ...readDirections(levels.about, stop, line, t, e.lines)}
    })
  let guess = false
  const collect = (d: Dir): Record<StepName, string[]> => {
    const steps = EMPTY()
    for (const r of read) {
      const ends = [r.from, r.to]
      const step: StepName = ends.includes('platform') ? (ends.includes('street') ? 'direct' : 'platform') : ends.includes('street') ? 'street' : 'middle'
      if (r.unread) guess = true
      if (r.dirs.includes(d)) steps[step].push(r.no)
      // Street to another line's platform, listed for this line too: it is the way into the station.
      else if (r.otherLines && step !== 'platform') steps[step === 'direct' ? 'street' : step].push(r.no)
      if (r.alsoMezzanine && !steps.street.includes(r.no)) steps.street.push(r.no)
    }
    return steps
  }
  const reaches = (x: Record<StepName, string[]>): boolean => x.direct.length + x.platform.length > 0
  const own = collect(dir)
  if (reaches(own)) return {kind: 'elevators', steps: own}
  if (guess) return {kind: 'closed', why: 'unknown'}
  // At the end of a line both directions use the same tracks, and the MTA describes only the one that leaves.
  const other = collect(dir === 'N' ? 'S' : 'N')
  const goesOn = (d: Dir): boolean => t.patterns.some((p) => p.line === line && p.dir === d && p.stops.indexOf(stop) >= 0 && p.stops.at(-1) !== stop)
  if (reaches(other) && !(goesOn('N') && goesOn('S'))) return {kind: 'elevators', steps: other}
  if (own.street.length) return {kind: 'elevators', steps: own}
  return {kind: 'closed', why: 'unknown'}
}

/** Steps a rider needs, given which elevators are out. Null when the platform cannot be reached. */
export function openSteps(access: Access, isOut: (no: string) => boolean): {step: StepName; working: string[]; out: string[]}[] | null {
  if (access.kind === 'level') return []
  if (access.kind === 'closed') return null
  const view = (step: StepName): {step: StepName; working: string[]; out: string[]} => ({
    step,
    working: access.steps[step].filter((n) => !isOut(n)),
    out: access.steps[step].filter(isOut),
  })
  const direct = view('direct')
  if (direct.working.length) return [direct]
  const chain = (['street', 'middle', 'platform'] as const).map(view).filter((v) => v.working.length + v.out.length)
  if (chain.length === 0 || chain.some((v) => v.working.length === 0)) return null
  // Street elevators alone do not prove a way down to a platform that also has its own street elevator.
  if (access.steps.direct.length && !access.steps.platform.length) return null
  return chain
}

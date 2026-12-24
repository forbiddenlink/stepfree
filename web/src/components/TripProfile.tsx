import type { Leg, Trip } from "@/lib/trip";
import { getLineColor } from "./LineBullet";

const [W, H] = [360, 84];
const STREET = 38;
/** Platform height for each way the MTA says a station is built. */
const LEVEL: Record<string, number> = { Elevated: 14, Viaduct: 14, Embankment: 24, "At Grade": STREET, "Open Cut": 54, Subway: 68 };
const level = (structure: string): number => LEVEL[structure] ?? LEVEL.Subway;

/**
 * The trip from the side: street, elevator shafts, and trains above or below ground. Decorative, because the
 * steps under it say the same thing in words.
 */
export function TripProfile({ trip }: { trip: Trip }): React.JSX.Element {
  const PAD = 14;
  const total = trip.legs.reduce((n, l) => n + Math.max(l.minutes, 3), 0);
  const gap = trip.legs.length > 1 ? 18 : 0;
  const scale = (W - 2 * PAD - gap * (trip.legs.length - 1)) / total;
  const runs = trip.legs.reduce<Array<{ leg: Leg; x1: number; x2: number }>>((all, leg) => {
    const x1 = all.length ? all[all.length - 1].x2 + gap : PAD;
    return [...all, { leg, x1, x2: x1 + Math.max(leg.minutes, 3) * scale }];
  }, []);
  const last = runs[runs.length - 1];
  const shaft = (key: string, x: number, y1: number, y2: number): React.JSX.Element =>
    y1 === y2 ? (
      <circle key={key} cx={x} cy={y1} r="5" className="fill-background stroke-foreground" strokeWidth="2.5" />
    ) : (
      <g key={key} className="fill-background stroke-foreground" strokeWidth="2.5">
        <rect x={x - 5} y={Math.min(y1, y2) - 5} width="10" height={Math.abs(y1 - y2) + 10} rx="1.5" />
        <path d={`M${x - 2.4} ${(y1 + y2) / 2 - 2}l2.4-3 2.4 3M${x - 2.4} ${(y1 + y2) / 2 + 2}l2.4 3 2.4-3`} fill="none" strokeWidth="1.5" />
      </g>
    );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-2xl" aria-hidden="true">
      <path d={`M0 ${STREET}H${W}`} className="stroke-line" strokeWidth="1.5" strokeDasharray="2 5" strokeLinecap="round" />
      {runs.map(({ leg, x1, x2 }, i) => {
        const [y1, y2] = [level(leg.from.structure), level(leg.to.structure)];
        const mid = (x1 + x2) / 2;
        const { bg, fg } = getLineColor(leg.line);
        return (
          <g key={i}>
            <path d={`M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`} fill="none" stroke={bg} strokeWidth="7" />
            <circle cx={mid} cy={(y1 + y2) / 2} r="10" fill={bg} />
            <text x={mid} y={(y1 + y2) / 2} dy="0.36em" textAnchor="middle" fontSize={leg.line.length > 1 ? 8 : 13} fontWeight="800" fill={fg}>
              {leg.line}
            </text>
          </g>
        );
      })}
      {shaft("start", runs[0].x1, STREET, level(runs[0].leg.from.structure))}
      {runs.slice(1).map((r, i) => {
        const before = runs[i];
        const [a, b] = [level(before.leg.to.structure), level(r.leg.from.structure)];
        const x = (before.x2 + r.x1) / 2;
        // A change on one level usually goes up to a mezzanine and back down.
        const steps = trip.places[i + 1].steps.length > 0;
        return (
          <g key={`change-${i}`}>
            <path d={`M${before.x2} ${a}H${x}M${x} ${b}H${r.x1}`} className="stroke-foreground" strokeWidth="2.5" />
            {shaft("s", x, a, a === b && steps ? a + (a > STREET ? -14 : 14) : b)}
          </g>
        );
      })}
      {shaft("end", last.x2, STREET, level(last.leg.to.structure))}
    </svg>
  );
}

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FeedBanner, FeedChip, useFeedFreshness } from "@/components/FeedStatus";
import { LineBullet } from "@/components/LineBullet";
import { SiteBar } from "@/components/SiteBar";
import type { Complex, EquipmentInfo, Outage } from "@/lib/graph";
import { asOutage, elevatorImpacts, reachableFrom, segmentKey, type StationState } from "@/lib/reachability";

const TIMES_SQ = "611";
const WIDTH = 1000;
const PAD = 24;

const GROUPS: Array<{ state: StationState; title: string; note?: string }> = [
  { state: "reachable", title: "Reachable" },
  { state: "cut", title: "Cut off by elevator outages" },
  { state: "unconfirmed", title: "No step-free route found", note: "The MTA lists these as accessible, but its data shows no step-free route from your station." },
  { state: "limited", title: "Partly accessible or unknown", note: "Some platforms or directions need stairs, so StepFree does not count these." },
  { state: "none", title: "Not accessible" },
];

type Point = { x: number; y: number };

function project(complexes: Complex[]): { points: Map<string, Point>; height: number } {
  const placed = complexes.flatMap((c) => (c.location ? [{ id: c.complexId, ...c.location }] : []));
  if (placed.length === 0) return { points: new Map(), height: 0 };
  const lngScale = Math.cos((40.7 * Math.PI) / 180);
  const minLng = Math.min(...placed.map((p) => p.lng));
  const maxLng = Math.max(...placed.map((p) => p.lng));
  const minLat = Math.min(...placed.map((p) => p.lat));
  const maxLat = Math.max(...placed.map((p) => p.lat));
  const scale = (WIDTH - 2 * PAD) / ((maxLng - minLng) * lngScale || 1);
  const points = new Map(
    placed.map((p) => [p.id, { x: PAD + (p.lng - minLng) * lngScale * scale, y: PAD + (maxLat - p.lat) * scale }]),
  );
  return { points, height: (maxLat - minLat) * scale + 2 * PAD };
}

// Shape as well as color carries the state, so the map reads without color vision.
function Marker({ state, x, y }: Point & { state: StationState }): React.JSX.Element {
  switch (state) {
    case "start":
      return <rect x={x - 15} y={y - 15} width={30} height={30} className="fill-foreground stroke-background" strokeWidth={5} />;
    case "reachable":
      return <circle cx={x} cy={y} r={9} className="fill-accent" />;
    case "cut":
      return <path d={`M${x - 9} ${y - 9}L${x + 9} ${y + 9}M${x + 9} ${y - 9}L${x - 9} ${y + 9}`} className="stroke-bad" strokeWidth={6} />;
    case "unconfirmed":
    case "limited":
      return <circle cx={x} cy={y} r={7} className="fill-background stroke-warn" strokeWidth={4} />;
    case "none":
      return <circle cx={x} cy={y} r={3} className="fill-muted" />;
  }
}

function Key({ state, children }: { state: StationState; children: React.ReactNode }): React.JSX.Element {
  return (
    <li className="flex items-center gap-2">
      <svg viewBox="0 0 40 40" className="h-6 w-6 shrink-0" aria-hidden="true">
        <Marker state={state} x={20} y={20} />
      </svg>
      {children}
    </li>
  );
}

const stations = (n: number): string => `${n} ${n === 1 ? "station" : "stations"}`;
const label = (c: Complex): string => `${c.name}${c.lines?.length ? ` (${c.lines.join(" ")})` : ""}`;
const selectClass = "mt-2 min-h-12 w-full rounded-sm border-2 border-foreground bg-surface px-3 text-base";

export function ReachMap({
  complexes,
  outages,
  equipment,
  fetchedAt,
  sourceUpdatedAt,
}: {
  complexes: Complex[];
  outages: Outage[];
  equipment: EquipmentInfo[];
  fetchedAt: string;
  sourceUpdatedAt: string;
}): React.JSX.Element {
  const freshness = useFeedFreshness(sourceUpdatedAt, Date.parse(fetchedAt));
  const usable = freshness.state === "fresh" || freshness.state === "amber";
  const sorted = useMemo(() => [...complexes].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })), [complexes]);
  const starts = sorted.filter((c) => c.adaStatus === "full");
  const [from, setFrom] = useState(() => (starts.find((c) => c.complexId === TIMES_SQ) ?? starts[0])?.complexId ?? "");
  const [broken, setBroken] = useState("");

  const at = useMemo(() => new Date(fetchedAt), [fetchedAt]);
  const byId = useMemo(() => new Map(complexes.map((c) => [c.complexId, c])), [complexes]);
  const { points, height } = useMemo(() => project(complexes), [complexes]);
  const impacts = useMemo(() => elevatorImpacts(complexes, outages, from, at, equipment), [complexes, outages, from, at, equipment]);
  const impact = impacts.find((i) => i.equipment.equipmentNo === broken);
  const reach = useMemo(
    () => reachableFrom(complexes, impact ? [...outages, asOutage(impact.equipment)] : outages, from, at, equipment),
    [complexes, outages, impact, from, at, equipment],
  );
  const segments = useMemo(
    () => new Set(complexes.flatMap((c) => c.edges.filter((e) => byId.has(e.to)).map((e) => segmentKey(c.complexId, e.to)))),
    [complexes, byId],
  );

  const choose = (id: string): void => {
    setFrom(id);
    setBroken("");
  };
  const inState = (state: StationState): Complex[] => sorted.filter((c) => reach.states.get(c.complexId) === state);
  const start = byId.get(from);
  const undrawn = complexes.filter((c) => !points.has(c.complexId)).length;
  const summary = `StepFree finds trips without stairs from ${start?.name ?? "this station"} to ${stations(reach.reachable.size)}`;

  return (
    <>
      <SiteBar label="Step-free map">
        <FeedChip freshness={freshness} />
      </SiteBar>
      <FeedBanner freshness={freshness} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-10 pt-8">
        <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
          How far can you go without stairs?
        </h1>
        {usable && (
          <>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="from" className="font-bold">
                  Start at
                </label>
                <select id="from" value={from} onChange={(e) => choose(e.target.value)} className={selectClass}>
                  {starts.map((c) => (
                    <option key={c.complexId} value={c.complexId}>
                      {label(c)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="broken" className="font-bold">
                  What if an elevator breaks?
                </label>
                <select id="broken" value={broken} onChange={(e) => setBroken(e.target.value)} className={selectClass}>
                  <option value="">Use live outages only</option>
                  {impacts.map((i) => (
                    <option key={i.equipment.equipmentNo} value={i.equipment.equipmentNo}>
                      {`${byId.get(i.equipment.complexId)?.name ?? "Unknown station"}, ${i.equipment.equipmentNo}: lose ${stations(i.lost.length)}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div role="status" className="mt-6 border-l-8 border-accent bg-surface py-2 pl-5 pr-3">
              <p className="text-xl font-bold">{summary}.</p>
              {impact && (
                <p className="mt-1 text-lg font-semibold text-bad">
                  {`That is ${impact.lost.length} fewer than now, because elevator ${impact.equipment.equipmentNo} at ${byId.get(impact.equipment.complexId)?.name ?? "an unknown station"} is out in this scenario.`}
                </p>
              )}
              {impact?.equipment.serving && <p className="mt-1">{impact.equipment.serving}</p>}
            </div>

            <svg
              viewBox={`0 0 ${WIDTH} ${height}`}
              role="img"
              aria-label={`Map. ${summary}. The same stations are listed below.`}
              className="mt-6 h-auto w-full border-2 border-foreground"
            >
              {[...segments].map((key) => {
                const [a, b] = key.split("|").map((id) => points.get(id));
                const used = reach.segments.has(key);
                return a && b ? (
                  <line key={key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={used ? "stroke-accent" : "stroke-line"} strokeWidth={used ? 5 : 3} />
                ) : null;
              })}
              {(["none", "limited", "unconfirmed", "reachable", "cut", "start"] as const).flatMap((state) =>
                inState(state).map((c) => {
                  const p = points.get(c.complexId);
                  const canStart = c.adaStatus === "full";
                  return p ? (
                    <g key={c.complexId} onClick={canStart ? () => choose(c.complexId) : undefined} className={canStart ? "cursor-pointer" : undefined}>
                      <title>{label(c)}</title>
                      {canStart && <circle cx={p.x} cy={p.y} r={16} fill="transparent" />}
                      <Marker state={state} {...p} />
                    </g>
                  ) : null;
                }),
              )}
            </svg>
            <ul aria-label="Map key" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
              <Key state="start">Start</Key>
              <Key state="reachable">Reachable</Key>
              <Key state="cut">Cut off by an outage</Key>
              <Key state="limited">Not confirmed step-free</Key>
              <Key state="none">Not accessible</Key>
            </ul>
            {undrawn > 0 && <p className="mt-2 text-sm">{stations(undrawn)} with no coordinates: listed below, not drawn.</p>}

            <section aria-label="Stations by access" className="mt-8 border-b-2 border-foreground">
              {GROUPS.map(({ state, title, note }) => {
                const group = inState(state);
                return group.length === 0 ? null : (
                  <details key={state} open={state === "cut"} className="border-t-2 border-foreground">
                    <summary className="min-h-12 cursor-pointer py-3 text-lg font-bold">{`${title}: ${group.length}`}</summary>
                    {note && <p className="pb-2">{note}</p>}
                    <ul className="grid gap-x-6 pb-4 sm:grid-cols-2">
                      {group.map((c) => (
                        <li key={c.complexId} className="flex flex-wrap items-center gap-1 border-t border-line py-2">
                          <span className="mr-1 font-semibold">{c.name}</span>
                          {c.lines?.map((l) => <LineBullet key={l} line={l} />)}
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </section>
            <p className="mt-6 max-w-3xl">
              These are candidate trips. MTA data does not confirm every passage inside a station. When an elevator is out,
              StepFree rules out every line it serves there, so a trip in the other direction may still work. Check{" "}
              <a className="underline" href="https://mta.info/elevators">
                mta.info/elevators
              </a>{" "}
              before you travel.
            </p>
          </>
        )}
        <p className="mt-6">
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
            Plan a trip
          </Link>
        </p>
      </main>
    </>
  );
}

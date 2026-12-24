"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LineBullets } from "@/components/LineBullet";
import type { MapState, MapStation } from "@/lib/map";
import { stationHref, tripHref } from "@/lib/stations";

const ZOOMS = [1, 1.6, 2.5, 4];

/** Shape carries the meaning as well as color: disc, half-filled disc, cross, ring, dot. */
export function Mark({ state, x, y, r }: { state: MapState; x: number; y: number; r: number }): React.JSX.Element {
  if (state === "start") return <path d={`M${x} ${y - r * 2.1}l${r * 2.1} ${r * 2.1}l${-r * 2.1} ${r * 2.1}l${-r * 2.1} ${-r * 2.1}z`} className="fill-foreground stroke-background" strokeWidth={r * 0.35} />;
  if (state === "none") return <circle cx={x} cy={y} r={r * 0.4} className="fill-muted" />;
  if (state === "cut")
    return (
      <g>
        <circle cx={x} cy={y} r={r * 1.15} className="fill-bad-solid stroke-background" strokeWidth={r * 0.25} />
        <path d={`M${x - r * 0.5} ${y - r * 0.5}l${r} ${r}M${x + r * 0.5} ${y - r * 0.5}l${-r} ${r}`} stroke="#fff" strokeWidth={r * 0.35} />
      </g>
    );
  return (
    <g>
      <circle cx={x} cy={y} r={r} className={state === "open" ? "fill-accent-solid stroke-background" : state === "some" ? "fill-background stroke-accent-solid" : "fill-background stroke-warn"} strokeWidth={r * (state === "open" ? 0.25 : 0.4)} strokeDasharray={state === "unconfirmed" ? r * 0.7 : undefined} />
      {state === "some" && <path d={`M${x} ${y - r}a${r} ${r} 0 0 0 0 ${r * 2}z`} className="fill-accent-solid" />}
    </g>
  );
}

function describe(s: MapStation, from?: string): string {
  if (from) {
    return { start: "You start here", open: s.minutes === undefined ? "Reachable without stairs" : `${s.minutes} min without stairs`, some: "Step-free on some platforms, but not from your start", cut: "An elevator outage cuts this off", unconfirmed: "StepFree cannot confirm a step-free way here", none: "Stairs only" }[s.state];
  }
  return { start: "", open: "Every platform is step-free now", some: "Some platforms are step-free", cut: "An elevator outage closes a platform", unconfirmed: "StepFree cannot confirm the elevators here", none: "Stairs only" }[s.state];
}

/** The scrolling map. `children` is the land and the lines, drawn on the server. */
export function ReachMap({ stations, from, size, children }: { stations: MapStation[]; from?: string; size: { width: number; height: number }; children: React.ReactNode }): React.JSX.Element {
  const [zoom, setZoom] = useState(0);
  const [picked, setPicked] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const center = useRef<{ x: number; y: number }>(undefined);
  const start = stations.find((s) => s.slug === from);
  const chosen = stations.find((s) => s.id === picked);
  const r = 5.4 / Math.sqrt(ZOOMS[zoom]);

  const show = (x: number, y: number): void => {
    const el = box.current;
    if (el) el.scrollTo(x * el.scrollWidth - el.clientWidth / 2, y * el.scrollHeight - el.clientHeight / 2);
  };
  // Open on the start, or on Midtown.
  useEffect(() => {
    show((start?.x ?? 395) / size.width, (start?.y ?? 310) / size.height);
  }, [start?.x, start?.y, size.width, size.height]);
  // Keep the middle of the view in the middle when the scale changes.
  useLayoutEffect(() => {
    if (center.current) show(center.current.x, center.current.y);
    center.current = undefined;
  }, [zoom]);
  const step = (by: number): void => {
    const el = box.current;
    if (el) center.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
    setZoom((z) => Math.min(ZOOMS.length - 1, Math.max(0, z + by)));
  };

  return (
    <div className="relative border-2 border-foreground">
      <div ref={box} tabIndex={0} role="region" aria-label="Map. Scroll to move. Every station is in the list below." className="h-[70vh] max-h-[46rem] min-h-96 overflow-auto bg-[#d5e3ea] dark:bg-[#0b1a22]">
        <svg viewBox={`0 0 ${size.width} ${size.height}`} style={{ width: `max(${ZOOMS[zoom] * 100}%, ${ZOOMS[zoom] * 760}px)` }} className="block" aria-hidden="true">
          {children}
          {[...stations]
            .sort((a, b) => ORDER[a.state] - ORDER[b.state])
            .map((s) => (
              <g key={s.id} onClick={() => setPicked(s.id)} className="cursor-pointer">
                <circle cx={s.x} cy={s.y} r={r * 1.7} fill="transparent" />
                <Mark state={s.state} x={s.x} y={s.y} r={r} />
                {zoom >= 2 && s.state !== "none" && (
                  <text x={s.x + r * 1.6} y={s.y + r * 0.6} fontSize={r * 1.9} className="fill-foreground stroke-background font-bold" strokeWidth={r * 0.45} paintOrder="stroke">
                    {s.name}
                  </text>
                )}
              </g>
            ))}
          {chosen && <circle cx={chosen.x} cy={chosen.y} r={r * 2.4} fill="none" className="pointer-events-none stroke-foreground" strokeWidth={r * 0.5} />}
        </svg>
      </div>
      <div className="absolute right-3 top-3 flex flex-col border-2 border-foreground bg-background">
        <button type="button" onClick={() => step(1)} aria-disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in" className="h-12 w-12 text-3xl font-bold leading-none aria-disabled:opacity-40">
          +
        </button>
        <button type="button" onClick={() => step(-1)} aria-disabled={zoom === 0} aria-label="Zoom out" className="h-12 w-12 border-t-2 border-foreground text-3xl font-bold leading-none aria-disabled:opacity-40">
          &minus;
        </button>
      </div>
      <div role="status">
        {chosen && (
          <div className="border-t-2 border-foreground bg-background p-4 sm:absolute sm:bottom-3 sm:left-3 sm:w-80 sm:border-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xl font-extrabold leading-tight">{chosen.name}</p>
              <button type="button" onClick={() => setPicked(undefined)} aria-label="Close" className="-mr-2 -mt-2 h-11 w-11 shrink-0 text-2xl font-bold">
                &times;
              </button>
            </div>
            <LineBullets lines={chosen.lines} />
            <p className={`mt-2 text-lg ${chosen.state === "cut" ? "font-bold text-bad" : ""}`}>{describe(chosen, from)}.</p>
            <p className="mt-1 flex flex-wrap gap-x-5 font-bold underline">
              {start && chosen.id !== start.id && (
                <Link href={tripHref({ from: start.slug, to: chosen.slug })} className="flex min-h-11 items-center">
                  Plan this trip
                </Link>
              )}
              {chosen.id !== start?.id && chosen.state !== "none" && (
                <Link href={`/map?from=${chosen.slug}`} className="flex min-h-11 items-center">
                  Start here
                </Link>
              )}
              <Link href={stationHref(chosen.slug)} className="flex min-h-11 items-center">
                Station
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
const ORDER: Record<MapState, number> = { none: 0, unconfirmed: 1, some: 2, open: 3, cut: 4, start: 5 };

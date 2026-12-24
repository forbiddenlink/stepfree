"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { tripHref } from "@/lib/stations";

type Recent = { from: string; to: string; fromName: string; toName: string };
const KEY = "stepfree-trips";

// Storage can be full, blocked, or hold something else; recent trips are a convenience, so say nothing.
const read = (): string => {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
};
const parse = (raw: string): Recent[] => {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((r): r is Recent => typeof r?.from === "string" && typeof r?.to === "string" && typeof r?.fromName === "string" && typeof r?.toName === "string") : [];
  } catch {
    return [];
  }
};
const write = (trips: Recent[]): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(trips));
    window.dispatchEvent(new StorageEvent("storage"));
  } catch {}
};
const subscribe = (f: () => void): (() => void) => {
  window.addEventListener("storage", f);
  return () => window.removeEventListener("storage", f);
};

/** Keeps the last five trips on this device only. */
export function RememberTrip({ from, to, fromName, toName }: Recent): null {
  useEffect(() => {
    write([{ from, to, fromName, toName }, ...parse(read()).filter((r) => r.from !== from || r.to !== to)].slice(0, 5));
  }, [from, to, fromName, toName]);
  return null;
}

export function RecentTrips(): React.JSX.Element | null {
  const trips = parse(useSyncExternalStore(subscribe, read, () => "[]"));
  if (!trips.length) return null;
  return (
    <section aria-labelledby="recent">
      <div className="-mt-1.5 flex items-center justify-between gap-4">
        <h2 id="recent" className="text-2xl font-extrabold">
          Your trips
        </h2>
        <button type="button" onClick={() => write([])} className="min-h-11 font-bold underline">
          Clear
        </button>
      </div>
      <ul className="mt-1">
        {trips.map((t) => (
          <li key={`${t.from} ${t.to}`} className="border-t-2 border-foreground">
            <Link href={tripHref(t)} className="flex min-h-14 items-center py-2 text-lg font-bold leading-snug hover:underline">
              {t.fromName} to {t.toName}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

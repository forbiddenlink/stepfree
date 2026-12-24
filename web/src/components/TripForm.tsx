"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { nearestAccessible, searchStations, tripHref, type StationOption } from "@/lib/stations";
import { StationInput, type Picked } from "./StationInput";

const start = (options: StationOption[], value?: string): Picked => {
  const station = options.find((o) => o.slug === value);
  return station ? { text: station.name, station } : { text: value ?? "" };
};
const param = (p: Picked, options: StationOption[]): string => {
  if (p.station) return p.station.slug;
  const only = searchStations(options, p.text, 2);
  return only.length === 1 ? only[0].slug : p.text.trim();
};

/** From, To, and when. Before the script loads it is a plain form that opens /trip. */
export function TripForm({ options, from, to, at }: { options: StationOption[]; from?: string; to?: string; at?: string }): React.JSX.Element {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [a, setA] = useState(() => start(options, from));
  const [b, setB] = useState(() => start(options, to));
  const [when, setWhen] = useState(at ?? "");
  const [timed, setTimed] = useState(Boolean(at));
  const [near, setNear] = useState<StationOption[]>();
  const [message, setMessage] = useState("");

  const locate = (): void => {
    if (!navigator.geolocation) return setMessage("This browser cannot share a location.");
    setMessage("Finding stations near you…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const found = nearestAccessible(options, coords.latitude, coords.longitude);
        setNear(found);
        if (found[0]) setA({ text: found[0].name, station: found[0] });
        setMessage(found[0] ? `${found[0].name} is the nearest accessible station. Clear the field to see others nearby.` : "");
      },
      () => setMessage("StepFree could not get your location. Type a station instead."),
      { maximumAge: 60_000, timeout: 10_000 },
    );
  };

  return (
    <form
      action="/trip"
      onSubmit={(e) => {
        e.preventDefault();
        const href = tripHref({ from: param(a, options), to: param(b, options), at: timed && when ? when : undefined });
        startTransition(() => router.push(href));
      }}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <StationInput name="from" label="From" options={options} value={a} onChange={setA} suggestions={near} />
        <button
          type="button"
          onClick={() => {
            setA(b);
            setB(a);
          }}
          aria-label="Swap From and To"
          className="absolute right-4 mt-[4.6rem] flex h-11 w-11 items-center justify-center rounded-sm md:static md:mt-0 md:h-13 focus-visible:outline-white"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7 md:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="M8 20V5M3.5 9.5 8 5l4.5 4.5M16 4v15m-4.5-4.5L16 19l4.5-4.5" />
          </svg>
        </button>
        <StationInput name="to" label="To" options={options} value={b} onChange={setB} />
        <button
          type="submit"
          aria-disabled={pending}
          className="min-h-13 rounded-sm bg-accent-solid px-6 text-xl font-extrabold text-white hover:bg-[#0c6b42] focus-visible:outline-white"
        >
          {pending ? "Checking…" : "Find trip"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <label className="flex min-h-11 items-center gap-2">
          <span className="sr-only">When</span>
          <select
            value={timed ? "at" : "now"}
            onChange={(e) => setTimed(e.target.value === "at")}
            className="min-h-11 rounded-sm border-2 border-white bg-sign px-2 font-bold text-white focus-visible:outline-white"
          >
            <option value="now">Leave now</option>
            <option value="at">Leave at…</option>
          </select>
        </label>
        {timed && (
          <input
            type="datetime-local"
            name="at"
            aria-label="Leave at, New York time"
            required
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="min-h-11 min-w-0 rounded-sm border-2 border-white bg-white px-2 font-semibold text-black focus-visible:outline-[#ffd54a]"
          />
        )}
        <button type="button" onClick={locate} className="min-h-11 font-bold underline underline-offset-4 focus-visible:outline-white">
          Start near me
        </button>
        <p role="status" className="basis-full empty:hidden">
          {pending ? <span className="sr-only">Checking elevators and trains</span> : message}
        </p>
      </div>
    </form>
  );
}

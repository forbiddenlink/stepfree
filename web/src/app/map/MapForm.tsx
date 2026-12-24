"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StationInput, type Picked } from "@/components/StationInput";
import { searchStations, type StationOption } from "@/lib/stations";

/** Where the rider starts. A plain form that reloads /map before the script loads. */
export function MapForm({ options, from }: { options: StationOption[]; from?: string }): React.JSX.Element {
  const router = useRouter();
  const [value, setValue] = useState<Picked>(() => {
    const station = options.find((o) => o.slug === from);
    return station ? { text: station.name, station } : { text: from ?? "" };
  });
  const open = (v: Picked): void => {
    const only = v.station ? [v.station] : searchStations(options, v.text, 2);
    router.push(`/map?from=${encodeURIComponent(only.length === 1 ? only[0].slug : v.text.trim())}`);
  };
  return (
    <form
      action="/map"
      className="flex items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        open(value);
      }}
    >
      <StationInput name="from" label="Start at" options={options} value={value} onChange={setValue} />
      <button type="submit" className="min-h-13 rounded-sm bg-accent-solid px-5 text-xl font-extrabold text-white hover:bg-[#0c6b42] focus-visible:outline-white">
        Show
      </button>
    </form>
  );
}

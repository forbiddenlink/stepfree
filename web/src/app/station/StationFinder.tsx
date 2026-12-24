"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StationInput, type Picked } from "@/components/StationInput";
import { stationHref, type StationOption } from "@/lib/stations";

export function StationFinder({ options }: { options: StationOption[] }): React.JSX.Element {
  const router = useRouter();
  const [value, setValue] = useState<Picked>({ text: "" });
  return (
    <div className="mt-6 bg-sign p-4 text-white">
      <StationInput
        name="station"
        label="Find any station"
        options={options}
        value={value}
        onChange={(v) => {
          setValue(v);
          if (v.station) router.push(stationHref(v.station.slug));
        }}
      />
    </div>
  );
}

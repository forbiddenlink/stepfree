import type { Metadata } from "next";
import Link from "next/link";
import { LineBullets } from "@/components/LineBullet";
import { DataUnavailable, SiteBar, SiteFooter } from "@/components/SiteBar";
import { loadStations } from "@/lib/data";
import { stationHref, stationOption, type StationOption } from "@/lib/stations";
import { StationFinder } from "./StationFinder";

export const metadata: Metadata = {
  title: "Accessible subway stations",
  description: "Every New York City subway station with an elevator or ramp, by borough, with live elevator status.",
  alternates: { canonical: "/station" },
};
export const revalidate = 86400;

const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];

export default async function StationsPage(): Promise<React.JSX.Element> {
  const options = (await loadStations().catch(() => [])).map(stationOption).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const accessible = options.filter((o) => o.ada !== "none");
  const row = (o: StationOption): React.JSX.Element => (
    <li key={o.id} className="border-t border-line/60">
      <Link href={stationHref(o.slug)} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 hover:underline">
        <span className="font-bold">
          {o.name}
          {o.ada === "partial" && <span className="font-normal text-muted">, some platforms</span>}
        </span>
        <LineBullets lines={o.lines} />
      </Link>
    </li>
  );
  return (
    <>
      <SiteBar />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        {!options.length ? (
          <DataUnavailable what="list stations" />
        ) : (
          <>
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
              {accessible.length} of {options.length} stations are step-free
            </h1>
            <p className="mt-2 max-w-2xl text-lg">
              {accessible.filter((o) => o.ada === "partial").length} of those reach only some platforms. Connected stations count once.
            </p>
            <StationFinder options={options} />
            {BOROUGHS.map((b) => {
              const list = accessible.filter((o) => o.borough === b);
              return (
                list.length > 0 && (
                  <section key={b} className="mt-10">
                    <h2 className="text-2xl font-extrabold">
                      {b} ({list.length})
                    </h2>
                    <ul className="mt-2 border-b border-line/60 md:columns-2 md:gap-10 [&>li]:break-inside-avoid">{list.map(row)}</ul>
                  </section>
                )
              );
            })}
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

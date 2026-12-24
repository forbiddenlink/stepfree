import type { Metadata } from "next";
import Link from "next/link";
import { LineBullets, getLineColor } from "@/components/LineBullet";
import { DataUnavailable, SiteBar, SiteFooter } from "@/components/SiteBar";
import { StationPick } from "@/components/StationPick";
import { loadNetwork, loadStations } from "@/lib/data";
import { nyWhen, plural } from "@/lib/format";
import { LAND_PATHS, LINE_PATHS, MAP_SIZE, mapReport, type MapState, type MapStation } from "@/lib/map";
import { stationFromParam, stationHref, stationOption, stationSlug, tripHref } from "@/lib/stations";
import { MapForm } from "./MapForm";
import { Mark, ReachMap } from "./ReachMap";

export const metadata: Metadata = {
  title: "Step-free subway map",
  description: "Pick a subway station and see every station you can reach without stairs, using live elevator outages.",
  alternates: { canonical: "/map" },
};

const text = (v: string | string[] | undefined): string => (typeof v === "string" ? v.trim().slice(0, 120) : "");

const KEY_FROM: Array<[MapState, string]> = [["open", "You can get there"], ["cut", "Cut off by an outage"], ["some", "Not from this start"], ["unconfirmed", "Not confirmed"], ["none", "Stairs only"]];
const KEY_ALL: Array<[MapState, string]> = [["open", "Step-free"], ["some", "Some platforms"], ["cut", "Outage closes a platform"], ["unconfirmed", "Not confirmed"], ["none", "Stairs only"]];

function StationList({ stations, from }: { stations: MapStation[]; from?: string }): React.JSX.Element {
  return (
    <ul className="border-b-2 border-foreground">
      {stations.map((s) => (
        <li key={s.id} className="border-t border-line/60">
          <Link href={from ? tripHref({ from, to: s.slug }) : stationHref(s.slug)} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 hover:underline">
            <span className="font-bold">
              {s.name}
              {s.minutes !== undefined && <span className="font-normal text-muted">, {s.minutes} min</span>}
            </span>
            <LineBullets lines={s.lines} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function MapPage({ searchParams }: PageProps<"/map">): Promise<React.JSX.Element> {
  const q = await searchParams;
  const typed = text(q.from);
  const [options, network] = await Promise.all([loadStations().catch(() => []), loadNetwork().catch(() => null)]);
  const found = network && typed ? stationFromParam(network.complexes, typed) : null;
  const start = found?.kind === "match" ? found.complex : undefined;
  const from = start && stationSlug(start);
  const report = network && (!found || start) ? mapReport(network, new Date(), start?.complexId, text(q.broken).toUpperCase()) : null;
  const has = (state: MapState): MapStation[] => (report?.stations ?? []).filter((s) => s.state === state).sort((a, b) => (a.minutes ?? 0) - (b.minutes ?? 0) || a.name.localeCompare(b.name, "en", { numeric: true }));
  const [open, cut, some] = [has("open"), has("cut"), has("some")];
  return (
    <>
      <SiteBar current="/map">
        <MapForm key={from ?? typed} options={options.map(stationOption)} from={from ?? typed} />
      </SiteBar>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        {!network ? (
          <DataUnavailable what="draw the map" />
        ) : !report ? (
          <StationPick typed={typed} matches={found?.kind === "ambiguous" ? found.candidates : []} href={(slug) => `/map?from=${slug}`} />
        ) : (
          <>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              {start ? `${plural(open.length, "station")} without stairs from ${start.name}` : "Where the subway is step-free now"}
            </h1>
            <p className="mt-2 text-lg">
              {report.broken ? (
                <>
                  This is the map if elevator {report.broken.equipmentNo} at {report.broken.station} fails.{" "}
                  <Link href={from ? `/map?from=${from}` : "/map"} className="font-bold underline">
                    Show it as it is now
                  </Link>
                </>
              ) : (
                `Elevator data from ${nyWhen(network.sourceUpdatedAt)}.`
              )}
            </p>
            <ul aria-label="Map key" className="mb-3 mt-4 flex flex-wrap gap-x-5 gap-y-1">
              {(start ? KEY_FROM : KEY_ALL).map(([state, label]) => (
                <li key={state} className="flex items-center gap-1.5">
                  <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
                    <Mark state={state} x={10} y={10} r={7} />
                  </svg>
                  {label}
                </li>
              ))}
            </ul>
            <ReachMap key={from} stations={report.stations} from={from} size={MAP_SIZE}>
              {LAND_PATHS.map((d) => (
                <path key={d.slice(0, 40)} d={d} className="fill-[#f7f7f4] dark:fill-[#1f1f1f]" />
              ))}
              {LINE_PATHS.map(({ line, d }, i) => (
                <path key={i} d={d} fill="none" stroke={getLineColor(line).bg} strokeWidth={2} strokeLinejoin="round" opacity={0.75} />
              ))}
            </ReachMap>

            {report.impacts.length > 0 && !report.broken && (
              <section className="mt-10">
                <h2 className="text-2xl font-extrabold">Elevators you depend on most</h2>
                <ul className="mt-3 border-b-2 border-foreground">
                  {report.impacts.map((i) => (
                    <li key={i.equipmentNo} className="border-t-2 border-foreground py-3">
                      <p className="text-lg">
                        <strong>
                          {i.equipmentNo} at {i.station}
                        </strong>
                        {i.serving ? `, ${i.serving}` : ""}
                      </p>
                      <Link href={`/map?from=${from}&broken=${i.equipmentNo}`} className="inline-flex min-h-11 items-center font-bold underline">
                        If it fails, you lose {i.lost.length > 2 ? plural(i.lost.length, "station") : i.lost.join(" and ")}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {cut.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-3 text-2xl font-extrabold">{start ? "Cut off by an outage" : "An outage closes a platform"} ({cut.length})</h2>
                <StationList stations={cut} from={from} />
              </section>
            )}
            {open.length > 0 && (
              <details className="mt-10">
                <summary className="min-h-11 cursor-pointer text-2xl font-extrabold">{start ? "Every station you can reach" : "Every fully step-free station"} ({open.length})</summary>
                <div className="mt-3">
                  <StationList stations={open} from={from} />
                </div>
              </details>
            )}
            {!start && some.length > 0 && (
              <details className="mt-6">
                <summary className="min-h-11 cursor-pointer text-2xl font-extrabold">Some platforms step-free ({some.length})</summary>
                <div className="mt-3">
                  <StationList stations={some} />
                </div>
              </details>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

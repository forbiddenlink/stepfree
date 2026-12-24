import type { Metadata } from "next";
import Link from "next/link";
import { Detour, ElevatorRow } from "@/components/ElevatorRow";
import { LineBullet, LineBullets } from "@/components/LineBullet";
import { DataUnavailable, SiteBar, SiteFooter } from "@/components/SiteBar";
import { loadNetwork } from "@/lib/data";
import { nyDateTime, nyWhen, plural } from "@/lib/format";
import { outReport, type OutItem } from "@/lib/report";
import { stationHref } from "@/lib/stations";

export const metadata: Metadata = {
  title: "Subway elevators out now",
  description: "Every accessible New York City subway elevator that is out of service now, which platforms it closes, and when the MTA expects it back.",
  alternates: { canonical: "/out" },
};

function Item({ item: i, planned }: { item: OutItem; planned?: boolean }): React.JSX.Element {
  return (
    <li className="border-t-2 border-foreground py-4">
      <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={stationHref(i.station.slug)} className="py-1 text-xl font-extrabold underline decoration-2 underline-offset-4">
          {i.station.name}
        </Link>
        <LineBullets lines={i.station.lines} />
      </h3>
      {i.closes.length > 0 && (
        <p className="mt-1 text-lg font-bold text-bad">
          Closes {i.closes.map((p) => `${p.lines.join("/")} ${p.toward && !/bound$/.test(p.toward) ? `toward ${p.toward}` : p.dir === "N" ? "northbound" : "southbound"}`).join("; ")}
        </p>
      )}
      <div className="mt-2">
        {planned ? (
          <p>
            <strong>Elevator {i.elevator.equipmentNo}</strong>, {i.elevator.serving}. Out from {nyDateTime(i.startsAt!)}
            {i.elevator.estimatedReturnAt ? ` to ${nyDateTime(i.elevator.estimatedReturnAt)}` : ""}. {i.elevator.reason}.
          </p>
        ) : (
          <ElevatorRow elevator={i.elevator} />
        )}
      </div>
      {!planned && i.closes.length > 0 && i.alternativeRoute && (
        <div className="pl-9">
          <Detour text={i.alternativeRoute} />
        </div>
      )}
    </li>
  );
}

export default async function OutPage({ searchParams }: PageProps<"/out">): Promise<React.JSX.Element> {
  const { line } = await searchParams;
  const network = await loadNetwork().catch(() => null);
  const lines = network ? [...new Set(network.complexes.filter((c) => c.adaStatus !== "none").flatMap((c) => c.lines ?? []))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })) : [];
  const chosen = typeof line === "string" && lines.includes(line) ? line : undefined;
  const r = network && outReport(network, new Date(), chosen);
  return (
    <>
      <SiteBar current="/out" />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        {!r ? (
          <DataUnavailable what="list outages" />
        ) : (
          <>
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{plural(r.closed.length + r.covered.length, "elevator")} out now{chosen ? ` on the ${chosen}` : ""}</h1>
            <p className="mt-2 text-lg">
              {r.working} of {r.total} accessible elevators are working. Data from {nyWhen(r.sourceUpdatedAt)}.
            </p>
            <nav aria-label="Filter by line" className="mt-4">
              <ul className="flex flex-wrap items-center gap-1">
                <li>
                  <Link href="/out" aria-current={chosen ? undefined : "true"} className="flex min-h-11 items-center px-2 font-bold aria-[current]:underline aria-[current]:decoration-[3px] aria-[current]:underline-offset-4">
                    All
                  </Link>
                </li>
                {lines.map((l) => (
                  <li key={l}>
                    <Link href={`/out?line=${l}`} aria-current={chosen === l ? "true" : undefined} className="flex h-11 min-w-11 items-center justify-center rounded-full aria-[current]:ring-4 aria-[current]:ring-foreground">
                      <LineBullet line={l} />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <section className="mt-8">
              <h2 className="text-2xl font-extrabold">Closes a platform ({r.closed.length})</h2>
              {r.closed.length ? (
                <ul className="mt-3 border-b-2 border-foreground">
                  {r.closed.map((i) => (
                    <Item key={i.elevator.equipmentNo} item={i} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-lg">No outage closes a platform right now.</p>
              )}
            </section>
            {r.covered.length > 0 && (
              <section className="mt-10">
                <h2 className="text-2xl font-extrabold">Closes no platform ({r.covered.length})</h2>
                <ul className="mt-3 border-b-2 border-foreground">
                  {r.covered.map((i) => (
                    <Item key={i.elevator.equipmentNo} item={i} />
                  ))}
                </ul>
              </section>
            )}
            {r.planned.length > 0 && (
              <section className="mt-10">
                <h2 className="text-2xl font-extrabold">Planned in the next two weeks ({r.planned.length})</h2>
                <ul className="mt-3 border-b-2 border-foreground">
                  {r.planned.map((i) => (
                    <Item key={`${i.elevator.equipmentNo}${i.startsAt}`} item={i} planned />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

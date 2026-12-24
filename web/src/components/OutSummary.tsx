import Link from "next/link";
import { loadNetwork } from "@/lib/data";
import { nyWhen, plural } from "@/lib/format";
import { outReport } from "@/lib/report";
import { stationHref } from "@/lib/stations";
import { DataUnavailable } from "./SiteBar";
import { LineBullets } from "./LineBullet";

/** Stations a rider cannot use right now, on the front page. */
export async function OutSummary(): Promise<React.JSX.Element> {
  const network = await loadNetwork().catch(() => null);
  if (!network) return <DataUnavailable what="check elevators" as="h2" />;
  const r = outReport(network, new Date());
  const stations = [...new Map(r.closed.map((i) => [i.station.id, i])).values()];
  return (
    <section aria-labelledby="out">
      <h2 id="out" className="text-2xl font-extrabold">
        {stations.length ? `${plural(stations.length, "station")} with a platform closed by an outage` : "No platform is closed by an outage"}
      </h2>
      <p className="mt-1 text-muted">
        {r.working} of {r.total} accessible elevators are working. Data from {nyWhen(r.sourceUpdatedAt)}.
      </p>
      {stations.length > 0 && (
        <ul className="mt-3 border-b-2 border-foreground">
          {stations.slice(0, 6).map((i) => (
            <li key={i.station.id} className="border-t-2 border-foreground">
              <Link href={stationHref(i.station.slug)} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:underline">
                <span className="text-lg font-bold">{i.station.name}</span>
                <LineBullets lines={[...new Set(i.closes.flatMap((p) => p.lines))]} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/out" className="mt-2 inline-flex min-h-11 items-center font-bold underline">
        See every elevator that is out
      </Link>
    </section>
  );
}

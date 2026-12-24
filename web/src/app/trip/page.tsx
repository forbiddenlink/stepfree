import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RememberTrip } from "@/components/RecentTrips";
import { ShareButton } from "@/components/ShareButton";
import { DataUnavailable, SiteBar, SiteFooter } from "@/components/SiteBar";
import { StationPick } from "@/components/StationPick";
import { TripForm } from "@/components/TripForm";
import { TripView } from "@/components/TripView";
import { WatchForm } from "@/components/WatchForm";
import { loadAlerts } from "@/lib/alerts";
import { loadNetwork, loadStations } from "@/lib/data";
import { fromNyLocal, nyDateTime } from "@/lib/format";
import { tripReport } from "@/lib/report";
import { stationFromParam, stationOption, stationSlug, tripHref, type TripLink } from "@/lib/stations";
import { watchSignupEnabled } from "@/lib/watch";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 120) ?? "";
const codes = (v: string | string[] | undefined): string[] => [...new Set(one(v).toUpperCase().split(",").filter((c) => /^[A-Z0-9]{1,8}$/.test(c)))].slice(0, 8);
const read = (q: Params): TripLink => ({ from: one(q.from), to: one(q.to), at: one(q.at) || undefined, without: codes(q.without), avoid: codes(q.avoid) });

export async function generateMetadata({ searchParams }: PageProps<"/trip">): Promise<Metadata> {
  const q = read(await searchParams);
  const all = await loadStations().catch(() => []);
  const [a, b] = [q.from, q.to].map((v) => all.find((c) => stationSlug(c) === v)?.name);
  // One page per pair of stations and minute: useful to riders, noise to a search engine.
  return { title: a && b ? `${a} to ${b} without stairs` : "Plan a step-free trip", robots: { index: false, follow: true } };
}

const LATE = 10 * 60_000;

async function Answer({ q }: { q: TripLink }): Promise<React.JSX.Element> {
  const [network, alerts] = await Promise.all([loadNetwork().catch(() => null), loadAlerts()]);
  if (!network) return <DataUnavailable what="plan trips" />;
  const a = stationFromParam(network.complexes, q.from);
  if (a.kind !== "match") return <StationPick typed={q.from} matches={a.kind === "ambiguous" ? a.candidates : []} href={(from) => tripHref({ ...q, from })} />;
  const b = stationFromParam(network.complexes, q.to);
  if (b.kind !== "match") return <StationPick typed={q.to} matches={b.kind === "ambiguous" ? b.candidates : []} href={(to) => tripHref({ ...q, from: stationSlug(a.complex), to })} />;

  const now = new Date();
  const wanted = q.at ? fromNyLocal(q.at) : null;
  const past = wanted !== null && wanted.getTime() < now.getTime() - LATE;
  const timed = wanted !== null && !past;
  const report = tripReport(network, alerts, { fromId: a.complex.complexId, toId: b.complex.complexId, at: timed ? wanted : now, timed, without: q.without, avoid: q.avoid });
  const ends = { from: report.from.slug, to: report.to.slug, fromName: report.from.name, toName: report.to.name };
  return (
    <>
      {q.at && !timed && (
        <p role="status" className="mb-6 border-l-8 border-warn bg-warn-bg p-4 text-warn">
          {past ? `${nyDateTime(wanted.toISOString())} has passed, so this is the trip if you leave now.` : "StepFree could not read that time, so this is the trip if you leave now."}
        </p>
      )}
      <RememberTrip {...ends} />
      <TripView
        report={report}
        slugs={Object.fromEntries(network.complexes.map((c) => [c.complexId, stationSlug(c)]))}
        aside={
          <>
            <ShareButton title={`${ends.fromName} to ${ends.toName} without stairs`} />
            {watchSignupEnabled() && <WatchForm fromId={report.from.id} toId={report.to.id} />}
          </>
        }
      />
    </>
  );
}

export default async function TripPage({ searchParams }: PageProps<"/trip">): Promise<React.JSX.Element> {
  const q = read(await searchParams);
  if (!q.from || !q.to) redirect("/");
  const options = (await loadStations().catch(() => [])).map(stationOption);
  const key = JSON.stringify(q);
  return (
    <>
      <SiteBar current="/">
        <TripForm key={key} options={options} from={q.from} to={q.to} at={q.at} />
      </SiteBar>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        {/* Not streamed: without JavaScript a streamed answer stays hidden. The form shows progress. */}
        <Answer q={q} />
      </main>
      <SiteFooter />
    </>
  );
}

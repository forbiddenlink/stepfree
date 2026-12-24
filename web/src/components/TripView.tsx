import Link from "next/link";
import { nyTime, nyWhen, plural, toNyLocal } from "@/lib/format";
import type { TripReport } from "@/lib/report";
import { stationHref, tripHref } from "@/lib/stations";
import { criticalElevators, tripSummary, type Leg, type Place } from "@/lib/trip";
import { Detour, ElevatorRow, RecordText, WEAK_RECORD } from "./ElevatorRow";
import { AlertCircleIcon } from "./Icons";
import { getLineColor, LineBullets } from "./LineBullet";
import { NearbyStations } from "./NearbyStations";
import { TripProfile } from "./TripProfile";

type Links = { replan: (change: { without?: string[]; avoid?: string[] }) => string };

function linksFor(r: TripReport): Links {
  const at = r.timed ? toNyLocal(new Date(r.at)) : undefined;
  return {
    replan: ({ without = r.without, avoid = r.avoid }) => tripHref({ from: r.from.slug, to: r.to.slug, at, without, avoid }),
  };
}

const ROLE: Record<Place["role"], string> = { start: "Start at", change: "Change trains at", end: "Get out at" };

function PlaceStep({ place, slug, brokenHref }: { place: Place; slug?: string; brokenHref: (no: string) => string }): React.JSX.Element {
  return (
    <li className="grid grid-cols-[1.75rem_1fr] gap-x-3">
      <span aria-hidden="true" className="relative flex justify-center">
        <span className="mt-1 h-6 w-6 rounded-full border-[5px] border-foreground bg-background" />
      </span>
      <div className="min-w-0 pb-5">
        <h2 className="text-xl font-extrabold leading-tight">
          <span className="font-normal">{ROLE[place.role]} </span>
          {slug ? (
            <Link href={stationHref(slug)} className="underline decoration-2 underline-offset-4">
              {place.name}
            </Link>
          ) : (
            place.name
          )}
        </h2>
        {place.steps.length ? (
          <ul className="mt-3 space-y-3">
            {place.steps.map((s) => (
              <li key={s.use.equipmentNo}>
                <ElevatorRow elevator={s.use} spares={s.spares} brokenHref={brokenHref(s.use.equipmentNo)} />
                {s.out.length > 0 && <p className="pl-9 text-sm font-semibold text-warn">{s.out.map((e) => e.equipmentNo).join(" and ")} beside it {s.out.length > 1 ? "are" : "is"} out.</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-lg">{place.role === "change" ? "No elevator needed between these platforms." : "No elevator needed: the MTA lists level or ramp access."}</p>
        )}
        {place.role === "change" && (
          <p className="mt-2 text-sm text-muted">The MTA lists both platforms as accessible. StepFree has no map of the passage between them.</p>
        )}
      </div>
    </li>
  );
}

function RideStep({ leg }: { leg: Leg }): React.JSX.Element {
  return (
    <li className="grid grid-cols-[1.75rem_1fr] gap-x-3">
      <span aria-hidden="true" className="-mt-4 mb-1 flex justify-center">
        <span className="w-2.5 rounded-full" style={{ background: getLineColor(leg.line).bg }} />
      </span>
      <div className="min-w-0 pb-7">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold leading-snug">
          <LineBullets lines={[leg.line, ...leg.also]} />
          <span>{leg.toward ?? (leg.dir === "N" ? "Northbound" : "Southbound")}</span>
        </p>
        <p className="mt-1">
          {plural(leg.stops, "stop")}, {leg.minutes} min{leg.every ? `. A train about every ${leg.every} min` : ""}.
        </p>
        {leg.via.length > 0 && (
          <details>
            <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm font-bold underline">Stops on the way</summary>
            <ol className="border-l-2 border-line pl-3 text-sm leading-relaxed">
              {leg.via.map((name, i) => (
                <li key={i}>{name}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </li>
  );
}

function Alerts({ report, links }: { report: TripReport; links: Links }): React.JSX.Element | null {
  if (report.alerts === null) {
    return <p className="border-l-8 border-warn bg-warn-bg p-4 text-warn">StepFree could not read MTA service alerts. Check mta.info for changes to these trains.</p>;
  }
  const blocks = report.alerts.filter((a) => a.blocks);
  const notes = report.alerts.filter((a) => !a.blocks);
  if (!report.alerts.length) return null;
  return (
    <div className="space-y-3">
      {blocks.map((a) => (
        <section key={a.id} role="alert" className="border-l-8 border-warn bg-warn-bg p-4 text-warn">
          <h2 className="text-lg font-extrabold">{a.type}: this trip may not work</h2>
          <p className="mt-1 whitespace-pre-line text-foreground">{a.text}</p>
          <Link href={links.replan({ avoid: [...report.avoid, a.line] })} rel="nofollow" className="inline-flex min-h-11 items-center font-bold underline">
            Plan without the {a.line}
          </Link>
        </section>
      ))}
      {notes.length > 0 && (
        <details className="border-2 border-line px-4" open={notes.length === 1}>
          <summary className="flex min-h-11 cursor-pointer items-center font-bold">{plural(notes.length, "MTA service note")} for these trains</summary>
          <ul className="space-y-3 pb-4">
            {notes.map((a) => (
              <li key={a.id}>
                <strong>{a.type}.</strong> <span className="whitespace-pre-line">{a.text}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Backups({ report, links }: { report: TripReport; links: Links }): React.JSX.Element | null {
  if (!report.backups.length) return null;
  return (
    <section aria-labelledby="backups" className="border-2 border-foreground p-4">
      <h2 id="backups" className="text-xl font-extrabold">
        If an elevator fails
      </h2>
      <ul className="mt-1 divide-y-2 divide-line/40">
        {report.backups.map((b) => (
          <li key={b.elevators[0].equipmentNo} className="py-3">
            <p className="text-sm text-muted">
              {b.elevators.map((e) => `${e.equipmentNo} at ${e.station}`).join(", or ")}
            </p>
            {b.result.ok ? (
              <Link href={links.replan({ without: [...new Set([...report.without, b.elevators[0].equipmentNo])] })} rel="nofollow" className="mt-1 block py-1 text-lg font-bold leading-snug underline decoration-2 underline-offset-4">
                {tripSummary(b.result)}, {b.result.minutes} min
              </Link>
            ) : (
              <p className="mt-1 text-lg font-bold leading-snug text-bad">No other step-free trip</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Adjusted({ report, links }: { report: TripReport; links: Links }): React.JSX.Element | null {
  const { without, avoid } = report;
  if (!without.length && !avoid.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 border-l-8 border-line pl-4">
      <span>Planned without {[...without.map((e) => `elevator ${e}`), ...avoid.map((l) => `the ${l} train`)].join(" and ")}.</span>
      <Link href={links.replan({ without: [], avoid: [] })} className="inline-flex min-h-11 items-center font-bold underline">
        Use everything again
      </Link>
    </p>
  );
}

/** The whole answer to "can I get there without stairs". Used by the trip page and the chat. */
export function TripView({ report, slugs, titleAs: Title = "h1", aside }: { report: TripReport; slugs?: Record<string, string>; titleAs?: "h1" | "h2"; aside?: React.ReactNode }): React.JSX.Element {
  const links = linksFor(report);
  const { result, from, to } = report;
  const checked = <>Elevator data from {nyWhen(report.sourceUpdatedAt)}.</>;

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <div>
          <Title className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {from.name} to {to.name}
          </Title>
          <p role="status" className="mt-3 flex gap-3 text-xl font-bold leading-snug">
            <AlertCircleIcon className="mt-0.5 h-6 w-6 shrink-0 text-bad" />
            <span>{result.reason}</span>
          </p>
          <p className="mt-2 text-sm text-muted">{checked}</p>
        </div>
        <Adjusted report={report} links={links} />
        {result.blockedBy.length > 0 && (
          <ul className="space-y-4 border-2 border-foreground p-4">
            {result.blockedBy.map((b) => (
              <li key={b.equipmentNo}>
                <ElevatorRow elevator={b}>
                  <Detour text={b.alternativeRoute} />
                </ElevatorRow>
              </li>
            ))}
          </ul>
        )}
        {report.nearby.map((n) => (
          <NearbyStations
            key={n.end}
            title={n.end === "from" ? `Start near ${n.near} instead` : `Get out near ${n.near} instead`}
            stations={n.stations}
            href={(s) => tripHref({ from: n.end === "from" ? s.slug : from.slug, to: n.end === "to" ? s.slug : to.slug, at: report.timed ? toNyLocal(new Date(report.at)) : undefined })}
          />
        ))}
      </div>
    );
  }

  const critical = criticalElevators(result);
  const weakest = critical.map((c) => c.elevator).filter((e) => e.availability12mo != null && e.availability12mo < WEAK_RECORD).sort((a, b) => a.availability12mo! - b.availability12mo!)[0];
  const count = new Set(result.places.flatMap((p) => p.steps.map((s) => s.use.equipmentNo))).size;
  const without = (no: string): string => links.replan({ without: [...new Set([...report.without, no])] });
  return (
    <div className="grid gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5 lg:col-start-1">
        <div>
          <Title className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {from.name} to {to.name}
          </Title>
          <p className="mt-2 text-2xl font-bold">
            {result.minutes} min <span className="font-normal">if you {report.timed ? `leave ${nyWhen(report.at)}` : "leave now"}, there about {nyTime(result.arriveAt)}</span>
          </p>
          <p className="mt-1 text-lg">
            {count === 0 ? "No elevators needed." : `${count === 1 ? "The one elevator" : `All ${count} elevators`} on this trip ${count === 1 ? "is" : "are"} working.`} {weakest && <><RecordText of={weakest} />: {weakest.equipmentNo}.</>}
          </p>
          <p className="mt-1 text-sm text-muted">
            {checked} Train times come from the published timetable{report.outsideTimetable ? ", which does not reach this date yet, so they are a guess" : ""}.
          </p>
        </div>
        <TripProfile trip={result} />
        <Adjusted report={report} links={links} />
        <Alerts report={report} links={links} />
      </div>
      <ol className="lg:col-start-1" aria-label="Trip steps">
        {result.places.map((place, i) => [
          <PlaceStep key={`p${i}`} place={place} slug={slugs?.[place.complexId]} brokenHref={without} />,
          result.legs[i] && <RideStep key={`l${i}`} leg={result.legs[i]} />,
        ])}
      </ol>
      <div className="space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Backups report={report} links={links} />
        {aside}
      </div>
    </div>
  );
}

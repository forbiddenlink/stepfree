import type { Month } from "@/lib/data";
import { nyDateTime, nyWhen } from "@/lib/format";
import type { StationReport } from "@/lib/report";
import { stationHref } from "@/lib/stations";
import type { PlatformView } from "@/lib/trip";
import { Detour, ElevatorRow } from "./ElevatorRow";
import { HistoryChart } from "./HistoryChart";
import { AlertCircleIcon, CheckCircleIcon } from "./Icons";
import { LineBullets } from "./LineBullet";
import { NearbyStations } from "./NearbyStations";

const STATE: Record<PlatformView["state"], { text: string; tone: string }> = {
  open: { text: "Step-free now", tone: "text-ok" },
  cut: { text: "Closed by an outage", tone: "text-bad" },
  none: { text: "Stairs only", tone: "text-muted" },
  unknown: { text: "Not confirmed", tone: "text-warn" },
};

const headline = (r: StationReport): string => {
  const accessible = r.platforms.filter((p) => p.state !== "none");
  const open = accessible.filter((p) => p.state === "open").length;
  if (!accessible.length) return "This station has no step-free access.";
  if (!open) return accessible.some((p) => p.state === "cut") ? "Elevator outages close this station to step-free riders now." : "StepFree cannot confirm step-free access here.";
  if (open < accessible.length) return "Some platforms are closed to step-free riders now.";
  return open === r.platforms.length ? "Every platform is step-free now." : "Some platforms are step-free, and the elevators to them are working.";
};

/** Which platforms work at one station now, and every elevator there. Used by the station page and the chat. */
export function StationView({ report: r, history, titleAs: Title = "h1", actions }: { report: StationReport; history?: Record<string, Month[]>; titleAs?: "h1" | "h2"; actions?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="space-y-8">
      <div>
        <Title className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{r.station.name}</Title>
        <p className="mt-2 flex flex-wrap items-center gap-3">
          <LineBullets lines={r.station.lines} />
          <span>{r.station.borough}</span>
        </p>
        <p className="mt-3 text-xl font-bold leading-snug">{headline(r)}</p>
        <p className="mt-1 text-sm text-muted">Elevator data from {nyWhen(r.sourceUpdatedAt)}.</p>
        {actions}
      </div>

      {r.platforms.length > 0 && (
        <section>
          <h2 className="text-xl font-extrabold">Platforms</h2>
          <ul className="mt-2 border-b-2 border-foreground">
            {r.platforms.map((p) => {
              const s = STATE[p.state];
              return (
                <li key={`${p.stop}${p.dir}${p.lines.join("")}`} className="grid gap-x-4 gap-y-1 border-t-2 border-foreground py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg">
                    <LineBullets lines={p.lines} />
                    <span className="font-bold">{p.toward ?? (p.dir === "N" ? "Northbound" : "Southbound")}</span>
                  </span>
                  <span className={`flex items-center gap-2 font-bold ${s.tone}`}>
                    {p.state === "open" ? <CheckCircleIcon className="h-5 w-5" /> : p.state === "cut" ? <AlertCircleIcon className="h-5 w-5" /> : null}
                    {s.text}
                    {p.state === "cut" && `: ${p.out.map((e) => e.equipmentNo).join(", ")}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {r.nearby.length > 0 && <NearbyStations title="Nearest stations that work now" stations={r.nearby} href={(s) => stationHref(s.slug)} />}

      {r.elevators.length > 0 && (
        <section>
          <h2 className="text-xl font-extrabold">Elevators</h2>
          <ul className="mt-2 border-b-2 border-foreground">
            {r.elevators.map((e) => (
              <li key={e.equipmentNo} className="grid gap-4 border-t-2 border-foreground py-4 md:grid-cols-[1fr_17rem]">
                <ElevatorRow elevator={e}>
                  {e.next?.startsAt && (
                    <p className="mt-1 font-semibold text-warn">
                      Planned outage from {nyDateTime(e.next.startsAt)}
                      {e.next.estimatedReturnAt ? ` to ${nyDateTime(e.next.estimatedReturnAt)}` : ""}.
                    </p>
                  )}
                  {e.isOut && <Detour text={e.alternativeRoute} />}
                </ElevatorRow>
                {history?.[e.equipmentNo]?.length ? <HistoryChart no={e.equipmentNo} months={history[e.equipmentNo]} /> : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

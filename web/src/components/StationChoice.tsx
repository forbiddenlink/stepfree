import { ADA_LABEL, type StationOption } from "@/lib/stations";
import { LineBullets } from "./LineBullet";

export type StationCandidate = StationOption & { complexId: string; label: string };
export type StationField = "from" | "to" | "station";

/** The message sent when a rider picks a station. Carries the id, so the agent resolves it exactly. */
export function choiceMessage(field: StationField | undefined, c: Pick<StationCandidate, "label" | "complexId">): string {
  const verb = field === "to" ? "Go to" : field === "station" ? "Check" : "Start at";
  return `${verb} ${c.label} (station id ${c.complexId})`;
}

export function StationChoice({ query, field, candidates, onSelect }: { query?: string; field?: StationField; candidates: StationCandidate[]; onSelect: (message: string) => void }): React.JSX.Element {
  return (
    <section>
      <h2 className="text-2xl font-extrabold">Which {query}?</h2>
      <ul className="mt-3 border-b-2 border-foreground">
        {candidates.map((c) => (
          <li key={c.complexId} className="border-t-2 border-foreground">
            <button type="button" onClick={() => onSelect(choiceMessage(field, c))} className="flex min-h-16 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-left hover:underline">
              <span>
                <span className="block text-lg font-bold">{c.name}</span>
                <span className="text-muted">
                  {c.borough}. {ADA_LABEL[c.ada]}.
                </span>
              </span>
              <LineBullets lines={c.lines} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

import Link from "next/link";
import { ADA_LABEL, stationOption } from "@/lib/stations";
import type { Complex } from "@/lib/network";
import { LineBullets } from "./LineBullet";

/** Same-name stations, or none. The rider picks; StepFree never guesses. */
export function StationPick({ typed, matches, href }: { typed: string; matches: Complex[]; href: (slug: string) => string }): React.JSX.Element {
  if (!matches.length) {
    return (
      <p role="status" className="text-xl font-bold leading-snug [overflow-wrap:anywhere]">
        No subway station matches &ldquo;{typed}&rdquo;. Check the spelling, or{" "}
        <Link href="/station" className="underline">
          find it in the list
        </Link>
        .
      </p>
    );
  }
  return (
    <section>
      <h1 className="text-3xl font-extrabold leading-tight tracking-tight [overflow-wrap:anywhere]">Which {typed}?</h1>
      <ul className="mt-4 border-b-2 border-foreground">
        {[...matches].sort((a, b) => Number(a.adaStatus === "none") - Number(b.adaStatus === "none")).map(stationOption).map((o) => (
          <li key={o.id} className="border-t-2 border-foreground">
            <Link href={href(o.slug)} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:underline">
              <span>
                <span className="block text-lg font-bold">{o.name}</span>
                <span className="text-muted">
                  {o.borough}. {ADA_LABEL[o.ada]}.
                </span>
              </span>
              <LineBullets lines={o.lines} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

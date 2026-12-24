import Link from "next/link";
import type { NearbyStation } from "@/lib/report";
import { LineBullets } from "./LineBullet";

const miles = (meters: number): string => `${(meters / 1609.34).toFixed(1)} mi away`;

export function NearbyStations({ title, stations, href }: { title: string; stations: NearbyStation[]; href: (s: NearbyStation) => string }): React.JSX.Element {
  return (
    <section>
      <h2 className="text-xl font-extrabold">{title}</h2>
      <ul className="mt-2 border-b-2 border-foreground">
        {stations.map((s) => (
          <li key={s.id} className="border-t-2 border-foreground">
            <Link href={href(s)} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:underline">
              <span className="text-lg font-bold">{s.name}</span>
              <span className="flex items-center gap-3">
                <LineBullets lines={s.lines} />
                <span className="text-sm text-muted">{miles(s.meters)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

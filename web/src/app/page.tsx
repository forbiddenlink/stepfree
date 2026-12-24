import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { OutSummary } from "@/components/OutSummary";
import { RecentTrips } from "@/components/RecentTrips";
import { SiteBar, SiteFooter } from "@/components/SiteBar";
import { TripForm } from "@/components/TripForm";
import { loadStations } from "@/lib/data";
import { stationOption, tripHref } from "@/lib/stations";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const EXAMPLES = [
  ["119", "611"],
  ["447", "610"],
];

const SITE_JSON = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "StepFree",
  url: "https://stepfree-alpha.vercel.app",
  applicationCategory: "TravelApplication",
  operatingSystem: "Any",
  description: "Step-free trip planner for the New York City subway, using live MTA elevator outages.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
}).replace(/</g, "\\u003c");

const text = (v: string | string[] | undefined): string | undefined => (typeof v === "string" ? v.slice(0, 120) : undefined);

// Reading searchParams also keeps this page out of the cache. A cached page could show outages from last night.
export default async function Page({ searchParams }: PageProps<"/">): Promise<React.JSX.Element> {
  const { from, to } = await searchParams;
  const options = (await loadStations().catch(() => [])).map(stationOption);
  const examples = EXAMPLES.flatMap((ids) => {
    const [a, b] = ids.map((id) => options.find((o) => o.id === id));
    return a && b ? [{ a, b }] : [];
  });
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE_JSON }} />
      <SiteBar current="/">
        <h1 className="mb-4 mt-3 text-[2.5rem] font-extrabold leading-[1.02] tracking-tight sm:mt-6 sm:text-6xl">The subway without stairs</h1>
        <TripForm options={options} from={text(from)} to={text(to)} />
      </SiteBar>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        <p className="max-w-2xl text-xl leading-snug">
          StepFree checks every elevator your trip needs, names the ones with no spare, and has another way ready if one fails.
        </p>
        {examples.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-x-5">
            <span>Try</span>
            {examples.map(({ a, b }) => (
              <Link key={a.id} href={tripHref({ from: a.slug, to: b.slug })} className="inline-flex min-h-11 items-center font-bold underline">
                {a.name} to {b.name}
              </Link>
            ))}
          </p>
        )}
        <div className="mt-8 grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Suspense fallback={<Loading>Checking elevators…</Loading>}>
            <OutSummary />
          </Suspense>
          <div className="space-y-10 lg:row-start-1 lg:col-start-2">
            <RecentTrips />
            <ul className="border-b-2 border-foreground text-lg font-bold">
              {[
                ["/map", "See how far you can go"],
                ["/station", "Check one station"],
                ["/ask", "Ask a question"],
                ["/rights", "Know your rights"],
              ].map(([href, label]) => (
                <li key={href} className="border-t-2 border-foreground">
                  <Link href={href} className="flex min-h-14 items-center hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

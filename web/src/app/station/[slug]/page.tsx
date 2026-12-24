import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { DataUnavailable, SiteBar, SiteFooter } from "@/components/SiteBar";
import { StationView } from "@/components/StationView";
import { loadHistory, loadNetwork, loadStations } from "@/lib/data";
import type { Complex } from "@/lib/network";
import { stationReport } from "@/lib/report";
import { stationHref, stationSlug } from "@/lib/stations";

/** The id at the end decides, so an old link still works after a station is renamed. */
const find = (all: Complex[], slug: string): Complex | undefined => all.find((c) => c.complexId === slug.split("-").pop());

export async function generateMetadata({ params }: PageProps<"/station/[slug]">): Promise<Metadata> {
  const c = find(await loadStations().catch(() => []), (await params).slug);
  if (!c) return { title: "Station" };
  return {
    title: `${c.name} (${c.lines?.join(", ")}) elevators`,
    description: `Which platforms at ${c.name} are step-free now, live elevator status, and each elevator's 12-month record.`,
    alternates: { canonical: stationHref(stationSlug(c)) },
  };
}

export default async function StationPage({ params }: PageProps<"/station/[slug]">): Promise<React.JSX.Element> {
  const { slug } = await params;
  const network = await loadNetwork().catch(() => null);
  if (!network) {
    return (
      <>
        <SiteBar />
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
          <DataUnavailable what="check this station" />
        </main>
        <SiteFooter />
      </>
    );
  }
  const complex = find(network.complexes, slug);
  if (!complex) notFound();
  if (stationSlug(complex) !== slug) permanentRedirect(stationHref(stationSlug(complex)));
  // The history chart is extra. The page still answers without it.
  const history = await loadHistory(complex.complexId).catch(() => undefined);
  return (
    <>
      <SiteBar />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        <StationView
          report={stationReport(network, complex, new Date())}
          history={history}
          actions={
            complex.adaStatus !== "none" && (
              <p className="mt-2 flex flex-wrap gap-x-6">
                <Link href={`/?from=${slug}`} className="inline-flex min-h-11 items-center font-bold underline">
                  Plan from here
                </Link>
                <Link href={`/?to=${slug}`} className="inline-flex min-h-11 items-center font-bold underline">
                  Plan to here
                </Link>
                <Link href={`/map?from=${slug}`} className="inline-flex min-h-11 items-center font-bold underline">
                  Where can I go from here?
                </Link>
              </p>
            )
          }
        />
      </main>
      <SiteFooter />
    </>
  );
}

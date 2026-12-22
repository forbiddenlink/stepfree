import type { Metadata } from "next";
import { SiteBar } from "@/components/SiteBar";
import { loadNetwork } from "@/lib/data";
import { ReachMap } from "./ReachMap";

export const metadata: Metadata = {
  title: "Step-free subway map",
  description: "Pick a subway station and see every station you can reach without stairs, using live elevator outages.",
  alternates: { canonical: "/map" },
};

export const revalidate = 60;

export default async function MapPage(): Promise<React.JSX.Element> {
  // loadNetwork refuses outage data it cannot date or that is over an hour old. Show no map then, not an old one.
  const network = await loadNetwork().catch(() => null);
  if (network) return <ReachMap {...network} />;
  return (
    <>
      <SiteBar label="Step-free map" />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <h1 className="text-4xl font-extrabold tracking-tight">The map is unavailable right now.</h1>
        <p className="mt-4 text-lg">
          StepFree could not get current elevator data. Check{" "}
          <a className="underline" href="https://mta.info/elevators">
            mta.info/elevators
          </a>{" "}
          before you travel.
        </p>
      </main>
    </>
  );
}

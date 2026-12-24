import type { Metadata } from "next";
import Link from "next/link";
import { SiteBar, SiteFooter } from "@/components/SiteBar";
import { WatchAction } from "./WatchAction";

export const metadata: Metadata = { title: "Elevator alerts", robots: { index: false } };

// A button, not an auto-action on load: mail scanners open links, and a GET must never confirm or stop anything.
export default async function WatchPage({ searchParams }: PageProps<"/watch">): Promise<React.JSX.Element> {
  const { a, t } = await searchParams;
  const action = a === "confirm" || a === "stop" ? a : undefined;
  const token = typeof t === "string" ? t : undefined;
  return (
    <>
      <SiteBar />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        <div className="max-w-xl">
          {action && token ? (
            <>
              <h1 className="text-4xl font-extrabold tracking-tight">{action === "confirm" ? "Turn on elevator alerts" : "Stop elevator alerts"}</h1>
              <p className="mb-6 mt-3 text-lg">
                {action === "confirm"
                  ? "StepFree emails you when an elevator your trip needs goes out of service, and again when it is back."
                  : "StepFree will send no more emails about this trip."}
              </p>
              <WatchAction action={action} token={token} />
            </>
          ) : (
            <div role="alert">
              <h1 className="text-4xl font-extrabold tracking-tight">This link does not work</h1>
              <p className="mt-3 text-lg">Confirmation links work once and expire after 48 hours. Plan your trip again to get a new one.</p>
            </div>
          )}
          <Link href="/" className="mt-6 inline-flex min-h-11 items-center text-lg font-bold underline">
            Plan a trip
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

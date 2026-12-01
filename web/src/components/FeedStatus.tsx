"use client";

import { useEffect, useState } from "react";
import { feedFreshness, type FeedFreshness } from "@/lib/freshness";

// Age the server-read ingest timestamp in the browser so the chip stays honest between page reads.
export function useFeedFreshness(finishedAt: string | null, renderedAt: number): FeedFreshness {
  const [now, setNow] = useState(renderedAt);
  useEffect(() => {
    const tick = (): void => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return feedFreshness(finishedAt, now);
}

const ago = (minutes: number): string => (minutes < 1 ? "just now" : `${minutes} min ago`);

export function feedLabel(f: FeedFreshness): string {
  switch (f.state) {
    case "fresh":
    case "amber":
      return `Outage data updated ${ago(f.minutes)}`;
    case "refused":
      return `Outage data ${f.minutes} min old: too old to use`;
    case "unknown":
      return "Outage data status unknown";
  }
}

const DOT: Record<FeedFreshness["state"], string> = {
  fresh: "bg-[#3ddc97] motion-safe:animate-pulse",
  amber: "bg-[#f3b561]",
  refused: "bg-[#ff7a70]",
  unknown: "bg-white/60",
};

export function FeedChip({ freshness }: { freshness: FeedFreshness }): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 rounded-sm border-2 border-white px-3 py-1 text-sm font-bold">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[freshness.state]}`} aria-hidden="true" />
      <span>{feedLabel(freshness)}</span>
    </div>
  );
}

// StepFree refuses outage data older than an hour (README), and an unreadable timestamp gets the same caution.
export function FeedBanner({ freshness }: { freshness: FeedFreshness }): React.JSX.Element | null {
  if (freshness.state !== "refused" && freshness.state !== "unknown") return null;
  return (
    <p role="status" className="border-b-2 border-foreground bg-warn-bg px-4 py-3 text-base font-semibold text-warn">
      {freshness.state === "refused"
        ? "The latest MTA outage data is more than an hour old, so StepFree will not plan trips from it."
        : "StepFree could not read when its outage data last updated, and it refuses data it cannot date."}{" "}
      Check{" "}
      <a className="underline" href="https://mta.info/elevators">
        mta.info/elevators
      </a>{" "}
      before you travel.
    </p>
  );
}

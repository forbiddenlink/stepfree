import type { Metadata } from "next";
import { SiteBar, SiteFooter } from "@/components/SiteBar";
import { Chat } from "./Chat";

export const metadata: Metadata = {
  title: "Ask about elevators and access",
  description: "Ask about step-free subway trips, elevator records, and MTA accessibility rules. Answers use live MTA data and link to their sources.",
  alternates: { canonical: "/ask" },
};

export default function AskPage(): React.JSX.Element {
  return (
    <>
      <SiteBar current="/ask" />
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pt-8">
        <Chat />
      </main>
      <SiteFooter />
    </>
  );
}

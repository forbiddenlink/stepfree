import type { Metadata } from "next";
import Link from "next/link";
import { SiteBar, SiteFooter } from "@/components/SiteBar";

export const metadata: Metadata = {
  title: "Subway accessibility: your rights",
  description: "What to do when a subway elevator is out, how to complain, and what the MTA agreed to in its 2022 and 2026 accessibility settlements.",
  alternates: { canonical: "/rights" },
};

const A = ({ href, children }: { href: string; children: React.ReactNode }): React.JSX.Element => (
  <a href={href} className="font-bold underline">
    {children}
  </a>
);
const H2 = "text-2xl font-extrabold sm:text-3xl";
const P = "mt-3 text-lg leading-relaxed";
const UL = "mt-3 list-disc space-y-2 pl-6 text-lg leading-relaxed";

export default function RightsPage(): React.JSX.Element {
  return (
    <>
      <SiteBar />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8">
        <article className="max-w-2xl space-y-12">
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">When the elevator is out</h1>

          <section>
            <h2 className={H2}>Get moving again</h2>
            <ul className={UL}>
              <li>
                <Link href="/" className="font-bold underline">
                  Plan another trip
                </Link>{" "}
                from the station you are in. StepFree leaves out every elevator the MTA lists as out.
              </li>
              <li>
                Call <A href="tel:511">511</A> and ask for a way around the outage. Deaf and hard of hearing riders can call through 711 relay.
              </li>
              <li>If you are stuck on a platform, use a Help Point. Press the green button for information or the red one in an emergency.</li>
              <li>If you are in danger, call 911.</li>
            </ul>
          </section>

          <section>
            <h2 className={H2}>Report it</h2>
            <p className={P}>
              Send a complaint to the <A href="https://contact.mta.info/s/customer-feedback">MTA</A>. Write down the station, the elevator number on its sign, the time, and what the outage cost you.
            </p>
            <p className={P}>
              You can also file an ADA complaint with the <A href="https://www.transit.dot.gov/regulations-and-guidance/civil-rights-ada/file-complaint-fta">Federal Transit Administration</A>.
            </p>
          </section>

          <section>
            <h2 className={H2}>Elevator outages: the 2026 settlement</h2>
            <p className={P}>
              On July 29, 2026, disability groups and the MTA announced a settlement about what the MTA must do when elevators are out. A federal judge has to approve it. StepFree found no record of that approval as of December 23, 2026.
            </p>
            <p className={P}>Under the settlement, the MTA must:</p>
            <ul className={UL}>
              <li>Post signs at each accessible elevator with other step-free routes and how to reach a station agent.</li>
              <li>Show elevator status on the digital screens in stations.</li>
              <li>Announce long outages on platforms every 15 minutes, and outages over 14 days on trains.</li>
              <li>Give outage information and help with a new route by phone at 511.</li>
              <li>Acknowledge an elevator complaint within one business day.</li>
              <li>Train station agents to help riders during an outage.</li>
            </ul>
            <p className={P}>
              Read the <A href="https://dralegal.org/press/ny-subway-elevators-settlement/">summary from Disability Rights Advocates</A> or the{" "}
              <A href="https://dralegal.org/wp-content/uploads/2026/07/20260729_Fully-Executed-Agreement_CIDNY-v.-MTA.pdf">full agreement (PDF)</A>.
            </p>
          </section>

          <section>
            <h2 className={H2}>More accessible stations: the 2022 settlement</h2>
            <p className={P}>The MTA agreed to make 95% of the 364 stations that were inaccessible in 2022 accessible. The agreement sets dates for asking contractors to bid, not for opening elevators:</p>
            <table className="mt-4 w-full text-left text-lg">
              <thead>
                <tr className="border-b-2 border-foreground">
                  <th scope="col" className="py-2 pr-4">
                    Stations
                  </th>
                  <th scope="col" className="py-2">
                    Bids requested by
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["First 81", "End of 2025"],
                  ["85 more", "2035"],
                  ["90 more", "2045"],
                  ["90 more", "2055"],
                ].map(([n, by]) => (
                  <tr key={by} className="border-b border-line/60">
                    <td className="py-2 pr-4">{n}</td>
                    <td className="py-2">{by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={P}>The later dates depend on funding and can move.</p>
            <p className={P}>
              Read the <A href="/docs/mta-ada-settlement-2022.pdf">full agreement (PDF)</A>. The dates are in sections 7 and 16, and the 95% goal is in section 11.
            </p>
          </section>

          <p className="border-t-2 border-foreground pt-4 text-muted">This page is general information, not legal advice. Last checked December 23, 2026.</p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}

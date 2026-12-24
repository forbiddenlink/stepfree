import Link from "next/link";
import { ElevatorIcon } from "./Icons";

const NAV = [
  { href: "/", label: "Trip" },
  { href: "/out", label: "Out now" },
  { href: "/map", label: "Map" },
  { href: "/ask", label: "Ask" },
] as const;
export type NavHref = (typeof NAV)[number]["href"];

/** The black sign every page starts with. The trip planner sits inside it as `children`. */
export function SiteBar({ current, children }: { current?: NavHref; children?: React.ReactNode }): React.JSX.Element {
  return (
    <header className="bg-sign pt-1.5 text-white">
      <div className="h-0.5 bg-white/80" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-20 focus:bg-white focus:px-4 focus:py-3 focus:font-bold focus:text-black"
      >
        Skip to content
      </a>
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 py-2">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 focus-visible:outline-white" aria-label="StepFree home">
          <ElevatorIcon className="h-8 w-8" />
          <span className="text-2xl font-extrabold tracking-tight">StepFree</span>
        </Link>
        <nav aria-label="Main" className="-mx-2">
          <ul className="flex">
            {NAV.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current === href ? "page" : undefined}
                  className="flex min-h-11 items-center px-2 font-bold underline-offset-[6px] decoration-[3px] hover:underline focus-visible:outline-white aria-[current=page]:underline sm:px-3 sm:text-lg"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {children && <div className="mx-auto w-full max-w-5xl px-4 pb-5 pt-2">{children}</div>}
    </header>
  );
}

export function SiteFooter(): React.JSX.Element {
  return (
    <footer className="mt-12 border-t-2 border-foreground">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-4 text-sm">
        <Link href="/station" className="flex min-h-11 items-center font-bold underline">
          All stations
        </Link>
        <Link href="/rights" className="flex min-h-11 items-center font-bold underline">
          Your rights
        </Link>
        <a href="https://github.com/forbiddenlink/stepfree" className="flex min-h-11 items-center font-bold underline">
          Source code
        </a>
        <p className="basis-full text-muted">
          StepFree is not part of the MTA. It uses the MTA&rsquo;s public elevator, timetable, and service alert feeds.
        </p>
      </div>
    </footer>
  );
}

/** Shown when elevator data is missing or over an hour old. StepFree answers nothing rather than guess. */
export function DataUnavailable({ what, as: Title = "h1" }: { what: string; as?: "h1" | "h2" }): React.JSX.Element {
  return (
    <div role="alert" className="border-l-8 border-warn bg-warn-bg p-5 text-warn">
      <Title className="text-2xl font-extrabold">StepFree cannot {what} right now</Title>
      <p className="mt-2 text-lg">
        Current elevator data is not available. Check{" "}
        <a className="font-bold underline" href="https://mta.info/elevators">
          mta.info/elevators
        </a>{" "}
        before you travel, or call 511.
      </p>
    </div>
  );
}

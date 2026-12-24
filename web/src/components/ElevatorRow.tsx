import Link from "next/link";
import { nyWhen, recordText } from "@/lib/format";
import type { ElevatorState } from "@/lib/trip";
import { AlertCircleIcon, CheckCircleIcon } from "./Icons";

/** Below this the elevator was out more than about three weeks in the year. */
export const WEAK_RECORD = 0.94;

export function RecordText({ of: e }: { of: ElevatorState }): React.JSX.Element | null {
  if (e.availability12mo == null) return null;
  return (
    <span className={e.availability12mo < WEAK_RECORD ? "font-bold text-warn" : undefined}>
      Working {recordText(e)}
    </span>
  );
}

/** The MTA's own way around a closed elevator. Often long, and sometimes about a wider closure. */
export function Detour({ text }: { text?: string }): React.JSX.Element | null {
  if (!text) return null;
  return (
    <details>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline">MTA detour</summary>
      <p className="max-w-prose whitespace-pre-line pb-2">{text}</p>
    </details>
  );
}

/** One elevator: does it work, where it goes, and what its record is. */
export function ElevatorRow({
  elevator: e,
  spares,
  brokenHref,
  children,
}: {
  elevator: ElevatorState;
  /** Working elevators that do the same job. Leave out when it does not apply. */
  spares?: ElevatorState[];
  /** Plans the trip again without this elevator. */
  brokenHref?: string;
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex gap-3">
      {e.isOut ? <AlertCircleIcon className="mt-0.5 h-6 w-6 shrink-0 text-bad" /> : <CheckCircleIcon className="mt-0.5 h-6 w-6 shrink-0 text-ok" />}
      <div className="min-w-0 flex-1">
        <p className="text-lg font-bold leading-snug">
          Elevator {e.equipmentNo} <span className={e.isOut ? "text-bad" : "text-ok"}>{e.startsAt ? `closes ${nyWhen(e.startsAt)}` : e.isOut ? "is out" : "is working"}</span>
        </p>
        {e.serving && <p className="leading-snug [overflow-wrap:anywhere]">{e.serving}</p>}
        {e.isOut && (
          <p className="mt-1 font-semibold">
            {e.reason ?? "No reason given"}. {e.estimatedReturnAt ? `The MTA expects it back ${nyWhen(e.estimatedReturnAt)}.` : "No return time given."}
          </p>
        )}
        <p className="mt-1 text-sm text-muted">
          <RecordText of={e} />
          {spares && (
            <>
              {e.availability12mo != null && ". "}
              {spares.length ? `${spares.map((s) => s.equipmentNo).join(" and ")} can take you too.` : <strong className="text-foreground">No spare elevator.</strong>}
            </>
          )}
        </p>
        {children}
        {brokenHref && (
          <Link href={brokenHref} rel="nofollow" className="inline-flex min-h-11 items-center text-sm font-bold underline">
            Not working? Plan around it
          </Link>
        )}
      </div>
    </div>
  );
}

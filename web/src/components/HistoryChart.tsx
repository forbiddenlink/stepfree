import type { Month } from "@/lib/data";
import { percent } from "@/lib/format";

const label = (month: string, style: "short" | "long"): string =>
  new Date(`${month.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });

/** Hours the elevator was working each month. A flat grey line is a month the MTA left blank. The bars start at zero, so a bad month looks as bad as it was. */
export function HistoryChart({ no, months }: { no: string; months: Month[] }): React.JSX.Element | null {
  const data = months.filter((m) => m.availability24h != null);
  if (data.length < 2) return null;
  const gaps = months.length - data.length;
  const worst = data.reduce((a, b) => (b.availability24h! < a.availability24h! ? b : a));
  const [W, H] = [240, 56];
  const step = W / months.length;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[17rem]" role="img" aria-label={`${no} by month, ${label(months[0].month, "long")} to ${label(months[months.length - 1].month, "long")}.${gaps ? ` ${gaps} without data.` : ""} Lowest: ${percent(worst.availability24h!)} in ${label(worst.month, "long")}.`}>
        {months.map((m, i) => {
          if (m.availability24h == null) return <rect key={m.month} x={i * step + 1} y={H - 2} width={step - 2} height="2" className="fill-muted" />;
          const up = m.availability24h * H;
          return (
            <g key={m.month}>
              <title>{`${label(m.month, "long")}: working ${percent(m.availability24h)}`}</title>
              <rect x={i * step + 1} y="0" width={step - 2} height={H - up} className="fill-bad" />
              <rect x={i * step + 1} y={H - up} width={step - 2} height={up} className="fill-ok" />
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex max-w-[17rem] justify-between text-sm text-muted">
        <span>{label(months[0].month, "short")}</span>
        <span>
          Worst: {label(worst.month, "short")}, {percent(worst.availability24h!)}
        </span>
        <span>{label(months[months.length - 1].month, "short")}</span>
      </figcaption>
    </figure>
  );
}

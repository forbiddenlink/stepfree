"use client";

import { useId, useRef, useState } from "react";
import { searchStations, type StationOption } from "@/lib/stations";
import { LineBullets } from "./LineBullet";

export type Picked = { text: string; station?: StationOption };
const ADA_NOTE: Record<StationOption["ada"], string | null> = { full: null, partial: "Some platforms only", none: "Stairs only" };

/** Station search box. Works as a plain text field before the page's script loads. */
export function StationInput({
  name,
  label,
  options,
  value,
  onChange,
  suggestions,
}: {
  name: string;
  label: string;
  options: StationOption[];
  value: Picked;
  onChange: (v: Picked) => void;
  /** Shown while the field is empty, for example the stations nearest the rider. */
  suggestions?: StationOption[];
}): React.JSX.Element {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const list = value.station ? [] : value.text ? searchStations(options, value.text) : (suggestions ?? []);
  const show = open && list.length > 0;

  const pick = (station: StationOption): void => {
    onChange({ text: station.name, station });
    setOpen(false);
    setActive(-1);
  };
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (list.length) setActive((i) => (e.key === "ArrowDown" ? (i + 1) % list.length : (i <= 0 ? list.length : i) - 1));
    } else if (e.key === "Enter" && show && active >= 0) {
      e.preventDefault();
      pick(list[active]);
    } else if (e.key === "Escape" && show) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      <div className="relative mt-1">
        <input
          ref={input}
          id={id}
          name={name}
          value={value.text}
          required
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Station name"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={show}
          aria-controls={`${id}-list`}
          aria-activedescendant={show && active >= 0 ? `${id}-${active}` : undefined}
          onChange={(e) => {
            onChange({ text: e.target.value });
            setOpen(true);
            setActive(-1);
          }}
          onFocus={(e) => {
            setOpen(true);
            e.target.select();
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className="min-h-13 w-full min-w-0 rounded-sm border-2 border-white bg-white px-3 text-lg font-semibold text-black placeholder:font-normal placeholder:text-[#595959] focus-visible:outline-[#ffd54a]"
        />
        {value.station && (
          <span className="pointer-events-none absolute inset-y-0 right-2 hidden items-center bg-white pl-2 lg:flex">
            <LineBullets lines={value.station.lines.slice(0, 5)} />
          </span>
        )}
      </div>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label={`${label} stations`}
        hidden={!show}
        className="absolute inset-x-0 top-full z-10 mt-1 max-h-96 overflow-y-auto border-2 border-black bg-white text-black shadow-[0_8px_24px_rgb(0_0_0/0.35)]"
      >
        {show &&
          list.map((o, i) => (
            <li
              key={o.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keep focus in the field, so the list does not close before the tap lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
              className="flex min-h-12 cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-black/15 px-3 py-2 last:border-0 hover:bg-[#e8f3ee] aria-selected:bg-[#cfe9dd]"
            >
              <span className="min-w-0">
                <span className="block font-bold leading-tight">{o.name}</span>
                <span className="block text-sm text-[#4a4a4a]">{[o.borough, ADA_NOTE[o.ada]].filter(Boolean).join(". ")}</span>
              </span>
              <LineBullets lines={o.lines} />
            </li>
          ))}
      </ul>
      <p role="status" className="sr-only">
        {open && value.text && !value.station ? (list.length ? `${list.length} ${list.length === 1 ? "station" : "stations"}. Use the arrow keys.` : "No station with that name.") : ""}
      </p>
    </div>
  );
}

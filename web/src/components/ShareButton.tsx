"use client";

import { useState } from "react";

export function ShareButton({ title }: { title: string }): React.JSX.Element {
  const [note, setNote] = useState("");
  const share = async (): Promise<void> => {
    try {
      if (navigator.share) return await navigator.share({ title, url: location.href });
      await navigator.clipboard.writeText(location.href);
      setNote("Link copied");
    } catch (e) {
      // Closing the share sheet is not a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote("Copy the address from your browser instead.");
    }
  };
  return (
    <p className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={share} className="min-h-11 border-2 border-foreground px-4 font-bold hover:bg-foreground hover:text-background">
        Share this trip
      </button>
      <span role="status">{note}</span>
    </p>
  );
}

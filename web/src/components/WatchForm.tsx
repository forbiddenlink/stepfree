"use client";

import { useId, useState } from "react";

type State = { kind: "idle" | "sending" | "sent" | "error"; message?: string };

export function WatchForm({ fromId, toId }: { fromId: string; toId: string }): React.JSX.Element {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const id = useId();

  if (state.kind === "sent") {
    return (
      <p role="status" className="border-l-8 border-ok pl-4 text-lg font-bold">
        {state.message}
      </p>
    );
  }

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, fromId, toId }),
      });
      if (res.status === 403 || res.status === 429) {
        setState({ kind: "error", message: "Too many requests. Please try again in a few minutes." });
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      setState(
        body.ok
          ? { kind: "sent", message: body.message }
          : { kind: "error", message: body.message ?? "Could not set up the alert. Please try again." },
      );
    } catch {
      setState({ kind: "error", message: "Could not reach StepFree. Check your connection and try again." });
    }
  };

  return (
    <form onSubmit={submit} className="border-t-2 border-foreground pt-4">
      <label htmlFor={id} className="block text-lg font-bold">
        Email me if an elevator on this route breaks
      </label>
      <p id={`${id}-hint`} className="mt-0.5 text-muted">
        One email when it breaks and one when it is back. You confirm first, and every email has a stop link.
      </p>
      <div className="mt-2.5 flex gap-2">
        <input
          id={id}
          type="email"
          required
          autoComplete="email"
          aria-describedby={`${id}-hint`}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-h-12 min-w-0 flex-1 rounded-sm border-2 border-foreground bg-surface px-3 text-lg"
        />
        <button
          type="submit"
          disabled={state.kind === "sending"}
          className="min-h-12 rounded-sm bg-accent-solid px-5 text-lg font-extrabold text-white disabled:opacity-60"
        >
          {state.kind === "sending" ? "Sending…" : "Watch"}
        </button>
      </div>
      {state.kind === "error" && (
        <p role="alert" className="mt-2 font-bold text-bad">
          {state.message}
        </p>
      )}
    </form>
  );
}

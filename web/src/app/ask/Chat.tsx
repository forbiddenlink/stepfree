"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useRef, useState } from "react";
import { MarkdownText } from "@/components/MarkdownText";
import { StationChoice, type StationCandidate, type StationField } from "@/components/StationChoice";
import { StationView } from "@/components/StationView";
import { TripView } from "@/components/TripView";
import type { StationReport, TripReport } from "@/lib/report";
import { TRUNCATED } from "@/lib/truncation";

/** The server says which limit was hit and when to come back, so pass its words on. */
export class ChatRefused extends Error {}
export async function refusal(res: Response): Promise<ChatRefused> {
  const body: unknown = await res.json().catch(() => null);
  const said = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : null;
  // The firewall answers before the chat route runs, without a message of its own.
  return new ChatRefused(said ?? (res.status === 403 || res.status === 429 ? "Too many questions in a short time. Wait a few minutes and try again." : "StepFree could not answer. Try again in a moment."));
}
const chatFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (!res.ok) throw await refusal(res);
  return res;
};

const EXAMPLES = [
  "Which accessible elevators were out the most over the last year?",
  "I leave from 1 Av at 6 tonight. Can I get to Times Sq without stairs?",
  "Which stations is the MTA required to make accessible, and by when?",
  "What can I do if I am stuck because an elevator is out?",
];

type Part = { type: string; text?: string; state?: string; output?: unknown };
type Failed = { ok: false; reason: string; ambiguous?: true; field?: StationField; query?: string; candidates?: StationCandidate[] };
export type ToolOutput = TripReport | ({ ok: true } & StationReport) | Failed;

export function ToolResult({ output, onSelect }: { output: ToolOutput; onSelect: (message: string) => void }): React.JSX.Element {
  if ("result" in output) return <TripView report={output} titleAs="h2" />;
  if ("platforms" in output) return <StationView report={output} titleAs="h2" />;
  if (output.candidates) return <StationChoice query={output.query} field={output.field} candidates={output.candidates} onSelect={onSelect} />;
  return <p className="text-lg font-bold">{output.reason}</p>;
}

const working = (type: string): string =>
  type.includes("guide_") ? "Reading MTA accessibility rules…" : type.includes("stepFreeRoute") ? "Checking elevators and trains…" : type.includes("checkStationElevators") ? "Checking this station…" : "Looking up elevator records…";

export function Chat(): React.JSX.Element {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, error } = useChat({ transport: new DefaultChatTransport({ api: "/api/chat", fetch: chatFetch }) });
  const busy = status === "submitted" || status === "streaming";
  const empty = messages.length === 0;
  const bottom = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (messages.length > 0) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const send = (text: string): void => {
    const t = text.trim();
    if (!t || busy) return;
    void sendMessage({ text: t });
    setInput("");
    // The button that sent this may be gone now. Keep the keyboard in the page.
    const from = document.activeElement;
    setTimeout(() => {
      if (!from?.isConnected || from === document.body) field.current?.focus({ preventScroll: true });
    }, 0);
  };

  const form = (
    <form
      className={empty ? "mt-6" : "sticky bottom-0 mt-6 border-t-2 border-foreground bg-background py-3"}
      onSubmit={(e) => {
        e.preventDefault();
        send(input);
      }}
    >
      <label htmlFor="q" className="block font-bold">
        Your question
      </label>
      <div className="mt-1 flex gap-2">
        <input
          ref={field}
          id="q"
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          autoComplete="off"
          className="min-h-13 min-w-0 flex-1 rounded-sm border-2 border-foreground bg-surface px-3 text-lg"
        />
        <button type="submit" aria-disabled={busy || !input.trim()} className="min-h-13 rounded-sm bg-accent-solid px-6 text-xl font-extrabold text-white">
          Ask
        </button>
      </div>
    </form>
  );

  return (
    <>
      <h1 className={empty ? "text-4xl font-extrabold tracking-tight sm:text-5xl" : "text-2xl font-extrabold tracking-tight"}>Ask StepFree</h1>
      {empty && (
        <>
          <p className="mt-2 max-w-2xl text-lg">An AI answers from MTA elevator records and accessibility documents, with links. It can be wrong, so check anything important.</p>
          {form}
          <ul aria-label="Example questions" className="mt-8 border-b-2 border-foreground">
            {EXAMPLES.map((q) => (
              <li key={q} className="border-t-2 border-foreground">
                <button type="button" onClick={() => send(q)} className="min-h-14 w-full py-3 text-left text-lg font-bold leading-snug hover:underline">
                  {q}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div role="log" aria-label="Conversation" aria-busy={busy} className="flex-1 space-y-6">
        {messages.map((m) => (
          <article key={m.id} aria-label={m.role === "user" ? "You" : "StepFree"} className="pt-4">
            {(m.parts as Part[]).map((p, i) => {
              if (p.type === "text") {
                return m.role === "user" ? (
                  <p key={i} className="whitespace-pre-wrap border-l-8 border-foreground pl-4 text-xl font-bold leading-snug [overflow-wrap:anywhere]">
                    {p.text}
                  </p>
                ) : (
                  <div key={i} className="max-w-prose py-2">
                    <MarkdownText content={p.text ?? ""} />
                  </div>
                );
              }
              if (!p.type.startsWith("tool-")) return null;
              if (p.state === "output-error") {
                return (
                  <p key={i} className="py-2 font-bold text-bad">
                    StepFree could not read current MTA data. Try again in a moment, and check mta.info/elevators before you travel.
                  </p>
                );
              }
              if (p.state !== "output-available") {
                return (
                  <p key={i} className="py-2 text-muted motion-safe:animate-pulse">
                    {working(p.type)}
                  </p>
                );
              }
              return p.type === "tool-stepFreeRoute" || p.type === "tool-checkStationElevators" ? (
                <div key={i} className="border-y-2 border-foreground py-6">
                  <ToolResult output={p.output as ToolOutput} onSelect={send} />
                </div>
              ) : null;
            })}
          </article>
        ))}
        {error && (
          <p role="alert" className="border-l-8 border-warn bg-warn-bg p-4 text-lg text-warn">
            {error instanceof ChatRefused
              ? error.message
              : error.message === TRUNCATED
                ? "That answer was cut off before it finished, so do not rely on it. Ask a narrower question."
                : "Something went wrong. Try again in a moment."}
          </p>
        )}
        <div ref={bottom} />
      </div>
      {!empty && form}
    </>
  );
}

"use client";

import { Analytics, type BeforeSend } from "@vercel/analytics/next";

// /watch?a=...&t=<token> carries an alert-management token in the query, so those events are
// dropped. Every other URL is sent without its query string or hash.
export const beforeSend: BeforeSend = (event) => {
  try {
    const url = new URL(event.url);
    if (url.pathname.startsWith("/watch")) return null;
    url.search = "";
    url.hash = "";
    return { ...event, url: url.toString() };
  } catch {
    return null;
  }
};

export function VercelAnalytics(): React.JSX.Element {
  return <Analytics beforeSend={beforeSend} />;
}

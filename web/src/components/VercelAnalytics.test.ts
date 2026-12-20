import { describe, expect, it } from "vitest";
import { beforeSend } from "./VercelAnalytics";

const pv = (url: string) => ({ type: "pageview" as const, url });

describe("vercel analytics beforeSend", () => {
  it("drops /watch events, which carry a token in the query", () => {
    expect(beforeSend(pv("https://x.test/watch?a=stop&t=secret"))).toBeNull();
  });
  it("strips query and hash from other urls", () => {
    expect(beforeSend(pv("https://x.test/?from=a#b"))?.url).toBe("https://x.test/");
  });
});

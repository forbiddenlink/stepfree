import type { MetadataRoute } from "next";
import { loadStations } from "@/lib/data";
import { stationHref, stationSlug } from "@/lib/stations";

const SITE_URL = "https://stepfree-alpha.vercel.app";
export const revalidate = 86400;

// /watch holds one rider's confirm and stop links, and /trip is one page per question. Neither belongs here.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const stations = await loadStations().catch(() => []);
  return [
    ...["", "/out", "/map", "/station", "/ask", "/rights"].map((path) => ({ url: `${SITE_URL}${path}` })),
    ...stations.map((c) => ({ url: `${SITE_URL}${stationHref(stationSlug(c))}` })),
  ];
}

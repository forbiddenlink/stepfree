import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Complex, EquipmentInfo } from "@/lib/graph";
import { ReachMap } from "./ReachMap";

const complexes: Complex[] = [
  { complexId: "A", name: "Alpha", adaStatus: "full", location: { lat: 40.7, lng: -74 }, edges: [{ direction: "north", to: "B", lines: ["1"] }] },
  { complexId: "B", name: "Bravo", adaStatus: "full", location: { lat: 40.8, lng: -73.9 }, edges: [] },
  { complexId: "P", name: "Papa", adaStatus: "partial", location: { lat: 40.75, lng: -73.95 }, edges: [] },
  { complexId: "N", name: "November", adaStatus: "none", edges: [] },
];
const equipment: EquipmentInfo[] = ["A", "B"].map((complexId) => ({ equipmentNo: `EL${complexId}`, complexId, lines: ["1"] }));

const render = (minutesOld: number): string =>
  renderToStaticMarkup(
    <ReachMap
      complexes={complexes}
      outages={[]}
      equipment={equipment}
      fetchedAt="2026-12-22T12:00:00Z"
      sourceUpdatedAt={new Date(Date.parse("2026-12-22T12:00:00Z") - minutesOld * 60_000).toISOString()}
    />,
  );

describe("ReachMap", () => {
  it("lists every station in words, including one the map cannot draw", () => {
    const html = render(5);
    expect(html).toContain("StepFree finds trips without stairs from Alpha to 1 station");
    expect(html).toContain("Reachable: 1");
    expect(html).toContain("Partly accessible or unknown: 1");
    expect(html).toContain("Not accessible: 1");
    expect(html).toContain("1 station with no coordinates");
  });

  it("shows no map or counts once the outage data is over an hour old", () => {
    const html = render(61);
    expect(html).not.toContain("StepFree finds trips");
    expect(html).not.toContain('role="img"');
    expect(html).toContain("more than an hour old");
  });
});

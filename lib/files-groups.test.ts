import { describe, expect, it } from "vitest";
import type { AttachmentView } from "./attachment-view";
import { groupFilesByTrip } from "./files-groups";

const file = (id: string, filename: string, stopId: string | null, date: string | null): AttachmentView => ({
  id, filename, mime: "application/pdf", size: 1, url: "/u", uploadedById: "u", createdAt: new Date(0),
  place: { targetType: "ITEM", stopId, date },
});
const stops = [
  { id: "s2", name: "Florence", arriveDate: "2026-12-08", sortOrder: 1 },
  { id: "s1", name: "Rome", arriveDate: "2026-12-05", sortOrder: 0 },
];

describe("groupFilesByTrip", () => {
  it("groups by Stop in sortOrder, Whole trip first, files by date then filename", () => {
    const groups = groupFilesByTrip(
      [file("a", "b.pdf", "s2", null), file("b", "z.pdf", "s1", "2026-12-05"), file("c", "a.pdf", "s1", "2026-12-06"), file("d", "a.pdf", "s1", "2026-12-05"), file("e", "w.pdf", null, null), file("f", "x.pdf", "gone", null)],
      stops,
      null,
    );
    expect(groups.map((g) => g.heading)).toEqual(["Whole trip", "Rome", "Florence"]);
    expect(groups[0].files.map((f) => f.id)).toEqual(["e", "f"]);
    expect(groups[1].files.map((f) => f.id)).toEqual(["d", "b", "c"]);
  });

  it("lifts files dated today or tomorrow into a first group, only when today is given", () => {
    const files = [file("a", "a.pdf", "s1", "2026-12-07"), file("b", "b.pdf", "s2", "2026-12-08"), file("c", "c.pdf", "s2", "2026-12-09")];
    const groups = groupFilesByTrip(files, stops, "2026-12-07");
    expect(groups.map((g) => g.heading)).toEqual(["Today and tomorrow", "Florence"]);
    expect(groups[0].files.map((f) => f.id)).toEqual(["a", "b"]);
    expect(groupFilesByTrip(files, stops, null).map((g) => g.heading)).toEqual(["Rome", "Florence"]);
  });

  it("keeps a stay's file in Today and tomorrow from the day before check-in through its last night", () => {
    const stay: AttachmentView = { ...file("h", "hotel.pdf", "s1", "2026-12-05"), place: { targetType: "ACCOMMODATION", stopId: "s1", date: "2026-12-05", until: "2026-12-07" } };
    const soonOn = (today: string) => groupFilesByTrip([stay], stops, today)[0].heading;
    expect(soonOn("2026-12-03")).toBe("Rome");
    expect(soonOn("2026-12-04")).toBe("Today and tomorrow");
    expect(soonOn("2026-12-05")).toBe("Today and tomorrow");
    expect(soonOn("2026-12-07")).toBe("Today and tomorrow");
    expect(soonOn("2026-12-08")).toBe("Rome");
  });

  it("omits empty groups", () => {
    expect(groupFilesByTrip([], stops, "2026-12-07")).toEqual([]);
  });
});

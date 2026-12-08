import { describe, expect, it } from "vitest";
import {
  chapterForDate,
  chapterForStop,
  chaptersOverlap,
  groupStopsByChapter,
  isTransportBetweenLegs,
  chapterIdForTransport,
  sortedByStart,
  sortGroupStops,
  spanContributors,
  type ChapterLike,
  type StopLike,
  type TransportLike,
} from "./chapters";

const FINLAND: ChapterLike = { id: "fi", name: "Finland", colour: "sky",    startDate: "2026-06-26", endDate: "2026-07-02" };
const LONDON: ChapterLike  = { id: "uk", name: "London",  colour: "amber",  startDate: "2026-07-03", endDate: "2026-07-07" };

const stops: StopLike[] = [
  { id: "s-hel", arriveDate: "2026-06-26", departDate: "2026-06-30", country: "Finland", sortOrder: 0 },
  { id: "s-rov", arriveDate: "2026-06-30", departDate: "2026-07-03", country: "Finland", sortOrder: 1 },
  { id: "s-lon", arriveDate: "2026-07-03", departDate: "2026-07-07", country: "United Kingdom", sortOrder: 2 },
  { id: "s-ung", arriveDate: "2026-07-08", departDate: "2026-07-10", country: null, sortOrder: 3 },
];

describe("chapterForDate / chapterForStop", () => {
  it("returns the covering chapter (inclusive bounds)", () => {
    expect(chapterForDate("2026-06-28", [FINLAND, LONDON])?.id).toBe("fi");
    expect(chapterForDate("2026-07-05", [FINLAND, LONDON])?.id).toBe("uk");
  });
  it("places a boundary-straddling stop by its arrive date", () => {
    // arrives 07-01 (Finland), departs 07-05 (London's range) -> placed by arrive date
    expect(chapterForStop({ id: "x", arriveDate: "2026-07-01", departDate: "2026-07-05", country: null, sortOrder: 9 }, [FINLAND, LONDON])?.id).toBe("fi");
  });
  it("returns null for a date in a gap", () => {
    expect(chapterForDate("2026-07-09", [FINLAND, LONDON])).toBeNull();
  });
});

describe("chaptersOverlap", () => {
  it("treats two Chapters sharing exactly the seam day as touching, not overlapping", () => {
    expect(chaptersOverlap({ startDate: "2026-06-26", endDate: "2026-07-03" }, { startDate: "2026-07-03", endDate: "2026-07-07" })).toBe(false);
  });
  it("is false for a clean gap", () => {
    expect(chaptersOverlap(FINLAND, { startDate: "2026-07-04", endDate: "2026-07-07" })).toBe(false);
  });
});

describe("groupStopsByChapter", () => {
  it("groups consecutive stops by chapter, preserving order, with a null group for gaps", () => {
    const groups = groupStopsByChapter(stops, [FINLAND, LONDON]);
    expect(groups.map((g) => g.chapter?.id ?? null)).toEqual(["fi", "uk", null]);
    expect(groups[0].stops.map((s) => s.id)).toEqual(["s-hel", "s-rov"]);
    expect(groups[2].stops.map((s) => s.id)).toEqual(["s-ung"]);
  });
  it("returns a single null group when there are no chapters", () => {
    const groups = groupStopsByChapter(stops, []);
    expect(groups).toHaveLength(1);
    expect(groups[0].chapter).toBeNull();
    expect(groups[0].stops).toHaveLength(4);
  });
});

describe("isTransportBetweenLegs / chapterIdForTransport", () => {
  const stopsById = Object.fromEntries(stops.map((s) => [s.id, s]));
  const chapters = [FINLAND, LONDON];
  it("intra-chapter transport (both ends same chapter) is NOT between-legs", () => {
    const t: TransportLike = { id: "t1", fromStopId: "s-hel", toStopId: "s-rov", depAt: null };
    expect(isTransportBetweenLegs(t, chapters, stopsById)).toBe(false);
    expect(chapterIdForTransport(t, chapters, stopsById)).toBe("fi");
  });
  it("crossing transport IS between-legs", () => {
    const t: TransportLike = { id: "t2", fromStopId: "s-rov", toStopId: "s-lon", depAt: null };
    expect(isTransportBetweenLegs(t, chapters, stopsById)).toBe(true);
    expect(chapterIdForTransport(t, chapters, stopsById)).toBeNull();
  });
  it("a home bookend (null endpoint) IS between-legs", () => {
    const t: TransportLike = { id: "t3", fromStopId: null, toStopId: "s-hel", depAt: null };
    expect(isTransportBetweenLegs(t, chapters, stopsById)).toBe(true);
  });
  it("transport touching an ungrouped stop IS between-legs", () => {
    const t: TransportLike = { id: "t4", fromStopId: "s-lon", toStopId: "s-ung", depAt: null };
    expect(isTransportBetweenLegs(t, chapters, stopsById)).toBe(true);
  });
});


describe("sortedByStart rough-chapter ordering", () => {
  // sortedByStart is exported for testing; see lib/chapters.ts.
  // Three-chapter case: one dated + two rough (sortOrder 2 and 0) — expect [dated, rough(sortOrder0), rough(sortOrder2)].
  const DATED: ChapterLike   = { id: "dated",   name: "Dated",   colour: "sky",  startDate: "2026-07-01", endDate: "2026-07-05", sortOrder: 1 };
  const ROUGH_A: ChapterLike = { id: "rough-a", name: "RoughA", colour: "rose", startDate: null, endDate: null, sortOrder: 0 };
  const ROUGH_B: ChapterLike = { id: "rough-b", name: "RoughB", colour: "blue", startDate: null, endDate: null, sortOrder: 2 };

  it("places dated chapters before rough, and rough chapters ordered by sortOrder ascending", () => {
    // Input order is deliberately scrambled (rough-b first, then rough-a, then dated).
    const sorted = sortedByStart([ROUGH_B, ROUGH_A, DATED]);
    expect(sorted.map((c) => c.id)).toEqual(["dated", "rough-a", "rough-b"]);
  });
});

describe("mixed rough + dated membership", () => {
  const FR: ChapterLike = { id: "fr", name: "France", colour: "sky", startDate: "2026-07-03", endDate: "2026-07-09" };
  const ROUGH_IT: ChapterLike = { id: "it", name: "Italy", colour: "rose", startDate: null, endDate: null };

  it("groups a dated stop by its date band and a rough stop by its chapterId", () => {
    const mixed: StopLike[] = [
      { id: "paris", arriveDate: "2026-07-03", departDate: "2026-07-06", country: "France", sortOrder: 0 },
      { id: "rome", arriveDate: null, departDate: null, nights: 3, chapterId: "it", country: "Italy", sortOrder: 1 },
    ];
    const groups = groupStopsByChapter(mixed, [FR, ROUGH_IT]);
    expect(groups.map((g) => g.chapter?.id ?? null)).toEqual(["fr", "it"]);
    expect(groups[1].stops.map((s) => s.id)).toEqual(["rome"]);
  });

  it("a rough stop with no chapterId is ungrouped", () => {
    const s: StopLike = { id: "x", arriveDate: null, departDate: null, nights: 2, chapterId: null, country: null, sortOrder: 0 };
    expect(chapterForStop(s, [FR, ROUGH_IT])).toBeNull();
  });
});

describe("sortGroupStops", () => {
  it("preserves input order verbatim, even when it doesn't match sortOrder (ADR 0038)", () => {
    // Deliberately out of sortOrder (2, 1, 0) — the caller is responsible for
    // canonical ordering (lib/plan-order.ts); this function must not re-sort.
    const rome = stop("rome", "2026-07-03", "2026-07-06", null, 0);
    const florence = stop("florence", null, null, "italy", 1); // rough, placed mid-chapter
    const venice = stop("venice", "2026-07-08", "2026-07-10", null, 2);
    const out = sortGroupStops([venice, florence, rome]);
    expect(out.map((s) => s.id)).toEqual(["venice", "florence", "rome"]);
  });
});

// ---------------------------------------------------------------------------
// spanContributors
// ---------------------------------------------------------------------------

const ch = (id: string, startDate: string | null, endDate: string | null): ChapterLike =>
  ({ id, name: id, colour: "#000", startDate, endDate });

const stop = (id: string, arriveDate: string | null, departDate: string | null, chapterId: string | null, sortOrder = 0): StopLike =>
  ({ id, arriveDate, departDate, chapterId, sortOrder });

describe("spanContributors", () => {
  const italy = ch("italy", "2026-07-03", "2026-07-06");
  const alps = ch("alps", "2026-07-20", "2026-07-25");
  const chapters = [italy, alps];

  it("includes a dated stop explicitly linked by chapterId", () => {
    const rome = stop("rome", "2026-07-03", "2026-07-06", "italy");
    expect(spanContributors(italy, [rome], chapters).map((s) => s.id)).toEqual(["rome"]);
  });

  it("includes a directly-dated stop (no chapterId) that falls in the band", () => {
    const verona = stop("verona", "2026-07-04", "2026-07-08", null);
    expect(spanContributors(italy, [verona], chapters).map((s) => s.id)).toEqual(["verona"]);
  });

  it("does not double-count: a chapterId'd stop only contributes to its own chapter", () => {
    // chapterId=alps but date sits inside italy's band → contributes to alps only, never italy.
    const odd = stop("odd", "2026-07-04", "2026-07-05", "alps");
    expect(spanContributors(italy, [odd], chapters)).toEqual([]);
    expect(spanContributors(alps, [odd], chapters).map((s) => s.id)).toEqual(["odd"]);
  });

  it("ignores rough (undated) stops — they don't define a span", () => {
    const rough = stop("x", null, null, "italy");
    expect(spanContributors(italy, [rough], chapters)).toEqual([]);
  });
});

describe("seam day", () => {
  const lapland: ChapterLike = { id: "lapland", name: "Lapland", colour: "sky", startDate: "2026-12-07", endDate: "2026-12-11" };
  const bavaria: ChapterLike = { id: "bavaria", name: "Bavaria", colour: "amber", startDate: "2026-12-11", endDate: "2026-12-15" };
  const seamStop = (id: string, arriveDate: string, departDate: string): StopLike => ({ id, arriveDate, departDate, country: null, sortOrder: 0 });

  it("resolves the seam day to the Chapter that starts later, in either input order", () => {
    expect(chapterForDate("2026-12-11", [lapland, bavaria])?.id).toBe("bavaria");
    expect(chapterForDate("2026-12-11", [bavaria, lapland])?.id).toBe("bavaria");
    expect(chapterForDate("2026-12-10", [lapland, bavaria])?.id).toBe("lapland");
  });
  it("places a Stop arriving on the seam day in the later Chapter", () => {
    expect(chapterForStop(seamStop("x", "2026-12-11", "2026-12-13"), [lapland, bavaria])?.id).toBe("bavaria");
  });
  it("groups Stops across the seam", () => {
    const groups = groupStopsByChapter(
      [seamStop("a", "2026-12-07", "2026-12-09"), seamStop("b", "2026-12-09", "2026-12-11"), seamStop("c", "2026-12-11", "2026-12-13")],
      [lapland, bavaria],
    );
    expect(groups.map((g) => [g.chapter?.id, g.stops.length])).toEqual([["lapland", 2], ["bavaria", 1]]);
  });
  it("does not count touching Chapters as overlapping, but any other intersection is", () => {
    expect(chaptersOverlap(lapland, bavaria)).toBe(false);
    expect(chaptersOverlap(bavaria, lapland)).toBe(false);
    expect(chaptersOverlap(lapland, { startDate: "2026-12-10", endDate: "2026-12-15" })).toBe(true);
    expect(chaptersOverlap({ startDate: "2026-12-11", endDate: "2026-12-11" }, bavaria)).toBe(true);
    expect(chaptersOverlap(lapland, { startDate: null, endDate: null })).toBe(false);
  });
  it("breaks ties by latest start, then latest end, then greatest id, whatever the input order", () => {
    const oneDay: ChapterLike = { id: "bavaria", name: "Bavaria", colour: "amber", startDate: "2026-12-11", endDate: "2026-12-11" };
    const tyrol: ChapterLike = { id: "tyrol", name: "Tyrol", colour: "rose", startDate: "2026-12-11", endDate: "2026-12-15" };
    const all = [lapland, oneDay, tyrol];
    const orders = [all, [...all].reverse(), [tyrol, lapland, oneDay], [oneDay, tyrol, lapland]];
    for (const order of orders) expect(chapterForDate("2026-12-11", order)?.id).toBe("tyrol");
    const twin: ChapterLike = { ...tyrol, id: "umbria" };
    expect(chapterForDate("2026-12-11", [tyrol, twin])?.id).toBe("umbria");
    expect(chapterForDate("2026-12-11", [twin, tyrol])?.id).toBe("umbria");
  });
});

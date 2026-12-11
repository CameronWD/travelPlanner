import { describe, expect, it } from "vitest";
import { compare, summarise } from "./report";

const sizes: Record<string, number> = { a: 100, b: 200, c: 300, d: 400 };
const chunkBytes = (p: string) => sizes[p];

const stats = [
  { route: "/trips/[tripId]", firstLoadUncompressedJsBytes: 600, firstLoadChunkPaths: ["a", "b", "c"] },
  { route: "/trips/[tripId]/day", firstLoadUncompressedJsBytes: 700, firstLoadChunkPaths: ["a", "b", "d"] },
  { route: "/share/[token]", firstLoadUncompressedJsBytes: 300, firstLoadChunkPaths: ["a", "c"] },
  { route: "/other", firstLoadUncompressedJsBytes: 1, firstLoadChunkPaths: [] },
];

describe("summarise", () => {
  it("reports bytes and chunk count per route, and the chunks shared by the signed-in routes", () => {
    const result = summarise(stats, ["/trips/[tripId]", "/trips/[tripId]/day", "/share/[token]"], chunkBytes);
    expect(result.routes).toEqual([
      { route: "/trips/[tripId]", bytes: 600, chunks: 3 },
      { route: "/trips/[tripId]/day", bytes: 700, chunks: 3 },
      { route: "/share/[token]", bytes: 300, chunks: 2 },
    ]);
    expect(result.shellBytes).toBe(300);
  });

  it("names a route that is missing", () => {
    expect(() => summarise(stats, ["/trips/[tripId]", "/trips/[tripId]/plan"], chunkBytes)).toThrow("/trips/[tripId]/plan");
  });

  it("throws on an unexpected shape", () => {
    expect(() => summarise({ routes: [] }, ["/trips"], chunkBytes)).toThrow();
    expect(() => summarise([{ route: "/trips" }], ["/trips"], chunkBytes)).toThrow("/trips");
  });
});

describe("compare", () => {
  it("flags growth over 1% only", () => {
    const before = [
      { route: "/a", bytes: 1000 },
      { route: "/b", bytes: 1000 },
      { route: "/c", bytes: 1000 },
      { route: "/d", bytes: 1000 },
    ];
    const after = [
      { route: "/a", bytes: 1010 },
      { route: "/b", bytes: 1011 },
      { route: "/c", bytes: 900 },
      { route: "/d", bytes: 1000 },
    ];
    expect(compare(before, after).map((r) => [r.route, r.grew])).toEqual([
      ["/a", false],
      ["/b", true],
      ["/c", false],
      ["/d", false],
    ]);
  });

  it("keeps a route that is not in the baseline, with no before", () => {
    expect(compare([{ route: "/a", bytes: 1000 }], [{ route: "/a", bytes: 1000 }, { route: "/new", bytes: 500 }])).toEqual([
      { route: "/a", before: 1000, after: 1000, grew: false },
      { route: "/new", before: null, after: 500, grew: false },
    ]);
  });
});

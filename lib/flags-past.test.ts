import { describe, expect, it } from "vitest";
import { dropWhollyPast } from "./flags-past";
import type { Flag, FlagStop, FlagTransport } from "./flags";

const TODAY = "2026-12-16";

const stop = (id: string, arriveDate: string, departDate: string): FlagStop => ({
  id, name: id, arriveDate, departDate, timezone: "UTC", sortOrder: 0,
});
const leg = (id: string, depAt: string | null, arrAt: string | null): FlagTransport => ({
  id, mode: "FLIGHT", depAt, arrAt,
});
const flag = (id: string, f: Partial<Flag>): Flag => ({ id, severity: "info", message: id, targetType: "DAY", ...f });

const ctx = (over: Partial<Parameters<typeof dropWhollyPast>[1]> = {}) => ({
  today: TODAY, tripEnd: "2026-12-31", stops: [] as FlagStop[], transports: [] as FlagTransport[], ...over,
});
const kept = (flags: Flag[], over = {}) => dropWhollyPast(flags, ctx(over)).map((f) => f.id);

describe("dropWhollyPast", () => {
  it("returns every Flag when no today is supplied", () => {
    const flags = [flag("empty-day-2026-01-01", { date: "2026-01-01" }), flag("rough-stops", { targetType: "TRIP" })];
    expect(dropWhollyPast(flags, ctx({ today: null }))).toEqual(flags);
    expect(dropWhollyPast(flags, ctx({ today: undefined }))).toEqual(flags);
  });

  it("returns nothing for a Past Trip, whole-Trip Flags included", () => {
    const flags = [
      flag("rough-stops", { targetType: "TRIP" }),
      flag("missing-home-return", { targetType: "TRANSPORT", connection: { from: "a", to: "home" } }),
      flag("empty-day-2026-12-16", { date: TODAY }),
    ];
    expect(kept(flags, { tripEnd: "2026-12-15" })).toEqual([]);
  });

  it("drops a DAY Flag before today and keeps today's", () => {
    expect(kept([flag("empty-day-a", { date: "2026-12-15" }), flag("empty-day-b", { date: TODAY })])).toEqual(["empty-day-b"]);
  });

  it("drops an ITEM Flag by its day, and a dateless late-slot Flag by its Stop's depart date", () => {
    const stops = [stop("old", "2026-12-10", "2026-12-15"), stop("now", "2026-12-10", TODAY)];
    const flags = [
      flag("item-closed-a", { targetType: "ITEM", targetId: "a", date: "2026-12-15" }),
      flag("item-closed-b", { targetType: "ITEM", targetId: "b", date: TODAY }),
      flag("item-late-slot-c", { targetType: "ITEM", targetId: "c", stopId: "old" }),
      flag("item-late-slot-d", { targetType: "ITEM", targetId: "d", stopId: "now" }),
    ];
    expect(kept(flags, { stops })).toEqual(["item-closed-b", "item-late-slot-d"]);
  });

  it("judges stay Flags by the Stop's depart date", () => {
    const stops = [stop("a", "2026-12-14", "2026-12-15"), stop("b", "2026-12-14", TODAY)];
    const flags = [
      flag("short-stay-a", { targetType: "STOP", targetId: "a" }),
      flag("short-stay-b", { targetType: "STOP", targetId: "b" }),
      flag("backtrack-a", { targetType: "STOP", targetId: "a" }),
      flag("backtrack-b", { targetType: "STOP", targetId: "b" }),
    ];
    expect(kept(flags, { stops })).toEqual(["short-stay-b", "backtrack-b"]);
  });

  it("judges night Flags by whether a night is left", () => {
    const stops = [stop("a", "2026-12-14", TODAY), stop("b", "2026-12-14", "2026-12-17")];
    const flags = [
      flag("stop-no-accom-a", { targetType: "STOP", targetId: "a" }),
      flag("stop-no-accom-b", { targetType: "STOP", targetId: "b" }),
      flag("accom-gap-a", { targetType: "STOP", targetId: "a" }),
      flag("accom-gap-b", { targetType: "STOP", targetId: "b" }),
    ];
    expect(kept(flags, { stops })).toEqual(["stop-no-accom-b", "accom-gap-b"]);
  });

  it("judges leg Flags by the arrival day, falling back to the departure day", () => {
    const transports = [
      leg("past", "2026-12-14T10:00:00Z", "2026-12-15T10:00:00Z"),
      leg("overnight", "2026-12-15T22:00:00Z", "2026-12-16T06:00:00Z"),
      leg("noArr", "2026-12-15T10:00:00Z", null),
    ];
    const flags = [
      flag("transport-arr-mismatch-past", { targetType: "TRANSPORT", targetId: "past" }),
      flag("transport-arr-mismatch-overnight", { targetType: "TRANSPORT", targetId: "overnight" }),
      flag("book-by-soon-past", { targetType: "TRANSPORT", targetId: "past" }),
      flag("book-by-soon-overnight", { targetType: "TRANSPORT", targetId: "overnight" }),
      flag("still-to-book-noArr", { targetType: "TRANSPORT", targetId: "noArr" }),
    ];
    expect(kept(flags, { transports })).toEqual(["transport-arr-mismatch-overnight", "book-by-soon-overnight"]);
  });

  it("reads the arrival day in the arrival zone", () => {
    const stops = [{ ...stop("a", "2026-12-10", "2026-12-20"), timezone: "Pacific/Auckland" }];
    const transports = [{ ...leg("t", "2026-12-15T10:00:00Z", "2026-12-15T12:00:00Z"), toStopId: "a" }];
    expect(kept([flag("transport-arr-mismatch-t", { targetType: "TRANSPORT", targetId: "t" })], { stops, transports })).toEqual([
      "transport-arr-mismatch-t",
    ]);
  });

  it("judges a drive that does not fit by its arrival day, not its departure date", () => {
    const transports = [
      leg("overnight", "2026-12-15T22:00:00Z", "2026-12-16T02:00:00Z"),
      leg("past", "2026-12-15T08:00:00Z", "2026-12-15T12:00:00Z"),
    ];
    const flags = [
      flag("drive-short-overnight", { date: "2026-12-15", rearrive: { transportId: "overnight", arrAt: "", label: "" } }),
      flag("drive-short-past", { date: "2026-12-15", rearrive: { transportId: "past", arrAt: "", label: "" } }),
    ];
    expect(kept(flags, { transports })).toEqual(["drive-short-overnight"]);
  });

  it("judges missing connections by when the Stop they lead to was arrived at", () => {
    const stops = [stop("a", "2026-12-10", "2026-12-12"), stop("b", "2026-12-12", "2026-12-14"), stop("c", TODAY, "2026-12-20")];
    const flags = [
      flag("missing-connection-a-b", { targetType: "TRANSPORT", connection: { from: "a", to: "b" } }),
      flag("missing-connection-b-c", { targetType: "TRANSPORT", connection: { from: "b", to: "c" } }),
      flag("missing-home-outbound", { targetType: "TRANSPORT", connection: { from: "home", to: "a" } }),
    ];
    expect(kept(flags, { stops })).toEqual(["missing-connection-b-c"]);
  });

  it("keeps the leg home and the whole-Trip Flags while the Trip is not Past", () => {
    const stops = [stop("last", "2026-12-10", "2026-12-20")];
    const flags = [
      flag("missing-home-return", { targetType: "TRANSPORT", connection: { from: "last", to: "home" } }),
      flag("rough-stops", { targetType: "TRIP" }),
      flag("hard-end-over", { targetType: "TRIP" }),
      flag("return-after-hard-end", { targetType: "TRANSPORT", targetId: "x" }),
    ];
    expect(kept(flags, { stops })).toEqual(["missing-home-return", "rough-stops", "hard-end-over", "return-after-hard-end"]);
  });

  it("keeps a Flag whose Stop or leg cannot be found", () => {
    const flags = [
      flag("short-stay-x", { targetType: "STOP", targetId: "x" }),
      flag("transport-arr-mismatch-y", { targetType: "TRANSPORT", targetId: "y" }),
      flag("missing-connection-p-q", { targetType: "TRANSPORT", connection: { from: "p", to: "q" } }),
    ];
    expect(kept(flags)).toEqual(flags.map((f) => f.id));
  });
});

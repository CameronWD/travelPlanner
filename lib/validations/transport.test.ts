import { describe, expect, it } from "vitest";
import { layoverSchema, transportSchema } from "./transport";

const VALID_BASE = {
  mode: "FLIGHT" as const,
};

describe("transportSchema", () => {
  it("trims a Travel detail and refuses one over 60 characters", () => {
    const ok = transportSchema.safeParse({ ...VALID_BASE, seat: " 42A " });
    expect(ok.success && ok.data.seat).toBe("42A");
    expect(transportSchema.safeParse({ ...VALID_BASE, gate: "x".repeat(61) }).success).toBe(false);
  });

  it("accepts a minimal valid input with just mode", () => {
    const result = transportSchema.safeParse(VALID_BASE);
    expect(result.success).toBe(true);
  });

  it("accepts all optional fields filled", () => {
    const result = transportSchema.safeParse({
      mode: "TRAIN",
      fromStopId: "stop-1",
      toStopId: "stop-2",
      depPlace: "London Euston",
      arrPlace: "Manchester Piccadilly",
      depAt: "2026-07-01T08:00",
      arrAt: "2026-07-01T10:30",
      reference: "LNER123",
      notes: "Book seat online",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      // Offset-less wall-time strings are kept AS STRINGS — tz interpretation
      // happens in the server action via the endpoint Stop's timezone (P0-1).
      expect(result.data.depAt).toBe("2026-07-01T08:00");
      expect(result.data.arrAt).toBe("2026-07-01T10:30");
    }
  });

  it("keeps an offset-less datetime-local string as a string for later tz interpretation (P0-1)", () => {
    const result = transportSchema.safeParse({
      mode: "BUS",
      depAt: "2026-07-01T14:00",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.depAt).toBe("2026-07-01T14:00");
    }
  });

  it("coerces full ISO string to Date", () => {
    const result = transportSchema.safeParse({
      mode: "CAR",
      arrAt: "2026-07-01T18:30:00.000Z",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.arrAt).toBeInstanceOf(Date);
    }
  });

  it("leaves depAt undefined when not provided", () => {
    const result = transportSchema.safeParse({ mode: "FERRY" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.depAt).toBeUndefined();
    }
  });

  it("rejects an invalid mode", () => {
    const result = transportSchema.safeParse({ mode: "ROCKET" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.mode).toBeDefined();
    }
  });

  it("rejects missing mode", () => {
    const result = transportSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.mode).toBeDefined();
    }
  });

  it("accepts all TRANSPORT_MODES values", () => {
    for (const mode of ["FLIGHT", "TRAIN", "BUS", "CAR", "FERRY", "WALK", "OTHER"] as const) {
      const result = transportSchema.safeParse({ mode });
      expect(result.success).toBe(true);
    }
  });

  it("treats empty string fromStopId as absent", () => {
    const result = transportSchema.safeParse({ mode: "FLIGHT", fromStopId: "" });
    // Empty string passes (lenient — server will normalise)
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// transportSchema — paid invariant (ADR 0037)
// ---------------------------------------------------------------------------

describe("transportSchema paid invariant", () => {
  it("rejects a paid date with no paid amount", () => {
    const result = transportSchema.safeParse({ ...VALID_BASE, paidAt: "2026-07-02" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes("paidMinor"));
      expect(issue?.message).toBe("Enter what you paid");
    }
  });

  it("accepts a paid date with a paid amount", () => {
    const result = transportSchema.safeParse({
      ...VALID_BASE,
      paidAt: "2026-07-02",
      paidMinor: 5000,
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// transportSchema — paidAt calendar validity and amount cap (AB-04)
// ---------------------------------------------------------------------------

describe("transportSchema paidAt calendar validity and amount cap", () => {
  // paidMinor is included throughout so the ADR-0037 "paidAt needs a paid
  // amount" refinement can't mask whether the calendar refinement itself is
  // doing anything — without it every paidAt-only payload fails regardless.
  it("rejects a paidAt that is not a real calendar date", () => {
    // AB-04: the shape check alone lets 2026-02-30 through, and `new Date`
    // then silently rolls it forward into March.
    const result = transportSchema.safeParse({
      ...VALID_BASE,
      paidAt: "2026-02-30",
      paidMinor: 5000,
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-leap-year February 29", () => {
    const result = transportSchema.safeParse({
      ...VALID_BASE,
      paidAt: "2027-02-29",
      paidMinor: 5000,
    });
    expect(result.success).toBe(false);
  });

  it("accepts a real calendar date for paidAt", () => {
    const result = transportSchema.safeParse({
      ...VALID_BASE,
      paidAt: "2026-02-28",
      paidMinor: 5000,
    });
    expect(result.success).toBe(true);
  });

  it("rejects an amount above the shared minor-unit cap", () => {
    const result = transportSchema.safeParse({ ...VALID_BASE, costMinor: 2_147_483_648 });
    expect(result.success).toBe(false);
  });

  it("accepts an amount at the shared minor-unit cap", () => {
    const result = transportSchema.safeParse({ ...VALID_BASE, costMinor: 2_147_483_647 });
    expect(result.success).toBe(true);
  });
});

describe("transportSchema — Google place", () => {
  it("accepts depPlaceId/arrPlaceId", () => {
    const r = transportSchema.safeParse({ ...VALID_BASE, depPlaceId: "abc", arrPlaceId: "def" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ depPlaceId: "abc", arrPlaceId: "def" });
  });
  it("rejects an overlong place ID", () => {
    expect(transportSchema.safeParse({ ...VALID_BASE, depPlaceId: "x".repeat(301) }).success).toBe(false);
  });
  it("accepts a picked end (place ID + coordinates)", () => {
    const r = transportSchema.safeParse({ ...VALID_BASE, depPlaceId: "a", depLat: 51.5, depLng: -0.1, arrPlaceId: "b", arrLat: 48.8, arrLng: 2.3 });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ depLat: 51.5, depLng: -0.1, arrLat: 48.8, arrLng: 2.3 });
  });
  it("rejects an end's coordinates without its place ID", () => {
    expect(transportSchema.safeParse({ ...VALID_BASE, depLat: 51.5, depLng: -0.1 }).success).toBe(false);
    expect(transportSchema.safeParse({ ...VALID_BASE, depPlaceId: "a", arrLat: 48.8, arrLng: 2.3 }).success).toBe(false);
  });
  it("rejects out-of-range end coordinates", () => {
    expect(transportSchema.safeParse({ ...VALID_BASE, depPlaceId: "a", depLat: 91, depLng: 0 }).success).toBe(false);
  });
});

describe("layoverSchema", () => {
  const LAYOVER = { place: "Bangkok (BKK)", placeId: "bkk", lat: 13.69, lng: 100.75, landAt: "2026-12-05T22:15", leaveAt: "2026-12-06T00:50" };

  it("trims the second flight's number and seat before their length check", () => {
    const r = layoverSchema.safeParse({ ...LAYOVER, serviceNumber: ` ${"x".repeat(60)} `, seat: " 44J " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ serviceNumber: "x".repeat(60), seat: "44J" });
  });

  it("refuses out-of-range coordinates and an overlong place ID", () => {
    expect(layoverSchema.safeParse({ ...LAYOVER, lat: 91 }).success).toBe(false);
    expect(layoverSchema.safeParse({ ...LAYOVER, lng: -181 }).success).toBe(false);
    expect(layoverSchema.safeParse({ ...LAYOVER, placeId: "x".repeat(301) }).success).toBe(false);
  });
});

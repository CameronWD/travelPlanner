/**
 * Comprehensive tests for lib/money/budget.ts — pure budget roll-up logic.
 */

import { describe, it, expect } from "vitest";
import {
  convertCostToHome,
  effectiveCategory,
  stopIdForCost,
  buildBudget,
  applyFxRatesToCosts,
  missingRateCurrency,
  withPaidRates,
  type BudgetCost,
  type BudgetStop,
  type BudgetStopWithDates,
  type BudgetItem,
  type BudgetAccommodation,
  type BudgetTransport,
  type BuildBudgetInput,
} from "./budget";
import { buildSpendSoFar } from "./spend-so-far";
import { convertMinor } from "./money";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeCost(overrides: Partial<BudgetCost> = {}): BudgetCost {
  return {
    id: "cost-1",
    costMinor: 5000,
    paidMinor: null,
    paidAt: null,
    currency: "AUD",
    rateToHome: null,
    ownerType: "OTHER",
    ownerId: null,
    label: "Test cost",
    category: null,
    refundMinor: null,
    refundedAt: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// convertCostToHome
// ---------------------------------------------------------------------------

describe("convertCostToHome", () => {
  const RECEIVED = new Date("2026-06-20");

  it("a received Refund comes off both the cost and the paid amount", () => {
    const cost = makeCost({ costMinor: 20000, paidMinor: 20000, paidAt: "2026-06-04", refundMinor: 5000, refundedAt: RECEIVED });
    expect(convertCostToHome(cost, "AUD")).toEqual({ costHome: 15000, paidHome: 15000 });
  });

  it("an expected Refund changes nothing", () => {
    const cost = makeCost({ costMinor: 20000, paidMinor: 20000, paidAt: "2026-06-04", refundMinor: 5000, refundedAt: null });
    expect(convertCostToHome(cost, "AUD")).toEqual({ costHome: 20000, paidHome: 20000 });
  });

  it("a full Refund nets the Cost to zero", () => {
    const cost = makeCost({ costMinor: 20000, paidMinor: 20000, paidAt: "2026-06-04", refundMinor: 20000, refundedAt: RECEIVED });
    expect(convertCostToHome(cost, "AUD")).toEqual({ costHome: 0, paidHome: 0 });
  });

  it("a foreign Cost converts the net at the Cost's own rate", () => {
    const cost = makeCost({ costMinor: 10000, paidMinor: 10000, paidAt: "2026-06-04", currency: "EUR", rateToHome: 1.5, refundMinor: 4000, refundedAt: RECEIVED });
    expect(convertCostToHome(cost, "AUD")).toEqual({ costHome: 9000, paidHome: 9000 });
  });

  it("a Refund on an unpaid Cost is ignored", () => {
    const cost = makeCost({ costMinor: 20000, paidMinor: null, paidAt: null, refundMinor: 5000, refundedAt: RECEIVED });
    expect(convertCostToHome(cost, "AUD")).toEqual({ costHome: 20000, paidHome: null });
  });

  it("same currency, paid → passthrough (no conversion needed)", () => {
    const cost = makeCost({ costMinor: 10000, paidMinor: 8000, paidAt: "2026-06-04", currency: "AUD", rateToHome: null });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(10000);
    expect(result.paidHome).toBe(8000);
  });

  it("same currency, never marked paid (paidAt null) → paidHome is null, not 0", () => {
    const cost = makeCost({ costMinor: 5000, paidMinor: null, paidAt: null, currency: "AUD", rateToHome: null });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(5000);
    expect(result.paidHome).toBeNull();
  });

  // ADR 0037 / CONTEXT.md "Paid": paidAt is the SOLE signal for "is this
  // paid". A paidMinor with no paidAt (a legacy row the backfill missed, or a
  // Cost created directly with an amount but never ticked Paid) must read as
  // unpaid — genuinely excluded, never a fabricated zero.
  it("same currency, paidMinor set but paidAt null → paidHome is null (amount alone does not mean paid)", () => {
    const cost = makeCost({ costMinor: 34000, paidMinor: 34000, paidAt: null, currency: "AUD", rateToHome: null });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(34000);
    expect(result.paidHome).toBeNull();
  });

  it("same currency, paidAt set but paidMinor null (legacy row the backfill missed) → paidHome is null", () => {
    const cost = makeCost({ costMinor: 34000, paidMinor: null, paidAt: "2026-06-04", currency: "AUD", rateToHome: null });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(34000);
    expect(result.paidHome).toBeNull();
  });

  it("foreign currency with rate, paid → converts both amounts", () => {
    // EUR → AUD at rate 1.65: €12.50 = 1250 minor EUR → A$20.625 → 2063 minor AUD
    const cost = makeCost({ costMinor: 1250, paidMinor: 800, paidAt: "2026-06-04", currency: "EUR", rateToHome: 1.65 });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(2063); // round-half-up
    expect(result.paidHome).toBe(1320);   // 800 * 1.65 = 1320
  });

  it("foreign currency with rate, not paid → paidHome is null, not 0", () => {
    const cost = makeCost({ costMinor: 1000, paidMinor: null, paidAt: null, currency: "USD", rateToHome: 1.5 });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(1500);
    expect(result.paidHome).toBeNull();
  });

  it("foreign currency with rate, paidMinor set but paidAt null → paidHome is null", () => {
    const cost = makeCost({ costMinor: 1000, paidMinor: 1000, paidAt: null, currency: "USD", rateToHome: 1.5 });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(1500);
    expect(result.paidHome).toBeNull();
  });

  it("foreign currency with null rate → both null", () => {
    const cost = makeCost({ costMinor: 5000, paidMinor: 3000, paidAt: "2026-06-04", currency: "JPY", rateToHome: null });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBeNull();
    expect(result.paidHome).toBeNull();
  });

  it("case-insensitive currency comparison", () => {
    const cost = makeCost({ costMinor: 2000, paidMinor: null, currency: "aud", rateToHome: null });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(2000);
  });

  it("JPY (zero-decimal) conversion", () => {
    // ¥1000 * 0.011 AUD/JPY = A$11 = 1100 AUD minor
    const cost = makeCost({ costMinor: 1000, paidMinor: null, currency: "JPY", rateToHome: 0.011 });
    const result = convertCostToHome(cost, "AUD");
    expect(result.costHome).toBe(1100);
  });
});

// ---------------------------------------------------------------------------
// effectiveCategory
// ---------------------------------------------------------------------------

describe("effectiveCategory", () => {
  const itemCategoryById: Record<string, string> = {
    "item-1": "FOOD",
    "item-2": "SIGHTSEEING",
    "item-3": "ACTIVITY",
  };

  it("TRANSPORT → 'Transport'", () => {
    const cost = makeCost({ ownerType: "TRANSPORT", ownerId: "t-1" });
    expect(effectiveCategory(cost, {})).toBe("Transport");
  });

  it("ACCOMMODATION → 'Accommodation'", () => {
    const cost = makeCost({ ownerType: "ACCOMMODATION", ownerId: "a-1" });
    expect(effectiveCategory(cost, {})).toBe("Accommodation");
  });

  it("ITEM with known category → correct label", () => {
    const cost = makeCost({ ownerType: "ITEM", ownerId: "item-1" });
    expect(effectiveCategory(cost, itemCategoryById)).toBe("Food & Drink");
  });

  it("ITEM with SIGHTSEEING category → correct label", () => {
    const cost = makeCost({ ownerType: "ITEM", ownerId: "item-2" });
    expect(effectiveCategory(cost, itemCategoryById)).toBe("Sightseeing");
  });

  it("ITEM with no ownerId → fallback 'Activity'", () => {
    const cost = makeCost({ ownerType: "ITEM", ownerId: null });
    expect(effectiveCategory(cost, itemCategoryById)).toBe("Activity");
  });

  it("ITEM with unknown ownerId → fallback 'Activity'", () => {
    const cost = makeCost({ ownerType: "ITEM", ownerId: "unknown" });
    expect(effectiveCategory(cost, itemCategoryById)).toBe("Activity");
  });

  it("OTHER with category set → uses cost.category", () => {
    const cost = makeCost({ ownerType: "OTHER", ownerId: null, category: "Travel Insurance" });
    expect(effectiveCategory(cost, {})).toBe("Travel Insurance");
  });

  it("OTHER with null category → fallback 'Other'", () => {
    const cost = makeCost({ ownerType: "OTHER", ownerId: null, category: null });
    expect(effectiveCategory(cost, {})).toBe("Other");
  });
});

// ---------------------------------------------------------------------------
// stopIdForCost
// ---------------------------------------------------------------------------

describe("stopIdForCost", () => {
  const accommodations: BudgetAccommodation[] = [
    { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-01", checkOut: "2026-07-04" },
  ];
  const items: BudgetItem[] = [
    { id: "item-1", stopId: "stop-paris", category: "SIGHTSEEING", date: "2026-07-05" },
    { id: "item-2", stopId: null, category: "ACTIVITY", date: null },
  ];
  const transports: BudgetTransport[] = [
    { id: "t-1", fromStopId: "stop-london", toStopId: "stop-paris", depAt: new Date("2026-07-04T08:00:00Z") },
    { id: "t-2", fromStopId: null, toStopId: "stop-paris", depAt: null },
  ];

  const lookups = {
    accommodationById: Object.fromEntries(accommodations.map((a) => [a.id, a])),
    itemById: Object.fromEntries(items.map((i) => [i.id, i])),
    transportById: Object.fromEntries(transports.map((t) => [t.id, t])),
  };

  it("ACCOMMODATION → returns accommodation's stopId", () => {
    const cost = makeCost({ ownerType: "ACCOMMODATION", ownerId: "acc-1" });
    expect(stopIdForCost(cost, lookups)).toBe("stop-london");
  });

  it("ITEM with stopId → returns item's stopId", () => {
    const cost = makeCost({ ownerType: "ITEM", ownerId: "item-1" });
    expect(stopIdForCost(cost, lookups)).toBe("stop-paris");
  });

  it("ITEM with null stopId → returns null", () => {
    const cost = makeCost({ ownerType: "ITEM", ownerId: "item-2" });
    expect(stopIdForCost(cost, lookups)).toBeNull();
  });

  it("TRANSPORT with fromStopId → returns fromStopId", () => {
    const cost = makeCost({ ownerType: "TRANSPORT", ownerId: "t-1" });
    expect(stopIdForCost(cost, lookups)).toBe("stop-london");
  });

  it("TRANSPORT with no fromStopId → fallback toStopId", () => {
    const cost = makeCost({ ownerType: "TRANSPORT", ownerId: "t-2" });
    expect(stopIdForCost(cost, lookups)).toBe("stop-paris");
  });

  it("OTHER → always null (trip-wide)", () => {
    const cost = makeCost({ ownerType: "OTHER", ownerId: null });
    expect(stopIdForCost(cost, lookups)).toBeNull();
  });

  it("ACCOMMODATION with unknown ownerId → null", () => {
    const cost = makeCost({ ownerType: "ACCOMMODATION", ownerId: "no-such-acc" });
    expect(stopIdForCost(cost, lookups)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// buildBudget — comprehensive integration tests
// ---------------------------------------------------------------------------

describe("buildBudget", () => {
  const baseStops: BudgetStop[] = [
    { id: "stop-london", name: "London", timezone: "Europe/London" },
    { id: "stop-paris", name: "Paris", timezone: "Europe/Paris" },
  ];

  const baseInput: BuildBudgetInput = {
    homeCurrency: "AUD",
    costs: [],
    stops: baseStops,
    items: [],
    accommodations: [],
    transports: [],
    tripStart: "2026-07-01",
    tripEnd: "2026-07-10",
  };

  it("empty costs → all zeros, no missing rates", () => {
    const result = buildBudget(baseInput);
    expect(result.grandTotal.costTotalMinor).toBe(0);
    expect(result.grandTotal.paidTotalMinor).toBe(0);
    expect(result.missingRates).toEqual([]);
    expect(result.hasMissingRates).toBe(false);
    expect(result.byCategory).toEqual([]);
    expect(result.byStop).toEqual([]);
    // byDay has one entry per trip day (10 days: Jul 1–10 inclusive)
    expect(result.byDay).toHaveLength(10);
    expect(result.byDay[0].dateISO).toBe("2026-07-01");
    expect(result.byDay[9].dateISO).toBe("2026-07-10");
  });

  it("same-currency costs → correct grandTotal", () => {
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 10000, paidMinor: 8000, paidAt: "2026-07-02", currency: "AUD", ownerType: "OTHER", label: "Insurance" }),
      makeCost({ id: "c2", costMinor: 5000, paidMinor: null, currency: "AUD", ownerType: "OTHER", label: "Visa" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    expect(result.grandTotal.costTotalMinor).toBe(15000);
    expect(result.grandTotal.paidTotalMinor).toBe(8000);
  });

  it("a cost with a paidMinor but no paidAt contributes nothing to paidTotalMinor (its cost still counts)", () => {
    const costs: BudgetCost[] = [
      // Not paid — despite carrying an amount, e.g. a Cost created directly
      // with a paid amount but never ticked Paid, or a legacy row.
      makeCost({ id: "c1", costMinor: 10000, paidMinor: 8000, paidAt: null, currency: "AUD", ownerType: "OTHER", label: "Insurance" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    expect(result.grandTotal.costTotalMinor).toBe(10000);
    expect(result.grandTotal.paidTotalMinor).toBe(0);
    expect(result.byCategory[0].paidTotalMinor).toBe(0);
    const tripWide = result.byStop.find((s) => s.stopId === null);
    expect(tripWide?.paidTotalMinor).toBe(0);
  });

  it("foreign-currency cost with rate → converts correctly", () => {
    const costs: BudgetCost[] = [
      // €100 = 10000 minor EUR at rate 1.65 = AUD 16500 minor
      makeCost({ id: "c1", costMinor: 10000, paidMinor: null, currency: "EUR", rateToHome: 1.65, ownerType: "OTHER", label: "Hotel" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    expect(result.grandTotal.costTotalMinor).toBe(16500);
    expect(result.hasMissingRates).toBe(false);
  });

  it("missing-rate cost excluded from totals and reported in missingRates", () => {
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 5000, paidMinor: null, currency: "AUD", rateToHome: null, ownerType: "OTHER", label: "AUD cost" }),
      makeCost({ id: "c2", costMinor: 3000, paidMinor: null, currency: "JPY", rateToHome: null, ownerType: "OTHER", label: "JPY cost (no rate)" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    // Only the AUD cost is included
    expect(result.grandTotal.costTotalMinor).toBe(5000);
    expect(result.missingRates).toEqual(["JPY"]);
    expect(result.hasMissingRates).toBe(true);
  });

  it("multiple missing-rate currencies are deduplicated and sorted", () => {
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 100, paidMinor: null, currency: "JPY", rateToHome: null, ownerType: "OTHER", label: "JPY 1" }),
      makeCost({ id: "c2", costMinor: 200, paidMinor: null, currency: "JPY", rateToHome: null, ownerType: "OTHER", label: "JPY 2" }),
      makeCost({ id: "c3", costMinor: 300, paidMinor: null, currency: "EUR", rateToHome: null, ownerType: "OTHER", label: "EUR" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    expect(result.missingRates).toEqual(["EUR", "JPY"]);
    expect(result.grandTotal.costTotalMinor).toBe(0);
  });

  it("byCategory grouping by ownerType", () => {
    const items: BudgetItem[] = [
      { id: "item-1", stopId: null, category: "FOOD", date: "2026-07-03" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 20000, paidMinor: null, currency: "AUD", ownerType: "TRANSPORT", ownerId: null, label: null }),
      makeCost({ id: "c2", costMinor: 15000, paidMinor: null, currency: "AUD", ownerType: "ITEM", ownerId: "item-1", label: null }),
      makeCost({ id: "c3", costMinor: 5000, paidMinor: null, currency: "AUD", ownerType: "OTHER", ownerId: null, label: "Visa", category: "Insurance" }),
    ];
    const result = buildBudget({ ...baseInput, costs, items });
    const catMap = Object.fromEntries(result.byCategory.map((c) => [c.category, c.costTotalMinor]));
    expect(catMap["Transport"]).toBe(20000);
    expect(catMap["Food & Drink"]).toBe(15000);
    expect(catMap["Insurance"]).toBe(5000);
  });

  it("byCategory sorted descending by estimated", () => {
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 5000, currency: "AUD", ownerType: "OTHER", label: "Small", category: "Small" }),
      makeCost({ id: "c2", costMinor: 30000, currency: "AUD", ownerType: "OTHER", label: "Big", category: "Big" }),
      makeCost({ id: "c3", costMinor: 15000, currency: "AUD", ownerType: "OTHER", label: "Medium", category: "Medium" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    expect(result.byCategory[0].costTotalMinor).toBe(30000);
    expect(result.byCategory[1].costTotalMinor).toBe(15000);
    expect(result.byCategory[2].costTotalMinor).toBe(5000);
  });

  it("surpriseOwnerIds folds hidden costs into one Surprise category row but keeps them in totals/byStop/byDay", () => {
    const items: BudgetItem[] = [
      { id: "item-hidden", stopId: null, category: "SIGHTSEEING", date: "2026-07-02" },
      { id: "item-plain", stopId: null, category: "FOOD", date: "2026-07-03" },
    ];
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-hidden", stopId: "stop-london", checkIn: "2026-07-01", checkOut: "2026-07-02" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 400, currency: "AUD", ownerType: "ITEM", ownerId: "item-hidden", label: null }),
      makeCost({ id: "c2", costMinor: 100, currency: "AUD", ownerType: "ITEM", ownerId: "item-plain", label: null }),
      makeCost({ id: "c3", costMinor: 1200, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-hidden", label: null }),
    ];
    const withoutSurprise: BuildBudgetInput = { ...baseInput, costs, items, accommodations };
    const resultWithout = buildBudget(withoutSurprise);
    const result = buildBudget({ ...withoutSurprise, surpriseOwnerIds: ["item-hidden", "acc-hidden"] });

    expect(result.grandTotal.costTotalMinor).toBe(1700);

    const catMap = Object.fromEntries(result.byCategory.map((c) => [c.category, c.costTotalMinor]));
    expect(catMap["Surprise"]).toBe(1600);
    expect(catMap["Food & Drink"]).toBe(100);
    expect(catMap["Sightseeing"]).toBeUndefined();
    expect(catMap["Accommodation"]).toBeUndefined();

    // byStop/byDay carry the hidden money exactly as without surpriseOwnerIds —
    // only byCategory folds it.
    expect(result.byStop).toEqual(resultWithout.byStop);
    expect(result.byDay).toEqual(resultWithout.byDay);

    expect(result.surpriseCostIds.slice().sort()).toEqual(["c1", "c3"]);
  });

  it("a hidden-owner cost with no FX rate still lands in surpriseCostIds (and missingRates) — never leaks its real category to a lines renderer", () => {
    const items: BudgetItem[] = [
      { id: "item-hidden", stopId: null, category: "SIGHTSEEING", date: "2026-07-02" },
    ];
    const costs: BudgetCost[] = [
      // JPY with no rateToHome → excluded from totals, but still a Surprise line.
      makeCost({ id: "c1", costMinor: 50000, currency: "JPY", rateToHome: null, ownerType: "ITEM", ownerId: "item-hidden", label: null }),
      makeCost({ id: "c2", costMinor: 100, currency: "AUD", ownerType: "OTHER", ownerId: null, label: "Visa", category: "Admin" }),
    ];
    const result = buildBudget({ ...baseInput, costs, items, surpriseOwnerIds: ["item-hidden"] });

    // Nothing else changes: the missing-rate cost is still excluded from
    // every total, exactly as it would be without surpriseOwnerIds.
    expect(result.grandTotal.costTotalMinor).toBe(100);
    expect(result.missingRates).toEqual(["JPY"]);
    expect(result.hasMissingRates).toBe(true);
    const catMap = Object.fromEntries(result.byCategory.map((c) => [c.category, c.costTotalMinor]));
    expect(catMap["Surprise"]).toBeUndefined(); // excluded from byCategory too (never counted)
    expect(catMap["Admin"]).toBe(100);

    // ...but the lines renderer still learns to drop it.
    expect(result.surpriseCostIds).toEqual(["c1"]);
  });

  it("byStop: ACCOMMODATION cost assigned to correct stop", () => {
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-01", checkOut: "2026-07-04" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 12000, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const londonEntry = result.byStop.find((s) => s.stopId === "stop-london");
    expect(londonEntry?.costTotalMinor).toBe(12000);
  });

  it("byStop: OTHER cost → trip-wide entry", () => {
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 8000, currency: "AUD", ownerType: "OTHER", label: "Insurance" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    const tripWide = result.byStop.find((s) => s.stopId === null);
    expect(tripWide?.costTotalMinor).toBe(8000);
    expect(tripWide?.stopName).toBe("Trip-wide / Other");
  });

  // ---------------------------------------------------------------------------
  // byDay — accommodation nightly spread
  // ---------------------------------------------------------------------------

  it("accommodation spread: 10000 over 3 nights → 3334 + 3333 + 3333", () => {
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-02", checkOut: "2026-07-05" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 10000, paidMinor: null, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });

    const day2 = result.byDay.find((d) => d.dateISO === "2026-07-02");
    const day3 = result.byDay.find((d) => d.dateISO === "2026-07-03");
    const day4 = result.byDay.find((d) => d.dateISO === "2026-07-04");
    const day5 = result.byDay.find((d) => d.dateISO === "2026-07-05");

    expect(day2?.costTotalMinor).toBe(3334);
    expect(day3?.costTotalMinor).toBe(3333);
    expect(day4?.costTotalMinor).toBe(3333);
    // checkOut day is NOT a night
    expect(day5?.costTotalMinor).toBe(0);

    // Sum exactly equals the total
    const nightTotal = (day2?.costTotalMinor ?? 0) + (day3?.costTotalMinor ?? 0) + (day4?.costTotalMinor ?? 0);
    expect(nightTotal).toBe(10000);
  });

  it("accommodation spread: exact divisor → equal parts", () => {
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-01", checkOut: "2026-07-03" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 6000, paidMinor: null, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const day1 = result.byDay.find((d) => d.dateISO === "2026-07-01");
    const day2 = result.byDay.find((d) => d.dateISO === "2026-07-02");
    expect(day1?.costTotalMinor).toBe(3000);
    expect(day2?.costTotalMinor).toBe(3000);
  });

  it("accommodation spread: actual amounts also spread correctly", () => {
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-02", checkOut: "2026-07-05" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 10000, paidMinor: 9900, paidAt: "2026-07-02", currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const totalActual = result.byDay
      .filter((d) => ["2026-07-02", "2026-07-03", "2026-07-04"].includes(d.dateISO))
      .reduce((sum, d) => sum + d.paidTotalMinor, 0);
    expect(totalActual).toBe(9900);
  });

  it("accommodation spread: large non-divisible amount — all parts sum exactly", () => {
    // 99 cents over 4 nights: 25+25+25+24 = 99 but remainder is on first nights
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-01", checkOut: "2026-07-05" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 99, paidMinor: null, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const nightDays = ["2026-07-01", "2026-07-02", "2026-07-03", "2026-07-04"];
    const totalFromDays = nightDays.reduce((sum, d) => {
      const dayEntry = result.byDay.find((x) => x.dateISO === d);
      return sum + (dayEntry?.costTotalMinor ?? 0);
    }, 0);
    expect(totalFromDays).toBe(99);
  });

  it("accommodation spread: stay running THROUGH trip end keeps the last in-window night", () => {
    // checkIn before trip end, checkOut well after; trip ends 2026-07-10.
    // Nights stayed within the trip: Jul 8, Jul 9, Jul 10. 10000/10 nights = 1000/night.
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-08", checkOut: "2026-07-18" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 10000, paidMinor: null, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const day8 = result.byDay.find((d) => d.dateISO === "2026-07-08");
    const day9 = result.byDay.find((d) => d.dateISO === "2026-07-09");
    const day10 = result.byDay.find((d) => d.dateISO === "2026-07-10");
    expect(day8?.costTotalMinor).toBe(1000);
    expect(day9?.costTotalMinor).toBe(1000);
    // The night of the trip's final day must NOT be dropped.
    expect(day10?.costTotalMinor).toBe(1000);
  });

  it("accommodation spread: single-night stay on the trip's final day still appears in byDay", () => {
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-07-10", checkOut: "2026-07-11" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 5000, paidMinor: null, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const day10 = result.byDay.find((d) => d.dateISO === "2026-07-10");
    expect(day10?.costTotalMinor).toBe(5000);
  });

  it("accommodation spread: stay straddling trip START puts remainder on the true first night, not the first in-window night", () => {
    // 6-night stay (Jun28..Jul3); trip starts Jul 1. 601 over 6 nights = 100 base + 1 remainder.
    // The remainder cent belongs to the true first night (Jun 28, out of window),
    // so the in-window nights (Jul 1,2,3) each get exactly the base 100.
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-london", checkIn: "2026-06-28", checkOut: "2026-07-04" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 601, paidMinor: null, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, accommodations });
    const jul1 = result.byDay.find((d) => d.dateISO === "2026-07-01");
    const jul2 = result.byDay.find((d) => d.dateISO === "2026-07-02");
    const jul3 = result.byDay.find((d) => d.dateISO === "2026-07-03");
    expect(jul1?.costTotalMinor).toBe(100);
    expect(jul2?.costTotalMinor).toBe(100);
    expect(jul3?.costTotalMinor).toBe(100);
  });

  // ---------------------------------------------------------------------------
  // byDay — transport on departure day
  // ---------------------------------------------------------------------------

  it("transport cost placed on departure day", () => {
    const transports: BudgetTransport[] = [
      { id: "t-1", fromStopId: "stop-london", toStopId: "stop-paris", depAt: new Date("2026-07-04T08:00:00Z") },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 25000, paidMinor: null, currency: "AUD", ownerType: "TRANSPORT", ownerId: "t-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, transports });
    const depDay = result.byDay.find((d) => d.dateISO === "2026-07-04");
    expect(depDay?.costTotalMinor).toBe(25000);
  });

  it("a Home departure's cost lands on its homeTimezone calendar date, not the UTC one (spec 2026-10-14)", () => {
    // 2027-01-07T22:30:00Z is 2027-01-07 UTC but 2027-01-08 in Australia/Brisbane.
    const transports: BudgetTransport[] = [
      { id: "t-home", fromStopId: null, toStopId: "stop-paris", depAt: new Date("2027-01-07T22:30:00Z"), depIsHome: true },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 25000, paidMinor: null, currency: "AUD", ownerType: "TRANSPORT", ownerId: "t-home", label: null }),
    ];
    const result = buildBudget({
      ...baseInput,
      costs,
      transports,
      tripStart: "2027-01-07",
      tripEnd: "2027-01-08",
      homeTimezone: "Australia/Brisbane",
    });
    const jan7 = result.byDay.find((d) => d.dateISO === "2027-01-07");
    const jan8 = result.byDay.find((d) => d.dateISO === "2027-01-08");
    expect(jan7?.costTotalMinor).toBe(0);
    expect(jan8?.costTotalMinor).toBe(25000);
  });

  it("a departure from a place with its own zone puts its cost on that zone's calendar date", () => {
    // 2027-01-07T22:30:00Z is 2027-01-07 UTC but 2027-01-08 in Asia/Tokyo.
    const transports: BudgetTransport[] = [
      { id: "t-place", fromStopId: null, toStopId: "stop-paris", depAt: new Date("2027-01-07T22:30:00Z"), depTimezone: "Asia/Tokyo" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 25000, paidMinor: null, currency: "AUD", ownerType: "TRANSPORT", ownerId: "t-place", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, transports, tripStart: "2027-01-07", tripEnd: "2027-01-08" });
    expect(result.byDay.find((d) => d.dateISO === "2027-01-07")?.costTotalMinor).toBe(0);
    expect(result.byDay.find((d) => d.dateISO === "2027-01-08")?.costTotalMinor).toBe(25000);
  });

  it("transport cost with no depAt → not placed on any day (still counted in grandTotal)", () => {
    const transports: BudgetTransport[] = [
      { id: "t-1", fromStopId: "stop-london", toStopId: "stop-paris", depAt: null },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 25000, paidMinor: null, currency: "AUD", ownerType: "TRANSPORT", ownerId: "t-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, transports });
    // Still in grandTotal (rate is AUD = home)
    expect(result.grandTotal.costTotalMinor).toBe(25000);
    // But not placed on any day
    const allDayTotal = result.byDay.reduce((s, d) => s + d.costTotalMinor, 0);
    expect(allDayTotal).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // byDay — item cost on its date
  // ---------------------------------------------------------------------------

  it("dated ITEM cost placed on item's date", () => {
    const items: BudgetItem[] = [
      { id: "item-1", stopId: "stop-paris", category: "SIGHTSEEING", date: "2026-07-06" },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 3500, paidMinor: null, currency: "AUD", ownerType: "ITEM", ownerId: "item-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, items });
    const day = result.byDay.find((d) => d.dateISO === "2026-07-06");
    expect(day?.costTotalMinor).toBe(3500);
  });

  it("undated ITEM cost not in byDay but IS in grandTotal", () => {
    const items: BudgetItem[] = [
      { id: "item-1", stopId: null, category: "ACTIVITY", date: null },
    ];
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 4000, paidMinor: null, currency: "AUD", ownerType: "ITEM", ownerId: "item-1", label: null }),
    ];
    const result = buildBudget({ ...baseInput, costs, items });
    expect(result.grandTotal.costTotalMinor).toBe(4000);
    const allDayTotal = result.byDay.reduce((s, d) => s + d.costTotalMinor, 0);
    expect(allDayTotal).toBe(0);
  });

  it("OTHER cost not in byDay but IS in grandTotal", () => {
    const costs: BudgetCost[] = [
      makeCost({ id: "c1", costMinor: 12000, paidMinor: null, currency: "AUD", ownerType: "OTHER", label: "Travel insurance" }),
    ];
    const result = buildBudget({ ...baseInput, costs });
    expect(result.grandTotal.costTotalMinor).toBe(12000);
    const allDayTotal = result.byDay.reduce((s, d) => s + d.costTotalMinor, 0);
    expect(allDayTotal).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // byDay — correct structure
  // ---------------------------------------------------------------------------

  it("byDay includes every trip day with zeros for empty days", () => {
    const result = buildBudget(baseInput);
    expect(result.byDay).toHaveLength(10);
    for (const day of result.byDay) {
      expect(day.costTotalMinor).toBe(0);
      expect(day.paidTotalMinor).toBe(0);
    }
  });

  it("byDay for single-day trip", () => {
    const result = buildBudget({ ...baseInput, tripStart: "2026-07-05", tripEnd: "2026-07-05" });
    expect(result.byDay).toHaveLength(1);
    expect(result.byDay[0].dateISO).toBe("2026-07-05");
  });

  // ---------------------------------------------------------------------------
  // Mixed-currency grandTotal
  // ---------------------------------------------------------------------------

  it("mixed currencies: converts and sums correctly, excludes missing-rate", () => {
    const costs: BudgetCost[] = [
      // AUD 100 = 10000 minor
      makeCost({ id: "c1", costMinor: 10000, paidMinor: 9000, paidAt: "2026-07-02", currency: "AUD", rateToHome: null, ownerType: "OTHER", label: "AUD cost" }),
      // EUR 50 = 5000 minor at 1.65 = AUD 8250 minor
      makeCost({ id: "c2", costMinor: 5000, paidMinor: 4000, paidAt: "2026-07-03", currency: "EUR", rateToHome: 1.65, ownerType: "OTHER", label: "EUR cost" }),
      // USD 30 = 3000 minor, no rate → excluded
      makeCost({ id: "c3", costMinor: 3000, paidMinor: null, currency: "USD", rateToHome: null, ownerType: "OTHER", label: "USD cost" }),
    ];
    const result = buildBudget({ ...baseInput, costs });

    expect(result.grandTotal.costTotalMinor).toBe(10000 + 8250); // 18250
    expect(result.grandTotal.paidTotalMinor).toBe(9000 + 6600); // 4000 * 1.65 = 6600
    expect(result.missingRates).toEqual(["USD"]);
    expect(result.hasMissingRates).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // homeCurrency exposed on result
  // ---------------------------------------------------------------------------

  it("result includes homeCurrency", () => {
    const result = buildBudget({ ...baseInput, homeCurrency: "EUR" });
    expect(result.homeCurrency).toBe("EUR");
  });

  // ---------------------------------------------------------------------------
  // Complex scenario: multiple cost types on one trip
  // ---------------------------------------------------------------------------

  it("realistic multi-type trip aggregates all breakdowns correctly", () => {
    const stops: BudgetStop[] = [
      { id: "stop-1", name: "London", timezone: "Europe/London" },
    ];
    const accommodations: BudgetAccommodation[] = [
      { id: "acc-1", stopId: "stop-1", checkIn: "2026-07-01", checkOut: "2026-07-03" },
    ];
    const transports: BudgetTransport[] = [
      { id: "t-1", fromStopId: "stop-1", toStopId: null, depAt: new Date("2026-07-03T10:00:00Z") },
    ];
    const items: BudgetItem[] = [
      { id: "item-1", stopId: "stop-1", category: "FOOD", date: "2026-07-02" },
    ];
    const costs: BudgetCost[] = [
      // Accommodation: AUD 600 over 2 nights = 300/night
      makeCost({ id: "c1", costMinor: 60000, paidMinor: 60000, currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-1", label: null }),
      // Transport: AUD 200
      makeCost({ id: "c2", costMinor: 20000, paidMinor: null, currency: "AUD", ownerType: "TRANSPORT", ownerId: "t-1", label: null }),
      // Item: AUD 50
      makeCost({ id: "c3", costMinor: 5000, paidMinor: null, currency: "AUD", ownerType: "ITEM", ownerId: "item-1", label: null }),
      // Other: AUD 100
      makeCost({ id: "c4", costMinor: 10000, paidMinor: null, currency: "AUD", ownerType: "OTHER", label: "Insurance" }),
    ];

    const result = buildBudget({
      homeCurrency: "AUD",
      costs,
      stops,
      items,
      accommodations,
      transports,
      tripStart: "2026-07-01",
      tripEnd: "2026-07-04",
    });

    expect(result.grandTotal.costTotalMinor).toBe(60000 + 20000 + 5000 + 10000); // 95000

    // Day 1: accommodation night 1 (30000)
    const d1 = result.byDay.find((d) => d.dateISO === "2026-07-01");
    expect(d1?.costTotalMinor).toBe(30000);

    // Day 2: accommodation night 2 (30000) + item (5000)
    const d2 = result.byDay.find((d) => d.dateISO === "2026-07-02");
    expect(d2?.costTotalMinor).toBe(35000);

    // Day 3: transport (20000)
    const d3 = result.byDay.find((d) => d.dateISO === "2026-07-03");
    expect(d3?.costTotalMinor).toBe(20000);

    // Day 4: nothing
    const d4 = result.byDay.find((d) => d.dateISO === "2026-07-04");
    expect(d4?.costTotalMinor).toBe(0);

    // byStop: stop-1 gets acc + transport + item = 85000
    const londonStop = result.byStop.find((s) => s.stopId === "stop-1");
    expect(londonStop?.costTotalMinor).toBe(85000);

    // byStop: trip-wide gets other = 10000
    const tripWide = result.byStop.find((s) => s.stopId === null);
    expect(tripWide?.costTotalMinor).toBe(10000);
  });
});

// ---------------------------------------------------------------------------
// buildBudget — byChapter
// ---------------------------------------------------------------------------

describe("buildBudget — Settlement", () => {
  const base: Omit<BuildBudgetInput, "costs"> = {
    homeCurrency: "AUD",
    stops: [],
    items: [],
    accommodations: [],
    transports: [],
    tripStart: "2026-06-01",
    tripEnd: "2026-06-03",
  };

  it("rolls Before you go and On the trip up separately; a missing settlement counts as Before you go", () => {
    const result = buildBudget({
      ...base,
      costs: [
        makeCost({ id: "b", costMinor: 100, settlement: "BEFORE" }),
        makeCost({ id: "o", costMinor: 40, settlement: "ON_TRIP" }),
        makeCost({ id: "u", costMinor: 5, settlement: undefined }),
      ],
    });
    const totals = result.grandTotal;
    expect(totals.beforeTotalMinor).toBe(105);
    expect(totals.onTripTotalMinor).toBe(40);
    expect(totals.costTotalMinor).toBe(145);
  });

  it("splits the paid amounts the same way; an unknown settlement counts as Before you go", () => {
    const result = buildBudget({
      ...base,
      costs: [
        makeCost({ id: "b", costMinor: 100, paidMinor: 90, paidAt: "2026-05-01", settlement: "BEFORE" }),
        makeCost({ id: "o", costMinor: 40, paidMinor: 35, paidAt: "2026-06-02", settlement: "ON_TRIP" }),
        makeCost({ id: "x", costMinor: 7, paidMinor: 7, paidAt: "2026-05-02", settlement: "SOMETHING_NEW" }),
      ],
    });
    expect(result.grandTotal.beforePaidMinor).toBe(97);
    expect(result.grandTotal.onTripPaidMinor).toBe(35);
    expect(result.grandTotal.beforeTotalMinor).toBe(107);
  });
});

describe("buildBudget — byChapter", () => {
  // Chapters: Finland (2026-06-26..2026-07-02), Italy (2026-07-10..2026-07-18)
  // Gap between them: 2026-07-03..2026-07-09
  const FINLAND_CHAPTER = { id: "ch-fi", name: "Finland", colour: "sky",  startDate: "2026-06-26", endDate: "2026-07-02" };
  const ITALY_CHAPTER   = { id: "ch-it", name: "Italy",   colour: "rose", startDate: "2026-07-10", endDate: "2026-07-18" };
  const chapters = [ITALY_CHAPTER, FINLAND_CHAPTER]; // intentionally unordered — output must be sorted by startDate

  // Stops with arriveDate/departDate so chapterForStop can classify them
  const stopFinland: BudgetStopWithDates = {
    id: "stop-fi", name: "Helsinki", timezone: "Europe/Helsinki",
    arriveDate: "2026-06-27", departDate: "2026-06-30", sortOrder: 0,
  };
  const stopItaly1: BudgetStopWithDates = {
    id: "stop-it1", name: "Rome", timezone: "Europe/Rome",
    arriveDate: "2026-07-11", departDate: "2026-07-14", sortOrder: 2,
  };
  const stopItaly2: BudgetStopWithDates = {
    id: "stop-it2", name: "Milan", timezone: "Europe/Rome",
    arriveDate: "2026-07-14", departDate: "2026-07-17", sortOrder: 3,
  };
  // Ungrouped stop — arriveDate falls in the gap between chapters
  const stopUngrouped: BudgetStopWithDates = {
    id: "stop-ung", name: "Somewhere", timezone: "UTC",
    arriveDate: "2026-07-05", departDate: "2026-07-08", sortOrder: 1,
  };

  const allStops: BudgetStopWithDates[] = [stopFinland, stopItaly1, stopItaly2, stopUngrouped];

  // Accommodations
  const accFinland: BudgetAccommodation = { id: "acc-fi", stopId: "stop-fi", checkIn: "2026-06-27", checkOut: "2026-06-30" };
  const accItaly: BudgetAccommodation   = { id: "acc-it", stopId: "stop-it1", checkIn: "2026-07-11", checkOut: "2026-07-13" };

  // Items
  const itemItaly: BudgetItem  = { id: "item-it", stopId: "stop-it1", category: "SIGHTSEEING", date: "2026-07-12" };

  // Transports
  // Intra-Italy: Rome → Milan (both Italy stops)
  const transportIntraItaly: BudgetTransport = {
    id: "t-intra-it", fromStopId: "stop-it1", toStopId: "stop-it2",
    depAt: new Date("2026-07-14T10:00:00Z"),
  };
  // Crossing: Finland → Italy (between-legs)
  const transportCrossing: BudgetTransport = {
    id: "t-cross", fromStopId: "stop-fi", toStopId: "stop-it1",
    depAt: new Date("2026-07-03T08:00:00Z"),
  };

  // Costs — all AUD so conversion is identity, and all paid (paidAt set) so
  // paidTotalMinor sums below reflect the paidMinor amounts.
  // Finland: accommodation cost
  const costFinlandAcc = makeCost({ id: "cost-fi-acc", costMinor: 10000, paidMinor: 9000,  paidAt: "2026-06-27", currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-fi",      label: null });
  // Italy: item cost
  const costItalyItem  = makeCost({ id: "cost-it-item", costMinor: 3000,  paidMinor: 2500,  paidAt: "2026-07-12", currency: "AUD", ownerType: "ITEM",          ownerId: "item-it",    label: null });
  // Italy: accommodation cost
  const costItalyAcc   = makeCost({ id: "cost-it-acc",  costMinor: 8000,  paidMinor: 8000,  paidAt: "2026-07-11", currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-it",     label: null });
  // Italy: intra-Italy transport cost
  const costIntraItaly = makeCost({ id: "cost-intra-it", costMinor: 2000, paidMinor: 2000,  paidAt: "2026-07-14", currency: "AUD", ownerType: "TRANSPORT",     ownerId: "t-intra-it", label: null });
  // Between-legs: crossing transport cost
  const costCrossing   = makeCost({ id: "cost-cross",   costMinor: 5000,  paidMinor: 4500,  paidAt: "2026-07-03", currency: "AUD", ownerType: "TRANSPORT",     ownerId: "t-cross",    label: null });
  // OTHER cost (no chapter)
  const costOther      = makeCost({ id: "cost-other",   costMinor: 1500,  paidMinor: 1000,  paidAt: "2026-07-01", currency: "AUD", ownerType: "OTHER",          ownerId: null,         label: "Visa" });
  // Ungrouped-stop cost (accommodation on the ungrouped stop)
  const accUngrouped: BudgetAccommodation = { id: "acc-ung", stopId: "stop-ung", checkIn: "2026-07-05", checkOut: "2026-07-08" };
  const costUngrouped  = makeCost({ id: "cost-ung",    costMinor: 4000,  paidMinor: 3500,  paidAt: "2026-07-05", currency: "AUD", ownerType: "ACCOMMODATION", ownerId: "acc-ung",    label: null });

  const allCosts = [costFinlandAcc, costItalyItem, costItalyAcc, costIntraItaly, costCrossing, costOther, costUngrouped];
  const allAccommodations = [accFinland, accItaly, accUngrouped];

  // One Refund in each bucket: received-partial (chapter Stop's Accommodation),
  // received-full (ungrouped), received-partial (between legs), expected (Other).
  const REFUNDED = new Date("2026-07-20");
  const refundedCosts = [
    { ...costFinlandAcc, refundMinor: 2000, refundedAt: REFUNDED },
    { ...costItalyItem },
    { ...costItalyAcc },
    { ...costIntraItaly },
    { ...costCrossing, refundMinor: 1000, refundedAt: REFUNDED },
    { ...costOther, refundMinor: 500, refundedAt: null },
    { ...costUngrouped, refundMinor: 3500, refundedAt: REFUNDED },
  ];
  const allItems = [itemItaly];
  const allTransports = [transportIntraItaly, transportCrossing];

  const chapterInput: BuildBudgetInput = {
    homeCurrency: "AUD",
    costs: allCosts,
    stops: allStops,
    items: allItems,
    accommodations: allAccommodations,
    transports: allTransports,
    tripStart: "2026-06-26",
    tripEnd: "2026-07-18",
    chapters,
  };

  it("byChapter has exactly two rows, sorted by startDate (Finland then Italy)", () => {
    const result = buildBudget(chapterInput);
    expect(result.byChapter).toHaveLength(2);
    expect(result.byChapter[0].chapterId).toBe("ch-fi");
    expect(result.byChapter[0].chapterName).toBe("Finland");
    expect(result.byChapter[0].colour).toBe("sky");
    expect(result.byChapter[1].chapterId).toBe("ch-it");
    expect(result.byChapter[1].chapterName).toBe("Italy");
    expect(result.byChapter[1].colour).toBe("rose");
  });

  it("Finland chapter gets the Finland accommodation cost only", () => {
    const result = buildBudget(chapterInput);
    const fi = result.byChapter.find((c) => c.chapterId === "ch-fi")!;
    expect(fi.costTotalMinor).toBe(10000);
    expect(fi.paidTotalMinor).toBe(9000);
  });

  it("Italy chapter gets item + accommodation + intra-Italy transport", () => {
    const result = buildBudget(chapterInput);
    const it = result.byChapter.find((c) => c.chapterId === "ch-it")!;
    // 3000 (item) + 8000 (acc) + 2000 (intra-transport) = 13000
    expect(it.costTotalMinor).toBe(13000);
    expect(it.paidTotalMinor).toBe(12500); // 2500 + 8000 + 2000
  });

  it("chapterReconciliation.betweenLegs equals the crossing transport cost", () => {
    const result = buildBudget(chapterInput);
    expect(result.chapterReconciliation.betweenLegs.costTotalMinor).toBe(5000);
    expect(result.chapterReconciliation.betweenLegs.paidTotalMinor).toBe(4500);
  });

  it("chapterReconciliation.otherCosts equals the OTHER cost", () => {
    const result = buildBudget(chapterInput);
    expect(result.chapterReconciliation.otherCosts.costTotalMinor).toBe(1500);
    expect(result.chapterReconciliation.otherCosts.paidTotalMinor).toBe(1000);
  });

  it("chapterReconciliation.ungrouped equals the ungrouped-stop cost", () => {
    const result = buildBudget(chapterInput);
    expect(result.chapterReconciliation.ungrouped.costTotalMinor).toBe(4000);
    expect(result.chapterReconciliation.ungrouped.paidTotalMinor).toBe(3500);
  });

  it("reconciliation: sum of byChapter + ungrouped + betweenLegs + otherCosts === grandTotal (both estimated and actual)", () => {
    const result = buildBudget(chapterInput);
    const chapterSumEst = result.byChapter.reduce((s, c) => s + c.costTotalMinor, 0);
    const chapterSumAct = result.byChapter.reduce((s, c) => s + c.paidTotalMinor, 0);

    const totalFromParts_est =
      chapterSumEst +
      result.chapterReconciliation.ungrouped.costTotalMinor +
      result.chapterReconciliation.betweenLegs.costTotalMinor +
      result.chapterReconciliation.otherCosts.costTotalMinor;

    const totalFromParts_act =
      chapterSumAct +
      result.chapterReconciliation.ungrouped.paidTotalMinor +
      result.chapterReconciliation.betweenLegs.paidTotalMinor +
      result.chapterReconciliation.otherCosts.paidTotalMinor;

    expect(totalFromParts_est).toBe(result.grandTotal.costTotalMinor);
    expect(totalFromParts_act).toBe(result.grandTotal.paidTotalMinor);
  });

  it("a Refund in every bucket nets each bucket and the grand total, and they still reconcile", () => {
    const result = buildBudget({ ...chapterInput, costs: refundedCosts });
    const fi = result.byChapter.find((c) => c.chapterId === "ch-fi")!;
    expect(fi.costTotalMinor).toBe(8000);   // 10000 - 2000
    expect(fi.paidTotalMinor).toBe(7000);   // 9000 - 2000
    expect(result.chapterReconciliation.betweenLegs.costTotalMinor).toBe(4000);
    expect(result.chapterReconciliation.betweenLegs.paidTotalMinor).toBe(3500);
    expect(result.chapterReconciliation.ungrouped.costTotalMinor).toBe(500);  // 4000 - 3500
    expect(result.chapterReconciliation.ungrouped.paidTotalMinor).toBe(0);    // 3500 - 3500
    expect(result.chapterReconciliation.otherCosts.costTotalMinor).toBe(1500); // expected: unchanged
    expect(result.chapterReconciliation.otherCosts.paidTotalMinor).toBe(1000);
    // 10000+3000+8000+2000+5000+1500+4000 = 33500 less 2000+1000+3500
    expect(result.grandTotal.costTotalMinor).toBe(27000);
    // 9000+2500+8000+2000+4500+1000+3500 = 30500 less 6500
    expect(result.grandTotal.paidTotalMinor).toBe(24000);
    const parts = (k: "costTotalMinor" | "paidTotalMinor") =>
      result.byChapter.reduce((s, c) => s + c[k], 0) +
      result.chapterReconciliation.ungrouped[k] +
      result.chapterReconciliation.betweenLegs[k] +
      result.chapterReconciliation.otherCosts[k];
    expect(parts("costTotalMinor")).toBe(result.grandTotal.costTotalMinor);
    expect(parts("paidTotalMinor")).toBe(result.grandTotal.paidTotalMinor);
    expect(result.costCount).toBe(7);
  });

  it("a budget of existing Costs is identical with paidCurrency null on every one", () => {
    const costs = [
      ...refundedCosts,
      makeCost({ id: "cost-eur", costMinor: 55000, paidMinor: 61000, paidAt: "2026-07-12", currency: "EUR", rateToHome: 1.65, ownerType: "ITEM", ownerId: "item-it", refundMinor: 10000, refundedAt: REFUNDED }),
      makeCost({ id: "cost-jpy", costMinor: 55000, paidMinor: 55000, paidAt: "2026-07-12", currency: "JPY", rateToHome: null, ownerType: "OTHER" }),
    ];
    const without = buildBudget({ ...chapterInput, costs });
    expect(buildBudget({ ...chapterInput, costs: costs.map((c) => ({ ...c, paidCurrency: null })) })).toEqual(without);
    expect(buildBudget({ ...chapterInput, costs: costs.map((c) => ({ ...c, paidCurrency: c.currency.toLowerCase() })) })).toEqual(without);
    expect(without.missingRates).toEqual(["JPY"]);
  });

  it("when chapters is omitted, byChapter is empty and all non-OTHER costs fall into ungrouped, OTHER into otherCosts", () => {
    const inputNoChapters: BuildBudgetInput = {
      ...chapterInput,
      chapters: undefined,
    };
    const result = buildBudget(inputNoChapters);
    expect(result.byChapter).toEqual([]);
    // All non-OTHER costs → ungrouped
    const nonOtherEst = allCosts
      .filter((c) => c.ownerType !== "OTHER")
      .reduce((s, c) => s + c.costMinor, 0);
    expect(result.chapterReconciliation.ungrouped.costTotalMinor).toBe(nonOtherEst);
    // OTHER costs → otherCosts
    const otherEst = allCosts
      .filter((c) => c.ownerType === "OTHER")
      .reduce((s, c) => s + c.costMinor, 0);
    expect(result.chapterReconciliation.otherCosts.costTotalMinor).toBe(otherEst);
    // betweenLegs is zero when no chapters
    expect(result.chapterReconciliation.betweenLegs.costTotalMinor).toBe(0);
    // Reconciliation still holds
    const totalFromParts =
      result.chapterReconciliation.ungrouped.costTotalMinor +
      result.chapterReconciliation.betweenLegs.costTotalMinor +
      result.chapterReconciliation.otherCosts.costTotalMinor;
    expect(totalFromParts).toBe(result.grandTotal.costTotalMinor);
  });
});

// ---------------------------------------------------------------------------
// applyFxRatesToCosts
// ---------------------------------------------------------------------------

describe("applyFxRatesToCosts", () => {
  const raw = (over: Partial<Parameters<typeof applyFxRatesToCosts>[0]["costs"][number]> = {}) => ({
    id: "c1", costMinor: 1000, paidMinor: null, currency: "EUR",
    rateToHome: null, ownerType: "OTHER", ownerId: null, label: "x", category: null,
    paidAt: null, refundMinor: null, refundedAt: null, ...over,
  });
  it("keeps an existing snapshot rateToHome untouched", () => {
    const [c] = applyFxRatesToCosts({ costs: [raw({ rateToHome: 1.7 })], exchangeRates: [{ base: "EUR", quote: "AUD", rate: 1.6 }], homeCurrency: "AUD" });
    expect(c.rateToHome).toBe(1.7);
  });
  it("leaves a home-currency cost's rate null (no lookup needed)", () => {
    const [c] = applyFxRatesToCosts({ costs: [raw({ currency: "AUD" })], exchangeRates: [], homeCurrency: "AUD" });
    expect(c.rateToHome).toBeNull();
  });
  it("fills a missing rate from a direct exchange-rate row", () => {
    const [c] = applyFxRatesToCosts({ costs: [raw()], exchangeRates: [{ base: "EUR", quote: "AUD", rate: 1.6 }], homeCurrency: "AUD" });
    expect(c.rateToHome).toBe(1.6);
  });
  it("fills a missing rate via the inverse of a reverse row", () => {
    const [c] = applyFxRatesToCosts({ costs: [raw()], exchangeRates: [{ base: "AUD", quote: "EUR", rate: 0.625 }], homeCurrency: "AUD" });
    expect(c.rateToHome).toBeCloseTo(1 / 0.625);
  });
  it("leaves rate null when no rate is available", () => {
    const [c] = applyFxRatesToCosts({ costs: [raw()], exchangeRates: [], homeCurrency: "AUD" });
    expect(c.rateToHome).toBeNull();
  });
  it("does not create an inverse entry for a zero rate", () => {
    const [c] = applyFxRatesToCosts({ costs: [raw({ currency: "AUD", rateToHome: null })], exchangeRates: [{ base: "EUR", quote: "AUD", rate: 0 }], homeCurrency: "EUR" });
    expect(c.rateToHome).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Paid currency (spec 2026-11-26-paid-currency)
// ---------------------------------------------------------------------------

// A frozen copy of convertCostToHome and the Refund netting as they were before
// the paid currency, so a regression in refund.ts cannot hide on both sides.
function legacyConvertCostToHome(cost: BudgetCost, homeCurrency: string) {
  const from = cost.currency.toUpperCase();
  const home = homeCurrency.toUpperCase();
  const refund = cost.paidMinor === null ? 0 : cost.paidAt != null && cost.refundedAt != null ? (cost.refundMinor ?? 0) : 0;
  const costMinor = Math.max(0, cost.costMinor - refund);
  const paidMinor = cost.paidAt != null ? (cost.paidMinor == null ? null : Math.max(0, cost.paidMinor - refund)) : null;
  if (from === home) return { costHome: costMinor, paidHome: paidMinor };
  if (typeof cost.rateToHome !== "number") return { costHome: null, paidHome: null };
  const rate = cost.rateToHome;
  return {
    costHome: convertMinor(costMinor, from, home, rate),
    paidHome: paidMinor !== null ? convertMinor(paidMinor, from, home, rate) : null,
  };
}

describe("convertCostToHome — paid currency", () => {
  const PAID = "2026-06-04";
  const RECEIVED = new Date("2026-06-20");

  it("a Cost with no paid currency converts exactly as before", () => {
    const currencies = [
      { currency: "AUD", rateToHome: null },
      { currency: "EUR", rateToHome: 1.65 },
      { currency: "EUR", rateToHome: null },
      { currency: "JPY", rateToHome: 0.0102 },
    ];
    const payments = [
      { paidMinor: null, paidAt: null },
      { paidMinor: 55000, paidAt: PAID },
      { paidMinor: 52000, paidAt: PAID },
      { paidMinor: 61000, paidAt: PAID },
      { paidMinor: 55000, paidAt: null },
    ];
    const refunds = (paidMinor: number | null) => [
      { refundMinor: null, refundedAt: null },
      { refundMinor: 10000, refundedAt: null },
      { refundMinor: 10000, refundedAt: RECEIVED },
      { refundMinor: paidMinor ?? 55000, refundedAt: RECEIVED },
    ];
    const paidCurrencies = (currency: string): Partial<BudgetCost>[] => [
      {}, { paidCurrency: null }, { paidCurrency: currency }, { paidCurrency: currency.toLowerCase() },
    ];
    let cases = 0;
    for (const cur of currencies) for (const pay of payments) for (const ref of refunds(pay.paidMinor)) for (const pc of paidCurrencies(cur.currency)) {
      const c = makeCost({ costMinor: 55000, ...cur, ...pay, ...ref, ...pc });
      expect(convertCostToHome(c, "AUD"), JSON.stringify(c)).toEqual(legacyConvertCostToHome(c, "AUD"));
      cases += 1;
    }
    expect(cases).toBe(320);
  });

  const homePaid = makeCost({ costMinor: 55000, currency: "EUR", rateToHome: 1.65, paidMinor: 90512, paidAt: PAID, paidCurrency: "AUD" });

  it("a EUR cost paid in Home counts the typed amount", () => {
    expect(convertCostToHome(homePaid, "AUD")).toEqual({ costHome: 90750, paidHome: 90512 });
    const spend = buildSpendSoFar({ costs: [homePaid], homeCurrency: "AUD", today: "2026-06-05" });
    expect(spend.paidSoFarMinor).toBe(90512);
    expect(spend.paidCostMinor).toBe(90750);
    expect(spend.varianceMinor).toBe(-238);
  });

  it("a received Refund in Home comes off both at face value", () => {
    const refunded = { ...homePaid, refundMinor: 10000, refundedAt: RECEIVED };
    expect(convertCostToHome(refunded, "AUD")).toEqual({ costHome: 80750, paidHome: 80512 });
  });

  it("a Refund larger than the converted cost leaves the cost at zero", () => {
    const yen = makeCost({ costMinor: 1000, currency: "JPY", rateToHome: 0.011, paidMinor: 5000, paidAt: PAID, paidCurrency: "AUD", refundMinor: 4000, refundedAt: RECEIVED });
    expect(convertCostToHome(yen, "AUD")).toEqual({ costHome: 0, paidHome: 1000 });
  });

  const oldHome = makeCost({ costMinor: 55000, currency: "EUR", rateToHome: 0.85, paidMinor: 90512, paidAt: PAID, paidCurrency: "AUD" });
  const gbpTrip: BuildBudgetInput = {
    homeCurrency: "GBP", costs: [], stops: [], items: [], accommodations: [], transports: [],
    tripStart: "2026-07-01", tripEnd: "2026-07-03",
  };

  it("paid in an old Home currency converts at the Trip's rate for it", () => {
    expect(convertCostToHome({ ...oldHome, paidRateToHome: 0.5 }, "GBP")).toEqual({ costHome: 46750, paidHome: 45256 });
  });

  it("paid in an old Home currency with no rate for it, the Cost is left out and AUD is the missing rate", () => {
    expect(convertCostToHome(oldHome, "GBP")).toEqual({ costHome: null, paidHome: null });
    const budget = buildBudget({ ...gbpTrip, costs: [oldHome] });
    expect(budget.missingRates).toEqual(["AUD"]);
    expect(budget.costCount).toBe(0);
    expect(budget.grandTotal.costTotalMinor).toBe(0);
  });

  it("paid in an old Home currency, unpaid with no Refund, it needs no rate", () => {
    const unpaid = { ...oldHome, paidAt: null };
    expect(convertCostToHome(unpaid, "GBP")).toEqual({ costHome: 46750, paidHome: null });
    const budget = buildBudget({ ...gbpTrip, costs: [unpaid] });
    expect(budget.missingRates).toEqual([]);
    expect(budget.grandTotal.costTotalMinor).toBe(46750);
    expect(budget.grandTotal.paidTotalMinor).toBe(0);
  });

  it("a Home-paid Cost whose own currency has no rate is left out like any Cost with no rate", () => {
    const noRate = { ...homePaid, rateToHome: null };
    expect(convertCostToHome(noRate, "AUD")).toEqual({ costHome: null, paidHome: null });
    const budget = buildBudget({ ...gbpTrip, homeCurrency: "AUD", costs: [noRate] });
    expect(budget.missingRates).toEqual(["EUR"]);
    expect(budget.costCount).toBe(0);
  });
});

describe("missingRateCurrency", () => {
  it("names the Cost's own currency when its rate is missing, as before", () => {
    expect(missingRateCurrency(makeCost({ currency: "eur", rateToHome: null }), "AUD")).toBe("EUR");
    expect(missingRateCurrency(makeCost({ currency: "EUR", rateToHome: null, paidCurrency: "AUD", paidMinor: 1, paidAt: "2026-06-04" }), "GBP")).toBe("EUR");
  });
  it("names the paid currency when only its rate is missing", () => {
    expect(missingRateCurrency(makeCost({ currency: "EUR", rateToHome: 0.85, paidCurrency: "AUD", paidMinor: 1, paidAt: "2026-06-04" }), "GBP")).toBe("AUD");
  });
  it("is null when nothing is missing", () => {
    expect(missingRateCurrency(makeCost({ currency: "AUD" }), "AUD")).toBeNull();
    expect(missingRateCurrency(makeCost({ currency: "EUR", rateToHome: 1.65, paidCurrency: "AUD", paidMinor: 1, paidAt: "2026-06-04" }), "AUD")).toBeNull();
    expect(missingRateCurrency(makeCost({ currency: "EUR", rateToHome: 0.85, paidCurrency: "AUD", paidMinor: 1, paidAt: null }), "GBP")).toBeNull();
    expect(missingRateCurrency(makeCost({ currency: "EUR", rateToHome: 0.85, paidCurrency: "AUD", paidMinor: 1, paidAt: "2026-06-04", paidRateToHome: 0.5 }), "GBP")).toBeNull();
  });
});

describe("withPaidRates", () => {
  it("withPaidRates fills a rate only for a third currency", () => {
    const costs = [
      { currency: "EUR" },
      { currency: "EUR", paidCurrency: null },
      { currency: "EUR", paidCurrency: "GBP" },
      { currency: "EUR", paidCurrency: "AUD" },
      { currency: "JPY", paidCurrency: "USD" },
    ];
    const rates = [{ base: "GBP", quote: "AUD", rate: 2 }, { base: "EUR", quote: "GBP", rate: 0.85 }, { base: "USD", quote: "GBP", rate: 0.8 }];
    expect(withPaidRates(costs, rates, "GBP").map((c) => c.paidRateToHome)).toEqual([null, null, null, 0.5, 0.8]);
    expect(withPaidRates(costs, [], "GBP").map((c) => c.paidRateToHome)).toEqual([null, null, null, null, null]);
  });

  it("applyFxRatesToCosts carries the paid rate", () => {
    const raw = {
      id: "c1", costMinor: 1000, paidMinor: 1000, currency: "EUR", rateToHome: null, ownerType: "OTHER", ownerId: null,
      label: "x", category: null, paidAt: "2026-06-04", refundMinor: null, refundedAt: null, paidCurrency: "AUD",
    };
    const [c] = applyFxRatesToCosts({ costs: [raw], exchangeRates: [{ base: "AUD", quote: "GBP", rate: 0.5 }, { base: "EUR", quote: "GBP", rate: 0.85 }], homeCurrency: "GBP" });
    expect(c.rateToHome).toBe(0.85);
    expect(c.paidRateToHome).toBe(0.5);
    expect(convertCostToHome(c, "GBP")).toEqual({ costHome: 850, paidHome: 500 });
  });
});

describe("buildBudget — seam day", () => {
  const lapland = { id: "lapland", name: "Lapland", colour: "sky", startDate: "2026-12-07", endDate: "2026-12-11" };
  const bavaria = { id: "bavaria", name: "Bavaria", colour: "amber", startDate: "2026-12-11", endDate: "2026-12-15" };
  const input = (itemDate: string): BuildBudgetInput => ({
    homeCurrency: "AUD",
    costs: [makeCost({ id: "c1", costMinor: 1000, currency: "AUD", ownerType: "ITEM", ownerId: "i1", label: null })],
    stops: [],
    items: [{ id: "i1", stopId: null, category: "SIGHTSEEING", date: itemDate }],
    accommodations: [],
    transports: [],
    tripStart: "2026-12-07",
    tripEnd: "2026-12-15",
    chapters: [lapland, bavaria],
  });

  it("rolls an item dated on the seam day up under the later Chapter", () => {
    const result = buildBudget(input("2026-12-11"));
    expect(result.byChapter.find((c) => c.chapterId === "bavaria")!.costTotalMinor).toBe(1000);
    expect(result.byChapter.find((c) => c.chapterId === "lapland")!.costTotalMinor).toBe(0);
  });

  it("rolls an item dated before the first Chapter up as Ungrouped", () => {
    const result = buildBudget(input("2026-12-05"));
    expect(result.chapterReconciliation.ungrouped.costTotalMinor).toBe(1000);
    expect(result.byChapter.every((c) => c.costTotalMinor === 0)).toBe(true);
  });
});

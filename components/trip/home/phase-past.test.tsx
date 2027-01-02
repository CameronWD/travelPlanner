import { describe, it, expect, vi, beforeEach } from "vitest";

// phase-past.tsx is a heavy async server component with DB calls.
// We assert every plan-entity where-clause by mocking
// db per-model methods directly (mirrors
// the sibling phase-planning.test.tsx / phase-travelling.test.tsx).

const {
  stopFindManyMock,
  transportFindManyMock,
  accommodationFindManyMock,
  itemFindManyMock,
  costFindManyMock,
  exchangeRateFindManyMock,
  journalEntryCountMock,
  journalEntryFindManyMock,
  memberFindManyMock,
  tripFindUniqueMock,
  snackCountMock,
  buildBudgetMock,
  buildSpendSoFarMock,
} = vi.hoisted(() => ({
  stopFindManyMock: vi.fn(),
  transportFindManyMock: vi.fn(),
  accommodationFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  costFindManyMock: vi.fn(),
  exchangeRateFindManyMock: vi.fn(),
  journalEntryCountMock: vi.fn(),
  journalEntryFindManyMock: vi.fn(),
  memberFindManyMock: vi.fn(),
  tripFindUniqueMock: vi.fn(),
  snackCountMock: vi.fn(),
  buildBudgetMock: vi.fn(),
  buildSpendSoFarMock: vi.fn(),
}));

// Surprise (ADR 0051): the loader reads through the visibility loader first;
// nothing is hidden unless a test says so.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  loadSurpriseVisibilityMock.mockImplementation(async () => actual.NO_SURPRISES);
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});
vi.mock("@/lib/db", () => ({
  db: {
    stop: { findMany: stopFindManyMock },
    transport: { findMany: transportFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    item: { findMany: itemFindManyMock },
    cost: { findMany: costFindManyMock },
    exchangeRate: { findMany: exchangeRateFindManyMock },
    journalEntry: { count: journalEntryCountMock, findMany: journalEntryFindManyMock },
    tripMember: { findMany: memberFindManyMock },
    trip: { findUnique: tripFindUniqueMock },
    snack: { count: snackCountMock },
  },
}));
vi.mock("@/server/actions/wrapped", () => ({ wrapTrip: vi.fn() }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
// Keep the real date helpers (the FX-consistency test below runs the real
// budget/spend builders, which need daysBetween); only nightsBetween is stubbed.
vi.mock("@/lib/dates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dates")>()),
  nightsBetween: vi.fn(),
}));
vi.mock("@/lib/money/money", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/money/money")>()),
  formatMoney: vi.fn(),
}));
vi.mock("@/lib/money/budget", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/money/budget")>()),
  buildBudget: buildBudgetMock,
  applyFxRatesToCosts: vi.fn(),
}));
vi.mock("@/lib/money/spend-so-far", () => ({ buildSpendSoFar: buildSpendSoFarMock }));
vi.mock("@/lib/cn", () => ({ cn: (...args: unknown[]) => args.filter(Boolean).join(" ") }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/trip/route-map-loader", () => ({ RouteMapLoader: () => null }));
vi.mock("next/link", () => ({ useLinkStatus: () => ({ pending: false }), default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/trip/home/desktop/countdown-polaroid", () => ({
  CountdownPolaroid: () => <div data-testid="polaroid" />,
  AddCoverPhotoButton: () => null,
}));
// React import needed for JSX in mocks above
import React from "react";

const { PAST_DESKTOP_GRID_CLASS, PAST_CTAS_ROW_CLASS, PhasePast } = await import("./phase-past");
const { RouteMapLoader } = await import("@/components/trip/route-map-loader");
const { PastDesktopGrid } = await import("@/components/trip/home/desktop/desktop-home-grid");
const { WrappedWayIn } = await import("@/components/wrapped/wrapped-way-in");
const { WrapPrompt } = await import("@/components/wrapped/wrap-prompt");

// Server components aren't run through a renderer here (see file-header note),
// so a mocked child is never actually invoked. To assert its props without
// standing up a full render, walk the returned React element tree by hand.
function findElementByType(node: unknown, type: unknown): { props: Record<string, unknown> } | null {
  if (node == null || typeof node !== "object") return null;
  const el = node as { type?: unknown; props?: { children?: unknown } };
  if (el.type === type) return node as { props: Record<string, unknown> };
  const children = el.props?.children;
  if (Array.isArray(children)) {
    for (const child of children) {
      const found = findElementByType(child, type);
      if (found) return found;
    }
    return null;
  }
  return findElementByType(children, type);
}

describe("PhasePast desktop rail width", () => {
  it("desktop grid uses 21.25rem rail (340 px) matching the mockup spec", () => {
    expect(PAST_DESKTOP_GRID_CLASS).toContain("21.25rem");
  });
});

describe("PhasePast CTA row (mobile overflow fix)", () => {
  it("stacks the two CTA buttons below sm so full label text never clips at 320px", () => {
    expect(PAST_CTAS_ROW_CLASS).toContain("flex-col");
    expect(PAST_CTAS_ROW_CLASS).toContain("sm:flex-row");
  });
});

describe("PhasePast plan queries", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    wrappedAt: new Date("2026-01-11T09:00:00Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({
      grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 },
    });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 0,
      paidSoFarMinor: 0,
      paidCostMinor: 0,
      varianceMinor: 0,
      costRemainingMinor: 0,
      tripElapsedPct: 100,
    });
  });

  async function renderPast(tripOverrides: Partial<typeof baseTrip> = {}) {
    await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: { ...baseTrip, ...tripOverrides } });
  }

  it("leaves the trip-wide exchange-rate and journal queries by Trip only", async () => {
    await renderPast();
    expect(exchangeRateFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "trip-1" } }),
    );
    expect(journalEntryCountMock).toHaveBeenCalledWith({ where: { tripId: "trip-1" } });
  });
});

describe("PhasePast route map order (ADR 0038)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    wrappedAt: new Date("2026-01-11T09:00:00Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 0,
      paidSoFarMinor: 0,
      paidCostMinor: 0,
      varianceMinor: 0,
      costRemainingMinor: 0,
      tripElapsedPct: 100,
    });
  });

  async function renderPast(tripOverrides: Partial<typeof baseTrip> = {}) {
    return PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: { ...baseTrip, ...tripOverrides } });
  }

  it("orders the route map's stops chronologically, not by raw sortOrder", async () => {
    // sortOrder says Rome (0) then Florence (1), but Florence's dates come first.
    stopFindManyMock.mockResolvedValue([
      {
        id: "rome", name: "Rome", lat: 41.9, lng: 12.5,
        timezone: "Europe/Rome", arriveDate: "2026-01-08", departDate: "2026-01-10", sortOrder: 0,
      },
      {
        id: "florence", name: "Florence", lat: 43.8, lng: 11.3,
        timezone: "Europe/Rome", arriveDate: "2026-01-01", departDate: "2026-01-03", sortOrder: 1,
      },
    ]);

    const tree = await renderPast();

    const routeMapEl = findElementByType(tree, RouteMapLoader);
    expect(routeMapEl).not.toBeNull();
    const stops = routeMapEl!.props.stops as Array<{ id: string }>;
    expect(stops.map((s) => s.id)).toEqual(["florence", "rome"]);
    expect(routeMapEl!.props.mountWhen).toBe("phone");
  });

  it("with no cover photo and a drawable Stop the phone cover band steps aside; with a photo, or nothing to draw, it stays", async () => {
    const stop = { id: "rome", name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-01-08", departDate: "2026-01-10", sortOrder: 0 };
    const phoneCover = <div data-testid="phone-cover" />;
    const has = async (coverIsPhoto: boolean) => {
      const tree = await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, phoneCover, coverIsPhoto });
      return findByTestIdIn(tree, "phone-cover") !== null;
    };
    stopFindManyMock.mockResolvedValue([stop, { ...stop, id: "fl", lat: 43.8, lng: 11.3, arriveDate: "2026-01-01", departDate: "2026-01-03", sortOrder: 1 }]);
    expect(await has(false)).toBe(false);
    expect(await has(true)).toBe(true);
    stopFindManyMock.mockResolvedValue([]);
    expect(await has(false)).toBe(true);
  });

  it("keeps the phone cover when the map cannot draw: one located Stop, or Stops with no coordinates", async () => {
    const stop = (id: string, lat: number | null, lng: number | null, n: number) =>
      ({ id, name: id, lat, lng, timezone: "Europe/Rome", arriveDate: `2026-01-0${n}`, departDate: `2026-01-0${n + 1}`, sortOrder: n });
    for (const stops of [
      [stop("a", 41.9, 12.5, 1)],
      [stop("a", null, null, 1), stop("b", null, null, 3)],
    ]) {
      stopFindManyMock.mockResolvedValue(stops);
      const tree = await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, phoneCover: <div data-testid="phone-cover" />, coverIsPhoto: false });
      expect(findByTestIdIn(tree, "phone-cover")).not.toBeNull();
    }
  });

  it("reserves the phone map's 200px box in the server HTML, holding any fallback list", async () => {
    stopFindManyMock.mockResolvedValue([
      { id: "rome", name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-01-08", departDate: "2026-01-10", sortOrder: 0 },
      { id: "fl", name: "Florence", lat: 43.8, lng: 11.3, timezone: "Europe/Rome", arriveDate: "2026-01-01", departDate: "2026-01-03", sortOrder: 1 },
    ]);
    const tree = await renderPast();
    const map = findElementByType(tree, RouteMapLoader)!;
    expect(map.props.mountWhen).toBe("phone");
    expect(map.props.frameClassName).toMatch(/\bh-full\b/);
    const box = findParent(tree, RouteMapLoader) as unknown as { props: { className: string; style: { height: number } } };
    expect(box.props.style.height).toBe(200);
    expect(box.props.className).toContain("[&_[data-map-fallback]]:overflow-y-auto");
  });

  it("the desktop grid's route map mounts only at lg+ (spec 2026-10-06 §D)", async () => {
    stopFindManyMock.mockResolvedValue([
      { id: "rome", name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-01-08", departDate: "2026-01-10", sortOrder: 0 },
    ]);
    const tree = await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, layout: "desktop", cover: null });
    const map = findElementByType(tree, PastDesktopGrid)!.props.map as { props: Record<string, unknown> };
    expect(map.props.mountWhen).toBe("desktop");
  });

  it("puts the way into a wrapped Trip above everything else in both layouts", async () => {
    stopFindManyMock.mockResolvedValue([]);
    for (const layout of ["phone", "desktop"] as const) {
      const tree = (await PhasePast({
        tripId: "trip-1", userId: "u-viewer", trip: baseTrip, layout, phoneCover: <div data-testid="phone-cover" />,
      })) as unknown as { props: { children: unknown[] } };
      const first = tree.props.children[0] as { type: unknown; props: Record<string, unknown> };
      expect(first.type).toBe(WrappedWayIn);
      expect(first.props).toMatchObject({ href: "/trips/trip-1/wrapped", stops: 0 });
    }
  });

  it("leaves a Stop hidden by a Surprise out of the way in's count", async () => {
    const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce({ ...NO_SURPRISES, hiddenStopIds: ["b"] });
    const stop = (id: string, n: number) =>
      ({ id, name: id, lat: null, lng: null, timezone: "Europe/Rome", arriveDate: `2026-01-0${n}`, departDate: `2026-01-0${n + 1}`, sortOrder: n });
    stopFindManyMock.mockResolvedValue([stop("a", 1), stop("b", 3), stop("c", 5)]);
    expect(findElementByType(await renderPast(), WrappedWayIn)!.props.stops).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Playground kit restyle (Task 10b) — kit shared/onthego.jsx "Summary"
// ---------------------------------------------------------------------------

describe("PhasePast Playground kit restyle (Task 10b)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    wrappedAt: new Date("2026-01-11T09:00:00Z"),
  };
  const STOPS = [
    { id: "rome", name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
  ];

  beforeEach(async () => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue(STOPS);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 100000, paidTotalMinor: 60000 } });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 100000,
      paidSoFarMinor: 60000,
      paidCostMinor: 65000,
      varianceMinor: -5000,
      costRemainingMinor: 40000,
      tripElapsedPct: 100,
    });
    const dates = await import("@/lib/dates");
    vi.mocked(dates.nightsBetween).mockReturnValue(9);
    const money = await import("@/lib/money/money");
    vi.mocked(money.formatMoney).mockImplementation((m: number) => `£${(m / 100).toFixed(2)}`);
  });

  const render = () => PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip });
  async function dom() {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup((await render()) as Parameters<typeof renderToStaticMarkup>[0]);
    return div;
  }

  it("leads with the 'That's a wrap' heading, after the way into Trip wrapped, and the kit Summary stat row (teal nights · sun cost · lilac paid)", async () => {
    const div = await dom();
    expect([...div.querySelectorAll("h2")].slice(0, 2).map((h) => h.textContent)).toEqual(["Trip wrapped", "That’s a wrap"]);
    const statCard = (label: string) =>
      [...div.querySelectorAll(".text-label")].find((el) => el.textContent === label)!.parentElement!;
    expect(statCard("Nights").className).toMatch(/\bbg-teal\b/);
    expect(statCard("Nights").textContent).toContain("9");
    expect(statCard("Trip cost").className).toMatch(/\bbg-sun\b/);
    expect(statCard("Trip cost").textContent).toContain("£1000.00");
    expect(statCard("Paid so far").className).toMatch(/\bbg-lilac\b/);
    expect(statCard("Paid so far").textContent).toContain("£600.00");
    for (const l of ["Nights", "Trip cost", "Paid so far"]) {
      expect(statCard(l).className).toMatch(/\bborder-2\b/);
      expect(statCard(l).className).toMatch(/\bshadow-hard-\d\b/);
    }
    expect(div.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("60");
  });

  it("shows under/over as a status chip, not an accent", async () => {
    let div = await dom();
    const under = [...div.querySelectorAll("span")].filter((s) => /under$/.test(s.textContent ?? "")).pop()!;
    expect(under.className).toMatch(/\bbg-success\b/);
    expect(under.className).toMatch(/\btext-success-foreground\b/);
    expect(under.className).not.toMatch(/\bbg-teal\b/);
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 100000, paidSoFarMinor: 60000, paidCostMinor: 50000, varianceMinor: 10000, costRemainingMinor: 40000, tripElapsedPct: 100,
    });
    div = await dom();
    const over = [...div.querySelectorAll("span")].filter((s) => /over$/.test(s.textContent ?? "")).pop()!;
    expect(over.className).toMatch(/\bbg-destructive\b/);
  });

  it("never frames money per person", async () => {
    const { Card } = await import("@/components/ui/card");
    const tree = await render();
    expect(findElementByType(tree, RouteMapLoader)).not.toBeNull();
    // No Card around the map: the map's own 2px outline + hard shadow is the frame.
    expect(findParent(tree, RouteMapLoader)?.type).not.toBe(Card);
    const div = await dom();
    expect(div.textContent).not.toMatch(/shared pot/i);
    expect(div.textContent).not.toMatch(/per person|each owes|split/i);
    expect(div.innerHTML).not.toMatch(/rounded-2xl border border-border|shadow-soft|hsl\(/);
  });

  it("reads 'Trip cost' and 'of X cost' from one FX source — a foreign cost priced only by the rate table counts in both", async () => {
    const actualBudget = await vi.importActual<typeof import("@/lib/money/budget")>("@/lib/money/budget");
    const actualSpend = await vi.importActual<typeof import("@/lib/money/spend-so-far")>("@/lib/money/spend-so-far");
    const budgetMod = await import("@/lib/money/budget");
    buildBudgetMock.mockImplementation(actualBudget.buildBudget);
    vi.mocked(budgetMod.applyFxRatesToCosts).mockImplementation(actualBudget.applyFxRatesToCosts);
    buildSpendSoFarMock.mockImplementation(actualSpend.buildSpendSoFar);
    costFindManyMock.mockResolvedValue([
      // £100 home-currency cost, paid.
      { id: "c1", costMinor: 10000, paidMinor: 10000, currency: "GBP", rateToHome: null, paidAt: new Date("2026-01-02"), ownerType: "OTHER", ownerId: null, label: "Hotel", category: "OTHER" },
      // €200 with no stored rateToHome — only the trip's rate table prices it (EUR→GBP 0.5 = £100).
      { id: "c2", costMinor: 20000, paidMinor: null, currency: "EUR", rateToHome: null, paidAt: null, ownerType: "OTHER", ownerId: null, label: "Tour", category: "OTHER" },
    ]);
    exchangeRateFindManyMock.mockResolvedValue([{ base: "EUR", quote: "GBP", rate: 0.5 }]);

    const div = await dom();
    const statCard = (label: string) =>
      [...div.querySelectorAll(".text-label")].find((el) => el.textContent === label)!.parentElement!;
    expect(statCard("Trip cost").textContent).toContain("£200.00");
    expect(statCard("Paid so far").textContent).toContain("of £200.00 cost");
  });

  it("renders the kit empty treatment in place of the route map when no stop has dates", async () => {
    stopFindManyMock.mockResolvedValue([]);
    const { EmptyState } = await import("@/components/ui/empty-state");
    const empty = findElementByType(await render(), EmptyState);
    expect(empty).not.toBeNull();
    expect(empty!.props.title).toBe("No stops yet");
  });

  it("reads 99%, not 100%, while money is still owed (TB-09)", async () => {
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 100000, paidSoFarMinor: 99600, paidCostMinor: 99600,
      varianceMinor: -400, costRemainingMinor: 400, tripElapsedPct: 100,
    });
    const div = await dom();
    expect(div.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe("99");
    expect(div.textContent).toContain("99% of");
    expect(div.textContent).not.toContain("100% of");
  });
});

// ---------------------------------------------------------------------------
// Next steps slot
// ---------------------------------------------------------------------------

describe("PhasePast Next steps slot", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    wrappedAt: new Date("2026-01-11T09:00:00Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 0,
      paidSoFarMinor: 0,
      paidCostMinor: 0,
      varianceMinor: 0,
      costRemainingMinor: 0,
      tripElapsedPct: 100,
    });
  });

  it("renders Next steps in the rail after the CTAs on a phone", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePast({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      nextSteps: React.createElement("div", { "data-testid": "next-steps" }),
    });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    const marker = div.querySelector('[data-testid="next-steps"]');
    expect(marker).not.toBeNull();
    expect(marker!.closest("[data-home-aside]")).not.toBeNull();
    expect(marker!.parentElement!.lastElementChild).toBe(marker);
  });
});

function findParent(node: unknown, type: unknown): { type?: unknown } | null {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findParent(n, type);
      if (f) return f;
    }
    return null;
  }
  const el = node as { type?: unknown; props?: { children?: unknown } };
  const kids = ([] as unknown[]).concat(el.props?.children ?? []);
  if (kids.some((k) => k && typeof k === "object" && (k as { type?: unknown }).type === type)) return el;
  return findParent(el.props?.children, type);
}

// ---------------------------------------------------------------------------
// Desktop (lg+) layout — spec D / Task 17: the same wrap-up content as tiles
// on the 12-column grid, the countdown tile reading HOME.
// ---------------------------------------------------------------------------

describe("PhasePast desktop layout (spec D)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    wrappedAt: new Date("2026-01-11T09:00:00Z"),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([
      { id: "rome", name: "Rome", lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 100000, paidTotalMinor: 60000 } });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 100000, paidSoFarMinor: 60000, paidCostMinor: 65000, varianceMinor: -5000, costRemainingMinor: 40000, tripElapsedPct: 100,
    });
    const dates = await import("@/lib/dates");
    vi.mocked(dates.nightsBetween).mockReturnValue(9);
    const money = await import("@/lib/money/money");
    vi.mocked(money.formatMoney).mockImplementation((m: number) => `£${(m / 100).toFixed(2)}`);
  });

  async function desktopDom(cover: Parameters<typeof PhasePast>[0]["cover"] = null) {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, layout: "desktop", cover });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    return div;
  }

  it("leads with the coral countdown tile reading Past / Back home", async () => {
    const div = await desktopDom();
    expect(div.textContent).toContain("Past");
    expect(div.textContent).not.toContain("HOME");
    expect(div.querySelector('[aria-label="Back home"]')).not.toBeNull();
    expect(div.querySelector(".bg-coral")).not.toBeNull();
  });

  it("shows the polaroid when the trip has a cover", async () => {
    const div = await desktopDom({ url: "/api/trips/trip-1/cover?v=k", aspect: 1.5 });
    expect(div.querySelector('[data-testid="polaroid"]')).not.toBeNull();
  });

  it("ends the wrap card where its content ends", async () => {
    const div = await desktopDom();
    const card = [...div.querySelectorAll("h2")].find((h) => h.textContent === "That’s a wrap")!.closest(".gap-4") as HTMLElement;
    expect(card.className).not.toMatch(/\bh-full\b/);
    expect(card.querySelector(".mt-auto")).toBeNull();
  });

  it("renders the existing wrap-up content — no new content — as tiles on the 12-column grid", async () => {
    const div = await desktopDom();
    const grid = div.querySelector(".grid-cols-12")!;
    expect(grid).not.toBeNull();
    // The same three stats, the same "That's a wrap" heading, the same route map + CTAs.
    for (const label of ["Nights", "Trip cost", "Paid so far"]) {
      expect([...div.querySelectorAll(".text-label")].some((el) => el.textContent === label)).toBe(true);
    }
    expect([...div.querySelectorAll("h2")].map((h) => h.textContent)).toContain("That’s a wrap");
    expect(div.textContent).toContain("£1000.00");
    // Every direct cell of the grid spans columns.
    for (const cell of grid.children) expect(cell.className).toMatch(/col-span-\d+/);
    expect(div.querySelector("h1")).toBeNull();
  });

  it("puts Next steps on the desktop grid as a full-width row before the route map", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePast({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      layout: "desktop",
      cover: null,
      nextSteps: React.createElement("div", { "data-testid": "next-steps" }),
    });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    const cell = div.querySelector('[data-testid="next-steps"]')!.parentElement!;
    expect(cell.className).toContain("col-span-12");
    expect(cell.nextElementSibling!.className).toContain("col-span-12");
  });

  it("leaves no Next steps row on the desktop grid when there is nothing to do", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, layout: "desktop", cover: null });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    expect(div.querySelector(".grid-cols-12")!.children).toHaveLength(6);
  });
});

describe("PhasePast before the Trip is wrapped (spec 2027-01-02 §12)", () => {
  const baseTrip = { id: "trip-1", name: "Test Trip", startDate: "2026-01-01", endDate: "2026-01-03", homeCurrency: "GBP", wrappedAt: null };
  const WAITING_SNACKS: Record<string, number> = { "u-viewer": 2, "u-alex": 0, "u-jo": 0 };
  const member = (id: string, name: string) => ({ user: { id, name, image: null } });

  beforeEach(async () => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(4);
    memberFindManyMock.mockResolvedValue([member("u-viewer", "Sam Field"), member("u-alex", "Alex Moss"), member("u-jo", "Jo Reed")]);
    journalEntryFindManyMock.mockResolvedValue([
      { authorId: "u-viewer", date: "2026-01-01" },
      ...["2026-01-01", "2026-01-02"].map((date) => ({ authorId: "u-alex", date })),
      ...["2026-01-01", "2026-01-02", "2026-01-03"].map((date) => ({ authorId: "u-jo", date })),
    ]);
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-03", homeTimezone: null, stops: [] });
    snackCountMock.mockImplementation(async ({ where }: { where: { verdicts: { none: { authorId: string } } } }) =>
      WAITING_SNACKS[where.verdicts.none.authorId]);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, tripElapsedPct: 100,
    });
    const dates = await import("@/lib/dates");
    vi.mocked(dates.nightsBetween).mockReturnValue(2);
  });

  it.each(["phone", "desktop"] as const)("leads the %s layout with the prompt, and no way in", async (layout) => {
    const tree = (await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, layout })) as unknown as { props: { children: unknown[] } };
    const first = tree.props.children[0] as { type: unknown; props: Record<string, unknown> };
    expect(first.type).toBe(WrapPrompt);
    expect(first.props).toMatchObject({ tripId: "trip-1", slug: "trip-1", nights: 2, stops: 0 });
    expect(findElementByType(tree, WrappedWayIn)).toBeNull();
  });

  it("hands it what each Traveller has waiting, the Trip's last day included and the viewer unnamed", async () => {
    const tree = await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip });
    expect(findElementByType(tree, WrapPrompt)!.props.waiting).toEqual([
      { name: null, journalDays: 2, snacks: 2 },
      { name: "Alex", journalDays: 1, snacks: 0 },
    ]);
  });

  it("reads none of it once the Trip is wrapped", async () => {
    await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: { ...baseTrip, wrappedAt: new Date() } });
    expect(memberFindManyMock).not.toHaveBeenCalled();
    expect(journalEntryFindManyMock).not.toHaveBeenCalled();
    expect(tripFindUniqueMock).not.toHaveBeenCalled();
    expect(snackCountMock).not.toHaveBeenCalled();
  });
});

describe("PhasePast — Surprise (CONTEXT.md Surprise, ADR 0051)", () => {
  const baseTrip = { id: "trip-1", name: "Test Trip", startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP", wrappedAt: new Date("2026-01-11T09:00:00Z") };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    journalEntryCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
    buildSpendSoFarMock.mockReturnValue({
      costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, tripElapsedPct: 100,
    });
  });

  it("asks the visibility loader for the viewer before the wave; Items and Accommodation carry their fragment", async () => {
    const { hiddenVisibility, MARKER_WHERE } = await import("@/test/helpers/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(hiddenVisibility({ hiddenStopIds: ["s-hidden"] }));
    await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip });

    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("trip-1", "u-viewer");
    expect(loadSurpriseVisibilityMock.mock.invocationCallOrder[0]).toBeLessThan(itemFindManyMock.mock.invocationCallOrder[0]);
    expect(itemFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1", ...MARKER_WHERE.item });
    expect(accommodationFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1", ...MARKER_WHERE.accommodation });
    // Costs are read whole: money stays in the trip cost (CONTEXT.md Surprise).
    expect(costFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1" });
    expect(JSON.stringify(stopFindManyMock.mock.calls[0][0])).not.toContain("surpriseMarker");
  });

  it("a hidden-owner Cost counts in the trip cost and paid-so-far totals (folded for the Budget)", async () => {
    const { hiddenVisibility, placeholderItem } = await import("@/test/helpers/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(
      hiddenVisibility({ placeholders: [placeholderItem({ id: "i-secret", date: "2026-01-04" })] }),
    );
    costFindManyMock.mockResolvedValue([
      { id: "c-hidden", costMinor: 5000, paidMinor: 5000, currency: "GBP", rateToHome: null, paidAt: null, ownerType: "ITEM", ownerId: "i-secret", label: null, category: "FOOD", settlement: null },
      { id: "c-seen", costMinor: 1000, paidMinor: 0, currency: "GBP", rateToHome: null, paidAt: null, ownerType: "OTHER", ownerId: null, label: null, category: "OTHER", settlement: null },
    ]);
    await PhasePast({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip });
    const budgetInput = buildBudgetMock.mock.calls[0][0];
    expect(budgetInput.costs.map((c: { id: string }) => c.id)).toEqual(["c-hidden", "c-seen"]);
    expect(budgetInput.surpriseOwnerIds).toEqual(["i-secret"]);
    expect(buildSpendSoFarMock.mock.calls[0][0].costs.map((c: { id: string }) => c.id)).toEqual(["c-hidden", "c-seen"]);
  });
});

function findByTestIdIn(node: unknown, id: string): unknown {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findByTestIdIn(n, id);
      if (f) return f;
    }
    return null;
  }
  const el = node as { props?: { children?: unknown; [k: string]: unknown } };
  if (el.props?.["data-testid"] === id) return node;
  return findByTestIdIn(el.props?.children, id);
}

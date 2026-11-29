import { describe, it, expect, vi, beforeEach } from "vitest";
// React import needed for JSX in the reminders-slot test below.
import React from "react";
import { render } from "@testing-library/react";
import { reminderItem } from "@/test/helpers/reminder-item";

vi.mock("@/lib/hop-modes", () => ({ loadHopModes: vi.fn().mockResolvedValue(new Map()) }));

// phase-planning.tsx is a heavy async server component with DB calls.
// We test the desktop grid className via an exported constant so we can assert
// the correct rail width without standing up the full DB/RSC stack.
// We also assert the fork-scoping of every plan-entity where-clause by mocking
// db per-model methods directly (mirrors server/actions/search.test.ts).

const {
  stopFindManyMock,
  stopCountMock,
  transportFindManyMock,
  accommodationFindManyMock,
  itemFindManyMock,
  costFindManyMock,
  exchangeRateFindManyMock,
  chapterFindManyMock,
  chapterCountMock,
  checklistItemCountMock,
  buildBudgetMock,
  getTripProjectionMock,
} = vi.hoisted(() => ({
  stopFindManyMock: vi.fn(),
  stopCountMock: vi.fn(),
  transportFindManyMock: vi.fn(),
  accommodationFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  costFindManyMock: vi.fn(),
  exchangeRateFindManyMock: vi.fn(),
  chapterFindManyMock: vi.fn(),
  chapterCountMock: vi.fn(),
  checklistItemCountMock: vi.fn(),
  buildBudgetMock: vi.fn(),
  getTripProjectionMock: vi.fn(),
}));

// Surprise (ADR 0051): the loader reads through the visibility loader first;
// nothing is hidden unless a test says so.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  loadSurpriseVisibilityMock.mockImplementation(async () => actual.NO_SURPRISES);
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});
vi.mock("@/lib/booking-confirmations-loader", () => ({ loadBookingConfirmationsToAdd: async () => [] }));
vi.mock("@/lib/db", () => ({
  db: {
    stop: { findMany: stopFindManyMock, count: stopCountMock },
    transport: { findMany: transportFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    item: { findMany: itemFindManyMock },
    cost: { findMany: costFindManyMock },
    exchangeRate: { findMany: exchangeRateFindManyMock },
    chapter: { findMany: chapterFindManyMock, count: chapterCountMock },
    checklistItem: { count: checklistItemCountMock },
    flagDismissal: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
// formatDayLabel: Still to book's subtitles (lib/still-to-book.ts) read it.
vi.mock("@/lib/dates", () => ({ daysBetween: vi.fn(), formatDayLabel: vi.fn((s: string) => s) }));
vi.mock("@/lib/trip-phase", () => ({ describePhase: vi.fn() }));
vi.mock("@/lib/flags", () => ({ detectFlags: vi.fn() }));
vi.mock("@/lib/money/budget", () => ({ buildBudget: buildBudgetMock, applyFxRatesToCosts: vi.fn((i: { costs: unknown[] }) => i.costs) }));
vi.mock("@/lib/next-steps", () => ({ buildNextSteps: vi.fn(() => []) }));
vi.mock("@/lib/home-base", () => ({ tripHomeBase: vi.fn(), hasOutboundLeg: vi.fn(), hasReturnLeg: vi.fn() }));
vi.mock("@/server/actions/stops", () => ({}));
vi.mock("@/lib/trip-projection-reads", () => ({ getTripProjection: getTripProjectionMock }));
// The projection is computed from the loader's own rows now (spec 2026-10-06 §C); lib/dates is mocked in this file, so stub it like getTripProjection was.
vi.mock("@/lib/trip-projection", () => ({ computeProjection: vi.fn(() => ({ projectedEnd: null, hardEndDate: null, deadline: null })) }));
vi.mock("@/lib/chapters", () => ({ chapterForStop: vi.fn() }));
vi.mock("@/lib/chapter-colours", () => ({ chapterColourSwatch: vi.fn() }));
vi.mock("@/components/trip/home/countdown-hero", () => ({ CountdownHero: () => null }));
vi.mock("@/components/trip/home/next-steps-card", () => ({ NextStepsCard: () => null }));
vi.mock("@/components/trip/home/budget-glance", () => ({ BudgetGlance: () => null }));
vi.mock("@/components/trip/home/quick-actions", () => ({ QuickActions: () => null }));
vi.mock("@/components/trip/route-map-loader", () => ({ RouteMapLoader: () => null }));
vi.mock("@/components/trip/upcoming-payments-card", () => ({ UpcomingPaymentsCard: () => null }));
// Task 16 (spec H4): the tile grids are wrapped in AnimatedList/AnimatedItem
// for a staggered mount. Real (unmocked) passthroughs here so the tree-walk
// helpers below still find the wrapped elements and the renderToStaticMarkup
// tests still see the forwarded className/data-testid — mirrors the mock in
// app/(app)/trips/page.test.tsx, but forwards props (via ...rest) since this
// file's tests query on data-testid/className.
vi.mock("@/components/ui/animated-list", () => ({
  AnimatedList: ({
    children,
    className,
    // Dropped rather than spread onto the DOM node — it's a boolean prop,
    // not a valid HTML attribute.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    staggerOnMount,
    ...rest
  }: { children?: React.ReactNode; className?: string; staggerOnMount?: boolean } & Record<string, unknown>) => (
    <div className={className} {...rest}>{children}</div>
  ),
  AnimatedItem: ({
    children,
    className,
    as = "div",
  }: {
    children?: React.ReactNode;
    className?: string;
    as?: string;
    index?: number;
  }) => React.createElement(as, { className }, children),
}));

const { PLANNING_DESKTOP_GRID_CLASS, PhasePlanning } = await import("./phase-planning");
const { AnimatedItem } = await import("@/components/ui/animated-list");
const { RouteMapLoader } = await import("@/components/trip/route-map-loader");
const { MapFallback } = await import("@/components/trip/route-map-fallback");
const { UpcomingPaymentsCard } = await import("@/components/trip/upcoming-payments-card");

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

describe("PhasePlanning desktop tile grid (spec E1)", () => {
  it("uses the kit DHome three-column grid, two rows of tiles beside the hero", () => {
    expect(PLANNING_DESKTOP_GRID_CLASS).toBe(
      "grid grid-cols-1 gap-3.5 lg:gap-[18px] lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:items-stretch",
    );
  });
});

describe("PhasePlanning fork-scoped plan queries", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    chapterFindManyMock.mockResolvedValue([]);
    chapterCountMock.mockResolvedValue(0);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  async function renderPlanning(tripOverrides: Partial<typeof baseTrip> = {}) {
    await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: { ...baseTrip, ...tripOverrides },
      today: "2026-01-05",
      phase: "planning",
    });
  }

  it("reads every real-plan Stop once — dated, rough count and plan order all come from it (spec 2026-10-06 §C)", async () => {
    await renderPlanning();
    expect(stopFindManyMock).toHaveBeenCalledTimes(1);
    expect(stopFindManyMock.mock.calls[0][0]).toEqual(expect.objectContaining({ where: { tripId: "trip-1", forkId: null } }));
    expect(stopCountMock).not.toHaveBeenCalled();
    expect(getTripProjectionMock).not.toHaveBeenCalled();
  });

  it("scopes the transports query to the real plan", async () => {
    await renderPlanning();
    expect(transportFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
  });

  it("scopes the accommodations query to the real plan", async () => {
    await renderPlanning();
    expect(accommodationFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
  });

  it("scopes the items query to the real plan", async () => {
    await renderPlanning();
    expect(itemFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
  });

  it("scopes the costs query to the real plan", async () => {
    await renderPlanning();
    expect(costFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
  });

  it("scopes the chapters query and the undated-chapter count to the real plan", async () => {
    await renderPlanning();
    expect(chapterFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
    expect(chapterCountMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
  });

  it("leaves the trip-wide exchange-rate and checklist queries unscoped by forkId", async () => {
    await renderPlanning();
    expect(exchangeRateFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "trip-1" } }),
    );
    expect(checklistItemCountMock).toHaveBeenCalled();
    for (const call of checklistItemCountMock.mock.calls) {
      expect(call[0].where).not.toHaveProperty("forkId");
    }
  });
});

describe("PhasePlanning route map order (ADR 0038)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    chapterFindManyMock.mockResolvedValue([]);
    chapterCountMock.mockResolvedValue(0);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  async function renderPlanning(tripOverrides: Partial<typeof baseTrip> = {}) {
    return PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: { ...baseTrip, ...tripOverrides },
      today: "2026-01-05",
      phase: "planning",
    });
  }

  it("orders the route map's stops chronologically, not by raw sortOrder", async () => {
    // sortOrder says Rome (0) then Florence (1), but Florence's dates come first.
    stopFindManyMock
      .mockResolvedValueOnce([
        {
          id: "rome", name: "Rome", country: "IT", lat: 41.9, lng: 12.5,
          timezone: "Europe/Rome", arriveDate: "2026-01-08", departDate: "2026-01-10", sortOrder: 0,
        },
        {
          id: "florence", name: "Florence", country: "IT", lat: 43.8, lng: 11.3,
          timezone: "Europe/Rome", arriveDate: "2026-01-01", departDate: "2026-01-03", sortOrder: 1,
        },
      ]);

    const tree = await renderPlanning();

    const routeMapEl = findElementByType(tree, RouteMapLoader);
    expect(routeMapEl).not.toBeNull();
    const stops = routeMapEl!.props.stops as Array<{ id: string }>;
    expect(stops.map((s) => s.id)).toEqual(["florence", "rome"]);
    expect(routeMapEl!.props.mountWhen).toBe("phone");
  });
});

describe("PhasePlanning chapter gating (Task 13)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    // Chapters exist in the DB regardless of the toggle — gating hides the
    // presentation, the data stays.
    chapterFindManyMock.mockResolvedValue([
      { id: "c1", name: "Chapter One", colour: "sky", startDate: "2026-01-01", endDate: "2026-01-10" },
    ]);
    chapterCountMock.mockResolvedValue(2);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  async function renderPlanning(tripOverrides: Partial<typeof baseTrip> = {}) {
    await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: { ...baseTrip, ...tripOverrides },
      today: "2026-01-05",
      phase: "planning",
    });
  }

  it("skips both chapter queries when chaptersEnabled is false, and passes no chapters into the budget build", async () => {
    await renderPlanning({ chaptersEnabled: false });
    expect(chapterFindManyMock).not.toHaveBeenCalled();
    expect(chapterCountMock).not.toHaveBeenCalled();
    expect(buildBudgetMock).toHaveBeenCalledWith(
      expect.objectContaining({ chapters: [] }),
    );
  });

  it("runs both chapter queries when chaptersEnabled is true and feeds them into the budget build", async () => {
    await renderPlanning({ chaptersEnabled: true });
    expect(chapterFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
    expect(chapterCountMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ forkId: null }) }),
    );
    expect(buildBudgetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        chapters: [
          expect.objectContaining({ id: "c1", name: "Chapter One" }),
        ],
      }),
    );
  });
});

describe("PhasePlanning upcoming payments mount", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    chapterFindManyMock.mockResolvedValue([]);
    chapterCountMock.mockResolvedValue(0);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  async function renderPlanning(tripOverrides: Partial<typeof baseTrip> = {}) {
    return PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: { ...baseTrip, ...tripOverrides },
      today: "2026-01-05",
      phase: "planning",
    });
  }

  it("mounts UpcomingPaymentsCard in the right rail, fed by unpaid dated costs", async () => {
    costFindManyMock.mockResolvedValue([
      {
        id: "c1",
        costMinor: 1000,
        currency: "GBP",
        paidAt: null,
        dueDate: "2026-01-08",
        ownerType: "OTHER",
        ownerId: null,
        label: "Deposit",
      },
    ]);

    const tree = await renderPlanning();

    const el = findElementByType(tree, UpcomingPaymentsCard);
    expect(el).not.toBeNull();
    expect(el!.props.tripId).toBe("trip-1");
    expect((el!.props.payments as unknown[]).length).toBe(1);
  });

  it("passes an empty payments list through when nothing is unpaid-with-a-due-date", async () => {
    const tree = await renderPlanning();

    const el = findElementByType(tree, UpcomingPaymentsCard);
    expect(el).not.toBeNull();
    expect(el!.props.payments).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Playground kit restyle (Task 10b) — kit DHome.jsx / Home.jsx "Planning"
// ---------------------------------------------------------------------------

describe("PhasePlanning Playground kit restyle (Task 10b)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    chapterFindManyMock.mockResolvedValue([]);
    chapterCountMock.mockResolvedValue(0);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  const render = () =>
    PhasePlanning({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, today: "2025-12-01", phase: "planning" });

  const DATED = [
    { id: "a", name: "Rome", country: "Italy", lat: 41.9, lng: 12.5, timezone: "Europe/Rome", arriveDate: "2026-01-01", departDate: "2026-01-05", sortOrder: 0 },
  ];
  const DRAWABLE = [...DATED, { ...DATED[0], id: "b", lat: 43.8, lng: 11.3, arriveDate: "2026-01-06", departDate: "2026-01-08", sortOrder: 1 }];

  it("leads the tile grid with the countdown hero, the cover tile beside it (kit DHome grid)", async () => {
    const { CountdownHero } = await import("@/components/trip/home/countdown-hero");
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
      cover: <div data-testid="cover-tile" />,
    });
    const g = findByTestId(tree, "planning-desktop-grid")!;
    const kids = ([] as unknown[]).concat(g.props.children).filter(Boolean) as {
      type: unknown;
      props: { children?: unknown };
    }[];
    // Task 16: every tile is now wrapped in an AnimatedItem for the mount stagger.
    expect(kids[0].type).toBe(AnimatedItem);
    expect((kids[0].props.children as { type: unknown }).type).toBe(CountdownHero);
    expect(kids[1].type).toBe(AnimatedItem);
    expect((kids[1].props.children as { props: Record<string, unknown> }).props["data-testid"]).toBe(
      "cover-tile",
    );
  });

  describe("the route map and the cover (no second map on one screen)", () => {
    const coverNode = <div data-testid="cover-tile" />;
    const renderWith = (coverIsPhoto: boolean) =>
      PhasePlanning({
        tripId: "trip-1", userId: "u-viewer", trip: baseTrip, today: "2025-12-01", phase: "planning",
        cover: coverNode, coverIsPhoto,
      });
    const typesInOrder = (node: unknown, out: unknown[] = []): unknown[] => {
      if (node == null || typeof node !== "object") return out;
      if (Array.isArray(node)) {
        node.forEach((n) => typesInOrder(n, out));
        return out;
      }
      const el = node as { type?: unknown; props?: { children?: unknown; [k: string]: unknown } };
      out.push(el.type === "div" && el.props?.["data-testid"] ? el.props["data-testid"] : el.type);
      typesInOrder(el.props?.children, out);
      return out;
    };

    it("with no cover photo and a drawable Stop, the map is the header: no cover tile, one map, before the stat tiles", async () => {
      const { StatTile } = await import("@/components/trip/home/stat-tile");
      stopFindManyMock.mockResolvedValue([...DATED, { ...DATED[0], id: "b", lat: 43.8, lng: 11.3, arriveDate: "2026-01-06", departDate: "2026-01-08", sortOrder: 1 }]);
      const tree = await renderWith(false);
      const order = typesInOrder(tree);
      expect(order).not.toContain("cover-tile");
      expect(order.filter((t) => t === RouteMapLoader)).toHaveLength(1);
      expect(order.indexOf(RouteMapLoader)).toBeLessThan(order.indexOf(StatTile));
      const map = findElementByType(tree, RouteMapLoader)!;
      expect(map.props.mountWhen).toBe("phone");
      expect(map.props.aspect).toBeUndefined();
      expect(map.props.frameClassName).toMatch(/\bh-full\b/);
      const box = findParentOf(tree, RouteMapLoader) as unknown as { props: { className: string } };
      expect(box.props.className).toMatch(/\bh-56\b.*\bw-full\b.*\bsm:h-48\b/);
    });

    it("with a cover photo, the cover stays on top and the map stays in the tile row", async () => {
      stopFindManyMock.mockResolvedValue(DRAWABLE);
      const tree = await renderWith(true);
      const order = typesInOrder(tree);
      expect(order).toContain("cover-tile");
      expect(order.filter((t) => t === RouteMapLoader)).toHaveLength(1);
      expect(order.indexOf("cover-tile")).toBeLessThan(order.indexOf(RouteMapLoader));
      const row = findByTestId(tree, "planning-tile-row")!;
      expect(findElementByType(row, RouteMapLoader)!.props.aspect).toBe("4/3");
    });

    it("with no cover photo and a map that cannot draw (one located Stop, or Stops with no coordinates), the generated cover stays", async () => {
      const stop = (id: string, lat: number | null, lng: number | null, n: number) =>
        ({ id, name: id, country: "IT", lat, lng, timezone: "Europe/Rome", arriveDate: `2026-01-0${n}`, departDate: `2026-01-0${n + 1}`, sortOrder: n });
      for (const stops of [
        [stop("a", 41.9, 12.5, 1)],
        [stop("a", null, null, 1), stop("b", null, null, 3)],
        [stop("a", 41.9, 12.5, 1), stop("b", null, null, 3)],
      ]) {
        stopFindManyMock.mockResolvedValue(stops);
        const tree = await renderWith(false);
        expect(typesInOrder(tree)).toContain("cover-tile");
        const row = findByTestId(tree, "planning-tile-row");
        expect(findElementByType(row, RouteMapLoader)).toBeNull();
        const card = findElementByType(row, MapFallback)!;
        expect(card.props.stops).toHaveLength(stops.length);
        expect((findParentOf(row, MapFallback) as unknown as { props: { className: string } }).props.className).toBe("lg:hidden");
      }
    });

    it("the header box holds whatever the map shows, so a fallback list cannot spill onto the tiles below", async () => {
      stopFindManyMock.mockResolvedValue([...DATED, { ...DATED[0], id: "b", lat: 43.8, lng: 11.3, arriveDate: "2026-01-06", departDate: "2026-01-08", sortOrder: 1 }]);
      const box = findParentOf(await renderWith(false), RouteMapLoader) as unknown as { props: { className: string } };
      expect(box.props.className).toContain("[&_[data-map-fallback]]:max-h-full");
      expect(box.props.className).toContain("[&_[data-map-fallback]]:overflow-y-auto");
    });

    it("with no cover photo and nothing to draw, the generated cover shows and there is no map", async () => {
      const tree = await renderWith(false);
      const order = typesInOrder(tree);
      expect(order).toContain("cover-tile");
      expect(order).not.toContain(RouteMapLoader);
    });
  });

  it("wraps the desktop tile grid and the tile row in AnimatedList with staggerOnMount (spec H4)", async () => {
    const { AnimatedList } = await import("@/components/ui/animated-list");
    const tree = await render();
    const grid = findByTestId(tree, "planning-desktop-grid")!;
    const row = findByTestId(tree, "planning-tile-row")!;
    expect((grid as unknown as { type: unknown }).type).toBe(AnimatedList);
    expect((grid.props as Record<string, unknown>).staggerOnMount).toBe(true);
    expect((row as unknown as { type: unknown }).type).toBe(AnimatedList);
    expect((row.props as Record<string, unknown>).staggerOnMount).toBe(true);
  });

  it("shows the offline line under the hero in Final prep only", async () => {
    const { OfflineLine } = await import("@/components/trip/home/offline-line");
    const finalPrep = await PhasePlanning({ tripId: "trip-1", userId: "u-viewer", trip: baseTrip, today: "2025-12-30", phase: "final-prep" });
    const line = findElementByType(finalPrep, OfflineLine);
    expect(line?.props.tripId).toBe("trip-1");
    expect(line?.props.settingsHref).toBe("/trips/trip-1/settings#offline");
    expect(findElementByType(await render(), OfflineLine)).toBeNull();
  });

  it("renders three StatTiles beside the hero: Cost so far, Next payment, Reminders", async () => {
    const { StatTile } = await import("@/components/trip/home/stat-tile");
    const tree = await render();
    const g = findByTestId(tree, "planning-desktop-grid")!;
    const tiles = findAllByType(g, StatTile);
    expect(tiles.map((t) => t.props.label)).toEqual(["Cost so far", "Next payment", "Reminders"]);
  });

  it("feeds the stat tiles from the data the home already loads (budget, upcoming payments, reminders)", async () => {
    const { StatTile } = await import("@/components/trip/home/stat-tile");
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 120000, paidTotalMinor: 30000 } });
    costFindManyMock.mockResolvedValue([
      {
        id: "c1", costMinor: 5000, currency: "GBP", paidAt: null, dueDate: "2025-12-08",
        ownerType: "OTHER", ownerId: null, label: "Deposit",
      },
    ]);
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
      reminderItems: [
        reminderItem({ id: "r1", title: "Book the ferry", date: "2025-12-03", stopId: null, stopName: null }),
        reminderItem({ id: "r2", title: "Renew passport", date: "2025-12-09", stopId: null, stopName: null }),
      ],
    });
    const { renderToStaticMarkup } = await import("react-dom/server");
    const [cost, next, rem] = findAllByType(tree, StatTile);
    const html = (el: unknown) => renderToStaticMarkup(el as Parameters<typeof renderToStaticMarkup>[0]);
    expect(html(cost)).toMatch(/1,200|1\.2k/);
    expect(html(next)).toContain("Deposit");
    expect(html(rem)).toContain(">2<");
    expect(html(rem)).toContain("Book the ferry");
  });

  it("shows the cost tile's money under 1,000 with its cents", async () => {
    const { StatTile } = await import("@/components/trip/home/stat-tile");
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 95050, paidTotalMinor: 12050 } });
    costFindManyMock.mockResolvedValue([]);
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
      reminderItems: [],
    });
    const { renderToStaticMarkup } = await import("react-dom/server");
    const [cost] = findAllByType(tree, StatTile);
    const html = renderToStaticMarkup(cost as Parameters<typeof renderToStaticMarkup>[0]);
    expect(html).toContain("950.50");
    expect(html).toContain("120.50");
  });

  it.each([
    ["USD", "(USD 150.00)"],
    ["EUR", "(€"],
  ])("shows a %s Next payment as the Home amount with the original in brackets", async (currency, expected) => {
    const { StatTile } = await import("@/components/trip/home/stat-tile");
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 120000, paidTotalMinor: 30000 } });
    costFindManyMock.mockResolvedValue([
      {
        id: "c1", costMinor: 15000, currency, rateToHome: 1.65, paidAt: null, dueDate: "2025-12-08",
        ownerType: "OTHER", ownerId: null, label: "Deposit",
      },
    ]);
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: { ...baseTrip, homeCurrency: "AUD" },
      today: "2025-12-01",
      phase: "planning",
      reminderItems: [],
    });
    const { renderToStaticMarkup } = await import("react-dom/server");
    const [, next] = findAllByType(tree, StatTile);
    const html = renderToStaticMarkup(next as Parameters<typeof renderToStaticMarkup>[0]).replace(/\u00a0/g, " ");
    expect(html).toContain(expected);
    expect(html).toContain("$247.50 (");
  });

  it("draws the home map at a 4/3 tile aspect, not a fixed full-width height", async () => {
    stopFindManyMock.mockImplementation((args: { select?: { lat?: boolean } }) =>
      Promise.resolve(args.select?.lat ? DRAWABLE : [{ id: "a", name: "Rome", sortOrder: 0 }]),
    );
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer", trip: baseTrip, today: "2025-12-01", phase: "planning", coverIsPhoto: true,
    });
    const map = findElementByType(tree, RouteMapLoader);
    expect(map).not.toBeNull();
    expect(map!.props.aspect).toBe("4/3");
    expect(map!.props.height).toBeUndefined();
  });

  // Spec 2026-10-17 R2: Still to book sits in the phone tile row, after Next steps.
  const stillToBookHeading = async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await render();
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    const row = div.querySelector('[data-testid="planning-tile-row"]')!;
    return [...row.querySelectorAll("h2")].find((h) => /still to book/i.test(h.textContent ?? "")) ?? null;
  };

  it("lists what's still to book in the tile row, linked to its day", async () => {
    itemFindManyMock.mockResolvedValue([
      { id: "i1", title: "Lodge tour", stopId: "s1", category: "ACTIVITY", date: "2026-07-02", startTime: null, endTime: null, lat: null, lng: null, bookingState: "TO_BOOK", bookBy: null },
    ]);
    const heading = await stillToBookHeading();
    expect(heading).not.toBeNull();
    const link = heading!.closest("div.p-4")!.querySelector("a")!;
    expect(link.textContent).toContain("Lodge tour");
    expect(link.getAttribute("href")).toBe("/trips/trip-1/day/2026-07-02");
  });

  it("leaves Still to book out when nothing is To book", async () => {
    itemFindManyMock.mockResolvedValue([
      { id: "i1", title: "Walk", stopId: "s1", category: "ACTIVITY", date: "2026-07-02", startTime: null, endTime: null, lat: null, lng: null, bookingState: "NONE", bookBy: null },
    ]);
    expect(await stillToBookHeading()).toBeNull();
  });

  it("keeps the phone order: cover, hero, route, next steps, money, actions, reminders", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { NextStepsCard } = await import("@/components/trip/home/next-steps-card");
    const { BudgetGlance } = await import("@/components/trip/home/budget-glance");
    const { QuickActions } = await import("@/components/trip/home/quick-actions");
    const { CountdownHero } = await import("@/components/trip/home/countdown-hero");
    stopFindManyMock.mockImplementation((args: { select?: { lat?: boolean } }) =>
      Promise.resolve(args.select?.lat ? DRAWABLE : [{ id: "a", name: "Rome", sortOrder: 0 }]),
    );
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
      cover: <div data-testid="cover-tile" />,
      coverIsPhoto: true,
      reminders: <div data-testid="reminders" />,
    });
    // Visible-on-phone order = DOM order minus the lg-only stat tiles.
    const order = flattenTypes(tree);
    const idx = (t: unknown) => order.indexOf(t);
    // DOM order is hero, cover (the lg grid order); the cover's grid item
    // carries -order-1 below lg so a phone shows it above the hero.
    expect(idx(CountdownHero)).toBeLessThan(idx("cover-tile"));
    expect(idx("cover-tile")).toBeLessThan(idx(RouteMapLoader));
    expect(idx(RouteMapLoader)).toBeLessThan(idx(NextStepsCard));
    expect(idx(NextStepsCard)).toBeLessThan(idx(BudgetGlance));
    expect(idx(BudgetGlance)).toBeLessThan(idx(QuickActions));
    expect(idx(QuickActions)).toBeLessThan(idx("reminders"));
    // The stat tiles are the desktop's money; on a phone the money cards keep their slot.
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    for (const tile of Array.from(div.querySelectorAll("[data-stat-tile]"))) {
      expect(tile.className).toMatch(/(^|\s)hidden(\s|$)/);
      expect(tile.className.split(/\s+/)).toContain("lg:flex");
      expect(tile.className).not.toContain("lg:block");
    }
    expect(div.querySelector("[data-home-money]")!.className).toContain("lg:hidden");
  });

  it("puts the cover band above the hero on a phone and back in grid order at lg", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
      cover: <div data-testid="cover-tile" />,
    });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    const grid = div.querySelector('[data-testid="planning-desktop-grid"]')!;
    const coverItem = div.querySelector('[data-testid="cover-tile"]')!.parentElement!;
    expect(coverItem.parentElement).toBe(grid);
    const classes = coverItem.className.split(/\s+/);
    expect(classes).toContain("-order-1");
    expect(classes).toContain("lg:order-none");
  });

  it("adds coverClassName to the cover's grid item, so the page can hide the whole cell below sm (spec 2026-10-05 §I)", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
      cover: <div data-testid="cover-tile" />,
      coverClassName: "max-sm:hidden",
    });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    const classes = div.querySelector('[data-testid="cover-tile"]')!.parentElement!.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["-order-1", "lg:order-none", "max-sm:hidden"]));
  });

  it("renders the route map bare — it draws its own kit frame, so no Card doubles the outline", async () => {
    stopFindManyMock.mockImplementation((args: { select?: { lat?: boolean } }) =>
      Promise.resolve(args.select?.lat ? DRAWABLE : [{ id: "a", name: "Rome", sortOrder: 0 }]),
    );
    const { Card } = await import("@/components/ui/card");
    const tree = await render();
    expect(findElementByType(tree, RouteMapLoader)).not.toBeNull();
    const parent = findParentOf(tree, RouteMapLoader);
    expect(parent?.type).not.toBe(Card);
  });

  it("renders the kit empty treatment in place of the route map when no stop has dates", async () => {
    const { EmptyState } = await import("@/components/ui/empty-state");
    const empty = findElementByType(await render(), EmptyState);
    expect(empty).not.toBeNull();
    expect(empty!.props.title).toBe("No stops yet");
    expect(findElementByType(await render(), RouteMapLoader)).toBeNull();
  });

  it("never frames money per person", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup((await render()) as Parameters<typeof renderToStaticMarkup>[0]);
    expect(html).not.toMatch(/shared pot/i);
    expect(html).not.toMatch(/per person|each owes|split/i);
  });
});

// ---------------------------------------------------------------------------
// Reminders slot (Task 5 — LA-029/045)
// ---------------------------------------------------------------------------

describe("PhasePlanning reminders slot (LA-029/045)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    chapterFindManyMock.mockResolvedValue([]);
    chapterCountMock.mockResolvedValue(0);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  it("renders the Reminders card last, full width below the tile grids (spec E1)", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2026-01-05",
      phase: "planning",
      reminders: <div data-testid="reminders" />,
    });
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(tree as Parameters<typeof renderToStaticMarkup>[0]);
    const marker = div.querySelector('[data-testid="reminders"]');
    expect(marker).not.toBeNull();
    expect(marker!.closest("[data-testid='planning-desktop-grid']")).toBeNull();
    expect(marker!.closest("[data-testid='planning-tile-row']")).toBeNull();
    expect(marker!.parentElement!.lastElementChild).toBe(marker);
  });
});

function findByTestId(node: unknown, id: string): { props: Record<string, unknown> } | null {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findByTestId(n, id);
      if (f) return f;
    }
    return null;
  }
  const el = node as { props?: Record<string, unknown> };
  if (el.props?.["data-testid"] === id) return el as { props: Record<string, unknown> };
  return findByTestId(el.props?.children, id);
}

/** The nearest element whose direct children include an element of `type`. */
function findParentOf(node: unknown, type: unknown): { type?: unknown } | null {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findParentOf(n, type);
      if (f) return f;
    }
    return null;
  }
  const el = node as { type?: unknown; props?: { children?: unknown } };
  const kids = ([] as unknown[]).concat(el.props?.children ?? []);
  if (kids.some((k) => k && typeof k === "object" && (k as { type?: unknown }).type === type)) return el;
  return findParentOf(el.props?.children, type);
}

function findAllByType(node: unknown, type: unknown): { props: Record<string, unknown> }[] {
  if (node == null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((n) => findAllByType(n, type));
  const el = node as { type?: unknown; props?: { children?: unknown } };
  if (el.type === type) return [node as { props: Record<string, unknown> }];
  return findAllByType(el.props?.children, type);
}

/** Depth-first element order: component types, plus data-testid markers. */
function flattenTypes(node: unknown): unknown[] {
  if (node == null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(flattenTypes);
  const el = node as { type?: unknown; props?: Record<string, unknown> };
  const self: unknown[] = [];
  if (typeof el.type === "function" || (typeof el.type === "object" && el.type !== null)) self.push(el.type);
  const tid = el.props?.["data-testid"];
  if (typeof tid === "string") self.push(tid);
  return [...self, ...flattenTypes(el.props?.children)];
}

// ---------------------------------------------------------------------------
// Grid-item classes stay on the animated wrapper (Task 16 fix — review found
// that AnimatedItem is now the *actual* CSS grid item, so any row-span/
// col-span/hidden class that used to live on the tile's own root element has
// no effect there anymore; it has to be repeated on the AnimatedItem).
// ---------------------------------------------------------------------------

describe("PhasePlanning grid-item classes stay on the animated wrapper (Task 16 fix)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: null,
    roundTrip: false,
    chaptersEnabled: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    stopCountMock.mockResolvedValue(0);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    chapterFindManyMock.mockResolvedValue([]);
    chapterCountMock.mockResolvedValue(0);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  // No `cover` passed, so the desktop grid's direct children are, in order:
  // [hero, stat-tile, stat-tile, stat-tile].
  async function renderGrid() {
    const tree = await PhasePlanning({
      tripId: "trip-1", userId: "u-viewer",
      trip: baseTrip,
      today: "2025-12-01",
      phase: "planning",
    });
    return render(tree as React.ReactElement);
  }

  it("keeps lg:row-span-2 on the hero's direct grid-item element, not a nested descendant", async () => {
    const { container } = await renderGrid();
    const grid = container.querySelector('[data-testid="planning-desktop-grid"]') as HTMLElement;
    const heroItem = grid.children[0] as HTMLElement;
    expect(heroItem.className).toContain("lg:row-span-2");
  });

  it("keeps hidden + lg:flex on each stat tile's direct grid-item element", async () => {
    const { container } = await renderGrid();
    const grid = container.querySelector('[data-testid="planning-desktop-grid"]') as HTMLElement;
    const statItems = Array.from(grid.children).slice(1) as HTMLElement[];
    expect(statItems).toHaveLength(3);
    for (const item of statItems) {
      expect(item.className.split(/\s+/)).toContain("hidden");
      expect(item.className.split(/\s+/)).toContain("lg:flex");
    }
  });

  it("keeps lg:hidden on the money tile's direct grid-item element in the tile row", async () => {
    const { container } = await renderGrid();
    const row = container.querySelector('[data-testid="planning-tile-row"]') as HTMLElement;
    // route, next-steps, money, actions — money is index 2.
    const moneyItem = row.children[2] as HTMLElement;
    expect(moneyItem.className.split(/\s+/)).toContain("lg:hidden");
  });
});

describe("PhasePlanning — Surprise (CONTEXT.md Surprise, ADR 0051)", () => {
  const baseTrip = {
    id: "trip-1",
    name: "Test Trip",
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    homeCurrency: "GBP",
    drivingWindingFactor: 1.3,
    drivingAvgSpeedKph: 80,
    homeName: null,
    homeLat: null,
    homeLng: null,
    homeCountryCode: null,
    homeTimezone: "Europe/London",
    roundTrip: false,
    chaptersEnabled: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    exchangeRateFindManyMock.mockResolvedValue([]);
    checklistItemCountMock.mockResolvedValue(0);
    buildBudgetMock.mockReturnValue({ grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } });
  });

  const run = (userId = "u-viewer") =>
    PhasePlanning({ tripId: "trip-1", userId, trip: baseTrip, today: "2026-01-05", phase: "planning" });

  it("asks the visibility loader for the viewer before the wave, and keeps hidden Items and Accommodation in the database", async () => {
    const { hiddenVisibility, MARKER_WHERE } = await import("@/test/helpers/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(hiddenVisibility({ hiddenStopIds: ["s-hidden"] }));
    await run();
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("trip-1", "u-viewer");
    expect(loadSurpriseVisibilityMock.mock.invocationCallOrder[0]).toBeLessThan(itemFindManyMock.mock.invocationCallOrder[0]);
    expect(itemFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1", forkId: null, ...MARKER_WHERE.item });
    expect(accommodationFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1", forkId: null, ...MARKER_WHERE.accommodation });
    // Costs are read whole: money stays in the totals (CONTEXT.md Surprise).
    expect(costFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1", forkId: null });
    // The Stop's outside (name, dates) stays: Stops and Transport are read whole.
    expect(JSON.stringify(stopFindManyMock.mock.calls[0][0])).not.toContain("surpriseMarker");
    expect(JSON.stringify(transportFindManyMock.mock.calls[0][0])).not.toContain("surpriseMarker");
  });

  it("a hidden-owner Cost counts in the Trip cost total but is not an upcoming payment line", async () => {
    const { hiddenVisibility, placeholderItem } = await import("@/test/helpers/surprise-visibility");
    const budgetMod = await import("@/lib/money/budget");
    vi.mocked(budgetMod.applyFxRatesToCosts).mockImplementation(((i: { costs: unknown[] }) => i.costs) as never);
    loadSurpriseVisibilityMock.mockResolvedValueOnce(
      hiddenVisibility({ placeholders: [placeholderItem({ id: "i-secret", date: "2026-01-04" })] }),
    );
    costFindManyMock.mockResolvedValue([
      { id: "c-hidden", costMinor: 5000, paidMinor: 0, currency: "GBP", rateToHome: null, paidAt: null, dueDate: "2026-01-08", ownerType: "ITEM", ownerId: "i-secret", label: "Dinner deposit", category: "FOOD", settlement: null },
      { id: "c-seen", costMinor: 1000, paidMinor: 0, currency: "GBP", rateToHome: null, paidAt: null, dueDate: "2026-01-08", ownerType: "OTHER", ownerId: null, label: "Deposit", category: "OTHER", settlement: null },
    ]);
    const tree = await run();
    const budgetInput = buildBudgetMock.mock.calls[0][0];
    expect(budgetInput.costs.map((c: { id: string }) => c.id)).toEqual(["c-hidden", "c-seen"]);
    expect(budgetInput.surpriseOwnerIds).toEqual(["i-secret"]);
    const el = findElementByType(tree, UpcomingPaymentsCard);
    expect((el!.props.payments as { costId?: string; id?: string; label?: string }[]).map((p) => p.label)).toEqual(["Deposit"]);
    vi.mocked(budgetMod.applyFxRatesToCosts).mockReset();
  });

  it("hands the hidden Stops to the Flags, so a hidden Stop raises nothing about its inside", async () => {
    const { hiddenVisibility } = await import("@/test/helpers/surprise-visibility");
    const { detectFlags } = await import("@/lib/flags");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(hiddenVisibility({ hiddenStopIds: ["s-hidden"] }));
    await run();
    expect(vi.mocked(detectFlags)).toHaveBeenCalledWith(expect.objectContaining({ hiddenStopIds: ["s-hidden"] }));
  });

  it("TB-01: the Trip's homeTimezone reaches detectFlags, so the Home nudge and the Flags list never drift apart", async () => {
    const { detectFlags } = await import("@/lib/flags");
    await run();
    expect(vi.mocked(detectFlags)).toHaveBeenCalledWith(expect.objectContaining({ homeTimezone: "Europe/London" }));
  });

  it("a hidden real-plan Item keeps its slot as a placeholder for the Flags; a Fork's placeholder does not", async () => {
    const { hiddenVisibility, placeholderItem } = await import("@/test/helpers/surprise-visibility");
    const { detectFlags } = await import("@/lib/flags");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(
      hiddenVisibility({
        placeholders: [
          placeholderItem({ id: "i-real", date: "2026-01-04", startTime: "19:30", stopId: "s1" }),
          placeholderItem({ id: "i-fork", forkId: "f1", date: "2026-01-04" }),
          placeholderItem({ id: "i-undated" }),
        ],
      }),
    );
    await run();
    const items = vi.mocked(detectFlags).mock.calls[0][0].items;
    expect(items).toEqual([
      expect.objectContaining({ id: "i-real", title: "Surprise", date: "2026-01-04", startTime: "19:30", stopId: "s1" }),
    ]);
  });

  it("nudges the planner to reveal their Stop on its arrive date, and their Item on its day", async () => {
    const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
    const { buildNextSteps } = await import("@/lib/next-steps");
    const mine = { plannerId: "u-viewer", plannerName: "Me", forIds: ["u-other"], forNames: ["O"], youAreSurprised: false };
    const vis = {
      ...NO_SURPRISES,
      views: {
        stops: new Map([["s-due", mine], ["s-ahead", mine]]),
        items: new Map([["i-due", mine]]),
      },
    };
    loadSurpriseVisibilityMock.mockResolvedValueOnce(vis).mockResolvedValueOnce(vis);
    stopFindManyMock.mockResolvedValue([
      { id: "s-due", name: "Paris", country: null, countryCode: null, lat: null, lng: null, timezone: "UTC", arriveDate: "2026-01-05", departDate: "2026-01-07", sortOrder: 0, nights: 2, pinned: false },
      { id: "s-ahead", name: "Rome", country: null, countryCode: null, lat: null, lng: null, timezone: "UTC", arriveDate: "2026-01-07", departDate: "2026-01-09", sortOrder: 1, nights: 2, pinned: false },
    ]);
    itemFindManyMock.mockResolvedValue([
      { id: "i-due", title: "Dinner", stopId: "s-ahead", category: "FOOD", date: "2026-01-04", startTime: null, endTime: null, lat: null, lng: null },
    ]);

    await run("u-viewer");
    expect(vi.mocked(buildNextSteps).mock.calls[0][0].nudges.surprisesToReveal).toEqual([
      { id: "s-due", kind: "STOP", label: "Paris", stopId: "s-due" },
      { id: "i-due", kind: "ITEM", label: "Dinner", stopId: "s-ahead" },
    ]);

    // Anyone else reading the same Home is not nudged.
    vi.mocked(buildNextSteps).mockClear();
    await run("u-other");
    expect(vi.mocked(buildNextSteps).mock.calls[0][0].nudges.surprisesToReveal).toEqual([]);
  });
});

import { describe, it, expect, vi, beforeEach, onTestFinished } from "vitest";

// phase-travelling.tsx is a heavy async server component with DB calls.
// We test the desktop grid className via an exported constant so we can assert
// the correct rail width and two-col wrapper without standing up the full DB/RSC stack.
// We also assert the scoping of every plan-entity where-clause by mocking
// db per-model methods directly (mirrors server/actions/search.test.ts).

const {
  tripFindUniqueMock,
  stopFindManyMock,
  itemFindManyMock,
  transportFindManyMock,
  accommodationFindManyMock,
  costFindManyMock,
  reminderFindManyMock,
  attachmentFindManyMock,
  dayTitleFindManyMock,
  buildItineraryMock,
  pickDayPlanMock,
  isFreeFormDayMock,
  dayIdeasWishlistMock,
  loadTodaysJournalMock,
} = vi.hoisted(() => ({
  tripFindUniqueMock: vi.fn(),
  stopFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  transportFindManyMock: vi.fn(),
  accommodationFindManyMock: vi.fn(),
  costFindManyMock: vi.fn(),
  reminderFindManyMock: vi.fn(),
  attachmentFindManyMock: vi.fn(),
  // Default: no Day titles — only overridden by the test that exercises them.
  dayTitleFindManyMock: vi.fn().mockResolvedValue([]),
  buildItineraryMock: vi.fn(),
  pickDayPlanMock: vi.fn(),
  isFreeFormDayMock: vi.fn().mockReturnValue(false),
  dayIdeasWishlistMock: vi.fn().mockReturnValue([]),
  // Today's journal (Task 7 / spec K) — heavy client component tree (pulls
  // in the "use server" journal/attachments actions and, through them,
  // Better Auth) mocked out entirely; only exercised when a test passes
  // `userId` and asserts on `data-testid="todays-journal"`.
  loadTodaysJournalMock: vi.fn().mockResolvedValue({ mine: null, minePhoto: null, others: [] }),
}));

// Passes through unless a test hands the Phase its own extras promise.
const extrasOverride = vi.hoisted(() => ({ current: null as null | (() => Promise<never>) }));
vi.mock("@/lib/travelling-home-loader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/travelling-home-loader")>();
  return {
    ...actual,
    loadTravellingExtras: (...args: Parameters<typeof actual.loadTravellingExtras>) => (extrasOverride.current ? extrasOverride.current() : actual.loadTravellingExtras(...args)),
  };
});

// Surprise (ADR 0051): the loader reads through the visibility loader first;
// nothing is hidden unless a test says so.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));

// Records the Timeline's props (it renders nothing here).
type TimelineProps = { todayISO?: string; day: { dateISO: string }; editor?: { readFirst: boolean; transports: Record<string, { fromStopName?: string | null; toStopName?: string | null }>; items: Record<string, unknown>; costsByOwner: Record<string, unknown> } };
const { timelineMock } = vi.hoisted(() => ({ timelineMock: vi.fn<(props: TimelineProps) => null>(() => null) }));
// React's cache() is a no-op outside a server render. This stand-in shares a call still in flight, as one request would, so a test that renders twice still reads afresh.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
    const inFlight = new Map<string, R>();
    return (...args: A): R => {
      const key = JSON.stringify(args);
      const shared = inFlight.get(key);
      if (shared) return shared;
      const result = fn(...args);
      if (result instanceof Promise) {
        const drop = () => { inFlight.delete(key); };
        inFlight.set(key, result);
        result.then(drop, drop);
      }
      return result;
    };
  },
}));

vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  loadSurpriseVisibilityMock.mockImplementation(async () => actual.NO_SURPRISES);
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});
vi.mock("@/lib/db", () => ({
  db: {
    trip: { findUnique: tripFindUniqueMock },
    stop: { findMany: stopFindManyMock },
    item: { findMany: itemFindManyMock },
    transport: { findMany: transportFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    cost: { findMany: costFindManyMock },
    exchangeRate: { findMany: async () => [] },
    reminder: { findMany: reminderFindManyMock },
    attachment: { findMany: attachmentFindManyMock },
    dayTitle: { findMany: dayTitleFindManyMock },
    flagDismissal: { findMany: async () => [] },
  },
}));
// tripSlugFor reads through readTripShell (whose module pulls in server
// actions and auth); stub it as phase-past.test.tsx does.
const { tripTodayISOMock } = vi.hoisted(() => ({ tripTodayISOMock: vi.fn() }));
vi.mock("@/lib/trip-today", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/trip-today")>();
  tripTodayISOMock.mockImplementation(actual.tripTodayISO);
  return { ...actual, tripTodayISO: tripTodayISOMock };
});
vi.mock("@/lib/holidays/trip-days", () => ({ loadHolidayLines: async () => new Map() }));
const { dayWeatherMock } = vi.hoisted(() => ({ dayWeatherMock: vi.fn<(props: unknown) => null>(() => null) }));
vi.mock("@/components/trip/day/day-weather", () => ({ DayWeather: dayWeatherMock }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
vi.mock("@/components/trip/home/offline-line", () => ({
  OfflineLine: (p: { variant?: string }) => React.createElement("span", { "data-testid": "offline-line", "data-variant": p.variant ?? "full" }),
}));
// Keep the real `daysBetween` — lib/money/upcoming-payments.ts (exercised for real,
// not mocked) depends on it to compute daysUntil for the upcoming-payments card.
vi.mock("@/lib/dates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dates")>();
  return { ...actual, todayISO: vi.fn(), formatLongDate: vi.fn(), dayNumberInTrip: vi.fn() };
});
vi.mock("@/lib/itinerary", async (importOriginal) => {
  // Keep the real dayHasEntries — the one "anything to show?" check shared
  // with Timeline, so the empty branch here can't drift from Timeline's.
  const actual = await importOriginal<typeof import("@/lib/itinerary")>();
  return {
    buildItinerary: buildItineraryMock,
    effectiveTodayISO: vi.fn(actual.effectiveTodayISO),
    pickDayPlan: pickDayPlanMock,
    isFreeFormDay: isFreeFormDayMock,
    dayHasEntries: actual.dayHasEntries,
    countsTowardDay: actual.countsTowardDay,
    stopForDate: actual.stopForDate,
  };
});
vi.mock("@/lib/day-map", () => ({ buildDayMapModel: vi.fn(), buildItemDirections: vi.fn(), withDayMapHops: (m: unknown) => m, resolvedPlanHops: () => [], resolvedStartHop: () => null }));
vi.mock("@/lib/travel-times/read", () => ({ loadTravelLookupFor: async () => new Map() }));
vi.mock("@/lib/nearby", () => ({ nearbyWishlistItems: vi.fn(), dayIdeasWishlist: dayIdeasWishlistMock }));
vi.mock("@/lib/money/spend-so-far", () => ({ buildSpendSoFar: vi.fn() }));
vi.mock("@/lib/transport", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/transport")>()) }));
vi.mock("@/lib/time-display", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/time-display")>()),
  zoneLabel: vi.fn(),
}));
vi.mock("@/lib/plan-scope", () => ({ WISHLIST_IDEA_WHERE: {}, THINGS_TO_DO_WHERE: {} }));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("next/link", () => ({ useLinkStatus: () => ({ pending: false }), default: ({ children }: { children: React.ReactNode }) => children }));
const emptyStateMock = vi.hoisted(() => vi.fn<(props: { title: string }) => null>(() => null));
vi.mock("@/components/ui/empty-state", () => ({ EmptyState: emptyStateMock }));
vi.mock("@/components/trip/timeline", () => ({ Timeline: (p: TimelineProps) => timelineMock(p) }));
vi.mock("@/components/trip/day-map-panel", () => ({
  DayMapPanel: ({ mountWhen }: { mountWhen?: unknown }) => <div data-testid="day-map-tile" data-mount-when={String(mountWhen)} />,
}));
// The desktop countdown tile's polaroid/uploader pull in next/image and the
// cover-upload action — out of scope here.
vi.mock("@/components/trip/home/desktop/countdown-polaroid", () => ({
  CountdownPolaroid: () => <div data-testid="polaroid" />,
  AddCoverPhotoButton: () => null,
}));
vi.mock("@/components/trip/nearby-wishlist", () => ({ NearbyWishlist: () => null }));
vi.mock("@/components/trip/day-ideas", () => ({ DayIdeas: () => null }));
vi.mock("@/components/trip/whats-around-sheet", () => ({
  WhatsAroundSheet: ({ allowNearMe }: { allowNearMe: boolean }) => <i data-testid="whats-around" data-near-me={String(allowNearMe)} />,
}));
vi.mock("@/components/trip/day-entry-link", () => ({ DayEntryLink: (p: { children: React.ReactNode }) => <button type="button">{p.children}</button> }));
vi.mock("@/components/trip/map-link", () => ({ MapLink: () => null }));
vi.mock("@/components/trip/spend-so-far-card", () => ({ SpendSoFarCard: () => <p>Paid so far</p> }));
vi.mock("@/components/trip/attachment-links", () => ({ AttachmentLinks: () => null }));
vi.mock("@/lib/journal-loader", () => ({ loadTodaysJournal: loadTodaysJournalMock }));
vi.mock("@/components/trip/todays-journal", () => ({
  TodaysJournal: ({ headingLevel }: { headingLevel?: number }) => (
    <div data-testid="todays-journal" data-heading-level={headingLevel ?? 3} />
  ),
}));
const { countSnacksWaitingMock, todaysSnacksMock } = vi.hoisted(() => ({ countSnacksWaitingMock: vi.fn(), todaysSnacksMock: vi.fn() }));
vi.mock("@/lib/snack-loader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/snack-loader")>()),
  countSnacksWaiting: countSnacksWaitingMock,
}));
vi.mock("@/components/trip/todays-snacks", () => ({
  TodaysSnacks: (props: { waiting: number; stopOptions: unknown[] }) => {
    todaysSnacksMock(props);
    return <div data-testid="todays-snacks" data-waiting={props.waiting} />;
  },
}));
const todaysJournalSnacksMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/trip/home/todays-journal-snacks", () => ({
  TodaysJournalSnacks: (props: { waiting: number }) => {
    todaysJournalSnacksMock(props);
    return <div data-testid="todays-journal-snacks" data-waiting={props.waiting} />;
  },
}));
const waitingUnplannedMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/unplanned/waiting-unplanned", () => ({
  WaitingUnplanned: (props: { date: string; serverItemIds: string[] }) => {
    waitingUnplannedMock(props);
    return <div data-testid="waiting-unplanned" />;
  },
}));
const quickActionsMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/trip/home/quick-actions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/trip/home/quick-actions")>();
  return {
    QuickActions: (props: React.ComponentProps<typeof actual.QuickActions>) => {
      quickActionsMock(props);
      return actual.QuickActions(props);
    },
  };
});
// React import needed for JSX in mocks above
import React from "react";

vi.mock("@/lib/hop-modes", () => ({ loadHopModes: vi.fn().mockResolvedValue(new Map()) }));

// "Where you are" is judged against the clock (lib/now-next.ts whereYouAre):
// pin it inside the fixture Stop's 1 to 10 Jan 2026 stay.
function pinClockInsideStay() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-05T12:00:00Z"));
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

// A DayPlan's entry arrays, empty — spread into fixtures so the component sees
// the real DayPlan shape (lib/itinerary.ts) rather than a bare `{ stop }`.
const EMPTY_DAY = { timedItems: [], untimedItems: [], transportEntries: [], accommodationEntries: [] };

const { PhaseTravelling } = await import("./phase-travelling");
const { DayIdeas } = await import("@/components/trip/day-ideas");
const { NearbyWishlist } = await import("@/components/trip/nearby-wishlist");
const { MapLink } = await import("@/components/trip/map-link");
const { OfflineLine } = await import("@/components/trip/home/offline-line");
const { WhatsAroundSheet } = await import("@/components/trip/whats-around-sheet");

// Server components aren't run through a renderer here (see file-header note),
// so a mocked child is never actually invoked. To assert its props without
// standing up a full render, walk the returned React element tree by hand
// (mirrors components/trip/home/phase-planning.test.tsx).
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

describe("PhaseTravelling plan queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
    });
    stopFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
  });

  it("scopes the scheduled-items query to the Trip (not the wishlist-idea query)", async () => {
    await PhaseTravelling({ tripId: "trip-1" });
    // First item.findMany call is the scheduled-items query for the itinerary;
    // the second is the wishlist-idea query, which is trip-wide (WISHLIST_IDEA_WHERE).
    expect(itemFindManyMock.mock.calls[0][0]).toEqual(
      expect.objectContaining({ where: expect.objectContaining({ tripId: "trip-1" }) }),
    );
  });

  it("leaves the trip-wide attachments query by Trip only", async () => {
    await PhaseTravelling({ tripId: "trip-1" });
    expect(attachmentFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "trip-1", targetType: { in: ["STOP", "ITEM", "TRANSPORT", "ACCOMMODATION"] } } }),
    );
  });

  // Reminders moved to the trip Home page so they render in every Phase — the
  // Travelling view must not fetch or render them any more.
  it("does not query reminders at all", async () => {
    await PhaseTravelling({ tripId: "trip-1" });
    expect(reminderFindManyMock).not.toHaveBeenCalled();
  });

  it("broadens the wishlist-idea query to select countryCode without a lat/lng filter", async () => {
    await PhaseTravelling({ tripId: "trip-1" });
    // Second item.findMany call is the wishlist-idea query.
    const wishlistCall = itemFindManyMock.mock.calls[1][0];
    expect(wishlistCall.where).not.toHaveProperty("lat");
    expect(wishlistCall.where).not.toHaveProperty("lng");
    expect(wishlistCall.select).toEqual(
      expect.objectContaining({ countryCode: true }),
    );
  });
});

describe("PhaseTravelling Day ideas mount (Task 16)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
    });
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Munich", country: "Germany", countryCode: "de", lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    isFreeFormDayMock.mockReturnValue(false);
    dayIdeasWishlistMock.mockReturnValue([]);
    pickDayPlanMock.mockReturnValue(null);
  });

  it("mounts NearbyWishlist (not DayIdeas) on a planned day", async () => {
    isFreeFormDayMock.mockReturnValue(false);
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1" } });

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    expect(findElementByType(tree, NearbyWishlist)).not.toBeNull();
    expect(findElementByType(tree, DayIdeas)).toBeNull();
  });

  it("mounts What's around with the Stop as the start point when the Trip has it on", async () => {
    pinClockInsideStay();
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP", whatsAroundEnabled: true });
    vi.mocked((await import("@/lib/itinerary")).effectiveTodayISO).mockReturnValue("2026-01-05");
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1" } });

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    const sheet = findElementByType(tree, WhatsAroundSheet);
    expect(sheet?.props.tripId).toBe("trip-1");
    expect(sheet?.props.stopId).toBe("stop-1");
    expect(sheet?.props.startPoints).toEqual([{ key: "stop:stop-1", label: "Munich", from: { kind: "stop", id: "stop-1" } }]);
  });

  it.each([
    ["2000-01-01", "2999-01-10", true],
    ["2026-01-01", "2026-01-10", false],
  ])("passes allowNearMe = isWithinTrip to What’s around (%s..%s -> %s)", async (startDate, endDate, within) => {
    tripFindUniqueMock.mockResolvedValue({ startDate, endDate, homeCurrency: "GBP", whatsAroundEnabled: true });
    vi.mocked((await import("@/lib/itinerary")).effectiveTodayISO).mockReturnValue("2026-01-05");
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1" } });

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    expect(findElementByType(tree, WhatsAroundSheet)?.props.allowNearMe).toBe(within);
  });

  it.each([
    ["2026-01-01", "2026-01-10", false],
    ["2000-01-01", "2999-01-10", true],
  ])("with no located start point, renders What’s around only when Near me is possible (%s..%s -> %s)", async (startDate, endDate, shown) => {
    tripFindUniqueMock.mockResolvedValue({ startDate, endDate, homeCurrency: "GBP", whatsAroundEnabled: true });
    vi.mocked((await import("@/lib/itinerary")).effectiveTodayISO).mockReturnValue("2026-01-05");
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Munich", country: "Germany", countryCode: "de", lat: null, lng: null, timezone: "Europe/Berlin", arriveDate: startDate, departDate: endDate, sortOrder: 0 },
    ]);
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1" } });

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    const sheet = findElementByType(tree, WhatsAroundSheet);
    expect(sheet !== null).toBe(shown);
    if (sheet) expect(sheet.props.startPoints).toEqual([]);
  });

  it("renders no What's around entry point when the Trip has it off", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP", whatsAroundEnabled: false });
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1" } });

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    expect(findElementByType(tree, WhatsAroundSheet)).toBeNull();
  });

  it("mounts DayIdeas (not NearbyWishlist) on a free-form day with the day's Stop's things to do", async () => {
    isFreeFormDayMock.mockReturnValue(true);
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1" } });
    itemFindManyMock.mockResolvedValue([
      { id: "th1", title: "Residenz", category: "SIGHTSEEING", startTime: null, endTime: null, stopId: "stop-1" },
    ]);

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    expect(findElementByType(tree, DayIdeas)).not.toBeNull();
    expect(findElementByType(tree, NearbyWishlist)).toBeNull();
    // Third item.findMany call: every Stop's things to do, in the main wave
    // (spec 2026-10-06 §C) — the day's Stop is picked in memory.
    const thingsToDoCall = itemFindManyMock.mock.calls[2][0];
    expect(thingsToDoCall.where).toEqual(expect.objectContaining({ tripId: "trip-1" }));
    expect(thingsToDoCall.where).not.toHaveProperty("stopId", "stop-1");
  });

  it("reads Day titles and things to do in the same wave as the Stops (spec 2026-10-06 §C)", async () => {
    let release!: (v: unknown[]) => void;
    stopFindManyMock.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const pending = PhaseTravelling({ tripId: "trip-1" });
    await vi.waitFor(() => expect(dayTitleFindManyMock).toHaveBeenCalled());
    // Dated Items, Wishlist ideas and things to do.
    expect(itemFindManyMock).toHaveBeenCalledTimes(3);
    release([]);
    await pending;
  });
});

describe("PhaseTravelling upcoming payments mount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
    });
    stopFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
  });

  it("has no payments card on Home: Next steps carries what is due", async () => {
    costFindManyMock.mockResolvedValue([
      { id: "c1", costMinor: 1000, currency: "GBP", paidAt: null, dueDate: "2026-01-08", ownerType: "OTHER", ownerId: null, label: "Deposit" },
    ]);
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(dom.querySelector("#upcoming-payments-heading")).toBeNull();
    expect(dom.textContent).not.toContain("Deposit");
  });
});

describe("PhaseTravelling phone tree has no Where you are card", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
    });
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    isFreeFormDayMock.mockReturnValue(false);
    dayIdeasWishlistMock.mockReturnValue([]);
    pickDayPlanMock.mockReturnValue({
      ...EMPTY_DAY, stop: { id: "stop-1", name: "Munich", country: "Germany" },
    });
  });

  it("puts the offline line in the day line", async () => {
    pinClockInsideStay();
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Munich", country: "Germany", countryCode: "de", lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    const line = findElementByType(tree, OfflineLine);
    expect(line?.props.tripId).toBe("trip-1");
    expect(line?.props.settingsHref).toBe("/trips/trip-1/settings#offline");
  });

  it("renders neither the card nor a MapLink for the current stop", async () => {
    pinClockInsideStay();
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Munich", country: "Germany", countryCode: "de", lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    expect(findElementByType(tree, MapLink)).toBeNull();
    expect(toDom(tree).textContent).not.toContain("Where you are");
  });
});

// ---------------------------------------------------------------------------
// Playground kit restyle (Task 10b) — kit `shared/onthego.jsx` "Today"
// ---------------------------------------------------------------------------

const { renderToStaticMarkup } = await import("react-dom/server");
const { EmptyState } = await import("@/components/ui/empty-state");
const datesMod = await import("@/lib/dates");
const itineraryMod = await import("@/lib/itinerary");
const timeDisplayMod = await import("@/lib/time-display");

function toDom(tree: unknown): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = renderToStaticMarkup(tree as React.ReactElement);
  return div;
}

const { prerender } = await import("react-dom/static");

async function toSettledDom(tree: unknown): Promise<HTMLElement> {
  const { prelude } = await prerender(tree as React.ReactElement);
  const div = document.createElement("div");
  div.innerHTML = await new Response(prelude).text();
  return div;
}

/** The nearest ancestor (or self) that is a kit Card: 2px outline + hard shadow. */
function closestKitCard(el: Element | null): HTMLElement | null {
  let node = el as HTMLElement | null;
  while (node) {
    const cls = node.getAttribute?.("class") ?? "";
    if (/\bborder-2\b/.test(cls) && /\bshadow-hard-\d\b/.test(cls)) return node;
    node = node.parentElement;
  }
  return null;
}

function findAllByType(node: unknown, type: unknown, out: { props: Record<string, unknown> }[] = []) {
  if (node == null || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const n of node) findAllByType(n, type, out);
    return out;
  }
  const el = node as { type?: unknown; props?: { children?: unknown } };
  if (el.type === type) out.push(node as { props: Record<string, unknown> });
  findAllByType(el.props?.children, type, out);
  return out;
}

describe("PhaseTravelling Playground kit restyle (Task 10b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
    });
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Munich", country: "Germany", countryCode: "de", lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([
      { id: "acc-1", stopId: "stop-1", name: "Hotel Bayern", address: "1 Main St", checkIn: "2026-01-01", checkOut: "2026-01-10", checkInTime: null, checkOutTime: null, confirmation: null, notes: null, lat: 48.1, lng: 11.6 },
    ]);
    costFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    isFreeFormDayMock.mockReturnValue(false);
    dayIdeasWishlistMock.mockReturnValue([]);
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue("2026-01-05");
    vi.mocked(datesMod.formatLongDate).mockReturnValue("Mon 5 Jan 2026");
    vi.mocked(datesMod.dayNumberInTrip).mockImplementation((d: string) => (d === "2026-01-10" ? 10 : 5));
    pickDayPlanMock.mockReturnValue(null);
  });

  it("renders the kit day header: 'Day n of N' label above the date as the h2", async () => {
    // Within the trip window regardless of the real clock: widen the trip.
    tripFindUniqueMock.mockResolvedValue({ startDate: "2000-01-01", endDate: "2999-01-10", homeCurrency: "GBP" });
    vi.mocked(datesMod.dayNumberInTrip).mockImplementation((d: string) => (d === "2999-01-10" ? 12 : 6));
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(dom.querySelector("h2")?.textContent).toContain("Mon 5 Jan 2026");
    expect(dom.textContent).toContain("Day 6 of 12");
  });

  // Task 5 (CONTEXT.md "Day title", spec §H): a heading line above the date,
  // loaded for today only (not the whole plan).
  it("shows today's Day title as a heading line above the date, when one exists", async () => {
    // effectiveDate resolves to "2026-01-05"; stop-1 arrives "2026-01-01", so
    // dayIndex 4 = 2026-01-05.
    dayTitleFindManyMock.mockResolvedValue([{ stopId: "stop-1", dayIndex: 4, title: "Sintra day trip" }]);
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(dom.textContent).toContain("Sintra day trip");
  });

  it("shows no Day title heading when today has none", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(dom.textContent).not.toContain("Sintra day trip");
  });

  it("puts the day's modules in a kit Card, headings in order", async () => {
    pinClockInsideStay();
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1", name: "Munich", country: "Germany" } });
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));

    const headings = [...dom.querySelectorAll("h2, h3")].map((h) => h.textContent?.trim());
    expect(headings).toEqual(["Today, Mon 5 Jan 2026", "Today’s plan"]);

    const h = [...dom.querySelectorAll("h3")].find((el) => el.textContent?.trim() === "Today’s plan")!;
    expect(closestKitCard(h), "Today’s plan sits in a kit Card").not.toBeNull();

    // No old-shape containers survive.
    expect(dom.innerHTML).not.toMatch(/rounded-2xl border border-border|shadow-soft|bg-hue-leaf\/25/);
  });

  it("renders the kit empty treatment when nothing is planned today", async () => {
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(emptyStateMock.mock.calls.at(-1)?.[0].title).toBe("Nothing planned");
  });

  it("also uses the kit empty treatment for a day that exists but has nothing on it", async () => {
    pickDayPlanMock.mockReturnValue({
      ...EMPTY_DAY, stop: { id: "stop-1", name: "Munich", country: "Germany" },
      timedItems: [], untimedItems: [], transportEntries: [], accommodationEntries: [],
    });
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(emptyStateMock.mock.calls.at(-1)?.[0].title).toBe("Nothing planned");
  });

  it("never frames money per person", async () => {
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1", name: "Munich", country: "Germany" } });
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(dom.textContent).not.toMatch(/shared pot/i);
    expect(dom.textContent).not.toMatch(/per person|each owes|split/i);
  });

  it("has no Full day view or Calendar quick links", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(dom.querySelector('a[href="/trips/trip-1/day/2026-01-05"]')).toBeNull();
    expect(dom.querySelector('a[href="/trips/trip-1/calendar"]')).toBeNull();
    expect(dom.textContent).not.toContain("Full day view");
  });
});

// ---------------------------------------------------------------------------
// Next steps slot
// ---------------------------------------------------------------------------

describe("PhaseTravelling Next steps slot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
    });
    stopFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
  });

  it("renders Next steps in the phone column, after the Today view's lead sections", async () => {
    const dom = await toSettledDom(
      await PhaseTravelling({ tripId: "trip-1", nextSteps: React.createElement("div", { "data-testid": "next-steps" }) }),
    );
    const marker = dom.querySelector('[data-testid="next-steps"]');
    expect(marker!.parentElement).toBe(dom.firstElementChild);
    const plan = dom.querySelector('[data-testid="todays-plan"]')!;
    expect(plan.compareDocumentPosition(marker!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("spaces Next steps below the no-dates empty state with the card gap", async () => {
    tripFindUniqueMock.mockResolvedValue({
      startDate: null,
      endDate: null,
      homeCurrency: "GBP",
    });
    const dom = toDom(
      await PhaseTravelling({ tripId: "trip-1", nextSteps: React.createElement("div", { "data-testid": "next-steps" }) }),
    );
    const stack = dom.querySelector('[data-testid="next-steps"]')!.parentElement!;
    expect(stack.className).toMatch(/\bflex\b/);
    expect(stack.className).toMatch(/\bflex-col\b/);
    expect(stack.className).toMatch(/\bgap-3\.5\b/);
  });
});

// ---------------------------------------------------------------------------
// Today's journal (Task 7 / spec K) — last card on the phone column.
// Desktop placement is Task 17.
// ---------------------------------------------------------------------------

describe("PhaseTravelling Today's journal placement (Task 7 / spec K)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadTodaysJournalMock.mockResolvedValue({ mine: null, minePhoto: null, others: [] });
    countSnacksWaitingMock.mockResolvedValue(3);
    tripFindUniqueMock.mockResolvedValue({
      // Comfortably spans "today" regardless of the real clock.
      startDate: "2020-01-01",
      endDate: "2030-01-01",
      homeCurrency: "GBP",
    });
    stopFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    vi.mocked(spendMod.buildSpendSoFar).mockReturnValue({ costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, recordedCount: 0, tripElapsedPct: 0 });
  });

  it("is not on the phone column, but is on the desktop grid", async () => {
    const phoneDom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me" }));
    expect(phoneDom.querySelector('[data-testid="todays-journal"]')).toBeNull();
    const desktopDom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me", layout: "desktop", cover: null }));
    expect(desktopDom.querySelector('[data-testid="todays-journal"]')).not.toBeNull();
  });

  it("shows no Paid so far on the phone while Travelling", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me" }));
    expect(dom.textContent).not.toContain("Paid so far");
  });

  it("keeps the spend tile on desktop", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me", layout: "desktop", cover: null }));
    expect(dom.textContent).toContain("Spend so far");
  });

  it("puts Add a snack under Today's journal with the count waiting on the viewer", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me", layout: "desktop", cover: null }));
    const journal = dom.querySelector('[data-testid="todays-journal"]')!;
    const snacks = dom.querySelector('[data-testid="todays-snacks"]')!;
    expect(journal.compareDocumentPosition(snacks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(snacks.getAttribute("data-waiting")).toBe("3");
    expect(countSnacksWaitingMock).toHaveBeenCalledWith("trip-1", "me");
  });

  it("offers the Stops sharing today to Snacks, but none when one of them is a Surprise hidden from the viewer", async () => {
    const actual = await vi.importActual<typeof import("@/lib/surprise-visibility")>("@/lib/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValue(actual.NO_SURPRISES);
    stopFindManyMock.mockResolvedValue([
      { id: "a", name: "Porto", country: "Portugal", countryCode: "pt", lat: 0, lng: 0, timezone: "UTC", arriveDate: "2020-01-01", departDate: "2030-01-01", sortOrder: 0 },
      { id: "b", name: "Lisbon", country: "Portugal", countryCode: "pt", lat: 0, lng: 0, timezone: "UTC", arriveDate: "2026-01-05", departDate: "2030-01-01", sortOrder: 1 },
    ]);
    toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me", layout: "desktop", cover: null }));
    expect(todaysSnacksMock).toHaveBeenLastCalledWith(expect.objectContaining({ stopOptions: [{ id: "a", name: "Porto", isDefault: false }, { id: "b", name: "Lisbon", isDefault: true }] }));

    loadSurpriseVisibilityMock.mockResolvedValue({ ...actual.NO_SURPRISES, hiddenStopIds: ["a"] });
    todaysSnacksMock.mockClear();
    toDom(await PhaseTravelling({ tripId: "trip-2", userId: "me", layout: "desktop", cover: null }));
    expect(todaysSnacksMock).toHaveBeenLastCalledWith(expect.objectContaining({ stopOptions: [] }));
  });

  it("does not offer Snacks without a userId", async () => {
    await PhaseTravelling({ tripId: "trip-1", layout: "desktop", cover: null });
    expect(countSnacksWaitingMock).not.toHaveBeenCalled();
  });

  it("loads Today's journal for the caller", async () => {
    await PhaseTravelling({ tripId: "trip-1", userId: "me" });
    expect(loadTodaysJournalMock).toHaveBeenCalledWith("trip-1", expect.any(String), "me");
  });

  it("neither loads nor renders Today's journal without a userId", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", layout: "desktop", cover: null }));
    expect(dom.querySelector('[data-testid="todays-journal"]')).toBeNull();
    expect(loadTodaysJournalMock).not.toHaveBeenCalled();
  });

  it("does not render Today's journal before day 1 (CONTEXT.md 'Journal': never for days still ahead)", async () => {
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2999-01-01",
      endDate: "2999-01-10",
      homeCurrency: "GBP",
    });

    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me", layout: "desktop", cover: null }));

    expect(dom.querySelector('[data-testid="todays-journal"]')).toBeNull();
    expect(loadTodaysJournalMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// "today" on the Timeline (spec 2026-10-17 R4 opening hours) — the Trip's
// real today, never the clamped day the Phase shows.
// ---------------------------------------------------------------------------

describe("PhaseTravelling passes the real today to the Timeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Before day 1: the Phase shows day one, but it is not today.
    tripFindUniqueMock.mockResolvedValue({ startDate: "2999-01-01", endDate: "2999-01-10", homeCurrency: "GBP" });
    stopFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue("2999-01-01");
    vi.mocked(spendMod.buildSpendSoFar).mockReturnValue({ costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, recordedCount: 0, tripElapsedPct: 0 });
    const item = { id: "i1", title: "Museum", category: "SIGHTSEEING", startTime: "10:00" };
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, dateISO: "2999-01-01", timedItems: [{ kind: "item", item }], stop: { id: "s", name: "Porto", country: "Portugal" } });
  });

  it.each(["phone", "desktop"] as const)("before the trip (%s), the Timeline's todayISO is the real today, not day one, so nothing reads 'today'", async (layout) => {
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1", layout }));
    expect(timelineMock).toHaveBeenCalled();
    for (const [props] of timelineMock.mock.calls) {
      expect(props.day.dateISO).toBe("2999-01-01");
      expect(props.todayISO).not.toBe("2999-01-01");
      expect(props.todayISO! < "2999-01-01").toBe(true);
    }
  });
});

describe("PhaseTravelling gives Today's plan an editor (spec D1)", () => {
  async function fixture(startDate: string, endDate: string, today: string) {
    const { hiddenVisibility } = await import("@/test/helpers/surprise-visibility");
    const original = tripTodayISOMock.getMockImplementation();
    tripTodayISOMock.mockReturnValue(today);
    onTestFinished(() => {
      tripTodayISOMock.mockImplementation(original!);
    });
    tripFindUniqueMock.mockResolvedValue({ startDate, endDate, homeCurrency: "GBP" });
    stopFindManyMock.mockResolvedValue([
      { id: "s1", name: "Munich", timezone: "Europe/Berlin", arriveDate: startDate, departDate: endDate, sortOrder: 0 },
      { id: "s2", name: "Vienna", timezone: "Europe/Vienna", arriveDate: endDate, departDate: endDate, sortOrder: 1 },
    ]);
    itemFindManyMock.mockResolvedValue([
      { id: "i1", title: "Museum", category: "SIGHTSEEING", startTime: "10:00", stopId: "s1", date: today },
      { id: "i2", title: "Hidden thing", category: "SIGHTSEEING", startTime: "11:00", stopId: "s1", date: today },
    ]);
    transportFindManyMock.mockResolvedValue([{ id: "t1", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", sortOrder: 0 }]);
    costFindManyMock.mockResolvedValue([
      { id: "c1", ownerType: "ITEM", ownerId: "i1", costMinor: 100, currency: "GBP" },
      { id: "c2", ownerType: "ITEM", ownerId: "i2", costMinor: 200, currency: "GBP" },
      { id: "c3", ownerType: "OTHER", ownerId: null, costMinor: 300, currency: "GBP" },
    ]);
    loadSurpriseVisibilityMock.mockResolvedValueOnce({ ...hiddenVisibility({}), hiddenOwnerIds: ["i2"] });
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue(today);
    vi.mocked(spendMod.buildSpendSoFar).mockReturnValue({ costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, recordedCount: 0, tripElapsedPct: 0 });
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, dateISO: today, timedItems: [{ kind: "item", item: { id: "i1", title: "Museum", category: "SIGHTSEEING", startTime: "10:00" } }], stop: { id: "s1", name: "Munich" } });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
  });

  it("while Travelling the phone Timeline gets an editor that reads first, knows the Stop names and holds only visible Costs", async () => {
    await fixture("2026-01-01", "2026-01-10", "2026-01-05");
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1", layout: "phone" }));
    const editor = timelineMock.mock.calls.at(-1)![0].editor!;
    expect(editor.readFirst).toBe(true);
    expect(editor.transports.t1).toMatchObject({ fromStopName: "Munich", toStopName: "Vienna" });
    expect(Object.keys(editor.items)).toContain("i1");
    expect(Object.keys(editor.costsByOwner)).toEqual(["i1"]);
  });
});

// ---------------------------------------------------------------------------
// Desktop (lg+) layout — spec D / Task 17
// ---------------------------------------------------------------------------

const spendMod = await import("@/lib/money/spend-so-far");

describe("PhaseTravelling desktop layout (spec D)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadTodaysJournalMock.mockResolvedValue({ mine: null, minePhoto: null, others: [] });
    // Comfortably spans the real "today".
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2000-01-01",
      endDate: "2999-01-10",
      homeCurrency: "AUD",
    });
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Ubud", country: "Indonesia", countryCode: "id", lat: -8.5, lng: 115.2, timezone: "Asia/Makassar", arriveDate: "2000-01-01", departDate: "2999-01-10", sortOrder: 0 },
    ]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([
      { id: "acc-1", stopId: "stop-1", name: "Rice-field villa", address: "Jl. Raya 1", checkIn: "2000-01-01", checkOut: "2999-01-10", checkInTime: null, checkOutTime: null, confirmation: null, notes: null, lat: -8.5, lng: 115.2 },
    ]);
    costFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue("2026-12-08");
    vi.mocked(datesMod.formatLongDate).mockReturnValue("Tue 8 December 2026");
    vi.mocked(datesMod.dayNumberInTrip).mockImplementation((d: string) => (d === "2999-01-10" ? 35 : 5));
    vi.mocked(spendMod.buildSpendSoFar).mockReturnValue({
      costTotalMinor: 1_110_000,
      paidSoFarMinor: 420_000,
      paidCostMinor: 400_000,
      varianceMinor: 20_000,
      costRemainingMinor: 690_000,
      recordedCount: 5,
      tripElapsedPct: 14,
    });
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1", name: "Ubud", country: "Indonesia" } });
  });

  const desktop = (extra: Record<string, unknown> = {}) =>
    PhaseTravelling({ tripId: "trip-1", userId: "me", layout: "desktop", cover: null, ...extra });

  it.each([
    ["2000-01-01", "2999-01-10", true],
    ["2026-01-01", "2026-01-10", false],
  ])("desktop Today tile gets allowNearMe = isWithinTrip (%s..%s -> %s)", async (startDate, endDate, within) => {
    tripFindUniqueMock.mockResolvedValue({ startDate, endDate, homeCurrency: "GBP", whatsAroundEnabled: true });

    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", layout: "desktop", cover: null }));

    expect(dom.querySelector('[data-testid="whats-around"]')?.getAttribute("data-near-me")).toBe(String(within));
  });

  it("renders countdown, Spend so far, Today, Day map, then Today's journal last — in DOM order", async () => {
    const dom = toDom(await desktop());
    const countdown = dom.querySelector('[aria-label="Day 5 of 35"]');
    expect(countdown).not.toBeNull();
    const spend = [...dom.querySelectorAll("h2")].find((h) => /spend so far/i.test(h.textContent ?? ""))!;
    const today = [...dom.querySelectorAll("h2")].find((h) => h.textContent === "Today")!;
    const map = dom.querySelector('[data-testid="day-map-tile"]')!;
    expect(map.getAttribute("data-mount-when")).toBe("desktop");
    const journal = dom.querySelector('[data-testid="todays-journal"]')!;
    const order = [countdown!, spend, today, map, journal];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Journal is the grid's last cell, full width.
    const grid = journal.parentElement!.parentElement!;
    expect(grid.lastElementChild).toBe(journal.parentElement);
    expect(journal.parentElement!.className).toContain("col-span-12");
    expect(journal.getAttribute("data-heading-level")).toBe("2");
  });

  it("puts the Travelling phase label and today's Stop on the coral countdown tile", async () => {
    const dom = toDom(await desktop());
    expect(dom.textContent).toContain("Travelling");
    expect(dom.textContent).toContain("Ubud, Indonesia");
    expect(dom.querySelector(".bg-coral")).not.toBeNull();
  });

  // Nights and Stops left the page header's meta line for the countdown
  // tile's stats row (Feedback cmumctx4r000504l7lkixq9us) — the Travelling
  // tile must carry it too, or they vanish on this Phase.
  it("puts the Trip-at-a-glance stats row on the countdown tile: Nights, dated Stops, Countries", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-12-04", endDate: "2026-12-14", homeCurrency: "AUD" });
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Ubud", country: "Indonesia", countryCode: "id", lat: -8.5, lng: 115.2, timezone: "Asia/Makassar", arriveDate: "2026-12-04", departDate: "2026-12-09", sortOrder: 0 },
      { id: "stop-2", name: "Tokyo", country: "Japan", countryCode: "jp", lat: 35.6, lng: 139.7, timezone: "Asia/Tokyo", arriveDate: "2026-12-09", departDate: "2026-12-14", sortOrder: 1 },
    ]);
    const dom = toDom(await desktop());
    const row = dom.querySelector('[aria-label="Trip at a glance"]');
    expect(row).not.toBeNull();
    const cells = [...row!.querySelectorAll("li")].map((li) => li.textContent);
    expect(cells).toEqual(["10Nights", "2Stops", "2Countries"]);
  });

  it("shows the polaroid when the trip has a cover", async () => {
    const dom = toDom(await desktop({ cover: { url: "/api/trips/trip-1/cover?v=k", aspect: 0.75 } }));
    expect(dom.querySelector('[data-testid="polaroid"]')).not.toBeNull();
  });

  it("reuses the Phase's Spend so far numbers on the sun tile", async () => {
    const dom = toDom(await desktop());
    expect(dom.textContent).toContain("$4.2k");
    expect(dom.textContent).toContain("of $11.1k cost");
    expect(dom.textContent).toContain("$200.00 over");
  });

  it("fills the Today tile with tonight's stay and today's Day title", async () => {
    // dayIndex = offset of today (2026-12-08) from stop-1's arrive date.
    const dayIndex = datesMod.daysBetween("2000-01-01", "2026-12-08");
    dayTitleFindManyMock.mockResolvedValue([{ stopId: "stop-1", dayIndex, title: "Monkey forest" }]);
    const dom = toDom(await desktop());
    expect(dom.textContent).toContain("Rice-field villa");
    expect(dom.textContent).toContain("Tue 8 Dec");
    expect(dom.textContent).toContain("Monkey forest");
  });

  it("has no h1 of its own (the page header owns it) and no phone-only modules", async () => {
    const dom = toDom(await desktop());
    expect(dom.querySelector("h1")).toBeNull();
    expect(dom.querySelector('[data-testid="today-grid"]')).toBeNull();
  });

  it("drops the journal row without a userId", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", layout: "desktop", cover: null }));
    expect(dom.querySelector('[data-testid="todays-journal"]')).toBeNull();
  });
});

describe("PhaseTravelling — Surprise (CONTEXT.md Surprise, ADR 0051)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP" });
    stopFindManyMock.mockResolvedValue([
      { id: "s-hidden", name: "Paris", country: null, countryCode: null, lat: null, lng: null, timezone: "UTC", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    pickDayPlanMock.mockReturnValue(null);
  });

  it("asks the visibility loader for the viewer before the wave, and every inside read carries its fragment", async () => {
    const { hiddenVisibility, MARKER_WHERE } = await import("@/test/helpers/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(hiddenVisibility({ hiddenStopIds: ["s-hidden"] }));
    await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" });

    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("trip-1", "u-viewer");
    expect(loadSurpriseVisibilityMock.mock.invocationCallOrder[0]).toBeLessThan(stopFindManyMock.mock.invocationCallOrder[0]);
    // Dated Items, their heavy text, Wishlist ideas and things to do: all four Item reads.
    expect(itemFindManyMock).toHaveBeenCalledTimes(4);
    for (const [arg] of itemFindManyMock.mock.calls) expect(arg.where).toMatchObject(MARKER_WHERE.item);
    expect(accommodationFindManyMock.mock.calls[0][0].where).toMatchObject(MARKER_WHERE.accommodation);
    // Costs are read whole: money stays in spend so far (CONTEXT.md Surprise).
    expect(costFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1" });
    expect(attachmentFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "trip-1", targetType: { in: ["STOP", "ITEM", "TRANSPORT", "ACCOMMODATION"] }, ...MARKER_WHERE.attachment });
    expect(dayTitleFindManyMock.mock.calls[0][0].where).toMatchObject(MARKER_WHERE.dayTitle);
    expect(JSON.stringify(stopFindManyMock.mock.calls[0][0])).not.toContain("surpriseMarker");
    expect(JSON.stringify(transportFindManyMock.mock.calls[0][0])).not.toContain("surpriseMarker");
  });

  it("a hidden-owner Cost counts in spend so far", async () => {
    const { hiddenVisibility, placeholderItem } = await import("@/test/helpers/surprise-visibility");
    const { buildSpendSoFar } = await import("@/lib/money/spend-so-far");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(
      hiddenVisibility({ placeholders: [placeholderItem({ id: "i-secret", date: "2026-01-04" })] }),
    );
    costFindManyMock.mockResolvedValue([
      { id: "c-hidden", costMinor: 5000, paidMinor: 0, currency: "GBP", rateToHome: null, paidAt: null, dueDate: "2026-01-08", ownerType: "ITEM", ownerId: "i-secret", label: "Dinner deposit", category: "FOOD", settlement: null },
      { id: "c-seen", costMinor: 1000, paidMinor: 0, currency: "GBP", rateToHome: null, paidAt: null, dueDate: "2026-01-08", ownerType: "OTHER", ownerId: null, label: "Deposit", category: "OTHER", settlement: null },
    ]);
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" }));
    expect(vi.mocked(buildSpendSoFar).mock.calls[0][0].costs.map((c) => c.id)).toEqual(["c-hidden", "c-seen"]);
  });

  it("nudges the planner to reveal their Surprise on its day, above the day's plan (phone and desktop)", async () => {
    const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
    const { loadTravellingHome } = await import("@/lib/travelling-home-loader");
    const mine = { plannerId: "u-viewer", plannerName: "Me", forIds: ["u-other"], forNames: ["O"], youAreSurprised: false };
    // The real clock is past 2026-01-10, so the Trip's today is after every date here.
    const vis = { ...NO_SURPRISES, views: { stops: new Map([["s-hidden", mine]]), items: new Map([["i-1", mine]]) } };
    itemFindManyMock.mockResolvedValue([
      { id: "i-1", title: "Dinner", category: "FOOD", date: "2026-01-05", startTime: null, endTime: null, sortOrder: 0, stopId: "s-hidden", lat: null, lng: null, address: null, link: null, booking: null, notes: null },
    ]);
    loadSurpriseVisibilityMock.mockResolvedValue(vis);

    const model = await loadTravellingHome("trip-1", "u-viewer");
    expect(model.kind === "dated" && model.revealNudges).toEqual([
      { id: "nudge-reveal-surprise-s-hidden", title: "Reveal the surprise in Paris?", href: "/trips/trip-1/plan?stop=s-hidden" },
      { id: "nudge-reveal-surprise-i-1", title: "Reveal the surprise: Dinner?", href: "/trips/trip-1/plan?stop=s-hidden" },
    ]);

    const { renderToStaticMarkup } = await import("react-dom/server");
    const phone = (await toSettledDom(await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" }))).innerHTML;
    expect(phone).toContain("Reveal the surprise in Paris?");
    expect(phone.indexOf("Reveal the surprise in Paris?")).toBeLessThan(phone.indexOf("Today’s plan"));
    const desktop = renderToStaticMarkup(
      (await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer", layout: "desktop" })) as React.ReactElement,
    );
    expect(desktop).toContain("Reveal the surprise: Dinner?");

    // Anyone else reading the same Home is not nudged.
    const other = await loadTravellingHome("trip-1", "u-other");
    expect(other.kind === "dated" && other.revealNudges).toEqual([]);
    loadSurpriseVisibilityMock.mockImplementation(async () => NO_SURPRISES);
  });

  it("a hidden Item joins the itinerary as a placeholder titled Surprise", async () => {
    const { hiddenVisibility, placeholderItem } = await import("@/test/helpers/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(
      hiddenVisibility({
        placeholders: [
          placeholderItem({ id: "i-real", date: "2026-01-05", startTime: "19:30" }),
        ],
      }),
    );
    await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" });
    const { items } = buildItineraryMock.mock.calls[0][0];
    expect(items).toEqual([
      expect.objectContaining({ id: "i-real", title: "Surprise", date: "2026-01-05", startTime: "19:30", notes: null, address: null }),
    ]);
  });

  it("Today's plan carries what the Day view's does: the placeholder's Surprise view and an Item's photo (card 3.M)", async () => {
    const { hiddenVisibility, placeholderItem, SURPRISED_VIEW } = await import("@/test/helpers/surprise-visibility");
    loadSurpriseVisibilityMock.mockResolvedValueOnce(
      hiddenVisibility({ placeholders: [placeholderItem({ id: "i-real", date: "2026-01-05", startTime: "19:30" })] }),
    );
    itemFindManyMock.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      where.date !== null && where.date !== undefined
        ? [{ id: "i-photo", title: "Belvedere", category: "SIGHTSEEING", date: "2026-01-05", startTime: null, endTime: null, sortOrder: 0, stopId: null, lat: null, lng: null, address: null, link: null, booking: null, notes: null, hiddenFromShares: false, photoAttachmentId: "att-1" }]
        : [],
    );
    attachmentFindManyMock.mockResolvedValue([
      { id: "att-1", filename: "b.jpg", title: null, mime: "image/jpeg", size: 1, url: "/api/attachments/att-1", uploadedById: "u-viewer", createdAt: new Date(), targetId: "i-photo" },
    ]);
    await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" });
    const { items } = buildItineraryMock.mock.calls[0][0];
    expect(items).toEqual([
      expect.objectContaining({ id: "i-photo", photoUrl: "/api/attachments/att-1", surprise: null }),
      expect.objectContaining({ id: "i-real", title: "Surprise", surprise: SURPRISED_VIEW }),
    ]);
    itemFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
  });
});

// ---------------------------------------------------------------------------
// Next transport's depZone (Task 8 fix round 1) — a Home departure has no
// fromStop of its own (CONTEXT.md "Home base"), so the countdown's zone label
// must come from the Trip's own `homeTimezone`, not a Stop lookup that always
// misses and falls back to "UTC".
// ---------------------------------------------------------------------------

describe("PhaseTravelling next transport depZone (Task 8 fix round 1)", () => {
  const EFFECTIVE_DATE = "2026-01-05";
  // Identity passthrough: the exported mock has no default implementation,
  // so depZone would otherwise just be `undefined`. A bare identity on the
  // first argument is enough to prove which timezone string reached
  // zoneLabel — the real abbreviation lookup is covered by lib/time-display's
  // own tests, not this loader's.
  const zoneLabelMock = () => vi.mocked(timeDisplayMod.zoneLabel);

  beforeEach(() => {
    vi.clearAllMocks();
    zoneLabelMock().mockImplementation((tz: string | null | undefined) => tz ?? "UTC");
    stopFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    costFindManyMock.mockResolvedValue([]);
    reminderFindManyMock.mockResolvedValue([]);
    attachmentFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([]);
    pickDayPlanMock.mockReturnValue(null);
    isFreeFormDayMock.mockReturnValue(false);
    dayIdeasWishlistMock.mockReturnValue([]);
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue(EFFECTIVE_DATE);
  });

  /** One future transport-departure entry, on a day on/after EFFECTIVE_DATE, with depAt far enough ahead of "now" to always count as upcoming. */
  function dayPlanWithDeparture(transport: Record<string, unknown>) {
    return [
      {
        dateISO: "2026-01-06",
        stop: null,
        timedItems: [],
        untimedItems: [],
        accommodationEntries: [],
        transportEntries: [
          {
            kind: "transport-departure",
            transport,
            arrivesSameDay: false,
            depTimeLabel: "06:00",
          },
        ],
      },
    ];
  }

  it("nextTransport carries the Transport's id", async () => {
    const { loadTravellingHome } = await import("@/lib/travelling-home-loader");
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP" });
    buildItineraryMock.mockReturnValue(
      dayPlanWithDeparture({
        id: "tr-1", mode: "FLIGHT", fromStopId: null, toStopId: null, depPlace: null, arrPlace: null,
        depAt: new Date("2030-01-01T00:00:00Z"), arrAt: null, reference: null, notes: null, depIsHome: false, arrIsHome: false,
      }),
    );

    const model = await loadTravellingHome("trip-1", "next-transport-id");

    expect(model.kind === "dated" && model.nextTransport?.id).toBe("tr-1");
  });

  it("Now / next keeps the next departure's files beside it on a phone", async () => {
    const { AttachmentLinks } = await import("@/components/trip/attachment-links");
    const { NowNextCard } = await import("@/components/trip/home/now-next-card");
    pinClockInsideStay();
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP" });
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Vienna", country: "Austria", countryCode: "at", lat: 48.2, lng: 16.3, timezone: "Europe/Vienna", arriveDate: "2026-01-01", departDate: "2030-01-01", sortOrder: 0 },
    ]);
    transportFindManyMock.mockResolvedValue([
      { id: "tr-1", mode: "FLIGHT", fromStopId: "stop-1", toStopId: null, depPlace: null, arrPlace: "Rome", depAt: new Date("2026-01-05T18:00:00Z"), arrAt: null, reference: null, notes: null, depIsHome: false, arrIsHome: false },
    ]);
    attachmentFindManyMock.mockResolvedValue([
      { id: "att-1", filename: "BA123.pdf", title: "Boarding pass", mime: "application/pdf", size: 1, url: "/api/attachments/att-1", uploadedById: "u1", createdAt: new Date(), targetId: "tr-1" },
    ]);

    const tree = await PhaseTravelling({ tripId: "trip-1" });

    expect(findElementByType(tree, NowNextCard)!.props.nowNext).toMatchObject({ kind: "next-departure", transportId: "tr-1" });
    const files = findAllByType(tree, AttachmentLinks).map((el) => el.props.attachments as { id: string }[]);
    expect(files).toContainEqual([expect.objectContaining({ id: "att-1" })]);
    expect(toDom(tree).textContent!.match(/Next departure/g)).toHaveLength(1);
  });

  it("labels a Home departure's countdown with the Trip's own Home timezone, not UTC", async () => {
    const { loadTravellingHome } = await import("@/lib/travelling-home-loader");
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
      homeTimezone: "Australia/Brisbane",
    });
    buildItineraryMock.mockReturnValue(
      dayPlanWithDeparture({
        id: "t-home",
        mode: "FLIGHT",
        fromStopId: null,
        toStopId: null,
        depPlace: null,
        arrPlace: null,
        depAt: new Date("2030-01-01T00:00:00Z"),
        arrAt: null,
        reference: null,
        notes: null,
        depIsHome: true,
        arrIsHome: false,
      }),
    );

    const model = await loadTravellingHome("trip-1", "home-zone-test-home");

    expect(model.kind === "dated" && model.nextTransport?.depZone).toBe("Australia/Brisbane");
    expect(zoneLabelMock()).toHaveBeenCalledWith("Australia/Brisbane", EFFECTIVE_DATE);
  });

  it("leaves an ordinary Stop departure's countdown zone unchanged (its own Stop's timezone)", async () => {
    const { loadTravellingHome } = await import("@/lib/travelling-home-loader");
    tripFindUniqueMock.mockResolvedValue({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      homeCurrency: "GBP",
      // Home timezone IS set on the Trip, to prove a Stop departure never
      // reads it — only a Home one does.
      homeTimezone: "Australia/Brisbane",
    });
    stopFindManyMock.mockResolvedValue([
      { id: "stop-1", name: "Vienna", country: "Austria", countryCode: "at", lat: 48.2, lng: 16.3, timezone: "Europe/Vienna", arriveDate: "2026-01-01", departDate: "2026-01-10", sortOrder: 0 },
    ]);
    buildItineraryMock.mockReturnValue(
      dayPlanWithDeparture({
        id: "t-stop",
        mode: "TRAIN",
        fromStopId: "stop-1",
        toStopId: null,
        depPlace: null,
        arrPlace: null,
        depAt: new Date("2030-01-01T00:00:00Z"),
        arrAt: null,
        reference: null,
        notes: null,
        depIsHome: false,
        arrIsHome: false,
      }),
    );

    const model = await loadTravellingHome("trip-1", "home-zone-test-stop");

    expect(model.kind === "dated" && model.nextTransport?.depZone).toBe("Europe/Vienna");
    expect(zoneLabelMock()).toHaveBeenCalledWith("Europe/Vienna", EFFECTIVE_DATE);
  });

  const PARIS = { id: "par", name: "Paris", country: "France", countryCode: "fr", lat: 48.86, lng: 2.35, placeId: null, timezone: "Europe/Paris", arriveDate: "2026-12-15", departDate: "2026-12-19", sortOrder: 0 };
  const LONDON = { id: "lon", name: "London", country: "United Kingdom", countryCode: "gb", lat: 51.5, lng: -0.12, placeId: null, timezone: "Europe/London", arriveDate: "2026-12-19", departDate: "2026-12-23", sortOrder: 1 };
  const trainRow = (depAt: Date) => ({
    id: "tr-1", mode: "TRAIN", fromStopId: "par", toStopId: "lon", depPlace: null, arrPlace: null,
    depAt, arrAt: new Date(depAt.getTime() + 2.5 * 60 * 60 * 1000), reference: null, notes: null, depIsHome: false, arrIsHome: false,
  });

  it("carries Now / next beside the desktop's next departure fields", async () => {
    pinClockInsideStay();
    const { loadTravellingHome } = await import("@/lib/travelling-home-loader");
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP" });
    stopFindManyMock.mockResolvedValue([PARIS, LONDON]);
    const train = trainRow(new Date("2026-01-05T18:00:00Z"));
    transportFindManyMock.mockResolvedValue([train]);
    buildItineraryMock.mockReturnValue(dayPlanWithDeparture(train));

    const model = await loadTravellingHome("trip-1", "now-next-present");
    if (model.kind !== "dated") throw new Error(model.kind);

    expect(model.nowNext).toEqual({
      kind: "next-departure", transportId: "tr-1", mode: "TRAIN", routeLabel: "Paris to London",
      departsAt: "2026-01-05T18:00:00.000Z", departsZone: "Europe/Paris", withinDay: true,
    });
    expect(model.nextTransport).toEqual({
      id: "tr-1", depAt: "2026-01-05T18:00:00.000Z", depTimeLabel: "06:00", depZone: "Europe/Paris", label: "Train", mode: "TRAIN",
    });
  });

  it("names the Stop being left as Where you are on a Changeover morning, nothing in transit, then the arriving Stop", async () => {
    const { loadTravellingHome } = await import("@/lib/travelling-home-loader");
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-12-04", endDate: "2027-01-08", homeCurrency: "AUD" });
    stopFindManyMock.mockResolvedValue([PARIS, LONDON]);
    // 07:02 in Paris on 19 Dec.
    transportFindManyMock.mockResolvedValue([trainRow(new Date("2026-12-19T06:02:00Z"))]);
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, dateISO: "2026-12-19", stop: { id: "lon", name: "London", country: "United Kingdom" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });

    vi.setSystemTime(new Date("2026-12-19T05:30:00Z"));
    const before = await loadTravellingHome("trip-1", "changeover-before");
    if (before.kind !== "dated") throw new Error(before.kind);
    expect(before.effectiveStop).toMatchObject({ id: "par", name: "Paris", country: "France" });
    expect(before.stopLocated).toMatchObject({ id: "par", lat: 48.86, lng: 2.35 });

    vi.setSystemTime(new Date("2026-12-19T07:00:00Z"));
    const moving = await loadTravellingHome("trip-1", "changeover-moving");
    if (moving.kind !== "dated") throw new Error(moving.kind);
    expect(moving.effectiveStop).toBeNull();
    expect(moving.stopLocated).toBeUndefined();
    expect(moving.nowNext).toMatchObject({ kind: "in-transit", transportId: "tr-1", arrivesName: "London" });

    vi.setSystemTime(new Date("2026-12-19T09:00:00Z"));
    const after = await loadTravellingHome("trip-1", "changeover-after");
    if (after.kind !== "dated") throw new Error(after.kind);
    expect(after.effectiveStop).toMatchObject({ id: "lon", name: "London" });
    expect(after.stopLocated).toMatchObject({ id: "lon", lat: 51.5 });
  });
});

// ---------------------------------------------------------------------------
// The Today view on a phone (spec 2026-11-17 C): it leads with right now.
// ---------------------------------------------------------------------------

describe("PhaseTravelling phone Today view (spec C)", () => {
  const MUNICH = { id: "stop-1", name: "Munich", country: "Germany", countryCode: "de", lat: 48.1, lng: 11.6, placeId: null, timezone: "Europe/Berlin", localTravelMode: null, arriveDate: "2026-01-01", departDate: "2026-01-08", sortOrder: 0 };
  const VIENNA = { id: "stop-2", name: "Vienna", country: "Austria", countryCode: "at", lat: 48.2, lng: 16.3, placeId: null, timezone: "Europe/Vienna", localTravelMode: null, arriveDate: "2026-01-08", departDate: "2026-01-10", sortOrder: 1 };
  const STAY = {
    id: "acc-1", stopId: "stop-1", name: "Hotel Bayern", address: "1 Main St", checkIn: "2026-01-01", checkOut: "2026-01-08",
    checkInTime: "15:00", checkOutTime: "11:00", confirmation: "ABC123", notes: "Key in the lockbox", lat: 48.1, lng: 11.6, placeId: null,
    bookingState: "BOOKED", bookBy: null,
  };
  const TRAIN = {
    id: "tr-1", mode: "TRAIN", fromStopId: "stop-1", toStopId: "stop-2", depPlace: null, arrPlace: null,
    depAt: new Date("2026-01-08T09:00:00Z"), arrAt: new Date("2026-01-08T13:00:00Z"), reference: null, notes: null,
    depIsHome: false, arrIsHome: false, anchorStopId: null, bookingState: "BOOKED", bookBy: null,
  };
  const ORDER = ["day-line", "now-next", "next-transport-card", "tonight-compact-card", "todays-plan", "next-steps", "quick-actions"];
  const DEPARTURE = [{ dateISO: "2026-01-06", stop: null, timedItems: [], untimedItems: [], accommodationEntries: [], transportEntries: [{ kind: "transport-departure", transport: { ...TRAIN, depAt: new Date("2026-01-06T09:00:00Z"), arrAt: null }, arrivesSameDay: false, depTimeLabel: "10:00" }] }];

  beforeEach(() => {
    vi.clearAllMocks();
    pinClockInsideStay();
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP" });
    stopFindManyMock.mockResolvedValue([MUNICH, VIENNA]);
    itemFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([TRAIN]);
    accommodationFindManyMock.mockResolvedValue([STAY]);
    costFindManyMock.mockResolvedValue([
      { id: "c1", costMinor: 1000, paidMinor: 0, currency: "GBP", rateToHome: null, paidAt: null, dueDate: "2026-01-08", ownerType: "OTHER", ownerId: null, label: "Deposit", category: "OTHER", settlement: null },
    ]);
    attachmentFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([]);
    buildItineraryMock.mockReturnValue([]);
    isFreeFormDayMock.mockReturnValue(false);
    dayIdeasWishlistMock.mockReturnValue([]);
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue("2026-01-05");
    vi.mocked(datesMod.formatLongDate).mockReturnValue("Mon 5 Jan 2026");
    vi.mocked(datesMod.dayNumberInTrip).mockImplementation((d: string) => (d === "2026-01-10" ? 10 : 5));
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, stop: { id: "stop-1", name: "Munich", country: "Germany" } });
  });

  const phone = async () => toDom(await PhaseTravelling({ tripId: "trip-1" }));
  const section = (dom: HTMLElement, id: string) => dom.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  it("leads with the day line, Now / next, the two cards, today's plan, Next steps, then quick actions", async () => {
    buildItineraryMock.mockReturnValue(DEPARTURE);
    const dom = await toSettledDom(
      await PhaseTravelling({
        tripId: "trip-1",
        nextSteps: React.createElement("div", { "data-testid": "next-steps" }),
      }),
    );
    const ids = [...dom.querySelectorAll("[data-testid]")]
      .map((el) => el.getAttribute("data-testid")!)
      .filter((id) => ORDER.includes(id));
    expect(ids).toEqual(ORDER);
  });

  it("streams Next steps, ideas and What's around behind their own fallbacks", async () => {
    const { HomeSectionSkeleton } = await import("./home-section-skeleton");
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP", whatsAroundEnabled: true });
    const steps = React.createElement("div", { "data-testid": "next-steps" });
    const tree = await PhaseTravelling({ tripId: "trip-1", nextSteps: steps });
    const boundaries = findAllByType(tree, React.Suspense).filter((b) => (b.props.fallback as { type?: unknown })?.type === HomeSectionSkeleton);
    const inBoundary = (type: unknown) => boundaries.some((b) => findElementByType(b.props.children, type) !== null);
    expect(boundaries.some((b) => b.props.children === steps)).toBe(true);
    expect(inBoundary(NearbyWishlist)).toBe(true);
    expect(inBoundary(WhatsAroundSheet)).toBe(true);
    expect(boundaries.some((b) => findElementByType(b.props.children, NearbyWishlist) && findElementByType(b.props.children, WhatsAroundSheet))).toBe(false);

    isFreeFormDayMock.mockReturnValue(true);
    const freeForm = await PhaseTravelling({ tripId: "trip-1" });
    expect(findAllByType(freeForm, React.Suspense).some((b) => (b.props.fallback as { type?: unknown })?.type === HomeSectionSkeleton && findElementByType(b.props.children, DayIdeas) !== null)).toBe(true);

    const pending = toDom(await PhaseTravelling({ tripId: "trip-1", nextSteps: new Promise<React.ReactNode>(() => {}) }));
    for (const id of ["day-line", "now-next", "home-section-skeleton"]) expect(section(pending, id)).not.toBeNull();
  });

  it("paints the lead while the extras are still loading, then streams today's plan and Journal & Snacks in", async () => {
    const { loadHopModes } = await import("@/lib/hop-modes");
    let release!: (v: Awaited<ReturnType<typeof loadHopModes>>) => void;
    vi.mocked(loadHopModes).mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    countSnacksWaitingMock.mockResolvedValue(1);
    const tree = await PhaseTravelling({ tripId: "trip-1", userId: "me", nextSteps: React.createElement("div", { "data-testid": "next-steps" }) });

    const pending = toDom(tree);
    for (const id of ["day-line", "now-next", "tonight-compact-card"]) expect(section(pending, id)).not.toBeNull();
    expect(section(pending, "todays-plan")).toBeNull();
    expect(section(pending, "todays-journal-snacks")).toBeNull();
    const ids = [...pending.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid")!);
    const skeletons = ids.slice(ids.indexOf("tonight-compact-card"), ids.indexOf("next-steps")).filter((id) => id === "home-section-skeleton");
    expect(skeletons).toHaveLength(2);

    release(new Map());
    const settled = await toSettledDom(tree);
    expect(section(settled, "todays-plan")).not.toBeNull();
    expect(section(settled, "todays-journal-snacks")).not.toBeNull();
  });

  it("drops Where you are, the quick links and the journal from the phone tree", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", userId: "me" }));
    expect(dom.textContent).not.toContain("Where you are");
    expect(dom.textContent).not.toContain("Full day view");
    expect(dom.textContent).not.toContain("Calendar");
    expect(dom.querySelector('[data-testid="todays-journal"]')).toBeNull();
    expect(dom.querySelector('[data-testid="tonights-stay"]')).toBeNull();
  });

  it("the phone Today view has the Journal & Snacks block after Today's plan", async () => {
    countSnacksWaitingMock.mockResolvedValue(2);
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1", userId: "me", nextSteps: React.createElement("div", { "data-testid": "next-steps" }) }));
    const ids = [...dom.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid")!);
    expect(ids.filter((id) => ["todays-plan", "todays-journal-snacks", "next-steps"].includes(id))).toEqual(["todays-plan", "todays-journal-snacks", "next-steps"]);
    expect(section(dom, "todays-snacks")).toBeNull();
    expect(todaysJournalSnacksMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ tripId: "trip-1", slug: "trip-1", userId: "me", date: "2026-01-05", waiting: 2, stopOptions: expect.any(Array) }),
    );
  });

  it("shows no Journal & Snacks block on the phone without a userId", async () => {
    expect(section(await phone(), "todays-journal-snacks")).toBeNull();
  });

  it("a card alone takes the full width", async () => {
    const both = section(await phone(), "tonight-compact-card")!.parentElement!;
    expect(both.className).toContain("grid-cols-1");
    buildItineraryMock.mockReturnValue(DEPARTURE);
    const two = section(await phone(), "tonight-compact-card")!.parentElement!;
    expect(two.className).toContain("grid-cols-2");
    expect(two.className).toContain("items-stretch");
    expect(two.className).not.toContain("items-start");
    expect(section(await phone(), "tonight-compact-card")!.className).toContain("h-full");
    expect(section(await phone(), "next-transport-card")!.className).toContain("h-full");
  });

  it("hides the Next-transport tile when Now / next names the same leg", async () => {
    // 10:00 in Munich tomorrow, with nothing timed before it.
    transportFindManyMock.mockResolvedValue([{ ...TRAIN, depAt: new Date("2026-01-06T09:00:00Z"), arrAt: new Date("2026-01-06T13:00:00Z") }]);
    buildItineraryMock.mockReturnValue(DEPARTURE);
    const dom = await phone();
    expect(section(dom, "now-next")!.textContent).toContain("Tomorrow 10:00 · Munich to Vienna");
    expect(section(dom, "next-transport-card")).toBeNull();
    expect(section(dom, "tonight-compact-card")!.parentElement!.className).toContain("grid-cols-1");
  });

  it("Next steps stays out when there is nothing to do", async () => {
    expect(section(await phone(), "next-steps")).toBeNull();
  });

  it("renders Next steps under the desktop Today tile, with the day map beside Today only", async () => {
    const dom = toDom(await PhaseTravelling({ tripId: "trip-1", layout: "desktop", cover: null, nextSteps: React.createElement("div", { "data-testid": "next-steps" }) }));
    const cell = section(dom, "next-steps")!.parentElement!;
    expect(cell.className).toContain("col-span-7");
    const map = cell.previousElementSibling!;
    expect(map.className).toContain("col-span-5");
    expect(map.className).not.toContain("row-span");
    expect(map.previousElementSibling!.className).toContain("col-span-7");
  });

  it("a no-dates model still renders its EmptyState", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: null, endDate: null, homeCurrency: "GBP" });
    const tree = await PhaseTravelling({ tripId: "trip-1" });
    expect(findElementByType(tree, EmptyState)).not.toBeNull();
  });

  it("extras that fail behind a Home that never shows them leave no unhandled rejection", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: null, endDate: null, homeCurrency: "GBP" });
    extrasOverride.current = () => Promise.reject(new Error("rates down"));
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    onTestFinished(() => {
      extrasOverride.current = null;
      process.off("unhandledRejection", unhandled);
    });
    await PhaseTravelling({ tripId: "trip-1" });
    await new Promise((resolve) => setImmediate(resolve));
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("weather rides under the date, and the Open-Meteo credit is the card's, not a loose line", async () => {
    const dom = await phone();
    expect(dom.textContent).not.toContain("Weather by Open-Meteo");
    expect(dayWeatherMock).toHaveBeenCalled();
    expect(dayWeatherMock.mock.calls[0][0]).toMatchObject({ input: { lat: 48.1, lng: 11.6 }, placeName: "Munich", size: "compact" });
    expect(dayWeatherMock.mock.calls[0][0]).not.toHaveProperty("mini");
  });

  it("the day line reads 'Day 5 of 10 · Munich' with today's date", async () => {
    const line = section(await phone(), "day-line")!;
    expect(line.querySelector("p")!.textContent).toBe("Day 5 of 10·Munich");
    expect(line.querySelector("h2")!.textContent).toContain("Mon 5 Jan 2026");
  });

  it("the saved-for-offline line sits at the right end of the day line, above the weather", async () => {
    dayWeatherMock.mockImplementationOnce(() => React.createElement("div", { "data-testid": "wx" }) as never);
    const line = section(await phone(), "day-line")!;
    const offline = line.querySelector('[data-testid="offline-line"]')!;
    expect(offline.getAttribute("data-variant")).toBe("compact");
    const row = offline.parentElement!;
    expect(row.querySelector("p")!.textContent).toBe("Day 5 of 10·Munich");
    expect(row.className).toContain("flex-wrap");
    expect(row.className).toContain("justify-between");
    const wx = line.querySelector('[data-testid="wx"]')!;
    expect(offline.compareDocumentPosition(wx) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.lastElementChild).not.toBe(offline);
  });

  it("the day line has no top padding on a phone, sm+ unchanged", async () => {
    const classes = section(await phone(), "day-line")!.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["pt-0", "sm:pt-2"]));
    expect(classes).not.toContain("pt-2");
  });

  it("names no place on the day line while the Transport is under way", async () => {
    vi.setSystemTime(new Date("2026-01-08T10:00:00Z"));
    const line = section(await phone(), "day-line")!;
    expect(line.querySelector("p")!.textContent).toBe("Day 5 of 10");
  });

  it("Now / next gets the Day view as its Day map and the Stop's Local travel mode", async () => {
    const { NowNextCard } = await import("@/components/trip/home/now-next-card");
    stopFindManyMock.mockResolvedValue([{ ...MUNICH, localTravelMode: "DRIVE" }, VIENNA]);
    const card = findElementByType(await PhaseTravelling({ tripId: "trip-1" }), NowNextCard)!;
    expect(card.props.dayMapHref).toBe("/trips/trip-1/day/2026-01-05?map=1");
    expect(card.props.localMode).toBe("DRIVE");
  });

  it("Now / next falls back to public transport where the Stop has no car and no mode set", async () => {
    const { NowNextCard } = await import("@/components/trip/home/now-next-card");
    const card = findElementByType(await PhaseTravelling({ tripId: "trip-1" }), NowNextCard)!;
    expect(card.props.localMode).toBe("TRANSIT");
  });

  it("tonight's card shows the name, night, and the confirmation with a copy button", async () => {
    const card = section(await phone(), "tonight-compact-card")!;
    expect(card.textContent).toContain("Tonight");
    expect(card.textContent).toContain("Hotel Bayern");
    expect(card.textContent).toContain("night 5 of 7");
    expect(card.textContent).toContain("ABC123");
    expect(card.querySelector('button[aria-label="Copy confirmation number"]')).not.toBeNull();
    expect(card.textContent).not.toContain("1 Main St");
    expect(card.textContent).not.toContain("Check-in from");
    expect(card.textContent).not.toContain("Key in the lockbox");
  });

  it("on the check-in day, tonight's card adds the address, check-in time and Directions", async () => {
    accommodationFindManyMock.mockResolvedValue([{ ...STAY, checkIn: "2026-01-05" }]);
    const card = section(await phone(), "tonight-compact-card")!;
    expect(card.textContent).toContain("night 1 of 3");
    expect(card.textContent).toContain("1 Main St");
    expect(card.textContent).toContain("Check-in from 15:00");
    const link = [...card.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Directions");
    expect(link?.getAttribute("href")).toBe("https://www.google.com/maps/dir/?api=1&destination=1+Main+St&travelmode=transit");
  });

  it("tonight's card has no confirmation row when there is none", async () => {
    accommodationFindManyMock.mockResolvedValue([{ ...STAY, confirmation: null }]);
    const card = section(await phone(), "tonight-compact-card")!;
    expect(card.textContent).not.toContain("ABC123");
    expect(card.querySelector('button[aria-label="Copy confirmation number"]')).toBeNull();
  });

  it("next transport card shows tomorrow's departure with its service number", async () => {
    transportFindManyMock.mockResolvedValue([{ ...TRAIN, serviceNumber: "ICE 90", reference: "BOOKREF" }]);
    buildItineraryMock.mockReturnValue(DEPARTURE);
    const card = section(await phone(), "next-transport-card")!;
    expect(card.textContent).toContain("Tomorrow");
    expect(card.textContent).toContain("ICE 90 · Munich → Vienna");
    expect(card.textContent).toContain("Departs 10:00");
    expect(card.textContent).not.toContain("BOOKREF");
  });

  it("next transport card is absent when nothing leaves today or tomorrow", async () => {
    expect(section(await phone(), "next-transport-card")).toBeNull();
  });

  it("quick actions are Add a cost, Something unplanned, Journal, Files, Checklists in that order", async () => {
    expect(section(await phone(), "quick-actions")!.textContent).toBe("Add a costSomething unplannedJournalFilesChecklists");
  });

  it("Something unplanned adds to today at the day's Stop, not the Stop you are at, ranked near it", async () => {
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, dateISO: "2026-01-05", stop: { id: "stop-2" } });
    quickActionsMock.mockClear();
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(quickActionsMock).toHaveBeenCalledWith(expect.objectContaining({ unplanned: { date: "2026-01-05", stopId: "stop-2", rankNear: { lat: 48.2, lng: 16.3 } } }));
  });

  it("Something unplanned adds to no Stop, and ranks near none, when the day has none", async () => {
    pickDayPlanMock.mockReturnValue(null);
    quickActionsMock.mockClear();
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(quickActionsMock).toHaveBeenCalledWith(expect.objectContaining({ unplanned: { date: "2026-01-05", stopId: null, rankNear: undefined } }));
  });

  it("Something unplanned adds to no Stop when the day's Stop is a Surprise hidden from the viewer but another Stop shares the day", async () => {
    const { hiddenVisibility, SURPRISED_VIEW } = await import("@/test/helpers/surprise-visibility");
    vi.setSystemTime(new Date("2026-01-08T12:00:00Z"));
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue("2026-01-08");
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, dateISO: "2026-01-08", stop: { id: "stop-1" } });
    const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
    onTestFinished(() => {
      loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
    });
    loadSurpriseVisibilityMock.mockResolvedValue({ ...hiddenVisibility({ hiddenStopIds: ["stop-1"] }), views: { stops: new Map([["stop-1", SURPRISED_VIEW]]), items: new Map() } });
    quickActionsMock.mockClear();
    await toSettledDom(await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" }));
    expect(quickActionsMock).toHaveBeenCalledWith(expect.objectContaining({ unplanned: { date: "2026-01-08", stopId: null, rankNear: undefined } }));
  });

  it("offers no Something unplanned and no waiting rows when today is wholly a Surprise to the viewer", async () => {
    const { hiddenVisibility, SURPRISED_VIEW } = await import("@/test/helpers/surprise-visibility");
    const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
    onTestFinished(() => {
      loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
    });
    loadSurpriseVisibilityMock.mockResolvedValue({ ...hiddenVisibility({ hiddenStopIds: ["stop-1"] }), views: { stops: new Map([["stop-1", SURPRISED_VIEW]]), items: new Map() } });
    quickActionsMock.mockClear();
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer" }));
    expect(quickActionsMock).toHaveBeenCalledWith(expect.objectContaining({ unplanned: undefined }));
    expect(section(dom, "quick-actions")!.textContent).toBe("Add a costJournalFilesChecklists");
    expect(dom.querySelector('[data-testid="waiting-unplanned"]')).toBeNull();
  });

  it("on the wide screen, the Today tile has the Something unplanned button and the waiting rows when the day is open", async () => {
    vi.mocked(spendMod.buildSpendSoFar).mockReturnValue({ costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, recordedCount: 0, tripElapsedPct: 0 });
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1", layout: "desktop", cover: null }));
    expect(dom.textContent).toContain("Something unplanned");
    expect(dom.querySelector('[data-testid="waiting-unplanned"]')).not.toBeNull();
  });

  it("on the wide screen, a day that is wholly a Surprise to the viewer has no Something unplanned button and no waiting rows", async () => {
    vi.mocked(spendMod.buildSpendSoFar).mockReturnValue({ costTotalMinor: 0, paidSoFarMinor: 0, paidCostMinor: 0, varianceMinor: 0, costRemainingMinor: 0, recordedCount: 0, tripElapsedPct: 0 });
    const { hiddenVisibility, SURPRISED_VIEW } = await import("@/test/helpers/surprise-visibility");
    const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
    onTestFinished(() => {
      loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
    });
    loadSurpriseVisibilityMock.mockResolvedValue({ ...hiddenVisibility({ hiddenStopIds: ["stop-1"] }), views: { stops: new Map([["stop-1", SURPRISED_VIEW]]), items: new Map() } });
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1", userId: "u-viewer", layout: "desktop", cover: null }));
    expect(dom.textContent).not.toContain("Something unplanned");
    expect(dom.querySelector('[data-testid="waiting-unplanned"]')).toBeNull();
  });

  it("Something unplanned is not offered when the day shown is not today", async () => {
    vi.mocked(itineraryMod.effectiveTodayISO).mockReturnValue("2026-01-01");
    quickActionsMock.mockClear();
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(quickActionsMock).toHaveBeenCalledWith(expect.objectContaining({ unplanned: undefined }));
    expect(section(dom, "quick-actions")!.textContent).toBe("Add a costJournalFilesChecklists");
  });

  it("shows the waiting Unplanned rows inside today's plan, under the plan, with the day's Item ids", async () => {
    pickDayPlanMock.mockReturnValue({ ...EMPTY_DAY, dateISO: "2026-01-05", timedItems: [{ kind: "item", item: { id: "i1", title: "Museum", category: "SIGHTSEEING", startTime: "10:00" } }], untimedItems: [{ kind: "item", item: { id: "i2", title: "Walk", category: "SIGHTSEEING", startTime: null } }] });
    waitingUnplannedMock.mockClear();
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    const plan = section(dom, "todays-plan")!;
    expect(plan.querySelector('[data-testid="waiting-unplanned"]')).not.toBeNull();
    expect(waitingUnplannedMock).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-01-05", serverItemIds: ["i1", "i2"] }));
  });

  it("shows the waiting Unplanned rows under the empty state too", async () => {
    pickDayPlanMock.mockReturnValue(null);
    const dom = await toSettledDom(await PhaseTravelling({ tripId: "trip-1" }));
    expect(section(dom, "todays-plan")!.querySelector('[data-testid="waiting-unplanned"]')).not.toBeNull();
  });

  it("has no Up next card of its own: Now / next is the lead", async () => {
    const dom = await phone();
    expect(dom.textContent).not.toContain("Next departure");
    expect(section(dom, "now-next")!.textContent).toContain("Nothing else scheduled");
  });

  it("asks for the Trip's today in the Trip's Home timezone, in both reads", async () => {
    tripFindUniqueMock.mockResolvedValue({ startDate: "2026-01-01", endDate: "2026-01-10", homeCurrency: "GBP", homeTimezone: "Australia/Brisbane" });
    tripTodayISOMock.mockClear();
    await phone();
    expect(tripTodayISOMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const call of tripTodayISOMock.mock.calls) expect(call[1]).toBe("Australia/Brisbane");
  });
});

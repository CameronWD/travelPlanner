import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

// Wishlist page is an async server component with DB calls — pin the
// PageHeader wiring (Task 22, AUDIT.md): the h1 and the eyebrow.

const { tripFindUniqueMock, forkFindFirstMock, markerFindManyMock, costFindManyMock, noteFindManyMock, voteFindManyMock, itemFindManyMock, attachmentFindManyMock, stopFindManyMock, boardProps, menuProps } =
  vi.hoisted(() => ({
    tripFindUniqueMock: vi.fn(),
    forkFindFirstMock: vi.fn(),
    markerFindManyMock: vi.fn().mockResolvedValue([]),
    costFindManyMock: vi.fn().mockResolvedValue([]),
    noteFindManyMock: vi.fn().mockResolvedValue([]),
    voteFindManyMock: vi.fn().mockResolvedValue([]),
    itemFindManyMock: vi.fn().mockResolvedValue([]),
    attachmentFindManyMock: vi.fn().mockResolvedValue([]),
    stopFindManyMock: vi.fn().mockResolvedValue([]),
    boardProps: {} as Record<string, unknown>,
    menuProps: {} as Record<string, unknown>,
  }));

vi.mock("@/lib/db", () => ({
  db: {
    trip: { findUnique: tripFindUniqueMock },
    fork: { findFirst: forkFindFirstMock },
    marker: { findMany: markerFindManyMock },
    cost: { findMany: costFindManyMock },
    note: { findMany: noteFindManyMock },
    vote: { findMany: voteFindManyMock },
    item: { findMany: itemFindManyMock },
    attachment: { findMany: attachmentFindManyMock },
    stop: { findMany: stopFindManyMock },
  },
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/guards", () => ({
  requireTripAccess: vi.fn().mockResolvedValue({ user: { id: "u1" } }),
}));
vi.mock("@/lib/ai", () => ({ isAiConfigured: () => false }));
// Surprise (ADR 0051): the page asks the visibility loader and spreads its
// fragments into its own queries; the loader itself is tested on its own.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});
vi.mock("@/lib/globe", () => ({ getUserGlobe: async () => null }));
const { suggestMock } = vi.hoisted(() => ({ suggestMock: vi.fn() }));
vi.mock("@/lib/globe-suggestions", () => ({ suggestMarkersForTrip: suggestMock }));
vi.mock("@/components/trip/variant-banner", () => ({ VariantBanner: () => null }));
vi.mock("@/components/trip/trip-header-trailing", () => ({ TripHeaderTrailing: () => null }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async () => "t1" }));
// The `?plan=` gate (lib/plan-reads.ts resolvePlanParam) runs for real over
// this Trip shell and `db.fork`; the page's own Trip read (ideas + Stops for
// the map filter) stays on `db.trip`.
const shell = vi.hoisted(() => ({ current: { forksEnabled: false } }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn(async () => shell.current), readTripHeader: vi.fn(async () => shell.current) }));
vi.mock("@/components/trip/add-item-from-url", () => ({ AddItemFromUrl: () => null }));
vi.mock("@/components/trip/wishlist-board", () => ({
  WishlistBoard: (props: Record<string, unknown>) => {
    Object.assign(boardProps, props);
    return <div data-testid="wishlist-board" />;
  },
}));

vi.mock("@/components/trip/wishlist-add-menu", () => ({
  WishlistAddMenu: (props: Record<string, unknown>) => {
    Object.assign(menuProps, props);
    return <button>Add an idea</button>;
  },
}));

import WishlistPage from "./page";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import { hiddenVisibility, MARKER_WHERE } from "@/test/helpers/surprise-visibility";

vi.mock("@/lib/what-if", () => ({ WHAT_IF_PLANS_HIDDEN: false }));

async function renderPage(searchParams: { plan?: string } = {}) {
  render(await WishlistPage({
    params: Promise.resolve({ tripId: "t1" }),
    searchParams: Promise.resolve(searchParams),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  markerFindManyMock.mockResolvedValue([]);
  costFindManyMock.mockResolvedValue([]);
  noteFindManyMock.mockResolvedValue([]);
  voteFindManyMock.mockResolvedValue([]);
  itemFindManyMock.mockResolvedValue([]);
  attachmentFindManyMock.mockResolvedValue([]);
  stopFindManyMock.mockResolvedValue([]);
  loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
  suggestMock.mockReturnValue([]);
  for (const k of Object.keys(boardProps)) delete boardProps[k];
  for (const k of Object.keys(menuProps)) delete menuProps[k];
  shell.current = { forksEnabled: false };
  forkFindFirstMock.mockResolvedValue(null);
  tripFindUniqueMock.mockResolvedValue({
    id: "t1",
    name: "Europe",
    startDate: "2026-07-01",
    endDate: "2026-07-20",
    homeCurrency: "USD",
    forksEnabled: false,
    _count: { members: 2 },
    stops: [],
    items: [],
  });
});

describe("WishlistPage — PageHeader (Task 22, AUDIT.md)", () => {
  it("renders the h1 'Wishlist' with the trip eyebrow", async () => {
    await renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Wishlist" })).toBeInTheDocument();
    expect(screen.getByText("Europe 2026")).toBeInTheDocument();
    expect(screen.getByTestId("wishlist-board")).toBeInTheDocument();
  });
});

describe("WishlistPage — the Add an idea menu", () => {
  it("is in the header even when the Wishlist is empty, for md and for the phone, with the AI flag", async () => {
    await renderPage();
    expect(screen.getAllByRole("button", { name: "Add an idea" })).toHaveLength(2);
    expect(menuProps).toMatchObject({ tripId: "t1", hasGlobe: false, aiConfigured: false });
  });

  it("the phone header gets the round form of the same menu", async () => {
    await renderPage();
    const mobile = document.querySelector('[data-slot="page-header-mobile-action"]');
    expect(mobile?.textContent).toBe("Add an idea");
    expect(menuProps.variant).toBe("round");
  });
});

describe("WishlistPage — Globe places on this route", () => {
  it("hands the suggestions to the add menu, in both forms", async () => {
    const marker = { id: "m1", title: "Senso-ji" };
    suggestMock.mockReturnValue([marker]);
    await renderPage();
    expect(menuProps.suggestedMarkers).toEqual([marker]);
  });
});

describe("WishlistPage — Stops for the chips and the item form (spec 2026-10-12 W18, LA-155)", () => {
  it("loads only the real plan's Stops, so a trip with Forks shows each place once", async () => {
    await renderPage();
    const arg = tripFindUniqueMock.mock.calls[0][0] as { select: { stops: { where?: unknown } } };
    expect(arg.select.stops.where).toEqual({ forkId: null });
  });
});

describe("WishlistPage — the current Plan's Stops for Schedule (spec 2026-10-05 §E)", () => {
  const ROW = { id: "s1", name: "Rome", lat: 41.9, lng: 12.5, arriveDate: "2026-07-01", departDate: "2026-07-04" };

  it("real plan: loads forkId-null Stops and hands them to the board", async () => {
    stopFindManyMock.mockResolvedValue([ROW]);
    await renderPage();
    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1", forkId: null }, orderBy: { sortOrder: "asc" } }),
    );
    expect(boardProps.planStops).toEqual([ROW]);
  });

  it("Fork active: loads that Fork's Stops", async () => {
    tripFindUniqueMock.mockResolvedValue({
      id: "t1", name: "Europe", startDate: "2026-07-01", endDate: "2026-07-20",
      homeCurrency: "USD", forksEnabled: true, _count: { members: 2 }, stops: [], items: [],
    });
    shell.current = { forksEnabled: true };
    forkFindFirstMock.mockResolvedValue({ id: "fork-1", name: "Italy first" });
    await renderPage({ plan: "fork-1" });
    expect(stopFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "t1", forkId: "fork-1" } }),
    );
  });
});

describe("WishlistPage reads (spec 2026-10-06 §C)", () => {
  it("loads the current Plan's Stops in the same wave as the ideas' costs, notes and votes", async () => {
    tripFindUniqueMock.mockResolvedValue({
      id: "t1", name: "Europe", startDate: "2026-07-01", endDate: "2026-07-20", homeCurrency: "USD", forksEnabled: false, _count: { members: 2 }, stops: [],
      items: [{
        id: "i1", title: "Louvre", category: "SIGHTSEEING", date: null, startTime: null, endTime: null, address: null, link: null,
        booking: null, notes: null, stopId: null, lat: null, lng: null, sourceMarkerId: null, hiddenFromShares: false,
        photoAttachmentId: null, stop: null,
      }],
    });
    let release!: (v: unknown) => void;
    stopFindManyMock.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const pending = WishlistPage({ params: Promise.resolve({ tripId: "t1" }), searchParams: Promise.resolve({}) });
    await vi.waitFor(() => {
      expect(costFindManyMock).toHaveBeenCalled();
      expect(noteFindManyMock).toHaveBeenCalled();
      expect(voteFindManyMock).toHaveBeenCalled();
    });
    release([]);
    await pending;
  });
});

describe("WishlistPage — Surprise (CONTEXT.md \"Surprise\", ADR 0051)", () => {
  const IDEA = {
    id: "i1", title: "Louvre", category: "SIGHTSEEING", date: null, startTime: null, endTime: null, address: null, link: null,
    booking: null, notes: null, stopId: null, lat: null, lng: null, sourceMarkerId: null, hiddenFromShares: false,
    photoAttachmentId: null, stop: null,
  };

  it("a placed copy inside a Surprise does not mark the idea: the \"in this plan\" query carries the Item fragment", async () => {
    tripFindUniqueMock.mockResolvedValue({
      id: "t1", name: "Europe", startDate: "2026-07-01", endDate: "2026-07-20",
      homeCurrency: "USD", forksEnabled: true, _count: { members: 2 }, stops: [], items: [IDEA],
    });
    shell.current = { forksEnabled: true };
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: "u1", hiddenStopIds: ["s-secret"] }));
    await renderPage();
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("t1", "u1");
    expect(itemFindManyMock).toHaveBeenCalledTimes(1);
    expect(itemFindManyMock).toHaveBeenCalledWith({
      where: { tripId: "t1", forkId: null, sourceItemId: { in: ["i1"] }, ...MARKER_WHERE.item },
      select: { sourceItemId: true },
    });
  });

  it("the ideas themselves are trip-wide and never inside a Surprise: the Trip read carries no fragment", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: "u1", hiddenStopIds: ["s-secret"] }));
    await renderPage();
    expect(JSON.stringify(tripFindUniqueMock.mock.calls[0][0])).not.toContain("surpriseMarker");
  });
});

describe("WishlistPage — the ?plan= gate (resolvePlanParam)", () => {
  it("ignores ?plan= when Plan variants are off", async () => {
    await renderPage({ plan: "fork-1" });
    expect(forkFindFirstMock).not.toHaveBeenCalled();
    expect(boardProps.activeForkId).toBeNull();
  });

  it("falls back to the real plan for a Fork that isn't this Trip's", async () => {
    shell.current = { forksEnabled: true };
    await renderPage({ plan: "stranger" });
    expect(forkFindFirstMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "stranger", tripId: "t1" } }));
    expect(boardProps.activeForkId).toBeNull();
    expect(stopFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { tripId: "t1", forkId: null } }));
  });
});

describe("WishlistPage — place IDs", () => {
  it("hands an idea's placeId to the board and selects it", async () => {
    tripFindUniqueMock.mockResolvedValue({
      id: "t1", name: "Europe", startDate: "2026-07-01", endDate: "2026-07-20", homeCurrency: "USD", forksEnabled: false, _count: { members: 2 }, stops: [],
      items: [{
        id: "i1", title: "Louvre", category: "SIGHTSEEING", date: null, startTime: null, endTime: null, address: null, link: null,
        booking: null, notes: null, stopId: null, lat: 48.86, lng: 2.34, placeId: "ChIJlouvre", sourceMarkerId: null,
        hiddenFromShares: false, photoAttachmentId: null, stop: null,
      }],
    });
    await renderPage();
    expect((boardProps.items as { placeId: string }[])[0].placeId).toBe("ChIJlouvre");
    const select = tripFindUniqueMock.mock.calls[0][0].select.items.select;
    expect(select.placeId).toBe(true);
  });
});

describe("WishlistPage — Ends at", () => {
  it("hands an idea's end address to the board, so editing it does not clear it", async () => {
    tripFindUniqueMock.mockResolvedValue({
      id: "t1", name: "Europe", startDate: "2026-07-01", endDate: "2026-07-20", homeCurrency: "USD", forksEnabled: false, _count: { members: 2 }, stops: [],
      items: [{
        id: "i1", title: "River walk", category: "ACTIVITY", date: null, startTime: null, endTime: null, address: "Tower Bridge", endAddress: "Westminster Bridge",
        link: null, booking: null, notes: null, stopId: null, lat: null, lng: null, placeId: null, sourceMarkerId: null,
        hiddenFromShares: false, photoAttachmentId: null, stop: null,
      }],
    });
    await renderPage();
    expect((boardProps.items as { endAddress: string | null }[])[0].endAddress).toBe("Westminster Bridge");
    expect(tripFindUniqueMock.mock.calls[0][0].select.items.select.endAddress).toBe(true);
  });
});

describe("WishlistPage — Travelling preselects the current Stop's chip", () => {
  const STOPS = [
    { id: "s1", name: "Rome", sortOrder: 0, timezone: "UTC", arriveDate: "2026-07-01", departDate: "2026-07-05", country: null, countryCode: null, lat: 41.9, lng: 12.5 },
    { id: "s2", name: "Paris", sortOrder: 1, timezone: "UTC", arriveDate: "2026-07-05", departDate: "2026-07-10", country: null, countryCode: null, lat: 48.8, lng: 2.3 },
  ];
  const trip = (startDate: string, endDate: string) => ({
    id: "t1", name: "Europe", startDate, endDate, homeCurrency: "USD", homeTimezone: null, forksEnabled: false,
    _count: { members: 3 }, stops: STOPS, items: [],
  });

  afterEach(() => vi.useRealTimers());

  it("while Travelling, the initial chip is Near the Stop covering today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-07T12:00:00Z"));
    tripFindUniqueMock.mockResolvedValue(trip("2026-07-01", "2026-07-10"));
    await renderPage();
    expect(boardProps.initialChip).toBe("near:Paris");
    expect(boardProps.travellerCount).toBe(3);
  });

  it("a hidden Surprise Stop is never the preselected chip", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-07T12:00:00Z"));
    tripFindUniqueMock.mockResolvedValue(trip("2026-07-01", "2026-07-10"));
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: "u1", hiddenStopIds: ["s2"] }));
    await renderPage();
    expect(boardProps.initialChip).toBeUndefined();
  });

  it("before the trip there is no initial chip", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-01T12:00:00Z"));
    tripFindUniqueMock.mockResolvedValue(trip("2026-07-01", "2026-07-10"));
    await renderPage();
    expect(boardProps.initialChip).toBeUndefined();
  });

  it("travelling in a gap day with no covering Stop falls back to no chip", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-12T12:00:00Z"));
    tripFindUniqueMock.mockResolvedValue({ ...trip("2026-07-01", "2026-07-20"), stops: STOPS });
    await renderPage();
    expect(boardProps.initialChip).toBeUndefined();
  });
});

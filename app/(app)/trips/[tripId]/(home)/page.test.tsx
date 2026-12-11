import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { addDays, formatDateRange } from "@/lib/dates";
import { requestCache } from "@/test/helpers/request-cache";
import { TRIP_SHELL_SELECT } from "@/lib/trip-shell-reads";
// React import needed for JSX in the mocks below (vi.mock calls are hoisted
// above every import, so this being written before or after them doesn't
// change execution order — top-of-file here purely for readability).
import React from "react";

/**
 * Trip Home, composed the way Next.js actually renders it: the trip layout
 * ("./layout") wraps the page ("./page") as `children`. The trip name <h1>
 * and the date range live in the layout (out of this task's file scope —
 * see task-10-brief.md), not the page — so the only way to truthfully pin
 * "the trip name is the page h1" and "dates render" is to render both
 * together, exactly as the router does. Everything except the two files
 * under test (layout, page) and their shared data layer is mocked, the same
 * way layout.test.tsx already does it.
 */

// One render of layout + page is one request: cache()d readers share their
// result across it, as React does in a Server Component render.
vi.mock("react", async (orig) => {
  const { requestCache } = await import("@/test/helpers/request-cache");
  return { ...(await orig<typeof import("react")>()), cache: requestCache.cache };
});
afterEach(() => requestCache.reset());

const mockDb = vi.hoisted(() => ({
  trip: { findUnique: vi.fn() },
  stop: { findMany: vi.fn() },
  cost: { findMany: vi.fn() },
  transport: { findFirst: vi.fn() },
  attachment: { findMany: vi.fn() },
  tripMember: { findMany: vi.fn().mockResolvedValue([]) },
}));

const requireTripAccessMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: { id: "owner-1", email: "owner@example.com" },
    membership: { userId: "owner-1", role: "owner" },
  })),
);

// Records every CoverArt call so tests can assert what the Home page threads
// through as props, even though the rendered mock itself is an opaque stub.
const coverArtMock = vi.hoisted(() => vi.fn());

// TripHeaderFrame reads the pathname (Home hides the layout header at lg+).
// SectionTransition (ADR 0063) reads useSelectedLayoutSegment from the layout.
vi.mock("next/navigation", () => ({ notFound: vi.fn(), usePathname: () => "/trips/trip-1", useSelectedLayoutSegment: () => null }));
vi.mock("@/lib/reconcile-invites", () => ({ reconcilePendingInvites: vi.fn(async () => {}) }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: requireTripAccessMock }));
// The layout's offline warm list reads through the Surprise visibility loader
// (ADR 0051); nothing is hidden on this Trip, so it answers NO_SURPRISES.
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: vi.fn(async () => actual.NO_SURPRISES) };
});
vi.mock("@/lib/activity-reads", () => ({
  getUnreadActivityCount: vi.fn(async () => 0),
  getRecentActivity: vi.fn(async () => []),
}));
vi.mock("@/server/actions/activity", () => ({}));
vi.mock("@/lib/fork-reads", () => ({
  listForks: vi.fn(async () => []),
}));
vi.mock("@/server/actions/forks", () => ({}));
const updateReminderMock = vi.hoisted(() => vi.fn(async () => ({ success: true })));
vi.mock("@/server/actions/reminders", () => ({ updateReminder: updateReminderMock }));
const listRemindersMock = vi.hoisted(() => vi.fn(async () => [] as unknown[]));
vi.mock("@/lib/reminder-reads", () => ({ listRemindersForTrip: listRemindersMock }));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/usage/client", async (orig) => ({ ...(await orig<typeof import("@/lib/usage/client")>()), recordUsageAction: vi.fn() }));
const latestReviewMock = vi.hoisted(() => vi.fn(async () => null as unknown));
const runningReviewMock = vi.hoisted(() => vi.fn(async () => null as unknown));
vi.mock("@/lib/review-reads", () => ({ latestReviewOpenCount: latestReviewMock, runningReview: runningReviewMock }));
vi.mock("@/components/trips/trip-cover", () => ({
  CoverArt: (props: Record<string, unknown>) => {
    coverArtMock(props);
    return <div data-testid="cover-art" />;
  },
}));
vi.mock("@/components/trip/trip-cover-card", () => ({
  TripCoverCard: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <div data-testid="cover-card" className={className}>{children}</div>
  ),
}));
// The portrait frame's photo (next/image underneath) — an inspectable stub.
vi.mock("@/components/trips/cover-photo-image", () => ({
  CoverPhotoImage: (p: { url: string; alt: string; fit?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img data-testid="cover-photo" src={p.url} alt={p.alt} data-fit={p.fit ?? "cover"} />
  ),
}));
vi.mock("@/components/trip/trip-nav", () => ({ TripNav: () => null }));
vi.mock("@/components/trip/trip-refresher", () => ({ TripRefresher: () => null }));
vi.mock("@/components/trip/home-preloader", () => ({ HomePreloader: () => null }));
vi.mock("@/components/trip/mobile-tab-bar", () => ({ MobileTabBar: () => null }));
vi.mock("@/components/trip/notification-bell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/trip/fork-switcher-lazy", () => ({ ForkSwitcherLazy: () => null }));
vi.mock("@/components/offline-warmer", () => ({ OfflineWarmer: () => null }));
vi.mock("@/components/trip/home/offline-line", () => ({ OfflineLine: () => <p data-testid="offline-line">Saved for offline</p> }));
vi.mock("@/components/feedback/feedback-trip-marker", () => ({
  FeedbackTripMarker: () => null,
}));
vi.mock("@/components/whats-new/whats-new-banner", () => ({
  WhatsNewBanner: (p: { className?: string }) => (
    <div data-testid="whats-new" className={p.className} />
  ),
}));
// Phase content is mocked away as markers so this test doesn't depend on
// which phase the fixture's dates land in. Each marker renders its
// `nextSteps` prop, so the page's one Next steps list is checkable in each tree.
vi.mock("@/components/trip/home/phase-sketching", () => ({
  PhaseSketching: (props: { nextSteps?: React.ReactNode }) => (
    <div data-testid="phase-marker">{props.nextSteps}</div>
  ),
}));
vi.mock("@/components/trip/home/phase-planning", () => ({
  PhasePlanning: (props: { nextSteps?: React.ReactNode; cover?: React.ReactNode; coverIsPhoto?: boolean; coverClassName?: string; userId?: string; phoneCoverPhoto?: { url: string } | null }) => (
    <div data-testid="phase-marker" data-user-id={props.userId} data-cover-is-photo={String(!!props.coverIsPhoto)} data-phone-cover={props.phoneCoverPhoto?.url ?? ""}>
      <div data-testid="cover-slot" data-cover-class={props.coverClassName ?? ""}>{props.cover}</div>
      {props.nextSteps}
    </div>
  ),
}));
vi.mock("@/components/trip/home/phase-travelling", () => ({
  // `data-user-id` pins Task 7's threading of the signed-in Traveller's id
  // through to PhaseTravelling (it loads Today's journal for them). Task 17:
  // the desktop (lg+) instance renders as its own marker, carrying the cover
  // it was handed.
  PhaseTravelling: (props: {
    nextSteps?: React.ReactNode;
    userId?: string;
    layout?: string;
    cover?: { url: string } | null;
  }) =>
    props.layout === "desktop" ? (
      <div data-testid="phase-desktop" data-user-id={props.userId} data-cover={props.cover?.url ?? ""}>
        {props.nextSteps}
      </div>
    ) : (
      <div data-testid="phase-marker" data-user-id={props.userId}>
        <React.Suspense fallback={<span data-testid="next-steps-pending" />}>{props.nextSteps}</React.Suspense>
      </div>
    ),
}));
vi.mock("@/components/trip/home/phase-past", () => ({
  PhasePast: (props: { nextSteps?: React.ReactNode; layout?: string; cover?: { url: string } | null; phoneCover?: React.ReactNode; coverIsPhoto?: boolean; userId?: string }) =>
    props.layout === "desktop" ? (
      <div data-testid="phase-desktop" data-user-id={props.userId} data-cover={props.cover?.url ?? ""}>
        {props.nextSteps}
      </div>
    ) : (
      <div data-testid="phase-marker" data-user-id={props.userId} data-cover-is-photo={String(!!props.coverIsPhoto)}>
        {props.phoneCover}
        {props.nextSteps}
      </div>
    ),
}));

// Task 16: the desktop tiles read the Home's one planning-data loader.
const loaderData = vi.hoisted(() => ({
  current: {
    datedStops: [],
    planStops: [] as unknown[],
    datedChapters: [] as unknown[],
    undatedChapterCount: 0,
    budget: { costCount: 0, grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } },
    upcomingPayments: [] as unknown[],
    steps: [] as unknown[],
    stillToBook: [] as unknown[],
    confirmations: [] as unknown[],
  },
}));
vi.mock("@/lib/desktop-home-loader", () => ({
  loadHomePlanningData: vi.fn(async () => loaderData.current),
}));
const loadTravellingHomeMock = vi.hoisted(() => vi.fn(async () => ({ kind: "no-dates" as const })));
vi.mock("@/lib/travelling-home-loader", () => ({ loadTravellingHome: loadTravellingHomeMock }));
vi.mock("@/lib/home-next-steps-loader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/home-next-steps-loader")>();
  return { ...actual, loadHomeNextSteps: vi.fn(actual.loadHomeNextSteps) };
});
vi.mock("@/components/trip/home/desktop/route-map-tile", () => ({
  RouteMapTile: (p: { stops: { name: string }[]; mountWhen?: unknown }) => (
    <div data-testid="route-map-tile" data-mount-when={String(p.mountWhen)}>{p.stops.map((s) => s.name).join(",")}</div>
  ),
}));

const { default: TripLayout } = await import("../layout");
const { default: TripHomePage } = await import("./page");

const BASE_TRIP = {
  id: "trip-1",
  name: "Test Trip",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
  homeCurrency: "GBP",
  drivingWindingFactor: 1.2,
  drivingAvgSpeedKph: 60,
  coverImageKey: null as string | null,
  coverAspect: null as number | null,
  homeName: null,
  homeLat: null,
  homeLng: null,
  homeCountryCode: null,
  roundTrip: false,
  chaptersEnabled: true,
  members: [],
  stops: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  requireTripAccessMock.mockResolvedValue({
    user: { id: "owner-1", email: "owner@example.com" },
    membership: { userId: "owner-1", role: "owner" },
  });
  mockDb.trip.findUnique.mockResolvedValue(BASE_TRIP);
  mockDb.stop.findMany.mockResolvedValue([]);
  mockDb.cost.findMany.mockResolvedValue([]);
  mockDb.transport.findFirst.mockResolvedValue(null);
  mockDb.attachment.findMany.mockResolvedValue([]);
  mockDb.tripMember.findMany.mockResolvedValue([]);
  latestReviewMock.mockResolvedValue(null);
  runningReviewMock.mockResolvedValue(null);
  listRemindersMock.mockResolvedValue([]);
  loaderData.current = {
    datedStops: [],
    planStops: [],
    datedChapters: [],
    undatedChapterCount: 0,
    budget: { costCount: 0, grandTotal: { costTotalMinor: 0, paidTotalMinor: 0 } },
    upcomingPayments: [],
    steps: [],
    stillToBook: [],
    confirmations: [],
  };
});

async function renderTripHome(tripId = "trip-1") {
  requestCache.reset();
  const params = Promise.resolve({ tripId });
  const pageEl = await TripHomePage({ params });
  const layoutEl = await TripLayout({ children: pageEl, params });
  await act(async () => {
    render(layoutEl);
  });
}

describe("Trip Home, composed with its layout", () => {
  it("renders the trip name as the page's single <h1> (owned by the layout)", async () => {
    await renderTripHome();
    // The desktop tree's own h1 is `hidden` below lg, the layout's is
    // lg:hidden on Home (R2) — exactly one of them outside the desktop tree.
    const desktop = screen.queryByTestId("desktop-home");
    const outside = screen
      .getAllByRole("heading", { level: 1, name: "Test Trip" })
      .filter((h) => !desktop?.contains(h));
    expect(outside).toHaveLength(1);
  });

  it("renders the trip's dates", async () => {
    await renderTripHome();
    expect(
      screen.getByText(formatDateRange(BASE_TRIP.startDate, BASE_TRIP.endDate)),
    ).toBeInTheDocument();
    expect(screen.queryByText("No dates yet")).not.toBeInTheDocument();
  });

  // Task 10: the cover's own kit-Card shape (2px border, hard shadow) is now
  // pinned by trip-cover-card.test.tsx directly — TripCoverCard is mocked
  // away here, so this only checks the Home wires a cover into the phone tree.
  it("renders the cover band in the phone tree", async () => {
    await renderTripHome();
    expect(screen.getByTestId("cover-art")).toBeInTheDocument();
  });

  it("names a past trip on its phone cover card, and no other phase", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2020-01-10" });
    await renderTripHome();
    const card = screen.getByTestId("cover-card");
    expect(within(card).getByText("Test Trip")).toHaveClass("absolute", "bottom-3", "left-3");
  });

  it("does not print the trip name on a planning trip's cover card", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2099-01-01", endDate: "2099-01-10" });
    await renderTripHome();
    for (const card of screen.queryAllByTestId("cover-card")) {
      expect(within(card).queryByText("Test Trip")).toBeNull();
    }
  });

  it("spaces the What's new banner below itself", async () => {
    await renderTripHome();
    expect(screen.getByTestId("whats-new")).toHaveClass("mb-6");
  });

  it("shows 'N open from the <date> review' when the latest finished Review has open Findings (R10)", async () => {
    latestReviewMock.mockResolvedValue({ id: "r1", startedAt: new Date("2026-10-18T04:05:00Z"), openCount: 2 });
    await renderTripHome();
    expect(latestReviewMock).toHaveBeenCalledWith("trip-1");
    for (const link of screen.getAllByRole("link", { name: "2 open from the 18 Oct review" })) {
      expect(link).toHaveAttribute("href", "/trips/trip-1/reviews");
    }
  });

  it("while Travelling the Review line sits inside the Phase, once per tree, not above them", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2035-01-01" });
    latestReviewMock.mockResolvedValue({ id: "r1", startedAt: new Date("2026-10-18T04:05:00Z"), openCount: 2 });
    await renderTripHome();
    const links = screen.getAllByRole("link", { name: "2 open from the 18 Oct review" });
    expect(links).toHaveLength(2);
    expect(screen.getByTestId("phase-marker").contains(links[0])).toBe(true);
    expect(screen.getByTestId("phase-desktop").contains(links[1])).toBe(true);
  });

  it.each([
    ["Sketching", { startDate: null, endDate: null }],
    ["Planning", { startDate: "2099-06-01", endDate: "2099-06-10" }],
    ["Past", { startDate: "2020-01-01", endDate: "2020-01-10" }],
  ])("while %s the Review line sits inside Next steps, once per tree, not above them", async (_phase, dates) => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...dates });
    latestReviewMock.mockResolvedValue({ id: "r1", startedAt: new Date("2026-10-18T04:05:00Z"), openCount: 2 });
    await renderTripHome();
    const links = screen.getAllByRole("link", { name: "2 open from the 18 Oct review" });
    expect(links).toHaveLength(2);
    expect(screen.getByTestId("phase-marker").contains(links[0])).toBe(true);
    expect(screen.getByTestId("desktop-home").contains(links[1])).toBe(true);
  });

  it("with steps, the Review line sits under the list's rows; with none, it stands bare with no heading", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2099-06-01", endDate: "2099-06-10" });
    latestReviewMock.mockResolvedValue({ id: "r1", startedAt: new Date("2026-10-18T04:05:00Z"), openCount: 2 });
    loaderData.current = { ...loaderData.current, planStops: [{ id: "s1" }] };
    await renderTripHome();
    for (const link of screen.getAllByRole("link", { name: "2 open from the 18 Oct review" })) {
      expect(link.closest('[data-testid="next-steps"]')).toBeNull();
    }
    expect(screen.queryByRole("heading", { name: /^Next steps/ })).toBeNull();
    cleanup();
    loaderData.current = {
      ...loaderData.current,
      steps: [{ id: "nudge-packing", title: "Start your packing list", href: "/trips/trip-1/checklists", severity: "info", source: "nudge" }],
    };
    await renderTripHome();
    for (const link of screen.getAllByRole("link", { name: "2 open from the 18 Oct review" })) {
      expect(link.closest('[data-testid="next-steps"]')).not.toBeNull();
    }
  });

  it("shows no Review line when there is nothing open", async () => {
    await renderTripHome();
    expect(screen.queryByRole("link", { name: /open from the/ })).toBeNull();
  });

  it("while a Review is running, Home's line says so and when to check back instead of a stale open count (spec 2026-10-18 A7)", async () => {
    latestReviewMock.mockResolvedValue({ id: "r1", startedAt: new Date("2026-10-18T04:05:00Z"), openCount: 2 });
    // Started just now (real time), so the check-back time is still ahead.
    runningReviewMock.mockResolvedValue({ startedAt: new Date() });
    await renderTripHome();
    expect(runningReviewMock).toHaveBeenCalledWith("trip-1");
    const [link] = screen.getAllByRole("link", { name: /^Review running, back around \d\d:\d\d$/ });
    expect(link).toHaveAttribute("href", "/trips/trip-1/reviews");
    expect(screen.queryByRole("link", { name: /open from the/ })).toBeNull();
  });

  it("a running Review past its check-back time says it is nearly done", async () => {
    runningReviewMock.mockResolvedValue({ startedAt: new Date(Date.now() - 6 * 60_000) });
    await renderTripHome();
    expect(screen.getAllByRole("link", { name: "Review running, nearly done" })[0]).toHaveAttribute("href", "/trips/trip-1/reviews");
  });

  it("exposes the derived Phase as a hidden data-trip-phase marker (for the layout audit)", async () => {
    await renderTripHome();
    const marker = document.querySelector("[data-trip-phase]");
    expect(marker).not.toBeNull();
    expect(marker).toHaveAttribute("hidden");
    // BASE_TRIP is Jan 2026 and "today" is real time, so the phase is past — assert it's a known phase, not a specific one.
    expect(["sketching", "planning", "final-prep", "travelling", "past"]).toContain(marker!.getAttribute("data-trip-phase"));
  });

  // Task 7 (Today's journal, spec K): PhaseTravelling loads the signed-in
  // Traveller's own Journal entry separately from everyone else's, so it
  // needs their id — the page's own `requireTripAccess` call already has
  // it (previously discarded).
  it("passes the signed-in Traveller's id to PhaseTravelling", async () => {
    mockDb.trip.findUnique.mockResolvedValue({
      ...BASE_TRIP,
      // Comfortably spans "now" regardless of the real clock, so this
      // fixture always lands in the Travelling phase.
      startDate: "2020-01-01",
      endDate: "2035-01-01",
    });
    requireTripAccessMock.mockResolvedValue({
      user: { id: "traveller-42", email: "cam@example.com" },
      membership: { userId: "traveller-42", role: "owner" },
    });

    await renderTripHome();

    const marker = document.querySelector('[data-trip-phase="travelling"]');
    expect(marker).not.toBeNull();
    expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-user-id", "traveller-42");
  });

  // Surprise (ADR 0051): every Home loader reads through the visibility
  // loader for the Traveller reading it, so the page hands each Phase its id.
  it("passes the signed-in Traveller's id to PhasePast, on both trees", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2020-01-10" });
    requireTripAccessMock.mockResolvedValue({
      user: { id: "traveller-42", email: "cam@example.com" },
      membership: { userId: "traveller-42", role: "owner" },
    });
    await renderTripHome();
    expect(document.querySelector('[data-trip-phase="past"]')).not.toBeNull();
    expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-user-id", "traveller-42");
    expect(screen.getByTestId("phase-desktop")).toHaveAttribute("data-user-id", "traveller-42");
  });

  it("passes the signed-in Traveller's id to PhasePlanning and the desktop planning loader", async () => {
    const { loadHomePlanningData } = await import("@/lib/desktop-home-loader");
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2099-06-01", endDate: "2099-06-10" });
    requireTripAccessMock.mockResolvedValue({
      user: { id: "traveller-42", email: "cam@example.com" },
      membership: { userId: "traveller-42", role: "owner" },
    });
    await renderTripHome();
    expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-user-id", "traveller-42");
    expect(vi.mocked(loadHomePlanningData).mock.calls[0][4]).toBe("traveller-42");
  });

  it("never runs the planning load while Past, whose Next steps are Reminders only", async () => {
    const { loadHomePlanningData } = await import("@/lib/desktop-home-loader");
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2020-01-10" });
    await renderTripHome();
    expect(loadHomePlanningData).not.toHaveBeenCalled();
  });

  it("while Travelling starts the Travelling Home load beside the planning load, not after it", async () => {
    const { loadHomePlanningData } = await import("@/lib/desktop-home-loader");
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2035-01-01" });
    let release!: (v: unknown) => void;
    vi.mocked(loadHomePlanningData).mockImplementationOnce(() => new Promise((r) => { release = r as (v: unknown) => void; }) as never);
    const pending = TripHomePage({ params: Promise.resolve({ tripId: "trip-1" }) });
    await vi.waitFor(() => expect(loadTravellingHomeMock).toHaveBeenCalledWith("trip-1", "owner-1"));
    release(loaderData.current);
    await pending;
  });

  it("while Travelling a failed Next steps load still renders the Phase in both trees, without the list, and logs the error", async () => {
    const { loadHomePlanningData } = await import("@/lib/desktop-home-loader");
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2035-01-01" });
    vi.mocked(loadHomePlanningData).mockRejectedValueOnce(new Error("flag detection broke"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await renderTripHome();
    expect(screen.getByTestId("phase-marker")).toBeInTheDocument();
    expect(screen.getByTestId("phase-desktop")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Next steps" })).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Next steps"), expect.any(Error));
    error.mockRestore();
  });

  it("does not wait for Next steps or the desktop tree before the phone lead renders", async () => {
    const { loadHomeNextSteps } = await import("@/lib/home-next-steps-loader");
    const { getUnreadActivityCount } = await import("@/lib/activity-reads");
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2035-01-01" });
    vi.mocked(loadHomeNextSteps).mockImplementationOnce(() => new Promise(() => {}));
    vi.mocked(getUnreadActivityCount).mockImplementationOnce(() => new Promise(() => {}));
    const pageEl = await TripHomePage({ params: Promise.resolve({ tripId: "trip-1" }) });
    await act(async () => {
      render(pageEl);
    });
    const phone = screen.getByTestId("phase-marker");
    expect(phone.closest(".lg\\:hidden")).not.toBeNull();
    expect(within(phone).getByTestId("next-steps-pending")).toBeInTheDocument();
    expect(screen.queryByTestId("desktop-home")).toBeNull();
    const skeleton = screen.getByTestId("home-section-skeleton");
    expect(skeleton.closest(".lg\\:hidden")).toBeNull();
  });

  it("while Planning starts the desktop header's reads beside the planning load, not after it", async () => {
    const { loadHomePlanningData } = await import("@/lib/desktop-home-loader");
    const { getUnreadActivityCount } = await import("@/lib/activity-reads");
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2099-06-01", endDate: "2099-06-10" });
    let release!: (v: unknown) => void;
    vi.mocked(loadHomePlanningData).mockImplementationOnce(() => new Promise((r) => { release = r as (v: unknown) => void; }) as never);
    const pending = TripHomePage({ params: Promise.resolve({ tripId: "trip-1" }) });
    await vi.waitFor(() => {
      expect(getUnreadActivityCount).toHaveBeenCalled();
      expect(mockDb.transport.findFirst).toHaveBeenCalled();
    });
    release(loaderData.current);
    await pending;
  });

  it.each([
    ["Sketching", { startDate: null, endDate: null }],
    ["Planning", { startDate: "2099-06-01", endDate: "2099-06-10" }],
    ["Travelling", { startDate: "2020-01-01", endDate: "2035-01-01" }],
  ])("does the heavy Home load once per request while %s, with the trip object PhasePlanning gets", async (_phase, dates) => {
    const { loadHomePlanningData } = await import("@/lib/desktop-home-loader");
    const trip = { ...BASE_TRIP, ...dates };
    mockDb.trip.findUnique.mockResolvedValue(trip);
    await renderTripHome();
    expect(loadHomePlanningData).toHaveBeenCalledTimes(1);
    expect(vi.mocked(loadHomePlanningData).mock.calls[0][3]).toBe(trip);
  });

  it.each([
    ["Sketching", { startDate: null, endDate: null }, 3],
    ["Planning", { startDate: "2099-06-01", endDate: "2099-06-10" }, 3],
    ["Travelling", { startDate: "2020-01-01", endDate: "2035-01-01" }, 2],
    ["Past", { startDate: "2020-01-01", endDate: "2020-01-10" }, 1],
  ])("while %s hands one Next steps list to each tree, with the same count", async (_phase, dates, count) => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...dates });
    listRemindersMock.mockResolvedValue([
      { id: "r1", title: "Print the tickets", date: new Date().toISOString().slice(0, 10), notes: null, stopId: null, stopName: null, itemId: null, itemTitle: null, transportId: null, transportLabel: null, dismissed: false },
    ]);
    loaderData.current = {
      ...loaderData.current,
      planStops: [{ id: "s1", name: "Paris", sortOrder: 0, lat: null, lng: null, countryCode: null, arriveDate: null, departDate: null, nights: 2 }],
      steps: [
        { id: "nudge-packing", title: "Start your packing list", href: "/trips/trip-1/checklists", severity: "info", source: "nudge" },
        { id: "stop-no-accom-s1", title: "Paris has no stay", href: "/trips/trip-1/plan", severity: "warning", source: "flag" },
      ],
    };
    await renderTripHome();
    const phone = within(screen.getByTestId("phase-marker")).getByTestId("next-steps");
    const desktop = within(screen.getByTestId("desktop-home")).getByTestId("next-steps");
    for (const list of [phone, desktop]) {
      expect(within(list).getByRole("heading", { level: 2, name: new RegExp(`^Next steps\\s*, ${count}$`) })).toBeInTheDocument();
    }
    expect(screen.getAllByTestId("next-steps")).toHaveLength(2);
    expect(screen.queryByText("Sort these out")).toBeNull();
    expect(screen.queryByText(/still to book/i)).toBeNull();
  });

  it("Got it on a Reminder in the phone tree drops the count in both trees, and Undo restores both", async () => {
    const { toast } = await import("@/components/ui/use-toast");
    const today = new Date().toISOString().slice(0, 10);
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2099-06-01", endDate: "2099-06-10" });
    listRemindersMock.mockResolvedValue([
      { id: "r1", title: "Print the tickets", date: today, notes: null, stopId: null, stopName: null, itemId: null, itemTitle: null, transportId: null, transportLabel: null, dismissed: false },
    ]);
    loaderData.current = {
      ...loaderData.current,
      planStops: [{ id: "s1", name: "Paris", sortOrder: 0, lat: null, lng: null, countryCode: null, arriveDate: null, departDate: null, nights: 2 }],
      steps: [{ id: "nudge-packing", title: "Start your packing list", href: "/trips/trip-1/checklists", severity: "info", source: "nudge" }],
    };
    await renderTripHome();
    const phone = () => within(screen.getByTestId("phase-marker")).getByTestId("next-steps");
    const desktop = () => within(screen.getByTestId("desktop-home")).getByTestId("next-steps");
    const count = (el: HTMLElement) => within(el).getByRole("heading", { level: 2 }).textContent;
    expect(count(phone())).toBe("Next steps, 2");
    await userEvent.setup().click(within(phone()).getByRole("button", { name: /^Got it/ }));
    expect(updateReminderMock).toHaveBeenCalledWith("r1", { dismissed: true });
    expect(count(phone())).toBe("Next steps, 1");
    expect(count(desktop())).toBe("Next steps, 1");
    expect(within(desktop()).queryByRole("link", { name: /Print the tickets/ })).toBeNull();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    const undo = (vi.mocked(toast).mock.calls.at(-1)![0].action as React.ReactElement<{ onClick: () => void }>).props.onClick;
    undo();
    await vi.waitFor(() => expect(count(desktop())).toBe("Next steps, 2"));
    expect(count(phone())).toBe("Next steps, 2");
  });

  it("renders no Next steps list in either tree when there is nothing to do and no Review line", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2020-01-10" });
    await renderTripHome();
    expect(screen.queryAllByTestId("next-steps")).toHaveLength(0);
  });

  // Spec E1/E2: on the Planning/Final-prep home the cover is a tile in the
  // phase's grid; every other phase keeps the full-width cover above it.
  describe("cover placement by Phase", () => {
    const FUTURE = { startDate: "2099-06-01", endDate: "2099-06-10" };

    it("hands the cover to the planning grid as a tile instead of a full-width band", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      await renderTripHome();
      const covers = screen.getAllByTestId("cover-art");
      expect(covers).toHaveLength(1);
      expect(covers[0].closest('[data-testid="cover-slot"]')).not.toBeNull();
    });

    it("tells the planning grid whether the cover is the Trip's photo, so it can put the route map there instead", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      await renderTripHome();
      expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-cover-is-photo", "false");
      cleanup();
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, coverImageKey: "k1" });
      await renderTripHome();
      expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-cover-is-photo", "true");
    });

    it("hands a past trip's phone cover to the Phase, which drops it when the route map is the only map", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2020-01-10", coverImageKey: "k1" });
      await renderTripHome();
      const marker = screen.getByTestId("phase-marker");
      expect(marker).toHaveAttribute("data-cover-is-photo", "true");
      expect(within(marker).getByTestId("cover-art")).toBeInTheDocument();
    });

    it("passes the Trip's photo, focal point and edit-lock through to CoverArt", async () => {
      mockDb.trip.findUnique.mockResolvedValue({
        ...BASE_TRIP,
        ...FUTURE,
        coverImageKey: "k1",
        coverFocalX: 0.3,
        coverFocalY: 0.7,
      });
      await renderTripHome();
      expect(coverArtMock).toHaveBeenCalledTimes(1);
      const props = coverArtMock.mock.calls[0][0];
      expect(props.photo).toEqual({
        url: "/api/trips/trip-1/cover?v=k1",
        focalX: 0.3,
        focalY: 0.7,
        version: "k1",
      });
      expect(props.canEdit).toBe(false);
      expect(props.box).toBe("band");
    });

    it("leaves the cover and hides What's new on a phone while Travelling", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2020-01-01", endDate: "2035-01-01" });
      await renderTripHome();
      expect(screen.queryByTestId("cover-art")).not.toBeInTheDocument();
      expect(screen.getByTestId("whats-new")).toHaveClass("max-lg:hidden");
    });

    it("keeps What's new visible on a Past trip", async () => {
      await renderTripHome();
      expect(screen.getByTestId("whats-new")).not.toHaveClass("max-lg:hidden");
    });

    it("keeps the full-width cover for a Past trip, first in the Phase", async () => {
      await renderTripHome(); // BASE_TRIP is January 2026 → past
      const marker = screen.getByTestId("phase-marker");
      expect(marker.firstElementChild).toBe(screen.getByTestId("cover-card"));
    });
  });

  // Spec 2026-10-05 §I: below lg, a portrait photo shows whole in a small
  // frame beside the trip name (the layout's h1) instead of the band.
  describe("portrait cover on a phone", () => {
    const FUTURE = { startDate: "2099-06-01", endDate: "2099-06-10" };
    const PORTRAIT = { coverImageKey: "k1", coverAspect: 0.75 };

    it("puts a portrait frame beside the trip name and hides the band below lg (Past)", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...PORTRAIT });
      await renderTripHome();
      const frame = screen.getByTestId("portrait-cover");
      const h1 = document.querySelector("[data-trip-header] h1")!;
      expect(h1).toHaveTextContent("Test Trip");
      expect(frame.parentElement).toContainElement(h1 as HTMLElement);
      expect(frame.querySelector("img")).toHaveAttribute("src", "/api/trips/trip-1/cover?v=k1");
      expect(frame.querySelector("img")).toHaveAttribute("data-fit", "cover");
      // Two TripCoverCard mocks exist now: the band and the frame's own
      // (smaller) card — both share the mocked "cover-card" testid, so scope
      // to the one outside the frame rather than getByTestId (ambiguous).
      const bandCard = screen.getAllByTestId("cover-card").find((el) => !frame.contains(el))!;
      expect(bandCard.className.split(/\s+/)).toContain("max-lg:hidden");
    });

    it("hides the Planning grid's cover cell below lg and hands the countdown the photo instead of a header frame", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, ...PORTRAIT, coverFocalX: 0.25, coverFocalY: 0.75 });
      await renderTripHome();
      expect(screen.queryByTestId("portrait-cover")).toBeNull();
      expect(screen.getByTestId("cover-slot")).toHaveAttribute("data-cover-class", "max-lg:hidden");
      expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-phone-cover", "/api/trips/trip-1/cover?v=k1");
    });

    it.each([
      ["a landscape photo", { coverImageKey: "k1", coverAspect: 1.5 }],
      ["a square photo", { coverImageKey: "k1", coverAspect: 1 }],
      ["a photo whose aspect is unknown", { coverImageKey: "k1", coverAspect: null }],
      ["no photo (generated art)", { coverImageKey: null, coverAspect: 0.75 }],
    ])("keeps the band and shows no frame for %s", async (_label, cover) => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...cover });
      await renderTripHome();
      expect(screen.queryByTestId("portrait-cover")).toBeNull();
      expect(screen.getByTestId("cover-card").className.split(/\s+/)).not.toContain("max-lg:hidden");
    });

    it("keeps the Planning cover cell visible for a landscape photo, with no phone cover photo", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, coverImageKey: "k1", coverAspect: 1.5 });
      await renderTripHome();
      expect(screen.getByTestId("cover-slot")).toHaveAttribute("data-cover-class", "");
      expect(screen.getByTestId("phase-marker")).toHaveAttribute("data-phone-cover", "");
    });
  });

  // Task 15 (spec C): at lg+ the Sketching/Planning/Final-prep Home is the
  // desktop layout (header + 12-col grid); below lg the phone Phase tree is
  // unchanged. CSS switches between them, so both are in the DOM here.
  describe("desktop Home (lg+)", () => {
    const FUTURE = { startDate: "2099-06-01", endDate: "2099-06-10" };
    const ME = { id: "owner-1", name: "Cameron Williams", image: null, displayName: "Cam W", photoKey: null, photoUpdatedAt: null };

    it("renders the desktop tree inside hidden lg:flex and the phone tree inside lg:hidden", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(desktop.className).toMatch(/(^|\s)hidden(\s|$)/);
      expect(desktop.className).toContain("lg:flex");
      const phone = screen.getByTestId("phase-marker").closest(".lg\\:hidden") as HTMLElement;
      expect(phone).not.toBeNull();
      expect(phone.contains(desktop)).toBe(false);
      expect(desktop.contains(screen.getByTestId("phase-marker"))).toBe(false);
    });

    it("has no quick actions, stat tiles, cover band or currency chips on desktop", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(desktop.textContent).not.toMatch(/Add a cost/);
      expect(desktop.querySelector('[data-testid="cover-art"]')).toBeNull();
    });

    it("greets the signed-in Traveller by their display name's first word and shows the header h1", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, members: [{ user: ME }] });
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(desktop.textContent).toContain("Hey Cam");
      expect(desktop.querySelector("h1")?.textContent).toBe("Test Trip");
      expect(desktop.textContent).toContain("1–10 Jun 2099 · GBP");
    });

    it("passes each Traveller's mobile and emergency contact to the header's sheet, and never bank details", async () => {
      const withDetails = {
        ...ME,
        travellerDetails: { mobile: "0400 111 222", emergencyName: "Mum", emergencyPhone: "0400 333 444" },
      };
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, members: [{ user: withDetails }] });
      await renderTripHome();
      const select = mockDb.trip.findUnique.mock.calls[0][0].select.members.select.user.select;
      expect(select.travellerDetails).toEqual({ select: { mobile: true, emergencyName: true, emergencyPhone: true } });
      const desktop = screen.getByTestId("desktop-home");
      await userEvent.click(within(desktop).getByRole("button", { name: /^Travellers \(1\)/ }));
      const dialog = screen.getByRole("dialog", { name: "Travellers" });
      expect(dialog.textContent).toContain("0400 111 222");
      expect(dialog.textContent).toContain("Emergency: Mum 0400 333 444");
      expect(dialog.textContent).not.toContain("bank");
    });

    it("shows 'Pick your dates' for a date-less (Sketching) trip", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: null, endDate: null });
      await renderTripHome();
      expect(screen.getByTestId("desktop-home").textContent).toContain("Pick your dates");
    });

    it("the hero badge says Sketching for a date-less trip, not PLANNING (spec 2026-10-12 W9)", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: null, endDate: null });
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(within(desktop).getByText("Sketching")).toBeInTheDocument();
      expect(within(desktop).queryByText("PLANNING")).toBeNull();
    });

    it("puts the first transport leg on the countdown tile", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, homeName: "Sydney" });
      mockDb.transport.findFirst.mockResolvedValue({
        depAt: new Date("2099-06-01T09:00:00Z"),
        depPlace: null,
        arrPlace: null,
        depIsHome: true,
        fromStop: null,
        toStop: { name: "Denpasar, Bali" },
      });
      await renderTripHome();
      expect(screen.getByTestId("desktop-home").textContent).toContain("Mon 1 Jun · Sydney → Denpasar, Bali");
    });

    it("dates a first leg leaving a place with its own zone in that zone", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, homeName: "Sydney" });
      mockDb.transport.findFirst.mockResolvedValue({
        // 2099-06-01T20:00Z is Tue 2 Jun 03:00 in Bangkok.
        depAt: new Date("2099-06-01T20:00:00Z"),
        depPlace: "Bangkok (BKK)",
        arrPlace: null,
        depIsHome: false,
        depTimezone: "Asia/Bangkok",
        fromStop: null,
        toStop: { name: "Denpasar, Bali" },
      });
      await renderTripHome();
      expect(screen.getByTestId("desktop-home").textContent).toContain("Tue 2 Jun · Bangkok (BKK) → Denpasar, Bali");
    });

    it("counts rough Chapters too in the countdown tile's Chapters stat", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      loaderData.current = {
        ...loaderData.current,
        datedChapters: [{ id: "c1", name: "Bali", colour: "coral", startDate: "2099-06-01", endDate: "2099-06-05" }],
        undatedChapterCount: 2,
      };
      await renderTripHome();
      const row = screen.getByTestId("desktop-home").querySelector('[aria-label="Trip at a glance"]');
      expect([...row!.querySelectorAll("li")].map((li) => li.textContent)).toContain("3Chapters");
    });

    it("fills the grid with Trip cost, Route map and Next steps", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE, homeCurrency: "AUD" });
      loaderData.current = {
        ...loaderData.current,
        planStops: [
          { id: "s1", name: "Paris", sortOrder: 0, lat: 48.8, lng: 2.3, countryCode: "fr", arriveDate: null, departDate: null, nights: 2 },
          { id: "s2", name: "Nowhere", sortOrder: 1, lat: null, lng: null, countryCode: null, arriveDate: null, departDate: null, nights: 1 },
        ],
        budget: { costCount: 4, grandTotal: { costTotalMinor: 1_110_000, paidTotalMinor: 400_000 } },
        upcomingPayments: [{ costId: "c1", label: "Kuta pool villa", costMinor: 11_520, currency: "AUD", homeMinor: 11_520, homeCurrency: "AUD", dueDate: "2099-05-20", daysUntil: 3 }],
        steps: [{ id: "nudge-packing", title: "Start your packing list", href: "/trips/trip-1/checklists", severity: "info", source: "nudge" }],
      };
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(desktop.textContent).toContain("$11.1k");
      expect(desktop.textContent).toContain("$115.20");
      expect(desktop.textContent).toContain("Kuta pool villa");
      expect(desktop.querySelector('[data-testid="route-map-tile"]')?.textContent).toBe("Paris");
      expect(desktop.querySelector('[data-testid="route-map-tile"]')).toHaveAttribute("data-mount-when", "desktop");
      const steps = within(desktop).getByTestId("next-steps");
      expect(within(steps).getByRole("heading", { level: 2, name: /^Next steps/ })).toBeInTheDocument();
      expect(steps.textContent).toContain("Start your packing list");
    });

    it("suggests adding a Stop in Next steps, in both trees, when a Planning trip has none", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      await renderTripHome();
      expect(within(screen.getByTestId("desktop-home")).getByTestId("next-steps").textContent).toContain("Add your first stop");
      expect(within(screen.getByTestId("phase-marker")).getByTestId("next-steps").textContent).toContain("Add your first stop");
    });

    it("leaves the first Stop out of a Sketching trip's list, where the empty state already asks for one", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: null, endDate: null });
      await renderTripHome();
      expect(screen.queryByText("Add your first stop")).toBeNull();
    });

    it("lists a thing still To book as a Next step on the desktop grid, with no Still to book row", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      loaderData.current = {
        ...loaderData.current,
        planStops: [{ id: "s1", name: "Paris", sortOrder: 0, lat: null, lng: null, countryCode: null, arriveDate: null, departDate: null, nights: 2 }],
        stillToBook: [{ id: "leg-1", kind: "TRANSPORT", title: "Train · A → B", subtitle: "Book by Sat 1 May", href: "/trips/trip-1/day/2026-01-04", bookBy: "2099-01-01" }],
      };
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(within(desktop).queryByRole("heading", { name: /still to book/i })).toBeNull();
      expect(within(within(desktop).getByTestId("next-steps")).getByRole("link", { name: /Train · A → B/ })).toHaveAttribute("href", "/trips/trip-1/day/2026-01-04");
    });

    it("gives the desktop route map the whole row when there is nothing to do", async () => {
      mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...FUTURE });
      loaderData.current = {
        ...loaderData.current,
        planStops: [{ id: "s1", name: "Paris", sortOrder: 0, lat: 48.8, lng: 2.3, countryCode: "fr", arriveDate: null, departDate: null, nights: 2 }],
      };
      await renderTripHome();
      const desktop = screen.getByTestId("desktop-home");
      expect(within(desktop).queryByTestId("next-steps")).toBeNull();
      expect(desktop.querySelector('[data-testid="route-map-tile"]')!.parentElement).toHaveClass("col-span-12");
    });

    // Task 17 (spec D): Travelling and Past get their own desktop layouts.
    const TRAVELLING = { startDate: "2020-01-01", endDate: "2035-01-01" };

    it("renders the Travelling desktop tree — header h1 plus the Phase's desktop grid — beside the phone tree", async () => {
      mockDb.trip.findUnique.mockResolvedValue({
        ...BASE_TRIP,
        ...TRAVELLING,
        coverImageKey: "covers/k1",
        members: [{ user: ME }],
      });
      await renderTripHome();
      expect(document.querySelector('[data-trip-phase="travelling"]')).not.toBeNull();
      const desktop = screen.getByTestId("desktop-home");
      expect(desktop.className).toContain("lg:flex");
      expect(desktop.querySelector("h1")?.textContent).toBe("Test Trip");
      expect(desktop.textContent).toContain("Hey Cam");
      const grid = screen.getByTestId("phase-desktop");
      expect(desktop.contains(grid)).toBe(true);
      expect(grid).toHaveAttribute("data-user-id", "owner-1");
      expect(grid.getAttribute("data-cover")).toBe("/api/trips/trip-1/cover?v=covers%2Fk1");
      // The phone Phase stays below lg.
      const phone = screen.getByTestId("phase-marker");
      expect(phone.closest(".lg\\:hidden")).not.toBeNull();
    });

    describe("the Saved for offline line, in the header's meta line", () => {
      const inDays = (n: number) => addDays(new Date().toISOString().slice(0, 10), n);

      it("is there while Travelling", async () => {
        mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, ...TRAVELLING });
        await renderTripHome();
        expect(within(screen.getByTestId("desktop-home").querySelector("header")!).getByTestId("offline-line")).toBeInTheDocument();
      });

      it("is there in Final prep", async () => {
        mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: inDays(5), endDate: inDays(20) });
        await renderTripHome();
        expect(document.querySelector('[data-trip-phase="final-prep"]')).not.toBeNull();
        expect(within(screen.getByTestId("desktop-home").querySelector("header")!).getByTestId("offline-line")).toBeInTheDocument();
      });

      it("is not there in Planning", async () => {
        mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: inDays(60), endDate: inDays(75) });
        await renderTripHome();
        expect(document.querySelector('[data-trip-phase="planning"]')).not.toBeNull();
        expect(within(screen.getByTestId("desktop-home")).queryByTestId("offline-line")).toBeNull();
      });
    });

    it("renders the Past desktop tree with the header h1 and the Phase's desktop grid", async () => {
      await renderTripHome(); // BASE_TRIP → past
      expect(document.querySelector('[data-trip-phase="past"]')).not.toBeNull();
      const desktop = screen.getByTestId("desktop-home");
      expect(desktop.querySelector("h1")?.textContent).toBe("Test Trip");
      expect(desktop.contains(screen.getByTestId("phase-desktop"))).toBe(true);
      expect(screen.getByTestId("phase-desktop").getAttribute("data-cover")).toBe("");
      // The phone tree keeps its full-width cover band; the desktop tree has none.
      expect(desktop.querySelector('[data-testid="cover-art"]')).toBeNull();
      expect(screen.getByTestId("phase-marker").closest(".lg\\:hidden")).not.toBeNull();
    });
  });
});

describe("Trip Home reads (spec 2026-10-06 §C)", () => {
  it("reads the Trip, its cover Stops and the viewer's Trips in one wave", async () => {
    let release!: (v: unknown) => void;
    mockDb.trip.findUnique.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const pending = TripHomePage({ params: Promise.resolve({ tripId: "trip-1" }) });
    await vi.waitFor(() => {
      expect(mockDb.stop.findMany).toHaveBeenCalled();
      expect(mockDb.tripMember.findMany).toHaveBeenCalled();
    });
    release(BASE_TRIP);
    await pending;
  });

  it("Home reads the Trip through `readTripShell`", async () => {
    await renderTripHome();
    expect(mockDb.trip.findUnique).toHaveBeenCalledTimes(1);
    expect(mockDb.trip.findUnique.mock.calls[0][0]).toEqual({ where: { id: "trip-1" }, select: TRIP_SHELL_SELECT });
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDays } from "@/lib/dates";
import { todayISOInZone } from "@/lib/tz";

vi.mock("@/lib/what-if", () => ({ WHAT_IF_PLANS_HIDDEN: false }));

// layout.tsx is an async server component. DB access, server actions and leaf
// components are mocked; leaf components are marker-mocked so we can assert
// presence/absence and props without depending on their internals.
//
// Device reporting (formerly PushTimezoneSync, mounted here with a
// `pushSubscription.findFirst` query feeding it) moved to DeviceSync, mounted
// app-wide in app/(app)/layout.tsx instead — see
// components/account/device-sync.test.tsx for its coverage. This layout no
// longer reads pushSubscription at all.

const mockDb = vi.hoisted(() => ({
  trip: { findUnique: vi.fn() },
  attachment: { findMany: vi.fn() },
  stop: { findMany: vi.fn() },
  cost: { findMany: vi.fn() },
}));

const requireTripAccessMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: { id: "owner-1", email: "owner@example.com" },
    membership: { userId: "owner-1", role: "owner" },
  })),
);

// TripHeaderFrame (client) reads the pathname to hide the header on Home at lg+.
const mockUsePathname = vi.hoisted(() => vi.fn(() => "/trips/trip-1/plan"));
// SectionTransition (ADR 0063) reads this from the layout.
vi.mock("next/navigation", () => ({ notFound: vi.fn(), usePathname: () => mockUsePathname(), useSelectedLayoutSegment: () => null }));
// The md+ rail is AppShellRail in the app layout (ADR 0062, amended
// 2026-09-29); this layout only publishes the Trip into it. Marker-mock the
// publisher so what it publishes (id, slug, Days target, switcher, counts
// stamp) is inspectable here.
vi.mock("@/components/shell/rail-trip", () => ({
  RailTripPublisher: ({
    id,
    slug,
    daysHref,
    switcher,
    countsStamp,
    ...rest
  }: {
    id: string;
    slug: string;
    name: string;
    daysHref: string | null;
    switcher?: React.ReactNode;
    countsStamp?: number;
  }) => (
    <div
      data-testid="rail-trip"
      data-trip-id={id}
      data-slug={slug}
      data-days-href={daysHref ?? ""}
      data-counts-stamp={countsStamp ?? ""}
      data-has-counts={"counts" in rest ? "yes" : "no"}
    >
      {switcher}
    </div>
  ),
}));
// The real TripSwitcherFromContext reads ShellUserProvider, which this
// isolated layout test doesn't mount — marker-mock it (Task 12), like the
// other leaf components below, so the switcher slot and the header's compact
// pill both render something inspectable instead of null.
vi.mock("@/components/shell/trip-switcher", () => ({
  TripSwitcherFromContext: ({
    tripId,
    fallbackName,
    variant,
  }: {
    tripId: string;
    fallbackName: string;
    variant?: "card" | "pill";
  }) => (
    <div data-testid={`trip-switcher-${variant ?? "card"}`} data-trip-id={tripId}>
      {fallbackName}
    </div>
  ),
}));
vi.mock("@/lib/db", () => ({ db: mockDb }));
const { loadNavCountsMock, loadMoneyDueCountMock } = vi.hoisted(() => ({
  loadNavCountsMock: vi.fn(async () => ({ flags: 1, wishlist: 1 })),
  loadMoneyDueCountMock: vi.fn(async () => 1),
}));
vi.mock("@/lib/nav-counts", () => ({ loadNavCounts: loadNavCountsMock }));
vi.mock("@/lib/money/due-count", () => ({ loadMoneyDueCount: loadMoneyDueCountMock }));
vi.mock("@/lib/guards", () => ({
  requireTripAccess: requireTripAccessMock,
}));
vi.mock("@/lib/activity-reads", () => ({
  getUnreadActivityCount: vi.fn(async () => 0),
  getRecentActivity: vi.fn(async () => []),
}));
vi.mock("@/server/actions/activity", () => ({}));
vi.mock("@/lib/fork-reads", () => ({
  listForks: vi.fn(async () => []),
}));
vi.mock("@/server/actions/forks", () => ({}));
vi.mock("@/components/trip/trip-refresher", () => ({ TripRefresher: () => null }));
vi.mock("@/components/trip/home-preloader", () => ({ HomePreloader: () => null }));
vi.mock("@/components/trip/mobile-tab-bar", () => ({ MobileTabBar: () => null }));
vi.mock("@/components/trip/notification-bell", () => ({
  NotificationBell: ({ className }: { className?: string }) => <div data-testid="bell" className={className} />,
}));
vi.mock("@/components/trip/share-chooser", () => ({
  ShareChooserMount: () => null,
  ShareTripButton: ({ className }: { className?: string }) => <div data-testid="share" className={className} />,
}));
vi.mock("@/components/trip/fork-switcher", () => ({
  ForkSwitcher: () => <div data-testid="fork-switcher" />,
}));
vi.mock("@/components/offline-warmer", () => ({
  OfflineWarmer: ({ tripId, paths }: { tripId: string; paths: string[] }) => (
    <div data-testid="offline-warmer" data-trip-id={tripId} data-paths={paths.join(" ")} />
  ),
}));
vi.mock("@/components/feedback/feedback-trip-marker", () => ({
  FeedbackTripMarker: () => null,
}));
vi.mock("@/components/usage/usage-trip", () => ({
  UsageTrip: (p: { tripId: string; startDate: string | null; endDate: string | null; zone: string }) => (
    <div data-testid="usage-trip" data-trip-id={p.tripId} data-start={p.startDate} data-end={p.endDate} data-zone={p.zone} />
  ),
}));
vi.mock("@/components/trips/cover-photo-image", () => ({
  CoverPhotoImage: (p: { url: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img data-testid="cover-photo" src={p.url} alt={p.alt} />
  ),
}));

// Surprise (ADR 0051): the layout asks the visibility loader and spreads its
// fragment into the warm list's Attachment read; the loader is tested on its own.
const { loadSurpriseVisibilityMock } = vi.hoisted(() => ({ loadSurpriseVisibilityMock: vi.fn() }));
vi.mock("@/lib/surprise-visibility", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/surprise-visibility")>();
  return { ...actual, loadSurpriseVisibility: loadSurpriseVisibilityMock };
});

const { default: TripLayout, generateMetadata } = await import("./layout");
const { useTripCurrencies } = await import("@/components/money/trip-currencies-context");
const { NO_SURPRISES } = await import("@/lib/surprise-visibility");
const { hiddenVisibility, MARKER_WHERE } = await import("@/test/helpers/surprise-visibility");

const BASE_TRIP = {
  id: "trip-1",
  name: "Test Trip",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
  homeCurrency: "GBP",
  members: [],
  stops: [],
  forksEnabled: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockDb.trip.findUnique.mockResolvedValue(BASE_TRIP);
  mockDb.attachment.findMany.mockResolvedValue([]);
  mockDb.stop.findMany.mockResolvedValue([]);
  mockDb.cost.findMany.mockResolvedValue([]);
  loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
  mockUsePathname.mockReturnValue("/trips/trip-1/plan");
});

async function renderLayout() {
  const jsx = await TripLayout({
    children: <div>child content</div>,
    params: Promise.resolve({ tripId: "trip-1" }),
  });
  render(jsx);
}

describe("TripLayout", () => {
  it("renders without querying pushSubscription — device reporting moved to DeviceSync app-wide", async () => {
    await renderLayout();

    expect(mockDb.trip.findUnique).toHaveBeenCalled();
    expect(screen.getByText("Test Trip", { selector: "h1" })).toBeInTheDocument();
    expect(screen.queryByTestId("push-timezone-sync")).not.toBeInTheDocument();
  });

  it("pads the page bottom for the tab bar alone, print unchanged", async () => {
    await renderLayout();
    // The padded content wrapper is OfflineWarmer's parent (see the layout's "Page content" block).
    const classes = screen.getByTestId("offline-warmer").parentElement!.className.split(/\s+/);
    expect(classes).toContain("pb-[calc(var(--tp-tab-bar-h)+1rem+env(safe-area-inset-bottom))]");
    expect(classes).toContain("md:pb-6");
    expect(classes).toContain("print:pb-6");
    expect(classes).toContain("pt-4");
    expect(classes).toContain("sm:pt-6");
    expect(classes).toContain("max-sm:[[data-trip-home]+&]:pt-3");
    expect(classes).toContain("max-sm:[[data-trip-day]+&]:pt-1");
    expect(classes.some((c) => /^(sm:)?py-/.test(c))).toBe(false);
  });

  it("puts the actions inside the dates line on a phone, with a short date range", async () => {
    mockDb.trip.findUnique.mockResolvedValue({
      ...BASE_TRIP,
      members: [{ user: { id: "u1", name: "Alice", image: null } }],
    });
    await renderLayout();
    const line = document.querySelector("[data-trip-header-line]")!;
    expect(line.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "justify-between", "gap-y-2", "sm:contents"]));
    expect(within(line as HTMLElement).getByRole("button", { name: "Travellers (1)" })).toBeInTheDocument();
  });

  it("on a phone the dates line has no currency badge and smaller buttons; sm+ keeps the badge and full size", async () => {
    mockDb.trip.findUnique.mockResolvedValue({
      ...BASE_TRIP,
      members: [
        { user: { id: "u1", name: "Alice", image: null } },
        { user: { id: "u2", name: "Bob", image: null } },
      ],
    });
    await renderLayout();
    const line = document.querySelector<HTMLElement>("[data-trip-header-line]")!;
    expect(within(line).queryByText("GBP")).toBeNull();
    expect(screen.getAllByText("GBP")).toHaveLength(1);
    for (const id of ["share", "bell"]) {
      expect(within(line).getByTestId(id).className.split(/\s+/)).toEqual(expect.arrayContaining(["size-9", "sm:size-11", "tap-target"]));
    }
    const avatars = within(line).getByRole("button", { name: "Travellers (2)" }).querySelectorAll("[title]");
    expect(avatars).toHaveLength(2);
    for (const avatar of avatars) expect(avatar.className.split(/\s+/)).toEqual(expect.arrayContaining(["size-7", "sm:size-8"]));
  });

  it("on a phone, sits the trip name about 14px under the top bar (10px padding + the h1's leading), only where the header shows", async () => {
    await renderLayout();
    const content = document.querySelector("[data-trip-content]")!.className.split(/\s+/);
    expect(content).toContain("pt-6");
    expect(content).toContain("max-sm:has-[[data-trip-header]:not([data-trip-page-header])]:pt-2.5");
    expect(content.filter((c) => /^(sm|md|lg|xl):pt-/.test(c))).toEqual([]);
  });

  it("marks the trip header block with data-trip-header (hook for the print route's hide list)", async () => {
    await renderLayout();
    const header = document.querySelector("[data-trip-header]");
    expect(header).toBeInTheDocument();
    expect(header).toContainElement(screen.getByText("Test Trip", { selector: "h1" }));
  });

  it("marks the trip shell and centres content at the wide width right of the rail", async () => {
    await renderLayout();
    const shell = document.querySelector("[data-trip-shell]")!;
    expect(shell).not.toBeNull();
    const content = document.querySelector("[data-trip-content]")!;
    expect(content.className).toContain("min-w-0");
    expect(content.className).toContain("flex-1");
    expect(content.firstElementChild!.className).toContain("max-w-page-wide");
  });

  // Controller ruling R2: the layout's header stays below lg everywhere; on
  // Home and the Day view it is lg:hidden (those pages render their own
  // desktop header — Task 15; spec 2026-09-27 §C, where the date is the h1).
  it("hides the trip header at lg+ on Home", async () => {
    mockUsePathname.mockReturnValue("/trips/trip-1");
    await renderLayout();
    const header = document.querySelector("[data-trip-header]")!;
    expect(header.className.split(/\s+/)).toContain("lg:hidden");
  });

  // The Day view hides it at every width: its own header carries the switcher
  // pill and bell below lg (Task 11, one h1 = the date).
  it.each(["/trips/trip-1/day", "/trips/trip-1/day/2026-01-02"])(
    "hides the trip header at every width on %s",
    async (path) => {
      mockUsePathname.mockReturnValue(path);
      await renderLayout();
      const header = document.querySelector("[data-trip-header]")!;
      expect(header.className.split(/\s+/)).toContain("hidden");
    },
  );

  it.each(["/trips/trip-1/print"])(
    "keeps the trip header at every width on %s",
    async (path) => {
      mockUsePathname.mockReturnValue(path);
      await renderLayout();
      const header = document.querySelector("[data-trip-header]")!;
      expect(header.className).not.toContain("hidden");
      expect(header).toContainElement(screen.getByText("Test Trip", { selector: "h1" }));
    },
  );

  it.each(["files", "activity", "compare", "journal", "more", "help", "budget", "plan", "checklists", "calendar", "wishlist", "settings", "summary"])(
    "hides the trip header at every width on the PageHeader route /%s",
    async (seg) => {
      mockUsePathname.mockReturnValue(`/trips/trip-1/${seg}`);
      await renderLayout();
      expect(document.querySelector("[data-trip-header]")!.className.split(/\s+/)).toContain("hidden");
    },
  );

  it("starts the content flush under the header on a PageHeader route, so the page keeps one gap under the top bar", async () => {
    await renderLayout();
    const wrapper = screen.getByTestId("offline-warmer").parentElement!;
    expect(wrapper.className.split(/\s+/)).toContain("[[data-trip-page-header]+&]:pt-0");
  });

  it("publishes this Trip into the persistent rail, with the trip name in the switcher slot", async () => {
    await renderLayout();
    const sidebar = screen.getByTestId("rail-trip");
    expect(sidebar).toHaveAttribute("data-trip-id", "trip-1");
    expect(sidebar).toHaveAttribute("data-slug", "trip-1");
    expect(sidebar).toHaveAttribute("data-days-href", "/trips/trip-1/day/2026-01-01");
    expect(sidebar).toHaveTextContent("Test Trip");
  });

  it("mounts the Usage marker once, with the Trip's id, both dates and its zone", async () => {
    await renderLayout();
    const marker = screen.getByTestId("usage-trip");
    expect(screen.getAllByTestId("usage-trip")).toHaveLength(1);
    expect(marker).toHaveAttribute("data-trip-id", "trip-1");
    expect(marker).toHaveAttribute("data-start", "2026-01-01");
    expect(marker).toHaveAttribute("data-end", "2026-01-10");
    expect(marker.getAttribute("data-zone")).toMatch(/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/);
  });

  it("mounts no rail of its own (AppShellRail in the app layout is the only one)", async () => {
    await renderLayout();
    expect(screen.queryByRole("navigation", { name: "Trip sections" })).toBeNull();
    expect(screen.queryByTestId("sidebar")).toBeNull();
  });

  // Task 12: the sidebar's switcher slot is the full "card" switcher; the
  // trip header additionally carries a compact "pill" one for 768–1279px
  // (the Dock band — the full sidebar isn't there yet, and the header's own
  // ?plan= threading has nothing to do with which trip is in view).
  it("publishes the card-variant switcher for the sidebar slot", async () => {
    await renderLayout();
    const sidebar = screen.getByTestId("rail-trip");
    expect(within(sidebar).getByTestId("trip-switcher-card")).toHaveAttribute("data-trip-id", "trip-1");
  });

  // The sidebar fetches its own counts, and only when it is shown
  // (components/shell/use-nav-counts.ts); the layout hands it a stamp of this
  // render to refetch on, and never counts anything itself.
  it("publishes a counts stamp for the sidebar instead of the counts", async () => {
    const before = Date.now();
    await renderLayout();
    const after = Date.now();
    const sidebar = screen.getByTestId("rail-trip");
    const stamp = Number(sidebar.getAttribute("data-counts-stamp"));
    expect(stamp).toBeGreaterThanOrEqual(before);
    expect(stamp).toBeLessThanOrEqual(after);
    expect(sidebar).toHaveAttribute("data-has-counts", "no");
    expect(loadNavCountsMock).not.toHaveBeenCalled();
    expect(loadMoneyDueCountMock).not.toHaveBeenCalled();
  });

  it("puts a pill-variant switcher in the trip header, shown only 768–1279px (md:flex xl:hidden)", async () => {
    await renderLayout();
    const pill = screen.getByTestId("trip-switcher-pill");
    expect(pill).toHaveAttribute("data-trip-id", "trip-1");
    const band = pill.parentElement!;
    for (const c of ["hidden", "md:flex", "xl:hidden"]) {
      expect(band.className.split(/\s+/)).toContain(c);
    }
  });

  // LA-050: the avatar stack becomes one 44px link to Settings → Travellers,
  // with an accessible name that includes the member count.
  // Spec 2026-10-05 §I: the portrait frame belongs to Home only.
  it("shows the portrait cover frame beside the name on Home only", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, coverImageKey: "k1", coverAspect: 0.75 });
    mockUsePathname.mockReturnValue("/trips/trip-1/plan");
    await renderLayout();
    expect(screen.queryByTestId("portrait-cover")).toBeNull();
  });

  describe("portrait cover frame by Phase on Home", () => {
    const today = todayISOInZone("UTC");
    const cover = { ...BASE_TRIP, coverImageKey: "k1", coverAspect: 0.75 };
    it.each([
      ["sketching", null, null, true],
      ["planning", addDays(today, 10), addDays(today, 20), false],
      ["final-prep", addDays(today, 2), addDays(today, 8), false],
      ["travelling", addDays(today, -5), addDays(today, 5), false],
      ["past", addDays(today, -20), addDays(today, -10), true],
    ])("%s", async (_phase, startDate, endDate, shown) => {
      mockDb.trip.findUnique.mockResolvedValue({ ...cover, startDate, endDate });
      mockUsePathname.mockReturnValue("/trips/trip-1");
      await renderLayout();
      expect(screen.queryByTestId("portrait-cover") !== null).toBe(shown);
    });
  });

  it("Traveller avatars are one 44px button that opens the Travellers' contacts", async () => {
    mockDb.trip.findUnique.mockResolvedValue({
      ...BASE_TRIP,
      members: [
        { user: { id: "u1", name: "Alice", image: null } },
        { user: { id: "u2", name: "Bob", image: null } },
      ],
    });
    await renderLayout();
    const button = screen.getByRole("button", { name: "Travellers (2)" });
    expect(button.className).toContain("min-h-11");
    expect(screen.queryByRole("link", { name: "Travellers (2)" })).toBeNull();
    await userEvent.click(button);
    expect(screen.getByRole("link", { name: "Manage in Settings" })).toHaveAttribute("href", "/trips/trip-1/settings#travellers");
  });

  it("overlaps Traveller avatars by 6px and rings each one so both initials read", async () => {
    mockDb.trip.findUnique.mockResolvedValue({
      ...BASE_TRIP,
      members: [
        { user: { id: "u1", name: "Alice", image: null } },
        { user: { id: "u2", name: "Bob", image: null } },
      ],
    });
    await renderLayout();
    const link = screen.getByRole("button", { name: "Travellers (2)" });
    expect(link.querySelector(".-space-x-1\\.5")).not.toBeNull();
    const avatars = link.querySelectorAll(".sm\\:size-8");
    expect(avatars).toHaveLength(2);
    for (const avatar of avatars) expect(avatar.className).toContain("ring-2");
  });

  it("hides the name h1 on a sketching trip's phone home only", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: null, endDate: null });
    await renderLayout();
    expect(screen.getByText("Test Trip", { selector: "h1" }).className).toContain("max-md:[[data-trip-home]_&]:sr-only");
  });

  it("keeps the name h1 visible on a planning trip's phone home", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2099-01-01", endDate: "2099-01-10" });
    await renderLayout();
    expect(screen.getByText("Test Trip", { selector: "h1" }).className).not.toContain("sr-only");
  });
});

describe("TripLayout header range", () => {
  it("a start-dated rough Trip shows its projected range marked rough, full and short", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: "2026-03-01", endDate: null });
    mockDb.stop.findMany.mockResolvedValue([
      { id: "r1", arriveDate: null, departDate: null, nights: 3, pinned: false, sortOrder: 0 },
      { id: "r2", arriveDate: null, departDate: null, nights: 2, pinned: false, sortOrder: 1 },
    ]);
    await renderLayout();
    expect(screen.getByText("1–6 Mar 2026 · rough")).toBeInTheDocument();
    expect(screen.getByText("1 – 6 Mar 2026 · rough")).toBeInTheDocument();
    expect(screen.queryByText("No dates yet")).toBeNull();
  });

  it("a Trip with no start still says No dates yet", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: null, endDate: null });
    mockDb.stop.findMany.mockResolvedValue([
      { id: "r1", arriveDate: null, departDate: null, nights: 3, pinned: false, sortOrder: 0 },
    ]);
    await renderLayout();
    expect(screen.getAllByText("No dates yet")).toHaveLength(2);
    expect(screen.queryByText(/· rough$/)).toBeNull();
  });
});

describe("TripLayout — plan variants opt-in", () => {
  // A trip in the planning phase: dates well in the future.
  const PLANNING_TRIP = { ...BASE_TRIP, startDate: "2099-01-01", endDate: "2099-01-10" };

  it("hides the ForkSwitcher when plan variants are off, even in the planning phase", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...PLANNING_TRIP, forksEnabled: false });
    await renderLayout();
    expect(screen.queryByTestId("fork-switcher")).not.toBeInTheDocument();
  });

  it("shows the ForkSwitcher when plan variants are on in the planning phase", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...PLANNING_TRIP, forksEnabled: true });
    await renderLayout();
    expect(screen.getByTestId("fork-switcher")).toBeInTheDocument();
  });

  it("selects forksEnabled from the trip", async () => {
    await renderLayout();
    expect(mockDb.trip.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ forksEnabled: true }) }),
    );
  });
});

describe("TripLayout currencies", () => {
  it("the trip layout provides Home and the trip's currencies to the page", async () => {
    mockDb.stop.findMany.mockResolvedValue([
      { id: "s1", countryCode: "fr", arriveDate: null, departDate: null, sortOrder: 0 },
    ]);
    mockDb.cost.findMany.mockResolvedValue([{ currency: "JPY" }]);
    function Probe() {
      const c = useTripCurrencies();
      return <div data-testid="currencies">{c ? `${c.homeCurrency}|${c.currencies.join(",")}` : "none"}</div>;
    }
    const jsx = await TripLayout({ children: <Probe />, params: Promise.resolve({ tripId: "trip-1" }) });
    render(jsx);
    expect(screen.getByTestId("currencies")).toHaveTextContent("GBP|GBP,EUR,JPY");
  });
});

describe("generateMetadata", () => {
  it("titles the trip home with the trip name and subpages page-first", async () => {
    mockDb.trip.findUnique.mockResolvedValueOnce({ name: "Test Trip" });
    const md = await generateMetadata({ params: Promise.resolve({ tripId: "trip-1" }) });
    expect(md).toEqual({
      title: { default: "Test Trip", template: "%s · Test Trip · Teepee" },
    });
  });

  it("returns no title when the trip is gone, so the root 'Teepee' stands", async () => {
    mockDb.trip.findUnique.mockResolvedValueOnce(null);
    const md = await generateMetadata({ params: Promise.resolve({ tripId: "trip-1" }) });
    expect(md).toEqual({});
  });

  it("guards access before reading the trip name", async () => {
    mockDb.trip.findUnique.mockResolvedValueOnce({ name: "Test Trip" });
    await generateMetadata({ params: Promise.resolve({ tripId: "trip-1" }) });
    expect(requireTripAccessMock).toHaveBeenCalledWith("trip-1");
  });
});

describe("TripLayout offline warm set (spec 2026-10-01 §F2)", () => {
  const warmedPaths = () => screen.getByTestId("offline-warmer").getAttribute("data-paths")!.split(" ");

  it("warms Journal, Money and Calendar alongside the existing pages, and not the Today redirect", async () => {
    await renderLayout();
    const paths = warmedPaths();
    expect(paths).toContain("/trips/trip-1/journal");
    expect(paths).not.toContain("/trips/trip-1/today");
    expect(paths).toContain("/trips/trip-1/budget");
    expect(paths).toContain("/trips/trip-1/calendar");
    expect(paths).toContain("/trips/trip-1/plan");
  });

  it("warms the cover photo at the exact URL the pages render when the trip has one", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, coverImageKey: "covers/trip-1/abc.webp" });
    await renderLayout();
    expect(warmedPaths()).toContain("/api/trips/trip-1/cover?v=covers%2Ftrip-1%2Fabc.webp");
  });

  it("warms no cover URL when the trip has no photo", async () => {
    await renderLayout();
    expect(warmedPaths().some((p) => p.includes("/cover"))).toBe(false);
  });

  it("gives the warmer the trip id so Saved for offline is tracked per trip", async () => {
    await renderLayout();
    expect(screen.getByTestId("offline-warmer").getAttribute("data-trip-id")).toBe("trip-1");
  });
});

describe("TripLayout reads (spec 2026-10-06 §C)", () => {
  it("reads the Trip row once — the slug rides on the shell select", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, slug: "test-trip" });
    await renderLayout();
    expect(mockDb.trip.findUnique).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("rail-trip")).toHaveAttribute("data-slug", "test-trip");
  });

  it("lists at most 200 Attachments for the warm, newest first, selecting only what the warm needs", async () => {
    await renderLayout();
    expect(mockDb.attachment.findMany).toHaveBeenCalledWith({
      where: { tripId: "trip-1" },
      select: { url: true, size: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  });
});

describe("TripLayout — Surprise (CONTEXT.md \"Surprise\", ADR 0051)", () => {
  it("warms no file inside a Surprise the viewer may not see", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ viewerId: "owner-1", hiddenStopIds: ["s-secret"] }));
    await renderLayout();
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("trip-1", "owner-1");
    expect(mockDb.attachment.findMany).toHaveBeenCalledWith({
      where: { tripId: "trip-1", ...MARKER_WHERE.attachment },
      select: { url: true, size: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  });
});

describe("TripLayout offline day window (spec 2026-10-06 §A)", () => {
  it("while Travelling warms only the Day pages within a week of today", async () => {
    // No Stops → the Trip's today is UTC's (lib/trip-today.ts).
    const today = todayISOInZone("UTC");
    const start = addDays(today, -20);
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, startDate: start, endDate: addDays(today, 20) });
    await renderLayout();
    const days = screen.getByTestId("offline-warmer").getAttribute("data-paths")!.split(" ").filter((p) => p.includes("/day/"));
    expect(days).toHaveLength(15);
    expect(days).toContain(`/trips/trip-1/day/${today}`);
    expect(days).not.toContain(`/trips/trip-1/day/${start}`);
  });
});

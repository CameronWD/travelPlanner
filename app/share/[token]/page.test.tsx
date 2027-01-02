import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

// share/[token]/page.tsx is an async Server Component with DB calls; invoke it
// with mocked db per-model methods (same pattern as calendar/page.test.tsx).
// Phase 4 Task 15: the staged page (SHARE.md §1 — before / during / after
// section order), the "Show who's going" dial, and the public-page
// guarantees: no costs or booking refs, `robots: noindex`, the trip name as
// the only h1.

const {
  shareFindFirstMock,
  stopFindManyMock,
  itemFindManyMock,
  transportFindManyMock,
  accommodationFindManyMock,
  dayTitleFindManyMock,
  journalEntryFindManyMock,
  attachmentFindManyMock,
  tripMemberFindManyMock,
  travelTimeFindManyMock,
  loadSurpriseVisibilityMock,
  redirectMock,
} = vi.hoisted(() => ({
  shareFindFirstMock: vi.fn(),
  stopFindManyMock: vi.fn(),
  itemFindManyMock: vi.fn(),
  transportFindManyMock: vi.fn(),
  accommodationFindManyMock: vi.fn(),
  dayTitleFindManyMock: vi.fn().mockResolvedValue([]),
  journalEntryFindManyMock: vi.fn().mockResolvedValue([]),
  attachmentFindManyMock: vi.fn().mockResolvedValue([]),
  tripMemberFindManyMock: vi.fn().mockResolvedValue([]),
  travelTimeFindManyMock: vi.fn().mockResolvedValue([]),
  loadSurpriseVisibilityMock: vi.fn(),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  }),
}));

vi.mock("@/lib/db", () => ({
  db: {
    shareLink: { findFirst: shareFindFirstMock },
    stop: { findMany: stopFindManyMock },
    item: { findMany: itemFindManyMock },
    transport: { findMany: transportFindManyMock },
    accommodation: { findMany: accommodationFindManyMock },
    dayTitle: { findMany: dayTitleFindManyMock },
    journalEntry: { findMany: journalEntryFindManyMock },
    attachment: { findMany: attachmentFindManyMock },
    tripMember: { findMany: tripMemberFindManyMock },
    travelTime: { findMany: travelTimeFindManyMock },
  },
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: redirectMock,
  useRouter: () => ({ refresh: vi.fn() }),
}));
// Renders its props so the privacy scan covers the one client prop set the page serializes.
vi.mock("@/components/trip/route-map-loader", () => ({
  RouteMapLoader: (props: Record<string, unknown>) => <div data-testid="route-map" data-props={JSON.stringify(props)} />,
}));
// Timeline imports the (day-variant only) Unschedule button, whose server action pulls in auth.
vi.mock("@/server/actions/items", () => ({ unscheduleItem: vi.fn() }));
// …and the day page's DayEntryLink (edit dialogs → server actions → auth). The
// share page never passes an editor, so it is never rendered here.
vi.mock("@/components/trip/day-entry-link", () => ({ DayEntryLink: () => null }));

vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string; image: string | null } }) => (
    <span data-testid="avatar" data-image={traveller.image ?? ""}>{traveller.name}</span>
  ),
}));
vi.mock("@/lib/scroll-to", () => ({ scrollToId: vi.fn() }));
// Surprise (ADR 0051): a Share link has no viewer, so the page asks the loader with null.
vi.mock("@/lib/surprise-visibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/surprise-visibility")>()),
  loadSurpriseVisibility: loadSurpriseVisibilityMock,
}));

const { dayByDaySpy } = vi.hoisted(() => ({ dayByDaySpy: vi.fn() }));
vi.mock("./day-by-day", async (orig) => {
  const actual = await orig<typeof import("./day-by-day")>();
  return { ...actual, DayByDay: (props: Parameters<typeof actual.DayByDay>[0]) => { dayByDaySpy(props); return actual.DayByDay(props); } };
});

const { rightNowSpy } = vi.hoisted(() => ({ rightNowSpy: vi.fn() }));
vi.mock("./right-now-card", async (orig) => {
  const actual = await orig<typeof import("./right-now-card")>();
  return { ...actual, RightNowCard: (props: Parameters<typeof actual.RightNowCard>[0]) => { rightNowSpy(props); return actual.RightNowCard(props); } };
});

const { weatherSpy } = vi.hoisted(() => ({ weatherSpy: vi.fn() }));
vi.mock("./share-weather", () => ({ ShareWeather: (p: { input: object }) => { weatherSpy(p.input); return <i data-testid="share-weather" />; } }));

// Every client component under the share page records the props it is handed.
const { clientProps, spyClient } = vi.hoisted(() => {
  const clientProps: unknown[] = [];
  const spyClient = (mod: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(mod).map(([name, x]) => [
        name,
        typeof x === "function" && /^[A-Z]/.test(name)
          ? (props: object) => {
              clientProps.push(props);
              return (x as (p: object) => unknown)(props);
            }
          : x,
      ]),
    );
  return { clientProps, spyClient };
});
vi.mock("./share-travel-row", async (orig) => spyClient(await orig()));
vi.mock("./day-by-day-client", async (orig) => spyClient(await orig()));
vi.mock("./viewer-time", async (orig) => spyClient(await orig()));
vi.mock("./share-reveal", async (orig) => spyClient(await orig()));
vi.mock("./pending-link", async (orig) => spyClient(await orig()));
vi.mock("./share-visit", async (orig) => spyClient(await orig()));

const { loadShareSnacksMock } = vi.hoisted(() => ({ loadShareSnacksMock: vi.fn() }));
vi.mock("@/lib/share/snacks", () => ({ loadShareSnacks: loadShareSnacksMock }));

vi.mock("@/components/usage/usage-share-opened", () => ({ UsageShareOpened: () => <i data-testid="usage-share-opened" /> }));
const { visitRecorderSpy } = vi.hoisted(() => ({ visitRecorderSpy: vi.fn() }));
vi.mock("@/components/share-visits/share-visit-recorder", () => ({
  ShareVisitRecorder: (props: unknown) => {
    visitRecorderSpy(props);
    return null;
  },
}));
import SharePage, { dynamic, generateMetadata } from "./page";
import { SHARE_FOOTER_COPY } from "./share-cta";
import { stubPendingImages } from "@/test/helpers/pending-images";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import { addDays, formatDayLabel, formatWeekdayLong } from "@/lib/dates";
import { instantToZonedTime } from "@/lib/tz";
import { NO_SURPRISES } from "@/lib/surprise-visibility";
import { hiddenVisibility, placeholderItem, MARKER_WHERE } from "@/test/helpers/surprise-visibility";
import { expectAccessCheckedBeforeWrite } from "@/test/helpers/access-order";
import { staticMapUrl } from "@/lib/map/static-map";
import { staticMapProgress } from "@/lib/share/view";
import { shareRefParam } from "@/lib/share/ref";
import { driveKey } from "@/lib/travel-times/hops";

/** Private values that must never reach the public page. */
const PRIVATE = {
  transport: { reference: "PNR-ABC123", notes: "secret transport note" },
  accommodation: { confirmation: "CONF-999", notes: "secret stay note" },
  item: { costMinor: 12345, currency: "EUR", notes: "secret item note", link: "https://private.example/booking", booking: "BOOK-777" },
  trip: { homeCurrency: "EUR" },
};
const PRIVATE_STRINGS = ["PNR-ABC123", "CONF-999", "BOOK-777", "secret", "private.example", "12345", "123.45", "EUR"];

const TRIP = {
  id: "t1",
  name: "EU Christmas",
  // Long past: the page renders the After stage.
  startDate: "2020-12-06",
  endDate: "2020-12-09",
  homeName: null,
  homeLat: null,
  homeLng: null,
  roundTrip: false,
  wrappedAt: new Date("2020-12-10T09:00:00Z"),
};

const STOPS = [
  { id: "s1", name: "Munich", country: "Germany", lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", arriveDate: "2020-12-06", departDate: "2020-12-08", sortOrder: 0 },
  { id: "s2", name: "London", country: "United Kingdom", lat: 51.5, lng: -0.1, timezone: "Europe/London", arriveDate: "2020-12-08", departDate: "2020-12-09", sortOrder: 1 },
];

function share(overrides: Partial<typeof TRIP> = {}) {
  return {
    token: "tok",
    includeAccommodation: true,
    includeTransport: true,
    includeDailyPlans: true,
    trip: { ...TRIP, ...PRIVATE.trip, ...overrides },
  };
}

async function renderPage(segment = "eu-christmas-tok") {
  return render(await SharePage({ params: Promise.resolve({ token: segment }) }));
}

stubPendingImages();

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(() => {
  vi.clearAllMocks();
  clientProps.length = 0;
  loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
  loadShareSnacksMock.mockResolvedValue({ snacks: [], chips: [] });
  shareFindFirstMock.mockResolvedValue(share());
  stopFindManyMock.mockResolvedValue(STOPS);
  // Every row carries the private fields the real `select`s must never
  // return. The db is mocked, so these rows reach the page as-is: the only
  // thing standing between them and the rendered page is the page's own
  // projection into buildItinerary. The tests below prove it holds.
  transportFindManyMock.mockResolvedValue([
    { id: "tr1", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "London (LHR)", depAt: "2020-12-08T09:00:00.000Z", arrAt: "2020-12-08T10:30:00.000Z", sortOrder: 0, ...PRIVATE.transport },
  ]);
  accommodationFindManyMock.mockResolvedValue([
    { id: "a1", stopId: "s1", name: "Platzl Hotel", address: "Sparkassenstraße 10", checkIn: "2020-12-06", checkOut: "2020-12-08", checkInTime: "15:00", checkOutTime: "11:00", ...PRIVATE.accommodation },
  ]);
  itemFindManyMock.mockResolvedValue([
    { id: "i1", title: "Christmas market", category: "FOOD", date: "2020-12-07", startTime: "18:00", endTime: null, stopId: "s1", address: null, ...PRIVATE.item },
  ]);
  dayTitleFindManyMock.mockResolvedValue([]);
});

const EMAIL = "cam@example.com";
const MEMBER = {
  user: {
    id: "u1",
    name: "Cam Williams",
    displayName: "Cameron",
    image: "https://lh3.example/cam.png",
    photoKey: "k.jpg",
    photoUpdatedAt: new Date(7),
    photoFocalX: null,
    photoFocalY: null,
    email: EMAIL,
  },
};

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}
function shift(stops: typeof STOPS, year: string) {
  return stops.map((s) => ({ ...s, arriveDate: year + s.arriveDate.slice(4), departDate: year + s.departDate.slice(4) }));
}

// During is pinned a few days either side of today, not on a changeover:
// the page's "today" is the trip's own zone (Europe/Berlin here), which can
// be a day ahead of UTC, and the current stop must have a next stop.
const T = todayUTC();

/** Three trips with the same shape, one per stage, pinned against the real clock. */
const STAGE_TRIPS = {
  before: { startDate: "2099-12-06", endDate: "2099-12-09", stops: shift(STOPS, "2099") },
  during: {
    startDate: addDays(T, -3),
    endDate: addDays(T, 6),
    stops: [
      { ...STOPS[0], arriveDate: addDays(T, -3), departDate: addDays(T, 2) },
      { ...STOPS[1], arriveDate: addDays(T, 2), departDate: addDays(T, 6) },
    ],
  },
  after: { startDate: "2020-12-06", endDate: "2020-12-09", stops: STOPS },
} as const;

async function renderStage(stage: keyof typeof STAGE_TRIPS, over: Record<string, unknown> = {}, extraStops: unknown[] = []) {
  const t = STAGE_TRIPS[stage];
  shareFindFirstMock.mockResolvedValue({
    ...share({ startDate: t.startDate, endDate: t.endDate }),
    id: "link-1",
    includeJournal: true,
    showTravellers: false,
    includeContacts: false,
    ...over,
  });
  stopFindManyMock.mockResolvedValue([...t.stops, ...extraStops]);
  // Re-date the private-bearing rows onto this stage's trip so they are
  // actually rendered (Day by day, Right now), not merely fetched.
  const [a, b] = t.stops;
  transportFindManyMock.mockResolvedValue([
    { id: "tr1", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "London (LHR)", depAt: `${b.arriveDate}T09:00:00.000Z`, arrAt: `${b.arriveDate}T10:30:00.000Z`, sortOrder: 0, ...PRIVATE.transport },
  ]);
  accommodationFindManyMock.mockResolvedValue([
    { id: "a1", stopId: "s1", name: "Platzl Hotel", address: "Sparkassenstraße 10", checkIn: a.arriveDate, checkOut: a.departDate, checkInTime: "15:00", checkOutTime: "11:00", ...PRIVATE.accommodation },
  ]);
  const itemDates = stage === "during" ? [addDays(T, -1), T, addDays(T, 1)] : [addDays(a.arriveDate, 1)];
  itemFindManyMock.mockResolvedValue(
    itemDates.map((date, i) => ({ id: `i${i}`, title: `Christmas market ${i}`, category: "FOOD", date, startTime: "18:00", endTime: null, stopId: "s1", address: "Marienplatz 1", ...PRIVATE.item })),
  );
  journalEntryFindManyMock.mockImplementation((a: { where: { hiddenFromShares?: boolean } }) =>
    Promise.resolve(
      a.where.hiddenFromShares ? [] : [{ date: t.stops[0].arriveDate, authorId: "u1", body: "Great day", createdAt: new Date("2020-12-07T10:00:00Z"), author: MEMBER.user, photoId: "ph-1", photo: { createdAt: new Date("2020-12-07T10:00:00Z") } }],
    ),
  );
  return renderPage();
}

const sectionOrder = (c: HTMLElement) =>
  Array.from(c.querySelectorAll("[data-share-section]")).map((el) => el.getAttribute("data-share-section"));
// Right now renders twice (R1): the desktop card, and the panel inside the trip card below lg.
const rightNowCard = () => within(document.querySelector<HTMLElement>("[data-slot='right-now']")!);
const rightNowPanel = () => within(document.querySelector<HTMLElement>("[data-slot='right-now-panel']")!);

describe("SharePage — public guarantees", () => {
  it("titles the page with the trip's name and keeps robots noindex", async () => {
    shareFindFirstMock.mockResolvedValue(share());
    expect(await generateMetadata({ params: Promise.resolve({ token: "tok" }) })).toEqual({
      title: { absolute: "EU Christmas" },
      robots: { index: false, follow: false },
    });
  });

  it("falls back to a generic title for an unknown token, still noindex", async () => {
    shareFindFirstMock.mockResolvedValue(null);
    expect(await generateMetadata({ params: Promise.resolve({ token: "nope" }) })).toEqual({
      title: { absolute: "Shared itinerary" },
      robots: { index: false, follow: false },
    });
  });

  it("renders per request, so a revoked link stops working at once (ADR 0051)", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("renders the trip name as the only h1", async () => {
    await renderPage();
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("EU Christmas");
  });

  it("shows no costs, booking refs, confirmations, links or notes — even when the rows carry them", async () => {
    const { container } = await renderPage();
    const text = container.textContent ?? "";
    const html = container.innerHTML;
    for (const secret of PRIVATE_STRINGS) {
      expect(text).not.toContain(secret);
      expect(html).not.toContain(secret);
    }
    expect(text).not.toMatch(/[$€£¥]\s?\d/);
    expect(text).not.toMatch(/€\s?\d/);
    // Money is one group total, and never shown here — no splitting language either.
    expect(text).not.toMatch(/per person|each owes|split/i);
  });

  it("never selects private fields from the database", async () => {
    tripMemberFindManyMock.mockResolvedValue([MEMBER]);
    shareFindFirstMock.mockResolvedValue({ ...share(), showTravellers: true });
    await renderPage();
    const selectOf = (mock: ReturnType<typeof vi.fn>) => Object.keys(mock.mock.calls[0][0].select);
    const FORBIDDEN = ["reference", "confirmation", "notes", "link", "booking", "costMinor", "currency", "amountMinor", "costs", "photoAttachmentId", "email", "bankDetails", "emergencyName", "emergencyPhone", "carrier", "serviceNumber", "seat", "terminal", "gate", "coach", "platform"];
    for (const mock of [transportFindManyMock, accommodationFindManyMock, itemFindManyMock, stopFindManyMock]) {
      expect(mock).toHaveBeenCalledTimes(1);
      const keys = selectOf(mock);
      // The flight or train number is the one Travel detail a shared link carries, from Transport only.
      for (const k of FORBIDDEN.filter((f) => mock !== transportFindManyMock || f !== "serviceNumber")) {
        expect(keys).not.toContain(k);
      }
    }
    expect(selectOf(transportFindManyMock)).toContain("serviceNumber");
    expect(tripMemberFindManyMock).toHaveBeenCalledTimes(1);
    const memberSelect = Object.keys(tripMemberFindManyMock.mock.calls[0][0].select.user.select);
    expect(memberSelect).toEqual(Object.keys(TRAVELLER_SELECT));
    for (const k of FORBIDDEN) expect(memberSelect).not.toContain(k);
    const tripSelect = Object.keys(shareFindFirstMock.mock.calls[0][0].select.trip.select);
    expect(tripSelect).not.toContain("homeCurrency");
    for (const k of FORBIDDEN) expect(tripSelect).not.toContain(k);
  });

  it("selects and shows the numbers only with both Show who's going and Contact details on (Review Focus 5)", async () => {
    tripMemberFindManyMock.mockResolvedValue([
      { ...MEMBER, travelNumber: "+39 333 1", user: { ...MEMBER.user, travellerDetails: { mobile: "0400 000 000" } } },
    ]);
    shareFindFirstMock.mockResolvedValue({ ...share(), showTravellers: true, includeContacts: true });
    await renderPage();
    const sel = tripMemberFindManyMock.mock.calls[0][0].select;
    expect(sel.travelNumber).toBe(true);
    expect(sel.user.select.travellerDetails).toEqual({ select: { mobile: true } });
    for (const k of ["bankDetails", "emergencyName", "emergencyPhone", "email"]) {
      expect(JSON.stringify(sel)).not.toContain(k);
    }
    expect(screen.getByText("Mobile 0400 000 000")).toBeInTheDocument();
    expect(screen.getByText("Travel number +39 333 1")).toBeInTheDocument();
  });

  it("includeContacts without showTravellers selects nothing extra and runs no member query", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share(), showTravellers: false, includeContacts: true });
    await renderPage();
    expect(tripMemberFindManyMock).not.toHaveBeenCalled();
  });

  it("excludes an Item hidden from shares whatever the dials say (Task 9)", async () => {
    // All three dials on (the default `share()` fixture) — hiddenFromShares
    // must still be filtered at the query level, never left to rendering.
    await renderPage();
    expect(itemFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hiddenFromShares: false }),
      }),
    );
  });

  it("excludes a Skipped Item at the query (CONTEXT.md Skipped)", async () => {
    await renderPage();
    expect(itemFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ skipped: false }) }));
  });

  // LA-134: no NBSP tether gluing the year to the word before it.
  it("renders the trip name as plain text with spaces (W4, LA-134)", async () => {
    shareFindFirstMock.mockResolvedValue(share({ name: "EU Christmas 2026" }));
    await renderPage("eu-christmas-2026-tok");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("EU Christmas 2026");
  });

  it("addresses wrap in Day by day (LA-012)", async () => {
    await renderStage("before");
    expect(screen.getByText(/Sparkassenstraße/).className).not.toContain("truncate");
  });

  it("uses no pre-reskin 1px borders", async () => {
    const { container } = await renderStage("during");
    const onepx = Array.from(container.querySelectorAll("[class]")).filter((el) =>
      (el.getAttribute("class") ?? "").split(/\s+/).includes("border"),
    );
    expect(onepx).toEqual([]);
  });

  it("drops the old lilac Money card and the old footer line for the one-line footer", async () => {
    const { container } = await renderPage();
    expect(container.querySelector("[data-slot='share-money']")).toBeNull();
    expect(screen.queryByText("Made with Teepee · plan it with your people")).not.toBeInTheDocument();
    expect(screen.getByText(SHARE_FOOTER_COPY)).toBeInTheDocument();
  });
});

/**
 * The sticky box is the cell's inner wrapper, never the grid cell (LA-135).
 * `lg:self-start` is a grid-item alignment property, so tally's own
 * `lg:self-start` (unrelated to stickiness) has to stay on its cell to have
 * any effect — only `lg:sticky` must never land on the cell itself.
 */
function stickySections(c: HTMLElement) {
  const cells = Array.from(c.querySelectorAll<HTMLElement>("[data-share-section]"));
  for (const cell of cells) {
    expect(cell.className.split(/\s+/)).not.toEqual(expect.arrayContaining(["lg:sticky"]));
  }
  return cells
    .filter((cell) => (cell.firstElementChild as HTMLElement).className.split(/\s+/).includes("lg:sticky"))
    .map((cell) => ({ key: cell.getAttribute("data-share-section"), classes: (cell.firstElementChild as HTMLElement).className.split(/\s+/) }));
}

describe("SharePage — stages (SHARE.md §1)", () => {
  describe("the trip card (spec 2026-12-02)", () => {
    const heroCard = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='share-hero']")!;
    const line = (c: HTMLElement) => within(heroCard(c)).getByRole("group", { name: "Where we are on the trip" });

    it("before: counts the days to go and pins Home", async () => {
      const { container } = await renderStage("before");
      expect(heroCard(container).getAttribute("data-state")).toBe("before");
      expect(within(heroCard(container)).getByText(/^\d+ days to go$/)).toBeInTheDocument();
      expect(within(line(container)).getByText("At home for now")).toBeInTheDocument();
      expect(within(line(container)).getByText("Munich")).toBeInTheDocument();
      expect(container.querySelector("[data-slot='share-countdown']")).toBeNull();
    });

    it("during: On the road, pinned at the current Stop with its night", async () => {
      const { container } = await renderStage("during");
      expect(heroCard(container).getAttribute("data-state")).toBe("stop");
      expect(within(heroCard(container)).getByText(/^On the road · Day \d+ of 10$/)).toBeInTheDocument();
      expect(within(line(container)).getByText("Munich")).toBeInTheDocument();
      expect(within(line(container)).getByText(/^Night \d of 5$/)).toBeInTheDocument();
      expect(within(line(container)).getByText("London")).toBeInTheDocument();
    });

    it("after: the trip is over and the pin sits where it ended", async () => {
      const { container } = await renderStage("after");
      expect(heroCard(container).getAttribute("data-state")).toBe("after");
      expect(within(heroCard(container)).getByText("Trip over · 4 days")).toBeInTheDocument();
      expect(within(line(container)).getByText("London")).toBeInTheDocument();
      expect(within(line(container)).getByText("Where it ended")).toBeInTheDocument();
    });

    it("fans the newest Journal photos at their small size, linking to the Journal", async () => {
      const { container } = await renderStage("during");
      const fan = within(heroCard(container)).getByRole("link", { name: "Latest Journal photos. Open the Journal" });
      expect(fan.getAttribute("href")).toBe("#journal-heading");
      const imgs = fan.querySelectorAll("img");
      expect(imgs).toHaveLength(1);
      expect(imgs[0].getAttribute("src")).toContain("size=sm");
      expect(imgs[0].getAttribute("alt")).toBe("Journal photo, Munich");
    });

    // A gap day with no current Stop, wide enough that the trip zone's today
    // (up to a day ahead of UTC) still falls inside it.
    async function renderGapDay(rows: Record<string, unknown>[], over: Record<string, unknown> = {}) {
      shareFindFirstMock.mockResolvedValue({
        ...share({ startDate: addDays(T, -4), endDate: addDays(T, 6) }),
        id: "link-1",
        includeJournal: false,
        showTravellers: false,
        includeContacts: false,
        ...over,
      });
      stopFindManyMock.mockResolvedValue([
        { ...STOPS[0], arriveDate: addDays(T, -4), departDate: addDays(T, -2) },
        { ...STOPS[1], arriveDate: addDays(T, 2), departDate: addDays(T, 6) },
      ]);
      transportFindManyMock.mockResolvedValue(rows);
      return renderPage();
    }
    const at = (d: number, hhmm: string) => `${addDays(T, d)}T${hhmm}:00.000Z`;
    const flight = { id: "late", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "London (LHR)", depAt: at(3, "09:00"), arrAt: at(3, "10:30") };
    const bus = { id: "early", mode: "BUS", fromStopId: "s1", toStopId: "s2", depPlace: "Munich", arrPlace: "London", depAt: at(-3, "09:00"), arrAt: at(-3, "18:00") };

    it.each([
      ["sortOrder disagrees with the departures", [{ ...flight, sortOrder: 0 }, { ...bus, sortOrder: 1 }]],
      ["an earlier leg has no departure time", [{ ...bus, depAt: null, sortOrder: 0 }, { ...flight, sortOrder: 1 }]],
    ])("reads the legs in trip order when %s: the last leg into the next Stop sets the badge", async (_, rows) => {
      const { container } = await renderGapDay(rows);
      expect(heroCard(container).getAttribute("data-state")).toBe("transit");
      expect(within(line(container)).getByText("On the way to London")).toBeInTheDocument();
      expect(within(line(container)).getByRole("img", { name: "Flight" })).toBeInTheDocument();
    });

    const statusOf = (id: string) =>
      (dayByDaySpy.mock.calls.at(-1)![0].stops as { id: string; status: string }[]).find((s) => s.id === id)?.status;

    it("on a Gap day before the Transport out departs, they are still in the Stop it leaves (A3)", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(at(0, "06:00")));
      try {
        const { container } = await renderGapDay([{ ...flight, depAt: at(0, "12:00"), arrAt: at(0, "13:30"), sortOrder: 0 }]);
        expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
        expect(heroCard(container).getAttribute("data-state")).toBe("stop");
        expect(statusOf("s1")).toBe("current");
      } finally {
        vi.useRealTimers();
      }
    });

    const rightNow = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='right-now']")!;

    it("on a Gap day with the flight out today, the leaving line names today and no Weather card shows (A3)", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(at(0, "06:00")));
      try {
        const { container } = await renderGapDay([{ ...flight, depAt: at(0, "12:00"), arrAt: at(0, "13:30"), sortOrder: 0 }]);
        expect(rightNow(container)).toHaveTextContent("Leaving today");
        expect(rightNow(container)).toHaveTextContent("departs");
        expect(rightNowSpy.mock.calls.at(-1)![0].weather).toBeFalsy();
        expect(screen.queryByTestId("share-weather")).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("on the first of two Gap days with the flight out on the second, both cards name the day they leave (A3)", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(at(0, "06:00")));
      try {
        const { container } = await renderGapDay([{ ...flight, depAt: at(1, "12:00"), arrAt: at(1, "13:30"), sortOrder: 0 }]);
        const leaving = `Leaving ${formatWeekdayLong(addDays(T, 1))}`;
        expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
        expect(rightNow(container)).toHaveTextContent(leaving);
        expect(rightNow(container)).not.toHaveTextContent("Leaving today");
        expect(within(line(container)).getByText(leaving)).toBeInTheDocument();
        expect(within(line(container)).queryByText("Leaving today")).toBeNull();
        expect(rightNowSpy.mock.calls.at(-1)![0].weather).toBeFalsy();
      } finally {
        vi.useRealTimers();
      }
    });

    it("on a Gap day with no timed Transport, both cards are on the way to the next Stop (A4)", async () => {
      const { container } = await renderGapDay([{ ...flight, depAt: null, arrAt: null, sortOrder: 0 }]);
      expect(rightNowCard().getByRole("heading", { name: "On the way to London" })).toBeInTheDocument();
      expect(within(line(container)).getByText("On the way to London")).toBeInTheDocument();
    });

    it("on a Gap day with the Transport dial off, both cards are on the way to the next Stop (Review Focus 3)", async () => {
      const { container } = await renderGapDay([], { includeTransport: false });
      expect(rightNowCard().getByRole("heading", { name: "On the way to London" })).toBeInTheDocument();
      expect(rightNowPanel().getByRole("heading", { name: "On the way to London" })).toBeInTheDocument();
      expect(container.querySelector("[data-slot='right-now-panel']")).not.toHaveTextContent(/Flight|Train|departs|lands/);
      expect(within(line(container)).getByText("On the way to London")).toBeInTheDocument();
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toMatchObject({ timeZone: "Europe/London", placeName: "London", lead: "its" });
    });

    it("on a day outside every Stop's days with more than three plans, the panel's rows fold in place: no link to a row the route lacks", async () => {
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: T, endDate: addDays(T, 6) }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue([{ ...STOPS[0], arriveDate: null, departDate: null, nights: 3 }]);
      transportFindManyMock.mockResolvedValue([]);
      itemFindManyMock.mockResolvedValue(
        [0, 1, 2, 3, 4].map((i) => ({ id: `g${i}`, title: `Plan ${i}`, category: "FOOD", date: T, startTime: `1${i}:00`, endTime: null, stopId: null, address: null })),
      );
      const { container } = await renderPage();
      const panel = heroCard(container).querySelector<HTMLElement>("[data-slot='right-now-panel']")!;
      expect(within(panel).getByText("Plan 0")).toBeInTheDocument();
      expect(container.querySelector(`#share-day-${T}`)).toBeNull();
      expect(within(panel).queryByRole("link", { name: /more today/ })).toBeNull();
      expect(within(panel).getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
    });

    describe("first phone screen, one card (R1)", () => {
      const BARE = { includeAccommodation: false, includeTransport: false, includeDailyPlans: false, includeJournal: false, showTravellers: false, includeContacts: false };
      const panelOf = (c: HTMLElement) => heroCard(c).querySelector<HTMLElement>("[data-slot='right-now-panel']");
      const firstUp = (c: HTMLElement) => heroCard(c).querySelector<HTMLElement>("[data-slot='share-first-up']");
      const contactsRow = (c: HTMLElement) => heroCard(c).querySelector<HTMLDetailsElement>("[data-slot='share-contacts-row']");
      const pos = (c: HTMLElement, el: Element) => Array.from(c.querySelectorAll("*")).indexOf(el);
      const withContacts = () =>
        tripMemberFindManyMock.mockResolvedValue([
          { ...MEMBER, travelNumber: "+39 333 1", user: { ...MEMBER.user, travellerDetails: { mobile: "0400 000 000" } } },
        ]);

      it("during, below lg: Right now rides inside the trip card after the journey line, in the spec's order, with no headline, night line or NEXT strip", async () => {
        const today = (i: number) => ({ id: `t${i}`, title: `Plan ${i}`, category: "FOOD", date: T, startTime: `1${i}:00`, endTime: null, stopId: "s1", address: null });
        itemFindManyMock.mockResolvedValueOnce([0, 1, 2, 3, 4].map(today));
        const { container } = await renderStage("during");
        const panel = panelOf(container)!;
        expect(panel.parentElement!.getAttribute("data-slot")).toBe("share-hero-panel");
        expect(panel.parentElement!.className.split(/\s+/)).toContain("lg:hidden");
        expect(pos(container, panel)).toBeGreaterThan(pos(container, line(container)));
        expect(within(panel).queryByRole("heading")).toBeNull();
        expect(panel).not.toHaveTextContent(/In Munich|Night \d of \d/);
        const time = panel.querySelector("time")!;
        const wx = within(panel).getByTestId("share-weather");
        const plan = within(panel).getByText("Plan 0");
        const tonight = within(panel).getByText("Platzl Hotel");
        expect([time, wx, plan, tonight].map((el) => pos(container, el))).toEqual([time, wx, plan, tonight].map((el) => pos(container, el)).sort((a, b) => a - b));
        expect(within(panel).getByText("Plan 2")).toBeInTheDocument();
        expect(within(panel).queryByText("Plan 3")).toBeNull();
        expect(within(panel).getByRole("link", { name: "+2 more today ↓" })).toHaveAttribute("href", `#share-day-${T}`);
        expect(container.querySelector("[data-slot='share-next']")).toBeNull();
      });

      it("during, on desktop: the Right now card stands beside the trip card as before, hidden below lg, and the card keeps its photo fan", async () => {
        const { container } = await renderStage("during");
        const cell = container.querySelector("[data-share-section='right-now']")!;
        expect(cell.className.split(/\s+/)).toEqual(expect.arrayContaining(["max-lg:hidden", "lg:order-2"]));
        expect(within(cell as HTMLElement).getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
        expect(within(heroCard(container)).getByRole("link", { name: "Latest Journal photos. Open the Journal" })).toBeInTheDocument();
        expect(container.querySelectorAll("#right-now-heading")).toHaveLength(1);
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      });

      it("a travel day keeps its heading and travel rows inside the panel", async () => {
        const { container } = await renderGapDay([{ ...flight, depAt: at(0, "00:00"), arrAt: at(0, "23:59"), sortOrder: 0 }]);
        const panel = panelOf(container)!;
        expect(within(panel).getByRole("heading", { name: "Travelling to London" })).toBeInTheDocument();
        expect(within(panel).getByText("Flight to London")).toBeInTheDocument();
      });

      it("each panel piece is absent when its dial is off; the time line and weather stay", async () => {
        const { container } = await renderStage("during", { includeDailyPlans: false, includeAccommodation: false });
        const panel = panelOf(container)!;
        expect(panel).not.toHaveTextContent(/Christmas market|Nothing planned|Tonight|Platzl/);
        expect(panel.querySelector("time")).not.toBeNull();
        expect(within(panel).getByTestId("share-weather")).toBeInTheDocument();
      });

      it.each(["before", "during", "after"] as const)("%s: contacts fold into one closed row that opens to the numbers", async (stage) => {
        withContacts();
        const { container } = await renderStage(stage, { showTravellers: true, includeContacts: true });
        const row = contactsRow(container)!;
        expect(row.open).toBe(false);
        expect(row.querySelector("summary")).toHaveTextContent("Contact Cameron");
        fireEvent.click(row.querySelector("summary")!);
        expect(row.open).toBe(true);
        expect(within(row).getByText("Mobile 0400 000 000")).toBeInTheDocument();
        expect(within(row).getByText("Travel number +39 333 1")).toBeInTheDocument();
      });

      it.each(["before", "during", "after"] as const)("%s: no contacts row without the contacts dial", async (stage) => {
        withContacts();
        const { container } = await renderStage(stage, { showTravellers: true, includeContacts: false });
        expect(contactsRow(container)).toBeNull();
        expect(container).not.toHaveTextContent("0400 000 000");
      });

      it("before: a flight after a drive to the airport is the first departure, in plain words", async () => {
        transportFindManyMock.mockResolvedValueOnce([
          { id: "drive", mode: "CAR", fromStopId: null, toStopId: null, depIsHome: true, depPlace: "12 Long Rd", arrPlace: "Brisbane Airport (BNE)", depAt: new Date("2099-12-06T00:00:00.000Z"), arrAt: new Date("2099-12-06T00:40:00.000Z"), depTimezone: "Australia/Brisbane", arrTimezone: "Australia/Brisbane", sortOrder: 0 },
          { id: "fly", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depPlace: "Brisbane Airport (BNE)", arrPlace: "Munich (MUC)", depAt: new Date("2099-12-06T02:00:00.000Z"), arrAt: new Date("2099-12-06T20:00:00.000Z"), depTimezone: "Australia/Brisbane", arrTimezone: "Europe/Berlin", sortOrder: 1 },
        ]);
        const { container } = await renderStage("before");
        const block = firstUp(container)!;
        expect(pos(container, block)).toBeGreaterThan(pos(container, line(container)));
        expect(within(block).getByText("First up")).toBeInTheDocument();
        expect(within(block).getByText("Flight to Munich")).toBeInTheDocument();
        expect(within(block).getByText(/^\w{3} 6 Dec · 12:00$/)).toBeInTheDocument();
        expect(container.innerHTML).not.toContain("Australia/Brisbane");
      });

      it("before: a drive that is the only leg out is named", async () => {
        transportFindManyMock.mockResolvedValueOnce([
          { id: "drive", mode: "CAR", fromStopId: null, toStopId: "s1", depIsHome: true, depPlace: "12 Long Rd", arrPlace: "Munich Hbf", depAt: "2099-12-06T08:00:00.000Z", arrAt: "2099-12-06T10:00:00.000Z", sortOrder: 0 },
        ]);
        const { container } = await renderStage("before");
        expect(within(firstUp(container)!).getByText("Car to Munich")).toBeInTheDocument();
        expect(firstUp(container)).not.toHaveTextContent("Long Rd");
      });

      it("before: with only the flight home recorded, no first departure; the card says Leaving", async () => {
        transportFindManyMock.mockResolvedValueOnce([
          { id: "home", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "Porto (OPO)", arrPlace: "Brisbane Airport (BNE)", depAt: "2099-12-20T08:00:00.000Z", arrAt: "2099-12-21T20:00:00.000Z", sortOrder: 0 },
        ]);
        const { container } = await renderStage("before");
        expect(firstUp(container)).toBeNull();
        expect(within(heroCard(container)).getByText("Leaving Sun 6 Dec")).toBeInTheDocument();
      });

      it("before: without Transport, no first departure; the card says Leaving as today", async () => {
        const { container } = await renderStage("before", { includeTransport: false });
        expect(firstUp(container)).toBeNull();
        expect(within(heroCard(container)).getByText("Leaving Sun 6 Dec")).toBeInTheDocument();
      });

      it("after: the card has no panel and no first departure", async () => {
        const { container } = await renderStage("after");
        expect(panelOf(container)).toBeNull();
        expect(firstUp(container)).toBeNull();
      });

      it.each(["before", "during", "after"] as const)("a bare link (every dial off) %s: nothing new beyond the time line and weather (Review Focus 1)", async (stage) => {
        const { container } = await renderStage(stage, BARE);
        expect(firstUp(container)).toBeNull();
        expect(contactsRow(container)).toBeNull();
        const panel = panelOf(container);
        if (stage !== "during") return expect(panel).toBeNull();
        expect(panel!.querySelector("time")).not.toBeNull();
        expect(panel).not.toHaveTextContent(/Christmas market|Nothing planned|Tonight|Platzl|Flight/);
      });

      it("a bare link on a travel day: the panel and the card both say they are on the way, and nothing more (Review Focus 1, 3)", async () => {
        const { container } = await renderGapDay([], BARE);
        const panel = panelOf(container)!;
        expect(within(panel).getByRole("heading", { name: "On the way to London" })).toBeInTheDocument();
        expect(within(line(container)).getByText("On the way to London")).toBeInTheDocument();
        expect(panel).not.toHaveTextContent(/Flight|Tonight|Nothing planned/);
      });
    });

    describe("desktop fills its gaps (R6)", () => {
      const BARE = { includeAccommodation: false, includeTransport: false, includeDailyPlans: false, includeJournal: false, showTravellers: false, includeContacts: false };
      const PLAIN = { includeAccommodation: false, includeTransport: false, includeDailyPlans: false };
      const nextBlock = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='right-now-next']");
      const cell = (c: HTMLElement, key: string) => c.querySelector<HTMLElement>(`[data-share-section='${key}']`);
      const panelOf = (c: HTMLElement) => heroCard(c).querySelector<HTMLElement>("[data-slot='right-now-panel']");

      it("during: the desktop Right now card ends with the next Stop, when, and the flight there; the phone panel has none of it", async () => {
        const { container } = await renderStage("during");
        const block = nextBlock(container)!;
        expect(cell(container, "right-now")!.contains(block)).toBe(true);
        expect(panelOf(container)!.querySelector("[data-slot='right-now-next']")).toBeNull();
        expect(container.querySelectorAll("[data-slot='right-now-next']")).toHaveLength(1);
        expect(within(block).getByText("Next")).toBeInTheDocument();
        expect(within(block).getByText("London")).toBeInTheDocument();
        expect(within(block).getByText(/^(Arriving tomorrow|From \w{3} \d{1,2} \w{3})$/)).toBeInTheDocument();
        expect(within(block).getByText(/^Flight to London · \w{3} \d{1,2} \w{3} · 10:00$/)).toBeInTheDocument();
      });

      it("is there whether today's list is long, short or not shared", async () => {
        const today = (i: number) => ({ id: `t${i}`, title: `Plan ${i}`, category: "FOOD", date: T, startTime: `1${i}:00`, endTime: null, stopId: "s1", address: null });
        itemFindManyMock.mockResolvedValueOnce([0, 1, 2, 3, 4, 5].map(today));
        const long = await renderStage("during");
        expect(nextBlock(long.container)).not.toBeNull();
        long.unmount();
        const none = await renderStage("during", { includeDailyPlans: false });
        expect(nextBlock(none.container)).not.toBeNull();
      });

      it("without Transport it names the next Stop and when, and no Transport", async () => {
        const { container } = await renderStage("during", { includeTransport: false });
        const block = nextBlock(container)!;
        expect(within(block).getByText("London")).toBeInTheDocument();
        expect(block).not.toHaveTextContent(/Flight|10:00/);
        expect(block.querySelector("svg")).toBeNull();
      });

      it("shows the onward leg to the next Stop, not an unclaimed day trip out of this one", async () => {
        shareFindFirstMock.mockResolvedValue({ ...share({ startDate: addDays(T, -4), endDate: addDays(T, 6) }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
        stopFindManyMock.mockResolvedValue([
          { ...STOPS[0], arriveDate: addDays(T, -4), departDate: addDays(T, 2) },
          { ...STOPS[1], arriveDate: addDays(T, 2), departDate: addDays(T, 6) },
        ]);
        transportFindManyMock.mockResolvedValue([
          { id: "day", mode: "TRAIN", fromStopId: "s1", toStopId: null, depPlace: "Munich", arrPlace: "Salzburg", depAt: at(1, "08:10"), arrAt: at(1, "10:00"), sortOrder: 0 },
          { id: "onward", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: "Munich", arrPlace: "London", depAt: at(2, "14:30"), arrAt: at(2, "20:00"), sortOrder: 1 },
        ]);
        const { container } = await renderPage();
        const block = nextBlock(container)!;
        expect(within(block).getByText("London")).toBeInTheDocument();
        expect(block).toHaveTextContent(`Train to London · ${formatDayLabel(addDays(T, 2))} · ${instantToZonedTime(at(2, "14:30"), "Europe/Berlin")}`);
        expect(block).not.toHaveTextContent("08:10");
        expect(block).not.toHaveTextContent("Salzburg");
      });

      it("a bare link during the trip: the next Stop and when only (Review Focus 1)", async () => {
        const { container } = await renderStage("during", BARE);
        const block = nextBlock(container)!;
        expect(within(block).getByText("London")).toBeInTheDocument();
        expect(block).not.toHaveTextContent(/Flight|Platzl|Christmas market/);
      });

      it("on a travel day it names the Stop after the one they are heading for", async () => {
        shareFindFirstMock.mockResolvedValue({ ...share({ startDate: addDays(T, -4), endDate: addDays(T, 9) }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
        stopFindManyMock.mockResolvedValue([
          { ...STOPS[0], arriveDate: addDays(T, -4), departDate: addDays(T, -2) },
          { ...STOPS[1], arriveDate: addDays(T, 2), departDate: addDays(T, 6) },
          { id: "s3", name: "Paris", country: "France", lat: 48.9, lng: 2.3, timezone: "Europe/Paris", arriveDate: addDays(T, 6), departDate: addDays(T, 9), sortOrder: 2 },
        ]);
        transportFindManyMock.mockResolvedValue([
          { ...flight, depAt: at(0, "00:00"), arrAt: at(0, "23:59"), sortOrder: 0 },
          { id: "eurostar", mode: "TRAIN", fromStopId: "s2", toStopId: "s3", depPlace: "St Pancras", arrPlace: "PARIS NORD", depAt: at(6, "08:01"), arrAt: at(6, "11:20"), sortOrder: 1 },
        ]);
        const { container } = await renderPage();
        const block = nextBlock(container)!;
        expect(within(block).getByText("After that")).toBeInTheDocument();
        expect(within(block).getByText("Paris")).toBeInTheDocument();
        expect(within(block).getByText(`Train to Paris · ${formatDayLabel(addDays(T, 6))} · ${instantToZonedTime(at(6, "08:01"), "Europe/London")}`)).toBeInTheDocument();
      });

      describe("on the last Stop, Next is Home (T5-I1)", () => {
        const HOME_BACK = [
          { id: "cab", mode: "CAR", fromStopId: "s2", toStopId: null, depPlace: "Hotel", arrPlace: "Heathrow (LHR)", depAt: new Date(at(3, "05:00")), arrAt: new Date(at(3, "06:00")), depTimezone: "Europe/London", arrTimezone: "Europe/London", sortOrder: 0 },
          { id: "home", mode: "FLIGHT", fromStopId: null, toStopId: null, arrIsHome: true, depPlace: "Heathrow (LHR)", arrPlace: "12 Home Rd", depAt: new Date(at(3, "09:00")), arrAt: new Date(at(4, "21:00")), depTimezone: "Europe/London", arrTimezone: "Australia/Sydney", sortOrder: 1 },
        ];
        async function renderLastStop(legs: Record<string, unknown>[], over: Record<string, unknown> = {}, departDay = 3) {
          shareFindFirstMock.mockResolvedValue({
            ...share({ startDate: addDays(T, -4), endDate: addDays(T, 4), homeTimezone: "Australia/Sydney", roundTrip: true } as never),
            id: "link-1",
            includeJournal: false,
            showTravellers: false,
            includeContacts: false,
            ...over,
          });
          stopFindManyMock.mockResolvedValue([
            { ...STOPS[0], arriveDate: addDays(T, -4), departDate: addDays(T, -1) },
            { ...STOPS[1], arriveDate: addDays(T, -1), departDate: addDays(T, departDay) },
          ]);
          transportFindManyMock.mockResolvedValue(legs);
          return renderPage();
        }

        it("with Transport: Home, when they leave, and the journey home's first flight at its departure time", async () => {
          const { container } = await renderLastStop(HOME_BACK);
          const block = nextBlock(container)!;
          expect(cell(container, "right-now")!.contains(block)).toBe(true);
          expect(within(block).getByText("Next")).toBeInTheDocument();
          expect(within(block).getByText("Home")).toBeInTheDocument();
          expect(within(block).getByText(`Leaving ${formatDayLabel(addDays(T, 3))}`)).toBeInTheDocument();
          expect(within(block).getByText(`Flight home · ${formatDayLabel(addDays(T, 3))} · 09:00`)).toBeInTheDocument();
          for (const text of [container.innerHTML, JSON.stringify(rightNowSpy.mock.calls)]) {
            expect(text).not.toContain("Home Rd");
            expect(text).not.toContain("Australia/Sydney");
          }
        });

        it("without Transport: Home and when, with no leg", async () => {
          const { container } = await renderLastStop([], { includeTransport: false });
          const block = nextBlock(container)!;
          expect(within(block).getByText("Home")).toBeInTheDocument();
          expect(within(block).getByText(`Leaving ${formatDayLabel(addDays(T, 3))}`)).toBeInTheDocument();
          expect(block.querySelector("svg")).toBeNull();
        });

        it("a bare link: Home and when only", async () => {
          const { container } = await renderLastStop(HOME_BACK, BARE);
          const block = nextBlock(container)!;
          expect(within(block).getByText("Home")).toBeInTheDocument();
          expect(block).not.toHaveTextContent(/Flight|09:00|Heathrow/);
          expect(container.innerHTML).not.toContain("Home Rd");
        });

        it("on the day they leave: Leaving today, without the leg the Stop line already gives", async () => {
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(new Date(at(0, "06:00")));
          try {
            const { container } = await renderLastStop([{ ...HOME_BACK[1], fromStopId: "s2", depAt: at(0, "18:00"), arrAt: at(1, "23:00") }], {}, 0);
            expect(cell(container, "right-now")).toHaveTextContent("Leaving today · Flight home · departs 18:00");
            const block = nextBlock(container)!;
            expect(within(block).getByText("Leaving today")).toBeInTheDocument();
            expect(block).not.toHaveTextContent(/Flight|18:00/);
          } finally {
            vi.useRealTimers();
          }
        });

        it.each([
          ["a flight home the next day: the Stop line names the weekday, the box says tomorrow", 1, "Leaving tomorrow", `Leaving ${formatWeekdayLong(addDays(T, 1))}`],
          ["a flight home the same day: both say today", 0, "Leaving today", "Leaving today"],
          ["a flight home two days on: the box names the same day, in its own form", 2, `Leaving ${formatDayLabel(addDays(T, 2))}`, `Leaving ${formatWeekdayLong(addDays(T, 2))}`],
        ])("%s", async (_name, ahead, box, line) => {
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(new Date(at(0, "06:00")));
          try {
            const { container } = await renderLastStop([{ ...HOME_BACK[1], fromStopId: "s2", depAt: at(ahead, "12:00"), arrAt: at(ahead + 1, "23:00") }], {}, 0);
            expect(cell(container, "right-now")).toHaveTextContent(line);
            expect(within(nextBlock(container)!).getByText(box)).toBeInTheDocument();
          } finally {
            vi.useRealTimers();
          }
        });

        it.each([
          ["viewed the afternoon before", `${addDays(T, 0)}T15:00:00.000Z`, "Leaving tomorrow", `Leaving ${formatWeekdayLong(addDays(T, 1))}`],
          ["viewed after midnight, still at the Stop", `${addDays(T, 1)}T00:30:00.000Z`, "Leaving today", "Leaving today"],
        ])("a flight home at 01:00 the day after the Stop's depart date, %s: the Stop line and the box name the same day", async (_name, now, box, line) => {
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(new Date(now));
          try {
            const { container } = await renderLastStop([{ ...HOME_BACK[1], fromStopId: "s2", depAt: at(1, "01:00"), arrAt: at(2, "23:00") }], {}, 0);
            expect(cell(container, "right-now")).toHaveTextContent(line);
            const block = nextBlock(container)!;
            expect(within(block).getByText(box)).toBeInTheDocument();
            expect(block).not.toHaveTextContent(formatDayLabel(addDays(T, 0)));
          } finally {
            vi.useRealTimers();
          }
        });

        it("on the last leg home there is no block", async () => {
          const { container } = await renderLastStop([{ ...HOME_BACK[1], fromStopId: "s2", depAt: at(0, "00:00"), arrAt: at(0, "23:59") }], {}, 0);
          expect(within(cell(container, "right-now")!).getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
          expect(nextBlock(container)).toBeNull();
        });
      });

      it("on a leaving day the block names the next Stop and when, without the leg the Stop line already gives (T5-M1)", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(at(0, "06:00")));
        try {
          shareFindFirstMock.mockResolvedValue({ ...share({ startDate: addDays(T, -3), endDate: addDays(T, 4) }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
          stopFindManyMock.mockResolvedValue([
            { ...STOPS[0], arriveDate: addDays(T, -3), departDate: T },
            { ...STOPS[1], arriveDate: T, departDate: addDays(T, 4) },
          ]);
          transportFindManyMock.mockResolvedValue([{ ...flight, depAt: at(1, "09:00"), arrAt: at(1, "10:30"), sortOrder: 0 }]);
          const { container } = await renderPage();
          expect(cell(container, "right-now")).toHaveTextContent(/In Munich.*Leaving \w+day/);
          const block = nextBlock(container)!;
          expect(within(block).getByText("London")).toBeInTheDocument();
          expect(within(block).getByText("Arriving today")).toBeInTheDocument();
          expect(block).not.toHaveTextContent(/Flight/);
          expect(block.querySelector("svg")).toBeNull();
        } finally {
          vi.useRealTimers();
        }
      });

      it.each(["before", "after"] as const)("%s: no next block", async (stage) => {
        const { container } = await renderStage(stage);
        expect(nextBlock(container)).toBeNull();
      });

      it("during, beside the plain route list: the tally sits under the map, desktop only, and the map column fills the row", async () => {
        const { container } = await renderStage("during", PLAIN);
        expect(sectionOrder(container)).toEqual(["hero", "right-now", "recent", "map", "route", "cta"]);
        const map = cell(container, "map")!;
        const tally = map.querySelector<HTMLElement>("[data-slot='share-tally']")!;
        expect(tally.textContent).toMatch(/^\d+nights2stops2countries$/);
        const slot = tally.closest<HTMLElement>("[data-slot='share-map-tally']")!;
        expect(slot.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "lg:block"]));
        const mapSection = map.querySelector("section[aria-label='Route map']")!;
        expect(mapSection.compareDocumentPosition(tally) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect((map.firstElementChild as HTMLElement).className.split(/\s+/)).toEqual(expect.arrayContaining(["lg:flex", "lg:flex-col", "lg:h-full"]));
        expect(container.querySelectorAll("[data-slot='share-tally']")).toHaveLength(1);
      });

      it("the after page's own tally is stacked beside the map, never filled: the fill is opt-in", async () => {
        const { container } = await renderStage("after");
        const tally = cell(container, "tally")!.querySelector<HTMLElement>("[data-slot='share-tally']")!;
        expect(tally.className.split(/\s+/)).not.toContain("h-full");
        expect(tally.className.split(/\s+/)).toContain("lg:grid-cols-1");
        expect(tally.querySelector("p")!.className).toContain("text-page");
        expect(tally.querySelector("p")!.className).not.toContain("text-[52px]");
        expect(tally.firstElementChild!.className).toBe("px-3 py-3 flex flex-col justify-center lg:px-5");
      });

      it("a bare link during the trip gets the tally under the map too (Review Focus 1)", async () => {
        const { container } = await renderStage("during", BARE);
        expect(cell(container, "map")!.querySelector("[data-slot='share-tally']")).not.toBeNull();
      });

      it.each([
        ["during, Day by day shown (daily plans off, Transport on)", "during", { includeDailyPlans: false }],
        ["during, every dial on", "during", {}],
        ["before, beside the plain route list", "before", PLAIN],
      ] as const)("%s: no tally under the map", async (_, stage, over) => {
        const { container } = await renderStage(stage, over);
        expect(cell(container, "map")!.querySelector("[data-slot='share-tally']")).toBeNull();
        expect(cell(container, "map")!.querySelector("[data-slot='share-map-tally']")).toBeNull();
      });

      it("after, beside the plain route list: the map rides in the tally's row (R5), with no tally under it", async () => {
        const { container } = await renderStage("after", PLAIN);
        expect(cell(container, "map")).toBeNull();
        expect(container.querySelector("[data-slot='share-map-tally']")).toBeNull();
        expect(container.querySelectorAll("[data-slot='share-tally']")).toHaveLength(1);
      });
    });

    it("has no photo fan when the link doesn't share the Journal", async () => {
      const { container } = await renderStage("during", { includeJournal: false });
      expect(within(heroCard(container)).queryByRole("link", { name: /Latest Journal photos/ })).toBeNull();
    });
  });

  it("before: hero → map → days → cta (one route section)", async () => {
    const { container } = await renderStage("before");
    expect(sectionOrder(container)).toEqual(["hero", "map", "days", "cta"]);
    // Spec 2026-10-02 §F: the left item beside the route list sticks on desktop.
    const sticky = stickySections(container);
    expect(sticky.map((s) => s.key)).toEqual(["hero"]);
    expect(sticky[0].classes).toEqual(expect.arrayContaining(["lg:sticky", "lg:top-6"]));
    expect(container.querySelector("[data-slot='share-hero']")!.getAttribute("data-stage")).toBe("before");
    // Spec 2026-12-02 D2: the sticky hero keeps its own height, or the pin would have no room to travel.
    expect(sticky[0].classes).not.toContain("lg:h-full");
    // Day by day opens at the first stop.
    expect(container.querySelector("[data-stop-open]")!.getAttribute("data-stop-open")).toBe("s1");
  });

  it("before, with every switch off: the map sits in column 1 under the hero while the route list spans both rows beside them", async () => {
    const { container } = await renderStage("before", { includeAccommodation: false, includeTransport: false, includeDailyPlans: false });
    const cell = (key: string) => container.querySelector<HTMLElement>(`[data-share-section='${key}']`)!;
    expect(cell("map").className).toContain("lg:order-3");
    expect(cell("map").className).not.toContain("lg:col-span-2");
    expect(cell("route").className).toContain("lg:row-span-2");
    expect(cell("route").className).not.toContain("[&>div");
    expect(cell("route").querySelector("[data-slot='share-route']")!.className).toContain("lg:h-full");
  });

  it("during: hero → right-now → recent → map → days → cta, the recent slot a full-width row under the top row, with no NEXT strip (R1, R2)", async () => {
    const { container } = await renderStage("during");
    expect(sectionOrder(container)).toEqual(["hero", "right-now", "recent", "map", "days", "cta"]);
    const cell = (key: string) => container.querySelector<HTMLElement>(`[data-share-section='${key}']`)!.className.split(/\s+/);
    expect(cell("hero")).toContain("lg:order-1");
    expect(cell("right-now")).toContain("lg:order-2");
    expect(cell("recent")).toEqual(expect.arrayContaining(["lg:order-3", "lg:col-span-2"]));
    expect(cell("map")).toContain("lg:order-4");
    expect(cell("days")).toContain("lg:order-6");
    expect(within(container.querySelector<HTMLElement>("[data-share-section='recent']")!).getByRole("heading", { name: "How it’s going" })).toBeInTheDocument();
    // Spec 2026-10-02 §F: the left item beside the route list sticks on desktop.
    const sticky = stickySections(container);
    expect(sticky.map((s) => s.key)).toEqual(["map"]);
    expect(sticky[0].classes).toEqual(expect.arrayContaining(["lg:sticky", "lg:top-6"]));
    expect(rightNowCard().getByText("Right now")).toBeInTheDocument();
    expect(rightNowPanel().getByText("Right now")).toBeInTheDocument();
    // Spec 2026-12-02 D2: the hero fills the row it shares with Right now.
    const heroBox = container.querySelector<HTMLElement>("[data-share-section='hero']")!.firstElementChild as HTMLElement;
    expect(heroBox.className.split(/\s+/)).toContain("lg:h-full");
    expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
    // The route opens at the current stop.
    expect(container.querySelector("[data-stop-open]")!.getAttribute("data-stop-open")).toBe("s1");
    expect(container.querySelector("[data-slot='share-next']")).toBeNull();
  });

  it("after: hero → journal → tally → days → cta, nothing sticky, the promo starts a trip from this route (spec 2026-12-04 R5)", async () => {
    const { container } = await renderStage("after");
    expect(sectionOrder(container)).toEqual(["hero", "journal", "tally", "days", "cta"]);
    expect(stickySections(container)).toEqual([]);
    expect(screen.getByRole("link", { name: "Plan your own trip" }).getAttribute("href")).toContain(
      encodeURIComponent("/trips/new?fromShare=tok"),
    );
    // All folded.
    expect(container.querySelector("[data-stop-open]")).toBeNull();
    expect([...container.querySelectorAll("details")].some((d) => d.open)).toBe(false);
  });

  it("attributes the visit and hands off by the stored token, not the address segment", async () => {
    await renderPage("eu-christmas-tok");
    expect(clientProps).toContainEqual(expect.objectContaining({ refKey: shareRefParam("tok") }));
    expect(screen.getByRole("link", { name: "Plan your own trip" }).getAttribute("href")).toContain(`t=${shareRefParam("tok")}`);
  });

  it("with all three itinerary dials off, the old route list stands alone: no opening Stop cards", async () => {
    const { container } = await renderStage("before", {
      includeAccommodation: false,
      includeTransport: false,
      includeDailyPlans: false,
    });
    expect(sectionOrder(container)).toEqual(["hero", "map", "route", "cta"]);
    expect(screen.getAllByRole("heading", { name: "The route" })).toHaveLength(1);
    expect(container.querySelector("[data-slot='share-route']")).not.toBeNull();
    expect(container.querySelector("[aria-expanded]")).toBeNull();
  });

  it("with the route showing its Stops, there is one \"The route\" heading and each Stop appears once", async () => {
    const { container } = await renderStage("before");
    expect(screen.getAllByRole("heading", { name: "The route" })).toHaveLength(1);
    expect(container.querySelector("[data-slot='share-route']")).toBeNull();
    const cards = Array.from(container.querySelectorAll("[data-share-stop]"));
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent("Munich");
    expect(cards[1]).toHaveTextContent("London");
    expect(container.querySelectorAll("[data-share-section='days'] li[data-share-stop='s1']")).toHaveLength(1);
    expect(container.querySelector("[data-share-section='route']")).toBeNull();
  });

  it("with the Journal off, no Snacks are read and no Snack scoreboard shows", async () => {
    const { container } = await renderStage("during", { includeJournal: false });
    expect(loadShareSnacksMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Snack scoreboard" })).toBeNull();
    expect(sectionOrder(container)).not.toContain("snacks");
  });

  it("with the Journal on and no Snacks, the scoreboard has no section", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s1"] }));
    const rough = { id: "s3", name: "Bali", country: "Indonesia", lat: null, lng: null, timezone: "Asia/Makassar", arriveDate: null, departDate: null, nights: 4, sortOrder: 2 };
    const { container } = await renderStage("after", { showTravellers: true }, [rough]);
    expect(loadShareSnacksMock).toHaveBeenCalledWith("t1", "eu-christmas-tok", { showPhoto: true }, { stops: STAGE_TRIPS.after.stops, hiddenStopIds: ["s1"] });
    expect(screen.queryByRole("heading", { name: "Snack scoreboard" })).toBeNull();
    expect(sectionOrder(container)).not.toContain("snacks");
  });

  it("with the Journal on and Snacks to show, the scoreboard follows the Journal after the trip and the recent slot during it", async () => {
    const view = {
      id: "sn1", date: "2020-12-07", name: "Pretzel", where: "", stop: { id: "s1", name: "Munich" }, stopOptions: [], photo: null,
      addedBy: null, createdAt: "2020-12-07T10:00:00.000Z", verdicts: [], myVerdict: null, waitingOnMe: false, qualifies: false, combined: null, spread: null,
    };
    loadShareSnacksMock.mockResolvedValue({ snacks: [view], chips: [{ key: "s1", label: "Munich", count: 1 }] });
    const after = await renderStage("after");
    expect(sectionOrder(after.container)).toEqual(["hero", "journal", "snacks", "tally", "days", "cta"]);
    expect(after.container.querySelector<HTMLElement>("[data-share-section='snacks']")!.className).toContain("lg:col-span-2");
    expect(screen.getByRole("heading", { name: "Snack scoreboard" })).toBeInTheDocument();
    after.unmount();
    const during = await renderStage("during");
    expect(sectionOrder(during.container)).toEqual(["hero", "right-now", "recent", "snacks", "map", "days", "cta"]);
    expect(during.container.querySelector<HTMLElement>("[data-share-section='snacks']")!.className.split(/\s+/)).toEqual(expect.arrayContaining(["lg:order-3", "lg:col-span-2"]));
  });

  it("hides the journal section when includeJournal is off, and the recent slot says Lately instead (R2)", async () => {
    const { container } = await renderStage("during", { includeJournal: false });
    expect(sectionOrder(container)).not.toContain("journal");
    expect(screen.queryByRole("heading", { name: "How it’s going" })).toBeNull();
    const recent = container.querySelector<HTMLElement>("[data-share-section='recent']")!;
    expect(within(recent).getByRole("heading", { name: "Lately" })).toBeInTheDocument();
    expect(recent).toHaveTextContent(/Christmas market/);
  });

  it("shows the leg to the next stop in Day by day only when includeTransport is on", async () => {
    const { container } = await renderStage("before");
    expect(within(container.querySelector<HTMLElement>("[data-share-section='days']")!).getByText("Flight to London")).toBeInTheDocument();
  });

  it("the top bar has no sign-up button; the promo links to the waiting list with a hashed ref, never the token", async () => {
    const { container } = await renderStage("before");
    expect(container.querySelector("[data-slot='share-top-bar'] a")).toBeNull();
    const href = screen.getByRole("link", { name: "Plan your own trip" }).getAttribute("href")!;
    expect(href).toMatch(/^\/\?panel=request&ref=share&t=[0-9a-f]{10}$/);
    expect(href).not.toContain("tok");
  });
});

describe("SharePage — after the trip (spec 2026-12-04 R5)", () => {
  const BARE = { includeAccommodation: false, includeTransport: false, includeDailyPlans: false, includeJournal: false, showTravellers: false, includeContacts: false };
  const cell = (c: HTMLElement, key: string) => c.querySelector<HTMLElement>(`[data-share-section='${key}']`);
  const stopRows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-after-stop]")];

  it("phone and desktop: trip card, every photo, the tally with the map, the compact route, the promo; each a full-width row", async () => {
    const { container } = await renderStage("after");
    expect(sectionOrder(container)).toEqual(["hero", "journal", "tally", "days", "cta"]);
    for (const key of ["hero", "journal", "tally", "days", "cta"]) {
      expect(cell(container, key)!.className.split(/\s+/)).toContain("lg:col-span-2");
    }
    expect(stickySections(container)).toEqual([]);
  });

  it("the tally sits beside the map on desktop and above it on a phone, and the map shows at every width", async () => {
    const { container } = await renderStage("after");
    const tallyCell = cell(container, "tally")!;
    const pair = tallyCell.querySelector<HTMLElement>("[data-slot='after-tally-map']")!;
    expect(pair.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid-cols-1", "lg:grid-cols-[280px_minmax(0,1fr)]"]));
    const [tally, map] = [...pair.children];
    expect(tally.getAttribute("data-slot")).toBe("share-tally");
    expect(tally.className).toContain("lg:grid-cols-1");
    expect(within(map as HTMLElement).getByTestId("route-map")).toBeInTheDocument();
    expect(tally).toHaveTextContent("3nights2stops2countries");
    for (let el: HTMLElement | null = screen.getByTestId("route-map"); el; el = el.parentElement) {
      expect(el.className.split(/\s+/)).not.toContain("hidden");
    }
    expect(cell(container, "map")).toBeNull();
  });

  it("leads with every shared photo grouped by Stop, linking to the whole journey", async () => {
    const { container } = await renderStage("after");
    const journal = cell(container, "journal")!;
    expect(within(journal).getByRole("heading", { name: "How it went" })).toBeInTheDocument();
    expect(journal.querySelector("[data-slot='after-stop-tile']")).toHaveTextContent("Munich6–8 Dec");
    expect(within(journal).getByRole("link", { name: "Open Cameron’s photo from Sun 6 Dec" })).toHaveAttribute("href", "/share/eu-christmas-tok/journey#j-2020-12-06-1");
    expect(within(journal).getByRole("link", { name: "See the whole journey · 1 photo" })).toHaveAttribute("href", "/share/eu-christmas-tok/journey");
  });

  it("skips the photo grid with no Journal, or an empty one", async () => {
    const off = await renderStage("after", { includeJournal: false });
    expect(sectionOrder(off.container)).toEqual(["hero", "tally", "days", "cta"]);
    expect(screen.queryByRole("heading", { name: "How it went" })).toBeNull();
    off.unmount();
    const t = STAGE_TRIPS.after;
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: t.startDate, endDate: t.endDate }), includeJournal: true });
    journalEntryFindManyMock.mockResolvedValue([]);
    const empty = await renderPage();
    expect(sectionOrder(empty.container)).toEqual(["hero", "tally", "days", "cta"]);
    expect(screen.queryByRole("link", { name: /See the whole journey/ })).toBeNull();
  });

  it("the trip card's dates line gives the days and the nights", async () => {
    const { container } = await renderStage("after");
    const hero = container.querySelector<HTMLElement>("[data-slot='share-hero']")!;
    expect(hero).toHaveTextContent("Sun 6 Dec – Wed 9 Dec");
    expect(hero).toHaveTextContent("3 nights");
    expect(hero).not.toHaveTextContent("Dec 2020");
  });

  it("the route is one compact row per Stop, dates and nights once, no Done, every Stop closed and opening to its days", async () => {
    const { container } = await renderStage("after");
    const rows = stopRows(container);
    expect(rows.map((r) => r.querySelector("summary")!.textContent)).toEqual(["1Munich · 6–8 Dec · 2 nights", "2London · 8–9 Dec · 1 night"]);
    expect(cell(container, "days")!.textContent).not.toMatch(/Done/);
    expect(rows.every((r) => !r.querySelector("details")!.open)).toBe(true);
    const munich = within(rows[0].querySelector("details")!);
    expect(munich.getByText("Check in, Platzl Hotel")).toBeInTheDocument();
    expect(munich.getByText("Christmas market 0")).toBeInTheDocument();
    expect(rows[0].querySelector("[data-share-leg]")).toHaveTextContent("Flight to London");
    expect(container.querySelector("[data-stop-open]")).toBeNull();
    expect(screen.getAllByRole("heading", { name: "The route" })).toHaveLength(1);
  });

  it.each([
    ["daily plans", { includeDailyPlans: false }, (c: HTMLElement) => expect(c.textContent).not.toContain("Christmas market")],
    ["accommodation", { includeAccommodation: false }, (c: HTMLElement) => expect(c.textContent).not.toContain("Platzl")],
    ["Transport", { includeTransport: false }, (c: HTMLElement) => expect(c.querySelector("[data-share-leg]")).toBeNull()],
  ] as const)("with the %s dial off, an opened Stop shows none of it", async (_, dials, check) => {
    const { container } = await renderStage("after", dials);
    expect(stopRows(container)).toHaveLength(2);
    expect(stopRows(container).every((r) => r.querySelector("details"))).toBe(true);
    check(cell(container, "days")!);
  });

  it("bare link: trip card, tally with the map, the plain compact route and the promo", async () => {
    const { container } = await renderStage("after", BARE);
    expect(sectionOrder(container)).toEqual(["hero", "tally", "route", "cta"]);
    expect(container.querySelector("details")).toBeNull();
    expect(stopRows(container).map((r) => r.textContent)).toEqual(["1Munich · 6–8 Dec · 2 nights", "2London · 8–9 Dec · 1 night"]);
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
    expect(cell(container, "cta")).toHaveTextContent("Planned with Teepee. Plan your own trip");
  });
});

describe("SharePage — the way in to Trip wrapped (spec 2027-01-02 §1)", () => {
  const wayIn = () => screen.queryByRole("link", { name: "Watch it" });

  it("sits directly under the trip card once the Trip is Past, in a row of its own", async () => {
    const { container } = await renderStage("after");
    expect(wayIn()).toHaveAttribute("href", "/share/eu-christmas-tok/wrapped");
    expect(screen.getByText("3 nights and 2 Stops, looked back on.")).toBeInTheDocument();
    const hero = container.querySelector<HTMLElement>("[data-share-section='hero']")!;
    expect(hero.contains(wayIn())).toBe(false);
    expect(hero.nextElementSibling!.contains(wayIn())).toBe(true);
  });

  it("counts the Stops its opening card counts: dated, and not inside a Surprise", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s2"] }));
    await renderStage("after", {}, [{ ...STOPS[1], id: "s3", name: "Oslo", arriveDate: null, departDate: null, sortOrder: 2 }]);
    expect(screen.getByText("3 nights and 1 Stop, looked back on.")).toBeInTheDocument();
  });

  it("is absent when the link does not share the Journal", async () => {
    await renderStage("after", { includeJournal: false });
    expect(wayIn()).toBeNull();
  });

  it("is absent until the Trip is wrapped", async () => {
    await renderStage("after", { trip: { ...TRIP, wrappedAt: null } });
    expect(wayIn()).toBeNull();
  });

  it.each(["before", "during"] as const)("is absent %s the Trip", async (stage) => {
    await renderStage(stage);
    expect(wayIn()).toBeNull();
  });
});

describe("SharePage — the promo (spec 2026-12-04 R5)", () => {
  it("is the same one line, last on the page, before, during and after the trip", async () => {
    const texts: string[] = [];
    for (const stage of ["before", "during", "after"] as const) {
      const { container, unmount } = await renderStage(stage);
      expect(sectionOrder(container).at(-1)).toBe("cta");
      const promo = container.querySelector<HTMLElement>("[data-slot='share-cta']")!;
      expect(promo.querySelectorAll("a")).toHaveLength(1);
      texts.push(promo.textContent!);
      unmount();
    }
    expect(texts).toEqual(Array(3).fill("Planned with Teepee. Plan your own trip"));
  });
});

describe("SharePage — Review Focus 1: a bare link at every moment", () => {
  const BARE = { includeAccommodation: false, includeTransport: false, includeDailyPlans: false, includeJournal: false, showTravellers: false, includeContacts: false };

  it.each(["before", "during", "after"] as const)("%s: renders, with no photo grid and the one-line promo", async (stage) => {
    const { container } = await renderStage(stage, BARE);
    expect(container.querySelector("[data-slot='after-stop-tile']")).toBeNull();
    expect(container.querySelector("[data-testid='share-journal']")).toBeNull();
    expect(container.querySelector("[data-slot='share-cta']")).toHaveTextContent("Planned with Teepee. Plan your own trip");
  });

  it("during a travel day: renders, with the one-line promo", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: addDays(T, -3), endDate: addDays(T, 4) }), ...BARE });
    stopFindManyMock.mockResolvedValue([
      { ...STOPS[0], arriveDate: addDays(T, -3), departDate: T },
      { ...STOPS[1], arriveDate: T, departDate: addDays(T, 4) },
    ]);
    const { container } = await renderPage();
    expect(container.querySelector("[data-slot='after-stop-tile']")).toBeNull();
    expect(container.querySelector("[data-slot='share-cta']")).toHaveTextContent("Planned with Teepee. Plan your own trip");
  });
});

describe("SharePage — motion (MOTION.md S1, S4)", () => {
  it("every section but the hero rises in on scroll, the two columns of a row staggered", async () => {
    const { container } = await renderStage("before");
    const sections = [...container.querySelectorAll<HTMLElement>("[data-share-section]")];
    for (const [i, el] of sections.entries()) {
      const reveal = el.querySelector(":scope > div > [data-slot='share-reveal']") as HTMLElement | null;
      if (el.dataset.shareSection === "hero") {
        expect(reveal).toBeNull();
      } else {
        expect(reveal).not.toBeNull();
        expect(reveal!.style.getPropertyValue("--tp-i")).toBe(String(i % 2));
      }
    }
    // No-JS visitors still see the sections.
    expect(container.querySelector("noscript")).not.toBeNull();
  });

});

describe("SharePage — Show who's going (ADR 0051 amendment 2026-09-30)", () => {
  it("off: never queries members, no hero avatars, journal avatars without photos", async () => {
    await renderStage("during");
    expect(tripMemberFindManyMock).not.toHaveBeenCalled();
    expect(document.querySelector("[data-slot='share-travellers']")).toBeNull();
    expect(screen.getAllByTestId("avatar").every((a) => a.getAttribute("data-image") === "")).toBe(true);
  });

  it("on: selects TRAVELLER_SELECT only (no email) and shows link-scoped photos", async () => {
    tripMemberFindManyMock.mockResolvedValue([MEMBER]);
    await renderStage("before", { showTravellers: true });
    // Members of this trip only.
    expect(tripMemberFindManyMock.mock.calls[0][0].where).toEqual({ tripId: "t1" });
    const select = tripMemberFindManyMock.mock.calls[0][0].select.user.select;
    expect(Object.keys(select)).not.toContain("email");
    expect(document.querySelector("[data-slot='share-travellers']")).toHaveTextContent("Cameron");
    expect(screen.getAllByTestId("avatar")[0]).toHaveAttribute("data-image", "/share/eu-christmas-tok/traveller-photo/u1?v=7");
  });
});

describe("SharePage — canonical address", () => {
  it("sends a stale address to /share/<new-slug>-<code>", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ name: "New Name" }), token: "7hq2mx9kwp4d" });
    await expect(renderPage("old-name-7hq2mx9kwp4d")).rejects.toThrow();
    expect(redirectMock).toHaveBeenCalledWith("/share/new-name-7hq2mx9kwp4d");
  });

  it("does not redirect from the current address", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ name: "New Name" }), token: "7hq2mx9kwp4d" });
    await renderPage("new-name-7hq2mx9kwp4d");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("never redirects a legacy UUID address", async () => {
    const uuid = "123e4567-e89b-12d3-a456-426614174000";
    shareFindFirstMock.mockResolvedValue({ ...share({ name: "New Name" }), token: uuid });
    await renderPage(uuid);
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe("SharePage — reads (ADR 0051 floor, one wave)", () => {
  it("starts every dial-gated read together, the Journal in one entry read and no attachment read", async () => {
    shareFindFirstMock.mockResolvedValue({
      ...share({ startDate: STAGE_TRIPS.during.startDate, endDate: STAGE_TRIPS.during.endDate }),
      id: "link-1",
      includeJournal: true,
      showTravellers: true,
      includeContacts: false,
    });
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.during.stops);
    let release!: (rows: unknown[]) => void;
    transportFindManyMock.mockReturnValue(new Promise((r) => (release = r)));

    const page = SharePage({ params: Promise.resolve({ token: "eu-christmas-tok" }) });
    await new Promise((r) => setTimeout(r, 0));

    // The transport read has not answered, yet every other first-wave read is already out…
    expect(transportFindManyMock).toHaveBeenCalledTimes(1);
    expect(accommodationFindManyMock).toHaveBeenCalledTimes(1);
    expect(itemFindManyMock).toHaveBeenCalledTimes(1);
    expect(dayTitleFindManyMock).toHaveBeenCalledTimes(1);
    expect(tripMemberFindManyMock).toHaveBeenCalledTimes(1);
    expect(journalEntryFindManyMock).toHaveBeenCalledTimes(1);

    release([]);
    render(await page);
    expect(attachmentFindManyMock).not.toHaveBeenCalled();
  });
});

describe("SharePage — privacy regression (spec verification)", () => {
  const SECRET_VALUES = ["PNR-ABC123", "CONF-999", "BOOK-777", "secret", "private.example", "12345", "123.45", "EUR", EMAIL, "/api/avatars"];
  for (const stage of ["before", "during", "after"] as const) {
    for (const showTravellers of [false, true]) {
      it(`never renders reference, confirmation, costMinor or an email — ${stage}, showTravellers ${showTravellers ? "on" : "off"}`, async () => {
        tripMemberFindManyMock.mockResolvedValue([MEMBER]);
        const { container } = await renderStage(stage, { showTravellers });
        // The private-bearing rows really reach the render (the open stop in
        // Before/During, Right now's today list in During)… During, the
        // check-in day sits behind the current Stop's earlier days (R3).
        if (stage === "during") fireEvent.click(screen.getByRole("button", { name: /^Show \d+ earlier days? in Munich$/ }));
        if (stage !== "after") {
          expect(container.textContent).toContain("Check in, Platzl Hotel");
          expect(container.textContent).toContain("Christmas market");
        }
        expect(container.querySelector("[data-testid='route-map']")?.getAttribute("data-props")).toContain("Munich");
        // The footer is the one legitimate "booking references" on the page:
        // it must appear exactly once, so stripping it can't hide a second,
        // leaked occurrence of the word.
        expect(container.innerHTML.split(SHARE_FOOTER_COPY)).toHaveLength(2);
        const html = container.innerHTML.replace(SHARE_FOOTER_COPY, "");
        for (const word of ["reference", "confirmation", "costMinor"]) expect(html).not.toContain(word);
        for (const v of SECRET_VALUES) expect(container.innerHTML).not.toContain(v);
        expect(container.textContent ?? "").not.toMatch(/[$€£¥]\s?\d|per person|each owes|split/i);
      });
    }
  }
});

describe("SharePage — Journal (Task 20, spec L / ADR 0051 amendment)", () => {
  const cam = {
    id: "u1",
    name: "Cam Williams",
    displayName: null,
    image: "https://example.com/cam.png",
    photoKey: null,
    photoUpdatedAt: null,
  };

  it("never fetches Journal entries or photos, and shows no journal section, when includeJournal is off", async () => {
    // Default `share()` fixture leaves includeJournal unset (falsy).
    await renderPage();
    expect(journalEntryFindManyMock).not.toHaveBeenCalled();
    expect(attachmentFindManyMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "How it went" })).not.toBeInTheDocument();
    expect(document.querySelector('[data-testid="share-journal"]')).toBeNull();
  });

  it("shows 'How it went' with each photo named by its author's first name when includeJournal is on", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share(), includeJournal: true });
    journalEntryFindManyMock.mockResolvedValue([
      { date: "2020-12-07", authorId: "u1", body: "Great day in Munich", createdAt: new Date("2020-12-07T10:00:00Z"), author: cam, photoId: "photo-1", photo: { createdAt: new Date("2020-12-07T10:00:00Z") } },
    ]);
    const { container } = await renderPage();
    expect(screen.getByRole("heading", { name: "How it went" })).toBeInTheDocument();
    // After the trip the grid shows the photo; its caption is a tap away, on the Journey page.
    expect(screen.getByRole("link", { name: "Open Cam’s photo from Mon 7 Dec" })).toHaveAttribute("href", "/share/eu-christmas-tok/journey#j-2020-12-07-1");
    // No avatar/profile-photo <img> anywhere on the page (showTravellers off) — only the entry's photo.
    const srcs = [...container.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(srcs.length).toBeGreaterThan(0);
    expect(srcs.every((src) => src === "/share/eu-christmas-tok/journal-photo/photo-1?size=sm")).toBe(true);
  });

  // Fix round 1 (Important): hiddenFromShares must be filtered in the
  // `where`, not dropped in JS after being selected — an entry an author
  // marked "Keep off Share links" (photo and caption) must never even reach
  // this page's props.
  it("reads entries once, with hiddenFromShares:false and an image photo in the where", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share(), includeJournal: true });
    journalEntryFindManyMock.mockResolvedValue([]);
    await renderPage();

    expect(journalEntryFindManyMock).toHaveBeenCalledTimes(1);
    expect(journalEntryFindManyMock.mock.calls[0][0].where).toMatchObject({
      hiddenFromShares: false,
      photo: { mime: { startsWith: "image/" } },
    });
    expect(attachmentFindManyMock).not.toHaveBeenCalled();
  });

  it("never renders a hidden entry — the query (modelling a real hiddenFromShares:false filter) simply doesn't return it", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share(), includeJournal: true });
    const hidden = { date: "2020-12-07", authorId: "u1", body: "Secret diary text", createdAt: new Date("2020-12-07T10:00:00Z"), author: cam, photoId: "secret-photo", photo: { createdAt: new Date("2020-12-07T10:00:00Z") }, hiddenFromShares: true };
    journalEntryFindManyMock.mockImplementation((args: { where: { hiddenFromShares?: boolean } }) =>
      Promise.resolve([hidden].filter((e) => e.hiddenFromShares === args.where.hiddenFromShares)),
    );
    const { container } = await renderPage();
    expect(screen.queryByText("Secret diary text")).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain("secret-photo");
    expect(sectionOrder(container)).not.toContain("journal");
  });

  it("shows a Journal photo through the link-scoped photo route, not /api/attachments", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share(), includeJournal: true });
    journalEntryFindManyMock.mockResolvedValue([
      { date: "2020-12-07", authorId: "u1", body: "", createdAt: new Date("2020-12-07T10:00:00Z"), author: cam, photoId: "photo-1", photo: { createdAt: new Date("2020-12-07T10:00:00Z") } },
    ]);
    const { container } = await renderPage();
    const images = container.querySelectorAll("img");
    // The trip card's fan and the photo grid.
    expect(images).toHaveLength(2);
    for (const img of images) expect(img).toHaveAttribute("src", "/share/eu-christmas-tok/journal-photo/photo-1?size=sm");
  });

  it("puts the newer day's photo first in a past Stop's thumbnails, and none with includeJournal off", async () => {
    // During the trip, with Munich already behind them: after it the route has no thumbnails (R5).
    const during = { startDate: addDays(T, -5), endDate: addDays(T, 4) };
    stopFindManyMock.mockResolvedValue([
      { ...STOPS[0], arriveDate: addDays(T, -5), departDate: addDays(T, -2) },
      { ...STOPS[1], arriveDate: addDays(T, -2), departDate: addDays(T, 4) },
    ]);
    shareFindFirstMock.mockResolvedValue({ ...share(during), includeJournal: true });
    journalEntryFindManyMock.mockResolvedValue([
      { date: addDays(T, -4), authorId: "u1", body: "", createdAt: new Date(`${addDays(T, -4)}T10:00:00Z`), author: cam, photoId: "new", photo: { createdAt: new Date(`${addDays(T, -4)}T10:00:00Z`) } },
      { date: addDays(T, -5), authorId: "u1", body: "", createdAt: new Date(`${addDays(T, -5)}T10:00:00Z`), author: cam, photoId: "old", photo: { createdAt: new Date(`${addDays(T, -5)}T10:00:00Z`) } },
    ]);
    const on = await renderPage();
    // R3: during the trip a finished Stop sits under "Earlier".
    fireEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
    const thumbs = [...on.container.querySelectorAll("[data-slot='stop-thumb'] img")];
    expect(thumbs.map((i) => i.getAttribute("src"))).toEqual(["/share/eu-christmas-tok/journal-photo/new?size=sm", "/share/eu-christmas-tok/journal-photo/old?size=sm"]);
    on.unmount();

    shareFindFirstMock.mockResolvedValue({ ...share(during), includeJournal: false });
    const off = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
    expect(off.container.querySelector("[data-slot='stop-thumb']")).toBeNull();
    expect(off.container.querySelector("[data-slot='share-polaroid']")).toBeNull();
  });
});

describe("SharePage — Day titles (Task 5, CONTEXT.md \"Day title\")", () => {
  // Day by day renders a day's title on the open stop; Before opens the first.
  it("shows a Day title on the open stop when includeDailyPlans is on", async () => {
    dayTitleFindManyMock.mockResolvedValue([{ stopId: "s1", dayIndex: 1, title: "Sintra day trip" }]);
    await renderStage("before");
    expect(screen.getByText("Sintra day trip")).toBeInTheDocument();
  });

  it("never fetches or shows a Day title when includeDailyPlans is off", async () => {
    // Even if the db somehow has a row for this date, the off dial must win.
    dayTitleFindManyMock.mockResolvedValue([{ stopId: "s1", dayIndex: 1, title: "Sintra day trip" }]);
    await renderStage("before", { includeDailyPlans: false });
    expect(dayTitleFindManyMock).not.toHaveBeenCalled();
    expect(screen.queryByText("Sintra day trip")).not.toBeInTheDocument();
  });
});

describe("SharePage — Surprise (CONTEXT.md \"Surprise\", ADR 0051)", () => {
  // Before opens the first Stop, so a Surprise on Munich (s1) is the Stop
  // whose Day by day is actually rendered.
  const SECRET_ITEM = { id: "i-secret", title: "Champagne tasting", category: "FOOD", stopId: "s1", startTime: "17:00", endTime: null, address: "Weinstube 1" };

  /** The db honours the fragment the way Prisma would: a marked Item read drops what is inside s1. */
  function withSecretItem() {
    const date = STAGE_TRIPS.before.stops[0].arriveDate;
    itemFindManyMock.mockImplementation(async (a: { where: { AND?: unknown } }) => [
      { id: "i0", title: "Christmas market", category: "FOOD", date, startTime: "18:00", endTime: null, stopId: "s2", address: null },
      ...(a.where.AND === MARKER_WHERE.item.AND ? [] : [{ ...SECRET_ITEM, date }]),
    ]);
  }

  async function renderBefore() {
    // renderStage re-seeds the Item rows, so the Before trip is set up here.
    const t = STAGE_TRIPS.before;
    shareFindFirstMock.mockResolvedValue({
      ...share({ startDate: t.startDate, endDate: t.endDate }),
      id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false,
    });
    stopFindManyMock.mockResolvedValue(t.stops);
    return renderPage();
  }

  it("asks the loader with no viewer before any read it filters, and spreads the fragments", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s1"] }));
    withSecretItem();
    await renderBefore();
    expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("t1", null);
    expectAccessCheckedBeforeWrite(loadSurpriseVisibilityMock, itemFindManyMock);
    expectAccessCheckedBeforeWrite(loadSurpriseVisibilityMock, accommodationFindManyMock);
    expect(itemFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ hiddenFromShares: false, ...MARKER_WHERE.item }) }),
    );
    expect(accommodationFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining(MARKER_WHERE.accommodation) }),
    );
    // No Day titles are read for the hidden Stop.
    expect(dayTitleFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { stopId: { in: ["s2"] } } }));
  });

  it("without a Surprise the Item inside Munich is rendered (control)", async () => {
    withSecretItem();
    const { container } = await renderBefore();
    expect(container.textContent).toContain("Champagne tasting");
  });

  it("Review Focus: with the daily-plans dial on, an Item inside a Surprise Stop is not rendered while the Stop's name is", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s1"] }));
    withSecretItem();
    const { container } = await renderBefore();
    const text = container.textContent ?? "";
    expect(text).not.toContain("Champagne tasting");
    expect(container.innerHTML).not.toContain("Weinstube");
    expect(text).toContain("Munich");
  });

  it("a Surprise Item shows as Surprise at its time, with no title or address", async () => {
    const date = STAGE_TRIPS.before.stops[0].arriveDate;
    loadSurpriseVisibilityMock.mockResolvedValue(
      hiddenVisibility({
        placeholders: [
          placeholderItem({ id: "i-secret", stopId: "s1", date, startTime: "17:00" }),
        ],
      }),
    );
    withSecretItem();
    const { container } = await renderBefore();
    const text = container.textContent ?? "";
    expect(text).toContain("Surprise");
    expect(text).toContain("17:00");
    expect(text).not.toContain("Champagne tasting");
  });

  it("a Surprise Item also kept off Share links leaves no placeholder, while a plain one still shows", async () => {
    const date = STAGE_TRIPS.before.stops[0].arriveDate;
    loadSurpriseVisibilityMock.mockResolvedValue(
      hiddenVisibility({
        placeholders: [
          placeholderItem({ id: "i-secret", stopId: "s1", date, startTime: "17:00" }),
          placeholderItem({ id: "i-off-shares", stopId: "s1", date, startTime: "08:45", hiddenFromShares: true }),
        ],
      }),
    );
    withSecretItem();
    const { container } = await renderBefore();
    const text = container.textContent ?? "";
    expect(text).toContain("17:00");
    expect(text).toContain("Surprise");
    expect(text).not.toContain("08:45");
  });
});

describe("SharePage — empty", () => {
  it("a dated trip with no dated stops shows the kit empty state in The route card", async () => {
    stopFindManyMock.mockResolvedValue([]);
    transportFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    const { container } = await renderPage();
    expect(screen.getByRole("heading", { name: "No stops yet" })).toBeInTheDocument();
    // Rough Stops count on a Share link too (final review F6).
    expect(screen.getByText("The route shows here once the trip has Stops.")).toBeInTheDocument();
    expect(screen.queryByTestId("route-map")).not.toBeInTheDocument();
    expect(sectionOrder(container)).not.toContain("map");
  });
});

describe("Share page is light-only (spec 2026-10-01 §A)", () => {
  it("forces light on its root the way the Landing does", async () => {
    const { container } = await renderPage();
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("data-theme", "light");
    expect(root.className).toMatch(/(^|\s)light(\s|$)/);
  });
  it("pins the route map to the light tiles", async () => {
    await renderPage();
    const props = JSON.parse(screen.getByTestId("route-map").getAttribute("data-props")!);
    expect(props.theme).toBe("light");
  });
  it("shows the Static Maps image, not the live map, while Maps config exists", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    await renderPage();
    const img = screen.getByRole("img", { name: /^Route map of / });
    expect(img.getAttribute("src")).toContain("https://maps.googleapis.com/maps/api/staticmap");
    expect(screen.getByRole("button", { name: "Explore map" })).toBeInTheDocument();
    expect(screen.queryByTestId("route-map")).not.toBeInTheDocument();
  });
  it("uses the Static Map ID when set, else the Map ID", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_STATIC_MAP_ID", "static-id");
    await renderPage();
    const src = screen.getByRole("img", { name: /^Route map of / }).getAttribute("src")!;
    expect(new URL(src).searchParams.get("map_id")).toBe("static-id");
  });
  it("keeps the live map when fewer than two Stops are located", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    stopFindManyMock.mockResolvedValue([STOPS[0], { ...STOPS[1], lat: null, lng: null }]);
    await renderPage();
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explore map" })).not.toBeInTheDocument();
  });
  it("renders the live map straight away without Maps config", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "");
    await renderPage();
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explore map" })).not.toBeInTheDocument();
  });
  it("pins the phone address-bar colour to the light ground", async () => {
    const mod = await import("./page");
    expect(mod.viewport).toEqual({ themeColor: "#FFFBF3" });
  });
  it("owns its ink: text-foreground and a light colour-scheme on the root, so .dark on <html> never leaks cream text onto white cards (W3, LA-113)", async () => {
    const { container } = await renderPage();
    const classes = (container.firstElementChild as HTMLElement).className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["text-foreground", "bg-background"]));
  });
});

describe("Share page car legs (Travel times)", () => {
  it("keys a car leg with a typed departure point from that point, as the refresh does, and draws its road", async () => {
    const typed = { lat: 48.14, lng: 11.56 };
    const row = {
      id: "car1", mode: "CAR", fromStopId: "s1", toStopId: "s2", depPlace: "Hotel garage", arrPlace: null,
      depAt: null, arrAt: null, sortOrder: 0, depLat: typed.lat, depLng: typed.lng, arrLat: null, arrLng: null,
      depIsHome: false, arrIsHome: false, ...PRIVATE.transport,
    };
    transportFindManyMock.mockImplementation(async ({ select }: { select: Record<string, boolean> }) => [
      Object.fromEntries(Object.entries(row).filter(([k]) => select[k])),
    ]);
    const key = driveKey(typed, { lat: STOPS[1].lat, lng: STOPS[1].lng });
    travelTimeFindManyMock.mockResolvedValue([{ key, status: "OK", minutes: 600, distanceM: 900000, polyline: "_p~iF~ps|U" }]);

    await renderPage();

    const [[args]] = travelTimeFindManyMock.mock.calls;
    expect(args.where.key.in).toEqual([key]);
    const props = JSON.parse(screen.getByTestId("route-map").getAttribute("data-props")!);
    expect(props.legPaths).toEqual({ "s1>s2": "_p~iF~ps|U" });
  });
});

describe("SharePage — travel legs", () => {
  const BASE = { sortOrder: 0, depIsHome: false, arrIsHome: false, depAt: null, arrAt: null, serviceNumber: null };
  const withSeatAndGate = { seat: "SEAT-14C", gate: "GATE-B22", carrier: "CARRIER-X", ...PRIVATE.transport };
  const legs = (container: HTMLElement) => Array.from(container.querySelectorAll("[data-share-leg]"));

  it("selects serviceNumber and none of the other private Transport keys", async () => {
    await renderPage();
    const keys = Object.keys(transportFindManyMock.mock.calls[0][0].select);
    expect(keys).toContain("serviceNumber");
    for (const k of ["carrier", "seat", "terminal", "gate", "coach", "platform", "reference", "notes"]) {
      expect(keys).not.toContain(k);
    }
  });

  it("shows a train's number, duration and day marker, and none of its private details", async () => {
    transportFindManyMock.mockResolvedValue([
      { ...BASE, ...withSeatAndGate, id: "tr1", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: "Munich Hbf", arrPlace: "London St Pancras", depAt: new Date("2020-12-08T05:51:00Z"), arrAt: new Date("2020-12-08T12:40:00Z"), serviceNumber: "ICE 9572" },
    ]);
    const { container } = await renderPage();
    const text = container.textContent ?? "";
    expect(text).toContain("ICE 9572");
    expect(text).toContain("6h 49m");
    for (const secret of ["SEAT-14C", "GATE-B22", "CARRIER-X"]) expect(text).not.toContain(secret);
  });

  it("hands the client only mode, label, when, number, arrivesAt and arrivesLocal for a leg", async () => {
    transportFindManyMock.mockResolvedValue([
      { ...BASE, ...withSeatAndGate, id: "tr1", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depAt: new Date("2099-12-08T05:51:00Z"), arrAt: new Date("2099-12-08T12:40:00Z"), serviceNumber: "ICE 1" },
    ]);
    shareFindFirstMock.mockResolvedValue(share({ startDate: "2099-12-06", endDate: "2099-12-09" }));
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    await renderPage();
    const { stops } = dayByDaySpy.mock.calls[0][0];
    expect(Object.keys(stops[0].legAfter)).toEqual(["legs", "changeovers"]);
    expect(Object.keys(stops[0].legAfter.legs[0]).sort()).toEqual(["arrivesAt", "arrivesLocal", "label", "mode", "number", "when"]);
  });

  const BEFORE = { startDate: "2099-12-06", endDate: "2099-12-09" };
  const cardsIn = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>("[data-travel-row]"));
  const DPS_BKK_MUC = [
    { ...BASE, ...withSeatAndGate, id: "bkk", mode: "FLIGHT", fromStopId: "s1", toStopId: null, depPlace: "Denpasar (DPS)", arrPlace: "Bangkok (BKK)", arrPlaceId: "PLACE-BKK", arrTimezone: "Asia/Bangkok", depAt: new Date("2099-12-08T12:00:00Z"), arrAt: new Date("2099-12-08T15:40:00Z"), serviceNumber: "TG 440" },
    { ...BASE, ...withSeatAndGate, id: "muc", mode: "FLIGHT", fromStopId: null, toStopId: "s2", depPlace: "Bangkok Suvarnabhumi", depPlaceId: "PLACE-BKK", depTimezone: "Asia/Bangkok", arrPlace: "Munich (MUC)", depAt: new Date("2099-12-08T18:15:00Z"), arrAt: new Date("2099-12-09T05:30:00Z"), serviceNumber: "TG 924", sortOrder: 1 },
  ];
  const DENPASAR_MUNICH = [
    { ...STOPS[0], id: "s1", name: "Denpasar", country: "Indonesia", timezone: "Asia/Makassar", arriveDate: "2099-12-06", departDate: "2099-12-08" },
    { ...STOPS[0], id: "s2", sortOrder: 1, arriveDate: "2099-12-09", departDate: "2099-12-09" },
  ];

  it("two legs that meet at a place show the layover line between their cards", async () => {
    shareFindFirstMock.mockResolvedValue(share(BEFORE));
    stopFindManyMock.mockResolvedValue(DENPASAR_MUNICH);
    transportFindManyMock.mockResolvedValue(DPS_BKK_MUC);
    const { container } = await renderPage();
    const stack = container.querySelector("[data-share-stop='s1'] [data-share-leg]")!;
    const [first, second] = cardsIn(stack);
    expect(cardsIn(stack)).toHaveLength(2);
    expect(first).toHaveTextContent("Flight to Bangkok");
    expect(first).not.toHaveTextContent("(BKK)");
    expect(first).toHaveTextContent("Denpasar · 20:00 → Bangkok · 22:40");
    expect(second).toHaveTextContent("Flight to Munich");
    const line = stack.querySelector("[data-changeover]")!;
    expect(line).toHaveTextContent(/^Layover in Bangkok · 2h 35m$/);
    expect(first.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(second.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(container.querySelectorAll("[data-changeover]")).toHaveLength(1);
    expect(stack.querySelectorAll("[data-station-dot]")).toHaveLength(2);
    expect(stack.querySelectorAll("[data-layover-dot]")).toHaveLength(1);
  });

  it("lists no leg between two Stops when the legs leaving one do not reach the next", async () => {
    shareFindFirstMock.mockResolvedValue(share(BEFORE));
    stopFindManyMock.mockResolvedValue(DENPASAR_MUNICH);
    transportFindManyMock.mockResolvedValue([DPS_BKK_MUC[0], { ...DPS_BKK_MUC[1], toStopId: null, arrPlace: "Vienna (VIE)" }]);
    const { container } = await renderPage();
    expect(legs(container)).toHaveLength(0);
  });

  it("the journey home in two legs is listed together at the end of the route, in order", async () => {
    shareFindFirstMock.mockResolvedValue(share({ ...BEFORE, homeTimezone: "Australia/Sydney" } as never));
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    transportFindManyMock.mockResolvedValue([
      { ...BASE, id: "home", mode: "FLIGHT", fromStopId: null, toStopId: null, arrIsHome: true, depPlace: "Doha (DOH)", arrPlace: "12 Home Rd", arrPlaceId: "PLACE-HOME", depAt: new Date("2099-12-09T17:25:00Z"), arrAt: new Date("2099-12-10T07:30:00Z"), sortOrder: 0 },
      { ...BASE, id: "mid", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "London (LHR)", sortOrder: 1 },
      { ...BASE, id: "doh", mode: "FLIGHT", fromStopId: "s2", toStopId: null, depPlace: "London (LHR)", arrPlace: "Doha (DOH)", depAt: new Date("2099-12-09T07:55:00Z"), arrAt: new Date("2099-12-09T13:05:00Z"), sortOrder: 2 },
    ]);
    const { container } = await renderPage();
    const stacks = legs(container);
    expect(stacks).toHaveLength(2);
    expect(cardsIn(container)).toHaveLength(3);
    const back = stacks[1];
    const stopItems = container.querySelectorAll("[data-share-stop]");
    expect(back.compareDocumentPosition(stopItems[stopItems.length - 1]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    const [toDoha, home] = cardsIn(back);
    expect(toDoha).toHaveTextContent("Flight to Doha");
    expect(toDoha).not.toHaveTextContent("(DOH)");
    expect(home).toHaveTextContent("Flight home");
    expect(back.querySelector("[data-changeover]")).toHaveTextContent(/^Layover in Doha · 4h 20m$/);
    expect(container.innerHTML).not.toContain("Home Rd");
  });

  it("the journey out in two legs is listed together above the first Stop, naming no Home place", async () => {
    shareFindFirstMock.mockResolvedValue(share(BEFORE));
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    transportFindManyMock.mockResolvedValue([
      { ...BASE, id: "muc", mode: "TRAIN", fromStopId: null, toStopId: "s1", depPlace: "frankfurt (fra)", arrPlace: "München Hbf", depAt: new Date("2099-12-05T20:00:00Z"), arrAt: new Date("2099-12-06T01:00:00Z"), sortOrder: 0 },
      { ...BASE, id: "fra", mode: "FLIGHT", fromStopId: null, toStopId: null, depIsHome: true, depPlace: "5 Example St", arrPlace: "Frankfurt (FRA)", depAt: new Date("2099-12-05T06:00:00Z"), arrAt: new Date("2099-12-05T18:00:00Z"), sortOrder: 1 },
    ]);
    const { container } = await renderPage();
    const out = legs(container)[0];
    const first = container.querySelector("[data-share-stop]")!;
    expect(out.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const [toFrankfurt, toMunich] = cardsIn(out);
    expect(cardsIn(out)).toHaveLength(2);
    expect(toFrankfurt).toHaveTextContent("Flight to Frankfurt");
    expect(toFrankfurt).not.toHaveTextContent("(FRA)");
    expect(toMunich).toHaveTextContent("Train to Munich");
    expect(out.querySelector("[data-changeover]")).toHaveTextContent(/^Change at Frankfurt · 2h$/);
    expect(container.innerHTML).not.toContain("Example St");
  });

  it("no leg hands its booking reference, carrier or seat to a client component", async () => {
    shareFindFirstMock.mockResolvedValue(share({ ...BEFORE, homeTimezone: "Australia/Sydney" } as never));
    stopFindManyMock.mockResolvedValue(DENPASAR_MUNICH);
    transportFindManyMock.mockResolvedValue([
      { ...BASE, ...withSeatAndGate, id: "out", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depIsHome: true, depPlace: "12 Example St", depPlaceId: "PLACE-HOME", arrPlace: "Denpasar (DPS)", depAt: new Date("2099-12-05T08:00:00Z"), arrAt: new Date("2099-12-05T14:00:00Z") },
      ...DPS_BKK_MUC,
    ]);
    const { container } = await renderPage();
    expect(cardsIn(container)).toHaveLength(3);
    expect(clientProps.length).toBeGreaterThan(0);
    const flatten = (v: unknown, seen = new Set<unknown>()): string[] => {
      if (v == null || typeof v === "function") return [];
      if (typeof v !== "object") return [String(v)];
      if (v instanceof Date) return [v.toISOString()];
      if (seen.has(v)) return [];
      seen.add(v);
      if ("$$typeof" in v) return flatten((v as { props?: unknown }).props, seen);
      return Object.entries(v).flatMap(([k, x]) => [k, ...flatten(x, seen)]);
    };
    const sent = clientProps.flatMap((p) => flatten(p));
    for (const key of ["reference", "carrier", "seat", "gate", "notes", "depPlaceId", "arrPlaceId", "depTimezone", "arrTimezone"]) {
      expect(sent).not.toContain(key);
    }
    const text = sent.join("\n");
    for (const secret of ["PNR-ABC123", "CARRIER-X", "SEAT-14C", "GATE-B22", "PLACE-HOME", "PLACE-BKK", "Asia/Bangkok", "Australia/Sydney", "Example St"]) {
      expect(text).not.toContain(secret);
      expect(container.innerHTML).not.toContain(secret);
    }
  });

  it("lists no leg at all, Home legs included, when the link leaves transport out", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share(), includeTransport: false });
    const { container } = await renderPage();
    expect(legs(container)).toHaveLength(0);
  });

  it.each([
    ["a Home timezone", "Australia/Sydney", "19:00", "08:00 +2"],
    ["no Home timezone, reading each Home end in the Stop's zone", null, "09:00", "21:00 +1"],
  ])("lists the flights from and back Home, with %s", async (_n, homeTimezone, outDep, backArr) => {
    shareFindFirstMock.mockResolvedValue(share({ homeTimezone, startDate: "2099-12-06", endDate: "2099-12-09" } as never));
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    transportFindManyMock.mockResolvedValue([
      { ...BASE, id: "out", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depIsHome: true, depPlace: "12 Example St, Gold Coast", arrPlace: "Munich (MUC)", depAt: new Date("2099-12-05T08:00:00Z"), arrAt: new Date("2099-12-06T06:00:00Z"), serviceNumber: "QF 1" },
      { ...BASE, id: "mid", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "London (LHR)" },
      { ...BASE, id: "back", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "London (LHR)", arrPlace: "1 Home Rd, Gold Coast", depAt: new Date("2099-12-09T09:00:00Z"), arrAt: new Date("2099-12-10T21:00:00Z"), serviceNumber: "QF 2" },
    ]);
    const { container } = await renderPage();
    const rows = legs(container);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Flight to Munich");
    expect(rows[0]).toHaveTextContent(`${outDep} → Munich · 07:00 +1`);
    expect(rows[0]).toHaveTextContent("QF 1");
    expect(rows[2]).toHaveTextContent("Flight home");
    expect(rows[2]).toHaveTextContent(`London · 09:00 → ${backArr}`);
    expect(rows[2]).toHaveTextContent("QF 2");
    expect(container.textContent).not.toContain("Example St");
    expect(container.textContent).not.toContain("Home Rd");
    const stopItems = Array.from(container.querySelectorAll("[data-share-stop]"));
    expect(rows[0].compareDocumentPosition(stopItems[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rows[2].compareDocumentPosition(stopItems[stopItems.length - 1]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  const HOME_LEGS = [
    { ...BASE, id: "out", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depIsHome: true, depPlace: "5 Example St", arrPlace: "Munich (MUC)", depAt: new Date("2099-12-05T08:00:00Z"), arrAt: new Date("2099-12-06T06:00:00Z") },
    { ...BASE, id: "back", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "London (LHR)", arrPlace: "12 Home Rd", depAt: new Date("2099-12-09T09:00:00Z"), arrAt: new Date("2099-12-10T21:00:00Z") },
  ];

  it("sends no zone name and no Home place to the browser or the page", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2099-12-06", endDate: "2099-12-09", homeTimezone: "Australia/Sydney" } as never) });
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    transportFindManyMock.mockResolvedValue(HOME_LEGS);
    const { container } = await renderPage();
    const sent = JSON.stringify(dayByDaySpy.mock.calls[0][0]);
    for (const text of [sent, container.innerHTML]) {
      expect(text).not.toContain("Australia/Sydney");
      expect(text).not.toContain("Home Rd");
      expect(text).not.toContain("Example St");
    }
  });

  it("before the trip, First up prints a flight from Home at Home's clock time, never the zone or the Home place (R1)", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2099-12-06", endDate: "2099-12-09", homeTimezone: "Australia/Sydney" } as never) });
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    transportFindManyMock.mockResolvedValue(HOME_LEGS);
    const { container } = await renderPage();
    const block = container.querySelector<HTMLElement>("[data-slot='share-first-up']")!;
    expect(within(block).getByText("Flight to Munich")).toBeInTheDocument();
    expect(within(block).getByText(/^\w{3} 5 Dec · 19:00$/)).toBeInTheDocument();
    for (const text of [JSON.stringify(dayByDaySpy.mock.calls[0][0]), container.innerHTML]) {
      expect(text).not.toContain("Australia/Sydney");
      expect(text).not.toContain("Example St");
    }
  });

  it("titles a day row for a flight into Home without naming Home", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2099-12-06", endDate: "2099-12-09" }) });
    stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
    transportFindManyMock.mockResolvedValue(HOME_LEGS);
    await renderPage();
    const titles = dayByDaySpy.mock.calls[0][0].stops.flatMap((s: { days: { rows: { title: string }[] }[] }) => s.days.flatMap((d) => d.rows.map((r) => r.title)));
    expect(titles).toContain("Flight home");
    expect(titles.join("|")).not.toContain("Home Rd");
  });

  it("says Travelling home, never the Home place, while a Home leg is under way", async () => {
    const t = STAGE_TRIPS.during;
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: t.startDate, endDate: t.endDate }), includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(t.stops);
    transportFindManyMock.mockResolvedValue([
      { ...BASE, id: "back", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "London (LHR)", arrPlace: "12 Home Rd", depAt: new Date(Date.now() - 3_600_000), arrAt: new Date(Date.now() + 3_600_000) },
    ]);
    const { container } = await renderPage();
    expect(container.textContent).toContain("Travelling home");
    expect(container.textContent).not.toContain("Home Rd");
    expect(container.innerHTML).not.toContain("Home Rd");
  });

  const summariesOf = () =>
    (dayByDaySpy.mock.calls.at(-1)![0].stops as { summary: string | null }[]).map((s) => s.summary ?? "").join("|");

  it("a closed Stop card's summary names the stay and counts the plans when the link includes them", async () => {
    await renderStage("before");
    expect(summariesOf()).toContain("Platzl Hotel");
    expect(summariesOf()).toMatch(/1\u00a0plan\b/);
  });

  it("leaves the stay's name out of every closed-card summary when accommodation is off", async () => {
    const { container } = await renderStage("before", { includeAccommodation: false });
    expect(summariesOf()).not.toContain("Platzl Hotel");
    expect(container.innerHTML).not.toContain("Platzl Hotel");
    expect(summariesOf()).toMatch(/1\u00a0plan\b/);
  });

  it("leaves out the plans count when daily plans are off", async () => {
    await renderStage("before", { includeDailyPlans: false });
    expect(summariesOf()).not.toMatch(/plans?\b/);
    expect(summariesOf()).toContain("Platzl Hotel");
  });

  describe("the Right now clock on the travel days", () => {
    const sydney = { homeTimezone: "Australia/Sydney" };
    const duringAt = (stops: typeof STOPS, startDate: string, endDate: string) => {
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate, endDate, ...sydney } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue(stops);
      transportFindManyMock.mockResolvedValue([]);
    };
    const expectNoHomeZone = (container: HTMLElement) => {
      const props = JSON.stringify(rightNowSpy.mock.calls.at(-1)![0]);
      expect(props).not.toContain("Australia/Sydney");
      expect(container.innerHTML).not.toContain("Australia/Sydney");
      expect(container.textContent).not.toMatch(/AEDT|AEST|GMT\+11/);
    };

    it("after the last Stop's departure, with no Transports, reads On the way with no clock", async () => {
      duringAt(
        [
          { ...STOPS[0], arriveDate: addDays(T, -8), departDate: addDays(T, -5) },
          { ...STOPS[1], arriveDate: addDays(T, -5), departDate: addDays(T, -3) },
        ],
        addDays(T, -8),
        addDays(T, 4),
      );
      const { container } = await renderPage();
      expect(rightNowSpy).toHaveBeenCalled();
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toBeNull();
      expect(rightNowCard().getByRole("heading", { name: "On the way" })).toBeInTheDocument();
      expect(container.querySelector("[data-slot='right-now-sub']")).toBeNull();
      expectNoHomeZone(container);
    });

    it("before the first Stop's arrival, after the first day, is on the way to it by its clock", async () => {
      duringAt(
        [
          { ...STOPS[0], arriveDate: addDays(T, 2), departDate: addDays(T, 5) },
          { ...STOPS[1], arriveDate: addDays(T, 5), departDate: addDays(T, 8) },
        ],
        addDays(T, -1),
        addDays(T, 8),
      );
      const { container } = await renderPage();
      expect(rightNowSpy).toHaveBeenCalled();
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toMatchObject({ timeZone: "Europe/Berlin", placeName: "Munich", lead: "its" });
      expectNoHomeZone(container);
    });
  });

  describe("Right now at the edges of the Trip (D3, D4)", () => {
    const EDGE_STOPS = [
      { ...STOPS[0], arriveDate: "2026-12-05", departDate: "2026-12-08" },
      { ...STOPS[1], arriveDate: "2026-12-08", departDate: "2026-12-10" },
    ];
    const edgeAt = (nowISO: string, legs: Record<string, unknown>[]) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(nowISO));
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-04", endDate: "2026-12-10", homeTimezone: "Australia/Sydney" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue(EDGE_STOPS);
      transportFindManyMock.mockResolvedValue(legs);
    };
    const card = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='right-now']")!;
    const leavingLine = (c: HTMLElement) => card(c).querySelector<HTMLElement>("h2 + p")!;
    const expectNoZoneOrHome = (container: HTMLElement) => {
      const props = JSON.stringify(rightNowSpy.mock.calls.at(-1)![0]);
      for (const secret of ["Australia/Sydney", "Asia/Singapore", "Example St", "Home Rd"]) {
        expect(props).not.toContain(secret);
        expect(container.innerHTML).not.toContain(secret);
      }
      expect(container.innerHTML).not.toContain("Europe/");
    };
    afterEach(() => vi.useRealTimers());

    const OUT_TO_SINGAPORE = { ...BASE, id: "sin", mode: "FLIGHT", fromStopId: null, toStopId: null, depIsHome: true, depPlace: "5 Example St", arrPlace: "Singapore (SIN)", arrTimezone: "Asia/Singapore", depAt: new Date("2026-12-04T08:00:00Z"), arrAt: new Date("2026-12-04T16:00:00Z") };
    const ON_TO_MUNICH = { ...BASE, id: "muc", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depPlace: "Singapore (SIN)", depTimezone: "Asia/Singapore", arrPlace: "Munich (MUC)", depAt: new Date("2026-12-04T18:30:00Z"), arrAt: new Date("2026-12-05T05:00:00Z"), sortOrder: 1 };

    it("on the first morning, before the first leg leaves: Leaving today, its departure in Home's time, no clock", async () => {
      edgeAt("2026-12-04T01:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Leaving today" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("Flight to Singapore · departs 19:00");
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toBeNull();
      expect(card(container).querySelector("time")).toBeNull();
      expectNoZoneOrHome(container);
    });

    it("between the legs of the journey out: On the way to the Stop, the next departure, and the time where they are (S6)", async () => {
      edgeAt("2026-12-04T17:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "On the way to Munich" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("Next flight departs 02:30");
      expect(card(container)).toHaveTextContent("01:00 where they are");
      expect(card(container).querySelector("time")).not.toHaveTextContent("Singapore");
      expect(card(container)).not.toHaveTextContent("probably asleep");
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toMatchObject({ timeZone: "Asia/Singapore", placeName: "Singapore", lead: "here", sleepCue: false });
      // The landed place's zone may reach the clock (S6); Home's zone and places never do.
      const props = JSON.stringify(rightNowSpy.mock.calls.at(-1)![0]);
      for (const secret of ["Australia/Sydney", "Example St", "Home Rd"]) {
        expect(props).not.toContain(secret);
        expect(container.innerHTML).not.toContain(secret);
      }
      expect(container.innerHTML).not.toMatch(/Asia\/|Europe\//);
    });

    const HOME_LEG = { ...BASE, id: "home", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "London (LHR)", arrPlace: "12 Home Rd", depAt: new Date("2026-12-09T09:00:00Z"), arrAt: new Date("2026-12-10T08:00:00Z") };
    const statuses = () => (dayByDaySpy.mock.calls.at(-1)![0].stops as { id: string; status: string }[]).map((s) => [s.id, s.status]);
    const picture = () => decodeURIComponent(screen.getByRole("img", { name: /^Route map of / }).getAttribute("src")!);
    const stubMaps = () => {
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    };

    it("once the last leg home has landed, the route reads as the After stage: all done, none current, none open (A1)", async () => {
      stubMaps();
      edgeAt("2026-12-10T12:00:00Z", [HOME_LEG]);
      const { container } = await renderPage();
      const expected = staticMapUrl({
        key: "browser-key",
        mapId: "map-id",
        width: 640,
        height: 320,
        stops: EDGE_STOPS.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
        home: null,
        showReturn: false,
        legPaths: {},
        progress: { travelled: 1, hereId: null, moving: null },
      });
      expect(picture()).toBe(decodeURIComponent(expected!));
      expect(container.querySelector("[data-stop-open]")).toBeNull();
      expect(statuses()).toEqual([["s1", "past"], ["s2", "past"]]);
      expect(container.textContent).not.toContain("1 of 2 done");
    });

    it("on Day 1, before an outbound flight not marked as from Home departs: Leaving today, and the first Stop is not current (A5)", async () => {
      edgeAt("2026-12-04T01:00:00Z", [{ ...ON_TO_MUNICH, depAt: new Date("2026-12-04T08:00:00Z"), arrAt: new Date("2026-12-04T20:00:00Z") }]);
      stopFindManyMock.mockResolvedValue([{ ...EDGE_STOPS[0], arriveDate: "2026-12-04" }, EDGE_STOPS[1]]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Leaving today" })).toBeInTheDocument();
      expect(leavingLine(container)).toHaveTextContent("Flight to Munich · departs 16:00");
      expect(leavingLine(container)).not.toHaveTextContent("(MUC)");
      expect(card(container)).not.toHaveTextContent("Singapore");
      expect(statuses()).toEqual([["s1", "future"], ["s2", "future"]]);
      expect(container.querySelector("[data-stop-open]")!.getAttribute("data-stop-open")).toBe("s1");
      expect(container.querySelector("[data-slot='share-next']")).toBeNull();
    });

    it("on Day 1, an outbound flight that lands somewhere that is not a Stop keeps its arrival place, tidied (P20)", async () => {
      edgeAt("2026-12-04T01:00:00Z", [{ ...ON_TO_MUNICH, toStopId: null, arrPlace: "Frankfurt (FRA)", depAt: new Date("2026-12-04T08:00:00Z"), arrAt: new Date("2026-12-04T20:00:00Z") }]);
      const { container } = await renderPage();
      expect(leavingLine(container)).toHaveTextContent("Flight to Frankfurt · departs 16:00");
    });

    const MUNICH_LONDON = { ...BASE, id: "lhr", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "LONDON HEATHROW (LHR)", depAt: new Date("2026-12-08T15:00:00Z"), arrAt: new Date("2026-12-08T16:45:00Z") };

    it("leaving a Stop by air names the flight for where it lands, tidied, then the next Stop today (P19b, P19c)", async () => {
      edgeAt("2026-12-08T08:00:00Z", [MUNICH_LONDON]);
      const { container } = await renderPage();
      expect(card(container)).toHaveTextContent("Leaving today · Flight to London Heathrow · departs 16:00");
      expect(rightNowSpy.mock.calls.at(-1)![0].place.next).toEqual({ name: "London", when: "today" });
      expect(card(container)).toHaveTextContent("then London today");
    });

    it("leaving a Stop by train names the next Stop, not the station (P19b)", async () => {
      edgeAt("2026-12-08T08:00:00Z", [{ ...MUNICH_LONDON, mode: "TRAIN", arrPlace: "St Pancras International" }]);
      const { container } = await renderPage();
      expect(card(container)).toHaveTextContent("Leaving today · Train to London · departs 16:00");
    });

    it.each([
      ["2026-12-07T10:00:00Z", "tomorrow", "then London tomorrow"],
      ["2026-12-06T10:00:00Z", "on Tue", "then London on Tue"],
    ])("at %s the next Stop reads %s (P19c)", async (nowISO, when, line) => {
      edgeAt(nowISO, []);
      const { container } = await renderPage();
      expect(rightNowSpy.mock.calls.at(-1)![0].place.next).toEqual({ name: "London", when });
      expect(card(container)).toHaveTextContent(line);
    });

    it("on Day 1, with the first Stop's day not begun in its own zone and no Transports, no Stop is current (Review Focus 1)", async () => {
      edgeAt("2026-12-04T02:00:00Z", []);
      stopFindManyMock.mockResolvedValue([
        { ...EDGE_STOPS[0], name: "Los Angeles", timezone: "America/Los_Angeles", arriveDate: "2026-12-04", departDate: "2026-12-07" },
        { ...EDGE_STOPS[1], arriveDate: "2026-12-07" },
      ]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: /^(Leaving today|On the move)$/ })).toBeInTheDocument();
      expect(statuses()).toEqual([["s1", "future"], ["s2", "future"]]);
      expect(container.querySelector("[data-stop-open]")!.getAttribute("data-stop-open")).toBe("s1");
      expect(container.querySelector("[data-slot='share-next']")).toBeNull();
    });

    it("mid-stay, the journey line's next slot is the next Stop, not a day trip out of this one, and there is no NEXT strip (R1)", async () => {
      edgeAt("2026-12-06T12:00:00Z", [
        { ...BASE, id: "day", mode: "TRAIN", fromStopId: "s1", toStopId: null, depPlace: "Munich", arrPlace: "Salzburg", depAt: new Date("2026-12-04T08:10:00Z"), arrAt: new Date("2026-12-04T10:00:00Z"), sortOrder: 0 },
        { ...BASE, id: "onward", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: "Munich", arrPlace: "London", depAt: new Date("2026-12-08T13:30:00Z"), arrAt: new Date("2026-12-08T18:00:00Z"), sortOrder: 1 },
      ]);
      const { container } = await renderPage();
      expect(container.querySelector("[data-slot='share-next']")).toBeNull();
      const hero = container.querySelector<HTMLElement>("[data-slot='share-hero']")!;
      expect(within(within(hero).getByRole("group", { name: "Where we are on the trip" })).getByText("London")).toBeInTheDocument();
      expect(hero).not.toHaveTextContent("Salzburg");
    });

    const SALZBURG_OUT = { ...BASE, id: "day", mode: "TRAIN", fromStopId: "s1", toStopId: null, depPlace: "Munich", arrPlace: "Salzburg", depAt: new Date("2026-12-06T08:10:00Z"), arrAt: new Date("2026-12-06T10:00:00Z"), sortOrder: 0 };
    const MUNICH_ONWARD = { ...BASE, id: "onward", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: "Munich", arrPlace: "London", depAt: new Date("2026-12-08T13:30:00Z"), arrAt: new Date("2026-12-08T18:00:00Z"), sortOrder: 2 };

    it("on a day trip out of Munich, while the train runs, Munich stays current and its card open (F1)", async () => {
      edgeAt("2026-12-06T09:00:00Z", [SALZBURG_OUT, MUNICH_ONWARD]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Travelling to Salzburg" })).toBeInTheDocument();
      expect(statuses()).toEqual([["s1", "current"], ["s2", "future"]]);
      expect(container.querySelector("[data-stop-open]")!.getAttribute("data-stop-open")).toBe("s1");
    });

    it("on the way back into Munich two days after arriving there, Munich is current (F1)", async () => {
      edgeAt("2026-12-07T16:00:00Z", [
        { ...BASE, id: "back", mode: "TRAIN", fromStopId: null, toStopId: "s1", depPlace: "Salzburg", arrPlace: "Munich", depAt: new Date("2026-12-07T15:00:00Z"), arrAt: new Date("2026-12-07T17:00:00Z"), sortOrder: 1 },
        MUNICH_ONWARD,
      ]);
      await renderPage();
      expect(statuses()).toEqual([["s1", "current"], ["s2", "future"]]);
    });

    it("on the way back into Munich on its depart date, before the onward leg, Munich is current and its card open", async () => {
      edgeAt("2026-12-08T08:00:00Z", [
        { ...BASE, id: "back", mode: "TRAIN", fromStopId: null, toStopId: "s1", depPlace: "Salzburg", arrPlace: "Munich", depAt: new Date("2026-12-08T07:00:00Z"), arrAt: new Date("2026-12-08T09:00:00Z"), sortOrder: 1 },
        MUNICH_ONWARD,
      ]);
      const { container } = await renderPage();
      expect(statuses()).toEqual([["s1", "current"], ["s2", "future"]]);
      expect(container.querySelector("[data-stop-open]")!.getAttribute("data-stop-open")).toBe("s1");
    });

    it("on a one-way Trip's last day, once the last leg out of the last Stop has landed somewhere not Home, every Stop is done and every leg travelled (F1)", async () => {
      stubMaps();
      edgeAt("2026-12-10T12:00:00Z", [
        { ...BASE, id: "paris", mode: "TRAIN", fromStopId: "s2", toStopId: null, depPlace: "London", arrPlace: "Paris", depAt: new Date("2026-12-10T09:00:00Z"), arrAt: new Date("2026-12-10T10:30:00Z") },
      ]);
      await renderPage();
      expect(statuses()).toEqual([["s1", "past"], ["s2", "past"]]);
      const expected = staticMapUrl({
        key: "browser-key",
        mapId: "map-id",
        width: 640,
        height: 320,
        stops: EDGE_STOPS.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
        home: null,
        showReturn: false,
        legPaths: {},
        progress: { travelled: 1, hereId: null, moving: null },
      });
      expect(picture()).toBe(decodeURIComponent(expected!));
    });

    const hero = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='share-hero']")!;
    const heroLine = (c: HTMLElement) => within(hero(c)).getByRole("group", { name: "Where we are on the trip" });

    it("on a day trip out of Munich, the trip card stays on Munich's night, not On the way to London", async () => {
      edgeAt("2026-12-06T09:00:00Z", [SALZBURG_OUT, MUNICH_ONWARD]);
      const { container } = await renderPage();
      expect(hero(container).getAttribute("data-state")).toBe("stop");
      expect(within(heroLine(container)).getByText(/^Night 2 of 3$/)).toBeInTheDocument();
      expect(hero(container)).not.toHaveTextContent("On the way to");
    });

    it("on a one-way Trip's last day, while the last leg out of the last Stop is under way to somewhere not Home, no Stop is current and the route is travelled (S1)", async () => {
      stubMaps();
      edgeAt("2026-12-10T12:00:00Z", [
        { ...BASE, id: "paris", mode: "TRAIN", fromStopId: "s2", toStopId: null, depPlace: "London", arrPlace: "Paris", depAt: new Date("2026-12-10T09:00:00Z"), arrAt: new Date("2026-12-10T18:00:00Z") },
      ]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Travelling to Paris" })).toBeInTheDocument();
      expect(statuses()).toEqual([["s1", "past"], ["s2", "past"]]);
      // The route starts at today (R3): the last Stop's day list holds it, the Stop before it is Earlier.
      expect(Array.from(container.querySelectorAll("[data-stop-open]")).map((el) => el.getAttribute("data-stop-open"))).toEqual(["s2"]);
      expect(container.querySelector("#share-day-2026-12-10")).toHaveAttribute("aria-current", "date");
      expect(container.querySelector("[data-route-earlier]")).toHaveTextContent("Earlier: Munich");
      const expected = staticMapUrl({
        key: "browser-key",
        mapId: "map-id",
        width: 640,
        height: 320,
        stops: EDGE_STOPS.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
        home: null,
        showReturn: false,
        legPaths: {},
        progress: { travelled: 1, hereId: null, moving: null },
      });
      expect(picture()).toBe(decodeURIComponent(expected!));
    });

    it("a leg out of a mid-trip Stop to a place that is not a Stop, leaving on that Stop's depart date: Travelling to it, and no Stop is current (S1)", async () => {
      edgeAt("2026-12-08T10:00:00Z", [
        { ...BASE, id: "vienna", mode: "TRAIN", fromStopId: "s1", toStopId: null, depPlace: "Munich", arrPlace: "Vienna", depAt: new Date("2026-12-08T09:00:00Z"), arrAt: new Date("2026-12-08T14:00:00Z") },
      ]);
      await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Travelling to Vienna" })).toBeInTheDocument();
      expect(statuses().map(([, status]) => status)).not.toContain("current");
    });

    it("a day trip out of a round trip's last Stop, two days before it leaves: the trip card is on the Stop and its next slot is Home (S2)", async () => {
      edgeAt("2026-12-08T10:00:00Z", [
        { ...BASE, id: "day", mode: "TRAIN", fromStopId: "s2", toStopId: null, depPlace: "London", arrPlace: "Oxford", depAt: new Date("2026-12-08T09:00:00Z"), arrAt: new Date("2026-12-08T11:00:00Z") },
      ]);
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-04", endDate: "2026-12-10", homeTimezone: "Australia/Sydney", roundTrip: true, homeName: "Sydney", homeLat: -33.9, homeLng: 151.2 } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue([EDGE_STOPS[0], { ...EDGE_STOPS[1], arriveDate: "2026-12-07" }]);
      const { container } = await renderPage();
      expect(hero(container).getAttribute("data-state")).toBe("stop");
      expect(within(heroLine(container)).getByText("Sydney")).toBeInTheDocument();
      expect(hero(container)).not.toHaveTextContent("On the way to");
    });

    it("once the last leg home has landed: Home again, with no clock, no Tonight and no Next", async () => {
      edgeAt("2026-12-10T12:00:00Z", [HOME_LEG]);
      accommodationFindManyMock.mockResolvedValue([
        { id: "a2", stopId: "s2", name: "Hotel Strand", address: null, checkIn: "2026-12-08", checkOut: "2026-12-11", checkInTime: null, checkOutTime: null },
      ]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Home again" })).toBeInTheDocument();
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toBeNull();
      expect(card(container).querySelector("time")).toBeNull();
      expect(card(container)).not.toHaveTextContent("Tonight");
      expect(container.querySelector("[data-slot='share-next']")).toBeNull();
      expectNoZoneOrHome(container);
    });

    it("on the Home again day, Right now and the route list the rows plainly, without naming Home's zone", async () => {
      edgeAt("2026-12-10T20:00:00Z", [
        { ...BASE, id: "home", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "London (LHR)", arrPlace: "12 Home Rd", depAt: new Date("2026-12-09T09:00:00Z"), arrAt: new Date("2026-12-10T06:00:00Z") },
      ]);
      itemFindManyMock.mockResolvedValue([
        { id: "car", title: "Car home", category: "OTHER", date: "2026-12-10", startTime: "18:30", endTime: null, stopId: "s2", address: null, ...PRIVATE.item },
        { id: "tea", title: "Late tea", category: "FOOD", date: "2026-12-10", startTime: "21:30", endTime: null, stopId: "s2", address: null, ...PRIVATE.item },
      ]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Home again" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("Car home");
      expect(card(container)).toHaveTextContent("Late tea");
      expect(container.querySelector("[data-done]")).toBeNull();
      expect(container.innerHTML).not.toMatch(/tp-strike|line-through/);
      expectNoZoneOrHome(container);
    });

    it("with the Transport dial off, a day between Stops reads On the way to the next Stop, with no line", async () => {
      edgeAt("2026-12-07T12:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-04", endDate: "2026-12-10", homeTimezone: "Australia/Sydney" } as never), id: "link-1", includeTransport: false, includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue([{ ...EDGE_STOPS[0], departDate: "2026-12-06" }, EDGE_STOPS[1]]);
      const { container } = await renderPage();
      expect(transportFindManyMock).not.toHaveBeenCalled();
      expect(rightNowCard().getByRole("heading", { name: "On the way to London" })).toBeInTheDocument();
      expect(card(container).querySelector("[data-slot='right-now-sub']")).toBeNull();
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toMatchObject({ timeZone: "Europe/London", placeName: "London", lead: "its" });
      expectNoZoneOrHome(container);
    });

    it("in a Stop with coordinates: the Right now card carries that Stop's weather, and only its own", async () => {
      edgeAt("2026-12-06T12:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowSpy.mock.calls.at(-1)![0].weather).toBeTruthy();
      expect(weatherSpy.mock.calls.at(-1)![0]).toEqual({ lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", dateISO: "2026-12-06", today: "2026-12-06" });
      expect(card(container).querySelectorAll("[data-testid='share-weather']")).toHaveLength(1);
      expect(container.querySelector("[data-slot='right-now-panel'] [data-testid='share-weather']")).not.toBeNull();
      expect(weatherSpy.mock.calls.every(([input]) => input === weatherSpy.mock.calls[0][0])).toBe(true);
    });

    it("in a Stop with no coordinates: no weather slot", async () => {
      edgeAt("2026-12-06T12:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      stopFindManyMock.mockResolvedValue(STOPS.map((s) => ({ ...s, lat: null, lng: null })));
      await renderPage();
      expect(rightNowSpy.mock.calls.at(-1)![0].weather).toBeFalsy();
      expect(screen.queryByTestId("share-weather")).toBeNull();
    });

    it("in the air: no weather slot", async () => {
      edgeAt("2026-12-04T10:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      await renderPage();
      expect(rightNowSpy.mock.calls.at(-1)![0].weather).toBeFalsy();
    });

    it("in a Stop: the place's weekday and time lead, with the overnight cue allowed", async () => {
      edgeAt("2026-12-06T12:00:00Z", [OUT_TO_SINGAPORE, ON_TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("Sun 13:00 in Munich");
      expect(rightNowSpy.mock.calls.at(-1)![0].clock).toMatchObject({ lead: "plain", sleepCue: true, placeName: "Munich" });
      expectNoZoneOrHome(container);
    });
  });

  describe("Right now in transit (S5, S6)", () => {
    const BALI_MUNICH = [
      { ...STOPS[0], id: "s1", name: "Bali", country: "Indonesia", timezone: "Asia/Makassar", arriveDate: "2026-11-28", departDate: "2026-12-02" },
      { ...STOPS[0], id: "s2", sortOrder: 1, arriveDate: "2026-12-03", departDate: "2026-12-08" },
    ];
    const TO_BANGKOK = { ...BASE, id: "bkk", mode: "FLIGHT", fromStopId: "s1", toStopId: null, depPlace: "Denpasar (DPS)", arrPlace: "Bangkok (BKK)", arrPlaceId: "PLACE-BKK", arrTimezone: "Asia/Bangkok", depAt: new Date("2026-12-02T11:00:00Z"), arrAt: new Date("2026-12-02T14:30:00Z") };
    const TO_MUNICH = { ...BASE, id: "muc", mode: "FLIGHT", fromStopId: null, toStopId: "s2", depPlace: "Bangkok (BKK)", depPlaceId: "PLACE-BKK", depTimezone: "Asia/Bangkok", arrPlace: "Munich (MUC)", depAt: new Date("2026-12-02T17:50:00Z"), arrAt: new Date("2026-12-03T04:10:00Z"), sortOrder: 1 };
    const SECRET = { id: "i-secret", title: "Champagne tasting", category: "FOOD", stopId: "s2", startTime: "20:00", endTime: null, address: "Weinstube 1" };
    const at = (nowISO: string, legs: Record<string, unknown>[], over: Record<string, unknown> = {}) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(nowISO));
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-11-28", endDate: "2026-12-08", homeTimezone: "Australia/Sydney" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, ...over });
      stopFindManyMock.mockResolvedValue(BALI_MUNICH);
      transportFindManyMock.mockResolvedValue(legs);
      accommodationFindManyMock.mockResolvedValue([]);
      dayTitleFindManyMock.mockResolvedValue([{ stopId: "s1", dayIndex: 4, title: "Reset Day" }]);
      itemFindManyMock.mockImplementation(async (a: { where: { AND?: unknown } }) => [
        { id: "beach", title: "Last swim", category: "ACTIVITY", date: "2026-12-02", startTime: "08:00", endTime: null, stopId: "s1", address: null },
        { id: "market", title: "Christmas market", category: "FOOD", date: "2026-12-03", startTime: "18:00", endTime: null, stopId: "s2", address: null },
        ...(a.where.AND === MARKER_WHERE.item.AND ? [] : [{ ...SECRET, date: "2026-12-02" }]),
      ]);
    };
    const card = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='right-now']")!;
    const props = () => rightNowSpy.mock.calls.at(-1)![0];
    const rowKeys = () => (props().rows ?? []).map((r: { key: string }) => r.key);
    afterEach(() => vi.useRealTimers());

    it("on the Bangkok layover: the time in Bangkok and the journey's rows, not the Bali day they left", async () => {
      at("2026-12-02T16:00:00Z", [TO_BANGKOK, TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "On the way to Munich" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("23:00 where they are");
      expect(card(container).querySelector("time")).not.toHaveTextContent("Bangkok");
      expect(props().clock).toMatchObject({ timeZone: "Asia/Bangkok", placeName: "Bangkok", lead: "here", sleepCue: false });
      expect(card(container)).not.toHaveTextContent("probably asleep");
      expect(rowKeys()).toEqual(["transit-bkk", "transit-muc", "transit-lands"]);
      expect(props().rows.map((r: { time: string; title: string; sub: string | null }) => [r.time, r.title, r.sub])).toEqual([
        ["19:00", "Flight to Bangkok", "landed 21:30"],
        ["00:50", "Flight to Munich", "departs in 1h 50m"],
        ["05:10", "Lands Munich", null],
      ]);
      expect(props().dayTitle).toBeNull();
      expect(card(container)).not.toHaveTextContent("Reset Day");
      expect(card(container)).not.toHaveTextContent("Last swim");
      const sent = JSON.stringify(props());
      expect(sent).not.toContain("Australia/Sydney");
      expect(container.innerHTML).not.toContain("Australia/Sydney");
    });

    it("on a layover whose landed leg has no zone, the clock is Munich's", async () => {
      at("2026-12-02T16:00:00Z", [{ ...TO_BANGKOK, arrTimezone: null }, TO_MUNICH]);
      const { container } = await renderPage();
      expect(card(container)).toHaveTextContent("It’s 17:00 in Munich");
      expect(props().clock).toMatchObject({ timeZone: "Europe/Berlin", placeName: "Munich", lead: "its", sleepCue: false });
    });

    it.each([
      [
        "home, landed in Brisbane before the drive home",
        "2026-12-09T08:30:00Z",
        [
          { ...BASE, id: "doh", mode: "FLIGHT", fromStopId: "s2", toStopId: null, depPlace: "Munich (MUC)", arrPlace: "Doha (DOH)", arrTimezone: "Asia/Qatar", depAt: new Date("2026-12-08T10:00:00Z"), arrAt: new Date("2026-12-08T16:00:00Z") },
          { ...BASE, id: "bne", mode: "FLIGHT", fromStopId: null, toStopId: null, depPlace: "Doha (DOH)", depTimezone: "Asia/Qatar", arrPlace: "Brisbane (BNE)", arrTimezone: "Australia/Brisbane", depAt: new Date("2026-12-08T18:00:00Z"), arrAt: new Date("2026-12-09T08:00:00Z"), sortOrder: 1 },
          { ...BASE, id: "drive", mode: "CAR", fromStopId: null, toStopId: null, arrIsHome: true, depPlace: "Brisbane (BNE)", depTimezone: "Australia/Brisbane", arrPlace: "12 Home Rd", depAt: new Date("2026-12-09T09:00:00Z"), arrAt: new Date("2026-12-09T10:30:00Z"), sortOrder: 2 },
        ],
        null,
      ],
      [
        "out, at the airport after the drive from Home",
        "2026-11-28T00:30:00Z",
        [
          { ...BASE, id: "drive", mode: "CAR", fromStopId: null, toStopId: null, depIsHome: true, depPlace: "5 Example St", arrPlace: "Gold Coast (OOL)", arrTimezone: "Australia/Brisbane", depAt: new Date("2026-11-27T23:00:00Z"), arrAt: new Date("2026-11-28T00:00:00Z") },
          { ...BASE, id: "dps", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depPlace: "Gold Coast (OOL)", depTimezone: "Australia/Brisbane", arrPlace: "Denpasar (DPS)", depAt: new Date("2026-11-28T02:00:00Z"), arrAt: new Date("2026-11-28T08:00:00Z"), sortOrder: 1 },
        ],
        "Asia/Makassar",
      ],
    ])("on a layover %s, the Home zone never reaches the clock (S6)", async (_n, nowISO, legs, clockZone) => {
      at(nowISO, legs);
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-11-28", endDate: "2026-12-09", homeTimezone: "Australia/Brisbane" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      const { container } = await renderPage();
      expect(props().clock?.timeZone ?? null).toBe(clockZone);
      for (const text of [JSON.stringify(props()), container.innerHTML]) {
        expect(text).not.toContain("Australia/Brisbane");
        expect(text).not.toContain("Home Rd");
        expect(text).not.toContain("Example St");
      }
    });

    const stubMaps = () => {
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    };
    const picture = () => decodeURIComponent(screen.getByRole("img", { name: /^Route map of / }).getAttribute("src")!);

    it("on the Bangkok layover, no Stop is here: both ends of the journey stand out and none is current (A2)", async () => {
      stubMaps();
      at("2026-12-02T16:00:00Z", [TO_BANGKOK, TO_MUNICH]);
      await renderPage();
      expect(picture()).not.toContain("size:mid");
      const statuses = (dayByDaySpy.mock.calls.at(-1)![0].stops as { status: string }[]).map((s) => s.status);
      expect(statuses.every((s) => s === "past" || s === "future")).toBe(true);
      const expected = staticMapUrl({
        key: "browser-key",
        mapId: "map-id",
        width: 640,
        height: 320,
        stops: BALI_MUNICH.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
        home: null,
        showReturn: false,
        legPaths: {},
        progress: { travelled: 0, hereId: null, moving: { fromId: "s1", toId: "s2" } },
      });
      expect(picture()).toBe(decodeURIComponent(expected!));
    });

    it("on the second leg of a connection, the journey under way runs from the Stop left, with every leg before it travelled (A2)", async () => {
      stubMaps();
      at("2026-12-02T20:00:00Z", [TO_BANGKOK, TO_MUNICH]);
      const UBUD = { ...BALI_MUNICH[0], id: "s0", name: "Ubud", lat: 48.2, lng: 11.5, arriveDate: "2026-11-28", departDate: "2026-11-30", sortOrder: 0 };
      const stops = [UBUD, { ...BALI_MUNICH[0], arriveDate: "2026-11-30", sortOrder: 1 }, { ...BALI_MUNICH[1], sortOrder: 2 }];
      stopFindManyMock.mockResolvedValue(stops);
      await renderPage();
      const expected = staticMapUrl({
        key: "browser-key",
        mapId: "map-id",
        width: 640,
        height: 320,
        stops: stops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
        home: null,
        showReturn: false,
        legPaths: {},
        smallPins: true,
        progress: { travelled: 1, hereId: null, moving: { fromId: "s1", toId: "s2" } },
      });
      expect(picture()).toBe(decodeURIComponent(expected!));
    });

    it("in the air, the rows follow the journey and the clock is the destination's", async () => {
      at("2026-12-02T20:00:00Z", [TO_BANGKOK, TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "Travelling to Munich" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("Munich time 21:00");
      expect(props().clock).toMatchObject({ timeZone: "Europe/Berlin", placeName: "Munich", lead: "time" });
      expect(props().rows.map((r: { sub: string | null }) => r.sub)).toEqual(["landed 21:30", "in the air", null]);
      expect(props().rows.map((r: { day?: string }) => r.day)).toEqual([undefined, "Thu 3 Dec", undefined]);
      expect(within(card(container)).getByText("Thu 3 Dec").tagName).toBe("P");
      expect(card(container)).not.toHaveTextContent("Thu 3 Dec · ");
      expect(props().dayTitle).toBeNull();
    });

    it("once arrived, the Stop's day rows are back", async () => {
      at("2026-12-03T12:00:00Z", [TO_BANGKOK, TO_MUNICH]);
      const { container } = await renderPage();
      expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
      expect(card(container)).toHaveTextContent("Christmas market");
      expect(rowKeys().some((k: string) => k.startsWith("transit-"))).toBe(false);
    });

    it("with the Transport dial off, a time mid-journey shows no transit rows", async () => {
      at("2026-12-02T16:00:00Z", [TO_BANGKOK, TO_MUNICH], { includeTransport: false });
      const { container } = await renderPage();
      expect(transportFindManyMock).not.toHaveBeenCalled();
      expect(rowKeys().some((k: string) => k.startsWith("transit-"))).toBe(false);
      expect(card(container)).not.toHaveTextContent("Lands");
      expect(card(container)).not.toHaveTextContent("Bangkok");
      expect(card(container).textContent).not.toMatch(/(lands|arrives) \d\d:\d\d/i);
    });

    it("a journey into a Surprise Stop shows its shell name only, nothing from inside it", async () => {
      loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s2"] }));
      at("2026-12-02T16:00:00Z", [TO_BANGKOK, TO_MUNICH]);
      const { container } = await renderPage();
      expect(props().rows.map((r: { title: string }) => r.title)).toEqual(["Flight to Bangkok", "Flight to Munich", "Lands Munich"]);
      const sent = JSON.stringify(props());
      for (const text of [sent, card(container).innerHTML]) {
        expect(text).not.toContain("Champagne");
        expect(text).not.toContain("Weinstube");
      }
    });

    it("a flight into a Surprise Stop names its own airport, not the hidden Stop, and nothing from inside", async () => {
      loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s2"] }));
      at("2026-12-02T16:00:00Z", [TO_BANGKOK, { ...TO_MUNICH, arrPlace: "FRANZ JOSEF STRAUSS (MUC) Terminal: 2" }]);
      const { container } = await renderPage();
      expect(props().rows.map((r: { title: string }) => r.title)).toEqual(["Flight to Bangkok", "Flight to Franz Josef Strauss", "Lands Franz Josef Strauss"]);
      const sent = JSON.stringify(props());
      for (const text of [sent, card(container).innerHTML]) {
        expect(text).not.toContain("Champagne");
        expect(text).not.toContain("Weinstube");
        expect(text).not.toContain("Terminal");
      }
    });

    describe("the journey home (P17, P19e)", () => {
      const TO_DOHA = { ...BASE, id: "doh", mode: "FLIGHT", fromStopId: "s2", toStopId: null, depPlace: "Munich (MUC)", arrPlace: "DOHA HAMAD INTERNATIONAL (DOH)", arrTimezone: "Asia/Qatar", depAt: new Date("2026-12-08T10:00:00Z"), arrAt: new Date("2026-12-08T16:00:00Z") };
      const TO_BRISBANE = { ...BASE, id: "bne", mode: "FLIGHT", fromStopId: null, toStopId: null, depPlace: "DOHA HAMAD INTERNATIONAL (DOH)", depTimezone: "Asia/Qatar", arrPlace: "Brisbane (BNE)", arrTimezone: "Australia/Brisbane", depAt: new Date("2026-12-08T18:00:00Z"), arrAt: new Date("2026-12-09T08:00:00Z"), sortOrder: 1 };
      const DRIVE_HOME = { ...BASE, id: "drive", mode: "CAR", fromStopId: null, toStopId: null, arrIsHome: true, depPlace: "Brisbane (BNE)", depTimezone: "Australia/Brisbane", arrPlace: "12 Home Rd", depAt: new Date("2026-12-09T09:00:00Z"), arrAt: new Date("2026-12-09T10:30:00Z"), sortOrder: 2 };
      const homeAt = (nowISO: string, legs: Record<string, unknown>[], over: Record<string, unknown> = {}) => {
        at(nowISO, legs, over);
        shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-11-28", endDate: "2026-12-09", homeTimezone: "Australia/Brisbane" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, ...over });
      };
      const expectNoHome = (container: HTMLElement) => {
        for (const text of [JSON.stringify(props()), container.innerHTML]) {
          expect(text).not.toContain("Australia/Brisbane");
          expect(text).not.toContain("Home Rd");
        }
      };

      it("on the first of three legs across two days: Travelling home, the landing place's time, each new day once, and Home last (Review Focus 2)", async () => {
        homeAt("2026-12-08T12:00:00Z", [TO_DOHA, TO_BRISBANE, DRIVE_HOME]);
        const { container } = await renderPage();
        expect(rightNowCard().getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
        expect(props().place).toMatchObject({ kind: "leg", toHome: true, mode: "FLIGHT", landsAt: "19:00" });
        expect(card(container)).toHaveTextContent("Flight · lands 19:00 local");
        expect(props().clock).toMatchObject({ timeZone: "Asia/Qatar", placeName: "Doha Hamad International", lead: "land", sleepCue: false });
        expect(card(container)).toHaveTextContent("15:00 where they land");
        expect(card(container)).not.toHaveTextContent("Doha Hamad International time");
        expect(card(container).querySelector("time")).not.toHaveTextContent("Doha");
        expect(props().rows.map((r: { time: string; title: string; day?: string }) => [r.day ?? null, r.time, r.title])).toEqual([
          [null, "11:00", "Flight to Doha Hamad International"],
          [null, "21:00", "Flight to Brisbane"],
          ["Wed 9 Dec", "19:00", "Car home"],
          [null, "20:30", "Home"],
        ]);
        expect(within(card(container)).getByText("Wed 9 Dec").tagName).toBe("P");
        expect(card(container)).not.toHaveTextContent("Wed 9 Dec · ");
        expectNoHome(container);
      });

      it("on a leg that lands in the Home zone, there is no clock: the Home zone is never sent", async () => {
        homeAt("2026-12-08T20:00:00Z", [TO_DOHA, TO_BRISBANE, DRIVE_HOME]);
        const { container } = await renderPage();
        expect(rightNowCard().getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
        expect(props().clock).toBeNull();
        expectNoHome(container);
      });

      it("on the leg that arrives at Home, there is no clock", async () => {
        homeAt("2026-12-09T09:30:00Z", [TO_DOHA, TO_BRISBANE, DRIVE_HOME]);
        const { container } = await renderPage();
        expect(rightNowCard().getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
        expect(card(container)).toHaveTextContent("Car · arrives 20:30 local");
        expect(props().clock).toBeNull();
        expectNoHome(container);
      });

      it("a journey home of one leg, a drive straight home: Car home, then Home (Review Focus 2)", async () => {
        homeAt("2026-12-08T10:30:00Z", [{ ...DRIVE_HOME, fromStopId: "s2", depPlace: "Hotel Bayerischer Hof", depTimezone: null, depAt: new Date("2026-12-08T10:00:00Z"), arrAt: new Date("2026-12-08T14:30:00Z"), sortOrder: 0 }]);
        const { container } = await renderPage();
        expect(rightNowCard().getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
        expect(props().rows.map((r: { title: string; day?: string }) => [r.day ?? null, r.title])).toEqual([[null, "Car home"], ["Wed 9 Dec", "Home"]]);
        expect(props().clock).toBeNull();
        expectNoHome(container);
      });

      it("with the Transport dial off, nothing of the journey home shows (Review Focus 3)", async () => {
        homeAt("2026-12-08T12:00:00Z", [TO_DOHA, TO_BRISBANE, DRIVE_HOME], { includeTransport: false });
        const { container } = await renderPage();
        expect(transportFindManyMock).not.toHaveBeenCalled();
        expect(rowKeys().some((k: string) => k.startsWith("transit-"))).toBe(false);
        expect(card(container)).not.toHaveTextContent("Doha");
        expect(card(container)).not.toHaveTextContent("Travelling home");
        expect(card(container).textContent).not.toMatch(/(lands|arrives) \d\d:\d\d/i);
        expectNoHome(container);
      });
    });
  });

  describe("one route, Home at each end", () => {
    const HOME = { homeName: "Gold Coast", homeLat: -28, homeLng: 153.4, homeTimezone: "Australia/Sydney" };
    const beforeWith = (over: Record<string, unknown> = {}, tripOver: Record<string, unknown> = HOME) => {
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2099-12-06", endDate: "2099-12-09", ...tripOver } as never), ...over });
      stopFindManyMock.mockResolvedValue(STAGE_TRIPS.before.stops);
      transportFindManyMock.mockResolvedValue(HOME_LEGS);
    };
    const homeCards = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>("[data-share-home]"));

    it("draws a Home card above the outbound leg and below the return leg, naming only the Home base", async () => {
      beforeWith();
      const { container } = await renderPage();
      const cards = homeCards(container);
      expect(cards).toHaveLength(2);
      const rows = legs(container);
      expect(cards[0].compareDocumentPosition(rows[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(cards[1].compareDocumentPosition(rows[1]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
      for (const c of cards) {
        expect(c).toHaveTextContent("Gold Coast");
        expect(c).toHaveTextContent("Home");
        expect(c.textContent).not.toMatch(/Example St|Home Rd/);
      }
      expect(JSON.stringify(dayByDaySpy.mock.calls[0][0])).not.toContain("Australia/Sydney");
      expect(container.innerHTML).not.toContain("Australia/Sydney");
    });

    it("draws no Home card when the link leaves transport out", async () => {
      beforeWith({ includeTransport: false });
      const { container } = await renderPage();
      expect(homeCards(container)).toHaveLength(0);
    });

    it("keeps the legs but draws no Home card when the Home base has no point on the map", async () => {
      beforeWith({}, { homeName: "Gold Coast", homeLat: null, homeLng: null, homeTimezone: "Australia/Sydney" });
      const { container } = await renderPage();
      expect(legs(container)).toHaveLength(2);
      expect(homeCards(container)).toHaveLength(0);
      expect(container.textContent).not.toContain("Gold Coast");
    });

    it("lists a Stop with no dates once, after the scheduled Stops, as a plain card", async () => {
      beforeWith();
      stopFindManyMock.mockResolvedValue([
        ...STAGE_TRIPS.before.stops,
        { id: "s3", name: "Bali", country: "Indonesia", lat: null, lng: null, timezone: "Asia/Makassar", arriveDate: null, departDate: null, nights: 4, sortOrder: 2 },
      ]);
      const { container } = await renderPage();
      const rough = container.querySelector("[data-share-rough='s3']") as HTMLElement;
      expect(rough).toHaveTextContent("Bali");
      expect(rough).toHaveTextContent("Indonesia · 4 nights");
      expect(rough).toHaveTextContent("Dates to come");
      expect(rough.querySelector("button")).toBeNull();
      const lastScheduled = container.querySelector("[data-share-stop='s2']")!;
      expect(lastScheduled.compareDocumentPosition(rough) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(container.querySelectorAll("[data-share-section='days'] [data-share-rough]")).toHaveLength(1);
    });

    it("ends a closed card's summary with the Stop's country", async () => {
      await renderStage("before");
      expect(summariesOf()).toContain("Platzl Hotel · 1\u00a0plan · Germany");
    });
  });

  it("renders no Home leg when the Trip has none", async () => {
    const { container } = await renderPage();
    expect(legs(container)).toHaveLength(1);
  });
});

describe("SharePage — Share visits", () => {
  it("mounts the recorder for the share page, keyed by the stored token", async () => {
    visitRecorderSpy.mockClear();
    await renderPage();
    expect(visitRecorderSpy).toHaveBeenCalledWith({ token: "tok", refKey: shareRefParam("tok"), page: "share" });
  });
});

describe("SharePage — Usage", () => {
  it("mounts the one Usage marker on a valid link", async () => {
    await renderPage();
    expect(screen.getAllByTestId("usage-share-opened")).toHaveLength(1);
  });

  it("renders nothing, so no marker, for a missing link", async () => {
    shareFindFirstMock.mockResolvedValue(null);
    await expect(renderPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(screen.queryByTestId("usage-share-opened")).toBeNull();
  });
});

describe("Map picture progress (D5, D6)", () => {
  const picture = async (nowISO: string) => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowISO));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-04", endDate: "2026-12-10" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue([
      { ...STOPS[0], arriveDate: "2026-12-05", departDate: "2026-12-08" },
      { ...STOPS[1], arriveDate: "2026-12-08", departDate: "2026-12-10" },
    ]);
    transportFindManyMock.mockResolvedValue([]);
    await renderPage();
    return decodeURIComponent(screen.getByRole("img", { name: /^Route map of / }).getAttribute("src")!);
  };
  afterEach(() => vi.useRealTimers());

  it("during the Trip, in a Stop: the other pin is small, the current pin full size and the leg ahead is faint", async () => {
    const src = await picture("2026-12-06T12:00:00Z");
    expect(src).toContain("size:small");
    expect(src).not.toContain("size:mid");
    expect(src.split("&markers=").filter((m) => m.includes("label:") && !m.includes("size:"))).toHaveLength(1);
    expect(src).toContain("55|weight:3");
  });
  it("before the Trip: neither", async () => {
    const src = await picture("2026-11-20T12:00:00Z");
    expect(src).not.toContain("size:");
    expect(src).not.toContain("55|weight:3");
  });

  describe("framing (D6a)", () => {
    const DENPASAR = { id: "s0", name: "Denpasar", country: "Indonesia", lat: -8.65, lng: 115.2, timezone: "Asia/Makassar", arriveDate: "2026-12-01", departDate: "2026-12-04", sortOrder: 0 };
    let legRow: unknown = null;
    const frameWithLeg = async (ends: { fromStopId: string | null; toStopId: string | null; depIsHome?: boolean }, over: Record<string, unknown> = {}, nowISO?: string, shareOver: Record<string, unknown> = {}) => {
      legRow = { id: "trx", mode: "FLIGHT", ...ends, depPlace: "A", arrPlace: "B", depAt: "2026-12-06T08:00:00.000Z", arrAt: "2026-12-06T16:00:00.000Z", sortOrder: 0, ...PRIVATE.transport, ...over };
      try {
        return await frame([DENPASAR, ...europe], nowISO, shareOver);
      } finally {
        legRow = null;
      }
    };
    const frame = async (stops: unknown[], nowISO = "2026-12-06T12:00:00Z", shareOver: Record<string, unknown> = {}) => {
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(nowISO));
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-01", endDate: "2026-12-10" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, ...shareOver });
      stopFindManyMock.mockResolvedValue(stops);
      transportFindManyMock.mockResolvedValue(legRow ? [legRow] : []);
      const { container } = await renderPage();
      const src = decodeURIComponent(screen.getByRole("img", { name: /^Route map of / }).getAttribute("src")!);
      return { src, chip: container.querySelector("[data-slot='map-off-frame']"), focus: container.querySelector("[data-slot='map-focus']") };
    };
    const europe = [
      { ...STOPS[0], arriveDate: "2026-12-05", departDate: "2026-12-08" },
      { ...STOPS[1], arriveDate: "2026-12-08", departDate: "2026-12-10" },
    ];

    it("leaves a far-away first Stop off the picture, keeps route numbers, and names it in a chip", async () => {
      const { src, chip } = await frame([DENPASAR, ...europe]);
      expect(src).not.toContain("-8.65");
      expect(src).toContain("label:2");
      expect(src).toContain("label:3");
      expect(src).not.toContain("label:1");
      expect(chip).toHaveTextContent("+ Denpasar");
    });
    it("one cluster: no chip, and the picture is what staticMapUrl gives with no framing", async () => {
      const { src, chip } = await frame(europe);
      expect(chip).toBeNull();
      const expected = staticMapUrl({
        key: "browser-key",
        mapId: "map-id",
        width: 640,
        height: 320,
        stops: europe.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
        home: null,
        showReturn: false,
        legPaths: {},
        smallPins: true,
        progress: staticMapProgress({ stage: "during", stopIds: ["s1", "s2"], where: { currentStopId: "s1", moving: null, finished: false } }),
      });
      expect(src).toBe(decodeURIComponent(expected!));
    });
    it("numbers a pin as its route card, counting a Stop with no coordinates", async () => {
      const nowhere = { ...STOPS[0], id: "sx", name: "Somewhere", lat: null, lng: null, arriveDate: "2026-12-04", departDate: "2026-12-05", sortOrder: 1 };
      const a = { ...STOPS[0], arriveDate: "2026-12-02", departDate: "2026-12-04", sortOrder: 0 };
      const b = { ...STOPS[1], arriveDate: "2026-12-05", departDate: "2026-12-10", sortOrder: 2 };
      const { src, chip } = await frame([a, nowhere, b]);
      expect(src).toContain("label:1");
      expect(src).toContain("label:3");
      expect(src).not.toContain("label:2");
      expect(chip).toBeNull();
    });
    it("in Denpasar, a cluster of one Stop, the picture frames the main cluster and the chip names Denpasar", async () => {
      const { src, chip, focus } = await frame([DENPASAR, ...europe], "2026-12-02T12:00:00Z");
      expect(src).not.toContain("-8.65");
      expect(src).toContain("label:2");
      expect(src).toContain("label:3");
      expect(focus).toHaveTextContent(/^Now in Denpasar$/);
      expect(focus).toHaveClass("bg-foreground", "text-background");
      expect(chip).toBeNull();
      const pins = src.split("&markers=").slice(1);
      expect(pins).toHaveLength(2);
      expect(pins.every((m) => m.startsWith("size:small|"))).toBe(true);
    });
    it("a single-Stop Trip draws no map picture and does not throw", async () => {
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-01", endDate: "2026-12-10" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue([europe[0]]);
      transportFindManyMock.mockResolvedValue([]);
      await renderPage();
      expect(screen.queryByRole("img", { name: /^Route map of / })).toBeNull();
    });
    it("a Transport in progress to Denpasar says Heading to Denpasar, highlighted", async () => {
      const { focus, chip } = await frameWithLeg({ fromStopId: null, toStopId: "s0", depIsHome: true }, { depAt: "2026-12-01T08:00:00.000Z", arrAt: "2026-12-01T16:00:00.000Z" }, "2026-12-01T12:00:00Z");
      expect(focus).toHaveTextContent(/^Heading to Denpasar$/);
      expect(focus).toHaveClass("bg-foreground", "text-background");
      expect(chip).toBeNull();
    });
    it("with Transport hidden, a leg under way toward Denpasar draws no Heading to chip: the Stop by date reads Now in", async () => {
      const { focus, chip } = await frameWithLeg({ fromStopId: null, toStopId: "s0", depIsHome: true }, { depAt: "2026-12-01T08:00:00.000Z", arrAt: "2026-12-01T16:00:00.000Z" }, "2026-12-01T12:00:00Z", { includeTransport: false });
      expect(focus).toHaveTextContent(/^Now in Denpasar$/);
      expect(chip).toBeNull();
    });
    it("a side trip out of an off-frame base Stop still says Now in the base while the leg runs", async () => {
      const { focus } = await frameWithLeg({ fromStopId: "s0", toStopId: null }, { depPlace: "Denpasar", arrPlace: "Ubud", depAt: "2026-12-02T08:00:00.000Z", arrAt: "2026-12-02T10:00:00.000Z" }, "2026-12-02T09:00:00Z");
      expect(focus).toHaveTextContent(/^Now in Denpasar$/);
    });
    it("a Transport in progress from Denpasar to Munich frames Europe", async () => {
      const { src, chip, focus } = await frameWithLeg({ fromStopId: "s0", toStopId: "s1" });
      expect(src).not.toContain("-8.65");
      expect(chip).toHaveTextContent("+ Denpasar");
      expect(focus).toBeNull();
    });
    it("heading home from a European Stop frames that Stop's cluster", async () => {
      const { src, chip, focus } = await frameWithLeg({ fromStopId: "s2", toStopId: null });
      expect(src).not.toContain("-8.65");
      expect(chip).toHaveTextContent("+ Denpasar");
      expect(focus).toBeNull();
    });
  });
});

describe("Map frame takes its picture's shape from desktop width (S5)", () => {
  const render = async (nowISO: string) => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowISO));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-04", endDate: "2026-12-10" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue([
      { ...STOPS[0], arriveDate: "2026-12-05", departDate: "2026-12-08" },
      { ...STOPS[1], arriveDate: "2026-12-08", departDate: "2026-12-10" },
    ]);
    transportFindManyMock.mockResolvedValue([]);
    const { container } = await renderPage();
    const img = screen.getByRole("img", { name: /^Route map of / });
    return { frame: img.closest("picture")?.parentElement ?? img.parentElement!, source: container.querySelector("source[media='(min-width: 1024px)']"), mid: container.querySelector("source[media^='(min-width: 768px)']") };
  };
  afterEach(() => vi.useRealTimers());

  it("during the Trip, with the route Day by day, the map spans the page: a 3:1 frame and a wide 3:1 picture with a margin", async () => {
    const { frame, source, mid } = await render("2026-12-06T12:00:00Z");
    const midPicture = new URL(mid!.getAttribute("srcset")!);
    expect(midPicture.searchParams.get("size")).toBe("640x256");
    expect(midPicture.searchParams.getAll("visible")).toHaveLength(1);
    expect(frame).toHaveClass("lg:aspect-[3/1]", "lg:h-auto", "h-[180px]", "md:aspect-[5/2]", "md:h-auto");
    expect(frame).not.toHaveClass("lg:h-[400px]");
    expect(source).toHaveAttribute("media", "(min-width: 1024px)");
    const wide = new URL(source!.getAttribute("srcset")!);
    expect(wide.searchParams.get("size")).toBe("640x213");
    expect(wide.searchParams.getAll("visible")).toHaveLength(1);
  });

  it("before the Trip the map sits in one column: a 2:1 frame and no wide picture", async () => {
    const { frame, source, mid } = await render("2026-11-20T12:00:00Z");
    expect(mid).not.toBeNull();
    expect(frame).toHaveClass("lg:aspect-[2/1]", "lg:h-auto", "h-[200px]", "md:aspect-[5/2]", "md:h-auto");
    expect(frame).not.toHaveClass("lg:h-[400px]");
    expect(source).toBeNull();
  });
});

describe("SharePage — a Changeover day follows the clock", () => {
  const LISBON = { ...STOPS[0], id: "s1", name: "Lisbon", country: "Portugal", timezone: "Europe/Lisbon", arriveDate: "2026-12-07", departDate: "2026-12-10", sortOrder: 0 };
  const PORTO = { ...STOPS[1], id: "s2", name: "Porto", country: "Portugal", timezone: "Europe/Lisbon", arriveDate: "2026-12-10", departDate: "2026-12-13", sortOrder: 1 };
  const TRAIN = { id: "tr1", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: "Lisbon", arrPlace: "Porto", depAt: new Date("2026-12-10T14:10:00Z"), arrAt: new Date("2026-12-10T17:30:00Z"), sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null };
  const at = async (nowISO: string, over: Record<string, unknown> = {}) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowISO));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-07", endDate: "2026-12-13" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, ...over });
    stopFindManyMock.mockResolvedValue([LISBON, PORTO]);
    transportFindManyMock.mockResolvedValue([TRAIN]);
    itemFindManyMock.mockResolvedValue([]);
    accommodationFindManyMock.mockResolvedValue([]);
    return renderPage();
  };
  const card = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='right-now']")!;
  afterEach(() => vi.useRealTimers());

  it("holds the Stop being left until the train departs: In Lisbon, Leaving today, the train, no night count", async () => {
    const { container } = await at("2026-12-10T09:00:00Z");
    expect(rightNowCard().getByRole("heading", { name: "In Lisbon" })).toBeInTheDocument();
    expect(card(container)).toHaveTextContent("Leaving today · Train to Porto · departs 14:10");
    expect(card(container).textContent).not.toMatch(/Night \d+ of \d+/);
    expect(container.querySelector("[data-slot='share-hero']")).toHaveTextContent("Lisbon");
    expect(dayByDaySpy.mock.calls.at(-1)![0].initialOpenId).toBe("s1");
  });

  describe("the link down to today's day", () => {
    const link = () => rightNowSpy.mock.calls.at(-1)![0].todayLink;

    it("points at today's day, counting the days of the Stop that holds it", async () => {
      await at("2026-12-08T09:00:00Z");
      expect(link()).toEqual({ href: "#share-day-2026-12-08", label: expect.stringMatching(/^All \d+ days in Lisbon$/) });
    });
    it("is absent when daily plans are off", async () => {
      await at("2026-12-08T09:00:00Z", { includeDailyPlans: false });
      expect(link()).toBeNull();
    });
    it("is absent while a leg is running", async () => {
      await at("2026-12-10T15:00:00Z");
      expect(link()).toBeNull();
    });
    it("on a Changeover morning, when the Stop holding today is not the one shown, reads Today in Day by day", async () => {
      await at("2026-12-10T09:00:00Z");
      expect(link()).toEqual({ href: "#share-day-2026-12-10", label: "Today in Day by day" });
    });
  });

  describe("Leaving today", () => {
    const leg = (over: Record<string, unknown>) => ({ ...TRAIN, ...over });
    const leaving = async (nowISO: string, legs: Record<string, unknown>[], stops = [LISBON, PORTO]) => {
      const r = await at(nowISO);
      r.unmount();
      stopFindManyMock.mockResolvedValue(stops);
      transportFindManyMock.mockResolvedValue(legs);
      return renderPage();
    };

    it("ignores an earlier day's leg from the same Stop that sorts first", async () => {
      const dayTrip = leg({ id: "tr0", mode: "BUS", toStopId: "s1", arrPlace: "Sintra", depAt: new Date("2026-12-08T08:00:00Z"), arrAt: new Date("2026-12-08T09:00:00Z"), sortOrder: 0 });
      const { container } = await leaving("2026-12-10T09:00:00Z", [dayTrip, leg({ sortOrder: 1 })]);
      expect(card(container)).toHaveTextContent("Leaving today · Train to Porto · departs 14:10");
      expect(card(container).textContent).not.toContain("Bus");
    });
    it("names the earliest leg on a two-leg day", async () => {
      const later = leg({ id: "tr2", mode: "FLIGHT", toStopId: "s2", depAt: new Date("2026-12-10T16:00:00Z"), arrAt: new Date("2026-12-10T17:00:00Z"), sortOrder: 0 });
      const earlier = leg({ id: "tr3", mode: "BUS", depAt: new Date("2026-12-10T11:00:00Z"), arrAt: new Date("2026-12-10T13:00:00Z"), sortOrder: 1 });
      const { container } = await leaving("2026-12-10T09:00:00Z", [later, earlier]);
      expect(card(container)).toHaveTextContent("Leaving today · Bus to Porto · departs 11:00");
    });
    it("a Connection day names the next Stop, not the hub", async () => {
      const toHub = leg({ toStopId: null, arrPlace: "Madrid" });
      const fromHub = leg({ id: "tr4", fromStopId: null, depPlace: "Madrid", depAt: new Date("2026-12-10T16:00:00Z"), arrAt: new Date("2026-12-10T18:00:00Z") });
      const { container } = await leaving("2026-12-10T09:00:00Z", [toHub, fromHub]);
      expect(card(container)).toHaveTextContent("Leaving today · Train to Porto · departs 14:10");
    });
    it("the last Stop's flight home reads home", async () => {
      const home = leg({ id: "tr5", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, arrPlace: "Home", depAt: new Date("2026-12-13T14:10:00Z"), arrAt: new Date("2026-12-13T20:00:00Z") });
      const { container } = await leaving("2026-12-13T09:00:00Z", [home]);
      expect(card(container)).toHaveTextContent("Leaving today · Flight home · departs 14:10");
    });
    it("a leg leaving just after midnight, with the clock past it still on the Stop: Leaving today, no night line", async () => {
      const lateLeg = leg({ depAt: new Date("2026-12-11T00:30:00Z"), arrAt: new Date("2026-12-11T03:30:00Z") });
      const { container } = await leaving("2026-12-11T00:10:00Z", [lateLeg], [LISBON, { ...PORTO, arriveDate: "2026-12-11" }]);
      expect(card(container)).toHaveTextContent("Leaving today · Train to Porto");
      expect(card(container).textContent).not.toMatch(/Night \d+ of \d+/);
    });
  });

  it("is Travelling to Porto while the train runs", async () => {
    await at("2026-12-10T15:00:00Z");
    expect(rightNowCard().getByRole("heading", { name: "Travelling to Porto" })).toBeInTheDocument();
  });

  it("while the train runs, Porto is still ahead, not Done (A2)", async () => {
    await at("2026-12-10T15:00:00Z");
    const statuses = (dayByDaySpy.mock.calls.at(-1)![0].stops as { id: string; status: string }[]).map((s) => [s.id, s.status]);
    expect(statuses).toEqual([["s1", "past"], ["s2", "future"]]);
  });

  it("is In Porto, night 1, once the train has landed", async () => {
    const { container } = await at("2026-12-10T18:00:00Z");
    expect(rightNowCard().getByRole("heading", { name: "In Porto" })).toBeInTheDocument();
    expect(card(container)).toHaveTextContent("Night 1 of 3");
    expect(card(container).textContent).not.toContain("Leaving today");
  });

  it("without Transport shared, holds Lisbon until midday then hands over", async () => {
    transportFindManyMock.mockClear();
    const morning = await at("2026-12-10T09:00:00Z", { includeTransport: false });
    expect(rightNowCard().getByRole("heading", { name: "In Lisbon" })).toBeInTheDocument();
    expect(card(morning.container)).toHaveTextContent("Leaving today");
    expect(card(morning.container)).not.toHaveTextContent(/Train|departs/);
    const panel = morning.container.querySelector<HTMLElement>("[data-slot='right-now-panel']")!;
    expect(within(panel).getByText("Leaving today")).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/Train|departs/);
    morning.unmount();
    vi.useRealTimers();
    const { container } = await at("2026-12-10T13:00:00Z", { includeTransport: false });
    expect(rightNowCard().getByRole("heading", { name: "In Porto" })).toBeInTheDocument();
    expect(card(container)).toHaveTextContent("Night 1 of 3");
  });
});

describe("SharePage — in a Stop, today is the Stop's own day (F2)", () => {
  const MUNICH = { ...STOPS[0], arriveDate: "2026-12-03", departDate: "2026-12-05" };
  const BANGKOK = { ...STOPS[1], name: "Bangkok", country: "Thailand", lat: 13.75, lng: 100.5, timezone: "Asia/Bangkok", arriveDate: "2026-12-07", departDate: "2026-12-09" };
  const TO_BANGKOK = { id: "bkk", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "Bangkok (BKK)", depAt: new Date("2026-12-06T21:00:00Z"), arrAt: new Date("2026-12-07T08:00:00Z"), sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null };
  const card = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot='right-now']")!;
  const props = () => rightNowSpy.mock.calls.at(-1)![0];
  afterEach(() => vi.useRealTimers());

  it("at 19:00 in Munich on the Gap day, with Bangkok's day already begun: Munich's leaving line, and nothing of Bangkok's day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T18:00:00Z"));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-03", endDate: "2026-12-09" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue([MUNICH, BANGKOK]);
    transportFindManyMock.mockResolvedValue([TO_BANGKOK]);
    accommodationFindManyMock.mockResolvedValue([
      { id: "a2", stopId: "s2", name: "Riverside Inn", address: null, checkIn: "2026-12-07", checkOut: "2026-12-09", checkInTime: null, checkOutTime: null },
    ]);
    itemFindManyMock.mockResolvedValue([
      { id: "temple", title: "Temple visit", category: "ACTIVITY", date: "2026-12-07", startTime: "10:00", endTime: null, stopId: "s2", address: null },
    ]);
    const { container } = await renderPage();
    expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
    expect(card(container)).toHaveTextContent("Leaving today · Flight to Bangkok · departs 22:00");
    expect(props().weather).toBeFalsy();
    expect(screen.queryByTestId("share-weather")).toBeNull();
    expect(props().tonight).toBeNull();
    expect((props().rows ?? []).map((r: { title: string }) => r.title)).not.toContain("Temple visit");
    expect(card(container)).not.toHaveTextContent("Temple visit");
    expect(card(container)).not.toHaveTextContent("Riverside Inn");
  });

  it("just after midnight on the Stop's depart date, with the Trip's zone still on the day before: Leaving today on both cards, never a weekday", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T15:10:00Z"));
    const TOKYO = { ...STOPS[0], name: "Tokyo", country: "Japan", lat: 35.7, lng: 139.7, timezone: "Asia/Tokyo", arriveDate: "2026-12-09", departDate: "2026-12-10" };
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-09", endDate: "2026-12-12", homeTimezone: "America/Los_Angeles" } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue([TOKYO, { ...STOPS[0], id: "s2", sortOrder: 1, arriveDate: "2026-12-10", departDate: "2026-12-12" }]);
    transportFindManyMock.mockResolvedValue([
      { ...TO_BANGKOK, id: "muc", toStopId: "s2", depPlace: "Tokyo (HND)", arrPlace: "Munich (MUC)", depAt: new Date("2026-12-10T01:00:00Z"), arrAt: new Date("2026-12-10T14:00:00Z") },
    ]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    const { container } = await renderPage();
    expect(rightNowCard().getByRole("heading", { name: "In Tokyo" })).toBeInTheDocument();
    expect(card(container)).toHaveTextContent("Leaving today · Flight to Munich · departs 10:00");
    expect(card(container)).not.toHaveTextContent(formatWeekdayLong("2026-12-10"));
    const line = within(container.querySelector<HTMLElement>("[data-slot='share-hero']")!).getByRole("group", { name: "Where we are on the trip" });
    expect(within(line).getByText("Leaving today")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("America/Los_Angeles");
    expect(JSON.stringify(props())).not.toContain("America/Los_Angeles");
  });
});

describe("SharePage — one today on the page", () => {
  const MUNICH = { ...STOPS[0], arriveDate: "2026-12-03", departDate: "2026-12-05" };
  const BANGKOK = { ...STOPS[1], name: "Bangkok", country: "Thailand", lat: 13.75, lng: 100.5, timezone: "Asia/Bangkok", arriveDate: "2026-12-07", departDate: "2026-12-09" };
  const TO_BANGKOK = { id: "bkk", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Munich (MUC)", arrPlace: "Bangkok (BKK)", depAt: new Date("2026-12-06T21:00:00Z"), arrAt: new Date("2026-12-07T08:00:00Z"), sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null };
  const props = () => rightNowSpy.mock.calls.at(-1)![0];
  const todayRows = () =>
    (dayByDaySpy.mock.calls.at(-1)![0].stops as { id: string; days: { dateISO: string; isToday: boolean }[] }[]).flatMap((s) => s.days.filter((d) => d.isToday).map((d) => [s.id, d.dateISO]));
  const setup = (nowISO: string, stops: unknown[], legs: unknown[], over: Record<string, unknown> = {}) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowISO));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-03", endDate: "2026-12-14", ...over } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(stops);
    transportFindManyMock.mockResolvedValue(legs);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
  };
  afterEach(() => vi.useRealTimers());

  it("at 19:00 in Munich with Bangkok's day begun: Day by day marks Munich's 6 Dec, and the link points at it", async () => {
    setup("2026-12-06T18:00:00Z", [MUNICH, BANGKOK], [TO_BANGKOK]);
    await renderPage();
    expect(rightNowCard().getByRole("heading", { name: "In Munich" })).toBeInTheDocument();
    expect(todayRows()).toEqual([["s1", "2026-12-06"]]);
    expect(props().todayLink).toEqual({ href: "#share-day-2026-12-06", label: "All 4 days in Munich" });
  });

  it("a current Stop with a single day, in the same zone-edge setup: no today link", async () => {
    const TOKYO = { ...STOPS[0], name: "Tokyo", country: "Japan", lat: 35.7, lng: 139.7, timezone: "Asia/Tokyo", arriveDate: "2026-12-10", departDate: "2026-12-10" };
    setup("2026-12-10T15:30:00Z", [TOKYO], [], { startDate: "2026-12-10", endDate: "2026-12-10", homeTimezone: "America/Los_Angeles" });
    await renderPage();
    expect(dayByDaySpy.mock.calls.at(-1)![0].stops[0].days).toHaveLength(1);
    expect(props().todayLink).toBeNull();
  });

  it("on a day trip out of a Stop whose day has begun while the Trip's zone is a day behind: the trip card's night and the today marker use the Stop's own date", async () => {
    const TOKYO = { ...STOPS[0], name: "Tokyo", country: "Japan", lat: 35.7, lng: 139.7, timezone: "Asia/Tokyo", arriveDate: "2026-12-10", departDate: "2026-12-14" };
    const DAY_TRIP = { ...TO_BANGKOK, id: "day", fromStopId: "s1", toStopId: null, depPlace: "Tokyo", arrPlace: "Kamakura", depAt: new Date("2026-12-10T15:00:00Z"), arrAt: new Date("2026-12-10T18:00:00Z") };
    setup("2026-12-10T15:30:00Z", [TOKYO], [DAY_TRIP], { startDate: "2026-12-10", homeTimezone: "America/Los_Angeles" });
    const { container } = await renderPage();
    const line = within(container.querySelector<HTMLElement>("[data-slot='share-hero']")!).getByRole("group", { name: "Where we are on the trip" });
    expect(rightNowCard().getByRole("heading", { name: "Travelling to Kamakura" })).toBeInTheDocument();
    expect(within(line).getByText(/^Night 2 of 4$/)).toBeInTheDocument();
    expect(todayRows()).toEqual([["s1", "2026-12-11"]]);
  });
});

describe("SharePage — the next Stop on its own arrive date (F3)", () => {
  afterEach(() => vi.useRealTimers());

  it("between a landed flight into B and the bus that finishes the journey: On the way to B, and the picture moves A → B", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "browser-key");
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID", "map-id");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    const stops = [
      { ...STOPS[0], id: "s1", name: "Lisbon", country: "Portugal", lat: 38.7, lng: -9.1, timezone: "Europe/Lisbon", arriveDate: "2026-12-07", departDate: "2026-12-10", sortOrder: 0 },
      { ...STOPS[0], id: "s2", name: "Porto", country: "Portugal", lat: 41.1, lng: -8.6, timezone: "Europe/Lisbon", arriveDate: "2026-12-10", departDate: "2026-12-12", sortOrder: 1 },
      { ...STOPS[0], id: "s3", name: "Coimbra", country: "Portugal", lat: 40.2, lng: -8.4, timezone: "Europe/Lisbon", arriveDate: "2026-12-12", departDate: "2026-12-14", sortOrder: 2 },
    ];
    const leg = { sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null };
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-07", endDate: "2026-12-14" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(stops);
    transportFindManyMock.mockResolvedValue([
      { ...leg, id: "fl", mode: "FLIGHT", fromStopId: "s1", toStopId: "s2", depPlace: "Lisbon (LIS)", arrPlace: "Porto (OPO)", depAt: new Date("2026-12-10T09:00:00Z"), arrAt: new Date("2026-12-10T10:00:00Z") },
      { ...leg, id: "bus", mode: "BUS", fromStopId: null, toStopId: "s2", depPlace: "Porto airport", arrPlace: "Porto", depAt: new Date("2026-12-10T14:00:00Z"), arrAt: new Date("2026-12-10T15:00:00Z"), sortOrder: 1 },
    ]);
    accommodationFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([]);
    await renderPage();
    expect(rightNowCard().getByRole("heading", { name: "On the way to Porto" })).toBeInTheDocument();
    const expected = staticMapUrl({
      key: "browser-key",
      mapId: "map-id",
      width: 640,
      height: 320,
      stops: stops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, sortOrder: s.sortOrder })),
      home: null,
      showReturn: false,
      legPaths: {},
      smallPins: true,
      progress: { travelled: 0, hereId: null, moving: { fromId: "s1", toId: "s2" } },
    });
    expect(decodeURIComponent(screen.getByRole("img", { name: /^Route map of / }).getAttribute("src")!)).toBe(decodeURIComponent(expected!));
  });
});

describe("SharePage — the recent slot (spec R2)", () => {
  const STOPS_R2 = [
    { ...STOPS[0], id: "fra", name: "Frankfurt", timezone: "Europe/Berlin", arriveDate: "2026-12-13", departDate: "2026-12-15", sortOrder: 0 },
    { ...STOPS[0], id: "par", name: "Paris", country: "France", lat: 48.9, lng: 2.35, timezone: "Europe/Paris", arriveDate: "2026-12-15", departDate: "2026-12-19", sortOrder: 1 },
    { ...STOPS[1], id: "lon", arriveDate: "2026-12-19", departDate: "2026-12-22", sortOrder: 2 },
  ];
  const LEG = { sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null, depTimezone: null, arrTimezone: null };
  const IN = { ...LEG, id: "in", mode: "FLIGHT", fromStopId: null, toStopId: "fra", depPlace: "Sydney (SYD)", arrPlace: "FRANKFURT (FRA)", depAt: new Date("2026-12-12T12:00:00Z"), arrAt: new Date("2026-12-13T06:00:00Z") };
  const TRAIN = { ...LEG, id: "tgv", mode: "TRAIN", fromStopId: "fra", toStopId: "par", depPlace: "Frankfurt (Main) Hbf", arrPlace: "Paris Est", depAt: new Date("2026-12-15T05:40:00Z"), arrAt: new Date("2026-12-15T09:37:00Z"), sortOrder: 1 };
  const EUROSTAR = { ...LEG, id: "es", mode: "TRAIN", fromStopId: "par", toStopId: "lon", depPlace: "Paris Nord", arrPlace: "London St Pancras", depAt: new Date("2026-12-19T07:00:00Z"), arrAt: new Date("2026-12-19T09:30:00Z"), sortOrder: 2 };
  const plan = (id: string, title: string, date = "2026-12-15") => ({ id, title, category: "ACTIVITY", date, startTime: "10:00", endTime: null, stopId: "par", address: "1 Rue Secrète" });
  const ENTRY = { date: "2026-12-15", authorId: "u1", body: "Bonjour", createdAt: new Date("2026-12-15T18:00:00Z"), author: MEMBER.user, photoId: "ph-1", photo: { createdAt: new Date("2026-12-15T18:00:00Z") } };
  const BARE = { includeAccommodation: false, includeTransport: false, includeDailyPlans: false, includeJournal: false, showTravellers: false, includeContacts: false };

  const at = async (nowISO: string, over: Record<string, unknown> = {}, entries: unknown[] = [], items?: Array<Record<string, unknown> & { skipped?: boolean }>) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowISO));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-13", endDate: "2026-12-22" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, ...over });
    stopFindManyMock.mockResolvedValue(STOPS_R2);
    transportFindManyMock.mockResolvedValue([IN, TRAIN, EUROSTAR]);
    accommodationFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([{ stopId: "par", dayIndex: 0, title: "Montmartre" }]);
    if (items) itemFindManyMock.mockImplementation(async (a: { where: { skipped?: boolean } }) => items.filter((i) => a.where.skipped !== false || !i.skipped));
    else itemFindManyMock.mockResolvedValue([plan("p1", "Sacré-Cœur"), plan("p2", "Moulin Rouge"), plan("p3", "Bouillon Pigalle"), plan("p4", "Fourth plan"), plan("t1", "Louvre", "2026-12-16")]);
    journalEntryFindManyMock.mockResolvedValue(entries);
    return renderPage();
  };
  const recent = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-share-section='recent']");
  afterEach(() => vi.useRealTimers());

  it("with the Journal and its photos, holds How it's going and the link to the journey page", async () => {
    const { container } = await at("2026-12-16T09:00:00Z", { includeJournal: true }, [ENTRY]);
    expect(sectionOrder(container).slice(0, 3)).toEqual(["hero", "right-now", "recent"]);
    expect(within(recent(container)!).getByTestId("share-journal")).toBeInTheDocument();
    expect(within(recent(container)!).getByRole("link", { name: "See the journey so far" })).toHaveAttribute("href", "/share/eu-christmas-tok/journey");
    expect(screen.queryByRole("heading", { name: "Lately" })).toBeNull();
  });

  it("with the Journal on and nothing posted, says so under the heading, and nothing links to the journey page", async () => {
    const { container } = await at("2026-12-16T09:00:00Z", { includeJournal: true });
    expect(within(recent(container)!).getByRole("heading", { name: "How it’s going" })).toBeInTheDocument();
    expect(recent(container)).toHaveTextContent("No photos yet. They’ll show up here.");
    expect(container.innerHTML).not.toContain("/journey");
    expect(screen.queryByRole("heading", { name: "Lately" })).toBeNull();
  });

  it("without the Journal: Lately has yesterday's title, three of its plans, and the last finished leg", async () => {
    const { container } = await at("2026-12-16T09:00:00Z");
    const slot = recent(container)!;
    expect(within(slot).getByRole("heading", { name: "Lately" })).toBeInTheDocument();
    expect(slot).toHaveTextContent("Yesterday · Tue 15 Dec · Paris");
    expect(slot).toHaveTextContent("Montmartre");
    for (const t of ["Sacré-Cœur", "Moulin Rouge", "Bouillon Pigalle"]) expect(slot).toHaveTextContent(t);
    expect(slot).not.toHaveTextContent("Fourth plan");
    expect(slot).not.toHaveTextContent("Louvre");
    expect(slot).not.toHaveTextContent("1 Rue Secrète");
    expect(within(slot).getByRole("link", { name: "All of yesterday" })).toHaveAttribute("href", "#share-day-2026-12-15");
    const leg = slot.querySelector<HTMLElement>("[data-slot='lately-leg']")!;
    expect(leg).toHaveTextContent("Train Frankfurt to Paris");
    expect(leg).toHaveTextContent("arrived Tue 15 Dec 10:37");
    expect(slot).not.toHaveTextContent("London");
  });

  it("a Skipped plan appears in no section: not Lately, Right now, Day by day or a count (CONTEXT.md Skipped)", async () => {
    const { container } = await at("2026-12-16T09:00:00Z", {}, [], [
      { ...plan("p1", "Sacré-Cœur"), skipped: true },
      plan("p2", "Moulin Rouge"),
      { ...plan("t1", "Louvre", "2026-12-16"), skipped: true },
      { ...plan("t2", "Musée d'Orsay", "2026-12-16"), startTime: "14:00" },
    ]);
    expect(recent(container)).toHaveTextContent("Moulin Rouge");
    expect(rightNowCard().getByText("Musée d'Orsay")).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/Sacré-Cœur|Louvre/);
    expect(container.innerHTML).not.toMatch(/line-through/);
  });

  it("Lately's link to yesterday opens the earlier days the route folds away (R2 with R3)", async () => {
    const { container } = await at("2026-12-16T09:00:00Z");
    expect(container.querySelector("[data-route-earlier-days]")).toHaveTextContent("1 earlier day in Paris");
    expect(container.querySelector("#share-day-2026-12-15")).toBeNull();
    fireEvent.click(within(recent(container)!).getByRole("link", { name: "All of yesterday" }));
    expect(container.querySelector("#share-day-2026-12-15")).not.toBeNull();
  });

  it("without daily plans, Lately has only the leg; without Transport, only yesterday", async () => {
    const noPlans = await at("2026-12-16T09:00:00Z", { includeDailyPlans: false });
    expect(recent(noPlans.container)!.querySelector("[data-slot='lately-yesterday']")).toBeNull();
    expect(recent(noPlans.container)!.querySelector("[data-slot='lately-leg']")).not.toBeNull();
    expect(recent(noPlans.container)).not.toHaveTextContent("Montmartre");
    noPlans.unmount();

    const noTransport = await at("2026-12-16T09:00:00Z", { includeTransport: false });
    expect(recent(noTransport.container)!.querySelector("[data-slot='lately-leg']")).toBeNull();
    expect(recent(noTransport.container)).toHaveTextContent("Montmartre");
  });

  it("beside the plain route list, Lately has no links", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T09:00:00Z"));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-13", endDate: "2026-12-22" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(STOPS_R2.map((st) => ({ ...st, arriveDate: null, departDate: null, nights: 3 })));
    transportFindManyMock.mockResolvedValue([TRAIN]);
    accommodationFindManyMock.mockResolvedValue([]);
    dayTitleFindManyMock.mockResolvedValue([]);
    itemFindManyMock.mockResolvedValue([plan("p1", "Sacré-Cœur")]);
    journalEntryFindManyMock.mockResolvedValue([]);
    const { container } = await renderPage();
    expect(sectionOrder(container)).toContain("route");
    expect(sectionOrder(container)).not.toContain("days");
    const slot = recent(container)!;
    expect(within(slot).getByRole("heading", { name: "Lately" })).toBeInTheDocument();
    expect(slot.querySelector("[data-slot='lately-leg']")).toHaveTextContent(/^Last legTrain .+ to Paris/);
    expect(slot.querySelectorAll("a")).toHaveLength(0);
    expect(container.querySelector("[id^='share-day-']")).toBeNull();
  });

  it("a hidden Surprise Stop's day title and plans, and a plan hidden from shares, stay out of Lately", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T09:00:00Z"));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-13", endDate: "2026-12-22" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(STOPS_R2);
    transportFindManyMock.mockResolvedValue([IN, TRAIN, EUROSTAR]);
    accommodationFindManyMock.mockResolvedValue([]);
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["par"] }));
    dayTitleFindManyMock.mockImplementation(async (a: { where: { stopId: { in: string[] } } }) => (a.where.stopId.in.includes("par") ? [{ stopId: "par", dayIndex: 0, title: "Secret title" }] : []));
    itemFindManyMock.mockImplementation(async (a: { where: { AND?: unknown; hiddenFromShares?: boolean } }) =>
      [plan("s1", "Secret plan"), { ...plan("h1", "Unshared plan"), stopId: null }]
        .filter((it) => !(a.where.AND === MARKER_WHERE.item.AND && it.stopId === "par"))
        .filter((it) => !(a.where.hiddenFromShares === false && it.id === "h1")),
    );
    journalEntryFindManyMock.mockResolvedValue([]);
    const { container } = await renderPage();
    const slot = recent(container)!;
    expect(within(slot).getByRole("heading", { name: "Lately" })).toBeInTheDocument();
    expect(slot.querySelector("[data-slot='lately-leg']")).toHaveTextContent("Train Frankfurt to Paris");
    expect(slot).not.toHaveTextContent(/Secret|Unshared/);
    expect(container.innerHTML).not.toMatch(/Secret|Unshared/);
  });

  it("with neither daily plans nor Transport, and no Journal, the slot is absent", async () => {
    const { container } = await at("2026-12-16T09:00:00Z", { includeDailyPlans: false, includeTransport: false });
    expect(sectionOrder(container)).not.toContain("recent");
    expect(screen.queryByRole("heading", { name: "Lately" })).toBeNull();
  });

  it("on day 1 there is no Lately, even though the flight in has landed (Review Focus 2)", async () => {
    const { container } = await at("2026-12-13T10:00:00Z");
    expect(sectionOrder(container)).not.toContain("recent");
    expect(screen.queryByRole("heading", { name: "Lately" })).toBeNull();
  });

  it("before the trip the slot is absent, whatever the Journal", async () => {
    for (const includeJournal of [true, false]) {
      const { container, unmount } = await at("2026-12-10T10:00:00Z", { includeJournal });
      expect(sectionOrder(container)).not.toContain("recent");
      expect(screen.queryByRole("heading", { name: "How it’s going" })).toBeNull();
      unmount();
    }
  });

  it("beside the plain route list, the slot still sits between the top row and the map and route on desktop", async () => {
    const { container } = await at("2026-12-16T09:00:00Z", { includeJournal: true, includeAccommodation: false, includeTransport: false, includeDailyPlans: false });
    expect(sectionOrder(container)).toEqual(["hero", "right-now", "recent", "map", "route", "cta"]);
    const cell = (key: string) => container.querySelector<HTMLElement>(`[data-share-section='${key}']`)!.className.split(/\s+/);
    expect(cell("recent")).toEqual(expect.arrayContaining(["lg:order-3", "lg:col-span-2"]));
    expect(cell("map")).toContain("lg:order-4");
    expect(cell("map")).not.toContain("lg:col-span-2");
    expect(cell("route")).toContain("lg:order-5");
  });

  it.each([
    ["before", "2026-12-10T10:00:00Z"],
    ["during, at a Stop", "2026-12-16T09:00:00Z"],
    ["during, a travel day", "2026-12-15T07:00:00Z"],
    ["after", "2026-12-28T10:00:00Z"],
  ])("a bare link %s has no recent slot and renders (Review Focus 1)", async (_n, nowISO) => {
    const { container } = await at(nowISO, BARE);
    expect(sectionOrder(container)).not.toContain("recent");
    expect(screen.queryByRole("heading", { name: "Lately" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "How it’s going" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("after the trip the Journal keeps its own place, and there is no Lately", async () => {
    const { container } = await at("2026-12-28T10:00:00Z", { includeJournal: true }, [ENTRY]);
    expect(sectionOrder(container)).toEqual(["hero", "journal", "tally", "days", "cta"]);
    expect(screen.queryByRole("heading", { name: "Lately" })).toBeNull();
  });
});

describe("SharePage — the route starts at today (R3)", () => {
  const LISBON = { ...STOPS[0], id: "s1", name: "Lisbon", country: "Portugal", lat: 38.7, lng: -9.1, timezone: "Europe/Lisbon", arriveDate: "2026-12-07", departDate: "2026-12-10", sortOrder: 0 };
  const PORTO = { ...STOPS[0], id: "s2", name: "Porto", country: "Portugal", lat: 41.1, lng: -8.6, timezone: "Europe/Lisbon", arriveDate: "2026-12-10", departDate: "2026-12-12", sortOrder: 1 };
  const COIMBRA = { ...STOPS[0], id: "s3", name: "Coimbra", country: "Portugal", lat: 40.2, lng: -8.4, timezone: "Europe/Lisbon", arriveDate: "2026-12-12", departDate: "2026-12-14", sortOrder: 2 };
  const leg = { sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null };
  const TRAIN = { ...leg, id: "tr1", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: "Lisbon", arrPlace: "Porto", depAt: new Date("2026-12-10T14:10:00Z"), arrAt: new Date("2026-12-10T17:30:00Z") };
  const BUS = { ...leg, id: "bus", mode: "BUS", fromStopId: "s2", toStopId: "s3", depPlace: "Porto", arrPlace: "Coimbra", depAt: new Date("2026-12-12T10:00:00Z"), arrAt: new Date("2026-12-12T11:30:00Z"), sortOrder: 1 };
  const days = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
  const at = async (nowISO: string, over: Record<string, unknown> = {}, legs: unknown[] = [TRAIN, BUS]) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(nowISO));
    shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-07", endDate: "2026-12-14" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, ...over });
    stopFindManyMock.mockResolvedValue([LISBON, PORTO, COIMBRA]);
    transportFindManyMock.mockResolvedValue(legs);
    accommodationFindManyMock.mockResolvedValue([
      { id: "a2", stopId: "s2", name: "Porto Inn", address: "Rua 1", checkIn: "2026-12-10", checkOut: "2026-12-12", checkInTime: "14:00", checkOutTime: "11:00" },
    ]);
    itemFindManyMock.mockResolvedValue(
      days.map((date, i) => ({ id: `i${i}`, title: `Plan on ${date}`, category: "FOOD", date, startTime: "19:00", endTime: null, stopId: date < "2026-12-10" ? "s1" : date < "2026-12-12" ? "s2" : "s3", address: null })),
    );
    return renderPage();
  };
  afterEach(() => vi.useRealTimers());
  const days$ = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-share-section-inner='days']")!;
  const openIds = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-stop-open]")).map((el) => el.getAttribute("data-stop-open"));
  type Rows = { kind: string; title: string; time: string | null }[];
  const dayRows = (stopId: string, dateISO: string): Rows =>
    (dayByDaySpy.mock.calls.at(-1)![0].stops as { id: string; days: { dateISO: string; rows: Rows }[] }[])
      .find((s) => s.id === stopId)!
      .days.find((d) => d.dateISO === dateISO)!.rows;
  const allRows = (stopId: string): Rows =>
    (dayByDaySpy.mock.calls.at(-1)![0].stops as { id: string; days: { rows: Rows }[] }[]).find((s) => s.id === stopId)!.days.flatMap((d) => d.rows);
  const newPieces = (c: HTMLElement) => c.querySelectorAll("[data-route-earlier], [data-route-earlier-days], [data-route-today-label]");

  describe("unchanged before the trip, after it, and with daily plans off", () => {
    it("before: the first Stop open, nothing folded away, a Transport still listed in its day", async () => {
      const { container } = await renderStage("before");
      expect(openIds(container)).toEqual(["s1"]);
      expect(newPieces(container)).toHaveLength(0);
      expect(allRows("s2").some((r) => r.kind === "transport")).toBe(true);
    });

    it("after: every Stop folded, nothing folded away, a Transport still listed in its day", async () => {
      // R5: after the trip the route is the compact AfterRoute, not Day by day.
      const { container } = await renderStage("after");
      expect(container.querySelectorAll("[data-after-stop] details")).toHaveLength(2);
      expect(container.querySelectorAll("[data-after-stop] details[open]")).toHaveLength(0);
      expect(newPieces(container)).toHaveLength(0);
      const porto = container.querySelector<HTMLElement>("[data-after-stop='s2'] details")!;
      expect(within(porto).getAllByTestId("share-day")[0].textContent).toMatch(/Flight/);
    });

    it("during with daily plans off, in a Stop: only that Stop open, its days from the first", async () => {
      const { container } = await at("2026-12-11T10:00:00Z", { includeDailyPlans: false });
      expect(openIds(container)).toEqual(["s2"]);
      expect(newPieces(container)).toHaveLength(0);
      expect(within(days$(container)).getAllByTestId("share-day").map((d) => d.id)).toEqual(["share-day-2026-12-10", "share-day-2026-12-11"]);
      expect(dayRows("s2", "2026-12-10").some((r) => r.kind === "transport")).toBe(true);
    });

    it("during with daily plans off, on a travel day: only the Stop being left open", async () => {
      const { container } = await at("2026-12-10T09:00:00Z", { includeDailyPlans: false });
      expect(openIds(container)).toEqual(["s1"]);
      expect(newPieces(container)).toHaveLength(0);
    });

    it("the bare link has no Day by day at all", async () => {
      const { container } = await at("2026-12-11T10:00:00Z", { includeAccommodation: false, includeTransport: false, includeDailyPlans: false });
      expect(container.querySelector("[data-share-section-inner='days']")).toBeNull();
      expect(newPieces(container)).toHaveLength(0);
    });
  });

  describe("during, with daily plans", () => {
    const todayHref = () => rightNowSpy.mock.calls.at(-1)![0].todayLink?.href as string;

    it("in a Stop: Earlier names the finished Stops, the Stop opens at today, and the card's link lands on today's row", async () => {
      const { container } = await at("2026-12-11T10:00:00Z");
      expect(container.querySelector("[data-route-earlier]")).toHaveTextContent("Earlier: Lisbon");
      expect(openIds(container)).toEqual(["s2"]);
      expect(container.querySelector("[data-route-earlier-days]")).toHaveTextContent("1 earlier day in Porto");
      expect(within(days$(container)).getAllByTestId("share-day")[0]).toHaveAttribute("aria-current", "date");
      expect(todayHref()).toBe("#share-day-2026-12-11");
      expect(container.querySelector(todayHref())).toHaveAttribute("aria-current", "date");
    });

    it("shows each Transport once, as its card: the arrival day lists no train, and its check-in still reads as moved", async () => {
      const { container } = await at("2026-12-11T10:00:00Z");
      expect(dayRows("s2", "2026-12-10").map((r) => r.kind)).not.toContain("transport");
      expect(dayRows("s2", "2026-12-10").find((r) => r.kind === "stay")).toMatchObject({ time: null, title: "Check in from 14:00, Porto Inn" });
      fireEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
      fireEvent.click(screen.getByRole("button", { name: "Show 1 earlier day in Porto" }));
      expect(container.querySelector("#share-day-2026-12-10")).not.toBeNull();
      expect(within(days$(container)).getAllByText("Train to Porto")).toHaveLength(1);
      expect(dayRows("s1", "2026-12-07").length).toBeGreaterThan(0);
    });

    it("keeps a side trip, which has no card, in its day", async () => {
      const SIDE = { ...leg, id: "side", mode: "TRAIN", fromStopId: "s2", toStopId: null, depPlace: "Porto", arrPlace: "Braga", depAt: new Date("2026-12-11T16:00:00Z"), arrAt: new Date("2026-12-11T17:00:00Z"), sortOrder: 2 };
      await at("2026-12-11T10:00:00Z", {}, [TRAIN, BUS, SIDE]);
      expect(dayRows("s2", "2026-12-11").filter((r) => r.kind === "transport").map((r) => r.title)).toEqual(["Train to Braga"]);
    });

    it.each([
      ["before the train, with Transport", "2026-12-10T09:00:00Z", {}, "#share-day-2026-12-10"],
      ["on the train", "2026-12-10T15:00:00Z", {}, undefined],
      ["without Transport", "2026-12-10T09:00:00Z", { includeTransport: false }, "#share-day-2026-12-10"],
    ])("on a travel day %s: both Stops open with a Today label between them, and today's row is there", async (_, now, over, link) => {
      const { container } = await at(now, over);
      expect(todayHref()).toBe(link);
      expect(openIds(container)).toEqual(["s1", "s2"]);
      expect(container.querySelector("[data-route-today-label]")).toHaveTextContent("Leaving Lisbon");
      const today = container.querySelector("#share-day-2026-12-10")!;
      expect(today).toHaveAttribute("aria-current", "date");
      expect(today.closest("[data-stop-open]")).toHaveAttribute("data-stop-open", "s2");
      expect(container.querySelector("[data-route-earlier]")).toBeNull();
      if (link) expect(container.querySelector(link)).toBe(today);
    });

    describe("a hidden Surprise Stop (T6-M3)", () => {
      const withSurprise = (hiddenId: string) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
        shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-07", endDate: "2026-12-14" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
        stopFindManyMock.mockResolvedValue([LISBON, PORTO, COIMBRA]);
        transportFindManyMock.mockResolvedValue([TRAIN, BUS]);
        loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: [hiddenId] }));
        accommodationFindManyMock.mockImplementation(async (a: { where: { AND?: unknown } }) =>
          [
            { id: "a1", stopId: "s1", name: "Lisbon Inn", address: "Rua 2", checkIn: "2026-12-07", checkOut: "2026-12-10", checkInTime: "14:00", checkOutTime: "11:00" },
            { id: "a2", stopId: "s2", name: "Porto Inn", address: "Rua 1", checkIn: "2026-12-10", checkOut: "2026-12-12", checkInTime: "14:00", checkOutTime: "11:00" },
          ]
            .map((x) => (x.stopId === hiddenId ? { ...x, name: "Secret stay" } : x))
            .filter((x) => !(a.where.AND === MARKER_WHERE.accommodation.AND && x.stopId === hiddenId)),
        );
        const stopOf = (date: string) => (date < "2026-12-10" ? "s1" : date < "2026-12-12" ? "s2" : "s3");
        itemFindManyMock.mockImplementation(async (a: { where: { AND?: unknown } }) =>
          days
            .map((date, i) => ({ id: `i${i}`, title: stopOf(date) === hiddenId ? `Secret plan ${date}` : `Plan on ${date}`, category: "FOOD", date, startTime: "19:00", endTime: null, stopId: stopOf(date), address: null }))
            .filter((it) => !(a.where.AND === MARKER_WHERE.item.AND && it.stopId === hiddenId)),
        );
        dayTitleFindManyMock.mockImplementation(async (a: { where: { stopId: { in: string[] } } }) =>
          ["s1", "s2", "s3"].filter((id) => a.where.stopId.in.includes(id)).map((stopId) => ({ stopId, dayIndex: 1, title: stopId === hiddenId ? "Secret title" : `Title in ${stopId}` })),
        );
        return renderPage();
      };
      const unseen = (c: HTMLElement) => {
        expect(c.innerHTML).not.toMatch(/Secret/);
        expect(JSON.stringify(dayByDaySpy.mock.calls.at(-1)![0])).not.toMatch(/Secret/);
        expect(JSON.stringify(rightNowSpy.mock.calls.at(-1)![0])).not.toMatch(/Secret/);
      };

      it("is the current Stop: today's row, its earlier days and the panel show nothing from inside it", async () => {
        const { container } = await withSurprise("s2");
        expect(openIds(container)).toEqual(["s2"]);
        expect(container.querySelector("#share-day-2026-12-11")).toHaveAttribute("aria-current", "date");
        unseen(container);
        fireEvent.click(screen.getByRole("button", { name: "Show 1 earlier day in Porto" }));
        expect(container.querySelector("#share-day-2026-12-10")).not.toBeNull();
        unseen(container);
      });

      it("is inside Earlier: opened, it shows nothing from inside it", async () => {
        const { container } = await withSurprise("s1");
        expect(container.querySelector("[data-route-earlier]")).toHaveTextContent("Earlier: Lisbon");
        fireEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
        fireEvent.click(screen.getByRole("button", { name: "Show Lisbon" }));
        expect(container.querySelector("#share-day-2026-12-08")).not.toBeNull();
        expect(container.innerHTML).toContain("Plan on 2026-12-11");
        expect(container.innerHTML).not.toMatch(/Secret/);
        expect(JSON.stringify(dayByDaySpy.mock.calls.at(-1)![0])).not.toMatch(/Secret/);
      });
    });

    it("on a changeover day whose only event is the carded train, today's row says nothing rather than Free day", async () => {
      itemFindManyMock.mockResolvedValue([]);
      const { container } = await (async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-12-10T09:00:00Z"));
        shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-07", endDate: "2026-12-14" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false, includeAccommodation: false });
        stopFindManyMock.mockResolvedValue([LISBON, PORTO, COIMBRA]);
        transportFindManyMock.mockResolvedValue([TRAIN, BUS]);
        return renderPage();
      })();
      const today = container.querySelector<HTMLElement>("#share-day-2026-12-10")!;
      expect(today).toHaveAttribute("aria-current", "date");
      expect(today).not.toHaveTextContent(/Free day|Train/);
      expect(within(days$(container)).getAllByText("Train to Porto")).toHaveLength(1);
      expect(container.querySelector("#share-day-2026-12-11")).toHaveTextContent("Free day");
    });

    it("on the evening an overnight train leaves, both Stops are open with today under the Stop being left (T6-M4)", async () => {
      const NIGHT = { ...TRAIN, depAt: new Date("2026-12-09T22:30:00Z"), arrAt: new Date("2026-12-10T07:30:00Z") };
      const LEAVING = { ...LISBON, departDate: "2026-12-09" };
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-09T23:00:00Z"));
      shareFindFirstMock.mockResolvedValue({ ...share({ startDate: "2026-12-07", endDate: "2026-12-14" }), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
      stopFindManyMock.mockResolvedValue([LEAVING, PORTO, COIMBRA]);
      transportFindManyMock.mockResolvedValue([NIGHT, BUS]);
      const { container } = await renderPage();
      expect(openIds(container)).toEqual(["s1", "s2"]);
      const label = container.querySelector<HTMLElement>("[data-route-today-label]")!;
      expect(label).toHaveTextContent("Leaving Lisbon");
      const today = container.querySelector("#share-day-2026-12-09")!;
      expect(today).toHaveAttribute("aria-current", "date");
      expect(today.closest("[data-stop-open]")).toHaveAttribute("data-stop-open", "s1");
      const leg = within(days$(container)).getByText("Train to Porto").closest("[data-share-leg]")!;
      const porto = container.querySelector("[data-stop-open='s2']")!;
      expect(label.compareDocumentPosition(leg) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(leg.compareDocumentPosition(porto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });
});

describe("SharePage — the compact route after the trip (R5)", () => {
  it("a hidden Surprise Stop opens to nothing from inside it", async () => {
    loadSurpriseVisibilityMock.mockResolvedValue(hiddenVisibility({ hiddenStopIds: ["s1"] }));
    shareFindFirstMock.mockResolvedValue({ ...share(), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(STOPS);
    accommodationFindManyMock.mockImplementation(async (a: { where: { AND?: unknown } }) =>
      a.where.AND === MARKER_WHERE.accommodation.AND ? [] : [{ id: "a1", stopId: "s1", name: "Secret Hotel", address: "Geheimweg 1", checkIn: "2020-12-06", checkOut: "2020-12-08", checkInTime: "15:00", checkOutTime: "11:00" }],
    );
    itemFindManyMock.mockImplementation(async (a: { where: { AND?: unknown } }) => [
      { id: "i2", title: "Tower Bridge", category: "SIGHTSEEING", date: "2020-12-08", startTime: "15:00", endTime: null, stopId: "s2", address: null },
      ...(a.where.AND === MARKER_WHERE.item.AND ? [] : [{ id: "i1", title: "Secret tasting", category: "FOOD", date: "2020-12-07", startTime: "18:00", endTime: null, stopId: "s1", address: "Weinstube 1" }]),
    ]);
    dayTitleFindManyMock.mockImplementation(async (a: { where: { stopId: { in: string[] } } }) => (a.where.stopId.in.includes("s1") ? [{ stopId: "s1", dayIndex: 1, title: "Secret day" }] : []));
    const { container } = await renderPage();
    const munich = container.querySelector<HTMLElement>("[data-after-stop='s1']")!;
    expect(munich).toHaveTextContent("Munich");
    expect(container.innerHTML).not.toMatch(/Secret|Geheimweg|Weinstube/);
    const london = container.querySelector<HTMLElement>("[data-after-stop='s2'] details")!;
    expect(within(london).getByText("Tower Bridge")).toBeInTheDocument();
  });

  it("a flight from and to Home shows its leg, never the Home address or zone", async () => {
    shareFindFirstMock.mockResolvedValue({ ...share({ homeTimezone: "Australia/Sydney", roundTrip: true } as never), id: "link-1", includeJournal: false, showTravellers: false, includeContacts: false });
    stopFindManyMock.mockResolvedValue(STOPS);
    const BASE = { sortOrder: 0, depIsHome: false, arrIsHome: false, serviceNumber: null, depTimezone: null, arrTimezone: null };
    transportFindManyMock.mockResolvedValue([
      { ...BASE, id: "out", mode: "FLIGHT", fromStopId: null, toStopId: "s1", depIsHome: true, depPlace: "5 Example St", arrPlace: "Munich (MUC)", depAt: new Date("2020-12-05T08:00:00Z"), arrAt: new Date("2020-12-06T06:00:00Z") },
      { ...BASE, id: "back", mode: "FLIGHT", fromStopId: "s2", toStopId: null, arrIsHome: true, depPlace: "London (LHR)", arrPlace: "12 Home Rd", depAt: new Date("2020-12-09T09:00:00Z"), arrAt: new Date("2020-12-10T21:00:00Z"), sortOrder: 1 },
    ]);
    const { container } = await renderPage();
    const first = container.querySelector<HTMLElement>("[data-after-stop='s1'] details")!;
    const last = container.querySelector<HTMLElement>("[data-after-stop='s2'] details")!;
    expect(first.querySelector("[data-share-leg]")).not.toBeNull();
    expect(last.querySelector("[data-share-leg]")).not.toBeNull();
    expect(last).toHaveTextContent(/Flight home/);
    expect(container.innerHTML).not.toMatch(/Example St|Home Rd|Australia\/Sydney/);
  });
});

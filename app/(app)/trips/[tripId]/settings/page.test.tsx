import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";

// settings/page.tsx is an async server component. All DB access and the
// share/calendar-feed server actions are mocked; leaf panels are marker-mocked
// so we can assert presence/absence without depending on their internals.
//
// Task 13 sweep: this page fetched and rendered the "Chapters" management
// card unconditionally, ignoring Trip.chaptersEnabled — the one surface not
// already named in the Task 13 brief. Gated here the same way as the other
// chapter surfaces: skip the query, hide the manager, when the trip has
// chapters turned off.
//
// Task 21a (spec §D9): the on/off switch itself moved here from the Plan
// editor's Chapters menu and is now always visible — only the manager below
// it (ChaptersManager, and the query that feeds it) still follows
// chaptersEnabled.

const mockDb = vi.hoisted(() => ({
  trip: { findUnique: vi.fn() },
  chapter: { findMany: vi.fn() },
}));

const requireTripAccessMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: { id: "owner-1", email: "owner@example.com" },
    membership: { userId: "owner-1", role: "owner" },
  })),
);

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async () => "test-trip" }));
vi.mock("@/components/trip/trip-header-trailing", () => ({ TripHeaderTrailing: () => null }));
vi.mock("@/lib/guards", () => ({
  requireTripAccess: requireTripAccessMock,
}));
vi.mock("@/server/actions/share", () => ({ listShareLinks: vi.fn(async () => []) }));
vi.mock("@/server/actions/calendar-feed", () => ({ getCalendarFeed: vi.fn(async () => null) }));
vi.mock("@/server/actions/digest", () => ({
  getDigestSettings: vi.fn(async () => ({ enabled: true, deviceCount: 0 })),
}));
vi.mock("@/components/trip/settings/trip-details-form", () => ({
  TripDetailsForm: () => <button type="submit">Save changes</button>,
}));
vi.mock("@/components/trip/settings/cover-image-field", () => ({
  CoverImageField: () => <div data-testid="cover-field" />,
}));
vi.mock("@/components/trip/settings/invite-panel", () => ({ InvitePanel: () => null }));
vi.mock("@/components/trip/settings/traveller-details-list", () => ({
  TravellerDetailsList: ({ rows }: { rows: Array<{ userId: string }> }) => (
    <div data-testid="traveller-details-list">{rows.length}</div>
  ),
}));
vi.mock("@/components/trip/settings/share-links-panel", () => ({ ShareLinksPanel: () => null }));
vi.mock("@/components/trip/settings/calendar-feed-panel", () => ({ CalendarFeedPanel: () => null }));
vi.mock("@/components/trip/settings/digest-panel", () => ({
  DigestPanel: () => <div data-testid="digest-panel" />,
}));
vi.mock("@/components/trip/settings/driving-estimates-panel", () => ({ DrivingEstimatesPanel: () => null }));
vi.mock("@/components/trip/settings/danger-zone", () => ({ DangerZone: () => null }));
vi.mock("@/components/trip/duplicate-trip-dialog", () => ({ DuplicateTripDialog: () => null }));
vi.mock("@/components/trip/chapters-manager", () => ({
  ChaptersManager: () => <div data-testid="chapters-manager" />,
}));
vi.mock("@/components/trip/settings/chapters-switch", () => ({
  ChaptersSwitch: ({ enabled }: { tripId: string; enabled: boolean }) => (
    <button role="switch" aria-checked={enabled}>
      Group this trip into chapters
    </button>
  ),
}));
vi.mock("@/components/trip/settings/saved-for-offline", () => ({
  SavedForOffline: ({ tripId }: { tripId: string }) => <div data-testid="saved-for-offline" data-trip-id={tripId} />,
}));

const { getDigestSettings } = await import("@/server/actions/digest");
const { default: SettingsPage, SETTINGS_GRID_CLASS } = await import("./page");

const BASE_TRIP = {
  id: "trip-1",
  name: "Test Trip",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
  hardEndDate: null,
  coverImageKey: null,
  homeCurrency: "GBP",
  homeName: null,
  roundTrip: false,
  drivingWindingFactor: 1.3,
  drivingAvgSpeedKph: 80,
  members: [],
  invites: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mockDb.chapter.findMany.mockResolvedValue([
    { id: "c1", name: "Italy Leg", colour: "sky", startDate: "2026-01-01", endDate: "2026-01-10" },
  ]);
});

async function renderSettings() {
  const jsx = await SettingsPage({ params: Promise.resolve({ tripId: "trip-1" }) });
  render(jsx);
}

describe("SettingsPage header", () => {
  it("has one h1, Settings, with the trip name above it", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });
    await renderSettings();
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("Settings");
    expect(screen.getByText("Test Trip")).toBeInTheDocument();
  });
});

describe("SettingsPage chapter gating (Task 13)", () => {
  it("hides the Chapters manager and skips the chapters query when chaptersEnabled is false", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    expect(mockDb.chapter.findMany).not.toHaveBeenCalled();
    expect(screen.queryByTestId("chapters-manager")).not.toBeInTheDocument();
  });

  it("shows the Chapters manager and runs the chapters query when chaptersEnabled is true", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: true });

    await renderSettings();

    expect(mockDb.chapter.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: "trip-1", forkId: null } }),
    );
    expect(screen.getByText("Chapters")).toBeInTheDocument();
    expect(screen.getByTestId("chapters-manager")).toBeInTheDocument();
  });
});

describe("SettingsPage chapters switch (Task 21a)", () => {
  it("shows whether chapters are on or off", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });
    await renderSettings();
    expect(
      screen.getByRole("switch", { name: "Group this trip into chapters" }).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("shows the switch as on when chaptersEnabled is true", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: true });
    await renderSettings();
    expect(
      screen.getByRole("switch", { name: "Group this trip into chapters" }).getAttribute("aria-checked"),
    ).toBe("true");
  });
});

describe("SettingsPage Digest card", () => {
  it("mounts the Digest panel with this traveller's settings", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    expect(getDigestSettings).toHaveBeenCalledWith("trip-1");
    expect(screen.getByTestId("digest-panel")).toBeInTheDocument();
    expect(screen.getByText("Digest")).toBeInTheDocument();
  });
});

describe("Settings companion-column layout (LA-046)", () => {
  it("settings cards sit in two columns from lg", () => {
    expect(SETTINGS_GRID_CLASS).toContain("lg:grid-cols-2");
    expect(SETTINGS_GRID_CLASS).not.toContain("max-w-2xl");
  });

  it("staggers the two columns over four content-sized rows, so neither column waits for the other", () => {
    expect(SETTINGS_GRID_CLASS).toContain("lg:grid-rows-[repeat(4,auto)]");
  });

  it("stacks each column on its own: Trip details then Offline, Digest and More settings; Travellers and Sharing then the Danger zone", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });
    await renderSettings();
    const slot = (title: string) =>
      screen.getByRole("heading", { level: 3, name: title }).closest("[data-slot='settings-slot']")!;
    const classes = (title: string) => slot(title).className.split(/\s+/);
    expect(classes("Trip details")).toEqual(expect.arrayContaining(["lg:col-start-1", "lg:row-start-1"]));
    expect(classes("Travellers")).toEqual(expect.arrayContaining(["lg:col-start-2", "lg:row-start-1", "lg:row-span-2"]));
    expect(classes("Offline")).toEqual(expect.arrayContaining(["lg:col-start-1", "lg:row-start-2", "lg:row-span-3"]));
    expect(slot("Digest")).toBe(slot("Offline"));
    expect(slot("Driving estimates")).toBe(slot("Offline"));
    expect(classes("Danger zone")).toEqual(expect.arrayContaining(["lg:col-start-2", "lg:row-start-3"]));
    const slots = Array.from(document.querySelectorAll("[data-slot='settings-slot']"));
    expect(slots.at(-1)).toBe(slot("Danger zone"));
  });

  it("puts the cover field before the form's Save button", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });
    await renderSettings();
    const cover = screen.getByTestId("cover-field");
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(cover.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Spec §3: "Below 1024px: one column, as today". The phone stack follows
  // DOM order (the column wrappers are `display: contents` below lg), so the
  // DOM must keep the pre-grid order — Driving estimates second to last.
  it("keeps the original one-column card order in the DOM for phones (I-4)", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: true });
    mockDb.chapter.findMany.mockResolvedValue([]);

    await renderSettings();

    const titles = screen
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(titles).toEqual([
      "Trip details",
      "Travellers",
      "Calendar feed",
      "Offline",
      "Digest",
      "Chapters",
      "What’s around",
      "Packing lists",
      "Driving estimates",
      "Danger zone",
    ]);
  });

  it("folds Chapters, What’s around, Packing lists and Driving estimates into a closed More settings", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });
    await renderSettings();
    const more = screen.getByText("More settings").closest("details")!;
    expect(more).not.toHaveAttribute("open");
    const inside = within(more).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(inside).toEqual(["Chapters", "What’s around", "Packing lists", "Driving estimates"]);
    const sharing = document.querySelector("#sharing")!;
    const offline = document.querySelector("#offline")!;
    expect(offline.className).toContain("scroll-mt-20");
    expect(sharing.compareDocumentPosition(offline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(offline.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("places the cards into the two lg columns explicitly, not by DOM order (I-4)", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    const cardOf = (title: string) =>
      screen.getByRole("heading", { level: 3, name: title }).closest("[data-slot='settings-slot']")!;
    expect(cardOf("Trip details").className).toContain("lg:col-start-1");
    expect(cardOf("Driving estimates").className).toContain("lg:col-start-1");
    expect(cardOf("What’s around")).toBe(cardOf("Chapters"));
    expect(cardOf("Chapters")).toBe(cardOf("Offline"));
    expect(cardOf("Digest")).toBe(cardOf("Offline"));
    expect(cardOf("Calendar feed")).toBe(cardOf("Travellers"));
    expect(cardOf("What’s around").className).toContain("lg:col-start-1");
    expect(cardOf("Travellers").className).toContain("lg:col-start-2");
    expect(cardOf("Danger zone").className).toContain("lg:col-start-2");
    // Column wrappers dissolve below lg so the one-column stack is DOM order.
    expect(cardOf("Offline").className).toMatch(/(^| )contents( |$)/);
    expect(cardOf("Travellers").className).toMatch(/(^| )contents( |$)/);
  });

  it("card body copy is capped to a reading measure (LA-051)", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    const calendarCopy = screen.getByText(/Subscribe to this trip/);
    expect(calendarCopy.className).toContain("max-w-reading");
    expect(screen.queryByText(/Tune the offline estimates/)).toBeNull();
  });

  // LA-050: the Travellers card is the scroll target for the trip header's
  // avatar-stack link (#travellers), so it needs the anchor id and enough
  // scroll-margin to clear the sticky app header.
  it("gives the Travellers card id=\"travellers\" and scroll-mt-20 (md:scroll-mt-6 — no header there)", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    const card = document.querySelector("#travellers")!;
    expect(card).not.toBeNull();
    expect(card.className).toContain("scroll-mt-20");
    expect(card.className).toContain("md:scroll-mt-6");
    expect(card.textContent).toContain("Travellers");
  });
});

describe("SettingsPage Danger zone admin gate (ADR 0045)", () => {
  it("shows the Danger zone to an admin who is only a member", async () => {
    process.env.ADMIN_EMAILS = "admin@example.com";
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u1", email: "admin@example.com" },
      membership: { userId: "u1", role: "member" },
    });
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    expect(screen.getByText("Danger zone")).toBeInTheDocument();
    delete process.env.ADMIN_EMAILS;
  });

  it("hides the Danger zone from an ordinary member", async () => {
    delete process.env.ADMIN_EMAILS;
    requireTripAccessMock.mockResolvedValueOnce({
      user: { id: "u2", email: "someone@example.com" },
      membership: { userId: "u2", role: "member" },
    });
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    expect(screen.queryByText("Danger zone")).not.toBeInTheDocument();
  });
});

const MEMBERS = [
  { userId: "owner-1", role: "owner", travelNumber: null, user: { id: "owner-1", name: "Owen", image: null, email: "owner@example.com", travellerDetails: null } },
  { userId: "u2", role: "member", travelNumber: "+1 555", user: { id: "u2", name: "Bea", image: null, email: "bea@example.com", travellerDetails: null } },
];

describe("SettingsPage Travellers' details", () => {
  it("renders the Travellers' details list under the members, with one row per member", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false, members: MEMBERS });
    await renderSettings();
    expect(screen.getByTestId("traveller-details-list")).toHaveTextContent(String(MEMBERS.length));
    const select = mockDb.trip.findUnique.mock.calls[0][0].select.members.select;
    expect(select.travelNumber).toBe(true);
    expect(select.user.select.travellerDetails).toEqual({
      select: { mobile: true, emergencyName: true, emergencyPhone: true, bankDetails: true },
    });
  });
});

describe("SettingsPage Offline card (spec 2026-10-01 §F3)", () => {
  it("mounts the Saved for offline row with the trip id, under Chapters in the left column", async () => {
    mockDb.trip.findUnique.mockResolvedValue({ ...BASE_TRIP, chaptersEnabled: false });

    await renderSettings();

    const row = screen.getByTestId("saved-for-offline");
    expect(row.getAttribute("data-trip-id")).toBe("trip-1");
    const card = screen.getByRole("heading", { level: 3, name: "Offline" }).closest("[data-slot='settings-slot']")!;
    expect(card.className).toContain("lg:col-start-1");
    expect(card).toContainElement(row);
    expect(card.querySelector("#offline")).not.toBeNull();
    expect(screen.getByText(/read them without a connection/).className).toContain("max-w-reading");
  });
});

import { describe, expect, it, vi, beforeEach } from "vitest";
import * as React from "react";
import type { TomorrowView as TomorrowViewData } from "@/lib/tomorrow-view-loader";

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);

const { timelineMock, dayAddMenuMock, dayWeatherMock } = vi.hoisted(() => ({
  timelineMock: vi.fn<(p: Record<string, unknown>) => null>(() => null),
  dayAddMenuMock: vi.fn((p: { label: string }) => React.createElement("button", { type: "button" }, p.label)),
  dayWeatherMock: vi.fn<(p: Record<string, unknown>) => null>(() => null),
}));
vi.mock("@/components/trip/timeline", () => ({ Timeline: timelineMock }));
vi.mock("@/components/day/day-add-menu", () => ({ DayAddMenu: dayAddMenuMock }));
vi.mock("@/components/trip/day/day-weather", () => ({ DayWeather: dayWeatherMock }));
vi.mock("@/components/trip/home/next-transport-card", () => ({
  NextTransportCard: (p: { card: { id: string } }) => React.createElement("div", { "data-testid": "transport-card" }, p.card.id),
}));
vi.mock("@/components/trip/home/tonight-compact-card", () => ({
  TonightCompactCard: (p: { card: { id: string }; label?: string }) => React.createElement("div", { "data-testid": "stay-card", "data-label": p.label }, p.card.id),
}));
vi.mock("@/components/trip/home/home-freshness", () => ({
  HomeFreshness: (p: { renderedAt: number; storageKey: string }) =>
    React.createElement("span", { "data-testid": "freshness", "data-rendered-at": p.renderedAt, "data-storage-key": p.storageKey }),
}));
vi.mock("@/components/trip/tomorrow/tomorrow-day-guard", () => ({
  TomorrowDayGuard: (p: { date: string; zone: string; dayHrefBase: string; endDate: string; homeHref: string; freshness?: React.ReactNode; children: React.ReactNode }) =>
    React.createElement(
      "div",
      { "data-testid": "day-guard", "data-date": p.date, "data-zone": p.zone, "data-day-href-base": p.dayHrefBase, "data-end-date": p.endDate, "data-home-href": p.homeHref },
      React.createElement("div", { "data-testid": "guard-freshness-slot" }, p.freshness),
      p.children,
    ),
}));
vi.mock("@/components/trip/day-ideas", () => ({ DayIdeas: () => React.createElement("p", null, "Day ideas") }));
vi.mock("@/components/trip/nearby-wishlist", () => ({ NearbyWishlist: () => React.createElement("p", null, "Nearby wishlist") }));

const { TomorrowView } = await import("./tomorrow-view");
const { prerender } = await import("react-dom/static");

async function renderSettled(tree: React.ReactElement): Promise<HTMLElement> {
  const { prelude } = await prerender(tree);
  const div = document.createElement("div");
  div.innerHTML = await new Response(prelude).text();
  document.body.replaceChildren(div);
  return div;
}

const editor = {
  tripId: "t1",
  stops: [{ id: "s1", name: "Strasbourg", timezone: "Europe/Paris", arriveDate: "2026-12-18", departDate: "2026-12-20", lat: 48.5, lng: 7.7 }],
  homeCurrency: "GBP",
  homeBaseName: "London",
  homeTimezone: "Europe/London",
  items: {},
  transports: {},
  accommodations: {},
  costsByOwner: {},
  readFirst: true,
  localMode: null,
};

const dayPlan = {
  dateISO: "2026-12-18",
  stop: { id: "s1", name: "Strasbourg", timezone: "Europe/Paris", arriveDate: "2026-12-18", departDate: "2026-12-20", sortOrder: 0 },
  timedItems: [],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [],
};

function fixture(over: Partial<TomorrowViewData> = {}): TomorrowViewData {
  return {
    date: "2026-12-18",
    endDate: "2027-01-10",
    dayNum: 13,
    totalDays: 35,
    stopName: "Strasbourg",
    dayTitle: null,
    holidays: [],
    dayWeatherInput: { lat: 48.5, lng: 7.7, timezone: "Europe/Paris", placeName: "Strasbourg" },
    firstUp: { kind: "departure", transportId: "tr1", time: "06:51", label: "Munich → Strasbourg" },
    transportCard: { id: "tr1", mode: "TRAIN", serviceNumber: null, fromLabel: "Munich", toLabel: "Strasbourg", depTimeLabel: "06:51", depZone: null, isTomorrow: true },
    stayCard: { id: "acc1", name: "Hotel", night: 1, of: 2, isCheckInDay: true, address: "1 Rue", checkInTime: "15:00", confirmation: null, directionsHref: null },
    dayPlan,
    hasEntries: true,
    hopsView: { hops: [] },
    itemDirections: {},
    attachmentsByTarget: {},
    editor,
    today: "2026-12-17",
    freeForm: false,
    thingsToDo: [],
    wishlistIdeas: [],
    nearby: [],
    addStop: { id: "s1", arriveDate: "2026-12-18", departDate: "2026-12-20" },
    addHidden: false,
    ...over,
  } as unknown as TomorrowViewData;
}

const nextSteps = Promise.resolve(React.createElement("p", null, "Book the ferry"));

describe("TomorrowView", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is titled Tomorrow with the day label, the day of the Trip and the Stop under it", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    const title = root.querySelector('[data-testid="tomorrow-title"]')!;
    expect(title.querySelector("h2")!.textContent).toBe("Tomorrow");
    expect(title.textContent).toContain("Fri 18 Dec · Day 13 of 35 · Strasbourg");
  });

  it("carries the page hooks", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    const top = root.querySelector("[data-trip-tomorrow]")!;
    expect(top.getAttribute("data-tomorrow-date")).toBe("2026-12-18");
  });

  it("hands the freshness line to the day guard, which shows it above the title only with the copy", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    const freshness = root.querySelector('[data-testid="freshness"]')!;
    expect(freshness.getAttribute("data-rendered-at")).toBe("1234");
    expect(freshness.getAttribute("data-storage-key")).toBe("teepee:tomorrow-refresh-asked");
    const guard = root.querySelector('[data-testid="day-guard"]')!;
    expect(guard.getAttribute("data-date")).toBe("2026-12-18");
    expect(guard.getAttribute("data-zone")).toBe("Europe/Paris");
    expect(guard.getAttribute("data-day-href-base")).toBe("/trips/europe/day");
    expect(guard.getAttribute("data-end-date")).toBe("2027-01-10");
    expect(guard.getAttribute("data-home-href")).toBe("/trips/europe");
    expect(root.querySelector('[data-testid="guard-freshness-slot"]')!.contains(freshness)).toBe(true);
    expect(freshness.compareDocumentPosition(guard.querySelector('[data-testid="tomorrow-title"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const id of ["tomorrow-title", "first-up", "tomorrows-plan", "open-full-day"]) {
      expect(guard.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
    }
  });

  it("lays the sections out in the spec's order", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    const order = ["tomorrow-title", "first-up", "tomorrow-cards", "tomorrows-plan", "add-to-tomorrow", "next-steps", "ideas", "open-full-day"];
    const seen = [...root.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid")).filter((id) => order.includes(id!));
    expect(seen).toEqual(order);
    expect(root.querySelector('[data-testid="next-steps"]')!.textContent).toBe("Book the ferry");
  });

  it("shows tomorrow's plan with the same Timeline props as Today", async () => {
    const view = fixture();
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={view} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="tomorrows-plan"] h3')!.textContent).toBe("Tomorrow’s plan");
    expect(timelineMock).toHaveBeenCalledWith(
      expect.objectContaining({ day: view.dayPlan, variant: "day", editor: view.editor, todayISO: "2026-12-17", hops: { tripId: "t1", view: view.hopsView } }),
      undefined,
    );
  });

  it("says Nothing planned when tomorrow has no entries", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture({ hasEntries: false })} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="tomorrows-plan"]')!.textContent).toContain("Nothing planned");
    expect(timelineMock).not.toHaveBeenCalled();
  });

  it("Add to tomorrow opens the Day view's add menu on tomorrow's date, without unplanned or snacks", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="add-to-tomorrow"]')!.textContent).toBe("Add to tomorrow");
    expect(dayAddMenuMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tripId: "t1",
        slug: "europe",
        date: "2026-12-18",
        label: "Add to tomorrow",
        snack: { open: false, stopOptions: [] },
        unplanned: { open: false },
        homeCurrency: "GBP",
        stop: { id: "s1", arriveDate: "2026-12-18", departDate: "2026-12-20" },
        stopOptions: [expect.objectContaining({ id: "s1", sortOrder: 0 })],
      }),
      undefined,
    );
  });

  it("offers no Add to tomorrow on a day wholly hidden by a Surprise", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture({ addHidden: true, addStop: null })} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="add-to-tomorrow"]')).toBeNull();
    expect(dayAddMenuMock).not.toHaveBeenCalled();
  });

  it("passes no Stop when tomorrow's Stop must not be preselected", async () => {
    await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture({ addStop: null })} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(dayAddMenuMock).toHaveBeenCalledWith(expect.objectContaining({ stop: null }), undefined);
  });

  it("Open the full day links to tomorrow's Day view", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    const link = root.querySelector('[data-testid="open-full-day"]')!;
    expect(link.textContent).toContain("Open the full day");
    expect(link.getAttribute("href")).toBe("/trips/europe/day/2026-12-18");
  });

  it("the lead card's Day map opens tomorrow's map", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="first-up"] a')!.getAttribute("href")).toBe("/trips/europe/day/2026-12-18?map=1");
  });

  it("shows the Transport and stay cards, and leaves the row out when there are none", async () => {
    let root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="transport-card"]')!.textContent).toBe("tr1");
    expect(root.querySelector('[data-testid="stay-card"]')!.textContent).toBe("acc1");
    expect(root.querySelector('[data-testid="stay-card"]')!.getAttribute("data-label")).toBe("Tomorrow night");
    root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture({ transportCard: null, stayCard: null })} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(root.querySelector('[data-testid="tomorrow-cards"]')).toBeNull();
  });

  it("streams tomorrow's weather for tomorrow's date", async () => {
    await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    expect(dayWeatherMock).toHaveBeenCalledWith(expect.objectContaining({ dateISO: "2026-12-18", today: "2026-12-17", size: "compact" }), undefined);
  });

  it("carries nothing about a day that has not happened", async () => {
    const root = await renderSettled(<TomorrowView tripId="t1" slug="europe" view={fixture()} nextSteps={nextSteps} renderedAt={1234} zone="Europe/Paris" />);
    const text = root.textContent ?? "";
    for (const absent of ["Now", "Next", "Journal", "Snacks", "Something unplanned", "What’s around", "What's around"]) {
      expect(text).not.toMatch(new RegExp(`\\b${absent}\\b`));
    }
    expect(root.querySelector('[data-testid="now-next"], [data-testid="todays-journal"], [data-testid="quick-actions"]')).toBeNull();
  });
});

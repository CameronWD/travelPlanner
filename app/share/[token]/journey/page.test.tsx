import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";

const { findShareLinkMock, loadShareStopsMock, loadShareJournalMock, dayTitleFindManyMock, loadSurpriseVisibilityMock } = vi.hoisted(() => ({
  findShareLinkMock: vi.fn(),
  loadShareStopsMock: vi.fn(),
  loadShareJournalMock: vi.fn(),
  dayTitleFindManyMock: vi.fn(),
  loadSurpriseVisibilityMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { dayTitle: { findMany: dayTitleFindManyMock } } }));
vi.mock("@/lib/surprise-visibility", async (orig) => ({
  ...(await orig<typeof import("@/lib/surprise-visibility")>()),
  loadSurpriseVisibility: loadSurpriseVisibilityMock,
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/lib/share/lookup", async (orig) => ({
  ...(await orig<typeof import("@/lib/share/lookup")>()),
  findShareLink: findShareLinkMock,
  loadShareStops: loadShareStopsMock,
}));
vi.mock("@/lib/share/journal", () => ({ loadShareJournal: loadShareJournalMock }));
const { visitProviderSpy } = vi.hoisted(() => ({ visitProviderSpy: vi.fn() }));
vi.mock("../share-visit", async (orig) => {
  const actual = await orig<typeof import("../share-visit")>();
  return { ...actual, ShareVisitProvider: (props: Parameters<typeof actual.ShareVisitProvider>[0]) => { visitProviderSpy(props); return actual.ShareVisitProvider(props); } };
});
const { visitRecorderSpy } = vi.hoisted(() => ({ visitRecorderSpy: vi.fn() }));
vi.mock("@/components/share-visits/share-visit-recorder", () => ({
  ShareVisitRecorder: (props: unknown) => {
    visitRecorderSpy(props);
    return null;
  },
}));
vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string; image: string | null } }) => (
    <span data-testid="avatar" data-image={traveller.image ?? ""}>
      {traveller.name}
    </span>
  ),
}));

import JourneyPage, { generateMetadata } from "./page";
import { shareRefParam } from "@/lib/share/ref";
import { NO_SURPRISES } from "@/lib/surprise-visibility";

const STOPS = [
  { id: "s1", name: "Munich", country: null, placeId: null, lat: 1, lng: 1, timezone: "Europe/Berlin", arriveDate: "2020-12-06", departDate: "2020-12-08", nights: 2, sortOrder: 0 },
];
const TWO_STOPS = [
  { ...STOPS[0] },
  { id: "s2", name: "Salzburg", country: null, placeId: null, lat: 2, lng: 2, timezone: "Europe/Vienna", arriveDate: "2020-12-08", departDate: "2020-12-09", nights: 1, sortOrder: 1 },
];
const DAY_TITLES = [
  { stopId: "s1", dayIndex: 0, title: "Old town walk" },
  { stopId: "s2", dayIndex: 1, title: "Secret spa" },
];
const entry = (date: string) => ({
  date,
  authorId: "u1",
  body: `Caption ${date}`,
  createdAt: new Date(`${date}T10:00:00.000Z`),
  author: { id: "u1", name: "Sam", image: null },
  photoId: `p-${date}`,
});
const link = (over: Record<string, unknown> = {}, trip: Record<string, unknown> = {}) => ({
  token: "stored-code",
  includeJournal: true,
  showTravellers: false,
  trip: { id: "t1", name: "EU Christmas", startDate: "2020-12-06", endDate: "2020-12-09", homeTimezone: null, ...trip },
  ...over,
});
const run = async () => render(await JourneyPage({ params: Promise.resolve({ token: "tok" }) }));
const openPhoto = (date: string) => {
  fireEvent.click(document.getElementById(`j-${date}-1`)!);
  return screen.getByRole("region", { name: /^Photo \d+ of \d+$/ });
};

beforeEach(() => {
  vi.clearAllMocks();
  findShareLinkMock.mockResolvedValue(link());
  loadShareStopsMock.mockResolvedValue(STOPS);
  loadShareJournalMock.mockResolvedValue([]);
  loadSurpriseVisibilityMock.mockResolvedValue(NO_SURPRISES);
  dayTitleFindManyMock.mockImplementation(async ({ where }: { where: { stopId: { in: string[] } } }) =>
    DAY_TITLES.filter((t) => where.stopId.in.includes(t.stopId)),
  );
});

describe("journey page", () => {
  it("attributes the visit by the stored token, not the address segment", async () => {
    await run();
    expect(visitProviderSpy).toHaveBeenCalledWith(expect.objectContaining({ refKey: shareRefParam("stored-code") }));
  });

  it("mounts the recorder for the journey page", async () => {
    await run();
    expect(visitRecorderSpy).toHaveBeenCalledWith({
      token: "stored-code",
      refKey: shareRefParam("stored-code"),
      page: "journey",
    });
  });

  it("notFound for an unknown token, a dial that is off, and a dateless Trip", async () => {
    findShareLinkMock.mockResolvedValue(null);
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
    findShareLinkMock.mockResolvedValue(link({ includeJournal: false }));
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
    findShareLinkMock.mockResolvedValue(link({}, { startDate: null }));
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadShareJournalMock).not.toHaveBeenCalled();
  });

  it("loads the journal for arrived dates only", async () => {
    await run();
    expect(loadShareJournalMock).toHaveBeenCalledWith("t1", ["2020-12-06", "2020-12-07", "2020-12-08", "2020-12-09"]);
  });

  it("dial on, no entries: the empty state and the back link", async () => {
    await run();
    expect(screen.getByText("No photos yet.")).toBeInTheDocument();
    for (const back of screen.getAllByRole("link", { name: "Back to the trip" })) expect(back).toHaveAttribute("href", "/share/tok");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The whole journey");
    expect(screen.queryByText("Home again")).toBeNull();
  });

  it("a Trip that has not started has no days to read", async () => {
    findShareLinkMock.mockResolvedValue(link({}, { startDate: "2099-01-01", endDate: "2099-01-05" }));
    await run();
    expect(loadShareJournalMock).toHaveBeenCalledWith("t1", []);
    expect(screen.getByText("No photos yet.")).toBeInTheDocument();
  });

  describe("Day titles", () => {
    beforeEach(() => {
      loadShareStopsMock.mockResolvedValue(TWO_STOPS);
      loadShareJournalMock.mockResolvedValue([entry("2020-12-06"), entry("2020-12-09")]);
    });

    it("with daily plans shared, an opened photo's day carries its Day title", async () => {
      findShareLinkMock.mockResolvedValue(link({ includeDailyPlans: true }));
      await run();
      expect(loadSurpriseVisibilityMock).toHaveBeenCalledWith("t1", null);
      expect(openPhoto("2020-12-06")).toHaveTextContent("Sun 6 Dec · Old town walk");
      expect(openPhoto("2020-12-09")).toHaveTextContent("Wed 9 Dec · Secret spa");
    });

    it("never reads or shows a hidden Surprise Stop's Day titles", async () => {
      findShareLinkMock.mockResolvedValue(link({ includeDailyPlans: true }));
      loadSurpriseVisibilityMock.mockResolvedValue({ ...NO_SURPRISES, isEmpty: false, hiddenStopIds: ["s2"] });
      const { container } = await run();
      expect(dayTitleFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { stopId: { in: ["s1"] } } }));
      expect(openPhoto("2020-12-06")).toHaveTextContent("Sun 6 Dec · Old town walk");
      const salzburg = openPhoto("2020-12-09");
      expect(salzburg).toHaveTextContent("Wed 9 Dec");
      expect(salzburg).not.toHaveTextContent("Wed 9 Dec ·");
      expect(screen.getAllByRole("heading", { level: 2 })[1]).toHaveTextContent(/^Salzburg/);
      expect(container.textContent).not.toContain("Secret spa");
    });

    it("without daily plans shared, no Day title is read or shown", async () => {
      findShareLinkMock.mockResolvedValue(link({ includeDailyPlans: false }));
      const { container } = await run();
      expect(dayTitleFindManyMock).not.toHaveBeenCalled();
      expect(loadSurpriseVisibilityMock).not.toHaveBeenCalled();
      openPhoto("2020-12-06");
      expect(container.textContent).not.toContain("Old town walk");
    });
  });

  describe("contact sheet", () => {
    afterEach(() => vi.useRealTimers());

    it("during the trip: newest Stop first; on a hand-over day the bar names no Stop", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2020-12-08T15:00:00Z"));
      loadShareStopsMock.mockResolvedValue(TWO_STOPS);
      loadShareJournalMock.mockResolvedValue([entry("2020-12-06"), entry("2020-12-07"), entry("2020-12-08")]);
      const { container } = await run();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The journey so far");
      const h2s = screen.getAllByRole("heading", { level: 2 });
      expect(h2s[0]).toHaveTextContent(/^Salzburg/);
      expect(h2s[1]).toHaveTextContent(/^Munich.*2 photos$/);
      const munich = within(h2s[1].closest("section")!).getAllByRole("button");
      expect(munich.map((b) => b.id)).toEqual(["j-2020-12-07-1", "j-2020-12-06-1"]);
      const bar = container.querySelector("[data-sticky-top-bar]")!;
      expect(bar).not.toHaveTextContent("Now in");
      expect(within(bar as HTMLElement).getByRole("link", { name: "Back to the trip" })).toBeInTheDocument();
      expect(screen.queryByText("Home again")).toBeNull();
    });

    it("on a day strictly inside a Stop's stay the bar names it in its colour", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2020-12-07T12:00:00Z"));
      loadShareStopsMock.mockResolvedValue(TWO_STOPS);
      const { container } = await run();
      const bar = container.querySelector("[data-sticky-top-bar]")!;
      expect(bar).toHaveTextContent("Now in Munich");
      expect(bar.querySelector("span[aria-hidden].rounded-full")).toHaveClass("bg-hue-sky");
    });

    it("on a Stop's arrive date the bar names no Stop", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2020-12-06T12:00:00Z"));
      loadShareStopsMock.mockResolvedValue(TWO_STOPS);
      const { container } = await run();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The journey so far");
      expect(container.querySelector("[data-sticky-top-bar]")).not.toHaveTextContent("Now in");
    });

    it("on a Stop's depart date the bar names no Stop", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2020-12-08T09:00:00Z"));
      loadShareStopsMock.mockResolvedValue(STOPS);
      findShareLinkMock.mockResolvedValue(link({}, { endDate: "2020-12-10" }));
      const { container } = await run();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The journey so far");
      expect(container.querySelector("[data-sticky-top-bar]")).not.toHaveTextContent("Now in");
    });

    it("after the trip: from the start, no Stop in the bar, and Home again counts every Stop", async () => {
      const ROUGH = { ...TWO_STOPS[1], id: "s3", name: "Graz", country: "Austria", arriveDate: null, departDate: null, nights: 2, sortOrder: 2 };
      loadShareStopsMock.mockResolvedValue([{ ...TWO_STOPS[0], country: "Germany" }, TWO_STOPS[1], ROUGH]);
      loadShareJournalMock.mockResolvedValue([entry("2020-12-06"), entry("2020-12-08")]);
      const { container } = await run();
      expect(screen.getAllByRole("heading", { level: 2 }).slice(0, 2).map((h) => h.textContent?.match(/^[A-Za-z]+/)?.[0])).toEqual(["Munich", "Salzburg"]);
      expect(container.querySelector("[data-sticky-top-bar]")).not.toHaveTextContent("Now in");
      const closing = screen.getByRole("heading", { name: "Home again" }).closest("section")!;
      expect(closing).toHaveTextContent("3 nights · 3 stops · 2 countries");
      expect(within(closing).getByRole("link", { name: "Back to the trip" })).toHaveAttribute("href", "/share/tok");
    });

    it("one thumbnail per entry the loader returns, small for the grid and full size opened", async () => {
      loadShareJournalMock.mockResolvedValue([entry("2020-12-06"), entry("2020-12-07")]);
      const { container } = await run();
      expect(container.querySelectorAll("[id^='j-']")).toHaveLength(2);
      const t = document.getElementById("j-2020-12-06-1")!;
      expect(t.querySelector("img")).toHaveAttribute("src", "/share/tok/journal-photo/p-2020-12-06?size=sm");
      expect(within(openPhoto("2020-12-06")).getByRole("img", { name: "Photo from Sam" })).toHaveAttribute("src", "/share/tok/journal-photo/p-2020-12-06");
      expect(container.querySelector("a[target='_blank']")).toBeNull();
    });

    it("Who's going off: the author is still named (Journal entries are attributed by display name), the profile photo is not shown", async () => {
      loadShareJournalMock.mockResolvedValue([{ ...entry("2020-12-06"), author: { id: "u1", name: "Sam", image: "https://img/sam.png" } }]);
      await run();
      expect(screen.getByRole("button", { name: /^Open Sam’s photo from Sun 6 Dec/ })).toBeInTheDocument();
      const p = openPhoto("2020-12-06");
      expect(p).toHaveTextContent("Sam");
      expect(within(p).getByTestId("avatar")).toHaveAttribute("data-image", "");
    });

    it("author photos follow the Travellers dial: on shows the photo", async () => {
      findShareLinkMock.mockResolvedValue(link({ showTravellers: true }));
      loadShareJournalMock.mockResolvedValue([{ ...entry("2020-12-06"), author: { id: "u1", name: "Sam", image: "https://img/sam.png" } }]);
      await run();
      expect(within(openPhoto("2020-12-06")).getByTestId("avatar")).toHaveAttribute("data-image", "https://img/sam.png");
    });
  });

  it("metadata is the Trip's name, noindex", async () => {
    expect(await generateMetadata({ params: Promise.resolve({ token: "tok" }) })).toMatchObject({
      title: { absolute: "EU Christmas" },
      robots: { index: false, follow: false },
    });
  });

  it("metadata for an unknown token is the generic title, noindex", async () => {
    findShareLinkMock.mockResolvedValue(null);
    expect(await generateMetadata({ params: Promise.resolve({ token: "nope" }) })).toMatchObject({
      title: { absolute: "Shared itinerary" },
      robots: { index: false, follow: false },
    });
  });
});

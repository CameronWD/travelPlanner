import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { findShareLinkMock, loadShareStopsMock, loadShareJournalMock } = vi.hoisted(() => ({
  findShareLinkMock: vi.fn(),
  loadShareStopsMock: vi.fn(),
  loadShareJournalMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: {} }));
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
vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string } }) => <span>{traveller.name}</span>,
}));

import JourneyPage, { generateMetadata } from "./page";

const STOPS = [
  { id: "s1", name: "Munich", country: null, placeId: null, lat: 1, lng: 1, timezone: "Europe/Berlin", arriveDate: "2020-12-06", departDate: "2020-12-08", nights: 2, sortOrder: 0 },
];
const link = (over: Record<string, unknown> = {}, trip: Record<string, unknown> = {}) => ({
  includeJournal: true,
  showTravellers: false,
  trip: { id: "t1", name: "EU Christmas", startDate: "2020-12-06", endDate: "2020-12-09", homeTimezone: null, ...trip },
  ...over,
});
const run = async () => render(await JourneyPage({ params: Promise.resolve({ token: "tok" }) }));

beforeEach(() => {
  vi.clearAllMocks();
  findShareLinkMock.mockResolvedValue(link());
  loadShareStopsMock.mockResolvedValue(STOPS);
  loadShareJournalMock.mockResolvedValue({ entries: [], photos: [] });
});

describe("journey page", () => {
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
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the trip" })).toHaveAttribute("href", "/share/tok");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The whole journey");
  });

  it("a Trip that has not started has no days to read", async () => {
    findShareLinkMock.mockResolvedValue(link({}, { startDate: "2099-01-01", endDate: "2099-01-05" }));
    await run();
    expect(loadShareJournalMock).toHaveBeenCalledWith("t1", []);
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps, ReactElement } from "react";
import type { CardView } from "@/components/wrapped/card-view";
import { WrappedPlayerContext } from "@/components/wrapped/player-context";
import type { WrappedInput } from "@/lib/wrapped/types";

const { findLink, loadStops, loadInput, player, recorder, today } = vi.hoisted(() => ({
  findLink: vi.fn(),
  loadStops: vi.fn(),
  loadInput: vi.fn(),
  player: vi.fn(),
  recorder: vi.fn(),
  today: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/share/lookup", () => ({ findShareLink: findLink, loadShareStops: loadStops }));
vi.mock("@/lib/tz", async (orig) => ({ ...(await orig<typeof import("@/lib/tz")>()), todayISOInZone: today }));
vi.mock("@/lib/wrapped/share-loader", () => ({ loadShareWrappedInput: loadInput }));
vi.mock("@/components/share-visits/share-visit-recorder", () => ({
  ShareVisitRecorder: (props: unknown) => {
    recorder(props);
    return null;
  },
}));
vi.mock("../share-visit", () => ({ ShareRefresh: () => <div data-testid="share-refresh" /> }));
vi.mock("@/components/wrapped/wrapped-player", () => ({
  WrappedPlayer: (props: PlayerProps) => {
    player(props);
    return <div data-testid="player" />;
  },
}));

import WrappedPage, { dynamic, generateMetadata } from "./page";
import { shareRefParam } from "@/lib/share/ref";

type Slide = ReactElement<ComponentProps<typeof CardView>>;
type PlayerProps = { slides: Slide[]; closeHref: string; readOnly?: boolean };

const params = Promise.resolve({ token: "eu-christmas-tok" });
const page = () => WrappedPage({ params });

const link = (over: Record<string, unknown> = {}, trip: Record<string, unknown> = {}) => ({
  token: "tok",
  includeJournal: true,
  includeTransport: true,
  includeDailyPlans: true,
  showTravellers: false,
  trip: { id: "t1", name: "EU Christmas", startDate: "2026-12-01", endDate: "2026-12-25", homeTimezone: null, wrappedAt: new Date("2026-12-26T09:00:00Z"), ...trip },
  ...over,
});

const input: WrappedInput = {
  audience: "share",
  trip: { name: "EU Christmas", startDate: "2026-12-01", endDate: "2026-12-25", homeName: null },
  people: [{ id: "sam", name: "Sam", initial: "S" }],
  stops: [],
  legs: null,
  journal: [
    { date: "2026-12-02", authorId: "sam", caption: "Snow", photo: { url: "/share/tok/journal-photo/p1", smallUrl: "/share/tok/journal-photo/p1?size=sm" } },
  ],
  snacks: [],
  items: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  findLink.mockResolvedValue(link());
  loadStops.mockResolvedValue([]);
  today.mockReturnValue("2026-12-26");
  loadInput.mockResolvedValue(input);
});

describe("Trip wrapped on a Share link", () => {
  it.each([
    ["an unknown link", null],
    ["a link that does not share the Journal", link({ includeJournal: false })],
    ["a Trip nobody has wrapped", link({}, { wrappedAt: null })],
    ["a Trip with no start date", link({}, { startDate: null })],
    ["a Trip with no end date", link({}, { endDate: null })],
  ])("is not found for %s, and reads nothing", async (_, found) => {
    findLink.mockResolvedValue(found);
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadInput).not.toHaveBeenCalled();
  });

  it.each(["2026-11-30", "2026-12-10", "2026-12-25"])("is not found on %s, before the Trip is over", async (day) => {
    today.mockReturnValue(day);
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadInput).not.toHaveBeenCalled();
  });

  it("takes today from the last Stop's own zone", async () => {
    loadStops.mockResolvedValue([
      { id: "s1", name: "Auckland", timezone: "Pacific/Auckland", arriveDate: "2026-12-01", departDate: "2026-12-25", sortOrder: 0 },
    ]);
    await page();
    expect(today).toHaveBeenCalledWith("Pacific/Auckland");
  });

  it("is not found when there is nothing to look back on", async () => {
    loadInput.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("plays a Past Trip read-only and light, leaving to the link's front page", async () => {
    render(await page());
    expect(screen.getByTestId("player").closest("[data-theme='light']")).toHaveClass("light");
    const { slides, closeHref, readOnly } = player.mock.calls[0][0] as PlayerProps;
    expect(readOnly).toBe(true);
    expect(closeHref).toBe("/share/eu-christmas-tok");
    expect(slides.map((s) => s.props.card.key)).toEqual(["opening", "route", "closing"]);
    expect(loadInput).toHaveBeenCalledWith(link());
  });

  it("records the open by the stored token, as the wrapped page", async () => {
    render(await page());
    expect(recorder).toHaveBeenCalledWith({ token: "tok", refKey: shareRefParam("tok"), page: "wrapped" });
  });

  it("re-checks the link when a tab left open is looked at again", async () => {
    render(await page());
    expect(screen.getByTestId("share-refresh")).toBeInTheDocument();
  });

  it("closes with the link's Journal page and the landing page", async () => {
    render(await page());
    const { slides } = player.mock.calls[0][0] as PlayerProps;
    render(
      <WrappedPlayerContext.Provider value={{ index: 2, total: 3, readOnly: true, goTo: vi.fn(), close: vi.fn() }}>
        {slides.at(-1)}
      </WrappedPlayerContext.Provider>,
    );
    expect(screen.getByRole("link", { name: /^See / })).toHaveAttribute("href", "/share/eu-christmas-tok/journey");
    expect(screen.getByRole("link", { name: "Made with Teepee" })).toHaveAttribute("href", `/?ref=share&t=${shareRefParam("tok")}`);
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send to family" })).toBeNull();
  });

  it("is made per request, titled with the Trip and kept out of search", async () => {
    expect(dynamic).toBe("force-dynamic");
    expect(await generateMetadata({ params })).toEqual({
      title: { absolute: "EU Christmas" },
      robots: { index: false, follow: false },
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactElement } from "react";
import type { CardView } from "@/components/wrapped/card-view";
import { WrappedPlayerContext } from "@/components/wrapped/player-context";
import type { WrappedInput } from "@/lib/wrapped/types";

const { access, shell, loadInput, shareLinks, player, today } = vi.hoisted(() => ({
  access: vi.fn(),
  shell: vi.fn(),
  loadInput: vi.fn(),
  shareLinks: vi.fn(),
  player: vi.fn(),
  today: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/guards", () => ({ requireTripAccess: access }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: shell }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async () => "xmas" }));
vi.mock("@/lib/trip-today", () => ({ tripTodayISO: today }));
vi.mock("@/lib/wrapped/loader", () => ({ loadWrappedInput: loadInput }));
// On the server shareUrl() has no origin to add.
vi.mock("@/lib/share/share-url", () => ({ shareUrl: (_name: string, token: string) => `/share/${token}` }));
vi.mock("@/lib/db", () => ({ db: { shareLink: { findMany: shareLinks } } }));
vi.mock("@/components/wrapped/wrapped-player", () => ({
  WrappedPlayer: (props: PlayerProps) => {
    player(props);
    return <div data-testid="player" />;
  },
}));

import WrappedPage, { generateMetadata } from "./page";

type Slide = ReactElement<ComponentProps<typeof CardView>>;
type PlayerProps = { slides: Slide[]; closeHref: string };

const params = Promise.resolve({ tripId: "t1" });
const page = () => WrappedPage({ params });

const input: WrappedInput = {
  audience: "traveller",
  trip: { name: "Christmas markets", startDate: "2026-12-01", endDate: "2026-12-25", homeName: null },
  people: [{ id: "sam", name: "Sam", initial: "S" }],
  stops: [],
  legs: [],
  journal: [],
  snacks: [],
  items: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  access.mockResolvedValue({ user: { id: "sam" } });
  shell.mockResolvedValue({
    name: "Christmas markets", startDate: "2026-12-01", endDate: "2026-12-25", homeTimezone: null, stops: [],
    wrappedAt: new Date("2026-12-26T09:00:00Z"),
  });
  today.mockReturnValue("2026-12-26");
  loadInput.mockResolvedValue(input);
  shareLinks.mockResolvedValue([]);
});

describe("Trip wrapped page", () => {
  it("sends a Travelling Trip to its Home without loading anything", async () => {
    today.mockReturnValue("2026-12-25");
    await expect(page()).rejects.toThrow("redirect /trips/xmas");
    expect(loadInput).not.toHaveBeenCalled();
  });

  it("sends a Past Trip nobody has wrapped to its Home without loading anything", async () => {
    shell.mockResolvedValue({ ...(await shell()), wrappedAt: null });
    await expect(page()).rejects.toThrow("redirect /trips/xmas");
    expect(loadInput).not.toHaveBeenCalled();
    expect(shareLinks).not.toHaveBeenCalled();
  });

  it("goes Home when there is nothing to look back on", async () => {
    loadInput.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("redirect /trips/xmas");
  });

  it("renders the player with one slide per card", async () => {
    render(await page());
    expect(screen.getByTestId("player")).toBeTruthy();
    const { slides, closeHref } = player.mock.calls[0][0] as PlayerProps;
    expect(slides.map((s) => s.props.card.key)).toEqual(["opening", "route", "closing"]);
    expect(closeHref).toBe("/trips/xmas");
    expect(loadInput).toHaveBeenCalledWith("t1", "sam");
  });

  it("hands the closing card the Journal-sharing link's wrapped address", async () => {
    shareLinks.mockResolvedValue([{ label: "Family", token: "tok123" }]);
    render(await page());
    expect(shareLinks.mock.calls[0][0].where).toEqual({ tripId: "t1", includeJournal: true });
    const { slides } = player.mock.calls[0][0] as PlayerProps;
    const { closing } = slides.at(-1)!.props;
    if (closing.kind !== "traveller") throw new Error("expected the Traveller closing");
    expect(closing.links).toHaveLength(1);
    expect(closing.links[0].label).toBe("Family");
    expect(closing.links[0].url).toBe("/share/tok123/wrapped");
    expect(closing.settingsHref).toBe("/trips/xmas/settings#sharing");
  });

  it("copies a whole address, not a bare path, where there is no share sheet", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    shareLinks.mockResolvedValue([{ label: "Family", token: "tok123" }]);
    render(await page());
    const { slides } = player.mock.calls[0][0] as PlayerProps;
    render(
      <WrappedPlayerContext.Provider value={{ index: 2, total: 3, readOnly: false, goTo: vi.fn(), close: vi.fn() }}>
        {slides.at(-1)}
      </WrappedPlayerContext.Provider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Send to family" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/share/tok123/wrapped`));
    vi.unstubAllGlobals();
  });

  it("is titled with the Trip and kept out of search, behind the same access check", async () => {
    expect(await generateMetadata({ params })).toEqual({
      title: "Trip wrapped · Christmas markets",
      robots: { index: false, follow: false },
    });
    expect(access).toHaveBeenCalledWith("t1");
  });
});

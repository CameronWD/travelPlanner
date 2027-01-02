import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { dismissToast } from "@/components/ui/use-toast";
import * as toasts from "@/components/ui/use-toast";
import type { Polaroid, WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { WrappedPlayerContext, type WrappedPlayer } from "../player-context";
import { ClosingCard, type ClosingActions } from "./closing-card";
import { gridColumns, gridLayout, JournalCard } from "./journal-card";
import { NumbersCard } from "./numbers-card";
import { OpeningCard } from "./opening-card";
import { RouteCard } from "./route-card";
import { SameDayCard } from "./same-day-card";

const TRIP = "EU Christmas 2026";
const people: WrappedPerson[] = [
  { id: "a", name: "Sam", initial: "S" },
  { id: "b", name: "Alex", initial: "A" },
];
const photo = { url: "/big.jpg", smallUrl: "/small.jpg" };
const polaroid: Polaroid = { photo, tone: "sky", caption: null, alt: "Sam, 1 December" };

function show(ui: React.ReactNode) {
  const player: WrappedPlayer = { index: 0, total: 8, readOnly: false, goTo: vi.fn(), close: vi.fn() };
  const view = render(<WrappedPlayerContext.Provider value={player}>{ui}</WrappedPlayerContext.Provider>);
  return { player, ...view };
}

const opening: Extract<WrappedCard, { key: "opening" }> = {
  key: "opening",
  tone: "coral",
  title: TRIP,
  byline: "Sam & Alex · Tue 1 – Fri 25 December",
  line: "24 nights and 7 Stops.",
  photos: Array.from({ length: 12 }, () => polaroid),
  fallbackTones: ["sky", "sun", "leaf"],
};

const closing: Extract<WrappedCard, { key: "closing" }> = {
  key: "closing",
  tone: "ink",
  line: "The last photo each of you took.",
  polaroids: [
    { ...polaroid, caption: "Sam · Fri 25 Dec" },
    { ...polaroid, caption: "Alex · Fri 25 Dec" },
  ],
  photoCount: 41,
};

const link = { label: "Family", url: "https://teepee.test/share/eu-abc/wrapped" };

function showClosing(actions: ClosingActions) {
  return show(<ClosingCard card={closing} tripName={TRIP} people={people} actions={actions} />);
}

const share = vi.fn();
const writeText = vi.fn();

beforeEach(() => {
  share.mockReset().mockResolvedValue(undefined);
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
  dismissToast();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("OpeningCard", () => {
  it("shows the title, byline, line and 12 tiles", () => {
    const { container } = show(<OpeningCard card={opening} tripName={TRIP} people={people} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(TRIP);
    expect(screen.getByText(opening.byline)).toBeInTheDocument();
    expect(screen.getByText(opening.line)).toHaveClass("tw-clamp3");
    expect(screen.getByText("TRIP WRAPPED")).toBeInTheDocument();
    expect(screen.getByText("Tap to start")).toBeInTheDocument();
    expect(container.querySelectorAll(".tw-photos img")).toHaveLength(12);
  });

  it("falls back to Stop-tone tiles without photos", () => {
    const { container } = show(<OpeningCard card={{ ...opening, photos: [] }} tripName={TRIP} people={people} />);
    const tiles = [...container.querySelectorAll<HTMLElement>(".tw-photos .ph")];
    expect(tiles.map((t) => t.style.getPropertyValue("--tint"))).toEqual(["var(--sky-t)", "var(--sun-t)", "var(--leaf-t)"]);
    expect(container.querySelector("img")).toBeNull();
  });

  it("truncates a long Trip name", () => {
    const long = "A".repeat(60);
    show(<OpeningCard card={{ ...opening, title: long }} tripName={long} people={people} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("tw-name");
  });
});

describe("RouteCard", () => {
  it("shows each Stop with nights and each leg", () => {
    const { container } = show(
      <RouteCard
        card={{
          key: "route",
          tone: "cream",
          rows: [
            { kind: "stop", name: "London", nights: 3, tone: "sky", photo },
            { kind: "leg", label: "Train · 460 km" },
            { kind: "stop", name: "Paris", nights: 1, tone: "sun", photo: null },
          ],
          modeLine: "1 train",
        }}
        tripName={TRIP}
        people={people}
      />,
    );
    expect(screen.getByText("London")).toHaveClass("tw-name");
    expect(screen.getByText("Paris")).toBeInTheDocument();
    expect(screen.getByText("3 nights")).toBeInTheDocument();
    expect(screen.getByText("1 night")).toBeInTheDocument();
    expect(screen.getByText("Train · 460 km")).toHaveClass("tw-leg");
    expect(screen.getByText("1 train")).toBeInTheDocument();
    expect(container.querySelector("ul.tw-route__list")).toHaveAttribute("data-wrapped-scroll");
    const tilts = [...container.querySelectorAll<HTMLElement>(".tw-stop__pol")].map((p) => p.style.getPropertyValue("--r"));
    expect(tilts).toEqual(["-3deg", "2deg"]);
  });
});

describe("RouteCard more tag", () => {
  it("counts the Stops below the fold and hides at the end", () => {
    const names = ["London", "Paris", "Munich", "Vienna"];
    const { container } = show(
      <RouteCard
        card={{
          key: "route",
          tone: "cream",
          rows: names.map((name) => ({ kind: "stop" as const, name, nights: 2, tone: "sky" as const, photo: null })),
          modeLine: null,
        }}
        tripName={TRIP}
        people={people}
      />,
    );
    const list = container.querySelector<HTMLElement>(".tw-route__list")!;
    const size = (el: Element, props: Record<string, number>) => {
      for (const [key, value] of Object.entries(props)) Object.defineProperty(el, key, { value, configurable: true });
    };
    size(list, { clientHeight: 100, offsetTop: 0 });
    container.querySelectorAll(".tw-stop").forEach((row, i) => size(row, { offsetTop: i * 50, offsetHeight: 50 }));
    fireEvent.scroll(list);
    expect(screen.getByText("2 more Stops ↓")).toHaveClass("tw-route__more");
    list.scrollTop = 100;
    fireEvent.scroll(list);
    expect(container.querySelector(".tw-route__more")).toBeNull();
  });
});

describe("NumbersCard", () => {
  const numbers: Extract<WrappedCard, { key: "numbers" }> = {
    key: "numbers",
    tone: "cream",
    total: "35,300 km",
    earthLine: "88% of the way round the Earth. Mostly sitting down.",
    earthPct: 88,
    homeName: "Gold Coast",
    tiles: [
      { big: "≈41 h", label: "in the air", small: "2 flights, 32,600 km", tone: "sky" },
      { big: "0", label: "cars", small: "not one", tone: "white" },
    ],
    footnote: "Times marked ≈ are estimates from distance and type of travel.",
  };

  it("lets tile figures wrap", () => {
    show(<NumbersCard card={numbers} tripName={TRIP} people={people} />);
    expect(screen.getByText("2 flights, 32,600 km")).not.toHaveClass("tw-name");
  });

  it("shows the total, tiles, bar and footnote", () => {
    const { container } = show(<NumbersCard card={numbers} tripName={TRIP} people={people} />);
    expect(screen.getByText("35,300 km")).toBeInTheDocument();
    for (const tile of numbers.tiles) {
      expect(screen.getByText(tile.big)).toBeInTheDocument();
      expect(screen.getByText(tile.label)).toBeInTheDocument();
      expect(screen.getByText(tile.small)).toBeInTheDocument();
    }
    expect(screen.getByText(numbers.footnote!)).toBeInTheDocument();
    expect(screen.getByText("Gold Coast")).toBeInTheDocument();
    expect(screen.getByText("Once round the Earth")).toBeInTheDocument();
    expect(container.querySelector<HTMLElement>(".tw-track")!.style.getPropertyValue("--p")).toBe("88%");
    expect(container.querySelector(".tw-track__pin")).not.toBeNull();
  });

  it("leaves out the footnote, Home label and pin when not given, keeping the scale", () => {
    const { container } = show(
      <NumbersCard card={{ ...numbers, footnote: null, homeName: null }} tripName={TRIP} people={people} />,
    );
    expect(screen.queryByText(numbers.footnote!)).toBeNull();
    expect(screen.queryByText("Gold Coast")).toBeNull();
    expect(screen.getByText("Once round the Earth")).toHaveStyle({ marginLeft: "auto" });
    expect(container.querySelector(".tw-track__pin")).toBeNull();
    expect(container.querySelector(".tw-track__fill")).not.toBeNull();
  });
});

describe("JournalCard", () => {
  it("shows every photo as a tile, the Stop legend and the foot", () => {
    const { container } = show(
      <JournalCard
        card={{
          key: "journal",
          tone: "ink",
          photos: Array.from({ length: 9 }, () => polaroid),
          legend: [{ name: "London", tone: "sky" }],
          foot: "9 photos over 5 days.",
        }}
        tripName={TRIP}
        people={people}
      />,
    );
    expect(container.querySelectorAll(".tw-photos img")).toHaveLength(9);
    expect(container.querySelectorAll(".tw-body button, .tw-body a")).toHaveLength(0);
    expect(screen.getByText("London")).toBeInTheDocument();
    expect(screen.getByText("9 photos over 5 days.")).toBeInTheDocument();
  });

  it.each([
    [300, 130, "The Journal, start to finish."],
    [41, 41, "Every photo, start to finish."],
  ])("with %i photos shows %i and says so honestly", (count, shown, headline) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(346);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(506);
    vi.stubGlobal("ResizeObserver", class {
      constructor(private measure: () => void) {}
      observe() { this.measure(); }
      disconnect() {}
    });
    const { container } = show(
      <JournalCard
        card={{ key: "journal", tone: "ink", photos: Array.from({ length: count }, () => polaroid), legend: [], foot: `${count} photos over 24 days.` }}
        tripName={TRIP}
        people={people}
      />,
    );
    expect(container.querySelectorAll(".tw-photos img")).toHaveLength(shown);
    expect(screen.getByRole("heading")).toHaveTextContent(headline);
    expect(screen.getByText(`${count} photos over 24 days.`)).toBeInTheDocument();
  });

  it("adds columns until the rows fit", () => {
    expect(gridColumns(42, 354, 600, 6)).toBe(6);
    expect(gridColumns(200, 354, 400, 6)).toBeGreaterThan(6);
    const columns = gridColumns(200, 354, 400, 6);
    const tile = (354 - (columns - 1) * 6) / columns;
    const rows = Math.ceil(200 / columns);
    expect(rows * tile + (rows - 1) * 6).toBeLessThanOrEqual(400);
  });

  it("keeps 6 columns with nothing measured, and stops at one row", () => {
    expect(gridColumns(200, 0, 0, 6)).toBe(6);
    expect(gridColumns(20, 354, 1, 6)).toBe(20);
  });

  it("stops shrinking tiles at 28px and shows as many as fit", () => {
    expect(gridLayout(41, 346, 470, 6)).toEqual({ columns: 6, shown: 41 });
    expect(gridLayout(70, 346, 470, 6)).toEqual({ columns: 8, shown: 70 });
    expect(gridLayout(300, 346, 470, 6)).toEqual({ columns: 10, shown: 130 });
    expect(gridLayout(300, 0, 0, 6)).toEqual({ columns: 6, shown: 300 });
  });
});

describe("SameDayCard", () => {
  it("clamps each caption beside its avatar", () => {
    const { container } = show(
      <SameDayCard
        card={{
          key: "same-day",
          tone: "teal",
          heading: "Thursday 17 December, Vienna",
          views: [
            { person: people[0], photo, caption: "The Riesenrad at dusk." },
            { person: people[1], photo, caption: "Cafe Sperl again." },
          ],
          foot: "The day you both wrote the most.",
        }}
        tripName={TRIP}
        people={people}
      />,
    );
    expect(screen.getByText("“The Riesenrad at dusk.”")).toHaveClass("tw-clamp3");
    expect(screen.getByText("“Cafe Sperl again.”")).toHaveClass("tw-clamp3");
    expect(screen.getByText("Thursday 17 December, Vienna")).toBeInTheDocument();
    expect(container.querySelectorAll(".tw-fan figure")).toHaveLength(2);
    expect(container.querySelector(".tw-body .tw-av--b")).toHaveTextContent("A");
  });
});

describe("ClosingCard", () => {
  const traveller = (links: { label: string; url: string }[]): ClosingActions => ({
    kind: "traveller",
    links,
    settingsHref: "/trips/t1/settings#sharing",
  });
  const press = async (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

  it("shares the only link straight away", async () => {
    showClosing(traveller([link]));
    await press("Send to family");
    expect(share).toHaveBeenCalledWith({ url: link.url, title: TRIP });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("copies and says so where sharing is missing", async () => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    const toast = vi.spyOn(toasts, "toast");
    showClosing(traveller([link]));
    await press("Send to family");
    expect(writeText).toHaveBeenCalledWith(link.url);
    expect(toast).toHaveBeenCalledWith({ title: "Link copied" });
  });

  it("does not copy when the share sheet is dismissed", async () => {
    share.mockRejectedValue(new DOMException("no", "AbortError"));
    showClosing(traveller([link]));
    await press("Send to family");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("opens the sheet with the setup link when no link shows the Journal", async () => {
    showClosing(traveller([]));
    await press("Send to family");
    expect(share).not.toHaveBeenCalled();
    expect(screen.getByText("No Share link shows the Journal yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set up a Share link" })).toHaveAttribute("href", "/trips/t1/settings#sharing");
  });

  it("lists several links by label and shares the picked one", async () => {
    const other = { label: "Friends", url: "https://teepee.test/share/eu-def/wrapped" };
    showClosing(traveller([link, other]));
    await press("Send to family");
    await press("Friends");
    expect(share).toHaveBeenCalledWith({ url: other.url });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives focus back to the button when the sheet closes", async () => {
    showClosing(traveller([]));
    const button = screen.getByRole("button", { name: "Send to family" });
    button.focus();
    await press("Send to family");
    expect(button).not.toHaveFocus();
    await press("Close");
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(button).toHaveFocus();
  });

  it("keeps the sheet open when the copy fails", async () => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    writeText.mockRejectedValue(new Error("denied"));
    showClosing(traveller([link, { label: "Friends", url: "https://teepee.test/share/eu-def/wrapped" }]));
    await press("Send to family");
    await press("Friends");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it.each([0, 1, 3])("shows %i polaroids", (count) => {
    const { container } = show(
      <ClosingCard
        card={{ ...closing, polaroids: Array.from({ length: count }, () => closing.polaroids[0]) }}
        tripName={TRIP}
        people={people}
        actions={traveller([link])}
      />,
    );
    expect(container.querySelectorAll(".tw-fan figure")).toHaveLength(count);
    expect(screen.getByRole("button", { name: "Send to family" })).toBeInTheDocument();
  });

  it("leaves out a null line", () => {
    show(<ClosingCard card={{ ...closing, line: null }} tripName={TRIP} people={people} actions={traveller([link])} />);
    expect(screen.queryByText(closing.line!)).toBeNull();
  });

  it("watches again from the first card", async () => {
    const { player } = showClosing(traveller([link]));
    await press("Watch again");
    expect(player.goTo).toHaveBeenCalledWith(0);
  });

  it("offers the Journal and Teepee on a Share link", () => {
    showClosing({ kind: "share", journalHref: "/share/x/journal", homeHref: "/" });
    expect(screen.getByRole("link", { name: "See all 41 Journal photos" })).toHaveAttribute("href", "/share/x/journal");
    expect(screen.getByRole("link", { name: "Made with Teepee" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("Send to family")).toBeNull();
    expect(screen.queryByText("Watch again")).toBeNull();
  });

  it("says visits are counted, with the Privacy link, on a Share link", () => {
    showClosing({ kind: "share", journalHref: "/share/x/journal", homeHref: "/" });
    expect(screen.getByText("Teepee counts visits to this page.", { exact: false })).toHaveClass("tw-small");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  it("gives the Privacy link the card's own colour, underlined", () => {
    showClosing({ kind: "share", journalHref: "/share/x/journal", homeHref: "/" });
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveClass("text-inherit", "underline");
  });

  it("leaves out the Journal link when the Share link has no Journal photo", () => {
    show(
      <ClosingCard
        card={{ ...closing, line: null, polaroids: [], photoCount: 0 }}
        tripName={TRIP}
        people={people}
        actions={{ kind: "share", journalHref: "/share/x/journal", homeHref: "/" }}
      />,
    );
    expect(screen.queryByRole("link", { name: /^See all/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Made with Teepee" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy" })).toBeInTheDocument();
  });

  it("says nothing about visit counting to a Traveller", () => {
    showClosing(traveller([link]));
    expect(screen.queryByText("Teepee counts visits to this page.", { exact: false })).toBeNull();
    expect(screen.queryByRole("link", { name: "Privacy" })).toBeNull();
  });
});

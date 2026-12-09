import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from "vitest";
import { render, screen, within, waitFor, act, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMatchMedia } from "@/test/setup";

const { scrollToId } = vi.hoisted(() => ({ scrollToId: vi.fn() }));
vi.mock("@/lib/scroll-to", async (orig) => ({ ...(await orig<typeof import("@/lib/scroll-to")>()), scrollToId }));

vi.mock("./viewer-time", () => ({ ViewerArrival: ({ instant }: { instant: string }) => <i data-testid="viewer-arrival">{instant}</i> }));

import { DayByDay, stopThumbs, type DayByDayStop } from "./day-by-day";
import { foldVariants } from "./day-by-day-client";
import type { ShareLeg } from "./share-leg";
import type { JournalCard } from "./journal-polaroids";
import { MotionProvider } from "@/components/ui/motion-provider";
import { stubPendingImages } from "@/test/helpers/pending-images";

const stack = (leg: ShareLeg) => ({ legs: [leg], changeovers: [null] });
const row = (title: string) => ({ key: title, time: "10:00", title, sub: null, kind: "item" as const, category: "SIGHTSEEING", mode: null });
const stops: DayByDayStop[] = [
  { id: "lon", name: "London", summary: "Ritz +1 · 3 plans", number: 1, sortOrder: 0, arriveDate: "2026-12-05", departDate: "2026-12-10", nights: 5, status: "past",
    days: [{ dateISO: "2026-12-05", isToday: false, title: null, rows: [row("Borough Market")], polaroids: [] }],
    thumbs: [],
    legAfter: stack({ mode: "TRAIN", label: "Train to Paris", when: "Thu 10 Dec · St Pancras 09:31 → Gare du Nord 12:47", number: null, arrivesAt: "2026-12-10T11:47:00.000Z", arrivesLocal: "2026-12-10 12:47" }) },
  { id: "par", name: "Paris", summary: null, number: 2, sortOrder: 1, arriveDate: "2026-12-10", departDate: "2026-12-15", nights: 5, status: "current",
    days: [
      { dateISO: "2026-12-11", isToday: false, title: null, rows: [row("Louvre")], polaroids: [] },
      { dateISO: "2026-12-12", isToday: true, title: "Versailles day", rows: [row("Palace + gardens")], polaroids: [] },
    ],
    thumbs: [],
    legAfter: null },
];

stubPendingImages();

describe("DayByDay (SHARE.md §7)", () => {
  beforeEach(() => scrollToId.mockClear());

  it("draws a leg as the Plan's card on the connector line, with the sun marker, and adds nothing without Home legs", () => {
    const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
    const rows = container.querySelectorAll("[data-share-leg]");
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector("[data-connector]")).not.toBeNull();
    expect(rows[0].querySelector("[data-station-dot]")!.className).toContain("bg-sun");
    const card = rows[0].querySelector("[data-travel-row]") as HTMLElement;
    expect(card.tagName).toBe("DIV");
    expect(card).toHaveTextContent("Train to Paris");
    expect(card).toHaveTextContent("St Pancras 09:31 → Gare du Nord 12:47");
  });

  it("lets the last Stop touch a Home-back leg, and gap it otherwise", () => {
    const back = stack({ mode: "FLIGHT" as const, label: "Flight home", when: "x", number: null, arrivesAt: null, arrivesLocal: null });
    const withBack = render(<DayByDay stops={stops} initialOpenId="par" homeBack={back} />);
    expect(withBack.container.querySelector("[data-share-stop='par']")!.className).not.toMatch(/mb-3/);
    withBack.unmount();
    const without = render(<DayByDay stops={stops} initialOpenId="par" />);
    expect(without.container.querySelector("[data-share-stop='par']")!.className).not.toMatch(/mb-3/);
  });

  it("gives a Stop its gap only when no leg follows it and it is not last", () => {
    const { container } = render(<DayByDay stops={[{ ...stops[0], legAfter: null }, stops[1]]} initialOpenId="par" />);
    expect(container.querySelector("[data-share-stop='lon']")!.className).toMatch(/mb-3/);
  });

  it("adds the viewer's arrival only to a leg that has an arrival time", () => {
    const homeOut = stack({ mode: "FLIGHT" as const, label: "Flight to London", when: "Fri 4 Dec", number: null, arrivesAt: null, arrivesLocal: null });
    render(<DayByDay stops={stops} initialOpenId="par" homeOut={homeOut} />);
    expect(screen.getAllByTestId("viewer-arrival")).toHaveLength(1);
  });

  it("lists the Home legs above the first Stop and below the last", () => {
    const homeOut = stack({ mode: "FLIGHT" as const, label: "Flight to London", when: "Fri 4 Dec · QF 1", number: null, arrivesAt: null, arrivesLocal: null });
    const homeBack = stack({ mode: "FLIGHT" as const, label: "Flight home", when: "Tue 15 Dec · QF 2", number: null, arrivesAt: null, arrivesLocal: null });
    const { container } = render(<DayByDay stops={stops} initialOpenId="par" homeOut={homeOut} homeBack={homeBack} />);
    const rows = Array.from(container.querySelectorAll("[data-share-leg]"));
    expect(rows).toHaveLength(3);
    const first = container.querySelector("[data-share-stop='lon']") as HTMLElement;
    const last = container.querySelector("[data-share-stop='par']") as HTMLElement;
    expect(rows[0]).toHaveTextContent("Flight to London");
    expect(rows[0].compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rows[2]).toHaveTextContent("Flight home");
    expect(rows[2].compareDocumentPosition(last) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("opens the initial stop with its head band and day rows; others are folded", () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    expect(screen.getByRole("heading", { name: "The route" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Day by day" })).not.toBeInTheDocument();
    expect(screen.getAllByTestId("share-day")).toHaveLength(2);
    expect(screen.getByText("Versailles day")).toBeInTheDocument();
    expect(screen.queryByText("Borough Market")).not.toBeInTheDocument();
  });

  it("a closed card shows its number in the Stop's colour, summary, dates and nights chip", () => {
    const { container } = render(<DayByDay stops={[{ ...stops[0], status: "future" }, stops[1]]} initialOpenId="par" />);
    const folded = container.querySelector("[data-stop-folded='lon']") as HTMLElement;
    const marker = within(folded).getByText("1");
    expect(marker.className).toMatch(/rounded-full/);
    expect(marker.className).toMatch(/size-7/);
    expect(marker.className).toMatch(/bg-hue-/);
    expect(within(folded).getByText("Ritz +1 · 3 plans")).toBeInTheDocument();
    expect(within(folded).getByText("5 nights").className).toMatch(/bg-hue-/);
    expect(within(folded).getAllByText(/5–10 Dec/).length).toBeGreaterThan(0);
  });

  it("a closed card with no summary draws no summary line", () => {
    const { container } = render(<DayByDay stops={[stops[0], { ...stops[1], status: "future" }]} initialOpenId="lon" />);
    const folded = container.querySelector("[data-stop-folded='par']") as HTMLElement;
    expect(folded.querySelector("[data-stop-summary]")).toBeNull();
  });

  it("a folded Stop's name wraps at words only, never mid-word, and keeps its nights chip", () => {
    const long = "Santa Maria della Salute";
    const { container } = render(<DayByDay stops={[{ ...stops[0], name: long, status: "future" }, stops[1]]} initialOpenId="par" />);
    const folded = container.querySelector("[data-stop-folded='lon']") as HTMLElement;
    const name = within(folded).getByText(long);
    const tokens = name.className.split(/\s+/);
    for (const banned of ["truncate", "break-words", "break-all", "[overflow-wrap:anywhere]"]) expect(tokens).not.toContain(banned);
    expect(tokens).toContain("min-w-0");
    expect(within(folded).getByText("5 nights")).toBeInTheDocument();
  });

  it("a folded Stop stacks on a phone: the summary may wrap, and the dates and chip share one row", () => {
    const { container } = render(<DayByDay stops={[{ ...stops[0], status: "future" }, stops[1]]} initialOpenId="par" />);
    const folded = container.querySelector("[data-stop-folded='lon']") as HTMLElement;
    const summary = within(folded).getByText("Ritz +1 · 3 plans");
    expect(summary.className.split(/\s+/)).not.toContain("truncate");
    const dates = within(folded).getByText(/5–10 Dec/);
    expect(dates.parentElement).toBe(within(folded).getByText("5 nights").parentElement);
    expect(folded.className).toMatch(/\bgrid\b/);
    expect(folded.className).toMatch(/sm:flex/);
  });

  it("an open Stop's name wraps on a phone with its dates on a muted line under it", () => {
    const long = "A".repeat(40);
    const { container } = render(<DayByDay stops={[{ ...stops[0], name: long }, stops[1]]} initialOpenId="lon" />);
    const open = container.querySelector("[data-stop-open='lon']") as HTMLElement;
    const name = within(open).getByRole("heading", { name: long });
    expect(name.className).toMatch(/break-words/);
    expect(name.className).not.toMatch(/truncate/);
    const dates = within(open).getByText(/5 Dec.*–.*10 Dec/);
    expect(dates.className).not.toMatch(/hidden/);
    expect(dates.className).toMatch(/text-muted-foreground/);
  });

  it("an open card carries the Stop's country on its sub-line", () => {
    const { container } = render(<DayByDay stops={[{ ...stops[0], country: "England" }, stops[1]]} initialOpenId="lon" />);
    expect(within(container.querySelector("[data-stop-open='lon']") as HTMLElement).getByText(/5 Dec.*10 Dec.*5 nights · England/)).toBeInTheDocument();
  });

  it("the Stop index lets a long name wrap and keeps its dates on one line", () => {
    render(<DayByDay stops={[{ ...stops[0], name: "Rovaniemi (Lapland) and the Arctic Circle" }, stops[1]]} initialOpenId="par" />);
    const button = within(screen.getByRole("navigation", { name: "Stops" })).getByRole("button", { name: /Rovaniemi/ });
    const name = within(button).getByText("Rovaniemi (Lapland) and the Arctic Circle");
    expect(name.className.split(/\s+/)).not.toContain("truncate");
    expect(name.className).not.toMatch(/whitespace-nowrap/);
    expect(within(button).getByText(/5–10 Dec/).className).toMatch(/whitespace-nowrap/);
    expect(button.className).toMatch(/min-h-10/);
    expect(button.className).not.toMatch(/(^|\s)h-10/);
  });

  it("marks today with aria-current, a TODAY pill and a sun tint", () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    const today = screen.getAllByTestId("share-day").find((d) => d.getAttribute("aria-current") === "date")!;
    expect(within(today).getByText("Today")).toBeInTheDocument();
    expect(today.className).toMatch(/bg-sun\/15/);
  });

  it("moves the index highlight when the current Stop changes on a refresh", () => {
    const { rerender } = render(<DayByDay stops={stops} initialOpenId="par" />);
    const current = () => document.querySelector("[aria-current='true']")?.textContent ?? "";
    expect(current()).toContain("Paris");
    const next = stops.map((s) => ({ ...s, status: s.id === "lon" ? ("current" as const) : ("past" as const) }));
    rerender(<DayByDay stops={next} initialOpenId="par" />);
    expect(current()).toContain("London");
  });

  it("past folded stops are dashed and say Done", () => {
    const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
    const folded = container.querySelector("[data-stop-folded='lon']")!;
    expect(folded.className).toMatch(/border-dashed/);
    expect(within(folded as HTMLElement).getByText("Done")).toBeInTheDocument();
  });

  it("Show opens a folded Stop and leaves the open one open; Hide closes only its own", async () => {
    render(<DayByDay stops={stops} initialOpenId="par" />, { wrapper: MotionProvider });
    await userEvent.click(within(screen.getByText("Ritz +1 · 3 plans").closest("[data-stop-folded]") as HTMLElement).getByRole("button", { name: "Show London" }));
    expect(screen.getByText("Borough Market")).toBeInTheDocument();
    expect(screen.getByText("Louvre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide London" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Hide Paris" })).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByRole("button", { name: "Hide London" }));
    // The closing card folds away (MOTION.md S7), inert while it goes.
    expect(screen.getByText("Borough Market").closest("[inert]")).not.toBeNull();
    await waitFor(() => expect(screen.queryByText("Borough Market")).not.toBeInTheDocument());
    expect(screen.getByText("Louvre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show London" })).toHaveAttribute("aria-expanded", "false");
  });

  it("gives each day an id, and a #share-day link opens the Stop holding it and scrolls there, every time", async () => {
    onTestFinished(() => window.history.replaceState(null, "", "/"));
    const { container } = render(
      <>
        <a href="#share-day-2026-12-12">to the 12th</a>
        <DayByDay stops={stops} initialOpenId="lon" />
      </>,
      { wrapper: MotionProvider },
    );
    expect(screen.queryByText("Palace + gardens")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "to the 12th" }));
    await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-day-2026-12-12", expect.anything()));
    expect(screen.getByText("Palace + gardens")).toBeInTheDocument();
    expect(container.querySelector("#share-day-2026-12-11")).toHaveAttribute("data-testid", "share-day");
    expect(window.location.hash).toBe("#share-day-2026-12-12");
    scrollToId.mockClear();
    await userEvent.click(screen.getByRole("link", { name: "to the 12th" }));
    await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-day-2026-12-12", expect.anything()));
  });

  it("the picker and the index add their Stop to the open ones, leaving the rest as they were", async () => {
    const three: DayByDayStop[] = [...stops, { ...stops[1], id: "rom", name: "Rome", number: 3, sortOrder: 2, summary: null, days: [{ dateISO: "2026-12-16", isToday: false, title: null, rows: [row("Colosseum")], polaroids: [] }], thumbs: [], legAfter: null }];
    render(<DayByDay stops={three} initialOpenId="lon" />, { wrapper: MotionProvider });
    await userEvent.click(screen.getByRole("button", { name: "Show Paris" }));
    expect(screen.getByText("Borough Market")).toBeInTheDocument();
    expect(screen.getByText("Louvre")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Paris" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Rome" }));
    await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-stop-rom", expect.anything()));
    expect(screen.getByText("Colosseum")).toBeInTheDocument();
    expect(screen.getByText("Borough Market")).toBeInTheDocument();
    expect(screen.getByText("Louvre")).toBeInTheDocument();
    for (const n of ["London", "Paris", "Rome"]) expect(screen.getByRole("button", { name: `Hide ${n}` })).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Stops" })).getByRole("button", { name: /London/ }));
    await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-stop-lon", expect.anything()));
    for (const n of ["London", "Paris", "Rome"]) expect(screen.getByRole("button", { name: `Hide ${n}` })).toHaveAttribute("aria-expanded", "true");
  });

  it("the stop index opens and scrolls to a stop", async () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    const index = screen.getByRole("navigation", { name: "Stops" });
    await userEvent.click(within(index).getByRole("button", { name: /London/ }));
    await waitFor(() => expect(scrollToId).toHaveBeenCalledWith("share-stop-lon", expect.objectContaining({ reduced: expect.any(Boolean) })));
    expect(screen.getByText("Borough Market")).toBeInTheDocument();
  });

  // Motion's keyframe measuring restores the pre-jump scroll and cancels a
  // smooth one (browser re-check F1), so a jump re-lands once it settles.
  describe("a jump the browser cuts short", () => {
    async function jumpWithScrollTo(onScroll: () => void) {
      const actual = await vi.importActual<typeof import("@/lib/scroll-to")>("@/lib/scroll-to");
      scrollToId.mockImplementation(actual.scrollToId);
      const scrollTo = vi.fn(onScroll);
      const realScrollTo = window.scrollTo;
      window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
      onTestFinished(() => {
        window.scrollTo = realScrollTo;
        scrollToId.mockReset();
      });
      render(<DayByDay stops={stops} initialOpenId="par" />);
      await userEvent.click(within(screen.getByRole("navigation", { name: "Stops" })).getByRole("button", { name: /London/ }));
      await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1851, behavior: "smooth" });
      return scrollTo;
    }

    function targetTop(top: () => number) {
      const real = Element.prototype.getBoundingClientRect;
      const rect = vi.spyOn(Element.prototype, "getBoundingClientRect");
      rect.mockImplementation(function (this: Element) {
        return this.id === "share-stop-lon" ? ({ top: top(), bottom: top() + 200 } as DOMRect) : real.call(this);
      });
      onTestFinished(() => rect.mockRestore());
    }

    it("scrolls again, instantly and to the same place, when the target is still far off", async () => {
      targetTop(() => 1875);
      const scrollTo = await jumpWithScrollTo(() => {});
      act(() => {
        window.dispatchEvent(new Event("scrollend"));
      });
      expect(scrollTo).toHaveBeenCalledTimes(2);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 1851, behavior: "auto" });
    });

    it("leaves a jump alone when it landed within 8px", async () => {
      let landed = false;
      targetTop(() => (landed ? 24 + 7 : 1875));
      const scrollTo = await jumpWithScrollTo(() => {
        landed = true;
      });
      act(() => {
        window.dispatchEvent(new Event("scrollend"));
      });
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });
  });

  it("the mobile picker names the latest open Stop and adds the one picked", async () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    await userEvent.click(screen.getByRole("button", { name: "Paris" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "London" }));
    await waitFor(() => expect(scrollToId).toHaveBeenCalledWith("share-stop-lon", expect.objectContaining({ reduced: expect.any(Boolean) })));
    expect(screen.getByText("Borough Market")).toBeInTheDocument();
    expect(screen.getByText("Louvre")).toBeInTheDocument();
  });

  // The menu portals to <body>, outside the share page's light root, so it
  // must carry the light lock itself (final-review fix wave, item 3).
  it("the mobile picker's menu is locked light, like the page it portals out of", async () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    await userEvent.click(screen.getByRole("button", { name: "Paris" }));
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveAttribute("data-theme", "light");
    expect(menu).toHaveClass("light");
  });

  it("on a phone the picker is a light-locked sheet and a pick opens and scrolls to that Stop", async () => {
    const desktop = window.matchMedia;
    onTestFinished(() => {
      window.matchMedia = desktop;
    });
    setMatchMedia((q) => q === "(min-width: 640px)");
    render(<DayByDay stops={stops} initialOpenId="par" />);
    await userEvent.click(screen.getByRole("button", { name: "Paris" }));
    const sheet = screen.getByRole("dialog", { name: "Jump to a day" });
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(sheet).toHaveAttribute("data-theme", "light");
    expect(sheet).toHaveClass("light");
    await userEvent.click(within(sheet).getByRole("button", { name: "London" }));
    await waitFor(() => expect(scrollToId).toHaveBeenCalledWith("share-stop-lon", expect.objectContaining({ reduced: expect.any(Boolean) })));
    expect(screen.getByText("Borough Market")).toBeInTheDocument();
  });

  it("on a phone the jump scrolls only once the sheet has closed and handed focus back", async () => {
    const desktop = window.matchMedia;
    onTestFinished(() => {
      window.matchMedia = desktop;
    });
    setMatchMedia((q) => q === "(min-width: 640px)");
    render(<DayByDay stops={stops} initialOpenId="par" />);
    const trigger = screen.getByRole("button", { name: "Paris" });
    const atScroll: { sheetOpen: boolean; focusOnTrigger: boolean }[] = [];
    scrollToId.mockImplementation(() => {
      atScroll.push({ sheetOpen: !!document.querySelector('[role="dialog"]'), focusOnTrigger: document.activeElement === trigger });
    });
    onTestFinished(() => {
      scrollToId.mockReset();
    });
    await userEvent.click(trigger);
    await userEvent.click(within(screen.getByRole("dialog", { name: "Jump to a day" })).getByRole("button", { name: "London" }));
    await waitFor(() => expect(atScroll).toHaveLength(1));
    expect(atScroll[0]).toEqual({ sheetOpen: false, focusOnTrigger: true });
  });

  it("draws the leg line with no booking reference", () => {
    render(<DayByDay stops={stops} initialOpenId={null} />);
    expect(screen.getByText("Train to Paris")).toBeInTheDocument();
    expect(screen.getByText("Thu 10 Dec · St Pancras 09:31 → Gare du Nord 12:47")).toBeInTheDocument();
  });

  it("with nothing open (After), every stop is folded", () => {
    render(<DayByDay stops={stops} initialOpenId={null} />);
    expect(screen.queryAllByTestId("share-day")).toHaveLength(0);
  });

  it("gives every small control a tap-target", () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    expect(screen.getByRole("button", { name: /hide/i }).className).toMatch(/tap-target/);
    expect(screen.getByRole("button", { name: /show/i }).className).toMatch(/tap-target/);
    const index = screen.getByRole("navigation", { name: "Stops" });
    for (const b of within(index).getAllByRole("button")) expect(b.className).toMatch(/tap-target/);
  });

  it("Hide folds the open stop", async () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    await userEvent.click(screen.getByRole("button", { name: /hide/i }));
    await waitFor(() => expect(screen.queryAllByTestId("share-day")).toHaveLength(0));
  });

  it("the stop index has one highlight, on the active row, shared across rows (MOTION.md S8)", async () => {
    const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
    const index = screen.getByRole("navigation", { name: "Stops" });
    const highlight = () => container.querySelectorAll("[data-slot='stop-index-active']");
    expect(highlight()).toHaveLength(1);
    expect(highlight()[0].closest("button")).toBe(within(index).getByRole("button", { name: /Paris/ }));
    await userEvent.click(within(index).getByRole("button", { name: /London/ }));
    expect(highlight()).toHaveLength(1);
    expect(highlight()[0].closest("button")).toBe(within(index).getByRole("button", { name: /London/ }));
    for (const b of within(index).getAllByRole("button")) expect(b.className).not.toMatch(/bg-teal/);
  });

  it("Show and Hide carry a rotating chevron (MOTION.md S7)", () => {
    render(<DayByDay stops={stops} initialOpenId="par" />);
    expect(screen.getByRole("button", { name: /hide/i }).querySelector("[data-motion='chevron']")).not.toBeNull();
    const folded = screen.getByRole("button", { name: /show/i }).querySelector("[data-motion='chevron']") as HTMLElement;
    // Server-rendered at rest: nothing turns on page load.
    expect(folded.style.transform).not.toContain("180");
    const open = screen.getByRole("button", { name: /hide/i }).querySelector("[data-motion='chevron']") as HTMLElement;
    expect(open.style.transform).toContain("rotate(180deg)");
  });

  it("sizes a day's text column minmax(0,1fr) and breaks a long unbroken title (spec 2026-10-02 §A)", () => {
    const longName = "A".repeat(60);
    const longTitle = "B".repeat(60);
    const longStops: DayByDayStop[] = [
      {
        id: "s1",
        name: longName, summary: null,
        number: 1,
        sortOrder: 0,
        arriveDate: "2026-12-05",
        departDate: "2026-12-06",
        nights: 1,
        status: "current",
        days: [{ dateISO: "2026-12-05", isToday: false, title: longTitle, rows: [row("Something")], polaroids: [] }],
        thumbs: [],
        legAfter: null,
      },
    ];
    render(<DayByDay stops={longStops} initialOpenId="s1" />);
    const li = screen.getByTestId("share-day");
    expect(li.className).toMatch(/grid-cols-\[minmax\(0,1fr\)\]/);
    for (const child of Array.from(li.children)) expect(child.className).toMatch(/\bmin-w-0\b/);
    expect(screen.getByText(longTitle).className).toMatch(/\bbreak-words\b/);
  });

  describe("Home at both ends", () => {
    const homeOut = stack({ mode: "FLIGHT" as const, label: "Flight to London", when: "Fri 4 Dec", number: null, arrivesAt: null, arrivesLocal: null });
    const homeBack = stack({ mode: "FLIGHT" as const, label: "Flight home", when: "Tue 15 Dec", number: null, arrivesAt: null, arrivesLocal: null });
    const homes = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>("[data-share-home]"));

    it("puts a solid Home card above the outbound leg and another below the return leg", () => {
      const { container } = render(<DayByDay stops={stops} initialOpenId="par" homeOut={homeOut} homeBack={homeBack} homeName="Gold Coast" />);
      const [top, bottom] = homes(container);
      expect(homes(container)).toHaveLength(2);
      for (const card of [top, bottom]) {
        expect(card).toHaveTextContent("Gold Coast");
        expect(card).toHaveTextContent("Home");
        expect(card.querySelector("svg")).not.toBeNull();
        expect(card.className).not.toMatch(/border-dashed/);
        expect(card.className).toMatch(/rounded-lg.*border-2 border-border bg-card px-4/);
        expect(card.querySelector("span.size-7")!.className).toMatch(/rounded-full border-2 border-border bg-background/);
        expect(card.querySelector("button")).toBeNull();
      }
      const legs = Array.from(container.querySelectorAll("[data-share-leg]"));
      expect(top.compareDocumentPosition(legs[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(bottom.compareDocumentPosition(legs[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeFalsy();
      expect(bottom.compareDocumentPosition(legs[2]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    });

    it("draws no card without its leg, and none without a Home name", () => {
      const noLegs = render(<DayByDay stops={stops} initialOpenId="par" homeName="Gold Coast" />);
      expect(homes(noLegs.container)).toHaveLength(0);
      noLegs.unmount();
      const onlyOut = render(<DayByDay stops={stops} initialOpenId="par" homeOut={homeOut} homeName="Gold Coast" />);
      expect(homes(onlyOut.container)).toHaveLength(1);
      onlyOut.unmount();
      const noName = render(<DayByDay stops={stops} initialOpenId="par" homeOut={homeOut} homeBack={homeBack} homeName={null} />);
      expect(homes(noName.container)).toHaveLength(0);
      expect(noName.container.querySelectorAll("[data-share-leg]")).toHaveLength(3);
    });
  });

  describe("Stops with no dates", () => {
    const rough = [{ id: "bali", name: "Bali", country: "Indonesia", nights: 4 }, { id: "fiji", name: "Fiji", country: null, nights: null }];

    it("come after the scheduled Stops, and after the Home card, as plain cards with no Show control", () => {
      const homeBack = stack({ mode: "FLIGHT" as const, label: "Flight home", when: "Tue 15 Dec", number: null, arrivesAt: null, arrivesLocal: null });
      const { container } = render(<DayByDay stops={stops} initialOpenId="par" roughStops={rough} homeBack={homeBack} homeName="Gold Coast" />);
      const bali = container.querySelector("[data-share-rough='bali']") as HTMLElement;
      expect(bali).toHaveTextContent("Bali");
      expect(bali).toHaveTextContent("Indonesia · 4 nights");
      expect(bali).toHaveTextContent("Dates to come");
      expect(within(bali).queryByRole("button")).toBeNull();
      expect(container.querySelector("[data-share-rough='fiji']")).toHaveTextContent("Dates to come");
      const home = container.querySelector("[data-share-home]")!;
      expect(home.compareDocumentPosition(bali) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getAllByText("Bali")).toHaveLength(1);
      expect(within(screen.getByRole("navigation", { name: "Stops" })).queryByText("Bali")).toBeNull();
    });
  });

  it("uses no banned styles", () => {
    const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
    expect(container.innerHTML).not.toMatch(/shadow-soft|bg-card\/40|border-border\/70/);
  });

  describe("Journal polaroids (D10, D12)", () => {
    const card = (key: string, name: string, photoUrl: string) => ({
      key, dateISO: "2026-12-11", place: "Paris", author: { firstName: name } as unknown as JournalCard["author"], body: `${name} was here`, photoUrl, thumbUrl: `${photoUrl}?size=sm`,
      tilt: 0, createdAt: "2026-12-11T10:00:00.000Z", anchor: `j-${key}`, href: `/share/t/journey#j-${key}`,
    });
    const thumb = (c: ReturnType<typeof card>) => ({ key: c.key, photoUrl: c.photoUrl, href: c.href, alt: `Photo from ${c.author.firstName}`, label: `Open ${c.author.firstName}’s photo from Fri 11 Dec` });

    it("shows a day's polaroids after its rows, each linking to its entry", () => {
      const cards = [card("a", "Ann", "/a.jpg"), card("b", "Bo", "/b.jpg")];
      const withCards: DayByDayStop[] = [stops[0], { ...stops[1], days: [{ ...stops[1].days[0], polaroids: cards }, stops[1].days[1]] }];
      render(<DayByDay stops={withCards} initialOpenId="par" />);
      const day = screen.getAllByTestId("share-day").find((d) => d.textContent?.includes("Louvre"))!;
      const polaroids = day.querySelectorAll("[data-slot='share-polaroid']");
      expect(polaroids).toHaveLength(2);
      expect(polaroids[0].querySelector("img")).toHaveAttribute("src", "/a.jpg?size=sm");
      expect(day.textContent!.indexOf("Louvre")).toBeLessThan(day.textContent!.indexOf("Ann was here"));
      expect(within(polaroids[0] as HTMLElement).getByRole("link")).toHaveAttribute("href", "/share/t/journey#j-a");
      expect(within(polaroids[1] as HTMLElement).getByRole("link")).toHaveAttribute("href", "/share/t/journey#j-b");
    });

    it("sets a day's polaroids in one row that never wraps, overlapping more for three", () => {
      const rowOf = (n: number) => {
        const cards = ["a", "b", "c"].slice(0, n).map((k) => card(k, k.toUpperCase(), `/${k}.jpg`));
        const withCards: DayByDayStop[] = [stops[0], { ...stops[1], days: [{ ...stops[1].days[0], polaroids: cards }, stops[1].days[1]] }];
        const r = render(<DayByDay stops={withCards} initialOpenId="par" />);
        const row = r.container.querySelector("[data-slot='share-day-polaroids']") as HTMLElement;
        const items = [...row.children] as HTMLElement[];
        r.unmount();
        return { row, items };
      };
      const two = rowOf(2);
      expect(two.row.className).toContain("flex-nowrap");
      expect(two.row.className).not.toMatch(/(^|\s)flex-wrap(\s|$)/);
      expect(two.items[0].className).toContain("flex-1");
      expect(two.items[0].className).not.toContain("-ml-");
      expect(two.items[1].className).toContain("max-lg:-ml-3");
      const three = rowOf(3);
      expect(three.items.slice(1).every((el) => el.className.includes("max-lg:-ml-8"))).toBe(true);
    });

    it("centres a day's polaroids", () => {
      const cards = [card("a", "Ann", "/a.jpg"), card("b", "Bo", "/b.jpg")];
      const withCards: DayByDayStop[] = [stops[0], { ...stops[1], days: [{ ...stops[1].days[0], polaroids: cards }, stops[1].days[1]] }];
      const { container } = render(<DayByDay stops={withCards} initialOpenId="par" />);
      expect(container.querySelector("[data-slot='share-day-polaroids']")!.className).toContain("justify-center");
    });

    it("lets a day's only polaroid grow to 240px, and holds two or more to 160px", () => {
      const maxOf = (n: number) => {
        const cards = ["a", "b", "c"].slice(0, n).map((k) => card(k, k.toUpperCase(), `/${k}.jpg`));
        const withCards: DayByDayStop[] = [stops[0], { ...stops[1], days: [{ ...stops[1].days[0], polaroids: cards }, stops[1].days[1]] }];
        const r = render(<DayByDay stops={withCards} initialOpenId="par" />);
        const items = [...r.container.querySelector("[data-slot='share-day-polaroids']")!.children] as HTMLElement[];
        r.unmount();
        return items;
      };
      expect(maxOf(1)[0].className).toContain("max-w-[240px]");
      expect(maxOf(1)[0].className).not.toContain("max-w-[160px]");
      for (const el of [...maxOf(2), ...maxOf(3)]) {
        expect(el.className).toContain("max-w-[160px]");
        expect(el.className).not.toContain("max-w-[240px]");
      }
    });

    it("keeps Free day above polaroids on a day with no plan rows", () => {
      const withCards: DayByDayStop[] = [stops[0], { ...stops[1], days: [{ ...stops[1].days[0], rows: [], polaroids: [card("a", "Ann", "/a.jpg")] }, stops[1].days[1]] }];
      render(<DayByDay stops={withCards} initialOpenId="par" />);
      const day = screen.getAllByTestId("share-day")[0];
      expect(day.textContent!.indexOf("Free day")).toBeLessThan(day.textContent!.indexOf("Ann was here"));
    });

    it("gives a folded past Stop its thumbnails, and a future or current one none", () => {
      const cs = ["a", "b", "c", "d"].map((k) => card(k, k.toUpperCase(), `/${k}.jpg`));
      const thumbs = cs.map(thumb);
      const { container, unmount } = render(<DayByDay stops={[{ ...stops[0], thumbs }, stops[1]]} initialOpenId="par" />);
      const links = container.querySelectorAll("[data-share-stop='lon'] [data-slot='stop-thumb']");
      expect(links).toHaveLength(3);
      expect(links[0]).toHaveAttribute("href", cs[0].href);
      expect(links[0]).toHaveAttribute("aria-label", "Open A’s photo from Fri 11 Dec");
      const img = links[0].querySelector("img")!;
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("alt", "Photo from A");
      unmount();
      for (const status of ["future", "current"] as const) {
        const r = render(<DayByDay stops={[{ ...stops[0], status, thumbs }, stops[1]]} initialOpenId="par" />);
        expect(r.container.querySelector("[data-slot='stop-thumb']")).toBeNull();
        r.unmount();
      }
    });

    it("picks at most three photo thumbnails, newest first", () => {
      const at = (c: ReturnType<typeof card>, dateISO: string, createdAt: string) => ({ ...c, dateISO, createdAt });
      const cards = [
        at(card("old", "Ann", "/o.jpg"), "2026-12-10", "2026-12-10T09:00:00.000Z"),
        at(card("early", "Cy", "/e.jpg"), "2026-12-12", "2026-12-12T08:00:00.000Z"),
        at(card("late", "Di", "/l.jpg"), "2026-12-12", "2026-12-12T11:00:00.000Z"),
        at(card("mid", "Ed", "/m.jpg"), "2026-12-11", "2026-12-11T09:00:00.000Z"),
      ];
      const out = stopThumbs(cards);
      expect(out.map((t) => t.key)).toEqual(["late", "early", "mid"]);
      expect(out[0]).toMatchObject({ alt: "Photo from Di", label: "Open Di’s photo from Sat 12 Dec" });
      expect(stopThumbs([])).toEqual([]);
    });

    it("leaves the markup alone with the dial off", () => {
      const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
      expect(container.querySelector("[data-slot='stop-thumb']")).toBeNull();
      expect(container.querySelector("[data-slot='share-polaroid']")).toBeNull();
    });
  });
});

describe("Day by day chrome (P26, P28, P30)", () => {
  const indexRow = (name: RegExp) => within(screen.getByRole("navigation", { name: "Stops" })).getByRole("button", { name });
  const activeRow = (container: HTMLElement) => container.querySelector("[data-slot='stop-index-active']")?.closest("button");
  const tokens = (el: Element) => el.className.split(/\s+/);

  describe("P26: the route sidebar", () => {
    it("highlights the current Stop before any scroll, not the last one opened", async () => {
      const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
      expect(activeRow(container)).toBe(indexRow(/Paris/));
      await userEvent.click(screen.getByRole("button", { name: "Show London" }));
      expect(container.querySelector("[data-stop-open='lon']")).not.toBeNull();
      expect(activeRow(container)).toBe(indexRow(/Paris/));
    });

    it("before the trip, highlights the Stop the server opened", () => {
      const future = stops.map((s) => ({ ...s, status: "future" as const }));
      const { container } = render(<DayByDay stops={future} initialOpenId="lon" />);
      expect(activeRow(container)).toBe(indexRow(/London/));
    });

    describe("following the scroll", () => {
      let callback: IntersectionObserverCallback;
      let options: IntersectionObserverInit;
      beforeEach(() => {
        vi.stubGlobal(
          "IntersectionObserver",
          vi.fn(function (this: unknown, cb: IntersectionObserverCallback, opts: IntersectionObserverInit) {
            callback = cb;
            options = opts;
            return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn(), takeRecords: vi.fn() };
          }),
        );
        onTestFinished(() => {
          vi.unstubAllGlobals();
        });
      });
      const place = (container: HTMLElement, boxes: Record<string, [number, number]>) => {
        for (const [id, [top, bottom]] of Object.entries(boxes)) {
          const li = container.querySelector(`[data-share-stop='${id}']`) as HTMLElement;
          li.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
        }
      };
      // Only the entry that changed, as the browser reports it: the choice must come from every Stop.
      const fire = () => act(() => callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));

      it("watches a line 30% down the screen", () => {
        render(<DayByDay stops={stops} initialOpenId="par" />);
        expect(options.rootMargin).toBe("-30% 0px -70% 0px");
      });

      it("picks the Stop under the line, from every Stop on each change", () => {
        const probe = window.innerHeight * 0.3;
        const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
        place(container, { lon: [probe - 100, probe + 50], par: [probe + 50, probe + 900] });
        fire();
        expect(activeRow(container)).toBe(indexRow(/London/));
        place(container, { lon: [probe - 400, probe - 10], par: [probe - 10, probe + 600] });
        fire();
        expect(activeRow(container)).toBe(indexRow(/Paris/));
      });

      it("keeps the server's Stop while the route is still below the line", () => {
        const probe = window.innerHeight * 0.3;
        const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
        place(container, { lon: [probe + 200, probe + 300], par: [probe + 300, probe + 900] });
        fire();
        expect(activeRow(container)).toBe(indexRow(/Paris/));
      });
    });

    it("the highlight sits in its own row, drawn at first paint rather than faded in", () => {
      const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
      const highlight = container.querySelector("[data-slot='stop-index-active']") as HTMLElement;
      expect(highlight.parentElement).toBe(indexRow(/Paris/));
      expect(tokens(highlight)).toContain("-inset-0.5");
      expect(highlight.style.opacity).not.toBe("0");
    });
  });

  describe("P28: rows wrap instead of cutting", () => {
    it("a folded Stop's summary clamps to two lines and is never truncated, at any width", () => {
      const { container } = render(<DayByDay stops={[{ ...stops[0], status: "future" }, stops[1]]} initialOpenId="par" />);
      const summary = container.querySelector("[data-stop-folded='lon'] [data-stop-summary]") as HTMLElement;
      expect(tokens(summary)).toContain("line-clamp-2");
      expect(summary.className).not.toMatch(/truncate/);
    });

    const journey = {
      legs: [
        { mode: "FLIGHT" as const, label: "Flight LHR → FRA", when: "Thu 10 Dec 09:00", number: null, arrivesAt: null, arrivesLocal: null },
        { mode: "FLIGHT" as const, label: "Flight FRA → CDG", when: "Thu 10 Dec 14:00", number: null, arrivesAt: null, arrivesLocal: null },
      ],
      changeovers: [null, "Layover in Frankfurt am Main Flughafen · 2h 35m"],
    };

    it("a Transport card spans the row from md, so every card in the list is one width", () => {
      const { container } = render(<DayByDay stops={[{ ...stops[0], legAfter: journey }, stops[1]]} initialOpenId="par" />);
      const stack = container.querySelector("[data-share-leg] [data-leg-stack]")!;
      expect(tokens(stack)).toEqual(expect.arrayContaining(["md:flex-1", "md:items-stretch"]));
      for (const row of container.querySelectorAll("[data-share-leg] [data-travel-row]")) {
        expect(tokens(row.parentElement!)).toContain("md:[&>[data-travel-row]]:w-full");
      }
    });

    it("a layover pill wraps instead of cutting its duration", () => {
      const { container } = render(<DayByDay stops={[{ ...stops[0], legAfter: journey }, stops[1]]} initialOpenId="par" />);
      expect(tokens(container.querySelector("[data-share-leg] [data-changeover]")!)).not.toContain("truncate");
    });
  });

  describe("P30: tap targets", () => {
    const thumbs = ["a", "b"].map((k) => ({ key: k, photoUrl: `/${k}.jpg`, href: `/share/t/journey#j-${k}`, alt: `Photo from ${k}`, label: `Open ${k}` }));

    it("each Journal thumbnail on a Stop row has a 44px tap area, 12px apart", () => {
      const { container } = render(<DayByDay stops={[{ ...stops[0], thumbs }, stops[1]]} initialOpenId="par" />);
      const links = container.querySelectorAll("[data-slot='stop-thumb']");
      expect(links).toHaveLength(2);
      for (const a of links) expect(tokens(a)).toContain("tap-target");
      expect(tokens(links[0].parentElement!)).toContain("gap-3");
      expect(tokens(links[0].parentElement!)).not.toContain("gap-2");
    });

    it("Show is the same bordered pill as Hide", () => {
      render(<DayByDay stops={stops} initialOpenId="par" />);
      const show = tokens(screen.getByRole("button", { name: "Show London" }));
      const hide = tokens(screen.getByRole("button", { name: "Hide Paris" }));
      for (const c of ["border-2", "border-border", "bg-card", "px-3", "rounded-full"]) {
        expect(hide).toContain(c);
        expect(show).toContain(c);
      }
    });

    it("Hide sits in the open header's flow, not over it", () => {
      const { container } = render(<DayByDay stops={stops} initialOpenId="par" />);
      const hide = screen.getByRole("button", { name: "Hide Paris" });
      expect(tokens(hide)).not.toContain("absolute");
      const header = container.querySelector("[data-stop-open='par'] [data-stop-head]") as HTMLElement;
      expect(header.contains(hide)).toBe(true);
      expect(header.className).not.toMatch(/pr-28/);
    });
  });
});

describe("fold variants (MOTION.md S7)", () => {
  const t = <T,>(x: T) => x;
  const shown = (via: "toggle" | "jump") =>
    (foldVariants(t as never).shown as (via: string) => Record<string, unknown>)(via);

  it("a shown card holds height auto however it was last opened, so a jump never drops the height of cards already on the page", () => {
    expect(shown("toggle").height).toBe("auto");
    expect(shown("jump").height).toBe("auto");
  });

  it("a jump sets the height at once; a toggle folds over 320ms", () => {
    expect((shown("jump").transition as { height: { duration: number } }).height.duration).toBe(0);
    expect((shown("toggle").transition as { height: { duration: number } }).height.duration).toBe(0.32);
  });

  it("on a jump the folded card leaves at once, so it is out of the layout before the scroll measures; a toggle still folds its height over 200ms", () => {
    const gone = (via: "toggle" | "jump") =>
      (foldVariants(t as never).gone as (via: string) => { height?: number; transition: { duration: number } })(via);
    expect(gone("jump").transition.duration).toBe(0);
    expect(gone("toggle").height).toBe(0);
    expect(gone("toggle").transition.duration).toBe(0.2);
  });
});

// Before the trip, after it, and with daily plans off, the route is drawn exactly as it was before R3.
describe("the route without today (before, after, daily plans off)", () => {
  const homeOut = stack({ mode: "FLIGHT" as const, label: "Flight to London", when: "Fri 4 Dec", number: null, arrivesAt: null, arrivesLocal: null });
  const homeBack = stack({ mode: "FLIGHT" as const, label: "Flight home", when: "Tue 15 Dec", number: null, arrivesAt: null, arrivesLocal: null });
  const transportRow = { key: "transport-departure-t1", time: "09:31", title: "Train to Paris", sub: null, kind: "transport" as const, category: null, mode: "TRAIN" };
  const withTransportRow: DayByDayStop[] = [
    { ...stops[0], status: "future", days: [{ ...stops[0].days[0], rows: [row("Borough Market"), transportRow] }] },
    { ...stops[1], status: "future", days: stops[1].days.map((d) => ({ ...d, isToday: false })) },
  ];
  const rough = [{ id: "bali", name: "Bali", country: "Indonesia", nights: 4 }];

  it.each([
    ["before: the first Stop open", withTransportRow, "lon"],
    ["after: everything folded", stops.map((s) => ({ ...s, status: "past" as const })), null],
    ["during with daily plans off: the current Stop open", stops, "par"],
  ] as const)("%s", (_, list, open) => {
    const { container } = render(
      <DayByDay stops={[...list]} initialOpenId={open} homeOut={homeOut} homeBack={homeBack} homeName="Gold Coast" roughStops={rough} />,
    );
    expect(container.innerHTML.replace(/radix-_r_\w+_/g, "radix-id")).toMatchSnapshot();
  });

  it("a refresh that proposes another Stop opens and closes nothing by itself", () => {
    const { container, rerender } = render(<DayByDay stops={stops} initialOpenId="par" />, { wrapper: MotionProvider });
    const openIds = () => Array.from(container.querySelectorAll("[data-stop-open]")).map((el) => el.getAttribute("data-stop-open"));
    expect(openIds()).toEqual(["par"]);
    rerender(<DayByDay stops={stops} initialOpenId="lon" />);
    expect(openIds()).toEqual(["par"]);
    rerender(<DayByDay stops={stops} initialOpenId={null} />);
    expect(openIds()).toEqual(["par"]);
  });

  it("keeps a Transport's rows in an open Stop's day list", () => {
    render(<DayByDay stops={withTransportRow} initialOpenId="lon" />);
    expect(within(screen.getByTestId("share-day")).getByText("Train to Paris")).toBeInTheDocument();
  });
});

describe("the route starts at today (R3)", () => {
  beforeEach(() => scrollToId.mockClear());
  const legTo = (label: string) => stack({ mode: "TRAIN", label, when: "x", number: null, arrivesAt: null, arrivesLocal: null });
  const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => `2026-12-${String(Number(from.slice(8)) + i).padStart(2, "0")}`);
  const base = [
    { id: "mun", name: "Munich", from: "2026-12-01", nights: 2, leg: "Train to London" },
    { id: "lon", name: "London", from: "2026-12-03", nights: 3, leg: "Train to Paris" },
    { id: "par", name: "Paris", from: "2026-12-06", nights: 4, leg: "Train to Rome" },
    { id: "rom", name: "Rome", from: "2026-12-10", nights: 2, leg: null },
  ];
  /** The trip on `today`, with the Stop they are in (or travelling from) as `here`; `transport: false` drops every leg. */
  const trip = (today: string, here: string, { transport = true } = {}): DayByDayStop[] => {
    const hereIdx = base.findIndex((b) => b.id === here);
    return base.map((b, i) => {
      const dates = span(b.from, b.nights);
      return {
        id: b.id, name: b.name, summary: null, number: i + 1, sortOrder: i, arriveDate: b.from, departDate: span(b.from, b.nights + 1).at(-1)!, nights: b.nights,
        status: i < hereIdx ? "past" : i === hereIdx ? "current" : "future",
        days: dates.map((d) => ({ dateISO: d, isToday: d === today, title: null, rows: [row(`Plan on ${d}`)], polaroids: [] })),
        thumbs: [],
        legAfter: transport && b.leg ? legTo(b.leg) : null,
      };
    });
  };
  const at = (today: string, here: string, opts: { transport?: boolean } = {}) =>
    render(<DayByDay stops={trip(today, here, opts)} initialOpenId={here} startAtToday={{ hereId: here }} />, { wrapper: MotionProvider });
  const dayIds = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-testid='share-day']")).map((d) => d.id.slice("share-day-".length));
  const earlier = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-route-earlier]");
  const openIds = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-stop-open]")).map((el) => el.getAttribute("data-stop-open"));

  describe("Earlier", () => {
    it("folds the finished Stops into one row that names them, above the current Stop", () => {
      const { container } = at("2026-12-08", "par");
      const row = earlier(container)!;
      expect(row).toHaveTextContent("Earlier: Munich, London");
      expect(row.className).toMatch(/border-dashed/);
      expect(container.querySelector("[data-share-stop='mun'] [data-stop-folded]")).toBeNull();
      expect(screen.queryByText("Train to London")).toBeNull();
      expect(row.compareDocumentPosition(container.querySelector("[data-stop-open='par']")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("opens to show the finished Stops and the Transport between them as the route always has", async () => {
      const { container } = at("2026-12-08", "par");
      await userEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
      expect(screen.getByRole("button", { name: "Hide earlier Stops" })).toHaveAttribute("aria-expanded", "true");
      for (const id of ["mun", "lon"]) expect(container.querySelector(`[data-stop-folded='${id}']`)).toHaveTextContent("Done");
      expect(screen.getByText("Train to London")).toBeInTheDocument();
      expect(screen.getByText("Train to Paris")).toBeInTheDocument();
    });

    it("is absent when nothing is finished, and the Home leg out stays where it was", () => {
      const homeOut = stack({ mode: "FLIGHT", label: "Flight to Munich", when: "x", number: null, arrivesAt: null, arrivesLocal: null });
      const { container } = render(<DayByDay stops={trip("2026-12-02", "mun")} initialOpenId="mun" startAtToday={{ hereId: "mun" }} homeOut={homeOut} homeName="Gold Coast" />);
      expect(earlier(container)).toBeNull();
      expect(screen.getByText("Flight to Munich")).toBeInTheDocument();
      expect(container.querySelector("[data-share-home]")).not.toBeNull();
    });

    it("takes the Home leg out with it once a Stop is finished", async () => {
      const homeOut = stack({ mode: "FLIGHT", label: "Flight to Munich", when: "x", number: null, arrivesAt: null, arrivesLocal: null });
      const { container } = render(<DayByDay stops={trip("2026-12-08", "par")} initialOpenId="par" startAtToday={{ hereId: "par" }} homeOut={homeOut} homeName="Gold Coast" />, { wrapper: MotionProvider });
      expect(screen.queryByText("Flight to Munich")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
      expect(within(earlier(container)!.parentElement!).getByText("Flight to Munich")).toBeInTheDocument();
    });
  });

  describe("the current Stop", () => {
    it("opens at today, its earlier days folded behind one row that counts them", async () => {
      const { container } = at("2026-12-08", "par");
      expect(openIds(container)).toEqual(["par"]);
      const fold = container.querySelector<HTMLElement>("[data-route-earlier-days]")!;
      expect(fold).toHaveTextContent("2 earlier days in Paris");
      expect(dayIds(container)).toEqual(["2026-12-08", "2026-12-09"]);
      expect(container.querySelector("[aria-current='date']")!.id).toBe("share-day-2026-12-08");
      expect(fold.compareDocumentPosition(container.querySelector("#share-day-2026-12-08")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Show 2 earlier days in Paris" }));
      expect(dayIds(container)).toEqual(["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"]);
    });

    it("says one earlier day in the singular", () => {
      at("2026-12-07", "par");
      expect(screen.getByRole("button", { name: "Show 1 earlier day in Paris" })).toBeInTheDocument();
    });

    it("has no earlier-days row on its first day", () => {
      const { container } = at("2026-12-06", "par");
      const paris = container.querySelector("[data-stop-open='par']")!;
      expect(paris.querySelector("[data-route-earlier-days]")).toBeNull();
      expect(within(paris as HTMLElement).getAllByTestId("share-day")[0].id).toBe("share-day-2026-12-06");
      cleanup();
      const first = at("2026-12-01", "mun");
      expect(first.container.querySelector("[data-route-earlier-days]")).toBeNull();
      expect(first.container.querySelector("[data-route-today-label]")).toBeNull();
    });

    it("on a one-Stop trip has no Earlier and no Today label, only its own earlier days", () => {
      const one = trip("2026-12-02", "mun").slice(0, 1).map((s) => ({ ...s, legAfter: null }));
      const { container } = render(<DayByDay stops={one} initialOpenId="mun" startAtToday={{ hereId: "mun" }} />);
      expect(earlier(container)).toBeNull();
      expect(container.querySelector("[data-route-today-label]")).toBeNull();
      expect(container.querySelector("[data-route-earlier-days]")).toHaveTextContent("1 earlier day in Munich");
      expect(dayIds(container)).toEqual(["2026-12-02"]);
    });

    it("lists a Stop opened by hand from its first day", async () => {
      const { container } = at("2026-12-08", "par");
      await userEvent.click(screen.getByRole("button", { name: "Show Rome" }));
      expect(dayIds(container)).toEqual(["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    });
  });

  describe("a travel day", () => {
    it.each([
      ["with Transport", true],
      ["without Transport", false],
    ])("%s, opens the Stop being left and the Stop being reached, with today's row under a Today label between them", (_, transport) => {
      const { container } = at("2026-12-06", "lon", { transport });
      expect(openIds(container)).toEqual(["lon", "par"]);
      const label = container.querySelector<HTMLElement>("[data-route-today-label]")!;
      expect(label).toHaveTextContent("Today");
      expect(label).toHaveTextContent("Leaving London");
      const left = container.querySelector("[data-stop-open='lon']")!;
      const reached = container.querySelector("[data-stop-open='par']")!;
      expect(left.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(label.compareDocumentPosition(reached) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(left as HTMLElement).getByRole("button", { name: "Show 3 days in London" })).toBeInTheDocument();
      expect(within(reached as HTMLElement).getAllByTestId("share-day")[0]).toHaveAttribute("aria-current", "date");
      expect(earlier(container)).toHaveTextContent("Earlier: Munich");
      if (transport) {
        const leg = screen.getByText("Train to Paris").closest("[data-share-leg]")!;
        expect(label.compareDocumentPosition(leg) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(leg.compareDocumentPosition(reached) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      } else {
        expect(container.querySelector("[data-share-leg]")).toBeNull();
      }
    });

    it("keeps both open once they have arrived, while it is still the day they left", () => {
      const { container } = at("2026-12-06", "par");
      expect(openIds(container)).toEqual(["lon", "par"]);
      expect(container.querySelector("[data-route-today-label]")).not.toBeNull();
    });
  });

  describe("picking a Stop folded inside Earlier", () => {
    it("from the Stop menu opens Earlier and that Stop, and scrolls to it", async () => {
      const { container } = at("2026-12-08", "par");
      await userEvent.click(screen.getByRole("button", { name: "Paris" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Munich" }));
      await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-stop-mun", expect.anything()));
      expect(container.querySelector("[data-stop-open='mun']")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Hide earlier Stops" })).toBeInTheDocument();
      expect(container.querySelector("[data-stop-open='par']")).not.toBeNull();
    });

    it("from the sidebar opens Earlier and that Stop, and scrolls to it", async () => {
      const { container } = at("2026-12-08", "par");
      await userEvent.click(within(screen.getByRole("navigation", { name: "Stops" })).getByRole("button", { name: /London/ }));
      await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-stop-lon", expect.anything()));
      expect(container.querySelector("[data-stop-open='lon']")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Hide earlier Stops" })).toBeInTheDocument();
    });
  });

  describe("links down to a day", () => {
    const withLink = (href: string) =>
      render(
        <>
          <a href={href}>go</a>
          <DayByDay stops={trip("2026-12-08", "par")} initialOpenId="par" startAtToday={{ hereId: "par" }} />
        </>,
        { wrapper: MotionProvider },
      );
    afterEach(() => window.history.replaceState(null, "", "/"));

    it("today's link lands on today's row, which is already open", async () => {
      const { container } = withLink("#share-day-2026-12-08");
      expect(container.querySelector("#share-day-2026-12-08")).toHaveAttribute("aria-current", "date");
      await userEvent.click(screen.getByRole("link", { name: "go" }));
      await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-day-2026-12-08", expect.anything()));
      expect(container.querySelector("[data-route-earlier-days] [aria-expanded='false']")).not.toBeNull();
    });

    it("a link to an earlier day of the current Stop opens its earlier days", async () => {
      const { container } = withLink("#share-day-2026-12-06");
      await userEvent.click(screen.getByRole("link", { name: "go" }));
      await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-day-2026-12-06", expect.anything()));
      expect(container.querySelector("#share-day-2026-12-06")).not.toBeNull();
    });

    it("a link to a day of a finished Stop opens Earlier and that Stop", async () => {
      const { container } = withLink("#share-day-2026-12-04");
      await userEvent.click(screen.getByRole("link", { name: "go" }));
      await waitFor(() => expect(scrollToId).toHaveBeenLastCalledWith("share-day-2026-12-04", expect.anything()));
      expect(container.querySelector("#share-day-2026-12-04")).not.toBeNull();
    });
  });

  describe("the page's refresh", () => {
    it("opens the newly current Stop and moves today, closing nothing the viewer opened by hand", async () => {
      const { container, rerender } = at("2026-12-09", "par");
      await userEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
      await userEvent.click(screen.getByRole("button", { name: "Show Munich" }));
      rerender(<DayByDay stops={trip("2026-12-10", "rom")} initialOpenId="rom" startAtToday={{ hereId: "rom" }} />);
      await waitFor(() => expect(container.querySelector("[data-stop-open='rom']")).not.toBeNull());
      expect(container.querySelector("[aria-current='date']")!.id).toBe("share-day-2026-12-10");
      expect(earlier(container)).toHaveTextContent("Earlier: Munich, London");
      expect(screen.getByRole("button", { name: "Hide earlier Stops" })).toBeInTheDocument();
      expect(container.querySelector("[data-stop-open='mun']")).not.toBeNull();
    });

    it("leaves a Stop the viewer hid hidden while it is still proposed, and opens what is new", async () => {
      const { container, rerender } = at("2026-12-09", "par");
      await userEvent.click(screen.getByRole("button", { name: "Hide Paris" }));
      await waitFor(() => expect(container.querySelector("[data-stop-open='par']")).toBeNull());
      rerender(<DayByDay stops={trip("2026-12-10", "par")} initialOpenId="par" startAtToday={{ hereId: "par" }} />);
      await waitFor(() => expect(container.querySelector("[data-stop-open='rom']")).not.toBeNull());
      expect(container.querySelector("[data-route-today-label]")).toHaveTextContent("Leaving Paris");
      expect(container.querySelector("[data-stop-open='par']")).toBeNull();
    });
  });

  describe("the sidebar follows the scroll", () => {
    let callback: IntersectionObserverCallback;
    beforeEach(() => {
      vi.stubGlobal(
        "IntersectionObserver",
        vi.fn(function (this: unknown, cb: IntersectionObserverCallback) {
          callback = cb;
          return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn(), takeRecords: vi.fn() };
        }),
      );
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
    });
    const fire = () => act(() => callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    const active = (c: HTMLElement) => c.querySelector("[data-slot='stop-index-active']")?.closest("button")?.textContent ?? "";
    const box = (el: Element, top: number, bottom: number) => {
      (el as HTMLElement).getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
    };

    it("treats folded Earlier as one target, for the last finished Stop", () => {
      const probe = window.innerHeight * 0.3;
      const { container } = at("2026-12-08", "par");
      const targets = Array.from(container.querySelectorAll("[data-share-stop]"));
      expect(targets.map((t) => t.getAttribute("data-share-stop"))).toEqual(["lon", "par", "rom"]);
      box(targets[0], probe - 50, probe + 20);
      box(targets[1], probe + 20, probe + 900);
      box(targets[2], probe + 900, probe + 1000);
      fire();
      expect(active(container)).toContain("London");
    });

    it("re-observes when Earlier opens or closes, and not when a Stop does", async () => {
      at("2026-12-08", "par");
      const built = () => vi.mocked(IntersectionObserver).mock.calls.length;
      const before = built();
      await userEvent.click(screen.getByRole("button", { name: "Show Rome" }));
      await userEvent.click(screen.getByRole("button", { name: "Hide Paris" }));
      expect(built()).toBe(before);
      await userEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
      expect(built()).toBe(before + 1);
    });

    it("once Earlier is open, reads the Stops inside it instead", async () => {
      const probe = window.innerHeight * 0.3;
      const { container } = at("2026-12-08", "par");
      await userEvent.click(screen.getByRole("button", { name: "Show earlier Stops" }));
      const targets = Array.from(container.querySelectorAll("[data-share-stop]"));
      expect(targets.map((t) => t.getAttribute("data-share-stop"))).toEqual(["mun", "lon", "par", "rom"]);
      box(targets[0], probe - 100, probe + 10);
      box(targets[1], probe + 10, probe + 200);
      box(targets[2], probe + 200, probe + 900);
      box(targets[3], probe + 900, probe + 1000);
      fire();
      expect(active(container)).toContain("Munich");
    });
  });
});

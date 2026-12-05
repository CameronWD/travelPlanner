import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import * as React from "react";

const requireTripAccess = vi.fn();
vi.mock("@/lib/guards", () => ({ requireTripAccess: (id: string) => requireTripAccess(id) }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn(async () => ({ name: "Christmas in Europe", members: [] })) }));
vi.mock("@/components/trip/trip-header-trailing", () => ({ TripHeaderTrailing: () => <div data-testid="trip-header-trailing" /> }));
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: React.ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
// Task 16 (spec H4): the section tiles get a staggered mount entrance. A
// passthrough mock (forwarding props, mirrors phase-planning.test.tsx) keeps
// this test focused on structure rather than a real Motion animation's timing.
let capturedListProps: Record<string, unknown> | undefined;
vi.mock("@/components/ui/animated-list", () => ({
  AnimatedList: ({
    children,
    className,
    as = "div",
    staggerOnMount,
    ...rest
  }: { children?: React.ReactNode; className?: string; as?: string; staggerOnMount?: boolean } & Record<string, unknown>) => {
    capturedListProps = { className, as, staggerOnMount, ...rest };
    return React.createElement(as, { className, ...rest }, children);
  },
  AnimatedItem: ({
    children,
    className,
    as = "div",
  }: {
    children?: React.ReactNode;
    className?: string;
    as?: string;
    index?: number;
  }) => React.createElement(as, { className }, children),
}));

import userEvent from "@testing-library/user-event";
import { OPEN_FEEDBACK_EVENT } from "@/components/feedback/feedback-events";
import TripMorePage, { metadata } from "./page";

beforeEach(() => requireTripAccess.mockReset());

async function renderPage() {
  render(await TripMorePage({ params: Promise.resolve({ tripId: "t1" }) }));
}

describe("the trip's More page", () => {
  it("is titled More", () => {
    expect(metadata.title).toBe("More");
  });

  it("guards access before rendering", async () => {
    await renderPage();
    expect(requireTripAccess).toHaveBeenCalledWith("t1");
  });

  it("renders its own h1 (PageHeader) with the trip name as eyebrow", async () => {
    await renderPage();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("More");
    expect(screen.getByText("Christmas in Europe")).toBeInTheDocument();
  });

  it("shows ten section tiles, each a link to its route, Calendar first and Help last", async () => {
    await renderPage();
    const tiles = within(screen.getByRole("list", { name: "Trip sections" })).getAllByRole("link");
    expect(tiles.map((a) => a.getAttribute("href"))).toEqual([
      "/trips/t1/calendar",
      "/trips/t1/summary",
      "/trips/t1/reviews",
      "/trips/t1/journal",
      "/trips/t1/snacks",
      "/trips/t1/checklists",
      "/trips/t1/files",
      "/trips/t1/activity",
      "/trips/t1/settings",
      "/trips/t1/help",
    ]);
    expect(tiles[0]).toHaveTextContent("Calendar");
    expect(tiles[0]).toHaveTextContent("Every day at once, as a month or a list");
    expect(tiles[9]).toHaveTextContent("Help");
    expect(tiles[9]).toHaveTextContent("How to use Teepee");
  });

  it("lists Snacks after Journal", async () => {
    await renderPage();
    const tiles = within(screen.getByRole("list", { name: "Trip sections" })).getAllByRole("link");
    const hrefs = tiles.map((a) => a.getAttribute("href"));
    const snacks = tiles[hrefs.indexOf("/trips/t1/snacks")];
    expect(hrefs.indexOf("/trips/t1/snacks")).toBe(hrefs.indexOf("/trips/t1/journal") + 1);
    expect(snacks).toHaveTextContent("Snacks");
    expect(snacks).toHaveTextContent("What you ate, and what you each made of it");
  });

  it("leads with a Feedback card that opens Feedback", async () => {
    await renderPage();
    const items = within(screen.getByRole("list", { name: "Trip sections" })).getAllByRole("listitem");
    expect(items).toHaveLength(11);
    const card = within(items[0]!).getByRole("button", { name: /Feedback/ });
    const opened = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
    await userEvent.setup().click(card);
    window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("describes every section in one line", async () => {
    await renderPage();
    for (const line of [
      "What happened, day by day",
      "Things to tick off before and during",
      "Tickets, bookings and documents",
      "What everyone’s changed",
      "Travellers, sharing, digests and details",
      "Claude’s check of the plan, and what it found",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  // Task 16 (spec H4): the section tiles get a staggered mount entrance.
  it("wraps the section tiles in an AnimatedList with staggerOnMount", async () => {
    await renderPage();
    const list = screen.getByRole("list", { name: "Trip sections" });
    // AnimatedList renders the AnimatePresence-managed items straight into the
    // given tag (no extra wrapper element), so the accessible list is still
    // the same <ul> carrying the section <li>s.
    expect(list.tagName).toBe("UL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(11);
    expect(capturedListProps?.as).toBe("ul");
    expect(capturedListProps?.staggerOnMount).toBe(true);
  });
});

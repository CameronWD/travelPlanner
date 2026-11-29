import type { Route } from "next";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DayHeader, WIDEST_HEADING } from "@/components/trip/day/day-header";
import { dayHeading } from "@/lib/day-view-model";

// vi.hoisted: the mock factory runs when ./day-header is first imported,
// which is before a plain top-level `const` here would be initialised.
const hoisted = vi.hoisted(() => ({ links: [] as Array<Record<string, unknown>> }));
vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stripped so it never reaches the DOM
  default: ({ href, children, onNavigate: _n, transitionTypes, ...r }: { href: string; children: React.ReactNode } & Record<string, unknown>) => {
    hoisted.links.push({ href, transitionTypes });
    return <a href={href} {...r}>{children}</a>;
  },
}));
vi.mock("@/components/trip/share-chooser", () => ({ ShareTripButton: () => <button aria-label="Share" /> }));
vi.mock("@/components/trip/notification-bell", () => ({ NotificationBell: () => <button aria-label="Notifications" /> }));
vi.mock("@/components/shell/trip-switcher", () => ({ TripSwitcherFromContext: () => <button aria-label="Switch trip" /> }));

describe("DayHeader", () => {
  it("WIDEST_HEADING is what dayHeading produces for the widest plausible date", () => {
    expect(dayHeading("2026-12-30", "2025-12-20", "2026-12-31")).toBe(WIDEST_HEADING);
  });
  it("h1 is the date; eyebrow and sub line; arrows are links with day labels; disabled at the boundary", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="DAY 9 OF 36 · EUROPE" heading="Sat 12 Dec" subLine="Strasbourg, France · CET · night 3 of 4" subLineCompact="Strasbourg · CET · night 3 of 4" dayTitle={null} prevHref={"/trips/t1/day/2026-12-11" as Route} nextHref={null} prevLabel="Previous day: Fri 11 Dec" nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+ Add to this day</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "Sat 12 Dec" })).toBeInTheDocument();
    expect(screen.getByText("DAY 9 OF 36 · EUROPE")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous day: Fri 11 Dec" })).toHaveAttribute("href", "/trips/t1/day/2026-12-11");
    expect(screen.getByLabelText("Next day")).toHaveAttribute("aria-disabled", "true");
    // 12px radius (this repo's rounded-xl is 24px, which would make a pill).
    expect(screen.getByRole("link", { name: "Previous day: Fri 11 Dec" }).className.split(/\s+/)).toContain("rounded-[12px]");
    expect(screen.getByLabelText("Next day").className.split(/\s+/)).toContain("rounded-[12px]");
    expect(screen.getByText("Strasbourg, France · CET · night 3 of 4").className).toContain("md:block");
    expect(screen.getByText("Strasbourg · CET · night 3 of 4").className).toContain("md:hidden");
  });
  it("marks today in the heading's eyebrow with a Today label, and no other day", () => {
    const props = { tripId: "t1", tripSlug: "t1", eyebrow: "DAY 9 OF 36 · EUROPE", heading: "Sat 12 Dec", subLine: "", subLineCompact: "", dayTitle: null, prevHref: null, nextHref: null, prevLabel: null, nextLabel: null, unreadCount: 0, recent: [], members: [], addButton: null };
    const { unmount } = render(<DayHeader {...props} isToday />);
    expect(document.querySelector('[data-slot="day-today-mark"]')).toHaveTextContent("Today");
    expect(screen.getByText("DAY 9 OF 36 · EUROPE", { exact: false })).toBeInTheDocument();
    unmount();
    render(<DayHeader {...props} />);
    expect(document.querySelector('[data-slot="day-today-mark"]')).toBeNull();
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("shows the Day title and the right-hand bell, members link and add button", () => {
    const members = [{ id: "u1", name: "Cam", email: "c@x", image: null }];
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle="Christmas markets" prevHref={null} nextHref={"/trips/t1/day/2026-12-13" as Route} prevLabel={null} nextLabel="Next day: Sun 13 Dec" unreadCount={2} recent={[]} members={members} addButton={<button>+ Add to this day</button>} />);
    expect(screen.getByText("Christmas markets")).toBeInTheDocument();
    expect(screen.getByLabelText("Previous day")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Next day: Sun 13 Dec" })).toHaveAttribute("href", "/trips/t1/day/2026-12-13");
    expect(screen.getAllByRole("button", { name: "Notifications" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Travellers (1)" })[0]).toHaveAttribute("href", "/trips/t1/settings#travellers");
    expect(screen.getAllByRole("button", { name: "+ Add to this day" })).toHaveLength(2);
  });
  it("overlaps the Travellers' avatars with a background ring so both initials stay readable", () => {
    const members = [{ id: "u1", name: "Cam", email: "c@x", image: null }, { id: "u2", name: "Bea", email: "b@x", image: null }];
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={members} addButton={<button>+</button>} />);
    const row = screen.getAllByRole("link", { name: "Travellers (2)" })[0].firstElementChild as HTMLElement;
    expect(row.className).toContain("-space-x-1.5");
    for (const a of Array.from(row.children)) expect(a.className).toContain("ring-2 ring-background");
  });
  it("tags the arrows' navigations as day-back / day-forward for the body's View Transition (ADR 0063)", () => {
    hoisted.links.length = 0;
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle={null} prevHref={"/trips/t1/day/2026-12-11" as Route} nextHref={"/trips/t1/day/2026-12-13" as Route} prevLabel="Previous day: Fri 11 Dec" nextLabel="Next day: Sun 13 Dec" unreadCount={0} recent={[]} members={[]} addButton={<button>+</button>} />);
    expect(hoisted.links.find((l) => l.href === "/trips/t1/day/2026-12-11")?.transitionTypes).toEqual(["day-back"]);
    expect(hoisted.links.find((l) => l.href === "/trips/t1/day/2026-12-13")?.transitionTypes).toEqual(["day-forward"]);
  });
  it("wraps the changing heading text — and not the arrows — for the day-change crossfade (spec 2026-09-29 D4)", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="E" heading="Sat 12 Dec" subLine="Strasbourg" subLineCompact="Strasbourg" dayTitle="Markets" prevHref={"/trips/t1/day/2026-12-11" as Route} nextHref={"/trips/t1/day/2026-12-13" as Route} prevLabel="Previous day: Fri 11 Dec" nextLabel="Next day: Sun 13 Dec" unreadCount={0} recent={[]} members={[]} addButton={<button>+</button>} />);
    const text = document.querySelector('[data-slot="day-heading-text"]') as HTMLElement;
    expect(text).toContainElement(screen.getByRole("heading", { level: 1 }));
    for (const s of Array.from(document.querySelectorAll('[data-slot="day-sub-line"]'))) expect(text).toContainElement(s as HTMLElement);
    expect(text).not.toContainElement(screen.getByRole("link", { name: /Previous day/ }));
    expect(text).not.toContainElement(screen.getByRole("link", { name: /Next day/ }));
    expect(text).not.toContainElement(document.querySelector('[data-slot="day-heading-ghost"]') as HTMLElement);
  });
  it("below lg, a top bar carries the switcher pill and the bell (the trip header is hidden on this route)", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" tripName="Christmas in Europe" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+ Add to this day</button>} />);
    const bar = document.querySelector('[data-slot="day-trip-switcher"]') as HTMLElement;
    expect(bar.className).toContain("xl:hidden");
    expect(bar.querySelector('[data-slot="day-trip-switcher-pill"]')!.className).toContain("xl:hidden");
    expect(bar.querySelector('[aria-label="Switch trip"]')).not.toBeNull();
    const bell = bar.querySelector('[aria-label="Notifications"]') as HTMLElement;
    expect(bell.parentElement!.className).toContain("lg:hidden");
    expect(bell.parentElement!.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "items-center", "gap-2.5"]));
    expect(bell.parentElement).toContainElement(screen.getAllByRole("button", { name: "Share" })[0]);
    expect(screen.getAllByRole("button", { name: "Notifications" })).toHaveLength(3);
  });
  it("the md row carries the add button beside Share and the bell, so no width from md has none", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" tripName="Christmas in Europe" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+ Add to this day</button>} />);
    const bell = document.querySelector('[data-slot="day-trip-switcher"] [aria-label="Notifications"]') as HTMLElement;
    expect(bell.parentElement!.className).toContain("lg:hidden");
    expect(bell.parentElement).toContainElement(screen.getAllByRole("button", { name: "+ Add to this day" })[0]);
  });
  it("the Trip's name is not shown on the Day view at any width", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" tripName="Christmas in Europe" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+</button>} />);
    expect(document.querySelector('[data-slot="day-trip-name"]')).toBeNull();
  });
  it("the switcher, Share and bell row starts at md: hidden on a phone, whatever the day", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" tripName="Christmas in Europe" eyebrow="E" heading="Sat 12 Dec" subLine="" subLineCompact="" dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+</button>} />);
    const bar = document.querySelector('[data-slot="day-trip-switcher"]') as HTMLElement;
    expect(bar.className).toContain("max-md:hidden");
    expect(bar.className).toContain("xl:hidden");
    expect(bar.querySelector('[aria-label="Switch trip"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Notifications"]')).not.toBeNull();
  });
  describe("the arrows stay put between days (spec 2026-09-28 D2)", () => {
    const base = { tripId: "t1", tripSlug: "t1", prevHref: "/trips/t1/day/2026-12-11" as Route, nextHref: "/trips/t1/day/2026-12-13" as Route, prevLabel: "Previous day: Fri 11 Dec", nextLabel: "Next day: Sun 13 Dec", unreadCount: 0, recent: [], members: [], addButton: <button>+</button> };
    const variants = [
      { eyebrow: "DAY 9 OF 36 · EUROPE", heading: "Sat 12 Dec", subLine: "Strasbourg, France · CET · night 3 of 4", subLineCompact: "Strasbourg · CET · night 3 of 4", dayTitle: null },
      { eyebrow: "DAY 9 OF 36", heading: "Wed 30 Dec 2026", subLine: "", subLineCompact: "", dayTitle: null },
      { eyebrow: "DAY 10 OF 36 · A VERY LONG CHAPTER NAME THAT GOES ON", heading: "Sun 13 Dec", subLine: "Colmar", subLineCompact: "Colmar", dayTitle: "Christmas markets" },
      { eyebrow: "DAY 11 OF 36 · TRAVEL DAY", heading: "Mon 14 Dec", subLine: "Colmar → Basel · CET", subLineCompact: "Colmar → Basel · CET", dayTitle: "" },
    ];
    function shape() {
      const block = document.querySelector('[data-slot="day-title-block"]') as HTMLElement;
      const children = Array.from(block.children).map((c) => `${c.tagName}:${c.className}`);
      const row = block.parentElement as HTMLElement;
      const prev = screen.getByRole("link", { name: /Previous day/ });
      const next = screen.getByRole("link", { name: /Next day/ });
      return { row: row.className, children, prev: prev.className, next: next.className };
    }
    it("renders the same row, block and arrow classes whatever the day's text", () => {
      const shapes = variants.map((v) => {
        const { unmount } = render(<DayHeader {...base} {...v} />);
        const s = shape();
        unmount();
        return s;
      });
      for (const s of shapes.slice(1)) expect(s).toEqual(shapes[0]);
    });
    it("phone: arrows are pinned to the row's edges by a 44px | 1fr | 44px grid; desktop keeps the arrows beside the title", () => {
      render(<DayHeader {...base} {...variants[0]} />);
      const row = (document.querySelector('[data-slot="day-title-block"]') as HTMLElement).parentElement as HTMLElement;
      expect(row.className).toContain("grid-cols-[2.75rem_minmax(0,1fr)_2.75rem]");
      expect(row.className).toContain("md:flex");
    });
    it("desktop: a ghost of the widest heading sizes the block so the date's width never moves the arrows", () => {
      render(<DayHeader {...base} {...variants[0]} />);
      const ghost = document.querySelector('[data-slot="day-heading-ghost"]') as HTMLElement;
      expect(ghost).toHaveTextContent("Wed 30 Dec 2026");
      expect(ghost).toHaveAttribute("aria-hidden", "true");
      expect(ghost.className).toContain("hidden");
      expect(ghost.className).toContain("md:block");
      expect(ghost.className).toContain("h-0");
    });
    it("the title and sub-line slots are always rendered with a fixed height, empty when the day has none", () => {
      render(<DayHeader {...base} {...variants[1]} />);
      const title = document.querySelector('[data-slot="day-title-line"]') as HTMLElement;
      expect(title).toBeInTheDocument();
      expect(title.className).toContain("h-5");
      expect(title).toHaveTextContent("");
      const subs = document.querySelectorAll('[data-slot="day-sub-line"]');
      expect(subs).toHaveLength(2);
      for (const s of Array.from(subs)) expect(s.className.split(/\s+/)).toContain("min-h-5");
    });
    it("a long sub-line wraps to a centred second line instead of cutting off", () => {
      render(<DayHeader {...base} {...variants[2]} />);
      for (const s of Array.from(document.querySelectorAll('[data-slot="day-sub-line"]'))) {
        expect(s.className.split(/\s+/)).not.toContain("truncate");
        expect(s.className.split(/\s+/)).toContain("text-center");
      }
    });
    it("only the ghost and the date size the block: text lines are w-0 min-w-full, and the block never shrinks at md+", () => {
      render(<DayHeader {...base} {...variants[2]} />);
      const block = document.querySelector('[data-slot="day-title-block"]') as HTMLElement;
      expect(block.className).toContain("md:shrink-0");
      const lines = [screen.getByText(variants[2].eyebrow), document.querySelector('[data-slot="day-title-line"]')!, ...Array.from(document.querySelectorAll('[data-slot="day-sub-line"]'))];
      for (const l of lines) {
        expect(l.className.split(/\s+/)).toContain("w-0");
        expect(l.className.split(/\s+/)).toContain("min-w-full");
        expect(l.className.split(/\s+/)).not.toContain("w-full");
      }
    });
  });
  describe("desktop centring (spec 2026-09-29 D2)", () => {
    const props = { tripId: "t1", tripSlug: "t1", eyebrow: "E", heading: "Sat 12 Dec", subLine: "", subLineCompact: "", dayTitle: null, prevHref: "/trips/t1/day/2026-12-11" as Route, nextHref: "/trips/t1/day/2026-12-13" as Route, prevLabel: "Previous day: Fri 11 Dec", nextLabel: "Next day: Sun 13 Dec", unreadCount: 0, recent: [], members: [], addButton: <button>+</button> };
    it("from xl it is a grid whose right column is never narrower than the buttons: an empty spacer, the date with its arrows, the right cluster at the end", () => {
      render(<DayHeader {...props} />);
      const row = document.querySelector('[data-slot="day-header-row"]') as HTMLElement;
      expect(row.className).toContain("xl:grid");
      expect(row.className).toContain("xl:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)]");
      const spacer = row.querySelector('[data-slot="day-header-spacer"]') as HTMLElement;
      expect(spacer).toHaveAttribute("aria-hidden", "true");
      expect(spacer.className).toContain("hidden");
      expect(spacer.className).toContain("xl:block");
      const arrows = (document.querySelector('[data-slot="day-title-block"]') as HTMLElement).parentElement as HTMLElement;
      expect(arrows.className).toContain("lg:justify-center");
      expect(arrows.className).toContain("lg:flex-none");
      expect(row.querySelector('[data-slot="day-header-cluster"]')!.className).toContain("xl:justify-self-end");
    });
    it("the cluster sits in the upper row until xl, then in the date row's grid", () => {
      render(<DayHeader {...props} tripName="Christmas in Europe" members={[{ id: "u1", name: "Cam", email: "c@x", image: null }]} addButton={<button>+ Add to this day</button>} />);
      const upper = document.querySelector('[data-slot="day-pill-row-cluster"]') as HTMLElement;
      expect(upper.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "lg:flex", "flex-wrap", "ml-auto", "justify-end"]));
      expect(upper.parentElement!.className).toContain("xl:hidden");
      expect(upper.className).not.toMatch(/absolute|xl:hidden/);
      for (const label of ["Notifications", "Share", "Travellers (1)"]) expect(upper.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
      expect(upper.textContent).toContain("+ Add to this day");
      const row = document.querySelector('[data-slot="day-header-row"]') as HTMLElement;
      const lower = row.querySelector('[data-slot="day-header-cluster"]') as HTMLElement;
      expect(lower.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "xl:flex"]));
      expect(lower.className.split(/\s+/)).not.toContain("flex-wrap");
      expect(lower.className).not.toContain("@min-");
      expect(row.className).not.toContain("@min-");
      expect(row.className).toContain("lg:justify-center");
      expect(row.className).not.toMatch(/absolute/);
    });
    it("below lg nothing changes: the row is still flex, the arrows still sit start-aligned from md", () => {
      render(<DayHeader {...props} />);
      const row = document.querySelector('[data-slot="day-header-row"]') as HTMLElement;
      expect(row.className.split(/\s+/)).toContain("flex");
      const arrows = (document.querySelector('[data-slot="day-title-block"]') as HTMLElement).parentElement as HTMLElement;
      expect(arrows.className).toContain("md:justify-start");
    });
  });
  it("renders each public holiday line as a note under the header", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="E" heading="Tue 6 Jan" subLine="" subLineCompact="" holidays={["Epiphany (Germany): public holiday, expect closures", "Epiphany (Austria): public holiday, expect closures"]} dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+</button>} />);
    const notes = screen.getAllByRole("note");
    expect(notes.map((n) => n.textContent)).toEqual(["Epiphany (Germany): public holiday, expect closures", "Epiphany (Austria): public holiday, expect closures"]);
  });
  it("renders no note when the day has no public holiday", () => {
    render(<DayHeader tripId="t1" tripSlug="t1" eyebrow="E" heading="Tue 6 Jan" subLine="" subLineCompact="" dayTitle={null} prevHref={null} nextHref={null} prevLabel={null} nextLabel={null} unreadCount={0} recent={[]} members={[]} addButton={<button>+</button>} />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});

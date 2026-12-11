import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import { stopBandBorderClass, stopPillClass } from "@/lib/stop-colours";
import { PACKED_DAY_THRESHOLD } from "@/lib/flags";
import { MonthGrid } from "./month-grid";
import type { DayPlan } from "@/lib/itinerary";

function dayPlan(dateISO: string, itemCount: number): DayPlan {
  const stop = {
    id: "s1", name: "Paris", country: "France", timezone: "Europe/Paris",
    arriveDate: "2026-07-14", departDate: "2026-07-15", sortOrder: 0,
  };
  const timedItems = Array.from({ length: itemCount }, (_, i) => ({
    kind: "item" as const,
    item: { id: `i${i}`, title: `Item ${i}`, category: "sightseeing" },
  }));
  return { dateISO, stop, timedItems, untimedItems: [], transportEntries: [], accommodationEntries: [] };
}

describe("MonthGrid — location hero", () => {
  it("shows the stop name on every in-window day of the stop", () => {
    render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[dayPlan("2026-07-14", 2), dayPlan("2026-07-15", 0)]}
        tripStart="2026-07-14"
        tripEnd="2026-07-15"
      />,
    );
    expect(screen.getAllByText("Paris").length).toBeGreaterThanOrEqual(2);
  });

  it("keeps the things count chip for the compact grid", () => {
    render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[dayPlan("2026-07-14", 2)]}
        tripStart="2026-07-14"
        tripEnd="2026-07-14"
      />,
    );
    expect(screen.getByText(/2 things/)).toBeInTheDocument();
  });

  it("leaves a Skipped Item out of the things count", () => {
    const day = dayPlan("2026-07-14", 2);
    (day.timedItems[1].item as { skipped?: boolean }).skipped = true;
    render(<MonthGrid tripId="t1" monthAnchorISO="2026-07-01" days={[day]} tripStart="2026-07-14" tripEnd="2026-07-14" />);
    expect(screen.getByText(/1 thing\b/)).toBeInTheDocument();
    expect(screen.queryByText(/2 things/)).not.toBeInTheDocument();
  });

  it("shows no location on a gap day", () => {
    render(
      <MonthGrid tripId="t1" monthAnchorISO="2026-07-01" days={[]} tripStart="2026-07-14" tripEnd="2026-07-14" />,
    );
    expect(screen.queryByText("Paris")).not.toBeInTheDocument();
  });
});

describe("MonthGrid — Day titles (Task 5, CONTEXT.md \"Day title\")", () => {
  it("shows a titled date's Day title, truncated, under the date", () => {
    render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[dayPlan("2026-07-14", 0)]}
        tripStart="2026-07-14"
        tripEnd="2026-07-15"
        dayTitles={{ "2026-07-14": { title: "Sintra day trip", stopId: "s1" } }}
      />,
    );
    expect(screen.getByText("Sintra day trip")).toBeInTheDocument();
  });

  it("shows nothing extra for an untitled date", () => {
    render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[dayPlan("2026-07-14", 0)]}
        tripStart="2026-07-14"
        tripEnd="2026-07-15"
      />,
    );
    expect(screen.queryByText("Sintra day trip")).not.toBeInTheDocument();
  });
});

describe("MonthGrid — mobile containment (Step 1; kit tiles, Task 12b)", () => {
  // Pre-reskin the grid was a 560px-min table inside a horizontal scroller.
  // The kit (Days.jsx) fits all seven 50px tiles into a phone width instead,
  // so the containment guarantee is now "tiles may shrink", not "scroll".
  it("day grid fits the viewport: no min-width floor, tiles may shrink (min-w-0)", () => {
    const { container } = render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[]}
        tripStart="2026-07-01"
        tripEnd="2026-07-31"
      />,
    );
    // The day-cells grid is the second grid-cols-7 element (after the weekday header)
    const grids = container.querySelectorAll(".grid-cols-7");
    const dayGrid = grids[1];
    expect(dayGrid).toBeTruthy();
    expect(dayGrid.className).not.toMatch(/min-w-\[/);
    for (const cell of Array.from(dayGrid.children)) {
      expect(cell.classList.contains("min-w-0")).toBe(true);
    }
  });

  it("has no horizontal scroll wrapper", () => {
    const { container } = render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[]}
        tripStart="2026-07-01"
        tripEnd="2026-07-31"
      />,
    );
    expect(container.querySelector(".overflow-x-auto")).toBeNull();
  });
});

describe("MonthGrid — kit Days tiles (Task 12b)", () => {
  const JULY = { tripId: "t1", monthAnchorISO: "2026-07-01", tripStart: "2026-07-14", tripEnd: "2026-07-15" };

  it("marks today's tile with aria-current=\"date\" and lifts it (kit selected tile)", () => {
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 0), dayPlan("2026-07-15", 0)]} todayISO="2026-07-15" />);
    const today = screen.getByRole("link", { name: /Wed 15 Jul 2026/ });
    expect(today).toHaveAttribute("aria-current", "date");
    expect(today.className).toMatch(/shadow-hard-/);
    expect(screen.getByRole("link", { name: /Tue 14 Jul 2026/ })).not.toHaveAttribute("aria-current");
  });

  it("in-window days are links to the Day page named with the full date", () => {
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 2)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    expect(link).toHaveAttribute("href", "/trips/t1/day/2026-07-14");
    expect(link).toHaveAccessibleName(/Paris/);
    expect(link).toHaveAccessibleName(/2 things/);
  });

  it("names the stop's country in the tile label, and omits it when absent", () => {
    const noCountry = { ...dayPlan("2026-07-15", 0), stop: { ...dayPlan("2026-07-15", 0).stop!, country: null } };
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 0), noCountry as DayPlan]} />);
    expect(screen.getByRole("link", { name: /Tue 14 Jul 2026/ })).toHaveAccessibleName(/Paris, France/);
    const bare = screen.getByRole("link", { name: /Wed 15 Jul 2026/ });
    expect(bare).toHaveAccessibleName(/Paris/);
    expect(bare).not.toHaveAccessibleName(/France|null|undefined|, ,/);
  });

  it("the stop band and tile tint come from lib/stop-colours.ts", () => {
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 0)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    // sortOrder 0 → first stop hue.
    for (const cls of stopBandBorderClass(0).split(" ")) expect(link.classList.contains(cls)).toBe(true);
    for (const cls of stopPillClass(0).split(" ")) expect(link.classList.contains(cls)).toBe(true);
  });

  it("tiles are the kit shape: 2px outline, rounded, no pre-reskin table rules", () => {
    const { container } = render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 0)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    expect(link.className).toMatch(/\bborder-2\b/);
    expect(link.className).toMatch(/\brounded-(sm|md)\b/);
    expect(container.innerHTML).not.toMatch(/\bborder-r\b|\bborder-b\b|rounded-xl border border-border|bg-muted\/(20|40)/);
  });

  it("days outside the month are hidden placeholders, not dim table cells", () => {
    const { container } = render(<MonthGrid {...JULY} days={[]} />);
    // July 2026 starts on a Wednesday → Mon 29 + Tue 30 June pad the first week.
    const padding = container.querySelectorAll("[data-month-pad]");
    expect(padding.length).toBeGreaterThan(0);
    for (const cell of Array.from(padding)) {
      expect(cell).toHaveAttribute("aria-hidden", "true");
      expect(cell.className).toMatch(/\binvisible\b/);
    }
  });

  it("the things count is a kit chip; a packed day turns it coral", () => {
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", PACKED_DAY_THRESHOLD + 1), dayPlan("2026-07-15", 1)]} />);
    // The badge shows a bare number below `xl` and "N things" from `xl` (LA-022/053) —
    // both live in the DOM at once, so the visible "N things" text (unique — the
    // chip's own concatenated text differs from either child) anchors the query,
    // then `.parentElement` is the chip itself (no aria-label to key off: the
    // enclosing Link already names the day with "N things", so one on the chip
    // would be inert duplicate text).
    const packed = screen.getByText(`${PACKED_DAY_THRESHOLD + 1} things`).parentElement!;
    expect(packed.className).toMatch(/\bbg-coral\b/);
    expect(packed.className).toMatch(/\bborder-2\b/);
    const calm = screen.getByText("1 thing").parentElement!;
    expect(calm.className).not.toMatch(/\bbg-coral\b/);
  });

  it("shows a stop legend under the grid (kit legend chips), one chip per stop", () => {
    const berlin = { ...dayPlan("2026-07-15", 0), stop: { ...dayPlan("2026-07-15", 0).stop!, id: "s2", name: "Berlin", sortOrder: 1 } };
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 0), berlin]} />);
    const legend = screen.getByRole("list", { name: "Stops" });
    const chips = within(legend).getAllByRole("listitem");
    expect(chips.map((c) => c.textContent)).toEqual(["Paris", "Berlin"]);
    for (const cls of stopPillClass(1).split(" ")) expect(chips[1].classList.contains(cls)).toBe(true);
  });

  it("names the check-in glyph for screen readers and appends it to the tile label (Task 15 H1)", () => {
    const day: DayPlan = {
      ...dayPlan("2026-07-14", 0),
      accommodationEntries: [
        {
          kind: "accommodation-checkin",
          accommodation: { id: "a1", stopId: "s1", name: "Hotel Paris", checkIn: "2026-07-14", checkOut: "2026-07-16" },
        },
      ],
    };
    render(<MonthGrid {...JULY} days={[day]} />);
    expect(screen.getByRole("img", { name: "Check-in" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tue 14 Jul 2026/ })).toHaveAccessibleName(/check-in/);
  });

  it("names the check-out glyph for screen readers and appends it to the tile label (Task 15 H1)", () => {
    const day: DayPlan = {
      ...dayPlan("2026-07-15", 0),
      accommodationEntries: [
        {
          kind: "accommodation-checkout",
          accommodation: { id: "a1", stopId: "s1", name: "Hotel Paris", checkIn: "2026-07-10", checkOut: "2026-07-15" },
        },
      ],
    };
    render(<MonthGrid {...JULY} days={[day]} />);
    expect(screen.getByRole("img", { name: "Check-out" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Wed 15 Jul 2026/ })).toHaveAccessibleName(/check-out/);
  });

  it("appends the transport mode and direction to the tile label (Task 15 H1)", () => {
    const day: DayPlan = {
      ...dayPlan("2026-07-14", 0),
      transportEntries: [
        { kind: "transport-departure", transport: { id: "tr1", mode: "FLIGHT" }, arrivesSameDay: true },
      ],
    };
    render(<MonthGrid {...JULY} days={[day]} />);
    expect(screen.getByRole("link", { name: /Tue 14 Jul 2026/ })).toHaveAccessibleName(/flight departs/);
  });

  it("appends an arriving transport's mode and direction to the tile label (Task 15 H1)", () => {
    const day: DayPlan = {
      ...dayPlan("2026-07-15", 0),
      transportEntries: [{ kind: "transport-arrival", transport: { id: "tr2", mode: "TRAIN" } }],
    };
    render(<MonthGrid {...JULY} days={[day]} />);
    expect(screen.getByRole("link", { name: /Wed 15 Jul 2026/ })).toHaveAccessibleName(/train arrives/);
  });

  it("shows a Markers legend with Check-in, Check-out and each transport mode present in the month (Task 15 H1)", () => {
    const checkinDay: DayPlan = {
      ...dayPlan("2026-07-14", 0),
      accommodationEntries: [
        {
          kind: "accommodation-checkin",
          accommodation: { id: "a1", stopId: "s1", name: "Hotel Paris", checkIn: "2026-07-14", checkOut: "2026-07-16" },
        },
      ],
    };
    const transportDay: DayPlan = {
      ...dayPlan("2026-07-15", 0),
      transportEntries: [{ kind: "transport-arrival", transport: { id: "tr2", mode: "TRAIN" } }],
    };
    render(<MonthGrid {...JULY} days={[checkinDay, transportDay]} />);
    const legend = screen.getByRole("list", { name: "Markers" });
    expect(within(legend).getByText("Check-in")).toBeInTheDocument();
    expect(within(legend).getByText("Check-out")).toBeInTheDocument();
    expect(within(legend).getByText("Train")).toBeInTheDocument();
    expect(within(legend).queryByText("Flight")).not.toBeInTheDocument();
  });

  it("tablet day cells drop the country line and keep the badge inside the cell (LA-022 / LA-053)", () => {
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 2)]} />);
    const country = screen.getByText("France");
    expect(country.className).toContain("lg:block");
    expect(country.className).not.toContain("sm:block");
    expect(country.className).toContain("lg:text-meta");
    const badge = screen.getByText("2 things").parentElement!;
    expect(badge.className).toContain("max-w-full");
  });

  // LA-125 supersedes LA-022: a 2-line clamp still let one unbreakable word
  // overflow its line before `truncate`'s ellipsis could catch it. The cell
  // is a dense grid (September rule 2), so the city now clamps to a single
  // line with a `title` carrying the full name instead. See the "dense
  // cells clamp" describe block below for the full behaviour.
  it("keeps the city label on one line with a title, instead of a 2-line clamp (supersedes LA-022)", () => {
    render(<MonthGrid {...JULY} days={[dayPlan("2026-07-14", 1)]} />);
    const cellLabel = screen
      .getAllByText("Paris")
      .find((el) => el.closest("a") && el.className.includes("uppercase"))!;
    expect(cellLabel).not.toBeUndefined();
    expect(cellLabel.className).toContain("truncate");
    expect(cellLabel).toHaveAttribute("title", "Paris");
    expect(cellLabel.className).not.toContain("sm:line-clamp-2");
  });
});

describe("MonthGrid — dense cells clamp (September rule 2; W11, LA-125/126)", () => {
  const grid = (count: number) => (
    <MonthGrid tripId="t1" monthAnchorISO="2026-07-01" days={[dayPlan("2026-07-14", count)]} tripStart="2026-07-14" tripEnd="2026-07-14" />
  );
  it("truncates the city to one line with a title and never breaks inside a word", () => {
    render(grid(2));
    // "Paris" also appears in the stop legend below the grid (an <li>, not a
    // cell <span>), so the cell label is picked out by tag.
    const city = screen.getAllByText("Paris").find((el) => el.tagName === "SPAN" && el.closest("a"))!;
    expect(city).toHaveAttribute("title", "Paris");
    const classes = city.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["truncate", "shrink-0"]));
    for (const c of ["sm:line-clamp-2", "sm:whitespace-normal", "sm:break-words", "break-all"]) expect(classes).not.toContain(c);
  });
  it("hides the country below lg and keeps it on one line", () => {
    render(grid(0));
    const classes = screen.getByText("France").className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["hidden", "lg:block", "truncate", "shrink-0"]));
    expect(screen.getByText("France")).toHaveAttribute("title", "France");
  });
  it("the count chip never shrinks, sits last, and spells 'things' only when the cell is wide enough", () => {
    render(grid(2));
    const long = screen.getByText("2 things");
    const chip = long.parentElement!;
    const classes = chip.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["shrink-0", "mt-auto", "self-start"]));
    expect(classes).not.toContain("truncate");
    expect(long.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "@min-[104px]:inline"]));
    const shortCount = screen.getAllByText("2").find((el) => el.className.includes("@min-"))!;
    expect(shortCount.className.split(/\s+/)).toContain("@min-[104px]:hidden");
    const link = chip.closest("a")!;
    expect(link.className.split(/\s+/)).toContain("@container");
    expect(link.lastElementChild).toBe(chip);
  });
  it("marker icons wrap below lg and sit in a clipped, non-wrapping span at lg", () => {
    render(grid(0));
    const link = screen.getAllByText("Paris").find((el) => el.tagName === "SPAN" && el.closest("a"))!.closest("a")!;
    const iconRow = link.firstElementChild!.lastElementChild as HTMLElement;
    expect(iconRow.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex-wrap", "justify-end", "min-w-0", "sm:flex", "lg:flex-nowrap", "lg:overflow-hidden"]));
  });
});

describe("MonthGrid — public holidays", () => {
  it("marks a holiday cell and puts the lines in its accessible name and title", () => {
    render(
      <MonthGrid
        tripId="t1"
        monthAnchorISO="2026-07-01"
        days={[dayPlan("2026-07-14", 0), dayPlan("2026-07-15", 0)]}
        tripStart="2026-07-14"
        tripEnd="2026-07-15"
        holidayDates={{ "2026-07-14": ["Bastille Day (France): public holiday, expect closures"] }}
      />,
    );
    const cell = screen.getByRole("link", { name: /Bastille Day \(France\): public holiday, expect closures/ });
    expect(cell).toHaveAttribute("title", "Bastille Day (France): public holiday, expect closures");
    expect(cell.querySelector("[data-holiday]")).not.toBeNull();
    const other = screen.getAllByRole("link").find((l) => l !== cell)!;
    expect(other.querySelector("[data-holiday]")).toBeNull();
    expect(other).not.toHaveAttribute("title");
  });
});

describe("MonthGrid — desktop month (spec E5)", () => {
  const props = { tripId: "t1", monthAnchorISO: "2026-07-01", tripStart: "2026-07-14", tripEnd: "2026-07-15" };
  const withItems = (dateISO: string, items: Array<{ id: string; title: string; startTime?: string; surprise?: { youAreSurprised: boolean } }>): DayPlan => ({
    ...dayPlan(dateISO, 0),
    timedItems: items.filter((i) => i.startTime).map((i) => ({ kind: "item" as const, item: { category: "sightseeing", ...i } as never })),
    untimedItems: items.filter((i) => !i.startTime).map((i) => ({ kind: "item" as const, item: { category: "sightseeing", ...i } as never })),
  });

  it("names up to three things, timed first, then counts the rest", () => {
    const things = [
      { id: "a", title: "Lunch" }, { id: "b", title: "Louvre", startTime: "10:30" },
      { id: "c", title: "Dinner" }, { id: "d", title: "Walk" }, { id: "e", title: "Bar" },
      { id: "f", title: "Market" }, { id: "g", title: "Park" },
    ];
    render(<MonthGrid {...props} days={[withItems("2026-07-14", things)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    const list = link.querySelector("[data-day-things]")!;
    expect(Array.from(list.querySelectorAll("li")).map((li) => li.textContent)).toEqual(["10:30 Louvre", "Lunch", "Dinner", "+4 more"]);
  });

  it("does not name or count things hidden from the viewer as a Surprise", () => {
    const things = [
      { id: "a", title: "Louvre", startTime: "10:30" },
      { id: "b", title: "Surprise", startTime: "19:30", surprise: { youAreSurprised: true } },
    ];
    render(<MonthGrid {...props} days={[withItems("2026-07-14", things)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    expect(link.querySelector("[data-day-things]")!.textContent).toBe("10:30 Louvre");
    expect(link.getAttribute("aria-label")).toMatch(/1 thing\b/);
    expect(link.textContent).not.toMatch(/Surprise|2 things/);
  });

  it("is an even-row grid with no fixed height or clipping at lg, and one non-wrapping top row", () => {
    const { container } = render(<MonthGrid {...props} days={[withItems("2026-07-14", [{ id: "a", title: "x" }])]} />);
    expect(container.querySelector(".grid.grid-cols-7.gap-1:not([aria-hidden])")!.className).toMatch(/lg:auto-rows-fr/);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    expect(link.className).toMatch(/lg:h-auto/);
    expect(link.className).toMatch(/lg:overflow-visible/);
    const row = link.firstElementChild!;
    expect(row.className).toMatch(/\bflex-nowrap\b/);
    expect(row.querySelector("span.hidden")!.className).toMatch(/lg:flex-nowrap/);
  });

  it("draws one band per Stop per week row, named once, in the Stop colour, and the day still links to its Day view", () => {
    const { container } = render(<MonthGrid {...props} days={[dayPlan("2026-07-14", 0), dayPlan("2026-07-15", 0)]} />);
    const bands = container.querySelectorAll("[data-stop-band]");
    expect(bands).toHaveLength(1);
    expect(bands[0].textContent).toBe("Paris");
    expect((bands[0] as HTMLElement).style.gridColumn).toBe("2 / span 2");
    expect(screen.getByRole("link", { name: /Tue 14 Jul 2026/ })).toHaveAttribute("href", expect.stringContaining("/day/2026-07-14"));
  });

  it("keeps the room under the Stop band at every width from lg up", () => {
    render(<MonthGrid {...props} days={[dayPlan("2026-07-14", 0)]} />);
    const banded = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    expect(banded.className).toMatch(/\blg:pt-9\b/);
    expect(banded.className).not.toMatch(/\b(xl|2xl):p[ty]?-/);
  });

  it("puts the thing's title first, with the time only where the cell is wide", () => {
    const things = [{ id: "a", title: "Louvre", startTime: "10:30" }, { id: "b", title: "Lunch" }];
    render(<MonthGrid {...props} days={[withItems("2026-07-14", things)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    const [timed, untimed] = Array.from(link.querySelectorAll("[data-day-things] li"));
    expect(timed).toHaveAttribute("title", "10:30 Louvre");
    expect(timed).toHaveAttribute("aria-label", "10:30 Louvre");
    expect(timed.firstElementChild!.className).toMatch(/\bhidden\b.*@min-\[\d+px\]:inline/);
    expect(timed.lastChild!.textContent).toBe("Louvre");
    expect(untimed.querySelector("span")).toBeNull();
  });

  it("leaves the compact tile classes in place below lg", () => {
    render(<MonthGrid {...props} days={[dayPlan("2026-07-14", 1)]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    expect(link.className).toMatch(/h-\[50px\]/);
    expect(link.className).toMatch(/\bsm:h-24\b/);
    expect(link.className).toMatch(/\boverflow-hidden\b/);
  });

  it("places every tile and band explicitly, and a band starts in the cell of its first day", () => {
    const { container } = render(<MonthGrid {...props} days={[dayPlan("2026-07-14", 0), dayPlan("2026-07-15", 0)]} />);
    const grid = container.querySelector(".grid.grid-cols-7.gap-1:not([aria-hidden])")!;
    const tiles = Array.from(grid.children).filter((el) => !el.hasAttribute("data-stop-band")) as HTMLElement[];
    expect(tiles).toHaveLength(35);
    for (const el of Array.from(grid.children) as HTMLElement[]) {
      expect(el.style.gridRow).not.toBe("");
      expect(el.style.gridColumn).not.toBe("");
    }
    const first = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    const band = grid.querySelector("[data-stop-band]") as HTMLElement;
    expect(band.style.gridRow).toBe(first.style.gridRow);
    expect(band.style.gridColumn.split(" ")[0]).toBe(first.style.gridColumn);
    expect(band.className).toMatch(/pointer-events-none/);
  });

  it("shows three markers and +N at lg on a Changeover day with four (all four below lg)", () => {
    const day = {
      ...dayPlan("2026-07-14", 0),
      transportEntries: [
        { kind: "transport-arrival", transport: { id: "t1", mode: "TRAIN" } },
        { kind: "transport-departure", transport: { id: "t2", mode: "FLIGHT" } },
      ],
      accommodationEntries: [
        { kind: "accommodation-checkout", accommodation: { id: "a1" } },
        { kind: "accommodation-checkin", accommodation: { id: "a2" } },
      ],
    } as unknown as DayPlan;
    render(<MonthGrid {...props} days={[day]} />);
    const link = screen.getByRole("link", { name: /Tue 14 Jul 2026/ });
    const iconRow = link.firstElementChild!.lastElementChild as HTMLElement;
    const icons = Array.from(iconRow.querySelectorAll("svg"));
    expect(icons).toHaveLength(4);
    const hiddenAtLg = Array.from(iconRow.children).filter((c) => c.getAttribute("class")!.split(/\s+/).includes("lg:hidden"));
    expect(hiddenAtLg).toHaveLength(1);
    expect(iconRow.children[3]).toBe(hiddenAtLg[0]);
    const more = iconRow.lastElementChild!;
    expect(more.textContent).toBe("+1");
    expect(more.className).toMatch(/\bhidden\b.*lg:inline-flex/);
  });
});

describe("MonthGrid: a day cell (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    const { container } = render(<MonthGrid tripId="t1" monthAnchorISO="2026-07-01" days={[dayPlan("2026-07-14", 2)]} tripStart="2026-07-14" tripEnd="2026-07-14" />);
    const link = container.querySelector<HTMLAnchorElement>('a[href$="/day/2026-07-14"]')!;
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});

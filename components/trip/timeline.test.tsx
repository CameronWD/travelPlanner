import { describe, it, expect, vi } from "vitest";
import { render, screen, within, cleanup, fireEvent } from "@testing-library/react";
import { Timeline, dayHasEntries } from "./timeline";
import { HUE_CLASSES } from "@/lib/hues";
import { dayHasEntries as itineraryDayHasEntries } from "@/lib/itinerary";
import type { DayPlan, TransportDepartureEntry } from "@/lib/itinerary";
import type { DayEntryEditor, DayEntryTarget } from "./day-entry-link";
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
import { recordUsageAction } from "@/lib/usage/client";

// Timeline renders UnscheduleItemButton (a client island) on day-variant item
// rows when showUnschedule is set. That component pulls in the server-actions
// module and next/navigation's useRouter — mock both so this stays a pure
// component test, same pattern as unschedule-item-button.test.tsx.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/server/actions/items", () => ({
  unscheduleItem: vi.fn(),
  scheduleItem: vi.fn(),
  rescheduleItem: vi.fn(),
  tickTryEntry: vi.fn(),
}));
vi.mock("@/server/actions/flag-dismissals", () => ({ markFlagFine: vi.fn(), unmarkFlagFine: vi.fn() }));
vi.mock("@/server/actions/transport", () => ({ setTransportArrival: vi.fn() }));
vi.mock("@/server/actions/hop-modes", () => ({ setHopMode: vi.fn() }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn() }));
// The day page's click-to-open island — stubbed so these tests see only
// whether Timeline wraps a row title, and for which kind of entity.
vi.mock("./day-entry-link", () => ({
  DayEntryLink: (props: { target: DayEntryTarget; children: React.ReactNode }) => (
    <button data-testid="entry-link" data-kind={props.target.kind}>
      {props.children}
    </button>
  ),
}));

// ---------------------------------------------------------------------------
// Minimal DayPlan fixture with one timed and one untimed item
// ---------------------------------------------------------------------------

const ITEM_ID = "item-directions-1";
const ITEM_TITLE = "Tokyo Tower";

const UNTIMED_ITEM_ID = "item-untimed-1";
const UNTIMED_ITEM_TITLE = "Senso-ji Temple";

const dayPlan: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [
    {
      kind: "item",
      item: {
        id: ITEM_ID,
        title: ITEM_TITLE,
        category: "ACTIVITY",
        date: "2025-07-01",
        startTime: "10:00",
        endTime: "12:00",
      },
    },
  ],
  untimedItems: [
    {
      kind: "item",
      item: {
        id: UNTIMED_ITEM_ID,
        title: UNTIMED_ITEM_TITLE,
        category: "SIGHTSEEING",
        date: "2025-07-01",
      },
    },
  ],
  transportEntries: [],
  accommodationEntries: [],
};

const GOOGLE_URL = "https://maps.google.com/?q=Tokyo+Tower";

const emptyDay: DayPlan = {
  ...dayPlan,
  timedItems: [],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [],
};

// ---------------------------------------------------------------------------
// Fixtures for truncation tests
// ---------------------------------------------------------------------------

const LONG_ACCOMMODATION_NAME =
  "The Grand Luxurious Metropolitan Hotel And Spa At The Crossroads of Everything";

const dayPlanWithCheckin: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [
    {
      kind: "accommodation-checkin",
      accommodation: {
        id: "acc-1", bookingStateSet: false,
        stopId: "stop-1",
        name: LONG_ACCOMMODATION_NAME,
        checkIn: "2025-07-01",
        checkOut: "2025-07-03",
      },
    },
  ],
};

const dayPlanWithCheckout: DayPlan = {
  ...dayPlanWithCheckin,
  accommodationEntries: [
    {
      kind: "accommodation-checkout",
      accommodation: {
        id: "acc-1", bookingStateSet: false,
        stopId: "stop-1",
        name: LONG_ACCOMMODATION_NAME,
        checkIn: "2025-07-01",
        checkOut: "2025-07-03",
      },
    },
  ],
};

const LONG_DEP_PLACE = "Sydney Kingsford Smith International Airport Terminal 1";
const LONG_ARR_PLACE = "Singapore Changi International Airport Terminal 3";

const dayPlanWithTransport: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [],
  untimedItems: [],
  transportEntries: [
    {
      kind: "transport-departure",
      transport: {
        id: "tr-1", bookingStateSet: false,
        mode: "FLIGHT",
        depPlace: LONG_DEP_PLACE,
        arrPlace: LONG_ARR_PLACE,
      },
      arrivesSameDay: false,
    },
  ],
  accommodationEntries: [],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Timeline — overnight departure", () => {
  it("names the arrival day as a day label, never an ISO date", () => {
    const day: DayPlan = {
      ...dayPlanWithTransport,
      transportEntries: [
        { ...(dayPlanWithTransport.transportEntries[0] as TransportDepartureEntry), arrivesSameDay: false, arrivalDateISO: "2025-07-02" },
      ],
    };
    render(<Timeline day={day} variant="day" />);
    expect(screen.getByText("Arrives Wed 2 Jul")).toBeInTheDocument();
    expect(screen.queryByText(/2025-07-02/)).toBeNull();
  });
});

describe("Timeline — Day plan Item rows name their Item", () => {
  it("each timed and untimed Item row carries data-day-item with the Item's id", () => {
    render(<Timeline day={dayPlan} variant="day" size="large" />);
    const timed = screen.getByText(ITEM_TITLE).closest("[data-timeline-row]");
    const untimed = screen.getByText(UNTIMED_ITEM_TITLE).closest("[data-timeline-row]");
    expect(timed).toHaveAttribute("data-day-item", ITEM_ID);
    expect(untimed).toHaveAttribute("data-day-item", UNTIMED_ITEM_ID);
  });
});

describe("Timeline — an Item's warnings on the Day view", () => {
  const late = { id: "item-late-slot-x", message: "Tokyo Tower starts 10:00, but the 10:30 slot needs you there by 10:15." };
  const closed = { id: "item-closed-day-y", message: "Senso-ji Temple is closed that day." };

  it("shows each Item's warning as a line inside that Item's row, in the warning tint, not interactive", () => {
    render(<Timeline day={dayPlan} variant="day" size="large" itemFlags={{ [ITEM_ID]: [late], [UNTIMED_ITEM_ID]: [closed] }} />);
    const lateLine = screen.getByText(late.message).closest("[data-slot=day-flag]");
    const closedLine = screen.getByText(closed.message).closest("[data-slot=day-flag]");
    expect(lateLine?.closest("[data-day-item]")).toHaveAttribute("data-day-item", ITEM_ID);
    expect(closedLine?.closest("[data-day-item]")).toHaveAttribute("data-day-item", UNTIMED_ITEM_ID);
    expect(lateLine).toHaveClass("bg-sun");
    expect(within(lateLine as HTMLElement).getByLabelText("Warning")).toBeInTheDocument();
    expect(within(lateLine as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("without Flags passed in (Home's Today plan, the Calendar) no warning line renders", () => {
    const { container } = render(<Timeline day={dayPlan} variant="day" />);
    expect(container.querySelector("[data-slot=day-flag]")).toBeNull();
    cleanup();
    const agenda = render(<Timeline day={dayPlan} />);
    expect(agenda.container.querySelector("[data-slot=day-flag]")).toBeNull();
  });
});

describe("Timeline — per-hop directions link", () => {
  it("renders a directions link for a timed item when itemDirections is provided", () => {
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{ [ITEM_ID]: { google: GOOGLE_URL, apple: null } }}
      />,
    );

    const link = screen.getByRole("link", {
      name: `Directions to ${ITEM_TITLE}`,
    });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute("href", GOOGLE_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("does not render a directions link when itemDirections is absent", () => {
    render(<Timeline day={dayPlan} variant="day" />);

    expect(
      screen.queryByRole("link", { name: `Directions to ${ITEM_TITLE}` }),
    ).not.toBeInTheDocument();
  });

  it("does not render a directions link when itemDirections is an empty object", () => {
    render(<Timeline day={dayPlan} variant="day" itemDirections={{}} />);

    expect(
      screen.queryByRole("link", { name: `Directions to ${ITEM_TITLE}` }),
    ).not.toBeInTheDocument();
  });

  it("does not render a directions link when both google and apple urls are null", () => {
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{ [ITEM_ID]: { google: null, apple: null } }}
      />,
    );

    expect(
      screen.queryByRole("link", { name: `Directions to ${ITEM_TITLE}` }),
    ).not.toBeInTheDocument();
  });

  it("falls back to the apple url when google is null", () => {
    const appleUrl = "https://maps.apple.com/?q=Tokyo+Tower";
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{ [ITEM_ID]: { google: null, apple: appleUrl } }}
      />,
    );

    const link = screen.getByRole("link", {
      name: `Directions to ${ITEM_TITLE}`,
    });
    expect(link).toHaveAttribute("href", appleUrl);
  });

  it("renders a directions link for an untimed item when itemDirections is provided", () => {
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{
          [UNTIMED_ITEM_ID]: { google: "https://maps.google.com/?q=Sensoji", apple: null },
        }}
      />,
    );

    const link = screen.getByRole("link", {
      name: `Directions to ${UNTIMED_ITEM_TITLE}`,
    });
    expect(link).toBeInTheDocument();
  });

  it("renders the item title without a directions link when its id is not in itemDirections", () => {
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{ "some-other-id": { google: GOOGLE_URL, apple: null } }}
      />,
    );

    // Item title still renders
    expect(screen.getByText(ITEM_TITLE)).toBeInTheDocument();
    // But no directions link for it
    expect(
      screen.queryByRole("link", { name: `Directions to ${ITEM_TITLE}` }),
    ).not.toBeInTheDocument();
  });
});

describe("Timeline — check-in and check-out are rows on the Day view", () => {
  const timed = (day: DayPlan, kind: "accommodation-checkin" | "accommodation-checkout", over: Record<string, string>): DayPlan => ({
    ...day,
    accommodationEntries: [{ kind, accommodation: { ...day.accommodationEntries[0].accommodation, confirmation: "HX-4471", ...over } } as DayPlan["accommodationEntries"][number]],
  });

  it("check-in is an Item-shaped row with a LogIn tile, the time in the gutter, and no purple CHECK-IN card", () => {
    const day = timed(dayPlanWithCheckin, "accommodation-checkin", { name: "1 Bedroom private pool @Kuta", checkInTime: "15:00" });
    const { container } = render(<Timeline day={day} variant="day" size="large" />);
    const row = screen.getByText("Check in · 1 Bedroom private pool @Kuta").closest("[data-timeline-row]") as HTMLElement;
    expect(row).toHaveTextContent("15:00");
    const tile = within(row).getByTestId("timeline-tile");
    expect(tile.querySelector("svg")!.getAttribute("class")).toContain("lucide-log-in");
    expect(tile.className).toContain("bg-lilac");
    expect(screen.queryByText(/^check-in$/i)).toBeNull();
    expect(container.querySelector('[data-slot="stay-band"]')).toBeNull();
    expect(row).not.toHaveTextContent("HX-4471");
    expect(row).not.toHaveTextContent("No booking confirmation attached");
  });

  it("check-in without a time still has an (empty) time column", () => {
    render(<Timeline day={dayPlanWithCheckin} variant="day" size="large" />);
    const row = screen.getByText(`Check in · ${LONG_ACCOMMODATION_NAME}`).closest("[data-timeline-row]") as HTMLElement;
    expect(row.children).toHaveLength(3);
  });

  it("check-out is a row with a LogOut tile and no CHECK-OUT card", () => {
    const { container } = render(<Timeline day={dayPlanWithCheckout} variant="day" size="large" />);
    const row = screen.getByText(`Check out · ${LONG_ACCOMMODATION_NAME}`).closest("[data-timeline-row]") as HTMLElement;
    expect(within(row).getByTestId("timeline-tile").querySelector("svg")!.getAttribute("class")).toContain("lucide-log-out");
    expect(screen.queryByText(/^check-out$/i)).toBeNull();
    expect(container.querySelector('[data-slot="stay-band"]')).toBeNull();
  });
});

describe("Timeline — long-name wrapping (LA-021)", () => {
  it("check-in row text wraps instead of truncating, with no now-redundant title", () => {
    render(<Timeline day={dayPlanWithCheckin} variant="day" />);
    const span = screen.getByText(`Check-in: ${LONG_ACCOMMODATION_NAME}`);
    expect(span.className).not.toContain("truncate");
    expect(span.className).toContain("break-words");
    expect(span).not.toHaveAttribute("title");
  });

  it("check-out row text wraps instead of truncating, with no now-redundant title", () => {
    render(<Timeline day={dayPlanWithCheckout} variant="day" />);
    const span = screen.getByText(`Check-out: ${LONG_ACCOMMODATION_NAME}`);
    expect(span.className).not.toContain("truncate");
    expect(span.className).toContain("break-words");
    expect(span).not.toHaveAttribute("title");
  });

  it("transport departure from/to labels wrap instead of truncating for long place names", () => {
    render(<Timeline day={dayPlanWithTransport} variant="day" />);
    const depSpan = screen.getByText(LONG_DEP_PLACE);
    const arrSpan = screen.getByText(LONG_ARR_PLACE);
    for (const span of [depSpan, arrSpan]) {
      expect(span.className).not.toContain("truncate");
      expect(span.className).toContain("break-words");
      expect(span).not.toHaveAttribute("title");
    }
  });

  it("a long booking reference is cut short on one line instead of pushing the page sideways", () => {
    const REF = "GORSHUTTLE-2026-12-000417-NONREFUNDABLE";
    const entry = dayPlanWithTransport.transportEntries[0] as TransportDepartureEntry;
    render(<Timeline day={{ ...dayPlanWithTransport, transportEntries: [{ ...entry, transport: { ...entry.transport, reference: REF } }] }} variant="day" />);
    const pill = screen.getByText(REF);
    expect(pill.className).toContain("max-w-full");
    expect(pill.className).toContain("truncate");
  });
});

// ---------------------------------------------------------------------------
// Task-3 structural assertions: mobile-hardening (gutter width + title truncation)
// ---------------------------------------------------------------------------

const LONG_ITEM_TITLE =
  "A Very Long Timed Item Title That Would Overflow On A 320px Mobile Screen Without Truncation";

const dayPlanWithLongTimedTitle: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [
    {
      kind: "item",
      item: {
        id: "item-long-1", bookingStateSet: false,
        title: LONG_ITEM_TITLE,
        category: "ACTIVITY",
        date: "2025-07-01",
        startTime: "09:00",
        endTime: "11:00",
      },
    },
  ],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [],
};

describe("Timeline — mobile-hardening structural assertions (Task 3)", () => {
  it("timed item title span carries truncate class for overflow prevention", () => {
    const { container } = render(
      <Timeline day={dayPlanWithLongTimedTitle} variant="day" />,
    );
    const titleSpan = Array.from(container.querySelectorAll("span")).find(
      (s) => s.textContent === LONG_ITEM_TITLE,
    );
    expect(titleSpan).not.toBeUndefined();
    const cls = titleSpan!.className;
    expect(cls.match(/\btruncate\b/) || cls.match(/\bbreak-words\b/)).toBeTruthy();
  });

  // Playground reskin (Task 12a): the gutter is the kit Days time column
  // (Days.jsx: a 44px `--type-label` column), in tabular figures.
  // Was `w-9` (36px) + font-mono before the reskin.
  it("TimeGutter is the kit 44px time column (w-11) in tabular figures", () => {
    const { container } = render(
      <Timeline day={dayPlanWithLongTimedTitle} variant="day" />,
    );
    const gutterSpan = container.querySelector("span.w-11");
    expect(gutterSpan).not.toBeNull();
    expect(gutterSpan!.className).toMatch(/\bshrink-0\b/);
    expect(gutterSpan!.className).toMatch(/\btabular-nums\b/);
    expect(gutterSpan!.textContent).toBe("09:00");
  });

  it("timed item row body carries min-w-0 so the flex-1 card can shrink below its content's intrinsic width (Task 8 sweep fix)", () => {
    // Without min-w-0 on this flex-item card, the title/badge/Unschedule row
    // refuses to shrink below its content width, overflowing the 320px
    // viewport even though the title span itself truncates.
    const { container } = render(
      <Timeline day={dayPlanWithLongTimedTitle} variant="day" showUnschedule />,
    );
    // Reskin: the row body (title + actions) is the flex-1 track now, not a
    // left-bordered card — same min-w-0 guarantee.
    const body = container.querySelector("[data-timeline-row] .flex-1.min-w-0");
    expect(body).not.toBeNull();
    expect(body!.className).toMatch(/\bmin-w-0\b/);
  });
});

// ---------------------------------------------------------------------------
// Task-8 class-string regression tests: Bold-Modular day rows
// ---------------------------------------------------------------------------

const dayPlanWithTimedFood: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [
    {
      kind: "item",
      item: {
        id: "item-food-1", bookingStateSet: false,
        title: "Sushi Dinner",
        category: "FOOD",
        date: "2025-07-01",
        startTime: "19:00",
        endTime: "21:00",
      },
    },
  ],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [],
};

const dayPlanWithUntimedItem: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [],
  untimedItems: [
    {
      kind: "item",
      item: {
        id: "item-untimed-food-1", bookingStateSet: false,
        title: "Browse Tsukiji Market",
        category: "FOOD",
        date: "2025-07-01",
      },
    },
  ],
  transportEntries: [],
  accommodationEntries: [],
};

// Playground reskin (Task 12a) replaced the Task 8 shapes these used to pin
// (a 4px category-hued left border card for timed rows, a dashed card for
// untimed rows) with the kit timeline row: time · 28px hue tile · title/sub,
// rows split by a 2px dotted rule (Days.jsx / onthego.jsx Today).
describe("Timeline — kit day rows (Task 12a)", () => {
  it("day timed rows carry the category as a 2px-outlined hue tile (identity via lib/hues.ts)", () => {
    const { container } = render(<Timeline day={dayPlanWithTimedFood} variant="day" />);
    const tile = container.querySelector("[data-timeline-row] [data-testid='timeline-tile']");
    expect(tile).not.toBeNull();
    const cls = tile!.className.split(/\s+/);
    // FOOD → sun hue
    expect(cls).toContain(HUE_CLASSES.sun.fill);
    expect(cls).toContain("text-on-accent");
    expect(cls).toContain("border-2");
    expect(cls).toContain("border-border");
    expect(tile!.getAttribute("aria-hidden")).toBe("true");
  });

  it("day untimed rows use the same kit row (dotted divider), not a dashed card", () => {
    const { container } = render(<Timeline day={dayPlanWithUntimedItem} variant="day" />);
    const row = container.querySelector("[data-timeline-row]");
    expect(row).not.toBeNull();
    expect(row!.className).toMatch(/\bborder-dotted\b/);
    expect(container.querySelector(".border-dashed")).toBeNull();
  });

  it("day variant has none of the pre-reskin shapes", () => {
    for (const day of [dayPlan, dayPlanWithCheckin, dayPlanWithCheckout, dayPlanWithTransport, dayPlanWithTimedFood]) {
      const { container, unmount } = render(<Timeline day={day} variant="day" showUnschedule />);
      expect(container.innerHTML).not.toMatch(/shadow-soft|rounded-2xl|border-l-4|bg-hue-(leaf|pink)\/25|bg-primary\/5|font-mono/);
      unmount();
    }
  });

  it("the category name stays readable as text next to the hue tile", () => {
    render(<Timeline day={dayPlanWithTimedFood} variant="day" />);
    expect(screen.getByText("Food & Drink")).toBeInTheDocument();
  });

  it("the directions link keeps its accessible name and gets a ≥44px coarse-pointer hit area", () => {
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{ [ITEM_ID]: { google: GOOGLE_URL, apple: null } }}
      />,
    );
    const link = screen.getByRole("link", { name: `Directions to ${ITEM_TITLE}` });
    expect(link.className).toMatch(/min-h-11/);
    expect(link.className).toMatch(/min-w-11/);
  });

  it("an empty day renders the kit empty treatment in the day variant", () => {
    render(<Timeline day={emptyDay} variant="day" />);
    expect(screen.getByRole("heading", { name: "Nothing planned" })).toBeInTheDocument();
  });

  it("an empty day keeps the one-line fallback in the agenda variant (calendar, Task 12b)", () => {
    render(<Timeline day={emptyDay} variant="agenda" />);
    expect(screen.getByText("Nothing planned.")).toBeInTheDocument();
  });

  it("the agenda variant uses the same kit Days rows as the day variant (calendar, Task 12b)", () => {
    const { container } = render(<Timeline day={dayPlan} variant="agenda" />);
    const rows = container.querySelectorAll("[data-timeline-row]");
    // dayPlan: one timed + one untimed item.
    expect(rows).toHaveLength(2);
    expect(screen.getAllByTestId("timeline-tile")).toHaveLength(2);
    expect(container.innerHTML).not.toMatch(/px-2 py-1|bg-muted-foreground\/30/);
  });
});

describe("dayHasEntries (shared with phase-travelling)", () => {
  it("is the same helper phase-travelling imports from lib/itinerary (one check, both call sites)", () => {
    expect(dayHasEntries).toBe(itineraryDayHasEntries);
  });
  it("is false for a day with nothing on it", () => {
    expect(dayHasEntries(emptyDay)).toBe(false);
  });
  it("is true for items, transport or accommodation alone", () => {
    expect(dayHasEntries(dayPlan)).toBe(true);
    expect(dayHasEntries(dayPlanWithTransport)).toBe(true);
    expect(dayHasEntries(dayPlanWithCheckin)).toBe(true);
    expect(dayHasEntries(dayPlanWithUntimedItem)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Task-8 regression: address must appear on untimed day rows
// ---------------------------------------------------------------------------

const UNTIMED_ITEM_ADDRESS = "2-3-1 Asakusa, Taito City, Tokyo";

const dayPlanWithUntimedItemAddress: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [],
  untimedItems: [
    {
      kind: "item",
      item: {
        id: "item-untimed-addr-1", bookingStateSet: false,
        title: "Senso-ji Temple",
        category: "SIGHTSEEING",
        date: "2025-07-01",
        address: UNTIMED_ITEM_ADDRESS,
      },
    },
  ],
  transportEntries: [],
  accommodationEntries: [],
};

describe("Timeline — untimed day row address regression (Task 8 fix)", () => {
  it("renders the address for an untimed day item that has an address", () => {
    render(<Timeline day={dayPlanWithUntimedItemAddress} variant="day" />);
    expect(screen.getByText(UNTIMED_ITEM_ADDRESS)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Task 7 (LA-021 / LA-012): titles and addresses wrap instead of truncating
// — this component is shared with the public share page.
// ---------------------------------------------------------------------------

const WRAP_ITEM_TITLE = "Vatican Museums & Sistine Chapel";
const WRAP_ITEM_ADDRESS = "Sparkassenstraße 10, 80331 München, Germany";

const dayPlanWithWrappingItem: DayPlan = {
  dateISO: "2025-07-01",
  stop: {
    id: "stop-1",
    name: "Rome",
    timezone: "Europe/Rome",
    arriveDate: "2025-07-01",
    departDate: "2025-07-03",
    sortOrder: 0,
  },
  timedItems: [
    {
      kind: "item",
      item: {
        id: "item-wrap-1", bookingStateSet: false,
        title: WRAP_ITEM_TITLE,
        category: "SIGHTSEEING",
        date: "2025-07-01",
        startTime: "09:00",
        address: WRAP_ITEM_ADDRESS,
      },
    },
  ],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [],
};

describe("Timeline — item titles and addresses wrap (LA-021 / LA-012)", () => {
  it("item titles and addresses wrap instead of truncating", () => {
    render(<Timeline day={dayPlanWithWrappingItem} variant="day" />);
    const title = screen.getByText(WRAP_ITEM_TITLE);
    expect(title.className).not.toContain("truncate");
    expect(title.className).toContain("break-words");
    expect(title).not.toHaveAttribute("title");

    const address = screen.getByText(WRAP_ITEM_ADDRESS);
    expect(address.className).not.toContain("truncate");
    expect(address.className).toContain("break-words");
  });
});

// ---------------------------------------------------------------------------
// Task 7: reachable Unschedule control (P1-5 UI half)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Task 9: accommodation-times day ordering via orderDayEntries
// ---------------------------------------------------------------------------

const TIMED_ITEM_TITLE = "Museum Visit";

const dayWithCheckoutAndItems: DayPlan = {
  dateISO: "2025-07-05",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-05",
    sortOrder: 0,
  },
  timedItems: [
    {
      kind: "item",
      item: {
        id: "item-museum", bookingStateSet: false,
        title: TIMED_ITEM_TITLE,
        category: "SIGHTSEEING",
        date: "2025-07-05",
        startTime: "11:00",
      },
    },
  ],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [
    {
      kind: "accommodation-checkout",
      accommodation: {
        id: "acc-1", bookingStateSet: false,
        stopId: "stop-1",
        name: "Tokyo Hotel",
        checkIn: "2025-07-01",
        checkOut: "2025-07-05",
        checkOutTime: null,
      },
    },
  ],
};

const dayWithTimedCheckout: DayPlan = {
  dateISO: "2025-07-05",
  stop: {
    id: "stop-1",
    name: "Tokyo",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-01",
    departDate: "2025-07-05",
    sortOrder: 0,
  },
  timedItems: [
    {
      kind: "item",
      item: {
        id: "item-bakery", bookingStateSet: false,
        title: "Bakery",
        category: "FOOD",
        date: "2025-07-05",
        startTime: "08:00",
      },
    },
  ],
  untimedItems: [],
  transportEntries: [],
  accommodationEntries: [
    {
      kind: "accommodation-checkout",
      accommodation: {
        id: "acc-1", bookingStateSet: false,
        stopId: "stop-1",
        name: "Tokyo Hotel",
        checkIn: "2025-07-01",
        checkOut: "2025-07-05",
        checkOutTime: "10:00",
      },
    },
  ],
};

const dayWithCheckinAndTransport: DayPlan = {
  dateISO: "2025-07-05",
  stop: {
    id: "stop-2",
    name: "Osaka",
    timezone: "Asia/Tokyo",
    arriveDate: "2025-07-05",
    departDate: "2025-07-08",
    sortOrder: 1,
  },
  timedItems: [],
  untimedItems: [],
  transportEntries: [
    {
      kind: "transport-arrival",
      transport: {
        id: "tr-1", bookingStateSet: false,
        mode: "TRAIN",
        depPlace: "Tokyo",
        arrPlace: "Osaka",
      },
      arrTimeLabel: "09:30",
    },
  ],
  accommodationEntries: [
    {
      kind: "accommodation-checkin",
      accommodation: {
        id: "acc-2", bookingStateSet: false,
        stopId: "stop-2",
        name: "Osaka Hotel",
        checkIn: "2025-07-05",
        checkOut: "2025-07-08",
        checkInTime: null,
      },
    },
  ],
};

describe("Timeline — accommodation-times day ordering (Task 9)", () => {
  it("renders an untimed check-out before everything else on the day", () => {
    const { container } = render(<Timeline day={dayWithCheckoutAndItems} variant="day" />);
    const text = container.textContent ?? "";
    expect(text.indexOf("Check-out")).toBeLessThan(text.indexOf(TIMED_ITEM_TITLE));
  });

  it("slots a timed check-out at its time and shows the time in the gutter", () => {
    render(<Timeline day={dayWithTimedCheckout} variant="day" />);
    expect(screen.getByText("10:00")).toBeInTheDocument();
    // 08:00 bakery renders above the 10:00 check-out
    const text = document.body.textContent ?? "";
    expect(text.indexOf("Bakery")).toBeLessThan(text.indexOf("Check-out"));
  });

  it("renders an untimed check-in after transport entries", () => {
    const { container } = render(<Timeline day={dayWithCheckinAndTransport} variant="day" />);
    const text = container.textContent ?? "";
    expect(text.indexOf("Arrives")).toBeLessThan(text.indexOf("Check-in"));
  });
});

describe("Timeline — Unschedule control (Task 7)", () => {
  it("renders the Unschedule button for a timed item when showUnschedule is true and variant is day", () => {
    render(<Timeline day={dayPlan} variant="day" showUnschedule />);
    // dayPlan has both a timed and an untimed item — both should get the control.
    expect(screen.getAllByRole("button", { name: /unschedule/i })).toHaveLength(2);
  });

  it("does not render the Unschedule button when showUnschedule is absent", () => {
    render(<Timeline day={dayPlan} variant="day" />);
    expect(screen.queryByRole("button", { name: /unschedule/i })).not.toBeInTheDocument();
  });

  it("does not render the Unschedule button in the agenda variant even when showUnschedule is true", () => {
    render(<Timeline day={dayPlan} variant="agenda" showUnschedule />);
    expect(screen.queryByRole("button", { name: /unschedule/i })).not.toBeInTheDocument();
  });

  it("renders the Unschedule button for an untimed item when showUnschedule is true and variant is day", () => {
    render(<Timeline day={dayPlanWithUntimedItem} variant="day" showUnschedule />);
    expect(screen.getByRole("button", { name: /unschedule/i })).toBeInTheDocument();
  });
});

describe("Timeline — day-page entries open their details (editor)", () => {
  it("wraps entry titles in DayEntryLink when an editor is supplied, and not otherwise", () => {
    const editor: DayEntryEditor = {
      tripId: "t1", stops: [], items: { [ITEM_ID]: { id: ITEM_ID, title: ITEM_TITLE, category: "ACTIVITY", bookingStateSet: false, endAddress: null } },
      transports: {}, accommodations: {}, costsByOwner: {}, readFirst: false,
    };
    const { unmount } = render(<Timeline day={dayPlan} variant="day" editor={editor} />);
    const links = screen.getAllByTestId("entry-link");
    expect(links.map((l) => l.getAttribute("data-kind"))).toContain("item");
    expect(screen.getByRole("button", { name: ITEM_TITLE })).toBeInTheDocument();
    // The untimed item is not in the editor's map, so it stays a plain title.
    expect(screen.queryByRole("button", { name: UNTIMED_ITEM_TITLE })).toBeNull();
    unmount();
    render(<Timeline day={dayPlan} variant="day" />);
    expect(screen.queryByTestId("entry-link")).toBeNull();
  });

  it("wraps transport and accommodation titles when they are in the editor", () => {
    const editor: DayEntryEditor = {
      tripId: "t1",
      stops: [],
      items: {},
      transports: { "tr-1": { id: "tr-1", bookingStateSet: false, mode: "TRAIN", sortOrder: 0 } },
      accommodations: {
        "acc-2": {
          accommodation: { id: "acc-2", bookingStateSet: false, stopId: "stop-2", name: "Osaka Hotel", checkIn: "2025-07-05", checkOut: "2025-07-08" },
          stopDateRange: { arriveDate: "2025-07-05", departDate: "2025-07-08" },
        },
      },
      costsByOwner: {}, readFirst: false,
    };
    render(<Timeline day={dayWithCheckinAndTransport} variant="day" editor={editor} />);
    const kinds = screen.getAllByTestId("entry-link").map((l) => l.getAttribute("data-kind"));
    expect(kinds).toEqual(expect.arrayContaining(["transport", "accommodation"]));
    expect(screen.getByRole("button", { name: /Check-in: Osaka Hotel/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Arrives: Train/ })).toBeInTheDocument();
  });
});

describe("Timeline — Place category (map-pin icon)", () => {
  const PLACE_ITEM_TITLE = "Kyoto";

  const dayPlanWithPlace: DayPlan = {
    dateISO: "2025-07-01",
    stop: {
      id: "stop-1",
      name: "Tokyo",
      timezone: "Asia/Tokyo",
      arriveDate: "2025-07-01",
      departDate: "2025-07-03",
      sortOrder: 0,
    },
    timedItems: [
      {
        kind: "item",
        item: {
          id: "item-place-1", bookingStateSet: false,
          title: PLACE_ITEM_TITLE,
          category: "PLACE",
          date: "2025-07-01",
          startTime: "09:00",
          endTime: "10:00",
        },
      },
    ],
    untimedItems: [],
    transportEntries: [],
    accommodationEntries: [],
  };

  it("renders a timed item's title for the Place category without throwing", () => {
    render(<Timeline day={dayPlanWithPlace} variant="day" />);
    expect(screen.getByText(PLACE_ITEM_TITLE)).toBeInTheDocument();
  });
});

describe("Timeline — Anytime bucket grouped by Category", () => {
  const dayPlanWithTwoUntimedCategories: DayPlan = {
    dateISO: "2025-07-01",
    stop: {
      id: "stop-1",
      name: "Tokyo",
      timezone: "Asia/Tokyo",
      arriveDate: "2025-07-01",
      departDate: "2025-07-03",
      sortOrder: 0,
    },
    timedItems: [],
    untimedItems: [
      {
        kind: "item",
        item: {
          id: "item-untimed-food-2", bookingStateSet: false,
          title: "Browse Tsukiji Market",
          category: "FOOD",
          date: "2025-07-01",
        },
      },
      {
        kind: "item",
        item: {
          id: "item-untimed-sightseeing-1", bookingStateSet: false,
          title: "Senso-ji Temple",
          category: "SIGHTSEEING",
          date: "2025-07-01",
        },
      },
    ],
    transportEntries: [],
    accommodationEntries: [],
  };

  it("renders two group labels under Anytime, in CATEGORIES order", () => {
    render(<Timeline day={dayPlanWithTwoUntimedCategories} variant="day" />);
    const headings = screen.getAllByRole("heading", { level: 4 });
    expect(headings.map((h) => h.textContent)).toEqual(["Sightseeing", "Food & Drink"]);
  });
  it("a group label sits with its things: space above the group, none above its first row", () => {
    render(<Timeline day={dayPlanWithTwoUntimedCategories} variant="day" />);
    const heading = screen.getAllByRole("heading", { level: 4 })[0];
    expect(heading.className).not.toContain("mt-1");
    expect(heading.parentElement!.className).toContain("pt-4");
    expect(heading.parentElement!.className).toContain("[&>h4+*]:pt-1.5");
  });
});

describe("Timeline — Item hidden from shares (Task 9)", () => {
  const HIDDEN_ITEM_ID = "item-hidden-1";
  const HIDDEN_ITEM_TITLE = "Surprise anniversary dinner";
  const VISIBLE_ITEM_ID = "item-visible-1";
  const VISIBLE_ITEM_TITLE = "Morning walk";

  const dayPlanWithHiddenItem: DayPlan = {
    dateISO: "2025-07-01",
    stop: {
      id: "stop-1",
      name: "Tokyo",
      timezone: "Asia/Tokyo",
      arriveDate: "2025-07-01",
      departDate: "2025-07-03",
      sortOrder: 0,
    },
    timedItems: [
      {
        kind: "item",
        item: {
          id: HIDDEN_ITEM_ID,
          title: HIDDEN_ITEM_TITLE,
          category: "FOOD",
          date: "2025-07-01",
          startTime: "19:00",
          hiddenFromShares: true,
        },
      },
      {
        kind: "item",
        item: {
          id: VISIBLE_ITEM_ID,
          title: VISIBLE_ITEM_TITLE,
          category: "ACTIVITY",
          date: "2025-07-01",
          startTime: "08:00",
        },
      },
    ],
    untimedItems: [],
    transportEntries: [],
    accommodationEntries: [],
  };

  it("marks an Item hidden from shares with a labelled EyeOff icon", () => {
    render(<Timeline day={dayPlanWithHiddenItem} variant="day" />);
    const hiddenRow = screen.getByText(HIDDEN_ITEM_TITLE).closest("[data-timeline-row]") as HTMLElement;
    expect(within(hiddenRow).getByRole("img", { name: "Hidden from shares" })).toBeInTheDocument();
  });

  it("does not mark an Item that is not hidden from shares", () => {
    render(<Timeline day={dayPlanWithHiddenItem} variant="day" />);
    const visibleRow = screen.getByText(VISIBLE_ITEM_TITLE).closest("[data-timeline-row]") as HTMLElement;
    expect(within(visibleRow).queryByRole("img", { name: "Hidden from shares" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Task 9 (CONTEXT.md "Item photo", spec §I): Day view rows show the larger
// (64px) thumb when the Item has a photoUrl.
// ---------------------------------------------------------------------------

describe("Timeline — Item photo (Task 9)", () => {
  const PHOTO_ITEM_ID = "item-photo-1";
  const PHOTO_ITEM_TITLE = "Ramen alley";
  const NO_PHOTO_ITEM_ID = "item-no-photo-1";
  const NO_PHOTO_ITEM_TITLE = "Convenience store run";

  const dayPlanWithPhoto: DayPlan = {
    dateISO: "2025-07-01",
    stop: {
      id: "stop-1",
      name: "Tokyo",
      timezone: "Asia/Tokyo",
      arriveDate: "2025-07-01",
      departDate: "2025-07-03",
      sortOrder: 0,
    },
    timedItems: [
      {
        kind: "item",
        item: {
          id: PHOTO_ITEM_ID,
          title: PHOTO_ITEM_TITLE,
          category: "FOOD",
          date: "2025-07-01",
          startTime: "19:00",
          photoUrl: "/api/attachments/att-photo-1",
        },
      },
      {
        kind: "item",
        item: {
          id: NO_PHOTO_ITEM_ID,
          title: NO_PHOTO_ITEM_TITLE,
          category: "OTHER",
          date: "2025-07-01",
          startTime: "08:00",
        },
      },
    ],
    untimedItems: [],
    transportEntries: [],
    accommodationEntries: [],
  };

  it("shows the 64px item-photo-thumb on a row whose Item has a photoUrl", () => {
    render(<Timeline day={dayPlanWithPhoto} variant="day" />);
    const row = screen.getByText(PHOTO_ITEM_TITLE).closest("[data-timeline-row]") as HTMLElement;
    const thumb = within(row).getByTestId("item-photo-thumb");
    expect(thumb.className).toContain("size-16");
  });

  it("shows no item-photo-thumb on a row whose Item has no photoUrl", () => {
    render(<Timeline day={dayPlanWithPhoto} variant="day" />);
    const row = screen.getByText(NO_PHOTO_ITEM_TITLE).closest("[data-timeline-row]") as HTMLElement;
    expect(within(row).queryByTestId("item-photo-thumb")).not.toBeInTheDocument();
  });
});

// Day view redesign (spec 2026-09-27 §C, DAY_VIEW §2): 46px 13px/800 time
// column, 40px radius-12 tiles, 2px solid dividers. Opt-in via size="large"
// so Home's "day" timelines (and the calendar agenda) keep the kit rows.
describe("Timeline — Day view rows (size=\"large\")", () => {
  it("renders 40px radius-12 tiles, a 46px bold time column and solid dividers, centred on one line", () => {
    const { container } = render(<Timeline day={dayPlanWithTimedFood} variant="day" size="large" />);
    const row = container.querySelector("[data-timeline-row]")!;
    const tile = row.querySelector("[data-testid='timeline-tile']")!;
    expect(tile.className).toContain("size-10");
    expect(tile.className).toContain("rounded-sm");
    expect(row.className).toContain("items-center");
    expect(tile.querySelector("svg")!.getAttribute("class")).toContain("size-[18px]");
    const gutter = row.firstElementChild!;
    expect(gutter.className).toContain("w-[46px]");
    expect(gutter.className).toContain("text-meta");
    expect(gutter.className).toContain("font-extrabold");
    expect(row.className).not.toMatch(/\bborder-dotted\b/);
    expect(row.className).toContain("border-t-2");
  });
  it("a phone gives the title column room: a 38px gutter, a 32px tile and a tighter gap", () => {
    const { container } = render(<Timeline day={dayPlanWithTimedFood} variant="day" size="large" />);
    const row = container.querySelector("[data-timeline-row]")!;
    expect(row.firstElementChild!.className).toContain("max-md:w-[38px]");
    expect(row.querySelector("[data-testid='timeline-tile']")!.className).toContain("max-md:size-8");
    expect(row.className).toContain("max-md:gap-2");
  });
  it("a Check-in's name wraps instead of truncating, and the sun tile stays on transport only", () => {
    const { container } = render(<Timeline day={dayWithCheckinAndTransport} variant="day" size="large" />);
    const name = screen.getByText("Check in · Osaka Hotel");
    expect(name.className).toContain("break-words");
    expect(name.className).not.toContain("truncate");
    const fills = [...container.querySelectorAll("[data-testid='timeline-tile']")].map((t) => t.className);
    expect(fills.filter((c) => c.includes("bg-sun"))).toHaveLength(1);
    expect(fills.some((c) => c.includes("bg-lilac"))).toBe(true);
  });
  it("a Check-out's name wraps instead of truncating", () => {
    render(<Timeline day={dayWithCheckoutAndItems} variant="day" size="large" />);
    const name = screen.getByText(/^Check out · /);
    expect(name.className).toContain("break-words");
    expect(name.className).not.toContain("truncate");
  });
  it("a compact Check-in and Check-out title keeps normal line spacing when it wraps", () => {
    render(<Timeline day={dayWithCheckinAndTransport} variant="day" />);
    const inTitle = screen.getByText("Check-in: Osaka Hotel");
    expect(inTitle.className).toContain("leading-5");
    expect(inTitle.className).not.toContain("leading-7");
    cleanup();
    render(<Timeline day={dayWithCheckoutAndItems} variant="day" />);
    const outTitle = screen.getByText(/^Check-out:/);
    expect(outTitle.className).toContain("leading-5");
    expect(outTitle.className).not.toContain("leading-7");
  });
  it("the default size keeps the neutral stay tile and no StayCard", () => {
    const { container } = render(<Timeline day={dayWithCheckinAndTransport} variant="day" />);
    expect(container.querySelector("[data-slot='stay-band']")).toBeNull();
    expect(screen.queryByText("Check in · Osaka Hotel")).toBeNull();
    expect(screen.getByText("Check-in: Osaka Hotel")).toBeInTheDocument();
  });
  it("the default size keeps the kit 28px tile and dotted rule", () => {
    const { container } = render(<Timeline day={dayPlanWithTimedFood} variant="day" />);
    const row = container.querySelector("[data-timeline-row]")!;
    expect(row.querySelector("[data-testid='timeline-tile']")!.className).toContain("size-7");
    expect(row.className).toMatch(/\bborder-dotted\b/);
  });
});

describe("Timeline, Surprise Items (CONTEXT.md Surprise)", () => {
  const VIEW = { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: false };
  const dayWith = (surprise: typeof VIEW, title: string): DayPlan => ({
    dateISO: "2025-07-01",
    stop: { id: "stop-1", name: "Tokyo", timezone: "Asia/Tokyo", arriveDate: "2025-07-01", departDate: "2025-07-03", sortOrder: 0 },
    timedItems: [{ kind: "item", item: { id: "s1", title, category: "OTHER", date: "2025-07-01", startTime: "19:00", surprise } }],
    untimedItems: [],
    transportEntries: [],
    accommodationEntries: [],
  });
  const editorFor = (title: string): DayEntryEditor => ({
    tripId: "t1", stops: [], items: { s1: { id: "s1", title, category: "OTHER", bookingStateSet: false, endAddress: null } }, transports: {}, accommodations: {}, costsByOwner: {}, readFirst: false,
  });

  it("the planner's Item carries its badge and still opens", () => {
    render(<Timeline day={dayWith(VIEW, "Omakase")} variant="day" editor={editorFor("Omakase")} showUnschedule />);
    expect(screen.getByRole("img", { name: "Surprise for Sam" })).toBeInTheDocument();
    expect(screen.getByTestId("entry-link")).toBeInTheDocument();
  });

  it("a placeholder reads Surprise with its badge, no edit and no unschedule", () => {
    render(<Timeline day={dayWith({ ...VIEW, youAreSurprised: true }, "Surprise")} variant="day" editor={editorFor("Surprise")} showUnschedule />);
    expect(screen.getByText("Surprise")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Surprise, planned by Cam" })).toBeInTheDocument();
    expect(screen.queryByTestId("entry-link")).toBeNull();
    expect(screen.queryByRole("button", { name: /unschedule/i })).toBeNull();
  });
});

describe("Timeline — Stop-linked departure/arrival points (spec B5)", () => {
  const dayWithStopLinkedLeg = (depPlace: string): DayPlan => ({
    dateISO: "2025-07-01",
    stop: { id: "stop-1", name: "Tokyo", timezone: "Asia/Tokyo", arriveDate: "2025-07-01", departDate: "2025-07-03", sortOrder: 0 },
    timedItems: [],
    untimedItems: [],
    transportEntries: [
      {
        kind: "transport-departure",
        transport: { id: "tr-1", bookingStateSet: false, mode: "FLIGHT", fromStopId: "stop-aghalee", depPlace },
        arrivesSameDay: false,
      },
    ],
    accommodationEntries: [],
  });

  it('labels a Stop-linked departure "Stop · point" when the point does not start with the Stop name', () => {
    const editor: DayEntryEditor = {
      tripId: "t1",
      stops: [],
      items: {},
      transports: {
        "tr-1": {
          id: "tr-1", bookingStateSet: false,
          mode: "FLIGHT",
          fromStopId: "stop-aghalee",
          fromStopName: "Aghalee",
          depPlace: "Belfast City (BHD)",
          sortOrder: 0,
        },
      },
      accommodations: {},
      costsByOwner: {}, readFirst: false,
    };
    render(<Timeline day={dayWithStopLinkedLeg("Belfast City (BHD)")} variant="day" editor={editor} />);
    expect(screen.getByText("Aghalee · Belfast City (BHD)")).toBeInTheDocument();
  });

  it("shows the point alone when it already starts with the Stop's name", () => {
    const editor: DayEntryEditor = {
      tripId: "t1",
      stops: [],
      items: {},
      transports: {
        "tr-1": {
          id: "tr-1", bookingStateSet: false,
          mode: "FLIGHT",
          fromStopId: "stop-paris",
          fromStopName: "Paris",
          depPlace: "Paris Gare du Nord",
          sortOrder: 0,
        },
      },
      accommodations: {},
      costsByOwner: {}, readFirst: false,
    };
    render(<Timeline day={dayWithStopLinkedLeg("Paris Gare du Nord")} variant="day" editor={editor} />);
    expect(screen.getByText("Paris Gare du Nord")).toBeInTheDocument();
    expect(screen.queryByText("Paris · Paris Gare du Nord")).toBeNull();
  });
});

describe("Booking state on the Timeline (spec 2026-10-17 R2)", () => {
  it("a To book leg, Item and stay each say so; a Booked one doesn't", () => {
    const day: DayPlan = {
      dateISO: "2025-07-05",
      stop: {
        id: "stop-2",
        name: "Osaka",
        timezone: "Asia/Tokyo",
        arriveDate: "2025-07-05",
        departDate: "2025-07-08",
        sortOrder: 1,
      },
      timedItems: [
        {
          kind: "item",
          item: {
            id: "item-tour", bookingStateSet: false,
            title: "Osaka Castle tour",
            category: "SIGHTSEEING",
            date: "2025-07-05",
            startTime: "11:00",
            bookingState: "TO_BOOK",
            bookBy: null,
          },
        },
        {
          kind: "item",
          item: {
            id: "item-ramen", bookingStateSet: false,
            title: "Ichiran Ramen",
            category: "FOOD",
            date: "2025-07-05",
            startTime: "19:00",
            bookingState: "BOOKED",
          },
        },
      ],
      untimedItems: [],
      transportEntries: [
        {
          kind: "transport-arrival",
          transport: {
            id: "tr-1", bookingStateSet: false,
            mode: "TRAIN",
            depPlace: "Tokyo",
            arrPlace: "Osaka",
            bookingState: "TO_BOOK",
            bookBy: "2027-05-01",
          },
          arrTimeLabel: "09:30",
        },
      ],
      accommodationEntries: [
        {
          kind: "accommodation-checkin",
          accommodation: {
            id: "acc-2", bookingStateSet: false,
            stopId: "stop-2",
            name: "Osaka Hotel",
            checkIn: "2025-07-05",
            checkOut: "2025-07-08",
            checkInTime: null,
            bookingState: "TO_BOOK",
            bookBy: null,
          },
        },
      ],
    };
    render(<Timeline day={day} variant="day" />);
    // Compact badges: a book-by date shown in place of "To book" when set
    // (the tour and the stay have none, so each says "To book"; the leg's
    // date stands in for it). The Booked ramen booking shows no badge.
    expect(screen.getAllByText("To book")).toHaveLength(2);
    expect(screen.getByText("Book by 1 May")).toBeInTheDocument();
    expect(screen.getByText("Ichiran Ramen")).toBeInTheDocument();
  });
});

describe("Slot time on the Timeline (spec 2026-10-17 R3)", () => {
  it("shows the slot and the margin, and Non-refundable; a Surprise placeholder shows neither", () => {
    const day: DayPlan = {
      ...dayPlan,
      timedItems: [
        {
          kind: "item",
          item: { ...dayPlan.timedItems[0]!.item, startTime: "11:45", endTime: null, slotTime: "12:00", arriveByMinutes: 15, refundable: false },
        },
        {
          kind: "item",
          item: { id: "item-secret", bookingStateSet: false, title: "Surprise", category: "OTHER", date: "2025-07-01", startTime: "19:00", surprise: { youAreSurprised: true, plannerId: "u1", plannerName: "Pat", forIds: ["u2"], forNames: ["Viv"] } },
        },
      ],
    };
    render(<Timeline day={day} variant="day" />);
    expect(screen.getByText("Slot 12:00 · be there 11:45")).toBeInTheDocument();
    expect(screen.getByText("Non-refundable")).toBeInTheDocument();
    // The placeholder (masked by readPlan, so no slot facts) adds no slot line or refund fact: only the real row's.
    expect(screen.queryAllByText(/^Slot /)).toHaveLength(1);
    expect(screen.queryAllByText(/refundable/i)).toHaveLength(1);
    expect(screen.getByText("Surprise")).toBeInTheDocument();
  });
});

describe("Opening hours on the Timeline", () => {
  const span = [["10:00", "18:00"]] as [string, string][];
  const HOURS = { week: { mon: span, tue: span, wed: span, thu: span, fri: span, sat: span, sun: span }, seasons: [], closed: [] };

  it("says 'today' only when todayISO matches the day", () => {
    const day: DayPlan = {
      ...dayPlan,
      dateISO: "2027-06-02",
      timedItems: [
        {
          kind: "item",
          item: { ...dayPlan.timedItems[0]!.item, date: "2027-06-02", openingHours: HOURS },
        },
      ],
    };
    const { rerender } = render(<Timeline day={day} variant="day" todayISO="2027-06-02" />);
    expect(screen.getByText("Open 10:00–18:00 today")).toBeInTheDocument();
    rerender(<Timeline day={day} variant="day" todayISO="2027-06-01" />);
    expect(screen.getByText("Open 10:00–18:00")).toBeInTheDocument();
  });

  it("says 'Closed today' for a row on a closed day that is today", () => {
    const CLOSED_TUESDAY = { week: { ...HOURS.week, tue: [] as [string, string][] }, seasons: [], closed: [] };
    const day: DayPlan = {
      ...dayPlan,
      dateISO: "2027-06-01", // a Tuesday
      timedItems: [
        {
          kind: "item",
          item: { ...dayPlan.timedItems[0]!.item, date: "2027-06-01", openingHours: CLOSED_TUESDAY },
        },
      ],
    };
    render(<Timeline day={day} variant="day" todayISO="2027-06-01" />);
    expect(screen.getByText("Closed today")).toBeInTheDocument();
  });
});

describe("Try list on the Timeline (CONTEXT.md Try list)", () => {
  const LIST = [
    { id: "e1", text: "Lebkuchen", tried: true },
    { id: "e2", text: "Drei im Weggla", tried: true },
    { id: "e3", text: "Schäufele", tried: false },
    { id: "e4", text: "Rauchbier", tried: false },
    { id: "e5", text: "Glühwein", tried: false },
  ];
  const withList: DayPlan = {
    ...dayPlan,
    timedItems: [{ kind: "item", item: { ...dayPlan.timedItems[0]!.item, tryList: LIST } }],
  };

  it("the agenda shows '2/5 tried' and no checkboxes", () => {
    render(<Timeline day={withList} variant="agenda" />);
    expect(screen.getByText("2/5 tried")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("the Day variant lists every entry as a labelled checkbox under its count", () => {
    render(<Timeline day={withList} variant="day" />);
    expect(screen.getByText("Try list · 2/5 tried")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: `Try list for ${ITEM_TITLE}` });
    expect(within(list).getAllByRole("checkbox")).toHaveLength(5);
    expect(within(list).getByRole("checkbox", { name: "Lebkuchen" })).toBeChecked();
  });

  it("an Item with no list, or an empty one, shows nothing", () => {
    const empty: DayPlan = { ...dayPlan, timedItems: [{ kind: "item", item: { ...dayPlan.timedItems[0]!.item, tryList: [] } }] };
    render(<Timeline day={empty} variant="day" />);
    expect(screen.queryByText(/tried/)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("a Surprise placeholder never shows one", () => {
    const placeholder: DayPlan = {
      ...dayPlan,
      timedItems: [{
        kind: "item",
        item: { ...dayPlan.timedItems[0]!.item, title: "Surprise", tryList: LIST, surprise: { youAreSurprised: true } as never },
      }],
    };
    render(<Timeline day={placeholder} variant="day" />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(/tried/)).toBeNull();
  });
});

describe("Timeline: booking confirmation marker", () => {
  const MARKER = /No booking confirmation attached/;

  it("never shows the note on an item, a transport row or a check-in row, planning or not", () => {
    const planning = { tripId: "t1", stops: [], readFirst: false, transports: {}, accommodations: {}, items: {}, costsByOwner: {} };
    for (const editor of [undefined, planning]) {
      render(<Timeline day={dayPlan} variant="day" editor={editor} />);
      render(<Timeline day={dayPlanWithTransport} variant="day" editor={editor} />);
      render(<Timeline day={dayPlanWithCheckin} variant="day" editor={editor} />);
    }
    expect(screen.queryByText(MARKER)).toBeNull();
    expect(screen.queryByRole("button", { name: "No file needed" })).toBeNull();
  });
});

describe("Timeline — Directions is recorded", () => {
  it("tapping a Directions link records directions-tapped and keeps its classes", () => {
    vi.mocked(recordUsageAction).mockClear();
    render(
      <Timeline
        day={dayPlan}
        variant="day"
        itemDirections={{ [ITEM_ID]: { google: GOOGLE_URL, apple: null } }}
      />,
    );
    const link = screen.getByRole("link", { name: `Directions to ${ITEM_TITLE}` });
    expect(link.className).toContain("rounded-full");
    expect(link).toHaveAttribute("aria-label", `Directions to ${ITEM_TITLE}`);
    fireEvent.click(link);
    expect(recordUsageAction).toHaveBeenCalledTimes(1);
    expect(recordUsageAction).toHaveBeenCalledWith("directions-tapped");
  });
});

describe("Timeline — Any time label", () => {
  const stop = { id: "stop-1", name: "Tokyo", timezone: "Asia/Tokyo", arriveDate: "2025-07-01", departDate: "2025-07-03", sortOrder: 0 };
  const item = (id: string, title: string, startTime?: string) => ({
    kind: "item" as const,
    item: { id, title, category: "FOOD", date: "2025-07-01", bookingStateSet: false, ...(startTime ? { startTime } : {}) },
  });
  const day = (timed: ReturnType<typeof item>[], untimed: ReturnType<typeof item>[]): DayPlan => ({
    dateISO: "2025-07-01",
    stop,
    timedItems: timed,
    untimedItems: untimed,
    transportEntries: [],
    accommodationEntries: [],
  });

  it("sits once between the timed rows and the untimed Items, in the eyebrow style, keeping the order", () => {
    const { container } = render(
      <Timeline day={day([item("d", "Dinner", "19:00")], [item("w", "Morning wander"), item("l", "Lunch")])} variant="day" size="large" />,
    );
    const label = screen.getAllByText("Any time");
    expect(label).toHaveLength(1);
    expect(label[0].className).toContain("text-label");
    const text = container.textContent!;
    expect(text.indexOf("Dinner")).toBeLessThan(text.indexOf("Any time"));
    expect(text.indexOf("Any time")).toBeLessThan(text.indexOf("Morning wander"));
    expect(text.indexOf("Morning wander")).toBeLessThan(text.indexOf("Lunch"));
  });

  it("is absent on a day of only untimed Items", () => {
    render(<Timeline day={day([], [item("w", "Morning wander")])} variant="day" size="large" />);
    expect(screen.queryByText("Any time")).toBeNull();
  });

  it("is absent on a day of only timed entries", () => {
    render(<Timeline day={day([item("d", "Dinner", "19:00")], [])} variant="day" size="large" />);
    expect(screen.queryByText("Any time")).toBeNull();
  });
});

describe("Timeline — Transport row alignment", () => {
  it("keeps the time and icon beside the title, not centred against the attachment links", () => {
    const attachment = {
      id: "att-1", filename: "ticket.pdf", mime: "application/pdf", size: 10, url: "/api/attachments/att-1",
      uploadedById: "u1", createdAt: new Date("2025-07-01"),
    };
    const day: DayPlan = {
      ...dayPlanWithTransport,
      transportEntries: [{ ...(dayPlanWithTransport.transportEntries[0] as TransportDepartureEntry), depTimeLabel: "09:30" }],
    };
    render(<Timeline day={day} variant="day" size="large" attachmentsByTarget={{ "tr-1": [attachment, { ...attachment, id: "att-2", filename: "boarding.pdf" }] }} />);
    const wrapper = screen.getByTestId("timeline-tile").parentElement!;
    expect(wrapper.className).toContain("self-start");
    expect(wrapper).toHaveTextContent("09:30");
  });

  it("sits at the top beside the title with no attachments too", () => {
    const day: DayPlan = {
      ...dayPlanWithTransport,
      transportEntries: [{ ...(dayPlanWithTransport.transportEntries[0] as TransportDepartureEntry), depTimeLabel: "09:30" }],
    };
    render(<Timeline day={day} variant="day" size="large" />);
    const wrapper = screen.getByTestId("timeline-tile").parentElement!;
    expect(wrapper.className).toContain("self-start");
    expect(wrapper).toHaveTextContent("09:30");
    const row = wrapper.closest("[data-timeline-row]")!;
    expect(row.className.split(/\s+/)).toContain("items-start");
    const titleLine = wrapper.nextElementSibling!.firstElementChild!;
    expect(titleLine.className.split(/\s+/)).toEqual(expect.arrayContaining(["min-h-10", "max-md:min-h-8"]));
  });
});

describe("Timeline — Travel details", () => {
  const dayWith = (transport: Record<string, unknown>, kind: "transport-departure" | "transport-arrival"): DayPlan => ({
    dateISO: "2025-07-01",
    stop: { id: "stop-1", name: "Tokyo", timezone: "Asia/Tokyo", arriveDate: "2025-07-01", departDate: "2025-07-03", sortOrder: 0 },
    timedItems: [],
    untimedItems: [],
    transportEntries: [
      { kind, transport: { id: "tr-1", bookingStateSet: false, mode: "FLIGHT", depPlace: "Brisbane", arrPlace: "Tokyo", ...transport }, arrivesSameDay: true } as never,
    ],
    accommodationEntries: [],
  });

  it("the departure row shows the line under from \u2192 to", () => {
    const { container } = render(<Timeline day={dayWith({ serviceNumber: "LH 2456", seat: "32A" }, "transport-departure")} variant="day" />);
    expect(container.querySelector("[data-travel-details]")).toHaveTextContent("LH 2456 \u00b7 Seat 32A");
  });

  it("the arrival row of the same transport shows none", () => {
    const { container } = render(<Timeline day={dayWith({ serviceNumber: "LH 2456", seat: "32A" }, "transport-arrival")} variant="day" />);
    expect(container.querySelector("[data-travel-details]")).toBeNull();
  });

  it("a transport with no details shows none", () => {
    const { container } = render(<Timeline day={dayWith({}, "transport-departure")} variant="day" />);
    expect(container.querySelector("[data-travel-details]")).toBeNull();
  });
});

describe("Timeline: the wait", () => {
  const dayWith = (kind: "transport-departure" | "transport-arrival", connection?: string): DayPlan => ({
    dateISO: "2025-07-01",
    stop: { id: "stop-1", name: "Tokyo", timezone: "Asia/Tokyo", arriveDate: "2025-07-01", departDate: "2025-07-03", sortOrder: 0 },
    timedItems: [],
    untimedItems: [],
    transportEntries: [
      { kind, transport: { id: "tr-1", bookingStateSet: false, mode: "FLIGHT", depPlace: "Brisbane", arrPlace: "Bangkok" }, arrivesSameDay: true, connection } as never,
    ],
    accommodationEntries: [],
  });

  it("the line is shown directly under the arrival", () => {
    const { container } = render(<Timeline day={dayWith("transport-arrival", "Layover in Bangkok \u00b7 2h 35m")} variant="day" />);
    const line = container.querySelector("[data-connection]")!;
    expect(line).toHaveTextContent("Layover in Bangkok \u00b7 2h 35m");
    expect(line.previousElementSibling).toHaveTextContent("Brisbane");
  });

  it("is shown under a same-day departure row that carries it", () => {
    const { container } = render(<Timeline day={dayWith("transport-departure", "Change at Lyon")} variant="day" />);
    expect(container.querySelector("[data-connection]")).toHaveTextContent("Change at Lyon");
  });

  it("is absent otherwise", () => {
    const { container } = render(<Timeline day={dayWith("transport-arrival")} variant="day" />);
    expect(container.querySelector("[data-connection]")).toBeNull();
  });
});

describe("Timeline: hop connectors", () => {
  const twoItems: DayPlan = {
    ...dayPlan,
    timedItems: [
      { kind: "item", item: { id: "i1", title: "Cathedral", category: "SIGHTSEEING", date: "2025-07-01", startTime: "09:00", endTime: "10:00" } },
      { kind: "item", item: { id: "i2", title: "Market", category: "FOOD", date: "2025-07-01", startTime: "11:00", endTime: "12:00" } },
    ],
    untimedItems: [],
  } as never;
  const hops = {
    tripId: "t1",
    view: {
      hops: [{ fromItemId: "i1", toItemId: "i2", fromTitle: "Cathedral", toTitle: "Market", minutes: 6, travel: "walk" as const, estimated: false, mode: "WALK" as const, modeSetByHand: false }],
      feasibility: [],
      markedFine: [],
    },
  };

  it("draws a connector before the second row on the Day", () => {
    const { container } = render(<Timeline day={twoItems} variant="day" hops={hops} />);
    const connectors = container.querySelectorAll('[data-slot="hop-connector"]');
    expect(connectors).toHaveLength(1);
    expect(connectors[0]).toHaveTextContent("6 min walk");
    expect(connectors[0].nextElementSibling).toHaveAttribute("data-timeline-row");
    expect(connectors[0].previousElementSibling).toHaveAttribute("data-timeline-row");
  });

  it("draws none on the Agenda, even when handed hops", () => {
    const { container } = render(<Timeline day={twoItems} variant="agenda" hops={hops} />);
    expect(container.querySelector('[data-slot="hop-connector"]')).toBeNull();
  });

  it("draws none without hops", () => {
    const { container } = render(<Timeline day={twoItems} variant="day" />);
    expect(container.querySelector('[data-slot="hop-connector"]')).toBeNull();
  });

  it("draws two connectors before one row when a warned hop comes from further up", () => {
    const threeItems: DayPlan = {
      ...dayPlan,
      timedItems: [
        { kind: "item", item: { id: "m", title: "Museum", category: "SIGHTSEEING", date: "2025-07-01", startTime: "10:00", endTime: "12:00" } },
        { kind: "item", item: { id: "l", title: "Lunch", category: "FOOD", date: "2025-07-01", startTime: "12:30", endTime: null } },
        { kind: "item", item: { id: "t", title: "Tour", category: "ACTIVITY", date: "2025-07-01", startTime: "14:00", endTime: "16:00" } },
      ],
      untimedItems: [],
    } as never;
    const entry = (from: string, to: string, minutes: number) => ({ fromItemId: from, toItemId: to, fromTitle: from === "m" ? "Museum" : "Lunch", toTitle: "x", minutes, travel: "walk" as const, estimated: false, mode: "WALK" as const, modeSetByHand: false });
    const view = {
      hops: [entry("m", "l", 9), entry("l", "t", 9), entry("m", "t", 18)],
      feasibility: [{
        fine: { flagId: "tight-m-t", fingerprint: "fp", between: { from: "Museum", to: "Tour" } },
        severity: "warning",
        message: "Tight between Museum and Tour.",
        hop: { fromItemId: "m", toItemId: "t", mode: "WALK" as const, modeSetByHand: false },
      }],
      markedFine: [],
    };
    const { container } = render(<Timeline day={threeItems} variant="day" hops={{ tripId: "t1", view }} />);
    const connectors = container.querySelectorAll('[data-slot="hop-connector"]');
    expect(connectors).toHaveLength(3);
    expect(connectors[1]).toHaveTextContent("9 min walk");
    expect(connectors[1]).not.toHaveAttribute("data-warned");
    expect(connectors[2]).toHaveAttribute("data-warned", "true");
    expect(connectors[1].nextElementSibling).toBe(connectors[2]);
    expect(connectors[2].nextElementSibling).toHaveAttribute("data-timeline-row");
    expect(connectors[2].nextElementSibling).toHaveTextContent("Tour");
  });
});

describe("Timeline — a Skipped Item (CONTEXT.md Skipped)", () => {
  const dayWith = (skipped: boolean, booking: object = {}): DayPlan => ({
    dateISO: "2025-07-01",
    stop: { id: "stop-1", name: "Tokyo", timezone: "Asia/Tokyo", arriveDate: "2025-07-01", departDate: "2025-07-03", sortOrder: 0 },
    timedItems: [{ kind: "item", item: { id: "k1", title: "Sumo", category: "OTHER", date: "2025-07-01", startTime: "19:00", skipped, ...booking } }],
    untimedItems: [],
    transportEntries: [],
    accommodationEntries: [],
  });

  it("strikes the title through, muted, and says it was skipped", () => {
    render(<Timeline day={dayWith(true)} variant="day" />);
    const title = screen.getByText(/^Sumo/);
    expect(title).toHaveClass("line-through", "text-muted-foreground");
    expect(title).not.toHaveClass("text-foreground");
    expect(title).toHaveTextContent("Sumo (skipped)");
  });

  it("hides Book by on a Skipped To-book Item, and shows it on one that is not skipped", () => {
    const toBook = { bookingState: "TO_BOOK", bookBy: "2025-06-20" };
    const { unmount } = render(<Timeline day={dayWith(true, toBook)} variant="day" />);
    expect(screen.queryByText(/Book by/)).toBeNull();
    unmount();
    render(<Timeline day={dayWith(false, toBook)} variant="day" />);
    expect(screen.getByText(/Book by/)).toBeInTheDocument();
  });

  it("leaves a plan that happened alone", () => {
    render(<Timeline day={dayWith(false)} variant="day" />);
    expect(screen.getByText("Sumo")).not.toHaveClass("line-through");
    expect(screen.queryByText(/\(skipped\)/)).toBeNull();
  });
});

describe("Timeline — the Unplanned tag", () => {
  const dayWith = (extra: Record<string, unknown>): DayPlan => ({
    ...dayPlanWithUntimedItemAddress,
    untimedItems: [
      { kind: "item", item: { id: "i-1", bookingStateSet: false, title: "Wandered-into church", category: "SIGHTSEEING", date: "2025-07-01", ...extra } },
      { kind: "item", item: { id: "i-2", bookingStateSet: false, title: "Planned museum", category: "SIGHTSEEING", date: "2025-07-01" } },
    ],
  });

  it("shows Unplanned in an Unplanned Item's row and not in an ordinary one", () => {
    render(<Timeline day={dayWith({ unplanned: true })} variant="day" />);
    expect(within(screen.getByText("Wandered-into church").closest("[data-timeline-row]") as HTMLElement).getByText("Unplanned")).toBeInTheDocument();
    expect(within(screen.getByText("Planned museum").closest("[data-timeline-row]") as HTMLElement).queryByText("Unplanned")).toBeNull();
  });
});

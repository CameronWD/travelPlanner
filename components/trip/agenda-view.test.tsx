import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));


import { AgendaView } from "./agenda-view";
import type { DayPlan } from "@/lib/itinerary";

const TODAY = "2026-07-14";

function makeDayPlan(dateISO: string, extra: Partial<DayPlan> = {}): DayPlan {
  return {
    dateISO,
    stop: {
      id: "s1",
      name: "Paris",
      country: "France",
      timezone: "Europe/Paris",
      arriveDate: dateISO,
      departDate: dateISO,
      sortOrder: 0,
    },
    timedItems: [],
    untimedItems: [],
    transportEntries: [],
    accommodationEntries: [],
    ...extra,
  };
}

function untimed(id: string, extra: Record<string, unknown> = {}) {
  return { kind: "item", item: { id, title: id, category: "SIGHTSEEING", date: "2026-07-13", startTime: null, ...extra } };
}

const originalScrollIntoView = Element.prototype.scrollIntoView;

afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView;
  vi.restoreAllMocks();
});

describe("AgendaView — one line a day", () => {
  it("renders one link per day to that Day view", () => {
    render(<AgendaView tripId="t1" days={[makeDayPlan("2026-07-13"), makeDayPlan("2026-07-15")]} todayISO={TODAY} />);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/trips/t1/day/2026-07-13",
      "/trips/t1/day/2026-07-15",
    ]);
    expect(screen.getAllByText("Paris")).toHaveLength(2);
  });

  it("counts things and booked, singular at one, omitted at zero", () => {
    const days = [
      makeDayPlan("2026-07-13", { untimedItems: [untimed("a")] as unknown as DayPlan["untimedItems"] }),
      makeDayPlan("2026-07-15", {
        untimedItems: [untimed("b", { bookingState: "BOOKED" }), untimed("c")] as unknown as DayPlan["untimedItems"],
      }),
      makeDayPlan("2026-07-16"),
    ];
    render(<AgendaView tripId="t1" days={days} todayISO={TODAY} />);
    expect(screen.getByText("1 thing")).toBeInTheDocument();
    expect(screen.getByText("2 things, 1 booked")).toBeInTheDocument();
    expect(screen.queryByText(/^0 things/)).not.toBeInTheDocument();
  });

  it("the count skips an Item the viewer is surprised by", () => {
    const day = makeDayPlan("2026-07-13", {
      timedItems: [untimed("a"), untimed("hidden", { surprise: { youAreSurprised: true }, bookingState: "BOOKED" })] as unknown as DayPlan["timedItems"],
    });
    render(<AgendaView tripId="t1" days={[day]} todayISO={TODAY} />);
    expect(screen.getByText("1 thing")).toBeInTheDocument();
    expect(screen.queryByText(/booked/)).not.toBeInTheDocument();
  });

  it("the count skips a Skipped Item", () => {
    const day = makeDayPlan("2026-07-13", {
      timedItems: [untimed("a"), untimed("gone", { skipped: true, bookingState: "BOOKED" })] as unknown as DayPlan["timedItems"],
    });
    render(<AgendaView tripId="t1" days={[day]} todayISO={TODAY} />);
    expect(screen.getByText("1 thing")).toBeInTheDocument();
    expect(screen.queryByText(/booked/)).not.toBeInTheDocument();
  });

  it("a travel day shows its first departure instead of a count", () => {
    const day = makeDayPlan("2026-07-13", {
      untimedItems: [untimed("a")] as unknown as DayPlan["untimedItems"],
      transportEntries: [
        {
          kind: "transport-departure",
          transport: { id: "x", mode: "TRAIN", depPlace: "Paris", arrPlace: "Lyon" },
          depTimeLabel: "08:00",
          arrivesSameDay: true,
        },
      ] as unknown as DayPlan["transportEntries"],
    });
    render(<AgendaView tripId="t1" days={[day]} todayISO={TODAY} />);
    expect(screen.getByText("Paris → Lyon · Train 08:00")).toBeInTheDocument();
    expect(screen.queryByText("1 thing")).not.toBeInTheDocument();
  });

  it("a leg with a blank side drops the arrow", () => {
    const day = makeDayPlan("2026-07-13", {
      transportEntries: [
        {
          kind: "transport-departure",
          transport: { id: "x", mode: "TRAIN", depPlace: null, arrPlace: "Lyon" },
          depTimeLabel: "08:00",
          arrivesSameDay: true,
        },
      ] as unknown as DayPlan["transportEntries"],
    });
    render(<AgendaView tripId="t1" days={[day]} todayISO={TODAY} />);
    expect(screen.getByText("Train 08:00")).toBeInTheDocument();
    expect(screen.queryByText(/→/)).not.toBeInTheDocument();
  });

  it("names a leg's Stops when it has no departure or arrival point", () => {
    const day = makeDayPlan("2026-07-13", {
      transportEntries: [
        {
          kind: "transport-departure",
          transport: { id: "x", mode: "TRAIN", fromStopId: "s1", toStopId: "s2", depPlace: null, arrPlace: null },
          depTimeLabel: "10:30",
          arrivesSameDay: true,
        },
      ] as unknown as DayPlan["transportEntries"],
    });
    render(<AgendaView tripId="t1" days={[day]} todayISO={TODAY} stopNames={{ s1: "Paris", s2: "Lyon" }} />);
    expect(screen.getByText("Paris → Lyon · Train 10:30")).toBeInTheDocument();
  });

  it("names a Home end with the Home base", () => {
    const day = makeDayPlan("2026-07-13", {
      transportEntries: [
        {
          kind: "transport-departure",
          transport: { id: "x", mode: "FLIGHT", fromStopId: "s1", toStopId: null, depPlace: "CDG", arrPlace: null, arrIsHome: true },
          depTimeLabel: "18:00",
          arrivesSameDay: false,
        },
      ] as unknown as DayPlan["transportEntries"],
    });
    render(<AgendaView tripId="t1" days={[day]} todayISO={TODAY} stopNames={{ s1: "Paris" }} homeBaseName="Brisbane" />);
    expect(screen.getByText("Paris · CDG → Brisbane · Flight 18:00")).toBeInTheDocument();
  });

  it("shows the Day title as a second line", () => {
    render(
      <AgendaView
        tripId="t1"
        days={[makeDayPlan("2026-07-13")]}
        todayISO={TODAY}
        dayTitles={{ "2026-07-13": { title: "Sintra day trip", stopId: "s1" } }}
      />,
    );
    expect(screen.getByText("Sintra day trip")).toBeInTheDocument();
  });
});

describe("AgendaView — today", () => {
  it("today's line has the id and aria-current", () => {
    render(<AgendaView tripId="t1" days={[makeDayPlan("2026-07-13"), makeDayPlan(TODAY)]} todayISO={TODAY} />);
    const today = document.getElementById("agenda-today")!;
    expect(today).toHaveAttribute("aria-current", "date");
    expect(today).toHaveAttribute("href", "/trips/t1/day/2026-07-14");
    expect(document.querySelectorAll("[aria-current='date']")).toHaveLength(1);
  });

  it("scrolls today into view while travelling", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<AgendaView tripId="t1" days={[makeDayPlan("2026-07-13"), makeDayPlan(TODAY)]} todayISO={TODAY} />);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("does not scroll when today is outside the trip", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<AgendaView tripId="t1" days={[makeDayPlan("2026-08-01")]} todayISO={TODAY} />);
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe("AgendaView: a day row (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    render(<AgendaView tripId="t1" days={[makeDayPlan("2026-07-13"), makeDayPlan(TODAY)]} todayISO={TODAY} />);
    const link = document.getElementById("agenda-today")!;
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});

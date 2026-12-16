import { describe, it, expect, vi } from "vitest";
import * as React from "react";
import { render, screen } from "@testing-library/react";
import type { DayViewData } from "@/lib/day-view-loader";

const { sheetMock, timelineMock, lifecycle } = vi.hoisted(() => ({ sheetMock: vi.fn(), timelineMock: vi.fn(), lifecycle: { mount: vi.fn(), unmount: vi.fn() } }));
vi.mock("@/components/trip/whats-around-sheet", () => ({
  WhatsAroundSheet: (p: Record<string, unknown>) => {
    sheetMock(p);
    React.useEffect(() => {
      lifecycle.mount();
      return () => lifecycle.unmount();
    }, []);
    return <button>What&apos;s around</button>;
  },
}));
vi.mock("@/components/trip/timeline", () => ({
  Timeline: (p: Record<string, unknown>) => {
    timelineMock(p);
    return <div data-testid="timeline" />;
  },
}));
vi.mock("@/components/trip/day/day-ideas-rows", () => ({ DayIdeasRows: () => <div data-testid="day-ideas" /> }));
vi.mock("@/components/trip/nearby-wishlist", () => ({ NearbyWishlist: () => <div data-testid="nearby" /> }));
vi.mock("@/components/trip/day/day-map-dialog", () => ({
  DayMapButton: ({ model, size }: { model: { points: unknown[] }; size: string }) =>
    model.points.length > 0 ? <button data-size={size}>Day map</button> : null,
}));

const { waitingMock } = vi.hoisted(() => ({ waitingMock: vi.fn() }));
vi.mock("@/components/unplanned/waiting-unplanned", () => ({
  WaitingUnplanned: (p: { date: string; serverItemIds: string[] }) => {
    waitingMock(p);
    return <div data-testid="waiting-unplanned" />;
  },
}));

const { DayPlanCard } = await import("./day-plan-card");

const starts = [
  { key: "accommodation:a1", label: "Tonight's stay", from: { kind: "accommodation" as const, id: "a1" } },
  { key: "stop:s1", label: "Lisbon", from: { kind: "stop" as const, id: "s1" } },
  { key: "item:i1", label: "Castle", from: { kind: "item" as const, id: "i1" } },
];

function data(over: Partial<DayViewData> & { enabled?: boolean } = {}) {
  const { enabled = true, ...rest } = over;
  return {
    tripId: "t1",
    date: "2026-12-08",
    isToday: true,
    phase: "travelling",
    stop: { id: "s1", name: "Lisbon" },
    hasEntries: true,
    plan: { timedItems: [{ item: { id: "i1" } }], untimedItems: [{ item: { id: "i2" } }] },
    planCount: 1,
    ideas: { rows: [], all: [], eyebrow: "" },
    feasibility: [],
    hops: [],
    dayFlags: [],
    itemFlags: {},
    nearby: [],
    whatsAround: { enabled, starts },
    dayMap: { points: [], routePoints: [], perItemPrev: {} },
    ...rest,
  } as unknown as DayViewData;
}

describe("DayPlanCard What's around", () => {
  it("renders the entry point on a planned day with the start points in order and Near me allowed today", () => {
    sheetMock.mockClear();
    render(<DayPlanCard data={data()} size="desktop" />);
    expect(screen.getByRole("button", { name: "What's around" })).toBeInTheDocument();
    expect(sheetMock).toHaveBeenCalledWith(
      expect.objectContaining({ tripId: "t1", date: "2026-12-08", stopId: "s1", startPoints: starts, allowNearMe: true }),
    );
  });

  it("renders it on an empty day too", () => {
    render(<DayPlanCard data={data({ hasEntries: false, planCount: 0 })} size="phone" />);
    expect(screen.getByRole("button", { name: "What's around" })).toBeInTheDocument();
  });

  it("disallows Near me when the day is not today", () => {
    sheetMock.mockClear();
    render(<DayPlanCard data={data({ isToday: false })} size="desktop" />);
    expect(sheetMock).toHaveBeenCalledWith(expect.objectContaining({ allowNearMe: false }));
  });

  it("renders nothing when the Trip has it off", () => {
    render(<DayPlanCard data={data({ enabled: false })} size="desktop" />);
    expect(screen.queryByRole("button", { name: "What's around" })).toBeNull();
  });

  it("keeps the same sheet instance when an empty day becomes planned", () => {
    lifecycle.mount.mockClear();
    lifecycle.unmount.mockClear();
    const empty = data({ hasEntries: false, planCount: 0 });
    const { rerender } = render(<DayPlanCard data={empty} size="desktop" />);
    rerender(<DayPlanCard data={data()} size="desktop" />);
    expect(screen.getByRole("button", { name: "What's around" })).toBeInTheDocument();
    expect(lifecycle.mount).toHaveBeenCalledTimes(1);
    expect(lifecycle.unmount).not.toHaveBeenCalled();
  });

  it("renders nothing with no start points and no Near me", () => {
    render(<DayPlanCard data={data({ isToday: false, whatsAround: { enabled: true, starts: [] } } as never)} size="desktop" />);
    expect(screen.queryByRole("button", { name: "What's around" })).toBeNull();
  });

  it("renders with no start points when Near me is allowed", () => {
    render(<DayPlanCard data={data({ whatsAround: { enabled: true, starts: [] } } as never)} size="desktop" />);
    expect(screen.getByRole("button", { name: "What's around" })).toBeInTheDocument();
  });
});

describe("DayPlanCard on a wide screen (spec 2026-11-18 D1)", () => {
  it("a busy day grows with the page: no max height and no inner scroll", () => {
    const { container } = render(<DayPlanCard data={data({ planCount: 9 })} size="desktop" />);
    const body = container.querySelector('[data-slot="day-plan-body"]') as HTMLElement;
    expect(body.className).not.toMatch(/max-h/);
    expect(body.className).not.toMatch(/overflow-y/);
  });
});

describe("DayPlanCard Day map button", () => {
  const located = { points: [{ kind: "item", id: "i1", lat: 1, lng: 2, label: "Castle", order: 1 }], routePoints: [], perItemPrev: {} };

  it("shows a Day map button in the header when the day has a located entry", () => {
    render(<DayPlanCard data={data({ dayMap: located } as never)} size="desktop" />);
    expect(screen.getByRole("button", { name: "Day map" })).toHaveAttribute("data-size", "desktop");
  });

  it("shows no Day map button when nothing on the day is located, and no inline Show day map toggle ever", () => {
    render(<DayPlanCard data={data()} size="desktop" />);
    expect(screen.queryByRole("button", { name: "Day map" })).toBeNull();
    expect(screen.queryByRole("button", { name: /show day map/i })).toBeNull();
  });
});

describe("DayPlanCard Surprise (spec 2026-11-18 D7)", () => {
  const surprise = (whole: boolean) => ({ plannedByName: "Xanthia", whole, dayStopHidden: whole });

  it("a whole Surprise day with nothing else is the shell alone: no add, Day map or What's around", () => {
    render(<DayPlanCard data={data({ surprise: surprise(true), hasEntries: false })} size="desktop" />);
    expect(screen.getByTestId("surprise-shell")).toHaveTextContent("Surprise, planned by Xanthia");
    expect(screen.queryByTestId("timeline")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to this day" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Day map" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "What's around" })).not.toBeInTheDocument();
    expect(screen.queryByText("Nothing planned")).not.toBeInTheDocument();
  });

  it("a whole Surprise day still shows what the viewer can see, beneath the shell, with no add", () => {
    render(<DayPlanCard data={data({ surprise: surprise(true), dayMap: { points: [{}], routePoints: [], perItemPrev: {} } as never })} size="desktop" />);
    const shell = screen.getByTestId("surprise-shell");
    const timeline = screen.getByTestId("timeline");
    expect(shell.compareDocumentPosition(timeline) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Day map" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to this day" })).not.toBeInTheDocument();
  });

  it("the rest of a shared day is a line after the day's own things", () => {
    render(<DayPlanCard data={data({ surprise: surprise(false) })} size="desktop" />);
    expect(screen.getByText("The rest of today is a surprise, planned by Xanthia.")).toBeInTheDocument();
    expect(screen.queryByTestId("surprise-shell")).not.toBeInTheDocument();
  });

  it("renders no add control of its own: the add lives in the top bar and the header", () => {
    render(<DayPlanCard data={data()} size="desktop" />);
    expect(screen.queryByRole("button", { name: /^add/i })).not.toBeInTheDocument();
    render(<DayPlanCard data={data({ hasEntries: false, planCount: 0 })} size="phone" />);
    expect(screen.queryByRole("button", { name: /^add/i })).not.toBeInTheDocument();
  });

  it("an ordinary day shows neither", () => {
    render(<DayPlanCard data={data({ surprise: null })} size="phone" />);
    expect(screen.queryByTestId("surprise-shell")).not.toBeInTheDocument();
    expect(screen.queryByText(/surprise/i)).not.toBeInTheDocument();
  });
});

describe("DayPlanCard empty day", () => {
  it("says Nothing planned once, in a block with no fixed height, under a wrapping header", () => {
    const { container } = render(<DayPlanCard data={data({ hasEntries: false, planCount: 0 })} size="phone" />);
    expect(screen.getAllByText(/Nothing planned/)).toHaveLength(1);
    expect(screen.queryByText("Nothing planned yet")).toBeNull();
    expect(container.querySelector('[data-slot="day-plan-empty"]')!.className).not.toContain("min-h-[12rem]");
    const row = container.querySelector("section")!.firstElementChild as HTMLElement;
    expect(row.className).toContain("flex-wrap");
    expect(row.lastElementChild!.className).toContain("ml-auto");
  });
});

describe("DayPlanCard — the day's warnings", () => {
  const overlap = { id: "item-overlap-2026-12-08", message: "Two or more items overlap in time on Tue 8 Dec." };
  const late = { id: "item-late-slot-i1", message: "Castle starts 10:00, after its 09:30 slot." };

  it("a Flag about the day shows at the top of the Day plan, above the first row", () => {
    render(<DayPlanCard data={data({ dayFlags: [overlap] })} size="phone" />);
    const line = screen.getByText(overlap.message).closest("[data-slot=day-flag]") as HTMLElement;
    expect(line).toHaveClass("bg-sun");
    expect(line.compareDocumentPosition(screen.getByTestId("timeline")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows on an empty day too, above Nothing planned", () => {
    render(<DayPlanCard data={data({ hasEntries: false, planCount: 0, dayFlags: [overlap] })} size="desktop" />);
    const line = screen.getByText(overlap.message);
    expect(line.compareDocumentPosition(screen.getByText("Nothing planned")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("hands the Item Flags to the timeline", () => {
    timelineMock.mockClear();
    render(<DayPlanCard data={data({ itemFlags: { i1: [late] } })} size="desktop" />);
    expect(timelineMock).toHaveBeenCalledWith(expect.objectContaining({ itemFlags: { i1: [late] } }));
  });

  it("with no Flags there is no extra element", () => {
    const { container } = render(<DayPlanCard data={data()} size="desktop" />);
    expect(container.querySelector("[data-slot=day-flags]")).toBeNull();
    expect(container.querySelector("[data-slot=day-flag]")).toBeNull();
  });
});

describe("DayPlanCard on a day of only Skipped Items", () => {
  const idea = { id: "x", title: "Market", category: "SHOPPING", hint: null, pool: "todo" as const };
  it("shows the struck rows (Timeline) and the Day ideas together", () => {
    render(<DayPlanCard data={data({ hasEntries: true, freeForm: true, ideas: { rows: [idea], all: [idea], more: 0, eyebrow: "Around Lisbon" } })} size="desktop" />);
    expect(screen.getByTestId("timeline")).toBeInTheDocument();
    expect(screen.getByTestId("day-ideas")).toBeInTheDocument();
    expect(screen.queryByTestId("nearby")).toBeNull();
  });

  it("a travel-only day (free-form, has entries, no Items) shows the Day ideas and no Nearby Wishlist", () => {
    render(<DayPlanCard data={data({ hasEntries: true, freeForm: true, ideas: { rows: [idea], all: [idea], more: 0, eyebrow: "Around Lisbon" } })} size="desktop" />);
    expect(screen.getByTestId("timeline")).toBeInTheDocument();
    expect(screen.getByTestId("day-ideas")).toBeInTheDocument();
    expect(screen.queryByTestId("nearby")).toBeNull();
  });

  it("a free-form day with no Day ideas (no day Stop) shows neither block", () => {
    render(<DayPlanCard data={data({ hasEntries: true, freeForm: true, ideas: { rows: [], all: [], more: 0, eyebrow: null } })} size="desktop" />);
    expect(screen.getByTestId("timeline")).toBeInTheDocument();
    expect(screen.queryByTestId("day-ideas")).toBeNull();
    expect(screen.queryByTestId("nearby")).toBeNull();
  });

  it("a planned day shows no ideas block", () => {
    render(<DayPlanCard data={data()} size="desktop" />);
    expect(screen.getByTestId("timeline")).toBeInTheDocument();
    expect(screen.queryByTestId("day-ideas")).toBeNull();
  });
});

describe("DayPlanCard waiting Unplanned Items", () => {
  const surprise = (whole: boolean) => ({ plannedByName: "Xanthia", whole, dayStopHidden: whole });

  it("shows them directly under the Timeline, given the day's Item ids", () => {
    waitingMock.mockClear();
    render(<DayPlanCard data={data()} size="phone" />);
    const waiting = screen.getByTestId("waiting-unplanned");
    expect(screen.getByTestId("timeline").compareDocumentPosition(waiting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(waitingMock).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-12-08", serverItemIds: ["i1", "i2"] }));
  });

  it("shows them under Nothing planned on an empty day", () => {
    render(<DayPlanCard data={data({ hasEntries: false, planCount: 0 })} size="phone" />);
    expect(screen.getByText("Nothing planned").compareDocumentPosition(screen.getByTestId("waiting-unplanned")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows them once on a day with ideas and no entries", () => {
    render(<DayPlanCard data={data({ hasEntries: false, planCount: 0, ideas: { rows: [{}], all: [{}], eyebrow: "" } } as never)} size="phone" />);
    expect(screen.getAllByTestId("waiting-unplanned")).toHaveLength(1);
  });

  it("shows none on a day that is wholly a Surprise", () => {
    render(<DayPlanCard data={data({ surprise: surprise(true) })} size="phone" />);
    expect(screen.queryByTestId("waiting-unplanned")).toBeNull();
    render(<DayPlanCard data={data({ surprise: surprise(true), hasEntries: false })} size="phone" />);
    expect(screen.queryByTestId("waiting-unplanned")).toBeNull();
  });
});

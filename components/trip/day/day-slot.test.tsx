import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DaySlot, dayAdd, type DaySlotShared } from "@/components/trip/day/day-slot";
import type { DayViewData } from "@/lib/day-view-loader";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
vi.mock("next/link", () => ({ useLinkStatus: () => ({ pending: false }), default: ({ href, children, ...r }: { href: string; children: React.ReactNode } & Record<string, unknown>) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/components/trip/day/day-chrome-registry", () => ({ RegisterDayChrome: () => null }));
vi.mock("@/components/trip/day/day-header", () => ({ DayHeader: () => null }));
vi.mock("@/components/trip/day/day-title-inline", () => ({ DayTitleInline: () => null }));
vi.mock("@/components/trip/day/journal-card", () => ({ JournalCard: () => <section data-journal /> }));
vi.mock("@/components/trip/day/snacks-card", () => ({ SnacksCard: () => <section data-snacks /> }));
vi.mock("@/components/trip/day/day-weather", () => ({ DayWeather: (p: Record<string, unknown>) => <section aria-label="Weather" data-props={Object.keys(p).sort().join(",")} /> }));
vi.mock("@/components/day/day-add-menu", () => ({ DayAddMenu: ({ label, variant, placement }: { label: string; variant: string; placement?: string }) => <button data-variant={variant} data-placement={placement}>{label}</button> }));
vi.mock("@/components/trip/day/day-plan-card", () => ({
  DayPlanCard: ({ size }: { size: string }) => <div data-testid="plan-card" data-size={size} />,
}));

const shared: DaySlotShared = { tripId: "t1", slug: "t1", tripName: "T", shownDate: "2026-12-04", unreadCount: 0, recent: [], members: [] };

function day(over: Partial<DayViewData> & { date?: string }): DayViewData {
  return {
    date: "2026-12-04",
    phase: "travelling",
    isLast: false,
    stop: { id: "s1", name: "Lyon" },
    surprise: null,
    weatherInput: null,
    trip: { homeCurrency: "AUD", homeName: "Home", homeTimezone: "UTC" },
    stopOptions: [],
    attachmentsByTarget: {},
    tonight: {
      id: "acc1",
      name: "Hotel X",
      nightOf: { night: 1, of: 3 },
      checkOut: "2026-12-07",
      address: "1 Rue X",
      confirmation: "C1",
      checkInTime: null,
      checkOutTime: null,
      notes: null,
      lat: null,
      lng: null,
      attached: false,
    },
    journal: null,
    snacks: { open: false, items: [], stopOptions: [] },
    ...over,
  } as unknown as DayViewData;
}

function renderDay(d: DayViewData) {
  return render(<DaySlot iso={d.date} read={[d]} shared={shared} chrome={<span />} />);
}

function cards() {
  return Array.from(document.querySelectorAll('[data-testid="tonight-card"], [data-testid="plan-card"]'));
}

describe("DayBody Tonight placement", () => {
  it("travelling: the phone Tonight card comes before the phone plan card, once", () => {
    renderDay(day({}));
    expect(screen.getAllByTestId("tonight-card")).toHaveLength(1);
    const order = cards().map((c) => c.getAttribute("data-testid") + (c.getAttribute("data-size") ?? ""));
    expect(order).toEqual(["tonight-card", "plan-cardphone", "plan-carddesktop"]);
    expect(document.querySelector('[data-testid="tonight-card"]')!.closest("[data-day-side]")).toBeNull();
  });

  it("a viewed day that is not today follows its own tonight", () => {
    renderDay(day({ date: "2026-12-05", tonight: { ...day({}).tonight!, name: "Hotel Y", nightOf: { night: 2, of: 3 } } }));
    expect(screen.getByRole("button", { name: "Tonight: Hotel Y · night 2 of 3" })).toBeInTheDocument();
  });

  it("final-prep keeps the side card, after the plan", () => {
    renderDay(day({ phase: "final-prep" }));
    expect(screen.queryByTestId("tonight-card")).toBeNull();
    const side = document.querySelector("[data-day-side]")!;
    expect(side.querySelectorAll('[data-slot="tonight-card"]')).toHaveLength(2);
  });

  it("travelling with no bed: the Add a stay prompt shows once, after the plan card, in the side column", () => {
    renderDay(day({ tonight: null }));
    expect(screen.getAllByText("No bed yet")).toHaveLength(2);
    const phone = document.querySelector('div.md\\:hidden[data-slot="tonight"]')!;
    expect(phone.querySelectorAll('[data-slot="tonight-card"]')).toHaveLength(1);
    expect(phone.closest("[data-day-side]")).not.toBeNull();
    const plan = document.querySelector('[data-testid="plan-card"][data-size="phone"]')!;
    expect(plan.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("DayBody Weather card", () => {
  it("shows the same Weather card on a wide screen as on a phone", () => {
    renderDay(day({ weatherInput: { lat: 45.7, lng: 4.8, timezone: "Europe/Paris" }, today: "2026-12-04" } as Partial<DayViewData>));
    const cards = screen.getAllByRole("region", { name: "Weather", hidden: true });
    const phone = cards.find((c) => c.parentElement!.classList.contains("md:hidden"))!;
    const wide = document.querySelector("[data-day-side] .hidden.md\\:block section[aria-label='Weather']")!;
    expect(wide).not.toBeNull();
    expect(wide.getAttribute("data-props")).toBe(phone.getAttribute("data-props"));
    for (const c of cards) expect(c.getAttribute("data-props")).not.toContain("size");
  });
});

describe("DayBody Journal placement", () => {
  it("the Journal card follows the grid, outside the side column, with no loose weather credit after it", () => {
    renderDay(day({}));
    const body = document.querySelector("[data-day-body]")!;
    const grid = document.querySelector("[data-day-side]")!.parentElement!;
    const journal = body.querySelector("[data-journal]")!;
    expect(journal.parentElement).toBe(body);
    expect(journal.nextElementSibling).toBe(body.querySelector("[data-snacks]"));
    expect(body.lastElementChild).toBe(journal.nextElementSibling);
    expect(body.querySelector('a[href="https://open-meteo.com/"]')).toBeNull();
    expect(grid.compareDocumentPosition(journal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(journal.closest("[data-day-side]")).toBeNull();
  });
});

describe("dayAdd", () => {
  it("is the round + for a day the viewer can add to", () => {
    render(<>{dayAdd(day({}), shared)}</>);
    expect(screen.getByRole("button", { name: "Add to this day" })).toHaveAttribute("data-variant", "round");
  });
  it("is drawn for the top bar, the only place it renders", () => {
    render(<>{dayAdd(day({}), shared)}</>);
    expect(screen.getByRole("button", { name: "Add to this day" })).toHaveAttribute("data-placement", "top-bar");
  });
  it("is null when the whole day is a Surprise", () => {
    expect(dayAdd(day({ surprise: { plannedByName: "X", whole: true, dayStopHidden: true } } as never), shared)).toBeNull();
  });
  it("the plan card is no longer handed an add button", () => {
    renderDay(day({}));
    expect(screen.queryByRole("button", { name: "Add something else" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to this day" })).toBeNull();
  });
});

describe("DayBody Snacks placement", () => {
  it("the Snacks card comes directly after the Journal card", () => {
    renderDay(day({}));
    const journal = document.querySelector("[data-journal]") as HTMLElement;
    expect(journal.nextElementSibling).toBe(document.querySelector("[data-snacks]"));
  });
});

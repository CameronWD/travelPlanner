import { describe, it, expect, vi } from "vitest";
import type { Route } from "next";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import userEvent from "@testing-library/user-event";

const { markFlagFine } = vi.hoisted(() => ({ markFlagFine: vi.fn() }));
vi.mock("@/server/actions/flag-dismissals", () => ({ markFlagFine, unmarkFlagFine: vi.fn() }));

const { setTransportArrival, refresh } = vi.hoisted(() => ({ setTransportArrival: vi.fn(), refresh: vi.fn() }));
vi.mock("@/server/actions/transport", () => ({ setTransportArrival }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { FlagList } from "./flag-list";
import type { Flag } from "@/lib/flags";

const BASE = "/trips/t" as Route;

describe("FlagList: Item Flags (spec 2026-10-17 R7)", () => {
  it("links an Item Flag to the Item's day", () => {
    const flags: Flag[] = [
      { id: "item-closed-i1", severity: "warning", message: "Memorium Nuremberg Trials is closed on Tuesdays.", targetType: "ITEM", targetId: "i1", date: "2026-12-08", stopId: "s1" },
    ];
    render(<FlagList flags={flags} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getByRole("link", { name: /closed on Tuesdays/ })).toHaveAttribute("href", "/trips/t/day/2026-12-08?item=i1");
  });

  it("links an undated Item Flag to its Stop on the plan", () => {
    const flags: Flag[] = [
      { id: "book-by-soon-i2", severity: "info", message: "Book Tram pass by Fri 4 Dec, in 3 days.", targetType: "ITEM", targetId: "i2", stopId: "s1" },
    ];
    render(<FlagList flags={flags} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getByRole("link", { name: /Tram pass/ })).toHaveAttribute("href", "/trips/t/plan?stop=s1");
  });
});

describe("FlagList: a journey that stops short (spec 2026-12-02 J4.1)", () => {
  const point = { name: "Gold Coast Airport (OOL)", placeId: null, lat: -28.16, lng: 153.5, countryCode: "au", timezone: "Australia/Brisbane" };
  const out: Flag = {
    id: "missing-home-outbound", severity: "info", message: "How are you getting to OOL?", targetType: "TRANSPORT",
    connection: { from: "home", to: "s1" }, shortfall: { direction: "out", pointName: point.name },
    readyLeg: { direction: "out", mode: "CAR", point, depAt: null, arrAt: null, minutes: 31, estimated: false },
  };
  const back: Flag = {
    id: "missing-home-return", severity: "info", message: "How are you getting home from BNE?", targetType: "TRANSPORT",
    connection: { from: "s9", to: "home" }, shortfall: { direction: "home", pointName: "Brisbane Airport (BNE)" },
  };

  it("offers Add the leg as a visible action going where the row goes, with or without a ready leg", () => {
    render(<FlagList flags={[out, back]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getByRole("link", { name: "Add the leg to OOL" })).toHaveAttribute("href", "/trips/t/plan?add=transport&ready=out");
    expect(screen.getByRole("link", { name: "Add the leg home" })).toHaveAttribute("href", "/trips/t/plan?add=transport&ready=home");
    expect(screen.getByRole("link", { name: "How are you getting home from BNE?" })).toHaveAttribute("href", "/trips/t/plan?add=transport&ready=home");
  });

  it("a plain missing leg has no Add the leg action", () => {
    const plain: Flag = { id: "missing-home-return", severity: "info", message: "No transport booked from Rome back to Sydney.", targetType: "TRANSPORT", connection: { from: "s9", to: "home" } };
    render(<FlagList flags={[plain]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.queryByRole("link", { name: /^Add the leg/ })).toBeNull();
  });
});

describe("FlagList: Marked fine (spec 2026-11-18 T5)", () => {
  const tight: Flag = {
    id: "tight-a-b", severity: "warning", message: "Tight on 2026-07-02 between Louvre and Lunch.", targetType: "DAY", date: "2026-07-02",
    fingerprint: "fp-1", between: { from: "Louvre", to: "Lunch" }, hop: { fromItemId: "a", toItemId: "b", mode: "WALK", modeSetByHand: false },
  };
  const other: Flag = { ...tight, id: "tight-c-d", message: "Cutting it close on 2026-07-02 between Tea and Tower.", fingerprint: "fp-2", between: { from: "Tea", to: "Tower" } };
  const packed: Flag = { id: "packed-2026-07-02", severity: "info", message: "2026-07-02 looks packed.", targetType: "DAY", date: "2026-07-02" };

  it('offers "This is fine" on tight rows only, beside the link, each named for its two things', async () => {
    markFlagFine.mockResolvedValue({ success: true });
    render(<FlagList flags={[tight, other, packed]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getAllByRole("button", { name: /^This is fine/ })).toHaveLength(2);
    const button = screen.getByRole("button", { name: "This is fine: Louvre to Lunch" });
    expect(button.closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: /between Louvre and Lunch/ })).toHaveAttribute("href", "/trips/t/day/2026-07-02");
    await userEvent.click(button);
    expect(markFlagFine).toHaveBeenCalledWith("t1", "tight-a-b", "fp-1");
  });
});

describe("FlagList: drive Flags", () => {
  const drive: Flag = {
    id: "drive-short-t1", severity: "warning", targetType: "DAY", date: "2026-12-05",
    message: "Drive from Brisbane to Tweed Heads on 2026-12-05: your times allow 1h but the road takes about 1h 12m.",
    fingerprint: "fp", between: { from: "Brisbane", to: "Tweed Heads" },
  };
  const longDay: Flag = { id: "long-driving-day-2026-12-05", severity: "warning", targetType: "DAY", date: "2026-12-05", message: "2026-12-05 has about 6h of driving." };

  it("a drive Flag offers This is fine, named by its two ends", async () => {
    markFlagFine.mockResolvedValue({ success: true });
    render(<FlagList flags={[drive]} tripId="t1" tripBasePath={BASE} />);
    await userEvent.click(screen.getByRole("button", { name: "This is fine: Brisbane to Tweed Heads" }));
    expect(markFlagFine).toHaveBeenCalledWith("t1", "drive-short-t1", "fp");
  });

  it("offers Set arrival beside This is fine, saves the suggested arrival, and does not refresh a second time", async () => {
    setTransportArrival.mockResolvedValue({ success: true });
    const withArrival: Flag = { ...drive, rearrive: { transportId: "t1", arrAt: "2026-12-05T00:12:00.000Z", label: "Set arrival to 15:16" } };
    render(<FlagList flags={[withArrival]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getByRole("button", { name: "This is fine: Brisbane to Tweed Heads" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Set arrival to 15:16" }));
    expect(setTransportArrival).toHaveBeenCalledWith("t1", "t1", "2026-12-05T00:12:00.000Z");
    const button = screen.getByRole("button", { name: "Set arrival to 15:16" });
    await waitFor(() => expect(button).not.toBeDisabled());
    await setTransportArrival.mock.results[0].value;
    await act(async () => {});
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a drive Flag with no suggestion offers no Set arrival", () => {
    render(<FlagList flags={[drive]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.queryByRole("button", { name: /^Set arrival/ })).toBeNull();
  });

  it("a long driving day Flag offers no This is fine", () => {
    render(<FlagList flags={[longDay]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.queryByRole("button", { name: /^This is fine/ })).toBeNull();
  });
});

describe("FlagList: a very short stay", () => {
  const shortStay: Flag = { id: "short-stay-s1", severity: "info", targetType: "STOP", targetId: "s1", message: "Only 1 night in Lisbon.", fingerprint: "nights:1" };
  const backtrack: Flag = { id: "backtrack-s2", severity: "info", targetType: "STOP", targetId: "s2", message: "Porto looks like a detour back." };

  it("offers This is fine, named by its message, and not on another info Flag", async () => {
    markFlagFine.mockResolvedValue({ success: true });
    render(<FlagList flags={[shortStay, backtrack]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getAllByRole("button", { name: /^This is fine/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "This is fine: Only 1 night in Lisbon." }));
    expect(markFlagFine).toHaveBeenCalledWith("t1", "short-stay-s1", "nights:1");
  });
});

describe("FlagList: tight rows and empty days", () => {
  const tight: Flag = {
    id: "tight-a-b", severity: "warning", message: "Tight between Louvre and Lunch.", targetType: "DAY", date: "2026-07-02",
    fingerprint: "fp-1", between: { from: "Louvre", to: "Lunch" }, hop: { fromItemId: "a", toItemId: "b", mode: "WALK", modeSetByHand: false },
  };

  it("keeps This is fine inside the same card as its message", () => {
    render(<FlagList flags={[tight]} tripId="t1" tripBasePath={BASE} />);
    const card = screen.getByRole("link", { name: /Louvre and Lunch/ }).parentElement?.parentElement;
    expect(card).toContainElement(screen.getByRole("button", { name: /^This is fine/ }));
  });
});

describe("FlagList: grouped by day", () => {
  const warn = (id: string, date: string): Flag => ({ id, severity: "warning", message: `Warn ${id}.`, targetType: "DAY", date });
  const note = (id: string, date: string): Flag => ({ id, severity: "info", message: `Note ${id}.`, targetType: "DAY", date });
  const tripFlag: Flag = { id: "trip-note", severity: "info", message: "Whole trip note.", targetType: "TRIP" };

  it("renders no Flags as the existing empty state", () => {
    const { container } = render(<FlagList flags={[]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getByText("No issues spotted. Looks like a well-planned trip!")).toBeInTheDocument();
    expect(container.querySelector("details")).toBeNull();
  });

  it("summarises each group as day, warnings and notes, omitting zero parts", () => {
    render(
      <FlagList
        flags={[warn("a", "2026-12-17"), warn("b", "2026-12-17"), note("c", "2026-12-17"), note("d", "2026-12-18"), tripFlag]}
        tripId="t1"
        tripBasePath={BASE}
      />,
    );
    expect(screen.getByText("Thu 17 Dec · 2 warnings, 1 note")).toBeInTheDocument();
    expect(screen.getByText("Fri 18 Dec · 1 note")).toBeInTheDocument();
    expect(screen.getByText("Whole trip · 1 note")).toBeInTheDocument();
  });

  it("opens a group with a warning and closes a notes-only group", () => {
    const { container } = render(<FlagList flags={[warn("a", "2026-12-17"), note("d", "2026-12-18")]} tripId="t1" tripBasePath={BASE} />);
    const groups = container.querySelectorAll(":scope > div > details");
    expect(groups[0]).toHaveAttribute("open");
    expect(groups[1]).not.toHaveAttribute("open");
  });

  it("flows the day groups through two balanced columns from lg, each group kept whole", () => {
    const { container } = render(<FlagList flags={[warn("a", "2026-12-17"), note("d", "2026-12-18"), tripFlag]} tripId="t1" tripBasePath={BASE} />);
    const list = container.firstElementChild as HTMLElement;
    expect(list.className.split(/\s+/)).toEqual(expect.arrayContaining(["lg:block", "lg:columns-2"]));
    expect(list.className).not.toContain("lg:grid");
    for (const group of Array.from(list.querySelectorAll(":scope > details"))) {
      expect(group.className.split(/\s+/)).toEqual(expect.arrayContaining(["lg:break-inside-avoid", "lg:mb-3"]));
    }
  });

  it("folds notes into a closed nested details after the warnings", () => {
    const { container } = render(<FlagList flags={[warn("a", "2026-12-17"), note("c", "2026-12-17")]} tripId="t1" tripBasePath={BASE} />);
    const nested = container.querySelector("details details");
    expect(nested).not.toBeNull();
    expect(nested).not.toHaveAttribute("open");
    expect(nested).toHaveTextContent("1 note");
    expect(nested).toHaveTextContent("Note c.");
  });

  it("links a dated group to its day and puts Whole trip first without one", () => {
    render(<FlagList flags={[warn("a", "2026-12-17"), tripFlag]} tripId="t1" tripBasePath={BASE} />);
    expect(screen.getByRole("link", { name: "Open the day" })).toHaveAttribute("href", "/trips/t/day/2026-12-17");
    const summaries = screen.getAllByText(/ · /).map((e) => e.textContent);
    expect(summaries[0]).toMatch(/^Whole trip/);
  });

  it("dates a Stop Flag from the lookup, and leaves a Stop missing from it in Whole trip", () => {
    const stopFlag = (id: string, stopId: string): Flag => ({ id, severity: "warning", message: `Stop ${id}.`, targetType: "STOP", targetId: stopId });
    render(
      <FlagList
        flags={[stopFlag("seen", "s1"), stopFlag("hidden", "s2")]}
        tripId="t1"
        tripBasePath={BASE}
        dayLookup={{ stopArrive: { s1: "2026-12-10" }, transportDepart: {} }}
      />,
    );
    expect(screen.getByText("Thu 10 Dec · 1 warning")).toBeInTheDocument();
    expect(screen.getByText("Whole trip · 1 warning")).toBeInTheDocument();
  });
});

describe("FlagList: a Flag on a day (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    const flags: Flag[] = [
      { id: "item-closed-i1", severity: "warning", message: "Memorium Nuremberg Trials is closed on Tuesdays.", targetType: "ITEM", targetId: "i1", date: "2026-12-08", stopId: "s1" },
    ];
    render(<FlagList flags={flags} tripId="t1" tripBasePath={BASE} />);
    const link = screen.getByRole("link", { name: /closed on Tuesdays/ });
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { setMatchMedia } from "@/test/setup";
import { DayAddMenu } from "./day-add-menu";

vi.mock("@/components/trip/item-form-dialog", () => ({
  ItemFormDialog: (p: { open: boolean; onOpenChange: (o: boolean) => void; defaultStopId?: string | null; defaultDate?: string; stops: { lat?: number | null; lng?: number | null }[] }) =>
    p.open ? <div data-testid="item-dialog" data-near={`${p.stops[0]?.lat}|${p.stops[0]?.lng}`}>{p.defaultStopId}|{p.defaultDate}<button type="button" aria-label="Close form" onClick={() => p.onOpenChange(false)} /></div> : null,
}));
vi.mock("@/components/trip/transport-form-dialog", () => ({
  TransportFormDialog: (p: { open: boolean; defaultFromStopId?: string; defaultToStopId?: string; defaultDate?: string; settingsHref?: string }) =>
    p.open ? <div data-testid="transport-dialog">{p.defaultFromStopId}|{p.defaultToStopId}|{p.defaultDate}|{p.settingsHref}</div> : null,
}));

vi.mock("@/components/unplanned/unplanned-sheet", () => ({
  UnplannedSheet: (p: { open: boolean; onOpenChange: (o: boolean) => void; date: string; stopId: string | null; rankNear?: { lat: number; lng: number } }) =>
    p.open ? (
      <div data-testid="unplanned-sheet">
        {p.date}|{p.stopId}|{p.rankNear ? `${p.rankNear.lat},${p.rankNear.lng}` : "none"}
        <button type="button" aria-label="Close unplanned sheet" onClick={() => p.onOpenChange(false)} />
      </div>
    ) : null,
}));

vi.mock("@/components/snacks/snack-form-sheet", () => ({
  SnackFormSheet: (p: { open: boolean; onOpenChange: (o: boolean) => void; date: string; dates: string[]; stopOptionsByDate: Record<string, { id: string }[]> }) =>
    p.open ? (
      <div data-testid="snack-sheet">
        {p.date}|{p.dates.join(",")}|{(p.stopOptionsByDate[p.date] ?? []).map((s) => s.id).join(",")}
        <button type="button" aria-label="Close snack sheet" onClick={() => p.onOpenChange(false)} />
      </div>
    ) : null,
}));

const usage = vi.hoisted(() => ({ recordUsageAction: vi.fn() }));
vi.mock("@/lib/usage/client", () => usage);

const base = {
  tripId: "t", slug: "cairns-work", date: "2026-11-04",
  stop: { id: "s1", arriveDate: "2026-11-04", departDate: "2026-11-05" },
  stopOptions: [{ id: "s1", name: "Cairns", arriveDate: "2026-11-04", departDate: "2026-11-05", timezone: "Australia/Brisbane", sortOrder: 0 }],
  homeCurrency: "AUD", homeBaseName: null, label: "Add to this day", variant: "primary" as const, size: "md" as const,
  snack: { open: true, stopOptions: [{ id: "s1", name: "Cairns" }, { id: "s2", name: "Port Douglas" }] },
  unplanned: { open: true },
};

describe("DayAddMenu (spec 2026-10-13 D5)", () => {
  beforeEach(() => {
    setMatchMedia(true);
    usage.recordUsageAction.mockClear();
  });
  it("records opening the menu once, and not picking a row", async () => {
    render(<DayAddMenu {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    expect(usage.recordUsageAction.mock.calls).toEqual([["add-to-day-opened"]]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Something to do" }));
    expect(usage.recordUsageAction).toHaveBeenCalledTimes(1);
  });
  it("offers Something to do and A flight, train or drive", async () => {
    render(<DayAddMenu {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    expect(screen.getByRole("menuitem", { name: "Something to do" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "A flight, train or drive" })).toBeInTheDocument();
  });
  it("Something to do opens the Item dialog with the day and its Stop", async () => {
    render(<DayAddMenu {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Something to do" }));
    expect(await screen.findByTestId("item-dialog")).toHaveTextContent("s1|2026-11-04");
  });
  it("Something to do hands the Item dialog the Stop's coordinates for the suggestions bias", async () => {
    render(<DayAddMenu {...base} stopOptions={[{ ...base.stopOptions[0], lat: -16.92, lng: 145.77 }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Something to do" }));
    expect(await screen.findByTestId("item-dialog")).toHaveAttribute("data-near", "-16.92|145.77");
  });
  it("A flight opens the Transport dialog with day-derived endpoints, the date and the settings link", async () => {
    render(<DayAddMenu {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "A flight, train or drive" }));
    expect(await screen.findByTestId("transport-dialog")).toHaveTextContent("__home__|s1|2026-11-04|/trips/cairns-work/settings");
  });
  it("on a changeover day the flight comes from the previous Stop (final review F3)", async () => {
    const stopOptions = [
      { id: "s0", name: "Brisbane", arriveDate: "2026-11-01", departDate: "2026-11-04", timezone: "Australia/Brisbane", sortOrder: 0 },
      { ...base.stopOptions[0], sortOrder: 1 },
    ];
    render(<DayAddMenu {...base} stopOptions={stopOptions} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "A flight, train or drive" }));
    expect(await screen.findByTestId("transport-dialog")).toHaveTextContent("s0|s1|2026-11-04|/trips/cairns-work/settings");
  });
  it("offers A snack on a day that has arrived and opens the add sheet for that day", async () => {
    render(<DayAddMenu {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Something to do", "Something unplanned", "A flight, train or drive", "A snack"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "A snack" }));
    expect(screen.getByTestId("snack-sheet")).toHaveTextContent("2026-11-04|2026-11-04|s1,s2");
  });
  it("does not offer A snack on a day still ahead", async () => {
    render(<DayAddMenu {...base} snack={{ open: false, stopOptions: [] }} unplanned={{ open: false }} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    expect(screen.queryByRole("menuitem", { name: "A snack" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Something unplanned" })).toBeNull();
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
  });
  it("Something unplanned opens its sheet for the day and its Stop, ranked near the Stop", async () => {
    render(<DayAddMenu {...base} stopOptions={[{ ...base.stopOptions[0], lat: 1.5, lng: 2.5 }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Something unplanned" }));
    expect(screen.getByTestId("unplanned-sheet")).toHaveTextContent("2026-11-04|s1|1.5,2.5");
  });
  it("Something unplanned on a gap day has no Stop and nothing to rank near", async () => {
    render(<DayAddMenu {...base} stop={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Something unplanned" }));
    expect(screen.getByTestId("unplanned-sheet")).toHaveTextContent("2026-11-04||none");
  });
  describe("a gap day with no Stop (final review F7)", () => {
    it("Something to do opens the Item dialog with no Stop", async () => {
      render(<DayAddMenu {...base} stop={null} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "Something to do" }));
      expect(await screen.findByTestId("item-dialog")).toHaveTextContent(/^\|2026-11-04$/);
    });
    it("A flight, train or drive opens the Transport dialog with both endpoints empty", async () => {
      render(<DayAddMenu {...base} stop={null} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "A flight, train or drive" }));
      expect(await screen.findByTestId("transport-dialog")).toHaveTextContent(/^\|\|2026-11-04\|\/trips\/cairns-work\/settings$/);
    });
  });
  describe("on a phone", () => {
    beforeEach(() => setMatchMedia(false));
    it("records opening the sheet once, and not picking a row", async () => {
      render(<DayAddMenu {...base} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      expect(usage.recordUsageAction.mock.calls).toEqual([["add-to-day-opened"]]);
      await userEvent.click(screen.getByRole("button", { name: "Something to do" }));
      expect(usage.recordUsageAction).toHaveBeenCalledTimes(1);
    });
    it("the round variant is a 44px ink + named Add to this day that opens the sheet", async () => {
      render(<DayAddMenu {...base} variant="round" />);
      const plus = screen.getByRole("button", { name: "Add to this day" });
      expect(plus.className).toContain("size-11");
      expect(plus.className).toContain("rounded-full");
      expect(plus.className).toContain("bg-foreground");
      expect(plus.className).toContain("shadow-pop");
      expect(plus.className).toContain("pressable");
      expect(plus.className).not.toContain("size-9");
      expect(plus).toHaveTextContent("");
      await userEvent.click(plus);
      expect(within(screen.getByRole("dialog", { name: "Add to this day" })).getByRole("button", { name: "Something to do" })).toBeInTheDocument();
    });
    it("the round variant in the top bar is a 36px solid ink circle with no border, shadow or press travel, and a 44px tap area", () => {
      render(<DayAddMenu {...base} variant="round" placement="top-bar" />);
      const tokens = screen.getByRole("button", { name: "Add to this day" }).className.split(/\s+/);
      expect(tokens).toEqual(expect.arrayContaining(["size-9", "rounded-full", "bg-foreground", "text-background", "relative", "after:absolute", "after:-inset-1", "after:content-['']"]));
      for (const gone of ["size-11", "border-2", "shadow-cta", "pressable"]) expect(tokens).not.toContain(gone);
      expect(screen.getByRole("button", { name: "Add to this day" }).querySelector("svg")).toHaveClass("size-5");
    });
    it("opens a sheet titled with the label, holding both rows, instead of a menu", async () => {
      render(<DayAddMenu {...base} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      expect(screen.queryByRole("menu")).toBeNull();
      const sheet = screen.getByRole("dialog", { name: "Add to this day" });
      expect(within(sheet).getByRole("button", { name: "Something to do" })).toBeInTheDocument();
      expect(within(sheet).getByRole("button", { name: "A flight, train or drive" })).toBeInTheDocument();
    });
    it("Something to do closes the sheet and opens the Item form", async () => {
      render(<DayAddMenu {...base} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      await userEvent.click(screen.getByRole("button", { name: "Something to do" }));
      expect(await screen.findByTestId("item-dialog")).toHaveTextContent("s1|2026-11-04");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to this day" })).toBeNull());
    });
    it("closing the form it opened returns focus to the Add to this day button", async () => {
      render(<DayAddMenu {...base} />);
      const trigger = screen.getByRole("button", { name: "Add to this day" });
      await userEvent.click(trigger);
      await userEvent.click(screen.getByRole("button", { name: "Something to do" }));
      await userEvent.click(await screen.findByRole("button", { name: "Close form" }));
      await waitFor(() => expect(trigger).toHaveFocus());
    });
    it("Something unplanned is the second row, closes the sheet and opens its sheet, and only while the day has arrived", async () => {
      const { unmount } = render(<DayAddMenu {...base} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      const rows = within(screen.getByRole("group", { name: "What to add" })).getAllByRole("button");
      expect(rows.map((r) => r.textContent)).toEqual(["Something to do", "Something unplanned", "A flight, train or drive", "A snack"]);
      await userEvent.click(screen.getByRole("button", { name: "Something unplanned" }));
      expect(screen.getByTestId("unplanned-sheet")).toHaveTextContent("2026-11-04|s1|none");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to this day" })).toBeNull());
      unmount();
      render(<DayAddMenu {...base} unplanned={{ open: false }} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      expect(screen.queryByRole("button", { name: "Something unplanned" })).toBeNull();
    });
    it("A snack closes the sheet and opens the add sheet, and only while the day has arrived", async () => {
      const { unmount } = render(<DayAddMenu {...base} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      await userEvent.click(screen.getByRole("button", { name: "A snack" }));
      expect(screen.getByTestId("snack-sheet")).toHaveTextContent("2026-11-04|2026-11-04|s1,s2");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to this day" })).toBeNull());
      unmount();
      render(<DayAddMenu {...base} snack={{ open: false, stopOptions: [] }} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      expect(screen.queryByRole("button", { name: "A snack" })).toBeNull();
    });
    it("A flight, train or drive closes the sheet and opens the Transport form", async () => {
      render(<DayAddMenu {...base} />);
      await userEvent.click(screen.getByRole("button", { name: "Add to this day" }));
      await userEvent.click(screen.getByRole("button", { name: "A flight, train or drive" }));
      expect(await screen.findByTestId("transport-dialog")).toHaveTextContent("__home__|s1|2026-11-04");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to this day" })).toBeNull());
    });
  });
});

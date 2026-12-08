import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/stops", () => ({ createStop: vi.fn(async () => ({ success: true })) }));

const comboCapture = vi.hoisted(() => ({ props: undefined as Record<string, unknown> | undefined }));
vi.mock("@/components/ui/place-combobox", () => ({
  PlaceCombobox: (p: { value: string; onValueChange: (t: string) => void; onPick: (x: unknown) => void; rankNear?: unknown }) => {
    comboCapture.props = p;
    return (
      <div>
        <input aria-label="Place" value={p.value} onChange={(e) => p.onValueChange(e.target.value)} />
        <button type="button" onClick={() => p.onPick({ name: "Florence", subtitle: "Tuscany, Italy", lat: 43.77, lng: 11.25, countryCode: "it", placeId: "ChIJFlorence" })}>pick Florence</button>
      </div>
    );
  },
}));
vi.mock("@/components/ui/range-calendar", () => ({
  RangeCalendar: (p: { start?: string; end?: string; onChange: (r: { start?: string; end?: string }) => void }) => (
    <>
      <span data-testid="range-start">{p.start}</span>
      <span data-testid="range-end">{p.end}</span>
      <button type="button" onClick={() => p.onChange({ start: "2026-12-22", end: "2026-12-24" })}>pick range</button>
      <button type="button" onClick={() => p.onChange({ start: "2026-12-12", end: "2026-12-14" })}>pick mid range</button>
      <button type="button" onClick={() => p.onChange({ start: "2026-12-01", end: "2026-12-05" })}>pick early range</button>
    </>
  ),
}));

import { AddStopSheet } from "./add-stop-sheet";
import { createStop } from "@/server/actions/stops";
import { PLAN_RANGE_DASH } from "@/lib/plan/plan-model";

const STOPS = [
  { id: "par", name: "Paris", sortOrder: 0, arriveDate: "2026-12-10", departDate: "2026-12-15", nights: null, pinned: false, lat: 48.85, lng: 2.35 },
  { id: "rom", name: "Rome", sortOrder: 1, arriveDate: "2026-12-15", departDate: "2026-12-22", nights: null, pinned: false, lat: 41.9, lng: 12.5 },
];
// The plan ends 22 Dec, so a 5-night stop after Rome lands exactly on the hard end.
const base = { open: true, onOpenChange: vi.fn(), tripId: "t1", forkId: null, stops: STOPS, hardEndDate: "2026-12-27", tripStartDate: "2026-12-10" };

beforeEach(() => vi.clearAllMocks());

describe("AddStopSheet (PLAN.md §7.4)", () => {
  it("a dialog titled Add a Stop; the CTA waits for a place; free text works", async () => {
    render(<AddStopSheet {...base} defaultRange={{ arriveDate: "2026-12-22", departDate: "2026-12-24" }} />);
    expect(screen.getByRole("dialog", { name: "Add a Stop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Add / })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "Lucca");
    expect(screen.getByRole("button", { name: "Add Lucca" })).toBeEnabled();
  });

  it("its Add button sits in the dialog footer so it stays pinned", () => {
    render(<AddStopSheet {...base} />);
    expect(screen.getByRole("button", { name: /^Add / }).closest('[data-slot="dialog-footer"]')).not.toBeNull();
  });

  it("is a full-height-minus-118px sheet on phones and a 560px dialog from sm", () => {
    render(<AddStopSheet {...base} />);
    const cls = screen.getByRole("dialog", { name: "Add a Stop" }).className;
    expect(cls).toContain("sm:max-w-[560px]");
    expect(cls).toContain("max-sm:h-[calc(100dvh-118px)]");
  });

  it("starts on Exact dates when the trip has a start, Roughly when nothing is dated", () => {
    const { unmount } = render(<AddStopSheet {...base} />);
    expect(screen.getByRole("radio", { name: "Exact dates" })).toHaveAttribute("aria-checked", "true");
    unmount();
    render(<AddStopSheet {...base} tripStartDate={undefined} stops={STOPS.map((s) => ({ ...s, arriveDate: null, departDate: null, nights: 2 }))} />);
    expect(screen.getByRole("radio", { name: "Roughly" })).toHaveAttribute("aria-checked", "true");
  });

  it("the first Stop on a dated Trip has no Roughly choice and takes the Trip's dates (ADR 0073)", () => {
    render(<AddStopSheet {...base} stops={[]} tripStartDate="2026-11-04" tripEndDate="2026-11-05" />);
    expect(screen.queryByRole("radio", { name: "Roughly" })).toBeNull();
    expect(screen.getByTestId("range-start")).toHaveTextContent("2026-11-04");
    expect(screen.getByTestId("range-end")).toHaveTextContent("2026-11-05");
    expect(screen.getByText("Your only Stop takes the Trip’s dates. Add a second Stop to split them.")).toBeInTheDocument();
  });

  it("a second Stop on a dated Trip can still be rough", () => {
    render(<AddStopSheet {...base} stops={[STOPS[0]]} tripStartDate="2026-11-04" tripEndDate="2026-11-05" />);
    expect(screen.getByRole("radio", { name: "Roughly" })).toBeInTheDocument();
  });

  it("the first Stop on a date-less Trip can be rough", () => {
    render(<AddStopSheet {...base} stops={[]} tripStartDate={undefined} />);
    expect(screen.getByRole("radio", { name: "Roughly" })).toBeInTheDocument();
  });

  it("Exact dates without a range keeps the CTA disabled", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
    expect(screen.getByRole("button", { name: "Add Florence" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "pick range" }));
    expect(screen.getByRole("button", { name: "Add Florence" })).toBeEnabled();
  });

  it("Enter in the place field submits nothing while the CTA is disabled", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "Lucca{Enter}");
    expect(createStop).not.toHaveBeenCalled();
  });

  it("has a Cancel before the submit button that is hidden on a phone, and it closes without creating", async () => {
    const onOpenChange = vi.fn();
    render(<AddStopSheet {...base} onOpenChange={onOpenChange} />);
    const cancel = screen.getByRole("button", { name: "Cancel", hidden: true });
    expect(cancel).toHaveClass("max-sm:hidden");
    const submit = screen.getByRole("button", { name: /^Add a stop$/ });
    expect(cancel.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(cancel);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(createStop).not.toHaveBeenCalled();
  });

  it("ranks results near the route's centre", () => {
    render(<AddStopSheet {...base} />);
    expect(comboCapture.props!.rankNear).toEqual({ lat: (48.85 + 41.9) / 2, lng: (2.35 + 12.5) / 2 });
  });

  it("Roughly: a 44px nights stepper with a 34px number, and the live consequence line", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
    const stepper = screen.getByRole("group", { name: "Nights" });
    expect(stepper.className).toContain("[&_button]:size-11");
    expect(stepper.className).toContain("[&_[aria-live]]:text-display");
    await userEvent.click(screen.getByRole("button", { name: "Increase Nights" }));
    await userEvent.click(screen.getByRole("button", { name: "Increase Nights" }));
    expect(screen.getByText(`Lands on Tue 22${PLAN_RANGE_DASH}Sun 27 Dec. 0 nights spare after this.`, { normalizer: (t) => t })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Increase Nights" }));
    await userEvent.click(screen.getByRole("button", { name: "Increase Nights" }));
    expect(screen.getByText("Pushes you 2 nights past Sun 27 Dec.").className).toContain("text-coral-text");
  });

  it("Roughly: GOES AFTER is a select defaulting to the last stop, and submits a rough stop after it", async () => {
    const onOpenChange = vi.fn();
    render(<AddStopSheet {...base} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
    expect(screen.getByRole("combobox", { name: "Goes after" })).toHaveTextContent("Rome");
    await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
    await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
    expect(createStop).toHaveBeenCalledTimes(1);
    expect(createStop).toHaveBeenCalledWith("t1", { mode: "rough", name: "Florence", country: "Italy", nights: 3, lat: 43.77, lng: 11.25, countryCode: "it", placeId: "ChIJFlorence", chapterId: null }, undefined, "rom");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Exact dates: submits a scheduled stop with the zone left to the server (F3: createStop takes it at the picked point)", async () => {
    render(<AddStopSheet {...base} forkId="fork-1" />);
    await userEvent.click(screen.getByRole("radio", { name: "Exact dates" }));
    await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
    await userEvent.click(screen.getByRole("button", { name: "pick range" }));
    await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
    expect(createStop).toHaveBeenCalledTimes(1);
    expect(createStop).toHaveBeenCalledWith(
      "t1",
      { mode: "scheduled", name: "Florence", country: "Italy", timezone: "UTC", arriveDate: "2026-12-22", departDate: "2026-12-24", lat: 43.77, lng: 11.25, countryCode: "it", placeId: "ChIJFlorence" },
      "fork-1",
      "rom",
    );
  });

  it("typing after a pick drops its place, so the save looks the text up", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
    await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "a");
    await userEvent.click(screen.getByRole("button", { name: "Add Florencea" }));
    expect(createStop).toHaveBeenCalledWith("t1", { mode: "rough", name: "Florencea", nights: 3, chapterId: null }, undefined, "rom");
  });

  it("free text submits the name alone, and a failed save shows the error and stays open", async () => {
    vi.mocked(createStop).mockResolvedValueOnce({ success: false, errors: { name: ["Stop name is required"] } });
    const onOpenChange = vi.fn();
    render(<AddStopSheet {...base} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "Lucca");
    await userEvent.click(screen.getByRole("button", { name: "Add Lucca" }));
    expect(createStop).toHaveBeenCalledWith("t1", { mode: "rough", name: "Lucca", nights: 3, chapterId: null }, undefined, "rom");
    expect(await screen.findByRole("alert")).toHaveTextContent("Stop name is required");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("with no stops there is no GOES AFTER and the stop goes first", async () => {
    render(<AddStopSheet {...base} stops={[]} />);
    expect(screen.queryByRole("combobox", { name: "Goes after" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "Lucca");
    await userEvent.click(screen.getByRole("button", { name: "Add Lucca" }));
    expect(createStop).toHaveBeenCalledWith("t1", { mode: "rough", name: "Lucca", nights: 3, chapterId: null }, undefined, undefined);
  });

  it("Exact dates: GOES AFTER is read-only and follows the range; a rough stop between Paris and Rome stays put", async () => {
    const X = { id: "x", name: "Lyon", sortOrder: 1, arriveDate: null, departDate: null, nights: 2, pinned: false, lat: null, lng: null };
    const plan = [STOPS[0], X, { ...STOPS[1], sortOrder: 2 }];
    render(<AddStopSheet {...base} stops={plan} hardEndDate={null} />);
    expect(screen.queryByRole("combobox", { name: "Goes after" })).toBeNull();
    expect(screen.getByTestId("goes-after")).toHaveTextContent("Pick dates to place it.");
    await userEvent.click(screen.getByRole("button", { name: "pick mid range" }));
    expect(screen.getByTestId("goes-after")).toHaveTextContent(/^Goes after Paris/);
    await userEvent.click(screen.getByRole("button", { name: "pick early range" }));
    expect(screen.getByTestId("goes-after")).toHaveTextContent(/^Goes first/);
    await userEvent.click(screen.getByRole("button", { name: "pick range" }));
    expect(screen.getByTestId("goes-after")).toHaveTextContent(/^Goes after Rome/);
    await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
    await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
    // After Rome, not after the rough Lyon: Lyon keeps its slot between Paris and Rome.
    expect(createStop).toHaveBeenCalledWith("t1", expect.objectContaining({ mode: "scheduled" }), undefined, "rom");
  });

  describe("stored sortOrder out of date order", () => {
    // Stored [rom(0), lyon(1, rough), par(2)]; the plan shows Paris, Lyon, Rome.
    const OUT_OF_ORDER = [
      { ...STOPS[0], sortOrder: 2 },
      { id: "x", name: "Lyon", sortOrder: 1, arriveDate: null, departDate: null, nights: 2, pinned: false, lat: null, lng: null },
      { ...STOPS[1], sortOrder: 0 },
    ];

    it.each([
      ["pick range", /^Goes after Rome/, "par"],
      ["pick mid range", /^Goes after Paris/, "rom"],
    ] as const)("Exact %s: labels the real neighbour and sends the stored anchor", async (range, label, afterId) => {
      render(<AddStopSheet {...base} stops={OUT_OF_ORDER} hardEndDate={null} />);
      await userEvent.click(screen.getByRole("button", { name: range }));
      expect(screen.getByTestId("goes-after")).toHaveTextContent(label);
      await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
      await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
      expect(createStop).toHaveBeenCalledWith("t1", expect.objectContaining({ mode: "scheduled" }), undefined, afterId);
    });

    it("Roughly after Rome (the last stop in the plan) sends the stop stored in Rome's slot", async () => {
      render(<AddStopSheet {...base} stops={OUT_OF_ORDER} />);
      await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
      expect(screen.getByRole("combobox", { name: "Goes after" })).toHaveTextContent("Rome");
      await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
      await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
      expect(createStop).toHaveBeenCalledWith("t1", expect.objectContaining({ mode: "rough" }), undefined, "par");
    });

    it("Roughly sends the displayed neighbour's ROUGH chapter, and none for a dated one", async () => {
      const CHAPTERS = [
        { id: "ch-fr", name: "France", colour: "coral", startDate: "2026-12-10", endDate: "2026-12-14", sortOrder: 0 },
        { id: "ch-it", name: "Italy", colour: "teal", startDate: "2026-12-15", endDate: "2026-12-22", sortOrder: 1 },
        { id: "ch-rough", name: "Maybe", colour: "sun", startDate: null, endDate: null, sortOrder: 2 },
      ];
      const plan = OUT_OF_ORDER.map((st) => (st.id === "x" ? { ...st, chapterId: "ch-rough" } : st));
      const { unmount } = render(<AddStopSheet {...base} stops={plan} chapters={CHAPTERS} />);
      await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
      await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
      await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
      // Shown after Rome (Italy by its dates) — a DATED chapter, which a rough
      // stop can't join (reorderStops refuses it), so it joins none; never the
      // stored anchor "par"'s France either.
      expect(createStop).toHaveBeenLastCalledWith("t1", expect.objectContaining({ chapterId: null }), undefined, "par");
      unmount();

      // After the rough Lyon: its explicit rough chapter.
      render(<AddStopSheet {...base} stops={plan} chapters={CHAPTERS} />);
      await userEvent.click(screen.getByRole("radio", { name: "Roughly" }));
      await userEvent.click(screen.getByRole("combobox", { name: "Goes after" }));
      await userEvent.click(await screen.findByRole("option", { name: /Lyon/ }));
      await userEvent.click(screen.getByRole("button", { name: "pick Florence" }));
      await userEvent.click(screen.getByRole("button", { name: "Add Florence" }));
      expect(createStop).toHaveBeenLastCalledWith("t1", expect.objectContaining({ chapterId: "ch-rough" }), undefined, "x");
    });
  });

  it("Exact dates: the consequence line reflects the picked range", async () => {
    render(<AddStopSheet {...base} />);
    expect(screen.queryByText(/^Lands on/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "pick range" }));
    expect(screen.getByText(`Lands on Tue 22${PLAN_RANGE_DASH}Thu 24 Dec. 3 nights spare after this.`, { normalizer: (t) => t })).toBeInTheDocument();
  });

  it("uses no banned soft classes", () => {
    render(<AddStopSheet {...base} />);
    expect(document.body.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });
});

describe("AddStopSheet: closing with changes", () => {
  it("closes on Escape with no prompt when nothing was touched", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.keyboard("{Escape}");
    expect(base.onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once a place has been typed", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "Lucca");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(base.onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancel closes without asking even with a change", async () => {
    render(<AddStopSheet {...base} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Place" }), "Lucca");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(base.onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});

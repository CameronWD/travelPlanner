import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MakeItFit } from "./make-it-fit";
import type { FitStop } from "@/lib/make-it-fit";

const setStopNights = vi.fn();
const deleteStop = vi.fn();
const previewStopDeletion = vi.fn();
vi.mock("@/server/actions/stops", () => ({
  setStopNights: (...a: unknown[]) => setStopNights(...a),
  deleteStop: (...a: unknown[]) => deleteStop(...a),
  previewStopDeletion: (...a: unknown[]) => previewStopDeletion(...a),
}));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));

const stop = (over: Partial<FitStop>): FitStop => ({
  id: "s", name: "Stop", arriveDate: null, departDate: null, nights: null, pinned: false, sortOrder: 0, ...over,
});

const overStops = [
  stop({ id: "a", name: "Rome", nights: 6, sortOrder: 0 }),
  stop({ id: "b", name: "Florence", nights: 4, sortOrder: 1 }),
];

function renderMakeItFit() {
  return render(
    <MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />
  );
}

describe("MakeItFit", () => {
  beforeEach(() => {
    setStopNights.mockReset().mockResolvedValue({ success: true });
    deleteStop.mockReset().mockResolvedValue({ success: true });
    // ARCH-DAT-4: DropConfirmDialog fetches this preview on open. Default to
    // an empty (no-losses) preview so the existing drop-flow tests below
    // keep exercising the "no loss list" branch unless a test overrides it.
    previewStopDeletion.mockReset().mockResolvedValue({
      success: true,
      preview: { accommodations: [], unpaidCosts: [], attachmentCount: 0, noteCount: 0 },
    });
  });

  it("renders nothing when the trip already fits", () => {
    const { container } = render(<MakeItFit tripId="t1" stops={[stop({ id: "a", nights: 2 })]} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-10" }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens a dialog showing how far over you are", async () => {
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    expect(await screen.findByText(/4 nights past/i)).toBeInTheDocument();
  });

  it("applies the trim plan via setStopNights for each trimmed stop", async () => {
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    fireEvent.click(await screen.findByRole("button", { name: /apply trim/i }));
    await waitFor(() => expect(setStopNights).toHaveBeenCalled());
  });

  it("drop shows a confirmation dialog naming the stop before firing deleteStop", async () => {
    const user = userEvent.setup();
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const dropRome = await screen.findByRole("button", { name: /drop rome/i });
    await user.click(dropRome);

    // Confirm dialog must appear with stop name
    expect(await screen.findByText(/Drop “Rome”\?/i)).toBeInTheDocument();
    expect(previewStopDeletion).toHaveBeenCalledWith("a");

    // deleteStop must NOT have been called yet
    expect(deleteStop).not.toHaveBeenCalled();

    // Confirm — wait for the loss preview to resolve so the Drop button enables
    await waitFor(() => expect(screen.getByRole("button", { name: "Drop" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Drop" }));
    await waitFor(() => expect(deleteStop).toHaveBeenCalledWith("a"));
  });

  it("Apply trim says it is working and ignores a second click while the save is unresolved", async () => {
    setStopNights.mockReturnValue(new Promise(() => {}));
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const apply = await screen.findByRole("button", { name: /apply trim/i });
    fireEvent.click(apply);
    await waitFor(() => expect(apply).toHaveAttribute("aria-busy", "true"));
    expect(apply).toBeDisabled();
    const calls = setStopNights.mock.calls.length;
    fireEvent.click(apply);
    expect(setStopNights).toHaveBeenCalledTimes(calls);
  });

  it("Drop says it is working on the pressed stop only while deleteStop is unresolved", async () => {
    deleteStop.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    await user.click(await screen.findByRole("button", { name: /drop rome/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Drop" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Drop" }));
    await waitFor(() => expect(deleteStop).toHaveBeenCalledTimes(1));
    const rome = await screen.findByRole("button", { name: /drop rome/i });
    await waitFor(() => expect(rome).toHaveAttribute("aria-busy", "true"));
    expect(rome).toBeDisabled();
    const florence = screen.getByRole("button", { name: /drop florence/i });
    expect(florence).toBeDisabled();
    expect(florence).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("button", { name: /apply trim/i })).not.toHaveAttribute("aria-busy");
  });

  it("drop does NOT fire when the dialog is cancelled", async () => {
    const user = userEvent.setup();
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const dropRome = await screen.findByRole("button", { name: /drop rome/i });
    await user.click(dropRome);

    await screen.findByText(/Drop “Rome”\?/i);

    expect(screen.getByRole("button", { name: /cancel/i }).className).not.toContain("border-transparent");
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(deleteStop).not.toHaveBeenCalled();
  });

  it("ARCH-DAT-4: drop confirmation itemises what else the stop would take with it", async () => {
    const user = userEvent.setup();
    previewStopDeletion.mockResolvedValueOnce({
      success: true,
      preview: {
        accommodations: [{ id: "acc1", name: "Hotel Bristol", hasConfirmation: true }],
        unpaidCosts: [{ id: "c1", label: "Colosseum tickets", costMinor: 5000, currency: "EUR" }],
        attachmentCount: 2,
        noteCount: 1,
      },
    });

    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const dropRome = await screen.findByRole("button", { name: /drop rome/i });
    await user.click(dropRome);

    expect(await screen.findByText(/dropping this stop will also destroy/i)).toBeInTheDocument();
    expect(screen.getByText(/Hotel Bristol/)).toBeInTheDocument();
    expect(screen.getByText(/holds a confirmation number/)).toBeInTheDocument();
    expect(screen.getByText(/Colosseum tickets/)).toBeInTheDocument();

    // The raw label is shown, but nothing resembling a confirmation VALUE was
    // ever supplied here — this test only proves the loss list renders; the
    // no-leak guarantee itself is proven server-side (stops.test.ts).
    await waitFor(() => expect(screen.getByRole("button", { name: "Drop" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Drop" }));
    await waitFor(() => expect(deleteStop).toHaveBeenCalledWith("a"));
  });

  it("re-simulates live and disables Apply when the inputs are reset to current nights", () => {
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    // reset both inputs back to their current nights → no trims, still over
    fireEvent.change(screen.getByLabelText(/nights for rome/i), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText(/nights for florence/i), { target: { value: "4" } });
    expect(screen.getByText(/still 4 over/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /apply trim/i })).toBeDisabled();
  });

  it("applies the seeded plan with the right per-stop nights", async () => {
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    fireEvent.click(await screen.findByRole("button", { name: /apply trim/i }));
    await waitFor(() => expect(setStopNights).toHaveBeenCalledWith("a", expect.any(Number)));
    expect(setStopNights).toHaveBeenCalledWith("b", expect.any(Number));
    // every call trims to fewer nights than the stop currently has (6 and 4)
    for (const [id, n] of setStopNights.mock.calls) {
      expect(n).toBeLessThan(id === "a" ? 6 : 4);
      expect(n).toBeGreaterThanOrEqual(1);
    }
  });

  it("renders the trim list chronologically, not by raw sortOrder (ADR 0038)", async () => {
    // sortOrder says Rome (0) then Florence (1), but Florence's dates come first.
    const outOfDateOrderStops = [
      stop({ id: "a", name: "Rome", nights: 6, sortOrder: 0, arriveDate: "2026-07-10", departDate: "2026-07-16" }),
      stop({ id: "b", name: "Florence", nights: 4, sortOrder: 1, arriveDate: "2026-07-01", departDate: "2026-07-05" }),
    ];
    render(<MakeItFit tripId="t1" stops={outOfDateOrderStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const trimSection = await screen.findByRole("region", { name: /trim plan/i });
    const items = within(trimSection).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Florence");
    expect(items[1]).toHaveTextContent("Rome");
  });

  it("keeps the dialog open and toasts when a trim fails", async () => {
    setStopNights.mockResolvedValueOnce({ success: false, errors: {} });
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    fireEvent.click(await screen.findByRole("button", { name: /apply trim/i }));
    await waitFor(() => expect(setStopNights).toHaveBeenCalled());
    // dialog still shows the over headline
    expect(screen.getByText(/nights past/i)).toBeInTheDocument();
  });

  // I5 (final fix wave): Task 10 gated deleteStop server-side and Task 19 put
  // the loss preview on Drop, but the affordance itself was never gated — so a
  // non-owner got a confirm dialog whose body was the raw server string "Only
  // the trip owner can preview a Stop deletion." with Drop still enabled, then
  // a toast. Trimming is not owner-gated, so only the Drop half is hidden.
  describe("isOwner", () => {
    it("hides the whole Drop half from a non-owner", async () => {
      render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} isOwner={false} />);
      fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
      await screen.findByText(/4 nights past/i);

      expect(screen.queryByRole("region", { name: /drop a stop/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/or drop a stop/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^drop /i })).not.toBeInTheDocument();
    });

    it("still offers the trim half to a non-owner — trimming nights is open to any Traveller", async () => {
      render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} isOwner={false} />);
      fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));

      expect(await screen.findByRole("button", { name: /apply trim/i })).toBeInTheDocument();
    });

    it("shows the Drop half to an owner", async () => {
      render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} isOwner />);
      fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));

      expect(await screen.findByText(/or drop a stop/i)).toBeInTheDocument();
    });
  });

  it("is full-bleed on mobile and wide (2xl) on desktop", () => {
    renderMakeItFit();
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const content = screen.getByRole("dialog");
    // No unprefixed max-w-*: it would cap the mobile bottom sheet.
    expect(content.className.split(" ")).not.toContain("max-w-2xl");
    // Desktop gets the wide two-column diff.
    expect(content.className).toContain("sm:max-w-2xl");
  });

  it("targets the return leg's departure and names the trip home (ADR 0068)", async () => {
    // Rome 6 + Florence 4 from 07-01 → ends 07-11; flight home 07-09 → 2 over.
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "return-leg", date: "2026-07-09", mode: "FLIGHT", homeward: true }} />);
    await userEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("2 nights past your flight home on Thu 9 Jul 2026.");
    expect(dialog).not.toHaveTextContent(/hard end date/i);
  });

  it("is hidden when the plan fits before the return leg even though it would run past a stored hard end date", () => {
    const { container } = render(
      <MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "return-leg", date: "2026-07-12", mode: "TRAIN", homeward: true }} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("hard-end deadline keeps the hard end date wording", async () => {
    render(<MakeItFit tripId="t1" stops={overStops} anchor="2026-07-01" deadline={{ kind: "hard-end", date: "2026-07-07" }} />);
    await userEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent("your hard end date of Tue 7 Jul 2026.");
  });
});

describe("MakeItFit: closing with changes", () => {
  beforeEach(() => {
    setStopNights.mockReset().mockResolvedValue({ success: true });
  });

  async function open() {
    renderMakeItFit();
    fireEvent.click(screen.getByRole("button", { name: /make it fit/i }));
    await screen.findByRole("dialog", { name: "Make it fit" });
  }

  it("closes on Escape with no prompt while the proposed trim is untouched", async () => {
    const user = userEvent.setup();
    await open();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Make it fit" })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once a night count has been changed", async () => {
    const user = userEvent.setup();
    await open();
    const rome = screen.getByLabelText("Nights for Rome") as HTMLInputElement;
    fireEvent.change(rome, { target: { value: String(Number(rome.value) - 1) } });
    await user.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Make it fit" })).toBeInTheDocument();
  });
});

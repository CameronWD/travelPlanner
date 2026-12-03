import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, within, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/reminders", () => ({ addReminder: vi.fn(), updateReminder: vi.fn(), deleteReminder: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn(async () => ({ success: true })) }));
import { setNothingToAttach } from "@/server/actions/booking-confirmation";
vi.mock("@/server/actions/transport", () => ({
  createTransport: vi.fn().mockResolvedValue({ success: true }),
  updateTransport: vi.fn().mockResolvedValue({ success: true }),
  saveTransportWithLayover: vi.fn().mockResolvedValue({ success: true, firstId: "first", secondId: "second" }),
}));
const mock = await vi.hoisted(async () => (await import("@/test/google-maps-mock")).createGoogleMapsMock());
vi.mock("@vis.gl/react-google-maps", () => mock.module);
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn().mockResolvedValue({ success: true }),
  deleteAttachment: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/notes", () => ({
  addNote: vi.fn().mockResolvedValue({ success: true }),
  deleteNote: vi.fn().mockResolvedValue({ success: true }),
}));
const motionPref = vi.hoisted(() => ({ reduced: false }));
vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => motionPref.reduced,
}));
vi.mock("@/lib/tz-point", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tz-point")>();
  return { ...actual, pointTimezone: vi.fn(actual.pointTimezone) };
});
import { pointTimezone } from "@/lib/tz-point";
vi.mock("@/server/actions/drive-time", () => ({ driveTimeForEnds: vi.fn(async () => null) }));
import { driveTimeForEnds } from "@/server/actions/drive-time";
import { createTransport, updateTransport, saveTransportWithLayover } from "@/server/actions/transport";
import { deleteAttachment } from "@/server/actions/attachments";

import { TransportFormDialog, HOME_ENDPOINT } from "./transport-form-dialog";
import type { TransportCardTransport } from "./transport-card";
import { MotionProvider } from "@/components/ui/motion-provider";
import { tripPath } from "@/lib/trip-path";
import { reminderItem } from "@/test/helpers/reminder-item";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const baseProps = {
  tripId: "trip-1",
  stops: [
    { id: "stop-a", name: "London" },
    { id: "stop-b", name: "Paris" },
  ],
  open: true,
  onOpenChange: vi.fn(),
};

const existingTransport: TransportCardTransport = {
  id: "transport-99", bookingStateSet: false,
  mode: "TRAIN",
  fromStopId: "stop-a",
  toStopId: "stop-b",
  depPlace: "St Pancras",
  arrPlace: "Gare du Nord",
  depAt: new Date("2026-07-10T09:00:00"),
  arrAt: new Date("2026-07-10T12:15:00"),
  reference: "TGV-123",
  notes: "Book seats in advance",
  sortOrder: 0,
};

// ---------------------------------------------------------------------------
// Helper: open a LocationCombobox by its aria-label prefix and click an option
// ---------------------------------------------------------------------------

async function openComboboxAndSelectStop(
  user: ReturnType<typeof userEvent.setup>,
  labelPrefix: string,
  optionText: string | RegExp,
) {
  // The combobox trigger button has aria-label like "From: None" or "To: None"
  const trigger = screen.getByRole("button", { name: new RegExp(labelPrefix, "i") });
  await user.click(trigger);
  const option = await screen.findByRole("button", { name: optionText });
  await user.click(option);
}

async function openComboboxAndTypePlace(
  user: ReturnType<typeof userEvent.setup>,
  labelPrefix: string,
  placeName: string,
) {
  await user.click(screen.getByRole("button", { name: new RegExp(labelPrefix, "i") }));
  await user.type(await screen.findByPlaceholderText(/type to filter or search/i), placeName);
  await user.click(screen.getByRole("button", { name: new RegExp(`use .${placeName}. as a place`, "i") }));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("TransportFormDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
  });

  it("keeps Leaves and Arrives paired in the same grid, in create mode", () => {
    render(<TransportFormDialog {...baseProps} />);
    const leaves = screen.getByLabelText(/leaves/i);
    const arrives = screen.getByLabelText(/arrives/i);
    const pair = leaves.closest("div.grid");
    expect(pair).not.toBeNull();
    expect(pair).toContainElement(arrives);
  });

  it("stacks Leaves and Arrives full-width below 430px so the time is never clipped (W10, LA-120)", () => {
    render(<TransportFormDialog {...baseProps} />);
    const pair = screen.getByLabelText(/leaves/i).closest("div.grid")!;
    const classes = pair.className.split(/\s+/);
    expect(classes).toContain("grid-cols-1");
    expect(classes).toContain("min-[430px]:grid-cols-2");
    expect(classes).not.toContain("grid-cols-2");
  });

  // -------------------------------------------------------------------------
  // Case 1: no client-side gate — empty submit still calls the action.
  // The component ships all fields as undefined when empty (trimmed "" →
  // undefined), so createTransport is called immediately and server validation
  // rejects it. We assert the action IS called and the server-returned error
  // renders.
  // -------------------------------------------------------------------------
  it("submitting with no fields filled calls createTransport and renders the server-returned mode error", async () => {
    (createTransport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { mode: ["Mode is required"] },
    });

    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    // Submit immediately — mode defaults to FLIGHT so it still fires
    await user.click(screen.getByRole("button", { name: "Add flight" }));

    // No client-side guard — action IS called
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ mode: "FLIGHT" }),
      undefined,
    );

    // Server-returned field error is rendered
    expect(await screen.findByText("Mode is required")).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 2: valid create — From stop + To place via combobox
  // -------------------------------------------------------------------------
  it("picking a From stop and a To place via combobox submits with fromStopId set and arrPlace set", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    // Pick a stop for From
    await openComboboxAndSelectStop(user, "^From:", "London");

    // Pick a place for To via search
    await openComboboxAndTypePlace(user, "^To:", "CDG Terminal 2");

    // Fill departure time
    const depAtInput = screen.getByLabelText("Leaves London");
    await user.type(depAtInput, "2026-07-10T09:00");

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        mode: "FLIGHT",
        fromStopId: "stop-a",
        depIsHome: false,
        depPlace: undefined,
        toStopId: undefined,
        arrIsHome: false,
        arrPlace: "CDG Terminal 2",
      }),
      undefined,
    );
    expect(createTransport).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // Case 3: edit mode — updateTransport is called, not createTransport
  // -------------------------------------------------------------------------
  it("in edit mode submitting calls updateTransport with the transport id and updated payload", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);

    // Dialog title should say "Train to Paris" (modeLabel + the to-stop's name)
    expect(screen.getByRole("dialog", { name: "Train to Paris" })).toBeInTheDocument();

    // In edit mode the form prefills from existingTransport.
    // existingTransport has fromStopId="stop-a" (London) and depPlace="St Pancras"
    // Per the derivation logic: edit + fromStopId → {kind:"stop"} so depPlace is ignored in initial state.
    // toStopId="stop-b" (Paris) → {kind:"stop"}, arrPlace ignored.
    // Just submit directly to verify the payload is correct.
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({
        mode: "TRAIN",
        fromStopId: "stop-a",
        toStopId: "stop-b",
        depIsHome: false,
        arrIsHome: false,
        reference: "TGV-123",
      }),
    );
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("an edit that empties the reference, notes and the departure point sends them as null (PATCH)", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);

    await user.clear(screen.getByLabelText(/booking ref/i));
    await user.clear(screen.getByLabelText(/^notes/i));
    await user.clear(screen.getByLabelText("Departure point"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({ reference: null, notes: null, depPlace: null, fromStopId: "stop-a", depIsHome: false }),
    );
  });

  // -------------------------------------------------------------------------
  // Case 4: server-returned form-level error is displayed
  // -------------------------------------------------------------------------
  it("renders a server-returned form-level error after submit", async () => {
    (createTransport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Something went wrong, please try again"] },
    });

    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(
      await screen.findByText("Something went wrong, please try again"),
    ).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 5: server-returned field error (depAt) is rendered in the right place
  // -------------------------------------------------------------------------
  it("renders a server-returned depAt field error after submit", async () => {
    (createTransport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { depAt: ["Departure time must be before arrival time"] },
    });

    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(
      await screen.findByText("Departure time must be before arrival time"),
    ).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 6: soft date-order warning — inverted times shows warning, submit enabled
  // -------------------------------------------------------------------------
  it("shows a date-order warning when departure is on or after arrival, but submit stays enabled", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    const depAtInput = screen.getByLabelText(/leaves/i);
    const arrAtInput = screen.getByLabelText(/arrives/i);

    // Set departure AFTER arrival (inverted)
    await user.type(depAtInput, "2026-07-10T14:00");
    await user.type(arrAtInput, "2026-07-10T09:00");

    // Warning should appear
    expect(
      screen.getByText(/departure is on or after arrival/i),
    ).toBeInTheDocument();

    // Submit button must remain enabled
    expect(
      screen.getByRole("button", { name: "Add flight" }),
    ).toBeEnabled();
  });

  // -------------------------------------------------------------------------
  // Case 7: soft date-order warning disappears when one field is cleared
  // -------------------------------------------------------------------------
  it("hides the date-order warning when one of the datetime fields is cleared", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    const depAtInput = screen.getByLabelText(/leaves/i);
    const arrAtInput = screen.getByLabelText(/arrives/i);

    // Set inverted order
    await user.type(depAtInput, "2026-07-10T14:00");
    await user.type(arrAtInput, "2026-07-10T09:00");

    // Warning present
    expect(
      screen.getByText(/departure is on or after arrival/i),
    ).toBeInTheDocument();

    // Clear arrival — warning should disappear
    await user.clear(arrAtInput);

    expect(
      screen.queryByText(/departure is on or after arrival/i),
    ).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 8: no warning shown when dates are in valid order
  // -------------------------------------------------------------------------
  it("does not show a date-order warning when departure is before arrival", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    const depAtInput = screen.getByLabelText(/leaves/i);
    const arrAtInput = screen.getByLabelText(/arrives/i);

    await user.type(depAtInput, "2026-07-10T09:00");
    await user.type(arrAtInput, "2026-07-10T14:00");

    expect(
      screen.queryByText(/departure is on or after arrival/i),
    ).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 8b: edit mode renders the stored instant in the from-stop's timezone
  // (P0-1 client) — not the device's local timezone.
  // -------------------------------------------------------------------------
  it("shows the stored time in the from-stop's timezone when editing", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[{ id: "s1", name: "Paris", timezone: "Europe/Paris" }]}
        transport={{
          ...existingTransport,
          fromStopId: "s1",
          toStopId: undefined,
          depAt: new Date("2026-07-01T06:00:00Z"),
        }}
      />,
    );
    expect(screen.getByLabelText("Leaves Paris")).toHaveValue("2026-07-01T08:00");
  });

  // -------------------------------------------------------------------------
  // Case 8c: the soft warning compares instants in each endpoint's own
  // timezone, not the raw datetime-local strings (P0-1 client) — a real
  // cross-zone flight that lands "earlier" by wall clock must not warn.
  // -------------------------------------------------------------------------
  it("does not warn on a cross-zone leg that lands at an earlier wall-clock time", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[
          { id: "syd", name: "Sydney", timezone: "Australia/Sydney" },
          { id: "lax", name: "LA", timezone: "America/Los_Angeles" },
        ]}
        defaultFromStopId="syd"
        defaultToStopId="lax"
      />,
    );
    // Dep 10:00 Sydney = 00:00Z; arr 06:05 LA same date = 13:05Z — a real flight.
    fireEvent.change(screen.getByLabelText("Leaves Sydney"), { target: { value: "2026-07-01T10:00" } });
    fireEvent.change(screen.getByLabelText("Arrives LA"), { target: { value: "2026-07-01T06:05" } });
    expect(screen.queryByText(/double-check these times/i)).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 9: field-level error wires aria-invalid to the right control
  // -------------------------------------------------------------------------
  it("a depAt field error sets aria-invalid on the departure time input", async () => {
    (createTransport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { depAt: ["Departure time is required"] },
    });

    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(await screen.findByText("Departure time is required")).toBeInTheDocument();
    const depAtInput = screen.getByLabelText(/leaves/i);
    expect(depAtInput).toHaveAttribute("aria-invalid", "true");
  });

  // -------------------------------------------------------------------------
  // Case 10: a form-level error appears with role=alert via FormError
  // -------------------------------------------------------------------------
  it("a form-level error renders with role=alert", async () => {
    (createTransport as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Server error"] },
    });

    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Server error");
  });

  // -------------------------------------------------------------------------
  // Case 11: Cost is collapsed behind "+ Add cost"
  // -------------------------------------------------------------------------
  it("renders a Cost field once + Add cost is clicked", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);
    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    expect(screen.getByLabelText(/^cost amount$/i)).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 12: filling the cost amount sends it in the payload
  // -------------------------------------------------------------------------
  it("submitting with a cost amount sends costMinor and currency in the payload", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    const amountInput = screen.getByLabelText(/^cost amount$/i);
    await user.type(amountInput, "120.50");

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        costMinor: 12050,
        currency: "AUD",
      }),
      undefined,
    );
  });

  it("sends the chosen Settlement with the inline cost", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);
    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    await user.type(screen.getByLabelText(/^cost amount$/i), "30.00");
    await user.click(screen.getByRole("radio", { name: "Paid on the trip" }));
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 3000, settlement: "ON_TRIP" }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // Case 13: no costMinor when amount field is empty
  // -------------------------------------------------------------------------
  it("does NOT include costMinor in the payload when the amount field is empty", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.not.objectContaining({ costMinor: expect.anything() }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // Case 14: edit mode prefills cost fields from single existing cost
  // (a single cost means Cost is pre-expanded — no "+ Add cost" click needed)
  // -------------------------------------------------------------------------
  it("in edit mode, prefills the cost amount from the single existing cost", () => {
    const costs = [
      {
        id: "cost-1",
        costMinor: 9900,
        paidMinor: null,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
    ];

    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        homeCurrency="AUD"
        costs={costs}
      />,
    );

    // 9900 minor EUR = 99.00
    expect(screen.getByLabelText(/^cost amount$/i)).toHaveValue("99.00");
  });

  // -------------------------------------------------------------------------
  // Case 14b: editing a cost that's already paid opens with the box ticked
  // -------------------------------------------------------------------------
  it("opens with the Paid box ticked when editing a cost that has already been paid", () => {
    const costs = [
      {
        id: "cost-1",
        costMinor: 9900,
        paidMinor: 9900,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: new Date("2026-07-02"),
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
    ];

    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        homeCurrency="AUD"
        costs={costs}
      />,
    );

    expect(screen.getByRole("checkbox", { name: /paid/i })).toBeChecked();
    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("99.00");
  });

  // -------------------------------------------------------------------------
  // Case 14c: un-ticking Paid clears the paid date but must NEVER clear the
  // paid amount — it survives as history (CONTEXT.md "Paid").
  // -------------------------------------------------------------------------
  it("un-ticking Paid clears the paid date but preserves the paid amount", async () => {
    const user = userEvent.setup();
    const costs = [
      {
        id: "cost-1",
        costMinor: 9900,
        paidMinor: 9900,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: new Date("2026-07-02"),
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
    ];

    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        homeCurrency="AUD"
        costs={costs}
      />,
    );

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({
        paidMinor: undefined,
        paidAt: null, // the PATCH clear (ADR 0075): unpaid
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Card 2.I bug fix: a typed cost that doesn't parse used to be dropped
  // silently and the transport saved without it.
  // -------------------------------------------------------------------------
  it("refuses an unparseable cost instead of saving without it", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    await user.type(screen.getByLabelText(/^cost amount$/i), "abc");

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(await screen.findByText("Enter the cost")).toBeInTheDocument();
    expect(createTransport).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 14d: ticking Paid then clearing the amount must not submit a date
  // with no amount (review finding — was previously gated on the checkbox
  // alone, not on the amount actually being present).
  // Card 2.I: it is now refused ("Enter what you paid"), not saved unpaid.
  // -------------------------------------------------------------------------
  it("refuses Paid with no paid amount (Review Focus 5)", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    const costInput = screen.getByLabelText(/^cost amount$/i);
    await user.type(costInput, "100");

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const paidInput = screen.getByLabelText(/you paid amount/i);
    await user.clear(paidInput);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(await screen.findByText("Enter what you paid")).toBeInTheDocument();
    expect(createTransport).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 14e: clearing the paid date while an amount remains sends
  // no `paidAt` rather than fabricating a date — the invariant is
  // one-directional (a date requires an amount; an amount with no date is a
  // legal, honest, incomplete record) (review round 2 — reverses round 1's
  // "keep pairing strict" fix, which invented dates the user never saw)
  // -------------------------------------------------------------------------
  it("clearing the paid date while a paid amount remains sends no paidAt instead of fabricating a date", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    const costInput = screen.getByLabelText(/^cost amount$/i);
    await user.type(costInput, "100");

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const dateInput = screen.getByLabelText(/date paid/i);
    await user.clear(dateInput);

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        paidMinor: 10000,
        paidAt: undefined,
      }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // Case 14g: an unparseable-but-non-empty paid amount (e.g. pasted with a
  // currency symbol) must not leak a paidAt through with a null paidMinor
  // (review round 2 — the guard must check the amount actually *parses*,
  // not just that the text field is non-blank).
  // Card 2.I: it is now refused ("Enter what you paid"), not saved unpaid.
  // -------------------------------------------------------------------------
  it("refuses Paid with an unparseable paid amount instead of saving it unpaid", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    const costInput = screen.getByLabelText(/^cost amount$/i);
    await user.type(costInput, "100");

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const paidInput = screen.getByLabelText(/you paid amount/i);
    await user.clear(paidInput);
    await user.type(paidInput, "$150.00");

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(await screen.findByText("Enter what you paid")).toBeInTheDocument();
    expect(createTransport).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 14f: `paidAt` is the SOLE "is this paid" signal (CONTEXT.md "Paid").
  // A legacy cost with a paid amount but no paid date is NOT paid, and must
  // open with the box unticked.
  // -------------------------------------------------------------------------
  it("does not open with the Paid box ticked when editing a legacy cost that has an amount but no paid date", () => {
    const costs = [
      {
        id: "cost-1",
        costMinor: 9900,
        paidMinor: 9900,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
    ];

    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        homeCurrency="AUD"
        costs={costs}
      />,
    );

    expect(screen.getByRole("checkbox", { name: /paid/i })).not.toBeChecked();
    expect(screen.queryByLabelText(/you paid amount/i)).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 14h: resaving a legacy amount-only cost untouched leaves it unpaid
  // and must not clear the paid amount — paidMinor is omitted (undefined),
  // never resent or nulled, so the existing amount survives as history
  // (review round 2 — Important 2 origin: don't fabricate a date the user
  // never saw into a financial record).
  // -------------------------------------------------------------------------
  it("saving a legacy amount-only cost without touching payment fields leaves it unpaid and does not clear the amount", async () => {
    const user = userEvent.setup();
    const costs = [
      {
        id: "cost-1",
        costMinor: 9900,
        paidMinor: 9900,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
    ];

    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        homeCurrency="AUD"
        costs={costs}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({
        paidMinor: undefined,
        paidAt: null, // the PATCH clear (ADR 0075): unpaid
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Case 15: >1 costs — cost fields are hidden (CostEditor authoritative)
  // -------------------------------------------------------------------------
  it("hides the inline cost field when the transport has more than one existing cost", () => {
    const costs = [
      {
        id: "cost-1",
        costMinor: 5000,
        paidMinor: null,
        currency: "AUD",
        rateToHome: 1,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
      {
        id: "cost-2",
        costMinor: 3000,
        paidMinor: null,
        currency: "AUD",
        rateToHome: 1,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        ownerType: "TRANSPORT",
        ownerId: "transport-99",
        label: null,
        category: null,
      },
    ];

    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        homeCurrency="AUD"
        costs={costs}
      />,
    );

    expect(screen.queryByLabelText(/^cost amount$/i)).not.toBeInTheDocument();
  });

  it("wide layout: one row of mode tiles from sm; Booking ref in Travel details, Position in plan in More (Task 12)", () => {
    render(<TransportFormDialog {...baseProps} transport={{ ...existingTransport, anchorStopId: "stop-a" }} />);
    const modeGroup = screen.getByRole("radiogroup", { name: "Mode" });
    expect(modeGroup.className).toContain("sm:grid-cols-7");
    expect(within(modeGroup).getAllByRole("radio")).toHaveLength(7);
    expect(within(screen.getByRole("group", { name: "Travel details" })).getByLabelText(/^Booking ref/)).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "More" })).getByRole("combobox", { name: /position in plan/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Task 12: add-mode anchor — defaultAnchorStopId is forwarded on create
// ---------------------------------------------------------------------------

describe("TransportFormDialog: add-mode anchor (Task 12)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("passes defaultAnchorStopId as anchorStopId when creating a transport", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        defaultAnchorStopId="stop-a"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ anchorStopId: "stop-a" }),
      undefined,
    );
  });

  // Spec 2026-10-04 §D: a plain Add transport stores the slot it resolves to.
  const threeStops = [
    { id: "stop-a", name: "London" },
    { id: "stop-b", name: "Paris" },
    { id: "stop-c", name: "Rome" },
  ];
  const sentAnchor = () => vi.mocked(createTransport).mock.calls[0][1].anchorStopId;

  it("a leg from a Stop is created anchored after that Stop", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={threeStops} defaultFromStopId="stop-b" defaultToStopId="stop-c" />);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(sentAnchor()).toBe("stop-b");
  });

  it("a leg with no from-Stop is created anchored after the Stop before its to-Stop", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={threeStops} defaultFromStopId={HOME_ENDPOINT} defaultToStopId="stop-c" />);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(sentAnchor()).toBe("stop-b");
  });

  it("a leg arriving at the first Stop with no from-Stop is created at the head (no anchor)", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={threeStops} defaultFromStopId={HOME_ENDPOINT} defaultToStopId="stop-a" />);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(sentAnchor()).toBeUndefined();
  });

  it("endpoints picked in the dialog decide the anchor", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={threeStops} />);
    await openComboboxAndSelectStop(user, "^From:", "Paris");
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(sentAnchor()).toBe("stop-b");
  });

  it("defaultAnchorStopId (the slot the leg was added in) wins over the resolved slot", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog {...baseProps} stops={threeStops} defaultFromStopId="stop-a" defaultToStopId="stop-c" defaultAnchorStopId="stop-b" />,
    );
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(sentAnchor()).toBe("stop-b");
  });
});

// ---------------------------------------------------------------------------
// Task 13: "Position in plan" picker — edit mode only
// ---------------------------------------------------------------------------

describe("TransportFormDialog: position-in-plan picker (Task 13)", () => {
  beforeEach(() => vi.clearAllMocks());

  const transportWithAnchor: TransportCardTransport = {
    id: "transport-99", bookingStateSet: false,
    mode: "TRAIN",
    fromStopId: "stop-a",
    toStopId: "stop-b",
    sortOrder: 0,
    anchorStopId: "stop-a",
  };

  it("edit mode: selecting 'After B' submits updateTransport with anchorStopId='stop-b'", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        transport={transportWithAnchor}
      />,
    );

    // The "Position in plan" select should be visible in edit mode
    const positionSelect = screen.getByRole("combobox", { name: /position in plan/i });
    await user.click(positionSelect);

    // Select "After Paris" (stop-b)
    const afterParisOption = await screen.findByRole("option", { name: /after paris/i });
    await user.click(afterParisOption);

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({ anchorStopId: "stop-b" }),
    );
  });

  it("edit mode: selecting 'Before London' (head) submits updateTransport with anchorStopId=''", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        // Head only holds for a leg with no from-Stop arriving at the first Stop.
        transport={{ ...transportWithAnchor, fromStopId: null, depPlace: "Brisbane", toStopId: "stop-a", anchorStopId: "stop-b" }}
      />,
    );

    const positionSelect = screen.getByRole("combobox", { name: /position in plan/i });
    await user.click(positionSelect);

    const beforeLondonOption = await screen.findByRole("option", { name: /before london/i });
    await user.click(beforeLondonOption);

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({ anchorStopId: "" }),
    );
  });

  it("add mode: position-in-plan picker is NOT shown", () => {
    render(<TransportFormDialog {...baseProps} />);
    expect(
      screen.queryByRole("combobox", { name: /position in plan/i }),
    ).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Home base option in LocationCombobox
// ---------------------------------------------------------------------------

describe("TransportFormDialog: homeBaseName", () => {
  // -------------------------------------------------------------------------
  // Case 16: Home option appears in From combobox when homeBaseName is set
  // -------------------------------------------------------------------------
  it("renders a Home option in the From combobox when homeBaseName is provided", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeBaseName="Sydney" />);

    // Open the From combobox via its aria-label
    const fromTrigger = screen.getByRole("button", { name: /^From:/i });
    await user.click(fromTrigger);

    // Home option should appear inside the popover
    expect(await screen.findByRole("button", { name: /🏠 Sydney/i })).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 17: Home option NOT shown when homeBaseName is absent
  // -------------------------------------------------------------------------
  it("does not render a Home option when homeBaseName is not provided", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);

    // Open From combobox
    const fromTrigger = screen.getByRole("button", { name: /^From:/i });
    await user.click(fromTrigger);

    // No home emoji in the popover
    expect(screen.queryByText(/🏠/)).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 16b: Attachments — edit mode shows upload control, create shows hint
  // -------------------------------------------------------------------------
  it("shows attachments upload control when editing and a save-first hint when creating", () => {
    const { rerender } = render(
      <TransportFormDialog
        open
        tripId="t1"
        transport={{ id: "tr1", bookingStateSet: false, mode: "FLIGHT", sortOrder: 0 }}
        attachments={[]}
        stops={[]}
        onOpenChange={() => {}}
      />,
    );
    // Edit mode: upload control should be visible
    expect(screen.getByText(/add file/i)).toBeInTheDocument();

    rerender(
      <TransportFormDialog
        open
        tripId="t1"
        transport={undefined}
        attachments={[]}
        stops={[]}
        onOpenChange={() => {}}
      />,
    );
    // Create mode: save-first hint
    expect(screen.getByText(/save.*first|save the/i)).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 18: Selecting Home in From combobox submits depIsHome=true
  // -------------------------------------------------------------------------
  it("submitting with Home selected as From location sends depIsHome=true and fromStopId=undefined", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} homeBaseName="Sydney" />);

    // Open the From combobox and select Home
    const fromTrigger = screen.getByRole("button", { name: /^From:/i });
    await user.click(fromTrigger);

    const homeOption = await screen.findByRole("button", { name: /🏠 Sydney/i });
    await user.click(homeOption);

    // Submit the form
    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        depIsHome: true,
        fromStopId: undefined,
      }),
      undefined,
    );
  });
});

describe("TransportFormDialog: homeTimezone (Task 7)", () => {
  const homeLeg: TransportCardTransport = {
    id: "transport-home", bookingStateSet: false,
    mode: "FLIGHT",
    depIsHome: true,
    toStopId: "dps",
    arrPlace: undefined,
    depAt: new Date("2026-12-04T07:50:00Z"),
    sortOrder: 0,
  };
  const dpsStop = { id: "dps", name: "Bali", timezone: "Asia/Makassar" };

  it("edit mode: a Home departure opens with the Leaves input in the Trip's Home zone", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[dpsStop]}
        transport={homeLeg}
        homeBaseName="Gold Coast"
        homeTimezone="Australia/Brisbane"
      />,
    );
    expect(screen.getByLabelText("Leaves Gold Coast")).toHaveValue("2026-12-04T17:50");
  });

  it("edit mode: saving unchanged sends the Home-zone wall time back", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[dpsStop]}
        transport={homeLeg}
        homeBaseName="Gold Coast"
        homeTimezone="Australia/Brisbane"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "transport-home",
      expect.objectContaining({ depAt: "2026-12-04T17:50" }),
    );
  });
});

describe("TransportFormDialog: Delete leg (plan Task 13)", () => {
  it("in edit mode with onDelete, shows a ghost 'Delete leg' button that calls it", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} onDelete={onDelete} />);
    await user.click(screen.getByRole("button", { name: "Delete leg" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("no Delete leg in create mode, or without onDelete", () => {
    const { unmount } = render(<TransportFormDialog {...baseProps} onDelete={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Delete leg" })).toBeNull();
    unmount();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    expect(screen.queryByRole("button", { name: "Delete leg" })).toBeNull();
  });

  it("disables Delete leg while a save is in flight, like the submit button", async () => {
    // A submit that never resolves keeps isPending true so we can observe it.
    (updateTransport as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise(() => {}));
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} onDelete={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Delete leg" })).toBeDisabled();
  });
});

// ---------------------------------------------------------------------------
// The transport's notes thread stays reachable from the sheet (edit mode) —
// the leg pill dropped its own notes display when Task 13 flattened it to a
// plain strip pill. Reuses NoteThread with the same props/data the old
// TransportCard passed it (CONTROLLER RULING).
// ---------------------------------------------------------------------------

describe("TransportFormDialog: notes thread stays reachable (controller ruling)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("edit mode shows the transport's existing notes thread", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        currentUserId="user-1"
        notes={[
          {
            id: "note-1",
            body: "Platform confirmed the night before.",
            createdAt: new Date("2026-01-01T10:00:00Z"),
            author: { id: "user-1", name: "Alice", image: null },
          },
        ]}
      />,
    );
    expect(screen.getByText("Platform confirmed the night before.")).toBeInTheDocument();
  });

  it("posting a note neither submits the leg nor closes the sheet, and logs no nested-<form> warning", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <TransportFormDialog
        {...baseProps}
        transport={existingTransport}
        onOpenChange={onOpenChange}
        currentUserId="user-1"
        notes={[]}
      />,
    );

    await user.type(screen.getByLabelText("Note body"), "Seats confirmed for the whole carriage.");
    await user.click(screen.getByRole("button", { name: "Add note" }));

    // The leg's own form (Save/updateTransport) must not have fired, and the
    // sheet must not have closed — NoteThread's own <form> used to be nested
    // inside the leg's <form>, so React bubbled its submit into ours.
    expect(updateTransport).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();

    const nestedFormWarning = errorSpy.mock.calls.some((args) =>
      args.some((a) => typeof a === "string" && /<form>.*descendant of.*<form>/i.test(a)),
    );
    expect(nestedFormWarning).toBe(false);
    errorSpy.mockRestore();
  });

  it("create mode never shows a notes thread (there's no transport to attach it to)", () => {
    render(<TransportFormDialog {...baseProps} currentUserId="user-1" notes={[]} />);
    expect(screen.queryByText(/no notes yet/i)).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// PLAN.md §7.5 — the transport sheet restyle (Task 20)
// ---------------------------------------------------------------------------

const STOPS = [
  { id: "rom", name: "Rome", timezone: "Europe/Rome", sortOrder: 2, arriveDate: "2026-12-15", departDate: "2026-12-22" },
  { id: "flo", name: "Florence", timezone: "Europe/Rome", sortOrder: 3, arriveDate: "2026-12-22", departDate: "2026-12-27" },
];

describe("transport sheet (PLAN.md §7.5)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("create: context row, How are you getting there?, seven mode tiles", () => {
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "How are you getting there?" })).toBeInTheDocument();
    const ctx = screen.getByTestId("leg-context");
    expect(ctx).toHaveTextContent("Rome");
    expect(ctx).toHaveTextContent("Florence");
    expect(ctx).toHaveTextContent("Tue 22 Dec");
    const tiles = within(screen.getByRole("radiogroup", { name: "Mode" })).getAllByRole("radio");
    expect(tiles.map((t) => t.textContent)).toEqual(["Train", "Car", "Flight", "Bus", "Ferry", "Walk", "Other"]);
  });

  it("picking a tile fills it coral; Car hides the times; the CTA names the mode", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />, { wrapper: MotionProvider });
    await user.click(screen.getByRole("radio", { name: "Train" }));
    expect(screen.getByRole("radio", { name: "Train" }).className).toContain("bg-coral");
    expect(screen.getByLabelText("Leaves Rome")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add train" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Car" }));
    // The times collapse (MOTION.md P13): inert while they fold away, then gone.
    const leaving = screen.queryByLabelText("Leaves Rome");
    expect(leaving).not.toBeNull();
    expect(leaving!.closest("[inert]")).not.toBeNull();
    await waitFor(() => expect(screen.queryByLabelText("Leaves Rome")).toBeNull());
    expect(screen.getByText("The drive estimate will show once it’s saved.").closest(".tp-rise-in")).not.toBeNull();
  });

  it("reduced motion: Car drops the times at once, not over 180ms (MOTION.md P13)", async () => {
    motionPref.reduced = true;
    try {
      const user = userEvent.setup();
      render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
      await user.click(screen.getByRole("radio", { name: "Car" }));
      await waitFor(() => expect(screen.queryByLabelText("Leaves Rome")).toBeNull(), { timeout: 120 });
    } finally {
      motionPref.reduced = false;
    }
  });

  it("the picked tile pops each time it is chosen (MOTION.md P13)", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    const flight = () => screen.getByRole("radio", { name: "Flight" });
    expect(flight().querySelector(".tp-pop")).toBeNull();
    await user.click(flight());
    const first = flight().querySelector(".tp-pop");
    expect(first).not.toBeNull();
    expect(screen.getByRole("radio", { name: "Train" }).querySelector(".tp-pop")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Train" }));
    await user.click(flight());
    // A fresh node: the key bump replays the pop.
    expect(flight().querySelector(".tp-pop")).not.toBe(first);
    expect(flight().querySelector(".tp-pop")).not.toBeNull();
  });

  it("booking ref label", () => {
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    expect(screen.getByText("Booking ref · only people on the trip see this")).toBeInTheDocument();
    expect(screen.queryByText("Got the confirmation email?")).toBeNull();
  });

  it("cost is collapsed behind + Add cost", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} open onOpenChange={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    expect(screen.getByLabelText(/^cost amount$/i)).toBeInTheDocument();
  });

  it("edit: Train to Florence, Save, Delete leg", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<TransportFormDialog tripId="t" stops={STOPS} transport={{ id: "tr1", bookingStateSet: false, mode: "TRAIN", fromStopId: "rom", toStopId: "flo", sortOrder: 0 }} open onOpenChange={vi.fn()} onDelete={onDelete} />);
    expect(screen.getByRole("dialog", { name: "Train to Florence" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete leg" }));
    expect(onDelete).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Review round 1 (controller): Car drive estimate / Add times, mode-switch
// time preservation, collapsed-cost submit + existing-cost expansion, and
// "Change the stops" actually collapsing the comboboxes.
// ---------------------------------------------------------------------------

describe("transport sheet (PLAN.md §7.5): Car drive estimate and Add times", () => {
  beforeEach(() => vi.clearAllMocks());

  it("Car with no times and no driveEstimate shows the fallback copy", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    await user.click(screen.getByRole("radio", { name: "Car" }));
    expect(screen.getByText("The drive estimate will show once it’s saved.")).toBeInTheDocument();
  });

  it("edit-mode Car leg with a driveEstimate shows the formatted estimate", () => {
    render(
      <TransportFormDialog
        tripId="t"
        stops={STOPS}
        transport={{
          id: "tr1", bookingStateSet: false,
          mode: "CAR",
          fromStopId: "rom",
          toStopId: "flo",
          sortOrder: 0,
          driveEstimate: { minutes: 95, roadKm: 120, estimated: true },
        }}
        open
        onOpenChange={vi.fn()}
      />,
    );
    expect(screen.getByText("~1h 35m · 120 km (estimated)")).toBeInTheDocument();
  });

  it("Add times reveals the Leaves/Arrives fields on a Car leg", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    await user.click(screen.getByRole("radio", { name: "Car" }));
    await waitFor(() => expect(screen.queryByLabelText("Leaves Rome")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Add times" }));
    expect(screen.getByLabelText("Leaves Rome")).toBeInTheDocument();
    expect(screen.getByLabelText("Arrives Florence")).toBeInTheDocument();
  });

  it("edit mode: a Car leg that already has times shows Leaves/Arrives immediately, with no drive estimate", () => {
    render(
      <TransportFormDialog
        tripId="t"
        stops={STOPS}
        transport={{
          id: "tr1", bookingStateSet: false,
          mode: "CAR",
          fromStopId: "rom",
          toStopId: "flo",
          sortOrder: 0,
          depAt: new Date("2026-12-22T09:00:00"),
          arrAt: new Date("2026-12-22T11:00:00"),
        }}
        open
        onOpenChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Leaves Rome")).toBeInTheDocument();
    expect(screen.getByLabelText("Arrives Florence")).toBeInTheDocument();
    expect(screen.queryByText(/estimate the drive/i)).not.toBeInTheDocument();
  });

  it("switching Train to Car keeps times already entered, and submits them", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    await user.type(screen.getByLabelText("Leaves Rome"), "2026-12-22T09:00");
    await user.type(screen.getByLabelText("Arrives Florence"), "2026-12-22T11:00");

    await user.click(screen.getByRole("radio", { name: "Car" }));
    // The mode switch alone must not clear times already entered.
    expect(screen.getByLabelText("Leaves Rome")).toHaveValue("2026-12-22T09:00");
    expect(screen.getByLabelText("Arrives Florence")).toHaveValue("2026-12-22T11:00");

    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(createTransport).toHaveBeenCalledWith(
      "t",
      expect.objectContaining({ mode: "CAR", depAt: "2026-12-22T09:00", arrAt: "2026-12-22T11:00" }),
      undefined,
    );
  });
});

describe("transport sheet (PLAN.md §7.5): collapsed cost submit and existing-cost expansion", () => {
  beforeEach(() => vi.clearAllMocks());

  it("collapsed cost submits with no costMinor in the payload", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    await user.click(screen.getByRole("button", { name: "Add train" }));
    expect(createTransport).toHaveBeenCalledWith(
      "t",
      expect.not.objectContaining({ costMinor: expect.anything() }),
      undefined,
    );
  });

  it("an existing cost starts expanded — no + Add cost click needed", () => {
    render(
      <TransportFormDialog
        tripId="t"
        stops={STOPS}
        transport={{ id: "tr1", bookingStateSet: false, mode: "TRAIN", fromStopId: "rom", toStopId: "flo", sortOrder: 0 }}
        costs={[
          {
            id: "c1",
            costMinor: 5000,
            paidMinor: null,
            currency: "EUR",
            rateToHome: 1,
            paidAt: null,
            dueDate: null,
            settlement: "BEFORE",
            ownerType: "TRANSPORT",
            ownerId: "tr1",
            label: null,
            category: null,
          },
        ]}
        open
        onOpenChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "+ Add cost" })).toBeNull();
    expect(screen.getByLabelText(/^cost amount$/i)).toHaveValue("50.00");
  });
});

describe("transport sheet (PLAN.md §7.5): 'Change the stops' actually collapses the comboboxes", () => {
  it("create mode with both defaults puts the stop comboboxes inside the collapsed 'Change the stops' details", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog tripId="t" stops={STOPS} defaultFromStopId="rom" defaultToStopId="flo" open onOpenChange={vi.fn()} />, { wrapper: MotionProvider });
    const fromTrigger = screen.getByRole("button", { name: /^From:/i });
    expect(fromTrigger).not.toBeVisible();
    await user.click(screen.getByText("Change the stops"));
    expect(fromTrigger).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Spec 2026-10-04 §K: deleting a ticket on a leg. The trash icon sat inside
// the leg's <form> as an implicit submit button — clicking it saved the leg
// and closed the sheet, so the "Delete …?" confirm vanished unanswered.
// ---------------------------------------------------------------------------

describe("TransportFormDialog — deleting an Attachment", () => {
  beforeEach(() => vi.clearAllMocks());

  const ticket = {
    id: "att-1",
    filename: "eurostar-ticket.pdf",
    mime: "application/pdf",
    size: 120_000,
    url: "/api/attachments/att-1",
    uploadedById: "user-1",
    createdAt: new Date("2026-07-01"),
  };

  it("asks to confirm, deletes the ticket, and neither saves nor closes the leg", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <TransportFormDialog
        {...baseProps}
        onOpenChange={onOpenChange}
        transport={existingTransport}
        attachments={[ticket]}
      />,
    );

    await user.click(screen.getByRole("button", { name: /delete eurostar-ticket\.pdf/i }));

    expect(
      await screen.findByRole("heading", { name: /Delete “eurostar-ticket\.pdf”\?/i }),
    ).toBeInTheDocument();
    expect(updateTransport).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(deleteAttachment).toHaveBeenCalledWith("att-1");
    expect(updateTransport).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Spec 2026-10-04 §D: the picker shows where the leg really sits
// ---------------------------------------------------------------------------

describe("TransportFormDialog: position picker shows the resolved slot (spec 2026-10-04 §D)", () => {
  beforeEach(() => vi.clearAllMocks());

  const threeStops = [
    { id: "stop-a", name: "London" },
    { id: "stop-b", name: "Paris" },
    { id: "stop-c", name: "Rome" },
  ];
  const leg = (o: Partial<TransportCardTransport>): TransportCardTransport => ({
    id: "transport-99", bookingStateSet: false,
    mode: "TRAIN",
    fromStopId: null,
    toStopId: null,
    anchorStopId: null,
    sortOrder: 0,
    ...o,
  });
  const positionPicker = () => screen.getByRole("combobox", { name: /position in plan/i });

  it("a null-anchor leg with a from-Stop opens on 'After {from}', not 'Before {first Stop}'", () => {
    render(<TransportFormDialog {...baseProps} stops={threeStops} transport={leg({ fromStopId: "stop-b", toStopId: "stop-c" })} />);
    expect(positionPicker()).toHaveTextContent("After Paris");
  });

  it("a null-anchor arrival with no from-Stop opens on the Stop before its to-Stop", () => {
    render(<TransportFormDialog {...baseProps} stops={threeStops} transport={leg({ depPlace: "Malpensa", toStopId: "stop-c" })} />);
    expect(positionPicker()).toHaveTextContent("After Paris");
  });

  it("an explicit anchor opens on that anchor", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        stops={threeStops}
        transport={leg({ fromStopId: "stop-a", toStopId: "stop-b", anchorStopId: "stop-c" })}
      />,
    );
    expect(positionPicker()).toHaveTextContent("After Rome");
  });

  it("saving without touching the picker sends the stored anchor back unchanged", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <TransportFormDialog {...baseProps} stops={threeStops} transport={leg({ fromStopId: "stop-b", toStopId: "stop-c" })} />,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    // null stays null ("" → null on the server): the leg keeps resolving after Paris.
    expect(updateTransport).toHaveBeenLastCalledWith("transport-99", expect.objectContaining({ anchorStopId: "" }));
    unmount();

    render(
      <TransportFormDialog
        {...baseProps}
        stops={threeStops}
        transport={leg({ fromStopId: "stop-a", toStopId: "stop-b", anchorStopId: "stop-c" })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenLastCalledWith("transport-99", expect.objectContaining({ anchorStopId: "stop-c" }));
  });

  it("while untouched, the picker follows a changed From — and saving still stores no anchor", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={threeStops} transport={leg({ fromStopId: "stop-a", toStopId: "stop-c" })} />);
    expect(positionPicker()).toHaveTextContent("After London");

    await openComboboxAndSelectStop(user, "^From:", "Paris");
    expect(positionPicker()).toHaveTextContent("After Paris");

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith(
      "transport-99",
      expect.objectContaining({ fromStopId: "stop-b", anchorStopId: "" }),
    );
  });

  it("a picked head that stops holding falls back to the resolved slot and saves the stored anchor", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={threeStops} transport={leg({ depPlace: "Brisbane", toStopId: "stop-a" })} />);

    await user.click(positionPicker());
    await user.click(await screen.findByRole("option", { name: /before london/i }));
    expect(positionPicker()).toHaveTextContent("Before London");

    await openComboboxAndSelectStop(user, "^From:", "Paris");
    expect(positionPicker()).toHaveTextContent("After Paris");

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith("transport-99", expect.objectContaining({ anchorStopId: "" }));
  });

  describe("'Before {first Stop}' is offered only where it can hold", () => {
    async function openPicker(transport: TransportCardTransport) {
      const user = userEvent.setup();
      render(<TransportFormDialog {...baseProps} stops={threeStops} transport={transport} />);
      await user.click(positionPicker());
      await screen.findByRole("option", { name: /after london/i });
    }

    it("is offered for a leg arriving at the first Stop with no from-Stop", async () => {
      await openPicker(leg({ depPlace: "Brisbane", toStopId: "stop-a" }));
      expect(screen.getByRole("option", { name: /before london/i })).toBeInTheDocument();
    });

    it("is offered for a leg with no Stop endpoint at all", async () => {
      await openPicker(leg({ depPlace: "Gatwick", arrPlace: "Heathrow" }));
      expect(screen.getByRole("option", { name: /before london/i })).toBeInTheDocument();
    });

    it("is not offered for a leg with a from-Stop", async () => {
      await openPicker(leg({ fromStopId: "stop-a", toStopId: "stop-b" }));
      expect(screen.queryByRole("option", { name: /before london/i })).toBeNull();
    });

    it("is not offered for a leg arriving at the first Stop from another Stop", async () => {
      await openPicker(leg({ fromStopId: "stop-c", toStopId: "stop-a" }));
      expect(screen.queryByRole("option", { name: /before london/i })).toBeNull();
    });

    it("is not offered for a leg with no from-Stop arriving at a later Stop", async () => {
      await openPicker(leg({ depPlace: "Malpensa", toStopId: "stop-c" }));
      expect(screen.queryByRole("option", { name: /before london/i })).toBeNull();
    });
  });

  it("is hidden for a Home base bookend leg", () => {
    render(
      <TransportFormDialog {...baseProps} stops={threeStops} transport={leg({ depIsHome: true, toStopId: "stop-a" })} bookend />,
    );
    expect(screen.queryByRole("combobox", { name: /position in plan/i })).not.toBeInTheDocument();
  });
});

describe("dirty guard (spec 2026-10-06 §M)", () => {
  it("asks before discarding typed changes on Escape", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<TransportFormDialog {...baseProps} onOpenChange={onOpenChange} />);
    await user.type(screen.getByLabelText(/^notes/i), "Colosseum");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
  });

  it("an untouched form still closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(<TransportFormDialog {...baseProps} onOpenChange={onOpenChange} />);
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("TransportFormDialog: defaultDate and the Home base hint (spec 2026-10-13 D5/D6)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("defaultDate seeds the departure date on create", () => {
    render(<TransportFormDialog {...baseProps} defaultDate="2026-11-04" />);
    expect(screen.getByLabelText(/^leaves/i)).toHaveValue("2026-11-04T09:00");
    expect(screen.getByLabelText(/^arrives/i)).toHaveValue("");
  });

  it("defaultDate is ignored when editing", () => {
    render(
      <TransportFormDialog {...baseProps} transport={existingTransport} defaultDate="2026-11-04" />,
    );
    expect(screen.getByLabelText(/^leaves/i)).toHaveValue("2026-07-10T09:00");
  });

  it("defaultDate is sent as the departure when the leg is added", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} defaultDate="2026-11-04" />);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ depAt: "2026-11-04T09:00" }),
      undefined,
    );
  });

  it("no Home base: shows the hint with a link to Trip settings and still submits", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        homeBaseName={null}
        defaultFromStopId={HOME_ENDPOINT}
        defaultToStopId="stop-a"
        settingsHref={tripPath("cairns-work", "/settings")}
      />,
    );
    const link = screen.getByRole("link", { name: /Trip settings/ });
    expect(link).toHaveAttribute("href", "/trips/cairns-work/settings");
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent === "No Home base yet. Set one in Trip settings to add flights from home.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ mode: "FLIGHT" }),
      undefined,
    );
  });

  it("with a Home base set there is no hint", () => {
    render(
      <TransportFormDialog {...baseProps} homeBaseName="Brisbane" settingsHref={tripPath("x", "/settings")} />,
    );
    expect(screen.queryByText(/No Home base yet/)).toBeNull();
  });

  it("no Home base but neither endpoint is Home base: there is no hint (final review F4)", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        homeBaseName={null}
        defaultFromStopId="stop-a"
        defaultToStopId="stop-b"
        settingsHref={tripPath("x", "/settings")}
      />,
    );
    expect(screen.queryByText(/No Home base yet/)).toBeNull();
  });

  it("without settingsHref there is no hint", () => {
    render(<TransportFormDialog {...baseProps} homeBaseName={null} defaultFromStopId={HOME_ENDPOINT} />);
    expect(screen.queryByText(/No Home base yet/)).toBeNull();
  });
});

describe("TransportFormDialog: a Stop end keeps its departure/arrival point (Task 12 Part B)", () => {
  beforeEach(() => vi.clearAllMocks());

  const POINT_STOPS = [
    { id: "paris", name: "Paris" },
    { id: "london", name: "London" },
    { id: "rome", name: "Rome" },
  ];

  const legWithPoints: TransportCardTransport = {
    id: "t-points", bookingStateSet: false,
    mode: "TRAIN",
    fromStopId: "paris",
    toStopId: "london",
    depPlace: "Paris Gare du Nord",
    arrPlace: "London St Pancras",
    sortOrder: 0,
  };

  it("edit mode: both point inputs show the saved values, and saving untouched keeps them", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={POINT_STOPS} transport={legWithPoints} />);

    expect(screen.getByLabelText("Departure point")).toHaveValue("Paris Gare du Nord");
    expect(screen.getByLabelText("Arrival point")).toHaveValue("London St Pancras");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "t-points",
      expect.objectContaining({
        fromStopId: "paris",
        depPlace: "Paris Gare du Nord",
        toStopId: "london",
        arrPlace: "London St Pancras",
      }),
    );
  });

  it("clearing the Departure point and saving sends depPlace: null (a PATCH clear), still with fromStopId set", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={POINT_STOPS} transport={legWithPoints} />);

    await user.clear(screen.getByLabelText("Departure point"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "t-points",
      expect.objectContaining({
        fromStopId: "paris",
        depPlace: null,
      }),
    );
  });

  it("clearing the Arrival point and saving sends arrPlace: null (a PATCH clear), still with toStopId set", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={POINT_STOPS} transport={legWithPoints} />);

    await user.clear(screen.getByLabelText("Arrival point"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).toHaveBeenCalledWith(
      "t-points",
      expect.objectContaining({
        toStopId: "london",
        arrPlace: null,
      }),
    );
  });

  it("picking a different From Stop empties the Departure point input", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={POINT_STOPS} transport={legWithPoints} />);

    expect(screen.getByLabelText("Departure point")).toHaveValue("Paris Gare du Nord");

    await openComboboxAndSelectStop(user, "^From:", "Rome");

    expect(screen.getByLabelText("Departure point")).toHaveValue("");
  });

  it("picking a different To Stop empties the Arrival point input", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={POINT_STOPS} transport={legWithPoints} />);

    expect(screen.getByLabelText("Arrival point")).toHaveValue("London St Pancras");

    await openComboboxAndSelectStop(user, "^To:", "Rome");

    expect(screen.getByLabelText("Arrival point")).toHaveValue("");
  });

  it("a Home From shows no Departure point input", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        stops={POINT_STOPS}
        homeBaseName="Brisbane"
        defaultFromStopId={HOME_ENDPOINT}
        defaultToStopId="london"
      />,
    );
    expect(screen.queryByLabelText("Departure point")).toBeNull();
  });

  it("a Home To shows no Arrival point input", () => {
    render(
      <TransportFormDialog
        {...baseProps}
        stops={POINT_STOPS}
        homeBaseName="Brisbane"
        defaultFromStopId="paris"
        defaultToStopId={HOME_ENDPOINT}
      />,
    );
    expect(screen.queryByLabelText("Arrival point")).toBeNull();
  });
});

describe("TransportFormDialog: Proposal mode (Booking import)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("seeds from initialValues, previews, reports drafts and confirms instead of creating", async () => {
    const user = userEvent.setup();
    const onSubmitOverride = vi.fn().mockResolvedValue({ success: true });
    const onDraftChange = vi.fn();
    render(
      <TransportFormDialog
        tripId="t" stops={STOPS} open onOpenChange={vi.fn()}
        initialValues={{ mode: "TRAIN", fromStopId: "rom", toStopId: "flo", depAt: "2026-07-01T08:00", reference: "ABC", costMinor: 4_500, currency: "EUR" }}
        onDraftChange={onDraftChange}
        onSubmitOverride={onSubmitOverride}
        preview={<div>preview card</div>}
      />,
    );
    expect(screen.getByTestId("proposal-preview")).toHaveTextContent("preview card");
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "TRAIN", fromStopId: "rom", toStopId: "flo", depAt: "2026-07-01T08:00", reference: "ABC", costMinor: 4_500, currency: "EUR" }));
    const ref = screen.getByDisplayValue("ABC");
    await user.clear(ref);
    await user.type(ref, "XYZ");
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ reference: "XYZ" }));
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onSubmitOverride).toHaveBeenCalledWith(expect.objectContaining({ mode: "TRAIN", reference: "XYZ", anchorStopId: undefined }));
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("ignores initialValues when editing a saved leg", () => {
    render(
      <TransportFormDialog
        tripId="t" stops={STOPS} open onOpenChange={vi.fn()}
        transport={{ id: "tr-1", bookingStateSet: false, mode: "FLIGHT", fromStopId: "rom", toStopId: "flo", depIsHome: false, arrIsHome: false, depPlace: null, arrPlace: null, depAt: null, arrAt: null, reference: "SAVED", notes: null, sortOrder: 0, anchorStopId: "rom" } as unknown as TransportCardTransport}
        initialValues={{ mode: "TRAIN", reference: "ABC" }}
      />,
    );
    expect(screen.getByDisplayValue("SAVED")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("ABC")).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });
});

describe("TransportFormDialog: Reminders (F8)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists the leg's Reminders and offers Add a reminder without saving the leg (F8)", async () => {
    const user = userEvent.setup();
    const onAddReminder = vi.fn();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} reminders={[reminderItem({ id: "r1", title: "Reconfirm seats", date: "2026-08-01", transportId: existingTransport.id })]} onAddReminder={onAddReminder} />);
    expect(screen.getByText("Reconfirm seats")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    expect(onAddReminder).toHaveBeenCalledTimes(1);
    expect(updateTransport).not.toHaveBeenCalled();
  });

  it("shows no Reminders field when creating a leg", () => {
    render(<TransportFormDialog {...baseProps} onAddReminder={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Add a reminder" })).not.toBeInTheDocument();
  });
});

describe("TransportFormDialog: Booking state (spec 2026-10-17 R2: a tentative leg is To book)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("a new leg is To book with a Book by date; the date goes with the save, the state is left to the server", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    expect(screen.getByRole("radio", { name: "To book" })).toHaveAttribute("data-state", "on");
    await user.type(screen.getByLabelText("Book by"), "2027-05-01");
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(vi.mocked(createTransport).mock.calls[0][1]).toMatchObject({ bookBy: "2027-05-01" });
    expect(vi.mocked(createTransport).mock.calls[0][1].bookingState).toBeUndefined();
  });

  it("editing an un-chosen To book leg and typing its reference previews Booked and sends bookBy null", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        transport={{ ...existingTransport, reference: null, bookingState: "TO_BOOK", bookingStateSet: false, bookBy: "2027-05-01" }}
      />,
    );
    expect(screen.getByLabelText("Book by")).toHaveValue("2027-05-01");
    await user.type(screen.getByPlaceholderText(/BA0123/), "ICE 512");
    expect(screen.getByRole("radio", { name: "Booked" })).toHaveAttribute("data-state", "on");
    expect(screen.queryByLabelText("Book by")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith(existingTransport.id, expect.objectContaining({ reference: "ICE 512", bookBy: null }));
    expect(vi.mocked(updateTransport).mock.calls[0][1].bookingState).toBeUndefined();
  });

  it("a leg the Traveller set to To book stays To book when its reference is typed, and keeps its date", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        transport={{ ...existingTransport, reference: null, bookingState: "TO_BOOK", bookingStateSet: true, bookBy: "2027-05-01" }}
      />,
    );
    await user.type(screen.getByPlaceholderText(/BA0123/), "ICE 512");
    expect(screen.getByRole("radio", { name: "To book" })).toHaveAttribute("data-state", "on");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith(
      existingTransport.id,
      expect.objectContaining({ reference: "ICE 512", bookingState: "TO_BOOK", bookBy: "2027-05-01" }),
    );
  });
});

describe("TransportFormDialog: places on the ends", () => {
  const CDG = { placeId: "ChIJCDG", mainText: "Paris Charles de Gaulle Airport", secondaryText: "Roissy-en-France, France", lat: 49.0097, lng: 2.5479, countryCode: "fr", country: "France" };
  const GDN = { placeId: "ChIJGDN", mainText: "Gare du Nord", secondaryText: "Paris, France", lat: 48.8809, lng: 2.3553, countryCode: "fr", country: "France" };

  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "k");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function pickEndPlace(user: ReturnType<typeof userEvent.setup>, prefix: string, p: typeof CDG) {
    mock.places.predictions = [p];
    await user.click(screen.getByRole("button", { name: new RegExp(prefix, "i") }));
    await user.type(await screen.findByPlaceholderText(/type to filter or search/i), p.mainText.slice(0, 5));
    await user.click(await screen.findByRole("button", { name: new RegExp(p.secondaryText) }));
  }

  it("picking a place end sends depPlaceId and coordinates", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    await pickEndPlace(user, "^From:", CDG);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ depPlace: "Paris Charles de Gaulle Airport", depPlaceId: "ChIJCDG", depLat: 49.0097, depLng: 2.5479 }),
      undefined,
    );
  });

  it("a typed place end sends the name only", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    await openComboboxAndTypePlace(user, "^To:", "CDG Terminal 2");
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    const input = vi.mocked(createTransport).mock.calls[0][1];
    expect(input).toMatchObject({ arrPlace: "CDG Terminal 2" });
    expect(input).not.toHaveProperty("arrPlaceId");
    expect(input).not.toHaveProperty("arrLat");
  });

  it("a picked departure point sends depPlaceId", async () => {
    mock.places.predictions = [GDN];
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    await openComboboxAndSelectStop(user, "^From:", "London");
    const point = screen.getByRole("combobox", { name: "Departure point" });
    await user.type(point, "Gare");
    await screen.findByRole("option", { name: /Gare du Nord/ });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(point).toHaveValue("Gare du Nord"));
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ fromStopId: "stop-a", depPlace: "Gare du Nord", depPlaceId: "ChIJGDN", depLat: 48.8809, depLng: 2.3553 }),
      undefined,
    );
  });

  it("editing the departure point after a pick drops the pick", async () => {
    mock.places.predictions = [GDN];
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    await openComboboxAndSelectStop(user, "^From:", "London");
    const point = screen.getByRole("combobox", { name: "Departure point" });
    await user.type(point, "Gare");
    await screen.findByRole("option", { name: /Gare du Nord/ });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(point).toHaveValue("Gare du Nord"));
    await user.type(point, " East");
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    const input = vi.mocked(createTransport).mock.calls[0][1];
    expect(input).toMatchObject({ depPlace: "Gare du Nord East" });
    expect(input).not.toHaveProperty("depPlaceId");
  });

  it("an unchanged edit never resends the row's own place", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    const patch = vi.mocked(updateTransport).mock.calls[0][1];
    expect(patch).not.toHaveProperty("depPlaceId");
    expect(patch).not.toHaveProperty("arrPlaceId");
  });
});

describe("TransportFormDialog: No ticket or file needed tick box", () => {
  beforeEach(() => vi.clearAllMocks());
  const booked = { ...existingTransport, bookingState: "BOOKED" as const, bookingStateSet: true };
  const file = {
    id: "att-9",
    filename: "ticket.pdf",
    mime: "application/pdf",
    size: 1000,
    url: "/api/attachments/att-9",
    uploadedById: "user-1",
    createdAt: new Date("2026-07-01"),
  };

  it("shows on an existing thing that is Booked, with its stored value", () => {
    render(<TransportFormDialog {...baseProps} transport={{ ...booked, nothingToAttach: true }} />);
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("is absent when the booking partner already has the ticket, which is listed on the partner with no delete", () => {
    render(<TransportFormDialog {...baseProps} transport={booked} attachments={[]} partnerFiles={[{ ...file, filedOn: "DPS → BKK" }]} />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ticket.pdf on DPS → BKK" })).toHaveAttribute("href", "/api/attachments/att-9");
    expect(screen.queryByRole("button", { name: "Delete ticket.pdf" })).toBeNull();
  });

  it("is absent on a What-if (Fork) plan, where it could only fail", () => {
    render(<TransportFormDialog {...baseProps} transport={booked} forkId="fork-1" />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
  });

  it("hides while the form's state is To book, and is never on a new thing", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<TransportFormDialog {...baseProps} transport={booked} />);
    await user.click(screen.getByRole("radio", { name: "To book" }));
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
    unmount();
    render(<TransportFormDialog {...baseProps} />);
    await user.click(screen.getByRole("radio", { name: "Booked" }));
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
  });

  it("toggling saves through its own action and is not part of the form's patch", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={booked} />);
    await user.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    await waitFor(() => expect(setNothingToAttach).toHaveBeenCalledWith("TRANSPORT", booked.id, true));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(vi.mocked(updateTransport).mock.calls.at(-1)!.some((a) => JSON.stringify(a).includes("nothingToAttach"))).toBe(false);
  });

  it("keeps a toggled value when the state is flipped away from Booked and back", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={booked} />);
    await user.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    await waitFor(() => expect(setNothingToAttach).toHaveBeenCalled());
    await user.click(screen.getByRole("radio", { name: "To book" }));
    await user.click(screen.getByRole("radio", { name: "Booked" }));
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("is absent on a Booked thing that already has a file", () => {
    render(<TransportFormDialog {...baseProps} transport={booked} attachments={[file]} />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
  });

  it("stays on a Booked thing with a file once ticked, so it can be unticked", () => {
    render(<TransportFormDialog {...baseProps} transport={{ ...booked, nothingToAttach: true }} attachments={[file]} />);
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("is absent on a thing that is To book, and there is no switch", () => {
    render(<TransportFormDialog {...baseProps} transport={{ ...booked, bookingState: "TO_BOOK" as const }} />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("TransportFormDialog: footer buttons", () => {
  it("Delete leg is the destructive outline button", () => {
    render(<TransportFormDialog {...baseProps} transport={existingTransport} onDelete={vi.fn()} />);
    const btn = screen.getByRole("button", { name: "Delete leg" });
    expect(btn.className).toContain("border-destructive");
  });

  it("edit shows an outline Cancel that closes without saving", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} onOpenChange={onOpenChange} />);
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(cancel.className).not.toContain("border-transparent");
    await user.click(cancel);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(updateTransport).not.toHaveBeenCalled();
  });
});

describe("TransportFormDialog: Travel details", () => {
  beforeEach(() => vi.clearAllMocks());

  const detailLabels = ["Airline", "Flight number", "Operator", "Train number", "Coach", "Seat", "Terminal", "Gate", "Platform", "Hire company"];
  const shown = () => detailLabels.filter((l) => screen.queryByLabelText(new RegExp(`^${l}$`)) !== null);

  it("shows a mode's fields and swaps them when the mode changes", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    expect(shown()).toEqual(["Airline", "Flight number", "Seat", "Terminal", "Gate"]);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    expect(shown()).toEqual(["Operator", "Train number", "Coach", "Seat", "Platform"]);
    await user.click(screen.getByRole("radio", { name: "Car" }));
    expect(shown()).toEqual(["Hire company"]);
  });

  it("sits in its own section after the times, with the Booking reference last inside it (Task 12)", () => {
    render(<TransportFormDialog {...baseProps} />);
    const group = screen.getByRole("group", { name: "Travel details" });
    expect(group).toContainElement(screen.getByLabelText("Airline"));
    expect(screen.getByLabelText(/^Leaves/).compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const booking = within(group).getByLabelText(/^Booking ref/);
    expect(screen.getByLabelText("Gate").compareDocumentPosition(booking) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText("Airline")).toHaveAttribute("maxlength", "60");
  });

  it("creating a Train sends the typed Train number and Seat", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    await user.type(screen.getByLabelText("Train number"), "ICE 9572");
    await user.type(screen.getByLabelText("Seat"), "42");
    await user.click(screen.getByRole("button", { name: "Add train" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ serviceNumber: "ICE 9572", seat: "42" }),
      undefined,
    );
  });

  it("emptying a shown field on an edit clears it", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={{ ...existingTransport, seat: "42" }} />);
    await user.clear(screen.getByLabelText("Seat"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith("transport-99", expect.objectContaining({ seat: null }));
  });

  it("a value the current mode hides is kept, not cleared, on save", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={{ ...existingTransport, mode: "FLIGHT", gate: "B14" }} />);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    expect(screen.queryByLabelText("Gate")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith("transport-99", expect.objectContaining({ gate: "B14" }));
  });

  it("typing in a details field makes the form dirty", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<TransportFormDialog {...baseProps} onOpenChange={onOpenChange} />);
    await user.type(screen.getByLabelText("Airline"), "BA");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
  });

  it("a Proposal seeds the details and sends them through the draft and the confirm", async () => {
    const user = userEvent.setup();
    const onSubmitOverride = vi.fn().mockResolvedValue({ success: true });
    const onDraftChange = vi.fn();
    render(
      <TransportFormDialog
        tripId="t" stops={STOPS} open onOpenChange={vi.fn()}
        initialValues={{ mode: "FLIGHT", carrier: "Qantas", gate: "B14" }}
        onDraftChange={onDraftChange}
        onSubmitOverride={onSubmitOverride}
      />,
    );
    expect(screen.getByLabelText("Airline")).toHaveValue("Qantas");
    expect(within(screen.getByRole("group", { name: "Travel details" })).getByLabelText("Flight number")).toBeInTheDocument();
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ carrier: "Qantas", gate: "B14" }));
    expect(onDraftChange.mock.lastCall![0]).not.toHaveProperty("seat");
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onSubmitOverride).toHaveBeenCalledWith(expect.objectContaining({ carrier: "Qantas", gate: "B14" }));
  });
});

describe("TransportFormDialog: a place end's own zone", () => {
  const DPS = { id: "dps", name: "Denpasar", timezone: "Asia/Makassar" };
  const TYO = { id: "tyo", name: "Tokyo", timezone: "Asia/Tokyo" };
  const NO_ZONE = { id: "noz", name: "Somewhere" };
  const BKK = { placeId: "ChIJBKK", mainText: "Suvarnabhumi Airport", secondaryText: "Bangkok, Thailand", lat: 13.69, lng: 100.75, countryCode: "th", country: "Thailand" };
  const toBangkok: TransportCardTransport = {
    id: "leg-bkk", bookingStateSet: false, mode: "FLIGHT", sortOrder: 0,
    fromStopId: "dps", arrPlace: "Suvarnabhumi Airport", arrLat: 13.69, arrLng: 100.75, arrTimezone: "Asia/Bangkok",
    depAt: new Date("2026-12-05T09:30:00Z"), arrAt: new Date("2026-12-05T15:15:00Z"),
  };
  // Leaves 20:00 Denpasar (12:00Z); "19:30" lands after it only when read in Bangkok (+7), not in Denpasar's +8.
  const warnTimes = { depAt: new Date("2026-12-05T12:00:00Z") };
  const warning = () => screen.queryByText(/double-check these times/i);

  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "k");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function pickArrivalPlace(user: ReturnType<typeof userEvent.setup>, p: typeof BKK) {
    mock.places.predictions = [p];
    await user.click(screen.getByRole("button", { name: /^To:/ }));
    await user.type(await screen.findByPlaceholderText(/type to filter or search/i), p.mainText.slice(0, 5));
    await user.click(await screen.findByRole("button", { name: new RegExp(p.secondaryText) }));
  }

  it("editing a leg to a place with a stored zone shows the arrival in that zone", () => {
    render(<TransportFormDialog {...baseProps} stops={[DPS]} transport={toBangkok} />);
    expect(screen.getByLabelText("Arrives Suvarnabhumi Airport")).toHaveValue("2026-12-05T22:15");
  });

  it("saving without changing anything sends the same wall times back", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={[DPS]} transport={toBangkok} />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith(
      "leg-bkk",
      expect.objectContaining({ depAt: "2026-12-05T17:30", arrAt: "2026-12-05T22:15" }),
    );
  });

  it("picking a place for an end with no Stop switches that end to the place's zone", async () => {
    vi.mocked(pointTimezone).mockReturnValueOnce("Asia/Bangkok");
    const user = userEvent.setup();
    const toChangi: TransportCardTransport = {
      ...toBangkok, arrPlace: "Changi Airport", arrLat: 1.36, arrLng: 103.99, arrTimezone: "Asia/Singapore",
      ...warnTimes, arrAt: new Date("2026-12-05T11:30:00Z"),
    };
    render(<TransportFormDialog {...baseProps} stops={[DPS]} transport={toChangi} />);
    expect(screen.getByLabelText("Arrives Changi Airport")).toHaveValue("2026-12-05T19:30");
    expect(warning()).toBeInTheDocument();

    await pickArrivalPlace(user, BKK);
    await waitFor(() => expect(warning()).not.toBeInTheDocument());
    expect(pointTimezone).toHaveBeenCalledWith(13.69, 100.75);

    fireEvent.change(screen.getByLabelText("Arrives Suvarnabhumi Airport"), { target: { value: "2026-12-05T21:00" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith(
      "leg-bkk",
      expect.objectContaining({ depAt: "2026-12-05T20:00", arrAt: "2026-12-05T21:00", arrLat: 13.69, arrLng: 100.75 }),
    );
  });

  it("choosing a Stop for the end goes back to the Stop's zone", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={[DPS, TYO]} defaultFromStopId="dps" />);
    await pickArrivalPlace(user, BKK);
    fireEvent.change(screen.getByLabelText("Leaves Denpasar"), { target: { value: "2026-12-05T20:00" } });
    fireEvent.change(screen.getByLabelText("Arrives Suvarnabhumi Airport"), { target: { value: "2026-12-05T19:30" } });
    await waitFor(() => expect(warning()).not.toBeInTheDocument());

    await openComboboxAndSelectStop(user, "^To:", "Tokyo");
    expect(screen.getByLabelText("Arrives Tokyo")).toHaveValue("2026-12-05T19:30");
    expect(warning()).toBeInTheDocument();
  });

  it("a Stop with no zone of its own does not take the place's stored zone", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[DPS, NO_ZONE]}
        transport={{ ...toBangkok, ...warnTimes, arrAt: new Date("2026-12-05T12:30:00Z") }}
      />,
    );
    expect(screen.getByLabelText("Arrives Suvarnabhumi Airport")).toHaveValue("2026-12-05T19:30");
    expect(warning()).not.toBeInTheDocument();

    await openComboboxAndSelectStop(user, "^To:", "Somewhere");
    expect(warning()).toBeInTheDocument();
  });

  it("editing a legacy place end (no stored zone) and saving without changing its place sends the same wall times back and shows them as before", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={[DPS]} transport={{ ...toBangkok, arrTimezone: null }} />);
    expect(screen.getByLabelText("Arrives Suvarnabhumi Airport")).toHaveValue("2026-12-05T23:15");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith(
      "leg-bkk",
      expect.objectContaining({ depAt: "2026-12-05T17:30", arrAt: "2026-12-05T23:15" }),
    );
    expect(pointTimezone).not.toHaveBeenCalled();
  });

  it("re-picking the same place on a legacy end does not change its zone", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[DPS]}
        transport={{ ...toBangkok, arrTimezone: null, ...warnTimes, arrAt: new Date("2026-12-05T11:30:00Z") }}
      />,
    );
    expect(screen.getByLabelText("Arrives Suvarnabhumi Airport")).toHaveValue("2026-12-05T19:30");
    expect(warning()).toBeInTheDocument();

    await pickArrivalPlace(user, BKK);
    await import("@/lib/tz-point");
    expect(warning()).toBeInTheDocument();
    expect(pointTimezone).not.toHaveBeenCalled();
  });

  it("changing only the case or spacing of a saved place's text keeps its stored zone", async () => {
    const user = userEvent.setup();
    render(
      <TransportFormDialog
        {...baseProps}
        stops={[DPS]}
        transport={{ ...toBangkok, arrPlace: " Suvarnabhumi Airport ", ...warnTimes, arrAt: new Date("2026-12-05T12:30:00Z") }}
      />,
    );
    expect(warning()).not.toBeInTheDocument();

    await openComboboxAndTypePlace(user, "^To:", "suvarnabhumi AIRPORT");
    expect(screen.getByLabelText(/^Arrives/)).toHaveValue("2026-12-05T19:30");
    expect(warning()).not.toBeInTheDocument();
    expect(pointTimezone).not.toHaveBeenCalled();
  });

  it("a new Transport to a place with coordinates shows and reads the arrival in that place's zone", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} stops={[DPS]} defaultFromStopId="dps" />);
    fireEvent.change(screen.getByLabelText("Leaves Denpasar"), { target: { value: "2026-12-05T20:00" } });
    await pickArrivalPlace(user, BKK);
    fireEvent.change(screen.getByLabelText("Arrives Suvarnabhumi Airport"), { target: { value: "2026-12-05T19:30" } });
    await waitFor(() => expect(warning()).not.toBeInTheDocument());
    expect(pointTimezone).toHaveBeenCalledWith(13.69, 100.75);

    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ fromStopId: "dps", depAt: "2026-12-05T20:00", arrPlace: "Suvarnabhumi Airport", arrLat: 13.69, arrAt: "2026-12-05T19:30" }),
      undefined,
    );
  });
});

describe("TransportFormDialog: a journey with a layover", () => {
  const DPS = { id: "dps", name: "Denpasar", timezone: "Asia/Makassar" };
  const MUC = { id: "muc", name: "Munich", timezone: "Europe/Berlin" };
  const BKK = { placeId: "bkk", mainText: "Bangkok (BKK)", secondaryText: "Samut Prakan, Thailand", lat: 13.69, lng: 100.7501, countryCode: "th", country: "Thailand" };
  const props = { ...baseProps, stops: [DPS, MUC], defaultFromStopId: "dps" };
  const box = (name = "This flight includes a layover") => screen.queryByRole("checkbox", { name });

  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "k");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function fillJourney(user: ReturnType<typeof userEvent.setup>) {
    await openComboboxAndSelectStop(user, "^To:", "Munich");
    fireEvent.change(screen.getByLabelText("Leaves Denpasar"), { target: { value: "2026-12-05T19:00" } });
    fireEvent.change(screen.getByLabelText("Arrives Munich"), { target: { value: "2026-12-06T06:45" } });
    await user.type(screen.getByLabelText("Flight number"), "TG 440");
    await user.type(screen.getByLabelText("Seat"), "32J, 32K");
    await user.type(screen.getByLabelText(/^Booking ref/), "DHZU24");
  }

  async function fillLayover(user: ReturnType<typeof userEvent.setup>) {
    mock.places.predictions = [BKK];
    const place = screen.getByRole("combobox", { name: "Layover at" });
    await user.type(place, "Bang");
    await screen.findByRole("option", { name: /Bangkok/ });
    await user.keyboard("{Enter}");
    await waitFor(() => expect(place).toHaveValue("Bangkok (BKK)"));
    fireEvent.change(screen.getByLabelText("Land there"), { target: { value: "2026-12-05T22:15" } });
    fireEvent.change(screen.getByLabelText("Leave"), { target: { value: "2026-12-06T00:50" } });
    await user.type(screen.getByLabelText("Second flight number"), "TG 924");
    await user.type(screen.getByLabelText("Second flight seat"), "44J, 44K");
  }

  it('a flight offers "This flight includes a layover"; a train offers "This journey includes a change"; a drive offers neither', async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    expect(box()).toBeInTheDocument();
    expect(box("This journey includes a change")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Train" }));
    expect(box("This journey includes a change")).toBeInTheDocument();
    expect(box()).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Car" }));
    expect(box()).toBeNull();
    expect(box("This journey includes a change")).toBeNull();
  });

  it("ticking it shows Layover at, Land there, Leave, and Second flight with its Seat; unticking hides them", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    expect(screen.queryByLabelText("Layover at")).toBeNull();
    await user.click(box()!);
    const group = document.querySelector("[data-group='layover']") as HTMLElement;
    expect(within(group).getByRole("combobox", { name: "Layover at" })).toBeInTheDocument();
    expect(within(group).getByLabelText("Land there")).toHaveAttribute("type", "datetime-local");
    expect(within(group).getByLabelText("Leave")).toHaveAttribute("type", "datetime-local");
    expect(screen.getAllByRole("textbox", { name: "Seat" })).toHaveLength(1);
    const details = screen.getByRole("group", { name: "Travel details" });
    expect(within(details).getByText("Terminal, gate and the first seat stay with the first flight.")).toBeInTheDocument();
    expect(within(group).queryByText(/stay with the first/)).toBeNull();
    const secondNumber = within(details).getByRole("textbox", { name: "Second flight number" });
    expect(within(details).getByRole("textbox", { name: "Second flight seat" })).toBeInTheDocument();
    expect(within(details).getByLabelText("Flight number").compareDocumentPosition(secondNumber) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(group).queryByLabelText(/^Second/)).toBeNull();
    await user.click(box()!);
    expect(screen.queryByLabelText("Layover at")).toBeNull();
    expect(screen.queryByLabelText("Land there")).toBeNull();
    expect(screen.queryByLabelText("Leave")).toBeNull();
    expect(screen.queryByLabelText("Second flight number")).toBeNull();
    expect(screen.queryByLabelText("Second flight seat")).toBeNull();
  });

  it("a train's change reads Change at, Arrive there, Leave and Second train", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    await user.click(box("This journey includes a change")!);
    expect(screen.getByRole("combobox", { name: "Change at" })).toBeInTheDocument();
    expect(screen.getByLabelText("Arrive there")).toBeInTheDocument();
    expect(screen.getByLabelText("Leave")).toBeInTheDocument();
    expect(screen.getByLabelText("Second train number")).toBeInTheDocument();
    expect(screen.getByLabelText("Second train seat")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Travel details" })).getByText("Coach, platform and the first seat stay with the first part of the journey.")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Bus" }));
    expect(screen.getByText("The first seat stays with the first part of the journey.")).toBeInTheDocument();
  });

  it("switching from a flight to a train while ticked keeps what was typed and changes the wording", async () => {
    vi.unstubAllEnvs();
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await user.click(box()!);
    await user.type(screen.getByLabelText("Layover at"), "Lille Europe");
    fireEvent.change(screen.getByLabelText("Land there"), { target: { value: "2026-12-05T22:15" } });
    fireEvent.change(screen.getByLabelText("Leave"), { target: { value: "2026-12-06T00:50" } });
    await user.type(screen.getByLabelText("Second flight number"), "TG 924");
    await user.type(screen.getByLabelText("Second flight seat"), "44J");

    await user.click(screen.getByRole("radio", { name: "Train" }));

    expect(box()).toBeNull();
    expect(box("This journey includes a change")).toBeChecked();
    expect(screen.queryByLabelText("Layover at")).toBeNull();
    expect(screen.getByLabelText("Change at")).toHaveValue("Lille Europe");
    expect(screen.queryByLabelText("Land there")).toBeNull();
    expect(screen.getByLabelText("Arrive there")).toHaveValue("2026-12-05T22:15");
    expect(screen.getByLabelText("Leave")).toHaveValue("2026-12-06T00:50");
    expect(screen.queryByLabelText("Second flight number")).toBeNull();
    expect(screen.getByLabelText("Second train number")).toHaveValue("TG 924");
    expect(screen.getByLabelText("Second train seat")).toHaveValue("44J");
  });

  it("saving with the box ticked sends the whole journey and the layover in one call", async () => {
    const user = userEvent.setup();
    const plain = render(<TransportFormDialog {...props} />);
    await fillJourney(user);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    const ordinary = vi.mocked(createTransport).mock.calls[0][1];
    plain.unmount();

    render(<TransportFormDialog {...props} />);
    await fillJourney(user);
    await user.click(box()!);
    await fillLayover(user);
    await user.click(screen.getByRole("button", { name: "Add flight" }));

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(saveTransportWithLayover).toHaveBeenCalledTimes(1);
    const [target, input, layover] = vi.mocked(saveTransportWithLayover).mock.calls[0];
    expect(target).toEqual({ tripId: "trip-1" });
    expect(input).toEqual(ordinary);
    expect(input).toMatchObject({ fromStopId: "dps", toStopId: "muc", depAt: "2026-12-05T19:00", arrAt: "2026-12-06T06:45", serviceNumber: "TG 440", seat: "32J, 32K", reference: "DHZU24" });
    expect(layover).toEqual({
      place: "Bangkok (BKK)",
      placeId: "bkk",
      lat: 13.69,
      lng: 100.7501,
      landAt: "2026-12-05T22:15",
      leaveAt: "2026-12-06T00:50",
      serviceNumber: "TG 924",
      seat: "44J, 44K",
    });
    await waitFor(() => expect(baseProps.onOpenChange).toHaveBeenCalledWith(false));
  });

  it("editing with the box ticked sends the Transport's id", async () => {
    vi.unstubAllEnvs();
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    await user.click(box("This journey includes a change")!);
    await user.type(screen.getByLabelText("Change at"), "Lille Europe");
    fireEvent.change(screen.getByLabelText("Arrive there"), { target: { value: "2026-07-10T10:20" } });
    fireEvent.change(screen.getByLabelText("Leave"), { target: { value: "2026-07-10T10:50" } });
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateTransport).not.toHaveBeenCalled();
    const [target, input, layover] = vi.mocked(saveTransportWithLayover).mock.calls[0];
    expect(target).toEqual({ transportId: "transport-99" });
    expect(input).toMatchObject({ mode: "TRAIN", fromStopId: "stop-a", toStopId: "stop-b", reference: "TGV-123" });
    expect(layover).toEqual({ place: "Lille Europe", landAt: "2026-07-10T10:20", leaveAt: "2026-07-10T10:50" });
  });

  it("unticking after filling the fields saves an ordinary Transport", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await fillJourney(user);
    await user.click(box()!);
    await fillLayover(user);
    await user.click(box()!);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(saveTransportWithLayover).not.toHaveBeenCalled();
    expect(createTransport).toHaveBeenCalledWith("trip-1", expect.objectContaining({ toStopId: "muc", serviceNumber: "TG 440" }), undefined);
    expect(vi.mocked(createTransport).mock.calls[0][1]).not.toHaveProperty("layover");
  });

  it("switching to a drive with the box ticked hides it and saves an ordinary Transport", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await fillJourney(user);
    await user.click(box()!);
    await fillLayover(user);
    await user.click(screen.getByRole("radio", { name: "Car" }));
    expect(screen.queryByLabelText("Layover at")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(saveTransportWithLayover).not.toHaveBeenCalled();
    expect(createTransport).toHaveBeenCalledWith("trip-1", expect.objectContaining({ mode: "CAR", toStopId: "muc" }), undefined);
  });

  it("a Transport already in a Connection has no box", () => {
    render(<TransportFormDialog {...baseProps} transport={{ ...existingTransport, mode: "FLIGHT" }} inConnection />);
    expect(box()).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /layover|change/i })).toBeNull();
  });

  it("the booking import's proposal editor has no box", () => {
    render(<TransportFormDialog {...props} onSubmitOverride={vi.fn()} />);
    expect(box()).toBeNull();
  });

  it("the layover fields are required: an empty one stops the save and says what is missing", async () => {
    vi.unstubAllEnvs();
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await user.click(box()!);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(saveTransportWithLayover).not.toHaveBeenCalled();
    expect(createTransport).not.toHaveBeenCalled();
    expect(await screen.findByText("Add where the layover is.")).toBeInTheDocument();
    expect(screen.getByLabelText("Land there")).toHaveAccessibleDescription("Add when you land.");
    expect(screen.getByLabelText("Leave")).toHaveAccessibleDescription("Add when you leave.");
    expect(screen.getByLabelText("Land there")).toHaveAttribute("aria-required", "true");
    expect(screen.getByLabelText("Leave")).toHaveAttribute("aria-required", "true");
  });

  it("a train's empty change fields say so in its own words", async () => {
    vi.unstubAllEnvs();
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    await user.click(box("This journey includes a change")!);
    await user.type(screen.getByLabelText("Change at"), "Lille");
    await user.click(screen.getByRole("button", { name: "Add train" }));
    expect(saveTransportWithLayover).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Arrive there")).toHaveAccessibleDescription("Add when you arrive there.");
    expect(screen.queryByText("Add where the change is.")).toBeNull();
  });

  it("a refusal from the server shows beside its field", async () => {
    vi.mocked(saveTransportWithLayover).mockResolvedValueOnce({
      success: false,
      errors: {
        layoverLeaveAt: ["A layover is under a day. For a longer stay, add a Stop."],
        layoverPlace: ["Add where the layover is."],
      },
    });
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} />);
    await fillJourney(user);
    await user.click(box()!);
    await fillLayover(user);
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Leave")).toHaveAccessibleDescription("A layover is under a day. For a longer stay, add a Stop."),
    );
    expect(screen.getByRole("combobox", { name: "Layover at" })).toHaveAccessibleDescription("Add where the layover is.");
    expect(baseProps.onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe("TransportFormDialog: a drive's Travel time", () => {
  const DRIVE_STOPS = [
    { id: "bne", name: "Brisbane", timezone: "Australia/Brisbane", lat: -27.4698, lng: 153.0251, arriveDate: "2026-12-01", departDate: "2026-12-05", sortOrder: 0 },
    { id: "twd", name: "Tweed Heads", timezone: "Australia/Sydney", lat: -28.1766, lng: 153.5414, arriveDate: "2026-12-05", departDate: "2026-12-08", sortOrder: 1 },
    { id: "gcs", name: "Gold Coast", timezone: "Australia/Brisbane", lat: -28.0167, lng: 153.4, arriveDate: "2026-12-08", departDate: "2026-12-10", sortOrder: 2 },
  ];
  const savedDrive: TransportCardTransport = {
    id: "drive-1", bookingStateSet: false,
    mode: "CAR",
    fromStopId: "bne",
    toStopId: "twd",
    depAt: new Date("2026-12-04T23:00:00Z"),
    arrAt: new Date("2026-12-05T00:00:00Z"),
    sortOrder: 0,
  };
  const fixtureProps = { tripId: "trip-1", stops: DRIVE_STOPS, open: true, onOpenChange: vi.fn() };
  const REAL = { minutes: 72, roadKm: 95, estimated: false, mode: "drive" as const };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(driveTimeForEnds).mockReset().mockResolvedValue(null);
  });

  it("a timed drive shows its Travel time and says the times allow 1h", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    expect(await screen.findByText("About 1h 12m · 95 km by road. Your times allow 1h.")).toBeInTheDocument();
    expect(driveTimeForEnds).toHaveBeenCalledWith("trip-1", null, { stopId: "bne" }, { stopId: "twd" });
  });

  it("Set arrival fills the arrival in its own zone and saving sends it", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    const user = userEvent.setup();
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    const set = await screen.findByRole("button", { name: "Set arrival to 11:12" });
    expect(set).toHaveAttribute("type", "button");
    await user.click(set);
    expect(screen.getByLabelText("Arrives Tweed Heads")).toHaveValue("2026-12-05T11:12");
    expect(updateTransport).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Set arrival to/ })).toBeNull();
    expect(screen.getByText("About 1h 12m · 95 km by road")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(updateTransport).toHaveBeenCalledWith("drive-1", expect.objectContaining({ arrAt: "2026-12-05T11:12", depAt: "2026-12-05T09:00" }));
  });

  it("a late departure suggests an arrival on the next day", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    const user = userEvent.setup();
    render(<TransportFormDialog {...fixtureProps} defaultFromStopId="bne" defaultToStopId="twd" />);
    await user.click(screen.getByRole("radio", { name: "Car" }));
    await user.click(screen.getByRole("button", { name: "Add times" }));
    await user.type(screen.getByLabelText("Leaves Brisbane"), "2026-12-05T23:30");
    const set = await screen.findByRole("button", { name: "Set arrival to Sun 6 Dec 01:42" });
    await user.click(set);
    expect(screen.getByLabelText("Arrives Tweed Heads")).toHaveValue("2026-12-06T01:42");
    expect(driveTimeForEnds).toHaveBeenCalledTimes(1);
  });

  it("a departure with a five-digit year shows the line with no Set arrival button", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    render(<TransportFormDialog {...fixtureProps} initialValues={{ mode: "CAR", fromStopId: "bne", toStopId: "twd", depAt: "20261-12-04T09:00" }} />);
    expect(screen.getByLabelText("Leaves Brisbane")).toBeInTheDocument();
    expect(await screen.findByText("About 1h 12m · 95 km by road")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Set arrival to/ })).toBeNull();
  });

  it("an estimate shows (estimated) and never says the times allow less", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue({ ...REAL, estimated: true });
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    expect(await screen.findByText("About 1h 12m · 95 km by road (estimated)")).toBeInTheDocument();
    expect(screen.queryByText(/Your times allow/)).toBeNull();
  });

  it("saving an untouched drive sends the same thing whatever the lookup returned", async () => {
    const user = userEvent.setup();
    const first = render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    await waitFor(() => expect(driveTimeForEnds).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateTransport).toHaveBeenCalledTimes(1));
    const without = vi.mocked(updateTransport).mock.calls[0];
    first.unmount();
    vi.clearAllMocks();

    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    const onOpenChange = vi.fn();
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} onOpenChange={onOpenChange} />);
    await screen.findByText("About 1h 12m · 95 km by road. Your times allow 1h.");
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateTransport).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateTransport).mock.calls[0]).toEqual(without);
    expect(without).toEqual([
      "drive-1",
      expect.objectContaining({ mode: "CAR", fromStopId: "bne", toStopId: "twd", depAt: "2026-12-05T09:00", arrAt: "2026-12-05T11:00" }),
    ]);
  });

  it("no line or lookup when an end cannot be located", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...fixtureProps} transport={{ ...savedDrive, toStopId: null, arrPlace: null }} />);
    await openComboboxAndTypePlace(user, "^To:", "Byron Bay");
    expect(screen.getByRole("button", { name: /^To:/ })).toHaveAccessibleName(/Byron Bay/);
    expect(driveTimeForEnds).not.toHaveBeenCalled();
    expect(screen.queryByText(/^About /)).toBeNull();
  });

  it("switching the mode to Train removes the line", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    const user = userEvent.setup();
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    await screen.findByText(/^About 1h 12m/);
    await user.click(screen.getByRole("radio", { name: "Train" }));
    expect(screen.queryByText(/^About 1h 12m/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Set arrival to/ })).toBeNull();
    expect(driveTimeForEnds).toHaveBeenCalledTimes(1);
  });

  it("a stale reply for ends that changed is ignored", async () => {
    let answerFirst: (d: typeof REAL) => void = () => {};
    vi.mocked(driveTimeForEnds)
      .mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve; }))
      .mockResolvedValueOnce({ minutes: 60, roadKm: 80, estimated: false, mode: "drive" as const });
    const user = userEvent.setup();
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    await waitFor(() => expect(driveTimeForEnds).toHaveBeenCalledTimes(1));
    await openComboboxAndSelectStop(user, "^To:", "Gold Coast");
    expect(await screen.findByText("About 1h · 80 km by road")).toBeInTheDocument();
    expect(driveTimeForEnds).toHaveBeenLastCalledWith("trip-1", null, { stopId: "bne" }, { stopId: "gcs" });
    await act(async () => answerFirst(REAL));
    expect(screen.getByText("About 1h · 80 km by road")).toBeInTheDocument();
    expect(screen.queryByText(/95 km/)).toBeNull();
  });

  it("a drive's typed times never trigger another lookup", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    const user = userEvent.setup();
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    await screen.findByText(/^About 1h 12m/);
    await user.clear(screen.getByLabelText("Arrives Tweed Heads"));
    await user.type(screen.getByLabelText("Arrives Tweed Heads"), "2026-12-05T13:00");
    expect(screen.getByText("About 1h 12m · 95 km by road")).toBeInTheDocument();
    expect(driveTimeForEnds).toHaveBeenCalledTimes(1);
  });

  it("a Stop end with its own saved point is looked up at that point", async () => {
    render(<TransportFormDialog {...fixtureProps} transport={{ ...savedDrive, depPlace: "Roma Street", depLat: -27.466, depLng: 153.019 }} />);
    await waitFor(() => expect(driveTimeForEnds).toHaveBeenCalledWith("trip-1", null, { lat: -27.466, lng: 153.019 }, { stopId: "twd" }));
  });

  it("a Fork's drive is looked up in that Fork", async () => {
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} forkId="fork-1" />);
    await waitFor(() => expect(driveTimeForEnds).toHaveBeenCalledWith("trip-1", "fork-1", { stopId: "bne" }, { stopId: "twd" }));
  });

  it("a rejected lookup shows no line", async () => {
    vi.mocked(driveTimeForEnds).mockRejectedValue(new Error("offline"));
    render(<TransportFormDialog {...fixtureProps} transport={savedDrive} />);
    await waitFor(() => expect(driveTimeForEnds).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(/^About /)).toBeNull();
  });

  it("a timed train shows nothing new and looks nothing up", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    render(<TransportFormDialog {...fixtureProps} transport={{ ...savedDrive, mode: "TRAIN" }} />);
    await act(async () => {});
    expect(driveTimeForEnds).not.toHaveBeenCalled();
    expect(screen.queryByText(/^About /)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Set arrival to/ })).toBeNull();
  });

  it("a drive with no times keeps its box and looks nothing up", async () => {
    render(<TransportFormDialog {...fixtureProps} transport={{ ...savedDrive, depAt: null, arrAt: null }} />);
    await act(async () => {});
    expect(screen.getByText("The drive estimate will show once it’s saved.")).toBeInTheDocument();
    expect(driveTimeForEnds).not.toHaveBeenCalled();
  });

  it("Proposal mode shows no line and looks nothing up", async () => {
    vi.mocked(driveTimeForEnds).mockResolvedValue(REAL);
    render(
      <TransportFormDialog
        {...fixtureProps}
        initialValues={{ mode: "CAR", fromStopId: "bne", toStopId: "twd", depAt: "2026-12-05T09:00", arrAt: "2026-12-05T11:00" }}
        onSubmitOverride={vi.fn(async () => ({ success: true as const }))}
      />,
    );
    await act(async () => {});
    expect(screen.getByLabelText("Leaves Brisbane")).toHaveValue("2026-12-05T09:00");
    expect(driveTimeForEnds).not.toHaveBeenCalled();
    expect(screen.queryByText(/^About /)).toBeNull();
  });
});

describe("TransportFormDialog: Journey and Travel details stay open; Cost and More fold (Task 12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
  });

  const audCost = {
    id: "c1", costMinor: 5000, paidMinor: null, currency: "AUD", rateToHome: 1, paidAt: null, dueDate: null,
    settlement: "BEFORE", ownerType: "TRANSPORT", ownerId: "transport-99", label: null, category: null,
  };
  const sections = () => [...document.querySelectorAll<HTMLDetailsElement>("[data-slot='form-section']")];
  const section = (name: string) => screen.getByRole("group", { name }) as HTMLDetailsElement;
  const labelOf = (el: HTMLElement) => document.querySelector(`label[for='${el.id}']`)?.textContent;

  it("orders the sections Journey, Travel details, Cost, More, with Journey and Travel details open", () => {
    render(<TransportFormDialog {...baseProps} transport={existingTransport} costs={[audCost]} onAddReminder={vi.fn()} reminders={[]} />);
    expect(sections().map((s) => s.querySelector("summary span")!.textContent)).toEqual(["Journey", "Travel details", "Cost", "More"]);
    expect(sections().map((s) => s.open)).toEqual([true, true, false, false]);
    const mode = screen.getByRole("radiogroup", { name: "Mode" });
    expect(mode.compareDocumentPosition(section("Journey")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(section("Journey")).not.toContainElement(mode);
  });

  it("Journey holds the stops, the times and the layover box", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} defaultFromStopId="stop-a" />);
    const journey = section("Journey");
    expect(within(journey).getByRole("button", { name: /^From:/ })).toBeInTheDocument();
    expect(within(journey).getByRole("button", { name: /^To:/ })).toBeInTheDocument();
    expect(within(journey).getByLabelText("Leaves London")).toHaveAttribute("id", "transport-dep-at");
    expect(within(journey).getByLabelText(/^Arrives/)).toHaveAttribute("id", "transport-arr-at");
    await user.click(within(journey).getByRole("checkbox", { name: "This flight includes a layover" }));
    expect(within(journey).getByRole("textbox", { name: "Layover at" })).toBeInTheDocument();
    expect(within(journey).getByLabelText("Land there")).toBeInTheDocument();
  });

  it("From and its Departure point read as one labelled pair; the same for To and its Arrival point", () => {
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    expect(screen.queryByText("Departure point")).toBeNull();
    expect(screen.queryByText("Arrival point")).toBeNull();
    const from = screen.getByText("From", { selector: "label" }).closest("[data-pair='from']")!;
    expect(from).toContainElement(screen.getByRole("button", { name: /^From:/ }));
    expect(from).toContainElement(screen.getByRole("textbox", { name: "Departure point" }));
    const to = screen.getByText("To", { selector: "label" }).closest("[data-pair='to']")!;
    expect(to).toContainElement(screen.getByRole("button", { name: /^To:/ }));
    expect(to).toContainElement(screen.getByRole("textbox", { name: "Arrival point" }));
  });

  it("a stop error stays on its own end, not on the point", async () => {
    vi.mocked(updateTransport).mockResolvedValueOnce({ success: false, errors: { fromStopId: ["Pick where this leg starts."] } });
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Pick where this leg starts.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Departure point" })).not.toHaveAttribute("aria-invalid");
  });

  it("Travel details holds the mode's fields, then the Booking reference", () => {
    render(<TransportFormDialog {...baseProps} />);
    expect(within(section("Travel details")).getAllByRole("textbox").map(labelOf)).toEqual(["Airline", "Flight number", "Seat", "Terminal", "Gate", "Booking ref · only people on the trip see this"]);
  });

  it("with a layover, Travel details reads first number, first seat, second number, second seat, then the note on what stays", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    await user.click(screen.getByRole("checkbox", { name: "This flight includes a layover" }));
    const details = section("Travel details");
    expect(within(details).getAllByRole("textbox").map(labelOf)).toEqual([
      "Airline", "Flight number", "Seat", "Second flight number", "Second flight seat", "Terminal", "Gate", "Booking ref · only people on the trip see this",
    ]);
    const note = within(details).getByText("Terminal, gate and the first seat stay with the first flight.");
    expect(within(details).getByLabelText("Second flight seat").compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.compareDocumentPosition(within(details).getByLabelText("Terminal")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(document.querySelector("[data-group='layover']") as HTMLElement).queryByLabelText(/^Second/)).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Train" }));
    expect(within(details).getAllByRole("textbox").map(labelOf)).toEqual([
      "Operator", "Train number", "Seat", "Second train number", "Second train seat", "Coach", "Platform", "Booking ref · only people on the trip see this",
    ]);
  });

  it("a thing with two costs shows no Cost section and no + Add cost", () => {
    render(<TransportFormDialog {...baseProps} transport={existingTransport} costs={[audCost, { ...audCost, id: "c2" }]} />);
    expect(screen.queryByRole("group", { name: "Cost" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Add cost" })).toBeNull();
  });

  it("+ Add cost is the closed Cost and opens it", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} />);
    expect(screen.queryByRole("group", { name: "Cost" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    expect(section("Cost").open).toBe(true);
    expect(within(section("Cost")).getByLabelText(/^cost amount$/i)).toBeInTheDocument();
  });

  it("a saved cost starts folded, summarised as its amount and whether it is paid", () => {
    const { unmount } = render(<TransportFormDialog {...baseProps} transport={existingTransport} costs={[audCost]} />);
    expect(section("Cost").open).toBe(false);
    expect(section("Cost").querySelector("summary")).toHaveTextContent("Cost$50.00 · not paid");
    unmount();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} costs={[{ ...audCost, paidMinor: 5000, paidAt: new Date("2026-07-01") }]} />);
    expect(section("Cost").querySelector("summary")).toHaveTextContent("Cost$50.00 · paid");
  });

  it("a submit that returns a cost error opens Cost", async () => {
    vi.mocked(updateTransport).mockResolvedValueOnce({ success: false, errors: { costMinor: ["Enter the cost"] } });
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} costs={[audCost]} />);
    expect(section("Cost").open).toBe(false);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(section("Cost").open).toBe(true));
    expect(within(section("Cost")).getByText("Enter the cost")).toBeInTheDocument();
  });

  it("More folds Position in plan, Booking state, Notes, Attachments and Reminders", () => {
    render(<TransportFormDialog {...baseProps} transport={{ ...existingTransport, anchorStopId: "stop-a" }} onAddReminder={vi.fn()} reminders={[]} />);
    const more = section("More");
    expect(more.open).toBe(false);
    expect(within(more).getByRole("combobox", { name: /position in plan/i })).toBeInTheDocument();
    expect(within(more).getByText("Booking", { selector: "label" })).toBeInTheDocument();
    expect(within(more).getByLabelText("Notes")).toHaveValue("Book seats in advance");
    expect(within(more).getByText("Attachments")).toBeInTheDocument();
    expect(within(more).getByText("Reminders")).toBeInTheDocument();
  });

  it("an empty error list on a More field does not open More", async () => {
    vi.mocked(updateTransport).mockResolvedValueOnce({ success: false, errors: { notes: [], _: ["Something went wrong."] } });
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    expect(section("More").open).toBe(false);
  });

  it("a submit that returns an error on a More field opens More", async () => {
    vi.mocked(updateTransport).mockResolvedValueOnce({ success: false, errors: { notes: ["Notes are too long."] } });
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={existingTransport} />);
    expect(section("More").open).toBe(false);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(section("More").open).toBe(true));
  });

  it("the sections sit inside the form and the note thread stays outside it", () => {
    render(<TransportFormDialog {...baseProps} transport={existingTransport} currentUserId="user-1" notes={[]} />);
    const forms = [...document.querySelectorAll("form")];
    const legForm = forms.find((f) => f.contains(section("Journey")))!;
    expect(sections().every((s) => legForm.contains(s))).toBe(true);
    expect(legForm.querySelector("form")).toBeNull();
    expect(forms.length).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("form", legForm.id);
  });
});

describe("TransportFormDialog: the sections never change what a save sends (Task 12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
  });

  it("a filled flight sends exactly what it sent before", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} defaultFromStopId="stop-a" homeCurrency="AUD" />);
    await user.type(screen.getByLabelText("Departure point"), "Heathrow T5");
    await openComboboxAndSelectStop(user, "^To:", "Paris");
    await user.type(screen.getByLabelText("Arrival point"), "CDG T2");
    fireEvent.change(screen.getByLabelText("Leaves London"), { target: { value: "2026-07-10T09:00" } });
    fireEvent.change(screen.getByLabelText("Arrives Paris"), { target: { value: "2026-07-10T11:20" } });
    await user.type(screen.getByLabelText("Airline"), "British Airways");
    await user.type(screen.getByLabelText("Flight number"), "BA 304");
    await user.type(screen.getByLabelText("Seat"), "12A");
    await user.type(screen.getByLabelText("Terminal"), "5");
    await user.type(screen.getByLabelText("Gate"), "A10");
    await user.type(screen.getByLabelText(/^Booking ref/), "ABC123");
    await user.click(screen.getByRole("button", { name: "+ Add cost" }));
    await user.type(screen.getByLabelText(/^cost amount$/i), "250.00");
    await user.click(screen.getByRole("checkbox", { name: "Paid" }));
    fireEvent.change(screen.getByLabelText("Date paid"), { target: { value: "2026-07-01" } });
    await user.type(screen.getByLabelText("Notes"), "Window please");
    await user.click(screen.getByRole("button", { name: "Add flight" }));
    expect(vi.mocked(createTransport).mock.calls[0]).toMatchInlineSnapshot(`
      [
        "trip-1",
        {
          "anchorStopId": "stop-a",
          "arrAt": "2026-07-10T11:20",
          "arrIsHome": false,
          "arrPlace": "CDG T2",
          "carrier": "British Airways",
          "coach": undefined,
          "costMinor": 25000,
          "currency": "AUD",
          "depAt": "2026-07-10T09:00",
          "depIsHome": false,
          "depPlace": "Heathrow T5",
          "fromStopId": "stop-a",
          "gate": "A10",
          "mode": "FLIGHT",
          "notes": "Window please",
          "paidAt": "2026-07-01",
          "paidMinor": 25000,
          "platform": undefined,
          "reference": "ABC123",
          "seat": "12A",
          "serviceNumber": "BA 304",
          "settlement": "BEFORE",
          "terminal": "5",
          "toStopId": "stop-b",
        },
        undefined,
      ]
    `);
  });

  it("an untouched edit sends exactly what it sent before", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...baseProps} transport={{ ...existingTransport, anchorStopId: "stop-a", seat: "42" }} />);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(vi.mocked(updateTransport).mock.calls[0]).toMatchInlineSnapshot(`
      [
        "transport-99",
        {
          "anchorStopId": "stop-a",
          "arrAt": "2026-07-10T12:15",
          "arrIsHome": false,
          "arrPlace": "Gare du Nord",
          "bookBy": null,
          "carrier": null,
          "coach": null,
          "depAt": "2026-07-10T09:00",
          "depIsHome": false,
          "depPlace": "St Pancras",
          "fromStopId": "stop-a",
          "gate": null,
          "mode": "TRAIN",
          "notes": "Book seats in advance",
          "paidAt": null,
          "platform": null,
          "reference": "TGV-123",
          "seat": "42",
          "serviceNumber": null,
          "terminal": null,
          "toStopId": "stop-b",
        },
      ]
    `);
  });
});

describe("TransportFormDialog: a ready leg (J3)", () => {
  const SYD = { name: "Sydney Airport (SYD)", placeId: "ChIJSYD", lat: -33.9399, lng: 151.1753, countryCode: "au", timezone: "Australia/Sydney" };
  const home = {
    direction: "home" as const, mode: "CAR" as const, point: SYD,
    depAt: "2026-12-20T08:45:00.000Z", arrAt: "2026-12-20T09:16:00.000Z", minutes: 31, estimated: false,
  };
  const props = { ...baseProps, homeBaseName: "Gold Coast", homeTimezone: "Australia/Brisbane" };

  beforeEach(() => vi.clearAllMocks());

  it("the way home: the point to Home, by car, each time in its own end's zone", () => {
    render(<TransportFormDialog {...props} defaultReady={home} />);
    expect(screen.getByRole("radio", { name: "Car" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "From: Sydney Airport (SYD)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To: 🏠 Gold Coast" })).toBeInTheDocument();
    expect(screen.getByLabelText("Leaves Sydney Airport (SYD)")).toHaveValue("2026-12-20T19:45");
    expect(screen.getByLabelText("Arrives Gold Coast")).toHaveValue("2026-12-20T19:16");
  });

  it("the way out: Home to the point, on foot", () => {
    render(<TransportFormDialog {...props} defaultReady={{ ...home, direction: "out", mode: "WALK" }} />);
    expect(screen.getByRole("radio", { name: "Walk" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "From: 🏠 Gold Coast" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To: Sydney Airport (SYD)" })).toBeInTheDocument();
    expect(screen.getByLabelText("Leaves Gold Coast")).toHaveValue("2026-12-20T18:45");
    expect(screen.getByLabelText("Arrives Sydney Airport (SYD)")).toHaveValue("2026-12-20T20:16");
  });

  it("no ready times: the time fields stay empty", () => {
    render(<TransportFormDialog {...props} defaultReady={{ ...home, mode: "WALK", depAt: null, arrAt: null }} />);
    expect(screen.getByLabelText("Leaves Sydney Airport (SYD)")).toHaveValue("");
    expect(screen.getByLabelText("Arrives Gold Coast")).toHaveValue("");
  });

  it("saves through createTransport with the point as a picked place and Home on the other end", async () => {
    const user = userEvent.setup();
    render(<TransportFormDialog {...props} defaultReady={home} />);
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(createTransport).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        mode: "CAR", depPlace: "Sydney Airport (SYD)", depPlaceId: "ChIJSYD", depLat: -33.9399, depLng: 151.1753, depCountryCode: "au",
        arrIsHome: true, depAt: "2026-12-20T19:45", arrAt: "2026-12-20T19:16",
      }),
      undefined,
    );
  });

  it("looks up the Travel time between the point and Home", async () => {
    render(<TransportFormDialog {...props} defaultReady={{ ...home, mode: "WALK" }} />);
    await waitFor(() =>
      expect(driveTimeForEnds).toHaveBeenCalledWith("trip-1", null, { lat: -33.9399, lng: 151.1753 }, { home: true }, "WALK"),
    );
  });
});

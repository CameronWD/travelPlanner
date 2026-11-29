import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mock = await vi.hoisted(async () => (await import("@/test/google-maps-mock")).createGoogleMapsMock());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn(async () => ({ success: true })) }));
import { setNothingToAttach } from "@/server/actions/booking-confirmation";
vi.mock("@vis.gl/react-google-maps", () => mock.module);
vi.mock("@/server/actions/accommodation", () => ({
  createAccommodation: vi.fn().mockResolvedValue({ success: true }),
  updateAccommodation: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn(),
  deleteAttachment: vi.fn(),
}));
import {
  createAccommodation,
  updateAccommodation,
} from "@/server/actions/accommodation";

import { AccommodationFormDialog } from "./accommodation-form-dialog";
import type { AccommodationCardAccommodation } from "./accommodation-card";
import type { CostRow } from "@/server/actions/costs";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const stopDateRange = { arriveDate: "2026-07-10", departDate: "2026-07-15" };

const baseProps = {
  stopId: "stop-1",
  stopDateRange,
  open: true,
  onOpenChange: vi.fn(),
};

const existingAccommodation: AccommodationCardAccommodation = {
  id: "acc-1", bookingStateSet: false,
  stopId: "stop-1",
  name: "Hilton Garden Inn",
  address: "123 Main St",
  checkIn: "2026-07-10",
  checkOut: "2026-07-13",
  confirmation: "HGI-ABC",
  notes: "Breakfast included",
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AccommodationFormDialog", () => {
  beforeEach(() => vi.clearAllMocks());

  // -------------------------------------------------------------------------
  // Case 1: basic render in add mode
  // -------------------------------------------------------------------------
  it("renders in add mode with the correct heading", () => {
    render(<AccommodationFormDialog {...baseProps} />);
    expect(
      screen.getByRole("heading", { name: /add accommodation/i }),
    ).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 2: edit mode heading
  // -------------------------------------------------------------------------
  it("renders in edit mode with the accommodation name in the heading", () => {
    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
      />,
    );
    expect(
      screen.getByRole("heading", { name: /edit hilton garden inn/i }),
    ).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 3: valid create — submit calls createAccommodation
  // -------------------------------------------------------------------------
  it("submitting a filled form calls createAccommodation with the expected payload", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(createAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({
        stopId: "stop-1",
        name: "My Hotel",
        checkIn: stopDateRange.arriveDate,
        checkOut: stopDateRange.departDate,
      }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // Case 4: edit mode — updateAccommodation is called, not createAccommodation
  // -------------------------------------------------------------------------
  it("in edit mode submitting calls updateAccommodation with the accommodation id", async () => {
    const user = userEvent.setup();
    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /save changes/i }),
    );

    expect(updateAccommodation).toHaveBeenCalledWith(
      "acc-1",
      expect.objectContaining({ name: "Hilton Garden Inn" }),
    );
    expect(createAccommodation).not.toHaveBeenCalled();
  });

  it("an edit that empties Notes, Address and Confirmation and the check-in time sends them as null (PATCH)", async () => {
    const user = userEvent.setup();
    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={{ ...existingAccommodation, checkInTime: "15:00" }}
      />,
    );

    await user.clear(screen.getByLabelText(/^notes$/i));
    await user.clear(screen.getByLabelText(/^address$/i));
    await user.clear(screen.getByLabelText(/^booking confirmation$/i));
    fireEvent.change(screen.getByLabelText(/^check-in time$/i), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(updateAccommodation).toHaveBeenCalledWith(
      "acc-1",
      expect.objectContaining({ notes: null, address: null, confirmation: null, checkInTime: null }),
    );
  });

  it("a create still sends undefined for an empty field (toPatch is the update path only)", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} />);

    await user.type(screen.getByPlaceholderText(/hilton garden inn/i), "My Hotel");
    await user.click(screen.getByRole("button", { name: /add accommodation/i }));

    expect(vi.mocked(createAccommodation).mock.calls[0][0].notes).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // Case 5: server-returned form-level error is displayed
  // -------------------------------------------------------------------------
  it("renders a server-returned form-level error after submit", async () => {
    (createAccommodation as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Something went wrong"] },
    });

    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(
      await screen.findByText("Something went wrong"),
    ).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 6: soft date-order warning — check-out <= check-in shows warning,
  //          submit stays enabled
  // -------------------------------------------------------------------------
  it("shows a check-out date-order warning when check-out is on or before check-in, but submit stays enabled", async () => {
    const user = userEvent.setup();
    // Use a stopDateRange where both dates are the same so defaults won't
    // trigger the warning — set check-out < check-in manually via the inputs
    const sameRange = { arriveDate: "2026-07-12", departDate: "2026-07-12" };
    render(
      <AccommodationFormDialog
        {...baseProps}
        stopDateRange={sameRange}
      />,
    );

    // Find the check-in and check-out inputs by label
    const checkInInput = screen.getByLabelText(/^check-in\*?$/i);
    const checkOutInput = screen.getByLabelText(/^check-out\*?$/i);

    // Set check-out BEFORE check-in (inverted)
    await user.clear(checkInInput);
    await user.type(checkInInput, "2026-07-15");
    await user.clear(checkOutInput);
    await user.type(checkOutInput, "2026-07-10");

    // Warning should appear
    expect(
      screen.getByText(/check-out is on or before check-in/i),
    ).toBeInTheDocument();

    // Submit button must remain enabled
    expect(
      screen.getByRole("button", { name: /add accommodation/i }),
    ).toBeEnabled();
  });

  // -------------------------------------------------------------------------
  // Case 7: date-order warning disappears when one field is cleared
  // -------------------------------------------------------------------------
  it("hides the check-out date-order warning when one of the date fields is cleared", async () => {
    const user = userEvent.setup();
    const sameRange = { arriveDate: "2026-07-12", departDate: "2026-07-12" };
    render(
      <AccommodationFormDialog
        {...baseProps}
        stopDateRange={sameRange}
      />,
    );

    const checkInInput = screen.getByLabelText(/^check-in\*?$/i);
    const checkOutInput = screen.getByLabelText(/^check-out\*?$/i);

    // Set inverted order
    await user.clear(checkInInput);
    await user.type(checkInInput, "2026-07-15");
    await user.clear(checkOutInput);
    await user.type(checkOutInput, "2026-07-10");

    // Warning present
    expect(
      screen.getByText(/check-out is on or before check-in/i),
    ).toBeInTheDocument();

    // Clear check-out — warning should disappear
    await user.clear(checkOutInput);

    expect(
      screen.queryByText(/check-out is on or before check-in/i),
    ).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 8: no date-order warning when order is valid
  // -------------------------------------------------------------------------
  it("does not show a date-order warning when check-out is after check-in", async () => {
    render(<AccommodationFormDialog {...baseProps} />);

    // Defaults: checkIn = 2026-07-10, checkOut = 2026-07-15 (valid order)
    expect(
      screen.queryByText(/check-out is on or before check-in/i),
    ).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 9: field error wires aria-invalid to the name control via Field slot
  // -------------------------------------------------------------------------
  it("a name field error renders via Field error slot and sets aria-invalid on the control", async () => {
    (createAccommodation as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { name: ["Accommodation name is required"] },
    });

    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} />);

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(await screen.findByText("Accommodation name is required")).toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
  });

  // -------------------------------------------------------------------------
  // Case 10: a form-level error appears with role=alert via FormError
  // -------------------------------------------------------------------------
  it("a form-level error renders with role=alert", async () => {
    (createAccommodation as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Server error"] },
    });

    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Server error");
  });

  // -------------------------------------------------------------------------
  // Case 11: cost fields render when no costs prop
  // -------------------------------------------------------------------------
  it("renders a cost input when no costs are passed (add mode)", () => {
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);
    expect(
      screen.getByRole("textbox", { name: /^cost amount$/i }),
    ).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 12: Paid checkbox appears after entering a cost amount; ticking it
  // reveals the "you paid" amount and date-paid fields
  // -------------------------------------------------------------------------
  it("shows a Paid checkbox after a cost amount is entered, and ticking it reveals paid amount and date paid fields", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);

    const costInput = screen.getByRole("textbox", { name: /^cost amount$/i });
    await user.type(costInput, "100");

    const paidCheckbox = screen.getByRole("checkbox", { name: /paid/i });
    expect(paidCheckbox).not.toBeChecked();
    expect(
      screen.queryByRole("textbox", { name: /you paid amount/i }),
    ).not.toBeInTheDocument();

    await user.click(paidCheckbox);

    expect(
      screen.getByRole("textbox", { name: /you paid amount/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/date paid/i)).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 13: cost fields hidden when >1 costs (CostEditor authoritative)
  // -------------------------------------------------------------------------
  it("hides the cost field when >1 costs are passed (CostEditor authoritative)", () => {
    const multipleCosts: CostRow[] = [
      {
        id: "c-1",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 5000,
        paidMinor: null,
        currency: "AUD",
        rateToHome: 1,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
      {
        id: "c-2",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 3000,
        paidMinor: null,
        currency: "AUD",
        rateToHome: 1,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
    ];

    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
        costs={multipleCosts}
        homeCurrency="AUD"
      />,
    );

    expect(
      screen.queryByRole("textbox", { name: /^cost amount$/i }),
    ).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 14: single existing cost prefills the cost field
  // -------------------------------------------------------------------------
  it("prefills the cost from a single existing cost in edit mode", () => {
    const singleCost: CostRow[] = [
      {
        id: "c-1",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 25000,
        paidMinor: null,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
    ];

    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
        costs={singleCost}
        homeCurrency="AUD"
      />,
    );

    const costInput = screen.getByRole("textbox", { name: /^cost amount$/i });
    // 25000 minor units in EUR = 250.00
    expect(costInput).toHaveValue("250.00");
  });

  // -------------------------------------------------------------------------
  // Case 14b: editing a cost that's already paid opens with the box ticked
  // -------------------------------------------------------------------------
  it("opens with the Paid box ticked when editing a cost that has already been paid", () => {
    const paidCost: CostRow[] = [
      {
        id: "c-1",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 25000,
        paidMinor: 25000,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: new Date("2026-07-02"),
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
    ];

    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
        costs={paidCost}
        homeCurrency="AUD"
      />,
    );

    expect(screen.getByRole("checkbox", { name: /paid/i })).toBeChecked();
    const paidInput = screen.getByRole("textbox", { name: /you paid amount/i });
    expect(paidInput).toHaveValue("250.00");
  });

  // -------------------------------------------------------------------------
  // Case 15: submitting with a cost passes costMinor + currency to the action
  // -------------------------------------------------------------------------
  it("submitting with a cost includes costMinor and currency in the payload", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    const costInput = screen.getByRole("textbox", { name: /^cost amount$/i });
    await user.type(costInput, "150.00");

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(createAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({
        costMinor: 15000,
        currency: "AUD",
      }),
      undefined,
    );
  });

  it("sends the chosen Settlement with the inline cost", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);
    await user.type(screen.getByPlaceholderText(/hilton garden inn/i), "My Hotel");
    await user.type(screen.getByRole("textbox", { name: /^cost amount$/i }), "150.00");
    await user.click(screen.getByRole("radio", { name: "Paid on the trip" }));
    await user.click(screen.getByRole("button", { name: /add accommodation/i }));
    expect(createAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({ costMinor: 15000, settlement: "ON_TRIP" }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // Case 15b: un-ticking Paid on an already-paid cost clears the paid date
  // but must NEVER clear the paid amount — it survives as history so
  // re-ticking can offer back what was actually paid (CONTEXT.md "Paid").
  // paidMinor is omitted (undefined) rather than sent as null, so the server
  // leaves the existing amount untouched instead of nulling it out.
  // -------------------------------------------------------------------------
  it("un-ticking Paid clears the paid date but preserves the paid amount", async () => {
    const user = userEvent.setup();
    const paidCost: CostRow[] = [
      {
        id: "c-1",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 25000,
        paidMinor: 25000,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: new Date("2026-07-02"),
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
    ];

    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
        costs={paidCost}
        homeCurrency="AUD"
      />,
    );

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(updateAccommodation).toHaveBeenCalledWith(
      "acc-1",
      expect.objectContaining({
        paidMinor: undefined,
        paidAt: null, // an edit's empty paid date is a clear (toPatch, ADR 0075)
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Card 2.I bug fix: a typed cost that doesn't parse used to be dropped
  // silently and the accommodation saved without it.
  // -------------------------------------------------------------------------
  it("refuses an unparseable cost instead of saving without it", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);

    await user.type(screen.getByPlaceholderText(/hilton garden inn/i), "My Hotel");
    await user.type(screen.getByRole("textbox", { name: /^cost amount$/i }), "abc");

    await user.click(screen.getByRole("button", { name: /add accommodation/i }));

    expect(await screen.findByText("Enter the cost")).toBeInTheDocument();
    expect(createAccommodation).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 15c: ticking Paid then clearing the amount must not submit a date
  // with no amount (review finding — was previously gated on the checkbox
  // alone, not on the amount actually being present).
  // Card 2.I: it is now refused ("Enter what you paid"), not saved unpaid.
  // -------------------------------------------------------------------------
  it("refuses Paid with no paid amount (Review Focus 5)", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    const costInput = screen.getByRole("textbox", { name: /^cost amount$/i });
    await user.type(costInput, "100");

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const paidInput = screen.getByRole("textbox", { name: /you paid amount/i });
    await user.clear(paidInput);

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(await screen.findByText("Enter what you paid")).toBeInTheDocument();
    expect(createAccommodation).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 15d: clearing the paid date while an amount remains sends
  // no `paidAt` rather than fabricating a date — the invariant is
  // one-directional (a date requires an amount; an amount with no date is a
  // legal, honest, incomplete record) (review round 2 — reverses round 1's
  // "keep pairing strict" fix, which invented dates the user never saw)
  // -------------------------------------------------------------------------
  it("clearing the paid date while a paid amount remains sends no paidAt instead of fabricating a date", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    const costInput = screen.getByRole("textbox", { name: /^cost amount$/i });
    await user.type(costInput, "100");

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const dateInput = screen.getByLabelText(/date paid/i);
    await user.clear(dateInput);

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(createAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({
        paidMinor: 10000,
        paidAt: undefined,
      }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // Case 15e: an unparseable-but-non-empty paid amount (e.g. pasted with a
  // currency symbol) must not leak a paidAt through with a null paidMinor
  // (review round 2 — the guard must check the amount actually *parses*,
  // not just that the text field is non-blank).
  // Card 2.I: it is now refused ("Enter what you paid"), not saved unpaid.
  // -------------------------------------------------------------------------
  it("refuses Paid with an unparseable paid amount instead of saving it unpaid", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);

    const nameInput = screen.getByPlaceholderText(/hilton garden inn/i);
    await user.type(nameInput, "My Hotel");

    const costInput = screen.getByRole("textbox", { name: /^cost amount$/i });
    await user.type(costInput, "100");

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const paidInput = screen.getByRole("textbox", { name: /you paid amount/i });
    await user.clear(paidInput);
    await user.type(paidInput, "$150.00");

    await user.click(
      screen.getByRole("button", { name: /add accommodation/i }),
    );

    expect(await screen.findByText("Enter what you paid")).toBeInTheDocument();
    expect(createAccommodation).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Case 14c: `paidAt` is the SOLE "is this paid" signal (CONTEXT.md "Paid").
  // A legacy cost with a paid amount but no paid date is NOT paid, and must
  // open with the box unticked — ticking it (and thus requiring the schema's
  // "Enter what you paid" gate) is now something the user does explicitly.
  // -------------------------------------------------------------------------
  it("does not open with the Paid box ticked when editing a legacy cost that has an amount but no paid date", () => {
    const legacyPaidCost: CostRow[] = [
      {
        id: "c-1",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 25000,
        paidMinor: 25000,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
    ];

    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
        costs={legacyPaidCost}
        homeCurrency="AUD"
      />,
    );

    expect(screen.getByRole("checkbox", { name: /paid/i })).not.toBeChecked();
    expect(screen.queryByRole("textbox", { name: /you paid amount/i })).not.toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Case 14d: resaving a legacy amount-only cost untouched leaves it unpaid
  // and must not clear the paid amount — paidMinor is omitted (undefined),
  // never resent or nulled, so the existing amount survives as history for
  // whenever the user does tick Paid (review round 2 — Important 2 origin:
  // don't fabricate a date the user never saw into a financial record).
  // -------------------------------------------------------------------------
  it("saving a legacy amount-only cost without touching payment fields leaves it unpaid and does not clear the amount", async () => {
    const user = userEvent.setup();
    const legacyPaidCost: CostRow[] = [
      {
        id: "c-1",
        ownerType: "ACCOMMODATION",
        ownerId: "acc-1",
        costMinor: 25000,
        paidMinor: 25000,
        currency: "EUR",
        rateToHome: 0.6,
        paidAt: null,
        dueDate: null,
        settlement: "BEFORE",
        label: null,
        category: null,
      },
    ];

    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={existingAccommodation}
        costs={legacyPaidCost}
        homeCurrency="AUD"
      />,
    );

    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(updateAccommodation).toHaveBeenCalledWith(
      "acc-1",
      expect.objectContaining({
        paidMinor: undefined,
        paidAt: null, // an edit's empty paid date is a clear (toPatch, ADR 0075)
      }),
    );
  });

  // -------------------------------------------------------------------------
  // Case 16: currency defaults to homeCurrency prop
  // -------------------------------------------------------------------------
  it("currency defaults to the homeCurrency prop when no existing cost", () => {
    render(<AccommodationFormDialog {...baseProps} homeCurrency="GBP" />);
    // The currency select should show GBP as the selected value
    expect(screen.getByRole("combobox", { name: /currency/i })).toHaveTextContent("GBP");
  });

  it("pairs You paid with Date paid in the wide form (spec 2026-10-05 §D)", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);
    await user.type(screen.getByRole("textbox", { name: /^cost amount$/i }), "100");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    const paidPair = screen.getByRole("textbox", { name: /you paid amount/i }).closest("[data-pair='paid']");
    expect(paidPair).toContainElement(screen.getByLabelText(/date paid/i));
  });
});

describe("dirty guard (spec 2026-10-06 §M)", () => {
  it("asks before discarding typed changes on Escape", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<AccommodationFormDialog {...baseProps} onOpenChange={onOpenChange} />);
    await user.type(screen.getByLabelText(/accommodation name/i), "Colosseum");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
  });

  it("an untouched form still closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(<AccommodationFormDialog {...baseProps} onOpenChange={onOpenChange} />);
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("AccommodationFormDialog: Proposal mode (Booking import)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("confirms the seeded stay through the override", async () => {
    const user = userEvent.setup();
    const onSubmitOverride = vi.fn().mockResolvedValue({ success: true });
    render(
      <AccommodationFormDialog
        stopId="proposed:s1" stopDateRange={{ arriveDate: "2026-12-02", departDate: "2026-12-15" }} open onOpenChange={vi.fn()}
        initialValues={{ stopId: "proposed:s1", name: "Casa do Rio Lisboa", checkIn: "2026-12-02", checkOut: "2026-12-08", checkInTime: "15:00", confirmation: "CDR-55821" }}
        onSubmitOverride={onSubmitOverride}
      />,
    );
    expect(screen.getByDisplayValue("Casa do Rio Lisboa")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onSubmitOverride).toHaveBeenCalledWith(expect.objectContaining({ stopId: "proposed:s1", name: "Casa do Rio Lisboa", checkIn: "2026-12-02", checkOut: "2026-12-08", checkInTime: "15:00", confirmation: "CDR-55821" }));
    expect(createAccommodation).not.toHaveBeenCalled();
  });

  it("shows the preview and reports drafts", async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();
    render(
      <AccommodationFormDialog
        {...baseProps}
        initialValues={{ stopId: "stop-1", name: "Casa", checkIn: "2026-07-10", checkOut: "2026-07-12", costMinor: 30_000, currency: "EUR" }}
        onDraftChange={onDraftChange}
        onSubmitOverride={vi.fn()}
        preview={<div>preview card</div>}
      />,
    );
    expect(screen.getByTestId("proposal-preview")).toHaveTextContent("preview card");
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Casa", costMinor: 30_000, currency: "EUR" }));
    await user.type(screen.getByDisplayValue("Casa"), " Nova");
    expect(onDraftChange).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Casa Nova" }));
  });
});

describe("AccommodationFormDialog: Booking state (spec 2026-10-17 R2)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("a stay with no confirmation is To book", () => {
    render(<AccommodationFormDialog {...baseProps} />);
    expect(screen.getByRole("radio", { name: "To book" })).toHaveAttribute("data-state", "on");
  });

  it("a Proposal opens Booked and confirms Booked", async () => {
    const user = userEvent.setup();
    const onSubmitOverride = vi.fn().mockResolvedValue({ success: true });
    render(
      <AccommodationFormDialog
        {...baseProps}
        initialValues={{ stopId: "stop-1", name: "Casa do Rio", checkIn: "2026-07-10", checkOut: "2026-07-13", bookingState: "BOOKED" }}
        onSubmitOverride={onSubmitOverride}
      />,
    );
    expect(screen.getByRole("radio", { name: "Booked" })).toHaveAttribute("data-state", "on");
    await user.click(screen.getByRole("button", { name: /confirm/i }));
    expect(onSubmitOverride).toHaveBeenCalledWith(expect.objectContaining({ bookingState: "BOOKED" }));
  });

  it("choosing No booking needed (a stay with friends) is sent as a choice", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} />);
    await user.click(screen.getByRole("radio", { name: "No booking needed" }));
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(updateAccommodation).toHaveBeenCalledWith("acc-1", expect.objectContaining({ bookingState: "NONE", bookBy: null }));
  });

  it("an un-chosen To book stay with a date, given its confirmation, previews Booked and sends bookBy null", async () => {
    const user = userEvent.setup();
    render(
      <AccommodationFormDialog
        {...baseProps}
        accommodation={{ ...existingAccommodation, confirmation: null, bookingState: "TO_BOOK", bookingStateSet: false, bookBy: "2027-05-01" }}
      />,
    );
    await user.type(screen.getByLabelText("Booking confirmation"), "HX-1");
    expect(screen.getByRole("radio", { name: "Booked" })).toHaveAttribute("data-state", "on");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(updateAccommodation).toHaveBeenCalledWith("acc-1", expect.objectContaining({ confirmation: "HX-1", bookBy: null }));
    expect(vi.mocked(updateAccommodation).mock.calls[0][1].bookingState).toBeUndefined();
  });
});


describe("AccommodationFormDialog address search", () => {
  const HILTON = { placeId: "ChIJHilton", mainText: "Hilton Garden Inn", secondaryText: "Austin", lat: 30.27, lng: -97.74, formattedAddress: "500 Congress Ave, Austin, TX" };
  const address = () => screen.getByRole("combobox", { name: "Address" });

  async function pickHilton() {
    await userEvent.type(address(), "Hilt");
    await screen.findAllByRole("option");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(address()).toHaveValue("500 Congress Ave, Austin, TX"));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mock.reset();
    mock.places.predictions = [HILTON];
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "k");
  });
  afterEach(() => vi.unstubAllEnvs());

  async function fillAndSave() {
    await userEvent.type(screen.getByPlaceholderText(/hilton garden inn/i), "My Hotel");
    await userEvent.click(screen.getByRole("button", { name: /add accommodation/i }));
  }

  it("picking a venue fills the address and sends placeId, lat, lng", async () => {
    render(<AccommodationFormDialog {...baseProps} />);
    await pickHilton();
    await fillAndSave();
    expect(createAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({ address: "500 Congress Ave, Austin, TX", placeId: "ChIJHilton", lat: 30.27, lng: -97.74 }),
      undefined,
    );
  });

  it("typing after a pick drops the place and sends the text only", async () => {
    render(<AccommodationFormDialog {...baseProps} />);
    await pickHilton();
    await userEvent.type(address(), "x");
    await fillAndSave();
    const input = vi.mocked(createAccommodation).mock.calls[0][0];
    expect(input.address).toBe("500 Congress Ave, Austin, TXx");
    expect(input.placeId).toBeUndefined();
    expect(input.lat).toBeUndefined();
  });

  it("keyless, the address is a plain field and saves as text", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY", "");
    render(<AccommodationFormDialog {...baseProps} />);
    expect(screen.queryByRole("combobox", { name: "Address" })).toBeNull();
    await userEvent.type(screen.getByRole("textbox", { name: "Address" }), "123 Main St");
    await fillAndSave();
    const input = vi.mocked(createAccommodation).mock.calls[0][0];
    expect(input.address).toBe("123 Main St");
    expect(input.placeId).toBeUndefined();
  });
});

describe("AccommodationFormDialog: No ticket or file needed tick box", () => {
  beforeEach(() => vi.clearAllMocks());
  const booked = { ...existingAccommodation, bookingState: "BOOKED" as const, bookingStateSet: true };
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
    render(<AccommodationFormDialog {...baseProps} accommodation={{ ...booked, nothingToAttach: true }} />);
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("is absent on a What-if (Fork) plan, where it could only fail", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={booked} forkId="fork-1" />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
  });

  it("hides while the form's state is To book, and is never on a new thing", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AccommodationFormDialog {...baseProps} accommodation={booked} />);
    await user.click(screen.getByRole("radio", { name: "To book" }));
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
    unmount();
    render(<AccommodationFormDialog {...baseProps} />);
    await user.click(screen.getByRole("radio", { name: "Booked" }));
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
  });

  it("toggling saves through its own action and is not part of the form's patch", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} accommodation={booked} />);
    await user.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    await waitFor(() => expect(setNothingToAttach).toHaveBeenCalledWith("ACCOMMODATION", booked.id, true));
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(vi.mocked(updateAccommodation).mock.calls.at(-1)!.some((a) => JSON.stringify(a).includes("nothingToAttach"))).toBe(false);
  });

  it("keeps a toggled value when the state is flipped away from Booked and back", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} accommodation={booked} />);
    await user.click(screen.getByRole("checkbox", { name: "No ticket or file needed" }));
    await waitFor(() => expect(setNothingToAttach).toHaveBeenCalled());
    await user.click(screen.getByRole("radio", { name: "To book" }));
    await user.click(screen.getByRole("radio", { name: "Booked" }));
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("is absent on a Booked thing that already has a file", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={booked} attachments={[file]} />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
  });

  it("stays on a Booked thing with a file once ticked, so it can be unticked", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={{ ...booked, nothingToAttach: true }} attachments={[file]} />);
    expect(screen.getByRole("checkbox", { name: "No ticket or file needed" })).toBeChecked();
  });

  it("is absent on a thing that is To book, and there is no switch", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={{ ...booked, bookingState: "TO_BOOK" as const }} />);
    expect(screen.queryByRole("checkbox", { name: "No ticket or file needed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("AccommodationFormDialog: Cost and More fold (Task 12)", () => {
  beforeEach(() => vi.clearAllMocks());

  const audCost: CostRow[] = [
    { id: "c-1", ownerType: "ACCOMMODATION", ownerId: "acc-1", costMinor: 25000, paidMinor: 25000, currency: "AUD", rateToHome: 1, paidAt: new Date("2026-07-02"), dueDate: null, settlement: "BEFORE", label: null, category: null },
  ];
  const section = (name: string) => screen.getByRole("group", { name }) as HTMLDetailsElement;

  it("Cost then More close the form, each across both columns", () => {
    render(<AccommodationFormDialog {...baseProps} />);
    const titles = [...document.querySelectorAll("[data-slot='form-section']")].map((s) => s.querySelector("summary span")!.textContent);
    expect(titles).toEqual(["Cost", "More"]);
    expect(section("Cost").className).toContain("sm:col-span-2");
    expect(section("More").className).toContain("sm:col-span-2");
  });

  it("More folds Notes and Attachments", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} tripId="trip-1" />);
    const more = section("More");
    expect(more.open).toBe(false);
    expect(within(more).getByLabelText("Notes")).toHaveValue("Breakfast included");
    expect(within(more).getByText("Attachments")).toBeInTheDocument();
  });

  it("a new stay opens with Cost open; an edit with no cost keeps it folded", () => {
    const { unmount } = render(<AccommodationFormDialog {...baseProps} />);
    expect(section("Cost").open).toBe(true);
    unmount();
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} />);
    expect(section("Cost").open).toBe(false);
  });

  it("a thing with two costs shows no Cost section", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} homeCurrency="AUD" costs={[audCost[0], { ...audCost[0], id: "cost-2" }]} />);
    expect(screen.queryByRole("group", { name: "Cost" })).toBeNull();
  });

  it("an empty error list on a More field does not open More", async () => {
    vi.mocked(updateAccommodation).mockResolvedValueOnce({ success: false, errors: { notes: [], _: ["Something went wrong."] } });
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} />);
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
    expect(section("More").open).toBe(false);
  });

  it("a saved cost starts folded, summarised as its amount and whether it is paid", () => {
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} costs={audCost} homeCurrency="AUD" />);
    expect(section("Cost").open).toBe(false);
    expect(section("Cost").querySelector("summary")).toHaveTextContent("Cost$250.00 · paid");
  });

  it("a submit that returns a cost error opens Cost, and one on Notes opens More", async () => {
    vi.mocked(updateAccommodation).mockResolvedValueOnce({ success: false, errors: { paidMinor: ["Enter what you paid"], notes: ["Too long."] } });
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} costs={audCost} homeCurrency="AUD" />);
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(section("Cost").open).toBe(true));
    expect(section("More").open).toBe(true);
  });
});

describe("AccommodationFormDialog: the sections never change what a save sends (Task 12)", () => {
  beforeEach(() => vi.clearAllMocks());

  const oneCost: CostRow[] = [
    { id: "c-1", ownerType: "ACCOMMODATION", ownerId: "acc-1", costMinor: 25000, paidMinor: 25000, currency: "EUR", rateToHome: 0.6, paidAt: new Date("2026-07-02"), dueDate: null, settlement: "BEFORE", label: null, category: null },
  ];

  it("a filled new stay sends exactly what it sent before", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} homeCurrency="AUD" />);
    await user.type(screen.getByLabelText(/accommodation name/i), "Hotel Roma");
    await user.type(screen.getByLabelText("Booking confirmation"), "HR-1");
    await user.type(screen.getByLabelText("Notes"), "Late check-in");
    await user.type(screen.getByRole("textbox", { name: /^cost amount$/i }), "300.00");
    await user.click(screen.getByRole("button", { name: /add accommodation/i }));
    expect(vi.mocked(createAccommodation).mock.calls[0]).toMatchInlineSnapshot(`
      [
        {
          "address": undefined,
          "checkIn": "2026-07-10",
          "checkOut": "2026-07-15",
          "confirmation": "HR-1",
          "costMinor": 30000,
          "currency": "AUD",
          "name": "Hotel Roma",
          "notes": "Late check-in",
          "paidAt": undefined,
          "paidMinor": undefined,
          "settlement": "BEFORE",
          "stopId": "stop-1",
        },
        undefined,
      ]
    `);
  });

  it("an untouched edit with a paid cost sends exactly what it sent before", async () => {
    const user = userEvent.setup();
    render(<AccommodationFormDialog {...baseProps} accommodation={existingAccommodation} costs={oneCost} homeCurrency="AUD" />);
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(vi.mocked(updateAccommodation).mock.calls[0]).toMatchInlineSnapshot(`
      [
        "acc-1",
        {
          "address": "123 Main St",
          "bookBy": null,
          "checkIn": "2026-07-10",
          "checkInTime": null,
          "checkOut": "2026-07-13",
          "checkOutTime": null,
          "confirmation": "HGI-ABC",
          "costMinor": 25000,
          "currency": "EUR",
          "name": "Hilton Garden Inn",
          "notes": "Breakfast included",
          "paidAt": "2026-07-02",
          "paidMinor": 25000,
          "settlement": "BEFORE",
          "stopId": "stop-1",
        },
      ]
    `);
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { TripCurrenciesProvider } from "@/components/money/trip-currencies-context";

vi.mock("@/server/actions/costs", () => ({
  createCost: vi.fn().mockResolvedValue({ success: true }),
  updateCost: vi.fn().mockResolvedValue({ success: true }),
  deleteCost: vi.fn().mockResolvedValue({ success: true }),
}));
import { createCost, updateCost } from "@/server/actions/costs";

import { OFFLINE_MESSAGE } from "@/components/ui/failure-message";
import { OtherCostFormDialog } from "./other-cost-editor";
import type { CostRow } from "@/server/actions/costs";
import { todayLocalISO } from "@/lib/dates";

const baseProps = {
  tripId: "trip-1",
  homeCurrency: "AUD",
  open: true,
  onOpenChange: () => {},
};

const sampleCost: CostRow = {
  id: "cost-1",
  costMinor: 1250,
  paidMinor: null,
  currency: "AUD",
  rateToHome: 1,
  paidAt: null,
  dueDate: null,
  settlement: "BEFORE",
  ownerType: "OTHER",
  ownerId: null,
  label: "Travel insurance",
  category: "Insurance",
};

/** Create mode, or edit mode with `cost` — the form behaviour the old list's dialogs had. */
function renderForm(cost?: CostRow) {
  return render(<OtherCostFormDialog {...baseProps} cost={cost} />);
}

function goOffline() {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
}
afterEach(() => {
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("OtherCostFormDialog form behaviour", () => {
  beforeEach(() => vi.clearAllMocks());


  it("hides the paid amount until Paid is ticked", async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByLabelText(/cost amount/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/you paid amount/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/cost amount/i), "42.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));

    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("42.00");
  });

  it("add flow: choosing Paid on the trip creates the Other cost with settlement ON_TRIP", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "City tax");
    await user.type(screen.getByLabelText(/cost amount/i), "12.50");
    expect(screen.getByRole("radio", { name: "Paid before you go" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "Paid on the trip" }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 1250, ownerType: "OTHER", settlement: "ON_TRIP" }),
    );
  });

  it("hides the Due date for an On the trip cost and sends none", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "City tax");
    await user.type(screen.getByLabelText(/cost amount/i), "12.50");
    await user.type(screen.getByLabelText(/due date/i), "2026-11-20");
    await user.click(screen.getByRole("radio", { name: "Paid on the trip" }));
    expect(screen.queryByLabelText(/due date/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith("trip-1", expect.not.objectContaining({ dueDate: expect.anything() }));
  });

  it("add flow: cost only -> createCost called with costMinor: 1250 and paidMinor: undefined", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Test cost");
    await user.type(screen.getByLabelText(/cost amount/i), "12.50");
    // Leave Paid unticked.
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        costMinor: 1250,
        paidMinor: undefined,
        paidAt: undefined,
        currency: "AUD",
        ownerType: "OTHER",
      }),
    );
  });

  it("ticking Paid pre-fills the paid amount from the cost, and both parse to minor units in createCost payload", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Test cost");
    await user.type(screen.getByLabelText(/cost amount/i), "50.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));

    // Pre-filled from the cost amount (ADR 0037 — one tick for "cost what I thought").
    const paidInput = screen.getByLabelText(/you paid amount/i);
    expect(paidInput).toHaveValue("50.00");
    await user.clear(paidInput);
    await user.type(paidInput, "48.75");

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 5000, paidMinor: 4875, currency: "AUD" }),
    );
  });

  it("a blank cost amount is refused with a field error, never sent as 0", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Test cost");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).not.toHaveBeenCalled();
    expect(await screen.findByText("Enter the cost")).toBeInTheDocument();
  });

  // Trap: gate on parse validity, never string presence (lib/money/money.ts —
  // parseAmountToMinor returns null for non-empty-but-unparseable input).
  it("an unparseable paid amount (pasted currency symbol) is refused with Enter what you paid, never saved unpaid", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Test cost");
    await user.type(screen.getByLabelText(/cost amount/i), "100");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));

    const paidInput = screen.getByLabelText(/you paid amount/i);
    await user.clear(paidInput);
    await user.type(paidInput, "$150.00");

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("Enter what you paid")).toBeInTheDocument();
    expect(createCost).not.toHaveBeenCalled();
  });

  // Trap: zero is a legal paid amount — must not be dropped as falsy.
  it("a genuine 0 paid amount is sent as 0, not dropped as falsy", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Test cost");
    await user.type(screen.getByLabelText(/cost amount/i), "10.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));

    const paidInput = screen.getByLabelText(/you paid amount/i);
    await user.clear(paidInput);
    await user.type(paidInput, "0");

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(createCost).toHaveBeenCalledWith("trip-1", expect.objectContaining({ paidMinor: 0 }));
  });

  it("editing an existing cost prefills from costMinor (1250 -> '12.50') and calls updateCost", async () => {
    const user = userEvent.setup();
    renderForm(sampleCost);

    expect(screen.getByLabelText(/cost amount/i)).toHaveValue("12.50");

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalledWith(
      "cost-1",
      expect.objectContaining({ costMinor: 1250, currency: "AUD", ownerType: "OTHER" }),
    );
  });

  it("editing keeps an On the trip cost On the trip (the Settlement is not reset to BEFORE)", async () => {
    const user = userEvent.setup();
    renderForm({ ...sampleCost, settlement: "ON_TRIP" });
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateCost).toHaveBeenCalledWith("cost-1", expect.objectContaining({ settlement: "ON_TRIP" }));
  });

  // Trap: a legacy row with a paid amount but no paid date must open with
  // Paid unticked, and resaving untouched must not invent a date.
  it("editing a legacy cost (paid amount, no paid date) opens with Paid unticked, and resaving leaves it unpaid without clearing the amount", async () => {
    // `paidAt` is the sole "is this paid" signal (CONTEXT.md "Paid").
    const user = userEvent.setup();
    renderForm({ ...sampleCost, paidMinor: 1250, paidAt: null });

    expect(screen.getByRole("checkbox", { name: /paid/i })).not.toBeChecked();
    expect(screen.queryByLabelText(/you paid amount/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /save/i }));

    // paidMinor is omitted (undefined), never resent or nulled, so the
    // existing amount survives as history for whenever Paid is ticked; the
    // unpaid state is said as paidAt: null (PATCH, ADR 0075).
    expect(updateCost).toHaveBeenCalledWith(
      "cost-1",
      expect.objectContaining({ costMinor: 1250, paidMinor: undefined, paidAt: null }),
    );
  });

  it("shows a Due date input while editing an unpaid cost", () => {
    renderForm(sampleCost);
    expect(screen.getByLabelText(/due date/i)).toBeInTheDocument();
  });

  it("does not show a Due date input while editing a paid cost", () => {
    renderForm({ ...sampleCost, paidMinor: 1250, paidAt: new Date("2026-06-04") });
    expect(screen.queryByLabelText(/due date/i)).not.toBeInTheDocument();
  });

  it("saves a due date entered on an unpaid cost", async () => {
    const user = userEvent.setup();
    renderForm(sampleCost);

    await user.type(screen.getByLabelText(/due date/i), "2026-11-20");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalledWith("cost-1", expect.objectContaining({ dueDate: "2026-11-20" }));
  });

  it("an edit that un-ticks Paid sends paidAt: null, and a cleared Due date sends dueDate: null (PATCH: undefined would keep them)", async () => {
    // The Category Select offers no "none" item, so an empty Category is
    // rendered from a row without one; its save says category: null too.
    const user = userEvent.setup();
    renderForm({ ...sampleCost, category: null, paidMinor: 1250, paidAt: new Date("2026-06-04T00:00:00Z") });

    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalledWith("cost-1", expect.objectContaining({ paidAt: null, dueDate: null, category: null }));
  });
});

describe("OtherCostFormDialog Travelling defaults (spec 2026-10-06 §K)", () => {
  beforeEach(() => vi.clearAllMocks());
  const travelling = { currency: "EUR", settlement: "ON_TRIP" as const, paidToday: true };

  it("opens paid today, On the trip, in today's Stop currency — a spend is three taps", async () => {
    const user = userEvent.setup();
    render(<OtherCostFormDialog {...baseProps} defaults={travelling} />);
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Gelato");
    await user.type(screen.getByLabelText(/cost amount/i), "4.50");
    expect(screen.getByRole("radio", { name: "Paid on the trip" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: /paid/i })).toBeChecked();
    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("4.50");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 450, paidMinor: 450, currency: "EUR", paidAt: todayLocalISO(), settlement: "ON_TRIP" }),
    );
  });

  it("a blank Description while Travelling saves the Category as the Description", async () => {
    const user = userEvent.setup();
    render(<OtherCostFormDialog {...baseProps} defaults={travelling} />);
    await user.click(screen.getByText("Choose a category").closest("button")!);
    await user.click(await screen.findByRole("option", { name: "Food & Drink" }));
    await user.type(screen.getByLabelText(/cost amount/i), "4.50");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith("trip-1", expect.objectContaining({ label: "Food & Drink", category: "Food & Drink" }));
  });

  it("every default stays editable", async () => {
    const user = userEvent.setup();
    render(<OtherCostFormDialog {...baseProps} defaults={travelling} />);
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Museum pass");
    await user.type(screen.getByLabelText(/cost amount/i), "30.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("radio", { name: "Paid before you go" }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 3000, paidMinor: undefined, paidAt: undefined, settlement: "BEFORE" }),
    );
  });

  it("an edited paid amount stops following the cost", async () => {
    const user = userEvent.setup();
    render(<OtherCostFormDialog {...baseProps} defaults={travelling} />);
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Dinner");
    await user.type(screen.getByLabelText(/cost amount/i), "50");
    const paid = screen.getByLabelText(/you paid amount/i);
    await user.clear(paid);
    await user.type(paid, "45");
    await user.type(screen.getByLabelText(/cost amount/i), "0");
    expect(paid).toHaveValue("45");
  });
});

describe("OtherCostFormDialog offline (trip-proofing B4)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("add keeps the typed amount and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(createCost).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderForm();
    const amount = screen.getByLabelText(/cost amount/i);
    await user.clear(amount);
    await user.type(amount, "12.50");
    goOffline();
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText(/cost amount/i)).toHaveValue("12.50");
  });

  it("edit keeps the typed amount and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(updateCost).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderForm(sampleCost);
    const amount = screen.getByLabelText(/cost amount/i);
    await user.clear(amount);
    await user.type(amount, "99.00");
    goOffline();
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText(/cost amount/i)).toHaveValue("99.00");
  });
});

describe("OtherCostFormDialog: Cancel", () => {
  it("is an outline button", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Cancel" }).className).not.toContain("border-transparent");
  });
});

describe("OtherCostFormDialog: titles", () => {
  it("titles add and edit in Title Case", () => {
    const { unmount } = renderForm();
    expect(screen.getByRole("heading", { name: "Add a Cost" })).toBeInTheDocument();
    unmount();
    renderForm(sampleCost);
    expect(screen.getByRole("heading", { name: "Edit Cost" })).toBeInTheDocument();
  });
});

describe("OtherCostFormDialog: cover", () => {
  it("passes cover through to its sheet", () => {
    render(<OtherCostFormDialog {...baseProps} cost={sampleCost} cover="always" />);
    expect(screen.getByRole("dialog").className.split(/\s+/)).toContain("max-sm:min-h-[90dvh]");
  });
});

describe("OtherCostFormDialog: the paid currency (spec 2026-11-26 §2)", () => {
  beforeEach(() => vi.clearAllMocks());

  const inTrip = (ui: React.ReactElement) => (
    <TripCurrenciesProvider homeCurrency="AUD" currencies={["AUD", "EUR", "JPY"]}>{ui}</TripCurrenciesProvider>
  );
  const updateInput = () => (updateCost as ReturnType<typeof vi.fn>).mock.calls[0][1];
  const paidAt = new Date("2026-10-01T00:00:00Z");

  it("Cost offers the trip's currencies and More currencies", async () => {
    const user = userEvent.setup();
    render(inTrip(<OtherCostFormDialog {...baseProps} />));
    await user.click(screen.getByRole("combobox", { name: "Currency" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["AUD", "EUR", "JPY", "More currencies"]);
  });

  it("You paid is plain text when the Cost is in Home", async () => {
    const user = userEvent.setup();
    render(inTrip(<OtherCostFormDialog {...baseProps} />));
    await user.type(screen.getByLabelText(/cost amount/i), "42.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    expect(screen.queryByRole("combobox", { name: "You paid currency" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "You paid currency" })).toHaveTextContent("AUD");
  });

  it("saving a Cost paid in Home sends paidCurrency", async () => {
    const user = userEvent.setup();
    render(inTrip(<OtherCostFormDialog {...baseProps} />));
    await user.type(screen.getByPlaceholderText(/travel insurance/i), "Ryokan");
    await user.type(screen.getByLabelText(/cost amount/i), "12000");
    await user.click(screen.getByRole("combobox", { name: "Currency" }));
    await user.click(screen.getByRole("option", { name: "JPY" }));
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("12000");
    await user.click(screen.getByRole("combobox", { name: "You paid currency" }));
    await user.click(screen.getByRole("option", { name: "AUD" }));
    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Currency" })).toHaveTextContent("JPY");
    await user.type(screen.getByLabelText(/you paid amount/i), "150.50");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 12000, currency: "JPY", paidMinor: 15050, paidCurrency: "AUD" }),
    );
  });

  it("a paid-today amount stops following the cost once You paid's currency changes", async () => {
    const user = userEvent.setup();
    render(inTrip(<OtherCostFormDialog {...baseProps} defaults={{ currency: "EUR", settlement: "ON_TRIP", paidToday: true }} />));
    await user.type(screen.getByLabelText(/cost amount/i), "4.50");
    await user.click(screen.getByRole("combobox", { name: "You paid currency" }));
    await user.click(screen.getByRole("option", { name: "AUD" }));
    await user.type(screen.getByLabelText(/you paid amount/i), "7.40");
    await user.type(screen.getByLabelText(/cost amount/i), "0");
    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("7.40");
  });

  it("a Cost left in an old Home currency opens with that currency offered and saves unchanged", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "GBP", paidAt };
    render(inTrip(<OtherCostFormDialog {...baseProps} cost={row} />));
    expect(screen.getByRole("combobox", { name: "You paid currency" })).toHaveTextContent("GBP");
    expect(screen.getByLabelText(/you paid amount/i)).toHaveValue("905.12");
    await user.click(screen.getByRole("combobox", { name: "You paid currency" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["EUR", "AUD", "GBP"]);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toEqual(expect.objectContaining({ costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "GBP" }));
  });

  it("an existing Cost opened and saved untouched submits exactly what it did before", async () => {
    const user = userEvent.setup();
    const paid: CostRow = { ...sampleCost, costMinor: 12000, currency: "JPY", paidMinor: 11500, paidCurrency: null, paidAt };
    const { unmount } = render(inTrip(<OtherCostFormDialog {...baseProps} cost={paid} />));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 12000, currency: "JPY", paidMinor: 11500, paidAt: "2026-10-01", settlement: "BEFORE",
      ownerType: "OTHER", label: "Travel insurance", category: "Insurance", dueDate: null,
    });
    unmount();
    vi.clearAllMocks();

    render(inTrip(<OtherCostFormDialog {...baseProps} cost={sampleCost} />));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 1250, currency: "AUD", paidMinor: undefined, paidAt: null, settlement: "BEFORE",
      ownerType: "OTHER", label: "Travel insurance", category: "Insurance", dueDate: null,
    });
  });

  it("a Cost stored as paid in Home, opened and unticked, sends no paid currency", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "AUD", paidAt };
    render(inTrip(<OtherCostFormDialog {...baseProps} cost={row} />));
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 55000, currency: "EUR", paidMinor: undefined, paidAt: null, settlement: "BEFORE",
      ownerType: "OTHER", label: "Travel insurance", category: "Insurance", dueDate: null,
    });
  });

  it("a Home-currency Cost with no stored paid currency, moved to another currency, sends no paid currency", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 5000, currency: "AUD", paidMinor: 5000, paidCurrency: null, paidAt };
    render(inTrip(<OtherCostFormDialog {...baseProps} cost={row} />));
    await user.click(screen.getByRole("combobox", { name: "Currency" }));
    await user.click(screen.getByRole("option", { name: "EUR" }));
    expect(screen.getByRole("combobox", { name: "You paid currency" })).toHaveTextContent("EUR");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 5000, currency: "EUR", paidMinor: 5000, paidAt: "2026-10-01", settlement: "BEFORE",
      ownerType: "OTHER", label: "Travel insurance", category: "Insurance", dueDate: null,
    });
  });
});

describe("OtherCostFormDialog: closing with changes", () => {
  const open = (onOpenChange = vi.fn()) => {
    render(<OtherCostFormDialog {...baseProps} cost={sampleCost} onOpenChange={onOpenChange} />);
    return onOpenChange;
  };

  it("closes on Escape with no prompt when nothing was touched", async () => {
    const user = userEvent.setup();
    const onOpenChange = open();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once a field has changed", async () => {
    const user = userEvent.setup();
    const onOpenChange = open();
    await user.type(screen.getByLabelText(/description/i), "x");
    await user.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancel closes without asking even with a change", async () => {
    const user = userEvent.setup();
    const onOpenChange = open();
    await user.type(screen.getByLabelText(/description/i), "x");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});

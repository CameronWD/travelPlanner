import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as React from "react";
import { act } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/costs", () => ({
  createCost: vi.fn().mockResolvedValue({ success: true }),
  updateCost: vi.fn().mockResolvedValue({ success: true }),
  deleteCost: vi.fn().mockResolvedValue({ success: true }),
}));
import { createCost, updateCost, deleteCost } from "@/server/actions/costs";

vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));
import { toast } from "@/components/ui/use-toast";

import { todayLocalISO } from "@/lib/dates";
import { CostEditor, OwnedCostFormDialog } from "./cost-editor";
import { OFFLINE_MESSAGE } from "@/components/ui/failure-message";
import { TripCurrenciesProvider } from "@/components/money/trip-currencies-context";

function goOffline() {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
}
afterEach(() => {
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

import type { CostRow } from "@/server/actions/costs";

const baseProps = {
  tripId: "trip-1",
  ownerType: "TRANSPORT" as const,
  ownerId: "owner-1",
  costs: [] as CostRow[],
  homeCurrency: "AUD",
  defaultCurrency: "AUD",
};

const sampleCost: CostRow = {
  id: "cost-1",
  costMinor: 5000,
  paidMinor: null,
  currency: "AUD",
  rateToHome: 1,
  paidAt: null,
  ownerType: "TRANSPORT",
  ownerId: "owner-1",
  label: null,
  category: null,
  dueDate: null,
  settlement: "BEFORE",
};

const labeledCost: CostRow = {
  id: "cost-2",
  costMinor: 3500,
  paidMinor: null,
  currency: "AUD",
  rateToHome: 1,
  paidAt: null,
  ownerType: "TRANSPORT",
  ownerId: "owner-1",
  label: "Train ticket",
  category: null,
  dueDate: null,
  settlement: "BEFORE",
};

describe("CostEditor", () => {
  beforeEach(() => vi.clearAllMocks());

  it("add flow: cost only -> createCost called with costMinor: 1250 and paidMinor: undefined", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);

    // Open the add dialog
    await user.click(screen.getByRole("button", { name: /add cost/i }));

    // Type in the cost amount field
    const estimatedInput = screen.getByLabelText("Cost amount");
    await user.clear(estimatedInput);
    await user.type(estimatedInput, "12.50");

    // Submit the form
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        costMinor: 1250,
        paidMinor: undefined,
        currency: "AUD",
      }),
      undefined,
    );
  });

  it("add flow: choosing Paid on the trip sends settlement ON_TRIP; the default is BEFORE", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "12.50");
    expect(screen.getByRole("radio", { name: "Paid before you go" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "Paid on the trip" }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 1250, settlement: "ON_TRIP" }),
      undefined,
    );
  });

  it("hides the Due date for an On the trip cost and sends none", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "12.50");
    await user.type(screen.getByLabelText(/due date/i), "2026-11-20");
    await user.click(screen.getByRole("radio", { name: "Paid on the trip" }));
    expect(screen.queryByLabelText(/due date/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.not.objectContaining({ dueDate: expect.anything() }),
      undefined,
    );
  });

  it("edit flow: an On the trip cost opens as On the trip and keeps it on save", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[{ ...sampleCost, settlement: "ON_TRIP" }]} />);
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    expect(screen.getByRole("radio", { name: "Paid on the trip" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateCost).toHaveBeenCalledWith("cost-1", expect.objectContaining({ settlement: "ON_TRIP" }));
  });

  it("typing both cost and paid amounts produces both as minor units in createCost payload", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add cost/i }));

    const estimatedInput = screen.getByLabelText("Cost amount");
    await user.clear(estimatedInput);
    await user.type(estimatedInput, "50.00");

    // The paid amount field is hidden until Paid is ticked (ADR 0037).
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));

    const actualInput = screen.getByLabelText("You paid amount");
    await user.clear(actualInput);
    await user.type(actualInput, "48.75");

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        costMinor: 5000,
        paidMinor: 4875,
      }),
      undefined,
    );
  });

  it("ticking Paid pre-fills You paid with the cost amount and Date paid with today", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "50.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    expect(screen.getByLabelText("You paid amount")).toHaveValue("50.00");
    expect(screen.getByLabelText("Date paid")).toHaveValue(todayLocalISO());
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 5000, paidMinor: 5000, paidAt: todayLocalISO() }),
      undefined,
    );
  });

  it("Paid ticked with a blank paid amount is refused with Enter what you paid, never saved unpaid", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "50.00");
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.clear(screen.getByLabelText("You paid amount"));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(await screen.findByText("Enter what you paid")).toBeInTheDocument();
    expect(createCost).not.toHaveBeenCalled();
  });

  it("editing a legacy paid cost with no paid amount opens paid with the cost as its paid amount and resaves it paid", async () => {
    const user = userEvent.setup();
    const legacy: CostRow = { ...sampleCost, paidAt: new Date("2026-10-01T00:00:00Z") };
    render(<CostEditor {...baseProps} costs={[legacy]} />);
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    expect(screen.getByRole("checkbox", { name: /paid/i })).toBeChecked();
    expect(screen.getByLabelText("You paid amount")).toHaveValue("50.00");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateCost).toHaveBeenCalledWith("cost-1", expect.objectContaining({ paidMinor: 5000, paidAt: "2026-10-01" }));
  });

  it("deleting a cost shows a dialog with the cost label and calls deleteCost on confirm", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[labeledCost]} />);

    await user.click(screen.getByRole("button", { name: /delete cost/i }));

    // Dialog appears with the cost label
    expect(await screen.findByText(/Train ticket/)).toBeInTheDocument();

    // Click the Delete button
    const deleteBtn = screen.getByRole("button", { name: "Delete" });
    await user.click(deleteBtn);

    expect(deleteCost).toHaveBeenCalledWith("cost-2");
  });

  it("editing an existing cost opens a prefilled edit dialog and calls updateCost", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[sampleCost]} />);

    // Click the edit (pencil) button on the existing cost row
    await user.click(screen.getByRole("button", { name: /edit cost/i }));

    // The cost field should be prefilled from sampleCost.costMinor = 5000 -> "50.00"
    const estimatedInput = screen.getByLabelText("Cost amount");
    expect(estimatedInput).toHaveValue("50.00");

    // Submit without changes
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalledWith(
      "cost-1",
      expect.objectContaining({
        costMinor: 5000,
        currency: "AUD",
      }),
    );
  });

  it("a blank cost amount surfaces a field error without ever calling createCost", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("Enter the cost")).toBeInTheDocument();
    const estimatedInput = screen.getByLabelText("Cost amount");
    expect(estimatedInput).toHaveAttribute("aria-invalid", "true");
    // The blank amount must never reach the server as a coerced 0.
    expect(createCost).not.toHaveBeenCalled();
  });

  it("an unparseable cost amount ($150.00) surfaces a field error without calling createCost", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add cost/i }));
    const estimatedInput = screen.getByLabelText("Cost amount");
    await user.type(estimatedInput, "$150.00");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("Enter the cost")).toBeInTheDocument();
    expect(createCost).not.toHaveBeenCalled();
  });

  it("a form-level error appears with role=alert via FormError", async () => {
    (createCost as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Server error"] },
    });

    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add cost/i }));

    const estimatedInput = screen.getByLabelText("Cost amount");
    await user.clear(estimatedInput);
    await user.type(estimatedInput, "10.00");

    await user.click(screen.getByRole("button", { name: /save/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Server error");
  });

  it("shows a Due date input while editing an unpaid cost", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[sampleCost]} />);

    await user.click(screen.getByRole("button", { name: /edit cost/i }));

    expect(screen.getByLabelText(/due date/i)).toBeInTheDocument();
  });

  it("does not show a Due date input while editing a paid cost", async () => {
    const paidCost: CostRow = {
      ...sampleCost,
      paidMinor: 5000,
      paidAt: new Date("2026-06-04"),
    };
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[paidCost]} />);

    await user.click(screen.getByRole("button", { name: /edit cost/i }));

    expect(screen.queryByLabelText(/due date/i)).not.toBeInTheDocument();
  });

  it("saves a due date entered on an unpaid cost", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[sampleCost]} />);

    await user.click(screen.getByRole("button", { name: /edit cost/i }));

    const dueDateInput = screen.getByLabelText(/due date/i);
    await user.type(dueDateInput, "2026-11-20");

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalledWith(
      "cost-1",
      expect.objectContaining({ dueDate: "2026-11-20" }),
    );
  });

  it("files a new cost on the active variant when forkId is supplied", async () => {
    // AB-01: createCost's third argument is the Plan the cost belongs to.
    // Without it, a cost added while a variant is active lands on the real
    // plan, pointing at a fork-owned entity.
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} forkId="fork-9" />);

    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "12.50");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 1250 }),
      "fork-9",
    );
  });

  it("files a new cost on the real plan when no forkId is supplied", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);

    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "12.50");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 1250 }),
      undefined,
    );
  });

  // -------------------------------------------------------------------------
  // LA-037: the edit/delete icon buttons get an invisible 44px coarse-pointer
  // tap target.
  // -------------------------------------------------------------------------
  it("gives the edit and delete cost buttons a 44px tap target", () => {
    render(<CostEditor {...baseProps} costs={[labeledCost]} />);
    expect(screen.getByRole("button", { name: /edit cost/i }).className).toContain("tap-target");
    expect(screen.getByRole("button", { name: /delete cost/i }).className).toContain("tap-target");
  });

  it("ticking Paid on a cost with a stored due date clears it — updateCost is called with dueDate: null", async () => {
    // Regression: parseFormToInput omits `dueDate` whenever form.paid is
    // true, and the edit's toPatch turns that into `dueDate: null` (PATCH,
    // ADR 0075: an omitted key would keep it) — so ticking Paid and saving
    // must clear a previously stored due date, never carry it forward.
    const costWithDueDate: CostRow = { ...sampleCost, dueDate: "2026-11-20" };
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[costWithDueDate]} />);

    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalled();
    const call = (updateCost as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(call.dueDate).toBeNull();
  });

  it("an edit that un-ticks Paid sends paidAt: null, and a cleared Due date sends dueDate: null (PATCH: undefined would keep them)", async () => {
    const paidCost: CostRow = { ...sampleCost, paidMinor: 5000, paidAt: new Date("2026-06-04T00:00:00Z") };
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[paidCost]} />);

    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(updateCost).toHaveBeenCalledWith("cost-1", expect.objectContaining({ paidAt: null, dueDate: null }));
  });

  it("toasts when deleteCost refuses, and when it rejects (spec 2026-10-06 §E)", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[labeledCost]} />);
    vi.mocked(deleteCost).mockResolvedValueOnce({ success: false, errors: { _: ["Paid costs can’t be deleted here."] } });
    await user.click(screen.getByRole("button", { name: /delete cost/i }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Paid costs can’t be deleted here." }));

    vi.mocked(deleteCost).mockRejectedValueOnce(new Error("network"));
    await user.click(screen.getByRole("button", { name: /delete cost/i }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ variant: "destructive", title: "Couldn’t delete that cost." }));
    // labeledCost's label isn't rendered by CostSummary; its amount is — assert
    // the row survived the rejection instead (drift from the brief's literal text).
    expect(screen.getByText("$35.00")).toBeInTheDocument();
  });
});

describe("CostEditor delete in flight", () => {
  beforeEach(() => vi.clearAllMocks());

  it("Delete Cost says it is working while the delete runs, and a second click does nothing", async () => {
    let resolve!: (v: unknown) => void;
    vi.mocked(deleteCost).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[labeledCost]} />);
    await user.click(screen.getByRole("button", { name: /delete cost/i }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const del = screen.getByRole("button", { name: /delete cost/i });
    expect(del).toHaveAttribute("aria-busy", "true");
    expect(del).toBeDisabled();
    await user.click(del);
    expect(deleteCost).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ success: true }));
    expect(screen.getByRole("button", { name: /delete cost/i })).not.toHaveAttribute("aria-busy");
  });
});

describe("CostEditor offline (trip-proofing B4)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("add keeps the dialog open with its fields and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(createCost).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<CostEditor {...baseProps} />);
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    const amount = screen.getByLabelText("Cost amount");
    await user.clear(amount);
    await user.type(amount, "12.50");
    goOffline();
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Cost amount")).toHaveValue("12.50");
  });

  it("edit keeps the dialog open with its fields and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(updateCost).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<CostEditor {...baseProps} costs={[sampleCost]} />);
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    const amount = screen.getByLabelText("Cost amount");
    await user.clear(amount);
    await user.type(amount, "60.00");
    goOffline();
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Cost amount")).toHaveValue("60.00");
  });
});

describe("CostEditor: Cancel", () => {
  it("is an outline button", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} />);
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    expect(screen.getByRole("button", { name: "Cancel" }).className).not.toContain("border-transparent");
  });
});

describe("CostEditor: titles", () => {
  it("titles the dialogs in Title Case", async () => {
    const user = userEvent.setup();
    render(<CostEditor {...baseProps} costs={[sampleCost]} />);
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    expect(screen.getByRole("heading", { name: "Edit Cost" })).toBeInTheDocument();
  });
});

describe("OwnedCostFormDialog: cover", () => {
  it("passes cover through to its sheet", () => {
    render(<OwnedCostFormDialog cost={sampleCost} homeCurrency="AUD" open onOpenChange={() => {}} cover="always" />);
    expect(screen.getByRole("dialog").className.split(/\s+/)).toContain("max-sm:min-h-[90dvh]");
  });
});

describe("CostEditor: the paid currency (spec 2026-11-26 §2)", () => {
  beforeEach(() => vi.clearAllMocks());

  const inTrip = (ui: React.ReactElement) => (
    <TripCurrenciesProvider homeCurrency="AUD" currencies={["AUD", "EUR", "JPY"]}>{ui}</TripCurrenciesProvider>
  );
  const updateInput = () => (updateCost as ReturnType<typeof vi.fn>).mock.calls[0][1];
  const paidAt = new Date("2026-10-01T00:00:00Z");

  it("saving a Cost paid in Home sends paidCurrency", async () => {
    const user = userEvent.setup();
    render(inTrip(<CostEditor {...baseProps} />));
    await user.click(screen.getByRole("button", { name: /add cost/i }));
    await user.type(screen.getByLabelText("Cost amount"), "550");
    await user.click(screen.getByRole("combobox", { name: "Currency" }));
    await user.click(screen.getByRole("option", { name: "EUR" }));
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    expect(screen.getByLabelText("You paid amount")).toHaveValue("550");
    await user.click(screen.getByRole("combobox", { name: "You paid currency" }));
    await user.click(screen.getByRole("option", { name: "AUD" }));
    expect(screen.getByLabelText("You paid amount")).toHaveValue("");
    await user.type(screen.getByLabelText("You paid amount"), "905.12");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(createCost).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "AUD" }),
      undefined,
    );
  });

  it("a JPY Cost paid in Home opens in Home's decimals and saves unchanged", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 12000, currency: "JPY", paidMinor: 15050, paidCurrency: "AUD", paidAt };
    render(inTrip(<CostEditor {...baseProps} costs={[row]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    expect(screen.getByLabelText("Cost amount")).toHaveValue("12000");
    expect(screen.getByLabelText("You paid amount")).toHaveValue("150.50");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toEqual(expect.objectContaining({ costMinor: 12000, currency: "JPY", paidMinor: 15050, paidCurrency: "AUD" }));
  });

  it("a Cost left in an old Home currency opens with that currency offered and saves unchanged", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "GBP", paidAt };
    render(inTrip(<CostEditor {...baseProps} costs={[row]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    expect(screen.getByRole("combobox", { name: "You paid currency" })).toHaveTextContent("GBP");
    await user.click(screen.getByRole("combobox", { name: "You paid currency" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["EUR", "AUD", "GBP"]);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toEqual(expect.objectContaining({ costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "GBP" }));
  });

  it("a Cost paid in Home, switched back to its own currency, sends paidCurrency null", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "AUD", paidAt };
    render(inTrip(<CostEditor {...baseProps} costs={[row]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("combobox", { name: "You paid currency" }));
    await user.click(screen.getByRole("option", { name: "EUR" }));
    await user.type(screen.getByLabelText("You paid amount"), "550");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toEqual(expect.objectContaining({ currency: "EUR", paidMinor: 55000, paidCurrency: null }));
  });

  it("an existing Cost opened and saved untouched submits exactly what it did before", async () => {
    const user = userEvent.setup();
    const paid: CostRow = { ...sampleCost, costMinor: 12000, currency: "JPY", paidMinor: 11500, paidCurrency: null, paidAt };
    const { unmount } = render(inTrip(<CostEditor {...baseProps} costs={[paid]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 12000, currency: "JPY", paidMinor: 11500, paidAt: "2026-10-01", settlement: "BEFORE",
      ownerType: "TRANSPORT", ownerId: "owner-1", dueDate: null,
    });
    unmount();
    vi.clearAllMocks();

    const legacy: CostRow = { ...sampleCost, costMinor: 5000, currency: "EUR", paidMinor: 4500, paidAt: null };
    render(inTrip(<CostEditor {...baseProps} costs={[legacy]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 5000, currency: "EUR", paidMinor: undefined, paidAt: null, settlement: "BEFORE",
      ownerType: "TRANSPORT", ownerId: "owner-1", dueDate: null,
    });
  });

  it("the Owned cost dialog saved untouched submits exactly what it did before", async () => {
    const user = userEvent.setup();
    const paid: CostRow = { ...sampleCost, costMinor: 12000, currency: "JPY", paidMinor: 11500, paidAt };
    render(inTrip(<OwnedCostFormDialog cost={paid} homeCurrency="AUD" open onOpenChange={() => {}} />));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 12000, currency: "JPY", paidMinor: 11500, paidAt: "2026-10-01", settlement: "BEFORE",
      ownerType: "TRANSPORT", ownerId: "owner-1", dueDate: null,
    });
  });

  it("a Cost stored as paid in Home, opened and unticked, sends no paid currency", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 55000, currency: "EUR", paidMinor: 90512, paidCurrency: "AUD", paidAt };
    render(inTrip(<CostEditor {...baseProps} costs={[row]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("checkbox", { name: /paid/i }));
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 55000, currency: "EUR", paidMinor: undefined, paidAt: null, settlement: "BEFORE",
      ownerType: "TRANSPORT", ownerId: "owner-1", dueDate: null,
    });
  });

  it("a Home-currency Cost with no stored paid currency, moved to another currency, sends no paid currency", async () => {
    const user = userEvent.setup();
    const row: CostRow = { ...sampleCost, costMinor: 5000, currency: "AUD", paidMinor: 5000, paidCurrency: null, paidAt };
    render(inTrip(<CostEditor {...baseProps} costs={[row]} />));
    await user.click(screen.getByRole("button", { name: /edit cost/i }));
    await user.click(screen.getByRole("combobox", { name: "Currency" }));
    await user.click(screen.getByRole("option", { name: "EUR" }));
    expect(screen.getByRole("combobox", { name: "You paid currency" })).toHaveTextContent("EUR");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(updateInput()).toStrictEqual({
      costMinor: 5000, currency: "EUR", paidMinor: 5000, paidAt: "2026-10-01", settlement: "BEFORE",
      ownerType: "TRANSPORT", ownerId: "owner-1", dueDate: null,
    });
  });
});

describe("OwnedCostFormDialog: closing with changes", () => {
  const open = (onOpenChange = vi.fn()) => {
    render(<OwnedCostFormDialog cost={sampleCost} homeCurrency="AUD" open onOpenChange={onOpenChange} />);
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
    await user.type(screen.getByLabelText(/cost amount/i), "1");
    await user.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancel closes without asking even with a change", async () => {
    const user = userEvent.setup();
    const onOpenChange = open();
    await user.type(screen.getByLabelText(/cost amount/i), "1");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});

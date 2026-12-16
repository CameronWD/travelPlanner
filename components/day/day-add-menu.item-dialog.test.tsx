import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMatchMedia } from "@/test/setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/reminders", () => ({ addReminder: vi.fn(), updateReminder: vi.fn(), deleteReminder: vi.fn() }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn() }));
vi.mock("@/server/actions/items", () => ({ createItem: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn() }));
vi.mock("@/server/actions/venue-details", () => ({ venueDetailsForPick: vi.fn().mockResolvedValue(null) }));
vi.mock("@/server/actions/attachments", () => ({ uploadAttachment: vi.fn(), deleteAttachment: vi.fn() }));
vi.mock("@/server/actions/item-photo", () => ({ setItemPhoto: vi.fn(), removeItemPhoto: vi.fn() }));
vi.mock("@/components/ui/undo-toast", () => ({ toastWithUndo: vi.fn() }));
const mock = await vi.hoisted(async () => (await import("@/test/google-maps-mock")).createGoogleMapsMock());
vi.mock("@vis.gl/react-google-maps", () => mock.module);
vi.mock("@/components/snacks/snack-form-sheet", () => ({ SnackFormSheet: () => null }));
vi.mock("@/components/trip/transport-form-dialog", () => ({ TransportFormDialog: () => null }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));

import { DayAddMenu } from "./day-add-menu";

const props = {
  tripId: "t", slug: "cairns-work", date: "2026-11-04",
  stop: { id: "s1", arriveDate: "2026-11-04", departDate: "2026-11-05" },
  stopOptions: [{ id: "s1", name: "Cairns", arriveDate: "2026-11-04", departDate: "2026-11-05", timezone: "Australia/Brisbane", sortOrder: 0 }],
  homeCurrency: "AUD", homeBaseName: null, label: "Add to this day", variant: "primary" as const, size: "md" as const,
  snack: { open: false, stopOptions: [] },
  unplanned: { open: false },
};

describe("DayAddMenu's Item dialog across close and reopen", () => {
  beforeAll(async () => {
    await import("@/components/trip/item-form-dialog");
  }, 30_000);
  beforeEach(() => setMatchMedia(true));

  it("keeps nothing typed: a reopened Add Item starts from the day's defaults", async () => {
    const user = userEvent.setup();
    render(<DayAddMenu {...props} />);
    const openItem = async () => {
      await user.click(screen.getByRole("button", { name: "Add to this day" }));
      await user.click(screen.getByRole("menuitem", { name: "Something to do" }));
      return screen.findByRole("dialog", { name: "Add Item" });
    };

    await openItem();
    await user.type(screen.getByLabelText(/title/i), "Reef trip");
    expect(screen.getByLabelText(/title/i)).toHaveValue("Reef trip");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add Item" })).toBeNull());

    await openItem();
    expect(screen.getByLabelText(/title/i)).toHaveValue("");
  }, 15_000);
});

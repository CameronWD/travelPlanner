import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMatchMedia } from "@/test/setup";

const chunk = vi.hoisted(() => ({ missing: false }));

function fake(testId: string) {
  return function Fake(p: { open: boolean; onOpenChange: (o: boolean) => void }) {
    return p.open ? <div data-testid={testId}><button type="button" onClick={() => p.onOpenChange(false)}>Close form</button></div> : null;
  };
}

vi.mock("@/components/trip/item-form-dialog", () => ({
  get ItemFormDialog() {
    if (chunk.missing) throw new Error("ChunkLoadError");
    return fake("item-dialog");
  },
}));
vi.mock("@/components/trip/transport-form-dialog", () => ({
  get TransportFormDialog() {
    if (chunk.missing) throw new Error("ChunkLoadError");
    return fake("transport-dialog");
  },
}));
vi.mock("@/components/trip/accommodation-form-dialog", () => ({ AccommodationFormDialog: fake("accommodation-dialog") }));
vi.mock("@/server/actions/items", () => ({}));
vi.mock("@/components/snacks/snack-form-sheet", () => ({ SnackFormSheet: () => null }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));

import { toast } from "@/components/ui/use-toast";

let DayEntryLink: typeof import("./day-entry-link").DayEntryLink;
let DayAddMenu: typeof import("@/components/day/day-add-menu").DayAddMenu;

const COULD_NOT_OPEN = { variant: "destructive", title: "Couldn’t open that. Try again." };
const editor = { tripId: "t1", stops: [], homeCurrency: "AUD", homeBaseName: null, items: {}, transports: {}, accommodations: {}, costsByOwner: {}, readFirst: false };
const menuProps = {
  tripId: "t1", slug: "trip", date: "2026-11-04", stop: null, stopOptions: [], homeCurrency: "AUD", homeBaseName: null,
  snack: { open: false, stopOptions: [] }, unplanned: { open: false }, label: "Add to this day", variant: "primary" as const, size: "md" as const,
};

beforeEach(async () => {
  vi.resetModules();
  ({ DayEntryLink } = await import("./day-entry-link"));
  ({ DayAddMenu } = await import("@/components/day/day-add-menu"));
  setMatchMedia(true);
  vi.mocked(toast).mockClear();
  chunk.missing = true;
});

describe("an edit dialog whose code cannot load", () => {
  it("from a Timeline row: closes with a message, and the next tap asks again", async () => {
    const user = userEvent.setup();
    const item = { id: "i1", bookingStateSet: false, endAddress: null, title: "Tower", category: "SIGHTSEEING" } as const;
    render(<DayEntryLink editor={editor} attachments={[]} target={{ kind: "item", item }}>Tower</DayEntryLink>);
    await user.click(screen.getByRole("button", { name: "Tower" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(COULD_NOT_OPEN));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("item-dialog")).toBeNull();

    chunk.missing = false;
    await user.click(screen.getByRole("button", { name: "Tower" }));
    expect(await screen.findByTestId("item-dialog")).toBeInTheDocument();
  });

  it("Something to do: closes with a message, and the next pick asks again", async () => {
    const user = userEvent.setup();
    render(<DayAddMenu {...menuProps} />);
    const pickItem = async () => {
      await user.click(screen.getByRole("button", { name: "Add to this day" }));
      await user.click(screen.getByRole("menuitem", { name: "Something to do" }));
    };
    await pickItem();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(COULD_NOT_OPEN));
    expect(toast).toHaveBeenCalledTimes(1);

    chunk.missing = false;
    await pickItem();
    expect(await screen.findByTestId("item-dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close form" }));
    await waitFor(() => expect(screen.queryByTestId("item-dialog")).toBeNull());
    await pickItem();
    expect(await screen.findByTestId("item-dialog")).toBeInTheDocument();
  });

  it("A flight, train or drive: closes with a message, and the next pick asks again", async () => {
    const user = userEvent.setup();
    render(<DayAddMenu {...menuProps} />);
    const pickTransport = async () => {
      await user.click(screen.getByRole("button", { name: "Add to this day" }));
      await user.click(screen.getByRole("menuitem", { name: "A flight, train or drive" }));
    };
    await pickTransport();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(COULD_NOT_OPEN));

    chunk.missing = false;
    await pickTransport();
    expect(await screen.findByTestId("transport-dialog")).toBeInTheDocument();
  });
});

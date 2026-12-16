import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CLIENT_ID } from "@/lib/outbox/client-id";
import { NOT_KEPT_ON_PHONE } from "@/components/snacks/snack-offline";
import type { PickedPlace } from "@/lib/picked-place";

const outbox = vi.hoisted(() => ({
  userId: "u1",
  items: [],
  enqueue: vi.fn(),
  update: vi.fn(),
  discard: vi.fn(),
  retry: vi.fn(),
  sendNow: vi.fn(),
  pruneSeen: vi.fn(),
}));
vi.mock("@/components/outbox/outbox-context", () => ({ useOutbox: () => ({ ...outbox }) }));

const MADELEINE: PickedPlace = { name: "Église de la Madeleine", address: "Pl. de la Madeleine, Paris", lat: 48.87, lng: 2.32, placeId: "pM", countryCode: "fr" };

const BARE: PickedPlace = { name: "Fountain", lat: 1, lng: 2, placeId: "pF" };

vi.mock("@/components/ui/place-combobox", () => ({
  PlaceCombobox: (p: { value: string; onValueChange: (t: string) => void; onPick: (x: PickedPlace) => void; rankNear?: unknown; "aria-label"?: string; id?: string; placeholder?: string }) => (
    <>
      <input aria-label="What was it?" id={p.id} placeholder={p.placeholder} value={p.value} data-near={JSON.stringify(p.rankNear ?? null)} onChange={(e) => p.onValueChange(e.target.value)} />
      <button
        type="button"
        onClick={() => {
          p.onValueChange(MADELEINE.name);
          p.onPick(MADELEINE);
        }}
      >
        pick Madeleine
      </button>
      <button
        type="button"
        onClick={() => {
          p.onValueChange(BARE.name);
          p.onPick(BARE);
        }}
      >
        pick Fountain
      </button>
    </>
  ),
}));

import { UnplannedSheet } from "./unplanned-sheet";

function renderSheet(props: Partial<React.ComponentProps<typeof UnplannedSheet>> = {}) {
  const onOpenChange = vi.fn();
  render(<UnplannedSheet tripId="t1" date="2026-12-05" stopId="st1" open onOpenChange={onOpenChange} {...props} />);
  return { onOpenChange };
}

describe("UnplannedSheet", () => {
  beforeEach(() => {
    outbox.enqueue.mockReset().mockResolvedValue(undefined);
  });

  it("is titled Something unplanned, with one field and a Save button", () => {
    renderSheet();
    expect(screen.getByRole("dialog", { name: "Something unplanned" })).toBeInTheDocument();
    expect(screen.getByLabelText("What was it?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("hints that a name is enough", () => {
    renderSheet();
    expect(screen.getByPlaceholderText("A place, or just a name")).toBeInTheDocument();
  });

  it("cannot save empty or spaces-only text", async () => {
    renderSheet();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("What was it?"), "   ");
    expect(save).toBeDisabled();
  });

  it("limits the text to 140 characters", async () => {
    renderSheet();
    await userEvent.type(screen.getByLabelText("What was it?"), "a".repeat(150), { delay: null });
    expect(screen.getByLabelText("What was it?")).toHaveValue("a".repeat(140));
  });

  it("ranks the search near the given point", () => {
    renderSheet({ rankNear: { lat: 1, lng: 2 } });
    expect(screen.getByLabelText("What was it?")).toHaveAttribute("data-near", JSON.stringify({ lat: 1, lng: 2 }));
  });

  it("puts typed text in the Outbox as a name with no place, and closes", async () => {
    const { onOpenChange } = renderSheet();
    await userEvent.type(screen.getByLabelText("What was it?"), "cool Madeleine church thing");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalledTimes(1));
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "unplanned",
        userId: "u1",
        tripId: "t1",
        status: "waiting",
        error: null,
        attempts: 0,
        nextAttemptAt: 0,
        item: { date: "2026-12-05", title: "cool Madeleine church thing", stopId: "st1", place: null },
      }),
    );
    expect(outbox.enqueue.mock.calls[0][0].id).toMatch(CLIENT_ID);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("trims the title", async () => {
    renderSheet({ stopId: null });
    await userEvent.type(screen.getByLabelText("What was it?"), "  gelato  ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalled());
    expect(outbox.enqueue.mock.calls[0][0].item).toEqual({ date: "2026-12-05", title: "gelato", stopId: null, place: null });
  });

  it("saves a picked place with its name as the title", async () => {
    renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "pick Madeleine" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalled());
    expect(outbox.enqueue.mock.calls[0][0].item).toEqual({
      date: "2026-12-05",
      title: "Église de la Madeleine",
      stopId: "st1",
      place: { address: "Pl. de la Madeleine, Paris", lat: 48.87, lng: 2.32, placeId: "pM", countryCode: "fr" },
    });
  });

  it("saves null for a picked place's missing address and country", async () => {
    renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "pick Fountain" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalled());
    expect(outbox.enqueue.mock.calls[0][0].item.place).toEqual({ address: null, lat: 1, lng: 2, placeId: "pF", countryCode: null });
  });

  it("drops the pick when the text is edited afterwards", async () => {
    renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "pick Madeleine" }));
    await userEvent.type(screen.getByLabelText("What was it?"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(outbox.enqueue).toHaveBeenCalled());
    expect(outbox.enqueue.mock.calls[0][0].item).toMatchObject({ title: "Église de la Madeleine!", place: null });
  });

  it("stays open with its text and says it was not kept when the Outbox refuses", async () => {
    outbox.enqueue.mockRejectedValue(new Error("full"));
    const { onOpenChange } = renderSheet();
    await userEvent.type(screen.getByLabelText("What was it?"), "gelato");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(NOT_KEPT_ON_PHONE)).toBeInTheDocument();
    expect(screen.getByLabelText("What was it?")).toHaveValue("gelato");
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

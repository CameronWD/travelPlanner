/**
 * The Day view and Trip home load the Item, Transport and Accommodation edit
 * dialogs when first opened, not up front, and the offline warmer (on every
 * trip page) imports them only through its preload. Each dialog module is mocked with
 * a factory that records being loaded; `next/dynamic` is stubbed to never
 * call its loader.
 */
import { describe, it, expect, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { setMatchMedia } from "@/test/setup";

const loaded = vi.hoisted(() => [] as string[]);

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/trip/item-form-dialog", () => { loaded.push("item-form-dialog"); return { ItemFormDialog: () => null }; });
vi.mock("@/components/trip/transport-form-dialog", () => { loaded.push("transport-form-dialog"); return { TransportFormDialog: () => null }; });
vi.mock("@/components/trip/accommodation-form-dialog", () => { loaded.push("accommodation-form-dialog"); return { AccommodationFormDialog: () => null }; });
vi.mock("@/server/actions/items", () => ({}));
vi.mock("@/components/snacks/snack-form-sheet", () => ({ SnackFormSheet: () => null }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));

describe("Day and Trip home initial import graph", () => {
  it("loads none of the edit dialogs up front", async () => {
    const link = await import("./day-entry-link");
    const menu = await import("@/components/day/day-add-menu");
    const shared = await import("./edit-dialogs");
    const warmer = await import("@/components/offline-warmer");
    expect(typeof link.DayEntryLink).toBe("function");
    expect(typeof menu.DayAddMenu).toBe("function");
    expect(shared.EDIT_DIALOGS).toHaveLength(3);
    expect(typeof warmer.OfflineWarmer).toBe("function");
    expect(loaded).toEqual([]);
  }, 30_000);

  it("asks for each of them once the page has mounted and the browser is idle", async () => {
    const idle: Array<() => void> = [];
    const win = window as unknown as Record<string, unknown>;
    win.requestIdleCallback = (cb: () => void) => idle.push(cb);
    win.cancelIdleCallback = () => {};
    setMatchMedia(true);
    try {
      const { DayEntryLink } = await import("./day-entry-link");
      const { DayAddMenu } = await import("@/components/day/day-add-menu");
      const editor = { tripId: "t1", stops: [], homeCurrency: "AUD", homeBaseName: null, items: {}, transports: {}, accommodations: {}, costsByOwner: {}, readFirst: false };
      const item = { id: "i1", bookingStateSet: false, endAddress: null, title: "Tower", category: "SIGHTSEEING" } as const;
      render(
        <>
          <DayEntryLink editor={editor} attachments={[]} target={{ kind: "item", item }}>Tower</DayEntryLink>
          <DayEntryLink editor={editor} attachments={[]} target={{ kind: "item", item: { ...item, id: "i2" } }}>Bridge</DayEntryLink>
          <DayAddMenu
            tripId="t1" slug="trip" date="2026-11-04" stop={null} stopOptions={[]} homeCurrency="AUD" homeBaseName={null}
            snack={{ open: false, stopOptions: [] }} unplanned={{ open: false }} label="Add to this day" variant="primary" size="md"
          />
        </>,
      );
      expect(loaded).toEqual([]);

      await act(async () => { for (const cb of idle.splice(0)) cb(); });
      await vi.waitFor(() => expect(loaded).toHaveLength(3));
      expect([...loaded].sort()).toEqual(["accommodation-form-dialog", "item-form-dialog", "transport-form-dialog"]);
    } finally {
      delete win.requestIdleCallback;
      delete win.cancelIdleCallback;
    }
  }, 30_000);
});

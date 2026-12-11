import { describe, it, expect, vi, beforeEach, onTestFinished } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/components/trip/item-form-dialog", () => ({
  ItemFormDialog: (p: { open: boolean; item?: { id: string }; didntDo?: { skipped: boolean } }) =>
    p.open ? (
      <div data-testid="item-dialog">
        {p.item?.id}
        {p.didntDo && <button type="button">{p.didntDo.skipped ? "Un-skip" : "Didn't do it"}</button>}
      </div>
    ) : null,
}));
vi.mock("@/components/trip/transport-form-dialog", () => ({
  TransportFormDialog: (p: { open: boolean; transport?: { id: string }; attachments?: Array<{ id: string }>; partnerFiles?: Array<{ id: string }>; inConnection?: boolean }) =>
    p.open ? (
      <div data-testid="transport-dialog" data-own={p.attachments?.map((a) => a.id).join(",")} data-partner={p.partnerFiles?.map((a) => a.id).join(",")} data-in-connection={String(p.inConnection)}>
        {p.transport?.id}
      </div>
    ) : null,
}));
vi.mock("@/components/trip/accommodation-form-dialog", () => ({
  AccommodationFormDialog: (p: { open: boolean; accommodation?: { id: string }; stopDateRange: { arriveDate: string } }) =>
    p.open ? <div data-testid="accommodation-dialog">{p.accommodation?.id}:{p.stopDateRange.arriveDate}</div> : null,
}));

const setItemSkipped = vi.fn();
const rescheduleItem = vi.fn();
const unscheduleItem = vi.fn();
const scheduleItem = vi.fn();
vi.mock("@/server/actions/items", () => ({
  setItemSkipped: (...a: unknown[]) => setItemSkipped(...a),
  rescheduleItem: (...a: unknown[]) => rescheduleItem(...a),
  unscheduleItem: (...a: unknown[]) => unscheduleItem(...a),
  scheduleItem: (...a: unknown[]) => scheduleItem(...a),
}));
vi.mock("@/components/ui/undo-toast", () => ({ toastWithUndo: vi.fn(() => "t1") }));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));

import { DayEntryLink, type DayEntryEditor } from "./day-entry-link";
import { toastWithUndo } from "@/components/ui/undo-toast";

const editor: DayEntryEditor = {
  tripId: "t1", stops: [{ id: "s1", name: "Munich", arriveDate: "2026-12-08" }], homeCurrency: "AUD", homeBaseName: null,
  items: {}, transports: {}, accommodations: {}, costsByOwner: {}, readFirst: false,
};

describe("DayEntryLink", () => {
  it("is a button that opens the Item dialog for an item", async () => {
    const user = userEvent.setup();
    render(
      <DayEntryLink editor={editor} attachments={[]} target={{ kind: "item", item: { id: "i1", bookingStateSet: false, endAddress: null, title: "Tower", category: "SIGHTSEEING" } }}>
        Tower
      </DayEntryLink>,
    );
    expect(screen.queryByTestId("item-dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tower" }));
    expect(await screen.findByTestId("item-dialog")).toHaveTextContent("i1");
  });

  it("opens the Transport dialog for a transport", async () => {
    const user = userEvent.setup();
    render(
      <DayEntryLink editor={editor} attachments={[]} target={{ kind: "transport", transport: { id: "tr1", bookingStateSet: false, mode: "TRAIN", sortOrder: 0 } }}>
        Departs — Train
      </DayEntryLink>,
    );
    await user.click(screen.getByRole("button"));
    expect(await screen.findByTestId("transport-dialog")).toHaveTextContent("tr1");
  });

  it("hands a Transport's dialog its own files to manage and its booking partner's files apart", async () => {
    const user = userEvent.setup();
    const file = (id: string, filedOn?: string) => ({ id, filename: `${id}.pdf`, mime: "application/pdf", size: 1, url: `/api/attachments/${id}`, uploadedById: "u1", createdAt: new Date(), filedOn });
    render(
      <DayEntryLink editor={editor} attachments={[file("own"), file("eticket", "DPS → BKK")]} target={{ kind: "transport", transport: { id: "tr1", bookingStateSet: false, mode: "FLIGHT", sortOrder: 0 } }}>
        Departs
      </DayEntryLink>,
    );
    await user.click(screen.getByRole("button"));
    expect(await screen.findByTestId("transport-dialog")).toHaveAttribute("data-own", "own");
    expect(screen.getByTestId("transport-dialog")).toHaveAttribute("data-partner", "eticket");
  });

  it("tells a Transport's dialog when it is already joined to the one before or after it", async () => {
    const user = userEvent.setup();
    const toBkk = { id: "f1", bookingStateSet: false, mode: "FLIGHT" as const, sortOrder: 0, fromStopId: "s0", arrPlace: "Bangkok (BKK)", arrAt: new Date("2026-12-05T15:15:00Z") };
    const fromBkk = { id: "f2", bookingStateSet: false, mode: "FLIGHT" as const, sortOrder: 1, toStopId: "s1", depPlace: "Bangkok (BKK)", depAt: new Date("2026-12-05T17:50:00Z") };
    const lone = { id: "f3", bookingStateSet: false, mode: "FLIGHT" as const, sortOrder: 2, fromStopId: "s1", toStopId: "s2" };
    const joined = { ...editor, transports: { f1: toBkk, f2: fromBkk, f3: lone } };
    const { unmount } = render(<DayEntryLink editor={joined} attachments={[]} target={{ kind: "transport", transport: fromBkk }}>Second</DayEntryLink>);
    await user.click(screen.getByRole("button"));
    expect(await screen.findByTestId("transport-dialog")).toHaveAttribute("data-in-connection", "true");
    unmount();
    render(<DayEntryLink editor={joined} attachments={[]} target={{ kind: "transport", transport: lone }}>Lone</DayEntryLink>);
    await user.click(screen.getByRole("button"));
    expect(await screen.findByTestId("transport-dialog")).toHaveAttribute("data-in-connection", "false");
  });

  it("opens the Accommodation dialog with the Stop's date range", async () => {
    const user = userEvent.setup();
    render(
      <DayEntryLink
        editor={editor}
        attachments={[]}
        target={{
          kind: "accommodation",
          accommodation: { id: "a1", bookingStateSet: false, stopId: "s1", name: "Hotel", checkIn: "2026-12-08", checkOut: "2026-12-10" },
          stopDateRange: { arriveDate: "2026-12-08", departDate: "2026-12-10" },
        }}
      >
        Check-in — Hotel
      </DayEntryLink>,
    );
    await user.click(screen.getByRole("button"));
    expect(await screen.findByTestId("accommodation-dialog")).toHaveTextContent("a1:2026-12-08");
  });
});

function setViewport(phone: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("max-width") ? phone : !phone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

describe("DayEntryLink on the road (readFirst)", () => {
  const road: DayEntryEditor = { ...editor, readFirst: true };
  const item = { id: "i1", bookingStateSet: false, endAddress: null, title: "Tower", category: "SIGHTSEEING" } as const;
  const transport = { id: "tr1", bookingStateSet: false, endAddress: null, mode: "TRAIN", sortOrder: 0 } as const;

  beforeEach(() => setViewport(true));

  it("on a phone shows the details sheet, not the form", async () => {
    const user = userEvent.setup();
    render(<DayEntryLink editor={road} attachments={[]} target={{ kind: "item", item }}>Tower</DayEntryLink>);
    await user.click(screen.getByRole("button", { name: "Tower" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Tower");
    await expect(screen.findByTestId("item-dialog", undefined, { timeout: 300 })).rejects.toThrow();
  });

  it("Edit closes the sheet, then opens the form", async () => {
    const user = userEvent.setup();
    render(<DayEntryLink editor={road} attachments={[]} target={{ kind: "transport", transport }}>Train</DayEntryLink>);
    await user.click(screen.getByRole("button", { name: "Train" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByTestId("transport-dialog")).toHaveTextContent("tr1");
  });

  it("on desktop opens the form directly", async () => {
    setViewport(false);
    const user = userEvent.setup();
    render(<DayEntryLink editor={road} attachments={[]} target={{ kind: "item", item }}>Tower</DayEntryLink>);
    await user.click(screen.getByRole("button", { name: "Tower" }));
    expect(await screen.findByTestId("item-dialog")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("in a planning phase on a phone opens the form directly", async () => {
    const user = userEvent.setup();
    render(<DayEntryLink editor={{ ...road, readFirst: false }} attachments={[]} target={{ kind: "item", item }}>Tower</DayEntryLink>);
    await user.click(screen.getByRole("button", { name: "Tower" }));
    expect(await screen.findByTestId("item-dialog")).toBeInTheDocument();
  });

  it("a Surprise being sprung shows the masked title and no Edit", async () => {
    const user = userEvent.setup();
    const surprise = { plannerId: "p", plannerName: "Pat", forIds: ["v"], forNames: ["Viv"], youAreSurprised: true };
    render(
      <DayEntryLink editor={road} attachments={[]} target={{ kind: "item", item: { ...item, title: "Surprise", surprise } }}>
        Surprise
      </DayEntryLink>,
    );
    await user.click(screen.getByRole("button", { name: "Surprise" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Surprise");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("without matchMedia falls back to the phone layout, like the dialogs", async () => {
    const user = userEvent.setup();
    const original = window.matchMedia;
    // @ts-expect-error simulating an environment with no matchMedia
    window.matchMedia = undefined;
    onTestFinished(() => {
      window.matchMedia = original;
    });
    render(<DayEntryLink editor={road} attachments={[]} target={{ kind: "item", item }}>Tower</DayEntryLink>);
    await user.click(screen.getByRole("button", { name: "Tower" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Tower");
  });
});

describe("Didn't do it, in the details sheet on a phone", () => {
  const trip: DayEntryEditor = {
    ...editor,
    readFirst: true,
    stops: [{ id: "s1", name: "Munich", arriveDate: "2026-12-08", departDate: "2026-12-12", timezone: "Europe/Berlin" }],
  };
  const base = { id: "i1", bookingStateSet: false, endAddress: null, title: "Tower", category: "SIGHTSEEING", stopId: "s1", startTime: "10:00", endTime: null } as const;

  beforeEach(() => {
    setViewport(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.clearAllMocks();
    setItemSkipped.mockResolvedValue({ success: true });
    rescheduleItem.mockResolvedValue({ success: true });
    unscheduleItem.mockResolvedValue({ success: true, mode: "unslotted" });
  });

  async function openSheet(item: Record<string, unknown>, ed: DayEntryEditor = trip) {
    const user = userEvent.setup();
    render(
      <DayEntryLink editor={ed} attachments={[]} target={{ kind: "item", item: { ...base, ...item } }}>
        Tower
      </DayEntryLink>,
    );
    await user.click(screen.getByRole("button", { name: "Tower" }));
    return user;
  }

  it("is offered for today's Item", async () => {
    await openSheet({ date: "2026-12-09" });
    expect(screen.getByRole("button", { name: "Didn't do it" })).toBeInTheDocument();
  });

  it("is offered for yesterday's Item", async () => {
    await openSheet({ date: "2026-12-08" });
    expect(screen.getByRole("button", { name: "Didn't do it" })).toBeInTheDocument();
  });

  it("is not offered for tomorrow's Item", async () => {
    await openSheet({ date: "2026-12-10" });
    expect(screen.queryByRole("button", { name: "Didn't do it" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Un-skip" })).toBeNull();
  });

  it("is not offered to a Traveller the Item surprises", async () => {
    const surprise = { plannerId: "p", plannerName: "Pat", forIds: ["v"], forNames: ["Viv"], youAreSurprised: true };
    await openSheet({ date: "2026-12-09", surprise });
    expect(screen.queryByRole("button", { name: "Didn't do it" })).toBeNull();
  });

  it("is not offered for an Item with no day", async () => {
    await openSheet({ date: null });
    expect(screen.queryByRole("button", { name: "Didn't do it" })).toBeNull();
  });

  it("Skipped marks the Item skipped, and the toast's Undo un-skips it", async () => {
    const user = await openSheet({ date: "2026-12-09" });
    await user.click(screen.getByRole("button", { name: "Didn't do it" }));
    await user.click(screen.getByRole("button", { name: "Skipped" }));
    expect(setItemSkipped).toHaveBeenCalledWith("i1", true);
    await waitFor(() => expect(toastWithUndo).toHaveBeenCalledTimes(1));
    const toast = vi.mocked(toastWithUndo).mock.calls[0][0];
    expect(toast.title).toBe("Skipped");
    expect(screen.getByRole("button", { name: "Un-skip" })).toBeInTheDocument();
    toast.onUndo();
    await waitFor(() => expect(setItemSkipped).toHaveBeenLastCalledWith("i1", false));
  });

  it("a skipped Item offers Un-skip in place of Didn't do it", async () => {
    const user = await openSheet({ date: "2026-12-09", skipped: true });
    expect(screen.queryByRole("button", { name: "Didn't do it" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Un-skip" }));
    expect(setItemSkipped).toHaveBeenCalledWith("i1", false);
    await waitFor(() => expect(vi.mocked(toastWithUndo).mock.calls[0][0].title).toBe("Un-skipped"));
  });

  it("a skipped Item on a later day still offers Un-skip", async () => {
    await openSheet({ date: "2026-12-11", skipped: true });
    expect(screen.getByRole("button", { name: "Un-skip" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Didn't do it" })).toBeNull();
  });

  it("Not today lists Back to things to do and the Stop's later days only", async () => {
    const user = await openSheet({ date: "2026-12-09" });
    await user.click(screen.getByRole("button", { name: "Didn't do it" }));
    await user.click(screen.getByRole("button", { name: "Not today" }));
    const menu = screen.getByRole("dialog", { name: "Didn't do it" });
    expect(within(within(menu).getByRole("group")).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Back to things to do",
      "Thu 10 Dec",
      "Fri 11 Dec",
      "Sat 12 Dec",
    ]);
  });

  it("from an earlier day, the later days start at today", async () => {
    const user = await openSheet({ date: "2026-12-08" });
    await user.click(screen.getByRole("button", { name: "Didn't do it" }));
    await user.click(screen.getByRole("button", { name: "Not today" }));
    const menu = screen.getByRole("dialog", { name: "Didn't do it" });
    expect(within(within(menu).getByRole("group")).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Back to things to do",
      "Wed 9 Dec",
      "Thu 10 Dec",
      "Fri 11 Dec",
      "Sat 12 Dec",
    ]);
  });

  it("picking a later day moves the Item there, and Undo moves it back", async () => {
    const user = await openSheet({ date: "2026-12-09" });
    await user.click(screen.getByRole("button", { name: "Didn't do it" }));
    await user.click(screen.getByRole("button", { name: "Not today" }));
    await user.click(screen.getByRole("button", { name: "Fri 11 Dec" }));
    expect(rescheduleItem).toHaveBeenCalledWith("i1", "2026-12-11");
    await waitFor(() => expect(toastWithUndo).toHaveBeenCalledTimes(1));
    vi.mocked(toastWithUndo).mock.calls[0][0].onUndo();
    await waitFor(() => expect(rescheduleItem).toHaveBeenLastCalledWith("i1", "2026-12-09"));
  });

  it("Back to things to do unschedules the Item", async () => {
    const user = await openSheet({ date: "2026-12-09" });
    await user.click(screen.getByRole("button", { name: "Didn't do it" }));
    await user.click(screen.getByRole("button", { name: "Not today" }));
    await user.click(screen.getByRole("button", { name: "Back to things to do" }));
    expect(unscheduleItem).toHaveBeenCalledWith("i1");
    await waitFor(() => expect(vi.mocked(toastWithUndo).mock.calls[0][0].title).toBe("Moved to things to do"));
  });
});

describe("Didn't do it, in the Item form on desktop", () => {
  const trip: DayEntryEditor = {
    ...editor,
    readFirst: true,
    stops: [{ id: "s1", name: "Munich", arriveDate: "2026-12-08", departDate: "2026-12-12", timezone: "Europe/Berlin" }],
  };
  const base = { id: "i1", bookingStateSet: false, endAddress: null, title: "Tower", category: "SIGHTSEEING", stopId: "s1", startTime: "10:00", endTime: null } as const;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    onTestFinished(() => {
      vi.useRealTimers();
    });
  });

  async function openForm(item: Record<string, unknown>, phone = false) {
    setViewport(phone);
    const user = userEvent.setup();
    render(
      <DayEntryLink editor={trip} attachments={[]} target={{ kind: "item", item: { ...base, ...item } }}>
        Tower
      </DayEntryLink>,
    );
    await user.click(screen.getByRole("button", { name: "Tower" }));
    return user;
  }

  it("on desktop the edit form offers Didn't do it for a past Item", async () => {
    await openForm({ date: "2026-12-08" });
    expect(within(await screen.findByTestId("item-dialog")).getByRole("button", { name: "Didn't do it" })).toBeInTheDocument();
  });

  it("a Skipped Item's desktop form offers Un-skip", async () => {
    await openForm({ date: "2026-12-08", skipped: true });
    const form = within(await screen.findByTestId("item-dialog"));
    expect(form.getByRole("button", { name: "Un-skip" })).toBeInTheDocument();
    expect(form.queryByRole("button", { name: "Didn't do it" })).toBeNull();
  });

  it("a future Item's desktop form offers neither", async () => {
    await openForm({ date: "2026-12-11" });
    const form = within(await screen.findByTestId("item-dialog"));
    expect(form.queryByRole("button", { name: "Didn't do it" })).toBeNull();
    expect(form.queryByRole("button", { name: "Un-skip" })).toBeNull();
  });

  it("Edit from the phone sheet does not repeat Didn't do it in the form", async () => {
    const user = await openForm({ date: "2026-12-08" }, true);
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const form = within(await screen.findByTestId("item-dialog"));
    expect(form.queryByRole("button", { name: "Didn't do it" })).toBeNull();
    expect(form.queryByRole("button", { name: "Un-skip" })).toBeNull();
  });
});

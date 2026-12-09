/**
 * Focused tests for ItineraryManager — highest-risk flows only:
 *  1. Delete confirmation gating (stop)
 *  2. Reorder wiring (moveStop up/down)
 *  3. Firm-up "Firm up" → firmUpSegment + conflict toast
 *  4. Optimistic pending state while action is in-flight
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, onTestFinished } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// ── Mock all server actions the component (and its children) import ──────────
// Must be declared before the component import so vi.mock hoisting works.

vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn() }));
vi.mock("@/components/booking-import/booking-import-sheet", () => ({ BookingImportButton: () => null }));
vi.mock("@/components/trip/make-it-fit", () => ({ MakeItFit: () => null }));
vi.mock("@/server/actions/trips", () => ({ setTripHardEndDate: vi.fn() }));
vi.mock("@/server/actions/venue-details", () => ({ venueDetailsForPick: vi.fn().mockResolvedValue(null) }));
vi.mock("@/server/actions/drive-time", () => ({ driveTimeForEnds: vi.fn(async () => null) }));
vi.mock("@/server/actions/stops", () => ({
  deleteStop: vi.fn().mockResolvedValue({ success: true }),
  // ARCH-DAT-4: DeleteStopDialog fetches this preview on open. Default to an
  // empty (no-losses) preview so the existing plain-confirm-style tests below
  // keep exercising the "no loss list" branch unless a test overrides it.
  previewStopDeletion: vi.fn().mockResolvedValue({
    success: true,
    preview: { accommodations: [], unpaidCosts: [], attachmentCount: 0, noteCount: 0 },
  }),
  moveStop: vi.fn().mockResolvedValue({ success: true }),
  firmUpSegment: vi.fn().mockResolvedValue({ success: true }),
  firmUpTrip: vi.fn().mockResolvedValue({ success: true }),
  setStopDates: vi.fn().mockResolvedValue({ success: true }),
  toggleStopPin: vi.fn().mockResolvedValue({ success: true }),
  makeStopRough: vi.fn().mockResolvedValue({ success: true }),
  createStop: vi.fn().mockResolvedValue({ success: true }),
  updateStop: vi.fn().mockResolvedValue({ success: true }),
  assignStopToChapter: vi.fn().mockResolvedValue({ success: true }),
  reorderStops: vi.fn().mockResolvedValue({ success: true, changed: [], conflicts: [] }),
  restoreStops: vi.fn().mockResolvedValue({ success: true }),
  setStopNights: vi.fn().mockResolvedValue({ success: true, changed: [], conflicts: [] }),
}));

vi.mock("@/server/actions/transport", () => ({
  deleteTransport: vi.fn().mockResolvedValue({ success: true }),
  createTransport: vi.fn().mockResolvedValue({ success: true }),
  updateTransport: vi.fn().mockResolvedValue({ success: true }),
  reorderTransports: vi.fn().mockResolvedValue({ success: true }),
  saveTransportWithLayover: vi.fn().mockResolvedValue({ success: true, firstId: "f", secondId: "s" }),
}));

vi.mock("@/server/actions/accommodation", () => ({
  deleteAccommodation: vi.fn().mockResolvedValue({ success: true }),
  createAccommodation: vi.fn().mockResolvedValue({ success: true }),
  updateAccommodation: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/server/actions/notes", () => ({
  addNote: vi.fn().mockResolvedValue({ success: true }),
  deleteNote: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/server/actions/attachments", () => ({
  uploadAttachment: vi.fn().mockResolvedValue({ success: true }),
  deleteAttachment: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/server/actions/costs", () => ({
  createCost: vi.fn().mockResolvedValue({ success: true }),
  updateCost: vi.fn().mockResolvedValue({ success: true }),
  deleteCost: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/server/actions/chapters", () => ({
  createChapter: vi.fn().mockResolvedValue({ success: true }),
  updateChapter: vi.fn().mockResolvedValue({ success: true }),
  reorderChapters: vi.fn().mockResolvedValue({ success: true }),
  deleteChapter: vi.fn().mockResolvedValue({ success: true }),
  assignStopToChapter: vi.fn().mockResolvedValue({ success: true }),
  suggestChaptersFromCountries: vi.fn().mockResolvedValue({ success: true, created: 0 }),
}));

// Task 7: StopCard's "Add a reminder" menu item opens AddReminderDialog,
// which calls this.
vi.mock("@/server/actions/reminders", () => ({
  addReminder: vi.fn().mockResolvedValue({ success: true, id: "rem-new" }),
}));

// The plan components import ItemFormDialog (createItem/updateItem) and call
// scheduleItem/rescheduleItem/unscheduleItem for the day-aware plan editor.
vi.mock("@/server/actions/items", () => ({
  createItem: vi.fn().mockResolvedValue({ success: true }),
  updateItem: vi.fn().mockResolvedValue({ success: true }),
  scheduleItem: vi.fn().mockResolvedValue({ success: true }),
  unscheduleItem: vi.fn().mockResolvedValue({ success: true }),
  rescheduleItem: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/server/actions/votes", () => ({ upsertVote: vi.fn(), deleteVote: vi.fn() }));
vi.mock("@/server/actions/surprise", () => ({
  setSurprise: vi.fn().mockResolvedValue({ success: true }),
  revealSurprise: vi.fn().mockResolvedValue({ success: true }),
}));
// Day rows call setDayTitle (Task 5) — stub it so these
// tests don't hit the real server action (which imports lib/db → Postgres).
vi.mock("@/server/actions/day-titles", () => ({
  setDayTitle: vi.fn().mockResolvedValue({ success: true }),
}));
// Task 9's Item dialog Photo field imports these — stub so rendering it
// doesn't hit the real server action (which imports lib/db → Postgres).
vi.mock("@/server/actions/item-photo", () => ({
  setItemPhoto: vi.fn().mockResolvedValue({ success: true, attachmentId: "att-new-1" }),
  removeItemPhoto: vi.fn().mockResolvedValue({ success: true }),
}));
// Task 6 added a useRouter() call to StopCard (used to refresh after
// schedule/unschedule/reschedule actions). jsdom has no app router mounted,
// so it must be mocked.
// Stands in for the Add a stop sheet's place search (it would geocode over the network).
vi.mock("@/components/ui/place-combobox", () => ({
  PlaceCombobox: (p: { value: string; onValueChange: (t: string) => void; onPick: (x: unknown) => void }) => (
    <div>
      <input aria-label="Place" value={p.value} onChange={(e) => p.onValueChange(e.target.value)} />
      <button type="button" onClick={() => p.onPick({ name: "Berlin", subtitle: "Berlin, Germany", lat: 52.52, lng: 13.4, countryCode: "de" })}>pick Berlin</button>
    </div>
  ),
}));

// Spec 2026-10-06 §P: the manager loads its dialogs through next/dynamic.
// Preload every loader once so the dialogs render synchronously, as the
// suite below assumes.
const dynamicPreloads = vi.hoisted(() => [] as Array<() => Promise<void>>);
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<React.ComponentType<Record<string, unknown>>>) => {
    let Loaded: React.ComponentType<Record<string, unknown>> | null = null;
    dynamicPreloads.push(async () => {
      Loaded = await loader();
    });
    return function DynamicStub(props: Record<string, unknown>) {
      const C = Loaded;
      if (!C) throw new Error("next/dynamic stub: module not preloaded");
      return <C {...props} />;
    };
  },
}));
beforeAll(async () => {
  await Promise.all(dynamicPreloads.map((preload) => preload()));
});

const { navState, routerReplaceMock, routerRefreshMock } = vi.hoisted(() => ({
  navState: { search: "" },
  routerReplaceMock: vi.fn(),
  routerRefreshMock: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefreshMock, replace: routerReplaceMock }),
  usePathname: () => "/trips/trip-1/plan",
  useSearchParams: () => new URLSearchParams(navState.search),
}));

vi.mock("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

vi.mock("@/components/ui/undo-toast", () => ({ toastWithUndo: vi.fn() }));

vi.mock("@/components/ui/use-toast", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/components/ui/use-toast")>();
  return { ...mod, toast: vi.fn() };
});

// jsdom has no layout engine, so a real dnd-kit pointer/keyboard gesture can't
// be simulated with real coordinates (see the "Task 10: scheduled entities are
// draggable" describe block below). To still exercise the actual production
// handleDragEnd (rather than just asserting a source snippet exists), wrap the
// real DndContext to capture the onDragEnd callback the component wires up to
// it, so a test can invoke it directly with a synthetic DragEndEvent — this
// bypasses dnd-kit's sensor/coordinate machinery entirely rather than trying
// (and failing) to simulate it.
const dndCapture = vi.hoisted(() => ({
  onDragEnd: undefined as ((event: unknown) => void | Promise<void>) | undefined,
  onDragOver: undefined as ((event: unknown) => void) | undefined,
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: React.ComponentProps<typeof actual.DndContext>) => {
      dndCapture.onDragEnd = props.onDragEnd as (event: unknown) => void | Promise<void>;
      dndCapture.onDragOver = props.onDragOver as (event: unknown) => void;
      const ActualDndContext = actual.DndContext;
      return <ActualDndContext {...props} />;
    },
  };
});

import type * as React from "react";
import { deleteStop, moveStop, firmUpSegment, firmUpTrip, createStop, reorderStops, setStopDates, setStopNights, toggleStopPin, makeStopRough } from "@/server/actions/stops";
import { UNDO_FAILED, UNDO_REFUSED } from "@/components/ui/use-undoable-action";
import { toastWithUndo } from "@/components/ui/undo-toast";
import { createTransport, deleteTransport } from "@/server/actions/transport";
import { createAccommodation, deleteAccommodation } from "@/server/actions/accommodation";
import { addReminder } from "@/server/actions/reminders";
import { PlanHeaderActions } from "@/components/plan/plan-header-actions";
import { createChapter, deleteChapter, assignStopToChapter, suggestChaptersFromCountries } from "@/server/actions/chapters";
import { toast } from "@/components/ui/use-toast";
import { setSurprise, revealSurprise } from "@/server/actions/surprise";
import { formatDuration } from "@/lib/transport";
import { ItineraryManager, transportDefaultsFromParams, type ItineraryStop, type ItineraryTransport } from "./itinerary-manager";
import { summariseReorder, undoPayloadFor } from "@/components/plan/plan-editor-copy";
import { PlanBody, usePlanBody } from "@/components/plan/plan-body";
import { setMatchMedia } from "@/test/setup";
import { resetDayCollapse, setDayCollapsed } from "@/lib/plan/day-collapse";
import { reminderItem } from "@/test/helpers/reminder-item";

/** The desktop list — every stop, leg and bookend query goes through it (Task 17 adds a mobile twin). */
const desktop = () => within(screen.getByTestId("plan-desktop-list"));
/** Stands in for the Plan header's Add a stop (PlanHeaderActions), which reaches the manager through PlanBody. */
function HeaderAddStop() {
  const { actions } = usePlanBody();
  return <button onClick={actions.addStop}>header add</button>;
}

function renderPlan(ui: React.ReactElement, open: string[] = [], opts: { today?: string; todayStopId?: string | null } = {}) {
  return render(
    <PlanBody initialOpen={open} today={opts.today ?? "2030-01-01"} todayStopId={opts.todayStopId}>
      {ui}
    </PlanBody>,
  );
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeStop(overrides: Partial<ItineraryStop> = {}): ItineraryStop {
  return {
    id: "stop-1",
    name: "Paris",
    country: "France",
    timezone: null,
    arriveDate: null,
    departDate: null,
    nights: 3,
    pinned: false,
    chapterId: null,
    chapterSortOrder: 0,
    sortOrder: 0,
    notes: null,
    lat: null,
    lng: null,
    accommodations: [],
    ...overrides,
  };
}

const TRIP_ID = "trip-1";

const baseProps = {
  tripId: TRIP_ID,
  initialTransports: [],
  chapters: [],
};

// Shared fixtures for the desktop/mobile list describes (Task 17 moved these
// to file scope so the mobile list tests can reuse them verbatim).
const PARIS = makeStop({ id: "par", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-15", timezone: "Europe/Paris", sortOrder: 0 });
const ROME = makeStop({ id: "rom", name: "Rome", arriveDate: "2026-12-15", departDate: "2026-12-22", timezone: "Europe/Rome", sortOrder: 1 });

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  navState.search = "";
  // Spec 2026-10-06 §D: one Stop list per breakpoint after hydration —
  // desktop by default here; phone tests opt in.
  setMatchMedia((q) => q === "(min-width: 1024px)" || q === "(min-width: 768px)" || q === "(min-width: 640px)");
});

// ---------------------------------------------------------------------------
// 1. Delete confirmation gating
// ---------------------------------------------------------------------------

describe("delete confirmation gating", () => {
  it("does NOT call deleteStop when the confirm dialog is cancelled", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "stop-abc", name: "Rome" });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} />,
    );

    // Delete lives in the Stop card's overflow menu as "Delete {name}"
    await user.click(desktop().getByRole("button", { name: "More actions for Rome" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Delete Rome/ }));

    // Dialog should appear — click Cancel
    const cancelBtn = await screen.findByRole("button", { name: "Cancel" });
    await user.click(cancelBtn);

    expect(deleteStop).not.toHaveBeenCalled();
  });

  it("calls deleteStop with the stop id when the confirm dialog is accepted", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "stop-abc", name: "Rome" });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} />,
    );

    await user.click(desktop().getByRole("button", { name: "More actions for Rome" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Delete Rome/ }));

    // Dialog should appear — click Delete
    const deleteBtn = await screen.findByRole("button", { name: "Delete" });
    await user.click(deleteBtn);

    await waitFor(() => {
      expect(deleteStop).toHaveBeenCalledWith("stop-abc");
    });
  });

  it("ARCH-DAT-1: surfaces the server refusal as a toast when deleteStop resolves success:false", async () => {
    // deleteStop never throws on an authorisation refusal (ARCH-DAT-1b) — it
    // resolves { success: false, errors }. Regression test for the handler
    // silently swallowing that: a stale page (rendered isOwner=true before a
    // role change) still shows the control, but the server still refuses.
    const user = userEvent.setup();
    const stop = makeStop({ id: "stop-abc", name: "Rome" });
    vi.mocked(deleteStop).mockResolvedValueOnce({
      success: false,
      errors: { _: ["Only the trip owner can delete a Stop."] },
    });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} />,
    );

    await user.click(desktop().getByRole("button", { name: "More actions for Rome" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Delete Rome/ }));
    const deleteBtn = await screen.findByRole("button", { name: "Delete" });
    await user.click(deleteBtn);

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "destructive",
          title: "Only the trip owner can delete a Stop.",
        }),
      );
    });
    // The refusal must not be treated as a successful delete: the Stop stays.
    expect(desktop().getByRole("heading", { name: "Rome" })).toBeInTheDocument();
  });

  it("ARCH-DAT-1: hides the Delete Stop control for a non-owner", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "stop-abc", name: "Rome" });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} isOwner={false} />,
    );

    expect(desktop().queryByRole("button", { name: /^Delete Rome/ })).not.toBeInTheDocument();
    await user.click(desktop().getByRole("button", { name: "More actions for Rome" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^Delete Rome/ })).not.toBeInTheDocument();
  });

  it("shows the stop name in the delete dialog title", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "stop-abc", name: "Rome" });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} />,
    );

    await user.click(desktop().getByRole("button", { name: "More actions for Rome" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Delete Rome/ }));

    // Dialog title contains the stop name in quotes
    expect(await screen.findByText(/Delete “Rome”\?/)).toBeInTheDocument();
  });

  it("shows the stop name in the make-rough dialog title", async () => {
    const user = userEvent.setup();
    // A dated stop has a "Make rough" action in the overflow menu
    const stop = makeStop({
      id: "stop-abc",
      name: "Venice",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
    });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} />,
    );

    // Open the Stop card's overflow menu and click Make rough
    await user.click(desktop().getByRole("button", { name: "More actions for Venice" }));
    await user.click(await screen.findByRole("menuitem", { name: /make rough/i }));

    // Dialog title contains the stop name in quotes
    expect(await screen.findByText(/Make “Venice” rough again\?/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 2. Reorder wiring
// ---------------------------------------------------------------------------

describe("reorder controls", () => {
  it("calls moveStop(stopId, 'down') when the move-down overflow item is clicked", async () => {
    const user = userEvent.setup();
    // Two stops so neither is first-and-last simultaneously (otherwise both buttons disabled)
    const stopA = makeStop({ id: "s-1", name: "Paris", sortOrder: 0 });
    const stopB = makeStop({ id: "s-2", name: "Berlin", sortOrder: 1 });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stopA, stopB]} />,
    );

    // Inline desktop arrows are retired. Reorder is now in the overflow menu (rough stops only).
    // Open the Paris overflow menu and click "Move down".
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move down" }));

    await waitFor(() => {
      expect(moveStop).toHaveBeenCalledWith("s-1", "down");
    });
  });

  it("calls moveStop(stopId, 'up') when the move-up overflow item is clicked", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-1", name: "Paris", sortOrder: 0 });
    const stopB = makeStop({ id: "s-2", name: "Berlin", sortOrder: 1 });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stopA, stopB]} />,
    );

    // Berlin is last (not first) → move-up item should be enabled.
    await user.click(desktop().getByRole("button", { name: "More actions for Berlin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));

    await waitFor(() => {
      expect(moveStop).toHaveBeenCalledWith("s-2", "up");
    });
  });

  it("move-up overflow item is disabled for the first stop", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s-1", name: "Paris", sortOrder: 0 });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />);

    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    const upItem = await screen.findByRole("menuitem", { name: "Move up" });
    expect(upItem).toHaveAttribute("data-disabled");
  });

  it("move-down overflow item is disabled for the last stop", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s-1", name: "Paris", sortOrder: 0 });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />);

    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    const downItem = await screen.findByRole("menuitem", { name: "Move down" });
    expect(downItem).toHaveAttribute("data-disabled");
  });
});

// ---------------------------------------------------------------------------
// 3. Firm up → firmUpSegment + conflict path
// ---------------------------------------------------------------------------

const ROUGH_CHAPTER = { id: "ch-1", name: "France", colour: "rose", startDate: null, endDate: null, sortOrder: 0 };

// The ungrouped per-segment "Firm up" is gone (deviation 7); a rough chapter
// divider carries its own "Firm up" pill.
describe("firm-up (Firm up)", () => {
  const roughInChapter = () => makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null, chapterId: "ch-1" });

  it("surfaces a toast when firmUpSegment returns conflicts", async () => {
    vi.mocked(firmUpSegment).mockResolvedValueOnce({
      success: true,
      conflicts: [{ stopId: "s-1", message: "Pinned date collision" }],
    });

    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[roughInChapter()]} chapters={[ROUGH_CHAPTER]} />);

    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^firm up$/i }));

    await waitFor(() => {
      expect(firmUpSegment).toHaveBeenCalledWith({ tripId: TRIP_ID, chapterId: "ch-1", forkId: undefined });
    });
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringMatching(/heads up/i),
      }),
    );
  });

  it("shows a destructive toast when firmUpSegment returns an anchorDate error", async () => {
    vi.mocked(firmUpSegment).mockResolvedValueOnce({
      success: false,
      errors: { anchorDate: ["Pick a start date for this leg first."] },
    });

    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[roughInChapter()]} chapters={[ROUGH_CHAPTER]} />);

    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^firm up$/i }));

    await waitFor(() => {
      expect(firmUpSegment).toHaveBeenCalled();
    });
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: "destructive",
      }),
    );
  });

  it("offers no ungrouped per-segment Firm up — the top row's 'Firm up all stops' covers it", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[makeStop({ arriveDate: null, departDate: null })]} />);
    expect(desktop().queryByRole("button", { name: /^firm up$/i })).toBeNull();
    expect(desktop().getByRole("button", { name: "Firm up all stops" })).toBeInTheDocument();
  });

  it("keeps the Firm up button inside its banner, grouped or not", () => {
    const rough = makeStop({ arriveDate: null, departDate: null });
    const { unmount } = renderPlan(<ItineraryManager {...baseProps} initialStops={[rough]} />);
    const banner = desktop().getByRole("button", { name: "Firm up all stops" }).parentElement as HTMLElement;
    expect(banner).toHaveClass("min-h-14", "py-2");
    expect(banner).not.toHaveClass("h-11");
    unmount();

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[{ ...rough, chapterId: "ch-1" }]}
        chapters={[{ id: "ch-1", name: "France", colour: "rose", startDate: null, endDate: null, sortOrder: 0 }]}
      />,
    );
    const grouped = desktop().getByRole("button", { name: "Firm up all stops" }).parentElement as HTMLElement;
    expect(grouped).toHaveClass("min-h-14", "py-2");
    expect(grouped).not.toHaveClass("h-11");
  });
});

// ---------------------------------------------------------------------------
// 4. Optimistic pending state
// ---------------------------------------------------------------------------

describe("optimistic pending state", () => {
  it("disables 'Firm up all stops' while the action is in flight and re-enables after", async () => {
    let resolveAction!: (v: { success: true }) => void;
    const pendingPromise = new Promise<{ success: true }>((res) => {
      resolveAction = res;
    });
    vi.mocked(firmUpTrip).mockReturnValueOnce(pendingPromise);

    const user = userEvent.setup();
    const stop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />);

    const firmUpBtn = desktop().getByRole("button", { name: "Firm up all stops" });
    expect(firmUpBtn).not.toBeDisabled();

    await user.click(firmUpBtn);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^firm up$/i }));

    await waitFor(() => {
      expect(desktop().getByRole("button", { name: /firm up all stops/i })).toBeDisabled();
    });

    resolveAction({ success: true });

    await waitFor(() => {
      expect(desktop().getByRole("button", { name: "Firm up all stops" })).not.toBeDisabled();
    });
  });

  it("delete-stop dialog's own Delete button enters a pending state while deleteStop is in flight", async () => {
    // ARCH-DAT-4: the delete confirmation is now DeleteStopDialog (it fetches
    // a loss preview before deleting), so the in-flight indicator moved from
    // the StopCard row itself (the old plain useConfirm flow) to the dialog's
    // own Delete button — same place PromoteForkDialog shows its spinner.
    let resolveDelete!: (v: { success: true }) => void;
    const pendingPromise = new Promise<{ success: true }>((res) => {
      resolveDelete = res;
    });
    vi.mocked(deleteStop).mockReturnValueOnce(pendingPromise);

    const user = userEvent.setup();
    const stop = makeStop({ id: "s-1", name: "Paris" });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stop]} />,
    );

    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Delete Paris/ }));

    // Confirm the dialog
    const dialog = await screen.findByRole("dialog");
    const deleteBtn = within(dialog).getByRole("button", { name: "Delete" });
    await user.click(deleteBtn);

    // While in-flight, the dialog's own Delete button is disabled; Cancel is too.
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();
      expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    });

    resolveDelete({ success: true });

    // Resolving closes the dialog.
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// 5. Rough chapters on an empty trip
//    Regression: a date-less chapter must be visible (and accept rough stops)
//    even before any stop exists, instead of being hidden behind the empty state.
// ---------------------------------------------------------------------------

describe("rough chapters with no stops yet", () => {
  it("renders a date-less chapter even when the trip has zero stops", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[]}
        chapters={[
          { id: "ch-1", name: "France", colour: "rose", startDate: null, endDate: null, sortOrder: 0 },
        ]}
      />,
    );

    // The chapter must be visible so rough stops can be added into it...
    expect(desktop().getByText("France")).toBeInTheDocument();
    // ...and we must NOT be stuck on the bare "No stops yet" empty state.
    expect(screen.queryByRole("heading", { name: "No stops yet" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 5b. Empty-state heading when there are zero stops and no chapters
// ---------------------------------------------------------------------------

describe("zero-stops empty state", () => {
  it("renders 'No stops yet' when there are no stops and no chapters, and 'Add a stop' opens the add-stop dialog", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[]} chapters={[]} />);
    expect(screen.getByRole("heading", { name: "No stops yet" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a stop" }));
    expect(await screen.findByRole("dialog", { name: "Add a Stop" })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 6. Drag handle smoke tests
// ---------------------------------------------------------------------------

describe("drag handle rendering", () => {
  it("renders a reorder handle for a rough stop (no dates)", () => {
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[roughStop]} />,
    );

    // The SortableStop wrapper renders a grip button with aria-label "Reorder <name>"
    expect(desktop().getByLabelText(/reorder paris/i)).toBeInTheDocument();
  });

  it("renders a reorder handle for a scheduled (dated) stop (ADR 0021)", () => {
    // ADR 0021 reverses the old ADR 0014 rough-only rule: dated stops are
    // draggable now, so they carry a reorder handle too.
    const datedStop = makeStop({
      id: "s-1",
      name: "Berlin",
      arriveDate: "2026-07-01",
      departDate: "2026-07-05",
    });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[datedStop]} />,
    );

    expect(desktop().getByLabelText(/reorder berlin/i)).toBeInTheDocument();
  });

  it("renders a reorder handle on every stop when all stops are dated (ADR 0021)", () => {
    const stops = [
      makeStop({ id: "s-1", name: "Rome", arriveDate: "2026-07-01", departDate: "2026-07-03" }),
      makeStop({ id: "s-2", name: "Milan", arriveDate: "2026-07-03", departDate: "2026-07-06" }),
    ];

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={stops} />,
    );

    expect(desktop().queryAllByLabelText(/reorder/i)).toHaveLength(2);
  });

  // dnd-kit's fallback ids come from a module-global counter, so a server that
  // has rendered the Plan before would hand out different ids than the client.
  it("drag handles' aria-describedby is the same on every render (no hydration mismatch)", () => {
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });
    const describedBy = () =>
      screen.getAllByTestId("drag-handle-stop").map((el) => el.getAttribute("aria-describedby"));

    const first = renderPlan(<ItineraryManager {...baseProps} initialStops={[roughStop]} />);
    const ids = describedBy();
    first.unmount();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[roughStop]} />);

    expect(describedBy()).toEqual(ids);
  });

  it("stop drag handle carries data-testid='drag-handle-stop'", () => {
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[roughStop]} />,
    );

    expect(desktop().getByTestId("drag-handle-stop")).toBeInTheDocument();
  });

  it("chapter drag handle carries data-testid='drag-handle-chapter'", () => {
    const chapter = {
      id: "ch-1",
      name: "France",
      colour: "rose" as const,
      startDate: null,
      endDate: null,
      sortOrder: 0,
    };
    const roughStop = makeStop({
      id: "s-1",
      name: "Paris",
      arriveDate: null,
      departDate: null,
      chapterId: "ch-1",
    });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[roughStop]} chapters={[chapter]} />,
    );

    expect(desktop().getByTestId("drag-handle-chapter")).toBeInTheDocument();
  });

  // LA-037: drag handles get an invisible 44px coarse-pointer tap target.
  it("stop drag handle has a 44px tap target (LA-037)", () => {
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[roughStop]} />,
    );

    expect(desktop().getByTestId("drag-handle-stop").className).toContain("tap-target");
  });

  it("a dated stop's handle shows on hover/focus only; a rough stop's always (deviation 3)", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[
          makeStop({ id: "d", name: "Rome", arriveDate: "2026-07-01", departDate: "2026-07-03", sortOrder: 0 }),
          makeStop({ id: "r", name: "Milan", sortOrder: 1 }),
        ]}
      />,
    );
    expect(desktop().getByLabelText("Reorder Rome").className).toContain("pointer-fine:opacity-0");
    expect(desktop().getByLabelText("Reorder Rome").className).toContain("group-hover/row:opacity-100");
    expect(desktop().getByLabelText("Reorder Milan").className).not.toContain("opacity-0");
  });
});

// ---------------------------------------------------------------------------
// 7. Whole-trip firm-up confirm dialog
// ---------------------------------------------------------------------------

describe("whole-trip firm-up confirm dialog", () => {
  it("opens a confirm dialog with rough-stop count when 'Firm up all stops' is clicked", async () => {
    const user = userEvent.setup();
    const roughStop1 = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });
    const roughStop2 = makeStop({ id: "s-2", name: "Berlin", arriveDate: null, departDate: null, sortOrder: 1 });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop1, roughStop2]}
        tripStartDate="2026-08-01"
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Firm up all stops" }));

    // Dialog should appear with rough count in its content
    expect(await screen.findByText(/2 rough stop/i)).toBeInTheDocument();
  });

  it("fires firmUpTrip only after the user confirms", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop]}
        tripStartDate="2026-08-01"
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Firm up all stops" }));

    // firmUpTrip should NOT have been called yet
    expect(firmUpTrip).not.toHaveBeenCalled();

    // Confirm the dialog — scope to it since its confirm button shares the
    // "Firm up" wording with the triggers still on the page
    const dialog = await screen.findByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /^firm up$/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(firmUpTrip).toHaveBeenCalledWith(TRIP_ID, undefined, undefined);
    });
  });

  it("does NOT fire firmUpTrip when the dialog is cancelled", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop]}
        tripStartDate="2026-08-01"
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Firm up all stops" }));

    const cancelBtn = await screen.findByRole("button", { name: /cancel/i });
    await user.click(cancelBtn);

    expect(firmUpTrip).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 8. Per-chapter firm-up confirm dialog
// ---------------------------------------------------------------------------

describe("per-chapter firm-up confirm dialog", () => {
  it("opens a confirm dialog with the chapter rough-stop count when 'Firm up' is clicked on a rough chapter", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({
      id: "s-1",
      name: "Lyon",
      arriveDate: null,
      departDate: null,
      chapterId: "ch-1",
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop]}
        chapters={[{ id: "ch-1", name: "France", colour: "rose", startDate: null, endDate: null, sortOrder: 0 }]}
      />,
    );

    // The chapter header has a "Firm up" button (exact match, not the prominent "Firm up all stops")
    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));

    // Dialog should appear with rough count
    expect(await screen.findByText(/1 rough stop/i)).toBeInTheDocument();
  });

  it("fires firmUpSegment only after the user confirms per-chapter dialog", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({
      id: "s-1",
      name: "Lyon",
      arriveDate: null,
      departDate: null,
      chapterId: "ch-1",
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop]}
        chapters={[{ id: "ch-1", name: "France", colour: "rose", startDate: null, endDate: null, sortOrder: 0 }]}
      />,
    );

    // Use exact match to target the per-chapter "Firm up" (not "Firm up all stops")
    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));

    // Not called yet
    expect(firmUpSegment).not.toHaveBeenCalled();

    // Confirm the dialog — scope to it since its confirm button shares the
    // trigger's "Firm up" text
    const dialog = await screen.findByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /^firm up$/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(firmUpSegment).toHaveBeenCalledWith({ tripId: TRIP_ID, chapterId: "ch-1", forkId: undefined });
    });
  });

  it("does NOT fire firmUpSegment when the per-chapter dialog is cancelled", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({
      id: "s-1",
      name: "Lyon",
      arriveDate: null,
      departDate: null,
      chapterId: "ch-1",
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop]}
        chapters={[{ id: "ch-1", name: "France", colour: "rose", startDate: null, endDate: null, sortOrder: 0 }]}
      />,
    );

    // Use exact match to target the per-chapter "Firm up" (not "Firm up all stops")
    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));

    const cancelBtn = await screen.findByRole("button", { name: /cancel/i });
    await user.click(cancelBtn);

    expect(firmUpSegment).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 10. Fork-aware action forwarding
// ---------------------------------------------------------------------------

const FORK_ID = "fork-abc";

describe("fork-aware firmUpSegment", () => {
  it("calls firmUpSegment with forkId when ItineraryManager has forkId prop", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null, chapterId: "ch-1" });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stop]}
        chapters={[ROUGH_CHAPTER]}
        forkId={FORK_ID}
      />,
    );

    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^firm up$/i }));

    await waitFor(() => {
      expect(firmUpSegment).toHaveBeenCalledWith({
        tripId: TRIP_ID,
        chapterId: "ch-1",
        forkId: FORK_ID,
      });
    });
  });
});

describe("fork-aware firmUpTrip", () => {
  it("calls firmUpTrip with forkId as the third arg when ItineraryManager has forkId prop", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stop]}
        forkId={FORK_ID}
        tripStartDate="2026-08-01"
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Firm up all stops" }));
    // Confirm the dialog — scope to it since its confirm button shares the
    // "Firm up" wording with the triggers still on the page
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^firm up$/i }));

    await waitFor(() => {
      expect(firmUpTrip).toHaveBeenCalledWith(TRIP_ID, undefined, FORK_ID);
    });
  });
});

describe("fork-aware createStop", () => {
  it("calls createStop with forkId (and after the last stop) when the Add a stop sheet is submitted with a forkId prop", async () => {
    const user = userEvent.setup();

    renderPlan(
      <>
        <HeaderAddStop />
        <ItineraryManager
          {...baseProps}
          initialStops={[makeStop()]}
          forkId={FORK_ID}
        />
      </>,
    );

    // Open the Add stop dialog the way the Plan header does, through PlanBody's actions.
    await user.click(screen.getByRole("button", { name: "header add" }));

    // The stop is rough (no trip start, nothing dated), so it opens on Roughly.
    await user.click(await screen.findByRole("button", { name: "pick Berlin" }));
    await user.click(screen.getByRole("button", { name: "Add Berlin" }));

    await waitFor(() => {
      expect(createStop).toHaveBeenCalledWith(
        TRIP_ID,
        { mode: "rough", name: "Berlin", country: "Germany", nights: 3, lat: 52.52, lng: 13.4, countryCode: "de", chapterId: null },
        FORK_ID,
        "stop-1",
      );
    });
  });
});

describe("Suggest from countries in-flight guard", () => {
  it("a second Suggest while the first is still pending does not call the action again", async () => {
    const user = userEvent.setup();
    let resolve!: (r: { success: true; created: number }) => void;
    vi.mocked(suggestChaptersFromCountries).mockImplementationOnce(
      () => new Promise((r) => { resolve = r; }) as ReturnType<typeof suggestChaptersFromCountries>,
    );
    function Trigger() {
      const { actions } = usePlanBody();
      return <button onClick={actions.suggestChapters}>header suggest</button>;
    }
    render(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <Trigger />
        <ItineraryManager {...baseProps} initialStops={[makeStop()]} />
      </PlanBody>,
    );
    await user.click(screen.getByRole("button", { name: "header suggest" }));
    await user.click(screen.getByRole("button", { name: "header suggest" }));
    expect(suggestChaptersFromCountries).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ success: true, created: 0 }));
    await user.click(screen.getByRole("button", { name: "header suggest" }));
    await waitFor(() => expect(suggestChaptersFromCountries).toHaveBeenCalledTimes(2));
  });
});

describe("Suggest from countries says it is working", () => {
  it("the Chapters menu button is busy and off while the suggestion runs, and back after", async () => {
    const user = userEvent.setup();
    let resolve!: (r: { success: true; created: number }) => void;
    vi.mocked(suggestChaptersFromCountries).mockImplementationOnce(
      () => new Promise((r) => { resolve = r; }) as ReturnType<typeof suggestChaptersFromCountries>,
    );
    render(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <PlanHeaderActions tripId={TRIP_ID} chaptersEnabled aiConfigured={false} />
        <ItineraryManager {...baseProps} initialStops={[makeStop()]} />
      </PlanBody>,
    );
    const chapters = screen.getByRole("button", { name: "Chapters" });
    expect(chapters).not.toHaveAttribute("aria-busy");
    await user.click(chapters);
    await user.click(await screen.findByRole("menuitem", { name: "Suggest from countries" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Chapters" })).toHaveAttribute("aria-busy", "true"));
    expect(screen.getByRole("button", { name: "Chapters" })).toBeDisabled();
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Suggest from countries" })).toBeNull());
    expect(suggestChaptersFromCountries).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ success: true, created: 0 }));
    expect(screen.getByRole("button", { name: "Chapters" })).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("button", { name: "Chapters" })).toBeEnabled();
  });
});

describe("fork-aware createChapter", () => {
  it("calls createChapter with forkId when the New chapter dialog is submitted with a forkId prop", async () => {
    const user = userEvent.setup();

    function Trigger() {
      const { actions } = usePlanBody();
      return <button onClick={actions.newChapter}>header new chapter</button>;
    }
    render(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <Trigger />
        <ItineraryManager {...baseProps} initialStops={[]} forkId={FORK_ID} />
      </PlanBody>,
    );

    // New chapter is registered with PlanBody (the Plan header's Chapters pill).
    await user.click(screen.getByRole("button", { name: "header new chapter" }));

    // Fill in the chapter name (required)
    const nameInput = await screen.findByPlaceholderText(/e\.g\. France/i);
    await user.type(nameInput, "Germany");

    // Submit the form
    const submitBtn = screen.getByRole("button", { name: /^add chapter$/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(createChapter).toHaveBeenCalledWith(
        TRIP_ID,
        expect.objectContaining({ name: "Germany" }),
        undefined, // originStopId
        FORK_ID,
      );
    });
  });
});

describe("fork-aware createTransport", () => {
  it("calls createTransport with forkId when the Add transport dialog is submitted with a forkId prop", async () => {
    const user = userEvent.setup();

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[
          makeStop({ id: "s-1", name: "Paris", arriveDate: "2026-08-01", departDate: "2026-08-04", sortOrder: 0 }),
          makeStop({ id: "s-2", name: "Berlin", arriveDate: "2026-08-04", departDate: "2026-08-07", sortOrder: 1 }),
        ]}
        forkId={FORK_ID}
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Add transport from Paris to Berlin" }));
    const submitBtn = await screen.findByRole("button", { name: /^add flight$/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(createTransport).toHaveBeenCalledWith(
        TRIP_ID,
        expect.anything(),
        FORK_ID,
      );
    });
  });
});

describe("fork-aware createAccommodation", () => {
  it("calls createAccommodation with forkId when the Add accommodation dialog is submitted with a forkId prop", async () => {
    const user = userEvent.setup();

    // Need a dated stop to show the "Add accommodation" button
    const datedStop = makeStop({
      id: "s-dated",
      name: "Vienna",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[datedStop]}
        forkId={FORK_ID}
      />,
      ["s-dated"],
    );

    // The open body's stay panel: "No bed yet · + Add a stay" (named exactly,
    // not by a loose regex — the folded-row chip is now also "… add a stay").
    await user.click(desktop().getByRole("button", { name: "+ Add a stay" }));

    // Fill in the name (required)
    const nameInput = await screen.findByPlaceholderText(/e\.g\. Hilton/i);
    await user.type(nameInput, "Hotel Berlin");

    // Submit
    await user.click(screen.getByRole("button", { name: /^add accommodation$/i }));

    await waitFor(() => {
      expect(createAccommodation).toHaveBeenCalledWith(
        expect.objectContaining({ stopId: "s-dated", name: "Hotel Berlin" }),
        FORK_ID,
      );
    });
  });
});

// ---------------------------------------------------------------------------
// Add a stay from the open body (PLAN.md §4.1). A rough stop's stay panel is
// inert ("Needs dates first") — the body offers "Give it dates" instead.
// ---------------------------------------------------------------------------

describe("Add a stay from the open body", () => {
  it("a rough stop's stay panel is inert and the body offers 'Give it dates'", () => {
    const stop = makeStop({ id: "s1", name: "Rome", arriveDate: null, departDate: null });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />, ["s1"]);
    expect(desktop().getByText("Needs dates first")).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: /add a stay/i })).toBeNull();
    expect(desktop().getByRole("button", { name: "Give it dates" })).toBeInTheDocument();
  });

  it("opens the accommodation form directly on a dated stop", async () => {
    const user = userEvent.setup();
    const stop = makeStop({
      id: "s2",
      name: "Paris",
      arriveDate: "2026-06-04",
      departDate: "2026-06-07",
    });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />, ["s2"]);

    await user.click(desktop().getByRole("button", { name: "+ Add a stay" }));

    expect(await screen.findByLabelText(/accommodation name/i)).toBeInTheDocument();
    expect(screen.queryByText(/has no dates yet/i)).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// 12. Delete/remove chapter — empty chapter card
// ---------------------------------------------------------------------------

describe("empty chapter remove control", () => {
  const emptyChapter = {
    id: "ch-empty",
    name: "Asia",
    colour: "rose" as const,
    startDate: null,
    endDate: null,
    sortOrder: 0,
  };

  it("renders a 'Remove Asia chapter' button on an empty chapter card", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[]}
        chapters={[emptyChapter]}
      />,
    );

    const button = desktop().getByRole("button", { name: "Remove Asia chapter" });
    expect(button).toBeInTheDocument();
    // ADR 0029 / ARCH-CMP-4: the icon is visible at size-8 (32px), not the old h-7 w-7.
    expect(button.className).toMatch(/\bsize-8\b/);
    expect(button.className).not.toMatch(/\bh-7\b|\bw-7\b/);
    expect(button.className).toMatch(/\btap-target\b/);
  });

  it("does NOT call deleteChapter when the confirm dialog is cancelled", async () => {
    const user = userEvent.setup();

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[]}
        chapters={[emptyChapter]}
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Remove Asia chapter" }));

    const cancelBtn = await screen.findByRole("button", { name: "Cancel" });
    await user.click(cancelBtn);

    expect(deleteChapter).not.toHaveBeenCalled();
  });

  it("calls deleteChapter with the chapter id when confirmed", async () => {
    const user = userEvent.setup();

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[]}
        chapters={[emptyChapter]}
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Remove Asia chapter" }));

    const removeBtn = await screen.findByRole("button", { name: "Remove" });
    await user.click(removeBtn);

    await waitFor(() => {
      expect(deleteChapter).toHaveBeenCalledWith("ch-empty");
    });
  });

  it("shows an error toast instead of crashing when deleteChapter rejects (P2-1 regression)", async () => {
    vi.mocked(deleteChapter).mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[]}
        chapters={[emptyChapter]}
      />,
    );

    await user.click(desktop().getByRole("button", { name: "Remove Asia chapter" }));

    const removeBtn = await screen.findByRole("button", { name: "Remove" });
    await user.click(removeBtn);

    await waitFor(() => {
      expect(deleteChapter).toHaveBeenCalledWith("ch-empty");
    });
    // Card 2.H: a rejection now carries the handler's own failure copy.
    await waitFor(() =>
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "destructive",
          title: "Couldn’t remove that chapter.",
        }),
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Task 10: draggable scheduled entities + Undo toast (ADR 0021)
//
// jsdom has no layout engine and dnd-kit pointer dragging can't be simulated
// with real coordinates, so the RAW pointer gesture is left to manual
// verification. Here we assert the wiring that makes a scheduled drag possible:
//   - dated stops now carry a drag handle (SortableStop is applied to ALL stops)
//   - dated chapter headers now carry a drag handle (SortableChapterHeader)
//   - the pure toast-summary helper used on the scheduled drop path
// ---------------------------------------------------------------------------

describe("Task 10: scheduled entities are draggable (wiring)", () => {
  it("renders a reorder drag handle on a DATED (scheduled) stop", () => {
    const dated = makeStop({
      id: "d-1",
      name: "Venice",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
    });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[dated]} />);

    // SortableStop provides an aria-label="Reorder {name}" grip button.
    // Previously only rough stops got this; ADR 0021 gives it to dated stops too.
    expect(
      desktop().getByRole("button", { name: "Reorder Venice" }),
    ).toBeInTheDocument();
  });

  it("renders a reorder drag handle on a DATED chapter header", () => {
    const datedChapter = {
      id: "ch-dated",
      name: "Italy",
      colour: "rose" as const,
      startDate: "2026-08-01",
      endDate: "2026-08-10",
      sortOrder: 0,
    };
    const dated = makeStop({
      id: "d-1",
      name: "Venice",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
      chapterId: "ch-dated",
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[dated]}
        chapters={[datedChapter]}
      />,
    );

    // A populated dated chapter now gets a "Reorder chapter" handle in its header.
    expect(
      desktop().getByRole("button", { name: "Reorder chapter" }),
    ).toBeInTheDocument();
  });

  it("still renders a reorder drag handle on a ROUGH stop (unchanged)", () => {
    const rough = makeStop({ id: "r-1", name: "Paris", arriveDate: null, departDate: null });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[rough]} />);
    expect(
      desktop().getByRole("button", { name: "Reorder Paris" }),
    ).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Task 10: dates-rule rendering (ADR 0038) — a scheduled stop's position IS
// its dates, so the editor must render scheduled stops in date order even
// when the caller (a test fixture, or — before this task — the page loader)
// hands them over sorted some other way.
// ---------------------------------------------------------------------------

describe("Task 10: dates-rule rendering order (ADR 0038)", () => {
  it("renders scheduled stops in date order even when the fixture lists them out of order", () => {
    const later = makeStop({
      id: "s-later",
      name: "Florence",
      arriveDate: "2026-08-10",
      departDate: "2026-08-13",
      sortOrder: 0,
    });
    const earlier = makeStop({
      id: "s-earlier",
      name: "Venice",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
      sortOrder: 1,
    });

    // Fixture order is deliberately reversed (later date first, lower sortOrder)
    // to prove rendering follows dates, not array/sortOrder position.
    renderPlan(<ItineraryManager {...baseProps} initialStops={[later, earlier]} />);

    const names = desktop()
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(names).toEqual(["Venice", "Florence"]);
  });
});

// ---------------------------------------------------------------------------
// Task 10: a blocked pinned-stop drag must not corrupt local state (ADR 0038)
//
// handleDragOver previews a cross-container move by showing the dragged stop
// in the hovered chapter WHILE the gesture is in progress (dnd-kit fires
// onDragOver repeatedly as the pointer crosses containers, before onDragEnd
// on drop). The pinned guard blocks the drop; the hover must not leave a
// stale chapterId behind to ship to the server on some LATER, unrelated drag
// (whichever reorder runs next sends the full stop list, chapterId included).
// Since card 2.G the preview is display-only state, outside the plan
// editor's rows; this keeps the scenario covered end to end. The DndContext
// capture mock above stays for this and the item-drag tests.
// ---------------------------------------------------------------------------

describe("Task 10: blocked pinned-stop drag doesn't corrupt chapterId (regression, ADR 0038)", () => {
  it("does not leave a pinned scheduled stop's chapterId mutated by a hover, even after the drop is blocked", async () => {
    const pinned = makeStop({
      id: "s-pinned",
      name: "Rome",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
      pinned: true,
      chapterId: null,
      sortOrder: 0,
    });
    const other = makeStop({
      id: "s-other",
      name: "Naples",
      arriveDate: "2026-08-05",
      departDate: "2026-08-08",
      pinned: false,
      chapterId: "chB",
      sortOrder: 1,
    });
    const chapterB = {
      id: "chB",
      name: "Coastal leg",
      colour: "rose" as const,
      startDate: "2026-08-05",
      endDate: "2026-08-08",
      sortOrder: 0,
    };

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[pinned, other]} chapters={[chapterB]} />,
    );

    expect(dndCapture.onDragOver).toBeDefined();
    expect(dndCapture.onDragEnd).toBeDefined();

    // Hover the pinned stop over chapter B's container mid-drag — without the
    // handleDragOver guard this optimistically stamps chapterId "chB" onto it.
    act(() => {
      dndCapture.onDragOver!({
        active: { id: "s-pinned", data: { current: { type: "stop" } } },
        over: { id: "chB", data: { current: {} } },
      });
    });

    // Drop — blocked by the handleDragEnd pinned guard (asserted separately above).
    await act(async () => {
      await dndCapture.onDragEnd!({
        active: { id: "s-pinned", data: { current: { type: "stop" } } },
        over: { id: "chB", data: { current: {} } },
      });
    });

    // A later, unrelated legitimate drag (moving "other") persists the whole
    // stop list, chapterId included — this is where a corrupted pinned-stop
    // chapterId from the earlier hover would leak to the server.
    await act(async () => {
      await dndCapture.onDragEnd!({
        active: { id: "s-other", data: { current: { type: "stop" } } },
        over: { id: "s-pinned", data: { current: { type: "stop" } } },
      });
    });

    expect(reorderStops).toHaveBeenCalledTimes(1);
    const items = vi.mocked(reorderStops).mock.calls[0][1] as { id: string; chapterId: string | null }[];
    const pinnedItem = items.find((i) => i.id === "s-pinned");
    expect(pinnedItem?.chapterId).toBeNull();
  });
});

describe("a stop dragged over its own preview (card 2.G fix round 1)", () => {
  it("keeps the preview in the hovered chapter and drops the stop there", async () => {
    const chR = { id: "chR", name: "Asia", colour: "rose" as const, startDate: null, endDate: null, sortOrder: 0 };
    const a = makeStop({ id: "s-a", name: "Athens", chapterId: null, sortOrder: 0 });
    const b = makeStop({ id: "s-b", name: "Bangkok", chapterId: "chR", sortOrder: 1 });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[a, b]} chapters={[chR]} />);
    expect(desktop().getByText("1 stop · rough")).toBeInTheDocument();

    const stopDrag = { id: "s-a", data: { current: { type: "stop" } } };
    // Hover Asia's container: the preview shows Athens inside it.
    act(() => { dndCapture.onDragOver!({ active: stopDrag, over: { id: "chR", data: { current: {} } } }); });
    expect(desktop().getByText("2 stops · rough")).toBeInTheDocument();
    // closestCenter now finds Athens's own (previewed) droppable under the pointer: no flicker.
    act(() => { dndCapture.onDragOver!({ active: stopDrag, over: { id: "s-a", data: { current: { type: "stop" } } } }); });
    expect(desktop().getByText("2 stops · rough")).toBeInTheDocument();

    await act(async () => {
      await dndCapture.onDragEnd!({ active: stopDrag, over: { id: "s-a", data: { current: { type: "stop" } } } });
    });
    expect(reorderStops).toHaveBeenCalledTimes(1);
    const items = vi.mocked(reorderStops).mock.calls[0][1] as { id: string; chapterId: string | null }[];
    expect(items.find((i) => i.id === "s-a")?.chapterId).toBe("chR");
    expect(desktop().getByText("2 stops · rough")).toBeInTheDocument();
  });
});

describe("Task 10: summariseReorder (Undo toast copy)", () => {
  it("names the moved entity and the count of shifted stops (plural)", () => {
    const { title, description } = summariseReorder(
      "Florence",
      [
        { id: "a", arriveDate: "2026-07-10", departDate: "2026-07-13" },
        { id: "b", arriveDate: "2026-07-13", departDate: "2026-07-15" },
      ],
      [],
    );
    expect(title).toBe("Moved Florence; 2 stops had dates shifted");
    expect(description).toBeUndefined();
  });

  it("uses the singular 'stop' for a single shifted date", () => {
    const { title } = summariseReorder(
      "Rome",
      [{ id: "a", arriveDate: "2026-07-10", departDate: "2026-07-13" }],
      [],
    );
    expect(title).toBe("Moved Rome; 1 stop had dates shifted");
  });

  it("omits the shift clause when nothing shifted", () => {
    const { title } = summariseReorder("Rome", [], []);
    expect(title).toBe("Moved Rome");
  });

  it("adds a pinned-conflict note to the description when a pin no longer fits", () => {
    const { description } = summariseReorder(
      "Rome",
      [{ id: "a", arriveDate: "2026-07-10", departDate: "2026-07-13" }],
      [{ stopId: "p", message: "pin can’t fit" }],
    );
    expect(description).toMatch(/pinned stop no longer fits/i);
    expect(description).toMatch(/flags/i);
  });
});

describe("undoPayloadFor (the Undo of a payload shift)", () => {
  it("inverts a plain date shift, writing no stopId", () => {
    expect(
      undoPayloadFor({
        items: [{ id: "louvre", date: "2026-06-16", prevDate: "2026-06-14" }],
        accommodations: [
          { id: "hotel", checkIn: "2026-06-14", checkOut: "2026-06-17", prevCheckIn: "2026-06-12", prevCheckOut: "2026-06-15" },
        ],
      }),
    ).toEqual({
      items: [{ id: "louvre", date: "2026-06-14" }],
      accommodations: [{ id: "hotel", checkIn: "2026-06-12", checkOut: "2026-06-15" }],
    });
  });

  it("inverts an un-slot back to its date", () => {
    expect(
      undoPayloadFor({ items: [{ id: "x", date: null, prevDate: "2026-06-15" }], accommodations: [] }).items,
    ).toEqual([{ id: "x", date: "2026-06-15" }]);
  });

  // ADR 0055: shortening a stop can hand an item to the stop that still covers
  // its day. The date is identical either side of that re-file, so the owning
  // stop is the only thing Undo has to go on — drop it and the item's Cost
  // stays on the new stop's Budget line after an Undo that claimed to revert.
  it("restores the previous owning stop when the item was re-filed", () => {
    expect(
      undoPayloadFor({
        items: [
          { id: "dinner", date: "2026-05-10", prevDate: "2026-05-10", prevStopId: "munich" },
        ],
        accommodations: [],
      }).items,
    ).toEqual([{ id: "dinner", date: "2026-05-10", stopId: "munich" }]);
  });
});

// ---------------------------------------------------------------------------
// Task 12: Prominent whole-trip firm-up control at the top of the plan editor
// ---------------------------------------------------------------------------

describe("Task 12: prominent firm-up control at top of plan editor", () => {
  it("renders 'Firm up all stops' in the dashed row at the top when rough stops exist", () => {
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[roughStop]} />,
    );

    const btn = desktop().getByRole("button", { name: /firm up all stops/i });
    expect(btn.className).toContain("tap-target");
    // First thing in the list, above every stop.
    const first = desktop().getByRole("heading", { name: "Paris" });
    expect(btn.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("does NOT render the prominent 'Firm up all stops' button when all stops are dated", () => {
    const datedStop = makeStop({
      id: "s-1",
      name: "Paris",
      arriveDate: "2026-08-01",
      departDate: "2026-08-05",
    });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[datedStop]} />,
    );

    expect(
      desktop().queryByRole("button", { name: /firm up all stops/i }),
    ).not.toBeInTheDocument();
  });

  it("fires firmUpTrip after the confirm dialog is accepted via the prominent button", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop]}
        tripStartDate="2026-08-01"
      />,
    );

    await user.click(desktop().getByRole("button", { name: /firm up all stops/i }));

    // Not called yet — confirm dialog gates the action
    expect(firmUpTrip).not.toHaveBeenCalled();

    // Confirm the dialog — scope to it since its confirm button shares the
    // "Firm up" wording with the triggers still on the page
    const dialog = await screen.findByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /^firm up$/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(firmUpTrip).toHaveBeenCalledWith(TRIP_ID, undefined, undefined);
    });
  });

  it("does NOT fire firmUpTrip when the prominent button confirm dialog is cancelled", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({ id: "s-1", name: "Paris", arriveDate: null, departDate: null });

    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[roughStop]} />,
    );

    await user.click(desktop().getByRole("button", { name: /firm up all stops/i }));

    const cancelBtn = await screen.findByRole("button", { name: /cancel/i });
    await user.click(cancelBtn);

    expect(firmUpTrip).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Home base bookend fixtures
// ---------------------------------------------------------------------------

function makeTransport(overrides: Partial<import("./itinerary-manager").ItineraryTransport> = {}): import("./itinerary-manager").ItineraryTransport {
  return {
    id: "tr-1", bookingStateSet: false,
    mode: "FLIGHT",
    fromStopId: null,
    toStopId: null,
    depIsHome: false,
    arrIsHome: false,
    depPlace: null,
    arrPlace: null,
    depAt: null,
    arrAt: null,
    reference: null,
    notes: null,
    sortOrder: 0,
    costs: [],
    ...overrides,
  };
}

describe("home base bookends", () => {
  const PARIS = () => makeStop({ id: "s1", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-15" });

  it("renders the origin bookend at the top, linking to trip settings", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS()]} homeBaseName="Sydney" roundTrip={false} />);
    const top = document.getElementById("home-base-top")!;
    expect(top).toHaveAttribute("href", "/trips/trip-1/settings");
    expect(top).toHaveTextContent("Sydney");
    expect(top).toHaveTextContent("Home base · leave Thu 10 Dec");
    expect(top.compareDocumentPosition(desktop().getByRole("heading", { name: "Paris" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("with no Home base there are no bookends", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS()]} roundTrip />);
    expect(document.getElementById("home-base-top")).toBeNull();
    expect(document.getElementById("home-base-bottom")).toBeNull();
  });

  it("prompts for the outbound leg as a dashed pill when the first stop is dated", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS()]} homeBaseName="Sydney" roundTrip={false} />);
    await user.click(desktop().getByRole("button", { name: "Add transport from Sydney to Paris" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("no outbound pill into a rough first stop — a bare line", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[makeStop({ id: "s1", name: "Paris" })]} homeBaseName="Sydney" roundTrip={false} />);
    expect(desktop().queryByRole("button", { name: /Add transport from Sydney/ })).toBeNull();
    expect(screen.getByTestId("plan-desktop-list").querySelectorAll("[data-leg-kind='line']")).toHaveLength(1);
  });

  it("renders the outbound leg as a pill named by its mode", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[PARIS()]}
        initialTransports={[makeTransport({ id: "out", depIsHome: true, toStopId: "s1" })]}
        homeBaseName="Sydney"
        roundTrip={false}
      />,
    );
    expect(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ })).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: /^Add transport/ })).toBeNull();
  });

  it("renders the return leg as a pill above the return bookend", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[PARIS()]}
        initialTransports={[makeTransport({ id: "ret", arrIsHome: true, fromStopId: "s1" })]}
        homeBaseName="Sydney"
        roundTrip={true}
      />,
    );
    const pill = desktop().getByRole("button", { name: /^Flight from Paris to Sydney/ });
    expect(pill.compareDocumentPosition(document.getElementById("home-base-bottom")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(desktop().queryByRole("button", { name: "Add transport from Paris to Sydney" })).toBeNull();
  });

  it("a round trip ends with the return bookend and a dashed return prompt", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS()]} homeBaseName="Sydney" roundTrip={true} />);
    const bottom = document.getElementById("home-base-bottom")!;
    expect(bottom).toHaveTextContent("Home base · back Tue 15 Dec");
    expect(desktop().getByRole("button", { name: "Add transport from Paris to Sydney" })).toBeInTheDocument();
  });

  it("omits the return bookend on a one-way trip", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS()]} homeBaseName="Sydney" roundTrip={false} />);
    expect(document.getElementById("home-base-bottom")).toBeNull();
  });

  it("a free-text outbound flight ('Brisbane') is the outbound bookend leg: its real endpoint shows, no outbound prompt", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[makeStop({ id: "s1", name: "Denpasar", arriveDate: "2026-12-10", departDate: "2026-12-15" })]}
        initialTransports={[makeTransport({ id: "out", depPlace: "Brisbane", toStopId: "s1" })]}
        homeBaseName="Gold Coast"
        roundTrip={false}
      />,
    );
    expect(desktop().getByRole("button", { name: /^Flight from Brisbane to Denpasar/ })).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: /^Add transport/ })).toBeNull();
  });

  it("lists the drive to OOL above VA 83 under the origin bookend: legs in time order (feedback cmx4fehl9000108jv7o8gqfmi)", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[makeStop({ id: "s1", name: "Denpasar", arriveDate: "2026-12-04", departDate: "2026-12-10" })]}
        initialTransports={[
          makeTransport({ id: "va83", depIsHome: true, toStopId: "s1", sortOrder: 0, depAt: new Date("2026-12-04T07:50:00Z"), arrAt: new Date("2026-12-04T14:00:00Z") }),
          makeTransport({ id: "drive", mode: "CAR", depIsHome: true, arrPlace: "Gold Coast Airport (OOL)", sortOrder: 1, depAt: new Date("2026-12-04T04:45:00Z"), arrAt: new Date("2026-12-04T05:05:00Z") }),
        ]}
        homeBaseName="Gold Coast"
        roundTrip={false}
      />,
    );
    const drive = desktop().getByRole("button", { name: /^Drive from Gold Coast/ });
    const flight = desktop().getByRole("button", { name: /^Flight from Gold Coast to Denpasar/ });
    expect(drive.compareDocumentPosition(flight) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("lists the flight out of the last Stop above a later drive home in its slot, over the return bookend", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[makeStop({ id: "s1", name: "Rome", arriveDate: "2026-12-20", departDate: "2027-01-08" })]}
        initialTransports={[
          makeTransport({ id: "drive-home", mode: "CAR", anchorStopId: "s1", depPlace: "Brisbane", arrIsHome: true, sortOrder: 0, depAt: new Date("2027-01-09T18:00:00Z") }),
          makeTransport({ id: "to-doha", fromStopId: "s1", arrPlace: "Doha", sortOrder: 1, depAt: new Date("2027-01-08T18:00:00Z"), arrAt: new Date("2027-01-09T00:00:00Z") }),
        ]}
        homeBaseName="Gold Coast"
        roundTrip={true}
      />,
    );
    const flight = desktop().getByRole("button", { name: /^Flight from Rome to Doha/ });
    const drive = desktop().getByRole("button", { name: /^Drive from Brisbane/ });
    expect(flight.compareDocumentPosition(drive) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(drive.compareDocumentPosition(document.getElementById("home-base-bottom")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a free-text return flight is the return bookend leg: no return prompt", () => {
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[makeStop({ id: "s1", name: "Rome", arriveDate: "2026-12-10", departDate: "2026-12-15" })]}
        initialTransports={[makeTransport({ id: "ret", fromStopId: "s1", arrPlace: "Brisbane" })]}
        homeBaseName="Gold Coast"
        roundTrip={true}
      />,
    );
    expect(desktop().getByRole("button", { name: /^Flight from Rome to Brisbane/ })).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: "Add transport from Rome to Gold Coast" })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Spec 2026-10-04 §D: Position in plan from the plan editor
// ---------------------------------------------------------------------------

describe("Position in plan from the plan editor (spec 2026-10-04 §D)", () => {
  const PARIS = () => makeStop({ id: "s1", name: "Paris", arriveDate: "2026-12-10", departDate: "2026-12-15", sortOrder: 0 });
  const ROME = () => makeStop({ id: "s2", name: "Rome", arriveDate: "2026-12-15", departDate: "2026-12-20", sortOrder: 1 });
  const legs = () => [
    makeTransport({ id: "out", depIsHome: true, toStopId: "s1" }),
    makeTransport({ id: "mid", fromStopId: "s1", toStopId: "s2", sortOrder: 1 }),
  ];

  it("an ordinary leg with no anchor opens on 'After {from}'", async () => {
    const user = userEvent.setup();
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[PARIS(), ROME()]} initialTransports={legs()} homeBaseName="Sydney" roundTrip={false} />,
    );
    await user.click(desktop().getByRole("button", { name: /^Flight from Paris to Rome/ }));
    expect(await screen.findByRole("combobox", { name: /position in plan/i })).toHaveTextContent("After Paris");
  });

  it("the outbound Home base leg has no Position in plan picker — it sits with the Home base", async () => {
    const user = userEvent.setup();
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[PARIS(), ROME()]} initialTransports={legs()} homeBaseName="Sydney" roundTrip={false} />,
    );
    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /position in plan/i })).toBeNull();
  });

  it("a drive from Home to the airport has no Position in plan picker — the outbound gap holds it whatever its anchor", async () => {
    const user = userEvent.setup();
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[PARIS(), ROME()]}
        initialTransports={[...legs(), makeTransport({ id: "drive", mode: "CAR", depIsHome: true, arrPlace: "Sydney Airport", anchorStopId: "s2", sortOrder: 2 })]}
        homeBaseName="Sydney"
        roundTrip={false}
      />,
    );
    await user.click(desktop().getByRole("button", { name: /^Drive from Sydney/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /position in plan/i })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Task 5: Optimistic transport delete
// ---------------------------------------------------------------------------

describe("optimistic transport delete", () => {
  function makeTransportBetweenStops(
    fromStopId: string,
    toStopId: string,
    overrides: Partial<ItineraryTransport> = {},
  ): ItineraryTransport {
    return {
      id: "tr-opt-1", bookingStateSet: false,
      mode: "FLIGHT",
      fromStopId,
      toStopId,
      depIsHome: false,
      arrIsHome: false,
      depPlace: "Sydney",
      arrPlace: "Paris",
      depAt: null,
      arrAt: null,
      reference: null,
      notes: null,
      sortOrder: 0,
      costs: [],
      ...overrides,
    };
  }

  async function deleteViaSheet(user: ReturnType<typeof userEvent.setup>) {
    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.click(await screen.findByRole("button", { name: "Delete leg" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
  }

  it("optimistically removes a transport on delete (no prop change needed)", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    vi.mocked(deleteTransport).mockResolvedValueOnce({ success: true });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b")]} />);

    await deleteViaSheet(user);

    await waitFor(() => {
      expect(desktop().queryByRole("button", { name: /^Flight/ })).not.toBeInTheDocument();
    });
    expect(deleteTransport).toHaveBeenCalledWith("tr-opt-1");
  });

  it("rolls back the optimistic removal and shows a destructive toast on server failure", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    vi.mocked(deleteTransport).mockResolvedValueOnce({ success: false, errors: {} });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b")]} />);

    await deleteViaSheet(user);

    await waitFor(() => {
      expect(vi.mocked(toast)).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
    });
    expect(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ })).toBeInTheDocument();
  });

  it("asks what happened to the money for a paid transport and sends the answer", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    const paid = { id: "c-paid", costMinor: 23521, paidMinor: 23521, currency: "AUD", rateToHome: null, paidAt: new Date("2026-11-01"), dueDate: null, ownerType: "TRANSPORT", ownerId: "tr-opt-1", label: "Fare", category: null, settlement: "BEFORE" };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b", { costs: [paid] })]} />);

    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.click(await screen.findByRole("button", { name: "Delete leg" }));
    await user.click(await screen.findByRole("radio", { name: /^Refunded/ }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(deleteTransport).toHaveBeenCalledWith("tr-opt-1", [
        { costId: "c-paid", refundMinor: 23521, refundedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      ]),
    );
  });

  it("Not refunded calls deleteTransport with the id only", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    const paid = { id: "c-paid", costMinor: 23521, paidMinor: 23521, currency: "AUD", rateToHome: null, paidAt: new Date("2026-11-01"), dueDate: null, ownerType: "TRANSPORT", ownerId: "tr-opt-1", label: "Fare", category: null, settlement: "BEFORE" };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b", { costs: [paid] })]} />);

    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.click(await screen.findByRole("button", { name: "Delete leg" }));
    expect(await screen.findByRole("radio", { name: /Not refunded/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteTransport).toHaveBeenCalledTimes(1));
    expect(vi.mocked(deleteTransport).mock.calls[0]).toHaveLength(1);
  });

  it("keeps the plain confirmation when the only paid Cost already has a Refund", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    const paid = { id: "c-paid", costMinor: 23521, paidMinor: 23521, currency: "AUD", rateToHome: null, paidAt: new Date("2026-11-01"), refundMinor: 5000, refundedAt: null, dueDate: null, ownerType: "TRANSPORT", ownerId: "tr-opt-1", label: "Fare", category: null, settlement: "BEFORE" };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b", { costs: [paid] })]} />);

    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.click(await screen.findByRole("button", { name: "Delete leg" }));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteTransport).toHaveBeenCalledWith("tr-opt-1"));
  });

  it("cancelling the money question deletes nothing", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    const paid = { id: "c-paid", costMinor: 23521, paidMinor: 23521, currency: "AUD", rateToHome: null, paidAt: new Date("2026-11-01"), dueDate: null, ownerType: "TRANSPORT", ownerId: "tr-opt-1", label: "Fare", category: null, settlement: "BEFORE" };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b", { costs: [paid] })]} />);

    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.click(await screen.findByRole("button", { name: "Delete leg" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(deleteTransport).not.toHaveBeenCalled();
    expect(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ })).toBeInTheDocument();
  });

  it("keeps the plain confirmation when nothing was paid", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b")]} />);

    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.click(await screen.findByRole("button", { name: "Delete leg" }));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteTransport).toHaveBeenCalledWith("tr-opt-1"));
  });
});

// ---------------------------------------------------------------------------
// Task 12 / Task 9: Single context-aware "Add transport" button per Stop slot
// (Two separate buttons — "Add transport here" and "Add Transport to {next}" —
// were merged into one in Task 9. Tests updated accordingly.)
// ---------------------------------------------------------------------------

describe("Task 12 / Task 9: context-aware Add transport pill", () => {
  const TOKYO = () => makeStop({ id: "s-a", name: "Tokyo", arriveDate: "2026-04-01", departDate: "2026-04-04", sortOrder: 0 });
  const OSAKA = () => makeStop({ id: "s-b", name: "Osaka", arriveDate: "2026-04-04", departDate: "2026-04-07", sortOrder: 1 });

  it("the dashed pill between two dated stops creates with fromStopId + toStopId + anchorStopId", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[TOKYO(), OSAKA()]} />);

    await user.click(desktop().getByRole("button", { name: "Add transport from Tokyo to Osaka" }));
    const submitBtn = await screen.findByRole("button", { name: /^add flight$/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(createTransport).toHaveBeenCalledWith(
        TRIP_ID,
        expect.objectContaining({ fromStopId: "s-a", toStopId: "s-b", anchorStopId: "s-a" }),
        undefined,
      );
    });
  });

  it("the last stop has no add pill after it", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[TOKYO(), OSAKA()]} />);
    expect(desktop().getAllByRole("button", { name: /^Add transport/ })).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Task 8: Anchor-slot rendering — free-place leg renders under its anchor stop
// ---------------------------------------------------------------------------

describe("Task 8: anchor-slot transport rendering", () => {
  it("renders a free-place leg anchored under its stop, with no Other-transport box", async () => {
    const stopA = makeStop({ id: "s-a", name: "Tokyo", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Osaka", sortOrder: 1 });
    // Leg: departs from A, arrives at free place "Hakone", anchorStopId = A
    const freeLeg: ItineraryTransport = {
      id: "tr-free", bookingStateSet: false,
      mode: "TRAIN",
      fromStopId: "s-a",
      toStopId: null,
      anchorStopId: "s-a",
      depIsHome: false,
      arrIsHome: false,
      depPlace: null,
      arrPlace: "Hakone",
      depAt: null,
      arrAt: null,
      reference: null,
      notes: null,
      sortOrder: 0,
      costs: [],
    };

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stopA, stopB]}
        initialTransports={[freeLeg]}
      />,
    );

    // The leg renders as a pill between its anchor stop and the next.
    const pill = desktop().getByRole("button", { name: /^Train from Tokyo to Hakone/ });
    expect(desktop().getByRole("heading", { name: "Tokyo" }).compareDocumentPosition(pill) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pill.compareDocumentPosition(desktop().getByRole("heading", { name: "Osaka" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Task 14: HEAD_SLOT legs visible when chapters exist (regression guard)
// ---------------------------------------------------------------------------

describe("Task 14: HEAD_SLOT legs are visible in both no-chapters and chapters paths", () => {
  it("renders a HEAD_SLOT leg when chapters are present (chapters path)", async () => {
    // A transport that resolves to HEAD_SLOT:
    //   - no anchorStopId, fromStopId, or toStopId → resolveTransportSlot falls through to HEAD_SLOT
    //   - arrPlace is used as the displayed destination label (no stop name to override it)
    const firstStop = makeStop({ id: "s-first", name: "London", sortOrder: 0, chapterId: "ch-1" });
    const headLeg: ItineraryTransport = {
      id: "tr-head", bookingStateSet: false,
      mode: "FLIGHT",
      fromStopId: null,
      toStopId: null,
      anchorStopId: null,
      depIsHome: false,
      arrIsHome: false,
      depPlace: null,
      arrPlace: "Layover City",
      depAt: null,
      arrAt: null,
      reference: null,
      notes: null,
      sortOrder: 0,
      costs: [],
    };
    const chapter = {
      id: "ch-1",
      name: "UK",
      colour: "rose" as const,
      startDate: null,
      endDate: null,
      sortOrder: 0,
    };

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[firstStop]}
        initialTransports={[headLeg]}
        chapters={[chapter]}
      />,
    );

    // The HEAD_SLOT leg renders as a pill above the first stop even when chapters exist.
    const pill = desktop().getByRole("button", { name: /^Flight/ });
    expect(pill.compareDocumentPosition(desktop().getByRole("heading", { name: "London" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("still renders a HEAD_SLOT leg in the no-chapters path (existing behaviour)", async () => {
    const firstStop = makeStop({ id: "s-first", name: "Berlin", sortOrder: 0 });
    const headLeg: ItineraryTransport = {
      id: "tr-head-nc", bookingStateSet: false,
      mode: "TRAIN",
      fromStopId: null,
      toStopId: null,
      anchorStopId: null,
      depIsHome: false,
      arrIsHome: false,
      depPlace: null,
      arrPlace: "Transit Hub",
      depAt: null,
      arrAt: null,
      reference: null,
      notes: null,
      sortOrder: 0,
      costs: [],
    };

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[firstStop]}
        initialTransports={[headLeg]}
        chapters={[]}
      />,
    );

    const pill = desktop().getByRole("button", { name: /^Train/ });
    expect(pill.compareDocumentPosition(desktop().getByRole("heading", { name: "Berlin" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Chapters menu — opt-in affordance gating (chaptersEnabled)
// ---------------------------------------------------------------------------

describe("Chapters opt-in gating", () => {
  it("renders flat with no chapter controls when chaptersEnabled is false", () => {
    const stop = makeStop({ id: "s-1", name: "Lisbon" });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stop]}
        chapters={[]}
        chaptersEnabled={false}
      />,
    );

    // No chapter controls anywhere in the list (the header's Chapters menu is PlanHeaderActions').
    expect(screen.queryByText("New Chapter")).toBeNull();
    expect(screen.queryByText("Suggest from countries")).toBeNull();
    expect(screen.queryByRole("button", { name: /chapters/i })).toBeNull();
  });

  it("keeps rendering flat even if a stale chapters prop is passed while disabled (safety net)", () => {
    const stop = makeStop({ id: "s-1", name: "Porto", chapterId: "ch-1" });
    const chapter = {
      id: "ch-1",
      name: "Iberia",
      colour: "rose" as const,
      startDate: null,
      endDate: null,
      sortOrder: 0,
    };

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stop]}
        chapters={[chapter]}
        chaptersEnabled={false}
      />,
    );

    // chaptersEnabled=false must win over a non-empty chapters prop: no chapter
    // chip/header/band renders anywhere.
    expect(screen.queryByText("Iberia")).toBeNull();
  });

  it("hides per-stop 'Start a chapter here' and 'Assign to chapter' on every stop when chaptersEnabled is false", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({ id: "s-rough", name: "Athens", arriveDate: null, departDate: null, sortOrder: 0 });
    const scheduledStop = makeStop({
      id: "s-dated",
      name: "Sparta",
      arriveDate: "2026-07-01",
      departDate: "2026-07-03",
      sortOrder: 1,
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[roughStop, scheduledStop]}
        chapters={[]}
        chaptersEnabled={false}
      />,
    );

    // No "Start a chapter here" control renders anywhere outside the menus.
    expect(screen.queryByRole("button", { name: "Start a chapter here" })).toBeNull();
    expect(screen.queryByText("Start a chapter here")).toBeNull();
    expect(screen.queryByText("Assign to chapter")).toBeNull();

    // Open every stop's overflow menu. Radix marks the rest of the page aria-hidden while a menu is open, so
    // close each one (Escape) before opening the next.
    for (const name of ["Athens", "Sparta"]) {
      await user.click(desktop().getByRole("button", { name: `More actions for ${name}` }));
      expect(await screen.findByRole("menu")).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: /Start a chapter here/ })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: /Assign to chapter/ })).toBeNull();
      await user.keyboard("{Escape}");
    }
  });

  it("still shows 'Start a chapter here' and 'Assign to chapter' on a rough stop when chaptersEnabled is true (default)", async () => {
    const user = userEvent.setup();
    const roughStop = makeStop({ id: "s-rough", name: "Athens", arriveDate: null, departDate: null });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[roughStop]} chapters={[]} />);

    await user.click(desktop().getByRole("button", { name: "More actions for Athens" }));
    expect(screen.getByRole("menuitem", { name: /Start a chapter here/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Assign to chapter/ })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Task 7: day-aware plan editor wiring — dayItemsByStopId threading + the
// collapsed AccommodationRow swap-in.
// ---------------------------------------------------------------------------

describe("day-aware plan editor wiring", () => {
  it("an open stop's day section shows its day items", () => {
    const scheduledStop = makeStop({
      id: "s1",
      name: "Rome",
      arriveDate: "2026-07-10",
      departDate: "2026-07-13",
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[scheduledStop]}
        dayItemsByStopId={
          new Map([
            [
              "s1",
              [
                {
                  id: "d1", bookingStateSet: false,
                  title: "Colosseum",
                  category: "SIGHTSEEING",
                  date: "2026-07-11",
                  startTime: "10:00",
                  stopId: "s1",
                },
              ],
            ],
          ])
        }
      />,
      ["s1"],
    );

    expect(desktop().getByRole("region", { name: /11 JUL/ })).toHaveTextContent("Colosseum");
  });

  it("a stay panel block opens the stay detail view on that Accommodation; Edit opens its form", async () => {
    const user = userEvent.setup();
    const scheduledStop = makeStop({
      id: "s1",
      name: "Rome",
      arriveDate: "2026-07-10",
      departDate: "2026-07-13",
      accommodations: [
        {
          id: "acc-1", bookingStateSet: false,
          stopId: "s1",
          name: "Hotel Roma",
          checkIn: "2026-07-10",
          checkOut: "2026-07-13",
          checkInTime: "14:00",
          costs: [],
        },
      ],
    });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[scheduledStop]}
        attachmentsByAccommodationId={
          new Map([
            [
              "acc-1",
              [{ id: "f1", filename: "booking.pdf", mime: "application/pdf", size: 10, url: "/api/attachments/f1", uploadedById: "u1", createdAt: new Date("2026-06-01") }],
            ],
          ])
        }
      />,
      ["s1"],
    );

    const block = desktop().getByTestId("stay-block");
    expect(block).toHaveTextContent("Fri 10 Jul 14:00 → Mon 13 Jul · 3 nights");
    expect(block).toHaveTextContent("1 file");
    expect(desktop().getByTestId("stay-coverage")).toHaveTextContent("All 3 nights covered");

    await user.click(within(desktop().getByTestId("stay-phone")).getByRole("button", { name: "Hotel Roma" }));
    const dialog = await screen.findByRole("dialog", { name: "Staying in Rome" });
    const detail = within(dialog).getByTestId("stay-detail");
    expect(within(detail).getByRole("heading", { name: "Hotel Roma" })).toBeInTheDocument();
    expect(detail).toHaveTextContent("Fri 10 Jul · 14:00");
    expect(detail).toHaveTextContent("3 of 3 nights");
    expect(detail).toHaveTextContent("booking.pdf");

    await user.click(within(dialog).getByRole("button", { name: "Edit" }));
    expect(await screen.findByDisplayValue("Hotel Roma")).toBeInTheDocument();
  });

  it("the folded row's stay chip opens the Stop and the stay detail view on that stay (spec 2026-10-05 §G)", async () => {
    const user = userEvent.setup();
    const stop = makeStop({
      id: "s1",
      name: "Rome",
      arriveDate: "2026-07-10",
      departDate: "2026-07-13",
      accommodations: [
        { id: "acc-1", bookingStateSet: false, stopId: "s1", name: "Hotel Roma", checkIn: "2026-07-10", checkOut: "2026-07-12", costs: [] },
        { id: "acc-2", bookingStateSet: false, stopId: "s1", name: "Villa Sole", checkIn: "2026-07-12", checkOut: "2026-07-13", costs: [] },
      ],
    });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />);
    expect(desktop().getByRole("button", { name: "Open Rome" })).toHaveAttribute("aria-expanded", "false");

    await user.click(desktop().getByRole("button", { name: "Stay in Rome: Hotel Roma" }));
    const dialog = await screen.findByRole("dialog", { name: "Staying in Rome" });
    expect(within(within(dialog).getByTestId("stay-detail")).getByRole("heading", { name: "Hotel Roma" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Villa Sole" })).toHaveAttribute("aria-pressed", "false");
    // The Stop opened underneath (the modal hides it from the a11y tree).
    expect(desktop().getByRole("button", { name: "Fold Rome", hidden: true })).toHaveAttribute("aria-expanded", "true");
  });

  it("a No bed yet chip opens the stay view ready to add one (spec 2026-10-05 §G)", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s1", name: "Rome", arriveDate: "2026-07-10", departDate: "2026-07-13" });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />);

    await user.click(desktop().getByRole("button", { name: "No bed yet in Rome, add a stay" }));
    const dialog = await screen.findByRole("dialog", { name: "Staying in Rome" });
    expect(within(dialog).getByTestId("stay-empty")).toHaveTextContent("No bed yet");
    await user.click(within(dialog).getByRole("button", { name: "+ Add a stay" }));
    expect(await screen.findByPlaceholderText(/e\.g\. Hilton/i)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Task 7: a Reminder about a Stop
// ---------------------------------------------------------------------------

describe("Add a reminder from a Stop's overflow menu (Task 7)", () => {
  // The leg fixture the "optimistic transport delete" describe uses — its
  // pill is "Flight from Sydney to Paris…" and its id "tr-opt-1".
  function makeTransportBetweenStops(fromStopId: string, toStopId: string): ItineraryTransport {
    return {
      id: "tr-opt-1", bookingStateSet: false,
      mode: "FLIGHT",
      fromStopId,
      toStopId,
      depIsHome: false,
      arrIsHome: false,
      depPlace: "Sydney",
      arrPlace: "Paris",
      depAt: null,
      arrAt: null,
      reference: null,
      notes: null,
      sortOrder: 0,
      costs: [],
    };
  }

  it("opens AddReminderDialog with the stop preset, and submits it with that stopId", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s1", name: "Denpasar" });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} />);

    await user.click(desktop().getByRole("button", { name: "More actions for Denpasar" }));
    await user.click(await screen.findByRole("menuitem", { name: "Add a reminder" }));

    expect(
      await screen.findByRole("heading", { name: /add a reminder/i }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/reminder title/i), "Reconfirm the tour");
    await user.type(screen.getByLabelText(/^date/i), "2026-08-01");
    await user.click(screen.getByRole("button", { name: /^add reminder$/i }));

    await waitFor(() => {
      expect(addReminder).toHaveBeenCalledWith(TRIP_ID, {
        title: "Reconfirm the tour",
        date: "2026-08-01",
        stopId: "s1",
      });
    });
  });

  it("offers no 'Add a reminder' on a Fork's Stop — it is not in the real plan", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s1", name: "Denpasar" });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[stop]} forkId={FORK_ID} />);

    expect(screen.queryByRole("button", { name: "Add a reminder" })).not.toBeInTheDocument();
    await user.click(desktop().getByRole("button", { name: "More actions for Denpasar" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: "Add a reminder" })).not.toBeInTheDocument();
  });

  it("the open body's '1 reminder' link opens a dialog listing it", async () => {
    const user = userEvent.setup();
    const stop = makeStop({ id: "s1", name: "Denpasar" });

    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stop]}
        remindersByStopId={
          new Map([
            ["s1", [reminderItem({ id: "rem-1", title: "Reconfirm the tour", date: "2026-08-01", stopId: "s1", stopName: "Denpasar" })]],
          ])
        }
      />,
      ["s1"],
    );

    await user.click(desktop().getByRole("button", { name: "1 reminder" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Reconfirm the tour")).toBeInTheDocument();
  });

  it("a leg's edit sheet lists its Reminders, and Add a reminder opens the dialog about that leg (F8)", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stopA, stopB]}
        initialTransports={[makeTransportBetweenStops("s-a", "s-b")]}
        remindersByTransportId={new Map([["tr-opt-1", [reminderItem({ id: "rem-9", title: "Reconfirm seats", date: "2026-08-01", transportId: "tr-opt-1" })]]])}
      />,
    );
    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    expect(await screen.findByText("Reconfirm seats")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    expect(await screen.findByRole("heading", { name: /add a reminder/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/reminder title/i), "Print boarding passes");
    await user.type(screen.getByLabelText(/^date/i), "2026-08-02");
    await user.click(screen.getByRole("button", { name: /^add reminder$/i }));
    await waitFor(() =>
      expect(addReminder).toHaveBeenCalledWith(TRIP_ID, { title: "Print boarding passes", date: "2026-08-02", transportId: "tr-opt-1" }),
    );
  });

  it("Add a reminder opens on top of a leg's edit sheet, so its unsaved edits survive", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[stopA, stopB]}
        initialTransports={[makeTransportBetweenStops("s-a", "s-b")]}
        remindersByTransportId={new Map([["tr-opt-1", []]])}
      />,
    );
    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await user.type(await screen.findByLabelText(/^notes/i), "Window seats");
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    expect(await screen.findByRole("heading", { name: /add a reminder/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /add a reminder/i })).toBeNull());
    expect(screen.getByLabelText(/^notes/i)).toHaveValue("Window seats");
    // Focus moving into the stacked dialog is not a stray tap: no discard prompt.
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("Add a reminder opens on top of an Item's edit dialog, so its unsaved edits survive", async () => {
    const user = userEvent.setup();
    const paris = makeStop({ id: "par", name: "Paris", sortOrder: 0, arriveDate: "2026-12-10", departDate: "2026-12-15", nights: 5 });
    // A #open= hash left by an earlier test would fold Paris shut.
    window.history.replaceState(null, "", window.location.pathname);
    const louvre = { id: "it1", bookingStateSet: false, title: "Louvre", category: "SIGHTSEEING", date: "2026-12-11", startTime: "10:00", endTime: null, stopId: "par" };
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[paris]} dayItemsByStopId={new Map([["par", [louvre]]])} remindersByItemId={new Map([["it1", []]])} />,
      ["par"],
    );
    await user.click(desktop().getByRole("button", { name: "Edit Louvre" }));
    await user.type(await screen.findByLabelText(/^notes/i), "Book the 10am slot");
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    expect(await screen.findByRole("heading", { name: /add a reminder/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /add a reminder/i })).toBeNull());
    expect(screen.getByLabelText(/^notes/i)).toHaveValue("Book the 10am slot");
    // Focus moving into the stacked dialog is not a stray tap: no discard prompt.
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("a Fork's leg offers no Add a reminder", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    renderPlan(<ItineraryManager {...baseProps} forkId={FORK_ID} initialStops={[stopA, stopB]} initialTransports={[makeTransportBetweenStops("s-a", "s-b")]} />);
    await user.click(desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ }));
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: "Add a reminder" })).not.toBeInTheDocument();
  });
});

// Task 15: /plan?add=stop (the desktop Home's "+ Add a stop") opens the
// add-Stop dialog on arrival.
describe("?add=stop (final review #3)", () => {
  afterEach(() => {
    navState.search = "";
    routerReplaceMock.mockClear();
  });

  it("opens the add-Stop dialog when the URL carries add=stop, then strips add (keeping other params) without scrolling", async () => {
    navState.search = "plan=fork-1&add=stop";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[makeStop()]} />);
    expect(await screen.findByRole("dialog", { name: "Add a Stop" })).toBeInTheDocument();
    await waitFor(() =>
      expect(routerReplaceMock).toHaveBeenCalledWith("/trips/trip-1/plan?plan=fork-1", { scroll: false }),
    );
  });

  it("strips to the bare path when add was the only param", async () => {
    navState.search = "add=stop";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[makeStop()]} />);
    await waitFor(() =>
      expect(routerReplaceMock).toHaveBeenCalledWith("/trips/trip-1/plan", { scroll: false }),
    );
  });

  it("opens when add=stop arrives on a later client navigation while mounted", async () => {
    const { rerender } = render(<ItineraryManager {...baseProps} initialStops={[makeStop()]} />);
    expect(screen.queryByRole("dialog", { name: "Add a Stop" })).toBeNull();
    navState.search = "add=stop";
    rerender(<ItineraryManager {...baseProps} initialStops={[makeStop()]} />);
    expect(await screen.findByRole("dialog", { name: "Add a Stop" })).toBeInTheDocument();
  });

  it("keeps it closed, and leaves the URL alone, without add=stop", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[makeStop()]} />);
    expect(screen.queryByRole("dialog", { name: "Add a Stop" })).toBeNull();
    expect(routerReplaceMock).not.toHaveBeenCalled();
  });
});

describe("desktop list (PLAN.md §1.3–§4)", () => {
  const MUNICH = makeStop({ id: "mun", name: "Munich", sortOrder: 2 });
  const ITEM = { id: "it1", bookingStateSet: false, title: "Louvre", category: "SIGHTSEEING", date: "2026-12-11", startTime: "10:00", endTime: null, stopId: "par" };

  it("numbers the stops in plan order", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME, MUNICH]} />);
    expect(desktop().getByRole("heading", { name: "Rome" }).closest("article")).toHaveTextContent("2");
  });

  it("a dashed add pill between dated stops; a bare line into a rough stop", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME, MUNICH]} />);
    expect(desktop().getByRole("button", { name: "Add transport from Paris to Rome" })).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: /Add transport from Rome to Munich/ })).toBeNull();
    expect(screen.getByTestId("plan-desktop-list").querySelectorAll("[data-leg-kind='line']")).toHaveLength(1);
  });

  it("the fold toggle opens the body with every day of the stay as a section", async () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={new Map([["par", [ITEM]]])} />);
    await userEvent.click(desktop().getByRole("button", { name: "Open Paris" }));
    expect(desktop().queryByRole("tablist")).toBeNull();
    const days = [...screen.getByTestId("plan-desktop-list").querySelectorAll("section[data-day]")].map((s) => s.getAttribute("data-day"));
    expect(days).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"]);
    expect(desktop().getByRole("region", { name: "FRI 11 DEC" })).toHaveTextContent("Louvre");
  });

  it("dropping a plan on another day of the same strip moves it, keeping its times, with Undo", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    const { toastWithUndo } = await import("@/components/ui/undo-toast");
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={new Map([["par", [ITEM]]])} />, ["par"]);
    await act(async () => {
      await dndCapture.onDragEnd!({
        active: { id: "item:it1", data: { current: { type: "item", stopId: "par", date: "2026-12-11", itemId: "it1", title: "Louvre", startTime: "10:00", endTime: null } } },
        over: { id: "slot:par:2026-12-13", data: { current: { type: "slot", stopId: "par", date: "2026-12-13" } } },
      });
    });
    expect(scheduleItem).toHaveBeenCalledWith("it1", { date: "2026-12-13", startTime: "10:00" });
    const call = vi.mocked(toastWithUndo).mock.calls.at(-1)![0];
    expect(call.title).toBe("Moved to Sun 13");
    call.onUndo();
    expect(scheduleItem).toHaveBeenLastCalledWith("it1", { date: "2026-12-11", startTime: "10:00" });
  });

  it("a drop on another stop's slot does nothing", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    await act(async () => {
      await dndCapture.onDragEnd!({
        active: { id: "item:it1", data: { current: { type: "item", stopId: "par", date: "2026-12-15", itemId: "it1", title: "Louvre", startTime: null, endTime: null } } },
        over: { id: "slot:rom:2026-12-15", data: { current: { type: "slot", stopId: "rom", date: "2026-12-15" } } },
      });
    });
    expect(scheduleItem).not.toHaveBeenCalled();
  });

  it("a failed move shows a destructive toast and offers no Undo", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    const { toastWithUndo } = await import("@/components/ui/undo-toast");
    vi.mocked(scheduleItem).mockResolvedValueOnce({ success: false, errors: {} } as never);
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />, ["par"]);
    await act(async () => {
      await dndCapture.onDragEnd!({
        active: { id: "item:it1", data: { current: { type: "item", stopId: "par", date: "2026-12-11", itemId: "it1", title: "Louvre", startTime: null, endTime: null } } },
        over: { id: "slot:par:2026-12-13", data: { current: { type: "slot", stopId: "par", date: "2026-12-13" } } },
      });
    });
    expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: "Couldn’t move it." });
    expect(toastWithUndo).not.toHaveBeenCalled();
  });

  const MOVE = {
    active: { id: "item:it1", data: { current: { type: "item", stopId: "par", date: "2026-12-11", itemId: "it1", title: "Louvre", startTime: null, endTime: null } } },
    over: { id: "slot:par:2026-12-13", data: { current: { type: "slot", stopId: "par", date: "2026-12-13" } } },
  };

  it("a rejected move (network/thrown) shows the move's destructive toast, no Undo and no flash", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    const { toastWithUndo } = await import("@/components/ui/undo-toast");
    vi.mocked(scheduleItem).mockRejectedValueOnce(new Error("network"));
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />, ["par"]);
    await act(async () => {
      await dndCapture.onDragEnd!(MOVE);
    });
    expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: "Couldn’t move it." });
    expect(toastWithUndo).not.toHaveBeenCalled();
    expect(screen.getByTestId("plan-desktop-list").querySelector("[data-flash]")).toBeNull();
  });

  it("a failed Undo (success:false or rejected) shows a destructive toast", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    const { toastWithUndo } = await import("@/components/ui/undo-toast");
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />, ["par"]);
    await act(async () => {
      await dndCapture.onDragEnd!(MOVE);
    });
    // A successful move pulses the target slot (the rejected-move test asserts its absence).
    expect(screen.getByTestId("plan-desktop-list").querySelector("[data-flash]")).not.toBeNull();
    const { onUndo } = vi.mocked(toastWithUndo).mock.calls.at(-1)![0];

    vi.mocked(scheduleItem).mockResolvedValueOnce({ success: false, errors: {} } as never);
    await act(async () => {
      onUndo();
    });
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: UNDO_REFUSED }));

    vi.mocked(toast).mockClear();
    vi.mocked(scheduleItem).mockRejectedValueOnce(new Error("network"));
    await act(async () => {
      onUndo();
    });
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: UNDO_FAILED }));
  });

  it("a rejected firm-up from a rough chapter's Firm up pill toasts and re-enables the pill (P2-1)", async () => {
    vi.mocked(firmUpSegment).mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[makeStop({ id: "s-1", name: "Lyon", chapterId: "ch-1" })]}
        chapters={[ROUGH_CHAPTER]}
      />,
    );
    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^firm up$/i }));
    await waitFor(() => {
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "destructive", title: expect.stringMatching(/couldn’t confirm that/i) }),
      );
    });
    await waitFor(() => expect(desktop().getByRole("button", { name: /^firm up$/i })).not.toBeDisabled());
  });

  it("picking a day for an idea schedules it through scheduleItem, keeping its times", async () => {
    const user = userEvent.setup();
    const { scheduleItem } = await import("@/server/actions/items");
    const idea = { id: "idea-1", bookingStateSet: false, title: "Opera", category: "SIGHTSEEING", date: null, startTime: "19:00", endTime: "22:00", stopId: "par" };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} thingsToDoByStopId={new Map([["par", [idea]]])} />, ["par"]);
    await user.click(desktop().getByRole("button", { name: "Open Opera" }));
    await user.click(await screen.findByRole("button", { name: "Pick a day for Opera" }));
    await user.click(await screen.findByRole("menuitem", { name: /Sat 12/ }));
    await waitFor(() => {
      expect(scheduleItem).toHaveBeenCalledWith("idea-1", { date: "2026-12-12", startTime: "19:00", endTime: "22:00" });
    });
  });

  it("registers Add a stop with PlanBody", async () => {
    function Trigger() { const { actions } = usePlanBody(); return <button onClick={actions.addStop}>header add</button>; }
    render(<PlanBody initialOpen={[]} today="2030-01-01"><Trigger /><ItineraryManager {...baseProps} initialStops={[PARIS]} /></PlanBody>);
    await userEvent.click(screen.getByRole("button", { name: "header add" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("uses no banned soft classes", () => {
    const { container } = renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME, MUNICH]} />, ["par"]);
    expect(container.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });

  it("§I: an empty day's or pick an idea schedules the chosen idea onto that day", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    const ideas = new Map([["par", [{ id: "i1", bookingStateSet: false, title: "Orsay", category: "SIGHTSEEING", stopId: "par" }]]]);
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} thingsToDoByStopId={ideas} />, ["par"]);
    await userEvent.click(within(desktop().getByRole("region", { name: "SAT 12 DEC" })).getByRole("button", { name: "or pick an idea" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Orsay" }));
    expect(scheduleItem).toHaveBeenCalledWith("i1", { date: "2026-12-12" });
  });
});

describe("mobile list (PLAN.md §7.1)", () => {
  beforeEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));

  it("renders a row per stop, with mobile-only ids, and no desktop anchors", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    const mobile = within(screen.getByTestId("plan-mobile-list"));
    expect(mobile.getByRole("button", { name: "Open Paris" })).toHaveAttribute("id", "m-stop-par");
    expect(document.querySelectorAll("#stop-par")).toHaveLength(0);
  });

  it("tapping a row pushes ?stop=<id>", async () => {
    const push = vi.spyOn(window.history, "pushState");
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    await userEvent.click(within(screen.getByTestId("plan-mobile-list")).getByRole("button", { name: "Open Paris" }));
    expect(push).toHaveBeenCalledWith(null, "", expect.stringContaining("stop=par"));
  });

  it("compact leg pills: the missing one reads + Add transport", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(within(screen.getByTestId("plan-mobile-list")).getByRole("button", { name: "Add transport from Paris to Rome" })).toHaveTextContent("Add transport");
  });

  it("uses no banned soft classes", () => {
    const { container } = renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(container.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });
});

describe("mobile sheets (PLAN.md §7.2, §7.3, §7.6)", () => {
  // The Stop sheet is phone UI: on desktop a `?stop=` opens the row in place
  // (see "?stop= by breakpoint" below).
  beforeEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));

  const OPERA = { id: "idea-1", bookingStateSet: false, title: "Opera", category: "SIGHTSEEING", date: null, startTime: "19:00", endTime: "22:00", stopId: "par" };

  it("?stop=<id> opens the full-screen stop sheet", () => {
    navState.search = "stop=par";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(screen.getByRole("dialog", { name: "Paris" })).toBeInTheDocument();
  });

  it("no ?stop= renders no stop sheet", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(screen.queryByRole("dialog", { name: "Paris" })).toBeNull();
  });

  it("the sheet's ⋯ opens the stop actions sheet", async () => {
    navState.search = "stop=par";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    await userEvent.click(screen.getByRole("button", { name: "Actions for Paris" }));
    const actions = await screen.findByRole("group", { name: "Actions 1" });
    expect(within(actions).getByRole("button", { name: /Edit name & place/ })).toBeInTheDocument();
  });

  it("tapping an idea opens it, and Pick a day inside schedules it, keeping its times", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    navState.search = "stop=par";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} thingsToDoByStopId={new Map([["par", [OPERA]]])} />);
    await userEvent.click(screen.getByRole("radio", { name: "Ideas 1" }));
    // Scoped to the sheet: a #open= hash left by an earlier test can open the
    // desktop row behind it, and the row's live nights Stepper keeps it out of
    // the modal's aria-hidden sweep (spec 2026-10-06 §N).
    await userEvent.click(within(screen.getByRole("dialog", { name: "Paris" })).getByRole("button", { name: "Open Opera" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pick a day for Opera" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Pick a day" })).getByRole("button", { name: /Sat 12/ }));
    await waitFor(() => {
      expect(scheduleItem).toHaveBeenCalledWith("idea-1", { date: "2026-12-12", startTime: "19:00", endTime: "22:00" });
    });
  });

  it("Back with an arrived-at ?stop= replaces the URL without stop", async () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const back = vi.spyOn(window.history, "back");
    navState.search = "stop=par";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    await userEvent.click(screen.getByRole("button", { name: "Back to the plan" }));
    expect(back).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(null, "", expect.not.stringContaining("stop="));
    replace.mockRestore();
    back.mockRestore();
  });

  it("Back after opening from the list goes back through history", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    const push = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const view = renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    await userEvent.click(within(screen.getByTestId("plan-mobile-list")).getByRole("button", { name: "Open Paris" }));
    navState.search = "stop=par";
    view.rerender(<PlanBody initialOpen={[]} today="2030-01-01"><ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} /></PlanBody>);
    await userEvent.click(screen.getByRole("button", { name: "Back to the plan" }));
    expect(back).toHaveBeenCalled();
    push.mockRestore();
    back.mockRestore();
  });

  it("deleting the sheet's stop pops the ?stop= entry instead of leaving it behind", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    const push = vi.spyOn(window.history, "pushState").mockImplementation(() => {});
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const replace = vi.spyOn(window.history, "replaceState");
    const plan = (stops: ItineraryStop[]) => <PlanBody initialOpen={[]} today="2030-01-01"><ItineraryManager {...baseProps} initialStops={stops} /></PlanBody>;
    const view = render(plan([PARIS, ROME]));
    await userEvent.click(within(screen.getByTestId("plan-mobile-list")).getByRole("button", { name: "Open Paris" }));
    navState.search = "stop=par";
    view.rerender(plan([PARIS, ROME]));
    expect(screen.getByRole("dialog", { name: "Paris" })).toBeInTheDocument();
    view.rerender(plan([ROME]));
    expect(back).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    push.mockRestore();
    back.mockRestore();
    replace.mockRestore();
  });

  it("a ?stop= for a stop that no longer exists is stripped in place", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    navState.search = "stop=gone";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(replace).toHaveBeenCalledWith(null, "", expect.not.stringContaining("stop="));
    replace.mockRestore();
  });

  it("uses no banned soft classes", () => {
    navState.search = "stop=par";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(document.body.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });
});

describe("?stop= by breakpoint (final review item 2)", () => {
  let scrollTo: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    // A `#open=` hash written by an earlier test would otherwise open rows here.
    window.history.replaceState(null, "", "/trips/trip-1/plan");
    scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  });
  afterEach(() => {
    window.history.replaceState(null, "", "/trips/trip-1/plan");
  });

  it("on desktop, a Flag's ?stop=<id> opens the row in place, scrolls to it and strips stop from the URL", async () => {
    navState.search = "stop=rom&tab=x";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);

    expect(screen.queryByRole("dialog", { name: "Rome" })).toBeNull();
    await waitFor(() => expect(routerReplaceMock).toHaveBeenCalledWith("/trips/trip-1/plan?tab=x", { scroll: false }));
    expect(scrollTo).toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new Event("scrollend"));
    });
    await waitFor(() => expect(window.location.hash).toContain("open=rom"));
    expect(document.getElementById("stop-rom")).toHaveAttribute("data-highlight", "true");
    expect(screen.queryByRole("dialog", { name: "Rome" })).toBeNull();
  });

  it("on desktop, a ?stop= for a Stop that isn't on the plan is just stripped", async () => {
    navState.search = "stop=gone";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    await waitFor(() => expect(routerReplaceMock).toHaveBeenCalledWith("/trips/trip-1/plan", { scroll: false }));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("on a phone, ?stop=<id> still opens the Stop sheet and leaves the URL alone", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    navState.search = "stop=rom";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(screen.getByRole("dialog", { name: "Rome" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(routerReplaceMock).not.toHaveBeenCalled();
    expect(window.location.hash).not.toContain("open=rom");
  });
});

// ---------------------------------------------------------------------------
// Plan motion (MOTION.md P1, P7, P11, P12)
// ---------------------------------------------------------------------------

describe("Plan motion", () => {
  const plan = (stops: ItineraryStop[], extra = {}) => (
    <PlanBody initialOpen={["par"]} today="2030-01-01">
      <ItineraryManager {...baseProps} initialStops={stops} {...extra} />
    </PlanBody>
  );

  it("P1: stop rows rise in, 40ms apart", () => {
    render(plan([PARIS, ROME]));
    const rise = (id: string) => document.getElementById(id)!.closest(".tp-rise-in") as HTMLElement;
    expect(rise("stop-par").getAttribute("style")).toContain("--tp-delay: 0ms");
    expect(rise("stop-rom").getAttribute("style")).toContain("--tp-delay: 40ms");
  });

  it("P1 (phone): mobile rows rise in, 40ms apart", () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    render(plan([PARIS, ROME]));
    const rise = (id: string) => document.getElementById(id)!.closest(".tp-rise-in") as HTMLElement;
    expect(rise("m-stop-rom").getAttribute("style")).toContain("--tp-delay: 40ms");
  });

  it("P11: a newly created stop rises in and rings once", async () => {
    const view = render(plan([PARIS]));
    const FLORENCE = makeStop({ id: "flo", name: "Florence", arriveDate: "2026-12-15", departDate: "2026-12-18", timezone: "Europe/Rome", sortOrder: 1 });
    view.rerender(plan([PARIS, FLORENCE]));
    expect(document.getElementById("stop-flo")!.closest(".tp-rise-in")).not.toBeNull();
    await waitFor(() => expect(document.getElementById("stop-flo")).toHaveAttribute("data-highlight", "true"));
    expect(document.getElementById("stop-par")).not.toHaveAttribute("data-highlight");
  });

  it("P12: the list behind the open stop sheet scales back", () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    navState.search = "stop=par";
    render(plan([PARIS, ROME]));
    const list = screen.getByTestId("plan-mobile-list");
    expect(list).toHaveAttribute("data-sheet-open");
    expect(list.className).toContain("data-[sheet-open]:scale-[0.97]");
  });

  it("P7: scheduling an idea flashes the day it landed on", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    const ideas = new Map([["par", [{ id: "i1", bookingStateSet: false, title: "Orsay", category: "SIGHTSEEING", stopId: "par" }]]]);
    render(plan([PARIS, ROME], { thingsToDoByStopId: ideas }));
    await userEvent.click(desktop().getByRole("button", { name: "Open Orsay" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pick a day for Orsay" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sat 12 Dec" }));
    expect(scheduleItem).toHaveBeenCalledWith("i1", { date: "2026-12-12" });
    expect(routerRefreshMock).not.toHaveBeenCalled();
    await waitFor(() => expect(desktop().getByRole("region", { name: "SAT 12 DEC" })).toHaveAttribute("data-flash"));
  });

  it("P7: a thrown schedule is reported, and nothing flashes", async () => {
    const { scheduleItem } = await import("@/server/actions/items");
    vi.mocked(scheduleItem).mockRejectedValueOnce(new Error("offline"));
    const ideas = new Map([["par", [{ id: "i1", bookingStateSet: false, title: "Orsay", category: "SIGHTSEEING", stopId: "par" }]]]);
    render(plan([PARIS, ROME], { thingsToDoByStopId: ideas }));
    await userEvent.click(desktop().getByRole("button", { name: "Open Orsay" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pick a day for Orsay" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sat 12 Dec" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Couldn’t schedule it." })),
    );
    expect(desktop().getByRole("region", { name: "SAT 12 DEC" })).not.toHaveAttribute("data-flash");
  });

  it("P7 (§A): on desktop, an idea scheduled onto a folded day opens it, scrolls to it, then flashes it", async () => {
    setMatchMedia((q) => q === "(min-width: 1024px)" || q === "(min-width: 768px)" || q === "(min-width: 640px)");
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    setDayCollapsed("trip-1", "par", "2026-12-12", true);
    try {
      const { scheduleItem } = await import("@/server/actions/items");
      const ideas = new Map([["par", [{ id: "i1", bookingStateSet: false, title: "Orsay", category: "SIGHTSEEING", stopId: "par" }]]]);
      render(plan([PARIS, ROME], { thingsToDoByStopId: ideas }));
      const sat = () => desktop().getByRole("region", { name: "SAT 12 DEC" });
      expect(within(sat()).getByRole("button", { name: "SAT 12 DEC" })).toHaveAttribute("aria-expanded", "false");
      await userEvent.click(desktop().getByRole("button", { name: "Open Orsay" }));
      await userEvent.click(await screen.findByRole("button", { name: "Pick a day for Orsay" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Sat 12 Dec" }));
      expect(scheduleItem).toHaveBeenCalledWith("i1", { date: "2026-12-12" });
      await waitFor(() => expect(within(sat()).getByRole("button", { name: "SAT 12 DEC" })).toHaveAttribute("aria-expanded", "true"));
      await waitFor(() => expect(scrollTo).toHaveBeenCalled());
      expect(sat()).not.toHaveAttribute("data-flash");
      act(() => {
        window.dispatchEvent(new Event("scrollend"));
      });
      await waitFor(() => expect(sat()).toHaveAttribute("data-flash"));
    } finally {
      setMatchMedia((q) => q === "(min-width: 640px)");
      window.localStorage.clear();
      resetDayCollapse();
    }
  });
});

// ---------------------------------------------------------------------------
// Spec 2026-10-01 §F1: the two chapter handlers that did not fail like their
// siblings. A rejected action (the connection is gone) must revert anything
// optimistic and toast — never leave a phantom change, never throw into
// plan/error.tsx.
// ---------------------------------------------------------------------------

describe("rejected chapter actions fail like their siblings (spec 2026-10-01 §F1)", () => {
  const roughChapter = {
    id: "ch-asia",
    name: "Asia",
    colour: "rose" as const,
    startDate: null,
    endDate: null,
    sortOrder: 0,
  };

  it("assign to chapter: on a phone it is a sheet of the same buttons, and picking one assigns", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    const user = userEvent.setup();
    const athens = makeStop({ id: "s-athens", name: "Athens", arriveDate: null, departDate: null });
    const main = document.body.appendChild(document.createElement("main"));
    main.tabIndex = -1;
    onTestFinished(() => main.remove());
    navState.search = "stop=s-athens";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[athens]} chapters={[roughChapter]} />);

    await user.click(await screen.findByRole("button", { name: "Actions for Athens" }));
    await user.click(await screen.findByRole("button", { name: /Assign to chapter/ }));
    const sheet = await screen.findByRole("dialog", { name: /Assign “Athens” to a Chapter/ });
    expect(sheet.querySelector("[data-drag-handle]")).not.toBeNull();
    expect(within(sheet).getByRole("button", { name: "Remove from chapter" })).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Asia" }));
    expect(assignStopToChapter).toHaveBeenCalledWith("s-athens", "ch-asia");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Assign/ })).toBeNull());
    await waitFor(() => expect(main).toHaveFocus());
  });

  it("assign to chapter: on a computer, closing the dialog puts focus on main", async () => {
    const user = userEvent.setup();
    const athens = makeStop({ id: "s-athens", name: "Athens", arriveDate: null, departDate: null });
    const main = document.body.appendChild(document.createElement("main"));
    main.tabIndex = -1;
    onTestFinished(() => main.remove());
    renderPlan(<ItineraryManager {...baseProps} initialStops={[athens]} chapters={[roughChapter]} />);

    await user.click(desktop().getByRole("button", { name: "More actions for Athens" }));
    await user.click(await screen.findByRole("menuitem", { name: /Assign to chapter/ }));
    await screen.findByRole("dialog", { name: /Assign “Athens” to a Chapter/ });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Assign/ })).toBeNull());
    await waitFor(() => expect(main).toHaveFocus());
  });

  it("assign to chapter: a rejected action reverts the optimistic move and toasts", async () => {
    const user = userEvent.setup();
    let reject!: (e: Error) => void;
    vi.mocked(assignStopToChapter).mockImplementationOnce(
      () => new Promise((_, r) => { reject = r; }) as ReturnType<typeof assignStopToChapter>,
    );
    const athens = makeStop({ id: "s-athens", name: "Athens", arriveDate: null, departDate: null });

    renderPlan(<ItineraryManager {...baseProps} initialStops={[athens]} chapters={[roughChapter]} />);

    // Asia starts empty; Athens is Ungrouped.
    expect(desktop().getByText("No stops yet")).toBeInTheDocument();

    await user.click(desktop().getByRole("button", { name: "More actions for Athens" }));
    await user.click(await screen.findByRole("menuitem", { name: /Assign to chapter/ }));
    await user.click(await screen.findByRole("button", { name: "Asia" }));

    // Optimistic: Athens sits under Asia before the server answers.
    await waitFor(() => expect(desktop().getByText("1 stop · rough")).toBeInTheDocument());
    expect(assignStopToChapter).toHaveBeenCalledWith("s-athens", "ch-asia");

    await act(async () => reject(new Error("offline")));

    // Reverted: Asia is empty again, and the Traveller was told.
    await waitFor(() => expect(desktop().getByText("No stops yet")).toBeInTheDocument());
    expect(desktop().queryByText("1 stop · rough")).toBeNull();
    expect(vi.mocked(toast)).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: "destructive",
        title: expect.stringMatching(/couldn’t confirm that/i),
      }),
    );
  });

  it("suggest chapters: a rejected action toasts and releases the in-flight guard", async () => {
    const user = userEvent.setup();
    vi.mocked(suggestChaptersFromCountries).mockRejectedValueOnce(new Error("offline"));
    function Trigger() {
      const { actions } = usePlanBody();
      return <button onClick={actions.suggestChapters}>header suggest</button>;
    }
    render(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <Trigger />
        <ItineraryManager {...baseProps} initialStops={[makeStop()]} />
      </PlanBody>,
    );

    await user.click(screen.getByRole("button", { name: "header suggest" }));

    await waitFor(() =>
      expect(vi.mocked(toast)).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: "destructive",
          title: "Couldn't suggest chapters.",
        }),
      ),
    );

    // The guard released, so a retry goes through.
    vi.mocked(suggestChaptersFromCountries).mockResolvedValueOnce({ success: true, created: 0 });
    await user.click(screen.getByRole("button", { name: "header suggest" }));
    await waitFor(() => expect(suggestChaptersFromCountries).toHaveBeenCalledTimes(2));
  });

  it("while offline, a rejected action says so instead of the generic wording", async () => {
    const original = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine");
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    try {
      const user = userEvent.setup();
      vi.mocked(suggestChaptersFromCountries).mockRejectedValueOnce(new Error("offline"));
      function Trigger() {
        const { actions } = usePlanBody();
        return <button onClick={actions.suggestChapters}>header suggest</button>;
      }
      render(
        <PlanBody initialOpen={[]} today="2030-01-01">
          <Trigger />
          <ItineraryManager {...baseProps} initialStops={[makeStop()]} />
        </PlanBody>,
      );

      await user.click(screen.getByRole("button", { name: "header suggest" }));

      await waitFor(() =>
        expect(vi.mocked(toast)).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: "destructive",
            title: "You’re offline. Plan changes need a connection.",
          }),
        ),
      );
    } finally {
      if (original) Object.defineProperty(navigator, "onLine", original);
    }
  });
});

describe("ADR 0049 rule 3: the owning-Stop marker (spec 2026-10-04 §I)", () => {
  const DINNER = { id: "d1", bookingStateSet: false, title: "Dinner", category: "FOOD", date: "2026-12-15", startTime: "19:00", endTime: null, stopId: "rom" };
  // The plan page groups by date coverage, so the Changeover day's plan is handed to both cards.
  const items = new Map([["par", [DINNER]], ["rom", [DINNER]]]);

  it("desktop: the Changeover day's plan carries · Rome on Paris's card only", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={items} />, ["par", "rom"]);
    const [onParis, onRome] = desktop().getAllByRole("region", { name: "TUE 15 DEC" });
    expect(within(onParis).getByText("· Rome")).toBeInTheDocument();
    expect(onRome.querySelector("[data-owner]")).toBeNull();
  });

  it("phone: the stop sheet marks it the same way", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    navState.search = "stop=par";
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={items} />);
    const sheet = await screen.findByRole("dialog", { name: "Paris" });
    expect(within(sheet).getByText("· Rome")).toBeInTheDocument();
  });
});

describe("Stop chips leave a Skipped Item out of the plans count", () => {
  const mk = (id: string, skipped: boolean) => ({ id, bookingStateSet: false, title: id, category: "FOOD", date: "2026-12-11", startTime: "10:00", endTime: null, stopId: "par", skipped });
  const items = new Map([["par", [mk("one", false), mk("two", true)]]]);

  it("desktop: the Stop's chip reads 1 plan", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={items} />);
    const chips = [...desktop().getByRole("heading", { name: "Paris" }).closest("article")!.querySelectorAll("[data-chip]")].map((c) => c.textContent);
    expect(chips).toContain("1 plan");
    expect(chips).not.toContain("2 plans");
  });

  it("phone: the Stop row summary reads 1 plan", () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={items} />);
    expect(screen.queryByText(/2 plans/)).toBeNull();
    expect(screen.getByText(/\b1 plan\b/)).toBeInTheDocument();
  });
});

describe("metro-line legs (spec 2026-10-05 §F)", () => {
  const legA = makeTransport({ id: "leg-a", bookingStateSet: false, mode: "TRAIN", fromStopId: "par", anchorStopId: "par", arrPlace: "Milano Centrale", sortOrder: 0 });
  const legB = makeTransport({ id: "leg-b", bookingStateSet: false, mode: "TRAIN", toStopId: "rom", anchorStopId: "par", depPlace: "Milano Centrale", sortOrder: 1 });

  it.each([["plan-desktop-list", true], ["plan-mobile-list", false]] as const)(
    "%s: legs stack in travel order, a marker each, the layover sits on the line between them",
    (testId, lgUp) => {
      if (!lgUp) setMatchMedia((q) => q === "(min-width: 640px)");
      // Passed out of order: the strip follows sortOrder, not array order.
      renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[legB, legA]} />);
      const row = screen.getByTestId(testId).querySelector("[data-leg-kind='legs']") as HTMLElement;
      const stations = [...row.querySelectorAll("[data-leg-station]")] as HTMLElement[];
      expect(stations).toHaveLength(2);
      expect(within(stations[0]).getByRole("button", { name: /^Train from Paris to Milano Centrale/ })).toBeInTheDocument();
      expect(within(stations[1]).getByRole("button", { name: /^Train from Milano Centrale to Rome/ })).toBeInTheDocument();
      expect(row.querySelectorAll("[data-station-dot]")).toHaveLength(2);
      expect(row.querySelectorAll("[data-layover-dot]")).toHaveLength(1);
      expect(within(stations[1]).getByText("Change at Milano Centrale")).toHaveAttribute("data-changeover");
      expect(stations[0].querySelector("[data-changeover]")).toBeNull();
    },
  );

  it("two flights meeting at a place show the layover and its wait between their cards", () => {
    const f1 = makeTransport({ id: "f1", mode: "FLIGHT", fromStopId: "par", anchorStopId: "par", depPlace: "Paris", arrPlace: "Bangkok (BKK)", depAt: new Date("2026-12-15T06:00:00Z"), arrAt: new Date("2026-12-15T12:00:00Z"), sortOrder: 0 });
    const f2 = makeTransport({ id: "f2", mode: "FLIGHT", toStopId: "rom", anchorStopId: "par", depPlace: "Bangkok (BKK)", arrPlace: "Rome", depAt: new Date("2026-12-15T14:35:00Z"), arrAt: new Date("2026-12-15T20:00:00Z"), sortOrder: 1 });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[f1, f2]} />);
    const stations = [...screen.getByTestId("plan-desktop-list").querySelectorAll("[data-leg-station]")] as HTMLElement[];
    expect(within(stations[1]).getByText("Layover in Bangkok · 2h 35m")).toHaveAttribute("data-changeover");
    expect(stations[0].querySelector("[data-changeover]")).toBeNull();
  });

  it("a flight already joined to its neighbour opens without the layover box; a lone flight has it", async () => {
    const user = userEvent.setup();
    const f1 = makeTransport({ id: "f1", mode: "FLIGHT", fromStopId: "par", anchorStopId: "par", depPlace: "Paris", arrPlace: "Bangkok (BKK)", depAt: new Date("2026-12-15T06:00:00Z"), arrAt: new Date("2026-12-15T12:00:00Z"), sortOrder: 0 });
    const f2 = makeTransport({ id: "f2", mode: "FLIGHT", toStopId: "rom", anchorStopId: "par", depPlace: "Bangkok (BKK)", arrPlace: "Rome", depAt: new Date("2026-12-15T14:35:00Z"), arrAt: new Date("2026-12-15T20:00:00Z"), sortOrder: 1 });
    const { unmount } = renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[f1, f2]} />);
    await user.click(desktop().getByRole("button", { name: /^Flight from Bangkok \(BKK\) to Rome/ }));
    expect(await screen.findByRole("button", { name: "Delete leg" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "This flight includes a layover" })).toBeNull();
    unmount();

    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[{ ...f2, depPlace: "Doha (DOH)" }]} />);
    await user.click(desktop().getByRole("button", { name: /^Flight from Doha \(DOH\) to Rome/ }));
    expect(await screen.findByRole("checkbox", { name: "This flight includes a layover" })).toBeInTheDocument();
  });

  it("two trains meeting at a place show Change at … with the wait", () => {
    const t1 = { ...legA, depAt: new Date("2026-12-15T08:00:00Z"), arrAt: new Date("2026-12-15T10:00:00Z") };
    const t2 = { ...legB, depAt: new Date("2026-12-15T10:12:00Z"), arrAt: new Date("2026-12-15T12:00:00Z") };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[t1, t2]} />);
    const stations = [...screen.getByTestId("plan-desktop-list").querySelectorAll("[data-leg-station]")] as HTMLElement[];
    expect(within(stations[1]).getByText("Change at Milano Centrale · 12m")).toHaveAttribute("data-changeover");
  });

  it("an unknown change-over place shows nothing", () => {
    const elsewhere = { ...legB, depPlace: "Milano Rogoredo" };
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[legA, elsewhere]} />);
    expect(document.querySelector("[data-changeover]")).toBeNull();
    expect(screen.getByTestId("plan-desktop-list").querySelectorAll("[data-station-dot]")).toHaveLength(2);
  });

  it("a single outbound bookend leg keeps its one pill and gains its dot", () => {
    const outbound = makeTransport({ id: "out", depIsHome: true, toStopId: "par" });
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[outbound]} homeBaseName="Sydney" roundTrip={false} />,
    );
    const pill = desktop().getByRole("button", { name: /^Flight from Sydney to Paris/ });
    const station = pill.closest("[data-leg-station]") as HTMLElement;
    expect(station.querySelector("[data-station-dot]")).not.toBeNull();
    expect(station.querySelector("[data-changeover]")).toBeNull();
  });
});

describe("a journey home or out in more than one leg", () => {
  const layouts = [["plan-desktop-list", true], ["plan-mobile-list", false]] as const;
  const stationsOf = (row: Element) => [...row.querySelectorAll("[data-leg-station]")] as HTMLElement[];
  const rowOf = (el: HTMLElement) => el.closest("[data-leg-kind='legs']") as HTMLElement;

  const toDoha = makeTransport({ id: "r1", fromStopId: "rom", depPlace: "Rome (FCO)", arrPlace: "Doha (DOH)", depAt: new Date("2027-01-07T07:55:00Z"), arrAt: new Date("2027-01-07T13:05:00Z"), sortOrder: 0 });
  const dohaHome = makeTransport({ id: "r2", arrIsHome: true, depPlace: "Doha (DOH)", arrPlace: "Brisbane (BNE)", depAt: new Date("2027-01-07T17:25:00Z"), arrAt: new Date("2027-01-08T07:30:00Z"), sortOrder: 1 });

  it.each(layouts)(
    "%s: a journey home in two legs is one stack under the last Stop with its layover line, and neither leg is drawn anywhere else",
    (testId, lgUp) => {
      if (!lgUp) setMatchMedia((q) => q === "(min-width: 640px)");
      renderPlan(
        <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[dohaHome, toDoha]} homeBaseName="Gold Coast" roundTrip />,
      );
      const list = within(screen.getByTestId(testId));
      const first = list.getByRole("button", { name: /^Flight from Rome to Doha/ });
      const second = list.getByRole("button", { name: /^Flight from Doha \(DOH\) to Gold Coast/ });
      expect(screen.getAllByRole("button", { name: /^Flight from Rome to Doha/ })).toHaveLength(1);
      expect(screen.getAllByRole("button", { name: /^Flight from Doha \(DOH\) to Gold Coast/ })).toHaveLength(1);
      const row = rowOf(first);
      expect(rowOf(second)).toBe(row);
      const stations = stationsOf(row);
      expect(stations).toHaveLength(2);
      expect(within(stations[0]).getByRole("button", { name: /^Flight from Rome to Doha/ })).toBeInTheDocument();
      expect(within(stations[1]).getByText("Layover in Doha · 4h 20m")).toHaveAttribute("data-changeover");
      const bottom = document.getElementById(lgUp ? "home-base-bottom" : "m-home-base-bottom")!;
      expect(row.compareDocumentPosition(bottom) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(list.queryByRole("button", { name: /^Add transport from Rome/ })).toBeNull();
    },
  );

  it("the second leg of a journey home anchored to the last Stop is still drawn once, in the bookend", () => {
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[toDoha, { ...dohaHome, anchorStopId: "rom" }]} homeBaseName="Gold Coast" roundTrip />,
    );
    const [second] = screen.getAllByRole("button", { name: /^Flight from Doha \(DOH\) to Gold Coast/ });
    expect(screen.getAllByRole("button", { name: /^Flight from Doha \(DOH\) to Gold Coast/ })).toHaveLength(1);
    expect(rowOf(second)).toBe(rowOf(screen.getByRole("button", { name: /^Flight from Rome to Doha/ })));
  });

  const homeDoha = makeTransport({ id: "o1", depIsHome: true, depPlace: "Brisbane (BNE)", arrPlace: "Doha (DOH)", depAt: new Date("2026-12-09T08:00:00Z"), arrAt: new Date("2026-12-09T22:00:00Z"), sortOrder: 0 });
  const dohaParis = makeTransport({ id: "o2", toStopId: "par", depPlace: "Doha (DOH)", arrPlace: "Paris (CDG)", depAt: new Date("2026-12-10T01:30:00Z"), arrAt: new Date("2026-12-10T07:00:00Z"), sortOrder: 1 });

  it.each(layouts)(
    "%s: a journey out in two legs is one stack under the Home base with its layover line, and neither leg is drawn anywhere else",
    (testId, lgUp) => {
      if (!lgUp) setMatchMedia((q) => q === "(min-width: 640px)");
      renderPlan(
        <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[dohaParis, homeDoha]} homeBaseName="Gold Coast" roundTrip={false} />,
      );
      const list = within(screen.getByTestId(testId));
      const first = list.getByRole("button", { name: /^Flight from Gold Coast to Doha/ });
      expect(screen.getAllByRole("button", { name: /^Flight from Gold Coast to Doha/ })).toHaveLength(1);
      expect(screen.getAllByRole("button", { name: /^Flight from Doha \(DOH\) to Paris/ })).toHaveLength(1);
      const row = rowOf(first);
      expect(rowOf(list.getByRole("button", { name: /^Flight from Doha \(DOH\) to Paris/ }))).toBe(row);
      const stations = stationsOf(row);
      expect(stations).toHaveLength(2);
      expect(within(stations[0]).getByRole("button", { name: /^Flight from Gold Coast to Doha/ })).toBeInTheDocument();
      expect(within(stations[1]).getByText("Layover in Doha · 3h 30m")).toHaveAttribute("data-changeover");
      expect(screen.getByTestId(testId).querySelectorAll("[data-leg-kind='legs']")[0]).toBe(row);
    },
  );

  it("on a one-way trip, with no return bookend, the onward leg after the layover is still drawn once", () => {
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[toDoha, { ...dohaHome, arrIsHome: false }]} homeBaseName="Gold Coast" roundTrip={false} />,
    );
    expect(screen.getAllByRole("button", { name: /^Flight from Doha \(DOH\) to Brisbane/ })).toHaveLength(1);
  });

  it("with no Home base, the first leg of a journey in to the first Stop is still drawn once", () => {
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={[dohaParis, { ...homeDoha, depIsHome: false }]} />,
    );
    expect(screen.getAllByRole("button", { name: /^Flight from Brisbane \(BNE\) to Doha/ })).toHaveLength(1);
  });

  it("an undated round trip via one hub both ways draws each of its four Transports once, the journey out above the first Stop and the journey home below the last", () => {
    const undated = [homeDoha, dohaParis, toDoha, dohaHome].map((t) => ({ ...t, depAt: null, arrAt: null }));
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} initialTransports={undated} homeBaseName="Gold Coast" roundTrip />);
    const names = [/^Flight from Gold Coast to Doha/, /^Flight from Doha \(DOH\) to Paris/, /^Flight from Rome to Doha/, /^Flight from Doha \(DOH\) to Gold Coast/];
    const [out1, out2, home1, home2] = names.map((name) => {
      const found = screen.getAllByRole("button", { name });
      expect(found).toHaveLength(1);
      return found[0];
    });
    expect(rowOf(out2)).toBe(rowOf(out1));
    expect(rowOf(home2)).toBe(rowOf(home1));
    expect(rowOf(out1).compareDocumentPosition(desktop().getByRole("heading", { name: "Paris" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rowOf(home1).compareDocumentPosition(document.getElementById("home-base-bottom")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(desktop().getByRole("heading", { name: "Rome" }).compareDocumentPosition(rowOf(home1)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("one Stop list per breakpoint (spec 2026-10-06 §D)", () => {
  it("at lg+ renders only the desktop list", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(screen.getByTestId("plan-desktop-list")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-mobile-list")).toBeNull();
  });

  it("below lg renders only the mobile list", () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(screen.getByTestId("plan-mobile-list")).toBeInTheDocument();
    expect(screen.queryByTestId("plan-desktop-list")).toBeNull();
  });

  it("the server render keeps both lists, so hydration matches", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(
      <PlanBody initialOpen={[]} today="2030-01-01">
        <ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />
      </PlanBody>,
    );
    expect(html).toContain('data-testid="plan-desktop-list"');
    expect(html).toContain('data-testid="plan-mobile-list"');
  });
});

describe("no silent failures in the plan editor (spec 2026-10-06 §E)", () => {
  const ROME_STAY = makeStop({
    id: "s1", name: "Rome", arriveDate: "2026-07-10", departDate: "2026-07-13",
    accommodations: [{ id: "acc-1", bookingStateSet: false, stopId: "s1", name: "Hotel Roma", checkIn: "2026-07-10", checkOut: "2026-07-13", checkInTime: "14:00", costs: [] }],
  });

  it("toasts the server's reason when deleteChapter refuses", async () => {
    vi.mocked(deleteChapter).mockResolvedValueOnce({ success: false, errors: { _: ["Couldn’t find that chapter."] } });
    const user = userEvent.setup();
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[]}
        chapters={[{ id: "ch-empty", name: "Asia", colour: "rose" as const, startDate: null, endDate: null, sortOrder: 0 }]} />,
    );
    await user.click(desktop().getByRole("button", { name: "Remove Asia chapter" }));
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Couldn’t find that chapter." })),
    );
  });

  it("toasts the server's reason when deleteAccommodation refuses", async () => {
    vi.mocked(deleteAccommodation).mockResolvedValueOnce({ success: false, errors: { _: ["That stay was already removed."] } });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[ROME_STAY]} />, ["s1"]);
    await user.click(within(desktop().getByTestId("stay-phone")).getByRole("button", { name: "Hotel Roma" }));
    const stay = await screen.findByRole("dialog", { name: "Staying in Rome" });
    await user.click(within(stay).getByRole("button", { name: "Delete Hotel Roma" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "That stay was already removed." })),
    );
  });

  it("asks what happened to the money for a paid stay and sends the answer", async () => {
    const paid = { id: "c-paid", costMinor: 23521, paidMinor: 23521, currency: "AUD", rateToHome: null, paidAt: new Date("2026-11-01"), dueDate: null, ownerType: "ACCOMMODATION", ownerId: "acc-1", label: "Fare", category: null, settlement: "BEFORE" };
    const stay = makeStop({
      id: "s1", name: "Rome", arriveDate: "2026-07-10", departDate: "2026-07-13",
      accommodations: [{ ...ROME_STAY.accommodations[0], costs: [paid] }],
    });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stay]} />, ["s1"]);
    await user.click(within(desktop().getByTestId("stay-phone")).getByRole("button", { name: "Hotel Roma" }));
    const sheet = await screen.findByRole("dialog", { name: "Staying in Rome" });
    await user.click(within(sheet).getByRole("button", { name: "Delete Hotel Roma" }));
    await user.click(await screen.findByRole("radio", { name: /Refund expected/ }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(deleteAccommodation).toHaveBeenCalledWith("acc-1", [{ costId: "c-paid", refundMinor: 23521, refundedAt: null }]),
    );
  });

  it("keeps the plain confirmation for a stay nothing was paid on", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[ROME_STAY]} />, ["s1"]);
    await user.click(within(desktop().getByTestId("stay-phone")).getByRole("button", { name: "Hotel Roma" }));
    const sheet = await screen.findByRole("dialog", { name: "Staying in Rome" });
    await user.click(within(sheet).getByRole("button", { name: "Delete Hotel Roma" }));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteAccommodation).toHaveBeenCalledWith("acc-1"));
  });

  // Card 2.H: these three ignored a `success: false` answer and said nothing.
  it("a refused pin toggle says so (it was silent)", async () => {
    vi.mocked(toggleStopPin).mockResolvedValueOnce({ success: false, errors: { _: ["Can’t pin a rough stop."] } });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Pin dates/ }));
    await waitFor(() => expect(toggleStopPin).toHaveBeenCalledWith("par"));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Can’t pin a rough stop." })),
    );
  });

  it("a refused move says so (it was silent)", async () => {
    vi.mocked(moveStop).mockResolvedValueOnce({ success: false, errors: { _: ["That stop is already first."] } });
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-1", name: "Paris", sortOrder: 0 });
    const stopB = makeStop({ id: "s-2", name: "Berlin", sortOrder: 1 });
    renderPlan(<ItineraryManager {...baseProps} initialStops={[stopA, stopB]} />);
    await user.click(desktop().getByRole("button", { name: "More actions for Berlin" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
    await waitFor(() => expect(moveStop).toHaveBeenCalledWith("s-2", "up"));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "That stop is already first." })),
    );
  });

  it("a refused make-rough says so (it was silent)", async () => {
    vi.mocked(makeStopRough).mockResolvedValueOnce({ success: false, errors: { _: ["Couldn’t find that stop."] } });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /make rough/i }));
    await user.click(await screen.findByRole("button", { name: "Make rough" }));
    await waitFor(() => expect(makeStopRough).toHaveBeenCalledWith("par"));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Couldn’t find that stop." })),
    );
  });

  it("keeps the Adjust dates dialog open and toasts when setStopDates refuses", async () => {
    vi.mocked(setStopDates).mockResolvedValueOnce({ success: false, errors: { departDate: ["Depart date must be on or after arrive date"] } });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Adjust dates/ }));
    const dialog = await screen.findByRole("dialog", { name: /Adjust Dates for Paris/ });
    await user.click(within(dialog).getByRole("button", { name: "Save dates" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "destructive", title: "Depart date must be on or after arrive date" }),
      ),
    );
    expect(screen.getByRole("dialog", { name: /Adjust Dates for Paris/ })).toBeInTheDocument();
  });
});

describe("?add=transport (spec 2026-10-06 §F)", () => {
  afterEach(() => {
    navState.search = "";
    routerReplaceMock.mockClear();
  });

  it("maps from/to onto the Add-transport defaults; 'home' is the Home base; unknown ids drop", () => {
    expect(transportDefaultsFromParams("par", "rom", ["par", "rom"], false)).toEqual({ fromStopId: "par", toStopId: "rom", anchorStopId: "par" });
    expect(transportDefaultsFromParams("home", "par", ["par"], true)).toEqual({ fromStopId: "__home__", toStopId: "par" });
    expect(transportDefaultsFromParams("home", "par", ["par"], false)).toEqual({ toStopId: "par" });
    expect(transportDefaultsFromParams("gone", null, ["par"], true)).toEqual({});
  });

  it("opens the Add-transport form between the two Stops and strips add/from/to", async () => {
    navState.search = "add=transport&from=par&to=rom";
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(await screen.findByRole("dialog", { name: "How are you getting there?" })).toBeInTheDocument();
    await waitFor(() => expect(routerReplaceMock).toHaveBeenCalledWith("/trips/trip-1/plan", { scroll: false }));
    await user.click(await screen.findByRole("button", { name: /^add flight$/i }));
    await waitFor(() => expect(createTransport).toHaveBeenCalled());
    expect(vi.mocked(createTransport).mock.calls[0][1]).toEqual(expect.objectContaining({ fromStopId: "par", toStopId: "rom" }));
  });
});

describe("the ready leg home (J4)", () => {
  const BNE_HOME = {
    direction: "home" as const, mode: "CAR" as const,
    point: { name: "Brisbane Airport (BNE)", placeId: "ChIJBNE", lat: -27.3842, lng: 153.1175, countryCode: "au", timezone: "Australia/Brisbane" },
    depAt: "2026-12-22T10:45:00.000Z", arrAt: "2026-12-22T11:16:00.000Z", minutes: 31, estimated: false,
  };
  const homeProps = { ...baseProps, initialStops: [PARIS, ROME], homeBaseName: "Gold Coast", homeTimezone: "Australia/Brisbane", roundTrip: true };

  afterEach(() => {
    navState.search = "";
    routerReplaceMock.mockClear();
  });

  async function expectReadyForm() {
    expect(await screen.findByRole("dialog", { name: "How are you getting there?" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Car" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "From: Brisbane Airport (BNE)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To: 🏠 Gold Coast" })).toBeInTheDocument();
    expect(screen.getByLabelText("Leaves Brisbane Airport (BNE)")).toHaveValue("2026-12-22T20:45");
    expect(screen.getByLabelText("Arrives Gold Coast")).toHaveValue("2026-12-22T21:16");
  }

  it("?add=transport&ready=home opens the form filled in, strips ready, and saves the BNE place to Home", async () => {
    navState.search = "add=transport&ready=home";
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...homeProps} readyLegs={{ out: null, home: BNE_HOME }} />);
    await expectReadyForm();
    await waitFor(() => expect(routerReplaceMock).toHaveBeenCalledWith("/trips/trip-1/plan", { scroll: false }));
    await user.click(screen.getByRole("button", { name: "Add car" }));
    await waitFor(() => expect(createTransport).toHaveBeenCalled());
    expect(vi.mocked(createTransport).mock.calls[0][1]).toEqual(expect.objectContaining({
      depPlace: "Brisbane Airport (BNE)", depPlaceId: "ChIJBNE", depLat: -27.3842, depLng: 153.1175, arrIsHome: true,
    }));
  });

  it("?ready=home with no ready leg opens the airport the journey home stops at to Home", async () => {
    navState.search = "add=transport&ready=home";
    const back = makeTransport({ id: "ret", fromStopId: "rom", depPlace: "Rome (FCO)", arrPlace: "Brisbane Airport (BNE)" });
    renderPlan(<ItineraryManager {...homeProps} initialTransports={[back]} readyLegs={{ out: null, home: null }} />);
    expect(await screen.findByRole("dialog", { name: "How are you getting there?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "From: Brisbane Airport (BNE)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To: 🏠 Gold Coast" })).toBeInTheDocument();
  });

  it("?ready=out with no ready leg opens Home to the airport the journey out leaves from", async () => {
    navState.search = "add=transport&ready=out";
    const out = makeTransport({ id: "out", toStopId: "par", depPlace: "Gold Coast Airport (OOL)", arrPlace: "Paris (CDG)" });
    renderPlan(<ItineraryManager {...homeProps} initialTransports={[out]} readyLegs={{ out: null, home: null }} />);
    expect(await screen.findByRole("dialog", { name: "How are you getting there?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "From: 🏠 Gold Coast" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To: Gold Coast Airport (OOL)" })).toBeInTheDocument();
  });

  it("?ready=home with no journey to read opens Home on the To side and never a Stop as From", async () => {
    navState.search = "add=transport&ready=home";
    renderPlan(<ItineraryManager {...homeProps} readyLegs={{ out: null, home: null }} />);
    expect(await screen.findByRole("dialog", { name: "How are you getting there?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "To: 🏠 Gold Coast" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "From: Rome" })).toBeNull();
    expect(screen.queryByText("Change the stops")).toBeNull();
  });

  it("the return bookend's gap row reads the leg and its Add opens the same form", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...homeProps} readyLegs={{ out: null, home: BNE_HOME }} />);
    const label = desktop().getByText(`BNE → home · about ${formatDuration(31)} drive`);
    await user.click(within(label.parentElement!).getByRole("button", { name: `Add BNE → home · about ${formatDuration(31)} drive` }));
    await expectReadyForm();
  });
});

describe("nights stepper (spec 2026-10-06 §N)", () => {
  const BEFORE = { today: "2026-12-01" };

  it("only shows where a stay can still move: not Pinned, not Booked, not ended", () => {
    const booked = { id: "a1", bookingStateSet: true, bookingState: "BOOKED", stopId: "par", name: "Hotel", checkIn: "2026-12-10", checkOut: "2026-12-15", costs: [] } as never;
    const { unmount } = renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />, [], BEFORE);
    expect(desktop().getByRole("group", { name: "Nights in Paris" })).toBeInTheDocument();
    unmount();
    const pinned = renderPlan(<ItineraryManager {...baseProps} initialStops={[{ ...PARIS, pinned: true }]} />, [], BEFORE);
    expect(desktop().queryByRole("group", { name: "Nights in Paris" })).toBeNull();
    expect(desktop().getByText("5 nights")).toBeInTheDocument();
    pinned.unmount();
    const bookedStay = renderPlan(<ItineraryManager {...baseProps} initialStops={[{ ...PARIS, accommodations: [booked] }]} />, [], BEFORE);
    expect(desktop().queryByRole("group", { name: "Nights in Paris" })).toBeNull();
    bookedStay.unmount();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />, [], { today: "2026-12-16" });
    expect(desktop().queryByRole("group", { name: "Nights in Paris" })).toBeNull();
  });

  it("steps a scheduled Stop's nights through setStopNights, with the ripple Undo toast", async () => {
    vi.mocked(setStopNights).mockResolvedValueOnce({ success: true, changed: [{ id: "par", arriveDate: "2026-12-10", departDate: "2026-12-16" }], conflicts: [] });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />, [], BEFORE);
    await user.click(desktop().getByRole("button", { name: "Increase Nights in Paris" }));
    expect(setStopNights).toHaveBeenCalledWith("par", 6);
    await waitFor(() => expect(toastWithUndo).toHaveBeenCalled());
  });

  it("rolls back and toasts the server's reason when refused", async () => {
    vi.mocked(setStopNights).mockResolvedValueOnce({ success: false, errors: { nights: ["Nights must be between 0 and 366"] } });
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />, [], BEFORE);
    await user.click(desktop().getByRole("button", { name: "Increase Nights in Paris" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "Nights must be between 0 and 366" })),
    );
    expect(within(desktop().getByRole("group", { name: "Nights in Paris" })).getByText("5")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Surprise (CONTEXT.md): Make it a surprise, Reveal the surprise, the surprised shell
// ---------------------------------------------------------------------------

describe("Day add card (spec P1)", () => {
  const openPlan = (stops: ItineraryStop[]) => renderPlan(<ItineraryManager {...baseProps} initialStops={stops} />, stops.map((s) => s.id));

  it("Reminder opens the dialog with the Stop and the day preset", async () => {
    const user = userEvent.setup();
    openPlan([PARIS]);
    await user.click(desktop().getAllByRole("button", { name: "Add to Fri 11" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Reminder" }));
    expect(await screen.findByRole("heading", { name: /add a reminder/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/^date/i)).toHaveValue("2026-12-11");
    await user.type(screen.getByLabelText(/reminder title/i), "Print tickets");
    await user.click(screen.getByRole("button", { name: /^add reminder$/i }));
    await waitFor(() => {
      expect(addReminder).toHaveBeenCalledWith(TRIP_ID, { title: "Print tickets", date: "2026-12-11", stopId: "par" });
    });
  });

  it("a What-if plan's add menu has no Reminder entry", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} forkId={FORK_ID} />, [PARIS.id]);
    await user.click(desktop().getAllByRole("button", { name: "Add to Fri 11" })[0]);
    expect(await screen.findByRole("menuitem", { name: "Transport" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Reminder" })).toBeNull();
  });

  it("Transport opens the Transport form on that day", async () => {
    const user = userEvent.setup();
    openPlan([PARIS]);
    await user.click(desktop().getAllByRole("button", { name: "Add to Fri 11" })[0]);
    await user.click(await screen.findByRole("menuitem", { name: "Transport" }));
    expect(await screen.findByDisplayValue("2026-12-11T09:00")).toBeInTheDocument();
  });

  it("a Stop that is a Surprise for the viewer shows no add cards", () => {
    const view = { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: true };
    renderPlan(<ItineraryManager {...baseProps} currentUserId="sam" initialStops={[{ ...PARIS, surprise: view }]} />, ["par"]);
    expect(screen.queryByRole("button", { name: /^Add to / })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add a stay|Add another place|Add an idea/ })).toBeNull();
  });
});

describe("Today mark", () => {
  it("only the current Stop carries a Today chip", () => {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />, [], { today: "2026-12-12", todayStopId: "par" });
    expect(desktop().getAllByText("Today")).toHaveLength(1);
    expect(within(document.getElementById("stop-par")!).getByText("Today")).toBeInTheDocument();
    expect(within(document.getElementById("stop-rom")!).queryByText("Today")).toBeNull();
  });
});

describe("Surprise Stops", () => {
  const MEMBERS = [
    { id: "cam", name: "Cam Williams", image: null },
    { id: "sam", name: "Sam Jones", image: null },
    { id: "alex", name: "Alex Lee", image: null },
  ];
  const props = { ...baseProps, members: MEMBERS, currentUserId: "cam" };
  const view = (over = {}) => ({ plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: false, ...over });

  it("Make it a surprise opens Surprise for…, and confirming calls setSurprise with the ticked ids", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...props} initialStops={[PARIS]} />);
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /Make it a surprise/ }));
    const dialog = await screen.findByRole("dialog", { name: "Surprise for…" });
    await user.click(within(dialog).getByRole("checkbox", { name: "Alex" }));
    await user.click(within(dialog).getByRole("button", { name: "Make it a surprise" }));
    await waitFor(() => expect(setSurprise).toHaveBeenCalledWith({ kind: "STOP", id: "par", forIds: ["sam"] }));
  });

  it("the planner reveals it after confirming", async () => {
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...props} initialStops={[{ ...PARIS, surprise: view() }]} />);
    expect(desktop().getByRole("img", { name: "Surprise for Sam" })).toBeInTheDocument();
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /Reveal the surprise/ }));
    expect(await screen.findByText("Reveal the surprise in Paris?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reveal the surprise" }));
    await waitFor(() => expect(revealSurprise).toHaveBeenCalledWith({ kind: "STOP", id: "par" }));
  });

  it("the surprised get the badge, no actions menu, no nights control and no drag handle", () => {
    renderPlan(<ItineraryManager {...props} currentUserId="sam" initialStops={[{ ...PARIS, surprise: view({ youAreSurprised: true }) }]} />);
    expect(desktop().getByRole("img", { name: "Surprise, planned by Cam" })).toBeInTheDocument();
    expect(desktop().queryByRole("button", { name: "More actions for Paris" })).toBeNull();
    expect(desktop().queryByRole("group", { name: "Nights in Paris" })).toBeNull();
    expect(desktop().queryByRole("button", { name: /Drag Paris|Reorder Paris|Move Paris/ })).toBeNull();
  });
});


// ---------------------------------------------------------------------------
// Task 9 (lane a): every planner control that changes data answers at once —
// optimistic, or busy while the server works, and never sent twice.
// ---------------------------------------------------------------------------

describe("planner controls answer at once (Task 9)", () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }
  const OK = { success: true } as const;
  const row = (name: string) => desktop().getByRole("heading", { name }).closest("article")!;
  const order = () => [...screen.getByTestId("plan-desktop-list").querySelectorAll("article h2")].map((h) => h.textContent);
  async function menuItem(user: ReturnType<typeof userEvent.setup>, stop: string, item: RegExp) {
    await user.click(desktop().getByRole("button", { name: `More actions for ${stop}` }));
    return screen.findByRole("menuitem", { name: item });
  }

  describe("a stop menu action marks its row busy and cannot be sent twice (F172, F25, F26, F27, F28)", () => {
    it("Pin dates (F25)", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(toggleStopPin).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
      expect(row("Paris")).not.toHaveAttribute("aria-busy");
      await user.click(await menuItem(user, "Paris", /^Pin dates/));
      await waitFor(() => expect(row("Paris")).toHaveAttribute("aria-busy", "true"));
      const again = await menuItem(user, "Paris", /^Pin dates/);
      expect(again).toHaveAttribute("aria-disabled", "true");
      await user.click(again);
      await user.keyboard("{Escape}");
      expect(toggleStopPin).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(row("Paris")).not.toHaveAttribute("aria-busy");
    });

    it("Make rough, after its confirm (F26)", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(makeStopRough).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
      await user.click(await menuItem(user, "Paris", /make rough/i));
      await user.click(await screen.findByRole("button", { name: "Make rough" }));
      await waitFor(() => expect(row("Paris")).toHaveAttribute("aria-busy", "true"));
      const again = await menuItem(user, "Paris", /make rough/i);
      expect(again).toHaveAttribute("aria-disabled", "true");
      await user.click(again);
      await user.keyboard("{Escape}");
      expect(makeStopRough).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(row("Paris")).not.toHaveAttribute("aria-busy");
    });

    const MEMBERS = [
      { id: "cam", name: "Cam Williams", image: null },
      { id: "sam", name: "Sam Jones", image: null },
    ];
    const surpriseProps = { ...baseProps, members: MEMBERS, currentUserId: "cam" };

    it("Make it a surprise, after Surprise for… (F27)", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(setSurprise).mockReturnValueOnce(d.promise as never);
      const user = userEvent.setup();
      renderPlan(<ItineraryManager {...surpriseProps} initialStops={[PARIS]} />);
      await user.click(await menuItem(user, "Paris", /Make it a surprise/));
      const dialog = await screen.findByRole("dialog", { name: "Surprise for…" });
      await user.click(within(dialog).getByRole("button", { name: "Make it a surprise" }));
      await waitFor(() => expect(row("Paris")).toHaveAttribute("aria-busy", "true"));
      const again = await menuItem(user, "Paris", /Make it a surprise/);
      expect(again).toHaveAttribute("aria-disabled", "true");
      await user.click(again);
      await user.keyboard("{Escape}");
      expect(setSurprise).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(row("Paris")).not.toHaveAttribute("aria-busy");
    });

    it("Reveal the surprise, after its confirm (F28)", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(revealSurprise).mockReturnValueOnce(d.promise as never);
      const user = userEvent.setup();
      const surprise = { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: false };
      renderPlan(<ItineraryManager {...surpriseProps} initialStops={[{ ...PARIS, surprise }]} />);
      await user.click(await menuItem(user, "Paris", /Reveal the surprise/));
      await user.click(await screen.findByRole("button", { name: "Reveal the surprise" }));
      await waitFor(() => expect(row("Paris")).toHaveAttribute("aria-busy", "true"));
      const again = await menuItem(user, "Paris", /Reveal the surprise/);
      expect(again).toHaveAttribute("aria-disabled", "true");
      await user.click(again);
      await user.keyboard("{Escape}");
      expect(revealSurprise).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(row("Paris")).not.toHaveAttribute("aria-busy");
    });
  });

  describe("Move up / Move down shows the new order at once (F24)", () => {
    const LYON = makeStop({ id: "s-1", name: "Lyon", sortOrder: 0 });
    const BERLIN = makeStop({ id: "s-2", name: "Berlin", sortOrder: 1 });
    const OSLO = makeStop({ id: "s-3", name: "Oslo", sortOrder: 2 });

    it("moves before the server answers, is busy meanwhile, and keeps the server's order once it lands", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(moveStop).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      const { rerender } = renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, OSLO]} />);
      await user.click(await menuItem(user, "Lyon", /^Move down$/));
      expect(order()).toEqual(["Berlin", "Lyon", "Oslo"]);
      expect(row("Lyon")).toHaveAttribute("aria-busy", "true");
      const again = await menuItem(user, "Lyon", /^Move down$/);
      expect(again).toHaveAttribute("aria-disabled", "true");
      await user.click(again);
      expect(moveStop).toHaveBeenCalledTimes(1);
      expect(moveStop).toHaveBeenCalledWith("s-1", "down");

      await act(async () => d.resolve(OK));
      expect(order()).toEqual(["Berlin", "Lyon", "Oslo"]);
      const plan = (stops: ItineraryStop[]) => (
        <PlanBody initialOpen={[]} today="2030-01-01"><ItineraryManager {...baseProps} initialStops={stops} /></PlanBody>
      );
      rerender(plan([{ ...BERLIN, sortOrder: 0 }, { ...LYON, sortOrder: 1 }, OSLO]));
      expect(order()).toEqual(["Berlin", "Lyon", "Oslo"]);
      // The write settled, so later server rows are adopted, not held.
      rerender(plan([{ ...OSLO, sortOrder: 0 }, { ...BERLIN, sortOrder: 1 }, { ...LYON, sortOrder: 2 }]));
      expect(order()).toEqual(["Oslo", "Berlin", "Lyon"]);
    });

    it("a refused move goes back to the old order and says why", async () => {
      const d = deferred<{ success: false; errors: { _: string[] } }>();
      vi.mocked(moveStop).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, OSLO]} />);
      await user.click(await menuItem(user, "Oslo", /^Move up$/));
      expect(order()).toEqual(["Lyon", "Oslo", "Berlin"]);
      await act(async () => d.resolve({ success: false, errors: { _: ["That stop is already first."] } }));
      expect(order()).toEqual(["Lyon", "Berlin", "Oslo"]);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive", title: "That stop is already first." }));
      expect(row("Oslo")).not.toHaveAttribute("aria-busy");
    });

    it("offline, it moves, then goes back with the offline message, as the other plan writes do", async () => {
      const original = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine");
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
      try {
        const d = deferred<typeof OK>();
        vi.mocked(moveStop).mockReturnValueOnce(d.promise);
        const user = userEvent.setup();
        renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, OSLO]} />);
        await user.click(await menuItem(user, "Lyon", /^Move down$/));
        expect(order()).toEqual(["Berlin", "Lyon", "Oslo"]);
        await act(async () => d.reject(new Error("offline")));
        expect(order()).toEqual(["Lyon", "Berlin", "Oslo"]);
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({ variant: "destructive", title: "You’re offline. Plan changes need a connection." }),
        );
      } finally {
        if (original) Object.defineProperty(navigator, "onLine", original);
      }
    });

    it("with a shared sortOrder it does not guess: the row is busy and the order waits for the server", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(moveStop).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, { ...OSLO, sortOrder: 1 }]} />);
      await user.click(await menuItem(user, "Oslo", /^Move up$/));
      expect(order()).toEqual(["Lyon", "Berlin", "Oslo"]);
      expect(row("Oslo")).toHaveAttribute("aria-busy", "true");
      await act(async () => d.resolve(OK));
      expect(row("Oslo")).not.toHaveAttribute("aria-busy");
    });

    it("when the neighbour shares its sortOrder with another Stop it does not guess either", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(moveStop).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      const ROMA = makeStop({ id: "s-4", name: "Roma", sortOrder: 2 });
      renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, { ...OSLO, sortOrder: 1 }, ROMA]} />);
      await user.click(await menuItem(user, "Roma", /^Move up$/));
      expect(order()).toEqual(["Lyon", "Berlin", "Oslo", "Roma"]);
      expect(row("Roma")).toHaveAttribute("aria-busy", "true");
      await act(async () => d.resolve(OK));
    });

    it("one move at a time: while a move is in flight, Move up / Move down on another Stop is off", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(moveStop).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, OSLO]} />);
      await user.click(await menuItem(user, "Lyon", /^Move down$/));
      expect(row("Oslo")).not.toHaveAttribute("aria-busy");
      const up = await menuItem(user, "Oslo", /^Move up$/);
      expect(up).toHaveAttribute("aria-disabled", "true");
      await user.click(up);
      await user.keyboard("{Escape}");
      expect(moveStop).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(await menuItem(user, "Oslo", /^Move up$/)).not.toHaveAttribute("aria-disabled");
      await user.keyboard("{Escape}");
    });

    it("a rough stop moves past a dated one by swapping places in the plan, as the server does", async () => {
      const d = deferred<typeof OK>();
      vi.mocked(moveStop).mockReturnValueOnce(d.promise);
      const user = userEvent.setup();
      const dated = makeStop({ id: "s-d", name: "Vienna", arriveDate: "2026-12-01", departDate: "2026-12-04", sortOrder: 0 });
      const rough = makeStop({ id: "s-r", name: "Graz", sortOrder: 1 });
      renderPlan(<ItineraryManager {...baseProps} initialStops={[dated, rough]} />);
      await user.click(await menuItem(user, "Graz", /^Move up$/));
      expect(order()).toEqual(["Graz", "Vienna"]);
      await act(async () => d.resolve(OK));
    });
  });

  it("Adjust dates: Save dates spins and cannot be sent twice (F18)", async () => {
    const d = deferred<typeof OK>();
    vi.mocked(setStopDates).mockReturnValueOnce(d.promise);
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
    await user.click(await menuItem(user, "Paris", /^Adjust dates/));
    const dialog = await screen.findByRole("dialog", { name: /Adjust Dates for Paris/ });
    const save = within(dialog).getByRole("button", { name: "Save dates" });
    expect(save).not.toHaveAttribute("aria-busy");
    await user.click(save);
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Save dates" })).toHaveAttribute("aria-busy", "true"));
    expect(within(dialog).getByRole("button", { name: "Save dates" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Save dates" }));
    expect(setStopDates).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(OK));
    expect(screen.queryByRole("dialog", { name: /Adjust Dates for Paris/ })).toBeNull();
  });

  const ROUGH_CH = { id: "ch-1", name: "France", colour: "rose" as const, startDate: null, endDate: null, sortOrder: 0 };

  it("a chapter's Firm up spins and cannot be sent twice (F19)", async () => {
    const d = deferred<typeof OK>();
    vi.mocked(firmUpSegment).mockReturnValueOnce(d.promise as never);
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[makeStop({ id: "s-1", name: "Lyon", chapterId: "ch-1" })]} chapters={[ROUGH_CH]} />);
    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^firm up$/i }));
    await waitFor(() => expect(desktop().getByRole("button", { name: /^firm up$/i })).toHaveAttribute("aria-busy", "true"));
    await user.click(desktop().getByRole("button", { name: /^firm up$/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(firmUpSegment).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(OK));
    expect(desktop().getByRole("button", { name: /^firm up$/i })).not.toHaveAttribute("aria-busy");
  });

  it("removing an empty chapter spins and cannot be sent twice (F21)", async () => {
    const d = deferred<typeof OK>();
    vi.mocked(deleteChapter).mockReturnValueOnce(d.promise);
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[]} chapters={[{ ...ROUGH_CH, id: "ch-empty", name: "Asia" }]} />);
    await user.click(desktop().getByRole("button", { name: "Remove Asia chapter" }));
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(desktop().getByRole("button", { name: "Remove Asia chapter" })).toHaveAttribute("aria-busy", "true"));
    expect(desktop().getByRole("button", { name: "Remove Asia chapter" })).toBeDisabled();
    await user.click(desktop().getByRole("button", { name: "Remove Asia chapter" }));
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(deleteChapter).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(OK));
  });

  describe("things to do: the stop says busy while one is moved or scheduled (F15, F30)", () => {
    const ITEM = { id: "it1", bookingStateSet: false, title: "Louvre", category: "SIGHTSEEING", date: "2026-12-11", startTime: null, endTime: null, stopId: "par" };
    const busyAround = (name: string) => desktop().getByRole("heading", { name }).closest("[aria-busy='true']");

    it("a dropped plan: the stop is busy until the server answers; the plan stays on its old day meanwhile (F15)", async () => {
      const { scheduleItem } = await import("@/server/actions/items");
      const d = deferred<typeof OK>();
      vi.mocked(scheduleItem).mockReturnValueOnce(d.promise as never);
      renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} dayItemsByStopId={new Map([["par", [ITEM]]])} />, ["par"]);
      expect(busyAround("Paris")).toBeNull();
      await act(async () => {
        void dndCapture.onDragEnd!({
          active: { id: "item:it1", data: { current: { type: "item", stopId: "par", date: "2026-12-11", itemId: "it1", title: "Louvre", startTime: null, endTime: null } } },
          over: { id: "slot:par:2026-12-13", data: { current: { type: "slot", stopId: "par", date: "2026-12-13" } } },
        });
      });
      expect(busyAround("Paris")).not.toBeNull();
      expect(busyAround("Rome")).toBeNull();
      expect(desktop().getByRole("region", { name: "FRI 11 DEC" })).toHaveTextContent("Louvre");
      await act(async () => {
        void dndCapture.onDragEnd!({
          active: { id: "item:it1", data: { current: { type: "item", stopId: "par", date: "2026-12-11", itemId: "it1", title: "Louvre", startTime: null, endTime: null } } },
          over: { id: "slot:par:2026-12-14", data: { current: { type: "slot", stopId: "par", date: "2026-12-14" } } },
        });
      });
      expect(scheduleItem).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(busyAround("Paris")).toBeNull();
    });

    it("an idea given a day: the stop is busy until the server answers (F30)", async () => {
      const { scheduleItem } = await import("@/server/actions/items");
      const d = deferred<typeof OK>();
      vi.mocked(scheduleItem).mockReturnValueOnce(d.promise as never);
      const user = userEvent.setup();
      const idea = { id: "idea-1", bookingStateSet: false, title: "Opera", category: "SIGHTSEEING", date: null, startTime: null, endTime: null, stopId: "par" };
      renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} thingsToDoByStopId={new Map([["par", [idea]]])} />, ["par"]);
      await user.click(desktop().getByRole("button", { name: "Open Opera" }));
      await user.click(await screen.findByRole("button", { name: "Pick a day for Opera" }));
      await user.click(await screen.findByRole("menuitem", { name: /Sat 12/ }));
      await waitFor(() => expect(busyAround("Paris")).not.toBeNull());
      await user.click(desktop().getByRole("button", { name: "Open Opera" }));
      await user.click(await screen.findByRole("button", { name: "Pick a day for Opera" }));
      await user.click(await screen.findByRole("menuitem", { name: /Sun 13/ }));
      expect(scheduleItem).toHaveBeenCalledTimes(1);
      await act(async () => d.resolve(OK));
      expect(busyAround("Paris")).toBeNull();
    });
  });
});

describe("the phone Stop row and Stop sheet say when they are busy", () => {
  beforeEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));
  const mobileRow = (id: string) => screen.getByTestId("plan-mobile-list").querySelector(`[data-mobile-stop-id="${id}"]`)!;
  const LYON = makeStop({ id: "s-1", name: "Lyon", sortOrder: 0 });
  const BERLIN = makeStop({ id: "s-2", name: "Berlin", sortOrder: 1 });
  const OSLO = makeStop({ id: "s-3", name: "Oslo", sortOrder: 2 });

  function deferredOk() {
    let resolve!: () => void;
    const promise = new Promise<{ success: true }>((res) => {
      resolve = () => res({ success: true });
    });
    return { promise, resolve };
  }

  it("Pin dates: the Stop's row is busy, the sheet's actions and dates buttons are off, and another Stop's row is untouched", async () => {
    const d = deferredOk();
    vi.mocked(toggleStopPin).mockReturnValueOnce(d.promise);
    navState.search = "stop=par";
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS, ROME]} />);
    expect(mobileRow("par")).not.toHaveAttribute("aria-busy");
    await user.click(screen.getByRole("button", { name: "Actions for Paris" }));
    await user.click(await screen.findByRole("button", { name: /^Pin dates/ }));
    await waitFor(() => expect(mobileRow("par")).toHaveAttribute("aria-busy", "true"));
    expect(mobileRow("rom")).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("dialog", { name: "Paris" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Actions for Paris" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit dates" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Actions for Paris" }));
    expect(screen.queryByRole("group", { name: "Actions 1" })).toBeNull();
    expect(toggleStopPin).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve());
    expect(mobileRow("par")).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("button", { name: "Actions for Paris" })).toBeEnabled();
  });

  it("Move down: the moved Stop's row is busy, the others are not, and the move is sent once", async () => {
    const d = deferredOk();
    vi.mocked(moveStop).mockReturnValueOnce(d.promise);
    navState.search = "stop=s-1";
    const user = userEvent.setup();
    renderPlan(<ItineraryManager {...baseProps} initialStops={[LYON, BERLIN, OSLO]} />);
    await user.click(screen.getByRole("button", { name: "Actions for Lyon" }));
    await user.click(await screen.findByRole("button", { name: /^Move down$/ }));
    await waitFor(() => expect(mobileRow("s-1")).toHaveAttribute("aria-busy", "true"));
    expect(mobileRow("s-2")).not.toHaveAttribute("aria-busy");
    expect(mobileRow("s-3")).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("button", { name: "Actions for Lyon" })).toBeDisabled();
    expect(moveStop).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve());
    expect(mobileRow("s-1")).not.toHaveAttribute("aria-busy");
  });
});

describe("a thing to do with a file attached", () => {
  const item = (id: string, title: string, photoUrl: string | null = null) => ({
    id, title, bookingStateSet: false, category: "SIGHTSEEING", date: "2026-12-11", startTime: "10:00", stopId: "par", photoUrl,
  });
  const file = (id: string) => ({ id, filename: `${id}.pdf`, title: null, mime: "application/pdf", size: 10, url: `/api/attachments/${id}`, uploadedById: "u1", createdAt: new Date() });

  it("shows the paperclip for a real file, not for an Item's photo alone", () => {
    const withFile = item("i-file", "Louvre");
    const photoOnly = item("i-photo", "Orsay", "/api/attachments/ph1");
    const photoAndFile = item("i-both", "Rodin", "/api/attachments/ph2");
    renderPlan(
      <ItineraryManager
        {...baseProps}
        initialStops={[PARIS]}
        dayItemsByStopId={new Map([["par", [withFile, photoOnly, photoAndFile]]])}
        attachmentsByItemId={new Map([
          ["i-file", [file("f1")]],
          ["i-photo", [file("ph1")]],
          ["i-both", [file("ph2"), file("f2")]],
        ])}
      />,
      ["par"],
    );
    const rowOf = (title: string) => desktop().getByRole("button", { name: `Edit ${title}` }).closest("[data-row]") as HTMLElement;
    expect(within(rowOf("Louvre")).getByText("File attached")).toBeInTheDocument();
    expect(within(rowOf("Orsay")).queryByText("File attached")).toBeNull();
    expect(within(rowOf("Rodin")).getByText("File attached")).toBeInTheDocument();
  });
});

describe("a Transport of one booking", () => {
  it("shows the paperclip when only its booking partner has a file, and its sheet lists that file on the partner with no delete", async () => {
    const user = userEvent.setup();
    const stopA = makeStop({ id: "s-a", name: "Sydney", sortOrder: 0 });
    const stopB = makeStop({ id: "s-b", name: "Paris", sortOrder: 1 });
    const leg: ItineraryTransport = {
      id: "tr-1", bookingStateSet: false, mode: "FLIGHT", fromStopId: "s-a", toStopId: "s-b", depIsHome: false, arrIsHome: false,
      depPlace: "Sydney", arrPlace: "Paris", depAt: null, arrAt: null, reference: null, notes: null, sortOrder: 0, costs: [],
    };
    const eticket = { id: "f1", filename: "eticket.pdf", title: null, mime: "application/pdf", size: 10, url: "/api/attachments/f1", uploadedById: "u1", createdAt: new Date(), filedOn: "SIN → CDG" };
    renderPlan(
      <ItineraryManager {...baseProps} initialStops={[stopA, stopB]} initialTransports={[leg]} partnerFilesByTransportId={new Map([["tr-1", [eticket]]])} />,
    );
    const pill = desktop().getByRole("button", { name: /^Flight from Sydney to Paris.*File attached\.$/ });
    await user.click(pill);
    const link = await screen.findByRole("link", { name: "eticket.pdf on SIN → CDG" });
    expect(link).toHaveAttribute("href", "/api/attachments/f1");
    expect(screen.queryByRole("button", { name: "Delete eticket.pdf" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rename eticket.pdf" })).toBeNull();
  });
});

describe("Adjust dates: closing with changes", () => {
  async function openAdjust(user: ReturnType<typeof userEvent.setup>) {
    renderPlan(<ItineraryManager {...baseProps} initialStops={[PARIS]} />);
    await user.click(desktop().getByRole("button", { name: "More actions for Paris" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Adjust dates/ }));
    return screen.findByRole("dialog", { name: /Adjust Dates for Paris/ });
  }

  it("closes on Escape with no prompt when nothing was touched", async () => {
    const user = userEvent.setup();
    await openAdjust(user);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Adjust Dates for Paris/ })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once a date has changed", async () => {
    const user = userEvent.setup();
    const dialog = await openAdjust(user);
    fireEvent.change(within(dialog).getByLabelText(/Arrive/), { target: { value: "2026-12-11" } });
    await user.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /Adjust Dates for Paris/ })).toBeInTheDocument();
  });

  it("Cancel closes without asking even with a change", async () => {
    const user = userEvent.setup();
    const dialog = await openAdjust(user);
    fireEvent.change(within(dialog).getByLabelText(/Arrive/), { target: { value: "2026-12-11" } });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Adjust Dates for Paris/ })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});

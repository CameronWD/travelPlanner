import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/server/actions/checklists", () => ({
  addChecklistItem: vi.fn().mockResolvedValue({ success: true }),
  updateChecklistItem: vi.fn().mockResolvedValue({ success: true }),
  toggleChecklistItem: vi.fn().mockResolvedValue({ success: true }),
  deleteChecklistItem: vi.fn().mockResolvedValue({ success: true }),
  reorderChecklistItem: vi.fn().mockResolvedValue({ success: true }),
  setBuyState: vi.fn().mockResolvedValue({ success: true }),
  movePackingItem: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/components/ui/use-toast", () => ({ toast: vi.fn() }));
import { toast } from "@/components/ui/use-toast";
import { act } from "react";
import {
  toggleChecklistItem,
  addChecklistItem,
  deleteChecklistItem,
  setBuyState,
  updateChecklistItem,
  reorderChecklistItem,
  movePackingItem,
} from "@/server/actions/checklists";
import { OFFLINE_MESSAGE } from "@/components/ui/failure-message";

function goOffline() {
  Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
}
afterEach(() => {
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

// Fixed "today" for deterministic due-date tests.
const FIXED_TODAY = "2026-07-14";
vi.mock("@/lib/dates", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/dates")>();
  return { ...real, todayISO: () => FIXED_TODAY, todayLocalISO: () => FIXED_TODAY };
});

import { setMatchMedia } from "@/test/setup";
import { Checklist } from "./checklist";
import type { ChecklistItemRow } from "./checklist";

const seedItems: ChecklistItemRow[] = [
  {
    id: "item-1",
    kind: "PRETRIP",
    text: "Book airport taxi",
    done: false,
    dueDate: null,
    sortOrder: 0,
    assignedTo: null,
    buy: null,
  },
  {
    id: "item-2",
    kind: "PRETRIP",
    text: "Print boarding pass",
    done: true,
    dueDate: null,
    sortOrder: 1,
    assignedTo: null,
    buy: null,
  },
];

describe("Checklist", () => {
  beforeEach(() => vi.clearAllMocks());

  it("clicking an unchecked item's checkbox calls toggleChecklistItem with its id and true", async () => {
    const user = userEvent.setup();
    render(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={seedItems}
        showDueDate={false}
        showAssignee={false}
      />,
    );

    // Click the first (unchecked) item's checkbox — the Checkbox primitive is
    // named by the item text (was an icon button named "Mark complete").
    await user.click(screen.getByRole("checkbox", { name: "Book airport taxi" }));

    expect(toggleChecklistItem).toHaveBeenCalledWith("item-1", true);
  });

  it("adding an item via the input calls addChecklistItem with the typed text and kind", async () => {
    const user = userEvent.setup();
    render(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={seedItems}
        showDueDate={false}
        showAssignee={false}
      />,
    );

    // Type into the new item input and submit
    const input = screen.getByPlaceholderText(/book airport taxi/i);
    await user.type(input, "Pack passport");
    await user.click(screen.getByRole("button", { name: /add/i }));

    expect(addChecklistItem).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({
        text: "Pack passport",
        kind: "PRETRIP",
      }),
    );
  });

  it("delete shows a confirmation dialog naming the item and fires only after confirming", async () => {
    const user = userEvent.setup();
    render(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={seedItems}
        showDueDate={false}
        showAssignee={false}
      />,
    );

    // Hover to reveal actions then click delete on first item
    const deleteButtons = screen.getAllByRole("button", { name: /delete item/i });
    await user.click(deleteButtons[0]);

    // Dialog title should appear with the item text
    expect(
      await screen.findByRole("heading", { name: /Delete “Book airport taxi”\?/i }),
    ).toBeInTheDocument();

    // deleteChecklistItem must NOT have been called yet
    expect(deleteChecklistItem).not.toHaveBeenCalled();

    // Confirm deletion
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteChecklistItem).toHaveBeenCalledWith("item-1");
  });

  it("delete does NOT fire when the dialog is cancelled", async () => {
    const user = userEvent.setup();
    render(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={seedItems}
        showDueDate={false}
        showAssignee={false}
      />,
    );

    const deleteButtons = screen.getAllByRole("button", { name: /delete item/i });
    await user.click(deleteButtons[0]);
    await screen.findByRole("heading", { name: /Delete “Book airport taxi”\?/i });

    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(deleteChecklistItem).not.toHaveBeenCalled();
  });

  it("due badge shows humanized label: Overdue for past date, Due soon for near-future date", () => {
    // FIXED_TODAY = "2026-07-14"
    // Overdue: clearly in the past
    const overdueItem: ChecklistItemRow = {
      id: "item-overdue",
      kind: "PRETRIP",
      text: "Overdue task",
      done: false,
      dueDate: "2026-07-01", // 13 days before FIXED_TODAY → overdue
      sortOrder: 0,
      assignedTo: null,
      buy: null,
    };
    // Soon: 3 days ahead → within 7-day window
    const soonItem: ChecklistItemRow = {
      id: "item-soon",
      kind: "PRETRIP",
      text: "Soon task",
      done: false,
      dueDate: "2026-07-17", // 3 days after FIXED_TODAY → "due soon"
      sortOrder: 1,
      assignedTo: null,
      buy: null,
    };

    const { rerender } = render(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={[overdueItem]}
        showDueDate={true}
        showAssignee={false}
      />,
    );
    // Should contain "Overdue" prefix in the badge
    expect(screen.getAllByText(/Overdue/)[0]).toBeInTheDocument();

    rerender(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={[soonItem]}
        showDueDate={true}
        showAssignee={false}
      />,
    );
    // Should contain "Due soon" prefix in the badge
    expect(screen.getAllByText(/Due soon/)[0]).toBeInTheDocument();
  });

  // ── Playground kit restyle (Task 14) ──────────────────────────────────────

  it("each item is a Checkbox primitive labelled by its text, checked when done", () => {
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate={false} showAssignee={false} />,
    );
    const todo = screen.getByRole("checkbox", { name: "Book airport taxi" });
    const done = screen.getByRole("checkbox", { name: "Print boarding pass" });
    expect(todo).not.toBeChecked();
    expect(done).toBeChecked();
    // Native input inside a label: the whole ≥44px label row is the hit area.
    expect(todo.closest("label")).toHaveClass("min-h-11");
    // No legacy icon-button toggles remain.
    expect(screen.queryByRole("button", { name: /mark (in)?complete/i })).toBeNull();
  });

  it("toggling a done item calls toggleChecklistItem with false", async () => {
    const user = userEvent.setup();
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate={false} showAssignee={false} />,
    );
    await user.click(screen.getByRole("checkbox", { name: "Print boarding pass" }));
    expect(toggleChecklistItem).toHaveBeenCalledWith("item-2", false);
  });

  it("items sit in one kit Card (2px border, hard shadow) with soft row rules", () => {
    const { container } = render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate={false} showAssignee={false} />,
    );
    const card = container.querySelector('[data-slot="checklist-card"]');
    expect(card).not.toBeNull();
    expect(card).toHaveClass("border-2", "shadow-hard-2");
    expect(card!.querySelectorAll("li")).toHaveLength(2);
    // Kit "N of M done" muted count + ProgressBar primitive in the teal accent.
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "1 of 2 done" });
    expect(bar).toHaveClass("border-2");
    expect(bar.firstElementChild).toHaveClass("bg-teal");
  });

  it("icon-only row actions have accessible names and ≥44px touch targets", () => {
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />,
    );
    for (const name of ["Move up", "Move down", "Edit Item", "Delete Item"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn.className).toMatch(/before:-inset-1\.5/);
    }
  });

  it("row actions are full-size targets on a coarse phone", () => {
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />,
    );
    expect(screen.getByRole("button", { name: "Move up" })).toHaveClass("pointer-coarse:max-sm:size-11");
    expect(screen.getByRole("button", { name: "Edit Item" }).parentElement?.className).toContain("pointer-coarse:max-sm:gap-2");
  });

  // Task 2 (one TravellerAvatar everywhere): the assignee's Display name —
  // not just their provider name — must show here too (the avatar's title).
  it("titles the assignee avatar with their Display name, not just their provider name", () => {
    const assignedItem: ChecklistItemRow = {
      ...seedItems[0],
      assignedTo: { id: "u1", name: "Cameron Williams", image: null, displayName: "Cam" },
    };
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={[assignedItem]} showDueDate={false} showAssignee />,
    );
    expect(screen.getByTitle("Cam")).toBeInTheDocument();
    expect(screen.queryByTitle("Cameron Williams")).not.toBeInTheDocument();
  });

  // Renders the assignee's uploaded Profile photo, not just initials.
  it("renders the assignee's uploaded Profile photo, not just initials", async () => {
    const assignedItem: ChecklistItemRow = {
      ...seedItems[0],
      assignedTo: {
        id: "u1",
        name: "Cam",
        image: null,
        photoKey: "users/u1/photo.png",
        photoUpdatedAt: new Date("2026-01-01T00:00:00Z"),
      },
    };
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={[assignedItem]} showDueDate={false} showAssignee />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("src")).toMatch(/^\/api\/avatars\/u1/);
  });

  it("empty list uses EmptyState (kit punctuation, teal tile) above the add form", () => {
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={[]} showDueDate={false} showAssignee={false} />,
    );
    expect(screen.getByRole("heading", { name: "No pre-trip tasks yet" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/book airport taxi/i)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("heading", { name: "No pre-trip tasks yet" }).closest("[class*='border-0']")).not.toBeNull();
  });

  // Task 11 (LA-017): the Checklists page now also embeds this quick-add form
  // inside a companion-column grid card, which is always narrower than a full
  // page column. A viewport-based `sm:flex-row` doesn't know that — it rowed
  // up and overlapped its own fields whenever the *form's* width, not the
  // viewport's, was the narrow one. It must react to its own rendered width.
  it("the quick-add form sizes its row layout off its own width, not the viewport", () => {
    render(
      <Checklist
        tripId="trip-1"
        kind="PRETRIP"
        items={[]}
        members={[{ id: "u1", name: "You", image: null }]}
        showDueDate
        showAssignee
      />,
    );
    const form = screen.getByRole("form", { name: "Add a pre-trip task" });
    expect(form.className).not.toMatch(/(^|\s)sm:flex-row/);
    expect(form.className).toContain("@min-[700px]:flex-row");
    expect(form.parentElement).toHaveClass("@container");
  });

  // ── Shopping list (Task 13, spec §G) ──────────────────────────────────────

  it("a PACKING row shows a 'Need to buy' button that calls setBuyState with NEEDED", async () => {
    const user = userEvent.setup();
    const packingItem: ChecklistItemRow = {
      id: "pack-1",
      kind: "PACKING",
      text: "Sunscreen",
      done: false,
      dueDate: null,
      sortOrder: 0,
      assignedTo: null,
      buy: null,
    };
    render(
      <Checklist tripId="trip-1" kind="PACKING" items={[packingItem]} showDueDate={false} showAssignee={false} />,
    );
    const button = screen.getByRole("button", { name: /need to buy/i });
    await user.click(button);
    expect(setBuyState).toHaveBeenCalledWith("pack-1", "NEEDED");
  });

  it("a PACKING row with buy: BOUGHT shows the text 'Bought'", () => {
    const boughtItem: ChecklistItemRow = {
      id: "pack-2",
      kind: "PACKING",
      text: "Adapter",
      done: false,
      dueDate: null,
      sortOrder: 0,
      assignedTo: null,
      buy: "BOUGHT",
    };
    render(
      <Checklist tripId="trip-1" kind="PACKING" items={[boughtItem]} showDueDate={false} showAssignee={false} />,
    );
    expect(screen.getByText("Bought")).toBeInTheDocument();
    // The badge already shows the state — the button to flag it would be
    // redundant (and clicking it again makes no sense once it's bought).
    expect(screen.queryByRole("button", { name: /need to buy/i })).toBeNull();
  });

  it("a PACKING row with buy: NEEDED shows the text 'To buy'", () => {
    const neededItem: ChecklistItemRow = {
      id: "pack-3",
      kind: "PACKING",
      text: "Jacket",
      done: false,
      dueDate: null,
      sortOrder: 0,
      assignedTo: null,
      buy: "NEEDED",
    };
    render(
      <Checklist tripId="trip-1" kind="PACKING" items={[neededItem]} showDueDate={false} showAssignee={false} />,
    );
    expect(screen.getByText("To buy")).toBeInTheDocument();
    // Same as BOUGHT: once buy is set, the "To buy" badge is the only signal
    // — the "Need to buy" button hides rather than duplicating it.
    expect(screen.queryByRole("button", { name: /need to buy/i })).toBeNull();
  });

  it("PRETRIP rows show no 'Need to buy' button", () => {
    render(
      <Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate={false} showAssignee={false} />,
    );
    expect(screen.queryByRole("button", { name: /need to buy/i })).toBeNull();
  });

  it("ticks at once, and rolls back with a toast when the server refuses (spec 2026-10-06 §W)", async () => {
    let resolve!: (v: unknown) => void;
    vi.mocked(toggleChecklistItem).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    const user = userEvent.setup();
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate={false} showAssignee={false} />);
    const box = screen.getByRole("checkbox", { name: "Book airport taxi" });
    await user.click(box);
    expect(box).toBeChecked();
    await act(async () => resolve({ success: false, errors: { _: ["Couldn't update that item."] } }));
    expect(box).not.toBeChecked();
    expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: "Couldn't update that item." });
  });
});

describe("Checklist feedback (shift check)", () => {
  beforeEach(() => vi.clearAllMocks());

  const packing = (id: string, text: string, sortOrder: number): ChecklistItemRow => ({
    id,
    kind: "PACKING",
    text,
    done: false,
    dueDate: null,
    sortOrder,
    assignedTo: null,
    buy: null,
  });
  const pending = <T,>(fn: unknown) => {
    let resolve!: (v: unknown) => void;
    vi.mocked(fn as () => Promise<T>).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    return (v: unknown) => act(async () => resolve(v));
  };

  it("Need to buy shows the To buy badge at once and goes back with the server's message when refused", async () => {
    const settle = pending(setBuyState);
    const user = userEvent.setup();
    render(<Checklist tripId="t" kind="PACKING" items={[packing("p1", "Sunscreen", 0)]} showDueDate={false} showAssignee={false} />);
    await user.click(screen.getByRole("button", { name: "Need to buy" }));
    expect(screen.getByText("To buy")).toBeInTheDocument();
    await settle({ success: false, errors: { _: ["Not yours."] } });
    expect(screen.queryByText("To buy")).toBeNull();
    expect(screen.getByRole("button", { name: "Need to buy" })).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: "Not yours." });
  });

  it("Need to buy goes back and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(setBuyState).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<Checklist tripId="t" kind="PACKING" items={[packing("p1", "Sunscreen", 0)]} showDueDate={false} showAssignee={false} />);
    goOffline();
    await user.click(screen.getByRole("button", { name: "Need to buy" }));
    expect(await screen.findByRole("button", { name: "Need to buy" })).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: OFFLINE_MESSAGE });
  });

  it("Move down swaps the two rows at once and swaps them back when refused", async () => {
    const settle = pending(reorderChecklistItem);
    const user = userEvent.setup();
    const items = [packing("p1", "Sunscreen", 0), packing("p2", "Adapter", 1)];
    render(<Checklist tripId="t" kind="PACKING" items={items} showDueDate={false} showAssignee={false} />);
    const order = () => screen.getAllByRole("checkbox").map((c) => c.closest("li")?.textContent);
    expect(order()[0]).toContain("Sunscreen");
    await user.click(screen.getAllByRole("button", { name: "Move down" })[0]);
    expect(order()[0]).toContain("Adapter");
    expect(reorderChecklistItem).toHaveBeenCalledWith("p1", "down");
    await settle({ success: false, errors: { _: ["Not yours."] } });
    expect(order()[0]).toContain("Sunscreen");
    expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: "Not yours." });
  });

  it("Move to another list says it is working and ignores a second pick", async () => {
    const settle = pending(movePackingItem);
    const user = userEvent.setup();
    render(
      <Checklist
        tripId="t"
        kind="PACKING"
        items={[{ ...packing("p1", "Sunscreen", 0), ownerId: "u1" }]}
        showDueDate={false}
        showAssignee={false}
        moveTargets={[{ to: "SHARED", label: "Move to Shared" }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Move Sunscreen" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move to Shared" }));
    const trigger = screen.getByRole("button", { name: "Move Sunscreen" });
    expect(trigger).toHaveAttribute("aria-busy", "true");
    expect(trigger).toBeDisabled();
    await settle({ success: true });
    expect(movePackingItem).toHaveBeenCalledTimes(1);
  });

  it("on a phone the Move to another list menu is a sheet and a pick moves the item", async () => {
    const desktop = window.matchMedia;
    onTestFinished(() => {
      window.matchMedia = desktop;
    });
    setMatchMedia((q) => q === "(min-width: 640px)");
    const user = userEvent.setup();
    render(
      <Checklist
        tripId="t"
        kind="PACKING"
        items={[{ ...packing("p1", "Sunscreen", 0), ownerId: "u1" }]}
        showDueDate={false}
        showAssignee={false}
        moveTargets={[{ to: "SHARED", label: "Move to Shared" }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Move Sunscreen" }));
    expect(screen.getByRole("dialog", { name: "Move to list" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Move to Shared" }));
    expect(movePackingItem).toHaveBeenCalledTimes(1);
  });

  it("delete says it is working on its button while the delete runs, and a second click does nothing", async () => {
    const settle = pending(deleteChecklistItem);
    const user = userEvent.setup();
    render(<Checklist tripId="t" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />);
    await user.click(screen.getByRole("button", { name: "Delete Item" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const del = screen.getByRole("button", { name: "Delete Item" });
    expect(del).toHaveAttribute("aria-busy", "true");
    expect(del).toBeDisabled();
    await user.click(del);
    expect(deleteChecklistItem).toHaveBeenCalledTimes(1);
    await settle({ success: true });
  });
});

describe("Checklist offline (trip-proofing B4)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("add keeps the typed text and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(addChecklistItem).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate={false} showAssignee={false} />);
    const input = screen.getByPlaceholderText(/book airport taxi/i);
    await user.type(input, "Pack passport");
    goOffline();
    await user.click(screen.getByRole("button", { name: /add/i }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(input).toHaveValue("Pack passport");
  });

  it("edit keeps the dialog and typed text and says why when the save rejects offline", async () => {
    const user = userEvent.setup();
    vi.mocked(updateChecklistItem).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />);
    await user.click(screen.getByRole("button", { name: "Edit Item" }));
    const input = screen.getByRole("textbox", { name: /^text/i });
    await user.clear(input);
    await user.type(input, "Book a later taxi");
    goOffline();
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText(OFFLINE_MESSAGE)).toBeInTheDocument();
    expect(input).toHaveValue("Book a later taxi");
  });

  it("the edit dialog's text field is a growing textarea, and Enter in it saves", async () => {
    const user = userEvent.setup();
    vi.mocked(updateChecklistItem).mockResolvedValueOnce({ success: true } as never);
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />);
    await user.click(screen.getByRole("button", { name: "Edit Item" }));
    expect(screen.getByRole("heading", { name: "Edit Item" })).toBeInTheDocument();
    const input = screen.getByRole("textbox", { name: /^text/i });
    expect(input.tagName).toBe("TEXTAREA");
    await user.clear(input);
    await user.type(input, "Book a later taxi{Enter}");
    await waitFor(() => expect(updateChecklistItem).toHaveBeenCalledWith(seedItems[0].id, expect.objectContaining({ text: "Book a later taxi" })));
  });
});

describe("Checklist row on a coarse-pointer phone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMatchMedia((q) => q === "(pointer: coarse) and (max-width: 639px)");
  });
  afterEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));

  function renderRows() {
    return render(<Checklist tripId="trip-1" kind="PRETRIP" items={seedItems} showDueDate showAssignee members={[]} />);
  }

  it("one More button replaces Move up, Move down, Edit and Delete", () => {
    renderRows();
    expect(screen.getAllByRole("button", { name: "More" })).toHaveLength(2);
    for (const name of ["Move up", "Move down", "Edit Item", "Delete Item"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("each sheet row calls its handler", async () => {
    const user = userEvent.setup();
    renderRows();
    await user.click(screen.getAllByRole("button", { name: "More" })[1]);
    await user.click(await screen.findByRole("button", { name: "Move up" }));
    await waitFor(() => expect(reorderChecklistItem).toHaveBeenCalledWith("item-2", "up"));

    await user.click(screen.getAllByRole("button", { name: "More" })[0]);
    await user.click(await screen.findByRole("button", { name: "Move down" }));
    await waitFor(() => expect(reorderChecklistItem).toHaveBeenCalledWith("item-1", "down"));

    await user.click(screen.getAllByRole("button", { name: "More" })[0]);
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("the More button sits at the end of the row's first line, not on a line of its own", () => {
    renderRows();
    const actions = screen.getAllByRole("button", { name: "More" })[0].parentElement!;
    expect(actions.className).not.toContain("basis-full");
    expect(actions.className).toContain("pointer-coarse:max-sm:self-start");
  });

  it("focus goes back to More when the sheet is dismissed, and when the Edit form it opened closes", async () => {
    const user = userEvent.setup();
    renderRows();
    const more = screen.getAllByRole("button", { name: "More" })[0];
    await user.click(more);
    await screen.findByRole("button", { name: "Edit" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(more));

    await user.click(more);
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(more));
  });

  it("Delete in the sheet asks to confirm, then deletes", async () => {
    const user = userEvent.setup();
    renderRows();
    await user.click(screen.getAllByRole("button", { name: "More" })[0]);
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteChecklistItem).toHaveBeenCalledWith("item-1"));
  });
});

describe("Checklist edit dialog on a phone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMatchMedia(false);
  });
  afterEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));

  it("opening Edit leaves focus in the row's text box", async () => {
    const user = userEvent.setup();
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />);
    await user.click(screen.getByRole("button", { name: "Edit Item" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit Item" });
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: /text/i })).toHaveFocus());
  });
});

describe("Checklist edit dialog: closing with changes", () => {
  beforeEach(() => vi.clearAllMocks());

  async function openEdit(user: ReturnType<typeof userEvent.setup>) {
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={[seedItems[0]]} showDueDate={false} showAssignee={false} />);
    await user.click(screen.getByRole("button", { name: "Edit Item" }));
    return screen.findByRole("dialog", { name: "Edit Item" });
  }

  it("closes on Escape with no prompt when nothing was touched", async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Item" })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once the text has changed", async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await user.type(screen.getByRole("textbox", { name: /^text/i }), "x");
    await user.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Edit Item" })).toBeInTheDocument();
  });

  it("Cancel closes without asking even with a change", async () => {
    const user = userEvent.setup();
    await openEdit(user);
    await user.type(screen.getByRole("textbox", { name: /^text/i }), "x");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit Item" })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});

describe("Checklist assignee filter", () => {
  beforeEach(() => vi.clearAllMocks());

  const cam = { id: "u1", name: "Cam", image: null };
  const xanthia = { id: "u2", name: "Xanthia", image: null };
  const people = [cam, xanthia];
  const row = (id: string, text: string, assignedTo: typeof cam | null, done = false): ChecklistItemRow => ({
    id,
    kind: "PRETRIP",
    text,
    done,
    dueDate: null,
    sortOrder: 0,
    assignedTo,
    buy: null,
  });
  const mixed = [
    row("a", "Book taxi", cam),
    row("b", "Buy insurance", xanthia),
    row("c", "Print passes", null),
    row("d", "Renew passport", xanthia, true),
  ];
  const filterGroup = () => screen.queryByRole("group", { name: "Filter by who it's assigned to" });
  const renderList = (items: ChecklistItemRow[], members = people) =>
    render(<Checklist tripId="trip-1" kind="PRETRIP" items={items} members={members} showDueDate={false} showAssignee />);

  it("shows assignee filter chips only when a Pre-trip item is assigned and there are two Travellers", () => {
    const one = renderList(mixed, [cam]);
    expect(filterGroup()).not.toBeInTheDocument();
    one.unmount();

    const none = renderList([row("c", "Print passes", null)]);
    expect(filterGroup()).not.toBeInTheDocument();
    none.unmount();

    renderList(mixed);
    const group = filterGroup()!;
    expect(group).toBeInTheDocument();
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["All", "Cam", "Xanthia", "Anyone"]);
  });

  it("filtering by a Traveller shows only their items and counts only them", async () => {
    const user = userEvent.setup();
    renderList(mixed);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Xanthia" }));
    expect(screen.getByText("Buy insurance")).toBeInTheDocument();
    expect(screen.getByText("Renew passport")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Book taxi")).not.toBeInTheDocument());
    expect(screen.queryByText("Print passes")).not.toBeInTheDocument();
    expect(screen.getAllByText("1 of 2 done").length).toBeGreaterThan(0);
    expect(within(filterGroup()!).getByRole("button", { name: "Xanthia" })).toHaveAttribute("aria-pressed", "true");
  });

  it("Anyone shows only unassigned items", async () => {
    const user = userEvent.setup();
    renderList(mixed);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Anyone" }));
    expect(screen.getByText("Print passes")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Book taxi")).not.toBeInTheDocument());
    expect(screen.queryByText("Buy insurance")).not.toBeInTheDocument();
  });

  it("reorder controls are hidden while filtered", async () => {
    const user = userEvent.setup();
    renderList(mixed);
    expect(screen.getAllByRole("button", { name: "Move up" }).length).toBeGreaterThan(0);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Xanthia" }));
    await waitFor(() => expect(screen.queryAllByRole("button", { name: "Move up" })).toHaveLength(0));
    expect(screen.queryAllByRole("button", { name: "Move down" })).toHaveLength(0);
    await user.click(within(filterGroup()!).getByRole("button", { name: "All" }));
    expect(screen.getAllByRole("button", { name: "Move up" }).length).toBeGreaterThan(0);
  });

  it("adding while filtered by a Traveller defaults the assignee to them", async () => {
    const user = userEvent.setup();
    renderList(mixed);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Xanthia" }));
    await user.type(screen.getByPlaceholderText(/book airport taxi/i), "Pack charger");
    await user.click(screen.getByRole("button", { name: /add/i }));
    expect(addChecklistItem).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ text: "Pack charger", assignedToId: "u2" }),
    );
  });

  it("a second add while filtered by a Traveller keeps them as the assignee", async () => {
    const user = userEvent.setup();
    renderList(mixed);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Xanthia" }));
    for (const text of ["Pack charger", "Buy adapter"]) {
      await user.type(screen.getByPlaceholderText(/book airport taxi/i), text);
      await user.click(screen.getByRole("button", { name: /add/i }));
      await waitFor(() =>
        expect(addChecklistItem).toHaveBeenCalledWith("trip-1", expect.objectContaining({ text })),
      );
    }
    expect(addChecklistItem).toHaveBeenNthCalledWith(1, "trip-1", expect.objectContaining({ assignedToId: "u2" }));
    expect(addChecklistItem).toHaveBeenNthCalledWith(2, "trip-1", expect.objectContaining({ assignedToId: "u2" }));
  });

  it("a filter matching nothing says so", async () => {
    const user = userEvent.setup();
    renderList([row("a", "Book taxi", cam), row("b", "Buy insurance", xanthia)]);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Anyone" }));
    expect(screen.getByText("Nothing for Anyone")).toBeInTheDocument();
    expect(screen.queryByText(/of \d+ done/)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(/book airport taxi/i)).toBeInTheDocument();
  });

  it("the filter falls back to All when no item is assigned any more", async () => {
    const user = userEvent.setup();
    const { rerender } = renderList(mixed);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Xanthia" }));
    const unassigned = mixed.map((i) => ({ ...i, assignedTo: null }));
    rerender(
      <Checklist tripId="trip-1" kind="PRETRIP" items={unassigned} members={people} showDueDate={false} showAssignee />,
    );
    expect(filterGroup()).not.toBeInTheDocument();
    expect(screen.getByText("Book taxi")).toBeInTheDocument();
    expect(screen.getByText("Print passes")).toBeInTheDocument();
  });

  it("ticking while filtered keeps the row and moves the progress", async () => {
    const user = userEvent.setup();
    vi.mocked(toggleChecklistItem).mockImplementationOnce(() => new Promise(() => {}) as never);
    renderList(mixed);
    await user.click(within(filterGroup()!).getByRole("button", { name: "Xanthia" }));
    await user.click(screen.getByRole("checkbox", { name: "Buy insurance" }));
    expect(toggleChecklistItem).toHaveBeenCalledWith("b", true);
    expect(screen.getByText("Buy insurance")).toBeInTheDocument();
    expect(screen.getAllByText("2 of 2 done").length).toBeGreaterThan(0);
  });
});

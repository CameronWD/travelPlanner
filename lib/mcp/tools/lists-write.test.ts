import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";

const {
  addReminder,
  updateReminder,
  deleteReminder,
  addChecklistItem,
  updateChecklistItem,
  toggleChecklistItem,
  setBuyState,
  deleteChecklistItem,
  reorderChecklistItem,
  saveAsTemplate,
  applyTemplate,
  requireTripAccess,
  reminderFindUnique,
  stopFindUnique,
  itemFindUnique,
  transportFindUnique,
  tripFindUnique,
  createFeedbackNote,
  readReminderItem,
  loadChecklistItemForMcp,
  loadChecklistOfItemForMcp,
  readChecklist,
  listTemplates,
  loadPackingViewer,
} = vi.hoisted(() => ({
  addReminder: vi.fn(),
  updateReminder: vi.fn(),
  deleteReminder: vi.fn(),
  addChecklistItem: vi.fn(),
  updateChecklistItem: vi.fn(),
  toggleChecklistItem: vi.fn(),
  setBuyState: vi.fn(),
  deleteChecklistItem: vi.fn(),
  reorderChecklistItem: vi.fn(),
  saveAsTemplate: vi.fn(),
  applyTemplate: vi.fn(),
  requireTripAccess: vi.fn(),
  reminderFindUnique: vi.fn(),
  stopFindUnique: vi.fn(),
  itemFindUnique: vi.fn(),
  transportFindUnique: vi.fn(),
  tripFindUnique: vi.fn(),
  createFeedbackNote: vi.fn(),
  readReminderItem: vi.fn(),
  loadChecklistItemForMcp: vi.fn(),
  loadChecklistOfItemForMcp: vi.fn(),
  readChecklist: vi.fn(),
  listTemplates: vi.fn(),
  loadPackingViewer: vi.fn(),
}));
vi.mock("@/lib/packing-viewer", () => ({ loadPackingViewer }));

vi.mock("@/server/actions/reminders", () => ({ addReminder, updateReminder, deleteReminder }));
vi.mock("@/server/actions/checklists", () => ({
  addChecklistItem,
  updateChecklistItem,
  toggleChecklistItem,
  setBuyState,
  deleteChecklistItem,
  reorderChecklistItem,
  saveAsTemplate,
  applyTemplate,
  listTemplates,
}));
vi.mock("@/lib/reminder-reads", () => ({ readReminderItem, listRemindersForTrip: vi.fn() }));
vi.mock("../reads/lists", () => ({ loadChecklistItemForMcp, loadChecklistOfItemForMcp, readChecklist }));
vi.mock("@/server/actions/feedback", () => ({ createFeedbackNote }));
vi.mock("@/lib/error-sink", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    reminder: { findUnique: reminderFindUnique },
    stop: { findUnique: stopFindUnique },
    item: { findUnique: itemFindUnique },
    transport: { findUnique: transportFindUnique },
    trip: { findUnique: tripFindUnique },
  },
}));
// The rest of the server (reads.ts, trips-read.ts, trips-stops-write.ts,
// plan-write.ts, bookings-write.ts) touches these only when their own
// tools are *called*; stubbing keeps buildMcpServer's full registration
// side-effect-free here without reproducing every property.
//
// requireRealPlanRow (lib/mcp/real-plan.ts) is now a thin wrapper over
// requireRowAccess (lib/guards.ts, card C); this mock stands in for that
// guard exactly as the pre-Task-5 real-plan.ts used to do it directly —
// same db.stop.findUnique call shape (so every existing assertion on it
// keeps working unchanged), same requireTripAccess, and the real (unmocked)
// requireOutsideSurprise so a Surprise-carrying row would still be refused
// (no test here exercises that, but it stays faithful to production).
const requireRowAccessMock = vi.hoisted(() =>
  vi.fn(async (kind: string, id: string) => {
    const args = { where: { id, forkId: null }, select: { tripId: true } };
    const finder = ({ stop: stopFindUnique, item: itemFindUnique, transport: transportFindUnique } as Record<string, typeof stopFindUnique>)[kind];
    const row = finder ? await finder(args) : null;
    if (!row) {
      const { notFound } = await import("next/navigation");
      notFound();
    }
    const { user, membership } = await requireTripAccess((row as { tripId: string }).tripId);
    let surpriseOf = null;
    if (kind === "stop") {
      const { requireOutsideSurprise } = await import("@/lib/surprise-guard");
      surpriseOf = await requireOutsideSurprise(user.id, { stopId: id });
    }
    return { row, user, membership, surpriseOf };
  }),
);
vi.mock("@/lib/guards", () => ({
  requireTripAccess,
  requireUser: vi.fn(),
  isTripOwnerOrAdmin: vi.fn(),
  requireRowAccess: requireRowAccessMock,
}));

import { connectTestClient } from "../test-client";
import { NOT_FOUND_TEXT } from "../run-tool";

const TRIP_ID = "trip-1";
const REMINDER_ID = "reminder-1";
const ITEM_ID = "item-1";
const STOP_ID = "stop-1";
const notFoundErr = () => Object.assign(new Error("nf"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });

const reminderRow = (overrides: Partial<Record<string, unknown>> = {}) => ({
  tripId: TRIP_ID,
  title: "Reconfirm the tour",
  date: "2026-07-02",
  stopId: null,
  ...overrides,
});

describe("reminder and checklist write tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireTripAccess.mockResolvedValue({ user: { id: "u1" }, membership: {} });
    // Real-plan pre-check default: every stop/item/transport id names a real-plan row on TRIP_ID.
    stopFindUnique.mockResolvedValue({ tripId: TRIP_ID });
    itemFindUnique.mockResolvedValue({ tripId: TRIP_ID });
    transportFindUnique.mockResolvedValue({ tripId: TRIP_ID });
    readReminderItem.mockImplementation(async (id: string) => ({ id }));
    loadChecklistItemForMcp.mockImplementation(async (id: string) => ({ id }));
    loadChecklistOfItemForMcp.mockImplementation(async (id: string) => ({ id }));
    readChecklist.mockResolvedValue([]);
    loadPackingViewer.mockResolvedValue({ userId: "u1", open: false });
    listTemplates.mockResolvedValue([{ id: "tpl-1", name: "Europe winter", itemCount: 3 }]);
  });

  it("registers every write tool, none accepting a forkId", async () => {
    const c = await connectTestClient();
    const tools = (await c.listTools()).tools;
    const names = tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "add_reminder",
        "update_reminder",
        "delete_reminder",
        "add_checklist_item",
        "add_shopping_item",
        "update_checklist_item",
        "tick_checklist_item",
        "set_need_to_buy",
        "move_checklist_item",
        "delete_checklist_item",
        "save_packing_template",
        "apply_packing_template",
        "leave_feedback",
      ]),
    );
    for (const t of tools) {
      const props = (t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {};
      expect(Object.keys(props)).not.toContain("forkId");
    }
  });

  // -------------------------------------------------------------------------
  // Reminders
  // -------------------------------------------------------------------------

  it("add_reminder calls addReminder(tripId, { title, date }) with no stopId when omitted", async () => {
    addReminder.mockResolvedValue({ success: true, id: "r1" });
    const c = await connectTestClient();
    await c.callTool({ name: "add_reminder", arguments: { tripId: TRIP_ID, title: "Pack passports", date: "2026-07-02" } });
    expect(addReminder).toHaveBeenCalledWith(TRIP_ID, { title: "Pack passports", date: "2026-07-02" });
  });

  it("add_reminder forwards stopId when given", async () => {
    addReminder.mockResolvedValue({ success: true, id: "r1" });
    const c = await connectTestClient();
    await c.callTool({
      name: "add_reminder",
      arguments: { tripId: TRIP_ID, title: "Sort visa", date: "2026-07-02", stopId: STOP_ID },
    });
    expect(addReminder).toHaveBeenCalledWith(TRIP_ID, { title: "Sort visa", date: "2026-07-02", stopId: STOP_ID });
  });

  describe("update_reminder (PATCH)", () => {
    it("forwards only the fields passed", async () => {
      updateReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, title: "New title" } });
      expect(updateReminder).toHaveBeenCalledWith(REMINDER_ID, { title: "New title" });
      expect(reminderFindUnique).not.toHaveBeenCalled();
    });

    it("forwards dismissed: true and false", async () => {
      updateReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, dismissed: true } });
      expect(updateReminder).toHaveBeenLastCalledWith(REMINDER_ID, { dismissed: true });
      await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, dismissed: false } });
      expect(updateReminder).toHaveBeenLastCalledWith(REMINDER_ID, { dismissed: false });
    });

    it("a made-up reminderId reads as NOT_FOUND_TEXT, same as a non-member's", async () => {
      updateReminder.mockRejectedValue(notFoundErr());
      const c = await connectTestClient();
      const r = await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, title: "x" } });
      expect(r.isError).toBe(true);
      expect((r.content as { text: string }[])[0].text).toBe(NOT_FOUND_TEXT);
    });
  });

  it("delete_reminder calls deleteReminder(id)", async () => {
    deleteReminder.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "delete_reminder", arguments: { reminderId: REMINDER_ID } });
    expect(deleteReminder).toHaveBeenCalledWith(REMINDER_ID);
  });

  it("delete_reminder description is permanent, destructiveHint true", async () => {
    const c = await connectTestClient();
    const tools = (await c.listTools()).tools;
    const tool = tools.find((t) => t.name === "delete_reminder")!;
    expect(tool.description?.toLowerCase()).toContain("permanent");
    expect(tool.description?.toLowerCase()).toContain("confirm");
    expect(tool.annotations?.destructiveHint).toBe(true);
  });

  describe("notes and about (F8)", () => {
    it("add_reminder forwards notes and an itemId after a real-plan check on the Item", async () => {
      addReminder.mockResolvedValue({ success: true, id: "r1" });
      const c = await connectTestClient();
      await c.callTool({ name: "add_reminder", arguments: { tripId: TRIP_ID, title: "Book table", date: "2026-07-02", notes: "window", itemId: ITEM_ID } });
      expect(itemFindUnique).toHaveBeenCalledWith({ where: { id: ITEM_ID, forkId: null }, select: { tripId: true } });
      expect(addReminder).toHaveBeenCalledWith(TRIP_ID, { title: "Book table", date: "2026-07-02", notes: "window", itemId: ITEM_ID });
    });

    it("add_reminder with a Fork's transportId is NOT_FOUND_TEXT and adds nothing", async () => {
      transportFindUnique.mockImplementation(({ where }: { where: { forkId?: unknown } }) => Promise.resolve(where.forkId === null ? null : { tripId: TRIP_ID }));
      const c = await connectTestClient();
      const r = await c.callTool({ name: "add_reminder", arguments: { tripId: TRIP_ID, title: "Seats", date: "2026-07-02", transportId: "fork-leg" } });
      expect((r.content as { text: string }[])[0].text).toBe(NOT_FOUND_TEXT);
      expect(addReminder).not.toHaveBeenCalled();
    });

    it.each(["add_reminder", "update_reminder"] as const)("%s refuses more than one about id, before any lookup", async (name) => {
      const c = await connectTestClient();
      const base = name === "add_reminder" ? { tripId: TRIP_ID, title: "T", date: "2026-07-02" } : { reminderId: REMINDER_ID };
      const r = await c.callTool({ name, arguments: { ...base, stopId: STOP_ID, itemId: ITEM_ID } });
      expect(r.isError).toBe(true);
      expect((r.content as { text: string }[])[0].text).toContain("Pass at most one of stopId, itemId or transportId");
      expect(stopFindUnique).not.toHaveBeenCalled();
      expect(itemFindUnique).not.toHaveBeenCalled();
      expect(addReminder).not.toHaveBeenCalled();
      expect(updateReminder).not.toHaveBeenCalled();
    });

    it("update_reminder forwards nulls: no notes, about the Trip as a whole", async () => {
      updateReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, notes: null, stopId: null } });
      expect(updateReminder).toHaveBeenCalledWith(REMINDER_ID, { notes: null, stopId: null });
    });

    it("update_reminder moves a Reminder to a leg, checking the leg is the real plan's", async () => {
      updateReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, transportId: "leg-1" } });
      expect(transportFindUnique).toHaveBeenCalledWith({ where: { id: "leg-1", forkId: null }, select: { tripId: true } });
      expect(updateReminder).toHaveBeenCalledWith(REMINDER_ID, { transportId: "leg-1" });
    });
  });

  // -------------------------------------------------------------------------
  // Checklists
  // -------------------------------------------------------------------------

  it("add_checklist_item's kind schema excludes SHOPPING", async () => {
    const c = await connectTestClient();
    const tools = (await c.listTools()).tools;
    const tool = tools.find((t) => t.name === "add_checklist_item")!;
    const props = (tool.inputSchema as { properties?: Record<string, { enum?: string[] }> }).properties ?? {};
    expect(props.kind?.enum).toEqual(["PRETRIP", "PACKING"]);
  });

  it("add_checklist_item calls addChecklistItem(tripId, { kind, text })", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "add_checklist_item", arguments: { tripId: TRIP_ID, kind: "PRETRIP", text: "Buy insurance" } });
    expect(addChecklistItem).toHaveBeenCalledWith(TRIP_ID, { kind: "PRETRIP", text: "Buy insurance" });
  });

  it("add_checklist_item forwards assignedTo as assignedToId on a PRETRIP item", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "add_checklist_item", arguments: { tripId: TRIP_ID, kind: "PRETRIP", text: "Get eSIM", assignedTo: "u2" } });
    expect(addChecklistItem).toHaveBeenCalledWith(TRIP_ID, { kind: "PRETRIP", text: "Get eSIM", assignedToId: "u2" });
  });

  it("add_checklist_item refuses assignedTo on a PACKING item", async () => {
    const c = await connectTestClient();
    const r = await c.callTool({ name: "add_checklist_item", arguments: { tripId: TRIP_ID, kind: "PACKING", text: "Tent", assignedTo: "u2" } });
    expect(addChecklistItem).not.toHaveBeenCalled();
    expect((r.content as { text: string }[])[0].text).toContain("Packing items use whose, not assignedTo");
  });

  it("add_checklist_item whose: shared adds with owner SHARED", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "add_checklist_item", arguments: { tripId: TRIP_ID, kind: "PACKING", text: "Tent", whose: "shared" } });
    expect(addChecklistItem).toHaveBeenCalledWith(TRIP_ID, { kind: "PACKING", text: "Tent", owner: "SHARED" });
  });

  it("add_checklist_item whose: a user id adds with that owner", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "add_checklist_item", arguments: { tripId: TRIP_ID, kind: "PACKING", text: "Hat", whose: "u2" } });
    expect(addChecklistItem).toHaveBeenCalledWith(TRIP_ID, { kind: "PACKING", text: "Hat", owner: "u2" });
  });

  it("add_checklist_item whose: me or omitted passes no owner", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "add_checklist_item", arguments: { tripId: TRIP_ID, kind: "PACKING", text: "Hat", whose: "me" } });
    expect(addChecklistItem).toHaveBeenLastCalledWith(TRIP_ID, { kind: "PACKING", text: "Hat" });
  });

  it("tick_checklist_item on a partner's Packing item surfaces the refusal", async () => {
    toggleChecklistItem.mockResolvedValue({ success: false, errors: { _: ["That's on someone else's packing list."] } });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "tick_checklist_item", arguments: { itemId: ITEM_ID, done: true } });
    expect(JSON.stringify(r.content)).toContain("That's on someone else's packing list.");
  });

  it("add_checklist_item forwards dueDate when given", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({
      name: "add_checklist_item",
      arguments: { tripId: TRIP_ID, kind: "PACKING", text: "Sunscreen", dueDate: "2026-07-01" },
    });
    expect(addChecklistItem).toHaveBeenCalledWith(TRIP_ID, { kind: "PACKING", text: "Sunscreen", dueDate: "2026-07-01" });
  });

  it("add_shopping_item calls addChecklistItem(tripId, { kind: SHOPPING, text })", async () => {
    addChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "add_shopping_item", arguments: { tripId: TRIP_ID, text: "Flight snacks" } });
    expect(addChecklistItem).toHaveBeenCalledWith(TRIP_ID, { kind: "SHOPPING", text: "Flight snacks" });
  });

  describe("update_checklist_item", () => {
    it("with only text does not touch dueDate", async () => {
      updateChecklistItem.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_checklist_item", arguments: { itemId: ITEM_ID, text: "New text" } });
      expect(updateChecklistItem).toHaveBeenCalledWith(ITEM_ID, { text: "New text" });
    });

    it("assignedTo null clears the assignee", async () => {
      updateChecklistItem.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_checklist_item", arguments: { itemId: ITEM_ID, assignedTo: null } });
      expect(updateChecklistItem).toHaveBeenCalledWith(ITEM_ID, { assignedToId: null });
    });

    it("dueDate null clears it (forwarded as empty string to the action)", async () => {
      updateChecklistItem.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_checklist_item", arguments: { itemId: ITEM_ID, dueDate: null } });
      expect(updateChecklistItem).toHaveBeenCalledWith(ITEM_ID, { dueDate: "" });
    });

    it("a given dueDate is forwarded as-is", async () => {
      updateChecklistItem.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_checklist_item", arguments: { itemId: ITEM_ID, dueDate: "2026-08-01" } });
      expect(updateChecklistItem).toHaveBeenCalledWith(ITEM_ID, { dueDate: "2026-08-01" });
    });

    it("omitting both fields calls the action with neither", async () => {
      updateChecklistItem.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "update_checklist_item", arguments: { itemId: ITEM_ID } });
      expect(updateChecklistItem).toHaveBeenCalledWith(ITEM_ID, {});
    });
  });

  it("tick_checklist_item calls toggleChecklistItem(itemId, done)", async () => {
    toggleChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "tick_checklist_item", arguments: { itemId: ITEM_ID, done: true } });
    expect(toggleChecklistItem).toHaveBeenCalledWith(ITEM_ID, true);
  });

  it("set_need_to_buy calls setBuyState(itemId, buy)", async () => {
    setBuyState.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "set_need_to_buy", arguments: { itemId: ITEM_ID, buy: "NEEDED" } });
    expect(setBuyState).toHaveBeenCalledWith(ITEM_ID, "NEEDED");
  });

  it("set_need_to_buy accepts a null buy to clear it", async () => {
    setBuyState.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "set_need_to_buy", arguments: { itemId: ITEM_ID, buy: null } });
    expect(setBuyState).toHaveBeenCalledWith(ITEM_ID, null);
  });

  it("set_need_to_buy's own-kind refusal surfaces as a tool error, not success", async () => {
    setBuyState.mockResolvedValue({
      success: false,
      errors: { _: ["Only a Packing item can be marked to buy."] },
    });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "set_need_to_buy", arguments: { itemId: ITEM_ID, buy: "NEEDED" } });
    expect(r.isError).toBe(true);
    expect((r.content as { text: string }[])[0].text).toContain("Only a Packing item can be marked to buy.");
  });

  it("move_checklist_item calls reorderChecklistItem(itemId, direction)", async () => {
    reorderChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "move_checklist_item", arguments: { itemId: ITEM_ID, direction: "up" } });
    expect(reorderChecklistItem).toHaveBeenCalledWith(ITEM_ID, "up");
  });

  it("delete_checklist_item calls deleteChecklistItem(itemId)", async () => {
    deleteChecklistItem.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "delete_checklist_item", arguments: { itemId: ITEM_ID } });
    expect(deleteChecklistItem).toHaveBeenCalledWith(ITEM_ID);
  });

  it("delete_checklist_item description is permanent, destructiveHint true", async () => {
    const c = await connectTestClient();
    const tools = (await c.listTools()).tools;
    const tool = tools.find((t) => t.name === "delete_checklist_item")!;
    expect(tool.description?.toLowerCase()).toContain("permanent");
    expect(tool.description?.toLowerCase()).toContain("confirm");
    expect(tool.annotations?.destructiveHint).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Packing templates
  // -------------------------------------------------------------------------

  it("save_packing_template calls saveAsTemplate(tripId, name) and returns the template", async () => {
    saveAsTemplate.mockResolvedValue({ success: true, templateId: "tpl-1" });
    const c = await connectTestClient();
    const r = await c.callTool({ name: "save_packing_template", arguments: { tripId: TRIP_ID, name: "Europe winter" } });
    expect(saveAsTemplate).toHaveBeenCalledWith(TRIP_ID, "Europe winter");
    expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({ template: { id: "tpl-1", name: "Europe winter", itemCount: 3 } });
  });

  it("apply_packing_template calls applyTemplate(tripId, templateId)", async () => {
    applyTemplate.mockResolvedValue({ success: true });
    const c = await connectTestClient();
    await c.callTool({ name: "apply_packing_template", arguments: { tripId: TRIP_ID, templateId: "tpl-1" } });
    expect(applyTemplate).toHaveBeenCalledWith(TRIP_ID, "tpl-1");
  });

  it("apply_packing_template's not-owned/missing template reads as NOT_FOUND_TEXT", async () => {
    applyTemplate.mockRejectedValue(notFoundErr());
    const c = await connectTestClient();
    const r = await c.callTool({ name: "apply_packing_template", arguments: { tripId: TRIP_ID, templateId: "tpl-1" } });
    expect(r.isError).toBe(true);
    expect((r.content as { text: string }[])[0].text).toBe(NOT_FOUND_TEXT);
  });
  // -------------------------------------------------------------------------
  // Feedback
  // -------------------------------------------------------------------------

  describe("leave_feedback", () => {
    it("calls createFeedbackNote with the fixed Claude-connection fields and no trip", async () => {
      createFeedbackNote.mockResolvedValue({ success: true, note: { id: "fb-1", status: "NEEDS_REVIEW" } });
      const c = await connectTestClient();
      const r = await c.callTool({ name: "leave_feedback", arguments: { body: "The map jumps on load" } });

      expect(createFeedbackNote).toHaveBeenCalledTimes(1);
      const input = createFeedbackNote.mock.calls[0][0];
      expect(input).toMatchObject({
        body: "The map jumps on load",
        route: "/claude",
        pageLabel: "Claude connection",
        tripId: null,
        tripName: null,
        userAgent: "Claude connection",
      });
      expect(typeof input.clientKey).toBe("string");
      expect(input.clientKey.length).toBeGreaterThan(0);
      expect(input.clientKey.length).toBeLessThanOrEqual(64);
      expect(Number.isNaN(Date.parse(input.authoredAt))).toBe(false);

      expect(JSON.parse((r.content as { text: string }[])[0].text)).toEqual({ noteId: "fb-1", status: "NEEDS_REVIEW" });
    });

    it("with a tripId, looks up trip access and the trip's name first", async () => {
      createFeedbackNote.mockResolvedValue({ success: true, note: { id: "fb-2", status: "OPEN" } });
      tripFindUnique.mockResolvedValue({ name: "Europe" });
      const c = await connectTestClient();
      await c.callTool({ name: "leave_feedback", arguments: { body: "Nice trip", tripId: TRIP_ID } });

      expect(requireTripAccess).toHaveBeenCalledWith(TRIP_ID);
      expect(tripFindUnique).toHaveBeenCalledWith({ where: { id: TRIP_ID }, select: { name: true } });
      const input = createFeedbackNote.mock.calls[0][0];
      expect(input).toMatchObject({ tripId: TRIP_ID, tripName: "Europe" });
    });

    it("a tripId the viewer is not on reads as NOT_FOUND_TEXT and calls createFeedbackNote not at all", async () => {
      requireTripAccess.mockRejectedValue(notFoundErr());
      const c = await connectTestClient();
      const r = await c.callTool({ name: "leave_feedback", arguments: { body: "x", tripId: TRIP_ID } });
      expect(r.isError).toBe(true);
      expect((r.content as { text: string }[])[0].text).toBe(NOT_FOUND_TEXT);
      expect(createFeedbackNote).not.toHaveBeenCalled();
    });

    it("a failed action surfaces as a tool error through runTool's normal path", async () => {
      createFeedbackNote.mockResolvedValue({ success: false, errors: { body: ["Feedback cannot be empty"] } });
      const c = await connectTestClient();
      const r = await c.callTool({ name: "leave_feedback", arguments: { body: "x" } });
      expect(r.isError).toBe(true);
      expect((r.content as { text: string }[])[0].text).toContain("Feedback cannot be empty");
    });
  });

  describe("real plan only: a Fork's stop reads as not found", () => {
    const forkOnly = ({ where }: { where: { forkId?: unknown } }) =>
      Promise.resolve(where.forkId === null ? null : { tripId: TRIP_ID });

    it("add_reminder with a Fork's stopId is NOT_FOUND_TEXT and adds nothing", async () => {
      stopFindUnique.mockImplementation(forkOnly);
      const c = await connectTestClient();
      const r = await c.callTool({
        name: "add_reminder",
        arguments: { tripId: TRIP_ID, title: "x", date: "2026-07-02", stopId: "fork-stop" },
      });
      expect((r.content as { text: string }[])[0].text).toBe(NOT_FOUND_TEXT);
      expect(addReminder).not.toHaveBeenCalled();
    });

    it("update_reminder with a Fork's stopId is NOT_FOUND_TEXT and updates nothing", async () => {
      reminderFindUnique.mockResolvedValue(reminderRow());
      stopFindUnique.mockImplementation(forkOnly);
      const c = await connectTestClient();
      const r = await c.callTool({ name: "update_reminder", arguments: { reminderId: REMINDER_ID, stopId: "fork-stop" } });
      expect((r.content as { text: string }[])[0].text).toBe(NOT_FOUND_TEXT);
      expect(updateReminder).not.toHaveBeenCalled();
    });

    it("add_reminder without a stopId needs no stop lookup", async () => {
      addReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      await c.callTool({ name: "add_reminder", arguments: { tripId: TRIP_ID, title: "x", date: "2026-07-02" } });
      expect(stopFindUnique).not.toHaveBeenCalled();
      expect(addReminder).toHaveBeenCalled();
    });
  });

  describe("writes return the row (F6)", () => {
    const body = (r: unknown) => JSON.parse((r as { content: { text: string }[] }).content[0].text);

    it("add_reminder returns the Reminder in get_reminders' shape", async () => {
      addReminder.mockResolvedValue({ success: true, id: "rem-1" });
      const c = await connectTestClient();
      expect(body(await c.callTool({ name: "add_reminder", arguments: { tripId: TRIP_ID, title: "Print tickets", date: "2027-05-30" } }))).toEqual({ reminder: { id: "rem-1" } });
    });

    it("update_reminder returns the Reminder as it now stands", async () => {
      updateReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      expect(body(await c.callTool({ name: "update_reminder", arguments: { reminderId: "rem-1", title: "Print" } }))).toEqual({ reminder: { id: "rem-1" } });
    });

    it("add_shopping_item returns the new Checklist item", async () => {
      addChecklistItem.mockResolvedValue({ success: true, id: "ci-new" });
      const c = await connectTestClient();
      expect(body(await c.callTool({ name: "add_shopping_item", arguments: { tripId: TRIP_ID, text: "Snacks" } }))).toEqual({ checklistItem: { id: "ci-new" } });
    });

    it.each([
      ["add_checklist_item", { tripId: TRIP_ID, kind: "PACKING", text: "Socks" }, () => addChecklistItem.mockResolvedValue({ success: true, id: "ci-2" }), { checklistItem: { id: "ci-2" } }],
      ["update_checklist_item", { itemId: "ci-1", text: "Wool socks" }, () => updateChecklistItem.mockResolvedValue({ success: true }), { checklistItem: { id: "ci-1" } }],
      ["tick_checklist_item", { itemId: "ci-1", done: true }, () => toggleChecklistItem.mockResolvedValue({ success: true }), { checklistItem: { id: "ci-1" } }],
      ["set_need_to_buy", { itemId: "ci-1", buy: "NEEDED" }, () => setBuyState.mockResolvedValue({ success: true }), { checklistItem: { id: "ci-1" } }],
      ["delete_checklist_item", { itemId: "ci-1" }, () => deleteChecklistItem.mockResolvedValue({ success: true }), { deleted: "ci-1" }],
    ] as const)("%s returns the row as it now stands", async (name, args, prime, expected) => {
      prime();
      const c = await connectTestClient();
      expect(body(await c.callTool({ name, arguments: args }))).toEqual(expected);
    });

    it("move_checklist_item returns the whole list in its new order", async () => {
      reorderChecklistItem.mockResolvedValue({ success: true });
      loadChecklistOfItemForMcp.mockResolvedValue({ kind: "PACKING", items: [{ id: "b" }, { id: "ci-1" }] });
      const c = await connectTestClient();
      expect(body(await c.callTool({ name: "move_checklist_item", arguments: { itemId: "ci-1", direction: "down" } }))).toEqual({ kind: "PACKING", items: [{ id: "b" }, { id: "ci-1" }] });
    });

    it("apply_packing_template returns only the rows it added", async () => {
      requireTripAccess.mockResolvedValue({ user: { id: "u1" }, membership: {} });
      readChecklist.mockResolvedValueOnce([{ id: "old" }]).mockResolvedValueOnce([{ id: "old" }, { id: "new-1" }]);
      applyTemplate.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      expect(body(await c.callTool({ name: "apply_packing_template", arguments: { tripId: TRIP_ID, templateId: "tpl-1" } }))).toEqual({ added: [{ id: "new-1" }] });
      expect(requireTripAccess.mock.invocationCallOrder[0]).toBeLessThan(readChecklist.mock.invocationCallOrder[0]);
      expect(loadPackingViewer).toHaveBeenCalledWith(TRIP_ID, "u1");
      expect(readChecklist).toHaveBeenCalledWith(TRIP_ID, "PACKING", { userId: "u1", open: false });
    });

    it("apply_packing_template on a Trip the Traveller can't open reads nothing", async () => {
      requireTripAccess.mockRejectedValue(notFoundErr());
      const c = await connectTestClient();
      const r = await c.callTool({ name: "apply_packing_template", arguments: { tripId: TRIP_ID, templateId: "tpl-1" } });
      expect(r.isError).toBe(true);
      expect(readChecklist).not.toHaveBeenCalled();
      expect(applyTemplate).not.toHaveBeenCalled();
    });

    it("delete_reminder returns { deleted }", async () => {
      deleteReminder.mockResolvedValue({ success: true });
      const c = await connectTestClient();
      expect(body(await c.callTool({ name: "delete_reminder", arguments: { reminderId: "rem-1" } }))).toEqual({ deleted: "rem-1" });
    });
  });
});

/**
 * Write tools for Reminders and Checklists (spec 2026-10-09, Task 14): the
 * Reminder lifecycle, the three Checklist flavours (Pre-trip checklist,
 * Packing list, Shopping list — CONTEXT.md "Checklist"; a Packing item is
 * personal or Shared), the Packing ↔
 * Shopping "Need to buy" bridge, reordering, and Packing templates.
 *
 * Every write delegates to the same server actions the app itself uses
 * (`server/actions/reminders`, `checklists`), which already resolve to the
 * acting Traveller inside a Claude connection (via `requireUser`/
 * `requireTripAccess`) and record Activity marked "via Claude" — these
 * tools add no access logic of their own.
 *
 * Ruling 4 (made-up id vs. non-member's id → identical NOT_FOUND_TEXT) is
 * already met by the actions themselves for every id-keyed tool here:
 * `requireReminderAccess`/`requireChecklistItemAccess` (reminders.ts,
 * checklists.ts) and `applyTemplate`'s ownership check all do
 * findUnique → `notFound()` → `requireTripAccess` (or an equivalent
 * ownership check that also ends in `notFound()`) before touching the row,
 * so there's nothing left for this file to pre-load for those tools. A
 * Reminder's `stopId`/`itemId`/`transportId` are each checked against the
 * real plan first (`../real-plan.ts`), so a Fork's row reads as not found
 * (final review finding 3).
 *
 * A Reminder is about at most one thing (spec F8): passing more than one of
 * `stopId`/`itemId`/`transportId` is refused — before any lookup, real-plan
 * or otherwise — with the same error text `addReminder`/`updateReminder`
 * would return (`aboutCount`, `lib/reminder-about.ts`).
 *
 * `update_reminder` passes only the fields the caller supplied: `updateReminder`
 * takes a PATCH (ADR 0075) and merges onto the row it holds. Setting one
 * of `stopId`/`itemId`/`transportId` to an id replaces the whole about — the
 * other two are cleared along with it (`replaceAbout`). `null` alone clears
 * only the keys it names: `null` on the one the Reminder holds makes it about
 * the Trip as a whole, and `null` on another key changes nothing, so a caller
 * echoing `stopId: null, itemId: null` beside a title edit no longer wipes an
 * about it didn't mean to touch. A patch that names none leaves it as it is. This is the way to clear an existing
 * `stopId`; the old comment saying there's no way to do so no longer holds.
 *
 * `update_checklist_item` needs no such merge: `checklistItemUpdateSchema`
 * already treats every field as a genuine partial-update field (an absent
 * key means "leave unchanged"; `dueDate` additionally supports an explicit
 * clear, which `updateChecklistItem` maps from `""`). This tool exposes
 * that clear as `dueDate: null` instead of an empty string — more natural
 * for a tool caller — and forwards `""` to the action when it sees it.
 *
 * `add_shopping_item`: a standalone Shopping entry (CONTEXT.md "Shopping
 * list" — a thing to buy that is not also a Packing item, e.g. flight
 * snacks or a gift) is not a separate entity or action. It is created by
 * the exact same `addChecklistItem` the Pre-trip/Packing tools use, with
 * `kind: "SHOPPING"` (confirmed against the Shopping tab's own quick-add
 * form, components/trip/shopping-list.tsx `AddShoppingItemForm`). So this
 * tool is a thin, fixed-kind wrapper over `addChecklistItem` rather than a
 * dropped tool — `add_checklist_item`'s own `kind` is restricted to
 * `PRETRIP`/`PACKING` so the two tools don't overlap (a caller that means a
 * Shopping entry always has exactly one tool to reach for).
 *
 * The other sort of Shopping row — a Packing item marked "Need to buy" —
 * is not created here at all: it is an existing Packing item plus
 * `set_need_to_buy`, never a new row (CONTEXT.md "Shopping list").
 *
 * Every write except `leave_feedback` goes through `runWrite` and returns its
 * row as it now stands (spec 2026-10-16 F6): `{ reminder }` (get_reminders'
 * shape), `{ checklistItem }`, `{ kind, items }` (the whole list, in its new
 * order) for a move, `{ template }` (get_checklists' templates entry),
 * `{ added }` (the Packing rows a template created) and `{ deleted }` for a
 * delete. `apply_packing_template` checks Trip access itself before it reads
 * the Packing list it compares against.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { addReminder, updateReminder, deleteReminder } from "@/server/actions/reminders";
import { createFeedbackNote } from "@/server/actions/feedback";
import {
  addChecklistItem,
  updateChecklistItem,
  toggleChecklistItem,
  setBuyState,
  deleteChecklistItem,
  reorderChecklistItem,
  saveAsTemplate,
  applyTemplate,
  listTemplates,
} from "@/server/actions/checklists";
import { loadPackingViewer } from "@/lib/packing-viewer";
import type { PackingViewer } from "@/lib/packing-access";
import { buyStateSchema } from "@/lib/enums";
import { runTool, runWrite } from "../run-tool";
import { readReminderItem } from "@/lib/reminder-reads";
import { loadChecklistItemForMcp, loadChecklistOfItemForMcp, readChecklist } from "../reads/lists";
import { requireRealPlanRows, type RealPlanKind } from "../real-plan";
import { CHECKLIST_KIND_MEANING, describeValues } from "../vocab";
import { isoDate } from "@/lib/validations/primitives";
import { aboutCount } from "@/lib/reminder-about";

/** `add_checklist_item`'s `kind` never includes "SHOPPING" — that's `add_shopping_item`'s job. */
const addableChecklistKind = z
  .enum(["PRETRIP", "PACKING"])
  .describe(describeValues("Which list.", CHECKLIST_KIND_MEANING, ["PRETRIP", "PACKING"] as const));

const ASSIGNED_TO = z
  .string()
  .describe(
    "Pre-trip only: the Traveller's user id this task is assigned to (who will sort it). Omit for Anyone; on update, null hands it back to Anyone. Packing items use whose instead.",
  );

const ONLY_PRETRIP_ASSIGNED = {
  success: false as const,
  errors: { _: ["Packing items use whose, not assignedTo"] },
};

/** Spec F8: a Reminder is about one thing at most — refused before any lookup. */
const ONE_ABOUT = {
  success: false as const,
  errors: { _: ["Pass at most one of stopId, itemId or transportId: a Reminder is about one thing."] },
};

type AboutArgs = { stopId?: string | null; itemId?: string | null; transportId?: string | null };
const aboutRefs = (a: AboutArgs): [RealPlanKind, string | null | undefined][] => [
  ["stop", a.stopId],
  ["item", a.itemId],
  ["transport", a.transportId],
];

export function registerListWriteTools(server: McpServer): void {
  // ---------------------------------------------------------------------
  // Reminders
  // ---------------------------------------------------------------------

  server.registerTool(
    "add_reminder",
    {
      title: "Add reminder",
      description:
        "Adds a dated note for the Traveller to see on Home and hear in the evening-before Digest. Carries a date, never a time. notes is optional detail shown in the app only; the Digest reads out the title alone. Pass at most one of stopId, itemId (a thing to do) or transportId (a Transport leg) to say what the note is about; it does not move the date.",
      inputSchema: {
        tripId: z.string(),
        title: z.string().trim().min(1),
        date: isoDate,
        notes: z.string().max(2000).optional(),
        stopId: z.string().optional(),
        itemId: z.string().optional(),
        transportId: z.string().optional(),
      },
    },
    ({ tripId, ...rest }) =>
      runWrite(
        "add_reminder",
        async () => {
          if (aboutCount(rest) > 1) return ONE_ABOUT;
          await requireRealPlanRows(aboutRefs(rest));
          return addReminder(tripId, rest);
        },
        async (done) => ({ reminder: await readReminderItem(done.id!) }),
      ),
  );

  server.registerTool(
    "update_reminder",
    {
      title: "Update reminder",
      description:
        "Changes only the fields you pass; fields you omit keep their current value. notes: null clears them. Passing an id for one of stopId, itemId or transportId makes the Reminder about that thing instead (the other two are cleared). null clears only the key it names: null on the one it holds makes it about the Trip as a whole; null on the others changes nothing. Never pass more than one id. dismissed: true says \"Got it\": the Reminder leaves Home and is not read out in the Digest, for both Travellers, but stays on the thing it is about; dismissed: false brings it back (find a dismissed Reminder with get_reminders and includeDismissed: true).",
      inputSchema: {
        reminderId: z.string(),
        title: z.string().trim().min(1).optional(),
        date: isoDate.optional(),
        notes: z.string().max(2000).nullable().optional(),
        stopId: z.string().nullable().optional(),
        itemId: z.string().nullable().optional(),
        transportId: z.string().nullable().optional(),
        dismissed: z.boolean().optional(),
      },
    },
    ({ reminderId, ...patch }) =>
      runWrite(
        "update_reminder",
        async () => {
          if (aboutCount(patch) > 1) return ONE_ABOUT;
          await requireRealPlanRows(aboutRefs(patch));
          return updateReminder(reminderId, patch);
        },
        async () => ({ reminder: await readReminderItem(reminderId) }),
      ),
  );

  server.registerTool(
    "delete_reminder",
    {
      title: "Delete reminder",
      description: "Permanently deletes a Reminder. This cannot be undone. Confirm with the person before calling this.",
      inputSchema: { reminderId: z.string() },
      annotations: { destructiveHint: true },
    },
    ({ reminderId }) =>
      runWrite(
        "delete_reminder",
        () => deleteReminder(reminderId),
        async () => ({ deleted: reminderId }),
      ),
  );

  // ---------------------------------------------------------------------
  // Checklists: Pre-trip checklist, Packing list, Shopping list
  // ---------------------------------------------------------------------

  server.registerTool(
    "add_checklist_item",
    {
      title: "Add checklist item",
      description:
        "Adds a tickable task to a trip's Pre-trip checklist or Packing list. A Pre-trip task can be assigned to one Traveller with assignedTo. Use add_shopping_item for a standalone Shopping list entry instead.",
      inputSchema: {
        tripId: z.string(),
        kind: addableChecklistKind,
        text: z.string().trim().min(1),
        dueDate: isoDate.optional(),
        assignedTo: ASSIGNED_TO.optional(),
        whose: z
          .union([z.literal("me"), z.literal("shared"), z.string()])
          .optional()
          .describe(
            "Packing only: whose list: \"me\" (default), \"shared\", or a Traveller's user id (another Traveller's list only when the trip's packing lists are Open).",
          ),
      },
    },
    ({ tripId, whose, assignedTo, ...rest }) =>
      runWrite(
        "add_checklist_item",
        async () => {
          if (assignedTo && rest.kind !== "PRETRIP") return ONLY_PRETRIP_ASSIGNED;
          return addChecklistItem(tripId, {
            ...rest,
            ...(assignedTo ? { assignedToId: assignedTo } : {}),
            ...(whose && whose !== "me" ? { owner: whose === "shared" ? "SHARED" : whose } : {}),
          });
        },
        async (done) => ({ checklistItem: await loadChecklistItemForMcp(done.id) }),
      ),
  );

  server.registerTool(
    "add_shopping_item",
    {
      title: "Add shopping item",
      description:
        "Adds a standalone entry to a trip's Shopping list: something to buy that isn't also a Packing item, like flight snacks or a gift. To shop for a Packing item instead, use set_need_to_buy on it.",
      inputSchema: { tripId: z.string(), text: z.string().trim().min(1) },
    },
    ({ tripId, text }) =>
      runWrite(
        "add_shopping_item",
        () => addChecklistItem(tripId, { kind: "SHOPPING", text }),
        async (done) => ({ checklistItem: await loadChecklistItemForMcp(done.id) }),
      ),
  );

  server.registerTool(
    "update_checklist_item",
    {
      title: "Update checklist item",
      description:
        "Changes only the fields you pass; fields you omit keep their current value. Pass dueDate null to clear it. A Pre-trip task can be reassigned with assignedTo; null hands it back to Anyone.",
      inputSchema: {
        itemId: z.string(),
        text: z.string().trim().min(1).optional(),
        dueDate: isoDate.nullable().optional(),
        assignedTo: ASSIGNED_TO.nullable().optional(),
      },
    },
    ({ itemId, text, dueDate, assignedTo }) =>
      runWrite(
        "update_checklist_item",
        () =>
          updateChecklistItem(itemId, {
            ...(text !== undefined ? { text } : {}),
            ...(dueDate !== undefined ? { dueDate: dueDate ?? "" } : {}),
            ...(assignedTo !== undefined ? { assignedToId: assignedTo } : {}),
          }),
        async () => ({ checklistItem: await loadChecklistItemForMcp(itemId) }),
      ),
  );

  server.registerTool(
    "tick_checklist_item",
    {
      title: "Tick checklist item",
      description: "Marks a checklist item done or not done. A Packing item on another Traveller's list can't be ticked.",
      inputSchema: { itemId: z.string(), done: z.boolean() },
    },
    ({ itemId, done }) =>
      runWrite(
        "tick_checklist_item",
        () => toggleChecklistItem(itemId, done),
        async () => ({ checklistItem: await loadChecklistItemForMcp(itemId) }),
      ),
  );

  server.registerTool(
    "set_need_to_buy",
    {
      title: "Set need to buy",
      description:
        "Sets a Packing item's shopping state (CONTEXT.md 'Shopping list'): NEEDED puts it on the Shopping list unticked, BOUGHT ticks it there, null clears it. The Packing item itself is untouched either way. Only a Packing item can carry this.",
      inputSchema: { itemId: z.string(), buy: buyStateSchema.nullable() },
    },
    ({ itemId, buy }) =>
      runWrite(
        "set_need_to_buy",
        () => setBuyState(itemId, buy),
        async () => ({ checklistItem: await loadChecklistItemForMcp(itemId) }),
      ),
  );

  server.registerTool(
    "move_checklist_item",
    {
      title: "Move checklist item",
      description: "Moves a checklist item one place up or down within its own list, swapping it with its neighbour. A no-op at either end.",
      inputSchema: { itemId: z.string(), direction: z.enum(["up", "down"]) },
    },
    ({ itemId, direction }) =>
      runWrite(
        "move_checklist_item",
        () => reorderChecklistItem(itemId, direction),
        () => loadChecklistOfItemForMcp(itemId),
      ),
  );

  server.registerTool(
    "delete_checklist_item",
    {
      title: "Delete checklist item",
      description: "Permanently deletes a checklist item. This cannot be undone. Confirm with the person before calling this.",
      inputSchema: { itemId: z.string() },
      annotations: { destructiveHint: true },
    },
    ({ itemId }) =>
      runWrite(
        "delete_checklist_item",
        () => deleteChecklistItem(itemId),
        async () => ({ deleted: itemId }),
      ),
  );

  // ---------------------------------------------------------------------
  // Packing templates
  // ---------------------------------------------------------------------

  server.registerTool(
    "save_packing_template",
    {
      title: "Save packing template",
      description: "Saves the acting Traveller's own Packing items and the Shared ones as a reusable template, owned by the acting Traveller.",
      inputSchema: { tripId: z.string(), name: z.string().trim().min(1) },
    },
    ({ tripId, name }) =>
      runWrite(
        "save_packing_template",
        () => saveAsTemplate(tripId, name),
        async (done) => ({
          template: (await listTemplates()).find((t) => t.id === done.templateId) ?? { id: done.templateId, name },
        }),
      ),
  );

  server.registerTool(
    "apply_packing_template",
    {
      title: "Apply packing template",
      description:
        "Adds a saved Packing template's items to the trip: personal entries to the acting Traveller's own list, shared entries to Shared. Items already in that list (by text, case-insensitive) are skipped. The template must be owned by the acting Traveller.",
      inputSchema: { tripId: z.string(), templateId: z.string() },
    },
    ({ tripId, templateId }) => {
      let before = new Set<string>();
      let viewer!: PackingViewer;
      return runWrite(
        "apply_packing_template",
        async () => {
          const { user } = await requireTripAccess(tripId);
          viewer = await loadPackingViewer(tripId, user.id);
          before = new Set((await readChecklist(tripId, "PACKING", viewer)).map((i) => i.id));
          return applyTemplate(tripId, templateId);
        },
        async () => ({ added: (await readChecklist(tripId, "PACKING", viewer)).filter((i) => !before.has(i.id)) }),
      );
    },
  );

  // ---------------------------------------------------------------------
  // Feedback
  // ---------------------------------------------------------------------

  server.registerTool(
    "leave_feedback",
    {
      title: "Leave feedback about Teepee",
      description:
        "Writes a Feedback note to Teepee's operator, exactly like the Feedback button in the app: about the software (a bug, something confusing, a wish), never about the trip itself. Pass tripId when the remark is about a particular trip. The note is private to the Traveller and the operator. Returns the note id and whether it is OPEN or waiting for review (NEEDS_REVIEW).",
      inputSchema: { body: z.string().min(1).max(4000), tripId: z.string().optional() },
    },
    ({ body, tripId }) =>
      runTool("leave_feedback", async () => {
        let tripName: string | null = null;
        if (tripId) {
          await requireTripAccess(tripId);
          tripName = (await db.trip.findUnique({ where: { id: tripId }, select: { name: true } }))?.name ?? null;
        }
        const result = await createFeedbackNote({
          clientKey: `claude-${randomUUID()}`,
          body,
          route: "/claude",
          pageLabel: "Claude connection",
          tripId: tripId ?? null,
          tripName,
          viewport: null,
          userAgent: "Claude connection",
          authoredAt: new Date().toISOString(),
        });
        if (!result.success) return result;
        return { success: true, noteId: result.note.id, status: result.note.status };
      }),
  );
}

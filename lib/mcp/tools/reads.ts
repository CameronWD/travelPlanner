/**
 * Read-only tools for the Claude connection beyond `list_trips` (spec
 * 2026-10-09, Tasks 9 and 10; `list_costs`, `list_attachments` and
 * `get_attachment` added by the 2026-10-11 read pass): the trip plan,
 * Wishlist, Notes, Reminders, Checklists, Activity, Globe markers, place
 * search, Budget, Flags, Costs, and Attachments (listing them and reading
 * one's contents). The narrow reads (spec 2026-10-16 F7) re-check one thing
 * as get_trip_plan shows it: `get_stop`, `get_item`, `get_transport` and
 * `get_accommodation` are keyed by the row's own id (checked through its
 * `tripId`, real plan only); `get_day` reads one dated day as the Day view
 * assembles it.
 *
 * Every trip-scoped read starts with `requireTripAccess(tripId)` (directly,
 * or through a reused loader/action that itself starts with it), so a
 * non-member's trip id reads as `NOT_FOUND_TEXT`, same as a made-up one.
 * `get_attachment` is keyed by attachmentId instead, and checks access
 * through the Attachment's own `tripId`. Every plan query is scoped to the
 * real plan (`REAL_PLAN` / `forkId: null`) — this never accepts or passes a
 * `forkId`.
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { requireGlobeAccess } from "@/lib/globe";
import { REAL_PLAN, WISHLIST_IDEA_WHERE } from "@/lib/plan-scope";
import { todayISO } from "@/lib/dates";
import { sortChecklist } from "@/lib/checklists";
import { listTemplates } from "@/server/actions/checklists";
import { listRemindersForTrip } from "@/lib/reminder-reads";
import { activityLine, viaLabel, type ActivityEntityType, type ActivityVerb } from "@/lib/activity";
import { travellerName, TRAVELLER_SELECT } from "@/lib/traveller";
import { loadTripPlanForMcp } from "../reads/trip-plan";
import { isoDate } from "@/lib/validations/primitives";
import { loadCostsForMcp } from "../reads/costs";
import { loadNotesForMcp } from "../reads/notes";
import { loadAttachmentIndexForMcp } from "../reads/attachments";
import { loadAttachmentContentForMcp } from "../reads/attachment-content";
import { loadAccommodationForMcp, loadItemForMcp, loadStopForMcp, loadTransportForMcp } from "../reads/entities";
import { loadDayForMcp } from "../reads/day";
import { packingVisibleWhere } from "@/lib/packing-access";
import { loadPackingViewer } from "@/lib/packing-viewer";
import { CHECKLIST_VIEW_SELECT, toChecklistView, toMcpIdea, WISHLIST_IDEA_SELECT } from "../reads/lists";
import { loadBudget } from "@/lib/money/budget-loader";
import { loadFlagsForMcp } from "../reads/flags";
import { loadSurpriseVisibility } from "@/lib/surprise-visibility";
import { runTool, runToolContent } from "../run-tool";

// ---------------------------------------------------------------------------
// get_wishlist
// ---------------------------------------------------------------------------

async function loadWishlist(tripId: string) {
  await requireTripAccess(tripId);
  const items = await db.item.findMany({
    where: { tripId, ...REAL_PLAN, ...WISHLIST_IDEA_WHERE },
    orderBy: { sortOrder: "asc" },
    select: WISHLIST_IDEA_SELECT,
  });
  return { ideas: items.map(toMcpIdea) };
}

// ---------------------------------------------------------------------------
// get_checklists
// ---------------------------------------------------------------------------

async function loadChecklists(tripId: string) {
  const { user } = await requireTripAccess(tripId);
  const viewer = await loadPackingViewer(tripId, user.id);
  const [rawItems, templates] = await Promise.all([
    db.checklistItem.findMany({
      where: { tripId, ...packingVisibleWhere(viewer) },
      orderBy: { sortOrder: "asc" },
      select: CHECKLIST_VIEW_SELECT,
    }),
    listTemplates(),
  ]);

  const view = toChecklistView;

  return {
    pretrip: sortChecklist(rawItems.filter((i) => i.kind === "PRETRIP")).map(view),
    packing: sortChecklist(rawItems.filter((i) => i.kind === "PACKING")).map(view),
    shopping: sortChecklist(rawItems.filter((i) => i.kind === "SHOPPING")).map(view),
    templates,
  };
}

// ---------------------------------------------------------------------------
// get_activity
// ---------------------------------------------------------------------------

async function loadActivity(tripId: string, since: string | undefined, limit: number) {
  const { user } = await requireTripAccess(tripId);
  // Surprise (ADR 0051): Activity inside a Surprise hidden from the acting
  // Traveller stays in the database until it is revealed.
  const v = await loadSurpriseVisibility(tripId, user.id);
  const rows = await db.activity.findMany({
    where: { tripId, ...(since ? { createdAt: { gte: new Date(since) } } : {}), ...v.where.activity },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      verb: true,
      entityType: true,
      entityLabel: true,
      changes: true,
      source: true,
      createdAt: true,
      actor: { select: TRAVELLER_SELECT },
    },
  });
  return rows.map((r) => ({
    at: r.createdAt.toISOString(),
    who: travellerName(r.actor),
    what: activityLine({
      verb: r.verb as ActivityVerb,
      entityType: r.entityType as ActivityEntityType,
      entityLabel: r.entityLabel,
      changes: r.changes,
    }),
    via: viaLabel(r.source),
  }));
}

// ---------------------------------------------------------------------------
// get_budget
// ---------------------------------------------------------------------------

/**
 * `loadBudget`'s full `BudgetResult` trimmed for a Claude connection: drops
 * `byDay` and `byChapter` (large, UI-strip-shaped) to keep the payload small.
 */
async function loadBudgetForMcp(tripId: string) {
  const { user } = await requireTripAccess(tripId);
  const budget = await loadBudget(tripId, user.id);
  return {
    homeCurrency: budget.homeCurrency,
    grandTotal: budget.grandTotal,
    byCategory: budget.byCategory,
    byStop: budget.byStop,
    missingRates: budget.missingRates,
  };
}

// ---------------------------------------------------------------------------
// list_globe_markers
// ---------------------------------------------------------------------------

async function loadGlobeMarkers() {
  const { globe } = await requireGlobeAccess();
  const markers = await db.marker.findMany({
    where: { globeId: globe.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      category: true,
      note: true,
      link: true,
      timing: true,
      city: true,
      country: true,
      countryCode: true,
    },
  });
  return {
    markers: markers.map((m) => ({
      id: m.id,
      name: m.title,
      category: m.category,
      town: m.city,
      countryCode: m.countryCode,
      when: m.timing,
      note: m.note,
      link: m.link,
    })),
  };
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export function registerReadTools(server: McpServer): void {
  server.registerTool(
    "get_trip_plan",
    {
      title: "Get trip plan",
      description:
        "Reads the trip's real plan: Stops in order with their nights and dates, Accommodation, Transport, Day titles, things to do or see, and Chapters, each day's things naming their owningStop: on a Changeover day (one day two Stops share) a thing is listed under both Stops but is owned by, and costed against, that one Stop. Each thing's openingHours (same shape as set_opening_hours) is null when not known. Each thing's tryList is its Try list (things to try, see or buy there, each with an id and whether it's been tried; null when it has none). Transport with departure/arrival places and local times (each end in its own zone; a Home end is read in the trip's Home timezone, homeTimezone, when it's set), each Stop's timezone, and the trip's Travellers. A drive (mode CAR) also has travelTime: its minutes, road distance in km and whether it is estimated, or null when its ends are not located. A dated thing to do or see that falls on no Stop's days is listed in unplacedDatedItems. Each thing lists its files by title. A Transport also lists the files of the other Transports of its booking (the same booking reference, one arriving where the next leaves), each with filedOn naming the Transport it is filed on. Read one with get_attachment, or see them all with list_attachments. To re-check one thing, use get_stop, get_item, get_transport, get_accommodation or get_day instead of reading the whole plan again.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("get_trip_plan", () => loadTripPlanForMcp(tripId)),
  );

  server.registerTool(
    "get_stop",
    {
      title: "Get stop",
      description:
        "Reads one Stop of the real plan exactly as get_trip_plan shows it: nights or dates, timezone, Pinned, Chapter, its Accommodation, its things to do, and each of its days with the Day title and the things to do scheduled on it. Each day's things name their owningStop, which on a Changeover day may be the neighbouring Stop. Each thing to do carries its openingHours and tryList (same shape as set_opening_hours / set_try_list). Use it to re-check one Stop instead of reading the whole trip.",
      inputSchema: { stopId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ stopId }) => runTool("get_stop", () => loadStopForMcp(stopId)),
  );

  server.registerTool(
    "get_item",
    {
      title: "Get thing to do",
      description:
        "Reads one thing to do or see exactly as get_trip_plan shows it, with its date and Stop, its Costs (as list_costs shows them), its files, its openingHours (same shape as set_opening_hours; null when not known), its tryList (each entry's id, text and tried; change it with set_try_list or tick_try_entry), and notesOnItem: the Notes the Travellers left on it. Its own notes field is different. That is the Item's description, part of the Item, changed with update_thing_to_do. A Note is a separate comment, added with add_note and removed with delete_note.",
      inputSchema: { itemId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ itemId }) => runTool("get_item", () => loadItemForMcp(itemId)),
  );

  server.registerTool(
    "get_transport",
    {
      title: "Get transport",
      description:
        "Reads one Transport leg exactly as get_trip_plan shows it (each end with its local time and zone, a Home end in the trip's Home timezone), with its Costs. A drive (mode CAR) also has travelTime: its minutes, road distance in km and whether it is estimated, or null when its ends are not located.",
      inputSchema: { transportId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ transportId }) => runTool("get_transport", () => loadTransportForMcp(transportId)),
  );

  server.registerTool(
    "get_accommodation",
    {
      title: "Get accommodation",
      description: "Reads one Accommodation exactly as get_trip_plan shows it, with the Stop it belongs to and its Costs.",
      inputSchema: { accommodationId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ accommodationId }) => runTool("get_accommodation", () => loadAccommodationForMcp(accommodationId)),
  );

  server.registerTool(
    "get_day",
    {
      title: "Get day",
      description:
        "Reads one day of the trip as the Day view shows it: the day's Stop (the arriving one on a Changeover day), the Day title, tonight's Accommodation, and the timeline in order; each thing names its owningStop, which on a Changeover day can be the departing Stop, and its openingHours (same shape as set_opening_hours) and its tryList. The timeline holds departures and arrivals, check-out and check-in, and timed things to do; then come the untimed things to do (anytime). Each departure, arrival, check-in and check-out, and tonight, carries its bookingState (NONE, TO_BOOK or BOOKED) and bookBy, as get_trip_plan's legs and stays do. publicHolidays lists the day's public holidays where the traveller will be, already worded, so there is no need to look them up. date is YYYY-MM-DD within the trip's dates.",
      inputSchema: { tripId: z.string(), date: isoDate },
      annotations: { readOnlyHint: true },
    },
    ({ tripId, date }) => runTool("get_day", () => loadDayForMcp(tripId, date)),
  );

  server.registerTool(
    "get_wishlist",
    {
      title: "Get wishlist",
      description: "Reads the trip's Wishlist: ideas not yet placed, with their Votes.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("get_wishlist", () => loadWishlist(tripId)),
  );

  server.registerTool(
    "get_notes",
    {
      title: "Get notes",
      description:
        "Reads the Notes on this trip: comments the Travellers left on the Trip, its Stops, things to do, Transport and Accommodation, each with its id, what it is on (targetType, targetId), who wrote it and when. A Note is never edited: remove one with delete_note and add it again with add_note. A thing to do's own notes (its description) are not Notes. They are read with get_item or get_trip_plan and changed with update_thing_to_do.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("get_notes", () => loadNotesForMcp(tripId)),
  );

  server.registerTool(
    "get_reminders",
    {
      title: "Get reminders",
      description:
        "Reads this trip's Reminders dated on or after a date (today by default), soonest first. Each carries its notes and what it is about: stopId/stopName, itemId/itemTitle or transportId/transportLabel (all null when it is about the Trip as a whole). A dismissed Reminder (Got it) is off Home and out of the Digest, so it is left out unless you pass includeDismissed: true, which also returns dismissed ones with dismissed: true.",
      inputSchema: { tripId: z.string(), fromDate: isoDate.optional(), includeDismissed: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId, fromDate, includeDismissed }) =>
      runTool("get_reminders", () => listRemindersForTrip(tripId, fromDate ?? todayISO(), { includeDismissed })),
  );

  server.registerTool(
    "get_checklists",
    {
      title: "Get checklists",
      description: "Reads the trip's pre-trip, packing, and shopping checklists, plus the Traveller's saved packing templates.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("get_checklists", () => loadChecklists(tripId)),
  );

  server.registerTool(
    "get_activity",
    {
      title: "Get activity",
      description: "Reads this trip's recent Activity, newest first.",
      inputSchema: {
        tripId: z.string(),
        since: z.string().datetime().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ tripId, since, limit }) => runTool("get_activity", () => loadActivity(tripId, since, limit ?? 50)),
  );

  server.registerTool(
    "get_budget",
    {
      title: "Get budget",
      description: "Reads the trip's budget roll-up in its home currency: grand total, by category, by stop, and currencies missing an exchange rate.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("get_budget", () => loadBudgetForMcp(tripId)),
  );

  server.registerTool(
    "get_flags",
    {
      title: "Get flags",
      description:
        "Reads the trip's health flags: things worth a second look, such as a stop with no accommodation booked, a packed day, a thing to do on a day it is closed, a ticket you would be late for, a booking due soon, too little time to get between two things to do, or a drive whose times are shorter than the road takes. A drive flag and a very short stay flag have a flagId, like a travel-time flag; markedFine lists the flags a Traveller marked fine, by whom and when: a travel-time one shows again when either thing's time or place or the travel time changes, a very short stay when that Stop's number of nights changes. " +
          "When the journey out or home stops short of Home (at an airport or station), its flag has a shortfall: direction (out or home) and pointName, the place it stops at. Other flags have shortfall null. When it can be worked out, that flag also has a readyLeg: the missing leg filled in, with direction (out: Home to the point; home: the point to Home), mode (CAR or WALK), point (name, placeId, lat, lng, countryCode, timezone), depAt and arrAt (ISO, null when the leg it joins has no time), minutes and estimated. " +
          "To add a readyLeg, call add_transport with its mode, depAt and arrAt as given, without working out times yourself: for out, depIsHome true and arrPlace the point's name; for home, depPlace the point's name and arrIsHome true. When depAt or arrAt is null, ask the Traveller for that time before adding it. " +
          "A flag with a shortfall and readyLeg null still means the leg between that point and Home: never a leg from or to a stop. Ask the Traveller how and when, then add it with the point's name as arrPlace (out, depIsHome true) or depPlace (home, arrIsHome true). Other flags have readyLeg null. " +
          "A drive or walk flag whose times are shorter than its Travel time also has suggestedArrAt: the arrival (ISO) that fits its Travel time, departure plus the road or walk time. To fix it, call update_transport with that value as arrAt; departure never moves. Other flags have suggestedArrAt null.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("get_flags", () => loadFlagsForMcp(tripId)),
  );

  server.registerTool(
    "list_costs",
    {
      title: "List costs",
      description:
        "Lists the trip's individual Costs on the real plan: amount in its own currency and in the home currency (null when no exchange rate is known), paid or unpaid with due date, Before you go or On the trip, and what it belongs to. On a Cost, amount is its cost amount and paid is what was paid, both before any Refund, in paid.currency: the Cost's own currency or the Trip's Home currency, whichever the payment was recorded in; refund is the Refund, in the currency that was paid; net is what it has actually cost so far (paid less a received Refund, or the cost amount while unpaid; in net.currency); home is the cost amount less a received Refund, in the Home currency. unpaidOnly keeps unpaid Costs; dueWithinDays keeps unpaid Costs due within that many days (overdue included). Soonest due first.",
      inputSchema: {
        tripId: z.string(),
        unpaidOnly: z.boolean().optional(),
        dueWithinDays: z.number().int().min(0).max(366).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ tripId, unpaidOnly, dueWithinDays }) => runTool("list_costs", () => loadCostsForMcp(tripId, { unpaidOnly, dueWithinDays })),
  );

  server.registerTool(
    "list_attachments",
    {
      title: "List attachments",
      description:
        "Lists the trip's files (tickets, confirmations, screenshots) on the real plan: title, type, size, who uploaded it, and what it's attached to: the trip itself, a Stop, Transport, Accommodation or thing to do. Read one with get_attachment.",
      inputSchema: { tripId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ tripId }) => runTool("list_attachments", () => loadAttachmentIndexForMcp(tripId)),
  );

  server.registerTool(
    "get_attachment",
    {
      title: "Get attachment",
      description:
        "Reads one file from list_attachments or a plan item's files. Images come back as images (up to 3 MB); PDFs come back as their text (up to 10 MB; a scanned PDF with no text layer says so). Other file types can't be read here.",
      inputSchema: { attachmentId: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ attachmentId }) => runToolContent("get_attachment", () => loadAttachmentContentForMcp(attachmentId)),
  );

  server.registerTool(
    "list_globe_markers",
    {
      title: "List globe markers",
      description: "Lists the Traveller's Globe markers.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () => runTool("list_globe_markers", () => loadGlobeMarkers()),
  );
}

import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTripAccess } from "@/lib/guards";
import { sortChecklist } from "@/lib/checklists";
import { listTemplates } from "@/server/actions/checklists";
import { Checklist } from "@/components/trip/checklist";
import { PackingList } from "@/components/trip/packing-list";
import { buildPackingSections } from "@/lib/packing-sections";
import { canSeePackingItem, type PackingViewer } from "@/lib/packing-access";
import { ShoppingList } from "@/components/trip/shopping-list";
import { buildShoppingEntries, shoppingOpenCount } from "@/lib/shopping-list";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import { PackingTemplatesBar } from "@/components/trip/packing-templates-bar";
import { ChecklistsLayout } from "./checklists-layout";
import type { ChecklistKind } from "@/lib/enum-values";
import { REAL_PLAN } from "@/lib/plan-scope";
import { tripTodayISO } from "@/lib/trip-today";
import { listDismissedReminders, listRemindersForTrip, readReminderAboutOptions } from "@/lib/reminder-reads";
import { RemindersCard } from "@/components/trip/reminders-card";
import { tripEyebrow } from "@/lib/plan/plan-model";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";

export const metadata: Metadata = { title: "Checklists" };

/**
 * PageHeader meta (AUDIT.md Checklists): "{to do} to do · {packed} packed of
 * {total}", dropping either half when its kind has no items at all — a Trip
 * with no packing list yet shouldn't read "0 packed of 0". Exported for
 * tests.
 */
export function checklistsMeta(pretrip: { done: boolean }[], packing: { done: boolean }[]): string | undefined {
  const todo = pretrip.filter((i) => !i.done).length;
  const packed = packing.filter((i) => i.done).length;
  const parts: string[] = [];
  if (pretrip.length) parts.push(`${todo} to do`);
  if (packing.length) parts.push(`${packed} packed of ${packing.length}`);
  return parts.join(" · ") || undefined;
}

export default async function ChecklistsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  const { user } = await requireTripAccess(tripId);

  // One wave after the gate (spec 2026-10-06 §C). Reminders live here at every
  // width (Task 16): the desktop Home shows them only as "Sort these out" rows
  // in their last week, so this is where a Traveller lists and adds them.
  // "today" is the trip's, never the machine's, so Reminders chain on the
  // Stops. Real plan only, like Home — Reminders are about the Trip, not a
  // variant. `.then((rows) => rows)`: one settled promise for both consumers.
  const stopsPromise = db.stop
    .findMany({
      where: { tripId, ...REAL_PLAN },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, sortOrder: true, timezone: true, arriveDate: true, departDate: true },
    })
    .then((rows) => rows);
  const tripPromise = db.trip.findUnique({
    where: { id: tripId },
    select: { name: true, startDate: true, packingListsOpen: true, homeTimezone: true },
  });
  const [trip, slug, rawItems, members, templates, stopsRaw, reminders, dismissedReminders, aboutOptions] = await Promise.all([
    tripPromise,
    tripSlugFor(tripId),
    // All checklist items for this trip
    db.checklistItem.findMany({
      where: { tripId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        kind: true,
        text: true,
        done: true,
        dueDate: true,
        sortOrder: true,
        buy: true,
        assignedTo: { select: TRAVELLER_SELECT },
        ownerId: true,
        owner: { select: TRAVELLER_SELECT },
        packedBy: { select: TRAVELLER_SELECT },
      },
    }),
    // Trip members for the assignee picker
    db.tripMember.findMany({ where: { tripId }, orderBy: { createdAt: "asc" }, select: { user: { select: TRAVELLER_SELECT } } }),
    // The current user's packing templates
    listTemplates(),
    stopsPromise,
    Promise.all([stopsPromise, tripPromise]).then(([rows, t]) => listRemindersForTrip(tripId, tripTodayISO(rows, t?.homeTimezone), { includePast: true })),
    // The only place a dismissed Reminder about the Trip as a whole can come back.
    listDismissedReminders(tripId),
    readReminderAboutOptions(tripId),
  ]);

  const memberList = members.map((m) => m.user);
  const today = tripTodayISO(stopsRaw, trip?.homeTimezone);
  const viewer: PackingViewer = { userId: user.id, open: trip?.packingListsOpen ?? false };

  // Split into kinds and sort
  const pretripItems = sortChecklist(
    rawItems.filter((i) => i.kind === "PRETRIP"),
  );
  const packingItems = sortChecklist(
    rawItems.filter((i) => i.kind === "PACKING" && canSeePackingItem(i.ownerId, viewer)),
  );
  const shoppingItems = sortChecklist(
    rawItems.filter((i) => i.kind === "SHOPPING"),
  );

  // Cast kind to the proper type (it comes as string from Prisma)
  const typedPretripItems = pretripItems.map((i) => ({
    ...i,
    kind: i.kind as ChecklistKind,
    dueDate: i.dueDate ?? null,
  }));
  const packingSections = buildPackingSections(packingItems, memberList, viewer);
  const packingCounted = [...packingSections.mine, ...packingSections.shared];

  // Shopping tab (spec 2026-10-02 §G): Packing items flagged to buy, plus
  // standalone SHOPPING items. Count badge = NEEDED packing + unticked
  // standalone — the Checklists meta line and Home counts are unchanged.
  const shoppingEntries = buildShoppingEntries(packingItems, shoppingItems, viewer);
  const shoppingOpen = shoppingOpenCount(shoppingEntries);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={tripEyebrow(trip?.name ?? "", trip?.startDate ?? null)}
        title="Checklists"
        meta={checklistsMeta(pretripItems, packingCounted)}
        trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
      />

      <ChecklistsLayout
        panels={[
          {
            value: "pretrip",
            label: (
              <>
                Pre-trip
                {pretripItems.length > 0 && (
                  <span className="rounded-full border-2 border-border bg-card px-1.5 text-[11px] font-extrabold tabular-nums text-foreground">
                    {pretripItems.filter((i) => !i.done).length}
                  </span>
                )}
              </>
            ),
            content: (
              <div className="flex flex-col gap-4">
                <Checklist
                  tripId={tripId}
                  kind="PRETRIP"
                  items={typedPretripItems}
                  members={memberList}
                  showDueDate
                  showAssignee
                />
              </div>
            ),
          },
          {
            value: "packing",
            label: (
              <>
                Packing
                {packingSections.total > 0 && (
                  <span className="rounded-full border-2 border-border bg-card px-1.5 text-[11px] font-extrabold tabular-nums text-foreground">
                    {packingSections.total - packingSections.packed}
                  </span>
                )}
              </>
            ),
            content: (
              <div className="flex flex-col gap-4">
                {/* Templates bar — above the list */}
                <PackingTemplatesBar tripId={tripId} templates={templates} />

                <PackingList
                  tripId={tripId}
                  sections={packingSections}
                  viewerId={user.id}
                  open={viewer.open}
                />
              </div>
            ),
          },
          {
            value: "shopping",
            label: (
              <>
                Shopping
                {shoppingEntries.length > 0 && (
                  <span className="rounded-full border-2 border-border bg-card px-1.5 text-[11px] font-extrabold tabular-nums text-foreground">
                    {shoppingOpen}
                  </span>
                )}
              </>
            ),
            content: (
              <div className="flex flex-col gap-4">
                <ShoppingList tripId={tripId} entries={shoppingEntries} />
              </div>
            ),
          },
          {
            value: "reminders",
            label: "Reminders",
            bare: true,
            content: (
              <RemindersCard
                tripId={tripId}
                reminders={reminders}
                dismissed={dismissedReminders}
                today={today}
                about={aboutOptions}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

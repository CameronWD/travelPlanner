import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { REAL_PLAN } from "@/lib/plan-scope";
import { requireTripAccess } from "@/lib/guards";
import { isAdminEmail } from "@/lib/admin";
import { listShareLinks } from "@/server/actions/share";
import { getCalendarFeed } from "@/server/actions/calendar-feed";
import { getDigestSettings } from "@/server/actions/digest";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TripDetailsForm } from "@/components/trip/settings/trip-details-form";
import { CoverImageField } from "@/components/trip/settings/cover-image-field";
import { InvitePanel } from "@/components/trip/settings/invite-panel";
import { TravellerDetailsList } from "@/components/trip/settings/traveller-details-list";
import { ShareLinksPanel } from "@/components/trip/settings/share-links-panel";
import { CalendarFeedPanel } from "@/components/trip/settings/calendar-feed-panel";
import { DigestPanel } from "@/components/trip/settings/digest-panel";
import { DrivingEstimatesPanel } from "@/components/trip/settings/driving-estimates-panel";
import { DangerZone } from "@/components/trip/settings/danger-zone";
import { DuplicateTripDialog } from "@/components/trip/duplicate-trip-dialog";
import { ChaptersManager } from "@/components/trip/chapters-manager";
import { PackingListsSwitch } from "@/components/trip/settings/packing-lists-switch";
import { WhatsAroundSwitch } from "@/components/trip/settings/whats-around-switch";
import { ChaptersSwitch } from "@/components/trip/settings/chapters-switch";
import { SavedForOffline } from "@/components/trip/settings/saved-for-offline";
import { TRAVELLER_SELECT } from "@/lib/traveller";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";

export const metadata: Metadata = { title: "Settings" };

/**
 * Companion-column grid for the settings cards (LA-046, spec §3): below
 * `lg` a single stack, as today; from `lg` up, two columns grouped like the
 * kit's desktop reference (trip-content cards on the left, outward-facing
 * ones on the right — see the column split below). Exported for tests.
 *
 * The DOM keeps the phone order (I-4): Details, Travellers, Sharing,
 * Calendar feed, Offline, Digest, More settings (Chapters, What’s around,
 * Packing lists, Driving estimates), Danger zone. The two multi-card groups
 * are `contents` below lg (so every card is a direct one-column grid item)
 * and flex columns from lg; each slot is then placed explicitly. Rows are
 * `auto 1fr auto`: Details and the right group share row 1, Offline and
 * Digest open row 2 on the left with the Danger zone at the top of row 2 on
 * the right, and More settings opens row 3.
 */
export const SETTINGS_GRID_CLASS =
  "grid grid-cols-1 items-start gap-3.5 lg:grid-cols-2 lg:grid-rows-[auto_1fr_auto]";

/** A multi-card slot: dissolves into the grid below lg, a flex column from lg. */
const SLOT_GROUP_CLASS = "contents lg:flex lg:flex-col lg:gap-3.5";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  const { user, membership } = await requireTripAccess(tripId);
  // Admins get the Danger zone (Duplicate + Delete) on any trip they are a
  // member of. They are still not owners for anything else. See ADR 0045.
  const isOwner = membership.role === "owner";
  const canManageTrip = isOwner || isAdminEmail(user.email);

  // Policy (not a BND-2 spelling exemption): this dated view deliberately
  // always shows the real plan and ignores `?plan=` — see
  // docs/archive/architecture-sitrep-2026-09-22.md. Never wire in a variable plan here.

  const trip = await db.trip.findUnique({
    where: { id: tripId },
    select: {
      id: true,
      name: true,
      startDate: true,
      endDate: true,
      hardEndDate: true,
      coverImageKey: true,
      coverFocalX: true,
      coverFocalY: true,
      coverAspect: true,
      homeCurrency: true,
      homeName: true,
      homeTimezone: true,
      roundTrip: true,
      drivingWindingFactor: true,
      drivingAvgSpeedKph: true,
      chaptersEnabled: true,
      forksEnabled: true,
      whatsAroundEnabled: true,
      packingListsOpen: true,
      members: {
        select: {
          userId: true,
          role: true,
          travelNumber: true,
          user: {
            select: {
              ...TRAVELLER_SELECT,
              email: true,
              travellerDetails: { select: { mobile: true, emergencyName: true, emergencyPhone: true, bankDetails: true } },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      invites: {
        where: { acceptedAt: null },
        select: { id: true, email: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!trip) notFound();

  const [slug, shareLinks, calendarFeed, digestSettings, chapters] = await Promise.all([
    tripSlugFor(tripId),
    listShareLinks(tripId),
    getCalendarFeed(tripId),
    getDigestSettings(tripId),
    // A disabled trip renders as if it had no chapters (Task 13) — skip the
    // query entirely rather than fetch-then-discard.
    trip.chaptersEnabled
      ? db.chapter.findMany({
          where: { tripId, ...REAL_PLAN },
          orderBy: { startDate: "asc" },
          select: {
            id: true,
            name: true,
            colour: true,
            startDate: true,
            endDate: true,
          },
        })
      : Promise.resolve([]),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={trip.name} title="Settings" trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />} />

      <div className={SETTINGS_GRID_CLASS}>
        <div data-slot="settings-slot" className="lg:col-start-1 lg:row-start-1">
          {/* ── Trip details ── */}
          <Card>
            <CardHeader className="p-5 pb-0">
              <CardTitle className="font-display text-base font-bold tracking-tight">Trip details</CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-3">
              <div className="mb-6">
                <CoverImageField
                  tripId={tripId}
                  hasCover={trip.coverImageKey != null}
                  coverVersion={trip.coverImageKey}
                  focalX={trip.coverFocalX}
                  focalY={trip.coverFocalY}
                  aspect={trip.coverAspect}
                />
              </div>
              <TripDetailsForm
                tripId={tripId}
                defaultValues={{
                  name: trip.name,
                  // A date-less trip renders empty date inputs.
                  startDate: trip.startDate ?? "",
                  endDate: trip.endDate ?? "",
                  hardEndDate: trip.hardEndDate ?? "",
                  homeCurrency: trip.homeCurrency,
                  homeName: trip.homeName,
                  homeTimezone: trip.homeTimezone,
                  roundTrip: trip.roundTrip,
                  forksEnabled: trip.forksEnabled,
                }}
              />
            </CardContent>
          </Card>

        </div>

        <div data-slot="settings-slot" className={cn(SLOT_GROUP_CLASS, "lg:col-start-2 lg:row-start-1")}>
          {/* ── Travellers ── */}
          <Card id="travellers" className="scroll-mt-20 md:scroll-mt-6">
            <CardHeader className="p-5 pb-0">
              <CardTitle className="font-display text-base font-bold tracking-tight">Travellers</CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-3">
              <InvitePanel
                tripId={tripId}
                members={trip.members}
                pendingInvites={trip.invites}
                canInvite={canManageTrip}
                currentUserId={user.id}
                viewerIsOwner={isOwner}
              />
              <TravellerDetailsList
                tripId={tripId}
                currentUserId={user.id}
                rows={trip.members.map((m) => ({
                  userId: m.userId,
                  user: m.user,
                  travelNumber: m.travelNumber,
                  details: m.user.travellerDetails,
                }))}
              />
            </CardContent>
          </Card>

          {/* ── Sharing ── */}
          <Card id="sharing" className="scroll-mt-20 md:scroll-mt-6">
            <CardContent className="p-5">
              <ShareLinksPanel tripId={tripId} initialLinks={shareLinks} />
            </CardContent>
          </Card>

          {/* ── Calendar feed ── */}
          <Card>
            <CardHeader className="p-5 pb-0">
              <CardTitle className="font-display text-base font-bold tracking-tight">Calendar feed</CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-3">
              <p className="text-xs text-muted-foreground max-w-reading">
                Subscribe to this trip in Google, Apple or Outlook Calendar. Updates one-way as you
                edit the itinerary.
              </p>
              <CalendarFeedPanel
                tripId={tripId}
                initialToken={calendarFeed?.token ?? null}
                initialFilter={
                  calendarFeed
                    ? {
                        includeTransport: calendarFeed.includeTransport,
                        includeAccommodation: calendarFeed.includeAccommodation,
                        includeActivities: calendarFeed.includeActivities,
                      }
                    : undefined
                }
                initialAlarms={
                  calendarFeed
                    ? {
                        alarmTransport: calendarFeed.alarmTransport,
                        alarmCheckOut: calendarFeed.alarmCheckOut,
                      }
                    : undefined
                }
              />
            </CardContent>
          </Card>
        </div>

        <div data-slot="settings-slot" className={cn(SLOT_GROUP_CLASS, "lg:col-start-1 lg:row-start-2")}>
          {/* ── Offline — the Trip you last opened is Saved for offline on its
              own (ADR 0016); this row says whether that finished and lets you
              run it again after more planning. ── */}
          <Card id="offline" className="scroll-mt-20 md:scroll-mt-6">
            <CardHeader className="p-5 pb-0">
              <CardTitle className="font-display text-base font-bold tracking-tight">Offline</CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-3">
              <p className="text-xs text-muted-foreground max-w-reading">
                Opening this trip saves its pages, photo and files on this device so you can
                read them without a connection. Plan changes still need one.
              </p>
              <div className="mt-3">
                <SavedForOffline tripId={tripId} />
              </div>
            </CardContent>
          </Card>
          {/* ── Digest — the app's own outward push, above the Calendar feed
              card because the two are the trip's outward-delivery sections. ── */}
          <Card>
            <CardHeader className="p-5 pb-0">
              <CardTitle className="font-display text-base font-bold tracking-tight">Digest</CardTitle>
            </CardHeader>
            <CardContent className="p-5 pt-3">
              <DigestPanel tripId={tripId} initial={digestSettings} />
            </CardContent>
          </Card>

        </div>

        <div data-slot="settings-slot" className="lg:col-start-1 lg:row-start-3">
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-extrabold text-muted-foreground hover:text-foreground">
              <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
              More settings
            </summary>
            <div className="mt-2 flex flex-col gap-3.5">
              {/* ── Chapters — the switch is always visible (Task 21a, spec §D9);
                  the manager below it only shows once chapters are turned on. ── */}
              <Card>
                <CardHeader className="p-5 pb-0">
                  <CardTitle className="font-display text-base font-bold tracking-tight">Chapters</CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-3">
                  <ChaptersSwitch tripId={tripId} enabled={trip.chaptersEnabled} />
                  {trip.chaptersEnabled && (
                    <div className="border-t-2 border-muted pt-4 mt-4">
                      <ChaptersManager tripId={tripId} chapters={chapters} />
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="p-5 pb-0">
                  <CardTitle className="font-display text-base font-bold tracking-tight">What’s around</CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-3">
                  <WhatsAroundSwitch tripId={tripId} enabled={trip.whatsAroundEnabled} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="p-5 pb-0">
                  <CardTitle className="font-display text-base font-bold tracking-tight">Packing lists</CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-3">
                  <PackingListsSwitch tripId={tripId} open={trip.packingListsOpen} />
                </CardContent>
              </Card>

              {/* ── Driving estimates ── */}
              <Card>
                <CardHeader className="p-5 pb-0">
                  <CardTitle className="font-display text-base font-bold tracking-tight">Driving estimates</CardTitle>
                </CardHeader>
                <CardContent className="p-5 pt-3">
                  <p className="text-xs text-muted-foreground max-w-reading">
                    Tune the offline estimates used to flag long driving days. These are rough guides, not
                    navigation ETAs.
                  </p>
                  <DrivingEstimatesPanel
                    tripId={tripId}
                    initialWindingFactor={trip.drivingWindingFactor}
                    initialAvgSpeedKph={trip.drivingAvgSpeedKph}
                  />
                </CardContent>
              </Card>
            </div>
          </details>
        </div>

        {/* ── Danger zone (owner or admin) — includes Duplicate ── */}
        {canManageTrip && (
          <div data-slot="settings-slot" className="lg:col-start-2 lg:row-start-2">
            <Card className="bg-destructive/5 border-destructive/30">
              <CardHeader className="p-5 pb-0">
                <CardTitle className="font-display text-base font-bold tracking-tight text-destructive">Danger zone</CardTitle>
              </CardHeader>
              <CardContent className="p-5 pt-3">
                <div className="flex flex-wrap gap-2.5">
                  <DuplicateTripDialog tripId={tripId} tripName={trip.name} />
                  <DangerZone tripId={tripId} tripName={trip.name} />
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

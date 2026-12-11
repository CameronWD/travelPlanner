import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, MapPin, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { REAL_PLAN, WISHLIST_IDEA_WHERE } from "@/lib/plan-scope";
import { requireTripAccess } from "@/lib/guards";
import { tripPath } from "@/lib/trip-path";
import { tripEyebrow } from "@/lib/plan/plan-model";
import { buildItinerary } from "@/lib/itinerary";
import { loadDayTitles } from "@/lib/day-titles-loader";
import { loadHolidayLines } from "@/lib/holidays/trip-days";
import { readPlan } from "@/lib/plan-reads";
import { NeedsDatesEmpty } from "@/components/trip/needs-dates-empty";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { CalendarViews, CalendarViewSwitch } from "@/components/trip/calendar-views";
import { PageHeader } from "@/components/ui/page-header";
import { TripHeaderTrailing } from "@/components/trip/trip-header-trailing";
import type { TransportMode } from "@/lib/enum-values";
import { tripTodayISO } from "@/lib/trip-today";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { user } = await requireTripAccess(tripId);

  // Policy (not a BND-2 spelling exemption): this dated view deliberately
  // always shows the real plan and ignores `?plan=` — see
  // docs/archive/architecture-sitrep-2026-09-22.md. Never wire in a variable plan here.
  const rows = await readPlan(tripId, user.id, null);
  const { trip } = rows;
  const slug = trip.slug ?? tripId;
  const v = rows.visibility;

  // Hidden Stops keep their shell; every Stop and dated Item carries its
  // Surprise view for the badge, and a hidden real-plan Item shows as a
  // placeholder titled "Surprise" on its date and time (all applied by
  // readPlan already) — a dated calendar has no place for rough Stops or
  // undated Items.
  const stops = rows.stops.filter((s) => s.arriveDate);
  const items = rows.items.filter((i) => i.date);
  const transports = rows.transports;
  const accommodations = rows.accommodations;

  // Wishlist ideas are trip-wide, not owned by any Plan (CONTEXT.md "Plan"),
  // so they stay their own read rather than going through readPlan.
  const wishlistItems = await db.item.findMany({
    where: { tripId, ...REAL_PLAN, ...WISHLIST_IDEA_WHERE, ...v.where.item },
    orderBy: { sortOrder: "asc" },
    select: { id: true, title: true, category: true, stopId: true },
  });

  const eyebrow = tripEyebrow(trip.name, trip.startDate);
  const hasDates = Boolean(trip.startDate && trip.endDate);
  const hasCalendar = hasDates && stops.length > 0;

  // Graceful empty state — no stops, or a date-less trip, means there is no
  // dated calendar to project. Kit copy: states.jsx `Days`.
  let body: React.ReactNode;
  if (!hasDates && trip.startDate != null && rows.stops.length > 0) {
    body = (
      <NeedsDatesEmpty
        firmable
        planHref={tripPath(slug, "/plan")}
        icon={CalendarDays}
        tone="sun"
        fallback={null}
      />
    );
  } else if (!hasDates) {
    body = (
      <EmptyState
        icon={CalendarDays}
        tone="sun"
        title="No dates yet"
        description="Pick when you leave and your stops fill the calendar."
        action={
          <Button asChild>
            <Link prefetch={false} href={tripPath(slug, "/settings")}>
              <CalendarDays aria-hidden="true" />
              Set dates
            </Link>
          </Button>
        }
      />
    );
  } else if (stops.length === 0) {
    body = (
      <EmptyState
        icon={MapPin}
        tone="teal"
        title="No stops yet"
        description="Add the first place you’re going and it lands on the calendar."
        action={
          <Button asChild>
            {/* `?add=stop` is the Plan page's existing open-the-add-stop-sheet param
                (ItineraryManager reads it via useSearchParams and strips it). */}
            <Link prefetch={false} href={tripPath(slug, "/plan?add=stop")}>
              <Plus aria-hidden="true" />
              Add a stop
            </Link>
          </Button>
        }
      />
    );
  } else {
    const itinerary = buildItinerary({
      startDate: trip.startDate!,
      endDate: trip.endDate!,
      // Non-null at runtime: the query filters rough (date-less) stops out.
      stops: stops.map((s) => ({
        id: s.id,
        name: s.name,
        country: s.country,
        timezone: s.timezone ?? "UTC",
        arriveDate: s.arriveDate!,
        departDate: s.departDate!,
        sortOrder: s.sortOrder,
      })),
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        category: item.category,
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime,
        stopId: item.stopId,
        address: item.address,
        link: item.link,
        booking: item.booking,
        bookingState: item.bookingState,
        bookingStateSet: item.bookingStateSet,
        nothingToAttach: item.nothingToAttach,
        bookBy: item.bookBy,
        slotTime: item.slotTime,
        arriveByMinutes: item.arriveByMinutes,
        refundable: item.refundable,
        notes: item.notes,
        hiddenFromShares: item.hiddenFromShares,
        surprise: item.surprise,
        skipped: item.skipped,
      })),
      transports: transports.map((t) => ({
        id: t.id,
        mode: t.mode as TransportMode,
        fromStopId: t.fromStopId,
        toStopId: t.toStopId,
        depPlace: t.depPlace,
        arrPlace: t.arrPlace,
        depAt: t.depAt,
        arrAt: t.arrAt,
        reference: t.reference,
        bookingState: t.bookingState,
        bookingStateSet: t.bookingStateSet,
        nothingToAttach: t.nothingToAttach,
        bookBy: t.bookBy,
        notes: t.notes,
        depIsHome: t.depIsHome,
        arrIsHome: t.arrIsHome,
        depTimezone: t.depTimezone,
        depPlaceId: t.depPlaceId,
        arrPlaceId: t.arrPlaceId,
        arrTimezone: t.arrTimezone,
      })),
      accommodations: accommodations.map((a) => ({
        id: a.id,
        stopId: a.stopId,
        name: a.name,
        address: a.address,
        checkIn: a.checkIn,
        checkOut: a.checkOut,
        checkInTime: a.checkInTime,
        checkOutTime: a.checkOutTime,
        confirmation: a.confirmation,
        bookingState: a.bookingState,
        bookingStateSet: a.bookingStateSet,
        nothingToAttach: a.nothingToAttach,
        bookBy: a.bookBy,
        notes: a.notes,
      })),
      homeTimezone: trip.homeTimezone,
    });

    const agendaToday = tripTodayISO(stops, trip.homeTimezone);

    // Day titles (CONTEXT.md "Day title", Task 5, spec §H) — shown under the
    // date on both the agenda and month views, truncated; not in the Calendar
    // feed. `stops` above is already dated + real-plan scoped; a hidden
    // Surprise Stop's titles are inside it, so its rows are never read.
    const hiddenStopIds = new Set(v.hiddenStopIds);
    const dayTitles = Object.fromEntries(
      await loadDayTitles(
        stops
          .filter((s) => !hiddenStopIds.has(s.id))
          .map((s) => ({ id: s.id, arriveDate: s.arriveDate, departDate: s.departDate })),
      ),
    );

    const holidayDates = Object.fromEntries(await loadHolidayLines(tripId, itinerary.map((d) => d.dateISO)));

    body = (
      <CalendarViews
        tripId={tripId}
        days={itinerary}
        tripStart={trip.startDate!}
        tripEnd={trip.endDate!}
        wishlistItems={wishlistItems}
        todayISO={agendaToday}
        dayTitles={dayTitles}
        holidayDates={holidayDates}
        stopNames={Object.fromEntries(rows.stops.map((s) => [s.id, s.name]))}
        homeBaseName={trip.homeName}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={eyebrow}
        title="Calendar"
        actions={hasCalendar ? <CalendarViewSwitch /> : undefined}
        trailing={<TripHeaderTrailing tripId={tripId} slug={slug} />}
      />
      {hasCalendar && (
        // PageHeader hides `actions` below md (controller ruling, Task 22) —
        // this phone-only copy keeps the Month/Agenda switch reachable there.
        // Both copies read/write the same module-level store (calendar-views.tsx),
        // so they always agree without any prop threading between them.
        <div className="md:hidden" data-slot="calendar-mobile-view-switch">
          <CalendarViewSwitch />
        </div>
      )}
      {body}
    </div>
  );
}

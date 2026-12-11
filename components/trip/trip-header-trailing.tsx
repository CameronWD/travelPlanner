import { readTripShell, readUnreadActivityCount, readRecentActivity, readForks } from "@/lib/trip-shell-reads";
import { tripTodayISO } from "@/lib/trip-today";
import { computeTripPhase, showForkSwitcher } from "@/lib/trip-phase";
import { ForkSwitcherLazy } from "@/components/trip/fork-switcher-lazy";
import { NotificationBell } from "@/components/trip/notification-bell";
import { ShareTripButton } from "@/components/trip/share-chooser";
import { TripSwitcherFromContext } from "@/components/shell/trip-switcher";

/**
 * What the trip layout's header carried beside the name, for PageHeader's
 * trailing slot (spec §A): the compact switcher pill (768–1279px; the sidebar
 * card takes over from xl), the fork switcher exactly when the layout shows
 * it, and the bell. Reads are request-cached, so the layout's own copies are
 * free on a cold load.
 */
export async function TripHeaderTrailing({ tripId }: { tripId: string; slug: string }) {
  const trip = await readTripShell(tripId);
  if (!trip) return null;
  const phase = computeTripPhase({ startDate: trip.startDate, endDate: trip.endDate, today: tripTodayISO(trip.stops, trip.homeTimezone) });
  const canShowForkSwitcher = showForkSwitcher(trip.forksEnabled, phase);
  const [unreadCount, recent, forks] = await Promise.all([
    readUnreadActivityCount(tripId),
    readRecentActivity(tripId, 10),
    canShowForkSwitcher ? readForks(tripId) : Promise.resolve([]),
  ]);
  return (
    <div data-slot="trip-header-trailing" className="flex items-center gap-2">
      <div className="hidden md:flex xl:hidden">
        <TripSwitcherFromContext tripId={tripId} fallbackName={trip.name} variant="pill" />
      </div>
      {canShowForkSwitcher ? <ForkSwitcherLazy tripId={tripId} forks={forks} phase={phase} /> : null}
      <ShareTripButton />
      <NotificationBell tripId={tripId} unreadCount={unreadCount} recent={recent} />
    </div>
  );
}

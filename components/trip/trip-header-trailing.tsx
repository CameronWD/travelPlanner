import { readTripShell, readUnreadActivityCount, readRecentActivity } from "@/lib/trip-shell-reads";
import { NotificationBell } from "@/components/trip/notification-bell";
import { ShareTripButton } from "@/components/trip/share-chooser";
import { TripSwitcherFromContext } from "@/components/shell/trip-switcher";

/**
 * What the trip layout's header carried beside the name, for PageHeader's
 * trailing slot (spec §A): the compact switcher pill (768–1279px; the sidebar
 * card takes over from xl), and the bell. Reads are request-cached, so the layout's own copies are
 * free on a cold load.
 */
export async function TripHeaderTrailing({ tripId }: { tripId: string; slug: string }) {
  const trip = await readTripShell(tripId);
  if (!trip) return null;
  const [unreadCount, recent] = await Promise.all([
    readUnreadActivityCount(tripId),
    readRecentActivity(tripId, 10),
  ]);
  return (
    <div data-slot="trip-header-trailing" className="flex items-center gap-2">
      <div className="hidden md:flex xl:hidden">
        <TripSwitcherFromContext tripId={tripId} fallbackName={trip.name} variant="pill" />
      </div>
      <ShareTripButton />
      <NotificationBell tripId={tripId} unreadCount={unreadCount} recent={recent} />
    </div>
  );
}

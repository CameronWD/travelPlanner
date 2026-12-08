import type { Metadata } from "next";
import { requireUser } from "@/lib/guards";
import { db } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin";
import { TRAVELLER_SELECT, type TravellerLike } from "@/lib/traveller";
import { listDevices } from "@/server/actions/devices";
import { listConnectedApps } from "@/server/actions/connected-apps";
import { listDigestSettingsForUser } from "@/server/actions/digest";
import { getDispatcherHealth } from "@/server/actions/cron-health";
import { Card, CardTitle } from "@/components/ui/card";
import { ProfileCard } from "@/components/account/profile-card";
import { DevicesPanel } from "@/components/account/devices-panel";
import { ConnectedAppsPanel } from "@/components/account/connected-apps-panel";
import { TripDigestsPanel } from "@/components/account/trip-digests-panel";
import { DispatcherHealth } from "@/components/account/dispatcher-health";
import { PhoneExtras } from "@/components/account/phone-extras";
import { countAdminQueue } from "@/lib/admin-queue-loader";
import { EMPTY_ADMIN_QUEUE, type AdminQueue } from "@/lib/admin-queue";
import { TravellerDetailsForm } from "@/components/account/traveller-details-card";
import { AdminQueueCard } from "@/components/account/admin-queue-card";

export const metadata: Metadata = { title: "Account" };

/**
 * TEEPEE's first account-scoped screen (as opposed to trip-scoped).
 *
 * Devices belong to a Traveller, not a Trip — rendering that account-wide
 * fact inside one Trip's Settings is a large part of why a dead device stayed
 * invisible in production (ADR 0048). This page gives Devices, and the
 * per-trip Digest switches, a home that isn't any one Trip. The Profile
 * photo and display name (CONTEXT.md) belong here too, for the same reason
 * — set once, read on every Trip and the Globe.
 */
export default async function AccountPage() {
  const user = await requireUser();

  const [profile, devices, trips, dispatcherHealth, travellerDetails, connectedApps] = await Promise.all([
    db.user.findUnique({
      where: { id: user.id },
      select: { ...TRAVELLER_SELECT, email: true },
    }),
    // The page cannot know this browser's endpoint; DevicesPanel resolves
    // `isThisDevice` itself once it has read the local state.
    listDevices(null),
    listDigestSettingsForUser(),
    getDispatcherHealth(),
    db.travellerDetails.findUnique({
      where: { userId: user.id },
      select: { mobile: true, emergencyName: true, emergencyPhone: true, bankDetails: true },
    }),
    listConnectedApps(),
  ]);

  // requireUser() succeeded, so this Traveller's own row exists; the
  // fallback is just belt-and-braces against a row vanishing mid-request.
  const profileUser: TravellerLike = profile ?? {
    id: user.id,
    name: null,
    image: null,
    displayName: null,
    photoKey: null,
    photoUpdatedAt: null,
    photoFocalX: null,
    photoFocalY: null,
    email: null,
  };

  // One instant for the whole page, computed on the server so the client
  // components below cannot disagree with the server pass (CD-05).
  const now = new Date();

  // Spec D4: phones lose the top bar on trips-level pages, so what it used to
  // carry (search, Help, What's new, Admin, Sign out) lives here now.
  const isAdmin = isAdminEmail(profile?.email ?? null);

  // The Admin queue card (spec 2026-10-02 §C): Admins only, and a count
  // failure degrades to an empty card, never to a broken Account page —
  // the same shape as app/(app)/layout.tsx.
  let adminQueue: AdminQueue = EMPTY_ADMIN_QUEUE;
  if (isAdmin) {
    try {
      adminQueue = await countAdminQueue();
    } catch (err) {
      console.error("[AccountPage] failed to count the Admin queue:", err);
    }
  }

  return (
    <div className="flex flex-col gap-3 lg:gap-gutter">
      <h1 className="font-display text-page font-extrabold tracking-[-0.03em] text-foreground lg:text-display">
        Account
      </h1>

      <PhoneExtras isAdmin={isAdmin} />

      {/* Desktop: who you are on the left, what's true of you across Trips on
          the right (Feedback cmumcobiy000104l71fkyacxo — the You card used to
          run the full page width). Phones stack, You first. */}
      <div data-account-grid className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,40rem)] lg:items-start lg:gap-gutter">
        {/* ── Left column: You, then (Admins) the Admin queue — the card the
            You tab's dot leads to (spec 2026-10-02 §C). ── */}
        <div data-account-left className="flex flex-col gap-3 lg:gap-gutter">
          <Card role="region" aria-labelledby="account-you" className="p-gutter">
            <CardTitle id="account-you">You</CardTitle>
            <div className="mt-3.5">
              <ProfileCard user={profileUser} />
            </div>
          </Card>
          {isAdmin ? <AdminQueueCard queue={adminQueue} /> : null}
          <Card role="region" aria-labelledby="account-details" className="p-gutter">
            <CardTitle id="account-details">Your details</CardTitle>
            <div className="mt-3.5">
              <TravellerDetailsForm
                initial={travellerDetails ?? { mobile: null, emergencyName: null, emergencyPhone: null, bankDetails: null }}
              />
            </div>
          </Card>
        </div>

        <div data-account-right className="flex flex-col gap-3 lg:gap-gutter">
          {/* ── Devices ── */}
          <Card role="region" aria-labelledby="account-devices" className="p-gutter">
            <CardTitle id="account-devices">Devices</CardTitle>
            <div className="mt-3.5 flex flex-col gap-3">
              <DevicesPanel initial={devices} now={now} />
              <DispatcherHealth
                lastRunAt={dispatcherHealth.lastRunAt}
                lastSuccessAt={dispatcherHealth.lastSuccessAt}
                stale={dispatcherHealth.stale}
                now={now}
              />
            </div>
          </Card>

          {/* ── Connected apps (ADR 0071): the Claude connections this
              Traveller has allowed, each with Disconnect. ── */}
          <Card role="region" aria-labelledby="account-connected-apps" className="p-gutter">
            <CardTitle id="account-connected-apps">Connected apps</CardTitle>
            <div className="mt-3.5">
              <ConnectedAppsPanel initial={connectedApps} now={now} />
            </div>
          </Card>

          {/* ── Per-trip digest switches — no account-wide mute; each trip's
              own switch is the only control. ── */}
          <Card role="region" aria-labelledby="account-digests" className="p-gutter">
            <CardTitle id="account-digests">Which trips send you a digest</CardTitle>
            <div className="mt-3.5">
              <TripDigestsPanel initial={trips} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

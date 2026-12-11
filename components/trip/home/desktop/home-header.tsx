import type { ReactNode } from "react";
import Link from "next/link";
import { tripPath } from "@/lib/trip-path";
import { formatDateRange } from "@/lib/dates";
import { formatTripSpan, type TripSpan } from "@/lib/trip-span";
import { TravellerAvatar } from "@/components/ui/traveller-avatar";
import { NotificationBell, type RecentActivity } from "@/components/trip/notification-bell";
import { ShareTripButton } from "@/components/trip/share-chooser";
import { TravellersSheet, type TravellerContact } from "@/components/trip/travellers-sheet";
import { TripSwitcherFromContext } from "@/components/shell/trip-switcher";

/**
 * "4 Dec 2026 – 8 Jan 2027 · AUD" — the only place on the desktop Home that
 * shows dates or currency (spec §2). A date-less trip drops the dates.
 * Nights, Stops, countries and Chapters live in the countdown tile's own
 * at-a-glance row (lib/home-stats.ts), not here.
 */
export function homeMetaLine({
  span,
  currency,
}: {
  span: TripSpan | null;
  currency: string;
}): string | null {
  const parts: string[] = [];
  if (span) parts.push(formatTripSpan(span, formatDateRange));
  if (currency) parts.push(currency);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export interface HomeHeaderProps {
  /** The signed-in Traveller's first name, from their display name (spec J). */
  firstName: string;
  tripName: string;
  metaLine: string | null;
  unreadCount: number;
  recent: RecentActivity[];
  members: TravellerContact[];
  tripId: string;
  /** The Trip's current slug (or id fallback), for building links (ADR 0064). */
  tripSlug: string;
  isOwner: boolean;
  /** The Saved for offline line, in Final prep and Travelling only (spec 2026-11-30 D5). */
  offline?: ReactNode;
}

const MAX_AVATARS = 5;

/**
 * Desktop Home header (spec §2, amended by beta-feedback §C): greeting, the
 * page's single h1 at lg+ (the trip layout's own header is lg:hidden on Home,
 * ruling R2), the meta line; then bell, people stack and the one primary
 * button.
 */
export function HomeHeader({
  firstName,
  tripName,
  metaLine,
  unreadCount,
  recent,
  members,
  tripId,
  tripSlug,
  isOwner,
  offline,
}: HomeHeaderProps) {
  const shown = members.slice(0, MAX_AVATARS);
  const extra = members.length - shown.length;
  const peopleLabel = `Travellers (${members.length})${isOwner ? ", invite people" : ""}`;

  return (
    <header className="flex items-end gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* Compact trip switcher pill (spec §A: 768–1279px). The desktop Home
            shows from lg, where the trip layout's own header (which carries
            the pill below lg) is hidden (ruling R2) — so 1024–1279px needs
            it here. From xl the sidebar's switcher card takes over. */}
        <div data-slot="home-trip-switcher" className="mb-1 flex xl:hidden">
          <TripSwitcherFromContext tripId={tripId} fallbackName={tripName} variant="pill" />
        </div>
        <p className="text-body font-semibold text-muted-foreground">Hey {firstName}</p>
        <h1 className="break-words font-display text-display font-extrabold leading-[1.05] tracking-[-0.02em] text-foreground">
          {tripName}
        </h1>
        {metaLine || offline ? (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {metaLine ? <p className="text-body font-semibold text-foreground">{metaLine}</p> : null}
            {offline}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <ShareTripButton />
        <NotificationBell tripId={tripId} unreadCount={unreadCount} recent={recent} />

        {members.length > 0 ? (
          <TravellersSheet
            members={members}
            settingsHref={tripPath(tripSlug, "/settings#travellers")}
            label={peopleLabel}
            className="inline-flex min-h-11 items-center rounded-full px-1 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex -space-x-1.5">
              {shown.map((m) => (
                <TravellerAvatar key={m.id} traveller={m} size={40} ring className="border-2 border-border" />
              ))}
              {extra > 0 ? (
                <span className="relative grid size-10 place-items-center rounded-full border-2 border-border bg-card ring-2 ring-background text-meta font-extrabold text-foreground">
                  +{extra}
                </span>
              ) : null}
            </span>
          </TravellersSheet>
        ) : null}

        <Link
          prefetch={false}
          href={tripPath(tripSlug, "/plan?add=stop")}
          className="inline-flex h-11 items-center whitespace-nowrap rounded-full border-2 border-border bg-primary px-5 text-body font-extrabold text-primary-foreground shadow-pop shadow-pop-coral transition-transform hover:-translate-x-px hover:-translate-y-px focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        >
          + Add a stop
        </Link>
      </div>
    </header>
  );
}

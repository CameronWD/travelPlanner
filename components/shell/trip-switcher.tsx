"use client";

import { AppLink } from "@/components/navigation/app-link";
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useShellUser } from "@/components/shell/shell-user";
import type { SwitcherTrip } from "@/components/shell/shell-user";
import { tripPath } from "@/lib/trip-path";
import { cn } from "@/lib/cn";

const Dot = () => (
  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full border-2 border-border bg-coral" />
);

export interface TripSwitcherProps {
  /** The trip currently in scope — shown in the trigger. */
  current: SwitcherTrip;
  /** Every trip the Traveller is a member of (current included), in
   * compareForTripList order — see app/(app)/layout.tsx. */
  trips: SwitcherTrip[];
  /** "card" — the full ≥1280px sidebar slot (desktop-home spec §1).
   * "pill" — the compact 768–1279px trip-header pill (spec §A). */
  variant?: "card" | "pill";
}

/**
 * The shared body of the switcher menu: every trip (current marked
 * aria-current), then "All trips" and "+ New trip". Shared between
 * TripSwitcher's own menu and BackToTripCard's chevron menu (Task 11).
 */
export function TripMenuItems({ trips, currentId }: { trips: SwitcherTrip[]; currentId: string | null }) {
  return (
    <>
      {trips.map((trip) => {
        const isCurrent = trip.id === currentId;
        return (
          <DropdownMenuItem key={trip.id} asChild>
            <AppLink
              href={tripPath(trip.slug)}
              aria-current={isCurrent ? "page" : undefined}
              className="flex items-center gap-2.5"
            >
              <Dot />
              <span className="flex min-w-0 flex-1 flex-col items-start">
                <span className="w-full truncate text-body font-bold">{trip.name}</span>
                <span className="w-full truncate text-meta text-muted-foreground">{trip.statusLine}</span>
              </span>
            </AppLink>
          </DropdownMenuItem>
        );
      })}
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild>
        <AppLink href="/trips" className="flex items-center gap-2.5">
          <span aria-hidden="true" className="size-2.5 shrink-0" />
          All trips
        </AppLink>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <AppLink href="/trips/new" className="flex items-center gap-2.5">
          <span aria-hidden="true" className="size-2.5 shrink-0" />
          + New trip
        </AppLink>
      </DropdownMenuItem>
    </>
  );
}

/**
 * Trip switcher (desktop-home spec §1 / beta-feedback §A): the current
 * trip's name and status line, opening a menu of ALL the Traveller's trips
 * (the current one marked `aria-current="page"`), then "All trips" and
 * "+ New trip". Shared between the full sidebar (variant="card") and the
 * Dock-band trip header (variant="pill") so the two can never disagree
 * about which trips exist or how they're ordered.
 */
export function TripSwitcher({ current, trips, variant = "card" }: TripSwitcherProps) {
  // `trips` is expected to already include `current` (it's the same list the
  // trigger's name comes from) — but TripSwitcherFromContext's fallback can
  // hand us a `current` that isn't (yet) in the context's list, so make sure
  // it's always shown and marked rather than silently missing from the menu.
  const menuTrips = trips.some((t) => t.id === current.id) ? trips : [current, ...trips];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Switch trip, currently ${current.name}`}
        className={cn(
          "flex min-h-11 items-center gap-2 rounded-md border-2 border-border bg-card shadow-hard-1",
          variant === "card" ? "w-full px-3 py-2.5" : "px-2.5 py-1.5",
        )}
      >
        <Dot />
        {variant === "card" ? (
          <span className="flex min-w-0 flex-1 flex-col items-start text-left">
            <span className="line-clamp-2 w-full break-words text-body font-bold">{current.name}</span>
            <span className="w-full truncate text-meta text-muted-foreground">{current.statusLine}</span>
          </span>
        ) : (
          <span className="max-w-40 truncate text-body font-bold">{current.name}</span>
        )}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <TripMenuItems trips={menuTrips} currentId={current.id} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The switcher where the Traveller's trip list isn't in hand as props — the
 * trip layout (a Server Component that only knows the current trip). Reads
 * ShellUserProvider (mounted by the app layout, which already loads every
 * trip for the switcher — see app/(app)/layout.tsx) so this never queries
 * again. Renders nothing outside the provider.
 */
export function TripSwitcherFromContext({
  tripId,
  fallbackName,
  variant,
}: {
  tripId: string;
  /** Used only if the trip isn't (yet) in the context's trips list. */
  fallbackName: string;
  variant?: "card" | "pill";
}) {
  const shell = useShellUser();
  if (!shell) return null;
  const trips = shell.trips ?? [];
  // Falls back to the id as its own ref (ADR 0064) — a Trip not yet in the
  // context's list (just created, in another tab) has no known slug, and the
  // proxy redirects the id the moment one exists.
  const current = trips.find((t) => t.id === tripId) ?? { id: tripId, name: fallbackName, statusLine: "", slug: tripId };
  return <TripSwitcher current={current} trips={trips} variant={variant} />;
}

import Link from "next/link";
import { Plus } from "lucide-react";
import { CarouselArrows } from "@/components/trips/trip-carousel";
import { cn } from "@/lib/cn";

export interface TripsHeaderProps {
  firstName: string;
  metaLine: string;
  /** No arrows and no "+ New trip": the first-trip card is the CTA (§7). */
  firstRun: boolean;
}

/** TRIPS_PAGE.md §3 (desktop) and §8.1 (mobile). Must sit inside <TripCarousel> for the arrows. */
export function TripsHeader({ firstName, metaLine, firstRun }: TripsHeaderProps) {
  return (
    <header className="flex items-end gap-4 pr-gutter md:pr-10">
      <div className="min-w-0 flex-1">
        {firstRun ? (
          <p className="text-body font-semibold text-muted-foreground">Welcome to teepee, {firstName}</p>
        ) : null}
        <h1 className={cn(firstRun && "mt-0.5", "font-display text-display font-extrabold leading-[1.05] tracking-[-0.02em]")}>Your trips</h1>
        <p className="mt-1.5 hidden text-body font-semibold text-foreground md:block">{metaLine}</p>
      </div>
      {firstRun ? null : (
        <div className="flex items-center gap-2.5">
          <div className="hidden md:flex"><CarouselArrows /></div>
          <Link
            prefetch={false}
            href="/trips/new"
            className="hidden h-11 shrink-0 items-center whitespace-nowrap rounded-full border-2 border-border bg-primary px-gutter text-body font-extrabold text-primary-foreground shadow-pop shadow-pop-coral md:ml-1.5 md:inline-flex"
          >
            + New trip
          </Link>
          <Link
            prefetch={false}
            href="/trips/new"
            aria-label="New trip"
            className="grid size-11 place-items-center rounded-full border-2 border-border bg-primary text-primary-foreground shadow-pop shadow-pop-coral md:hidden"
          >
            <Plus className="size-5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </header>
  );
}

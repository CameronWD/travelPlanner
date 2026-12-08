import { Skeleton } from "@/components/ui/skeleton";
import { CAROUSEL_TRACK_HEIGHT_CLASS } from "@/components/trips/trip-carousel";
import { FRAME } from "@/lib/trips/trips-page-frame";
import { cn } from "@/lib/cn";
import { TRIP_CARD_SIZE } from "@/components/trips/trip-card-geometry";

/**
 * TRIPS_PAGE.md §9: header at once; skeleton cards at real sizes; flat canvas
 * map; the tally as a 3-cell strip below md, a title + 4 cells from md. Carries the page's own FRAME padding (via
 * `data-trips-shell`, which drops <main>'s padding — see page.tsx) so the
 * skeleton doesn't double-pad under <main>'s while the real page streams in.
 */
export function TripsSkeleton() {
  return (
    <div data-trips-shell className={FRAME}>
      <span role="status" className="sr-only">Loading trips</span>
      <header className="flex items-end gap-4 pr-gutter md:pr-10">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-display font-extrabold leading-[1.05] tracking-[-0.02em] md:text-display">Your trips</h1>
          <div className="mt-1.5 hidden h-[1lh] items-center text-body font-semibold md:flex"><Skeleton className="h-3.5 w-36" /></div>
        </div>
        <div aria-hidden="true" className="size-11 shrink-0" />
      </header>
      <div aria-hidden="true" className={cn("flex gap-3 overflow-hidden pb-1.5 md:gap-gutter", CAROUSEL_TRACK_HEIGHT_CLASS)}>
        <div className={cn(TRIP_CARD_SIZE.hero, "shrink-0 rounded-lg border-2 border-border-soft md:rounded-xl")} />
        <div className={cn(TRIP_CARD_SIZE.standard, "shrink-0 rounded-lg border-2 border-border-soft md:rounded-xl")} />
        <div className={cn("hidden", TRIP_CARD_SIZE.desktopStandard, "shrink-0 rounded-xl border-2 border-border-soft md:block")} />
      </div>
      <div aria-hidden="true" data-carousel-dots-slot className="-mt-1 h-2" />
      <div aria-hidden="true" className="grid grid-cols-12 gap-gutter pr-gutter md:h-[360px] md:pr-10">
        <div className="col-span-12 h-[190px] rounded-lg border-2 border-border-soft bg-canvas md:col-span-8 md:h-full md:rounded-xl" />
        <div className="col-span-12 md:col-span-4">
          <div data-tally-strip-slot className="grid grid-cols-3 rounded-lg border-2 border-border-soft px-4 py-3.5 md:hidden">
            {Array.from({ length: 3 }, (_, i) => <div key={i}><Skeleton className="h-[22px] w-8" /><Skeleton className="mt-1 h-[17px] w-14" /></div>)}
          </div>
          <div className="hidden h-full rounded-xl border-2 border-border-soft p-5 md:block">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="mt-3 h-12 w-24" />
            <div className="mt-8 grid grid-cols-2 gap-x-4">
              {Array.from({ length: 4 }, (_, i) => <div key={i} className="border-b-2 border-border-soft py-2"><Skeleton className="h-5 w-10" /><Skeleton className="mt-1 h-3 w-16" /></div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

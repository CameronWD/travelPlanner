import type { ReactNode } from "react";
import Link from "next/link";
import { tripPath } from "@/lib/trip-path";
import { cardAccessibleName, type BigNumber } from "@/lib/trips/trip-status";
import { TripCover } from "@/components/trips/trip-cover";
import { StatusPill } from "@/components/trips/status-pill";
import { HUE_CLASSES } from "@/lib/hues";
import { cn } from "@/lib/cn";
import type { TripCardModel } from "@/lib/trips/trip-views";
import { TRIP_CARD_SIZE } from "@/components/trips/trip-card-geometry";

// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER = "text-[48px]";
// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER_MD = "md:text-[56px]";

export type { TripCardModel };

/** Stretched link: the whole card is one link; siblings with `relative z-10` stay clickable. */
export function StretchedLink({ model, className }: { model: TripCardModel; className?: string }) {
  return (
    <Link
      prefetch={false}
      href={model.href}
      aria-label={cardAccessibleName(model.name, model.kind, model.big)}
      className={cn("absolute inset-0 z-0 rounded-[inherit] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring", className)}
    />
  );
}

/** Big number + stacked two-line unit. */
export function BigNumberBlock({ big, numberClass, unitClass, valueNode }: { big: BigNumber; numberClass: string; unitClass: string; /** Renders in place of `big.value` (New trip's count-up). */ valueNode?: ReactNode }) {
  if (big.lead) {
    // A month name at 96px would overflow the 220px card, so a lead ("Sometime
    // in") ignores numberClass/unitClass and uses its own fixed sizes.
    return (
      <div className="flex flex-col">
        <span className="font-display text-body font-extrabold leading-none md:text-title">{big.lead}</span>
        <span className="mt-1 font-display text-display font-extrabold leading-[0.95] tracking-[-0.03em]">{big.value}</span>
      </div>
    );
  }
  return (
    <div className="flex items-baseline gap-2.5">
      <span className={cn("font-display font-extrabold", numberClass)}>{valueNode ?? big.value}</span>
      {big.unit ? (
        <span className={cn("whitespace-pre-line font-display font-extrabold", unitClass)}>{`${big.unit[0]}\n${big.unit[1]}`}</span>
      ) : null}
    </div>
  );
}

/** Standard card (TRIPS_PAGE.md §4b): 300×280 desktop, 220 wide mobile (cover hidden). */
export function TripCard({ model }: { model: TripCardModel }) {
  const { kind } = model;
  return (
    <article
      className={cn(
        "relative flex shrink-0 snap-start flex-col overflow-hidden rounded-lg border-2 border-border p-gutter shadow-hard-2",
        TRIP_CARD_SIZE.standard,
        "md:rounded-xl md:p-5 md:shadow-hard-3",
        kind === "done" ? "bg-canvas" : "bg-card",
      )}
    >
      <StretchedLink model={model} />
      {/* Phones hide the small cover, so the Trip colour would otherwise never
          reach the card there (Feedback cmumchso1000204l0s15n8asx). */}
      <span
        data-trip-colour-strip
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-x-0 top-0 h-1.5 md:hidden", HUE_CLASSES[model.cover.hue].fill)}
      />
      <div className="pointer-events-none absolute right-gutter top-5 hidden md:block">
        <div className="pointer-events-auto">
          <TripCover {...model.cover} size="small" index={model.index} />
        </div>
      </div>
      <StatusPill kind={kind} className="self-start" />
      <div className="mt-auto">
        <BigNumberBlock big={model.big} numberClass={`${HERO_NUMBER} leading-[0.85] tracking-[-0.05em] ${HERO_NUMBER_MD}`} unitClass="text-body leading-[1.02]" />
        <h2 className="mt-3 truncate font-display text-section font-extrabold leading-[1.1]">{model.name}</h2>
        {kind === "idea" ? (
          <Link prefetch={false} href={tripPath(model.ref, "/settings")} className="relative z-10 mt-1 inline-block text-meta font-semibold text-foreground underline-offset-2 hover:underline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring md:text-body">
            {model.dateLine}
          </Link>
        ) : (
          <p className="mt-1 text-meta font-semibold text-foreground md:text-body">{model.dateLine}</p>
        )}
      </div>
    </article>
  );
}

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateRange } from "@/lib/dates";
import { formatTripSpan, type TripSpan } from "@/lib/trip-span";
import { currencySymbol } from "@/lib/money/money";
import type { PhaseDescription } from "@/lib/trip-phase";
import { CoverPhotoImage } from "@/components/trips/cover-photo-image";

// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER = "text-[88px] lg:text-[120px]";

export interface PhoneCoverPhoto {
  url: string;
  name: string;
  focalX: number | null;
  focalY: number | null;
}

interface CountdownHeroProps {
  description: PhaseDescription;
  span: TripSpan | null;
  /** Trip length in nights: nightsBetween(span.start, span.end). */
  nights: number;
  /** Total stops on the plan (dated + rough). */
  stopCount: number;
  /** Trip home currency code, e.g. "JPY". */
  homeCurrency: string;
  /** Visually escalate (final-prep). */
  urgent?: boolean;
  /** Below lg: a portrait cover shown as a small polaroid beside the count. */
  phoneCover?: PhoneCoverPhoto | null;
}

/** Bold-Modular solid coral countdown block at the top of Home (planning / final-prep). */
export function CountdownHero({
  description,
  span,
  nights,
  stopCount,
  homeCurrency,
  urgent,
  phoneCover,
}: CountdownHeroProps) {
  const range = span ? formatTripSpan(span, formatDateRange) : null;
  const symbol = currencySymbol(homeCurrency);
  const currencyPill = symbol && symbol !== homeCurrency ? `${homeCurrency} ${symbol}` : homeCurrency;
  const ariaCountdown = description.countdownUnit
    ? `${description.countdownValue} ${description.countdownUnit.toLowerCase()}`
    : description.countdownValue;

  const count = (className: string) => (
    <div role="img" aria-label={ariaCountdown} className={className}>
      <span className={`font-display ${HERO_NUMBER} font-extrabold leading-[0.9] tracking-[-0.06em]`}>
        {description.countdownValue}
      </span>
      {description.countdownUnit && (
        <span className="whitespace-nowrap font-display text-section font-extrabold leading-[1.05] tracking-[-0.03em] lg:text-page">
          {description.countdownUnit.toLowerCase()}
        </span>
      )}
    </div>
  );

  const pills = (
    <div className="mt-5 flex flex-wrap gap-1.5">
      <Badge>
        {nights} {nights === 1 ? "night" : "nights"}
      </Badge>
      <Badge>
        {stopCount} {stopCount === 1 ? "stop" : "stops"}
      </Badge>
      <Badge>{currencyPill}</Badge>
    </div>
  );

  // Kit DHome.jsx / Home.jsx hero: coral island Card, white caps chip +
  // "dates · currency" label, the big display-xl count beside its unit.
  return (
    <Card
      role="region"
      aria-label="Trip countdown"
      tone="coral"
      shadow={3}
      radius="xl"
      className="flex flex-col p-gutter lg:row-span-2 lg:min-h-0 lg:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Badge caps variant={urgent ? "warning" : undefined}>
          {description.label}
        </Badge>
        {range && <span className="text-label">{range}</span>}
      </div>

      {phoneCover ? (
        <div className="mt-3.5 flex gap-3 lg:mt-auto lg:pt-6">
          <div className="flex min-w-0 flex-1 flex-col">
            {count("flex flex-wrap items-baseline gap-x-2.5")}
            {pills}
          </div>
          {/* bg-white, not bg-card: the island re-scopes --card to a translucent paper, which reads pink on coral. */}
          <div
            data-testid="countdown-cover"
            className="lg:hidden -my-2 w-24 sm:w-32 shrink-0 self-center rotate-[4deg] rounded-sm border-2 border-border bg-white p-1.5 pb-4 shadow-hard-2"
          >
            <div className="relative aspect-[3/4] overflow-hidden rounded-full border-2 border-border bg-muted">
              <CoverPhotoImage
                url={phoneCover.url}
                alt={`${phoneCover.name} cover photo`}
                focalX={phoneCover.focalX}
                focalY={phoneCover.focalY}
                sizes="(min-width: 640px) 128px, 96px"
              />
            </div>
          </div>
        </div>
      ) : (
        <>
          {count("mt-3.5 flex flex-wrap items-baseline gap-x-2.5 lg:mt-auto lg:pt-6")}
          {pills}
        </>
      )}
    </Card>
  );
}

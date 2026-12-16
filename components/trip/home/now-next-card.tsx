import type { ReactNode } from "react";
import type { Route } from "next";
import { AppLink } from "@/components/navigation/app-link";
import { Bed, Map, Navigation } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { UsageAnchor } from "@/components/usage/usage-anchor";
import { TransportCountdown } from "@/components/trip/transport-countdown";
import { formatDayLabel } from "@/lib/dates";
import { instantToZonedDateISO, instantToZonedTime } from "@/lib/tz";
import { zoneLabel } from "@/lib/time-display";
import { directionsFromHereUrl } from "@/lib/map/maps";
import type { LocalMode } from "@/lib/travel-times/hops";
import type { NowNext } from "@/lib/now-next";

const ROW = "grid grid-flow-col auto-cols-fr gap-2";
const TILE = "h-auto min-h-14 flex-col gap-1 whitespace-normal rounded-xl px-1 py-2 text-center text-meta font-bold leading-tight";

export function NowNextCard({
  nowNext,
  dayMapHref,
  localMode = null,
  directionsBack = null,
}: {
  nowNext: NowNext;
  tripId: string;
  dayMapHref: Route;
  localMode?: LocalMode | null;
  directionsBack?: string | null;
}) {
  const dayMap = (
    <Button asChild variant="secondary" size="md" className={TILE}>
      <AppLink href={dayMapHref}>
        <Map aria-hidden="true" />
        Day map
      </AppLink>
    </Button>
  );

  const back = directionsBack && (
    <Button asChild variant="secondary" size="md" className={TILE}>
      <UsageAnchor action="directions-back-tapped" href={directionsBack} target="_blank" rel="noopener noreferrer">
        <Bed aria-hidden="true" />
        Back to stay
      </UsageAnchor>
    </Button>
  );

  if (nowNext.kind === "nothing") {
    const { tomorrow } = nowNext;
    const tomorrowTime = tomorrow && `Tomorrow ${instantToZonedTime(tomorrow.departsAt, tomorrow.departsZone)}`;
    return (
      <Card className="flex flex-col gap-3 p-3.5">
        <div>
          <p className="text-body font-bold text-muted-foreground">Nothing else scheduled</p>
          {tomorrow && (
            <p className="mt-1 text-meta font-semibold">{tomorrow.routeLabel ? `${tomorrowTime} · ${tomorrow.routeLabel}` : tomorrowTime}</p>
          )}
        </div>
        <div className={ROW}>
          {back}
          {dayMap}
        </div>
      </Card>
    );
  }

  if (nowNext.kind === "next-departure" && nowNext.withinDay && new Date(nowNext.departsAt) > new Date()) {
    return (
      <div className="flex flex-col gap-2">
        <TransportCountdown
          depAt={nowNext.departsAt}
          depTimeLabel={instantToZonedTime(nowNext.departsAt, nowNext.departsZone)}
          depZone={zoneLabel(nowNext.departsZone, instantToZonedDateISO(nowNext.departsAt, nowNext.departsZone))}
          label={nowNext.routeLabel}
        />
        <div className={ROW}>
          {back}
          {dayMap}
        </div>
      </div>
    );
  }

  let eyebrow: string;
  let headline: string;
  let detail: ReactNode = null;
  let directions: string | null = null;

  if (nowNext.kind === "in-transit") {
    const time = instantToZonedTime(nowNext.arrivesAt, nowNext.arrivesZone);
    const arrivesDate = instantToZonedDateISO(nowNext.arrivesAt, nowNext.arrivesZone);
    const later = arrivesDate > instantToZonedDateISO(new Date(), nowNext.arrivesZone);
    const when = later ? `${formatDayLabel(arrivesDate)} ${time}` : time;
    eyebrow = "Now";
    headline = nowNext.arrivesName ? `Arrives ${nowNext.arrivesName} ${when}` : `Arrives ${when}`;
    detail = nowNext.routeLabel || null;
  } else if (nowNext.kind === "next-departure") {
    const day = formatDayLabel(instantToZonedDateISO(nowNext.departsAt, nowNext.departsZone));
    const time = instantToZonedTime(nowNext.departsAt, nowNext.departsZone);
    eyebrow = "Next";
    headline = nowNext.routeLabel ? `${day} ${time} · ${nowNext.routeLabel}` : `${day} ${time}`;
  } else {
    eyebrow = "Next";
    headline = nowNext.startsAt ? `${instantToZonedTime(nowNext.startsAt, nowNext.zone)} · ${nowNext.title}` : nowNext.title;
    if (nowNext.place || nowNext.address) {
      directions = directionsFromHereUrl(
        { ...nowNext.place, address: nowNext.address, label: nowNext.title, placeId: nowNext.placeId },
        localMode,
      )?.google ?? null;
    }
  }

  return (
    <Card tone="coral" shadow={4} radius="xl" className="p-gutter">
      <p className="text-label">{eyebrow}</p>
      <p className="mt-1.5 font-display text-section font-extrabold leading-[1.1] tracking-[-0.03em] text-balance">
        {headline}
      </p>
      {detail && <p className="mt-1 text-meta font-semibold">{detail}</p>}
      <div className={cn("mt-3.5", ROW)}>
        {directions && (
          <Button asChild variant="primary" size="md" className={TILE}>
            <UsageAnchor action="directions-tapped" href={directions} target="_blank" rel="noopener noreferrer">
              <Navigation aria-hidden="true" />
              Directions
            </UsageAnchor>
          </Button>
        )}
        {back}
        {dayMap}
      </div>
    </Card>
  );
}

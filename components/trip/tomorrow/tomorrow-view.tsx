import { Suspense, type ReactNode } from "react";
import { ArrowRight, CalendarDays, CalendarHeart } from "lucide-react";
import { formatLongDate } from "@/lib/dates";
import { tripPath } from "@/lib/trip-path";
import { cn } from "@/lib/cn";
import type { TomorrowView as TomorrowViewData } from "@/lib/tomorrow-view-loader";
import { AppLink } from "@/components/navigation/app-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Timeline } from "@/components/trip/timeline";
import { DayWeather } from "@/components/trip/day/day-weather";
import { WeatherCardSkeleton } from "@/components/weather/WeatherCardSkeleton";
import { NextTransportCard } from "@/components/trip/home/next-transport-card";
import { TonightCompactCard } from "@/components/trip/home/tonight-compact-card";
import { HomeSectionSkeleton } from "@/components/trip/home/home-section-skeleton";
import { HOME_STACK } from "@/components/trip/home/spacing";
import { DayAddMenu } from "@/components/day/day-add-menu";
import { DayIdeas } from "@/components/trip/day-ideas";
import { NearbyWishlist } from "@/components/trip/nearby-wishlist";
import { FirstUpCard } from "@/components/trip/tomorrow/first-up-card";
import { HomeFreshness } from "@/components/trip/home/home-freshness";
import { TomorrowDayGuard } from "@/components/trip/tomorrow/tomorrow-day-guard";

export function TomorrowView({
  tripId,
  slug,
  view,
  nextSteps,
  renderedAt,
  zone,
}: {
  tripId: string;
  slug: string;
  view: TomorrowViewData;
  nextSteps: Promise<ReactNode>;
  renderedAt: number;
  zone: string;
}) {
  const { date, today, editor, transportCard, stayCard, attachmentsByTarget } = view;
  return (
    <div className="mx-auto w-full max-w-xl" data-trip-tomorrow="" data-tomorrow-date={date}>
      <HomeFreshness renderedAt={renderedAt} storageKey="teepee:tomorrow-refresh-asked" />
      <TomorrowDayGuard date={date} zone={zone} dayHrefBase={tripPath(slug, "/day")}>
        <div className={HOME_STACK}>
          <div className="flex flex-col gap-1 pt-0 sm:pt-2" data-testid="tomorrow-title">
            <h2 className="font-display text-page font-extrabold leading-none tracking-[-0.04em] text-foreground">Tomorrow</h2>
            <p className="text-label text-muted-foreground">
              {[formatLongDate(date), `Day ${view.dayNum} of ${view.totalDays}`, view.stopName].filter(Boolean).join(" · ")}
            </p>
            {view.dayTitle && <p className="text-body font-bold text-muted-foreground">{view.dayTitle}</p>}
            {view.dayWeatherInput && (
              <Suspense fallback={<WeatherCardSkeleton size="compact" />}>
                <DayWeather input={view.dayWeatherInput} dateISO={date} today={today} placeName={view.dayWeatherInput.placeName} size="compact" />
              </Suspense>
            )}
            {view.holidays.map((line) => (
              <p key={line} role="note" className="flex items-start gap-1.5 text-meta font-semibold leading-5 text-muted-foreground">
                <CalendarHeart aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {line}
              </p>
            ))}
          </div>

          <FirstUpCard firstUp={view.firstUp} dayMapHref={tripPath(slug, `/day/${date}?map=1`)} />

          {(transportCard || stayCard) && (
            <div className={cn("grid items-stretch gap-3", transportCard && stayCard ? "grid-cols-2" : "grid-cols-1")} data-testid="tomorrow-cards">
              {transportCard && <NextTransportCard card={transportCard} editor={editor} attachments={attachmentsByTarget[transportCard.id] ?? []} />}
              {stayCard && <TonightCompactCard card={stayCard} editor={editor} attachments={attachmentsByTarget[stayCard.id] ?? []} label="Tomorrow night" />}
            </div>
          )}

          <Card className="p-3.5" data-testid="tomorrows-plan">
            <h3 className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground">Tomorrow’s plan</h3>
            <div className="mt-2.5">
              {view.dayPlan && view.hasEntries ? (
                <Timeline
                  day={view.dayPlan}
                  variant="day"
                  itemDirections={view.itemDirections}
                  attachmentsByTarget={attachmentsByTarget}
                  editor={editor}
                  todayISO={today}
                  hops={{ tripId, view: view.hopsView }}
                />
              ) : (
                <EmptyState icon={CalendarDays} tone="sun" title="Nothing planned" description="Nothing is scheduled for this day yet." className="py-5" />
              )}
            </div>
          </Card>

          {!view.addHidden && (
            <div data-testid="add-to-tomorrow">
              <DayAddMenu
                tripId={tripId}
                slug={slug}
                date={date}
                stop={view.addStop}
                stopOptions={editor.stops.map((s, sortOrder) => ({
                  ...s,
                  arriveDate: s.arriveDate ?? null,
                  departDate: s.departDate ?? null,
                  timezone: s.timezone ?? null,
                  sortOrder,
                }))}
                homeCurrency={editor.homeCurrency!}
                homeBaseName={editor.homeBaseName ?? null}
                homeTimezone={editor.homeTimezone}
                snack={{ open: false, stopOptions: [] }}
                unplanned={{ open: false }}
                label="Add to tomorrow"
                variant="primary"
                size="md"
                className="h-11 w-full rounded-full text-body font-extrabold"
              />
            </div>
          )}

          <Suspense fallback={<HomeSectionSkeleton />}>
            <NextSteps node={nextSteps} />
          </Suspense>

          <div className="contents" data-testid="ideas">
            {view.freeForm ? (
              <DayIdeas tripId={tripId} date={date} thingsToDo={view.thingsToDo} wishlistIdeas={view.wishlistIdeas} />
            ) : (
              <NearbyWishlist tripId={tripId} date={date} items={view.nearby} />
            )}
          </div>

          <Button asChild variant="secondary" shape="pill" size="md" className="self-start">
            <AppLink href={tripPath(slug, `/day/${date}`)} data-testid="open-full-day">
              Open the full day
              <ArrowRight className="size-4" aria-hidden="true" />
            </AppLink>
          </Button>
        </div>
      </TomorrowDayGuard>
    </div>
  );
}

async function NextSteps({ node }: { node: Promise<ReactNode> }) {
  const resolved = await node;
  return resolved ? <div className="contents" data-testid="next-steps">{resolved}</div> : null;
}

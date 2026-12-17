import { Suspense, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { formatDayLabel } from "@/lib/dates";
import { tripPath } from "@/lib/trip-path";
import type { TomorrowView as TomorrowViewData } from "@/lib/tomorrow-view-loader";
import { AppLink } from "@/components/navigation/app-link";
import { Button } from "@/components/ui/button";
import { HomeSectionSkeleton } from "@/components/trip/home/home-section-skeleton";
import { HOME_STACK } from "@/components/trip/home/spacing";
import { DayAddMenu } from "@/components/day/day-add-menu";
import { DayIdeas } from "@/components/trip/day-ideas";
import { NearbyWishlist } from "@/components/trip/nearby-wishlist";
import { FirstUpCard } from "@/components/trip/tomorrow/first-up-card";
import { CompactCardsRow } from "@/components/trip/home/compact-cards-row";
import { HomePlanCard } from "@/components/trip/home/home-plan-card";
import { DayWeatherLines } from "@/components/trip/home/day-weather-lines";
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
  const { date, endDate, today, editor, transportCard, stayCard, attachmentsByTarget } = view;
  return (
    <div className="mx-auto w-full max-w-xl" data-trip-tomorrow="" data-tomorrow-date={date}>
      <TomorrowDayGuard
        date={date}
        zone={zone}
        dayHrefBase={tripPath(slug, "/day")}
        endDate={endDate}
        homeHref={tripPath(slug)}
        freshness={<HomeFreshness renderedAt={renderedAt} storageKey="teepee:tomorrow-refresh-asked" />}
      >
        <div className={HOME_STACK}>
          <div className="flex flex-col gap-1 pt-0 sm:pt-2" data-testid="tomorrow-title">
            <h2 className="font-display text-page font-extrabold leading-none tracking-[-0.04em] text-foreground">Tomorrow</h2>
            <p className="text-label text-muted-foreground">
              {[formatDayLabel(date), `Day ${view.dayNum} of ${view.totalDays}`, view.stopName].filter(Boolean).join(" · ")}
            </p>
            {view.dayTitle && <p className="text-body font-bold text-muted-foreground">{view.dayTitle}</p>}
            <DayWeatherLines input={view.dayWeatherInput} date={date} today={today} holidays={view.holidays} />
          </div>

          <FirstUpCard firstUp={view.firstUp} dayMapHref={tripPath(slug, `/day/${date}?map=1`)} />

          <CompactCardsRow
            transportCard={transportCard}
            stayCard={stayCard}
            stayLabel="Tomorrow night"
            editor={editor}
            attachmentsByTarget={attachmentsByTarget}
            testId="tomorrow-cards"
          />

          <HomePlanCard
            heading="Tomorrow’s plan"
            testId="tomorrows-plan"
            tripId={tripId}
            dayPlan={view.dayPlan}
            hasEntries={view.hasEntries}
            itemDirections={view.itemDirections}
            attachmentsByTarget={attachmentsByTarget}
            editor={editor}
            today={today}
            hopsView={view.hopsView}
          />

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

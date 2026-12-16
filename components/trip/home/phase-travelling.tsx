import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, CalendarHeart, ArrowRight } from "lucide-react";
import { formatDayLabel, formatLongDate } from "@/lib/dates";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { countdownFor, type Countdown } from "@/lib/countdown";
import { phaseLabel } from "@/lib/trip-phase";
import { homeStats } from "@/lib/home-stats";
import { tripSpan } from "@/lib/trip-span";
import {
  loadTravellingExtras,
  loadTravellingHome,
  loadTravellingLead,
  withoutInternals,
  type TravellingExtras,
  type TravellingLeadView,
  type DatedTravellingHome,
} from "@/lib/travelling-home-loader";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Timeline } from "@/components/trip/timeline";
import { DayMapPanel } from "@/components/trip/day-map-panel";
import { NearbyWishlist } from "@/components/trip/nearby-wishlist";
import { DayIdeas } from "@/components/trip/day-ideas";
import { WhatsAroundSheet } from "@/components/trip/whats-around-sheet";
import { directionsBackUrl } from "@/lib/map/maps";
import { AttachmentLinks } from "@/components/trip/attachment-links";
import { TodaysJournal } from "@/components/trip/todays-journal";
import { TodaysSnacks } from "@/components/trip/todays-snacks";
import { TodaysJournalSnacks } from "@/components/trip/home/todays-journal-snacks";
import { TravellingDesktopGrid } from "@/components/trip/home/desktop/desktop-home-grid";
import { OfflineLine } from "@/components/trip/home/offline-line";
import { OutboxLine } from "@/components/outbox/outbox-line";
import { CountdownTile, type CountdownTileProps } from "@/components/trip/home/desktop/countdown-tile";
import { SpendSoFarTile } from "@/components/trip/home/desktop/spend-so-far-tile";
import { TodayTile } from "@/components/trip/home/desktop/today-tile";
import { HOME_STACK } from "@/components/trip/home/spacing";
import { NowNextCard } from "@/components/trip/home/now-next-card";
import { QuickActions } from "@/components/trip/home/quick-actions";
import { UnplannedButton } from "@/components/unplanned/unplanned-button";
import { WaitingUnplanned } from "@/components/unplanned/waiting-unplanned";
import { NextTransportCard } from "@/components/trip/home/next-transport-card";
import { TonightCompactCard } from "@/components/trip/home/tonight-compact-card";
import { DayWeather } from "@/components/trip/day/day-weather";
import { WeatherCardSkeleton } from "@/components/weather/WeatherCardSkeleton";
import { HomeSectionSkeleton } from "@/components/trip/home/home-section-skeleton";
import { cn } from "@/lib/cn";
import { nowNextTransportId } from "@/lib/now-next";

export async function PhaseTravelling({
  tripId,
  userId,
  nextSteps,
  layout = "phone",
  cover = null,
}: {
  tripId: string;
  /** The signed-in Traveller — loads their own Today's journal slot
   * (spec K) separately from everyone else's. Optional only so existing
   * callers/tests that don't exercise the Journal card keep compiling;
   * the real page always has one. */
  userId?: string;
  /** Home's Next steps list (the Review line inside it), built once by the
   * page for both trees: after today's plan on the phone, under the Today
   * tile on the desktop. A promise streams in behind the lead. */
  nextSteps?: ReactNode | Promise<ReactNode>;
  /** "phone" (default): the single-column/rail Phase, unchanged. "desktop":
   * the lg+ 3-row grid (spec D) under the page's HomeHeader. Both read the
   * same cache()d model, so rendering both on one request queries once. */
  layout?: "phone" | "desktop";
  /** Desktop only: the Trip's cover for the countdown tile's polaroid. */
  cover?: CountdownTileProps["cover"];
}) {
  const viewer = userId ?? null;
  const extras = loadTravellingExtras(tripId, viewer);
  // Some returns below never await it; the sections that do still throw into their boundaries.
  extras.catch(() => {});
  const slug = await tripSlugFor(tripId);

  if (layout === "desktop") {
    const model = await loadTravellingHome(tripId, viewer);
    if (model.kind === "dated") return <TravellingDesktop tripId={tripId} tripSlug={slug} model={model} cover={cover} nextSteps={await nextSteps} />;
  }

  const lead = await loadTravellingLead(tripId, viewer);

  // A date-less trip has no calendar to anchor "today" against.
  if (lead.kind === "no-dates") {
    return (
      <div className={HOME_STACK}>
        <EmptyState
          icon={CalendarDays}
          tone="sun"
          title="No dates yet."
          description="Set your trip’s start date to see a day-by-day view of today."
        />
        <Suspense fallback={<HomeSectionSkeleton />}>{awaitable(nextSteps)}</Suspense>
      </div>
    );
  }

  const model = withoutInternals(lead);
  const {
    startDate,
    today,
    effectiveDate,
    isBeforeTrip,
    isAfterTrip,
    isWithinTrip,
    dayNum,
    totalDays,
    todaysDayTitle,
    editor,
    attachmentsByTarget,
    nextTransportCard: nextTransportTile,
    tonightCard,
    dayWeatherInput,
    nowNext,
    localMode,
    effectiveStop,
    freeForm,
    thingsToDo,
    wishlistIdeas,
    nearby,
    revealNudges,
    holidays,
  } = model;
  const directionsBack = directionsBackUrl(model.tonightAccom, localMode);
  const nextTransportCard = nextTransportTile && nextTransportTile.id !== nowNextTransportId(nowNext) ? nextTransportTile : null;
  const nowNextFiles =
    nowNext.kind === "in-transit" || nowNext.kind === "next-departure" ? (attachmentsByTarget[nowNext.transportId] ?? []) : [];

  // Spec 2026-11-30 D2: the phone Today view leads with right now, in this order.
  return (
    <div className={HOME_STACK}>
      {/* ── Day line (kit Today: "Day 6 of 12 · Paris" over the date) ── */}
      <div className="flex flex-col gap-1 pt-0 sm:pt-2" data-testid="day-line">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {isWithinTrip && (
            <p className="flex flex-wrap items-center gap-1.5 text-label text-muted-foreground">
              <span>
                Day {dayNum} of {totalDays}
              </span>
              {effectiveStop && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{effectiveStop.name}</span>
                </>
              )}
            </p>
          )}
          <OfflineLine tripId={tripId} settingsHref={tripPath(slug, "/settings#offline")} variant="compact" className="ml-auto text-muted-foreground" />
          <OutboxLine />
        </div>
        {todaysDayTitle && (
          <p className="text-body font-bold text-muted-foreground">{todaysDayTitle}</p>
        )}
        <h2 className="font-display text-page font-extrabold leading-none tracking-[-0.04em] text-foreground lg:text-display">
          <span className="sr-only">Today, </span>
          {formatLongDate(effectiveDate)}
        </h2>
        {dayWeatherInput && (
          <Suspense fallback={<WeatherCardSkeleton size="compact" />}>
            <DayWeather input={dayWeatherInput} dateISO={effectiveDate} today={today} placeName={dayWeatherInput.placeName} size="compact" />
          </Suspense>
        )}
        {holidays.map((line) => (
          <p key={line} role="note" className="flex items-start gap-1.5 text-meta font-semibold leading-5 text-muted-foreground">
            <CalendarHeart aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {line}
          </p>
        ))}

        {/* Out-of-trip notice */}
        {isBeforeTrip && (
          <p className="mt-1 text-body font-semibold text-muted-foreground">
            Your trip starts on {formatLongDate(startDate)}. Here’s day one.
          </p>
        )}
        {isAfterTrip && (
          <p className="mt-1 text-body font-semibold text-muted-foreground">
            Your trip has ended. Looking back at the last day.
          </p>
        )}
      </div>

      <RevealNudges nudges={revealNudges} />

      <div className="flex flex-col gap-2" data-testid="now-next">
        <NowNextCard
          nowNext={nowNext}
          tripId={tripId}
          dayMapHref={tripPath(slug, `/day/${effectiveDate}?map=1`)}
          localMode={localMode}
          directionsBack={directionsBack}
        />
        {nowNextFiles.length > 0 && <AttachmentLinks attachments={nowNextFiles} />}
      </div>

      {(nextTransportCard || tonightCard) && (
        <div className={cn("grid items-stretch gap-3", nextTransportCard && tonightCard ? "grid-cols-2" : "grid-cols-1")}>
          {nextTransportCard && (
            <NextTransportCard card={nextTransportCard} editor={editor} attachments={attachmentsByTarget[nextTransportCard.id] ?? []} />
          )}
          {tonightCard && (
            <TonightCompactCard card={tonightCard} editor={editor} attachments={attachmentsByTarget[tonightCard.id] ?? []} />
          )}
        </div>
      )}

      <Suspense fallback={<HomeSectionSkeleton />}>
        <TodaysPlanSection tripId={tripId} model={model} extras={extras} />
      </Suspense>

      {userId ? (
        <Suspense fallback={<HomeSectionSkeleton />}>
          <JournalSnacksSection tripId={tripId} slug={slug} userId={userId} date={effectiveDate} extras={extras} />
        </Suspense>
      ) : null}

      <Suspense fallback={<HomeSectionSkeleton />}>{awaitable(nextSteps)}</Suspense>

      <div data-testid="quick-actions">
        <QuickActions tripId={tripId} phase="travelling" unplanned={model.unplannedAdd ?? undefined} />
      </div>

      {/* Day ideas on free-form days; Nearby Wishlist on planned days */}
      <Suspense fallback={<HomeSectionSkeleton />}>
        {freeForm ? (
          <DayIdeas
            tripId={tripId}
            date={effectiveDate}
            thingsToDo={thingsToDo}
            wishlistIdeas={wishlistIdeas}
          />
        ) : (
          <NearbyWishlist tripId={tripId} date={effectiveDate} items={nearby} />
        )}
      </Suspense>
      <Suspense fallback={<HomeSectionSkeleton />}>{whatsAroundFor(tripId, model)}</Suspense>
    </div>
  );
}

async function TodaysPlanSection({
  tripId,
  model: { dayPlan, hasEntries, itemDirections, attachmentsByTarget, editor, today, unplannedAdd },
  extras,
}: {
  tripId: string;
  model: TravellingLeadView;
  extras: Promise<TravellingExtras | null>;
}) {
  const { hopsView } = (await extras)!;
  return (
    <Card className="p-3.5 lg:p-5" data-testid="todays-plan">
      <h3 className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground">
        Today’s plan
      </h3>
      <div className="mt-2.5">
        {dayPlan && hasEntries ? (
          <Timeline day={dayPlan} variant="day" itemDirections={itemDirections} attachmentsByTarget={attachmentsByTarget} editor={editor} todayISO={today} hops={{ tripId, view: hopsView }} />
        ) : (
          <EmptyState
            icon={CalendarDays}
            tone="sun"
            title="Nothing planned"
            description="Nothing is scheduled for this day yet."
            className="py-5"
          />
        )}
        {unplannedAdd ? (
          <WaitingUnplanned
            date={unplannedAdd.date}
            serverItemIds={[...(dayPlan?.timedItems ?? []), ...(dayPlan?.untimedItems ?? [])].map((entry) => entry.item.id)}
            anyTimeLabel={hasEntries && (dayPlan?.untimedItems.length ?? 0) === 0}
            className="mt-2.5"
          />
        ) : null}
      </div>
    </Card>
  );
}

async function JournalSnacksSection({
  tripId,
  slug,
  userId,
  date,
  extras,
}: {
  tripId: string;
  slug: string;
  userId: string;
  date: string;
  extras: Promise<TravellingExtras | null>;
}) {
  const { todaysSnacks } = (await extras)!;
  if (!todaysSnacks) return null;
  return (
    <TodaysJournalSnacks
      tripId={tripId}
      slug={slug}
      userId={userId}
      date={date}
      stopOptions={todaysSnacks.stopOptions}
      waiting={todaysSnacks.waiting}
    />
  );
}

function awaitable(node: ReactNode | Promise<ReactNode>) {
  return node instanceof Promise ? <Awaited node={node} /> : node;
}

async function Awaited({ node }: { node: Promise<ReactNode> }) {
  return await node;
}

// ---------------------------------------------------------------------------
// Desktop (lg+) — spec D
// ---------------------------------------------------------------------------

function whatsAroundFor(tripId: string, model: TravellingLeadView) {
  if (!model.trip.whatsAroundEnabled || (model.nearbyStarts.length === 0 && !model.isWithinTrip)) return null;
  return (
    <WhatsAroundSheet
      tripId={tripId}
      date={model.effectiveDate}
      dateLabel={formatDayLabel(model.effectiveDate)}
      stopId={model.effectiveStop?.id ?? null}
      startPoints={model.nearbyStarts}
      allowNearMe={model.isWithinTrip}
    />
  );
}

/** The countdown tile's number: "Day N of M" inside the Trip's dates, the
 * same count the phone header shows (day 1 included — never "Today"). */
function travellingCountdown(model: DatedTravellingHome): Countdown {
  if (model.isWithinTrip) return { kind: "day", n: model.dayNum, of: model.totalDays };
  return countdownFor({ startDate: model.startDate, endDate: model.endDate, today: model.today });
}

function TravellingDesktop({
  tripId,
  tripSlug,
  model,
  cover,
  nextSteps,
}: {
  tripId: string;
  tripSlug: string;
  model: DatedTravellingHome;
  cover: CountdownTileProps["cover"];
  nextSteps?: ReactNode;
}) {
  const { effectiveDate, effectiveStop, spend, todaysJournal, todaysSnacks } = model;
  const whatsAround = whatsAroundFor(tripId, model);
  const stopLine = effectiveStop
    ? effectiveStop.country
      ? `${effectiveStop.name}, ${effectiveStop.country}`
      : effectiveStop.name
    : null;

  const grid = (
    <TravellingDesktopGrid
      hasCover={cover != null}
      countdown={
        <CountdownTile
          href={tripPath(tripSlug, "/plan")}
          status={phaseLabel("travelling")}
          countdown={travellingCountdown(model)}
          firstLeg={stopLine}
          cover={cover}
          tripId={tripId}
          stats={homeStats({
            span: tripSpan(model.trip, []),
            stops: model.glance.stops,
          })}
        />
      }
      spend={
        <SpendSoFarTile
          href={tripPath(tripSlug, "/budget")}
          currency={model.homeCurrency}
          paidSoFarMinor={spend.paidSoFarMinor}
          costTotalMinor={spend.costTotalMinor}
          recordedCount={spend.recordedCount}
          varianceMinor={spend.varianceMinor}
          tripElapsedPct={spend.tripElapsedPct}
        />
      }
      today={
        <TodayTile
          dayHref={tripPath(tripSlug, `/day/${effectiveDate}`)}
          dateISO={effectiveDate}
          dayTitle={model.todaysDayTitle}
          holidays={model.holidays}
          plan={
            model.dayPlan && model.hasEntries ? (
              <Timeline
                day={model.dayPlan}
                variant="day"
                itemDirections={model.itemDirections}
                attachmentsByTarget={model.attachmentsByTarget}
                todayISO={model.today}
                hops={{ tripId, view: model.hopsView }}
              />
            ) : null
          }
          nextTransport={model.nextTransport}
          tonight={model.tonightAccom ? { name: model.tonightAccom.name, address: model.tonightAccom.address } : null}
          whatsAround={whatsAround}
          unplanned={model.unplannedAdd ? <UnplannedButton tripId={tripId} {...model.unplannedAdd} /> : undefined}
          waiting={
            model.unplannedAdd ? (
              <WaitingUnplanned
                date={model.unplannedAdd.date}
                serverItemIds={[...(model.dayPlan?.timedItems ?? []), ...(model.dayPlan?.untimedItems ?? [])].map((entry) => entry.item.id)}
                anyTimeLabel={model.hasEntries && (model.dayPlan?.untimedItems.length ?? 0) === 0}
                className="mt-2.5"
              />
            ) : undefined
          }
        />
      }
      nextSteps={nextSteps}
      map={<DayMapPanel tripId={tripId} model={model.dayMapModel} mountWhen="desktop" openHref={tripPath(tripSlug, `/day/${effectiveDate}?map=1`)} />}
      journal={
        todaysJournal ? (
          <>
            <TodaysJournal
              tripId={tripId}
              date={effectiveDate}
              mine={todaysJournal.mine}
              minePhoto={todaysJournal.minePhoto}
              others={todaysJournal.others}
              headingLevel={2}
            />
            {todaysSnacks ? (
              <div className="mt-3">
                <TodaysSnacks
                  tripId={tripId}
                  slug={tripSlug}
                  date={effectiveDate}
                  stopOptions={todaysSnacks.stopOptions}
                  waiting={todaysSnacks.waiting}
                />
              </div>
            ) : null}
          </>
        ) : null
      }
    />
  );
  return (
    <>
      {model.revealNudges.length > 0 && <RevealNudges nudges={model.revealNudges} />}
      {grid}
    </>
  );
}

/**
 * The planner's reveal nudges (CONTEXT.md Surprise: "The planner's Home
 * nudges them to reveal it on the Stop's arrive date or the Item's day"),
 * above the day's plan. Nothing renders when there is nothing to reveal.
 */
function RevealNudges({ nudges }: { nudges: TravellingLeadView["revealNudges"] }) {
  if (nudges.length === 0) return null;
  return (
    <Card className="p-3.5 lg:p-5" data-testid="reveal-nudges">
      <ul className="flex flex-col gap-1.5">
        {nudges.map((n) => (
          <li key={n.id}>
            <Link prefetch={false} href={n.href} className="inline-flex items-center gap-1.5 text-body font-bold text-foreground hover:underline">
              {n.title}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

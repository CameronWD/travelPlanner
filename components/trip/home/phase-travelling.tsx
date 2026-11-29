import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, CalendarHeart, ArrowRight } from "lucide-react";
import { formatDayLabel, formatLongDate } from "@/lib/dates";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { countdownFor, type Countdown } from "@/lib/countdown";
import { phaseLabel } from "@/lib/trip-phase";
import { homeStats } from "@/lib/home-stats";
import { loadTravellingHome, type DatedTravellingHome } from "@/lib/travelling-home-loader";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Timeline } from "@/components/trip/timeline";
import { DayMapPanel } from "@/components/trip/day-map-panel";
import { NearbyWishlist } from "@/components/trip/nearby-wishlist";
import { DayIdeas } from "@/components/trip/day-ideas";
import { WhatsAroundSheet } from "@/components/trip/whats-around-sheet";
import { directionsBackUrl } from "@/lib/map/maps";
import { SpendSoFarCard } from "@/components/trip/spend-so-far-card";
import { AttachmentLinks } from "@/components/trip/attachment-links";
import { ChapterChip } from "@/components/trip/chapter-chip";
import { UpcomingPaymentsCard } from "@/components/trip/upcoming-payments-card";
import { TodaysJournal } from "@/components/trip/todays-journal";
import { TravellingDesktopGrid } from "@/components/trip/home/desktop/desktop-home-grid";
import { OfflineLine } from "@/components/trip/home/offline-line";
import { CountdownTile, type CountdownTileProps } from "@/components/trip/home/desktop/countdown-tile";
import { SpendSoFarTile } from "@/components/trip/home/desktop/spend-so-far-tile";
import { TodayTile } from "@/components/trip/home/desktop/today-tile";
import { HOME_STACK } from "@/components/trip/home/spacing";
import { NowNextCard } from "@/components/trip/home/now-next-card";
import { QuickActions } from "@/components/trip/home/quick-actions";
import { StillToBookCard } from "@/components/trip/home/still-to-book-card";
import { NextTransportCard } from "@/components/trip/home/next-transport-card";
import { TonightCompactCard } from "@/components/trip/home/tonight-compact-card";
import { DayWeather } from "@/components/trip/day/day-weather";
import { cn } from "@/lib/cn";
import { STILL_TO_BOOK_LIMIT_PHONE } from "@/lib/still-to-book";

export async function PhaseTravelling({
  tripId,
  userId,
  reminders,
  reviewLine,
  layout = "phone",
  cover = null,
}: {
  tripId: string;
  /** The signed-in Traveller — loads their own Today's journal slot
   * (spec K) separately from everyone else's. Optional only so existing
   * callers/tests that don't exercise the Journal card keep compiling;
   * the real page always has one. */
  userId?: string;
  /** The trip Home's Reminders card, rendered by the page for every Phase —
   * this phase's job is only to place it at the end of the right rail.
   * Phone layout only: the desktop grid has no Reminders panel (they live
   * on Checklists, Task 16). */
  reminders?: ReactNode;
  /** The Review line, placed after Next steps' rows and before Quick actions on the phone, and under the grid on the desktop. */
  reviewLine?: ReactNode;
  /** "phone" (default): the single-column/rail Phase, unchanged. "desktop":
   * the lg+ 3-row grid (spec D) under the page's HomeHeader. Both read the
   * same cache()d model, so rendering both on one request queries once. */
  layout?: "phone" | "desktop";
  /** Desktop only: the Trip's cover for the countdown tile's polaroid. */
  cover?: CountdownTileProps["cover"];
}) {
  const model = await loadTravellingHome(tripId, userId ?? null);
  const slug = await tripSlugFor(tripId);

  // A date-less trip has no calendar to anchor "today" against. Reminders
  // still need a home even in this defensive branch, since the page passes
  // them in regardless of phase.
  if (model.kind === "no-dates") {
    return (
      <div className={HOME_STACK}>
        <EmptyState
          icon={CalendarDays}
          tone="sun"
          title="No dates yet."
          description="Set your trip’s start date to see a day-by-day view of today."
        />
        {layout === "phone" ? reminders : null}
      </div>
    );
  }

  if (layout === "desktop") return <TravellingDesktop tripId={tripId} tripSlug={slug} model={model} cover={cover} reviewLine={reviewLine} />;

  const {
    startDate,
    today,
    effectiveDate,
    isBeforeTrip,
    isAfterTrip,
    isWithinTrip,
    currentChapter,
    dayNum,
    totalDays,
    todaysDayTitle,
    dayPlan,
    editor,
    hasEntries,
    attachmentsByTarget,
    nextTransportCard,
    tonightCard,
    dayWeatherInput,
    nowNext,
    localMode,
    effectiveStop,
    spend,
    homeCurrency,
    upcomingPayments,
    stillToBook,
    itemDirections,
    freeForm,
    thingsToDo,
    wishlistIdeas,
    nearby,
    revealNudges,
    holidays,
  } = model;
  const directionsBack = directionsBackUrl(model.tonightAccom, localMode);
  const nowNextFiles =
    nowNext.kind === "in-transit" || nowNext.kind === "next-departure" ? (attachmentsByTarget[nowNext.transportId] ?? []) : [];

  // Spec 2026-11-17 C: the phone Today view leads with right now, in this
  // order; everything after Upcoming payments keeps its old relative order.
  return (
    <div className={HOME_STACK}>
      {/* ── Day line (kit Today: "Day 6 of 12 · Paris" over the date) ── */}
      <div className="flex flex-col gap-1 pt-2" data-testid="day-line">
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
            {currentChapter && (
              <>
                <span aria-hidden="true">·</span>
                <ChapterChip name={currentChapter.name} colour={currentChapter.colour} />
              </>
            )}
          </p>
        )}
        {todaysDayTitle && (
          <p className="text-sm font-bold text-muted-foreground">{todaysDayTitle}</p>
        )}
        <h2 className="font-display text-[30px] font-extrabold leading-none tracking-[-0.04em] text-foreground lg:text-4xl">
          <span className="sr-only">Today, </span>
          {formatLongDate(effectiveDate)}
        </h2>
        {dayWeatherInput && (
          <Suspense fallback={<div role="status" aria-label="Loading weather" className="tp-pulse h-11 w-full rounded-2xl border-2 border-border bg-card" />}>
            <DayWeather input={dayWeatherInput} dateISO={effectiveDate} today={today} placeName={dayWeatherInput.placeName} size="compact" collapsed />
          </Suspense>
        )}
        {holidays.map((line) => (
          <p key={line} role="note" className="flex items-start gap-1.5 text-[13px] font-semibold leading-5 text-muted-foreground">
            <CalendarHeart aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {line}
          </p>
        ))}

        {/* Out-of-trip notice */}
        {isBeforeTrip && (
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            Your trip starts on {formatLongDate(startDate)}. Here’s day one.
          </p>
        )}
        {isAfterTrip && (
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            Your trip has ended. Looking back at the last day.
          </p>
        )}
        <OfflineLine tripId={tripId} settingsHref={tripPath(slug, "/settings#offline")} className="text-muted-foreground" />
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
        <div className={cn("grid gap-3", nextTransportCard && tonightCard ? "grid-cols-2" : "grid-cols-1")}>
          {nextTransportCard && (
            <NextTransportCard card={nextTransportCard} editor={editor} attachments={attachmentsByTarget[nextTransportCard.id] ?? []} />
          )}
          {tonightCard && (
            <TonightCompactCard card={tonightCard} editor={editor} attachments={attachmentsByTarget[tonightCard.id] ?? []} />
          )}
        </div>
      )}

      <Card className="p-3.5 lg:p-5" data-testid="todays-plan">
        <h3 className="font-display text-lg font-extrabold leading-tight tracking-[-0.03em] text-foreground">
          Today’s plan
        </h3>
        <div className="mt-2.5">
          {dayPlan && hasEntries ? (
            <Timeline day={dayPlan} variant="day" itemDirections={itemDirections} attachmentsByTarget={attachmentsByTarget} editor={editor} todayISO={today} hops={{ tripId, view: model.hopsView }} />
          ) : (
            <EmptyState
              icon={CalendarDays}
              tone="sun"
              title="Nothing planned"
              description="Nothing is scheduled for this day yet."
              className="py-5"
            />
          )}
        </div>
      </Card>

      {stillToBook.length > 0 && (
        <div data-testid="still-to-book">
          <StillToBookCard rows={stillToBook} limit={STILL_TO_BOOK_LIMIT_PHONE} />
        </div>
      )}

      {upcomingPayments.length > 0 && (
        <div data-testid="upcoming-payments">
          <UpcomingPaymentsCard payments={upcomingPayments} tripId={tripId} tripSlug={slug} />
        </div>
      )}

      {reminders}

      {reviewLine ? <div data-testid="review-line">{reviewLine}</div> : null}

      <div data-testid="quick-actions">
        <QuickActions tripId={tripId} phase="travelling" />
      </div>

      {/* Spend so far (compact glance) */}
      <SpendSoFarCard compact spend={spend} homeCurrency={homeCurrency} />

      {/* Day ideas on free-form days; Nearby Wishlist on planned days */}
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
      {whatsAroundFor(tripId, model)}

      {dayWeatherInput && (
        <p className="text-[11px] font-semibold text-muted-foreground">
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
            Weather by Open-Meteo
          </a>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Desktop (lg+) — spec D
// ---------------------------------------------------------------------------

function whatsAroundFor(tripId: string, model: DatedTravellingHome) {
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
  reviewLine,
}: {
  tripId: string;
  tripSlug: string;
  model: DatedTravellingHome;
  cover: CountdownTileProps["cover"];
  reviewLine?: ReactNode;
}) {
  const { effectiveDate, effectiveStop, spend, todaysJournal } = model;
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
          footer={<OfflineLine tripId={tripId} settingsHref={tripPath(tripSlug, "/settings#offline")} />}
          stats={homeStats({
            startDate: model.trip.startDate,
            endDate: model.trip.endDate,
            stops: model.glance.stops,
            chaptersEnabled: model.trip.chaptersEnabled,
            chapterCount: model.glance.chapterCount,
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
        />
      }
      map={<DayMapPanel tripId={tripId} model={model.dayMapModel} mountWhen="desktop" openHref={tripPath(tripSlug, `/day/${effectiveDate}?map=1`)} />}
      journal={
        todaysJournal ? (
          <TodaysJournal
            tripId={tripId}
            date={effectiveDate}
            mine={todaysJournal.mine}
            minePhoto={todaysJournal.minePhoto}
            others={todaysJournal.others}
            headingLevel={2}
          />
        ) : null
      }
    />
  );
  return (
    <>
      {model.revealNudges.length > 0 && <RevealNudges nudges={model.revealNudges} />}
      {grid}
      {reviewLine ? <div data-testid="review-line">{reviewLine}</div> : null}
    </>
  );
}

/**
 * The planner's reveal nudges (CONTEXT.md Surprise: "The planner's Home
 * nudges them to reveal it on the Stop's arrive date or the Item's day"),
 * above the day's plan. Nothing renders when there is nothing to reveal.
 */
function RevealNudges({ nudges }: { nudges: DatedTravellingHome["revealNudges"] }) {
  if (nudges.length === 0) return null;
  return (
    <Card className="p-3.5 lg:p-5" data-testid="reveal-nudges">
      <ul className="flex flex-col gap-1.5">
        {nudges.map((n) => (
          <li key={n.id}>
            <Link href={n.href} className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground hover:underline">
              {n.title}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

import { cn } from "@/lib/cn";
import { formatDayLabel } from "@/lib/dates";
import { planCountLabel } from "@/lib/day-view-model";
import type { DayViewData } from "@/lib/day-view-loader";
import { Timeline } from "@/components/trip/timeline";
import { DayIdeasRows } from "@/components/trip/day/day-ideas-rows";
import { NearbyWishlist } from "@/components/trip/nearby-wishlist";
import { DayMapButton } from "@/components/trip/day/day-map-dialog";
import { WhatsAroundSheet } from "@/components/trip/whats-around-sheet";
import { SurpriseShell } from "@/components/plan/surprise-badge";
import { DayFlagLines } from "@/components/trip/day/day-flags";
import { WaitingUnplanned } from "@/components/unplanned/waiting-unplanned";

/**
 * The Day plan card (DAY_VIEW §2 "Left", §3.6): "Day plan" h2 with the count;
 * the day's Timeline, or — on an empty day — up to three Day ideas (spec
 * decision 5). The card sizes to its content (spec 2026-09-29 D5): an empty
 * day is a compact centred block, not a tall empty card, and a busy day
 * grows with the page (spec 2026-11-18 D1). A planned day also keeps the
 * collapsible "Nearby from your Wishlist" rail, and a header button opens
 * the Day map (CONTEXT.md "Day map") over the page.
 */
export function DayPlanCard({ data, size, shown = true }: { data: DayViewData; size: "desktop" | "phone"; shown?: boolean }) {
  const phone = size === "phone";
  const surprise = data.surprise;
  const whole = surprise?.whole === true;
  const dateLabel = formatDayLabel(data.date);
  const empty = !data.hasEntries && data.ideas.rows.length === 0;
  const allowNearMe = data.phase === "travelling" && data.isToday;
  const restSurprise = surprise && !surprise.whole ? (
    <p data-slot="day-surprise-rest" className="text-body font-semibold text-muted-foreground">
      The rest of today is a surprise, planned by {surprise.plannedByName}.
    </p>
  ) : null;
  const waiting = whole ? null : (
    <WaitingUnplanned date={data.date} serverItemIds={[...data.plan.timedItems, ...data.plan.untimedItems].map((entry) => entry.item.id)} anyTimeLabel={data.hasEntries && data.plan.untimedItems.length === 0} large className="w-full text-left" />
  );
  const whatsAround = !whole && data.whatsAround.enabled && (data.whatsAround.starts.length > 0 || allowNearMe) ? (
    <WhatsAroundSheet
      tripId={data.tripId}
      date={data.date}
      dateLabel={dateLabel}
      stopId={data.stop?.id ?? null}
      startPoints={data.whatsAround.starts}
      allowNearMe={allowNearMe}
    />
  ) : null;
  return (
    <section
      aria-labelledby={`day-plan-heading-${size}`}
      className={cn(
        "flex flex-col gap-3.5 border-2 border-border bg-card",
        phone ? "rounded-lg p-4 shadow-hard-2" : "rounded-xl px-6 py-5 shadow-hard-3",
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={`day-plan-heading-${size}`} className="font-display text-section font-extrabold tracking-[-0.02em] text-foreground">
          Day plan
        </h2>
        <div className="ml-auto flex items-center gap-3">
          {data.hasEntries ? <DayMapButton tripId={data.tripId} model={data.dayMap} size={size} shown={shown} /> : null}
          {empty || (whole && !data.hasEntries) ? null : <span className="text-right text-meta font-semibold text-muted-foreground">{planCountLabel(data.planCount)}</span>}
        </div>
      </div>
      {whole && surprise ? <SurpriseShell view={{ plannerName: surprise.plannedByName, forNames: [], youAreSurprised: true }} /> : null}
      <DayFlagLines flags={data.dayFlags} />
      {whole && !data.hasEntries ? null : empty ? (
        // An empty day is a small block, not a tall empty card (spec 2026-09-29 D5):
        // the line and the add action centred, sized by their own content.
        <div data-slot="day-plan-empty" className="flex flex-col items-center gap-3.5 py-2 text-center">
          <p className="text-body font-semibold text-muted-foreground">Nothing planned</p>
          {waiting}
          {restSurprise}
        </div>
      ) : (
        <div data-slot="day-plan-body" data-size={size} className="flex flex-col gap-3.5">
          {data.hasEntries ? (
            <>
              <Timeline
                day={data.plan}
                variant="day"
                size="large"
                itemDirections={data.itemDirections}
                attachmentsByTarget={data.attachmentsByTarget}
                showUnschedule
                editor={data.editor}
                todayISO={data.today}
                hops={{ tripId: data.tripId, view: { hops: data.hops, feasibility: data.feasibility, markedFine: data.markedFine } }}
                itemFlags={data.itemFlags}
              />
              {waiting}
              {data.freeForm ? null : <NearbyWishlist tripId={data.tripId} date={data.date} items={data.nearby} />}
              {data.freeForm && data.ideas.all.length > 0 ? (
                <DayIdeasRows
                  tripId={data.tripId}
                  date={data.date}
                  dateLabel={dateLabel}
                  rows={data.ideas.all}
                  eyebrow={data.ideas.eyebrow}
                  size={size}
                />
              ) : null}
            </>
          ) : (
            <DayIdeasRows
              tripId={data.tripId}
              date={data.date}
              dateLabel={dateLabel}
              rows={data.ideas.all}
              eyebrow={data.ideas.eyebrow}
              size={size}
            />
          )}
          {data.hasEntries ? null : waiting}
          {restSurprise}
        </div>
      )}
      {whatsAround ? <div className={empty ? "flex justify-center" : undefined}>{whatsAround}</div> : null}
    </section>
  );
}

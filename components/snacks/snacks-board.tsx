"use client";

import * as React from "react";
import { AppLink } from "@/components/navigation/app-link";
import { Cookie, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented, SegmentedItem } from "@/components/ui/segmented";
import { SnackCard } from "@/components/snacks/snack-card";
import { PendingSnackCard } from "@/components/snacks/pending-snack-card";
import { useOutbox } from "@/components/outbox/outbox-context";
import { SnackFormSheet } from "@/components/snacks/snack-form-sheet";
import { SnackHighlights } from "@/components/snacks/snack-highlights";
import { formatLongDate } from "@/lib/dates";
import { snackServerIds, waitingSnacks } from "@/lib/outbox/merge";
import { tripPath } from "@/lib/trip-path";
import { snackHighlights, sortSnacks, type SnackSort, type SnackStopRef, type SnackView } from "@/lib/snacks";

export interface SnacksBoardProps {
  tripId: string;
  slug: string;
  viewerId: string;
  eyebrow?: React.ReactNode;
  trailing?: React.ReactNode;
  snacks: readonly SnackView[];
  addDate: string | null;
  dates: readonly string[];
  stopOptionsByDate: Record<string, SnackStopRef[]>;
}

const SORTS: { value: SnackSort; label: string; short?: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "best", label: "Best" },
  { value: "worst", label: "Worst" },
  { value: "divisive", label: "Most divisive", short: "Divisive" },
];

const NOT_OPEN = "Snacks open on the first day of the trip.";

const SECTION_CLASS =
  "flex flex-col gap-3 rounded-lg border-2 border-border bg-card p-4 shadow-hard-2 md:rounded-xl md:px-6 md:py-5 md:shadow-hard-3";
const SECTION_HEADING_CLASS = "font-display text-section font-extrabold tracking-[-0.02em] text-foreground";
const LIST_CLASS = "grid gap-2.5 lg:grid-cols-2 lg:items-start";

function countLine(snacks: readonly SnackView[]): string {
  const total = snacks.length === 1 ? "1 snack" : `${snacks.length} snacks`;
  const waiting = snacks.filter((s) => s.waitingOnMe).length;
  return waiting > 0 ? `${total} · ${waiting} waiting on you` : total;
}

function byDay(snacks: readonly SnackView[]): [string, SnackView[]][] {
  const days = new Map<string, SnackView[]>();
  for (const snack of sortSnacks(snacks, "newest")) {
    const day = days.get(snack.date) ?? [];
    day.push(snack);
    days.set(snack.date, day);
  }
  return [...days.entries()].sort(([a], [b]) => b.localeCompare(a));
}

export function SnacksBoard({ tripId, slug, viewerId, eyebrow, trailing, snacks, addDate, dates, stopOptionsByDate }: SnacksBoardProps) {
  const [sort, setSort] = React.useState<SnackSort>("newest");
  const [adding, setAdding] = React.useState(false);
  const waitingId = React.useId();
  const everyId = React.useId();
  const { items, pruneSeen } = useOutbox();
  const serverIds = React.useMemo(() => snackServerIds(snacks, items), [snacks, items]);
  React.useEffect(() => pruneSeen(serverIds), [serverIds, pruneSeen]);
  const unsent = waitingSnacks(items, undefined, new Set(serverIds));

  const waiting = sortSnacks(
    snacks.filter((s) => s.waitingOnMe),
    "newest",
  );
  const highlights = snackHighlights(snacks);
  const card = (snack: SnackView) => (
    <SnackCard key={snack.id} tripId={tripId} snack={snack} dates={dates} stopOptionsByDate={stopOptionsByDate} />
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={eyebrow}
        title="Snacks"
        meta={snacks.length > 0 ? countLine(snacks) : undefined}
        metaOnMobile
        trailing={trailing}
        actions={
          addDate ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="pressable inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-border bg-foreground px-gutter text-body font-extrabold text-background shadow-pop shadow-pop-coral"
            >
              <Plus className="size-4" strokeWidth={3} aria-hidden="true" />
              Add a snack
            </button>
          ) : undefined
        }
        mobileAction={
          addDate ? (
            <button
              type="button"
              aria-label="Add a snack"
              onClick={() => setAdding(true)}
              className="pressable grid size-11 place-items-center rounded-full border-2 border-border bg-foreground text-background shadow-pop shadow-pop-coral"
            >
              <Plus className="size-5" strokeWidth={3} aria-hidden="true" />
            </button>
          ) : undefined
        }
      />
      {addDate ? (
        <SnackFormSheet
          tripId={tripId}
          open={adding}
          onOpenChange={setAdding}
          date={addDate}
          dates={dates}
          stopOptionsByDate={stopOptionsByDate}
        />
      ) : null}

      {snacks.length === 0 && unsent.length === 0 ? (
        <EmptyState icon={Cookie} tone="sun" title="No snacks yet." description={addDate ? "Add the first thing you try." : NOT_OPEN} />
      ) : (
        <>
          {addDate ? null : <p className="text-body font-semibold text-muted-foreground">{NOT_OPEN}</p>}

          {waiting.length > 0 ? (
            <section aria-labelledby={waitingId} data-snacks-waiting className={SECTION_CLASS}>
              <h2 id={waitingId} className={SECTION_HEADING_CLASS}>
                Waiting on you
              </h2>
              <div className={LIST_CLASS}>{waiting.map(card)}</div>
            </section>
          ) : null}

          {highlights ? (
            <SnackHighlights
              tripId={tripId}
              viewerId={viewerId}
              highlights={highlights}
              dates={dates}
              stopOptionsByDate={stopOptionsByDate}
            />
          ) : null}

          <section aria-labelledby={everyId} data-snacks-every className={SECTION_CLASS}>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <h2 id={everyId} className={SECTION_HEADING_CLASS}>
                Every snack
              </h2>
              <Segmented
                type="single"
                aria-label="Sort snacks"
                tone="ink"
                value={sort}
                onValueChange={(v) => v && setSort(v as SnackSort)}
                className="w-full md:w-auto"
              >
                {SORTS.map(({ value, label, short }) => (
                  <SegmentedItem key={value} value={value} aria-label={short ? label : undefined} className="flex-1 px-2.5 md:flex-none md:px-3.5">
                    {short ? (
                      <>
                        <span className="sm:hidden">{short}</span>
                        <span className="hidden sm:inline">{label}</span>
                      </>
                    ) : (
                      label
                    )}
                  </SegmentedItem>
                ))}
              </Segmented>
            </div>
            {unsent.length > 0 ? (
              <div className={LIST_CLASS}>
                {unsent.map((item) => (
                  <PendingSnackCard key={item.id} item={item} tripId={tripId} dates={dates} stopOptionsByDate={stopOptionsByDate} />
                ))}
              </div>
            ) : null}
            {sort === "newest" ? (
              <div className="flex flex-col gap-5">
                {byDay(snacks).map(([date, daySnacks]) => (
                  <div key={date} className="flex flex-col gap-2.5">
                    <h3 className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground">
                      <AppLink
                        href={tripPath(slug, `/day/${date}`)}
                        className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                      >
                        {formatLongDate(date)}
                      </AppLink>
                    </h3>
                    <div className={LIST_CLASS}>{daySnacks.map(card)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={LIST_CLASS}>{sortSnacks(snacks, sort).map(card)}</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

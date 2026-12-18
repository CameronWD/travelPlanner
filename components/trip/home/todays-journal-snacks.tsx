import { BookOpen } from "lucide-react";
import { Card } from "@/components/ui/card";
import { loadTodaysJournal } from "@/lib/journal-loader";
import { loadSnacks } from "@/lib/snack-loader";
import { JournalStrip } from "@/components/trip/home/journal-strip";
import { SnacksCard } from "@/components/trip/day/snacks-card";
import { JournalCatchUpLink } from "@/components/trip/waiting/waiting-count";
import { TodaysSnacks } from "@/components/trip/todays-snacks";
import type { SnackStopRef } from "@/lib/snacks";

export async function TodaysJournalSnacks({
  tripId,
  slug,
  userId,
  date,
  stopOptions,
  waiting,
}: {
  tripId: string;
  slug: string;
  userId: string;
  date: string;
  stopOptions: SnackStopRef[];
  waiting: number;
}) {
  const [journal, snacks] = await Promise.all([loadTodaysJournal(tripId, date, userId), loadSnacks(tripId, userId, { dates: [date] })]);
  return (
    <div className="flex flex-col gap-3" data-testid="todays-journal-snacks">
      <Card className="p-3.5 lg:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="size-[18px] text-foreground" strokeWidth={2.5} aria-hidden />
            <h3 className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground">Today’s journal</h3>
          </div>
          <JournalCatchUpLink slug={slug} />
        </div>
        <div className="mt-2.5">
          <JournalStrip tripId={tripId} date={date} {...journal} />
        </div>
      </Card>
      <SnacksCard tripId={tripId} date={date} snacks={{ open: true, items: snacks, stopOptions }} />
      <TodaysSnacks tripId={tripId} slug={slug} date={date} stopOptions={stopOptions} waiting={waiting} />
    </div>
  );
}

import type { ComponentProps, ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Timeline } from "@/components/trip/timeline";
import type { DayHopsView } from "@/lib/day-hops-view";

type TimelineProps = ComponentProps<typeof Timeline>;

export function HomePlanCard({
  heading,
  testId,
  tripId,
  dayPlan,
  hasEntries,
  itemDirections,
  attachmentsByTarget,
  editor,
  today,
  hopsView,
  children,
}: {
  heading: string;
  testId: string;
  tripId: string;
  dayPlan: TimelineProps["day"] | null;
  hasEntries: boolean;
  itemDirections: TimelineProps["itemDirections"];
  attachmentsByTarget: TimelineProps["attachmentsByTarget"];
  editor: TimelineProps["editor"];
  today: string;
  hopsView: DayHopsView;
  children?: ReactNode;
}) {
  return (
    <Card className="p-3.5 lg:p-5" data-testid={testId}>
      <h3 className="font-display text-title font-extrabold leading-tight tracking-[-0.03em] text-foreground">{heading}</h3>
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
        {children}
      </div>
    </Card>
  );
}

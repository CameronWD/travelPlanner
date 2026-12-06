import { cn } from "@/lib/cn";
import { SnackCard } from "@/components/snacks/snack-card";
import type { DayViewData } from "@/lib/day-view-loader";

export function SnacksCard({
  tripId,
  date,
  snacks,
  className,
}: {
  tripId: string;
  date: string;
  snacks: DayViewData["snacks"];
  className?: string;
}) {
  if (snacks.items.length === 0) return null;
  return (
    <section
      data-snacks
      aria-labelledby={`snacks-heading-${date}`}
      className={cn("flex flex-col gap-3 rounded-[20px] border-2 border-border bg-card p-4 shadow-hard-2 md:rounded-3xl md:px-6 md:py-[22px] md:shadow-hard-3", className)}
    >
      <h2 id={`snacks-heading-${date}`} className="font-display text-[22px] font-extrabold tracking-[-0.02em] text-foreground">
        Snacks
      </h2>
      <div className="flex flex-col gap-2.5">
        {snacks.items.map((snack) => (
          <SnackCard key={snack.id} tripId={tripId} snack={snack} dates={[date]} stopOptionsByDate={{ [date]: snacks.stopOptions }} />
        ))}
      </div>
    </section>
  );
}

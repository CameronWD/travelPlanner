import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { tripPath } from "@/lib/trip-path";
import { planCountLabel } from "@/lib/day-view-model";
import type { ComingUpDay } from "@/lib/coming-up";

export function ComingUp({ days, slug }: { days: ComingUpDay[]; slug: string }) {
  if (days.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="coming-up">
      <span className="text-label text-muted-foreground">Coming up</span>
      <div className={cn("grid gap-3", days.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {days.map((day) => (
          <Card key={day.date} className="h-full min-w-0 bg-hue-lilac/15">
            <Link prefetch={false} href={tripPath(slug, `/day/${day.date}`)} className="flex h-full min-w-0 flex-col gap-1 p-3.5">
              <span className="block text-label text-muted-foreground">{day.label}</span>
              {day.surprise ? (
                <span className="block break-words text-body font-bold text-foreground">{`A surprise, planned by ${day.surprise.plannedByName}`}</span>
              ) : (
                <>
                  {day.title && <span className="line-clamp-2 break-words text-body font-bold text-foreground">{day.title}</span>}
                  {day.stops.length > 0 && <span className="block break-words text-meta font-semibold text-foreground">{day.stops.join(" → ")}</span>}
                  {day.first && <span className="block break-words text-meta font-semibold text-muted-foreground">{`${day.first.time} · ${day.first.title}`}</span>}
                  <span className="block text-meta font-semibold text-muted-foreground">{planCountLabel(day.count)}</span>
                </>
              )}
            </Link>
          </Card>
        ))}
      </div>
    </div>
  );
}

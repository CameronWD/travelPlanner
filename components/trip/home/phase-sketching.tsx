import type { ReactNode } from "react";
import Link from "next/link";
import { Route } from "lucide-react";
import { formatNights } from "@/lib/dates";
import { readSketchingPlan } from "@/lib/sketch-reads";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { tripPath } from "@/lib/trip-path";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChapterChip } from "@/components/trip/chapter-chip";
import { QuickActions } from "@/components/trip/home/quick-actions";
import { HOME_GRID_GAP, HOME_STACK } from "@/components/trip/home/spacing";

interface PhaseSketchingProps {
  tripId: string;
  tripName: string;
  /** A disabled trip renders as if it had no chapters (Task 13). Defaults to
   * on so existing call sites that predate the toggle keep their chapters. */
  chaptersEnabled?: boolean;
  /** Home's Next steps list, built once by the page for both trees. */
  nextSteps?: ReactNode;
}

export async function PhaseSketching({
  tripId,
  tripName,
  chaptersEnabled = true,
  nextSteps,
}: PhaseSketchingProps) {
  const slug = await tripSlugFor(tripId);
  const { stops, chapters } = await readSketchingPlan(tripId, chaptersEnabled);

  const totalNights = stops.reduce((n, s) => n + (s.nights ?? 0), 0);
  const chapterById = new Map(chapters.map((c) => [c.id, c]));

  if (stops.length === 0) {
    // Kit shared/states.jsx "Plan" empty.
    return (
      <div className={HOME_STACK}>
        <EmptyState
          icon={Route}
          tone="teal"
          title="No stops yet"
          description="Add the first place. The route fills in as you go."
          action={
            <Button asChild>
              <Link prefetch={false} href={tripPath(slug, "/plan?add=stop")}>+ Add a place</Link>
            </Button>
          }
        />
        {nextSteps}
      </div>
    );
  }

  // Kit DHome.jsx / Home.jsx: coral hero (chip + name + figure) beside the
  // Route card; below `lg` every item stacks in DOM order (hero → route →
  // Next steps → quick actions).

  return (
    <div className={`grid grid-cols-1 ${HOME_GRID_GAP} lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start`}>
      <Card tone="coral" shadow={3} radius="xl" className="flex flex-col p-gutter lg:p-5">
        <Badge caps className="self-start">Sketching</Badge>
        <h2 className="mt-3.5 font-display text-display font-extrabold leading-none tracking-[-0.04em] text-balance">
          {tripName}
        </h2>
        <p className="mt-2 text-meta font-semibold">
          {stops.length} place{stops.length === 1 ? "" : "s"} · ~{totalNights} night{totalNights === 1 ? "" : "s"} sketched
        </p>
        <div className="mt-4">
          <Button asChild>
            <Link prefetch={false} href={tripPath(slug, "/plan")}>Firm up →</Link>
          </Button>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="text-label text-muted-foreground">Route</h3>
        <ul className="mt-1.5 flex flex-col gap-1">
          {stops.map((s) => {
            const chapter = s.chapterId ? chapterById.get(s.chapterId) : undefined;
            return (
              <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5">
                <span className="min-w-0 break-words font-display text-body font-extrabold tracking-[-0.02em] text-foreground">{s.name}</span>
                <span className="text-right text-meta font-semibold tabular-nums text-muted-foreground">{formatNights(s.nights ?? 0, { rough: true })}</span>
                {(s.country || chapter) && (
                  <div className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {s.country && <span className="text-meta font-semibold text-muted-foreground">{s.country}</span>}
                    {chapter && <ChapterChip name={chapter.name} colour={chapter.colour} />}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {nextSteps ? (
        <div className="lg:col-start-2" data-home-aside>
          {nextSteps}
        </div>
      ) : null}

      <div className="lg:col-start-1 lg:col-span-1" data-testid="sketching-actions-row">
        <QuickActions tripId={tripId} phase="sketching" />
      </div>
    </div>
  );
}

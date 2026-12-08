import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HUE_CLASSES, type Hue } from "@/lib/hues";
import { cn } from "@/lib/cn";
import type { ShareStage } from "@/lib/share/view";
import type { ShareTallyProps } from "../share-tally";
import type { PhotoGroup } from "./journey-groups";
import { JourneyPhotoGrid } from "./journey-photo-grid";

export interface JourneyStoryProps {
  token: string;
  stage: ShareStage;
  groups: PhotoGroup[];
  dayTitles: Record<string, string>;
  currentStop: { name: string; hue: Hue } | null;
  tally: ShareTallyProps;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function BackButton({ href, primary = false }: { href: string; primary?: boolean }) {
  return (
    <Button asChild variant={primary ? "primary" : "secondary"} size="md">
      <Link href={href as Route}>
        <ArrowLeft aria-hidden />
        Back to the trip
      </Link>
    </Button>
  );
}

export function JourneyStory({ token, stage, groups, dayTitles, currentStop, tally }: JourneyStoryProps) {
  const backHref = `/share/${token}`;
  const count = groups.reduce((n, g) => n + g.photos.length, 0);

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <div
        data-sticky-top-bar
        className="sticky top-0 z-20 -mx-4 flex h-16 items-center justify-between gap-3 border-b-2 border-border bg-background px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
      >
        <BackButton href={backHref} />
        {currentStop && (
          <p className="flex min-w-0 items-center gap-2 text-body font-extrabold">
            <span aria-hidden className={cn("inline-block size-3.5 shrink-0 rounded-full", HUE_CLASSES[currentStop.hue].dot)} />
            <span className="truncate">
              <span className="sr-only">Now in </span>
              {currentStop.name}
            </span>
          </p>
        )}
      </div>

      <h1 className="mt-5 font-display text-page font-extrabold tracking-[-0.03em] lg:text-display">
        {stage === "after" ? "The whole journey" : "The journey so far"}
      </h1>

      {count === 0 ? (
        <div className="mt-4">
          <p className="text-body font-semibold text-muted-foreground">No photos yet.</p>
          <div className="mt-4">
            <BackButton href={backHref} primary />
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-body font-semibold text-muted-foreground">
            {plural(count, "photo")} · {stage === "during" ? "newest first" : "from the start"} · tap one to see it large
          </p>
          <JourneyPhotoGrid groups={groups} dayTitles={dayTitles} />
          <section className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-border bg-card p-4 shadow-hard-4 lg:max-w-[640px]">
            {stage === "after" ? (
              <div className="text-body font-bold">
                <h2 className="font-display text-section font-extrabold tracking-[-0.02em]">Home again</h2>
                <p>
                  {plural(tally.nights, "night")} · {plural(tally.stops, "stop")} · {plural(tally.countries, "country", "countries")}
                </p>
              </div>
            ) : (
              <p className="text-body font-bold">That’s all {plural(count, "photo")}, right back to day one.</p>
            )}
            <BackButton href={backHref} />
          </section>
        </>
      )}
    </div>
  );
}

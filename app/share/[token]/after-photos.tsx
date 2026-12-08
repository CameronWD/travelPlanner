import Link from "next/link";
import type { Route } from "next";
import { ChevronRight } from "lucide-react";
import { HUE_CLASSES } from "@/lib/hues";
import { formatDateRangeCompact, formatDayLabel } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { longWordStep } from "@/lib/share/trip-card-view";
import { NewCount } from "./share-visit";
import type { PhotoGroup } from "./journey/journey-groups";

const EAGER = 3;

// Spec 2026-12-04 R5: after the trip "How it went" is every shared photo, each
// Stop's run led by a tile in its colour. The Journey page's grid draws its
// groups under headings and opens photos in place, so it can't lead a row with
// a tile; this reuses its grouping (journeyPhotoGroups) and links each photo to
// it instead.
// A long word steps the name down so it fits a three-across tile whole, as the trip card does; from lg the tile is wide enough for every name at one size.
const NAME_STEP = {
  none: "text-title lg:text-section",
  "1": "text-meta lg:text-section",
  "2": "text-caption lg:text-section",
};

export function AfterPhotos({ token, groups }: { token: string; groups: PhotoGroup[] }) {
  const photos = groups.flatMap((g) => g.photos);
  if (photos.length === 0) return null;

  return (
    <section aria-labelledby="journal-heading" data-testid="share-journal">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="journal-heading" className="font-display text-section font-extrabold tracking-[-0.03em] lg:text-page">
          How it went
        </h2>
        <NewCount createdAts={photos.map((c) => c.createdAt)} />
      </div>
      <ul className="mt-3 grid grid-cols-3 gap-2 lg:grid-cols-6 lg:gap-3">
        {groups.flatMap((g) => [
          <li key={g.key}>
            <div
              data-slot="after-stop-tile"
              className={cn("flex aspect-square flex-col justify-end rounded-xl border-2 border-border p-2.5 text-on-accent lg:p-3", HUE_CLASSES[g.hue].fill)}
            >
              <p data-long={longWordStep(g.stopName)} className={cn("break-words font-display font-extrabold leading-tight", NAME_STEP[longWordStep(g.stopName) ?? "none"])}>
                {g.stopName}
              </p>
              {g.arriveDate && g.departDate && (
                <p className="text-meta font-bold">{formatDateRangeCompact(g.arriveDate, g.departDate)}</p>
              )}
            </div>
          </li>,
          ...g.photos.map((card) => (
            <li key={card.key}>
              <Link
                href={card.href as Route}
                data-slot="after-photo"
                aria-label={`Open ${card.author.firstName}’s photo from ${formatDayLabel(card.dateISO)}`}
                className="block overflow-hidden rounded-xl border-2 border-border bg-muted shadow-hard-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={card.thumbUrl}
                  alt=""
                  loading={photos.indexOf(card) < EAGER ? "eager" : "lazy"}
                  decoding="async"
                  width={200}
                  height={200}
                  className="block aspect-square w-full object-cover"
                />
              </Link>
            </li>
          )),
        ])}
      </ul>
      <Link
        href={`/share/${token}/journey` as Route}
        className="pressable mt-3 inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-border bg-card px-4 text-meta font-bold"
      >
        See the whole journey · {photos.length} {photos.length === 1 ? "photo" : "photos"}
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}

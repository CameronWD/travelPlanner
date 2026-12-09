import { SnackCard } from "@/components/snacks/snack-card";
import { cn } from "@/lib/cn";
import type { SnackHighlights as Highlights, SnackStopRef, SnackView } from "@/lib/snacks";

const TONE = {
  best: "bg-teal",
  worst: "bg-coral",
  divisive: "bg-lilac",
  favourite: "bg-sun",
} as const;

export interface SnackHighlightsProps {
  tripId: string;
  viewerId: string;
  highlights: Highlights;
  dates: readonly string[];
  stopOptionsByDate: Record<string, SnackStopRef[]>;
}

export function SnackHighlights({ tripId, viewerId, highlights, dates, stopOptionsByDate }: SnackHighlightsProps) {
  const tiles: { key: string; label: string; tone: keyof typeof TONE; snack: SnackView }[] = [
    { key: "best", label: "Best so far", tone: "best", snack: highlights.best },
    { key: "worst", label: "Worst so far", tone: "worst", snack: highlights.worst },
    ...(highlights.divisive
      ? [{ key: "divisive", label: "Most divisive", tone: "divisive" as const, snack: highlights.divisive }]
      : []),
    ...highlights.favourites.map(({ person, snack }) => ({
      key: `favourite-${person.id}`,
      label: person.id === viewerId ? "Your favourite" : `${person.name}'s favourite`,
      tone: "favourite" as const,
      snack,
    })),
  ];

  return (
    <section aria-label="Highlights" data-snack-highlights>
      <div
        className={cn(
          "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          "sm:-mx-6 sm:scroll-px-6 sm:px-6",
          "md:mx-0 md:grid md:snap-none md:grid-cols-2 md:items-start md:gap-4 md:overflow-visible md:px-0 lg:grid-cols-3",
        )}
      >
        {tiles.map(({ key, label, tone, snack }) => (
          <div
            key={key}
            role="group"
            aria-label={label}
            className="flex w-[78%] max-w-[300px] shrink-0 snap-start flex-col gap-2 md:w-auto md:max-w-none"
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex self-start rounded-full border-2 border-border px-2.5 py-0.5 font-display text-meta font-extrabold tracking-[-0.01em] text-on-accent",
                TONE[tone],
              )}
            >
              {label}
            </span>
            <SnackCard tripId={tripId} snack={snack} dates={dates} stopOptionsByDate={stopOptionsByDate} layout="tile" />
          </div>
        ))}
      </div>
    </section>
  );
}

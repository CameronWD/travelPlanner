import { cn } from "@/lib/cn";

export interface ShareTallyProps {
  nights: number;
  stops: number;
  countries: number;
}

// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER = "text-[52px]";
// eslint-disable-next-line no-restricted-syntax -- hero size outside the scale
const HERO_NUMBER_STACKED = "lg:text-[48px]";

const pluralize = (n: number, singular: string, plural: string) => (n === 1 ? singular : plural);

/** SHARE.md §6 — nights, stops, countries. Never distance or spend. */
export function ShareTally({ nights, stops, countries, fill = false, stacked = false }: ShareTallyProps & { fill?: boolean; stacked?: boolean }) {
  const cells: Array<{ n: number; label: string }> = [
    { n: nights, label: pluralize(nights, "night", "nights") },
    { n: stops, label: pluralize(stops, "stop", "stops") },
    { n: countries, label: pluralize(countries, "country", "countries") },
  ];

  return (
    <section
      data-slot="share-tally"
      aria-label="Trip tally"
      className={cn(
        "grid grid-cols-3 divide-x-2 divide-border overflow-hidden rounded-xl border-2 border-border bg-card shadow-hard-4",
        fill && "h-full",
        stacked && "lg:h-full lg:grid-cols-1 lg:divide-x-0 lg:divide-y-2",
      )}
    >
      {cells.map((cell) => (
        <div key={cell.label} className={cn("px-3 py-3", fill && "flex flex-col items-center justify-center", stacked && "flex flex-col justify-center lg:px-5")}>
          <p className={cn("font-display font-extrabold leading-none tabular-nums", fill ? HERO_NUMBER : "text-page", stacked && HERO_NUMBER_STACKED)}>{cell.n}</p>
          <p className={cn("mt-1 text-meta font-bold", stacked && "lg:text-body")}>{cell.label}</p>
        </div>
      ))}
    </section>
  );
}

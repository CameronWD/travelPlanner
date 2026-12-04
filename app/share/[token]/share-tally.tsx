import { cn } from "@/lib/cn";

export interface ShareTallyProps {
  nights: number;
  stops: number;
  countries: number;
}

const pluralize = (n: number, singular: string, plural: string) => (n === 1 ? singular : plural);

/** SHARE.md §6 — nights, stops, countries. Never distance or spend. */
export function ShareTally({ nights, stops, countries, fill = false }: ShareTallyProps & { fill?: boolean }) {
  const cells: Array<{ n: number; label: string }> = [
    { n: nights, label: pluralize(nights, "night", "nights") },
    { n: stops, label: pluralize(stops, "stop", "stops") },
    { n: countries, label: pluralize(countries, "country", "countries") },
  ];

  return (
    <section
      data-slot="share-tally"
      aria-label="Trip tally"
      className={cn("grid grid-cols-3 divide-x-2 divide-border overflow-hidden rounded-2xl border-2 border-border bg-card shadow-hard-4", fill && "h-full")}
    >
      {cells.map((cell) => (
        <div key={cell.label} className={cn("px-3 py-3", fill && "flex flex-col items-center justify-center")}>
          <p className={cn("font-display font-extrabold leading-none tabular-nums", fill ? "text-[52px]" : "text-[30px]")}>{cell.n}</p>
          <p className="mt-1 text-xs font-bold">{cell.label}</p>
        </div>
      ))}
    </section>
  );
}

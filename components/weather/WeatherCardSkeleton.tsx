import { cn } from "@/lib/cn";

/** Same footprint as the card; canvas bars where the text will be (WEATHER_CARD §6). */
export function WeatherCardSkeleton() {
  const bar = "tp-pulse rounded-full bg-canvas";
  return (
    <div role="status" aria-label="Loading weather" className="relative flex h-[140px] w-full flex-col overflow-hidden rounded-[20px] border-2 border-border bg-card p-[14px_16px] shadow-hard-2">
      <span className={cn(bar, "absolute right-4 top-4 size-14 rounded-full")} />
      <span className={cn(bar, "mt-3 h-9 w-28")} />
      <span className={cn(bar, "mt-3 h-3.5 w-32")} />
      <span className={cn(bar, "mt-auto h-3 w-full")} />
    </div>
  );
}

import { cn } from "@/lib/cn";

/** Same footprint as the card; canvas bars where the text will be (WEATHER_CARD §6). */
export function WeatherCardSkeleton({ size }: { size: "regular" | "compact" | "mini" }) {
  const mini = size === "mini";
  const compact = size === "compact";
  const bar = "tp-pulse rounded-full bg-canvas";
  return (
    <div role="status" aria-label="Loading weather" className={cn("relative flex w-full flex-col overflow-hidden border-2 border-border bg-card", mini ? "h-[92px] rounded-[18px] p-[12px_16px] shadow-hard-2" : compact ? "h-[140px] rounded-[20px] p-[14px_16px] shadow-hard-2" : "h-[236px] rounded-3xl p-[20px_22px] shadow-hard-3")}>
      <span className={cn(bar, "absolute right-4 top-4 rounded-full", mini ? "size-10" : compact ? "size-14" : "size-24")} />
      {size === "regular" ? <span className={cn(bar, "h-3 w-[130px]")} /> : null}
      <span className={cn(bar, "mt-3 h-[52px] w-[150px]", compact && "h-9 w-28", mini && "mt-0 h-8 w-24")} />
      <span className={cn(bar, "mt-3 h-[18px] w-[180px]", compact && "h-3.5 w-32", mini && "mt-2 h-3.5 w-28")} />
      {!mini ? <span className={cn(bar, "mt-auto h-3 w-full")} /> : null}
    </div>
  );
}

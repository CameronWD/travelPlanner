import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { DayWeather } from "@/lib/weather";
import { themeFill, type WeatherTheme } from "@/lib/weather/theme";
import { Scene } from "@/components/weather/scenes";
import { DaylightArc } from "@/components/weather/daylight-arc";
import type { DaylightView } from "@/lib/daylight";

export interface WeatherCardProps {
  theme: WeatherTheme;
  day: DayWeather | null;
  daylight: DaylightView;
  nowLocal?: string | null;
  forecastOpensOn?: string | null;
  clearOfCredit?: boolean;
  className?: string;
}

const deg = (n: number | null) => (n == null ? "—" : `${Math.round(n)}°`);

function Chip({ children, ink = false, testId = "wx-chip", className }: { children: ReactNode; ink?: boolean; testId?: string; className?: string }) {
  return (
    <span data-testid={testId} className={cn("inline-flex items-center whitespace-nowrap rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold", ink ? "bg-primary text-primary-foreground" : "bg-card text-foreground", className)}>
      {children}
    </span>
  );
}

/**
 * The Weather card (WEATHER_CARD.md): one fixed layout; the theme sets the
 * fill and the scene. Server Component. Text on every fill is ink via the
 * island utility; the night card is ink with paper text.
 */
export function WeatherCard({ theme, day, daylight, nowLocal, forecastOpensOn, clearOfCredit = false, className }: WeatherCardProps) {
  const night = theme.key === "night";
  const tooFar = theme.key === "too-far";
  const noForecast = theme.key === "no-forecast";
  const box = cn(
    "relative flex w-full flex-col overflow-hidden border-2",
    "h-[140px] rounded-[20px] p-[14px_16px]",
    noForecast
      ? "border-border bg-background text-foreground shadow-hard-2"
      : tooFar
      ? "border-dashed border-border bg-background text-foreground"
      : cn(themeFill(theme.key), night ? "border-border text-wx-night-text shadow-[5px_5px_0_var(--color-coral)]" : "island border-border shadow-hard-2"),
    className,
  );

  if (tooFar) {
    return (
      <section aria-label="Weather" className={box}>
        <p className="mt-1 font-display text-[26px] font-extrabold leading-none tracking-[-0.03em]">Too far out</p>
        <p className="mt-2 text-[12px] font-semibold text-muted-foreground">
          Too far out for a forecast.{forecastOpensOn ? ` The real forecast starts on ${forecastOpensOn}, 15 days before.` : ""}
        </p>
        <div className="mt-auto flex flex-wrap gap-2">
          {daylight.sunrise && daylight.sunset ? <Chip>{`↑ ${daylight.sunrise} · ${daylight.sunset} ↓`}</Chip> : null}
        </div>
      </section>
    );
  }

  if (noForecast) {
    return (
      <section aria-label="Weather" className={box}>
        <p data-testid="wx-no-forecast" className="mt-1 font-display text-[17px] font-extrabold leading-tight tracking-[-0.02em]">No forecast right now</p>
        <div className="relative mt-auto">
          <DaylightArc {...daylight} now={nowLocal} />
        </div>
      </section>
    );
  }

  const high = night && day?.current ? day.current.tempC : day?.highC ?? null;
  return (
    <section aria-label="Weather" className={box}>
      {theme.scene ? <Scene scene={theme.scene} isDay={day?.current?.isDay ?? true} gustsKph={day?.gustsKph ?? null} clearOfCredit={clearOfCredit} /> : null}
      {theme.offline ? <Chip ink testId="wx-offline" className="absolute right-3 top-3">{theme.offline}</Chip> : null}

      <div className="relative flex flex-col">
        <p className="mt-1 flex items-baseline gap-2 whitespace-nowrap font-display text-[44px] font-extrabold leading-[.9] tracking-[-0.04em]">
          <span className="sr-only">{night && day?.current ? `${Math.round(day.current.tempC)} degrees now` : `High ${day?.highC == null ? "unknown" : Math.round(day.highC)} degrees, low ${day?.lowC == null ? "unknown" : Math.round(day.lowC)} degrees`}</span>
          <span aria-hidden="true">{deg(high)}</span>
          <span aria-hidden="true" className="font-display text-[20px] font-extrabold tracking-[-0.02em]">{night ? "now" : `/ ${deg(day?.lowC ?? null)}`}</span>
        </p>
        <p className="mt-1 flex min-w-0 items-center gap-2 text-[17px]">
          <span className="min-w-0 truncate font-display font-extrabold tracking-[-0.02em]">{theme.condition}</span>
          {theme.chip ? <Chip className="shrink-0 text-[10px]">{theme.chip}</Chip> : null}
        </p>
      </div>

      <div className="relative mt-auto">
        <DaylightArc {...daylight} now={nowLocal} />
      </div>
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className={cn("relative mt-1 self-start text-[10px] font-medium leading-none underline-offset-2 hover:underline", night ? "text-wx-night-text/80" : "text-muted-foreground", clearOfCredit && "tap-target")}>
        Weather by Open-Meteo
      </a>
    </section>
  );
}

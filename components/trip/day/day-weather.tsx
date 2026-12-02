import { WeatherCard } from "@/components/weather/WeatherCard";
import { WeatherOpener } from "@/components/weather/weather-opener";
import { getDayWeatherView } from "@/lib/day-view-loader";
import type { DayWeather as DayWeatherReading } from "@/lib/weather";
import type { WeatherTheme } from "@/lib/weather/theme";

const deg = (n: number) => `${Math.round(n)}°`;

function weatherSummary(theme: WeatherTheme, day: DayWeatherReading | null): string {
  if (theme.key === "too-far") return "Too far out for a forecast";
  if (theme.key === "no-forecast") return theme.condition;
  const high = day?.highC;
  const low = day?.lowC;
  const reading =
    theme.key === "night" && day?.current
      ? `${deg(day.current.tempC)} now`
      : high != null && low != null
      ? `${deg(high)} / ${deg(low)}`
      : high != null
      ? `High ${deg(high)}`
      : low != null
      ? `Low ${deg(low)}`
      : null;
  return [reading, theme.condition, theme.chip, theme.offline].filter(Boolean).join(", ");
}

/**
 * The Day view's weather island (DAY_VIEW §4): an async Server Component the
 * page awaits inside its own <Suspense fallback={<WeatherCardSkeleton/>}>, so
 * the day's plan never waits on Open-Meteo. Always renders a card: the page
 * only mounts this where a Stop has coordinates, and a failed reading is the
 * card's "No forecast right now" state, so the placeholder never vanishes.
 */
export async function DayWeather({
  input,
  dateISO,
  today,
  placeName,
  size,
  mini = false,
}: {
  input: { lat: number; lng: number; timezone: string };
  dateISO: string;
  today: string;
  placeName: string;
  size: "regular" | "compact";
  mini?: boolean;
}) {
  const v = await getDayWeatherView({ ...input, dateISO, today, placeName });
  const card = (cardSize: "regular" | "compact" | "mini") => (
    <WeatherCard
      size={cardSize}
      dateLabel={v.dateLabel}
      placeName={v.placeName}
      theme={v.theme}
      day={v.day}
      daylight={v.daylight}
      nowLocal={v.nowLocal}
      forecastOpensOn={v.forecastOpensOn}
    />
  );
  return mini ? <WeatherOpener summary={weatherSummary(v.theme, v.day)} mini={card("mini")} full={card("compact")} /> : card(size);
}

import { WeatherCard } from "@/components/weather/WeatherCard";
import { WeatherOpener } from "@/components/weather/weather-opener";
import { getDayWeatherView } from "@/lib/day-view-loader";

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
  return mini ? <WeatherOpener mini={card("mini")} full={card("compact")} /> : card(size);
}

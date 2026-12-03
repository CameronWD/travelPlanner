import { WeatherCard } from "@/components/weather/WeatherCard";
import { getDayWeatherView } from "@/lib/day-view-loader";

export interface ShareWeatherInput {
  lat: number;
  lng: number;
  timezone: string;
  dateISO: string;
  today: string;
  placeName: string;
}

export async function ShareWeather({ input }: { input: ShareWeatherInput }) {
  let v;
  try {
    v = await getDayWeatherView(input);
  } catch {
    return null;
  }
  return (
    <WeatherCard
      size="compact"
      dateLabel={v.dateLabel}
      placeName={v.placeName}
      theme={v.theme}
      day={v.day}
      daylight={v.daylight}
      nowLocal={v.nowLocal}
      forecastOpensOn={v.forecastOpensOn}
      clearOfCredit
    />
  );
}

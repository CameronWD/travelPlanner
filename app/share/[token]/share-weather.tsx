import { WeatherCard } from "@/components/weather/WeatherCard";
import { cache } from "react";
import { getDayWeatherView } from "@/lib/day-weather-view";

// The phone panel and the desktop card both show this; they pass the same input object, so one request.
const dayWeatherView = cache(getDayWeatherView);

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
    v = await dayWeatherView(input);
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

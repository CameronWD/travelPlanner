import { daysBetween, formatDayLabel } from "@/lib/dates";
import { instantToZonedTime } from "@/lib/tz";
import { daylight, utcHmToZone, type DaylightView } from "@/lib/daylight";
import { getDayWeather, type DayWeather } from "@/lib/weather";
import { getWeatherTheme, type WeatherTheme } from "@/lib/weather/theme";
import { forecastOpensOn as forecastOpensOnFor } from "@/lib/day-view-model";

/** Separate, awaited inside a Suspense boundary (DAY_VIEW §4). */
export interface DayWeatherView {
  theme: WeatherTheme;
  day: DayWeather | null;
  daylight: DaylightView;
  nowLocal: string | null;
  forecastOpensOn: string | null;
  dateLabel: string;
  placeName: string;
}

export async function getDayWeatherView(i: {
  lat: number;
  lng: number;
  timezone: string;
  dateISO: string;
  today: string;
  placeName: string;
}): Promise<DayWeatherView> {
  const { lat, lng, timezone, dateISO, today, placeName } = i;
  const dateLabel = formatDayLabel(dateISO);
  const daysOut = daysBetween(today, dateISO);
  const isToday = daysOut === 0;

  const day = await getDayWeather({ lat, lng, dateISO, today, withCurrent: isToday });
  // formatDayLabel is "Sat 12 Dec" — the month is its third word.
  const theme = getWeatherTheme({ day, daysOut, isToday, monthShort: dateLabel.split(" ")[2] });

  // Sunrise/sunset come from lib/daylight.ts (NOAA, offline — ADR 0015), in the Stop's zone.
  const dl = daylight(lat, lng, dateISO);
  const daylightView: DaylightView = {
    sunrise: dl.sunriseUTC != null ? utcHmToZone(dateISO, dl.sunriseUTC, timezone) : null,
    sunset: dl.sunsetUTC != null ? utcHmToZone(dateISO, dl.sunsetUTC, timezone) : null,
    dayLengthMin: dl.dayLengthMin,
    polarDay: dl.polarDay,
    polarNight: dl.polarNight,
  };

  return {
    theme,
    day,
    daylight: daylightView,
    nowLocal: isToday ? instantToZonedTime(new Date(), timezone) : null,
    forecastOpensOn: theme.key === "too-far" ? forecastOpensOnFor(dateISO) : null,
    dateLabel,
    placeName,
  };
}

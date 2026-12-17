import { Suspense, type ComponentProps } from "react";
import { CalendarHeart } from "lucide-react";
import { DayWeather } from "@/components/trip/day/day-weather";
import { WeatherCardSkeleton } from "@/components/weather/WeatherCardSkeleton";

export function DayWeatherLines({
  input,
  date,
  today,
  holidays,
}: {
  input: (ComponentProps<typeof DayWeather>["input"] & { placeName: string }) | null;
  date: string;
  today: string;
  holidays: string[];
}) {
  return (
    <>
      {input && (
        <Suspense fallback={<WeatherCardSkeleton size="compact" />}>
          <DayWeather input={input} dateISO={date} today={today} placeName={input.placeName} size="compact" />
        </Suspense>
      )}
      {holidays.map((line) => (
        <p key={line} role="note" className="flex items-start gap-1.5 text-meta font-semibold leading-5 text-muted-foreground">
          <CalendarHeart aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {line}
        </p>
      ))}
    </>
  );
}

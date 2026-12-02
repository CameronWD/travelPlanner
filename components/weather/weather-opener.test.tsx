import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WeatherCard } from "@/components/weather/WeatherCard";
import { getWeatherTheme } from "@/lib/weather/theme";
import type { DayWeather } from "@/lib/weather";
import { WeatherOpener } from "./weather-opener";

const usage = vi.hoisted(() => ({ recordUsageAction: vi.fn() }));
vi.mock("@/lib/usage/client", () => usage);

const day: DayWeather = { source: "forecast", highC: 13, lowC: 8, code: 80, label: "Showers", precipProbMax: 70, gustsKph: null, uvMax: null, snowfallCm: null, current: null, fetchedAt: 0, stale: false };
const daylight = { sunrise: "08:12", sunset: "16:33", dayLengthMin: 501, polarDay: false, polarNight: false };
const theme = getWeatherTheme({ day, daysOut: 0, isToday: true, monthShort: "Dec", now: () => 0 })!;
const props = { dateLabel: "Sat 12 Dec", placeName: "Munich", theme, day, daylight };

describe("WeatherOpener", () => {
  it("the whole small card opens the compact card in place, records the opening once, and folds back", async () => {
    const { container } = render(
      <WeatherOpener summary="13° / 8°, Showers" mini={<WeatherCard size="mini" {...props} />} full={<WeatherCard size="compact" {...props} />} />,
    );
    const button = screen.getByRole("button", { name: "Weather: 13° / 8°, Showers. Show details" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.querySelector("section")!.className).toContain("h-[92px]");
    expect(container.querySelector("[data-daylight-arc]")).toBeNull();

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAccessibleName("Weather: 13° / 8°, Showers. Hide details");
    expect(button.querySelector("section")!.className).toContain("h-[140px]");
    expect(button.querySelector("[data-daylight-arc]")).not.toBeNull();
    expect(usage.recordUsageAction.mock.calls).toEqual([["weather-detail-opened"]]);

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector("[data-daylight-arc]")).toBeNull();
    expect(usage.recordUsageAction).toHaveBeenCalledTimes(1);
  });

  it("is a full-width, left-aligned block with a focus ring", () => {
    render(<WeatherOpener summary="13° / 8°, Showers" mini={<WeatherCard size="mini" {...props} />} full={<WeatherCard size="compact" {...props} />} />);
    const classes = screen.getByRole("button").className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["block", "w-full", "text-left", "focus-visible:outline-ring"]));
  });
});

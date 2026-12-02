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
const opener = () => render(<WeatherOpener mini={<WeatherCard size="mini" {...props} />} full={<WeatherCard size="compact" {...props} />} />);

describe("WeatherOpener", () => {
  it("a button over the small card opens the compact card in place, records the opening once, and folds back", async () => {
    const { container } = opener();
    const button = screen.getByRole("button", { name: "Weather details" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("region", { name: "Weather" }).className).toContain("h-[92px]");
    expect(container.querySelector("[data-daylight-arc]")).toBeNull();

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAccessibleName("Weather details");
    expect(screen.getByRole("region", { name: "Weather" }).className).toContain("h-[140px]");
    expect(container.querySelector("[data-daylight-arc]")).not.toBeNull();
    expect(usage.recordUsageAction.mock.calls).toEqual([["weather-detail-opened"]]);

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector("[data-daylight-arc]")).toBeNull();
    expect(usage.recordUsageAction).toHaveBeenCalledTimes(1);
  });

  it("the opened card stays real content: its heading, region and daylight are not inside the button", async () => {
    opener();
    const button = screen.getByRole("button", { name: "Weather details" });
    await userEvent.click(button);
    const region = screen.getByRole("region", { name: "Weather" });
    expect(region.closest("button")).toBeNull();
    expect(screen.getByRole("heading", { name: "Weather" }).closest("button")).toBeNull();
    expect(region.querySelector("[data-daylight-arc]")!.closest("button")).toBeNull();
    expect(button).toBeEmptyDOMElement();
    expect(button.parentElement).toBe(region.parentElement);
  });

  it("covers the whole card with a focus ring", () => {
    opener();
    const classes = screen.getByRole("button").className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["absolute", "inset-0", "rounded-[18px]", "focus-visible:outline-ring"]));
    expect(screen.getByRole("button").parentElement!.className.split(/\s+/)).toContain("relative");
  });
});

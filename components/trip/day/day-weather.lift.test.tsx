import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getWeatherTheme } from "@/lib/weather/theme";

const { viewMock } = vi.hoisted(() => ({ viewMock: vi.fn() }));
vi.mock("@/lib/day-view-loader", () => ({ getDayWeatherView: viewMock }));

import { DayWeather } from "@/components/trip/day/day-weather";

const input = { lat: 48.58, lng: 7.75, timezone: "Europe/Paris" };
const day = { source: "forecast", highC: 9, lowC: 5, code: 61, label: "Rain", precipProbMax: null, gustsKph: null, uvMax: null, snowfallCm: null, current: null, fetchedAt: 0, stale: false } as const;

async function renderCard(size: "regular" | "compact") {
  const theme = getWeatherTheme({ daysOut: 3, isToday: false, monthShort: "Dec", now: () => 2 * 3600 * 1000, day });
  viewMock.mockResolvedValue({ theme, day, daylight: { sunrise: "08:12", sunset: "16:33", dayLengthMin: 501, polarDay: false, polarNight: false }, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
  render(await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg", size }));
  return screen.getByRole("region", { name: "Weather" });
}

describe("DayWeather clears the credit line on the compact card only", () => {
  it("compact: scene lifted and credit has a tap area", async () => {
    const card = await renderCard("compact");
    expect(card.querySelector("[data-lift]")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Weather by Open-Meteo" })).toHaveClass("tap-target");
  });
  it("regular: nothing lifted, no tap area", async () => {
    const card = await renderCard("regular");
    expect(card.querySelector("[data-lift]")).toBeNull();
    expect(screen.getByRole("link", { name: "Weather by Open-Meteo" })).not.toHaveClass("tap-target");
  });
});

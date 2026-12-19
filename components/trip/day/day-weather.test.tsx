import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { viewMock } = vi.hoisted(() => ({ viewMock: vi.fn() }));
vi.mock("@/lib/day-view-loader", () => ({ getDayWeatherView: viewMock }));
vi.mock("@/components/weather/WeatherCard", () => ({
  WeatherCard: (p: { clearOfCredit?: boolean }) => <section aria-label="Weather" data-clear={String(p.clearOfCredit)} />,
}));

import { DayWeather } from "@/components/trip/day/day-weather";

const input = { lat: 48.58, lng: 7.75, timezone: "Europe/Paris" };

describe("DayWeather", () => {
  it("loads the Stop's weather view and renders the card", async () => {
    viewMock.mockResolvedValue({ theme: { key: "sunny" }, day: null, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    render((await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg" }))!);
    expect(viewMock).toHaveBeenCalledWith({ ...input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg" });
    expect(screen.getByRole("region", { name: "Weather" })).toHaveAttribute("data-clear", "true");
  });
  it("the card is not a button and has none over it", async () => {
    viewMock.mockResolvedValue({ theme: { key: "rain", condition: "Rain" }, day: { highC: 15, lowC: 9 }, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    render((await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-12", placeName: "Strasbourg" }))!);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("a no-forecast view still renders a card in the day's place", async () => {
    viewMock.mockResolvedValue({ theme: { key: "no-forecast", condition: "No forecast right now" }, day: null, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    const el = await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg" });
    expect(el).not.toBeNull();
    render(el);
    expect(screen.getByRole("region", { name: "Weather" })).toBeInTheDocument();
  });
});

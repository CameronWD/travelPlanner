import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { viewMock } = vi.hoisted(() => ({ viewMock: vi.fn() }));
vi.mock("@/lib/day-view-loader", () => ({ getDayWeatherView: viewMock }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
vi.mock("@/components/weather/WeatherCard", () => ({
  WeatherCard: (p: { size: string; dateLabel: string; placeName: string }) => <section aria-label="Weather" data-size={p.size}>{`${p.placeName} ${p.dateLabel}`}</section>,
}));

import { DayWeather } from "@/components/trip/day/day-weather";

const input = { lat: 48.58, lng: 7.75, timezone: "Europe/Paris" };

describe("DayWeather", () => {
  it("loads the Stop's weather view and renders the card at the given size", async () => {
    viewMock.mockResolvedValue({ theme: { key: "sunny" }, day: null, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    render((await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg", size: "compact" }))!);
    expect(viewMock).toHaveBeenCalledWith({ ...input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg" });
    expect(screen.getByRole("region", { name: "Weather" })).toHaveAttribute("data-size", "compact");
    expect(screen.getByText("Strasbourg Sat 12 Dec")).toBeInTheDocument();
  });
  it("mini: the small card is a button that opens the compact card in place and folds it back", async () => {
    viewMock.mockResolvedValue({ theme: { key: "rain", condition: "Showers" }, day: { highC: 13.4, lowC: 8 }, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    render((await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-12", placeName: "Strasbourg", size: "compact", mini: true }))!);
    const button = screen.getByRole("button", { name: "Weather: 13° / 8°, Showers. Show details" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Strasbourg Sat 12 Dec").closest("[data-size]")).toHaveAttribute("data-size", "mini");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAccessibleName("Weather: 13° / 8°, Showers. Hide details");
    expect(screen.getByText("Strasbourg Sat 12 Dec").closest("[data-size]")).toHaveAttribute("data-size", "compact");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Strasbourg Sat 12 Dec").closest("[data-size]")).toHaveAttribute("data-size", "mini");
  });
  it.each([
    ["night", { key: "night", condition: "Clear" }, { highC: 4, lowC: -1, current: { tempC: 1.6, isDay: false } }, "Weather: 2° now, Clear. Show details"],
    ["typical", { key: "rain", condition: "Showers", chip: "Typical for Dec" }, { highC: 13, lowC: 8 }, "Weather: 13° / 8°, Showers, Typical for Dec. Show details"],
    ["offline", { key: "rain", condition: "Showers", offline: "Offline · updated 3h ago" }, { highC: 13, lowC: 8 }, "Weather: 13° / 8°, Showers, Offline · updated 3h ago. Show details"],
    ["too far", { key: "too-far", condition: "Too far out" }, null, "Weather: Too far out for a forecast. Show details"],
    ["no forecast", { key: "no-forecast", condition: "No forecast right now" }, null, "Weather: No forecast right now. Show details"],
  ])("mini, %s: the button names what the card shows", async (_label, theme, day, name) => {
    viewMock.mockResolvedValue({ theme, day, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    render((await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-12", placeName: "Strasbourg", size: "compact", mini: true }))!);
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });
  it("not mini: no button", async () => {
    viewMock.mockResolvedValue({ theme: { key: "rain", condition: "Rain" }, day: { highC: 15, lowC: 9 }, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    render((await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-12", placeName: "Strasbourg", size: "compact" }))!);
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("a no-forecast view still renders a card in the day's place", async () => {
    viewMock.mockResolvedValue({ theme: { key: "no-forecast", condition: "No forecast right now" }, day: null, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Strasbourg" });
    const el = await DayWeather({ input, dateISO: "2026-12-12", today: "2026-12-01", placeName: "Strasbourg", size: "regular" });
    expect(el).not.toBeNull();
    render(el);
    expect(screen.getByRole("region", { name: "Weather" })).toBeInTheDocument();
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

const loader = vi.hoisted(() => ({ calls: [] as unknown[], impl: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/day-weather-view", () => ({
  getDayWeatherView: (input: unknown) => {
    loader.calls.push(input);
    return loader.impl!();
  },
}));
vi.mock("@/components/weather/WeatherCard", () => ({
  WeatherCard: (p: { size: string; placeName: string; clearOfCredit?: boolean }) => <i data-testid="wx" data-size={p.size} data-place={p.placeName} data-clear={String(p.clearOfCredit)} />,
}));
import { ShareWeather } from "./share-weather";

const input = { lat: 48.1, lng: 11.6, timezone: "Europe/Berlin", dateISO: "2026-12-12", today: "2026-12-12", placeName: "Munich" };

describe("ShareWeather", () => {
  beforeEach(() => {
    loader.calls.length = 0;
  });

  it("renders the compact Weather card for the Stop", async () => {
    loader.impl = async () => ({ theme: {}, day: null, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Munich" });
    const { getByTestId } = render(await ShareWeather({ input }));
    expect(loader.calls).toEqual([input]);
    expect(getByTestId("wx").dataset).toMatchObject({ size: "compact", place: "Munich", clear: "true" });
  });

  it("does not open: no button around the card", async () => {
    loader.impl = async () => ({ theme: {}, day: null, daylight: {}, nowLocal: null, forecastOpensOn: null, dateLabel: "Sat 12 Dec", placeName: "Munich" });
    const { container } = render(await ShareWeather({ input }));
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("[aria-expanded]")).toBeNull();
  });

  it("renders nothing when the weather load fails", async () => {
    loader.impl = async () => {
      throw new Error("boom");
    };
    const out = await ShareWeather({ input });
    const { container } = render(<>{out}</>);
    expect(container.innerHTML).toBe("");
  });
});

import { fireEvent, render, screen } from "@testing-library/react";

const begin = vi.hoisted(() => vi.fn());
vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/components/navigation/navigation-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/navigation/navigation-pending")>()),
  useBeginNavigation: () => begin,
}));
import type { Route } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NowNextCard } from "./now-next-card";
import type { NowNext } from "@/lib/now-next";
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn() }));
import { recordUsageAction } from "@/lib/usage/client";

const props = { tripId: "t1", dayMapHref: "/trips/x/day/2026-12-19?map=1" as Route };

describe("NowNextCard", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T08:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("in-transit shows the arrival in the arrival zone", () => {
    const nowNext: NowNext = {
      kind: "in-transit",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "Paris to London",
      arrivesName: "London",
      arrivesAt: "2026-12-19T09:30:00.000Z",
      arrivesZone: "Europe/London",
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText("Arrives London 09:30")).toBeInTheDocument();
  });

  it("a departure more than a day away shows the date, time and route with no countdown", () => {
    const nowNext: NowNext = {
      kind: "next-departure",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "Paris to London",
      departsAt: "2026-12-19T06:02:00.000Z",
      departsZone: "Europe/Paris",
      withinDay: false,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText("Sat 19 Dec 07:02 · Paris to London")).toBeInTheDocument();
    expect(screen.queryByText(/\d+h \d+m|in \d+m/)).toBeNull();
  });

  it("a departure within a day shows the countdown", () => {
    const nowNext: NowNext = {
      kind: "next-departure",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "Paris to London",
      departsAt: new Date(Date.now() + 3 * 3_600_000 + 60_000).toISOString(),
      departsZone: "Europe/Paris",
      withinDay: true,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText(/Next departure · in 3h/)).toBeInTheDocument();
    expect(screen.getByText("Paris to London")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Day map/ })).toHaveAttribute("href", props.dayMapHref);
  });

  it("a next thing with a place offers Directions as a 56px Google link, plus Day map", () => {
    const nowNext: NowNext = {
      kind: "next-thing",
      target: { type: "item", id: "i1" },
      title: "Louvre",
      startsAt: "2026-12-19T09:00:00.000Z",
      zone: "Europe/Paris",
      place: { lat: 48.86, lng: 2.34 },
      address: null,
      placeId: null,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    const directions = screen.getByRole("link", { name: /Directions/ });
    expect(directions).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=48.86%2C2.34&travelmode=transit",
    );
    expect(directions.className).toContain("min-h-14");
    expect(screen.getByRole("link", { name: /Day map/ })).toHaveAttribute("href", props.dayMapHref);
  });

  it("a next thing with an address uses it as the destination", () => {
    const nowNext: NowNext = {
      kind: "next-thing",
      target: { type: "accommodation", id: "a1" },
      title: "Hotel",
      startsAt: null,
      zone: "Europe/Paris",
      place: null,
      address: "1 Rue de Rivoli",
      placeId: null,
    };
    render(<NowNextCard nowNext={nowNext} {...props} localMode="DRIVE" />);
    expect(screen.getByRole("link", { name: /Directions/ })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=1+Rue+de+Rivoli&travelmode=driving",
    );
  });

  it("a next thing with neither place nor address has no Directions but keeps the title", () => {
    const nowNext: NowNext = {
      kind: "next-thing",
      target: { type: "item", id: "i1" },
      title: "Free afternoon",
      startsAt: "2026-12-19T13:00:00.000Z",
      zone: "Europe/Paris",
      place: null,
      address: null,
      placeId: null,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText(/Free afternoon/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Directions/ })).toBeNull();
  });

  const back = "https://www.google.com/maps/dir/?api=1&destination=Hotel&travelmode=transit";

  it("says Nothing else scheduled with Back to stay and Day map", () => {
    render(<NowNextCard nowNext={{ kind: "nothing", tomorrow: null }} {...props} directionsBack={back} />);
    expect(screen.getByText("Nothing else scheduled")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.textContent?.trim())).toEqual(["Back to stay", "Day map"]);
    expect(screen.queryByText(/^Tomorrow/)).toBeNull();
  });

  it("adds the tomorrow line", () => {
    const nowNext: NowNext = {
      kind: "nothing",
      tomorrow: { transportId: "tr1", mode: "TRAIN", routeLabel: "Munich to Strasbourg", departsAt: "2026-12-20T05:51:00.000Z", departsZone: "Europe/Berlin" },
    };
    render(<NowNextCard nowNext={nowNext} {...props} directionsBack={back} />);
    expect(screen.getByText("Nothing else scheduled")).toBeInTheDocument();
    expect(screen.getByText("Tomorrow 06:51 · Munich to Strasbourg")).toBeInTheDocument();
  });

  it("offers the Day map alone when there is no stay tonight", () => {
    render(<NowNextCard nowNext={{ kind: "nothing", tomorrow: null }} {...props} />);
    expect(screen.getByText("Nothing else scheduled")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.textContent?.trim())).toEqual(["Day map"]);
  });

  it("in-transit without an arrival name shows just the time", () => {
    const nowNext: NowNext = {
      kind: "in-transit",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "",
      arrivesName: null,
      arrivesAt: "2026-12-19T09:30:00.000Z",
      arrivesZone: "Europe/London",
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText("Arrives 09:30")).toBeInTheDocument();
  });

  it("in-transit arriving on a later day shows the day", () => {
    const at = new Date(Date.now() + 2 * 86_400_000);
    at.setUTCHours(5, 45, 0, 0);
    const nowNext: NowNext = {
      kind: "in-transit",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "Paris to Munich",
      arrivesName: "Munich",
      arrivesAt: at.toISOString(),
      arrivesZone: "UTC",
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText(/^Arrives Munich \w{3} \d+ \w{3} 05:45$/)).toBeInTheDocument();
  });

  it("a departure with no route label has no trailing separator", () => {
    const nowNext: NowNext = {
      kind: "next-departure",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "",
      departsAt: "2026-12-19T06:02:00.000Z",
      departsZone: "Europe/Paris",
      withinDay: false,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText("Sat 19 Dec 07:02")).toBeInTheDocument();
  });

  it("a within-a-day departure that has already passed falls back to the plain line", () => {
    const nowNext: NowNext = {
      kind: "next-departure",
      transportId: "tr1",
      mode: "TRAIN",
      routeLabel: "Paris to London",
      departsAt: new Date(Date.now() - 60_000).toISOString(),
      departsZone: "UTC",
      withinDay: true,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    expect(screen.getByText(/· Paris to London$/)).toBeInTheDocument();
  });
});

describe("NowNextCard Directions is recorded", () => {
  it("tapping Directions records directions-tapped and keeps its link attributes", () => {
    vi.mocked(recordUsageAction).mockClear();
    const nowNext: NowNext = {
      kind: "next-thing",
      target: { type: "item", id: "i1" },
      title: "Louvre",
      startsAt: "2026-12-19T09:00:00.000Z",
      zone: "Europe/Paris",
      place: { lat: 48.86, lng: 2.34 },
      address: null,
      placeId: null,
    };
    render(<NowNextCard nowNext={nowNext} {...props} />);
    const directions = screen.getByRole("link", { name: /Directions/ });
    expect(directions).toHaveAttribute("target", "_blank");
    expect(directions).toHaveAttribute("rel", "noopener noreferrer");
    fireEvent.click(directions);
    expect(recordUsageAction).toHaveBeenCalledTimes(1);
    expect(recordUsageAction).toHaveBeenCalledWith("directions-tapped");
  });
});

describe("NowNextCard Back to stay", () => {
  const back = "https://www.google.com/maps/dir/?api=1&destination=Home&travelmode=transit";
  const departure = (withinDay: boolean): NowNext => ({
    kind: "next-departure",
    transportId: "tr1",
    mode: "TRAIN",
    routeLabel: "Paris to London",
    departsAt: new Date(Date.now() + (withinDay ? 3 : 48) * 3_600_000).toISOString(),
    departsZone: "Europe/Paris",
    withinDay,
  });
  const next: NowNext = {
    kind: "next-thing",
    target: { type: "item", id: "i1" },
    title: "Louvre",
    startsAt: null,
    zone: "Europe/Paris",
    place: { lat: 48.86, lng: 2.33 },
    address: null,
    placeId: null,
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T08:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ["nothing else scheduled", { kind: "nothing", tomorrow: null }],
    ["the departure countdown", departure(true)],
    ["the main card", next],
  ] as [string, NowNext][])("shows a Back to stay link in %s", (_, nowNext) => {
    render(<NowNextCard nowNext={nowNext} {...props} directionsBack={back} />);
    const link = screen.getByRole("link", { name: "Back to stay" });
    expect(link).toHaveAttribute("href", back);
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("sits after Directions and before Day map on the main card", () => {
    render(<NowNextCard nowNext={next} {...props} directionsBack={back} />);
    const names = screen.getAllByRole("link").map((l) => l.textContent?.trim());
    expect(names).toEqual(["Directions", "Back to stay", "Day map"]);
  });

  it("has no such link without it", () => {
    render(<NowNextCard nowNext={next} {...props} />);
    expect(screen.queryByRole("link", { name: "Back to stay" })).toBeNull();
  });

  const row = (links: HTMLElement[]) => {
    const parent = links[0].parentElement!;
    for (const link of links) expect(link.parentElement).toBe(parent);
    expect(parent.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid", "grid-flow-col", "auto-cols-fr"]));
    for (const link of links) expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex-col", "min-h-14", "text-meta"]));
  };

  it("puts the three buttons in one row of equal tiles, icon above label", () => {
    render(<NowNextCard nowNext={next} {...props} directionsBack={back} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    row(links);
  });

  it.each([
    ["nothing else scheduled", { kind: "nothing", tomorrow: null }],
    ["the departure countdown", departure(true)],
    ["the main card", next],
  ] as [string, NowNext][])("with no stay, %s shares the row among the rest", (_, nowNext) => {
    render(<NowNextCard nowNext={nowNext} {...props} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(nowNext.kind === "next-thing" ? 2 : 1);
    row(links);
  });
});

describe("NowNextCard: Day map (perf batch 3)", () => {
  it("opens the day through AppLink, so the tap is reported, and does not prefetch it", async () => {
    begin.mockClear();
    render(<NowNextCard nowNext={{ kind: "in-transit", transportId: "tr1", mode: "TRAIN", routeLabel: "Paris to London", arrivesName: "London", arrivesAt: "2026-12-19T09:30:00.000Z", arrivesZone: "Europe/London" }} {...props} />);
    const link = screen.getByRole("link", { name: /Day map/ });
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(link.getAttribute("href")).toMatch(/\/day\/\d{4}-\d{2}-\d{2}/);
    fireEvent.click(link);
    expect(begin).toHaveBeenCalledWith(link.getAttribute("href"));
  });
});

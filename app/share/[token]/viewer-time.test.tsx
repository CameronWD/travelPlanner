import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { renderToString } from "react-dom/server";

const { deviceTimeZone } = vi.hoisted(() => ({ deviceTimeZone: vi.fn<() => string | null>() }));
vi.mock("@/lib/tz", async (orig) => ({ ...(await orig<typeof import("@/lib/tz")>()), deviceTimeZone }));

import { PlaceTime, ViewerArrival } from "./viewer-time";
import { wallClock } from "./wall-clock";

const ARRIVES = "2026-12-06T05:45:00Z";
const BERLIN_LOCAL = wallClock(new Date(ARRIVES), "Europe/Berlin");
const props = { instant: ARRIVES, placeLocal: BERLIN_LOCAL };

describe("ViewerArrival", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("clears the text at the moment the instant passes while the page is open", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T05:44:00Z"));
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const { container } = render(<ViewerArrival {...props} />);
    expect(screen.getByText("arrives Sun 15:45 your time")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(container).not.toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps a far-future arrival on screen, then clears it when the full 30 days have passed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T05:45:00Z"));
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const { container } = render(<ViewerArrival {...props} />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByText("arrives Sun 15:45 your time")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(25 * 86_400_000);
    });
    expect(container).not.toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(5 * 86_400_000);
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing once its instant is in the past", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    vi.setSystemTime(new Date("2026-12-06T05:45:01Z"));
    const { container } = render(<ViewerArrival {...props} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("adds the arrival in the viewer's zone after mount", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    render(<ViewerArrival {...props} />);
    expect(screen.getByText("arrives Sun 15:45 your time")).toBeInTheDocument();
  });

  it("names the viewer's own weekday when it differs from the place's", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const instant = "2026-12-06T20:30:00Z";
    render(<ViewerArrival instant={instant} placeLocal={wallClock(new Date(instant), "Europe/Berlin")} />);
    expect(screen.getByText("arrives Mon 06:30 your time")).toBeInTheDocument();
  });

  it("shows nothing when the viewer's wall time equals the place's, whatever the zone names", () => {
    deviceTimeZone.mockReturnValue("Europe/Paris");
    const { container } = render(<ViewerArrival {...props} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing when the device zone cannot be read", () => {
    deviceTimeZone.mockReturnValue(null);
    const { container } = render(<ViewerArrival {...props} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on the server", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    expect(renderToString(<ViewerArrival {...props} />)).toBe("");
  });
});

describe("PlaceTime", () => {
  const paris = { timeZone: "Europe/Paris", initial: "14:20", localDateISO: "2026-12-12", placeName: "Paris", lead: "plain", sleepCue: false } as const;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-12T13:20:10Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("plain: leads with the place's weekday and time", () => {
    deviceTimeZone.mockReturnValue("Europe/Berlin");
    render(<PlaceTime {...paris} />);
    expect(screen.getByText("Sat 14:20 in Paris")).toBeInTheDocument();
    expect(screen.queryByText(/for you/)).not.toBeInTheDocument();
  });

  it("here: leads with the time and does not name the place, for a layover", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const { container } = render(<PlaceTime {...paris} placeName="Doha Hamad International" lead="here" />);
    expect(container.textContent).toBe("14:20 where they are · Sat 23:20 for you");
    expect(container.textContent).not.toContain("Doha");
  });

  it("its: reads It’s and the time", () => {
    deviceTimeZone.mockReturnValue("Europe/Berlin");
    render(<PlaceTime {...paris} lead="its" />);
    expect(screen.getByText("It’s 14:20 in Paris")).toBeInTheDocument();
  });

  it("time: leads with the place's name, for a leg under way (P19e)", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const { container } = render(<PlaceTime {...paris} lead="time" />);
    expect(container.textContent).toBe("Paris time 14:20 · Sat 23:20 for you");
  });

  it("land: leads with the time and does not name the place, for a landing place that is not a Stop", () => {
    const { container } = render(<PlaceTime {...paris} placeName="Doha Hamad International" lead="land" />);
    expect(container.textContent).toBe("14:20 where they land · Sat 23:20 for you");
    expect(container.textContent).not.toContain("Doha");
  });

  it("adds the viewer's weekday and time after mount, and ticks both each minute", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const { container } = render(<PlaceTime {...paris} />);
    expect(container.textContent).toBe("Sat 14:20 in Paris · Sat 23:20 for you");
    act(() => vi.advanceTimersByTime(60_000));
    expect(container.textContent).toBe("Sat 14:21 in Paris · Sat 23:21 for you");
    act(() => vi.advanceTimersByTime(60 * 60_000));
    expect(container.textContent).toBe("Sat 15:21 in Paris · Sun 00:21 for you");
  });

  it("brings the place half to now on mount, alongside the viewer half", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    vi.setSystemTime(new Date("2026-12-12T13:21:10Z"));
    const { container } = render(<PlaceTime {...paris} />);
    expect(container.textContent).toBe("Sat 14:21 in Paris · Sat 23:21 for you");
  });

  it("renders the place half alone on the server", () => {
    deviceTimeZone.mockReturnValue("Australia/Brisbane");
    const html = renderToString(<PlaceTime {...paris} />);
    expect(html).toContain("14:20");
    expect(html).not.toContain("for you");
    expect(html).not.toContain("Europe/Paris");
  });

  it("says probably asleep overnight at the place when asked to", () => {
    deviceTimeZone.mockReturnValue("Europe/Paris");
    expect(renderToString(<PlaceTime {...paris} sleepCue initial="23:30" />)).toContain("probably asleep");
    expect(renderToString(<PlaceTime {...paris} sleepCue initial="06:59" />)).toContain("probably asleep");
    expect(renderToString(<PlaceTime {...paris} sleepCue initial="07:00" />)).not.toContain("probably asleep");
    expect(renderToString(<PlaceTime {...paris} initial="23:30" />)).not.toContain("probably asleep");
  });

  it("follows the ticking clock into the night", () => {
    deviceTimeZone.mockReturnValue("Europe/Paris");
    vi.setSystemTime(new Date("2026-12-12T21:59:30Z"));
    render(<PlaceTime {...paris} sleepCue initial="22:59" />);
    expect(screen.queryByText("probably asleep")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByText("probably asleep")).toBeInTheDocument();
  });
});

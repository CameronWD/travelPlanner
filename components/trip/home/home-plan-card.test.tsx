import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { timelineMock } = vi.hoisted(() => ({ timelineMock: vi.fn<(p: Record<string, unknown>) => null>(() => null) }));
vi.mock("@/components/trip/timeline", () => ({ Timeline: timelineMock }));

import { HomePlanCard } from "./home-plan-card";

const props = {
  heading: "Tomorrow’s plan",
  testId: "tomorrows-plan",
  tripId: "t1",
  dayPlan: { dateISO: "2026-12-18", stop: null, timedItems: [], untimedItems: [], transportEntries: [], accommodationEntries: [] },
  hasEntries: true,
  itemDirections: {},
  attachmentsByTarget: {},
  editor: undefined,
  today: "2026-12-17",
  hopsView: { hops: [] } as never,
};

describe("HomePlanCard", () => {
  it("shows the day's Timeline the way the Today and Tomorrow views both read it", () => {
    render(<HomePlanCard {...props} />);
    expect(screen.getByRole("heading", { name: "Tomorrow’s plan" })).toBeInTheDocument();
    expect(timelineMock).toHaveBeenCalledWith(
      expect.objectContaining({ day: props.dayPlan, variant: "day", todayISO: "2026-12-17", hops: { tripId: "t1", view: props.hopsView } }),
      undefined,
    );
  });

  it("says Nothing planned with no entries, and keeps rows passed beneath it", () => {
    timelineMock.mockClear();
    render(<HomePlanCard {...props} hasEntries={false}><p>Waiting row</p></HomePlanCard>);
    expect(screen.getByText("Nothing planned")).toBeInTheDocument();
    expect(screen.getByText("Waiting row")).toBeInTheDocument();
    expect(timelineMock).not.toHaveBeenCalled();
  });
});

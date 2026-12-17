import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: { $extends: () => ({}) } }));
vi.mock("@/lib/home-next-steps-loader", () => ({ loadHomeNextSteps: vi.fn(async () => { throw new Error("boom"); }) }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn() }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn() }));
vi.mock("@/lib/reminder-reads", () => ({ listRemindersForTrip: vi.fn() }));
vi.mock("@/lib/review-reads", () => ({ latestReviewOpenCount: vi.fn(), runningReview: vi.fn() }));
vi.mock("@/lib/desktop-home-loader", () => ({ loadHomePlanningData: vi.fn() }));

import { homeNextSteps } from "./home-next-steps";

afterEach(() => vi.restoreAllMocks());

describe("homeNextSteps", () => {
  it("logs a failure under the page that asked", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await homeNextSteps({
      page: "TomorrowPage",
      tripId: "t1",
      userId: "u1",
      today: "2026-12-17",
      phase: "travelling",
      slug: "europe",
      timeZone: "Europe/Paris",
      latest: null,
      running: null,
      planning: null,
      reminders: [],
    });
    expect(error).toHaveBeenCalledWith("[TomorrowPage] failed to load Next steps:", expect.any(Error));
  });
});

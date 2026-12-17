import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: { $extends: () => ({}) } }));
vi.mock("@/lib/home-next-steps-loader", () => ({ loadHomeNextSteps: vi.fn(async () => { throw new Error("boom"); }) }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn() }));
vi.mock("@/lib/trip-shell-reads", () => ({ readTripShell: vi.fn() }));
vi.mock("@/lib/reminder-reads", () => ({ listRemindersForTrip: vi.fn() }));
vi.mock("@/lib/review-reads", () => ({ latestReviewOpenCount: vi.fn(), runningReview: vi.fn() }));
vi.mock("@/lib/desktop-home-loader", () => ({ loadHomePlanningData: vi.fn() }));

import { homeNextSteps, loadTripNextSteps } from "./home-next-steps";
import { loadHomeNextSteps } from "@/lib/home-next-steps-loader";
import { readTripShell } from "@/lib/trip-shell-reads";
import { tripSlugFor } from "@/lib/trip-slug-read";
import { listRemindersForTrip } from "@/lib/reminder-reads";
import { latestReviewOpenCount, runningReview } from "@/lib/review-reads";
import { loadHomePlanningData } from "@/lib/desktop-home-loader";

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

describe("loadTripNextSteps", () => {
  const trip = { stops: [], homeTimezone: "Europe/Paris", startDate: "2000-01-01", endDate: "2999-12-31" };

  async function useRealLoader() {
    const actual = await vi.importActual<typeof import("@/lib/home-next-steps-loader")>("@/lib/home-next-steps-loader");
    vi.mocked(loadHomeNextSteps).mockImplementation(actual.loadHomeNextSteps);
  }

  function readsAnswer() {
    vi.mocked(readTripShell).mockResolvedValue(trip as never);
    vi.mocked(tripSlugFor).mockResolvedValue("europe");
    vi.mocked(latestReviewOpenCount).mockResolvedValue(null as never);
    vi.mocked(runningReview).mockResolvedValue(null as never);
  }

  it("degrades to no Next steps, not the page's error boundary, when the Trip's own reads fail", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    readsAnswer();
    vi.mocked(readTripShell).mockRejectedValue(new Error("shell down"));
    await expect(loadTripNextSteps("TomorrowPage", "t1", "u1")).resolves.toBeNull();
    expect(error).toHaveBeenCalledWith("[TomorrowPage] failed to load Next steps:", expect.any(Error));
  });

  it("a failed Reminders read degrades to the fallback and leaves no planning read unhandled", async () => {
    await useRealLoader();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      readsAnswer();
      vi.mocked(listRemindersForTrip).mockRejectedValue(new Error("reminders down"));
      vi.mocked(loadHomePlanningData).mockImplementation(() => new Promise((_, reject) => setTimeout(() => reject(new Error("planning down")), 0)));
      await expect(loadTripNextSteps("TomorrowPage", "t1", "u1")).resolves.toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith("[TomorrowPage] failed to load Next steps:", expect.any(Error));
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});

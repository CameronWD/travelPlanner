import { describe, expect, it, vi, beforeEach } from "vitest";

const { redirectMock, loadTomorrowViewMock, loadTripNextStepsMock, tomorrowViewMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
  loadTomorrowViewMock: vi.fn(),
  loadTripNextStepsMock: vi.fn(async () => null),
  tomorrowViewMock: vi.fn<(p: Record<string, unknown>) => null>(() => null),
}));
vi.mock("next/navigation", () => ({ redirect: redirectMock, notFound: vi.fn() }));
vi.mock("@/lib/guards", () => ({ requireTripAccess: vi.fn(async () => ({ user: { id: "u1" } })) }));
vi.mock("@/lib/trip-shell-reads", () => ({
  readTripShell: vi.fn(async () => ({ homeTimezone: null, stops: [{ id: "s1", timezone: "Europe/Paris", arriveDate: "2026-12-10", departDate: "2026-12-20", sortOrder: 0 }] })),
}));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: vi.fn(async () => "europe") }));
vi.mock("@/lib/tomorrow-view-loader", () => ({ loadTomorrowView: loadTomorrowViewMock }));
vi.mock("@/components/trip/home/home-next-steps", () => ({ loadTripNextSteps: loadTripNextStepsMock }));
vi.mock("@/components/trip/tomorrow/tomorrow-view", () => ({ TomorrowView: tomorrowViewMock }));

const { default: TomorrowPage, metadata } = await import("./page");
const params = Promise.resolve({ tripId: "t1" });

describe("Tomorrow page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the Traveller to the Trip's Home when there is no Tomorrow view", async () => {
    loadTomorrowViewMock.mockResolvedValue({ kind: "none" });
    await expect(TomorrowPage({ params })).rejects.toThrow("NEXT_REDIRECT /trips/europe");
    expect(redirectMock).toHaveBeenCalledWith("/trips/europe");
    expect(loadTomorrowViewMock).toHaveBeenCalledWith("t1", "u1");
  });

  it("renders the Tomorrow view with the Trip's Next steps", async () => {
    const view = { kind: "tomorrow", date: "2026-12-18" };
    loadTomorrowViewMock.mockResolvedValue(view);
    const el = await TomorrowPage({ params });
    expect(redirectMock).not.toHaveBeenCalled();
    expect(el.props).toMatchObject({ tripId: "t1", slug: "europe", view, zone: "Europe/Paris" });
    expect(el.props.renderedAt).toEqual(expect.any(Number));
    expect(loadTripNextStepsMock).toHaveBeenCalledWith("TomorrowPage", "t1", "u1");
  });

  it("is titled Tomorrow", () => {
    expect(metadata.title).toBe("Tomorrow");
  });
});

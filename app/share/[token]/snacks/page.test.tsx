import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { findShareLinkMock, loadShareSnacksMock } = vi.hoisted(() => ({
  findShareLinkMock: vi.fn(),
  loadShareSnacksMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/lib/share/lookup", async (orig) => ({
  ...(await orig<typeof import("@/lib/share/lookup")>()),
  findShareLink: findShareLinkMock,
}));
const { visitRecorderSpy } = vi.hoisted(() => ({ visitRecorderSpy: vi.fn() }));
vi.mock("@/components/share-visits/share-visit-recorder", () => ({
  ShareVisitRecorder: (props: unknown) => {
    visitRecorderSpy(props);
    return null;
  },
}));
vi.mock("@/lib/share/snacks", () => ({ loadShareSnacks: loadShareSnacksMock }));

import { shareRefParam } from "@/lib/share/ref";
import SnackPage, { generateMetadata } from "./page";

const link = (over: Record<string, unknown> = {}, trip: Record<string, unknown> = {}) => ({
  token: "stored-code",
  includeJournal: true,
  showTravellers: false,
  trip: { id: "t1", name: "EU Christmas", startDate: "2020-12-06", endDate: "2020-12-09", ...trip },
  ...over,
});
const run = async () => render(await SnackPage({ params: Promise.resolve({ token: "tok" }) }));

beforeEach(() => {
  vi.clearAllMocks();
  findShareLinkMock.mockResolvedValue(link());
  loadShareSnacksMock.mockResolvedValue({ snacks: [], chips: [] });
});

describe("snacks page", () => {
  it("404s when the link is missing", async () => {
    findShareLinkMock.mockResolvedValue(null);
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("404s when includeJournal is off", async () => {
    findShareLinkMock.mockResolvedValue(link({ includeJournal: false }));
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadShareSnacksMock).not.toHaveBeenCalled();
  });

  it("404s when the trip has no dates", async () => {
    findShareLinkMock.mockResolvedValue(link({}, { startDate: null }));
    await expect(run()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("loads Snacks with the link's showTravellers as showPhoto", async () => {
    await run();
    expect(loadShareSnacksMock).toHaveBeenCalledWith("t1", "tok", { showPhoto: false });
  });

  it("renders the board and a Back to the trip link to the share page", async () => {
    await run();
    expect(screen.getByRole("link", { name: "Back to the trip" })).toHaveAttribute("href", "/share/tok");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Snack scoreboard");
  });

  it("mounts the recorder for the snack board", async () => {
    await run();
    expect(visitRecorderSpy).toHaveBeenCalledWith({
      token: "stored-code",
      refKey: shareRefParam("stored-code"),
      page: "snacks",
    });
  });

  it("metadata is noindex and titled by the trip", async () => {
    expect(await generateMetadata({ params: Promise.resolve({ token: "tok" }) })).toMatchObject({
      title: { absolute: "EU Christmas" },
      robots: { index: false, follow: false },
    });
  });
});

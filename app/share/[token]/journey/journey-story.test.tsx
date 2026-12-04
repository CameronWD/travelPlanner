import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string } }) => <span data-testid="avatar">{traveller.name}</span>,
}));

import { JourneyStory, type JourneyStoryProps } from "./journey-story";
import type { PhotoGroup } from "./journey-groups";
import { ShareVisitProvider } from "../share-visit";
import type { JournalCard } from "../journal-polaroids";

const card = (dateISO: string, n: number): JournalCard => ({
  key: `${dateISO}:${n}`,
  dateISO,
  place: null,
  author: { id: "sam", name: "Sam", firstName: "Sam", image: null, focalX: null, focalY: null },
  body: "",
  photoUrl: `/share/tok/journal-photo/${dateISO}-${n}`,
  thumbUrl: `/share/tok/journal-photo/${dateISO}-${n}?size=sm`,
  tilt: 0,
  createdAt: `${dateISO}T10:00:00.000Z`,
  anchor: `j-${dateISO}-${n}`,
  href: `/share/tok/journey#j-${dateISO}-${n}`,
});
const GROUPS: PhotoGroup[] = [
  { key: "b:0", stopName: "Vienna", hue: "sun", arriveDate: "2026-12-09", departDate: "2026-12-12", photos: [card("2026-12-10", 1), card("2026-12-09", 1)] },
  { key: "a:1", stopName: "Munich", hue: "sky", arriveDate: "2026-12-05", departDate: "2026-12-08", photos: [card("2026-12-06", 1)] },
];

const renderStory = (over: Partial<JourneyStoryProps> = {}) =>
  render(
    <ShareVisitProvider refKey="x">
      <JourneyStory
        token="tok"
        stage="during"
        groups={GROUPS}
        dayTitles={{}}
        currentStop={{ name: "Vienna", hue: "sun" }}
        tally={{ nights: 35, stops: 11, countries: 6 }}
        {...over}
      />
    </ShareVisitProvider>,
  );

const bar = (container: HTMLElement) => container.querySelector("[data-sticky-top-bar]") as HTMLElement;

describe("JourneyStory", () => {
  it("a bar that stays put holds Back to the trip and, during the trip, the current Stop in its colour", () => {
    const { container } = renderStory();
    const b = bar(container);
    expect(b).toHaveClass("sticky", "top-0");
    expect(within(b).getByRole("link", { name: "Back to the trip" })).toHaveAttribute("href", "/share/tok");
    expect(b).toHaveTextContent("Now in Vienna");
    expect(b.querySelector("[aria-hidden].rounded-full")).toHaveClass("bg-hue-sun");
  });

  it("the bar shows no Stop when there is no current one", () => {
    const { container } = renderStory({ currentStop: null });
    expect(bar(container)).not.toHaveTextContent("Now in");
  });

  it("during the trip: the journey so far, newest first", () => {
    renderStory();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The journey so far");
    expect(screen.getByText("3 photos · newest first · tap one to see it large")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent?.split(/\d/)[0])).toEqual(["Vienna", "Munich"]);
  });

  it("during the trip the page ends with a way back, and no Home again", () => {
    renderStory();
    expect(screen.getByText("That’s all 3 photos, right back to day one.")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Back to the trip" })).toHaveLength(2);
    expect(screen.queryByText("Home again")).toBeNull();
  });

  it("after the trip: the whole journey from the start, closed by Home again with the tally and the way back", () => {
    const { container } = renderStory({ stage: "after", currentStop: null });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The whole journey");
    expect(screen.getByText("3 photos · from the start · tap one to see it large")).toBeInTheDocument();
    const closing = screen.getByRole("heading", { name: "Home again" }).closest("section")!;
    expect(closing).toHaveTextContent("35 nights · 11 stops · 6 countries");
    expect(within(closing).getByRole("link", { name: "Back to the trip" })).toHaveAttribute("href", "/share/tok");
    expect(bar(container)).not.toHaveTextContent("Now in");
  });

  it("singular tally words", () => {
    renderStory({ stage: "after", tally: { nights: 1, stops: 1, countries: 1 } });
    expect(screen.getByText("1 night · 1 stop · 1 country")).toBeInTheDocument();
  });

  it("no photos: No photos yet. with the button back, no grid, no closing card", () => {
    for (const stage of ["during", "after"] as const) {
      const { unmount } = renderStory({ stage, groups: [] });
      expect(screen.getByText("No photos yet.")).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: "Back to the trip" })).toHaveLength(2);
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.queryByText("Home again")).toBeNull();
      expect(screen.queryByText(/tap one to see it large/)).toBeNull();
      unmount();
    }
  });

  it("no Jump to latest: the newest is already first", () => {
    renderStory();
    expect(screen.queryByRole("link", { name: "Jump to latest" })).toBeNull();
  });
});

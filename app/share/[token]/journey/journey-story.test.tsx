import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string } }) => <span data-testid="avatar">{traveller.name}</span>,
}));

import { JourneyStory } from "./journey-story";
import { ShareVisitProvider } from "../share-visit";
import type { JournalCard } from "../journal-polaroids";

const author = (firstName: string) => ({ id: firstName, name: firstName, firstName, image: null }) as unknown as JournalCard["author"];
const card = (dateISO: string, n: number, over: Partial<JournalCard> = {}): JournalCard => ({
  key: `${dateISO}:${n}`,
  dateISO,
  place: null,
  author: author("Sam"),
  body: `Body ${dateISO} ${n}. ` + "long ".repeat(60),
  photoUrl: `/share/tok/journal-photo/${dateISO}-${n}`,
  thumbUrl: `/share/tok/journal-photo/${dateISO}-${n}?size=sm`,
  tilt: 0,
  createdAt: `${dateISO}T10:00:00.000Z`,
  anchor: `j-${dateISO}-${n}`,
  href: `/share/tok/journey#j-${dateISO}-${n}`,
  ...over,
});
const stops = [
  { id: "a", name: "Munich", arriveDate: "2026-12-05", departDate: "2026-12-08" },
  { id: "b", name: "Vienna", arriveDate: "2026-12-09", departDate: "2026-12-12" },
];
const cards = [
  card("2026-12-10", 1, { photoUrl: "/share/tok/journal-photo/p1", author: author("Alex") }),
  card("2026-12-06", 1, { photoUrl: "/share/tok/journal-photo/p2" }),
];

const renderStory = (stage: "during" | "after" = "during", c = cards, dayTitles: Record<string, string> = {}) =>
  render(
    <ShareVisitProvider refKey="x">
      <JourneyStory token="tok" stage={stage} cards={c} stops={stops} dayTitles={dayTitles} />
    </ShareVisitProvider>,
  );

describe("JourneyStory", () => {
  it("headings by stage", () => {
    renderStory("during");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The journey so far");
  });
  it("after stage", () => {
    renderStory("after");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The whole journey");
  });
  it("one h2 per group, oldest first, with the Stop's dates", () => {
    renderStory();
    const h2s = screen.getAllByRole("heading", { level: 2 });
    expect(h2s).toHaveLength(2);
    expect(h2s[0]).toHaveTextContent("Munich");
    expect(h2s[0]).toHaveTextContent("5");
    expect(h2s[1]).toHaveTextContent("Vienna");
  });
  it("articles carry the anchor id, the full body and the name, but no date", () => {
    const { container } = renderStory();
    const art = container.querySelector("#j-2026-12-10-1") as HTMLElement;
    expect(art.tagName).toBe("ARTICLE");
    expect(art.className).toContain("scroll-mt-6");
    expect(art.querySelector(".line-clamp-3, [class*='line-clamp']")).toBeNull();
    expect(within(art).getAllByText("Alex").length).toBeGreaterThan(0);
    expect(art).toHaveTextContent(/Body 2026-12-10 1/);
    expect(art).not.toHaveTextContent(/10 Dec/);
    expect(art).not.toHaveTextContent("·");
  });
  it("two days in one Stop: an h3 per day in date order, each followed by its own cards", () => {
    const { container } = renderStory("during", [card("2026-12-07", 1), card("2026-12-06", 1)]);
    const h3s = screen.getAllByRole("heading", { level: 3 });
    expect(h3s).toHaveLength(2);
    expect(h3s[0]).toHaveTextContent("6 Dec");
    expect(h3s[0]).toHaveAttribute("id", "day-2026-12-06");
    expect(h3s[1]).toHaveTextContent("7 Dec");
    expect(h3s[1]).toHaveAttribute("id", "day-2026-12-07");
    const first = container.querySelector("#j-2026-12-06-1")!;
    const second = container.querySelector("#j-2026-12-07-1")!;
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(h3s[0], first)).toBe(true);
    expect(follows(first, h3s[1])).toBe(true);
    expect(follows(h3s[1], second)).toBe(true);
    expect(first.parentElement).toHaveClass("lg:grid-cols-2");
  });
  it("the photo opens full size in a new tab", () => {
    renderStory();
    const link = screen.getByRole("link", { name: "Open Alex's photo full size" });
    expect(link).toHaveAttribute("href", "/share/tok/journal-photo/p1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(within(link).getByRole("img")).toHaveAttribute("src", "/share/tok/journal-photo/p1");
  });
  it("a day heading shows the Day title when there is one", () => {
    renderStory("during", [card("2026-12-07", 1), card("2026-12-06", 1)], { "2026-12-06": "Old town walk" });
    const h3s = screen.getAllByRole("heading", { level: 3 });
    expect(h3s[0]).toHaveTextContent("Old town walk");
    expect(h3s[1]).not.toHaveTextContent("Old town walk");
  });
  it("no Day title without one", () => {
    renderStory("during", [card("2026-12-06", 1)]);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Sun 6 Dec$/);
  });
  it("photo is full width with alt, only the first eager", () => {
    renderStory();
    const imgs = screen.getAllByRole("img");
    expect(imgs.map((i) => i.getAttribute("alt"))).toEqual(["Photo from Sam", "Photo from Alex"]);
    expect(imgs[0]).toHaveClass("w-full");
    expect(imgs[0]).toHaveAttribute("loading", "eager");
    expect(imgs[1]).toHaveAttribute("loading", "lazy");
  });
  it("jump to latest targets the newest card, back link goes to the trip", () => {
    renderStory();
    expect(screen.getByRole("link", { name: "Jump to latest" })).toHaveAttribute("href", "#j-2026-12-10-1");
    expect(screen.getByRole("link", { name: "Back to the trip" })).toHaveAttribute("href", "/share/tok");
  });
  it("jump to latest targets the last article in reading order", () => {
    renderStory("during", [card("2026-12-10", 1), card("2026-12-10", 2), card("2026-12-06", 1)]);
    expect(screen.getByRole("link", { name: "Jump to latest" })).toHaveAttribute("href", "#j-2026-12-10-2");
  });
  it("no jump link with a single entry; empty state with none", () => {
    const { unmount } = renderStory("during", [cards[0]]);
    expect(screen.queryByRole("link", { name: "Jump to latest" })).toBeNull();
    unmount();
    renderStory("during", []);
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the trip" })).toBeInTheDocument();
  });
  it("each article holds a New tag when newer than the last visit", () => {
    localStorage.setItem(
      "tp-share-visit:x",
      JSON.stringify({ baseline: null, seenAt: new Date(Date.now() - 5 * 86_400_000).toISOString() }),
    );
    const { container } = renderStory("during", [card("2026-12-10", 1, { createdAt: new Date().toISOString() }),
      card("2026-12-06", 1, { createdAt: "2020-01-01T00:00:00.000Z" }),
    ]);
    expect(container.querySelectorAll("article")).toHaveLength(2);
    expect(container.querySelectorAll("article [data-slot='share-new']")).toHaveLength(1);
    localStorage.clear();
  });
});

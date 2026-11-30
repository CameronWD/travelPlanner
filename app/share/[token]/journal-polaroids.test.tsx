import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Task 20 (spec L / ADR 0051 amendment): "How it's going" — arrived Trip
// days, newest first, each Traveller's note and photo by display name only
// (no avatar, no email). A photo-only contribution (no note) still
// surfaces its author, mirroring lib/journal-loader.ts's loadTodaysJournal
// union.
//
// hiddenFromShares filtering is NOT this module's job (fix round 1): the
// queries in `loadShareJournal` (lib/share/journal.ts) exclude hidden rows in
// their `where`, so `entries`/`photos` here are always already visible. See
// page.test.tsx for the hidden-entry coverage.
//
// Task 14 (SHARE.md §8): journal entries as tilted polaroids, with an
// avatar that follows the link's showTravellers dial (initials otherwise).

vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string; image: string | null } }) => (
    <span data-testid="avatar" data-image={traveller.image ?? ""} />
  ),
}));

import { buildJournalDays, JournalPolaroids, JournalPolaroidCard, buildJournalCards, type JournalPolaroidsProps } from "./journal-polaroids";

const at = new Date("2026-09-25T10:00:00Z");

const traveller = (over: Partial<Record<string, unknown>> = {}) => ({
  id: "u1",
  name: "Cam Williams",
  displayName: null,
  image: "https://example.com/avatar.png",
  photoKey: null,
  photoUpdatedAt: null,
  ...over,
});

describe("buildJournalCards anchors", () => {
  it("a card carries its anchor, href and the later creation time", () => {
    const cards = buildJournalCards({
      token: "tok",
      dates: ["2026-12-06"],
      entries: [{ date: "2026-12-06", authorId: "u1", body: "Hi", createdAt: new Date("2026-12-06T09:00:00Z"), author: traveller() }],
      photos: [{ id: "p1", targetId: "2026-12-06", uploadedById: "u1", createdAt: new Date("2026-12-06T11:00:00Z"), uploadedBy: traveller() }],
      stage: "during",
      stopNameByDate: {},
      showTravellers: false,
    } as JournalPolaroidsProps);
    expect(cards[0]).toMatchObject({ anchor: "j-2026-12-06-1", href: "/share/tok/journey#j-2026-12-06-1", createdAt: "2026-12-06T11:00:00.000Z" });
  });
});

describe("buildJournalDays", () => {
  it("orders arrived days newest first", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25", "2026-09-26", "2026-09-27"],
      [
        { date: "2026-09-25", authorId: "u1", body: "Day one", createdAt: at, author: traveller() },
        { date: "2026-09-27", authorId: "u1", body: "Day three", createdAt: at, author: traveller() },
      ],
      [],
    );
    expect(days.map((d) => d.dateISO)).toEqual(["2026-09-27", "2026-09-25"]);
  });

  it("omits a day with no entries and no photos", () => {
    const days = buildJournalDays("tok", ["2026-09-25"], [], []);
    expect(days).toEqual([]);
  });

  it("keeps one entry per author for the same day", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [
        { date: "2026-09-25", authorId: "u1", body: "From Cam", createdAt: at, author: traveller({ id: "u1", name: "Cam" }) },
        { date: "2026-09-25", authorId: "u2", body: "From Robin", createdAt: at, author: traveller({ id: "u2", name: "Robin" }) },
      ],
      [],
    );
    expect(days[0]!.entries).toHaveLength(2);
    expect(days[0]!.entries.map((e) => e.authorFirstName).sort()).toEqual(["Cam", "Robin"]);
  });

  it("builds the photo URL from the token and photo id, matched by date + author", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [{ date: "2026-09-25", authorId: "u1", body: "Note", createdAt: at, author: traveller() }],
      [{ id: "photo-1", targetId: "2026-09-25", uploadedById: "u1", createdAt: at, uploadedBy: traveller() }],
    );
    expect(days[0]!.entries[0]!.photoUrl).toBe("/share/tok/journal-photo/photo-1");
  });

  it("surfaces a photo-only contribution (no note) under its author", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [],
      [{ id: "photo-1", targetId: "2026-09-25", uploadedById: "u1", createdAt: at, uploadedBy: traveller({ name: "Robin Hood" }) }],
    );
    expect(days[0]!.entries).toMatchObject([
      { authorId: "u1", authorFirstName: "Robin", body: "", photoUrl: "/share/tok/journal-photo/photo-1" },
    ]);
  });

  it("uses each entry's authorId as its stable identity", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [{ date: "2026-09-25", authorId: "u1", body: "Hi", createdAt: at, author: traveller() }],
      [],
    );
    expect(days[0]!.entries[0]!.authorId).toBe("u1");
  });

  it("uses first name only", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [{ date: "2026-09-25", authorId: "u1", body: "Hi", createdAt: at, author: traveller({ name: "Cameron Williams" }) }],
      [],
    );
    expect(days[0]!.entries[0]!.authorFirstName).toBe("Cameron");
  });
});

const cam = { id: "u1", name: "Cam Williams", displayName: null, image: "https://lh3.example/cam.png", photoKey: null, photoUpdatedAt: null, email: "cam@example.com" };
const props = (over: Partial<JournalPolaroidsProps> = {}): JournalPolaroidsProps => ({
  token: "tok",
  dates: ["2026-12-05", "2026-12-06", "2026-12-07"],
  entries: [
    { date: "2026-12-05", authorId: "u1", body: "Made it.", createdAt: at, author: cam },
    { date: "2026-12-07", authorId: "u1", body: "Hamilton", createdAt: at, author: cam },
  ],
  photos: [{ id: "p1", targetId: "2026-12-07", uploadedById: "u1", createdAt: at, uploadedBy: cam }],
  stage: "during",
  stopNameByDate: { "2026-12-05": "London", "2026-12-07": "London" },
  showTravellers: false,
  now: new Date("2026-12-07T12:00:00Z"),
  timeZone: "UTC",
  ...over,
});

const fourDays = (over: Partial<JournalPolaroidsProps> = {}) =>
  props({
    dates: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
    entries: ["01", "02", "03", "04"].map((d) => ({
      date: `2026-12-${d}`,
      authorId: "u1",
      body: `Day ${d}`,
      createdAt: new Date(`2026-12-${d}T10:00:00Z`),
      author: cam,
    })),
    photos: [],
    stopNameByDate: {},
    ...over,
  });

describe("JournalPolaroids (SHARE.md §8)", () => {
  it("heads How it's going during and How it went after", () => {
    const { rerender } = render(<JournalPolaroids {...props()} />);
    expect(screen.getByRole("heading", { name: "How it’s going" })).toBeInTheDocument();
    rerender(<JournalPolaroids {...props({ stage: "after" })} />);
    expect(screen.getByRole("heading", { name: "How it went" })).toBeInTheDocument();
  });

  it("one polaroid per entry, newest first, with date · place and the photo via the link route", () => {
    const { container } = render(<JournalPolaroids {...props()} />);
    const cards = container.querySelectorAll("[data-slot='share-polaroid']");
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain("Mon 7 Dec · London");
    expect(cards[0].querySelector("img")).toHaveAttribute("src", "/share/tok/journal-photo/p1");
  });

  it("tilts each card by its id, stably, within ±2°", () => {
    const cards = buildJournalCards(props());
    expect(cards.map((c) => c.tilt)).toEqual(buildJournalCards(props()).map((c) => c.tilt));
    expect(cards.every((c) => Math.abs(c.tilt) <= 2)).toBe(true);
  });

  it("carries the tilt as --tp-tilt, so the desktop hover can straighten the card (MOTION.md S9)", () => {
    const { container } = render(<JournalPolaroids {...props()} />);
    const card = container.querySelector("[data-slot='share-polaroid']") as HTMLElement;
    const tilt = buildJournalCards(props())[0].tilt;
    expect(card.style.getPropertyValue("--tp-tilt")).toBe(`${tilt}deg`);
    expect(card.style.rotate).toBe("");
    expect(card.className).toContain("[rotate:var(--tp-tilt)]");
  });

  it("attributes by first name; avatars show initials unless showTravellers is on", () => {
    const { rerender } = render(<JournalPolaroids {...props()} />);
    expect(screen.getAllByText("Cam")[0]).toBeInTheDocument();
    expect(screen.getAllByTestId("avatar").every((a) => a.getAttribute("data-image") === "")).toBe(true);
    rerender(<JournalPolaroids {...props({ showTravellers: true })} />);
    expect(screen.getAllByTestId("avatar")[0]).toHaveAttribute("data-image", "https://lh3.example/cam.png");
  });

  it("never carries an email", () => {
    const { container } = render(<JournalPolaroids {...props({ showTravellers: true })} />);
    expect(container.innerHTML).not.toContain("cam@example.com");
    expect(JSON.stringify(buildJournalCards(props({ showTravellers: true })))).not.toContain("cam@example.com");
  });

  it("during, shows only the two most recent days and no entries toggle", () => {
    render(<JournalPolaroids {...fourDays()} />);
    expect(screen.getByText("Day 04")).toBeInTheDocument();
    expect(screen.getByText("Day 03")).toBeInTheDocument();
    expect(screen.queryByText("Day 02")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /entries/ })).not.toBeInTheDocument();
  });

  it("says when the last entry was written", () => {
    render(<JournalPolaroids {...fourDays({ now: new Date("2026-12-04T12:00:00Z") })} />);
    expect(screen.getByText("Last entry 2 hours ago")).toBeInTheDocument();
  });

  it("links to the journey page, worded for the stage", () => {
    const { rerender } = render(<JournalPolaroids {...props()} />);
    expect(screen.getByRole("link", { name: "See the journey so far" })).toHaveAttribute("href", "/share/tok/journey");
    rerender(<JournalPolaroids {...props({ stage: "after" })} />);
    expect(screen.getByRole("link", { name: "See the whole journey" })).toHaveAttribute("href", "/share/tok/journey");
  });

  it("makes every card a link to its entry on the journey page", () => {
    render(<JournalPolaroids {...props()} />);
    const link = screen.getByRole("link", { name: "Open Cam’s entry for Mon 7 Dec" });
    expect(link).toHaveAttribute("href", "/share/tok/journey#j-2026-12-07-1");
    expect(screen.getByRole("link", { name: "Open Cam’s entry for Sat 5 Dec" })).toBeInTheDocument();
  });

  it("clamps the teaser to three lines, two when compact, and the phone list is a scroller of every latest card", () => {
    const cards = buildJournalCards(props());
    const { container, rerender } = render(<JournalPolaroids {...props()} />);
    expect(screen.getByText("Hamilton").className).toContain("line-clamp-3");
    const items = [...container.querySelectorAll("li")];
    expect(items).toHaveLength(2);
    expect(items.every((li) => !li.className.includes("max-lg:hidden"))).toBe(true);
    expect(container.querySelector("ul")!.className).toContain("overflow-x-auto");
    rerender(<JournalPolaroidCard card={cards[0]} stage="during" compact />);
    expect(screen.getByText("Hamilton").className).toContain("line-clamp-2");
    expect(container.querySelector("article")!.className).toContain("w-[160px]");
  });

  it("after, keeps every latest card in the DOM and hides those past the fourth on a phone", () => {
    const five = fourDays({
      stage: "after",
      dates: ["2026-12-04", "2026-12-05"],
      entries: ["a", "b", "c"].map((id, i) => ({ date: i < 2 ? "2026-12-05" : "2026-12-04", authorId: `u${id}`, body: `Body ${id}`, createdAt: at, author: { ...cam, id: `u${id}`, name: `Person ${id}` } })).concat(
        ["d", "e"].map((id) => ({ date: "2026-12-04", authorId: `u${id}`, body: `Body ${id}`, createdAt: at, author: { ...cam, id: `u${id}`, name: `Person ${id}` } })),
      ),
    });
    const { container } = render(<JournalPolaroids {...five} />);
    const items = [...container.querySelectorAll("li")];
    expect(items).toHaveLength(5);
    expect(items.map((li) => li.className.includes("max-lg:hidden"))).toEqual([false, false, false, false, true]);
    expect(screen.getByRole("link", { name: "See the whole journey" })).toBeInTheDocument();
  });

  it("keeps the New tag's wrapper inside the card's box, so a clipping scroller cannot cut it", () => {
    const { container } = render(<JournalPolaroids {...props()} />);
    const wrapper = container.querySelector("[data-slot='share-polaroid'] > span") as HTMLElement;
    expect(wrapper.className).toContain("right-2");
    expect(wrapper.className).toContain("top-2");
    expect(wrapper.className).not.toMatch(/(^|\s)-(top|right|left|bottom)-/);
  });

  it("renders nothing with no entries, so no line and no button", () => {
    const { container } = render(<JournalPolaroids {...props({ entries: [], photos: [] })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("the first polaroid's photo loads eagerly; later ones lazily, all async-decoded and sized 4:3 (spec 2026-10-06 §S)", () => {
    const { container } = render(
      <JournalPolaroids
        {...props({ photos: [
          { id: "p1", targetId: "2026-12-07", uploadedById: "u1", createdAt: at, uploadedBy: cam },
          { id: "p0", targetId: "2026-12-05", uploadedById: "u1", createdAt: at, uploadedBy: cam },
        ] })}
      />,
    );
    const imgs = [...container.querySelectorAll("[data-slot='share-polaroid'] img")];
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).toHaveAttribute("loading", "eager");
    expect(imgs[1]).toHaveAttribute("loading", "lazy");
    for (const img of imgs) {
      expect(img).toHaveAttribute("decoding", "async");
      expect(img).toHaveAttribute("width", "400");
      expect(img).toHaveAttribute("height", "300");
    }
  });
});

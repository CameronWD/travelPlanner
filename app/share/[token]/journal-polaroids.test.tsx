import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

// Task 20 (spec L / ADR 0051 amendment): "How it's going" — arrived Trip
// days, newest first, each Traveller's entry (its photo and caption, ADR
// 0081) by display name only (no avatar, no email).
//
// hiddenFromShares filtering is NOT this module's job (fix round 1): the
// query in `loadShareJournal` (lib/share/journal.ts) excludes hidden rows in
// its `where`, so `entries` here are always already visible. See
// page.test.tsx for the hidden-entry coverage.
//
// Task 14 (SHARE.md §8): journal entries as tilted polaroids, with an
// avatar that follows the link's showTravellers dial (initials otherwise).

vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string; image: string | null } }) => (
    <span data-testid="avatar" data-image={traveller.image ?? ""} />
  ),
}));

import { stubPendingImages } from "@/test/helpers/pending-images";
import { buildJournalDays, JournalEmpty, JournalPolaroids, JournalPolaroidCard, buildJournalCards, type JournalPolaroidsProps } from "./journal-polaroids";

stubPendingImages();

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
  it("a card carries its anchor, href and the entry's creation time", () => {
    const cards = buildJournalCards({
      token: "tok",
      dates: ["2026-12-06"],
      entries: [{ date: "2026-12-06", authorId: "u1", body: "Hi", createdAt: new Date("2026-12-06T09:00:00Z"), author: traveller(), photoId: "p1" }],
      stage: "during",
      stopNameByDate: {},
      showTravellers: false,
    } as JournalPolaroidsProps);
    expect(cards[0]).toMatchObject({ anchor: "j-2026-12-06-1", href: "/share/tok/journey#j-2026-12-06-1", createdAt: "2026-12-06T09:00:00.000Z" });
  });

  it("gives every card a photoUrl ending in its entry's photoId", () => {
    const cards = buildJournalCards({
      token: "tok",
      dates: ["2026-12-06", "2026-12-07"],
      entries: [
        { date: "2026-12-07", authorId: "u1", body: "", createdAt: at, author: traveller(), photoId: "ph-a" },
        { date: "2026-12-07", authorId: "u2", body: "Snow", createdAt: at, author: traveller({ id: "u2" }), photoId: "ph-b" },
        { date: "2026-12-06", authorId: "u1", body: "Hi", createdAt: at, author: traveller(), photoId: "ph-c" },
      ],
      stage: "during",
      stopNameByDate: {},
      showTravellers: false,
    });
    expect(cards.map((c) => c.photoUrl)).toEqual([
      "/share/tok/journal-photo/ph-a",
      "/share/tok/journal-photo/ph-b",
      "/share/tok/journal-photo/ph-c",
    ]);
    expect(cards.map((c) => c.thumbUrl)).toEqual([
      "/share/tok/journal-photo/ph-a?size=sm",
      "/share/tok/journal-photo/ph-b?size=sm",
      "/share/tok/journal-photo/ph-c?size=sm",
    ]);
  });
});

describe("buildJournalDays", () => {
  it("orders arrived days newest first", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25", "2026-09-26", "2026-09-27"],
      [
        { date: "2026-09-25", authorId: "u1", body: "Day one", createdAt: at, author: traveller(), photoId: "p1" },
        { date: "2026-09-27", authorId: "u1", body: "Day three", createdAt: at, author: traveller(), photoId: "p3" },
      ],
    );
    expect(days.map((d) => d.dateISO)).toEqual(["2026-09-27", "2026-09-25"]);
  });

  it("omits a day with no entries", () => {
    const days = buildJournalDays("tok", ["2026-09-25"], []);
    expect(days).toEqual([]);
  });

  it("keeps one entry per author for the same day", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [
        { date: "2026-09-25", authorId: "u1", body: "From Cam", createdAt: at, author: traveller({ id: "u1", name: "Cam" }), photoId: "p1" },
        { date: "2026-09-25", authorId: "u2", body: "From Robin", createdAt: at, author: traveller({ id: "u2", name: "Robin" }), photoId: "p2" },
      ],
    );
    expect(days[0]!.entries).toHaveLength(2);
    expect(days[0]!.entries.map((e) => e.authorFirstName).sort()).toEqual(["Cam", "Robin"]);
  });

  it("builds the photo URL from the token and the entry's photo id", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [{ date: "2026-09-25", authorId: "u1", body: "", createdAt: at, author: traveller({ name: "Robin Hood" }), photoId: "photo-1" }],
    );
    expect(days[0]!.entries).toMatchObject([
      { authorId: "u1", authorFirstName: "Robin", body: "", photoUrl: "/share/tok/journal-photo/photo-1", thumbUrl: "/share/tok/journal-photo/photo-1?size=sm" },
    ]);
  });

  it("uses each entry's authorId as its stable identity", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [{ date: "2026-09-25", authorId: "u1", body: "Hi", createdAt: at, author: traveller(), photoId: "p1" }],
    );
    expect(days[0]!.entries[0]!.authorId).toBe("u1");
  });

  it("uses first name only", () => {
    const days = buildJournalDays(
      "tok",
      ["2026-09-25"],
      [{ date: "2026-09-25", authorId: "u1", body: "Hi", createdAt: at, author: traveller({ name: "Cameron Williams" }), photoId: "p1" }],
    );
    expect(days[0]!.entries[0]!.authorFirstName).toBe("Cameron");
  });
});

const cam = { id: "u1", name: "Cam Williams", displayName: null, image: "https://lh3.example/cam.png", photoKey: null, photoUpdatedAt: null, email: "cam@example.com" };
const props = (over: Partial<JournalPolaroidsProps> = {}): JournalPolaroidsProps => ({
  token: "tok",
  dates: ["2026-12-05", "2026-12-06", "2026-12-07"],
  entries: [
    { date: "2026-12-05", authorId: "u1", body: "Made it.", createdAt: at, author: cam, photoId: "p0" },
    { date: "2026-12-07", authorId: "u1", body: "Hamilton", createdAt: at, author: cam, photoId: "p1" },
  ],
  stage: "during",
  stopNameByDate: { "2026-12-05": "London", "2026-12-07": "London" },
  showTravellers: false,
  now: new Date("2026-12-07T12:00:00Z"),
  timeZone: "UTC",
  ...over,
});

const show = (p: JournalPolaroidsProps) => <JournalPolaroids {...p} cards={buildJournalCards(p)} />;

const fourDays = (over: Partial<JournalPolaroidsProps> = {}) =>
  props({
    dates: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"],
    entries: ["01", "02", "03", "04"].map((d) => ({
      date: `2026-12-${d}`,
      authorId: "u1",
      body: `Day ${d}`,
      createdAt: new Date(`2026-12-${d}T10:00:00Z`),
      author: cam,
      photoId: `p${d}`,
    })),
    stopNameByDate: {},
    ...over,
  });

const sevenDays = (over: Partial<JournalPolaroidsProps> = {}) =>
  props({
    dates: ["01", "02", "03", "04", "05", "06", "07"].map((d) => `2026-12-${d}`),
    entries: ["03", "07", "01", "05", "02", "06", "04"].map((d) => ({
      date: `2026-12-${d}`,
      authorId: "u1",
      body: `Day ${d}`,
      createdAt: new Date(`2026-12-${d}T10:00:00Z`),
      author: cam,
      photoId: `p${d}`,
    })),
    stopNameByDate: {},
    ...over,
  });

describe("JournalPolaroids (SHARE.md §8)", () => {
  it("heads How it's going during and How it went after", () => {
    const { rerender } = render(show(props()));
    expect(screen.getByRole("heading", { name: "How it’s going" })).toBeInTheDocument();
    rerender(show(props({ stage: "after" })));
    expect(screen.getByRole("heading", { name: "How it went" })).toBeInTheDocument();
  });

  it("one polaroid per entry, newest first, with date · place and the photo via the link route", () => {
    const { container } = render(show(props()));
    const cards = container.querySelectorAll("ul [data-slot='share-polaroid']");
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain("Mon 7 Dec · London");
    expect(cards[0].querySelector("img")).toHaveAttribute("src", "/share/tok/journal-photo/p1?size=sm");
  });

  it("after, the grid also serves the small copy", () => {
    const { container } = render(show(props({ stage: "after" })));
    const srcs = [...container.querySelectorAll("ul img")].map((i) => i.getAttribute("src"));
    expect(srcs.every((src) => src!.endsWith("?size=sm"))).toBe(true);
  });

  it("tilts each card by its id, stably, within ±2°", () => {
    const cards = buildJournalCards(props());
    expect(cards.map((c) => c.tilt)).toEqual(buildJournalCards(props()).map((c) => c.tilt));
    expect(cards.every((c) => Math.abs(c.tilt) <= 2)).toBe(true);
  });

  it("carries the tilt as --tp-tilt, so the desktop hover can straighten the card (MOTION.md S9)", () => {
    const { container } = render(show(props()));
    const card = container.querySelector("[data-slot='share-polaroid']") as HTMLElement;
    const tilt = buildJournalCards(props())[0].tilt;
    expect(card.style.getPropertyValue("--tp-tilt")).toBe(`${tilt}deg`);
    expect(card.style.rotate).toBe("");
    expect(card.className).toContain("[rotate:var(--tp-tilt)]");
  });

  it("attributes by first name; avatars show initials unless showTravellers is on", () => {
    const { rerender } = render(show(props()));
    expect(screen.getAllByText("Cam")[0]).toBeInTheDocument();
    expect(screen.getAllByTestId("avatar").every((a) => a.getAttribute("data-image") === "")).toBe(true);
    rerender(show(props({ showTravellers: true })));
    expect(screen.getAllByTestId("avatar")[0]).toHaveAttribute("data-image", "https://lh3.example/cam.png");
  });

  it("never carries an email", () => {
    const { container } = render(show(props({ showTravellers: true })));
    expect(container.innerHTML).not.toContain("cam@example.com");
    expect(JSON.stringify(buildJournalCards(props({ showTravellers: true })))).not.toContain("cam@example.com");
  });

  it("during, shows the five most recent entries, newest first, and no entries toggle", () => {
    const { container } = render(show(sevenDays()));
    const shown = [...container.querySelectorAll("ul [data-slot='share-polaroid'] img")].map((i) => i.getAttribute("src"));
    expect(shown).toEqual(["07", "06", "05", "04", "03"].map((d) => `/share/tok/journal-photo/p${d}?size=sm`));
    expect(screen.queryByRole("button", { name: /entries/ })).not.toBeInTheDocument();
  });

  it("during, the pile holds the newest three, newest first", () => {
    render(show(sevenDays()));
    const pile = screen.getByRole("link", { name: "Open the journey at the latest entry" });
    const inPile = [...pile.querySelectorAll("[data-slot='share-polaroid'] img")].map((i) => i.getAttribute("src"));
    expect(inPile).toEqual(["07", "06", "05"].map((d) => `/share/tok/journal-photo/p${d}?size=sm`));
  });

  it("after, all seven render", () => {
    const { container } = render(show(sevenDays({ stage: "after" })));
    expect(container.querySelectorAll("ul [data-slot='share-polaroid']")).toHaveLength(7);
  });

  it("says when the last entry was written", () => {
    render(show(fourDays({ now: new Date("2026-12-04T12:00:00Z") })));
    expect(screen.getByText("Last entry 2 hours ago")).toBeInTheDocument();
  });

  it("counts a catch-up entry written for an older day in the last entry line", () => {
    const twoDaysAgo = new Date("2026-12-05T12:00:00Z");
    const catchUp = fourDays({
      dates: ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"],
      entries: [
        { date: "2026-12-07", authorId: "u1", body: "Newest", createdAt: twoDaysAgo, author: cam, photoId: "p7" },
        { date: "2026-12-06", authorId: "u1", body: "Next", createdAt: twoDaysAgo, author: cam, photoId: "p6" },
        { date: "2026-12-04", authorId: "u1", body: "Caught up", createdAt: new Date("2026-12-07T11:00:00Z"), author: cam, photoId: "p4" },
      ],
      now: new Date("2026-12-07T12:00:00Z"),
    });
    render(show(catchUp));
    expect(screen.getByText("Last entry 1 hour ago")).toBeInTheDocument();
  });

  it("links to the journey page, worded for the stage", () => {
    const { rerender } = render(show(props()));
    expect(screen.getByRole("link", { name: "See the journey so far" })).toHaveAttribute("href", "/share/tok/journey");
    rerender(show(props({ stage: "after" })));
    expect(screen.getByRole("link", { name: "See the whole journey" })).toHaveAttribute("href", "/share/tok/journey");
  });

  it("makes every card a link to its entry on the journey page", () => {
    render(show(props()));
    const link = screen.getByRole("link", { name: "Open Cam’s entry for Mon 7 Dec" });
    expect(link).toHaveAttribute("href", "/share/tok/journey#j-2026-12-07-1");
    expect(screen.getByRole("link", { name: "Open Cam’s entry for Sat 5 Dec" })).toBeInTheDocument();
  });

  it("clamps the teaser to three lines, two when compact, and the desktop list is a row the cards share", () => {
    const cards = buildJournalCards(props());
    const { container, rerender } = render(show(props()));
    const ul = container.querySelector("ul")!;
    expect(within(ul).getByText("Hamilton").className).toContain("line-clamp-3");
    const items = [...container.querySelectorAll("li")];
    expect(items).toHaveLength(2);
    expect(items.every((li) => !li.className.includes("max-lg:hidden"))).toBe(true);
    expect(ul.className).not.toContain("overflow-x-auto");
    for (const li of items) {
      expect(li.className).toContain("lg:flex-1");
      expect(li.className).toContain("lg:min-w-0");
      expect(li.className).not.toContain("lg:w-[250px]");
    }
    rerender(<JournalPolaroidCard card={cards[0]} compact />);
    expect(screen.getByText("Hamilton").className).toContain("line-clamp-2");
    expect(container.querySelector("article")!.className).toContain("w-[160px]");
  });

  it("after, keeps every card of every day in the DOM and hides those past the fourth on a phone", () => {
    const fiveDays = fourDays({
      stage: "after",
      dates: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"],
      entries: ["01", "02", "03", "04", "05"].map((d) => ({
        date: `2026-12-${d}`,
        authorId: "u1",
        body: `Day ${d}`,
        createdAt: new Date(`2026-12-${d}T10:00:00Z`),
        author: cam,
        photoId: `p${d}`,
      })),
    });
    const { container } = render(show(fiveDays));
    for (const d of ["01", "02", "03", "04", "05"]) expect(screen.getByText(`Day ${d}`)).toBeInTheDocument();
    const items = [...container.querySelectorAll("li")];
    expect(items).toHaveLength(5);
    expect(items.map((li) => li.className.includes("max-lg:hidden"))).toEqual([false, false, false, false, true]);
    expect(screen.getByRole("link", { name: "See the whole journey" })).toBeInTheDocument();
  });

  it("keeps the New tag's wrapper inside the card's box, so a clipping scroller cannot cut it", () => {
    const { container } = render(show(props()));
    const wrapper = container.querySelector("[data-slot='share-polaroid'] > span") as HTMLElement;
    expect(wrapper.className).toContain("right-2");
    expect(wrapper.className).toContain("top-2");
    expect(wrapper.className).not.toMatch(/(^|\s)-(top|right|left|bottom)-/);
  });

  it("renders nothing with no entries, so no line and no button", () => {
    const { container } = render(show(props({ entries: [] })));
    expect(container).toBeEmptyDOMElement();
  });

  it("an empty Journal during the trip keeps its heading and says photos will come, with no link to the journey page (R2, R4)", () => {
    const { container } = render(<JournalEmpty />);
    expect(screen.getByRole("heading", { name: "How it’s going" })).toHaveAttribute("id", "journal-heading");
    expect(screen.getByText("No photos yet. They’ll show up here.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.innerHTML).not.toContain("/journey");
  });

  it("a card's photo sits in a polaroid-photo frame with a square window", () => {
    const { container } = render(show(props()));
    const frame = container.querySelector("ul [data-slot='share-polaroid'] [data-slot='polaroid-photo']")!;
    expect(frame).toHaveClass("aspect-square", "rounded-sm", "border-2");
    expect(frame.querySelector("img")).not.toBeNull();
  });

  it.each([
    ["during the trip", { stage: "during" as const }],
    ["after the trip", { stage: "after" as const }],
  ])("the photo window is square %s, never 4:3", (_name, over) => {
    const { container } = render(show(props(over)));
    const frames = [...container.querySelectorAll("ul [data-slot='polaroid-photo']")];
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(frame).toHaveClass("aspect-square");
      expect(frame).not.toHaveClass("aspect-[4/3]");
      expect(frame).not.toHaveClass("lg:aspect-[4/3]");
    }
  });

  it("a compact card's photo window is square too", () => {
    const card = buildJournalCards(props())[0];
    const { container } = render(<JournalPolaroidCard card={card} compact />);
    const frame = container.querySelector("[data-slot='polaroid-photo']")!;
    expect(frame).toHaveClass("aspect-square");
    expect(frame).not.toHaveClass("aspect-[4/3]");
    expect(frame).not.toHaveClass("lg:aspect-[4/3]");
  });

  it("the first polaroid's photo loads eagerly; later ones lazily, all async-decoded and sized square", () => {
    const { container } = render(show(props()));
    const imgs = [...container.querySelectorAll("ul [data-slot='share-polaroid'] img")];
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).not.toHaveAttribute("loading");
    expect(imgs[1]).toHaveAttribute("loading", "lazy");
    for (const img of imgs) {
      expect(img).toHaveAttribute("decoding", "async");
      expect(img).toHaveAttribute("width", "400");
      expect(img).toHaveAttribute("height", "400");
    }
  });
  describe("the phone pile (spec S2)", () => {
    const pileOf = (n: number, stage: JournalPolaroidsProps["stage"] = "during") =>
      props({
        stage,
        dates: ["2026-12-06", "2026-12-07"],
        entries: Array.from({ length: n }, (_, i) => ({
          date: i < 3 ? "2026-12-07" : "2026-12-06",
          authorId: `u${i}`,
          body: `Entry ${i}`,
          createdAt: at,
          author: { ...cam, id: `u${i}` },
          photoId: `p${i}`,
        })),
      });

    it("after, with twelve entries, keeps the desktop scroller with fixed 250px items", () => {
    const days = Array.from({ length: 12 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
    const { container } = render(
      show(
        fourDays({
          stage: "after",
          dates: days,
          entries: days.map((date, i) => ({ date, authorId: "u1", body: `Day ${i}`, createdAt: new Date(`${date}T10:00:00Z`), author: cam, photoId: `p${i}` })),
        }),
      ),
    );
    const items = [...container.querySelectorAll("ul > li")];
    expect(items).toHaveLength(12);
    expect(container.querySelector("ul")!.className).toContain("lg:overflow-x-auto");
    for (const li of items) {
      expect(li.className).toContain("lg:w-[250px]");
      expect(li.className).toContain("lg:shrink-0");
      expect(li.className).not.toContain("lg:flex-1");
    }
  });

  it("during, with five entries, shares the row with no sideways scroll", () => {
    const days = ["01", "02", "03", "04", "05"].map((d) => `2026-12-${d}`);
    const { container } = render(
      show(
        fourDays({
          dates: days,
          entries: days.map((date, i) => ({ date, authorId: "u1", body: `Day ${i}`, createdAt: new Date(`${date}T10:00:00Z`), author: cam, photoId: `p${i}` })),
        }),
      ),
    );
    const items = [...container.querySelectorAll("ul > li")];
    expect(items).toHaveLength(5);
    expect(container.querySelector("ul")!.className).not.toContain("overflow-x-auto");
    for (const li of items) {
      expect(li.className).toContain("lg:flex-1");
      expect(li.className).toContain("lg:min-w-0");
    }
  });

  it("clamps the top card of the phone pile to four lines and leaves the strip at three", () => {
      const { container } = render(show(pileOf(3)));
      const pile = container.querySelector("[data-slot='share-journal-pile']")!;
      const cardsInPile = pile.querySelectorAll("[data-slot='share-polaroid']");
      expect(cardsInPile[0].querySelector("p.whitespace-pre-wrap")!.className).toContain("line-clamp-4");
      expect(cardsInPile[1].querySelector("p.whitespace-pre-wrap")!.className).toContain("line-clamp-3");
      expect(container.querySelector("ul p.whitespace-pre-wrap")!.className).toContain("line-clamp-3");
    });

    it("during, wraps the newest three polaroids in one link to the latest entry, with no links inside", () => {
      const p = pileOf(3);
      const { container } = render(show(p));
      const pile = screen.getByRole("link", { name: "Open the journey at the latest entry" });
      expect(pile).toHaveAttribute("href", buildJournalCards(p)[0].href);
      expect(pile.className).toContain("lg:hidden");
      const inPile = pile.querySelectorAll("[data-slot='share-polaroid']");
      expect(inPile).toHaveLength(3);
      expect(pile.querySelector("a")).toBeNull();
      expect(inPile[0].textContent).toContain("Entry 0");
      expect(container.querySelector("ul")!.className).toContain("max-lg:hidden");
      expect(container.querySelector("ul")!.className).not.toMatch(/(^|\s)overflow-x-auto/);
      expect(screen.getByRole("link", { name: "See the journey so far" })).toBeInTheDocument();
    });

    it("every pile photo loads eagerly", () => {
      const { container } = render(show(pileOf(3)));
      const imgs = [...container.querySelectorAll("[data-slot='share-journal-pile'] img")];
      expect(imgs).toHaveLength(3);
      for (const img of imgs) expect(img).not.toHaveAttribute("loading");
    });

    describe("the strip of more photos", () => {
      const strip = (c: HTMLElement) => c.querySelector("[data-slot='share-journal-strip']") as HTMLElement | null;

      it("is not shown for three entries or fewer", () => {
        const { container } = render(show(pileOf(3)));
        expect(strip(container)).toBeNull();
      });

      it("is not shown after the trip", () => {
        const { container } = render(show(pileOf(8, "after")));
        expect(strip(container)).toBeNull();
      });

      it("with five entries, shows the two after the pile, no count", () => {
        const p = pileOf(5);
        const { container } = render(show(p));
        const el = strip(container)!;
        const imgs = [...el.querySelectorAll("img")];
        expect(imgs.map((i) => i.getAttribute("src"))).toEqual(buildJournalCards(p).slice(3).map((c) => c.thumbUrl));
        expect(el.textContent).not.toContain("+");
      });

      it("with seven entries, shows four, none dimmed, no count", () => {
        const { container } = render(show(pileOf(7)));
        const el = strip(container)!;
        expect(el.querySelectorAll("img")).toHaveLength(4);
        expect(el.querySelector("[data-slot='share-journal-strip-more']")).toBeNull();
        expect(el.textContent).not.toContain("+");
      });

      it("with twelve entries, shows four and counts the other five over the last", () => {
        const { container } = render(show(pileOf(12)));
        const el = strip(container)!;
        expect(el.querySelectorAll("img")).toHaveLength(4);
        expect(el.textContent).toContain("+5");
        expect(el.querySelectorAll("[data-slot='share-journal-strip-more']")).toHaveLength(1);
      });

      it("is one phone-only link to the journey with empty-alt lazy thumbs, between the pile and the button", () => {
        const { container } = render(show(pileOf(6)));
        const el = strip(container)!;
        expect(el.tagName).toBe("A");
        expect(el).toHaveAttribute("href", "/share/tok/journey");
        expect(el).toHaveAttribute("aria-label", "See more of the journey");
        expect(el.className).toContain("lg:hidden");
        for (const img of el.querySelectorAll("img")) {
          expect(img).toHaveAttribute("alt", "");
          expect(img).toHaveAttribute("loading", "lazy");
        }
        const pile = container.querySelector("[data-slot='share-journal-pile']")!;
        const button = screen.getByRole("link", { name: "See the journey so far" });
        expect(pile.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(el.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });
    });

    it("lets the cards behind the pile show", () => {
      const { container } = render(show(pileOf(3)));
      const pile = container.querySelector("[data-slot='share-journal-pile']") as HTMLElement;
      expect(pile.className).toContain("w-[min(calc(100%-96px),270px)]");
      const [, second, third] = pile.children;
      const secondTokens = second.className.split(/\s+/);
      const thirdTokens = third.className.split(/\s+/);
      expect(secondTokens).toEqual(expect.arrayContaining(["-translate-x-9", "-rotate-[8deg]"]));
      expect(thirdTokens).toEqual(expect.arrayContaining(["translate-x-9", "rotate-[8deg]"]));
      expect(secondTokens).not.toContain("translate-x-9");
      expect(thirdTokens).not.toContain("-translate-x-9");
    });

    it("the pile keeps clear of the button beneath it", () => {
      const { container } = render(show(pileOf(3)));
      const pile = container.querySelector("[data-slot='share-journal-pile']") as HTMLElement;
      expect(pile.className.split(/\s+/)).toContain("mb-6");
    });

    it("only the front card keeps its own tilt; the back cards carry just the pile's fan", () => {
      const p = pileOf(3);
      const { container } = render(show(p));
      const pile = container.querySelector("[data-slot='share-journal-pile']")!;
      const tilt = (el: Element) => (el as HTMLElement).style.getPropertyValue("--tp-tilt");
      const [first, second, third] = pile.querySelectorAll("[data-slot='share-polaroid']");
      expect(tilt(first)).toBe(`${buildJournalCards(p)[0].tilt}deg`);
      expect(tilt(second)).toBe("0deg");
      expect(tilt(third)).toBe("0deg");
    });

    it("the back cards are the pile's size and clip what does not fit; the front card and cards outside the pile do not", () => {
      const { container } = render(show(pileOf(3)));
      const pile = container.querySelector("[data-slot='share-journal-pile']")!;
      const tokens = (el: Element) => el.className.split(/\s+/);
      const [first, second, third] = pile.querySelectorAll("[data-slot='share-polaroid']");
      expect(tokens(second)).toEqual(expect.arrayContaining(["h-full", "overflow-hidden"]));
      expect(tokens(third)).toEqual(expect.arrayContaining(["h-full", "overflow-hidden"]));
      expect(tokens(first)).not.toContain("overflow-hidden");
      const outside = container.querySelector("ul [data-slot='share-polaroid']")!;
      expect(tokens(outside)).not.toContain("overflow-hidden");
    });

    it("the back cards hide their date line and caption; the front card and cards outside the pile show theirs", () => {
      const { container } = render(show(pileOf(3)));
      const pile = container.querySelector("[data-slot='share-journal-pile']")!;
      const [first, second, third] = pile.querySelectorAll("[data-slot='share-polaroid']");
      for (const [card, i] of [[second, 1], [third, 2]] as const) {
        const hidden = card.querySelector(".invisible")!;
        expect(hidden).not.toBeNull();
        expect(hidden.textContent).toContain(`Entry ${i}`);
        expect(hidden.textContent).toContain("Dec");
      }
      expect(first.querySelector(".invisible")).toBeNull();
      expect(container.querySelector("ul [data-slot='share-polaroid'] .invisible")).toBeNull();
    });

    it("piles only the first three of more", () => {
      const p = pileOf(5);
      expect(buildJournalCards(p)).toHaveLength(5);
      const { container } = render(show(p));
      const pile = screen.getByRole("link", { name: "Open the journey at the latest entry" });
      expect(pile.querySelectorAll("[data-slot='share-polaroid']")).toHaveLength(3);
      expect(container.querySelectorAll("ul [data-slot='share-polaroid']")).toHaveLength(5);
    });

    it("puts the newest entry of the latest day on top, and links the pile to it", () => {
      const p = props({
        dates: ["2026-12-06", "2026-12-07"],
        entries: [
          { date: "2026-12-07", authorId: "u1", body: "Morning", createdAt: new Date("2026-12-07T08:00:00Z"), author: cam, photoId: "p1" },
          { date: "2026-12-07", authorId: "u2", body: "Evening", createdAt: new Date("2026-12-07T19:00:00Z"), author: { ...cam, id: "u2" }, photoId: "p2" },
          { date: "2026-12-06", authorId: "u1", body: "Yesterday", createdAt: new Date("2026-12-06T19:00:00Z"), author: cam, photoId: "p0" },
        ],
      });
      render(show(p));
      const pile = screen.getByRole("link", { name: "Open the journey at the latest entry" });
      const inPile = pile.querySelectorAll("[data-slot='share-polaroid']");
      expect([...inPile].map((c) => c.querySelector("img")!.getAttribute("src"))).toEqual([
        "/share/tok/journal-photo/p2?size=sm",
        "/share/tok/journal-photo/p1?size=sm",
        "/share/tok/journal-photo/p0?size=sm",
      ]);
      expect(pile).toHaveAttribute("href", buildJournalCards(p).find((c) => c.body === "Evening")!.href);
    });

    it("after, leaves the grid as it was and adds no pile", () => {
      const { container } = render(show(pileOf(3, "after")));
      expect(screen.queryByRole("link", { name: "Open the journey at the latest entry" })).toBeNull();
      const ul = container.querySelector("ul")!;
      expect(ul.className).toContain("grid grid-cols-2 gap-3");
      expect(ul.className).not.toContain("max-lg:hidden");
      expect(container.querySelectorAll("[data-slot='share-polaroid']")).toHaveLength(3);
    });

    it("a card with asLink off renders the same card with no link", () => {
      const [card] = buildJournalCards(props());
      const { container } = render(<JournalPolaroidCard card={card} asLink={false} />);
      expect(container.querySelector("[data-slot='share-polaroid']")).not.toBeNull();
      expect(container.querySelector("a")).toBeNull();
      expect(screen.getByText("Hamilton")).toBeInTheDocument();
    });
  });
});

describe("JournalPolaroidCard caption", () => {
  const cardWith = (body: string) => {
    const [card] = buildJournalCards({
      token: "tok",
      dates: ["2026-12-06"],
      entries: [{ date: "2026-12-06", authorId: "u1", body, createdAt: at, author: traveller({ name: "Cam Williams" }), photoId: "p1" }],
      stage: "during",
      stopNameByDate: {},
      showTravellers: false,
    });
    return card;
  };

  it.each(["", "   "])("with a caption of %j and no avatar photo, says who shared it and shows no caption", (body) => {
    const { container } = render(<JournalPolaroidCard card={cardWith(body)} />);
    const sharedBy = container.querySelector("[data-slot='polaroid-shared-by']")!;
    expect(sharedBy).toHaveTextContent("Shared by Cam");
    expect(sharedBy.tagName).toBe("P");
    expect(container.querySelectorAll("article p")).toHaveLength(2);
  });

  it.each(["", "   "])("with a caption of %j and the author's photo shown, drops the Shared by filler", (body) => {
    const card = cardWith(body);
    const { container } = render(<JournalPolaroidCard card={{ ...card, author: { ...card.author, image: "/photo.jpg" } }} />);
    expect(container.querySelector("[data-slot='polaroid-shared-by']")).toBeNull();
    expect(screen.queryByText(/Shared by/)).toBeNull();
    expect(container.querySelectorAll("article p")).toHaveLength(1);
  });

  it("with a caption, shows the caption and no Shared by", () => {
    const { container } = render(<JournalPolaroidCard card={cardWith("Chips by the sea")} />);
    expect(screen.getByText("Chips by the sea")).toBeInTheDocument();
    expect(container.querySelector("[data-slot='polaroid-shared-by']")).toBeNull();
    expect(screen.queryByText(/Shared by/)).toBeNull();
  });
});

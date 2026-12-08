import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { AfterPhotos } from "./after-photos";
import { journeyPhotoGroups } from "./journey/journey-groups";
import type { JournalCard } from "./journal-polaroids";

const card = (dateISO: string, n: number, firstName = "Sam"): JournalCard => ({
  key: `${dateISO}:${n}`,
  dateISO,
  place: null,
  author: { id: firstName, name: firstName, firstName, image: null, focalX: null, focalY: null } as JournalCard["author"],
  body: `Caption ${dateISO} ${n}`,
  photoUrl: `/share/tok/journal-photo/${dateISO}-${n}`,
  thumbUrl: `/share/tok/journal-photo/${dateISO}-${n}?size=sm`,
  tilt: 0,
  createdAt: `${dateISO}T10:00:00.000Z`,
  anchor: `j-${dateISO}-${n}`,
  href: `/share/tok/journey#j-${dateISO}-${n}`,
});

const STOPS = [
  { id: "a", name: "Rome", arriveDate: "2027-01-02", departDate: "2027-01-07", sortOrder: 0 },
  { id: "b", name: "Milan", arriveDate: "2027-01-07", departDate: "2027-01-09", sortOrder: 1 },
  { id: "c", name: "Como", arriveDate: "2027-01-09", departDate: "2027-01-11", sortOrder: 2 },
];

const groupsOf = (cards: JournalCard[]) => journeyPhotoGroups(cards, STOPS, "after");
const tiles = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-slot='after-stop-tile']")];
const photos = (c: HTMLElement) => [...c.querySelectorAll<HTMLAnchorElement>("[data-slot='after-photo']")];

describe("AfterPhotos: every shared photo, grouped by Stop (spec 2026-12-04 R5)", () => {
  const cards = [card("2027-01-03", 1), card("2027-01-02", 1, "Alex"), card("2027-01-10", 1), card("2027-01-10", 2)];

  it("shows every photo, oldest first, each group led by a tile in its Stop's colour with name and dates", () => {
    const { container } = render(<AfterPhotos token="tok" groups={groupsOf(cards)} />);
    expect(screen.getByRole("heading", { level: 2, name: "How it went" })).toHaveAttribute("id", "journal-heading");
    expect(tiles(container).map((t) => t.textContent)).toEqual(["Rome2–7 Jan", "Como9–11 Jan"]);
    expect(tiles(container)[0].className).toContain("bg-hue-sky");
    expect(tiles(container)[1].className).toContain("bg-hue-leaf");
    expect(photos(container).map((a) => a.getAttribute("href"))).toEqual([
      "/share/tok/journey#j-2027-01-02-1",
      "/share/tok/journey#j-2027-01-03-1",
      "/share/tok/journey#j-2027-01-10-1",
      "/share/tok/journey#j-2027-01-10-2",
    ]);
    const cells = [...container.querySelectorAll("ul > li")];
    expect(cells.map((li) => (li.querySelector("[data-slot='after-stop-tile']") ? "tile" : "photo"))).toEqual(["tile", "photo", "photo", "tile", "photo", "photo"]);
  });

  it("steps a long Stop name down so the word fits its tile whole, and leaves a short one alone (PIC-1)", () => {
    const stops = [{ ...STOPS[0], name: "Strasbourg" }, { ...STOPS[1], name: "Rome" }, { ...STOPS[2], name: "Aschaffenburgerland" }];
    const { container } = render(<AfterPhotos token="tok" groups={journeyPhotoGroups([card("2027-01-03", 1), card("2027-01-08", 1), card("2027-01-10", 1)], stops, "after")} />);
    const names = tiles(container).map((t) => t.querySelector("p")!);
    expect(names.map((n) => n.textContent)).toEqual(["Strasbourg", "Rome", "Aschaffenburgerland"]);
    expect(names[0]).toHaveAttribute("data-long", "1");
    expect(names[0].className.split(/\s+/)).toEqual(expect.arrayContaining(["text-meta", "lg:text-section"]));
    expect(names[0].className).not.toContain("text-title");
    expect(names[1]).not.toHaveAttribute("data-long");
    expect(names[1].className.split(/\s+/)).toEqual(expect.arrayContaining(["text-title", "lg:text-section"]));
    expect(names[2]).toHaveAttribute("data-long", "2");
    expect(names[2].className.split(/\s+/)).toEqual(expect.arrayContaining(["text-caption", "lg:text-section"]));
    for (const n of names) {
      expect(n.className).toContain("break-words");
      expect(n.className).not.toMatch(/hyphens-auto|break-all/);
    }
  });

  it("names each photo by its author and day, and shows the small picture", () => {
    render(<AfterPhotos token="tok" groups={groupsOf(cards)} />);
    const link = screen.getByRole("link", { name: "Open Alex’s photo from Sat 2 Jan" });
    expect(link.querySelector("img")).toHaveAttribute("src", "/share/tok/journal-photo/2027-01-02-1?size=sm");
  });

  it("three across on a phone, six on desktop", () => {
    const { container } = render(<AfterPhotos token="tok" groups={groupsOf(cards)} />);
    expect(container.querySelector("ul")!.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid-cols-3", "lg:grid-cols-6"]));
  });

  it("links to the whole journey with the photo count", () => {
    render(<AfterPhotos token="tok" groups={groupsOf(cards)} />);
    expect(screen.getByRole("link", { name: "See the whole journey · 4 photos" })).toHaveAttribute("href", "/share/tok/journey");
  });

  it("Review Focus 4: one photo is one tile and one photo, and the link says photo", () => {
    const { container } = render(<AfterPhotos token="tok" groups={groupsOf([card("2027-01-08", 1)])} />);
    expect(tiles(container).map((t) => t.textContent)).toEqual(["Milan7–9 Jan"]);
    expect(photos(container)).toHaveLength(1);
    expect(screen.getByRole("link", { name: "See the whole journey · 1 photo" })).toBeInTheDocument();
  });

  it("Review Focus 4: a Stop with no photos has no tile", () => {
    const { container } = render(<AfterPhotos token="tok" groups={groupsOf(cards)} />);
    expect(within(container).queryByText("Milan")).toBeNull();
    expect(tiles(container)).toHaveLength(2);
  });

  it("a photo with no Stop to sit under is grouped as On the way, in stone", () => {
    const { container } = render(<AfterPhotos token="tok" groups={journeyPhotoGroups([card("2027-01-01", 1)], [], "after")} />);
    expect(tiles(container).map((t) => t.textContent)).toEqual(["On the way"]);
    expect(tiles(container)[0].className).toContain("bg-hue-stone");
  });

  it("renders nothing with no photos", () => {
    const { container } = render(<AfterPhotos token="tok" groups={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

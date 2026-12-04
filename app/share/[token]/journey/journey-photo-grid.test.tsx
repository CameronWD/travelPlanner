import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { setMatchMedia } from "@/test/setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string; image: string | null } }) => (
    <span data-testid="avatar" data-image={traveller.image ?? ""}>
      {traveller.name}
    </span>
  ),
}));

import { JourneyPhotoGrid } from "./journey-photo-grid";
import type { PhotoGroup } from "./journey-groups";
import { ShareVisitProvider } from "../share-visit";
import type { JournalCard } from "../journal-polaroids";

const author = (firstName: string, image: string | null = null) =>
  ({ id: firstName, name: firstName, firstName, image, focalX: null, focalY: null }) as JournalCard["author"];
const card = (dateISO: string, n: number, over: Partial<JournalCard> = {}): JournalCard => ({
  key: `${dateISO}:${n}`,
  dateISO,
  place: null,
  author: author("Sam"),
  body: `Caption ${dateISO} ${n}`,
  photoUrl: `/share/tok/journal-photo/${dateISO}-${n}`,
  thumbUrl: `/share/tok/journal-photo/${dateISO}-${n}?size=sm`,
  tilt: 0,
  createdAt: `${dateISO}T10:00:00.000Z`,
  anchor: `j-${dateISO}-${n}`,
  href: `/share/tok/journey#j-${dateISO}-${n}`,
  ...over,
});

const GROUPS: PhotoGroup[] = [
  {
    key: "b:0",
    stopName: "Vienna",
    hue: "sun",
    arriveDate: "2026-12-09",
    departDate: "2026-12-12",
    photos: [card("2026-12-10", 1, { author: author("Alex", "/share/tok/traveller-photo/Alex?v=0") }), card("2026-12-09", 1)],
  },
  { key: "a:1", stopName: "Munich", hue: "sky", arriveDate: "2026-12-05", departDate: "2026-12-08", photos: [card("2026-12-06", 1)] },
];

const renderGrid = (groups = GROUPS, dayTitles: Record<string, string> = {}) =>
  render(
    <ShareVisitProvider refKey="x">
      <JourneyPhotoGrid groups={groups} dayTitles={dayTitles} />
    </ShareVisitProvider>,
  );

const thumb = (name: RegExp) => screen.getByRole("button", { name });
const panel = () => screen.getByRole("region", { name: /^Photo \d+ of \d+$/ });

afterEach(() => {
  localStorage.clear();
  window.location.hash = "";
});

describe("JourneyPhotoGrid", () => {
  it("one section per group, headed by the Stop's name, dates and photo count in its colour", () => {
    renderGrid();
    const h2s = screen.getAllByRole("heading", { level: 2 });
    expect(h2s.map((h) => h.textContent)).toEqual(["Vienna9–12 Dec · 2 photos", "Munich5–8 Dec · 1 photo"]);
    expect(h2s[0].querySelector("[aria-hidden]")).toHaveClass("bg-hue-sun");
    expect(h2s[1].querySelector("[aria-hidden]")).toHaveClass("bg-hue-sky");
  });

  it("a group with no Stop dates shows the count alone", () => {
    renderGrid([{ ...GROUPS[1], stopName: "On the way", hue: "stone", arriveDate: null, departDate: null }]);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^On the way1 photo$/);
  });

  it("three across on a phone, six on desktop", () => {
    renderGrid();
    for (const list of screen.getAllByRole("list")) {
      expect(list).toHaveClass("grid", "grid-cols-3", "lg:grid-cols-6");
    }
  });

  it("thumbnails take the small photo, keep the deep-link anchor, and have one frame", () => {
    const { container } = renderGrid();
    const t = thumb(/Alex’s photo from Thu 10 Dec/);
    expect(t).toHaveAttribute("id", "j-2026-12-10-1");
    expect(t).toHaveClass("border-2");
    const img = t.querySelector("img")!;
    expect(img).toHaveAttribute("src", "/share/tok/journal-photo/2026-12-10-1?size=sm");
    expect(img.className).not.toMatch(/border/);
    expect(t).toHaveTextContent("10 Dec");
    expect(container.querySelectorAll("img")).toHaveLength(3);
  });

  it("nothing is open at first", () => {
    renderGrid();
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByText("Caption 2026-12-10 1")).toBeNull();
  });

  it("tapping a photo opens it large in place with its caption, who posted it and when", () => {
    renderGrid([GROUPS[0]], { "2026-12-10": "Old town walk" });
    const t = thumb(/Alex’s photo/);
    fireEvent.click(t);
    expect(t).toHaveAttribute("aria-expanded", "true");
    const p = panel();
    expect(t).toHaveAttribute("aria-controls", p.id);
    expect(p).toHaveAccessibleName("Photo 1 of 2");
    const big = within(p).getByRole("img", { name: "Photo from Alex" });
    expect(big).toHaveAttribute("src", "/share/tok/journal-photo/2026-12-10-1");
    expect(big.className).not.toMatch(/border/);
    expect(p).toHaveTextContent("Caption 2026-12-10 1");
    expect(p).toHaveTextContent("Alex");
    expect(p).toHaveTextContent("Thu 10 Dec · Old town walk");
    expect(p).toHaveTextContent("1 of 2");
    expect(document.activeElement).toBe(p);
  });

  it("the opened photo sits after the row its thumbnail is in: rows of three on a phone", () => {
    setMatchMedia(false);
    renderGrid([{ ...GROUPS[0], photos: [1, 2, 3, 4, 5, 6, 7].map((n) => card("2026-12-10", n)) }]);
    fireEvent.click(document.getElementById("j-2026-12-10-2")!);
    const items = [...screen.getByRole("list").children];
    expect(items.findIndex((li) => li.contains(panel()))).toBe(3);
  });

  it("the opened photo sits after the row its thumbnail is in: rows of six on desktop", () => {
    setMatchMedia((q) => q === "(min-width: 1024px)");
    renderGrid([{ ...GROUPS[0], photos: [1, 2, 3, 4, 5, 6, 7].map((n) => card("2026-12-10", n)) }]);
    fireEvent.click(document.getElementById("j-2026-12-10-2")!);
    const items = [...screen.getByRole("list").children];
    expect(items.findIndex((li) => li.contains(panel()))).toBe(6);
    expect(items[6]).toHaveClass("col-span-3", "lg:col-span-6");
  });

  it("the author's avatar is whatever the card carries: the dial already decided", () => {
    renderGrid();
    fireEvent.click(thumb(/Alex’s photo/));
    expect(within(panel()).getByTestId("avatar")).toHaveAttribute("data-image", "/share/tok/traveller-photo/Alex?v=0");
    fireEvent.click(thumb(/Sam’s photo from Wed 9 Dec/));
    expect(within(panel()).getByTestId("avatar")).toHaveAttribute("data-image", "");
  });

  it("Previous and Next walk every photo across groups and stop at the ends", () => {
    renderGrid();
    fireEvent.click(thumb(/Alex’s photo/));
    const prev = () => within(panel()).getByRole("button", { name: "Previous" });
    const next = () => within(panel()).getByRole("button", { name: "Next" });
    expect(prev()).toBeDisabled();
    fireEvent.click(next());
    expect(panel()).toHaveAccessibleName("Photo 2 of 3");
    fireEvent.click(next());
    expect(panel()).toHaveAccessibleName("Photo 3 of 3");
    expect(panel()).toHaveTextContent("Caption 2026-12-06 1");
    expect(screen.getAllByRole("list")[1]).toContainElement(panel());
    expect(next()).toBeDisabled();
    fireEvent.click(prev());
    expect(panel()).toHaveAccessibleName("Photo 2 of 3");
  });

  it("left and right arrow keys move, and stop at the ends", () => {
    renderGrid();
    fireEvent.click(thumb(/Alex’s photo/));
    fireEvent.keyDown(panel(), { key: "ArrowLeft" });
    expect(panel()).toHaveAccessibleName("Photo 1 of 3");
    fireEvent.keyDown(panel(), { key: "ArrowRight" });
    fireEvent.keyDown(panel(), { key: "ArrowRight" });
    fireEvent.keyDown(panel(), { key: "ArrowRight" });
    expect(panel()).toHaveAccessibleName("Photo 3 of 3");
    expect(document.activeElement).toBe(panel());
    fireEvent.keyDown(panel(), { key: "ArrowLeft" });
    expect(panel()).toHaveAccessibleName("Photo 2 of 3");
  });

  it("Escape closes and focus returns to the photo that was opened", () => {
    renderGrid();
    const t = thumb(/Alex’s photo/);
    fireEvent.click(t);
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(screen.queryByRole("region")).toBeNull();
    expect(t).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(t);
  });

  it("after moving on, closing returns focus to the photo being shown", () => {
    renderGrid();
    fireEvent.click(thumb(/Alex’s photo/));
    fireEvent.keyDown(panel(), { key: "ArrowRight" });
    fireEvent.click(within(panel()).getByRole("button", { name: "Close photo" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(document.activeElement).toBe(thumb(/Sam’s photo from Wed 9 Dec/));
  });

  it("tapping the open photo's thumbnail again closes it", () => {
    renderGrid();
    const t = thumb(/Alex’s photo/);
    fireEvent.click(t);
    fireEvent.click(t);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("the opened photo scrolls smoothly into view", () => {
    setMatchMedia(false);
    const spy = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
    renderGrid();
    fireEvent.click(thumb(/Alex’s photo/));
    expect(spy).toHaveBeenLastCalledWith({ block: "nearest", behavior: "smooth" });
    spy.mockRestore();
  });

  it("under reduced motion the opened photo scrolls into view without animating", () => {
    setMatchMedia((q) => q.includes("prefers-reduced-motion"));
    const spy = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
    renderGrid();
    fireEvent.click(thumb(/Alex’s photo/));
    expect(spy).toHaveBeenLastCalledWith({ block: "nearest", behavior: "auto" });
    spy.mockRestore();
  });

  it("a photo newer than the last visit carries a New chip on its thumbnail, an older one does not", () => {
    localStorage.setItem(
      "tp-share-visit:x",
      JSON.stringify({ baseline: null, seenAt: new Date(Date.now() - 5 * 86_400_000).toISOString() }),
    );
    renderGrid([{ ...GROUPS[0], photos: [card("2026-12-10", 1, { createdAt: new Date().toISOString() }), card("2026-12-09", 1, { createdAt: "2020-01-01T00:00:00.000Z" })] }]);
    const fresh = screen.getByRole("button", { name: "Open Sam’s photo from Thu 10 Dec New" });
    const chip = fresh.querySelector("[data-slot='share-new']")!;
    expect(chip).toHaveTextContent("New");
    expect(chip.parentElement).toHaveClass("absolute", "right-1", "top-1");
    const old = screen.getByRole("button", { name: "Open Sam’s photo from Wed 9 Dec" });
    expect(old.querySelector("[data-slot='share-new']")).toBeNull();
  });

  it("a first visit has no baseline, so no thumbnail is New", () => {
    renderGrid([{ ...GROUPS[0], photos: [card("2026-12-10", 1, { createdAt: new Date().toISOString() })] }]);
    expect(screen.getByRole("button", { name: "Open Sam’s photo from Thu 10 Dec" })).toBeInTheDocument();
    expect(document.querySelector("[data-slot='share-new']")).toBeNull();
  });

  it("a New tag shows in the opened photo when it is newer than the last visit", () => {
    localStorage.setItem(
      "tp-share-visit:x",
      JSON.stringify({ baseline: null, seenAt: new Date(Date.now() - 5 * 86_400_000).toISOString() }),
    );
    renderGrid([{ ...GROUPS[0], photos: [card("2026-12-10", 1, { createdAt: new Date().toISOString() }), card("2026-12-09", 1, { createdAt: "2020-01-01T00:00:00.000Z" })] }]);
    fireEvent.click(thumb(/photo from Thu 10 Dec/));
    expect(panel().querySelector("[data-slot='share-new']")).not.toBeNull();
    fireEvent.keyDown(panel(), { key: "ArrowRight" });
    expect(panel().querySelector("[data-slot='share-new']")).toBeNull();
  });

  it("a link's #anchor opens that photo large on arrival", () => {
    window.location.hash = "#j-2026-12-06-1";
    renderGrid();
    expect(panel()).toHaveTextContent("Caption 2026-12-06 1");
    expect(panel()).toHaveAccessibleName("Photo 3 of 3");
  });

  it("a hash that matches no photo opens nothing", () => {
    window.location.hash = "#j-2030-01-01-1";
    renderGrid();
    expect(screen.queryByRole("region", { name: /^Photo \d+ of \d+$/ })).toBeNull();
  });
});

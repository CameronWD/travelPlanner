import type { Route } from "next";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TripCard, type TripCardModel } from "./trip-card";
import { TripCardHero } from "./trip-card-hero";
import { cardAccessibleName } from "@/lib/trips/trip-status";

vi.mock("./trip-cover", () => ({ TripCover: (p: { size: string }) => <div data-testid="cover" data-size={p.size} /> }));
vi.mock("@/components/navigation/app-link", () => ({ AppLink: ({ href, children, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...p}>{children}</a> }));
vi.mock("next/link", () => ({ default: ({ href, children, prefetch, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean | "auto" | null }) => <a href={href} data-prefetch={prefetch === undefined ? undefined : String(prefetch)} {...p}>{children}</a> }));

const cover = { tripId: "t1", name: "Christmas in Europe 2026", hue: "coral" as const, photo: null, stops: [], startDate: "2026-12-04", canEdit: true };
const hero: TripCardModel = {
  id: "t1", ref: "t1", name: "Christmas in Europe 2026", kind: "up-next", big: { value: "67", unit: ["sleeps", "to go"] },
  dateLine: "4 Dec – 8 Jan · 11 stops", href: "/trips/t1" as Route, cover, index: 0,
  nextStep: { id: "n1", title: "Add times to 6 transport legs", href: "/trips/t1/plan" as Route, tone: "sun", icon: "plane" },
};

describe("TripCardHero", () => {
  it("is one link named from name, status and countdown, with a sibling next-step link", () => {
    render(<TripCardHero model={hero} />);
    const card = screen.getByRole("link", { name: "Christmas in Europe 2026, up next, 67 sleeps to go" });
    expect(card).toHaveAttribute("href", "/trips/t1");
    const chip = screen.getByRole("link", { name: /Add times to 6 transport legs/ });
    expect(chip).toHaveAttribute("href", "/trips/t1/plan");
    expect(card.contains(chip)).toBe(false);
    expect(screen.getByText("UP NEXT")).toBeInTheDocument();
    expect(screen.getByText("67")).toBeInTheDocument();
    expect(screen.getByTestId("cover")).toHaveAttribute("data-size", "hero");
  });
  it("wraps a long next-step title to two lines instead of truncating it", () => {
    render(<TripCardHero model={hero} />);
    const title = screen.getByText("Add times to 6 transport legs");
    expect(title).toHaveClass("line-clamp-2");
    expect(title).not.toHaveClass("truncate");
  });
  it("hides the chip when there is nothing to do", () => {
    render(<TripCardHero model={{ ...hero, nextStep: null }} />);
    expect(screen.queryByRole("link", { name: /transport/ })).toBeNull();
  });
  it("hides the chip for a grouped row, which has no link of its own (null href)", () => {
    render(
      <TripCardHero
        model={{ ...hero, nextStep: { id: "group-book-t1", title: "Book 3 things", href: null, tone: "sun", icon: "clipboard-list" } }}
      />,
    );
    expect(screen.queryByRole("link", { name: /Book 3 things/i })).toBeNull();
  });
  it("still renders the hero article verbatim (600×280, coral) with the stretched link's accessible name", () => {
    const { container } = render(<TripCardHero model={hero} />);
    const article = container.querySelector("article")!;
    expect(article.className).toMatch(/md:w-\[600px\]/);
    expect(article.className).toContain("bg-coral");
    expect(screen.getByRole("link", { name: cardAccessibleName(hero.name, hero.kind, hero.big) })).toHaveAttribute("href", hero.href);
  });
});

describe("TripCard", () => {
  it("renders the pill, big number, name and date line", () => {
    render(<TripCard model={{ ...hero, id: "t2", kind: "planning", big: { value: "208", unit: ["sleeps", "to go"] }, dateLine: "23 Apr – 3 May", name: "New Zealand", index: 1 }} />);
    expect(screen.getByRole("link", { name: "New Zealand, planning, 208 sleeps to go" })).toBeInTheDocument();
    expect(screen.getByText("PLANNING")).toBeInTheDocument();
    expect(screen.getByText("23 Apr – 3 May")).toBeInTheDocument();
    expect(screen.getByTestId("cover")).toHaveAttribute("data-size", "small");
  });
  it("idea cards link the date line to trip settings", () => {
    render(<TripCard model={{ ...hero, kind: "idea", big: { value: "?", unit: ["dates", "not set"] }, dateLine: "Add dates", index: 2 }} />);
    expect(screen.getByRole("link", { name: "Add dates" })).toHaveAttribute("href", "/trips/t1/settings");
  });
  it("done cards use the canvas fill", () => {
    const { container } = render(<TripCard model={{ ...hero, kind: "done", big: { value: "9", unit: ["nights", "away"] }, dateLine: "Mar 2025 · 4 stops", index: 0 }} />);
    expect(container.firstElementChild!.className).toContain("bg-canvas");
    expect(screen.getByText("DONE")).toBeInTheDocument();
  });
  it("shows Sometime in + the month for an Idea with a rough month", () => {
    render(<TripCard model={{ ...hero, kind: "idea", big: { value: "April", unit: null, lead: "Sometime in" }, dateLine: "Add dates", index: 2 }} />);
    expect(screen.getByText("Sometime in")).toBeInTheDocument();
    expect(screen.getByText("April")).toBeInTheDocument();
  });

  it("shows a slim Trip-colour strip on phones, where the cover is hidden", () => {
    const { container } = render(<TripCard model={{ ...hero, id: "t2", kind: "planning", name: "New Zealand", index: 1, cover: { ...cover, hue: "teal" } }} />);
    const strip = container.querySelector("[data-trip-colour-strip]") as HTMLElement;
    expect(strip).not.toBeNull();
    const c = strip.className.split(/\s+/);
    expect(c).toContain("bg-hue-teal");
    expect(c).toContain("md:hidden");
    expect(strip).toHaveAttribute("aria-hidden", "true");
  });
});

describe("TripCard links (perf batch 3)", () => {
  it("does not prefetch the Trip it opens or its settings", () => {
    render(<TripCard model={{ ...hero, kind: "idea", big: { value: "?", unit: ["dates", "not set"] }, dateLine: "Add dates", index: 2 }} />);
    expect(screen.getByRole("link", { name: /^Christmas in Europe 2026/ })).toHaveAttribute("data-prefetch", "false");
    expect(screen.getByRole("link", { name: "Add dates" })).toHaveAttribute("data-prefetch", "false");
  });
});

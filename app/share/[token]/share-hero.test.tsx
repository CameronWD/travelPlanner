import { describe, it, expect, vi } from "vitest";
import { render, screen, within, act } from "@testing-library/react";

vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string; image: string | null } }) => (
    <span data-testid="avatar" data-image={traveller.image ?? ""}>{traveller.name}</span>
  ),
}));

import { ShareHero, type ShareHeroProps } from "./share-hero";

const base: ShareHeroProps = {
  stage: "before",
  name: "Christmas in Europe",
  startDate: "2026-12-04",
  endDate: "2027-01-08",
  totalNights: 35,
  stopCount: 6,
  countdown: { n: 67, unit: "sleeps" },
  progress: null,
  travellers: [],
  coverStops: [
    { id: "a", name: "London", lat: 51.5, lng: -0.1, nights: 5, sortOrder: 0 },
    { id: "b", name: "Paris", lat: 48.9, lng: 2.35, nights: 5, sortOrder: 0 },
  ],
  refKey: "abc",
};
const hero = () => screen.getByRole("heading", { level: 1 }).closest("[data-slot='share-hero']") as HTMLElement;

describe("ShareHero (SHARE.md §3)", () => {
  it("is the coral card with the trip name as the only h1", () => {
    render(<ShareHero {...base} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(hero().className).toMatch(/\bbg-coral\b/);
    expect(hero().className).toMatch(/\bshadow-hard-5\b/);
    expect(hero().className).not.toMatch(/shadow-soft/);
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-balance");
  });

  it("the title wraps at spaces only, steps down in the two-column band and carries no non-breaking tether (W4, LA-134)", () => {
    render(<ShareHero {...base} name="EU Christmas 2026" />);
    const h1 = screen.getByRole("heading", { level: 1 });
    const classes = h1.className.split(/\s+/);
    expect(classes).toContain("text-balance");
    // The NBSP tether is gone; break-words remains only as a safety net for
    // a long single word, and a word that fits a line is never split.
    expect(classes).toContain("break-words");
    expect(classes).not.toContain("[overflow-wrap:normal]");
    expect(classes).not.toContain("break-all");
    expect(classes).toContain("lg:text-[clamp(52px,5vw,80px)]");
    expect(classes).not.toContain("lg:text-[80px]");
    // A plain space between every word: the year may take its own line, it may never be split.
    expect(h1.textContent).toBe("EU Christmas 2026");
    expect(h1.textContent).not.toMatch(/ /);
  });

  it("on desktop fills its row: title at the top, the dates line and everything under it at the bottom (spec 2026-12-02 D2)", () => {
    render(<ShareHero {...base} />);
    expect(hero().className.split(/\s+/)).toContain("lg:h-full");
    const column = screen.getByRole("heading", { level: 1 }).parentElement as HTMLElement;
    expect(column.className.split(/\s+/)).toEqual(expect.arrayContaining(["lg:flex", "lg:flex-col", "lg:self-stretch"]));
    const dates = screen.getByText(/Fri .* · \d+ nights · \d+ stops/);
    expect(dates.className.split(/\s+/)).toContain("lg:mt-auto");
  });

  it("before: SHARED TRIP / UP NEXT pill, day-range sub line, sleeps countdown", () => {
    render(<ShareHero {...base} />);
    expect(within(hero()).getByText("Shared trip")).toBeInTheDocument();
    expect(within(hero()).getByText("Up next")).toBeInTheDocument();
    expect(within(hero()).getByText("Fri 4 Dec – Fri 8 Jan · 35 nights · 6 stops")).toBeInTheDocument();
    // The digits count up (S4); the label is always the final value.
    expect(within(hero()).getByLabelText("67")).toBeInTheDocument();
    expect(within(hero()).getByText(/sleeps/)).toBeInTheDocument();
  });

  it("during: live pill with the day count and a progress bar at day/total", () => {
    render(<ShareHero {...base} stage="during" countdown={null} progress={{ day: 9, total: 36, fraction: 0.25, nightsLeft: 27 }} />);
    expect(within(hero()).getByText("On the road · Day 9 of 36")).toBeInTheDocument();
    expect(hero().querySelector("[data-live-dot]")).not.toBeNull();
    const bar = within(hero()).getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "9");
    expect(within(hero()).getByText("27 nights to go")).toBeInTheDocument();
  });

  it("after: HOME AGAIN, month span only, no number, polaroid shown on mobile too", () => {
    const { container } = render(<ShareHero {...base} stage="after" countdown={null} />);
    expect(within(hero()).getByText("Home again")).toBeInTheDocument();
    expect(within(hero()).getByText("Dec 2026 – Jan 2027")).toBeInTheDocument();
    expect(within(hero()).queryByLabelText("67")).not.toBeInTheDocument();
    const polaroid = container.querySelector("[data-share-polaroid]")!;
    expect(polaroid.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  it("before: the polaroid is desktop-only", () => {
    const { container } = render(<ShareHero {...base} />);
    const polaroid = container.querySelector("[data-share-polaroid]")!;
    expect(polaroid.className).toMatch(/\bhidden\b.*\blg:block\b|\blg:block\b.*\bhidden\b/);
  });

  it("shows each Traveller's numbers, labelled, when given — and nothing when not", () => {
    const { rerender } = render(
      <ShareHero
        {...base}
        travellers={[
          { id: "u1", name: "Cameron", firstName: "Cameron", image: null, focalX: null, focalY: null, mobile: "0400 000 000", travelNumber: "+39 333 1" },
          { id: "u2", name: "Xan", firstName: "Xan", image: null, focalX: null, focalY: null, mobile: null, travelNumber: null },
        ]}
      />,
    );
    const list = screen.getByRole("list", { name: "Contact details" });
    expect(within(list).getByText("Cameron")).toBeInTheDocument();
    expect(within(list).getByText("Mobile 0400 000 000")).toBeInTheDocument();
    expect(within(list).getByText("Travel number +39 333 1")).toBeInTheDocument();
    expect(within(list).queryByText("Xan")).toBeNull();
    rerender(<ShareHero {...base} travellers={[{ id: "u1", name: "Cameron", firstName: "Cameron", image: null, focalX: null, focalY: null }]} />);
    expect(screen.queryByRole("list", { name: "Contact details" })).toBeNull();
  });

  it("shows no travellers unless given some; with them, names and link-scoped photos", () => {
    const { rerender } = render(<ShareHero {...base} />);
    expect(screen.queryByTestId("avatar")).not.toBeInTheDocument();
    rerender(
      <ShareHero
        {...base}
        travellers={[
          { id: "u1", name: "Cameron", firstName: "Cameron", image: "/share/tok/traveller-photo/u1?v=1", focalX: null, focalY: null },
          { id: "u2", name: "Sam", firstName: "Sam", image: null, focalX: null, focalY: null },
        ]}
      />,
    );
    expect(screen.getAllByTestId("avatar")[0]).toHaveAttribute("data-image", "/share/tok/traveller-photo/u1?v=1");
    expect(screen.getByText("Cameron & Sam's trip")).toBeInTheDocument();
  });

  describe("motion (MOTION.md S1–S4)", () => {
    it("the hero drops in and the polaroid lands after it", () => {
      const { container } = render(<ShareHero {...base} />);
      expect(hero().className).toMatch(/\btp-share-hero-in\b/);
      expect(container.querySelector("[data-share-polaroid]")!.className).toMatch(/\btp-share-polaroid-in\b/);
    });

    it("during: the live dot's ring pulses and the progress fill grows in from 0 to its value", () => {
      render(<ShareHero {...base} stage="during" countdown={null} progress={{ day: 9, total: 36, fraction: 0.25, nightsLeft: 27 }} />);
      expect(hero().querySelector("[data-live-dot]")!.className).toMatch(/\btp-live-ring\b/);
      const fill = hero().querySelector("[data-slot='share-progress-fill']") as HTMLElement;
      expect(fill.className).toMatch(/\btp-progress-fill\b/);
      expect(fill.style.transform).toBe("scaleX(0.25)");
    });

    it("before: an inline script marks the countdown pending before paint, keyed by the hashed ref only", () => {
      const { container } = render(<ShareHero {...base} refKey="abc" />);
      const counter = within(hero()).getByLabelText("67");
      const script = counter.nextElementSibling as HTMLScriptElement;
      expect(script.tagName).toBe("SCRIPT");
      expect(script.textContent).toContain('"tp-share-count:abc"');
      expect(script.textContent).toContain("prefers-reduced-motion: reduce");
      expect(script.textContent).toContain("data-count-pending");
      expect(script.textContent).toMatch(/try\s*\{/);
      expect(container.innerHTML).not.toContain("tok");
    });

    it("the script can't be closed early by the ref", () => {
      render(<ShareHero {...base} refKey={"</script><b>x"} />);
      const script = within(hero()).getByLabelText("67").nextElementSibling as HTMLScriptElement;
      expect(script.textContent).not.toContain("</script>");
      expect(script.textContent).toContain("\\u003c/script>");
    });

    it("the script sets data-count-pending only when the count will play", () => {
      render(<ShareHero {...base} refKey="abc" />);
      const counter = within(hero()).getByLabelText("67");
      const code = (counter.nextElementSibling as HTMLScriptElement).textContent!;
      const run = () => new Function("document", code)({ currentScript: { previousElementSibling: counter } });
      sessionStorage.clear();
      run();
      expect(counter).toHaveAttribute("data-count-pending");
      counter.removeAttribute("data-count-pending");
      sessionStorage.setItem("tp-share-count:abc", "1");
      run();
      expect(counter).not.toHaveAttribute("data-count-pending");
    });

    it("before: the countdown plays once per session under the link's hashed ref", async () => {
      sessionStorage.clear();
      render(<ShareHero {...base} />);
      await act(async () => {});
      expect(sessionStorage.getItem("tp-share-count:abc")).toBe("1");
    });
  });
});

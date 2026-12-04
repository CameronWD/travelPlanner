import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { TripCardView } from "@/lib/share/trip-card-view";
import type { ShareTraveller } from "@/lib/share/share-traveller";

vi.mock("@/components/ui/traveller-avatar", () => ({
  TravellerAvatar: ({ traveller }: { traveller: { name: string } }) => <span data-testid="avatar">{traveller.name}</span>,
}));

import { TripCard, type TripCardProps } from "./trip-card";
import { MODE_LABELS } from "./share-rows";
import styles from "./trip-card.module.css";
import { stubPendingImages } from "@/test/helpers/pending-images";

stubPendingImages();

const atStop: TripCardView = {
  state: "stop",
  pill: "On the road · Day 17 of 36",
  hue: "teal",
  before: { kind: "stop", label: "Before", name: "Paris", line: "4 nights", hue: "pink" },
  here: { kind: "pin", name: "London", line: "Night 2 of 3", pips: ["slept", "tonight", "ahead"] },
  next: { kind: "stop", label: "Next", name: "Aghalee", line: "from Tue 1 Dec", hue: "sky" },
  lineStart: "edge",
  lineEnd: "edge",
  footerRight: "19 nights to go",
};

const transit: TripCardView = {
  ...atStop,
  state: "transit",
  hue: "coral",
  before: { kind: "home", label: "Home", name: "Gold Coast", line: "left today", hue: null },
  here: { kind: "badge", mode: "FLIGHT", text: "On the way to Denpasar" },
  next: { kind: "stop", label: "First stop", name: "Denpasar", line: "arriving today", hue: "sky" },
  lineStart: "slot",
};

const before: TripCardView = {
  state: "before",
  pill: "12 days to go",
  hue: "coral",
  before: null,
  here: { kind: "pin", name: "Gold Coast", line: "At home for now", pips: null },
  next: { kind: "stop", label: "First stop", name: "Denpasar", line: "from Fri 13 Nov", hue: "sky" },
  lineStart: "here",
  lineEnd: "edge",
  footerRight: "Leaving Fri 13 Nov",
};

const after: TripCardView = {
  state: "after",
  pill: "Home again · 36 days",
  hue: "coral",
  before: { kind: "stop", label: "Last stop", name: "Rome", line: "5 nights", hue: "pink" },
  here: { kind: "pin", name: "Gold Coast", line: "Home again", pips: null },
  next: null,
  lineStart: "edge",
  lineEnd: "here",
  footerRight: "All 35 nights done",
};

const traveller = (id: string, firstName: string, extra: Partial<ShareTraveller> = {}): ShareTraveller => ({
  id,
  name: firstName,
  firstName,
  image: null,
  focalX: null,
  focalY: null,
  ...extra,
});

const photos = [1, 2, 3, 4, 5].map((n) => ({ key: `p${n}`, src: `/s/p${n}?size=sm`, alt: `Photo ${n}` }));

const base: TripCardProps = {
  view: atStop,
  name: "Christmas in Europe 2026",
  dates: "Fri 13 Nov – Fri 18 Dec · 35 nights · 11 stops",
  travellers: [traveller("c", "Cam"), traveller("x", "Xanthia")],
  photos,
  journalHref: "#journal-heading",
};

const card = () => document.querySelector("[data-slot='share-hero']") as HTMLElement;
const line = () => screen.getByRole("group", { name: "Where we are on the trip" });

describe("TripCard", () => {
  it("keeps the hooks the page and its tests find the card by", () => {
    render(<TripCard {...base} />);
    expect(card().tagName).toBe("SECTION");
    expect(card().getAttribute("data-stage")).toBe("during");
    expect(card().getAttribute("data-state")).toBe("stop");
    expect(card().getAttribute("aria-labelledby")).toBe("share-title");
    expect(card().classList.contains("tp-share-hero-in")).toBe(true);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.id).toBe("share-title");
    expect(h1.textContent).toBe("Christmas in Europe 2026");
  });

  it.each([
    [transit, "during", "transit"],
    [before, "before", "before"],
    [after, "after", "after"],
  ])("keeps the share stage in data-stage and the card state in data-state (%#)", (view, stage, state) => {
    render(<TripCard {...base} view={view} />);
    expect(card().getAttribute("data-stage")).toBe(stage);
    expect(card().getAttribute("data-state")).toBe(state);
  });

  it("colours the card from the view's hue token", () => {
    render(<TripCard {...base} />);
    expect(card().style.getPropertyValue("--tc-bg")).toBe("hsl(var(--hue-teal))");
    render(<TripCard {...base} view={before} />);
    const cards = document.querySelectorAll<HTMLElement>("[data-slot='share-hero']");
    expect(cards[1].style.getPropertyValue("--tc-bg")).toBe("hsl(var(--hue-coral))");
  });

  it.each([
    [atStop, "On the road · Day 17 of 36", "19 nights to go"],
    [transit, "On the road · Day 17 of 36", "19 nights to go"],
    [before, "12 days to go", "Leaving Fri 13 Nov"],
    [after, "Home again · 36 days", "All 35 nights done"],
  ])("shows the pill and footer for %#", (view, pill, footer) => {
    render(<TripCard {...base} view={view} />);
    expect(screen.getByText(pill)).toBeTruthy();
    expect(screen.getByText(footer)).toBeTruthy();
  });

  it("splits the dates line into the range and the counts", () => {
    render(<TripCard {...base} />);
    expect(screen.getByText("Fri 13 Nov – Fri 18 Dec")).toBeTruthy();
    expect(screen.getByText("35 nights · 11 stops", { exact: false })).toBeTruthy();
  });

  it("renders an after-trip dates line with no counts", () => {
    render(<TripCard {...base} view={after} dates="Nov – Dec 2026" />);
    expect(screen.getByText("Nov – Dec 2026")).toBeTruthy();
  });

  it("renders the before, here and next slots from the view", () => {
    render(<TripCard {...base} />);
    const g = within(line());
    for (const text of ["Before", "Paris", "4 nights", "London", "Night 2 of 3", "Next", "Aghalee", "from Tue 1 Dec"]) {
      expect(g.getByText(text)).toBeTruthy();
    }
    expect(g.getByRole("img", { name: "You are here" })).toBeTruthy();
  });

  it("leaves the empty side of the line empty before and after the trip", () => {
    const { unmount } = render(<TripCard {...base} view={before} />);
    expect(within(line()).queryByText("Before")).toBeNull();
    expect(line().getAttribute("data-line-start")).toBe("here");
    unmount();
    render(<TripCard {...base} view={after} />);
    expect(within(line()).queryByText("Next")).toBeNull();
    expect(line().getAttribute("data-line-end")).toBe("here");
  });

  it("draws one pip per night with the slept, tonight and ahead styles", () => {
    render(<TripCard {...base} />);
    const pips = within(line()).getByRole("img", { name: "Night 2 of 3" });
    const each = Array.from(pips.children);
    expect(each.map((p) => p.getAttribute("data-pip"))).toEqual(["slept", "tonight", "ahead"]);
    expect(each[0].classList.contains(styles.pipSlept)).toBe(true);
    expect(each[1].classList.contains(styles.pipTonight)).toBe(true);
    expect(each[2].classList.contains(styles.pipAhead)).toBe(true);
  });

  it("labels the pips on a leaving day, when every night is slept", () => {
    const leaving: TripCardView = {
      ...atStop,
      here: { kind: "pin", name: "London", line: "Leaving today", pips: ["slept", "slept", "slept"] },
    };
    render(<TripCard {...base} view={leaving} />);
    expect(within(line()).getByRole("img", { name: "3 of 3 nights slept" })).toBeTruthy();
  });

  it("has no pips element when the view has none", () => {
    render(<TripCard {...base} view={before} />);
    expect(line().querySelector("[data-pip]")).toBeNull();
    expect(within(line()).queryByRole("img", { name: /^Night/ })).toBeNull();
  });

  it("puts the mode badge in place of the pin while in transit", () => {
    render(<TripCard {...base} view={transit} />);
    const g = within(line());
    expect(g.getByRole("img", { name: MODE_LABELS.FLIGHT })).toBeTruthy();
    expect(g.queryByRole("img", { name: "You are here" })).toBeNull();
    expect(g.getByText("On the way to Denpasar")).toBeTruthy();
    expect(g.getByText("Home")).toBeTruthy();
  });

  it("labels a badge with no mode Travelling", () => {
    render(<TripCard {...base} view={{ ...transit, here: { kind: "badge", mode: null, text: "On the way to Aghalee" } }} />);
    expect(within(line()).getByRole("img", { name: "Travelling" })).toBeTruthy();
  });

  it("hides every decorative svg from assistive tech", () => {
    render(<TripCard {...base} view={transit} />);
    for (const svg of Array.from(card().querySelectorAll("svg"))) {
      const labelled = svg.getAttribute("role") === "img" && svg.getAttribute("aria-label");
      expect(labelled || svg.getAttribute("aria-hidden") === "true").toBeTruthy();
    }
  });

  it("links the photo fan to the Journal, first photo eager and the rest lazy", () => {
    render(<TripCard {...base} />);
    const fan = screen.getByRole("link", { name: "Latest Journal photos. Open the Journal" });
    expect(fan.getAttribute("href")).toBe("#journal-heading");
    const imgs = Array.from(fan.querySelectorAll("img"));
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(photos.map((p) => p.src));
    expect(imgs.map((i) => i.getAttribute("alt"))).toEqual(photos.map((p) => p.alt));
    expect(imgs[0].getAttribute("loading")).not.toBe("lazy");
    for (const img of imgs.slice(1)) {
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.getAttribute("decoding")).toBe("async");
    }
    expect(card().querySelector(`.${styles.noFan}`)).toBeNull();
  });

  it("renders no fan at all when there are no photos", () => {
    render(<TripCard {...base} photos={[]} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(card().querySelector("img")).toBeNull();
    expect(card().querySelector(`.${styles.noFan}`)).not.toBeNull();
  });

  it("marks a long place name so it can take smaller type", () => {
    const view: TripCardView = {
      ...atStop,
      before: { kind: "stop", label: "Before", name: "Strasbourg", line: "4 nights", hue: "pink" },
      next: { kind: "stop", label: "Next", name: "Berchtesgaden", line: "from Tue 1 Dec", hue: "lilac" },
    };
    render(<TripCard {...base} view={view} />);
    expect(screen.getByText("Strasbourg").getAttribute("data-long")).toBe("1");
    expect(screen.getByText("Berchtesgaden").getAttribute("data-long")).toBe("2");
  });

  it("leaves a short place name unmarked", () => {
    render(<TripCard {...base} />);
    expect(screen.getByText("Aghalee").hasAttribute("data-long")).toBe(false);
  });

  it("names the travellers", () => {
    render(<TripCard {...base} />);
    const who = card().querySelector("[data-slot='share-travellers']") as HTMLElement;
    expect(within(who).getByText("Cam & Xanthia")).toBeTruthy();
    expect(within(who).getAllByTestId("avatar")).toHaveLength(2);
  });

  it("marks the avatars with the card's hue so a coral card can restyle fallbacks", () => {
    render(<TripCard {...base} view={{ ...atStop, hue: "coral" }} />);
    const avatars = card().querySelector("[data-slot='share-travellers'] [data-hue]") as HTMLElement;
    expect(avatars.getAttribute("data-hue")).toBe("coral");
    expect(within(avatars).getAllByTestId("avatar")).toHaveLength(2);
  });

  it("has no travellers element when the link hides them", () => {
    render(<TripCard {...base} travellers={[]} />);
    expect(card().querySelector("[data-slot='share-travellers']")).toBeNull();
  });

  it("folds contact details into one closed row, only when a traveller has a mobile or travel number", () => {
    const { unmount } = render(<TripCard {...base} />);
    expect(card().querySelector("[data-slot='share-contacts-row']")).toBeNull();
    unmount();
    render(
      <TripCard
        {...base}
        travellers={[traveller("c", "Cam", { mobile: "0400 000 000" }), traveller("x", "Xanthia", { travelNumber: "+44 7700 900000" }), traveller("z", "Zed")]}
      />,
    );
    const row = card().querySelector<HTMLDetailsElement>("[data-slot='share-contacts-row']")!;
    expect(row.tagName).toBe("DETAILS");
    expect(row.open).toBe(false);
    expect(row.querySelector("summary")!.textContent).toBe("Contact Cam & Xanthia");
    const list = row.querySelector("[data-slot='share-contacts']") as HTMLElement;
    expect(list.getAttribute("aria-label")).toBe("Contact details");
    expect(within(list).getByText("Mobile 0400 000 000")).toBeTruthy();
    expect(within(list).getByText("Travel number +44 7700 900000")).toBeTruthy();
  });

  it("opens the contacts row to the numbers", () => {
    render(<TripCard {...base} travellers={[traveller("c", "Cam", { mobile: "0400 000 000" })]} />);
    const row = card().querySelector<HTMLDetailsElement>("[data-slot='share-contacts-row']")!;
    fireEvent.click(within(row).getByText("Contact Cam"));
    expect(row.open).toBe(true);
  });

  it("keeps the contacts row at every stage", () => {
    for (const view of [before, atStop, transit, after]) {
      const { unmount } = render(<TripCard {...base} view={view} travellers={[traveller("c", "Cam", { mobile: "0400 000 000" })]} />);
      expect(card().querySelector("[data-slot='share-contacts-row']")).not.toBeNull();
      unmount();
    }
  });

  describe("the Right now panel (R1)", () => {
    const panel = <div data-testid="panel">Wed 10:00 in Paris</div>;

    it("sits inside the card after the journey line, shown below lg only", () => {
      render(<TripCard {...base} panel={panel} />);
      const slot = card().querySelector("[data-slot='share-hero-panel']") as HTMLElement;
      expect(slot.contains(screen.getByTestId("panel"))).toBe(true);
      expect(slot.className.split(/\s+/)).toContain("lg:hidden");
      const order = (el: Element) => Array.from(card().querySelectorAll("*")).indexOf(el);
      expect(order(slot)).toBeGreaterThan(order(line()));
      expect(card().querySelector(`.${styles.in}`)!.classList.contains(styles.hasPanel)).toBe(true);
    });

    it("is absent without a panel", () => {
      render(<TripCard {...base} />);
      expect(card().querySelector("[data-slot='share-hero-panel']")).toBeNull();
      expect(card().querySelector(`.${styles.in}`)!.classList.contains(styles.hasPanel)).toBe(false);
    });
  });

  describe("the first departure before the trip (R1)", () => {
    it("says First up, the leg and its day and time, under the journey line", () => {
      render(<TripCard {...base} view={before} departure={{ title: "Flight to Denpasar", when: "Fri 4 Dec · 17:50" }} />);
      const block = card().querySelector("[data-slot='share-first-up']") as HTMLElement;
      expect(block.textContent).toBe("First upFlight to DenpasarFri 4 Dec · 17:50");
      const order = (el: Element) => Array.from(card().querySelectorAll("*")).indexOf(el);
      expect(order(block)).toBeGreaterThan(order(line()));
      expect(within(card()).getByText("Leaving Fri 13 Nov")).toBeTruthy();
    });

    it("is absent without a departure", () => {
      render(<TripCard {...base} view={before} />);
      expect(card().querySelector("[data-slot='share-first-up']")).toBeNull();
    });
  });
});

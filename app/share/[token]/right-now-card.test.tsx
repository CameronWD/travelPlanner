import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { RightNowCard, RightNowPanel, type RightNowNext, type RightNowProps } from "./right-now-card";

const base: RightNowProps = {
  clock: { timeZone: "Europe/Paris", initial: "14:20", localDateISO: "2026-12-12", placeName: "Paris", lead: "plain", sleepCue: true },
  place: { kind: "stop", name: "Paris", country: "France", night: 3, nights: 5, dayTitle: "Versailles day", leaving: null, next: { name: "Rome", when: "on Tue" } },
  rows: [
    { key: "a", time: "08:40", title: "RER to Versailles", sub: null, kind: "item", category: "GETTING_AROUND", mode: null },
    { key: "b", time: "09:30", title: "Palace + gardens", sub: null, kind: "item", category: "SIGHTSEEING", mode: null },
  ],
  dayTitle: "Versailles day",
  tonight: "Hôtel Grands Boulevards",
};

describe("RightNowCard (SHARE.md §4)", () => {
  // The time line reads the device clock from mount: pin it to the clock's `initial`.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T13:20:10Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("heads with RIGHT NOW and the time line, then the place and sub line", () => {
    const { container } = render(<RightNowCard {...base} />);
    expect(screen.getByText("Right now")).toBeInTheDocument();
    expect(screen.getByText("Sat 14:20 in Paris")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("Europe/Paris");
    expect(screen.getByRole("heading", { name: "In Paris" })).toBeInTheDocument();
    expect(screen.getByText("France · Night 3 of 5 · then Rome on Tue")).toBeInTheDocument();
  });
  it("a Stop being left today reads that, in place of the night line", () => {
    const { container } = render(<RightNowCard {...base} place={{ ...(base.place as Extract<RightNowProps["place"], { kind: "stop" }>), leaving: "Leaving today" }} />);
    expect(container.textContent).toContain("Leaving today");
    expect(container.textContent).not.toMatch(/Night \d+ of \d+/);
  });
  it("lists today plainly, and tonight's stay without an address", () => {
    const { container } = render(<RightNowCard {...base} />);
    expect(container.querySelector("[data-done]")).toBeNull();
    expect(screen.getByText("RER to Versailles").className).not.toMatch(/tp-strike/);
    expect(screen.getByText("Tonight")).toBeInTheDocument();
    expect(screen.getByText("Hôtel Grands Boulevards")).toBeInTheDocument();
    expect(container.querySelector("[data-slot='right-now']")!.className).toMatch(/\bshadow-hard-5\b/);
  });
  it("lets a long Tonight name wrap instead of clipping it", () => {
    render(<RightNowCard {...base} tonight="Hôtel des Grands Boulevards et du Faubourg Montmartre" />);
    const name = screen.getByText("Hôtel des Grands Boulevards et du Faubourg Montmartre");
    expect(name.className.split(/\s+/)).not.toContain("truncate");
    expect(name.className.split(/\s+/)).toContain("break-words");
  });
  it("links down to today's day, on the line under the rows and on the day title", () => {
    render(<RightNowCard {...base} todayLink={{ href: "#share-day-2026-12-05", label: "All 4 days in Paris" }} />);
    expect(screen.getByRole("link", { name: "All 4 days in Paris ↓" })).toHaveAttribute("href", "#share-day-2026-12-05");
    expect(screen.getByRole("link", { name: "Versailles day" })).toHaveAttribute("href", "#share-day-2026-12-05");
  });
  it("has no link without a todayLink", () => {
    render(<RightNowCard {...base} todayLink={null} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("caps the list at 5 rows and says how many more", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ ...base.rows![1], key: `r${i}`, title: `Thing ${i}` }));
    render(<RightNowCard {...base} rows={rows} />);
    expect(screen.getByText("Thing 4")).toBeInTheDocument();
    expect(screen.queryByText("Thing 5")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
  });
  it("+N more expands the rest, Show less folds them back", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ ...base.rows![1], key: `r${i}`, title: `Thing ${i}` }));
    render(<RightNowCard {...base} rows={rows} />);
    fireEvent.click(screen.getByRole("button", { name: "+2 more for today" }));
    expect(screen.getByText("Thing 6")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show less for today" }));
    expect(screen.queryByText("Thing 5")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
  });
  it("sets +N more and the today link in one footer row, apart, wrapping when they do not fit", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ ...base.rows![1], key: `r${i}`, title: `Thing ${i}` }));
    render(<RightNowCard {...base} rows={rows} todayLink={{ href: "#share-day-2026-12-05", label: "All 4 days in Paris" }} />);
    const foot = document.querySelector('[data-slot="right-now-foot"]')!;
    const tokens = foot.className.split(/\s+/);
    expect(tokens).toEqual(expect.arrayContaining(["flex", "flex-wrap", "justify-between", "gap-x-4", "mt-2"]));
    expect(within(foot as HTMLElement).getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
    expect(within(foot as HTMLElement).getByRole("link", { name: "All 4 days in Paris ↓" })).toBeInTheDocument();
    expect(foot.firstElementChild?.tagName).toBe("BUTTON");
  });
  it("the footer holds the link alone when nothing is hidden, and the button alone without a link", () => {
    const link = { href: "#share-day-2026-12-05", label: "All 4 days in Paris" };
    const { unmount } = render(<RightNowCard {...base} todayLink={link} />);
    let foot = document.querySelector('[data-slot="right-now-foot"]') as HTMLElement;
    expect(within(foot).getByRole("link", { name: "All 4 days in Paris ↓" })).toBeInTheDocument();
    expect(within(foot).queryByRole("button")).toBeNull();
    unmount();
    const rows = Array.from({ length: 7 }, (_, i) => ({ ...base.rows![1], key: `r${i}`, title: `Thing ${i}` }));
    render(<RightNowCard {...base} rows={rows} todayLink={null} />);
    foot = document.querySelector('[data-slot="right-now-foot"]') as HTMLElement;
    expect(within(foot).getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
    expect(within(foot).queryByRole("link")).toBeNull();
  });
  it("has no footer with five or fewer rows and no link", () => {
    render(<RightNowCard {...base} todayLink={null} />);
    expect(document.querySelector('[data-slot="right-now-foot"]')).toBeNull();
  });
  it("renders the weather slot under the place lines, above today's list", () => {
    render(<RightNowCard {...base} weather={<i data-testid="wx" />} />);
    const wx = screen.getByTestId("wx");
    const sub = screen.getByText("France · Night 3 of 5 · then Rome on Tue");
    const row = screen.getByText("RER to Versailles");
    expect(sub.compareDocumentPosition(wx) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(wx.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("renders no weather wrapper without a slot", () => {
    const { container } = render(<RightNowCard {...base} />);
    expect(container.querySelector("[data-testid='wx']")).toBeNull();
  });
  it("+N more is a tap target", () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ ...base.rows![1], key: `r${i}`, title: `Thing ${i}` }));
    render(<RightNowCard {...base} rows={rows} />);
    expect(screen.getByRole("button", { name: "+2 more for today" }).className).toMatch(/\btap-target\b/);
  });
  it("skips the list entirely when daily plans are off", () => {
    render(<RightNowCard {...base} rows={null} />);
    expect(screen.queryByText("RER to Versailles")).not.toBeInTheDocument();
  });
  it("leg in progress: Travelling to …, lands at local time, with the destination's time", () => {
    const clock = { ...base.clock!, placeName: "Rome", timeZone: "Europe/Rome", lead: "time" as const, sleepCue: false };
    render(<RightNowCard {...base} clock={clock} place={{ kind: "leg", toName: "Rome", mode: "FLIGHT", landsAt: "12:15" }} />);
    expect(screen.getByRole("heading", { name: "Travelling to Rome" })).toBeInTheDocument();
    expect(screen.getByText("Flight · lands 12:15 local")).toBeInTheDocument();
    expect(screen.getByText("Rome time 14:20")).toBeInTheDocument();
  });

  it.each(["BUS", "TRAIN", "CAR", "FERRY"])("a %s leg arrives, only a flight lands (P19a)", (mode) => {
    const { container } = render(<RightNowCard {...base} clock={null} place={{ kind: "leg", toName: "Porto", mode, landsAt: "12:45" }} rows={null} tonight={null} />);
    expect(container.textContent).toContain(" · arrives 12:45 local");
    expect(container.textContent).not.toContain("lands");
  });

  it("any leg of a journey home is Travelling home (P17)", () => {
    render(<RightNowCard {...base} clock={null} place={{ kind: "leg", toName: "Doha", toHome: true, mode: "FLIGHT", landsAt: "19:00" }} rows={null} tonight={null} />);
    expect(screen.getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
  });

  it("starts a travel row with its day when it carries one (P17)", () => {
    const rows = [
      { key: "a", time: "21:00", title: "Flight to Brisbane", sub: null, kind: "transport" as const, category: null, mode: "FLIGHT" },
      { key: "b", time: "19:00", title: "Car home", sub: null, kind: "transport" as const, category: null, mode: "CAR", day: "Wed 9 Dec" },
    ];
    render(<RightNowCard {...base} rows={rows} />);
    const divider = screen.getByText("Wed 9 Dec");
    expect(divider.tagName).toBe("P");
    expect(divider.compareDocumentPosition(screen.getByText("Flight to Brisbane")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(divider.compareDocumentPosition(screen.getByText("Car home")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("19:00")).toBeInTheDocument();
    expect(screen.getByText("21:00")).toBeInTheDocument();
    expect(screen.queryByText(/Wed 9 Dec · /)).toBeNull();
  });

  const travel = (i: number, day?: string) => ({ key: `t${i}`, time: `1${i}:00`, title: `Leg ${i}`, sub: null, kind: "transport" as const, category: null, mode: "FLIGHT", ...(day ? { day } : {}) });

  it("a day divider does not count against the row limit or the +N more count (P17)", () => {
    const rows = [travel(0), travel(1, "Wed 9 Dec"), travel(2), travel(3, "Thu 10 Dec"), travel(4), travel(5), travel(6)];
    render(<RightNowCard {...base} rows={rows} />);
    expect(screen.getByText("Leg 4")).toBeInTheDocument();
    expect(screen.queryByText("Leg 5")).toBeNull();
    expect(screen.getByText("Wed 9 Dec")).toBeInTheDocument();
    expect(screen.getByText("Thu 10 Dec")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+2 more for today" })).toBeInTheDocument();
  });

  it("a divider whose row is hidden is hidden too, so none trails before +N more (P17)", () => {
    const rows = [travel(0), travel(1), travel(2), travel(3), travel(4), travel(5, "Thu 10 Dec"), travel(6)];
    render(<RightNowCard {...base} rows={rows} />);
    expect(screen.queryByText("Thu 10 Dec")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+2 more for today" }));
    const divider = screen.getByText("Thu 10 Dec");
    expect(divider.compareDocumentPosition(screen.getByText("Leg 5")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(divider.compareDocumentPosition(screen.getByText("Leg 4")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it.each([
    ["today", "France · Leaving today · then Frankfurt today"],
    ["tomorrow", "France · Leaving today · then Frankfurt tomorrow"],
    ["on Tue", "France · Leaving today · then Frankfurt on Tue"],
  ])("then … %s (P19c)", (when, line) => {
    const stop = { ...(base.place as Extract<RightNowProps["place"], { kind: "stop" }>), leaving: "Leaving today", next: { name: "Frankfurt", when } };
    render(<RightNowCard {...base} place={stop} />);
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it("starts the time line afresh when a refresh moves it to another place", () => {
    const { rerender } = render(<RightNowCard {...base} />);
    rerender(<RightNowCard {...base} clock={{ ...base.clock!, timeZone: "Europe/London", initial: "13:20", placeName: "London" }} />);
    expect(screen.getByText("Sat 13:20 in London")).toBeInTheDocument();
  });

  it("with no clock, renders no time line and keeps the eyebrow", () => {
    const { container } = render(<RightNowCard {...base} clock={null} place={{ kind: "home" }} rows={null} tonight={null} />);
    expect(screen.getByText("Right now")).toBeInTheDocument();
    expect(container.querySelector("time")).toBeNull();
  });

  const sub = (container: HTMLElement) => container.querySelector("[data-slot='right-now-sub']");

  it.each([
    ["leaving, with next", { kind: "leaving", next: { mode: "FLIGHT", toName: "Singapore (SIN)", departs: "15:40" } }, "Leaving today", "Flight to Singapore (SIN) · departs 15:40"],
    ["leaving, next with no name", { kind: "leaving", next: { mode: "TRAIN", toName: null, departs: "07:05" } }, "Leaving today", "Train · departs 07:05"],
    ["leaving, no next", { kind: "leaving", next: null }, "Leaving today", null],
    ["layover, to a Stop", { kind: "layover", toName: "Rome", toHome: false, next: { mode: "FLIGHT", departs: "21:10" } }, "On the way to Rome", "Next flight departs 21:10"],
    ["layover, home", { kind: "layover", toName: null, toHome: true, next: { mode: "FLIGHT", departs: "21:10" } }, "On the way home", "Next flight departs 21:10"],
    ["layover, no name", { kind: "layover", toName: null, toHome: false, next: { mode: "TRAIN", departs: "09:02" } }, "On the way", "Next train departs 09:02"],
    ["layover, no next", { kind: "layover", toName: "Rome", toHome: false, next: null }, "On the way to Rome", null],
    ["home", { kind: "home" }, "Home again", null],
  ] as const)("%s", (_n, place, heading, line) => {
    const { container } = render(<RightNowCard {...base} clock={null} place={place as RightNowProps["place"]} rows={null} tonight={null} />);
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    if (line) expect(sub(container)).toHaveTextContent(new RegExp(`^${line.replace(/[()]/g, "\\$&")}$`));
    else expect(sub(container)).toBeNull();
  });
});

describe("RightNowCard, what is next on desktop (R6)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T13:20:10Z"));
  });
  afterEach(() => vi.useRealTimers());

  const next: RightNowNext & { leg: NonNullable<RightNowNext["leg"]> } = { lead: "Next", name: "Rome", dotClass: "bg-stop-2", when: "From Tue 15 Dec", leg: { mode: "TRAIN", title: "Train to Rome", when: "Tue 15 Dec · 06:55" } };
  const block = () => document.querySelector<HTMLElement>("[data-slot='right-now-next']");

  it("closes the card with the next Stop, when, and the Transport there with its mode icon", () => {
    render(<RightNowCard {...base} next={next} />);
    expect(within(block()!).getByText("Next")).toBeInTheDocument();
    expect(within(block()!).getByText("Rome")).toBeInTheDocument();
    expect(within(block()!).getByText("From Tue 15 Dec")).toBeInTheDocument();
    expect(within(block()!).getByText("Train to Rome · Tue 15 Dec · 06:55")).toBeInTheDocument();
    expect(block()!.querySelector("svg")).not.toBeNull();
    expect(within(block()!).queryByRole("heading")).toBeNull();
  });

  it("sits at the foot of the card, filling the space the card's content leaves, by layout alone", () => {
    render(<RightNowCard {...base} next={next} />);
    const card = document.querySelector<HTMLElement>("[data-slot='right-now']")!;
    expect(card.className.split(/\s+/)).toEqual(expect.arrayContaining(["lg:flex", "lg:flex-col", "lg:h-full"]));
    expect(card.lastElementChild!.className.split(/\s+/)).toContain("lg:mt-auto");
    expect(card.lastElementChild!.contains(block())).toBe(true);
  });

  it("names a Transport with no departure time by its title alone", () => {
    render(<RightNowCard {...base} next={{ ...next, leg: { ...next.leg, when: null } }} />);
    expect(within(block()!).getByText("Train to Rome")).toBeInTheDocument();
  });

  it("names no Transport when there is none to name", () => {
    render(<RightNowCard {...base} next={{ ...next, leg: null }} />);
    expect(within(block()!).getByText("Rome")).toBeInTheDocument();
    expect(block()!.textContent).not.toMatch(/Train|06:55/);
  });

  it("without a next Stop the card is as before", () => {
    render(<RightNowCard {...base} />);
    expect(block()).toBeNull();
    expect(document.querySelector("[data-slot='right-now']")!.className).not.toContain("lg:flex");
  });
});

describe("RightNowPanel (R1)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T13:20:10Z"));
  });
  afterEach(() => vi.useRealTimers());

  const href = "#share-day-2026-12-12";
  const panel = () => document.querySelector<HTMLElement>("[data-slot='right-now-panel']")!;
  const plans = Array.from({ length: 4 }, (_, i) => ({ ...base.rows![1], key: `p${i}`, title: `Plan ${i}` }));
  const at = (text: string) => Array.from(panel().querySelectorAll("*")).findIndex((el) => el.textContent === text);

  it("in a Stop: the time line, weather, the day title with three plans and a link for the rest, then tonight; no headline or night line", () => {
    render(<RightNowPanel {...base} rows={plans} todayHref={href} weather={<i data-testid="wx">weather</i>} />);
    expect(within(panel()).getByText("Right now")).toBeInTheDocument();
    expect(within(panel()).queryByRole("heading")).toBeNull();
    expect(panel().textContent).not.toMatch(/In Paris|Night 3 of 5|then Rome/);
    expect(within(panel()).getByText("Plan 2")).toBeInTheDocument();
    expect(within(panel()).queryByText("Plan 3")).toBeNull();
    expect(within(panel()).getByRole("link", { name: "+1 more today ↓" })).toHaveAttribute("href", href);
    expect(within(panel()).queryByRole("button")).toBeNull();
    const order = ["Sat 14:20 in Paris", "weather", "Versailles day", "Plan 0", "Hôtel Grands Boulevards"].map(at);
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(panel().textContent).toContain("Tonight · Hôtel Grands Boulevards");
  });

  it("three plans or fewer: no more link, the today link as the card has it", () => {
    render(<RightNowPanel {...base} todayHref={href} todayLink={{ href, label: "All 4 days in Paris" }} />);
    expect(within(panel()).queryByText(/more today/)).toBeNull();
    expect(within(panel()).getByRole("link", { name: "All 4 days in Paris ↓" })).toHaveAttribute("href", href);
  });

  it("a Stop being left keeps the leaving line with its departure", () => {
    const stop = { ...(base.place as Extract<RightNowProps["place"], { kind: "stop" }>), leaving: "Leaving today · Train to Rome · departs 10:05" };
    render(<RightNowPanel {...base} place={stop} todayHref={href} />);
    expect(within(panel()).getByText("Leaving today · Train to Rome · departs 10:05")).toBeInTheDocument();
  });

  it("each piece is absent when its dial is off: no plans or day title without daily plans, no tonight without accommodation", () => {
    render(<RightNowPanel {...base} rows={null} dayTitle={null} tonight={null} todayHref={href} />);
    expect(panel().textContent).not.toMatch(/RER to Versailles|Versailles day|Nothing planned|Tonight/);
    expect(within(panel()).getByText("Sat 14:20 in Paris")).toBeInTheDocument();
  });

  it("says nothing is planned on an empty day", () => {
    render(<RightNowPanel {...base} rows={[]} todayHref={href} />);
    expect(within(panel()).getByText("Nothing planned today.")).toBeInTheDocument();
  });

  it("a travel day keeps its heading and its travel rows, with their day divider and fold", () => {
    const legs = [
      { key: "a", time: "21:00", title: "Flight to Brisbane", sub: null, kind: "transport" as const, category: null, mode: "FLIGHT" },
      { key: "b", time: "19:00", title: "Car home", sub: null, kind: "transport" as const, category: null, mode: "CAR", day: "Wed 9 Dec" },
    ];
    render(<RightNowPanel {...base} place={{ kind: "leg", toName: "Brisbane", toHome: true, mode: "FLIGHT", landsAt: "19:00" }} rows={legs} dayTitle={null} tonight={null} todayHref={href} />);
    expect(within(panel()).getByRole("heading", { name: "Travelling home" })).toBeInTheDocument();
    expect(within(panel()).getByText("Flight · lands 19:00 local")).toBeInTheDocument();
    expect(within(panel()).getByText("Wed 9 Dec").tagName).toBe("P");
    expect(within(panel()).getByText("Car home")).toBeInTheDocument();
  });

  it("a bus arrives, only a flight lands", () => {
    render(<RightNowPanel {...base} place={{ kind: "leg", toName: "Frankfurt", mode: "BUS", landsAt: "12:45" }} rows={null} todayHref={href} />);
    expect(within(panel()).getByRole("heading", { name: "Travelling to Frankfurt" })).toBeInTheDocument();
    expect(panel().textContent).toContain("Bus · arrives 12:45 local");
    expect(panel().textContent).not.toContain("lands");
  });

  it("back home with the stage still on, it says Home again rather than leave an empty panel", () => {
    render(<RightNowPanel {...base} clock={null} place={{ kind: "home" }} rows={null} tonight={null} todayHref={href} />);
    expect(within(panel()).getByRole("heading", { name: "Home again" })).toBeInTheDocument();
  });

  it("is not the card: no right-now slot or heading id to collide with the desktop card", () => {
    render(<RightNowPanel {...base} todayHref={href} />);
    expect(document.querySelector("[data-slot='right-now']")).toBeNull();
    expect(document.getElementById("right-now-heading")).toBeNull();
  });
});

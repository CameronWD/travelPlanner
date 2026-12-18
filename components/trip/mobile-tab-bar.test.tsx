import type { Route } from "next";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OPEN_SHARE_EVENT } from "@/components/trip/share-events";
import { OPEN_FEEDBACK_EVENT } from "@/components/feedback/feedback-events";
import { MobileTabBar } from "./mobile-tab-bar";
import { DaysHrefProvider } from "@/components/trip/days-href-context";
import { ShellUserProvider, type ShellUser } from "@/components/shell/shell-user";
import { EMPTY_ADMIN_QUEUE } from "@/lib/admin-queue";
const waiting = vi.hoisted(() => ({ value: { snacks: 0, journalDays: 0 } }));
vi.mock("@/components/trip/waiting/waiting-context", () => ({ useWaiting: () => waiting.value }));
vi.mock("@/lib/usage/client", () => ({ recordUsageAction: vi.fn(), recordUsageMoreRow: vi.fn() }));
const linkPrefetch = vi.hoisted(() => new Map<string, unknown>());
vi.mock("next/link", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/link")>();
  const React = await import("react");
  const Recording = React.forwardRef<HTMLAnchorElement, React.ComponentProps<typeof actual.default>>(function Recording(props, ref) {
    linkPrefetch.set(String(props.href), props.prefetch);
    return <actual.default {...props} ref={ref} />;
  });
  return { ...actual, default: Recording };
});
import { recordUsageAction, recordUsageMoreRow } from "@/lib/usage/client";

// Use a vi.fn() so individual tests can override the return value per-test.
const mockUsePathname = vi.fn(() => "/trips/t1");
const mockUseSearchParams = vi.fn(() => new URLSearchParams());

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => mockUseSearchParams(),
}));

beforeEach(() => {
  waiting.value = { snacks: 0, journalDays: 0 };
  // Reset to a base (non-More) route before each test.
  mockUsePathname.mockReturnValue("/trips/t1");
  mockUseSearchParams.mockReturnValue(new URLSearchParams());
});

describe("MobileTabBar", () => {
  it("pads its bottom by the safe-area inset so it clears the home indicator", () => {
    const { container } = render(<MobileTabBar tripId="t1" />);
    const nav = container.querySelector("nav");
    expect(nav?.className).toContain("env(safe-area-inset-bottom)");
  });

  it("does NOT give the More button its active styling when a primary route is the current pathname", () => {
    // mockUsePathname already returns "/trips/t1" from beforeEach
    const { container } = render(<MobileTabBar tripId="t1" />);
    const buttons = container.querySelectorAll("button");
    const moreButton = Array.from(buttons).find(
      (b) => b.textContent?.trim() === "More",
    );
    expect(moreButton).toBeTruthy();
    // Base route (/trips/t1) is a primary tab, not a More sub-route → inactive
    expect(moreButton?.className).not.toContain("text-on-accent");
    expect(moreButton?.getAttribute("aria-current")).toBeNull();
  });

  it("gives the More button its active styling when a More sub-route is the current pathname", () => {
    mockUsePathname.mockReturnValue("/trips/t1/settings");
    const { container } = render(<MobileTabBar tripId="t1" />);
    const buttons = container.querySelectorAll("button");
    const moreButton = Array.from(buttons).find(
      (b) => b.textContent?.trim() === "More",
    );
    expect(moreButton).toBeTruthy();
    expect(moreButton?.className).toContain("text-on-accent");
    // Not aria-current="page" — the trigger opens a sheet, it isn't a page,
    // and the sheet's own current link already carries aria-current (see
    // "reaches all eight More-only routes" below). The trigger's accessible
    // name carries the "a route behind this trigger is current" signal
    // instead, so it doesn't collide with the sheet link's aria-current.
    expect(moreButton?.getAttribute("aria-current")).toBeNull();
    expect(moreButton?.getAttribute("aria-label")).toBe("More trip sections, Settings selected");
  });

  it("publishes its height via --tp-tab-bar-h so the FAB and toasts can clear it", () => {
    render(<MobileTabBar tripId="t1" />);
    const nav = screen.getByRole("navigation", { name: "Trip sections" });
    expect(nav.className).toContain(
      "h-[calc(var(--tp-tab-bar-h)+env(safe-area-inset-bottom))]",
    );
  });

  // Regression: Home's href (the trip base path) is a prefix of every trip
  // route, and TabBar's pill-index fallback (Math.max(0, -1) === 0) used to
  // mark item 0 — Home — active whenever NOTHING matched, instead of nothing
  // being active. A dated day view and /print are both routes with no
  // TabBar slot at all, so they're exactly where that bug showed up.
  it("marks Days as current on a single day page, and not Home", () => {
    mockUsePathname.mockReturnValue("/trips/t1/day/2026-12-04");
    render(<MobileTabBar tripId="t1" />);
    expect(screen.getByRole("link", { name: "Days" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  // Task 10 extra requirement (a): usePathname() returns the slug URL
  // (ADR 0064) once the shell's trip list knows one — the tab bar must build
  // its own hrefs from that same slug (useTripSlug) so isNavActive's string
  // comparison against the live pathname still lands.
  it("lights Plan on the slug URL, not just the id one", () => {
    const shell: ShellUser = {
      user: { id: "u1", name: "Cam", email: "c@x", image: null },
      isAdmin: false,
      adminQueue: EMPTY_ADMIN_QUEUE,
      trips: [{ id: "t1", slug: "christmas-in-europe-2026", name: "Christmas in Europe", statusLine: "" }],
      lastTrip: null,
    };
    mockUsePathname.mockReturnValue("/trips/christmas-in-europe-2026/plan");
    render(
      <ShellUserProvider value={shell}>
        <MobileTabBar tripId="t1" />
      </ShellUserProvider>,
    );
    const plan = screen.getByRole("link", { name: "Plan" });
    expect(plan).toHaveAttribute("href", "/trips/christmas-in-europe-2026/plan");
    expect(plan).toHaveAttribute("aria-current", "page");
  });

  it("marks nothing as current on an unlisted trip route (print) — Home does not light up", () => {
    mockUsePathname.mockReturnValue("/trips/t1/print");
    const { container } = render(<MobileTabBar tripId="t1" />);
    expect(container.querySelectorAll('[aria-current="page"]').length).toBe(0);
  });

  // These eleven routes have no other mobile entry point (task 2: Calendar
  // joins the sheet as the phone has no Calendar tab of its own).
  it("links Days at the default day from DaysHrefProvider and still lights it on another date (ADR 0063)", () => {
    mockUsePathname.mockReturnValue("/trips/t1/day/2026-12-09");
    render(<DaysHrefProvider href={"/trips/t1/day/2026-12-04" as Route}><MobileTabBar tripId="t1" /></DaysHrefProvider>);
    const days = screen.getByRole("link", { name: "Days" });
    expect(days).toHaveAttribute("href", "/trips/t1/day/2026-12-04");
    expect(days).toHaveAttribute("aria-current", "page");
  });

  it("lists Files, Checklists, Journal and Snacks first while Travelling, then Plan, Money and the rest in order, plus Share", async () => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    await user.click(screen.getByRole("button", { name: "More" }));
    const rows = Array.from(screen.getByRole("dialog").querySelectorAll("a, button"))
      .map((el) => el.textContent)
      .filter((t) => t !== "Close");
    expect(rows).toEqual([
      "Feedback", "Files", "Checklists", "Journal", "Snacks", "Plan", "Money", "Calendar", "Summary", "Reviews", "Wishlist", "Activity", "Settings", "Help", "Share",
    ]);
  });

  it.each([undefined, null] as const)("on the last day (tomorrow %s) Money is not a row in the More sheet", async (tomorrow) => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow={tomorrow} />);
    await user.click(screen.getByRole("button", { name: "More" }));
    const rows = Array.from(screen.getByRole("dialog").querySelectorAll("a, button"))
      .map((el) => el.textContent)
      .filter((t) => t !== "Close");
    expect(rows).toEqual([
      "Feedback", "Files", "Checklists", "Journal", "Snacks", "Plan", "Calendar", "Summary", "Reviews", "Wishlist", "Activity", "Settings", "Help", "Share",
    ]);
  });

  it("while Travelling on the Money route, More is lit and the Money row is current", async () => {
    mockUsePathname.mockReturnValue("/trips/t1/budget");
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    const more = screen.getByRole("button", { name: "More trip sections, Money selected" });
    expect(more.className).toContain("text-on-accent");
    await user.click(more);
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "Money" })).toHaveAttribute("aria-current", "page");
  });

  it("on the last day the Money tab is lit on the Money route", () => {
    mockUsePathname.mockReturnValue("/trips/t1/budget");
    render(<MobileTabBar tripId="t1" phase="travelling" />);
    expect(screen.getByRole("link", { name: "Money" })).toHaveAttribute("aria-current", "page");
  });

  const tabNames = () =>
    Array.from(screen.getByRole("navigation", { name: "Trip sections" }).querySelectorAll("a, button")).map((el) => el.textContent?.trim());

  it("while Travelling the footer is Today, Tomorrow, Days, More, with no Home, Plan or Money tab", () => {
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    expect(tabNames()).toEqual(["Today", "Tomorrow", "Days", "More"]);
    expect(screen.getByRole("link", { name: "Tomorrow" })).toHaveAttribute("href", "/trips/t1/tomorrow");
    expect(screen.getByRole("link", { name: "Today" })).toHaveAttribute("href", "/trips/t1");
  });

  it("lights Tomorrow, and not Days, on the Tomorrow view", () => {
    mockUsePathname.mockReturnValue("/trips/t1/tomorrow");
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    expect(screen.getByRole("link", { name: "Tomorrow" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Days" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Tomorrow" }).className).toContain("text-on-accent");
    expect(screen.getByRole("link", { name: "Today" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Today" }).className).not.toContain("text-on-accent");
  });

  it("lights Days, and not Tomorrow, on tomorrow's Day view", () => {
    mockUsePathname.mockReturnValue("/trips/t1/day/2026-12-17");
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    expect(screen.getByRole("link", { name: "Days" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Tomorrow" })).not.toHaveAttribute("aria-current");
  });

  it("lights Tomorrow on the slug URL too", () => {
    const shell: ShellUser = {
      user: { id: "u1", name: "Cam", email: "c@x", image: null },
      isAdmin: false,
      adminQueue: EMPTY_ADMIN_QUEUE,
      trips: [{ id: "t1", slug: "christmas-in-europe-2026", name: "Christmas in Europe", statusLine: "" }],
      lastTrip: null,
    };
    mockUsePathname.mockReturnValue("/trips/christmas-in-europe-2026/tomorrow");
    render(
      <ShellUserProvider value={shell}>
        <MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />
      </ShellUserProvider>,
    );
    expect(screen.getByRole("link", { name: "Tomorrow" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Days" })).not.toHaveAttribute("aria-current");
  });

  it.each(["2026-12-16", "2026-12-18"])("lights Days, and not Tomorrow, on the Day view of %s", (date) => {
    mockUsePathname.mockReturnValue(`/trips/t1/day/${date}`);
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    expect(screen.getByRole("link", { name: "Days" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Tomorrow" })).not.toHaveAttribute("aria-current");
  });

  it("lights Today on the Trip home while Travelling", () => {
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow="2026-12-17" />);
    expect(screen.getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");
  });

  it.each([undefined, null] as const)("while Travelling with tomorrow %s the footer is Today, Days, Money, More", (tomorrow) => {
    render(<MobileTabBar tripId="t1" phase="travelling" tomorrow={tomorrow} />);
    expect(tabNames()).toEqual(["Today", "Days", "Money", "More"]);
  });

  it.each(["planning", undefined] as const)("in phase %s the footer is still Home, Plan, Days, Money, More, whatever tomorrow is", (phase) => {
    render(<MobileTabBar tripId="t1" phase={phase} tomorrow="2026-12-17" />);
    const nav = screen.getByRole("navigation", { name: "Trip sections" });
    const tabs = Array.from(nav.querySelectorAll("a, button")).map((el) => el.textContent?.trim());
    expect(tabs).toEqual(["Home", "Plan", "Days", "Money", "More"]);
  });

  it("while Travelling on the Plan route, More is the active tab and the Plan row is current", async () => {
    mockUsePathname.mockReturnValue("/trips/t1/plan");
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" phase="travelling" />);
    const more = screen.getByRole("button", { name: "More trip sections, Plan selected" });
    expect(more.className).toContain("text-on-accent");
    await user.click(more);
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "Plan" })).toHaveAttribute("aria-current", "page");
  });

  it("is a dialog named More with Close in its header row and 48px rows", async () => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" phase="travelling" />);
    await user.click(screen.getByRole("button", { name: "More" }));
    const dialog = screen.getByRole("dialog", { name: "More" });
    const close = within(dialog).getByRole("button", { name: "Close" });
    expect(close.parentElement).toContainElement(within(dialog).getByText("More"));
    const group = within(dialog).getByRole("group", { name: "Trip sections" });
    for (const row of [...within(group).getAllByRole("link"), within(group).getByRole("button", { name: "Share" }), within(group).getByRole("button", { name: "Feedback" })]) {
      expect(row.className).toContain("min-h-12");
    }
  });

  it.each(["travelling", "planning", undefined] as const)("puts Feedback first in phase %s; it closes the sheet and opens Feedback", async (phase) => {
    const user = userEvent.setup();
    const opened = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
    render(<MobileTabBar tripId="t1" phase={phase} />);
    await user.click(screen.getByRole("button", { name: "More" }));
    const first = within(screen.getByRole("dialog")).getByRole("group", { name: "Trip sections" }).firstElementChild;
    expect(first).toHaveTextContent("Feedback");
    await user.click(screen.getByRole("button", { name: "Feedback" }));
    window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Feedback hands the More tab button over as the place to return focus to", async () => {
    const user = userEvent.setup();
    let target: HTMLElement | null | undefined;
    const onOpen = (e: Event) => {
      target = (e as CustomEvent<{ returnFocusTo: HTMLElement | null }>).detail.returnFocusTo;
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    render(<MobileTabBar tripId="t1" />);
    const more = screen.getByRole("button", { name: "More" });
    await user.click(more);
    await user.click(screen.getByRole("button", { name: "Feedback" }));
    window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    expect(target).toBe(more);
  });

  it("Share opens the Trip's share chooser and closes the sheet", async () => {
    const user = userEvent.setup();
    const opened = vi.fn();
    window.addEventListener(OPEN_SHARE_EVENT, opened);
    render(<MobileTabBar tripId="t1" phase="travelling" />);
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Share" }));
    window.removeEventListener(OPEN_SHARE_EVENT, opened);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["planning", "final-prep", "past", undefined] as const)("keeps the existing order and no Share in phase %s", async (phase) => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" phase={phase} />);
    await user.click(screen.getByRole("button", { name: "More" }));
    const rows = within(screen.getByRole("dialog")).getAllByRole("link").map((el) => el.textContent);
    expect(rows).toEqual(["Calendar", "Summary", "Reviews", "Wishlist", "Journal", "Snacks", "Checklists", "Files", "Activity", "Settings", "Help"]);
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });

  it("reaches all eleven More-only routes from the sheet", async () => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "More" }));

    const expected = [
      ["Calendar", "/trips/t1/calendar"],
      ["Summary", "/trips/t1/summary"],
      ["Reviews", "/trips/t1/reviews"],
      ["Wishlist", "/trips/t1/wishlist"],
      ["Journal", "/trips/t1/journal"],
      ["Snacks", "/trips/t1/snacks"],
      ["Checklists", "/trips/t1/checklists"],
      ["Files", "/trips/t1/files"],
      ["Activity", "/trips/t1/activity"],
      ["Settings", "/trips/t1/settings"],
      ["Help", "/trips/t1/help"],
    ];
    for (const [label, href] of expected) {
      expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    }
  });

  it("renders Plan and Days on one page (a trip with no dates) without a duplicate-key warning", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<DaysHrefProvider href={"/trips/t1/plan" as Route}><MobileTabBar tripId="t1" /></DaysHrefProvider>);
    expect(screen.getByRole("link", { name: "Plan" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Days" })).toBeTruthy();
    expect(spy.mock.calls.flat().join(" ")).not.toContain("same key");
    spy.mockRestore();
  });
});

describe("MobileTabBar records the More sheet", () => {
  beforeEach(() => {
    vi.mocked(recordUsageAction).mockClear();
    vi.mocked(recordUsageMoreRow).mockClear();
  });

  it("opening More records more-opened, then choosing Wishlist records its row by label", async () => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(recordUsageAction).toHaveBeenCalledTimes(1);
    expect(recordUsageAction).toHaveBeenCalledWith("more-opened");
    await user.click(within(screen.getByRole("dialog")).getByRole("link", { name: "Wishlist" }));
    expect(recordUsageMoreRow).toHaveBeenCalledTimes(1);
    expect(recordUsageMoreRow).toHaveBeenCalledWith("Wishlist");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Share records more-row-chosen share and still opens the chooser", async () => {
    const user = userEvent.setup();
    const opened = vi.fn();
    window.addEventListener(OPEN_SHARE_EVENT, opened);
    render(<MobileTabBar tripId="t1" phase="travelling" />);
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Share" }));
    window.removeEventListener(OPEN_SHARE_EVENT, opened);
    expect(recordUsageAction).toHaveBeenCalledWith("more-row-chosen", "share");
    expect(recordUsageMoreRow).not.toHaveBeenCalled();
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("prefetches its four tabs, the only links that do", () => {
    linkPrefetch.clear();
    render(<MobileTabBar tripId="t1" />);
    for (const name of ["Home", "Plan", "Days", "Money"]) {
      expect(linkPrefetch.get(screen.getByRole("link", { name }).getAttribute("href")!)).toBe("auto");
    }
  });
});

describe("MobileTabBar says what is waiting", () => {
  it("shows no dot and keeps the More name when nothing is waiting", () => {
    render(<MobileTabBar tripId="t1" />);
    expect(screen.queryByTestId("more-waiting-dot")).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
  });

  it("shows a decorative dot and names the waiting in More's accessible name", () => {
    waiting.value = { snacks: 2, journalDays: 0 };
    render(<MobileTabBar tripId="t1" />);
    expect(screen.getByTestId("more-waiting-dot")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("more-waiting-dot").parentElement).toHaveClass("relative", "inline-flex");
    expect(screen.getByRole("button", { name: "More, things waiting on you" })).toBeTruthy();
  });

  it("keeps the selected section in the name when a sheet route is current", () => {
    waiting.value = { snacks: 0, journalDays: 3 };
    mockUsePathname.mockReturnValue("/trips/t1/journal");
    render(<MobileTabBar tripId="t1" />);
    expect(screen.getByRole("button", { name: "More trip sections, Journal selected, things waiting on you" })).toBeTruthy();
  });

  it("counts on the Journal and Snacks rows only", async () => {
    waiting.value = { snacks: 2, journalDays: 3 };
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "More, things waiting on you" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("link", { name: /Journal/ })).toHaveTextContent("Journal3 to catch up");
    expect(dialog.getByRole("link", { name: /Snacks/ })).toHaveTextContent("Snacks2 waiting on you");
    expect(dialog.getByRole("link", { name: "Wishlist" })).toHaveTextContent(/^Wishlist$/);
    expect(dialog.getAllByText(/to catch up|waiting on you/)).toHaveLength(2);
  });

  it("shows no count text on a row at zero", async () => {
    const user = userEvent.setup();
    render(<MobileTabBar tripId="t1" />);
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(within(screen.getByRole("dialog")).queryByText(/to catch up|waiting on you/)).toBeNull();
  });
});

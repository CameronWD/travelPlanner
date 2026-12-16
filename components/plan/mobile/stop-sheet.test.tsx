import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/booking-confirmation", () => ({ setNothingToAttach: vi.fn() }));
import { StopSheet, pickTopDay } from "./stop-sheet";
import { daySlots } from "@/lib/plan/day-density";
import { stopSheetMeta } from "./stop-sheet-meta";
import { PLAN_RANGE_DASH } from "@/lib/plan/plan-model";

const PARIS = { id: "par", name: "Paris", country: "France", timezone: "Europe/Paris", arriveDate: "2026-12-10", departDate: "2026-12-12", nights: null, pinned: false, sortOrder: 1, notes: null, lat: null, lng: null };
const ITEMS = [{ id: "a", bookingStateSet: false, title: "Check in", category: "OTHER", date: "2026-12-10", startTime: "15:00" }, { id: "b", bookingStateSet: false, title: "Louvre", category: "SIGHTSEEING", date: "2026-12-11", startTime: "10:00" }];
const IDEAS = [{ id: "i1", bookingStateSet: false, title: "Musée d'Orsay", category: "SIGHTSEEING" }];
const COVERED = { kind: "covered" as const, name: "Grands Boulevards", totalNights: 2, coveredNights: 2, extra: 0, checkInTime: null };
function renderSheet(p = {}) {
  const props = { open: true, onClose: vi.fn(), stop: PARIS, number: 2, slots: daySlots(PARIS, ITEMS), dayItems: ITEMS, ideas: IDEAS, stay: COVERED,
    accommodationRows: <div>acc row</div>, onAddStay: vi.fn(), onEditItem: vi.fn(), onAddPlan: vi.fn(), onOpenIdea: vi.fn(), onEditDates: vi.fn(), onActions: vi.fn(), ...p };
  return { props, ...render(<StopSheet {...props} />) };
}

describe("StopSheet (PLAN.md §7.2)", () => {
  it("a full-screen dialog titled by the stop, with back and actions buttons", async () => {
    const { props } = renderSheet();
    const dialog = screen.getByRole("dialog", { name: "Paris" });
    expect(dialog.className).toMatch(/inset-0/);
    expect(screen.getByText(`Thu 10${PLAN_RANGE_DASH}Sat 12 Dec · 2 nights`, { exact: false, normalizer: (t) => t })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to the plan" }));
    expect(props.onClose).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Actions for Paris" }));
    expect(props.onActions).toHaveBeenCalled();
  });

  it("Days lists every day with its tag, all items, a + and the free-day copy", async () => {
    const { props } = renderSheet();
    const thu = screen.getByTestId("sheet-day-2026-12-10");
    expect(within(thu).getByText("Arrive")).toBeInTheDocument();
    expect(within(thu).getByText("Check in")).toBeInTheDocument();
    expect(within(screen.getByTestId("sheet-day-2026-12-12")).getByText("Free day. Tap + or pick an idea.")).toBeInTheDocument();
    await userEvent.click(within(thu).getByRole("button", { name: "Add a plan to Thu 10" }));
    expect(props.onAddPlan).toHaveBeenCalledWith("2026-12-10");
    await userEvent.click(screen.getByRole("button", { name: /Louvre/ }));
    expect(props.onEditItem).toHaveBeenCalledWith(ITEMS[1]);
  });

  it("small controls get a 44px hit area", () => {
    renderSheet();
    expect(screen.getByRole("button", { name: "Add a plan to Thu 10" }).className).toContain("tap-target");
  });

  it("tabs: Days · Stay ✓ · Ideas 1; Stay shows the rows and + Add a stay; Ideas rows open the idea", async () => {
    const { props } = renderSheet();
    await userEvent.click(screen.getByRole("radio", { name: /Stay/ }));
    expect(screen.getByText("acc row")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ Add a stay" }));
    expect(props.onAddStay).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "Ideas 1" }));
    const row = screen.getByRole("button", { name: "Open Musée d'Orsay" });
    expect(row.className).toContain("tap-target");
    await userEvent.click(row);
    expect(props.onOpenIdea).toHaveBeenCalledWith(IDEAS[0]);
  });

  it("Stay ! in coral when there is no bed", () => {
    renderSheet({ stay: { ...COVERED, kind: "none", name: null, coveredNights: 0 } });
    expect(screen.getByRole("radio", { name: /Stay/ })).toHaveTextContent("Stay !");
  });

  it("the sticky footer: Edit dates and + Add a plan (presets the top day)", async () => {
    const { props } = renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "Edit dates" }));
    expect(props.onEditDates).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "+ Add a plan" }));
    expect(props.onAddPlan).toHaveBeenCalledWith("2026-12-10");
  });

  it("a rough stop: Rough meta, Days asks for dates, its idea still opens", async () => {
    const rough = { ...PARIS, arriveDate: null, departDate: null, nights: 3 };
    const { props } = renderSheet({ stop: rough, slots: [], stay: null });
    expect(screen.getByText("Rough · ~3 nights")).toBeInTheDocument();
    expect(screen.getByText("Needs dates first")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Give it dates" }));
    expect(props.onEditDates).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "Ideas 1" }));
    expect(screen.getByRole("button", { name: "Open Musée d'Orsay" })).toBeInTheDocument();
  });

  it("the header badge is the shared StopBadge at 44px, in the Stop's own colour", () => {
    renderSheet();
    const badge = within(screen.getByRole("dialog", { name: "Paris" })).getByText("2");
    expect(badge).toHaveClass("grid", "size-11", "shrink-0", "rounded-xl", "border-2", "font-display", "text-title", "font-extrabold", "text-on-accent", "bg-hue-sun");
    expect(badge).not.toHaveClass("size-10");
  });

  it("uses no banned soft classes", () => {
    renderSheet();
    expect(document.body.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });

  it("ADR 0049 rule 3: a Changeover-day plan another Stop owns says which", () => {
    const items = [ITEMS[0], { ...ITEMS[1], date: "2026-12-12", stopId: "lyo" }];
    renderSheet({ dayItems: items, stopNames: new Map([["par", "Paris"], ["lyo", "Lyon"]]) });
    const row = screen.getByRole("button", { name: "10:00 Louvre (Lyon)" });
    expect(within(row).getByText("· Lyon").className).toContain("text-muted-foreground");
    expect(screen.getByRole("button", { name: "15:00 Check in" })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-owner]")).toHaveLength(1);
  });
});

describe("StopSheet Skipped Items", () => {
  it("strikes a Skipped Item's title through and says it is skipped", () => {
    renderSheet({ dayItems: [ITEMS[0], { ...ITEMS[1], skipped: true }] });
    const row = screen.getByRole("button", { name: "10:00 Louvre (skipped)" });
    expect(within(row).getByText("Louvre").className).toContain("line-through");
    expect(within(screen.getByRole("button", { name: "15:00 Check in" })).getByText("Check in").className).not.toContain("line-through");
  });
});

describe("pickTopDay", () => {
  // Scroller top at 120 (below the sheet's header and tabs); 200px day blocks.
  const at = (scrolled: number) =>
    ["d1", "d2", "d3"].map((day, i) => ({ day, bottom: 120 + (i + 1) * 200 - scrolled }));
  it("at the top → day 1", () => expect(pickTopDay(at(0), 120)).toBe("d1"));
  it("scrolled into the middle of day 2 → day 2", () => expect(pickTopDay(at(300), 120)).toBe("d2"));
  it("past the last block → the last day", () => expect(pickTopDay(at(900), 120)).toBe("d3"));
  it("no blocks → undefined", () => expect(pickTopDay([], 120)).toBeUndefined());
});

it("StopSheet presets the day under the scroller's top edge, measured in viewport coordinates", async () => {
  const { props } = renderSheet();
  const scroller = screen.getByTestId("sheet-day-2026-12-10").parentElement!;
  vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue({ top: 120 } as DOMRect);
  const bottoms: Record<string, number> = { "2026-12-10": 60, "2026-12-11": 250, "2026-12-12": 450 };
  for (const [d, bottom] of Object.entries(bottoms)) {
    vi.spyOn(screen.getByTestId(`sheet-day-${d}`), "getBoundingClientRect").mockReturnValue({ bottom } as DOMRect);
  }
  await userEvent.click(screen.getByRole("button", { name: "+ Add a plan" }));
  expect(props.onAddPlan).toHaveBeenCalledWith("2026-12-11");
});

describe("StopSheet nights stepper (spec 2026-10-06 §N)", () => {
  const ROUGH = { ...PARIS, arriveDate: null, departDate: null, nights: 2 };

  it("a Rough Stop shows the dates in full on their own line, and the stepper below steps its nights", async () => {
    const onSetNights = vi.fn();
    renderSheet({ onSetNights, stop: ROUGH, slots: [], dayItems: [] });
    const meta = screen.getByText(stopSheetMeta(ROUGH), { normalizer: (t) => t });
    expect(meta.className).not.toContain("truncate");
    const stepper = screen.getByRole("group", { name: "Nights in Paris" });
    expect(meta.contains(stepper)).toBe(false);
    expect(meta.parentElement).toBe(stepper.parentElement);
    expect(meta.compareDocumentPosition(stepper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Increase Nights in Paris" }));
    expect(onSetNights).toHaveBeenCalledWith(3);
  });

  it("a Scheduled Stop has no stepper", () => {
    renderSheet({ onSetNights: vi.fn() });
    expect(screen.queryByRole("group", { name: "Nights in Paris" })).toBeNull();
  });
});

describe("StopSheet two-row header", () => {
  it("row 1 is back, number, title, actions, centred; the dates sit in a full-width row beneath", () => {
    renderSheet();
    const back = screen.getByRole("button", { name: "Back to the plan" });
    const row1 = back.parentElement!;
    expect(row1.className).toContain("items-center");
    const kids = [...row1.children];
    const title = screen.getByRole("heading", { name: "Paris" });
    const actions = screen.getByRole("button", { name: "Actions for Paris" });
    expect(kids[0]).toBe(back);
    expect(kids[1].textContent).toBe("2");
    expect(kids[2].contains(title)).toBe(true);
    expect(kids[3]).toBe(actions);
    const meta = screen.getByText(stopSheetMeta(PARIS), { normalizer: (t) => t });
    expect(row1.contains(meta)).toBe(false);
    expect(row1.parentElement!.contains(meta)).toBe(true);
  });
});

describe("StopSheet day rows", () => {
  it("Category dots are size-3 with a darker same-hue outline, not the border token", () => {
    renderSheet();
    const dot = within(screen.getByTestId("sheet-day-2026-12-11")).getByRole("button", { name: /Louvre/ }).querySelector("span[aria-hidden]") as HTMLElement;
    expect(dot.className).toContain("size-3");
    expect(dot.className).not.toContain("border-border");
    expect(dot.style.backgroundColor).toBe("hsl(var(--hue-sky))");
    expect(dot.style.borderColor).toBe("var(--dot-ring)");
    expect(dot.style.getPropertyValue("--dot-ring")).toBe("color-mix(in oklab, hsl(var(--hue-sky)) 60%, black)");
    expect(dot.style.borderWidth).toBe("2px");
  });

  it("Any time sits once between the timed and untimed Items, and only then", () => {
    const day = "2026-12-10";
    const mixed = [
      { id: "u", bookingStateSet: false, title: "Wander", category: "OTHER", date: day, startTime: null },
      { id: "t", bookingStateSet: false, title: "Dinner", category: "FOOD", date: day, startTime: "19:00" },
    ];
    const { unmount } = renderSheet({ dayItems: mixed, slots: daySlots(PARIS, mixed) });
    const section = screen.getByTestId(`sheet-day-${day}`);
    expect(within(section).getAllByText("Any time")).toHaveLength(1);
    expect(within(section).getByText("Any time").className.split(/\s+/)).toEqual(
      expect.arrayContaining(["text-label", "text-muted-foreground"]),
    );
    const text = section.textContent!;
    expect(text.indexOf("Dinner")).toBeLessThan(text.indexOf("Any time"));
    expect(text.indexOf("Any time")).toBeLessThan(text.indexOf("Wander"));
    unmount();
    for (const only of [[mixed[0]], [mixed[1]]]) {
      const r = renderSheet({ dayItems: only, slots: daySlots(PARIS, only) });
      expect(screen.queryByText("Any time")).toBeNull();
      r.unmount();
    }
  });
});

describe("StopSheet, a Surprise (CONTEXT.md Surprise)", () => {
  const VIEW = { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: true };

  it("the surprised see the shell on every tab, with no actions, nights, dates or add", async () => {
    renderSheet({ stop: { ...PARIS, surprise: VIEW }, dayItems: [], ideas: [], stay: null, onSetNights: vi.fn() });
    expect(screen.getByRole("dialog", { name: "Paris" })).toBeInTheDocument();
    expect(screen.getByTestId("surprise-shell")).toHaveTextContent("Surprise, planned by Cam");
    expect(screen.queryByTestId("sheet-day-2026-12-10")).toBeNull();
    expect(screen.queryByRole("button", { name: "Actions for Paris" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Nights in Paris" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Nights in Paris/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit dates" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Add a plan" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /Stay/ }));
    expect(screen.getByTestId("surprise-shell")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Add a stay" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /Ideas/ }));
    expect(screen.getByTestId("surprise-shell")).toBeInTheDocument();
  });

  it("the planner sees the whole sheet", () => {
    renderSheet({ stop: { ...PARIS, surprise: { ...VIEW, youAreSurprised: false } } });
    expect(screen.queryByTestId("surprise-shell")).toBeNull();
    expect(screen.getByRole("button", { name: "Actions for Paris" })).toBeInTheDocument();
    expect(screen.getByTestId("sheet-day-2026-12-10")).toBeInTheDocument();
  });

  it("a surprised Item is a plain row titled Surprise with its badge, not a button", () => {
    const placeholder = { id: "s1", bookingStateSet: false, title: "Surprise", category: "OTHER", date: "2026-12-11", startTime: "19:00", surprise: VIEW };
    const { props } = renderSheet({ dayItems: [placeholder] });
    const fri = screen.getByTestId("sheet-day-2026-12-11");
    expect(within(fri).getByRole("img", { name: "Surprise, planned by Cam" })).toBeInTheDocument();
    expect(within(fri).queryByRole("button", { name: /Surprise/ })).toBeNull();
    expect(props.onEditItem).not.toHaveBeenCalled();
  });
});

describe("StopSheet, a file attached", () => {
  it("shows a paperclip named File attached on an attached row, and none on the others", () => {
    renderSheet({ attachedItemIds: new Set(["b"]) });
    const row = screen.getByRole("button", { name: "10:00 Louvre" }).parentElement!;
    expect(row.querySelector("svg.lucide-paperclip")).toHaveAttribute("aria-hidden", "true");
    expect(within(row).getByText("File attached")).toHaveClass("sr-only");
    expect(screen.getAllByText("File attached")).toHaveLength(1);
  });

  it("never shows it on a Surprise placeholder", () => {
    const placeholder = { id: "s1", bookingStateSet: false, title: "Surprise", category: "OTHER", date: "2026-12-11", startTime: "19:00", surprise: { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: true } };
    renderSheet({ dayItems: [placeholder], attachedItemIds: new Set(["s1"]) });
    expect(screen.queryByText("File attached")).toBeNull();
  });
});

describe("StopSheet booking confirmation marker", () => {
  it("never shows the missing-confirmation note on a day row or an idea", async () => {
    renderSheet();
    expect(screen.queryByText("No booking confirmation attached")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Ideas 1" }));
    expect(screen.queryByText("No booking confirmation attached")).toBeNull();
    expect(screen.queryByRole("button", { name: "No file needed" })).toBeNull();
  });
});

describe("StopSheet, busy", () => {
  it("while its Stop's action is in flight it is busy and its actions and dates buttons are off", async () => {
    const { props } = renderSheet({ isPending: true });
    expect(screen.getByRole("dialog", { name: "Paris" })).toHaveAttribute("aria-busy", "true");
    const actions = screen.getByRole("button", { name: "Actions for Paris" });
    expect(actions).toBeDisabled();
    await userEvent.click(actions);
    await userEvent.click(screen.getByRole("button", { name: "Edit dates" }));
    expect(props.onActions).not.toHaveBeenCalled();
    expect(props.onEditDates).not.toHaveBeenCalled();
  });

  it("a rough Stop's Give it dates is off while busy", async () => {
    const { props } = renderSheet({ isPending: true, stop: { ...PARIS, arriveDate: null, departDate: null, nights: 3 }, slots: [] });
    const give = screen.getByRole("button", { name: "Give it dates" });
    expect(give).toBeDisabled();
    await userEvent.click(give);
    expect(props.onEditDates).not.toHaveBeenCalled();
  });

  it("is not busy otherwise", () => {
    renderSheet();
    expect(screen.getByRole("dialog", { name: "Paris" })).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("button", { name: "Actions for Paris" })).toBeEnabled();
  });
});

describe("StopSheet Unplanned tag", () => {
  it("tags an Unplanned plan, not a planned one", () => {
    renderSheet({ dayItems: [{ ...ITEMS[0], unplanned: true }, { ...ITEMS[1], unplanned: false }] });
    expect(within(screen.getByRole("button", { name: "15:00 Check in" })).getByText("Unplanned")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: "10:00 Louvre" })).queryByText("Unplanned")).toBeNull();
    expect(screen.getAllByText("Unplanned")).toHaveLength(1);
  });

  it("still tags a Skipped Unplanned plan", () => {
    renderSheet({ dayItems: [{ ...ITEMS[1], unplanned: true, skipped: true }] });
    expect(screen.getByText("Unplanned")).toBeInTheDocument();
  });

  it("never tags a Surprise placeholder", () => {
    const placeholder = { id: "s1", bookingStateSet: false, title: "Surprise", category: "OTHER", date: "2026-12-11", startTime: "19:00", unplanned: true, surprise: { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: true } };
    renderSheet({ dayItems: [placeholder] });
    expect(screen.queryByText("Unplanned")).toBeNull();
  });
});

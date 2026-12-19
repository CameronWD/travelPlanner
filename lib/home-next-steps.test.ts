import { describe, expect, it } from "vitest";
import type { Route } from "next";
import type { NextStep } from "@/lib/next-steps";
import type { StillToBookRow } from "@/lib/still-to-book";
import type { UpcomingPayment } from "@/lib/money/upcoming-payments";
import type { ReminderItem } from "@/lib/reminder-about";
import { buildHomeNextSteps, HOME_NEXT_STEPS_LIMIT } from "./home-next-steps";

const base = "/trips/t1";
const today = "2026-12-01";
const r = (p: string) => p as Route;

const step = (id: string, over: Partial<NextStep> = {}): NextStep => ({
  id,
  title: id,
  href: r(`${base}/plan`),
  severity: "info",
  source: id.startsWith("nudge-") ? "nudge" : "flag",
  ...over,
});
const stb = (id: string, over: Partial<StillToBookRow> = {}): StillToBookRow => ({
  id,
  kind: "TRANSPORT",
  title: `Train ${id}`,
  subtitle: "Leaves Sat 5 Dec",
  href: r(`${base}/plan`),
  bookBy: null,
  ...over,
});
const pay = (costId: string, daysUntil: number): UpcomingPayment => ({
  costId,
  label: `Pay ${costId}`,
  costMinor: 100,
  currency: "EUR",
  homeMinor: 100,
  homeCurrency: "EUR",
  dueDate: "2026-12-05",
  daysUntil,
});
const rem = (id: string, date: string): ReminderItem => ({
  id,
  title: `Rem ${id}`,
  date,
  notes: null,
  stopId: null,
  stopName: null,
  itemId: null,
  itemTitle: null,
  transportId: null,
  transportLabel: null,
  dismissed: false,
});
const conf = (id: string) => ({ kind: "TRANSPORT", id, label: `Leg ${id}`, href: r(`${base}/plan`) });

const empty = { steps: [], moreFlags: [], stillToBook: [], reminders: [], payments: [], confirmations: [], today, basePath: base };

describe("buildHomeNextSteps", () => {
  it("keeps the Flags behind See all out of the list and the count", () => {
    const out = buildHomeNextSteps({
      ...empty,
      steps: [step("stop-no-accom-s1", { severity: "warning" })],
      moreFlags: [step("missing-connection-a-b")],
    });
    expect(out.all).toHaveLength(1);
    expect(out.total).toBe(1);
    expect(out.more).toHaveLength(1);
    expect(out.more[0]).toMatchObject({ id: "missing-connection-a-b", kind: "flag" });
  });

  it("is empty with nothing at all", () => {
    const out = buildHomeNextSteps(empty);
    expect(out.rows).toEqual([]);
    expect(out.all).toEqual([]);
    expect(out.total).toBe(0);
  });

  it("orders the seven ranks", () => {
    const out = buildHomeNextSteps({
      ...empty,
      steps: [
        step("info-flag", { severity: "info" }),
        step("nudge-packing"),
        step("warn-flag", { severity: "warning" }),
        step("nudge-set-dates"),
        step("book-by-overdue-a"),
        step("still-to-book-b"),
      ],
      stillToBook: [stb("a", { bookBy: "2026-11-20" }), stb("b")],
      reminders: [rem("x", "2026-12-02")],
      payments: [pay("p", 3)],
      confirmations: [conf("c")],
    });
    expect(out.all.map((x) => x.kind)).toEqual([
      "nudge-first",
      "book-overdue",
      "payment",
      "reminder",
      "book",
      "flag",
      "nudge",
      "flag",
      "confirmation",
    ]);
    expect(out.all.map((x) => x.id)).toEqual([
      "nudge-set-dates",
      "book-a",
      "payment-p",
      "reminder-x",
      "book-b",
      "warn-flag",
      "nudge-packing",
      "info-flag",
      "confirmation-TRANSPORT-c",
    ]);
    expect(out.total).toBe(9);
    expect(out.rows.length).toBe(HOME_NEXT_STEPS_LIMIT);
  });

  it("counts a To-book Transport that is both a Flag and a still-to-book row once", () => {
    const out = buildHomeNextSteps({
      ...empty,
      steps: [step("book-by-soon-t9"), step("still-to-book-t9")],
      stillToBook: [stb("t9", { bookBy: "2026-12-03" })],
    });
    expect(out.all.map((x) => x.id)).toEqual(["book-t9"]);
    expect(out.total).toBe(1);
  });

  it("keeps a Flag-only booking thing the still-to-book rows do not carry", () => {
    const out = buildHomeNextSteps({ ...empty, steps: [step("book-by-overdue-z", { title: "Book Z now" })] });
    expect(out.all).toHaveLength(1);
    expect(out.all[0]).toMatchObject({ kind: "book-overdue", title: "Book Z now" });
  });

  it("drops the unbooked-transport and booking-confirmations stand-in nudges", () => {
    const out = buildHomeNextSteps({
      ...empty,
      steps: [step("nudge-unbooked-transport"), step("nudge-booking-confirmations"), step("nudge-packing")],
    });
    expect(out.all.map((x) => x.id)).toEqual(["nudge-packing"]);
  });

  it("includes overdue payments and ones due in 7 days, excludes 8", () => {
    const out = buildHomeNextSteps({ ...empty, payments: [pay("late", -2), pay("seven", 7), pay("eight", 8)] });
    expect(out.all.map((x) => x.id)).toEqual(["payment-late", "payment-seven"]);
  });

  it("includes Reminders dated today or tomorrow, excludes one in three days", () => {
    const out = buildHomeNextSteps({
      ...empty,
      reminders: [rem("t", "2026-12-01"), rem("m", "2026-12-02"), rem("far", "2026-12-04")],
    });
    expect(out.all.map((x) => x.id)).toEqual(["reminder-t", "reminder-m"]);
    expect(out.all[0].reminderId).toBe("t");
  });

  it("groups three overdue things into one row with members, and counts three", () => {
    const out = buildHomeNextSteps({
      ...empty,
      steps: [step("book-by-overdue-a"), step("book-by-overdue-b"), step("book-by-overdue-c")],
      stillToBook: [
        stb("a", { bookBy: "2026-11-01" }),
        stb("b", { bookBy: "2026-11-02" }),
        stb("c", { bookBy: "2026-11-03" }),
      ],
    });
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0].title).toBe("Book 3 overdue things");
    expect(out.rows[0].subtitle).toBe("3 are past their book-by date");
    expect(out.rows[0].members).toHaveLength(3);
    expect(out.rows[0].href).toBeNull();
    expect(out.total).toBe(3);
  });

  it("a Flag step that can be Marked fine keeps what This is fine needs", () => {
    const fine = { flagId: "short-stay-s1", fingerprint: "nights:1", message: "Only 1 night in Lisbon." };
    const out = buildHomeNextSteps({ ...empty, steps: [step("short-stay-s1", { fine }), step("backtrack-s2")] });
    expect(out.all.find((x) => x.id === "short-stay-s1")?.fine).toEqual(fine);
    expect(out.all.find((x) => x.id === "backtrack-s2")?.fine).toBeUndefined();
  });

  it("a warning to check offers no This is fine on Home, even one that can be Marked fine", () => {
    const fine = { flagId: "drive-short-t1", fingerprint: "fp", message: "Drive from Brisbane to Tweed Heads." };
    const out = buildHomeNextSteps({ ...empty, steps: [step("drive-short-t1", { severity: "warning", fine })] });
    expect(out.all.find((x) => x.id === "drive-short-t1")?.fine).toBeUndefined();
  });

  it("never gives two rows the same title: warnings, the rest to tidy up, and overdue bookings apart from the others", () => {
    const out = buildHomeNextSteps({
      ...empty,
      steps: [
        step("w1", { severity: "warning" }), step("w2", { severity: "warning" }), step("w3", { severity: "warning" }),
        step("nudge-packing"), step("i1"), step("i2"), step("i3"),
        step("book-by-overdue-a"), step("book-by-overdue-b"), step("book-by-overdue-c"),
      ],
      stillToBook: [
        stb("a", { bookBy: "2026-11-01" }), stb("b", { bookBy: "2026-11-02" }), stb("c", { bookBy: "2026-11-03" }),
        stb("d"), stb("e"), stb("f"),
      ],
    });
    const titles = out.rows.map((x) => x.title);
    expect(titles).toEqual(["Book 3 overdue things", "Book 3 things", "3 warnings to check", "4 things to tidy up"]);
    expect(new Set(titles).size).toBe(titles.length);
    expect(out.rows[3].members?.map((m) => m.id)).toEqual(["nudge-packing", "i1", "i2", "i3"]);
  });

  it("does not group two of a kind", () => {
    const out = buildHomeNextSteps({ ...empty, payments: [pay("a", 1), pay("b", 2)] });
    expect(out.rows).toHaveLength(2);
    expect(out.rows[0].members).toBeUndefined();
  });

  it("groups confirmations and payments with their titles", () => {
    const out = buildHomeNextSteps({
      ...empty,
      payments: [pay("a", 1), pay("b", 2), pay("c", 3)],
      confirmations: Array.from({ length: 10 }, (_, i) => conf(`c${i}`)),
    });
    expect(out.rows.map((x) => x.title)).toEqual(["3 payments due", "Add 10 booking confirmations"]);
    expect(out.total).toBe(13);
  });
});

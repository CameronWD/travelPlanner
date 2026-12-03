import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { planJournal } from "./journal-plan";

const START = "2027-03-01";
const END = addDays(START, 35);
const place = (d: string) => (d < addDays(START, 10) ? "Lisbon" : "Porto");
const base = { startDate: START, endDate: END, photoCount: 43, placeFor: place };

describe("planJournal", () => {
  it("gives 3 entries in the first three days and 40 in total with unique photos", () => {
    const plan = planJournal(base);
    expect(plan.filter((e) => e.date <= addDays(START, 2))).toHaveLength(3);
    expect(plan).toHaveLength(40);
    const photos = plan.map((e) => e.photo);
    expect(new Set(photos).size).toBe(40);
    expect(Math.min(...photos)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...photos)).toBeLessThanOrEqual(42);
  });

  it("uses both authors, never repeats a (date, author), and stays inside the trip", () => {
    const plan = planJournal(base);
    expect(new Set(plan.map((e) => e.author))).toEqual(new Set([0, 1]));
    expect(new Set(plan.map((e) => `${e.date}/${e.author}`)).size).toBe(plan.length);
    for (const e of plan) {
      expect(e.date >= START && e.date <= END).toBe(true);
    }
  });

  it("has days with two entries and days with none", () => {
    const plan = planJournal(base);
    const perDay = new Map<string, number>();
    for (const e of plan) perDay.set(e.date, (perDay.get(e.date) ?? 0) + 1);
    expect([...perDay.values()].some((n) => n === 2)).toBe(true);
    expect(perDay.size).toBeLessThan(36);
  });

  it("says On the way where placeFor has no place", () => {
    const first = planJournal(base).find((e) => e.date > addDays(START, 5) && e.caption)!;
    const plan = planJournal({ ...base, placeFor: (d) => (d === first.date ? null : place(d)) });
    const same = plan.find((e) => e.date === first.date && e.author === first.author)!;
    expect(same.caption).not.toBe("");
    expect(same.caption).toContain("On the way");
  });

  it("varies captions: about a third empty, the rest one to three lines", () => {
    const plan = planJournal(base);
    const empty = plan.filter((e) => e.caption === "").length;
    expect(empty).toBeGreaterThan(5);
    expect(empty).toBeLessThan(25);
    for (const e of plan.filter((x) => x.caption)) expect(e.caption.split("\n").length).toBeLessThanOrEqual(3);
  });

  it("is deterministic", () => {
    expect(planJournal(base)).toEqual(planJournal(base));
  });

  it("with 5 photos gives 5 entries, 3 in the first three days", () => {
    const plan = planJournal({ ...base, photoCount: 5 });
    expect(plan).toHaveLength(5);
    expect(plan.filter((e) => e.date <= addDays(START, 2))).toHaveLength(3);
  });

  it.each([43, 5])("gives the first three days photos 0, 1, 2 in date order (photoCount %i)", (photoCount) => {
    const plan = planJournal({ ...base, photoCount });
    const first = plan.filter((e) => e.date <= addDays(START, 2)).sort((a, b) => (a.date < b.date ? -1 : 1));
    expect(first.map((e) => e.photo)).toEqual([0, 1, 2]);
  });
});

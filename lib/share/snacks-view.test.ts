import { describe, it, expect } from "vitest";
import { shareSnackViews, shareSnackChips, type ShareSnackRaw } from "./snacks-view";
import { snackHighlights, type StopSpan } from "@/lib/snacks";

const stops: StopSpan[] = [
  { id: "s1", name: "Rome", arriveDate: "2026-12-01", departDate: "2026-12-03", sortOrder: 1 },
  { id: "s2", name: "Florence", arriveDate: "2026-12-03", departDate: "2026-12-05", sortOrder: 2 },
];
const person = (id: string) => ({ id, name: `Name ${id}`, image: null });
const snack = (id: string, date: string, scores: (number | null)[], extra: Partial<ShareSnackRaw> = {}): ShareSnackRaw => ({
  id,
  date,
  name: `Snack ${id}`,
  where: "",
  stopId: null,
  createdAt: `2026-12-0${id.replace(/\D/g, "") || 1}T10:00:00.000Z`,
  photoId: null,
  verdicts: scores.map((score, i) => ({ author: person(`u${i + 1}`), score, comment: `secret ${id}-${i}` })),
  ...extra,
});
const ctx = (memberIds: string[], hiddenStopIds: string[] = []) => ({ token: "tok", memberIds, stops, hiddenStopIds });

describe("shareSnackViews", () => {
  it("leaves out a Snack until every member has answered, so it carries no Verdict, score or comment", () => {
    expect(shareSnackViews([snack("1", "2026-12-01", [9])], ctx(["u1", "u2"]))).toEqual([]);
    expect(shareSnackViews([snack("1", "2026-12-01", [7, 7])], ctx(["u1", "u2", "u3"]))).toEqual([]);
    expect(shareSnackViews([snack("1", "2026-12-01", [])], ctx(["u1"]))).toEqual([]);
  });

  it("includes a Snack once all three have answered", () => {
    const [open] = shareSnackViews([snack("1", "2026-12-01", [7, 7, 8])], ctx(["u1", "u2", "u3"]));
    expect(open.verdicts).toHaveLength(3);
    expect(open.verdicts.every((v) => !v.hidden && !v.mine)).toBe(true);
    expect(open.qualifies).toBe(true);
    expect(open.combined).toBe(7.3);
    expect(open.spread).toBe(1);
    expect(open.myVerdict).toBeNull();
    expect(open.waitingOnMe).toBe(false);
    expect(open.stopOptions).toEqual([]);
    expect(open.addedBy).toBeNull();
  });

  it("returns each Snack's Verdicts in member order", () => {
    const [view] = shareSnackViews([snack("1", "2026-12-01", [7, 8])], ctx(["u2", "u1"]));
    expect(view.verdicts.map((v) => v.author.id)).toEqual(["u2", "u1"]);
  });

  it("counts chips only over included Snacks", () => {
    const views = shareSnackViews(
      [snack("1", "2026-12-01", [7, 7]), snack("2", "2026-12-01", [7])],
      ctx(["u1", "u2"]),
    );
    expect(shareSnackChips(views, stops)).toEqual([{ key: "s1", label: "Rome", count: 1 }]);
  });

  it("counts Didn't have it as given and leaves it out of the combined score", () => {
    const [open] = shareSnackViews([snack("1", "2026-12-01", [7, null])], ctx(["u1", "u2"]));
    expect(open.qualifies).toBe(true);
    expect(open.verdicts.map((v) => !v.hidden && v.score)).toEqual([7, null]);
    expect(open.combined).toBe(7);
    expect(open.spread).toBeNull();
    const [nobody] = shareSnackViews([snack("1", "2026-12-01", [null, null])], ctx(["u1", "u2"]));
    expect(nobody.qualifies).toBe(true);
    expect(nobody.combined).toBeNull();
    expect(nobody.spread).toBeNull();
  });

  it("is never all in with no members", () => {
    expect(shareSnackViews([snack("1", "2026-12-01", [7, 7])], ctx([]))).toEqual([]);
  });

  it("drops a Snack whose stored Stop is hidden even when the day resolves to a visible Stop", () => {
    const views = shareSnackViews([snack("1", "2026-12-01", [5], { stopId: "s2" })], ctx(["u1"], ["s2"]));
    expect(views).toEqual([]);
  });

  it("drops a Snack on a hidden Stop, keeps one on a Changeover day whose chosen Stop is visible", () => {
    const hidden = shareSnackViews([snack("1", "2026-12-01", [5])], ctx(["u1"], ["s1"]));
    expect(hidden).toEqual([]);
    const changeover = shareSnackViews([snack("1", "2026-12-03", [5], { stopId: "s2" })], ctx(["u1"], ["s1"]));
    expect(changeover).toHaveLength(1);
    expect(changeover[0].stop).toEqual({ id: "s2", name: "Florence" });
  });

  it("gives a photo the Share route urls", () => {
    const [view] = shareSnackViews([snack("1", "2026-12-01", [5], { photoId: "a1" })], ctx(["u1"]));
    expect(view.photo).toEqual({ id: "a1", url: "/share/tok/journal-photo/a1", smallUrl: "/share/tok/journal-photo/a1?size=sm" });
  });

  it("feeds snackHighlights with one favourite per member", () => {
    const views = shareSnackViews(
      [snack("1", "2026-12-01", [9, 3, 5]), snack("2", "2026-12-02", [5, 5, 5]), snack("3", "2026-12-03", [2, 8, 6])],
      ctx(["u1", "u2", "u3"]),
    );
    const h = snackHighlights(views);
    expect(h).not.toBeNull();
    expect(h!.best.id).toBe("1");
    expect(h!.worst.id).toBe("2");
    expect(h!.divisive?.id).toBe("3");
    expect(h!.favourites).toHaveLength(3);
  });
});

describe("shareSnackChips", () => {
  it("counts per Stop in sortOrder with On the way last for Gap days", () => {
    const views = shareSnackViews(
      [snack("1", "2026-12-04", [5]), snack("2", "2026-12-01", [5]), snack("3", "2026-12-20", [5]), snack("4", "2026-12-02", [5])],
      ctx(["u1"]),
    );
    expect(views.find((v) => v.id === "3")!.stop).toBeNull();
    expect(shareSnackChips(views, stops)).toEqual([
      { key: "s1", label: "Rome", count: 2 },
      { key: "s2", label: "Florence", count: 1 },
      { key: "on-the-way", label: "On the way", count: 1 },
    ]);
  });

  it("has no chip for a Stop without Snacks or for a missing On the way", () => {
    const views = shareSnackViews([snack("1", "2026-12-04", [5])], ctx(["u1"]));
    expect(shareSnackChips(views, stops)).toEqual([{ key: "s2", label: "Florence", count: 1 }]);
  });
});

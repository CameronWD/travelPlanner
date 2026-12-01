import { describe, it, expect } from "vitest";
import { groupJournalDayByAuthor } from "./journal-authors";

const e = (authorId: string, body = "") => ({ authorId, body });

describe("groupJournalDayByAuthor", () => {
  it("puts the viewer first, then every other author in entry order", () => {
    const slots = groupJournalDayByAuthor({
      entries: [e("them", "their caption"), e("me"), e("third")],
      viewerId: "me",
      includeViewerSlot: false,
    });
    expect(slots.map((s) => [s.authorId, s.isViewer])).toEqual([
      ["me", true],
      ["them", false],
      ["third", false],
    ]);
    expect(slots[0].entry).toEqual(e("me"));
  });

  it("keeps a co-Traveller's entry with no caption", () => {
    const slots = groupJournalDayByAuthor({
      entries: [e("them")],
      viewerId: "me",
      includeViewerSlot: false,
    });
    expect(slots).toEqual([{ authorId: "them", entry: e("them"), isViewer: false }]);
  });

  it("gives the viewer an empty slot when includeViewerSlot is set and they have no entry", () => {
    const slots = groupJournalDayByAuthor({
      entries: [e("them", "x")],
      viewerId: "me",
      includeViewerSlot: true,
    });
    expect(slots.map((s) => s.authorId)).toEqual(["me", "them"]);
    expect(slots[0]).toEqual({ authorId: "me", entry: null, isViewer: true });
  });

  it("has no viewer slot when includeViewerSlot is off and they have no entry", () => {
    const slots = groupJournalDayByAuthor({
      entries: [e("them", "x")],
      viewerId: "me",
      includeViewerSlot: false,
    });
    expect(slots.map((s) => s.authorId)).toEqual(["them"]);
    expect(groupJournalDayByAuthor({ entries: [], viewerId: "me", includeViewerSlot: false })).toEqual([]);
  });

  it("takes entries carrying only an authorId", () => {
    const slots = groupJournalDayByAuthor({
      entries: [{ authorId: "them", photoId: "p1" }],
      viewerId: "me",
      includeViewerSlot: false,
    });
    expect(slots[0].entry).toEqual({ authorId: "them", photoId: "p1" });
  });
});

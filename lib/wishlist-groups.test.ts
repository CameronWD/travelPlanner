import { describe, it, expect } from "vitest";
import { groupIdeasByVotes } from "./wishlist-groups";
import type { VoteLevel } from "@/lib/enum-values";

const idea = (id: string, ...levels: VoteLevel[]) => ({ id, title: id, votes: levels.map((level) => ({ level })) });
const keys = (g: ReturnType<typeof groupIdeasByVotes>) => g.map((x) => x.key);
const ids = (g: ReturnType<typeof groupIdeasByVotes>, key: string) => g.find((x) => x.key === key)?.ideas.map((i) => i.id);

describe("groupIdeasByVotes", () => {
  it("every Traveller voted Must or Keen: you both want this", () => {
    const g = groupIdeasByVotes([idea("a", "MUST", "KEEN")], 2);
    expect(g).toEqual([{ key: "all-want", heading: "You both want this", ideas: [idea("a", "MUST", "KEEN")] }]);
  });

  it("one Must or Keen and the other not in agreement: one of you wants this", () => {
    const g = groupIdeasByVotes([idea("a", "MUST"), idea("b", "KEEN", "MEH")], 2);
    expect(ids(g, "some-want")).toEqual(["a", "b"]);
    expect(keys(g)).toEqual(["some-want"]);
  });

  it("no votes: not voted yet", () => {
    const g = groupIdeasByVotes([idea("a")], 2);
    expect(g).toEqual([{ key: "unvoted", heading: "Not voted yet", ideas: [idea("a")] }]);
  });

  it("every vote Meh: not for us, even when only one of you voted", () => {
    const g = groupIdeasByVotes([idea("a", "MEH"), idea("b", "MEH", "MEH")], 2);
    expect(g).toEqual([{ key: "not-for-us", heading: "Not for us", ideas: [idea("a", "MEH"), idea("b", "MEH", "MEH")] }]);
  });

  it("one Traveller with one Keen vote lands in the first group", () => {
    expect(keys(groupIdeasByVotes([idea("a", "KEEN")], 1))).toEqual(["all-want"]);
  });

  it("groups come back in order, each best voted first, empty ones omitted", () => {
    const g = groupIdeasByVotes(
      [idea("m", "MEH"), idea("u"), idea("s", "KEEN"), idea("w2", "KEEN", "KEEN"), idea("w1", "MUST", "MUST")],
      2,
    );
    expect(keys(g)).toEqual(["all-want", "some-want", "unvoted", "not-for-us"]);
    expect(ids(g, "all-want")).toEqual(["w1", "w2"]);
  });

  it("no ideas returns no groups", () => {
    expect(groupIdeasByVotes([], 2)).toEqual([]);
  });

  it("three Travellers change the first heading", () => {
    const g = groupIdeasByVotes([idea("a", "KEEN", "KEEN", "MUST"), idea("b", "KEEN", "KEEN")], 3);
    expect(g.map((x) => [x.key, x.heading])).toEqual([
      ["all-want", "You all want this"],
      ["some-want", "One of you wants this"],
    ]);
  });
});

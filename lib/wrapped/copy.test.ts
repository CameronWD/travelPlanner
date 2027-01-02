import { describe, expect, it } from "vitest";

import { COPY } from "./copy";

describe("COPY", () => {
  it("joins names", () => {
    expect(COPY.names(["Sam"])).toBe("Sam");
    expect(COPY.names(["Sam", "Alex"])).toBe("Sam & Alex");
    expect(COPY.names(["Sam", "Alex", "Jo"])).toBe("Sam, Alex & Jo");
  });

  it("counts, times and thousands", () => {
    expect(COPY.count(1, "night")).toBe("1 night");
    expect(COPY.count(24, "night")).toBe("24 nights");
    expect(COPY.count(2, "bus")).toBe("2 buses");
    expect(COPY.count(2, "ferry")).toBe("2 ferries");
    expect(COPY.count(1, "Stop")).toBe("1 Stop");
    expect(COPY.times(1)).toBe("once");
    expect(COPY.times(2)).toBe("twice");
    expect(COPY.times(3)).toBe("3 times");
    expect(COPY.thousands(35300)).toBe("35,300");
    expect(COPY.thousands(940)).toBe("940");
    expect(COPY.numbers.km(32600.4)).toBe("32,600 km");
  });

  it("writes the opening line", () => {
    expect(COPY.openingLine(24, 7, "Glühwein")).toBe("24 nights, 7 Stops and one argument about Glühwein.");
    expect(COPY.openingLine(24, 7, null)).toBe("24 nights and 7 Stops.");
  });

  it("writes the route and numbers lines", () => {
    expect(COPY.route.more(6)).toBe("6 more Stops ↓");
    expect(COPY.route.more(1)).toBe("1 more Stop ↓");
    expect(COPY.numbers.earth(0.88)).toBe("88% of the way round the Earth. Mostly sitting down.");
    expect(COPY.numbers.earth(1)).toBe("1.0 times round the Earth. Mostly sitting down.");
    expect(COPY.numbers.earth(1.42)).toBe("1.4 times round the Earth. Mostly sitting down.");
    expect(COPY.numbers.modeLabel("FLIGHT")).toBe("in the air");
    expect(COPY.numbers.modeLabel("OTHER")).toBeNull();
    expect(COPY.numbers.modeUnit("FERRY")).toBe("ferry");
    expect(COPY.numbers.modeUnit("OTHER")).toBeNull();
    expect(COPY.numbers.fromTo("Paris", "Strasbourg")).toBe("Paris → Strasbourg");
  });

  it("writes hours", () => {
    expect(COPY.numbers.hours(40, false)).toBe("40 min");
    expect(COPY.numbers.hours(40, true)).toBe("≈40 min");
    expect(COPY.numbers.hours(59.7, false)).toBe("1 h");
    expect(COPY.numbers.hours(60, false)).toBe("1 h");
    expect(COPY.numbers.hours(2460, false)).toBe("41 h");
    expect(COPY.numbers.hours(2460, true)).toBe("≈41 h");
  });

  it("writes a route leg", () => {
    expect(COPY.route.leg("TRAIN", 460)).toBe("Train · 460 km");
    expect(COPY.route.leg("FLIGHT", 16300)).toBe("Flight · 16,300 km");
  });

  it("writes the same-day foot", () => {
    expect(COPY.sameDay.foot(2)).toBe("The day you both wrote the most.");
    expect(COPY.sameDay.foot(3)).toBe("The day most of you posted.");
  });

  it("writes the joint favourite foot", () => {
    expect(COPY.joint.foot(3, 37, true)).toBe(
      "You gave the same score 3 times in 37 Snacks. This was the best of them.",
    );
    expect(COPY.joint.foot(3, 37, false)).toBe("You gave the same score 3 times in 37 Snacks.");
    expect(COPY.joint.foot(0, 37, false)).toBe("37 Snacks, and you never once gave the same score.");
  });

  it("writes the top cards", () => {
    expect(COPY.top.kicker("Sam", 5)).toBe("Sam’s top 5");
    expect(COPY.top.kicker(null, 3)).toBe("Your top 3");
    expect(COPY.top.headline("Sam", "high", 5)).toBe("Sam liked nearly everything.");
    expect(COPY.top.headline("Alex", "low", 5)).toBe("Alex, harder to please.");
    expect(COPY.top.headline("Sam", "plain", 5)).toBe("Sam’s five best.");
    expect(COPY.top.headline("Sam", "plain", 3)).toBe("Sam’s favourites.");
    expect(COPY.top.headline(null, "plain", 5)).toBe("Your five best.");
    expect(COPY.top.headline(null, "plain", 3)).toBe("Your favourites.");
  });

  it("writes the other scores", () => {
    expect(COPY.top.otherLine([{ name: "Alex", score: 4 }])).toBe("Alex gave it 4");
    expect(COPY.top.otherLine([{ name: "Alex", score: null }])).toBe("Alex skipped it");
    expect(COPY.top.otherLine([{ name: "Alex", score: 8 }, { name: "Jo", score: 4 }])).toBe("Others gave it 8 and 4");
    expect(COPY.top.otherLine([{ name: "Alex", score: null }, { name: "Jo", score: 4 }])).toBe("Others gave it 4");
    expect(COPY.top.otherLine([{ name: "Alex", score: null }, { name: "Jo", score: null }])).toBe("Others skipped it");
    expect(COPY.top.otherLine([])).toBeNull();
  });

  it("writes the top card feet", () => {
    expect(COPY.top.overlap(3, 5, "Sam")).toBe("3 of these made Sam’s top 5. The other 2 are why you argue.");
    expect(COPY.top.overlap(4, 5, "Sam")).toBe("4 of these made Sam’s top 5. The other one is why you argue.");
    expect(COPY.top.overlap(5, 5, "Sam")).toBe("All 5 made Sam’s top 5.");
    expect(COPY.top.overlap(0, 5, "Sam")).toBe("None of these made Sam’s top 5.");
    expect(COPY.top.average("Sam", 7.8)).toBe("Sam’s average: 7.8.");
    expect(COPY.top.average(null, 7)).toBe("Your average: 7.0.");
    expect(COPY.top.apart(0.2)).toBe("Your averages are 0.2 apart.");
  });

  it("writes the bottom, split and ate-best lines", () => {
    expect(COPY.bottom.quote("Alex", "a cinnamon tube of regret")).toBe("Alex: “a cinnamon tube of regret”");
    expect(COPY.bottom.foot("Prague", 2)).toBe("Prague owns 2 of these. Sorry, Prague.");
    expect(COPY.split.foot(5, { gap: 2, name: "Pretzel" })).toBe(
      "5 points apart. The next biggest split was 2, over Pretzel.",
    );
    expect(COPY.split.foot(5, null)).toBe("5 points apart.");
    expect(COPY.ateBest.line(6, 8.7, 2)).toBe("6 Snacks. Average 8.7 from both of you.");
    expect(COPY.ateBest.line(6, 8.7, 1)).toBe("6 Snacks. Average 8.7.");
    expect(COPY.ateBest.line(6, 8.7, 3)).toBe("6 Snacks. Average 8.7 from all of you.");
    expect(COPY.ateBest.tag("Munich", 8.1)).toBe("Munich 8.1");
  });

  it("writes the prompt to wrap the Trip", () => {
    expect(COPY.wrap.stillToFinish).toBe("Still to finish before you wrap it:");
    expect(COPY.wrap.personLine(null, 3, 5)).toBe("You: 3 Journal days and 5 Snacks");
    expect(COPY.wrap.personLine("Alex", 1, 1)).toBe("Alex: 1 Journal day and 1 Snack");
    expect(COPY.wrap.personLine("Alex", 2, 0)).toBe("Alex: 2 Journal days");
    expect(COPY.wrap.personLine(null, 0, 4)).toBe("You: 4 Snacks");
    expect(COPY.wrap.allIn(24, 7)).toBe("Everything’s in. 24 nights and 7 Stops, ready to look back on.");
    expect(COPY.wrap.allIn(1, 1)).toBe("Everything’s in. 1 night and 1 Stop, ready to look back on.");
    expect(COPY.wrap.finishYours).toBe("Finish yours");
    expect(COPY.wrap.asItIs).toBe("Wrap it as it is");
    expect(COPY.wrap.wrapIt).toBe("Wrap it");
    expect(COPY.wrap.family).toBe("Once it’s wrapped, family with a Share link can watch it too.");
  });

  it("writes the last cards, the way in and the sheet", () => {
    expect(COPY.busiest.heading("Friday 11 December", "Munich", 9)).toBe("Friday 11 December, Munich. 9 things.");
    expect(COPY.busiest.heading("Friday 11 December", null, 9)).toBe("Friday 11 December. 9 things.");
    expect(COPY.busiest.more(3)).toBe("+ 3 more");
    expect(COPY.closing.line(2)).toBe("The last photo each of you took.");
    expect(COPY.closing.line(1)).toBe("The last photo you took.");
    expect(COPY.closing.title).toBe("That’s the Trip.");
    expect(COPY.closing.seeAll(41)).toBe("See all 41 Journal photos");
    expect(COPY.closing.counted).toBe("Teepee counts visits to this page.");
    expect(COPY.closing.privacy).toBe("Privacy");
    expect(COPY.journal.headline).toBe("Every photo, start to finish.");
    expect(COPY.journal.headlineSampled).toBe("The Journal, start to finish.");
    expect(COPY.journal.foot(41, 24)).toBe("41 photos over 24 days.");
    expect(COPY.wayIn.line(24, 7)).toBe("24 nights and 7 Stops, looked back on.");
    expect(COPY.sheet.none).toBe("No Share link shows the Journal yet.");
    expect(COPY.sheet.copied).toBe("Link copied");
    expect(COPY.sheet.copyFailed).toBe("Couldn’t copy the link.");
  });
});

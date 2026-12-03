import { describe, it, expect } from "vitest";
import { stopAtProbe } from "./stop-at-probe";

const boxes = [
  { id: "a", top: 100, bottom: 300 },
  { id: "b", top: 300, bottom: 500 },
  { id: "c", top: 540, bottom: 700 },
];

describe("stopAtProbe", () => {
  it("picks the box the probe line falls inside, and only one where two meet", () => {
    expect(stopAtProbe(boxes, 200)).toBe("a");
    expect(stopAtProbe(boxes, 300)).toBe("b");
    expect(stopAtProbe(boxes, 600)).toBe("c");
  });

  it("in a gap between boxes, picks the last one above the probe", () => {
    expect(stopAtProbe(boxes, 520)).toBe("b");
  });

  it("below every box, picks the last", () => {
    expect(stopAtProbe(boxes, 900)).toBe("c");
  });

  it("is null above every box, and for no boxes", () => {
    expect(stopAtProbe(boxes, 50)).toBeNull();
    expect(stopAtProbe([], 200)).toBeNull();
  });
});

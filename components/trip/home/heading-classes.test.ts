import { it, expect } from "vitest";
import { LEAD_HEADLINE } from "./heading-classes";

it("lets a long unbroken lead headline wrap", () => {
  expect(LEAD_HEADLINE).toContain("[overflow-wrap:anywhere]");
});

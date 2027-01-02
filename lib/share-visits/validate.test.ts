import { describe, expect, it } from "vitest";
import { countryFromHeader, parseShareVisit } from "./validate";

const ok = { token: "eu-christmas-ab12cd", page: "share", visitorCode: "3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d", startsVisit: true };

describe("parseShareVisit", () => {
  it("accepts a well-formed record", () => expect(parseShareVisit(ok)).toEqual(ok));
  it("accepts the snack board page", () => expect(parseShareVisit({ ...ok, page: "snacks" })).toEqual({ ...ok, page: "snacks" }));
  it("accepts the Trip wrapped page", () => expect(parseShareVisit({ ...ok, page: "wrapped" })).toEqual({ ...ok, page: "wrapped" }));
  it.each([
    ["an unknown page", { ...ok, page: "plan" }],
    ["a visitor code with a space", { ...ok, visitorCode: "mum and dad 1234567" }],
    ["a visitor code under 16 characters", { ...ok, visitorCode: "abc" }],
    ["a visitor code over 40 characters", { ...ok, visitorCode: "a".repeat(41) }],
    ["a 36-character code that is not a UUID", { ...ok, visitorCode: "a".repeat(36) }],
    ["an uppercase UUID", { ...ok, visitorCode: ok.visitorCode.toUpperCase() }],
    ["an empty token", { ...ok, token: "" }],
    ["a token over 200 characters", { ...ok, token: "a".repeat(201) }],
    ["a non-boolean startsVisit", { ...ok, startsVisit: "yes" }],
    ["a non-object", "share"],
  ])("refuses %s", (_, raw) => expect(parseShareVisit(raw)).toBeNull());
  it("drops any extra field", () => expect(parseShareVisit({ ...ok, note: "hi" })).toEqual(ok));
});

describe("countryFromHeader", () => {
  it("reads a country", () => expect(countryFromHeader("AU")).toBe("AU"));
  it.each([null, "", "au", "AUS", "A1"])("reads %s as no country", (v) => expect(countryFromHeader(v)).toBeNull());
});

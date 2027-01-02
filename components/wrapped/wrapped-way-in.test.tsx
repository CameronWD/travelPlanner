import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);

import { WrappedWayIn } from "./wrapped-way-in";

it("says what was looked back on and links to it", () => {
  render(<WrappedWayIn href="/trips/xmas/wrapped" nights={24} stops={7} />);
  expect(screen.getByRole("heading", { name: "Trip wrapped" })).toBeTruthy();
  expect(screen.getByText("24 nights and 7 Stops, looked back on.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Watch it" }).getAttribute("href")).toBe("/trips/xmas/wrapped");
});

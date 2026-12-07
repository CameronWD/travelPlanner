import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeSkeleton } from "./home-skeleton";

describe("HomeSkeleton", () => {
  it("announces itself as a busy Home", () => {
    render(<HomeSkeleton />);
    const root = screen.getByLabelText("Loading Home");
    expect(root.getAttribute("aria-busy")).toBe("true");
  });

  it("shows day-line, Now/next, two compact and plan blocks", () => {
    render(<HomeSkeleton />);
    expect(screen.getAllByTestId("home-section-skeleton")).toHaveLength(4);
  });
});

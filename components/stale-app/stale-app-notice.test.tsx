import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { markAppStale, resetStaleAppForTests } from "@/lib/stale-app";
import { StaleAppNotice } from "./stale-app-notice";

const updateApp = vi.fn();
vi.mock("@/lib/stale-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stale-app")>()),
  updateApp: () => updateApp(),
}));

beforeEach(() => {
  resetStaleAppForTests();
  updateApp.mockReset();
});

describe("StaleAppNotice", () => {
  it("renders nothing when the app is not out of date", () => {
    const { container } = render(<StaleAppNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says so and updates the app on a tap", async () => {
    render(<StaleAppNotice />);
    act(() => markAppStale());
    expect(screen.getByText("This app is out of date, so nothing can send. Update it and they’ll go.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Update the app" }));
    expect(updateApp).toHaveBeenCalledTimes(1);
  });
});

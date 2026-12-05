import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { sheetMock } = vi.hoisted(() => ({ sheetMock: vi.fn() }));
vi.mock("@/components/snacks/snack-form-sheet", () => ({
  SnackFormSheet: (props: { open: boolean; date: string }) => {
    sheetMock(props);
    return props.open ? <div role="dialog" aria-label="Add a snack">{props.date}</div> : null;
  },
}));

import { TodaysSnacks } from "./todays-snacks";

const STOP_OPTIONS = [{ id: "s1", name: "Lisbon" }];
const base = { tripId: "t1", slug: "europe", date: "2026-12-05", stopOptions: STOP_OPTIONS };

describe("TodaysSnacks", () => {
  it("opens the add sheet for today", async () => {
    render(<TodaysSnacks {...base} waiting={0} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add a snack" }));
    expect(screen.getByRole("dialog", { name: "Add a snack" }).textContent).toBe("2026-12-05");
    expect(sheetMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tripId: "t1",
        open: true,
        date: "2026-12-05",
        dates: ["2026-12-05"],
        stopOptionsByDate: { "2026-12-05": STOP_OPTIONS },
      }),
    );
  });

  it("links to the Snacks page with the number waiting", () => {
    render(<TodaysSnacks {...base} waiting={4} />);
    const link = screen.getByRole("link", { name: "4 waiting on you" });
    expect(link.getAttribute("href")).toBe("/trips/europe/snacks");
  });

  it("shows no waiting link at zero", () => {
    render(<TodaysSnacks {...base} waiting={0} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

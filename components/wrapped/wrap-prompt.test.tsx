import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";

const { wrapTrip, push, toast } = vi.hoisted(() => ({ wrapTrip: vi.fn(), push: vi.fn(), toast: vi.fn() }));

vi.mock("next/link", async () => (await import("@/test/app-link-mock")).nextLinkMock);
vi.mock("@/server/actions/wrapped", () => ({ wrapTrip }));
vi.mock("@/components/navigation/use-app-router", () => ({ useAppRouter: () => ({ push }) }));
vi.mock("@/components/ui/use-toast", () => ({ toast }));

import { WrapPrompt } from "./wrap-prompt";

const YOU = { name: null, journalDays: 3, snacks: 5 };
const ALEX = { name: "Alex", journalDays: 0, snacks: 1 };
const FAMILY = "Once it’s wrapped, family with a Share link can watch it too.";

const show = (waiting: ComponentProps<typeof WrapPrompt>["waiting"]) =>
  render(<WrapPrompt tripId="t1" slug="xmas" nights={24} stops={7} waiting={waiting} />);

beforeEach(() => {
  vi.clearAllMocks();
  wrapTrip.mockResolvedValue({ success: true });
});

describe("WrapPrompt", () => {
  it("lists who has what waiting, and offers to finish yours or wrap it as it is", () => {
    show([YOU, ALEX]);
    expect(screen.getByRole("heading", { name: "Trip wrapped" })).toBeTruthy();
    expect(screen.getByText("Still to finish before you wrap it:")).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "You: 3 Journal days and 5 Snacks",
      "Alex: 1 Snack",
    ]);
    expect(screen.getByRole("link", { name: "Finish yours" }).getAttribute("href")).toBe("/trips/xmas/journal");
    expect(screen.getByRole("button", { name: "Wrap it as it is" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Wrap it" })).toBeNull();
    expect(screen.getByText(FAMILY)).toBeTruthy();
  });

  it("finishes yours on Snacks when no Journal day is waiting", () => {
    show([{ ...YOU, journalDays: 0 }]);
    expect(screen.getByRole("link", { name: "Finish yours" }).getAttribute("href")).toBe("/trips/xmas/snacks");
  });

  it("has nothing of yours to finish when only someone else has something waiting", () => {
    show([ALEX]);
    expect(screen.queryByRole("link", { name: "Finish yours" })).toBeNull();
    expect(screen.getByRole("button", { name: "Wrap it as it is" })).toBeTruthy();
  });

  it("says everything is in when nobody has anything waiting", () => {
    show([]);
    expect(screen.getByText("Everything’s in. 24 nights and 7 Stops, ready to look back on.")).toBeTruthy();
    expect(screen.queryByText("Still to finish before you wrap it:")).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Wrap it"]);
    expect(screen.getByText(FAMILY)).toBeTruthy();
  });

  it.each([
    ["Wrap it", []],
    ["Wrap it as it is", [YOU]],
  ])("%s wraps the Trip, then opens Trip wrapped", async (name, waiting) => {
    let finish!: (result: { success: true }) => void;
    wrapTrip.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show(waiting);
    fireEvent.click(screen.getByRole("button", { name }));
    await waitFor(() => expect(screen.getByRole("button", { name }).getAttribute("aria-busy")).toBe("true"));
    expect(wrapTrip).toHaveBeenCalledWith("t1");
    expect(push).not.toHaveBeenCalled();
    finish({ success: true });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/trips/xmas/wrapped"));
  });

  it("stays put with the reason when it is refused", async () => {
    wrapTrip.mockResolvedValue({ success: false, errors: { _: ["Not yet."] } });
    show([]);
    fireEvent.click(screen.getByRole("button", { name: "Wrap it" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ variant: "destructive", title: "Not yet." }));
    expect(push).not.toHaveBeenCalled();
  });

  it("stays put with a toast when the connection drops", async () => {
    wrapTrip.mockRejectedValue(new Error("network"));
    show([]);
    fireEvent.click(screen.getByRole("button", { name: "Wrap it" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(push).not.toHaveBeenCalled();
  });
});

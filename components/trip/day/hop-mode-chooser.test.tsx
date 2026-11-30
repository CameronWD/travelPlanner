import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setMatchMedia } from "@/test/setup";

const { setHopMode } = vi.hoisted(() => ({ setHopMode: vi.fn() }));
vi.mock("@/server/actions/hop-modes", () => ({ setHopMode }));

import { HopModeChooser } from "./hop-mode-chooser";

const base = { fromItemId: "a", toItemId: "b" };

describe("HopModeChooser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setHopMode.mockResolvedValue({ success: true });
  });

  it("shows the four options and marks the current one", async () => {
    render(<HopModeChooser {...base} mode="WALK" modeSetByHand />);
    await userEvent.click(screen.getByRole("button", { name: /Walk/ }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Automatic", "Walk", "Public transport", "Drive"]);
    expect(items.filter((i) => i.getAttribute("aria-current") === "true").map((i) => i.textContent)).toEqual(["Walk"]);
  });

  it("reads Automatic and marks it when the mode was not set by hand", async () => {
    render(<HopModeChooser {...base} mode="DRIVE" modeSetByHand={false} />);
    await userEvent.click(screen.getByRole("button", { name: /Automatic/ }));
    expect(screen.getByRole("menuitem", { name: "Automatic" })).toHaveAttribute("aria-current", "true");
  });

  it("calls setHopMode with null for Automatic and with the mode for the others", async () => {
    render(<HopModeChooser {...base} mode="WALK" modeSetByHand />);
    await userEvent.click(screen.getByRole("button", { name: /Walk/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Automatic" }));
    expect(setHopMode).toHaveBeenCalledWith("a", "b", null);

    await userEvent.click(screen.getByRole("button", { name: /Walk/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Public transport" }));
    expect(setHopMode).toHaveBeenLastCalledWith("a", "b", "TRANSIT");
  });

  it("the trigger says it is working and is disabled while setHopMode is unresolved", async () => {
    let release!: (v: { success: true }) => void;
    setHopMode.mockReturnValue(new Promise((r) => { release = r; }));
    render(<HopModeChooser {...base} mode="WALK" modeSetByHand />);
    const trigger = screen.getByRole("button", { name: /Walk/ });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("menuitem", { name: "Automatic" }));
    await waitFor(() => expect(trigger).toHaveAttribute("aria-busy", "true"));
    expect(trigger).toBeDisabled();
    await userEvent.click(trigger);
    expect(setHopMode).toHaveBeenCalledTimes(1);
    release({ success: true });
    await waitFor(() => expect(trigger).not.toHaveAttribute("aria-busy"));
  });

  it("with a pill, the trigger is named by the pill's text, then how the hop is travelled", () => {
    render(<HopModeChooser {...base} mode="WALK" modeSetByHand={false} pill="12 min walk from Hotel" />);
    expect(screen.getByRole("button", { name: "12 min walk from Hotel. How this hop is travelled: Automatic" })).toBeInTheDocument();
  });

  it("does not call the action when the current choice is picked again", async () => {
    render(<HopModeChooser {...base} mode="WALK" modeSetByHand />);
    await userEvent.click(screen.getByRole("button", { name: /Walk/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Walk" }));
    expect(setHopMode).not.toHaveBeenCalled();
  });

  describe("on a phone", () => {
    const desktop = window.matchMedia;
    beforeEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));
    afterEach(() => {
      window.matchMedia = desktop;
    });

    it("opens as a sheet, marks the current row, and a pick calls setHopMode", async () => {
      render(<HopModeChooser {...base} mode="WALK" modeSetByHand />);
      await userEvent.click(screen.getByRole("button", { name: /Walk/ }));
      expect(screen.getByRole("dialog", { name: "How you travel this hop" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem")).toBeNull();
      expect(screen.getByRole("button", { name: "Walk" })).toHaveAttribute("aria-current", "true");
      await userEvent.click(screen.getByRole("button", { name: "Drive" }));
      expect(setHopMode).toHaveBeenCalledWith("a", "b", "DRIVE");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });
  });
});

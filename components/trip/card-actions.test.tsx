import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { setMatchMedia } from "@/test/setup";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoreActionsMenu } from "./card-actions";

describe("MoreActionsMenu", () => {
  it("renders a trigger labelled for the subject and reveals its items on open", async () => {
    const onMoveUp = vi.fn();
    const user = userEvent.setup();
    render(
      <MoreActionsMenu
        label="More actions for Paris"
        items={[
          { key: "up", label: "Move up", onSelect: onMoveUp },
          { key: "down", label: "Move down", onSelect: vi.fn(), disabled: true },
        ]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "More actions for Paris" });
    expect(trigger).toBeInTheDocument();
    await user.click(trigger);
    await user.click(await screen.findByRole("menuitem", { name: "Move up" }));
    expect(onMoveUp).toHaveBeenCalledOnce();
  });

  it("renders a size-8 trigger with a coarse-pointer touch expander", () => {
    render(<MoreActionsMenu label="More" items={[{ key: "a", label: "A", onSelect: () => {} }]} />);
    const trigger = screen.getByRole("button", { name: "More" });
    expect(trigger.className).toContain("size-8");
    expect(trigger.className).toContain("pointer-coarse:after:absolute");
  });

  it("disables items flagged disabled", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <MoreActionsMenu
        label="More"
        items={[{ key: "down", label: "Move down", onSelect, disabled: true }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More" }));
    const item = await screen.findByRole("menuitem", { name: "Move down" });
    expect(item).toHaveAttribute("data-disabled");
  });

  it("groups render with a separator between them", async () => {
    render(
      <MoreActionsMenu
        label="More actions for Rome"
        groups={[[{ key: "a", label: "A", onSelect: () => {} }], [{ key: "b", label: "B", onSelect: () => {} }], [{ key: "c", label: "C", onSelect: () => {} }]]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "More actions for Rome" }));
    expect(await screen.findAllByRole("separator")).toHaveLength(2);
  });

  describe("on a phone", () => {
    const desktop = window.matchMedia;
    beforeEach(() => setMatchMedia((q) => q === "(min-width: 640px)"));
    afterEach(() => {
      window.matchMedia = desktop;
    });

    it("opens as a sheet, a pick fires its handler, a disabled row does not, and groups are separated", async () => {
      const onUp = vi.fn();
      const onDown = vi.fn();
      const user = userEvent.setup();
      render(
        <MoreActionsMenu
          label="More actions for Paris"
          groups={[
            [{ key: "up", label: "Move up", onSelect: onUp }, { key: "down", label: "Move down", onSelect: onDown, disabled: true }],
            [{ key: "del", label: "Delete", onSelect: () => {}, destructive: true }],
          ]}
        />,
      );
      await user.click(screen.getByRole("button", { name: "More actions for Paris" }));
      expect(screen.getByRole("dialog", { name: "Card actions" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem")).toBeNull();
      expect(screen.getAllByRole("separator")).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Move down" })).toBeDisabled();
      await user.click(screen.getByRole("button", { name: "Move up" }));
      expect(onUp).toHaveBeenCalledOnce();
      expect(onDown).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });
  });
});

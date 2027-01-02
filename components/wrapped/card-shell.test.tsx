import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { WrappedTone } from "@/lib/wrapped/types";
import { CardShell } from "./card-shell";
import { PhotoTile } from "./parts";
import { WrappedPlayerContext, type WrappedPlayer } from "./player-context";

afterEach(cleanup);

function renderShell(over: Partial<WrappedPlayer> = {}, tone: WrappedTone = "cream") {
  const player: WrappedPlayer = { index: 2, total: 5, readOnly: false, goTo: vi.fn(), close: vi.fn(), ...over };
  const view = render(
    <WrappedPlayerContext.Provider value={player}>
      <CardShell tone={tone} label="The route" tripName="EU Christmas" people={[{ id: "a", name: "Sam", initial: "S" }]}>
        <p>body</p>
      </CardShell>
    </WrappedPlayerContext.Provider>,
  );
  return { player, ...view };
}

describe("CardShell", () => {
  it("shows progress through the shown cards and names the card", () => {
    const { container } = renderShell();
    expect(container.querySelectorAll(".tw-progress i")).toHaveLength(5);
    expect(container.querySelectorAll(".tw-progress i.is-done")).toHaveLength(3);
    expect(screen.getByRole("article")).toHaveAttribute("aria-label", "The route, card 3 of 5");
  });

  it("closes from the close button", () => {
    const { player } = renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Close Trip wrapped" }));
    expect(player.close).toHaveBeenCalledTimes(1);
  });

  it("swaps close for a Read only tag when read only", () => {
    renderShell({ readOnly: true });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Read only")).toBeInTheDocument();
  });

  it("maps the ink tone to the dark class", () => {
    renderShell({}, "ink");
    expect(screen.getByRole("article")).toHaveClass("tw", "tw--dark");
  });
});

describe("PhotoTile", () => {
  it("renders no img without a photo", () => {
    const { container } = render(<PhotoTile polaroid={{ photo: null, tone: "sky", caption: null, alt: "London" }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".ph")).not.toBeNull();
  });
});

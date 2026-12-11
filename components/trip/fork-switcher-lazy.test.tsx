// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/trip/fork-switcher", () => ({
  ForkSwitcher: (props: { tripId: string; forks: { id: string; name: string }[]; phase: string }) => (
    <div data-testid="fork-switcher">{JSON.stringify(props)}</div>
  ),
}));

import { ForkSwitcherLazy } from "./fork-switcher-lazy";

describe("ForkSwitcherLazy", () => {
  it("renders the switcher with the props passed through", async () => {
    const forks = [{ id: "f1", name: "Plan B" }];
    render(<ForkSwitcherLazy tripId="t1" forks={forks} phase="planning" />);
    const el = await screen.findByTestId("fork-switcher");
    expect(JSON.parse(el.textContent ?? "")).toEqual({ tripId: "t1", forks, phase: "planning" });
  });
});

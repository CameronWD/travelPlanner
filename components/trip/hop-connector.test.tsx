import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { markFlagFine, unmarkFlagFine } from "@/server/actions/flag-dismissals";
import { placeHopConnectors, type HopConnectorModel } from "@/lib/hop-connectors";
import { HopConnector } from "./hop-connector";

vi.mock("@/server/actions/flag-dismissals", () => ({
  markFlagFine: vi.fn(async () => ({ success: true })),
  unmarkFlagFine: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/server/actions/hop-modes", () => ({ setHopMode: vi.fn(async () => ({ success: true })) }));

const base: HopConnectorModel = {
  toItemId: "b",
  fromTitle: "Cathedral",
  showFrom: false,
  minutes: 6,
  travel: "walk",
  estimated: false,
  chooser: { fromItemId: "a", toItemId: "b", mode: "WALK", modeSetByHand: false },
  warning: null,
  markedFine: null,
};

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("HopConnector", () => {
  it("reads the travel phrase as a pill", () => {
    render(<HopConnector tripId="t1" model={base} />);
    expect(screen.getByText("6 min walk")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="hop-connector"]')).not.toHaveAttribute("data-warned");
  });

  it("names where it starts when showFrom is set", () => {
    render(<HopConnector tripId="t1" model={{ ...base, showFrom: true }} />);
    expect(screen.getByText("6 min walk from Cathedral")).toBeInTheDocument();
  });

  it("is plain text, with no menu trigger, when there is no chooser", () => {
    render(<HopConnector tripId="t1" model={{ ...base, chooser: null }} />);
    expect(screen.getByText("6 min walk")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the from-side with the title the view carries", () => {
    const model = placeHopConnectors(["a", null, "b"], {
      hops: [{ fromItemId: "a", toItemId: "b", fromTitle: "A surprise", toTitle: "x", minutes: 4, travel: "walk", estimated: false, mode: "WALK", modeSetByHand: false }],
      feasibility: [],
      markedFine: [],
    }).get("b")![0];
    render(<HopConnector tripId="t1" model={model} />);
    expect(screen.getByText("4 min walk from A surprise")).toBeInTheDocument();
  });

  it("a warned connector shows the message and marks it fine", () => {
    const warning = {
      fine: { flagId: "tight-a-b", fingerprint: "fp1", between: { from: "A", to: "B" } },
      severity: "warning",
      message: "Tight between A and B.",
      hop: base.chooser!,
    };
    render(<HopConnector tripId="t1" model={{ ...base, warning }} />);
    expect(document.querySelector('[data-slot="hop-connector"]')).toHaveAttribute("data-warned", "true");
    expect(screen.getByText("Tight between A and B.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /This is fine/ }));
    expect(markFlagFine).toHaveBeenCalledWith("t1", "tight-a-b", "fp1");
  });

  it("a marked-fine connector says who and can be undone", () => {
    render(<HopConnector tripId="t1" model={{ ...base, markedFine: { flagId: "tight-a-b", message: "m", markedByName: "Sam", between: { from: "A", to: "B" } } }} />);
    expect(screen.getByText("6 min walk")).toBeInTheDocument();
    expect(screen.getByText("Marked fine by Sam")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(unmarkFlagFine).toHaveBeenCalledWith("t1", "tight-a-b");
  });

  it("an orphan marked-fine connector shows the line and Undo but no pill", () => {
    render(<HopConnector tripId="t1" model={{ ...base, noHop: true, chooser: null, markedFine: { flagId: "tight-a-b", message: "m", markedByName: "Sam", between: { from: "A", to: "B" } } }} />);
    expect(screen.queryByText(/min walk/)).toBeNull();
    expect(screen.getByText("Marked fine by Sam")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
  });
});

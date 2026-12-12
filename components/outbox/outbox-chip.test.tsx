import { beforeEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { markAppStale, resetStaleAppForTests } from "@/lib/stale-app";
import { OutboxChip, outboxStatusLabel } from "./outbox-chip";

beforeEach(() => resetStaleAppForTests());

describe("OutboxChip", () => {
  it("says what each status means while the app is current", () => {
    expect(outboxStatusLabel("waiting")).toBe("Waiting for signal");
    expect(outboxStatusLabel("sending")).toBe("Sending…");
    expect(outboxStatusLabel("waiting", false)).toBe("Waiting for signal");
  });

  it("says Needs app update for waiting and sending once the app is out of date", () => {
    const { rerender } = render(<OutboxChip status="waiting" />);
    act(() => markAppStale());
    expect(screen.getByText("Needs app update")).toBeInTheDocument();
    rerender(<OutboxChip status="sending" />);
    expect(screen.getByText("Needs app update")).toBeInTheDocument();
  });

  it("still says Couldn't send for a failed item", () => {
    render(<OutboxChip status="failed" />);
    act(() => markAppStale());
    expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    expect(outboxStatusLabel("failed", true)).toBe("Couldn't send");
  });

  it("labels the status through outboxStatusLabel when stale", () => {
    expect(outboxStatusLabel("waiting", true)).toBe("Needs app update");
    expect(outboxStatusLabel("sending", true)).toBe("Needs app update");
  });
});

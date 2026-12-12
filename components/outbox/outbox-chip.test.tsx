import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { markAppStale, resetStaleAppForTests, updateApp } from "@/lib/stale-app";
import { OutboxChip, outboxStatusLabel } from "./outbox-chip";

vi.mock("@/lib/stale-app", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/stale-app")>()),
  updateApp: vi.fn(),
}));

beforeEach(() => {
  resetStaleAppForTests();
  vi.mocked(updateApp).mockClear();
});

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

  describe("when the app is out of date", () => {
    it.each(["waiting", "sending"] as const)("is a button for a %s item that updates the app", async (status) => {
      render(<OutboxChip status={status} />);
      act(() => markAppStale());
      await userEvent.click(screen.getByRole("button", { name: "Needs app update" }));
      expect(updateApp).toHaveBeenCalledTimes(1);
    });

    it("is plain text when asked to be plain", () => {
      render(<OutboxChip status="waiting" plain />);
      act(() => markAppStale());
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByText("Needs app update")).toBeInTheDocument();
    });

    it("is plain text for a failed item", () => {
      render(<OutboxChip status="failed" />);
      act(() => markAppStale());
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    });

    it("does not pass the click to a wrapping element", async () => {
      const onClick = vi.fn();
      render(
        <div onClick={onClick}>
          <OutboxChip status="waiting" />
        </div>,
      );
      act(() => markAppStale());
      await userEvent.click(screen.getByRole("button", { name: "Needs app update" }));
      expect(onClick).not.toHaveBeenCalled();
      expect(updateApp).toHaveBeenCalledTimes(1);
    });
  });

  it("is plain text while the app is current", () => {
    render(<OutboxChip status="waiting" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Waiting for signal")).toBeInTheDocument();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { markAppStale, resetStaleAppForTests, updateApp } from "@/lib/stale-app";
import { OutboxChip, outboxStatusLabel } from "./outbox-chip";

const waiting = { status: "waiting", error: null } as const;
const retrying = { status: "waiting", error: "Load failed" } as const;
const sending = { status: "sending", error: null } as const;
const failed = { status: "failed", error: "x" } as const;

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
    expect(outboxStatusLabel(waiting)).toBe("In queue");
    expect(outboxStatusLabel(retrying)).toBe("Trying again soon");
    expect(outboxStatusLabel(waiting, { online: false })).toBe("Waiting for signal");
    expect(outboxStatusLabel(retrying, { online: false })).toBe("Waiting for signal");
    expect(outboxStatusLabel(retrying, { stale: true, online: false })).toBe("Needs app update");
    expect(outboxStatusLabel(sending, { online: false })).toBe("Sending…");
    expect(outboxStatusLabel(failed, { stale: true })).toBe("Couldn't send");
    expect(outboxStatusLabel({ status: "sent", error: null })).toBeNull();
  });

  it("says Waiting for signal when the phone is offline", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    try {
      render(<OutboxChip item={waiting} />);
      expect(await screen.findByText("Waiting for signal")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
    }
  });

  it("says Needs app update for waiting and sending once the app is out of date", () => {
    const { rerender } = render(<OutboxChip item={waiting} />);
    act(() => markAppStale());
    expect(screen.getByText("Needs app update")).toBeInTheDocument();
    rerender(<OutboxChip item={sending} />);
    expect(screen.getByText("Needs app update")).toBeInTheDocument();
  });

  it("still says Couldn't send for a failed item", () => {
    render(<OutboxChip item={failed} />);
    act(() => markAppStale());
    expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    expect(outboxStatusLabel(failed, { stale: true })).toBe("Couldn't send");
  });

  it("labels the status through outboxStatusLabel when stale", () => {
    expect(outboxStatusLabel(waiting, { stale: true })).toBe("Needs app update");
    expect(outboxStatusLabel(sending, { stale: true })).toBe("Needs app update");
  });

  describe("when the app is out of date", () => {
    it.each(["waiting", "sending"] as const)("is a button for a %s item that updates the app", async (status) => {
      render(<OutboxChip item={{ status, error: null }} />);
      act(() => markAppStale());
      await userEvent.click(screen.getByRole("button", { name: "Needs app update" }));
      expect(updateApp).toHaveBeenCalledTimes(1);
    });

    it("is plain text when asked to be plain", () => {
      render(<OutboxChip item={waiting} plain />);
      act(() => markAppStale());
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByText("Needs app update")).toBeInTheDocument();
    });

    it("is plain text for a failed item", () => {
      render(<OutboxChip item={failed} />);
      act(() => markAppStale());
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByText("Couldn't send")).toBeInTheDocument();
    });

    it("does not pass the click to a wrapping element", async () => {
      const onClick = vi.fn();
      render(
        <div onClick={onClick}>
          <OutboxChip item={waiting} />
        </div>,
      );
      act(() => markAppStale());
      await userEvent.click(screen.getByRole("button", { name: "Needs app update" }));
      expect(onClick).not.toHaveBeenCalled();
      expect(updateApp).toHaveBeenCalledTimes(1);
    });
  });

  it("is plain text while the app is current", () => {
    render(<OutboxChip item={waiting} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("In queue")).toBeInTheDocument();
  });
});

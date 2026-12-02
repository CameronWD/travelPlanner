import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import type { Route } from "next";
import { OfflineLine } from "./offline-line";
import { OFFLINE_LINE_STALE_MS } from "@/lib/offline";
import { beginWarm, finishWarm, getStatus, resetOfflineStatus } from "@/lib/offline-status";

const HREF = "/trips/t/settings#offline" as Route;

function stubServiceWorker(hasController: boolean) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      controller: hasController ? { postMessage: vi.fn() } : null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
}

describe("OfflineLine", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetOfflineStatus();
    stubServiceWorker(true);
  });
  afterEach(() => {
    window.localStorage.clear();
    resetOfflineStatus();
    vi.restoreAllMocks();
  });

  it("renders nothing before hydration", () => {
    expect(renderToString(<OfflineLine tripId="t" settingsHref={HREF} />)).toBe("");
  });

  it("says Saving for offline… while a warm runs", () => {
    beginWarm("t");
    render(<OfflineLine tripId="t" settingsHref={HREF} />);
    expect(screen.getByText("Saving for offline…")).toBeInTheDocument();
  });

  it("links to Settings when saved within the threshold", () => {
    finishWarm("t", { total: 3, saved: 3, pagesFailed: 0 }, Date.now() - 2 * 60 * 60 * 1000);
    render(<OfflineLine tripId="t" settingsHref={HREF} />);
    const link = screen.getByRole("link", { name: "Saved for offline · 2h ago" });
    expect(link).toHaveAttribute("href", HREF);
    expect(screen.queryByRole("button", { name: "Save now" })).toBeNull();
  });

  it("offers Save now when never saved", async () => {
    render(<OfflineLine tripId="t" settingsHref={HREF} />);
    expect(screen.getByText(/Not saved for offline yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save now" }));
    expect(getStatus("t").requestId).toBe(1);
  });

  it("offers Save now beside the time when the save is older than the threshold", async () => {
    finishWarm("t", { total: 3, saved: 3, pagesFailed: 0 }, Date.now() - OFFLINE_LINE_STALE_MS - 60_000);
    render(<OfflineLine tripId="t" settingsHref={HREF} />);
    expect(screen.getByText(/Saved for offline 1d ago/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save now" }));
    expect(getStatus("t").requestId).toBe(1);
  });

  it("disables Save now without a controlling service worker", () => {
    stubServiceWorker(false);
    render(<OfflineLine tripId="t" settingsHref={HREF} />);
    expect(screen.getByRole("button", { name: "Save now" })).toBeDisabled();
  });

  it("disables Save now while the browser is offline, and enables it when the signal is back", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<OfflineLine tripId="t" settingsHref={HREF} />);
    expect(screen.getByRole("button", { name: "Save now" })).toBeDisabled();
    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("button", { name: "Save now" })).toBeEnabled();
  });

  describe("compact (the phone Today view's day line)", () => {
    it("says Saving… while a warm runs", () => {
      beginWarm("t");
      render(<OfflineLine tripId="t" settingsHref={HREF} variant="compact" />);
      expect(screen.getByRole("status")).toHaveTextContent("Saving…");
    });

    it("links ✓ Saved to Settings when saved within the threshold", () => {
      finishWarm("t", { total: 3, saved: 3, pagesFailed: 0 }, Date.now() - 2 * 60 * 60 * 1000);
      render(<OfflineLine tripId="t" settingsHref={HREF} variant="compact" />);
      const link = screen.getByRole("link", { name: "Saved for offline" });
      expect(link).toHaveAttribute("href", HREF);
      expect(link).toHaveTextContent("✓ Saved");
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("offers Save for offline when never saved", async () => {
      render(<OfflineLine tripId="t" settingsHref={HREF} variant="compact" />);
      expect(screen.queryByText(/Not saved for offline yet/)).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Save for offline" }));
      expect(getStatus("t").requestId).toBe(1);
    });

    it("offers Save for offline again when the save is older than the threshold", async () => {
      finishWarm("t", { total: 3, saved: 3, pagesFailed: 0 }, Date.now() - OFFLINE_LINE_STALE_MS - 60_000);
      render(<OfflineLine tripId="t" settingsHref={HREF} variant="compact" />);
      await userEvent.click(screen.getByRole("button", { name: "Save for offline" }));
      expect(getStatus("t").requestId).toBe(1);
    });

    it("disables Save for offline while the browser is offline", () => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      render(<OfflineLine tripId="t" settingsHref={HREF} variant="compact" />);
      expect(screen.getByRole("button", { name: "Save for offline" })).toBeDisabled();
    });
  });
});

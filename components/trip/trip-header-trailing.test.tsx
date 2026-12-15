import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const shell = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));
vi.mock("@/lib/trip-shell-reads", () => ({
  readTripShell: vi.fn(async () => shell.current),
  readUnreadActivityCount: vi.fn(async () => 2),
  readRecentActivity: vi.fn(async () => []),
}));
vi.mock("@/components/trip/share-chooser", () => ({ ShareTripButton: () => <button aria-label="Share" /> }));
vi.mock("@/components/trip/notification-bell", () => ({
  NotificationBell: ({ unreadCount }: { unreadCount: number }) => <div data-testid="bell" data-unread={unreadCount} />,
}));
vi.mock("@/components/shell/trip-switcher", () => ({
  TripSwitcherFromContext: ({ variant }: { variant: string }) => <div data-testid={`switcher-${variant}`} />,
}));

import { TripHeaderTrailing } from "./trip-header-trailing";

const TRIP = { id: "t1", name: "EU", startDate: "2026-12-04", endDate: "2027-01-08", homeCurrency: "AUD", members: [], stops: [] };

beforeEach(() => {
  vi.clearAllMocks();
  shell.current = TRIP;
});

async function renderIt() {
  const el = await TripHeaderTrailing({ tripId: "t1", slug: "eu" });
  if (el) render(el);
  return el;
}

describe("TripHeaderTrailing", () => {
  it("renders the switcher pill (768–1279 only) and the bell", async () => {
    await renderIt();
    const pill = screen.getByTestId("switcher-pill").parentElement!;
    for (const c of ["hidden", "md:flex", "xl:hidden"]) expect(pill.className.split(/\s+/)).toContain(c);
    expect(screen.getByTestId("bell")).toHaveAttribute("data-unread", "2");
  });

  it("renders nothing for a missing trip", async () => {
    shell.current = null;
    expect(await renderIt()).toBeNull();
  });
});

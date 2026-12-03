import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/actions/activity", () => ({ markAllRead: vi.fn() }));
vi.mock("@/components/trip/use-trip-href", () => ({ useTripHref: () => (path: string) => `/trips/t1${path}` }));

import { NotificationBell } from "@/components/trip/notification-bell";
import { TopBarBell } from "@/components/trip/day/top-bar-bell";

afterEach(() => {
  cleanup();
  document.getElementById("top-bar-trip-slot")?.remove();
});

function addSlot() {
  const slot = document.createElement("div");
  slot.id = "top-bar-trip-slot";
  document.body.appendChild(slot);
  return slot;
}

describe("TopBarBell", () => {
  it("renders the bell inside the top bar's trip slot", () => {
    const slot = addSlot();
    render(<TopBarBell tripId="t1" unreadCount={3} recent={[]} />);
    const bell = screen.getByRole("button", { name: "Notifications, 3 unread" });
    expect(slot).toContainElement(bell);
  });
  it("draws the bell as a 36px circle with no hard shadow and no press travel", () => {
    addSlot();
    render(<TopBarBell tripId="t1" unreadCount={3} recent={[]} />);
    const tokens = screen.getByRole("button", { name: /Notifications/ }).className.split(/\s+/);
    expect(tokens).toEqual(expect.arrayContaining(["size-9", "rounded-full", "border-2", "border-border", "bg-card", "text-foreground"]));
    for (const gone of ["size-11", "shadow-hard-1", "pressable", "rounded-md", "data-[state=open]:shadow-pressed"]) expect(tokens).not.toContain(gone);
  });
  it("keeps a 44px tap area around the circle", () => {
    addSlot();
    render(<TopBarBell tripId="t1" unreadCount={0} recent={[]} />);
    const tokens = screen.getByRole("button", { name: "Notifications" }).className.split(/\s+/);
    expect(tokens).toEqual(expect.arrayContaining(["relative", "after:absolute", "after:-inset-1", "after:content-['']"]));
  });
  it("a plain NotificationBell keeps its 44px island look", () => {
    render(<NotificationBell tripId="t1" unreadCount={0} recent={[]} />);
    const tokens = screen.getByRole("button", { name: "Notifications" }).className.split(/\s+/);
    expect(tokens).toEqual(expect.arrayContaining(["size-11", "shadow-hard-1", "pressable", "rounded-md"]));
    expect(tokens).not.toContain("size-9");
  });
  it("renders no bell when there is no slot", () => {
    render(<TopBarBell tripId="t1" unreadCount={3} recent={[]} />);
    expect(screen.queryByRole("button", { name: "Notifications" })).toBeNull();
  });
  it("removes the bell when it unmounts", () => {
    const slot = addSlot();
    const { unmount } = render(<TopBarBell tripId="t1" unreadCount={0} recent={[]} />);
    expect(slot.children).toHaveLength(1);
    unmount();
    expect(slot.children).toHaveLength(0);
  });
});

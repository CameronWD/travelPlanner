import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationBell, type RecentActivity } from "./notification-bell";
import { resetUnreadStoreForTests } from "./unread-store";

vi.mock("@/server/actions/activity", () => ({
  markAllRead: vi.fn().mockResolvedValue({ success: true, readAt: new Date().toISOString() }),
}));

import { markAllRead } from "@/server/actions/activity";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

const baseActivity: RecentActivity = {
  id: "act-1",
  verb: "CREATED",
  entityType: "STOP",
  entityLabel: "Paris",
  changes: null,
  createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2h ago
  actor: { id: "u-alice", name: "Alice", image: null },
};

describe("NotificationBell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetUnreadStoreForTests();
  });

  it("clears every bell mounted for the Trip without refreshing the page", async () => {
    const user = userEvent.setup();
    render(
      <>
        <NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />
        <NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />
      </>,
    );
    const [first] = screen.getAllByRole("button", { name: /Notifications/ });
    await user.click(first);
    await user.click(await screen.findByRole("button", { name: "Mark all read" }));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Notifications", hidden: true })).toHaveLength(2),
    );
    expect(screen.queryByRole("button", { name: /unread/i, hidden: true })).toBeNull();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("leaves every bell's dot when the mark fails", async () => {
    vi.mocked(markAllRead).mockResolvedValueOnce({ success: false, errors: {} });
    const user = userEvent.setup();
    render(
      <>
        <NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />
        <NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />
      </>,
    );
    await user.click(screen.getAllByRole("button", { name: /Notifications/ })[0]);
    await user.click(await screen.findByRole("button", { name: "Mark all read" }));
    await screen.findByText("Couldn't mark as read. Try again.");
    expect(screen.getAllByRole("button", { name: "Notifications, 3 unread", hidden: true })).toHaveLength(2);
  });

  it("labels the trigger with the unread count", () => {
    render(<NotificationBell tripId="t" unreadCount={3} recent={[]} />);
    expect(screen.getByRole("button", { name: /3 unread/i })).toBeInTheDocument();
  });

  it("shows no count badge when nothing is unread", () => {
    render(<NotificationBell tripId="t" unreadCount={0} recent={[]} />);
    expect(screen.queryByText("0")).toBeNull();
  });

  it("shows unread badge when unreadCount > 0", () => {
    render(
      <NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />,
    );
    // Badge is a span with aria-hidden; find all aria-hidden spans and pick the one with a number
    const badgeSpans = Array.from(
      document.querySelectorAll('span[aria-hidden="true"]'),
    ).filter((el) => /\d|9\+/.test(el.textContent ?? ""));
    expect(badgeSpans).toHaveLength(1);
    expect(badgeSpans[0].textContent).toBe("3");
  });

  it("caps badge display at '9+' for large counts", () => {
    render(
      <NotificationBell tripId="t1" unreadCount={12} recent={[baseActivity]} />,
    );
    const badgeSpans = Array.from(
      document.querySelectorAll('span[aria-hidden="true"]'),
    ).filter((el) => /\d|9\+/.test(el.textContent ?? ""));
    expect(badgeSpans).toHaveLength(1);
    expect(badgeSpans[0].textContent).toBe("9+");
  });

  it("does not render a badge when unreadCount is 0", () => {
    render(
      <NotificationBell tripId="t1" unreadCount={0} recent={[baseActivity]} />,
    );
    // No badge span should exist
    const badgeSpans = Array.from(
      document.querySelectorAll('span[aria-hidden="true"]'),
    ).filter((el) => /\d|9\+/.test(el.textContent ?? ""));
    expect(badgeSpans).toHaveLength(0);
  });

  it("shows a recent item's headline text when the menu is open", async () => {
    const user = userEvent.setup();
    render(
      <NotificationBell tripId="t1" unreadCount={1} recent={[baseActivity]} />,
    );
    const trigger = screen.getByRole("button", { name: /Notifications/ });
    await user.click(trigger);
    // headline({ verb: "CREATED", entityType: "STOP", entityLabel: "Paris" }) → "added the Paris stop"
    expect(await screen.findByText("added the Paris stop")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  // Task 2 (one TravellerAvatar everywhere): the actor's Display name — not
  // just their sign-in provider name — must show here too.
  it("shows the actor's Display name, not just their provider name", async () => {
    const user = userEvent.setup();
    const displayNamed: RecentActivity = {
      ...baseActivity,
      actor: { id: "u-alice", name: "Alice Anderson", image: null, displayName: "Ally" },
    };
    render(<NotificationBell tripId="t1" unreadCount={1} recent={[displayNamed]} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText(/Ally/)).toBeInTheDocument();
    expect(screen.queryByText(/Alice Anderson/)).not.toBeInTheDocument();
  });

  it("marks an activity written via a Claude connection with 'via Claude', and not an app-written one", async () => {
    const user = userEvent.setup();
    const claudeActivity: RecentActivity = {
      ...baseActivity,
      id: "act-claude",
      source: "CLAUDE",
    };
    const appActivity: RecentActivity = { ...baseActivity, id: "act-app", source: null };
    render(
      <NotificationBell tripId="t1" unreadCount={2} recent={[claudeActivity, appActivity]} />,
    );
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    const via = await screen.findAllByText("via Claude");
    expect(via).toHaveLength(1);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toContainElement(via[0]);
    expect(rows[1]).not.toHaveTextContent("via Claude");
  });

  it("shows empty state when recent is empty", async () => {
    const user = userEvent.setup();
    render(
      <NotificationBell tripId="t1" unreadCount={0} recent={[]} />,
    );
    const trigger = screen.getByRole("button", { name: /Notifications/ });
    await user.click(trigger);
    expect(await screen.findByText("All quiet")).toBeInTheDocument();
    expect(
      await screen.findByText("Changes your people make show up here."),
    ).toBeInTheDocument();
  });

  it("calls markAllRead with the tripId when 'Mark all read' is clicked", async () => {
    const user = userEvent.setup();
    render(
      <NotificationBell tripId="t1" unreadCount={2} recent={[baseActivity]} />,
    );
    const trigger = screen.getByRole("button", { name: /Notifications/ });
    await user.click(trigger);
    const markBtn = await screen.findByRole("button", { name: "Mark all read" });
    await user.click(markBtn);
    expect(markAllRead).toHaveBeenCalledWith("t1");
  });

  describe("Mark all read is optimistic", () => {
    async function openAndMark() {
      const user = userEvent.setup();
      render(<NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />);
      await user.click(screen.getByRole("button", { name: /Notifications/ }));
      await user.click(await screen.findByRole("button", { name: "Mark all read" }));
    }

    const badge = () =>
      Array.from(document.querySelectorAll('span[aria-hidden="true"]')).filter((el) =>
        /\d|9\+/.test(el.textContent ?? ""),
      );

    it("clears the badge and dots and shows All caught up at once", async () => {
      vi.mocked(markAllRead).mockReturnValueOnce(new Promise(() => {}));
      await openAndMark();
      expect(badge()).toHaveLength(0);
      expect(screen.queryByLabelText("Unread")).toBeNull();
      const done = screen.getByRole("button", { name: "All caught up ✓" });
      expect(done).toBeDisabled();
      expect(screen.getByText("Notifications")).toBeInTheDocument();
    });

    it("restores unread state and says so when marking fails", async () => {
      vi.mocked(markAllRead).mockResolvedValueOnce({ success: false, errors: {} });
      await openAndMark();
      expect(await screen.findByText("Couldn't mark as read. Try again.")).toBeInTheDocument();
      await waitFor(() => expect(badge()[0]?.textContent).toBe("3"));
      expect(screen.getByLabelText("Unread")).toBeInTheDocument();
      const again = screen.getByRole("button", { name: "Mark all read" });
      expect(again).toBeEnabled();
    });

    it("stays cleared after success until a newer activity arrives", async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />,
      );
      await user.click(screen.getByRole("button", { name: /Notifications/ }));
      await user.click(await screen.findByRole("button", { name: "Mark all read" }));
      await waitFor(() => expect(markAllRead).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(badge()).toHaveLength(0);
      expect(screen.getByRole("button", { name: "All caught up ✓" })).toBeDisabled();
      rerender(<NotificationBell tripId="t1" unreadCount={0} recent={[baseActivity]} />);
      expect(badge()).toHaveLength(0);
      rerender(<NotificationBell tripId="t1" unreadCount={2} recent={[baseActivity]} />);
      expect(badge()).toHaveLength(0);
      const newer = { ...baseActivity, id: "act-2", createdAt: new Date(Date.now() + 60_000) };
      rerender(<NotificationBell tripId="t1" unreadCount={2} recent={[newer, baseActivity]} />);
      expect(badge()[0].textContent).toBe("2");
      expect(screen.getByRole("button", { name: "Mark all read" })).toBeEnabled();
    });

    it("clears the failure message when the menu is reopened", async () => {
      vi.mocked(markAllRead).mockResolvedValueOnce({ success: false, errors: {} });
      const user = userEvent.setup();
      render(<NotificationBell tripId="t1" unreadCount={3} recent={[baseActivity]} />);
      await user.click(screen.getByRole("button", { name: /Notifications/ }));
      await user.click(await screen.findByRole("button", { name: "Mark all read" }));
      await screen.findByText("Couldn't mark as read. Try again.");
      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: /Notifications/ }));
      await screen.findByRole("button", { name: "Mark all read" });
      expect(screen.queryByText("Couldn't mark as read. Try again.")).toBeNull();
    });

    it("restores unread state when the action throws", async () => {
      vi.mocked(markAllRead).mockRejectedValueOnce(new Error("offline"));
      await openAndMark();
      expect(await screen.findByText("Couldn't mark as read. Try again.")).toBeInTheDocument();
      await waitFor(() => expect(badge()[0]?.textContent).toBe("3"));
    });
  });

  it("Mark all read says it is working while the call is unresolved and ignores a second click", async () => {
    vi.mocked(markAllRead).mockClear();
    vi.mocked(markAllRead).mockReturnValueOnce(new Promise(() => {}));
    const user = userEvent.setup();
    render(
      <NotificationBell tripId="t1" unreadCount={2} recent={[baseActivity]} />,
    );
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    const markBtn = await screen.findByRole("button", { name: "Mark all read" });
    await user.click(markBtn);
    expect(markBtn).toHaveAttribute("aria-busy", "true");
    expect(markBtn).toBeDisabled();
    await user.click(markBtn);
    expect(markAllRead).toHaveBeenCalledTimes(1);
  });

  it("LA-010: last notification clears the sticky footer", async () => {
    const user = userEvent.setup();
    render(
      <NotificationBell tripId="t1" unreadCount={1} recent={[baseActivity]} />,
    );
    const trigger = screen.getByRole("button", { name: /Notifications/ });
    await user.click(trigger);
    const list = await screen.findByRole("list");
    expect(list.className).toContain("pb-3");
    expect(list.className).toContain("scroll-pb-3");
  });

  it("keeps a 16px gutter on a phone and never lets the list run under the tab bar", async () => {
    const user = userEvent.setup();
    render(<NotificationBell tripId="t1" unreadCount={1} recent={[baseActivity]} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    const list = await screen.findByRole("list");
    const content = list.closest("[role='menu']")!;
    expect(content.className.split(/\s+/)).toContain("w-[calc(100vw-2rem)]");
    expect(list.className).toContain("--radix-dropdown-menu-content-available-height");
  });

  // LA-010 / M-3: the list is its own scroll box (up to 320px); where the fold lands
  // mid-row the bottom 1.5rem fades to read as "more below". The fade is
  // only on while there IS more below — a list that fits, or one scrolled to
  // its end, shows its last row's date unfaded.
  describe("LA-010 / M-3: the scroll-fold fade", () => {
    const FADE = "[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]";

    function sizeList(list: HTMLElement, scrollHeight: number, clientHeight: number) {
      Object.defineProperty(list, "scrollHeight", { configurable: true, value: scrollHeight });
      Object.defineProperty(list, "clientHeight", { configurable: true, value: clientHeight });
    }

    it("does not fade a list that fits without scrolling", async () => {
      const user = userEvent.setup();
      render(<NotificationBell tripId="t1" unreadCount={1} recent={[baseActivity]} />);
      await user.click(screen.getByRole("button", { name: /Notifications/ }));
      const list = await screen.findByRole("list");
      expect(list.getAttribute("data-more-below")).toBe("false");
      expect(list.className).toContain(`data-[more-below=true]:${FADE}`);
    });

    it("fades while more rows sit below the fold, and stops at the scroll end", async () => {
      const user = userEvent.setup();
      render(<NotificationBell tripId="t1" unreadCount={1} recent={[baseActivity]} />);
      await user.click(screen.getByRole("button", { name: /Notifications/ }));
      const list = await screen.findByRole("list");

      sizeList(list, 900, 320);
      list.scrollTop = 0;
      fireEvent.scroll(list);
      expect(list.getAttribute("data-more-below")).toBe("true");

      list.scrollTop = 580;
      fireEvent.scroll(list);
      expect(list.getAttribute("data-more-below")).toBe("false");
    });
  });

  it("shows a summary payload's sentence, not the generic headline", async () => {
    const user = userEvent.setup();
    const voteActivity: RecentActivity = {
      ...baseActivity,
      id: "act-vote",
      entityType: "VOTE",
      entityLabel: "Sintra",
      changes: { summary: "voted must-do on Sintra" },
    };
    render(<NotificationBell tripId="t1" unreadCount={1} recent={[voteActivity]} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText(/voted must-do on Sintra/)).toBeInTheDocument();
    expect(screen.queryByText(/voted on Sintra/)).not.toBeInTheDocument();
  });

  it("renders a 'See all activity' link", async () => {
    const user = userEvent.setup();
    render(
      <NotificationBell tripId="t1" unreadCount={1} recent={[baseActivity]} />,
    );
    const trigger = screen.getByRole("button", { name: /Notifications/ });
    await user.click(trigger);
    const link = await screen.findByRole("link", { name: "See all activity" });
    expect(link).toHaveAttribute("href", "/trips/t1/activity");
  });
});

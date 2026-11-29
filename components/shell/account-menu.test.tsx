import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMatchMedia } from "@/test/setup";

vi.mock("@/lib/auth/client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("@/lib/usage/client", () => ({ forgetUsage: vi.fn() }));

import { OPEN_FEEDBACK_EVENT, type OpenFeedbackDetail } from "@/components/feedback/feedback-events";
import { ResponsiveMenu, ResponsiveMenuTrigger } from "@/components/ui/responsive-menu";
import { AccountMenuContent } from "./account-menu";

const user = { id: "u1", name: "Cam", email: "cam@example.com", image: null } as never;

function Host({ isAdmin = false }: { isAdmin?: boolean }) {
  return (
    <ResponsiveMenu>
      <ResponsiveMenuTrigger aria-label="Open traveller menu">Cam</ResponsiveMenuTrigger>
      <AccountMenuContent user={user} isAdmin={isAdmin} adminQueue={{ accessRequests: 0, feedbackNeedsReview: 0 } as never} />
    </ResponsiveMenu>
  );
}

function listenForFeedback() {
  const seen: (HTMLElement | null)[] = [];
  const onOpen = (e: Event) => seen.push((e as CustomEvent<OpenFeedbackDetail>).detail.returnFocusTo);
  window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  return { seen, stop: () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen) };
}

describe("AccountMenuContent", () => {
  const desktop = window.matchMedia;
  afterEach(() => {
    window.matchMedia = desktop;
  });

  it("on a desktop Feedback hands over the avatar button", async () => {
    const feedback = listenForFeedback();
    render(<Host />);
    const trigger = screen.getByRole("button", { name: "Open traveller menu" });
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Feedback" }));
    feedback.stop();
    expect(feedback.seen).toEqual([trigger]);
  });

  it("on a phone it is an Account sheet whose links and Feedback work", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    const feedback = listenForFeedback();
    render(<Host isAdmin />);
    const trigger = screen.getByRole("button", { name: "Open traveller menu" });
    await userEvent.click(trigger);
    const sheet = screen.getByRole("dialog", { name: "Account" });
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(sheet).toHaveTextContent("cam@example.com");
    expect(screen.getByRole("link", { name: "How to use Teepee" })).toHaveAttribute("href", "/help");
    expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
    await userEvent.click(screen.getByRole("button", { name: "Feedback" }));
    feedback.stop();
    expect(feedback.seen).toEqual([trigger]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

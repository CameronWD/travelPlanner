import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OPEN_FEEDBACK_EVENT } from "@/components/feedback/feedback-events";
import { PhoneExtras } from "./phone-extras";

vi.mock("@/lib/auth/client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("@/components/shell/search-field", () => ({ SearchField: () => null }));

describe("PhoneExtras", () => {
  it("has a Feedback row that opens Feedback", () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
    render(<PhoneExtras isAdmin={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
    window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
    expect(opened).toHaveBeenCalledTimes(1);
  });
});

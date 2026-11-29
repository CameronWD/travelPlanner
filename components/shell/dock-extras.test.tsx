import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OPEN_FEEDBACK_EVENT } from "@/components/feedback/feedback-events";
import { DockFeedbackButton } from "./dock-extras";

vi.mock("@/components/shell/account-menu", () => ({ AccountMenuContent: () => null }));

describe("DockFeedbackButton", () => {
  it("is a labelled button that opens Feedback", () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
    render(<DockFeedbackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
    window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
    expect(opened).toHaveBeenCalledTimes(1);
  });
});

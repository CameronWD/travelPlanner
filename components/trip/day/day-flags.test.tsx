import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { markFlagFine } from "@/server/actions/flag-dismissals";
import { DayFlagLine } from "./day-flags";

vi.mock("@/server/actions/flag-dismissals", () => ({
  markFlagFine: vi.fn(async () => ({ success: true })),
  unmarkFlagFine: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/server/actions/transport", () => ({ setTransportArrival: vi.fn(async () => ({ success: true })) }));

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DayFlagLine", () => {
  it("lets a drive that is shorter than its Travel time be Marked fine from its day", () => {
    const flag = {
      id: "drive-short-tr1",
      message: "Drive from Strasbourg to Colmar on 2026-12-11: your times allow 40m but the road takes about 1h 10m.",
      fine: { flagId: "drive-short-tr1", fingerprint: "fp-1", between: { from: "Strasbourg", to: "Colmar" } },
      rearrive: { transportId: "tr1", arrAt: "2026-12-11T10:10:00.000Z", label: "Set arrival to 10:10" },
    };
    render(<DayFlagLine tripId="t1" flag={flag} />);
    expect(screen.getByRole("button", { name: "Set arrival to 10:10" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /This is fine/ }));
    expect(markFlagFine).toHaveBeenCalledWith("t1", "drive-short-tr1", "fp-1");
  });

  it("shows no action on a Flag that cannot be Marked fine", () => {
    render(<DayFlagLine tripId="t1" flag={{ id: "packed-day-2026-12-11", message: "A packed day." }} />);
    expect(screen.getByText("A packed day.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

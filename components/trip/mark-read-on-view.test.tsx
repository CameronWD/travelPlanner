import { it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));
vi.mock("@/server/actions/activity", () => ({ markAllRead: vi.fn() }));
vi.mock("@/components/trip/unread-store", () => ({ markTripRead: vi.fn() }));
import { markAllRead } from "@/server/actions/activity";
import { markTripRead } from "@/components/trip/unread-store";
import { MarkReadOnView } from "./mark-read-on-view";

beforeEach(() => vi.clearAllMocks());

it("marks the Trip read through the store and does not refresh the page", async () => {
  (markAllRead as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, readAt: "2026-12-11T01:00:00.000Z" });
  render(<MarkReadOnView tripId="trip-1" />);
  await waitFor(() => expect(markTripRead).toHaveBeenCalledWith("trip-1", "2026-12-11T01:00:00.000Z"));
  expect(refreshMock).not.toHaveBeenCalled();
});

it("does not mark or refresh when the action refuses", async () => {
  (markAllRead as ReturnType<typeof vi.fn>).mockResolvedValue({ success: false, errors: {} });
  render(<MarkReadOnView tripId="trip-1" />);
  await waitFor(() => expect(markAllRead).toHaveBeenCalled());
  expect(markTripRead).not.toHaveBeenCalled();
  expect(refreshMock).not.toHaveBeenCalled();
});

it("does not throw and does not mark when mark-read fails", async () => {
  (markAllRead as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("nope"));
  render(<MarkReadOnView tripId="trip-1" />);
  await waitFor(() => expect(markAllRead).toHaveBeenCalled());
  expect(markTripRead).not.toHaveBeenCalled();
  expect(refreshMock).not.toHaveBeenCalled();
});

it("tries again when remounted after a failed mark", async () => {
  (markAllRead as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("offline"));
  const first = render(<MarkReadOnView tripId="trip-1" />);
  await waitFor(() => expect(markAllRead).toHaveBeenCalledTimes(1));
  first.unmount();
  (markAllRead as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ success: true, readAt: "2026-12-11T02:00:00.000Z" });
  render(<MarkReadOnView tripId="trip-1" />);
  await waitFor(() => expect(markTripRead).toHaveBeenCalledWith("trip-1", "2026-12-11T02:00:00.000Z"));
  expect(markAllRead).toHaveBeenCalledTimes(2);
});

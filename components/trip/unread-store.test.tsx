import { describe, it, expect, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { markTripRead, resetUnreadStoreForTests, useShownUnread } from "./unread-store";

beforeEach(() => resetUnreadStoreForTests());

const MARK = "2026-12-11T10:00:00.000Z";

describe("useShownUnread", () => {
  it("passes the server count through when nothing is marked", () => {
    const { result } = renderHook(() => useShownUnread("t1", 3, new Date("2026-12-11T09:00:00Z")));
    expect(result.current).toBe(3);
  });

  it("shows 0 once a mark is stored and the newest activity is not newer", () => {
    const { result } = renderHook(() => useShownUnread("t1", 3, new Date("2026-12-11T09:00:00Z")));
    act(() => markTripRead("t1", MARK));
    expect(result.current).toBe(0);
  });

  it("compares instants, not strings, and treats an equal time as read", () => {
    const { result } = renderHook(() => useShownUnread("t1", 3, "2026-12-11T20:00:00+10:00"));
    act(() => markTripRead("t1", MARK));
    expect(result.current).toBe(0);
  });

  it("shows 0 when the render knows of no activity at all", () => {
    const { result } = renderHook(() => useShownUnread("t1", 2, null));
    act(() => markTripRead("t1", MARK));
    expect(result.current).toBe(0);
  });

  it("brings the count back when a newer activity arrives", () => {
    const { result, rerender } = renderHook(
      ({ newest }: { newest: Date }) => useShownUnread("t1", 1, newest),
      { initialProps: { newest: new Date("2026-12-11T09:00:00Z") } },
    );
    act(() => markTripRead("t1", MARK));
    expect(result.current).toBe(0);
    rerender({ newest: new Date("2026-12-11T10:00:01Z") });
    expect(result.current).toBe(1);
  });

  it("keeps marks per Trip", () => {
    const a = renderHook(() => useShownUnread("a", 2, new Date("2026-12-11T09:00:00Z")));
    const b = renderHook(() => useShownUnread("b", 2, new Date("2026-12-11T09:00:00Z")));
    act(() => markTripRead("a", MARK));
    expect(a.result.current).toBe(0);
    expect(b.result.current).toBe(2);
  });

  it("never moves a mark backwards", () => {
    const { result } = renderHook(() => useShownUnread("t1", 2, new Date("2026-12-11T09:30:00Z")));
    act(() => markTripRead("t1", MARK));
    act(() => markTripRead("t1", "2026-12-11T09:00:00.000Z"));
    expect(result.current).toBe(0);
  });
});

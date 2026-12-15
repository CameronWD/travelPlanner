// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

const sendShareVisit = vi.fn();
vi.mock("@/lib/share-visits/client", () => ({ sendShareVisit: (...a: unknown[]) => sendShareVisit(...a) }));
vi.mock("@/lib/usage/timing", () => ({ afterNextPaint: (cb: () => void) => queueMicrotask(cb) }));

import { ShareVisitRecorder } from "./share-visit-recorder";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

beforeEach(() => {
  sendShareVisit.mockClear();
  setVisibility("visible");
});

afterEach(() => setVisibility("visible"));

describe("ShareVisitRecorder", () => {
  it("records after paint on mount, and again when the document becomes visible, not while hidden", async () => {
    render(<ShareVisitRecorder token="tok" refKey="r1" page="journey" />);
    expect(sendShareVisit).not.toHaveBeenCalled();
    await act(async () => {});
    expect(sendShareVisit).toHaveBeenCalledTimes(1);
    expect(sendShareVisit).toHaveBeenCalledWith({ token: "tok", refKey: "r1", page: "journey" });

    setVisibility("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(sendShareVisit).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(sendShareVisit).toHaveBeenCalledTimes(2);
  });
});

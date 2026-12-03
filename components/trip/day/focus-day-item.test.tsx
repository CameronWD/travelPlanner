import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

let params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));

const { FocusDayItem } = await import("./focus-day-item");

function row(id: string, visible: boolean) {
  const el = document.createElement("div");
  el.setAttribute("data-day-item", id);
  Object.defineProperty(el, "offsetParent", { configurable: true, get: () => (visible ? document.body : null) });
  el.scrollIntoView = vi.fn();
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as never;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
  params = new URLSearchParams();
});

describe("FocusDayItem", () => {
  it("scrolls to and highlights only the visible row for ?item=, then clears the highlight after 2400ms", () => {
    const hidden = row("item-1", false);
    const visible = row("item-1", true);
    params = new URLSearchParams("item=item-1");
    render(<FocusDayItem />);
    expect(visible.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
    expect(visible).toHaveAttribute("data-focused", "");
    expect(hidden.scrollIntoView).not.toHaveBeenCalled();
    expect(hidden).not.toHaveAttribute("data-focused");
    act(() => vi.advanceTimersByTime(2399));
    expect(visible).toHaveAttribute("data-focused");
    act(() => vi.advanceTimersByTime(1));
    expect(visible).not.toHaveAttribute("data-focused");
  });

  it("scrolls without smoothing when reduced motion is preferred", () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
    const visible = row("item-1", true);
    params = new URLSearchParams("item=item-1");
    render(<FocusDayItem />);
    expect(visible.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "auto" });
  });

  it("does nothing when no row matches the Item", () => {
    const other = row("item-2", true);
    params = new URLSearchParams("item=item-1");
    expect(() => render(<FocusDayItem />)).not.toThrow();
    expect(other.scrollIntoView).not.toHaveBeenCalled();
    expect(other).not.toHaveAttribute("data-focused");
  });

  it("does nothing without the param", () => {
    const visible = row("item-1", true);
    render(<FocusDayItem />);
    expect(visible.scrollIntoView).not.toHaveBeenCalled();
    expect(visible).not.toHaveAttribute("data-focused");
  });
});

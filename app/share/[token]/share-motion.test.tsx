import type { Route } from "next";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ShareReveal } from "./share-reveal";
import { PendingLink } from "./pending-link";

// jsdom has no AnimationEvent, so React listens for the webkit name; fire both.
function animationEnd(el: Element) {
  act(() => {
    for (const type of ["animationend", "webkitAnimationEnd"]) el.dispatchEvent(new Event(type, { bubbles: true }));
  });
}

describe("ShareReveal (S1)", () => {
  it("reveals at once without IntersectionObserver (jsdom), carrying its stagger index", () => {
    render(<ShareReveal index={2}><p>Section</p></ShareReveal>);
    const el = screen.getByText("Section").parentElement!;
    expect(el).toHaveAttribute("data-revealed");
    expect(el.style.getPropertyValue("--tp-i")).toBe("2");
  });

  it("drops its entrance class once the rise-in ends, so a display toggle can't replay it", () => {
    render(<ShareReveal><p>Section</p></ShareReveal>);
    const el = screen.getByText("Section").parentElement!;
    expect(el.className).toMatch(/tp-reveal/);
    // A child's animation bubbling up is not the wrapper's own.
    animationEnd(screen.getByText("Section"));
    expect(el.className).toMatch(/tp-reveal/);
    animationEnd(el);
    expect(el.className).not.toMatch(/tp-reveal/);
    expect(el).toHaveAttribute("data-revealed");
  });

  describe("with IntersectionObserver", () => {
    let callback: IntersectionObserverCallback;
    const observe = vi.fn();
    const disconnect = vi.fn();
    beforeEach(() => {
      observe.mockClear();
      disconnect.mockClear();
      vi.stubGlobal(
        "IntersectionObserver",
        vi.fn(function (this: unknown, cb: IntersectionObserverCallback, opts: IntersectionObserverInit) {
          callback = cb;
          expect(opts.threshold).toBe(0);
          return { observe, disconnect, unobserve: vi.fn(), takeRecords: vi.fn() };
        }),
      );
    });
    afterEach(() => vi.unstubAllGlobals());

    it("waits for the section to scroll into view, then reveals once and stops observing", () => {
      render(<ShareReveal><p>Section</p></ShareReveal>);
      const el = screen.getByText("Section").parentElement!;
      expect(el).not.toHaveAttribute("data-revealed");
      // JS has taken over: the no-JS failsafe stands down.
      expect(el).toHaveAttribute("data-reveal-armed");
      expect(observe).toHaveBeenCalledWith(el);
      act(() => callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(el).toHaveAttribute("data-revealed");
      expect(disconnect).toHaveBeenCalled();
    });
  });

  it("rise={false} only flags the reveal (the CTA's pop), with no fade-in class", () => {
    render(<ShareReveal rise={false} className="tp-reveal-pop"><p>CTA</p></ShareReveal>);
    const el = screen.getByText("CTA").parentElement!;
    expect(el).toHaveAttribute("data-revealed");
    expect(el.className).not.toMatch(/(^|\s)tp-reveal(\s|$)/);
    expect(el.className).toMatch(/tp-reveal-pop/);
  });
});

describe("PendingLink (S11)", () => {
  it("shows a loading state on click", async () => {
    render(<PendingLink href={"/x" as Route}>Use this route</PendingLink>);
    const link = screen.getByRole("link", { name: "Use this route" });
    link.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(link);
    expect(link).toHaveAttribute("aria-busy", "true");
    expect(link.querySelector("svg.animate-spin")).not.toBeNull();
  });
  it("a modifier-click (new tab) leaves the button idle", () => {
    render(<PendingLink href={"/x" as Route}>Use this route</PendingLink>);
    const link = screen.getByRole("link", { name: "Use this route" });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link, { metaKey: true });
    expect(link).not.toHaveAttribute("aria-busy");
  });
  it("coming back from the bfcache clears the loading state", async () => {
    render(<PendingLink href={"/x" as Route}>Use this route</PendingLink>);
    const link = screen.getByRole("link", { name: "Use this route" });
    link.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(link);
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(link).not.toHaveAttribute("aria-busy");
  });
});

import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { ShareReveal } from "./share-reveal";

describe("ShareReveal", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reveals a section as soon as any part is on screen, however tall it is", () => {
    let callback: IntersectionObserverCallback = () => {};
    let options: IntersectionObserverInit | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) {
          callback = cb;
          options = opts;
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = render(<ShareReveal>tall</ShareReveal>);
    const el = container.querySelector("[data-slot='share-reveal']")!;
    expect(el).toHaveAttribute("data-reveal-armed");
    expect(el).not.toHaveAttribute("data-revealed");
    callback([{ isIntersecting: true, intersectionRatio: 0.01 } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(el).toHaveAttribute("data-revealed");
    expect(options?.threshold ?? 0).toBe(0);
  });
});

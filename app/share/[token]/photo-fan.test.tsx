import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PhotoFan } from "./photo-fan";

const photos = Array.from({ length: 6 }, (_, i) => ({
  key: `p${i + 1}`,
  src: `/img/p${i + 1}.jpg`,
  alt: `Photo ${i + 1}`,
}));

const imgs = () => Array.from(document.querySelectorAll("img"));
const frame = (img: HTMLImageElement) => img.parentElement as HTMLElement;

describe("PhotoFan", () => {
  const original = {
    complete: Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete")!,
    naturalWidth: Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth")!,
  };
  const settle = (complete: boolean, naturalWidth: number) => {
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => complete });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => naturalWidth });
  };

  beforeEach(() => settle(false, 0));
  afterEach(() => {
    Object.defineProperty(HTMLImageElement.prototype, "complete", original.complete);
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", original.naturalWidth);
  });

  it("renders five polaroids that start loading, first eager and the rest lazy", () => {
    render(<PhotoFan photos={photos} href="#journal-heading" />);
    const link = screen.getByRole("link", { name: "Latest Journal photos. Open the Journal" });
    expect(link.style.getPropertyValue("--count")).toBe("5");
    expect(imgs()).toHaveLength(5);
    for (const img of imgs()) expect(frame(img).getAttribute("data-state")).toBe("loading");
    expect(imgs()[0].hasAttribute("loading")).toBe(false);
    for (const img of imgs().slice(1)) expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("marks a photo loaded when it loads", () => {
    render(<PhotoFan photos={photos} href="#j" />);
    fireEvent.load(imgs()[0]);
    expect(frame(imgs()[0]).getAttribute("data-state")).toBe("loaded");
    expect(frame(imgs()[1]).getAttribute("data-state")).toBe("loading");
  });

  it("drops a failed photo and lets the next one in", () => {
    render(<PhotoFan photos={photos} href="#j" />);
    fireEvent.error(imgs()[1]);
    const alts = imgs().map((i) => i.getAttribute("alt"));
    expect(alts).not.toContain("Photo 2");
    expect(alts).toContain("Photo 6");
    expect(alts).toHaveLength(5);
  });

  it("renders nothing when every photo fails", () => {
    render(<PhotoFan photos={photos.slice(0, 2)} href="#j" />);
    fireEvent.error(imgs()[0]);
    fireEvent.error(imgs()[0]);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("drops an image that had already failed before hydration", () => {
    settle(true, 0);
    render(<PhotoFan photos={photos.slice(0, 2)} href="#j" />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("marks an image that had already loaded before hydration as loaded", () => {
    settle(true, 100);
    render(<PhotoFan photos={photos.slice(0, 2)} href="#j" />);
    for (const img of imgs()) expect(frame(img).getAttribute("data-state")).toBe("loaded");
  });
});

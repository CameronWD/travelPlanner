import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { PolaroidPhoto } from "./polaroid-photo";

const frame = () => document.querySelector("[data-slot='polaroid-photo']") as HTMLElement;
const img = () => frame().querySelector("img");

describe("PolaroidPhoto", () => {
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

  it("starts loading with a lazy image", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} />);
    expect(frame().getAttribute("data-state")).toBe("loading");
    expect(img()).toHaveAttribute("loading", "lazy");
    expect(img()).toHaveAttribute("decoding", "async");
    expect(img()).toHaveAttribute("width", "400");
    expect(img()).toHaveAttribute("height", "400");
  });

  it("an eager image carries no loading attribute", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager />);
    expect(img()!.hasAttribute("loading")).toBe(false);
  });

  it("is loaded once the image loads", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} />);
    fireEvent.load(img()!);
    expect(frame().getAttribute("data-state")).toBe("loaded");
  });

  it("is failed with no image when the image errors", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} />);
    fireEvent.error(img()!);
    expect(frame().getAttribute("data-state")).toBe("failed");
    expect(img()).toBeNull();
  });

  it("settles an image that failed before hydration", () => {
    settle(true, 0);
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} />);
    expect(frame().getAttribute("data-state")).toBe("failed");
    expect(img()).toBeNull();
  });

  it("settles an image that loaded before hydration", () => {
    settle(true, 100);
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} />);
    expect(frame().getAttribute("data-state")).toBe("loaded");
    expect(img()).not.toBeNull();
  });

  it("puts className on the frame", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} className="aspect-[4/3]" />);
    expect(frame()).toHaveClass("aspect-[4/3]");
  });

  it("without imgClassName the image keeps size-full object-cover", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} />);
    expect(img()).toHaveClass("size-full", "object-cover");
  });

  it("imgClassName overrides the image sizing", () => {
    render(<PolaroidPhoto src="/a.jpg" alt="A" eager={false} imgClassName="w-auto h-auto object-contain" />);
    expect(img()).toHaveClass("w-auto", "object-contain");
    expect(img()).not.toHaveClass("size-full");
    expect(img()).not.toHaveClass("object-cover");
  });
});

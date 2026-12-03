import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CoverRouteSnapshot } from "./cover-route-snapshot";

const fallback = <div data-testid="fallback" />;

describe("CoverRouteSnapshot", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => false });
  });
  afterEach(() => {
    delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).complete;
    delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).naturalWidth;
  });

  it("renders the map image, with empty alt, over the map-fill ground", () => {
    const { container } = render(<CoverRouteSnapshot src="/map.png" chip={null} size="hero" fallback={fallback} />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/map.png");
    expect(img.getAttribute("alt")).toBe("");
    expect((container.firstElementChild as HTMLElement).className).toContain("bg-map-fill");
    expect(screen.queryByTestId("fallback")).toBeNull();
  });
  it("without wideSrc or fit, covers with one source on the map-fill ground", () => {
    const { container } = render(<CoverRouteSnapshot src="/map.png" chip={null} size="hero" fallback={fallback} />);
    const img = container.querySelector("img")!;
    expect(img).toHaveClass("object-cover");
    expect(container.querySelector("picture")).toBeNull();
    expect(container.querySelector("source")).toBeNull();
    expect((container.firstElementChild as HTMLElement).className).not.toContain("bg-map-sea");
  });
  it("with wideSrc and fit contain, offers the wide source from sm and shows the picture whole on the sea", () => {
    const { container } = render(
      <CoverRouteSnapshot src="/phone.png" wideSrc="/wide.png" fit="contain" chip={null} size="hero" fallback={fallback} />,
    );
    const source = container.querySelector("picture > source")!;
    const img = container.querySelector("picture > img")!;
    expect(source.getAttribute("media")).toBe("(min-width: 640px)");
    expect(source.getAttribute("srcset")).toBe("/wide.png");
    expect(source.nextElementSibling).toBe(img);
    expect(img.getAttribute("src")).toBe("/phone.png");
    expect(img).toHaveClass("object-contain");
    expect(img).not.toHaveClass("object-cover");
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass("bg-map-sea");
    expect(wrapper).not.toHaveClass("bg-map-fill");
  });
  it("with wideSrc and midSrc, offers the wide source then the mid source ahead of the img", () => {
    const { container } = render(
      <CoverRouteSnapshot src="/phone.png" wideSrc="/wide.png" midSrc="/mid.png" fit="contain" chip={null} size="hero" fallback={fallback} />,
    );
    const sources = [...container.querySelectorAll("picture > source")];
    expect(sources.map((s) => s.getAttribute("media"))).toEqual(["(min-width: 640px)", "(min-width: 480px)"]);
    expect(sources.map((s) => s.getAttribute("srcset"))).toEqual(["/wide.png", "/mid.png"]);
    expect(sources[1].nextElementSibling).toBe(container.querySelector("picture > img"));
  });
  it("a change of midSrc alone clears a failed state", () => {
    const { container, rerender } = render(
      <CoverRouteSnapshot src="/phone.png" wideSrc="/wide.png" midSrc="/mid.png" chip={null} size="hero" fallback={fallback} />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
    rerender(<CoverRouteSnapshot src="/phone.png" wideSrc="/wide.png" midSrc="/mid2.png" chip={null} size="hero" fallback={fallback} />);
    expect(screen.queryByTestId("fallback")).toBeNull();
    expect(container.querySelector("img")).not.toBeNull();
  });
  it("falls back when the picture's image errors, whichever source it chose", () => {
    const { container } = render(
      <CoverRouteSnapshot src="/phone.png" wideSrc="/wide.png" fit="contain" chip={null} size="hero" fallback={fallback} />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("picture")).toBeNull();
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
  });
  it("shows the chip on both sizes", () => {
    const { rerender } = render(<CoverRouteSnapshot src="/map.png" chip="+ Bali" size="hero" fallback={fallback} />);
    expect(screen.getByText("+ Bali")).toBeInTheDocument();
    rerender(<CoverRouteSnapshot src="/map.png" chip="+ Bali" size="small" fallback={fallback} />);
    expect(screen.getByText("+ Bali")).toBeInTheDocument();
  });
  it("sits the chip top left, clear of the Google logo at the bottom", () => {
    render(<CoverRouteSnapshot src="/map.png" chip="+ Bali" size="hero" fallback={fallback} />);
    const chip = screen.getByText("+ Bali");
    expect(chip).toHaveClass("top-[5px]", "left-[5px]");
    expect(chip).not.toHaveClass("bottom-[5px]");
  });
  it("falls back when the image errors", () => {
    const { container } = render(<CoverRouteSnapshot src="/map.png" chip="+ Bali" size="hero" fallback={fallback} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
    expect(screen.queryByText("+ Bali")).toBeNull();
  });
  it("falls back when the image failed before hydration", () => {
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => true });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 0 });
    const { container } = render(<CoverRouteSnapshot src="/map.png" chip={null} size="hero" fallback={fallback} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("fallback")).toBeInTheDocument();
  });
});

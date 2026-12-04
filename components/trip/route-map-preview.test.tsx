import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RouteMapPreview } from "./route-map-preview";

const live = <div data-testid="live-map" />;

describe("RouteMapPreview", () => {
  it("shows the image and the button, not the live map, until tapped", () => {
    render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" frameClassName="h-[200px]">
        {live}
      </RouteMapPreview>,
    );
    const img = screen.getByAltText("Route map of Alps");
    expect(img).toHaveAttribute("src", "https://img.test/m.png");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("button", { name: "Explore map" })).toBeInTheDocument();
    expect(screen.queryByTestId("live-map")).not.toBeInTheDocument();
  });

  it("swaps to the live map on tap", () => {
    render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Explore map" }));
    expect(screen.getByTestId("live-map")).toBeInTheDocument();
    expect(screen.queryByAltText("Route map of Alps")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explore map" })).not.toBeInTheDocument();
  });

  it("shows the live map at once without an image", () => {
    render(
      <RouteMapPreview imageUrl={null} alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    expect(screen.getByTestId("live-map")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("moves focus to the live map wrapper after the tap", () => {
    render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Explore map" }));
    const wrapper = screen.getByRole("group", { name: "Route map" });
    expect(document.activeElement).toBe(wrapper);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("does not steal focus on first render without an image", () => {
    render(
      <RouteMapPreview imageUrl={null} alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    expect(document.activeElement).toBe(document.body);
  });

  it("gives the image frame the live map's frame classes", () => {
    render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" frameClassName="rounded-3xl h-[200px]">
        {live}
      </RouteMapPreview>,
    );
    const frame = screen.getByAltText("Route map of Alps").parentElement!;
    expect(frame).toHaveClass("rounded-3xl", "h-[200px]", "border-2", "border-border");
  });

  it("falls back to the live map when the image fails, without stealing focus", () => {
    render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    fireEvent.error(screen.getByAltText("Route map of Alps"));
    expect(screen.getByTestId("live-map")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explore map" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Route map" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it("contains the image below the md breakpoint and covers its frame from md up", () => {
    render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    const cls = screen.getByAltText("Route map of Alps").className;
    expect(cls.split(" ")).toEqual(expect.arrayContaining(["object-contain", "md:object-cover", "bg-background"]));
  });

  it("offers the mid picture only between md and lg, after the wide one", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" wideImageUrl="https://img.test/wide.png" midImageUrl="https://img.test/mid.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    const sources = Array.from(container.querySelectorAll("source"));
    expect(sources.map((s) => s.getAttribute("media"))).toEqual(["(min-width: 1024px)", "(min-width: 768px) and (max-width: 1023px)"]);
    expect(sources[1]).toHaveAttribute("srcset", "https://img.test/mid.png");
  });

  it("draws the chip over the picture only, and not on the live map", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" chip="+ Denpasar">
        {live}
      </RouteMapPreview>,
    );
    expect(container.querySelector("[data-slot='map-off-frame']")).toHaveTextContent("+ Denpasar");
    expect(container.querySelector("[data-slot='map-off-frame'] .sr-only")).toHaveTextContent("Also on the route, not on this map: Denpasar");
    fireEvent.click(screen.getByRole("button", { name: "Explore map" }));
    expect(container.querySelector("[data-slot='map-off-frame']")).toBeNull();
  });

  it("with a focus chip, draws it in ink on paper beside the ordinary chip, both top left", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" chip="+ Ubud +1" chipShort="+2" focusChip="Now in Denpasar">
        {live}
      </RouteMapPreview>,
    );
    const focus = container.querySelector("[data-slot='map-focus']");
    expect(focus).toHaveTextContent("Now in Denpasar");
    expect(focus).toHaveClass("bg-foreground", "text-background");
    expect(container.querySelector("[data-slot='map-off-frame']")).toHaveTextContent("+2");
    expect(container.querySelector("[data-slot='map-off-frame'] .sr-only")).toHaveTextContent("Also on the route, not on this map: Ubud +1");
    expect(focus!.parentElement).toHaveClass("top-3", "left-3");
    expect(container.querySelector("[data-slot='map-off-frame']")!.parentElement).toBe(focus!.parentElement);
    fireEvent.click(screen.getByRole("button", { name: "Explore map" }));
    expect(container.querySelector("[data-slot='map-focus']")).toBeNull();
  });

  it("keeps a long focus chip clear of the Explore map button: it truncates instead of spilling", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" chip="+ Ubud +1" chipShort="+2" focusChip="Heading to Gold Coast, Queensland">
        {live}
      </RouteMapPreview>,
    );
    const focus = container.querySelector("[data-slot='map-focus']");
    expect(focus).toHaveClass("truncate", "min-w-0");
    expect(focus).not.toHaveClass("shrink-0");
    expect(focus!.parentElement).toHaveClass("right-32");
    const ordinary = container.querySelector("[data-slot='map-off-frame']");
    expect(ordinary).toHaveClass("shrink-0");
    expect(ordinary).not.toHaveClass("truncate");
    expect(ordinary!.querySelector("[aria-hidden='true']")).toHaveTextContent("+2");
    expect(ordinary!.querySelector(".sr-only")).toHaveTextContent("Also on the route, not on this map: Ubud +1");
  });

  it("without a focus chip, draws exactly the ordinary chip and no focus chip", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" chip="+ Denpasar">
        {live}
      </RouteMapPreview>,
    );
    const chip = container.querySelector("[data-slot='map-off-frame']");
    expect(chip).toHaveClass("absolute", "top-3", "left-3", "bg-card");
    expect(container.querySelector("[data-slot='map-focus']")).toBeNull();
  });

  it("sits the chip top left and the button top right, both clear of the Google logo at the bottom", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps" chip="+ Denpasar">
        {live}
      </RouteMapPreview>,
    );
    const button = screen.getByRole("button", { name: "Explore map" });
    expect(button).toHaveClass("top-3", "right-3");
    expect(button).not.toHaveClass("bottom-3");
    const chip = container.querySelector("[data-slot='map-off-frame']");
    expect(chip).toHaveClass("top-3", "left-3");
    expect(chip).not.toHaveClass("bottom-3");
  });

  it("offers the wide picture from desktop width ahead of the image, which keeps its own", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" wideImageUrl="https://img.test/wide.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    const picture = container.querySelector("picture")!;
    const [source, img] = Array.from(picture.children);
    expect(source.tagName).toBe("SOURCE");
    expect(source).toHaveAttribute("media", "(min-width: 1024px)");
    expect(source).toHaveAttribute("srcset", "https://img.test/wide.png");
    expect(img).toBe(screen.getByAltText("Route map of Alps"));
    expect(img).toHaveAttribute("src", "https://img.test/m.png");
  });

  it("renders a plain image without a wide picture", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    expect(container.querySelector("picture")).toBeNull();
    expect(container.querySelector("source")).toBeNull();
  });

  it("draws no chip without one", () => {
    const { container } = render(
      <RouteMapPreview imageUrl="https://img.test/m.png" alt="Route map of Alps">
        {live}
      </RouteMapPreview>,
    );
    expect(container.querySelector("[data-slot='map-off-frame']")).toBeNull();
  });
});

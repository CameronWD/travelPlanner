import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { JournalPolaroid } from "./journal-polaroid";

function renderPolaroid(props: Partial<React.ComponentProps<typeof JournalPolaroid>> = {}) {
  return render(
    <JournalPolaroid
      src="/api/attachments/p1?size=sm"
      alt="aurora.jpg"
      href="/api/attachments/p1"
      mime="image/jpeg"
      linkLabel="View photo aurora.jpg"
      cap={360}
      tilt="left"
      strip={<span>Cam · now</span>}
      {...props}
    />,
  );
}

describe("JournalPolaroid", () => {
  it("shows the photo whole, capped in height by style", () => {
    renderPolaroid({ cap: 240 });
    const img = screen.getByAltText("aurora.jpg");
    expect(img).toHaveStyle({ maxHeight: "240px" });
    expect(img.className).toContain("h-auto");
    expect(img.className).toContain("w-auto");
    expect(img.className).toContain("max-w-full");
    expect(img.className).not.toContain("object-cover");
    expect(img).not.toHaveAttribute("width");
    expect(img).not.toHaveAttribute("height");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("decoding", "async");
  });

  it("limits the photo's width as well as its height", () => {
    renderPolaroid({ cap: 300 });
    const img = screen.getByAltText("aurora.jpg");
    expect(img.style.maxHeight).toBe("300px");
    expect(img.style.maxWidth).toBe("min(100%, 375px)");
    expect(img.className).toContain("max-w-full");
    expect(img.className).toContain("hover:opacity-80");
  });

  it("takes an explicit maxWidth", () => {
    renderPolaroid({ cap: 300, maxWidth: 200 });
    expect(screen.getByAltText("aurora.jpg").style.maxWidth).toBe("min(100%, 200px)");
  });

  it("is a white frame with a hard shadow", () => {
    const { container } = renderPolaroid();
    const frame = container.querySelector('[data-slot="journal-polaroid"]');
    expect(frame).not.toBeNull();
    expect(frame?.className).toContain("bg-white");
    expect(frame?.className).toContain("shadow-hard-2");
    expect(frame?.className).toContain("max-w-full");
  });

  it("centres the polaroid", () => {
    const { container } = renderPolaroid();
    const wrapper = container.querySelector('[data-slot="journal-polaroid"]')!.parentElement!;
    expect(wrapper.className).toContain("flex");
    expect(wrapper.className).toContain("justify-center");
  });

  it("tilts left and right in opposite directions", () => {
    const left = renderPolaroid({ tilt: "left" }).container.querySelector<HTMLElement>('[data-slot="journal-polaroid"]');
    const right = renderPolaroid({ tilt: "right" }).container.querySelector<HTMLElement>('[data-slot="journal-polaroid"]');
    expect(left?.style.transform).toBe("rotate(-1.5deg)");
    expect(right?.style.transform).toBe("rotate(1.5deg)");
  });

  it("renders the strip under the photo and the corner inside the frame", () => {
    const { container } = renderPolaroid({ corner: <button>Remove</button> });
    const frame = container.querySelector('[data-slot="journal-polaroid"]');
    expect(frame).toContainElement(screen.getByRole("button", { name: "Remove" }));
    expect(frame).toContainElement(screen.getByText("Cam · now"));
  });

  it("links to the full photo with the given label", () => {
    renderPolaroid();
    expect(screen.getByRole("link", { name: "View photo aurora.jpg" })).toHaveAttribute("href", "/api/attachments/p1");
  });

  it("with onPhotoClick, the photo is a button named by the link label and no link is rendered", async () => {
    const onPhotoClick = vi.fn();
    renderPolaroid({ onPhotoClick });
    expect(screen.queryByRole("link")).toBeNull();
    const button = screen.getByRole("button", { name: "View photo aurora.jpg" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toContainElement(screen.getByAltText("aurora.jpg"));
    await userEvent.click(button);
    expect(onPhotoClick).toHaveBeenCalledTimes(1);
  });

  it("without onPhotoClick, the photo is not a button", () => {
    renderPolaroid();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

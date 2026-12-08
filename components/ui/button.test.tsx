import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "./button";

describe("Button", () => {
  it("renders children", () => {
    render(<Button>Save trip</Button>);
    expect(
      screen.getByRole("button", { name: "Save trip" }),
    ).toBeInTheDocument();
  });

  it("applies the primary variant by default", () => {
    render(<Button>Default</Button>);
    expect(screen.getByRole("button")).toHaveClass("bg-primary");
  });

  it("applies the destructive variant", () => {
    render(<Button variant="destructive">Delete</Button>);
    expect(screen.getByRole("button")).toHaveClass("bg-destructive");
  });

  it("applies the outline variant", () => {
    render(<Button variant="outline">Outline</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("border-2");
    expect(btn).toHaveClass("bg-transparent");
  });

  it("applies a 2px border, the Playground outline weight", () => {
    render(<Button variant="outline">Outline</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toHaveClass("border-2");
  });

  it("applies size classes", () => {
    const { rerender } = render(<Button size="sm">Small</Button>);
    expect(screen.getByRole("button")).toHaveClass("h-9");

    rerender(<Button size="lg">Large</Button>);
    expect(screen.getByRole("button")).toHaveClass("h-13");

    rerender(<Button size="icon">Icon</Button>);
    expect(screen.getByRole("button")).toHaveClass("size-11");
  });

  it("shows a spinner and disables the button when loading", () => {
    render(<Button loading>Saving</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(screen.getByTestId("button-spinner")).toBeInTheDocument();
  });

  it("stays disabled and busy while loading even when disabled is explicitly false", async () => {
    const onClick = vi.fn();
    render(
      <Button loading disabled={false} onClick={onClick}>
        Invite
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "Invite" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is enabled when neither loading nor disabled", () => {
    render(<Button disabled={false}>Go</Button>);
    expect(screen.getByRole("button", { name: "Go" })).toBeEnabled();
  });

  it("does not show a spinner when not loading", () => {
    render(<Button>Idle</Button>);
    expect(screen.queryByTestId("button-spinner")).not.toBeInTheDocument();
  });

  it("carries the pressable utility, which owns hover-lift and press physics", () => {
    render(<Button>Press me</Button>);
    expect(screen.getByRole("button")).toHaveClass("pressable");
  });

  it("renders as a child element via asChild", () => {
    render(
      <Button asChild>
        {/* href to a non-app path so the next/link lint rule does not trigger */}
        <a href="https://example.com/trips">Trips link</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Trips link" });
    expect(link).toHaveAttribute("href", "https://example.com/trips");
    expect(link).toHaveClass("bg-primary");
  });

  it("marks an asChild button inert and busy while loading", () => {
    render(
      <Button asChild loading>
        <a href="/x">Go</a>
      </Button>,
    );
    const el = screen.getByRole("link", { name: "Go" });
    expect(el).toHaveAttribute("aria-disabled", "true");
    expect(el).toHaveAttribute("aria-busy", "true");
    expect(el.className).toMatch(/pointer-events-none/);
  });

  it("applies the pill shape as rounded-full", () => {
    render(<Button shape="pill">Go</Button>);
    expect(screen.getByRole("button", { name: "Go" }).className).toContain("rounded-full");
  });

  it("defaults to the rounded-full shape", () => {
    render(<Button>Plain</Button>);
    expect(screen.getByRole("button", { name: "Plain" }).className).toContain("rounded-full");
  });

  it("lets a caller's own gap override reach the flex container via gap-[inherit]", () => {
    render(<Button className="gap-1">x</Button>);
    const btn = screen.getByRole("button", { name: "x" });
    expect(btn).toHaveClass("gap-1");
    const wrapper = screen.getByText("x");
    expect(wrapper).toHaveClass("gap-[inherit]");
  });

  it("keeps its label in flow (invisible) while loading, so the width never changes", () => {
    render(<Button loading>Send</Button>);
    const label = screen.getByText("Send");
    expect(label).toBeInTheDocument();
    expect(label).toHaveClass("inline-flex");
    expect(label).toHaveClass("opacity-0");
    expect(label).not.toHaveClass("contents");
    const spinner = screen.getByTestId("button-spinner");
    expect(spinner.parentElement).toHaveClass("absolute");
    expect(screen.getByRole("button")).toHaveClass("relative");
    expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
  });

  it("does not wrap the child of an asChild button (Slot needs exactly one child)", () => {
    render(
      <Button asChild loading>
        <a href="/x">Go</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Go" });
    expect(link.querySelector("span")).toBeNull();
    expect(screen.queryByTestId("button-spinner")).toBeNull();
  });

  it("icon is size-11", () => {
    render(<Button size="icon" aria-label="x" />);
    expect(screen.getByRole("button", { name: "x" }).className).toContain("size-11");
  });

  it("icon-sm is size-8 with a 44px hit area (32 + 2 * 6)", () => {
    render(<Button size="icon-sm" aria-label="y" />);
    const cls = screen.getByRole("button", { name: "y" }).className.split(/\s+/);
    expect(cls).toContain("size-8");
    expect(cls).toContain("relative");
    expect(cls).toContain("before:absolute");
    expect(cls).toContain("before:-inset-1.5");
  });
});

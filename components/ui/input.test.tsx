import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Input } from "./input";

describe("Input", () => {
  it("keeps the shared frame", () => {
    render(<Input aria-label="n" />);
    const cls = screen.getByLabelText("n").className;
    for (const c of ["rounded-md", "border-2", "border-input", "bg-card"]) expect(cls.split(" ")).toContain(c);
  });

  it("marks an empty controlled date field", () => {
    render(<Input type="date" aria-label="d" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("d")).toHaveAttribute("data-empty");
  });

  it("does not mark a date field with a value", () => {
    render(<Input type="date" aria-label="d" value="2026-01-02" onChange={() => {}} />);
    expect(screen.getByLabelText("d")).not.toHaveAttribute("data-empty");
  });

  it("never marks a text input", () => {
    render(<Input aria-label="t" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("t")).not.toHaveAttribute("data-empty");
  });

  it("marks an empty uncontrolled date field and clears the mark once it has a value", () => {
    const onChange = vi.fn();
    render(<Input type="date" aria-label="u" defaultValue="" onChange={onChange} />);
    const el = screen.getByLabelText("u");
    expect(el).toHaveAttribute("data-empty");
    fireEvent.change(el, { target: { value: "2026-03-04" } });
    expect(el).not.toHaveAttribute("data-empty");
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.change(el, { target: { value: "" } });
    expect(el).toHaveAttribute("data-empty");
  });

  it("does not mark an uncontrolled date field that starts with a value", () => {
    render(<Input type="date" aria-label="u" defaultValue="2026-03-04" />);
    expect(screen.getByLabelText("u")).not.toHaveAttribute("data-empty");
  });

  it.each(["date", "time", "datetime-local"])("a %s field gives up the native minimum width", (type) => {
    render(<Input type={type} aria-label="f" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("f").className.split(/\s+/)).toEqual(expect.arrayContaining(["appearance-none", "min-w-0", "text-left"]));
  });

  it.each(["time", "datetime-local"])("marks an empty %s field, and not one with a value", (type) => {
    const value = type === "time" ? "09:30" : "2026-12-04T09:30";
    const { rerender } = render(<Input type={type} aria-label="f" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("f")).toHaveAttribute("data-empty");
    rerender(<Input type={type} aria-label="f" value={value} onChange={() => {}} />);
    expect(screen.getByLabelText("f")).not.toHaveAttribute("data-empty");
  });

  it("a datetime-local field with its own classes still gives up the native minimum width", () => {
    render(<Input type="datetime-local" aria-label="f" className="h-auto border-0 p-0" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("f").className.split(/\s+/)).toEqual(expect.arrayContaining(["appearance-none", "min-w-0"]));
  });

  it("a text field keeps its native appearance", () => {
    render(<Input aria-label="t" />);
    expect(screen.getByLabelText("t").className.split(/\s+/)).not.toContain("appearance-none");
  });
});

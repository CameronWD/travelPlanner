import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { VerdictButtons } from "./verdict-buttons";

describe("VerdictButtons", () => {
  it("offers ten scores as a radiogroup and reports the one tapped", async () => {
    const onChange = vi.fn();
    render(<VerdictButtons value={null} onChange={onChange} />);
    const group = screen.getByRole("radiogroup", { name: "Score out of 10" });
    expect(group).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(10);
    expect(radios.map((r) => r.textContent)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    await userEvent.click(screen.getByRole("radio", { name: "7" }));
    expect(onChange).toHaveBeenCalledWith(7);
  });

  it("marks the chosen score checked", () => {
    render(<VerdictButtons value={4} onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "4" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "5" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true")).toHaveLength(1);
  });

  it("offers Didn't have it after 10, outside the scores, and reports it", async () => {
    const onChange = vi.fn();
    render(<VerdictButtons value={null} onChange={onChange} />);
    expect(screen.getAllByRole("radio")).toHaveLength(10);
    const didnt = screen.getByRole("button", { name: "Didn't have it" });
    expect(didnt).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("radio", { name: "10" }).compareDocumentPosition(didnt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(didnt);
    expect(onChange).toHaveBeenCalledWith("didnt-have-it");
  });

  it("shows Didn't have it pressed with no score checked, and keeps 1 reachable by keyboard", () => {
    render(<VerdictButtons value="didnt-have-it" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Didn't have it" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true")).toHaveLength(0);
    expect(screen.getByRole("radio", { name: "1" })).toHaveAttribute("tabindex", "0");
  });

  it("moves only between 1 and 10 with the arrow keys", async () => {
    const onChange = vi.fn();
    render(<VerdictButtons value={10} onChange={onChange} />);
    screen.getByRole("radio", { name: "10" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(screen.getByRole("radio", { name: "10" })).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(onChange).not.toHaveBeenCalledWith("didnt-have-it");
  });
});

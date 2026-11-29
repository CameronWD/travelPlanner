import { describe, it, expect } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormSection, hasErrorIn } from "./form-section";

const section = () => document.querySelector("[data-slot='form-section']") as HTMLDetailsElement;

describe("FormSection", () => {
  it("is closed by default and shows its summary beside the title", () => {
    render(
      <FormSection title="Cost" summary="$250.00 · paid">
        <input aria-label="Cost amount" />
      </FormSection>,
    );
    expect(section().tagName).toBe("DETAILS");
    expect(section().open).toBe(false);
    expect(section().querySelector("summary")).toHaveTextContent("Cost$250.00 · paid");
    expect(screen.getByRole("group", { name: "Cost" })).toBe(section());
  });

  it("keeps its content in the DOM while closed", () => {
    render(
      <FormSection title="More">
        <input aria-label="Notes" />
      </FormSection>,
    );
    expect(section().open).toBe(false);
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).not.toBeVisible();
  });

  it("opens at mount when defaultOpen or forceOpen is set", () => {
    const { unmount } = render(<FormSection title="Journey" defaultOpen>x</FormSection>);
    expect(section().open).toBe(true);
    unmount();
    render(<FormSection title="More" forceOpen>x</FormSection>);
    expect(section().open).toBe(true);
  });

  it("forceOpen turning true opens it, even after the Traveller closed it", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<FormSection title="Cost" defaultOpen>x</FormSection>);
    await user.click(screen.getByText("Cost"));
    expect(section().open).toBe(false);
    rerender(<FormSection title="Cost" defaultOpen forceOpen>x</FormSection>);
    expect(section().open).toBe(true);
  });

  it("forceOpen turning false again leaves it open", () => {
    const { rerender } = render(<FormSection title="Cost">x</FormSection>);
    rerender(<FormSection title="Cost" forceOpen>x</FormSection>);
    rerender(<FormSection title="Cost" forceOpen={false}>x</FormSection>);
    expect(section().open).toBe(true);
  });

  it("a field the browser flags inside a closed section opens it, and it stays open across renders", () => {
    const { rerender } = render(
      <FormSection title="More">
        <input aria-label="Book by" type="date" />
      </FormSection>,
    );
    expect(section().open).toBe(false);
    fireEvent.invalid(screen.getByLabelText("Book by"));
    expect(section().open).toBe(true);
    rerender(
      <FormSection title="More" summary="changed">
        <input aria-label="Book by" type="date" />
      </FormSection>,
    );
    expect(section().open).toBe(true);
  });

  it("closed by hand after a flagged field, the next flag opens it again", async () => {
    const user = userEvent.setup();
    render(
      <FormSection title="More">
        <input aria-label="Book by" type="date" />
      </FormSection>,
    );
    fireEvent.invalid(screen.getByLabelText("Book by"));
    await user.click(screen.getByText("More"));
    await waitFor(() => expect(section().open).toBe(false));
    fireEvent.invalid(screen.getByLabelText("Book by"));
    expect(section().open).toBe(true);
  });

  it("hasErrorIn counts a key only when it holds a message", () => {
    expect(hasErrorIn({ notes: [] }, ["notes"])).toBe(false);
    expect(hasErrorIn({ notes: ["Too long."] }, ["bookBy", "notes"])).toBe(true);
    expect(hasErrorIn({ notes: ["Too long."] }, ["bookBy"])).toBe(false);
  });

  it("a defaultOpen that changes after mount does not close it", () => {
    const { rerender } = render(<FormSection title="Cost" defaultOpen>x</FormSection>);
    rerender(<FormSection title="Cost" defaultOpen={false}>x</FormSection>);
    expect(section().open).toBe(true);
  });
});

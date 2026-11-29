import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setMatchMedia } from "@/test/setup";

const actions = vi.hoisted(() => ({
  saveAsTemplate: vi.fn(),
  applyTemplate: vi.fn(async () => ({ success: true })),
  deleteTemplate: vi.fn(),
}));
vi.mock("@/server/actions/checklists", () => actions);

import { PackingTemplatesBar } from "./packing-templates-bar";

const templates = [
  { id: "t1", name: "Beach week", itemCount: 12 },
  { id: "t2", name: "City break", itemCount: 1 },
] as never;

describe("PackingTemplatesBar apply menu", () => {
  const desktop = window.matchMedia;
  afterEach(() => {
    window.matchMedia = desktop;
    vi.clearAllMocks();
  });

  it("on a desktop it is a menu and a pick applies the template", async () => {
    render(<PackingTemplatesBar tripId="trip" templates={templates} />);
    await userEvent.click(screen.getByRole("button", { name: "Apply Template" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /City break/ }));
    expect(actions.applyTemplate).toHaveBeenCalledWith("trip", "t2");
  });

  it("on a phone it is a sheet, a pick applies the template and closes it", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    render(<PackingTemplatesBar tripId="trip" templates={templates} />);
    await userEvent.click(screen.getByRole("button", { name: "Apply Template" }));
    expect(screen.getByRole("dialog", { name: "Packing templates" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Beach week/ }));
    expect(actions.applyTemplate).toHaveBeenCalledWith("trip", "t1");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Packing templates" })).toBeNull());
  });

  it("on a phone a row's delete button asks first and leaves the sheet open", async () => {
    setMatchMedia((q) => q === "(min-width: 640px)");
    render(<PackingTemplatesBar tripId="trip" templates={templates} />);
    await userEvent.click(screen.getByRole("button", { name: "Apply Template" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete Template Beach week" }));
    expect(await screen.findByRole("dialog", { name: "Delete Template" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(2);
    expect(screen.getByRole("button", { name: /^Beach week/, hidden: true })).toBeInTheDocument();
    expect(actions.deleteTemplate).not.toHaveBeenCalled();
    expect(actions.applyTemplate).not.toHaveBeenCalled();
  });
});

describe("PackingTemplatesBar save dialog: closing with changes", () => {
  afterEach(() => vi.clearAllMocks());

  async function openSave() {
    render(<PackingTemplatesBar tripId="trip" templates={templates} />);
    await userEvent.click(screen.getByRole("button", { name: /save.*template/i }));
    return screen.findByRole("dialog", { name: "Save as Template" });
  }

  it("closes on Escape with no prompt when nothing was typed", async () => {
    await openSave();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Save as Template" })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("asks on Escape once a name has been typed", async () => {
    await openSave();
    await userEvent.type(screen.getByLabelText(/template name/i), "x");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Save as Template" })).toBeInTheDocument();
  });

  it("Cancel closes without asking even with a name typed", async () => {
    await openSave();
    await userEvent.type(screen.getByLabelText(/template name/i), "x");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Save as Template" })).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });
});

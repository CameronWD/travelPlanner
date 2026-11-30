import * as React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { setMatchMedia } from "@/test/setup";
import { Sheet, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DragSheetContent } from "@/components/plan/drag-sheet-content";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuLabel,
  ResponsiveMenuSeparator,
  ResponsiveMenuTrigger,
} from "./responsive-menu";

function Menu({ onPick = () => {}, onKeep, disabledPick }: { onPick?: () => void; onKeep?: () => void; disabledPick?: () => void }) {
  return (
    <ResponsiveMenu>
      <ResponsiveMenuTrigger asChild>
        <button type="button">Open</button>
      </ResponsiveMenuTrigger>
      <ResponsiveMenuContent align="start" title="Card actions">
        <ResponsiveMenuLabel>Things</ResponsiveMenuLabel>
        <ResponsiveMenuSeparator />
        <ResponsiveMenuItem onSelect={onPick}>Edit</ResponsiveMenuItem>
        <ResponsiveMenuItem
          onSelect={(e) => {
            e.preventDefault();
            onKeep?.();
          }}
        >
          Keep open
        </ResponsiveMenuItem>
        <ResponsiveMenuItem disabled onSelect={disabledPick}>
          Off
        </ResponsiveMenuItem>
      </ResponsiveMenuContent>
    </ResponsiveMenu>
  );
}

function MenuOpeningADialog() {
  const [formOpen, setFormOpen] = React.useState(false);
  return (
    <>
      <ResponsiveMenu>
        <ResponsiveMenuTrigger asChild>
          <button type="button">Open</button>
        </ResponsiveMenuTrigger>
        <ResponsiveMenuContent>
          <ResponsiveMenuItem onSelect={() => setFormOpen(true)}>Edit</ResponsiveMenuItem>
        </ResponsiveMenuContent>
      </ResponsiveMenu>
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Edit form</DialogTitle>
          <input aria-label="Name" />
        </DialogContent>
      </Dialog>
    </>
  );
}

describe("ResponsiveMenu, phone form", () => {
  beforeEach(() => {
    setMatchMedia((query) => query === "(min-width: 640px)");
  });

  it("opens as a dialog named by its title, with button rows in a group", async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const sheet = screen.getByRole("dialog", { name: "Card actions" });
    expect(sheet).not.toHaveAttribute("align");
    const group = within(sheet).getByRole("group");
    expect(within(group).getByRole("button", { name: "Edit" })).toHaveClass("min-h-11");
    expect(within(group).getByText("Things")).toBeInTheDocument();
    expect(within(group).getByRole("separator")).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("names the sheet Menu when there is no title", async () => {
    render(<MenuOpeningADialog />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
  });

  it("picking a row calls onSelect and closes the sheet", async () => {
    const onPick = vi.fn();
    render(<Menu onPick={onPick} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onPick).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("a second tap while the sheet slides away does not run the pick again", async () => {
    const onPick = vi.fn();
    render(<Menu onPick={onPick} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const row = screen.getByRole("button", { name: "Edit" });
    act(() => {
      row.click();
      row.click();
    });
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("a row whose onSelect prevents default keeps the sheet open", async () => {
    const onKeep = vi.fn();
    render(<Menu onKeep={onKeep} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByRole("button", { name: "Keep open" }));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "Card actions" })).toBeInTheDocument();
  });

  it("a disabled row does nothing", async () => {
    const disabledPick = vi.fn();
    render(<Menu disabledPick={disabledPick} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(disabledPick).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Card actions" })).toBeInTheDocument();
  });

  it("a disabled asChild row does not fire either", async () => {
    const onSelect = vi.fn();
    render(
      <ResponsiveMenu>
        <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
        <ResponsiveMenuContent>
          <ResponsiveMenuItem asChild disabled onSelect={onSelect}>
            <a href="#off">Off link</a>
          </ResponsiveMenuItem>
        </ResponsiveMenuContent>
      </ResponsiveMenu>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const link = screen.getByRole("link", { name: "Off link" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(link);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("an asChild link row stays a link and closes the sheet when followed", async () => {
    render(
      <ResponsiveMenu>
        <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
        <ResponsiveMenuContent>
          <ResponsiveMenuItem asChild>
            <a href="#help">Help</a>
          </ResponsiveMenuItem>
        </ResponsiveMenuContent>
      </ResponsiveMenu>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const link = screen.getByRole("link", { name: "Help" });
    expect(link).toHaveAttribute("href", "#help");
    await userEvent.click(link);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("drops the dropdown's className but keeps a forced light theme", async () => {
    render(
      <ResponsiveMenu>
        <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
        <ResponsiveMenuContent data-theme="light" className="light min-w-56">
          <ResponsiveMenuItem>One</ResponsiveMenuItem>
        </ResponsiveMenuContent>
      </ResponsiveMenu>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const sheet = screen.getByRole("dialog");
    expect(sheet).toHaveAttribute("data-theme", "light");
    expect(sheet).toHaveClass("light");
    expect(sheet).not.toHaveClass("min-w-56");
  });

  it("works controlled through open and onOpenChange", async () => {
    const onOpenChange = vi.fn();
    function Controlled() {
      const [open, setOpen] = React.useState(false);
      return (
        <ResponsiveMenu
          open={open}
          onOpenChange={(o) => {
            onOpenChange(o);
            setOpen(o);
          }}
        >
          <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
          <ResponsiveMenuContent>
            <ResponsiveMenuItem>One</ResponsiveMenuItem>
          </ResponsiveMenuContent>
        </ResponsiveMenu>
      );
    }
    render(<Controlled />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "One" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it("inside an open sheet it is menu height, and closing it leaves the outer sheet open (Review Focus 1)", async () => {
    const onPick = vi.fn();
    render(
      <Sheet open onOpenChange={() => {}}>
        <DragSheetContent onDismiss={() => {}} aria-describedby={undefined}>
          <SheetTitle>Stay</SheetTitle>
          <Menu onPick={onPick} />
        </DragSheetContent>
      </Sheet>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const menu = screen.getByRole("dialog", { name: "Card actions" });
    expect(menu).not.toHaveClass("min-h-[90dvh]");
    await userEvent.click(within(menu).getByRole("button", { name: "Edit" }));
    expect(onPick).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Card actions" })).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Stay" })).toBeInTheDocument();
  });

  it("Escape inside an open Dialog closes only the menu (Review Focus 1)", async () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>All costs</DialogTitle>
          <Menu />
        </DialogContent>
      </Dialog>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog", { name: "Card actions" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Card actions" })).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "All costs" })).toBeInTheDocument();
  });

  it("after a pick that opens a dialog, focus stays in that dialog, not on the trigger (Review Focus 2)", async () => {
    render(<MenuOpeningADialog />);
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    const triggerFocused = vi.fn();
    trigger.addEventListener("focus", triggerFocused);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const form = await screen.findByRole("dialog", { name: "Edit form" });
    await new Promise((r) => setTimeout(r, 20));
    expect(triggerFocused).not.toHaveBeenCalled();
    expect(trigger).not.toHaveFocus();
    expect(form).toContainElement(document.activeElement as HTMLElement);
  });

  it("after a pick that opens no dialog, focus returns to the trigger", async () => {
    render(<Menu />);
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("inside an open Dialog, a pick that opens no dialog returns focus to the trigger", async () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>All costs</DialogTitle>
          <Menu />
        </DialogContent>
      </Dialog>,
    );
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Card actions" })).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("reopened by a controlled parent after a pick, Escape returns focus to the trigger", async () => {
    function Controlled() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Reopen
          </button>
          <ResponsiveMenu open={open} onOpenChange={setOpen}>
            <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
            <ResponsiveMenuContent>
              <ResponsiveMenuItem>One</ResponsiveMenuItem>
            </ResponsiveMenuContent>
          </ResponsiveMenu>
        </>
      );
    }
    render(<Controlled />);
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "One" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("names the sheet once, and a caller's aria-labelledby and aria-describedby win", async () => {
    render(
      <>
        <h2 id="own-name">Own name</h2>
        <p id="own-help">Own help</p>
        <ResponsiveMenu>
          <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
          <ResponsiveMenuContent title="Card actions" aria-labelledby="own-name" aria-describedby="own-help">
            <ResponsiveMenuItem>One</ResponsiveMenuItem>
          </ResponsiveMenuContent>
        </ResponsiveMenu>
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const sheet = screen.getByRole("dialog", { name: "Own name" });
    expect(sheet).toHaveAttribute("aria-describedby", "own-help");
    expect(sheet).not.toHaveAttribute("aria-label");
    expect(within(sheet).getByRole("group")).not.toHaveAttribute("aria-label");
  });

  it("without caller aria props the sheet is named by its title alone", async () => {
    render(<Menu />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const sheet = screen.getByRole("dialog", { name: "Card actions" });
    expect(sheet).not.toHaveAttribute("aria-label");
    expect(sheet).not.toHaveAttribute("aria-describedby");
    expect(within(sheet).getByRole("group")).not.toHaveAttribute("aria-label");
  });

  it("forwards an item's ref to its row", async () => {
    const ref = React.createRef<HTMLElement>();
    render(
      <ResponsiveMenu>
        <ResponsiveMenuTrigger>Open</ResponsiveMenuTrigger>
        <ResponsiveMenuContent>
          <ResponsiveMenuItem ref={ref}>One</ResponsiveMenuItem>
        </ResponsiveMenuContent>
      </ResponsiveMenu>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(ref.current).toBe(screen.getByRole("button", { name: "One" }));
  });

  it("a disabled trigger does nothing", async () => {
    render(
      <ResponsiveMenu>
        <ResponsiveMenuTrigger disabled>Open</ResponsiveMenuTrigger>
        <ResponsiveMenuContent>
          <ResponsiveMenuItem>One</ResponsiveMenuItem>
        </ResponsiveMenuContent>
      </ResponsiveMenu>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("after Escape, focus returns to the trigger", async () => {
    render(<Menu />);
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe("ResponsiveMenu, desktop form", () => {
  it("renders an anchored menu with menuitems and passes align through", async () => {
    setMatchMedia(true);
    const onPick = vi.fn();
    render(<Menu onPick={onPick} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const menu = screen.getByRole("menu");
    expect(menu).toHaveAttribute("data-align", "start");
    expect(menu).not.toHaveAttribute("title");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Edit" }));
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});

function MenuThatDisablesItsTrigger({ after = 0 }: { after?: number }) {
  const [busy, setBusy] = React.useState(false);
  return (
    <ResponsiveMenu>
      <ResponsiveMenuTrigger asChild>
        <button type="button" disabled={busy}>
          Open
        </button>
      </ResponsiveMenuTrigger>
      <ResponsiveMenuContent title="Modes">
        <ResponsiveMenuItem onSelect={() => (after ? setTimeout(() => setBusy(true), after) : setBusy(true))}>Walk</ResponsiveMenuItem>
      </ResponsiveMenuContent>
    </ResponsiveMenu>
  );
}

function MenuThatRemovesItself({ onGone }: { onGone?: () => void }) {
  const [gone, setGone] = React.useState(false);
  if (gone) return null;
  return (
    <ResponsiveMenu>
      <ResponsiveMenuTrigger asChild>
        <button type="button">Open</button>
      </ResponsiveMenuTrigger>
      <ResponsiveMenuContent title="Move to list">
        <ResponsiveMenuItem
          onSelect={() => {
            setGone(true);
            onGone?.();
          }}
        >
          Move
        </ResponsiveMenuItem>
      </ResponsiveMenuContent>
    </ResponsiveMenu>
  );
}

function NestedSheets() {
  const [ideaOpen, setIdeaOpen] = React.useState(true);
  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Munich</DialogTitle>
        <Dialog open={ideaOpen} onOpenChange={setIdeaOpen}>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Idea</DialogTitle>
            <MenuThatRemovesItself onGone={() => setIdeaOpen(false)} />
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

describe.each([
  ["phone", (query: string) => query === "(min-width: 640px)"],
  ["desktop", () => true],
] as const)("ResponsiveMenu, %s form: focus never rests on body after a close", (_form, media) => {
  beforeEach(() => setMatchMedia(media));

  it("a trigger disabled by the pick hands focus to main", async () => {
    render(
      <main tabIndex={-1}>
        <MenuThatDisablesItsTrigger />
      </main>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByText("Walk"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")));
  });

  it("a trigger disabled just after it got focus back hands focus to main", async () => {
    render(
      <main tabIndex={-1}>
        <MenuThatDisablesItsTrigger after={150} />
      </main>,
    );
    const trigger = screen.getByRole("button", { name: "Open" });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByText("Walk"));
    await waitFor(() => expect(trigger).toHaveFocus());
    await waitFor(() => expect(trigger).toBeDisabled());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")));
  });

  it("a trigger removed by the pick hands focus to main", async () => {
    render(
      <main tabIndex={-1}>
        <MenuThatRemovesItself />
      </main>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByText("Move"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")));
  });

  it("inside a parent dialog, a removed trigger hands focus to that dialog", async () => {
    render(
      <main tabIndex={-1}>
        <Dialog open onOpenChange={() => {}}>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>All costs</DialogTitle>
            <MenuThatRemovesItself />
          </DialogContent>
        </Dialog>
      </main>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByText("Move"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "All costs" })));
  });

  it("when the pick also closes the dialog holding the trigger, focus goes to the dialog still open", async () => {
    render(
      <main tabIndex={-1}>
        <NestedSheets />
      </main>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByText("Move"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Idea" })).not.toBeInTheDocument());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Munich" })));
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { SPRING_POP } from "@/lib/motion";
import { setMatchMedia } from "@/test/setup";

// Task 16 (spec H4): the desktop (sm+) dialog pop is a Motion spring instead
// of the CSS tp-pop-in keyframe. Mocked the same way calendar-views.test.tsx
// mocks motion/react — a plain div standing in for m.div, and a
// controllable useReducedMotion — so these tests can assert on the spring
// props without a real animation running in jsdom.
const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn(() => false) }));
let lastSpringProps: { initial?: unknown; animate?: unknown; transition?: unknown } | undefined;

vi.mock("motion/react", () => ({
  m: {
    div: ({
      children,
      className,
      initial,
      animate,
      transition,
    }: {
      children?: React.ReactNode;
      className?: string;
      initial?: unknown;
      animate?: unknown;
      transition?: unknown;
    }) => {
      lastSpringProps = { initial, animate, transition };
      return (
        <div data-testid="dialog-spring" className={className}>
          {children}
        </div>
      );
    },
  },
  useReducedMotion: () => useReducedMotionMock(),
}));

import {
  Dialog,
  DIALOG_DESTRUCTIVE_CLASS,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
  useDialogDirty,
} from "./dialog";
import { Sheet, SheetContent, SheetTitle } from "./sheet";
import { ConfirmDialog } from "./confirm-dialog";
import { Field } from "./field";
import { Checkbox } from "./checkbox";
import { nearestPositionedAncestor } from "@/test/helpers/containing-block";
import { installVV, removeVV, runFramesSynchronously, setInnerHeight, type FakeVisualViewport } from "@/test/helpers/visual-viewport";

function Example() {
  return (
    <Dialog>
      <DialogTrigger>Open dialog</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite traveller</DialogTitle>
          <DialogDescription>Share this trip by email.</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}

describe("Dialog", () => {
  it("does not render content when closed", () => {
    render(<Example />);
    expect(screen.queryByText("Invite traveller")).not.toBeInTheDocument();
  });

  it("opens on trigger click", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    expect(
      await screen.findByRole("dialog"),
    ).toBeInTheDocument();
    expect(screen.getByText("Invite traveller")).toBeInTheDocument();
  });

  it("closes via the close button", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Invite traveller")).not.toBeInTheDocument();
  });

  it("closes on escape", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");
    expect(screen.queryByText("Invite traveller")).not.toBeInTheDocument();
  });

  it("keeps the close button outside the scrollable body", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    const close = screen.getByRole("button", { name: /close/i });
    expect(close).toBeInTheDocument();
    expect(close.closest('[class*="overflow-y-auto"]')).toBeNull();
  });

  it("keeps a long title clear of the Close button at every width (LA-131)", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust dates for Rovaniemi (Lapland)</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    const header = screen.getByText("Adjust dates for Rovaniemi (Lapland)").closest("[data-slot='dialog-header']")!;
    const close = screen.getByRole("button", { name: /close/i });
    // Close is 44px (size-11), inset 16px on a phone and 20px from sm: its left edge is 64px in from the frame.
    expect(close.className.split(/\s+/)).toEqual(expect.arrayContaining(["size-11", "right-4", "sm:right-5"]));
    // The header's right padding must cover that at both tiers: pr-18 = 72px, 8px of air past the
    // button, and nothing with an sm: prefix may reset the right side (sm:px-6 was the leak —
    // Tailwind emits variant rules after plain utilities, so it overrode pr-16 from 640px up).
    const classes = header.className.split(/\s+/);
    expect(classes).toContain("pr-18");
    expect(classes).toContain("min-h-12");
    // A title that wraps to two lines would otherwise sit flush under the sheet's handle once the header docks.
    expect(classes).toContain("py-1.5");
    expect(classes).not.toContain("min-h-[72px]");
    expect(classes.filter((c) => /^sm:(px|pr)-/.test(c))).toEqual([]);
  });

  it("is a bottom-sheet on mobile and a centered modal on desktop", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    expect(content.className).toContain("rounded-t-2xl");
    expect(content.className).toContain("sm:rounded-2xl");
  });

  it("caps the sheet height so a tall form scrolls within it", () => {
    render(
      <Dialog open>
        <DialogContent><DialogTitle>X</DialogTitle></DialogContent>
      </Dialog>,
    );
    const content = screen.getByRole("dialog");
    expect(content.className).toContain("max-h-[90dvh]");
  });

  it("renders a sticky header that docks flush with the true top edge", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    // WebKit and Blink both measure a sticky inset from inside the scroll
    // body's padding (measured at 402×874: top-0 docked 14px down), so the
    // header's inset is minus that padding, tier for tier, to leave no strip
    // above it for scrolled rows to show through.
    const header = screen.getByText("Invite traveller").closest<HTMLElement>('[data-slot="dialog-header"]')!;
    const headerClasses = header.className.split(/\s+/);
    expect(headerClasses).toEqual(expect.arrayContaining(["sticky", "-top-3.5", "sm:-top-6"]));
    expect(headerClasses).not.toContain("top-0");
    const bodyClasses = content.querySelector<HTMLElement>('[data-slot="dialog-body"]')!.className.split(/\s+/);
    expect(bodyClasses).toEqual(expect.arrayContaining(["pt-3.5", "sm:pt-6"]));
  });

  it("keeps scrolled content from ever showing through or above the pinned header", async () => {
    // jsdom has no layout engine, so this can't drive a real scroll and read
    // pixels back (see the fix-round-2 report for the in-browser scroll
    // verification). What it CAN pin is the structural invariants that make
    // "nothing peeks" true regardless of a browser's exact sticky-tracking
    // behaviour: the header paints above in-flow siblings (z-10) with an
    // opaque backdrop (bg-background), and is the scroll body's *first*
    // child, so nothing in document flow ever precedes it into the padding
    // strip above it.
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    const header = screen.getByText("Invite traveller").closest("[class*='sticky']") as HTMLElement;
    expect(header.className).toContain("z-10");
    expect(header.className).toContain("bg-background");

    const scrollBody = content.querySelector('[class*="overflow-y-auto"]') as HTMLElement;
    expect(scrollBody.firstElementChild).toBe(header);
  });

  it("gives the header breathing room below the title", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    const header = screen.getByText("Invite traveller").closest("div");
    // Breathing room is now a margin on the sticky header itself, not bottom
    // padding, and applies uniformly rather than differing by breakpoint.
    expect(header?.className).toContain("mb-1");
  });

  it("covers the top padding strip above the sticky header during iOS elastic overscroll", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    const header = screen.getByText("Invite traveller").closest("div");
    expect(header?.className).toContain("before:bg-background");
  });

  it("gives the scroll body sole ownership of the top inset — the header carries none of its own (LA-024)", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    // The header must not duplicate the scroll body's own top padding (that
    // doubled the visible inset), and must not cancel it with a negative
    // top margin either (that's what broke LA-024 — see dialog.tsx).
    const header = screen.getByText("Invite traveller").closest("[class*='sticky']") as HTMLElement;
    expect(header.className).not.toMatch(/(?<!-)\bpt-3\.5\b/);
    expect(header.className).not.toMatch(/sm:pt-6\b/);
    expect(header.className).not.toMatch(/-mt-3\.5|sm:-mt-6/);

    // The scroll body is the sole, uncancelled owner of the top inset.
    const scrollBody = content.querySelector('[class*="overflow-y-auto"]') as HTMLElement;
    expect(scrollBody.className).toMatch(/(?<!-)\bpt-3\.5\b/);
    expect(scrollBody.className).toMatch(/sm:pt-6\b/);
  });

  it("pads the scroll body for the mobile safe-area inset", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    const scrollBody = content.querySelector('[class*="overflow-y-auto"]');
    expect(scrollBody?.className).toContain("safe-area-inset-bottom");
  });

  it("header never shrinks under overflowing content", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    const header = screen.getByText("Invite traveller").closest("[class*='sticky']") as HTMLElement;
    expect(header.className).toContain("shrink-0");
  });

  it("centred dialog uses the shared dialog width", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    expect(content.className).toContain("sm:max-w-dialog");
  });
});

describe("Dialog scroll containment (spec 2026-10-04 §G)", () => {
  // Reproduced in-browser (Item dialog, 1920×911 and 390×844): clicking a
  // visually-hidden control — the Attachments "Add file" input, a Checkbox —
  // whose containing block was the fixed frame made Chromium scroll the
  // *frame* to reveal it (overflow: hidden is still programmatically
  // scrollable). The frame slid up 302px (607px on a phone), carrying header
  // and body with it and leaving the footer mid-dialog over blank background
  // until the dialog closed. jsdom has no layout, so these pin the two
  // invariants that make it impossible.
  function renderWithCheckbox() {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Item</DialogTitle>
          </DialogHeader>
          <Checkbox label="Hide from shared links" />
          <DialogFooter>
            <button type="button">Cancel</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    return screen.getByRole("dialog");
  }

  it("makes the scroll body the containing block for absolutely positioned controls inside it", () => {
    const content = renderWithCheckbox();
    const body = content.querySelector<HTMLElement>('[data-slot="dialog-body"]');
    expect(body).not.toBeNull();
    expect(body!.className).toContain("overflow-y-auto");
    // The Checkbox's native input is sr-only (position: absolute). Anchored to
    // the scroll body it scrolls with its row, so focus scrolling moves the
    // body — never the frame.
    const input = screen.getByRole("checkbox", { name: "Hide from shared links" });
    expect(nearestPositionedAncestor(input)).toBe(body);
  });

  it("clips the frame without making it a scroll container, wherever overflow: clip is supported", () => {
    const content = renderWithCheckbox();
    const classes = content.className.split(/\s+/);
    // overflow-hidden stays as the fallback (Safari < 16 would drop an
    // unsupported `overflow: clip` and stop clipping the rounded corners).
    expect(classes).toContain("overflow-hidden");
    expect(classes).toContain("supports-[overflow:clip]:overflow-clip");
  });
});

describe("Scroll-aware edges (spec 2026-10-04 §G)", () => {
  const FOOTER_EDGE =
    "sm:group-data-[more-below]/dialog-body:shadow-[0_-2px_0_var(--color-border),0_-10px_16px_-10px_hsl(var(--shadow-ink)/0.3)]";
  const HEADER_EDGE =
    "group-data-[scrolled]/dialog-body:shadow-[0_2px_0_var(--color-border),0_10px_16px_-10px_hsl(var(--shadow-ink)/0.3)]";

  function renderTall() {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Item</DialogTitle>
          </DialogHeader>
          <p>Body copy</p>
          <DialogFooter>
            <button type="button">Cancel</button>
            <button type="submit">Save changes</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    const body = screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-body"]')!;
    const header = screen.getByText("Edit Item").closest<HTMLElement>('[data-slot="dialog-header"]')!;
    const footer = screen.getByRole("button", { name: "Save changes" }).closest<HTMLElement>('[data-slot="dialog-footer"]')!;
    return { body, header, footer };
  }

  function size(el: HTMLElement, scrollHeight: number, clientHeight: number) {
    Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
    Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
  }

  it("names the scroll body as the group its sticky edges style off", () => {
    const { body } = renderTall();
    expect(body.className.split(/\s+/)).toContain("group/dialog-body");
  });

  it("tracks which edges have content hidden past them", () => {
    const { body } = renderTall();
    // jsdom lays nothing out, so a fresh body measures 0×0: nothing hidden.
    expect(body.hasAttribute("data-more-below")).toBe(false);
    expect(body.hasAttribute("data-scrolled")).toBe(false);

    size(body, 1282, 770);
    body.scrollTop = 250;
    fireEvent.scroll(body);
    expect(body.hasAttribute("data-more-below")).toBe(true);
    expect(body.hasAttribute("data-scrolled")).toBe(true);

    body.scrollTop = 512;
    fireEvent.scroll(body);
    expect(body.hasAttribute("data-more-below")).toBe(false);
    expect(body.hasAttribute("data-scrolled")).toBe(true);
  });

  it("gives the footer a 2px rule and a soft upward shadow while content hides beneath it", () => {
    const { footer } = renderTall();
    expect(footer.className).toContain(FOOTER_EDGE);
    expect(footer.className.split(/\s+/)).not.toContain(FOOTER_EDGE.slice("sm:".length));
  });

  it("mirrors it on the header once the body is scrolled", () => {
    const { header } = renderTall();
    expect(header.className).toContain(HEADER_EDGE);
  });

  it("fades both edges in and out, instantly under reduced motion", () => {
    const { header, footer } = renderTall();
    for (const edge of [header, footer]) {
      const classes = edge.className.split(/\s+/);
      expect(classes).toContain("transition-shadow");
      expect(classes).toContain("duration-[var(--dur-base)]");
      expect(classes).toContain("motion-reduce:transition-none");
    }
  });
});

describe("DialogContent size", () => {
  function renderSize(size?: "md" | "lg" | "full") {
    render(
      <Dialog open>
        <DialogContent size={size}>
          <DialogTitle>X</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    return screen.getByRole("dialog");
  }

  it("defaults to the standard dialog width", () => {
    const content = renderSize(undefined);
    const classes = content.className.split(/\s+/);
    expect(classes).toContain("sm:max-w-dialog");
    expect(classes).not.toContain("sm:max-w-dialog-lg");
    expect(content.className).toContain("max-h-[90dvh]");
    expect(content.className).toContain("sm:max-h-[85vh]");
  });

  it('size="lg" swaps in the wide dialog width, keeping the sheet height caps', () => {
    const content = renderSize("lg");
    const classes = content.className.split(/\s+/);
    expect(classes).toContain("sm:max-w-dialog-lg");
    expect(classes).not.toContain("sm:max-w-dialog");
    expect(content.className).toContain("max-h-[90dvh]");
    expect(content.className).toContain("sm:max-h-[85vh]");
  });

  it('size="full" is near-full-screen from sm and edge-to-edge on a phone (spec 2026-10-04 §C)', () => {
    const content = renderSize("full");
    const classes = content.className.split(/\s+/);
    expect(classes).toEqual(
      expect.arrayContaining(["sm:w-[92vw]", "sm:h-[92vh]", "sm:max-h-[92vh]", "max-sm:h-[100dvh]", "max-sm:max-h-[100dvh]", "max-sm:rounded-none"]),
    );
    expect(classes).not.toContain("sm:max-h-[85vh]");
    expect(classes).not.toContain("sm:w-[calc(100%-2rem)]");
    expect(classes.some((c) => c.startsWith("sm:max-w-dialog"))).toBe(false);
  });

  it('size="full" stretches the scroll body so a flex-1 child fills the dialog', () => {
    const body = renderSize("full").querySelector(".overflow-y-auto")!;
    expect(body.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex-1", "min-h-0"]));
  });

  it("other sizes leave the scroll body at its content height", () => {
    const body = renderSize("lg").querySelector(".overflow-y-auto")!;
    expect(body.className.split(/\s+/)).not.toContain("flex-1");
  });
});

describe("DialogFooter", () => {
  it("lays buttons side-by-side: equal halves on mobile, right-aligned on desktop, primary last in DOM", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <DialogFooter>
            <button>Cancel</button>
            <button>Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );

    const footer = screen.getByRole("button", { name: "Cancel" }).closest("div")!;
    // Row at all widths (not stacked).
    expect(footer.className).toContain("flex-row");
    expect(footer.className).not.toContain("flex-col");
    // Mobile: equal halves. Desktop: natural width, right-aligned.
    expect(footer.className).toContain("[&>*]:flex-1");
    expect(footer.className).toContain("sm:justify-end");
    expect(footer.className).toContain("sm:[&>*]:flex-initial");

    // DOM order preserved: Cancel precedes the primary action.
    const buttons = footer.querySelectorAll("button");
    expect(buttons[0]).toHaveTextContent("Cancel");
    expect(buttons[1]).toHaveTextContent("Save");
  });

  it("docks from sm only: on a phone it is the last thing in the scroll body", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <DialogFooter>
            <button>Cancel</button>
            <button>Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );

    const footer = screen.getByRole("button", { name: "Cancel" }).closest("div")!;
    const classes = footer.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["sm:sticky", "sm:bottom-0", "bg-background"]));
    expect(classes).not.toContain("sticky");
    expect(classes).not.toContain("bottom-0");
  });

  it("is the only space beneath its controls: its own max(0.75rem, safe-area) padding", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <DialogFooter>
            <button>Cancel</button>
            <button>Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );

    const footer = screen.getByRole("button", { name: "Cancel" }).closest<HTMLElement>('[data-slot="dialog-footer"]')!;
    const classes = footer.className.split(/\s+/);
    expect(classes).toContain("pb-[max(0.75rem,env(safe-area-inset-bottom))]");
    // Nothing reaches below it any more: no negative margin into the body's
    // padding, no shadow covering one, no pseudo hanging past the content.
    expect(footer.className).not.toMatch(/(^|\s|:)-mb-/);
    expect(footer.className).not.toContain("_0_var(--color-background)");
    expect(footer.className).not.toMatch(/\bafter:/);
  });

  it("the scroll body adds no bottom padding of its own while it holds a DialogFooter", () => {
    // A sticky footer docks at the scroll body's padding edge (WebKit and
    // Blink, measured at 402×874), so any body padding is a gap under the
    // docked footer and lifts it over the last field at the end. jsdom can't
    // apply Tailwind, so this pins both halves of the rule: the body's
    // padding is cancelled by a `:has` rule, and that selector matches the
    // body exactly when a footer is inside it.
    const FOOTER_PRESENT = ':has([data-slot="dialog-footer"])';
    const { rerender } = render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <form>
            <p>Fields</p>
            <DialogFooter>
              <button>Save</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>,
    );
    const body = screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-body"]')!;
    const classes = body.className.split(/\s+/);
    expect(classes).toContain("has-[[data-slot=dialog-footer]]:pb-0");
    expect(classes).toContain("pb-[calc(1.375rem+env(safe-area-inset-bottom))]");
    expect(body.matches(FOOTER_PRESENT)).toBe(true);

    rerender(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <p>No footer</p>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-body"]')!.matches(FOOTER_PRESENT)).toBe(false);
  });

  it("the scroll body can never be panned sideways, nor hand a sideways pan on to the page", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    const body = screen.getByRole("dialog").querySelector<HTMLElement>('[data-slot="dialog-body"]')!;
    expect(body.className.split(/\s+/)).toEqual(expect.arrayContaining(["overflow-y-auto", "overflow-x-hidden", "overscroll-x-none"]));
  });

  it("scroll body carries sm:scroll-pb-24 beside its docked footer (the focus-reveal tests hold the real no-cover guarantee)", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <DialogFooter>
            <button>Cancel</button>
            <button>Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );

    const footer = screen.getByRole("button", { name: "Save" }).closest("div")!;
    expect(footer.className).toContain("sm:sticky");
    const body = footer.parentElement as HTMLElement;
    const bodyClasses = body.className.split(/\s+/);
    expect(bodyClasses).toContain("sm:scroll-pb-24");
    expect(bodyClasses).not.toContain("scroll-pb-24");
  });

  it("footer buttons wrap instead of overflowing a 360px sheet", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test</DialogTitle>
          <DialogFooter>
            <button>Cancel</button>
            <button>Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );

    const footer = screen.getByRole("button", { name: "Save" }).closest("div")!;
    expect(footer.className).toContain("flex-wrap");
  });

  // LA-011 (Stage 2): scrolled to the end, the last field already clears the
  // footer (measured in-browser: 24px). The real leak is focus: a field that
  // peeks above the sticky footer counts as "visible" to the browser, so
  // focusing or tapping it scrolls nothing and it stays under the footer.
  function rect(top: number, bottom: number) {
    return { top, bottom, left: 0, right: 360, width: 360, height: bottom - top, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  }

  function renderForm() {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Stop</DialogTitle>
          </DialogHeader>
          <form>
            <label>
              Place
              <input />
            </label>
            <label>
              Notes
              <textarea />
            </label>
            <DialogFooter>
              <button type="button">Cancel</button>
              <button type="submit">Save</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>,
    );
    const footer = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    const header = screen.getByText("Edit Stop").parentElement as HTMLElement;
    const body = header.parentElement as HTMLElement;
    const scrollBy = vi.fn();
    body.scrollBy = scrollBy as unknown as typeof body.scrollBy;
    header.getBoundingClientRect = () => rect(80, 152);
    footer.getBoundingClientRect = () => rect(744, 822);
    body.getBoundingClientRect = () => rect(80, 844);
    return { body, footer, header, scrollBy };
  }

  it("scrolls a focused field out from under the sticky footer", () => {
    const { scrollBy } = renderForm();
    const notes = screen.getByRole("textbox", { name: "Notes" });
    notes.getBoundingClientRect = () => rect(705, 801);

    fireEvent.focus(notes);

    // 801 - 744 = 57px under the footer, plus a 16px breathing gap.
    expect(scrollBy).toHaveBeenCalledWith({ top: 73 });
  });

  it("an in-flow footer below the visible body is not an edge: the body's bottom is", () => {
    const { footer, scrollBy } = renderForm();
    footer.getBoundingClientRect = () => rect(1200, 1278);
    const notes = screen.getByRole("textbox", { name: "Notes" });
    notes.getBoundingClientRect = () => rect(800, 896);

    fireEvent.focus(notes);

    expect(scrollBy).toHaveBeenCalledWith({ top: 896 - 844 + 16 });
  });

  it("scrolls a focused field out from under the stuck header", () => {
    const { scrollBy } = renderForm();
    const place = screen.getByRole("textbox", { name: "Place" });
    place.getBoundingClientRect = () => rect(120, 170);

    fireEvent.focus(place);

    // Top at 120 is 32px under the header's 152 bottom, plus the 16px gap.
    expect(scrollBy).toHaveBeenCalledWith({ top: -48 });
  });

  it("leaves a field that already clears the footer where it is", () => {
    const { scrollBy } = renderForm();
    const notes = screen.getByRole("textbox", { name: "Notes" });
    notes.getBoundingClientRect = () => rect(600, 700);

    fireEvent.focus(notes);

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("never scrolls for the footer's own buttons", () => {
    const { scrollBy } = renderForm();
    const save = screen.getByRole("button", { name: "Save" });
    save.getBoundingClientRect = () => rect(756, 800);

    fireEvent.focus(save);

    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("never pushes a tall field's top up under the header", () => {
    const { scrollBy } = renderForm();
    const notes = screen.getByRole("textbox", { name: "Notes" });
    // 700px tall: it cannot fit between header (152) and footer (744) at all,
    // so it scrolls only until its top sits 16px below the header (300 - 168).
    notes.getBoundingClientRect = () => rect(300, 1000);

    fireEvent.focus(notes);

    expect(scrollBy).toHaveBeenCalledWith({ top: 132 });
  });

  it("reveals the whole Field, trailing hint included, not just the focused control", () => {
    // Money → Add other cost at 360×500: the Cost input clears the footer on
    // focus, but its "Your best number…" hint renders *below* it (Field puts
    // description after children), so revealing only the input left the hint
    // under Cancel/Save.
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Other Cost</DialogTitle>
          </DialogHeader>
          <form>
            <Field label="Cost" description="Your best number.">
              <input aria-label="Cost amount" />
            </Field>
            <DialogFooter>
              <button type="button">Cancel</button>
              <button type="submit">Save</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>,
    );
    const footer = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    const header = screen.getByText("Add Other Cost").parentElement as HTMLElement;
    const body = header.parentElement as HTMLElement;
    const scrollBy = vi.fn();
    body.scrollBy = scrollBy as unknown as typeof body.scrollBy;
    header.getBoundingClientRect = () => rect(80, 152);
    footer.getBoundingClientRect = () => rect(406, 484);
    body.getBoundingClientRect = () => rect(80, 506);

    const input = screen.getByRole("textbox", { name: "Cost amount" });
    // The input itself already clears the footer (390 < 406)…
    input.getBoundingClientRect = () => rect(346, 390);
    // …but its Field (label + input + hint) ends at 420.
    const fieldBox = screen.getByText("Your best number.").parentElement as HTMLElement;
    fieldBox.getBoundingClientRect = () => rect(320, 420);

    fireEvent.focus(input);

    // 420 - 406 = 14px under the footer, plus the 16px gap.
    expect(scrollBy).toHaveBeenCalledWith({ top: 30 });
  });
});

// ---------------------------------------------------------------------------
// Spring pop on open (Task 16, spec H4)
// ---------------------------------------------------------------------------

describe("Dialog spring pop (spec H4)", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
    lastSpringProps = undefined;
    // Desktop by default (matches this file's other tests, which assume a
    // centred sm+ dialog); individual tests below opt into the phone path.
    setMatchMedia((query) => query === "(min-width: 640px)");
  });

  it("wraps the content in the motion spring when motion is allowed", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    expect(screen.getByTestId("dialog-spring")).toBeInTheDocument();
    expect(lastSpringProps?.initial).toEqual({ scale: 0.96, opacity: 0 });
    expect(lastSpringProps?.animate).toEqual({ scale: 1, opacity: 1 });
    expect(lastSpringProps?.transition).toEqual(SPRING_POP);
  });

  it("applies no initial scale when reduced motion is on", async () => {
    useReducedMotionMock.mockReturnValue(true);
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    expect(lastSpringProps?.initial).toBe(false);
  });

  it("keeps the CSS pop-in class as the reduced-motion fallback so the dialog still appears instantly", async () => {
    useReducedMotionMock.mockReturnValue(true);
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    expect(content.className).toContain("sm:data-[state=open]:tp-pop-in");
  });

  it("drops the CSS pop-in class when motion is allowed, relying on the spring instead", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    expect(content.className).not.toContain("tp-pop-in");
  });

  it("keeps the CSS pop-out class for the close animation either way", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    expect(content.className).toContain("sm:data-[state=closed]:tp-pop-out");
  });

  it("keeps the phone bottom-sheet slide as CSS, untouched by the spring", async () => {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");

    expect(content.className).toContain("data-[state=open]:tp-slide-up");
    expect(content.className).toContain("data-[state=closed]:tp-slide-down");
  });

  it("applies the spring's initial scale on a desktop (sm+) viewport", async () => {
    setMatchMedia((query) => query === "(min-width: 640px)"); // desktop
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    expect(lastSpringProps?.initial).toEqual({ scale: 0.96, opacity: 0 });
  });

  it("applies no initial scale on a phone viewport, even when motion is allowed — the sheet keeps its plain CSS slide", async () => {
    setMatchMedia(false); // no query matches: phone viewport
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");

    expect(lastSpringProps?.initial).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Phone keyboard (spec 2026-10-11-phone-keyboard-sheets)
// ---------------------------------------------------------------------------

describe("phone keyboard (spec 2026-10-11-phone-keyboard-sheets)", () => {
  let frames: ReturnType<typeof runFramesSynchronously>;
  beforeEach(() => {
    setMatchMedia(false); // phone: below sm
    setInnerHeight(844);
    frames = runFramesSynchronously();
  });
  afterEach(() => {
    removeVV();
    frames.mockRestore();
  });

  function KeyboardExample({ size }: { size?: "md" | "lg" | "full" }) {
    return (
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
        <DialogContent size={size}>
          <DialogHeader>
            <DialogTitle>Edit Day</DialogTitle>
            <DialogDescription>Day 3 of the trip.</DialogDescription>
          </DialogHeader>
          <label>
            Notes
            <textarea />
          </label>
          <DialogFooter>
            <button type="button">Cancel</button>
            <button type="submit">Save</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  async function open(size?: "md" | "lg" | "full") {
    const user = userEvent.setup();
    const view = render(<KeyboardExample size={size} />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const content = await screen.findByRole("dialog");
    return { user, view, content };
  }

  function resize(vv: FakeVisualViewport, height: number, offsetTop = 0) {
    act(() => {
      vv.height = height;
      vv.offsetTop = offsetTop;
      vv.dispatchEvent(new Event("resize"));
    });
  }

  const backing = () => document.querySelector<HTMLElement>('[data-slot="keyboard-backing"]');

  it("keyboard open: a backing in the sheet's colour fills from its bottom edge to the bottom of the screen", async () => {
    installVV(500, 120);
    const { content } = await open();
    const el = backing()!;
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.style.height).toBe("calc(100% - 620px)");
    expect(el.className.split(/\s+/)).toEqual(expect.arrayContaining(["fixed", "inset-x-0", "bottom-0", "z-50", "bg-background"]));
    const overlay = document.querySelector('[data-state="open"].fixed.inset-0')!;
    expect(overlay.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.nextElementSibling).toBe(content);
  });

  it("the backing comes and goes with the keyboard", async () => {
    const vv = installVV(844, 0);
    await open();
    expect(backing()).toBeNull();
    resize(vv, 500, 40);
    expect(backing()!.style.height).toBe("calc(100% - 540px)");
    resize(vv, 844);
    expect(backing()).toBeNull();
  });

  it("keyboard open: sits on the keyboard, fills the visible area, marks data-keyboard", async () => {
    installVV(500, 120);
    const { content } = await open();
    expect(content).toHaveAttribute("data-keyboard", "open");
    expect(content.style.bottom).toBe("calc(100% - 620px)");
    expect(content.style.maxHeight).toBe("500px");
    expect(content.style.height).toBe("");
    expect(content.className).toContain("group/dialog");
  });

  it("follows Safari scrolling the visual viewport (offsetTop) while open", async () => {
    const vv = installVV(500, 0);
    const { content } = await open("lg");
    act(() => {
      vv.offsetTop = 100;
      vv.dispatchEvent(new Event("scroll"));
    });
    expect(content.style.bottom).toBe("calc(100% - 600px)");
    expect(content.style.maxHeight).toBe("500px");
  });

  it("size full: height follows the visible area too", async () => {
    installVV(500, 0);
    const { content } = await open("full");
    expect(content).toHaveAttribute("data-keyboard", "open");
    expect(content.style.bottom).toBe("calc(100% - 500px)");
    expect(content.style.maxHeight).toBe("500px");
    expect(content.style.height).toBe("500px");
  });

  it("keyboard closed: no inline geometry, no data-keyboard (today's sheet)", async () => {
    installVV(844, 0); // a phone-width window with no keyboard: visual == inner
    const { content } = await open();
    expect(content).not.toHaveAttribute("data-keyboard");
    expect(content.style.bottom).toBe("");
    expect(content.style.maxHeight).toBe("");
    expect(content.style.height).toBe("");
  });

  it("a toolbar-sized change (under 120px) stays closed", async () => {
    const vv = installVV(844, 0);
    const { content } = await open();
    resize(vv, 844 - 100);
    expect(content).not.toHaveAttribute("data-keyboard");
    expect(content.style.bottom).toBe("");
  });

  it("closing the keyboard reverts the styles", async () => {
    const vv = installVV(844, 0);
    const { content } = await open("full");
    resize(vv, 500);
    expect(content).toHaveAttribute("data-keyboard", "open");
    expect(content.style.height).toBe("500px");

    resize(vv, 844);
    expect(content).not.toHaveAttribute("data-keyboard");
    expect(content.style.bottom).toBe("");
    expect(content.style.maxHeight).toBe("");
    expect(content.style.height).toBe("");
  });

  it("reopening the dialog after closing it with the keyboard open starts clean", async () => {
    const vv = installVV(500, 0);
    const { user, content } = await open();
    expect(content.style.bottom).toBe("calc(100% - 500px)");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vv.height = 844; // keyboard went away while the dialog was closed — no event reaches it

    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const reopened = await screen.findByRole("dialog");
    expect(reopened).not.toHaveAttribute("data-keyboard");
    expect(reopened.style.bottom).toBe("");
    expect(reopened.style.maxHeight).toBe("");
  });

  it("a closed dialog does not listen to the visual viewport", () => {
    const vv = installVV(500, 0);
    const addEventListenerSpy = vi.spyOn(vv, "addEventListener");
    render(<KeyboardExample />);
    expect(addEventListenerSpy).not.toHaveBeenCalled();
  });

  it("desktop (sm+) ignores the keyboard entirely", async () => {
    setMatchMedia((query) => query === "(min-width: 640px)");
    const vv = installVV(500, 0);
    const addEventListenerSpy = vi.spyOn(vv, "addEventListener");
    const { content } = await open("full");
    expect(content).not.toHaveAttribute("data-keyboard");
    expect(content.getAttribute("style") ?? "").not.toMatch(/bottom|max-height|height/);
    expect(addEventListenerSpy).not.toHaveBeenCalled();
    expect(backing()).toBeNull();
  });

  it("compact state: header, description, drag handle and footer carry the keyboard-open classes", async () => {
    installVV(500, 0);
    const { content } = await open();
    const header = screen.getByText("Edit Day").parentElement as HTMLElement;
    const body = header.parentElement as HTMLElement;
    const footer = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    const handle = content.querySelector('[aria-hidden="true"].rounded-full') as HTMLElement;

    expect(handle.className).toContain("group-data-[keyboard=open]/dialog:hidden");
    expect(screen.getByText("Day 3 of the trip.").className).toContain("max-sm:group-data-[keyboard=open]/dialog:hidden");
    // The keyboard covers the home indicator: footer and body drop the safe-area inset.
    expect(body.className).toContain("group-data-[keyboard=open]/dialog:pb-[1.375rem]");
    expect(footer.className).toContain("group-data-[keyboard=open]/dialog:pb-3");
    expect(footer.className).not.toMatch(/-mb-|_0_var\(--color-background\)/);
  });

  it("re-reveals the focused field once after the keyboard opens", async () => {
    const vv = installVV(844, 0);
    await open();
    const header = screen.getByText("Edit Day").parentElement as HTMLElement;
    const body = header.parentElement as HTMLElement;
    const footer = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    const notes = screen.getByRole("textbox", { name: "Notes" });
    const scrollBy = vi.fn();
    body.scrollBy = scrollBy as unknown as typeof body.scrollBy;
    const rect = (top: number, bottom: number) =>
      ({ top, bottom, left: 0, right: 360, width: 360, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

    // Before the keyboard: the field clears the footer, so focusing scrolls nothing.
    header.getBoundingClientRect = () => rect(80, 152);
    footer.getBoundingClientRect = () => rect(744, 822);
    body.getBoundingClientRect = () => rect(80, 844);
    notes.getBoundingClientRect = () => rect(600, 700);
    act(() => notes.focus());
    expect(notes).toHaveFocus();
    expect(scrollBy).not.toHaveBeenCalled();

    // The keyboard opens and the sheet shrinks to the 500px above it (top at
    // 0, bottom at 500): the field is now under the footer.
    header.getBoundingClientRect = () => rect(0, 48);
    footer.getBoundingClientRect = () => rect(436, 500);
    body.getBoundingClientRect = () => rect(0, 500);
    notes.getBoundingClientRect = () => rect(400, 470);
    resize(vv, 500);

    // 470 - 436 = 34px under the footer, plus the 16px gap.
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith({ top: 50 });

    // Once: Safari nudging the visual viewport while the keyboard stays up doesn't re-run it.
    act(() => {
      vv.offsetTop = 20;
      vv.dispatchEvent(new Event("scroll"));
    });
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });
});

describe("the page behind a phone sheet stays still", () => {
  function Example() {
    return (
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Edit Item</DialogTitle>
        </DialogContent>
      </Dialog>
    );
  }

  async function openExample() {
    const user = userEvent.setup();
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    await screen.findByRole("dialog");
    return user;
  }

  it("the phone sheet fixes the body, over Radix's own lock, until it closes", async () => {
    setMatchMedia(false);
    const user = await openExample();
    expect(document.body).toHaveAttribute("data-scroll-locked");
    expect(getComputedStyle(document.body).position).toBe("fixed");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.position).toBe("");
  });

  it("the centred (sm+) dialog leaves the page alone", async () => {
    setMatchMedia((query) => query === "(min-width: 640px)");
    await openExample();
    expect(document.body.style.position).toBe("");
  });
});

describe("no keyboard on open on a phone (spec 2026-12-03-phone-dialogs-and-portrait-cover §C)", () => {
  beforeEach(() => {
    setMatchMedia(false); // phone: below sm
  });

  async function openWith(content: React.ReactNode, props: Partial<React.ComponentProps<typeof DialogContent>> = {}) {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
        <DialogContent aria-describedby={undefined} {...props}>
          <DialogTitle>Edit Item</DialogTitle>
          {content}
        </DialogContent>
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "Open dialog" }));
    const dialog = await screen.findByRole("dialog");
    return { user, dialog };
  }

  it("phone: an autoFocus text field does not keep focus; the sheet itself has it", async () => {
    const { dialog } = await openWith(<input aria-label="Title" autoFocus />);
    expect(screen.getByLabelText("Title")).not.toHaveFocus();
    expect(dialog).toHaveFocus();
  });

  it("phone: with no autoFocus, the first field is not focused either", async () => {
    const { dialog } = await openWith(<input aria-label="Title" />);
    expect(screen.getByLabelText("Title")).not.toHaveFocus();
    expect(dialog).toHaveFocus();
  });

  it("phone: a textarea with autoFocus is refused too", async () => {
    const { dialog } = await openWith(<textarea aria-label="Notes" autoFocus />);
    expect(screen.getByLabelText("Notes")).not.toHaveFocus();
    expect(dialog).toHaveFocus();
  });

  it("phone: an autoFocus button keeps focus (confirmations)", async () => {
    await openWith(<button type="button" autoFocus>Keep</button>);
    expect(screen.getByRole("button", { name: "Keep" })).toHaveFocus();
  });

  it("phone: keyboardOnOpen lets the autoFocus field keep focus", async () => {
    await openWith(<input aria-label="Title" autoFocus />, { keyboardOnOpen: true });
    expect(screen.getByLabelText("Title")).toHaveFocus();
  });

  it("phone: the caller's onOpenAutoFocus is not called; with keyboardOnOpen it is", async () => {
    const onOpenAutoFocus = vi.fn();
    const first = await openWith(<input aria-label="Title" />, { onOpenAutoFocus });
    expect(onOpenAutoFocus).not.toHaveBeenCalled();
    await first.user.keyboard("{Escape}");
    cleanup();

    await openWith(<input aria-label="Title" />, { onOpenAutoFocus, keyboardOnOpen: true });
    expect(onOpenAutoFocus).toHaveBeenCalledTimes(1);
  });

  it("desktop: the autoFocus field keeps focus", async () => {
    setMatchMedia((query) => query === "(min-width: 640px)");
    await openWith(<input aria-label="Title" autoFocus />);
    expect(screen.getByLabelText("Title")).toHaveFocus();
  });

  it("phone: tapping a field after open focuses it", async () => {
    const { user } = await openWith(<input aria-label="Title" autoFocus />);
    await user.click(screen.getByLabelText("Title"));
    expect(screen.getByLabelText("Title")).toHaveFocus();
  });
});

describe("a sheet opened from a sheet covers it", () => {
  const TALL = "max-sm:min-h-[90dvh]";

  function Nested() {
    return (
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>All costs</DialogTitle>
          <Dialog open>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>EUR to AUD</DialogTitle>
              <input aria-label="Rate" />
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>
    );
  }

  function frames() {
    const all = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
    const byTitle = (t: string) => all.find((d) => d.querySelector("h2")?.textContent === t)!;
    return { outer: byTitle("All costs"), inner: byTitle("EUR to AUD") };
  }

  it("a dialog inside another dialog's content is at least 90dvh tall on a phone; the first one is not", () => {
    render(<Nested />);
    const { outer, inner } = frames();
    expect(inner.className.split(/\s+/)).toContain(TALL);
    expect(outer.className).not.toContain("min-h-");
  });

  it("a confirmation opened from a sheet keeps its short sheet; an ordinary nested dialog beside it still covers", () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Edit Item</DialogTitle>
          <ConfirmDialog open onOpenChange={() => {}} onConfirm={() => {}} title="Delete this item?" />
          <Dialog open>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Add a Reminder</DialogTitle>
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>,
    );
    const all = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
    const byTitle = (t: string) => all.find((d) => d.querySelector("h2")?.textContent === t)!;
    expect(byTitle("Delete this item?").className).not.toContain("min-h-");
    expect(byTitle("Add a Reminder").className.split(/\s+/)).toContain(TALL);
  });

  it("drops the floor while the phone keyboard is open, so the sheet still fits above it", () => {
    setMatchMedia(false);
    setInnerHeight(844);
    const raf = runFramesSynchronously();
    installVV(500, 0);
    try {
      render(<Nested />);
      const { inner } = frames();
      expect(inner).toHaveAttribute("data-keyboard", "open");
      expect(inner.className).not.toContain("min-h-");
    } finally {
      removeVV();
      raf.mockRestore();
    }
  });

  it('cover="always" takes the floor with no sheet beneath it', () => {
    render(
      <Dialog open>
        <DialogContent cover="always" aria-describedby={undefined}>
          <DialogTitle>Edit Cost</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole("dialog").className.split(/\s+/)).toContain(TALL);
  });

  it('cover="always" still drops the floor while the phone keyboard is open', () => {
    setMatchMedia(false);
    setInnerHeight(844);
    const raf = runFramesSynchronously();
    installVV(500, 0);
    try {
      render(
        <Dialog open>
          <DialogContent cover="always" aria-describedby={undefined}>
            <DialogTitle>Edit Cost</DialogTitle>
          </DialogContent>
        </Dialog>,
      );
      const frame = screen.getByRole("dialog");
      expect(frame).toHaveAttribute("data-keyboard", "open");
      expect(frame.className).not.toContain("min-h-");
    } finally {
      removeVV();
      raf.mockRestore();
    }
  });

  it("a bare dialog opened from a sheet takes no floor", () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>All costs</DialogTitle>
          <Dialog open>
            <DialogContent bare aria-describedby={undefined}>
              <DialogTitle>Picture 1 of 2</DialogTitle>
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>,
    );
    const all = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
    const bare = all.find((d) => d.querySelector("h2")?.textContent === "Picture 1 of 2")!;
    expect(bare.className).not.toContain("min-h-");
  });
});

describe("the discard guard", () => {
  function Guarded({
    open = true,
    onOpenChange = () => {},
    isDirty,
    children,
  }: {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    isDirty?: boolean;
    children?: React.ReactNode;
  }) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent isDirty={isDirty}>
          <DialogHeader>
            <DialogTitle>Edit Item</DialogTitle>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  function NameField() {
    const [name, setName] = React.useState("");
    useDialogDirty({ name });
    return <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />;
  }

  function CancelFooter() {
    return (
      <DialogFooter>
        <DialogClose asChild>
          <button type="button">Cancel</button>
        </DialogClose>
      </DialogFooter>
    );
  }

  it("an untouched dialog closes on Escape, the X and a Cancel", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Guarded onOpenChange={onOpenChange}><NameField /><CancelFooter /></Guarded>);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledTimes(3);
    expect(onOpenChange).toHaveBeenNthCalledWith(3, false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("isDirty asks on Escape; Keep editing (focused) returns to the form", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Guarded onOpenChange={onOpenChange} isDirty><input aria-label="Name" defaultValue="Rome" /></Guarded>);
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Discard changes?");
    expect(screen.getByRole("button", { name: "Keep editing" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText("Name")).toHaveValue("Rome");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("isDirty asks on an outside pointer down", async () => {
    const onOpenChange = vi.fn();
    render(<Guarded onOpenChange={onOpenChange} isDirty />);
    await pressOutside();
    expect(await screen.findByText("Discard changes?")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  async function pressOutside() {
    // Radix listens for outside presses a macrotask after mount, and settles a left press on its click.
    await act(() => new Promise((r) => setTimeout(r, 0)));
    fireEvent.pointerDown(document.body, { button: 0 });
    fireEvent.click(document.body);
  }

  it.each(["onInteractOutside", "onPointerDownOutside"] as const)(
    "a caller blocking outside taps through %s is not prompted",
    async (handler) => {
      const onOpenChange = vi.fn();
      const block = { [handler]: (e: Event) => e.preventDefault() };
      render(
        <Dialog open onOpenChange={onOpenChange}>
          <DialogContent isDirty {...block}>
            <DialogTitle>Edit Item</DialogTitle>
          </DialogContent>
        </Dialog>,
      );
      await pressOutside();
      await act(() => new Promise((r) => setTimeout(r, 0)));
      expect(screen.queryByText("Discard changes?")).toBeNull();
      expect(onOpenChange).not.toHaveBeenCalled();
    },
  );

  it("Escape while the prompt shows leaves it as it is", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Guarded onOpenChange={onOpenChange} isDirty />);
    await user.keyboard("{Escape}");
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Keep editing" })).toHaveFocus();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("two headers in one dialog render one prompt", async () => {
    const user = userEvent.setup();
    render(
      <Dialog open>
        <DialogContent isDirty>
          <DialogHeader>
            <DialogTitle>Edit Item</DialogTitle>
          </DialogHeader>
          <DialogHeader>
            <p>Second</p>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    await user.keyboard("{Escape}");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Keep editing" })).toHaveLength(1);
    const first = screen.getByRole("heading", { name: "Edit Item" }).closest('[data-slot="dialog-header"]')!;
    expect(first.nextElementSibling).toBe(screen.getByRole("alertdialog"));
  });

  it("the X asks when dirty, and Discard closes (Review Focus 4)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Guarded onOpenChange={onOpenChange}><NameField /></Guarded>);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText("Discard changes?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a DialogClose Cancel closes without asking when dirty (Review Focus 4, as amended)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Guarded onOpenChange={onOpenChange}><NameField /><CancelFooter /></Guarded>);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("closed some other way while asking, the prompt goes at once, not after the exit animation", async () => {
    const realStyle = window.getComputedStyle.bind(window);
    const spy = vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      const style = realStyle(el, pseudo);
      if (el.getAttribute("role") !== "dialog") return style;
      return new Proxy(style, {
        get: (target, key) =>
          key === "animationName"
            ? (el as HTMLElement).dataset.state === "closed" ? "tp-slide-down" : "none"
            : Reflect.get(target, key, target),
      });
    });
    try {
      const { rerender } = render(<Guarded isDirty />);
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      await act(async () => rerender(<Guarded open={false} isDirty />));
      const frame = document.querySelector<HTMLElement>('[role="dialog"]');
      expect(frame?.dataset.state).toBe("closed");
      expect(screen.queryByRole("alertdialog", { hidden: true })).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("the prompt sits under the header, above the form", async () => {
    const user = userEvent.setup();
    render(<Guarded isDirty><input aria-label="Name" /></Guarded>);
    await user.keyboard("{Escape}");
    const header = screen.getByRole("heading", { name: "Edit Item" }).closest('[data-slot="dialog-header"]')!;
    expect(header.nextElementSibling).toBe(screen.getByRole("alertdialog"));
    expect(screen.getByRole("alertdialog").nextElementSibling).toBe(screen.getByLabelText("Name"));
  });

  it("a submit-type DialogClose closes without asking", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <Guarded onOpenChange={onOpenChange}>
        <form onSubmit={onSubmit}>
          <NameField />
          <DialogClose asChild>
            <button type="submit">Done</button>
          </DialogClose>
        </form>
      </Guarded>,
    );
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onSubmit).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("a programmatic close after saving does not ask", async () => {
    const user = userEvent.setup();
    function Saving() {
      const [open, setOpen] = React.useState(true);
      return (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogTitle>Edit Item</DialogTitle>
            <form onSubmit={(e) => { e.preventDefault(); setOpen(false); }}>
              <NameField />
              <button type="submit">Save</button>
            </form>
          </DialogContent>
        </Dialog>
      );
    }
    render(<Saving />);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("useDialogDirty with unchanged values never asks", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    function Typed() {
      const [name, setName] = React.useState("Rome");
      useDialogDirty({ name });
      return <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />;
    }
    render(<Guarded onOpenChange={onOpenChange}><Typed /></Guarded>);
    await user.type(screen.getByLabelText("Name"), "x");
    await user.type(screen.getByLabelText("Name"), "{Backspace}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Discard changes?")).toBeNull();
  });

  it("a dialog stacked on a dirty one closes without prompting for the one beneath (Review Focus 5)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    function Stacked() {
      const [top, setTop] = React.useState(false);
      return (
        <Guarded onOpenChange={onOpenChange}>
          <NameField />
          <button type="button" onClick={() => setTop(true)}>Add a reminder</button>
          <Dialog open={top} onOpenChange={setTop}>
            <DialogContent>
              <DialogTitle>Add a Reminder</DialogTitle>
              <input aria-label="Reminder title" />
              <CancelFooter />
            </DialogContent>
          </Dialog>
        </Guarded>
      );
    }
    render(<Stacked />);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    await user.type(screen.getByLabelText("Reminder title"), "Book");
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Add a Reminder")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Add a Reminder")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(1);
    expect(screen.queryByText("Discard changes?")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Rome");
  });

  it("an outside tap closes a dialog stacked on a dirty one without prompting for the one beneath (Review Focus 5)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    function Stacked() {
      const [top, setTop] = React.useState(false);
      return (
        <Guarded onOpenChange={onOpenChange}>
          <NameField />
          <button type="button" onClick={() => setTop(true)}>Add a reminder</button>
          <Dialog open={top} onOpenChange={setTop}>
            <DialogContent>
              <DialogTitle>Add a Reminder</DialogTitle>
            </DialogContent>
          </Dialog>
        </Guarded>
      );
    }
    render(<Stacked />);
    await user.type(screen.getByLabelText("Name"), "Rome");
    await user.click(screen.getByRole("button", { name: "Add a reminder" }));
    expect(screen.getByText("Add a Reminder")).toBeInTheDocument();
    await pressOutside();
    await waitFor(() => expect(screen.queryByText("Add a Reminder")).toBeNull());
    expect(screen.queryByText("Discard changes?")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Rome");
  });

  it("a sheet opened inside a dirty dialog closes from its own DialogClose", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    function WithSheet() {
      const [sheet, setSheet] = React.useState(false);
      return (
        <Guarded onOpenChange={onOpenChange} isDirty>
          <button type="button" onClick={() => setSheet(true)}>More</button>
          <Sheet open={sheet} onOpenChange={setSheet}>
            <SheetContent side="bottom" hideClose>
              <SheetTitle>More</SheetTitle>
              <DialogClose>Done with more</DialogClose>
            </SheetContent>
          </Sheet>
        </Guarded>
      );
    }
    render(<WithSheet />);
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Done with more" }));
    expect(screen.queryByRole("button", { name: "Done with more" })).toBeNull();
    expect(screen.queryByText("Discard changes?")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("DIALOG_DESTRUCTIVE_CLASS", () => {
  it("is the one look for a delete in a dialog footer", () => {
    expect(DIALOG_DESTRUCTIVE_CLASS).toBe("border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive sm:mr-auto");
  });
});

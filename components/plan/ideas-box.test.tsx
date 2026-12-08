import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IdeasBox } from "./ideas-box";

const idea = (id: string, title: string, extra = {}) => ({ id, bookingStateSet: false, title, category: "SIGHTSEEING", startTime: null, endTime: null, ...extra });
const IDEAS = [idea("i1", "Musée d'Orsay"), idea("i2", "Sainte-Chapelle", { hiddenFromShares: true }), idea("i3", "Le Bon Marché")];

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("IdeasBox (PLAN.md §4.1)", () => {
  it("labels the count and renders one chip per idea, EyeOff on hidden ones", () => {
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByText("3 IDEAS")).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "Open Musée d'Orsay" });
    expect(chip.className).toContain("tap-target");
    expect(screen.getByRole("img", { name: "Hidden from shares" })).toBeInTheDocument();
  });

  it("says 1 IDEA, not 1 IDEAS, for a single idea", () => {
    render(<IdeasBox ideas={IDEAS.slice(0, 1)} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByText("1 IDEA")).toBeInTheDocument();
  });

  it("+ Add an idea meets the 44px touch target minimum", () => {
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByRole("button", { name: "+ Add an idea" }).className).toContain("tap-target");
  });

  it("a chip opens the idea", async () => {
    const onOpen = vi.fn();
    render(<IdeasBox ideas={IDEAS} onOpen={onOpen} onAdd={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Open Musée d'Orsay" }));
    expect(onOpen).toHaveBeenCalledWith(IDEAS[0]);
  });

  it("+ Add an idea; with no ideas it is all the box shows", async () => {
    const onAdd = vi.fn();
    render(<IdeasBox ideas={[]} onOpen={vi.fn()} onAdd={onAdd} />);
    expect(screen.queryByText(/IDEAS/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "+ Add an idea" }));
    expect(onAdd).toHaveBeenCalled();
  });

  it("overflows into a +N chip when the chips don't fit", async () => {
    // Real ResizeObserver callbacks always receive an entries array; an
    // argument-less call (as jsdom stubs elsewhere in this codebase do) makes
    // @floating-ui/dom's own ResizeObserver handler throw when this global
    // stub is also picked up by the overflow Popover once it opens.
    vi.stubGlobal("ResizeObserver", class { cb: (entries: unknown[]) => void; constructor(cb: (entries: unknown[]) => void) { this.cb = cb; } observe() { this.cb([]); } disconnect() {} });
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 260 } as DOMRect);
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const more = await screen.findByRole("button", { name: /^\+\d more ideas$/ });
    expect(more.className).toContain("tap-target");
    await userEvent.click(more);
    expect(await screen.findByRole("button", { name: "Open Le Bon Marché" })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("a rough stop's ideas open too — the sheet decides whether a day can be picked", async () => {
    const onOpen = vi.fn();
    render(<IdeasBox ideas={IDEAS} onOpen={onOpen} onAdd={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Pick a day/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open Le Bon Marché" }));
    expect(onOpen).toHaveBeenCalledWith(IDEAS[2]);
  });

  it("a narrow (half-width top row) box accounts for every idea, as a chip or in a visible \"+N\" (task 28)", async () => {
    // Real ResizeObserver callbacks always receive an entries array (see the
    // overflow test above for why). A half-width desktop top row (spec
    // 2026-10-04 §B) narrows this box well below what both titles need.
    vi.stubGlobal("ResizeObserver", class { cb: (entries: unknown[]) => void; constructor(cb: (entries: unknown[]) => void) { this.cb = cb; } observe() { this.cb([]); } disconnect() {} });
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 160 } as DOMRect);
    const twoIdeas = IDEAS.slice(0, 2);
    render(<IdeasBox ideas={twoIdeas} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const chipsRow = screen.getByRole("button", { name: "Open Musée d'Orsay" }).closest("[class*='flex-wrap']");
    expect(chipsRow).not.toBeNull();
    // Both ideas are accounted for — as two titled chips, or one title plus
    // a visible "+1" — never a chip that overflowed past a clipped edge.
    const secondShown = within(chipsRow as HTMLElement).queryByText("Sainte-Chapelle") ?? (await screen.findByRole("button", { name: /^\+1 more ideas$/ }));
    expect(secondShown).not.toBeNull();
    expect(screen.getByRole("button", { name: "+ Add an idea" })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("uses no banned soft classes", () => {
    const { container } = render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(container.innerHTML).not.toMatch(/shadow-soft|border-border\/70|bg-card\/40/);
  });
});

describe("IdeasBox fills the height it is given", () => {
  const RO = class { cb: (entries: unknown[]) => void; constructor(cb: (entries: unknown[]) => void) { this.cb = cb; } observe() { this.cb([]); } disconnect() {} };
  const many = (n: number) => Array.from({ length: n }, (_, i) => idea(`m${i}`, "Museum gallery"));
  const measure = (width: number, height: number) => {
    vi.stubGlobal("ResizeObserver", RO);
    return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.dataset.testid === "ideas-chips" ? { width, height } : { width: 0, height: 0 }) as DOMRect;
    });
  };

  it("puts the count and Add an idea on a header line above the chips", () => {
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const header = screen.getByTestId("ideas-header");
    const chips = screen.getByTestId("ideas-chips");
    expect(within(header).getByText("3 IDEAS")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "+ Add an idea" })).toBeInTheDocument();
    expect(header.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(chips).getByRole("button", { name: "Open Musée d'Orsay" })).toBeInTheDocument();
  });

  it("fills the height it is given and shows no +N when everything fits", () => {
    const spy = measure(260, 90);
    render(<IdeasBox ideas={many(3)} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getAllByRole("button", { name: "Open Museum gallery" })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /more ideas/ })).toBeNull();
    spy.mockRestore();
  });

  it("shows +N only once the rows run out", () => {
    const spy = measure(260, 90);
    render(<IdeasBox ideas={many(5)} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getAllByRole("button", { name: "Open Museum gallery" })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "+2 more ideas" })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("a one-row box (the stacked card's floor) shows one row", () => {
    const spy = measure(260, 26);
    render(<IdeasBox ideas={many(3)} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getAllByRole("button", { name: "Open Museum gallery" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "+2 more ideas" })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("observes the chip area once the first idea arrives", () => {
    const observed: Element[] = [];
    vi.stubGlobal("ResizeObserver", class { observe(el: Element) { observed.push(el); } disconnect() {} });
    const { rerender } = render(<IdeasBox ideas={[]} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(observed).toHaveLength(0);
    rerender(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(observed).toContain(screen.getByTestId("ideas-chips"));
  });

  it("takes itself out of the row's height so chips cannot grow it", () => {
    const { container, rerender } = render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("[contain:size]");
    expect(root.className).toContain("min-h-[74px]");
    rerender(<IdeasBox ideas={[]} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect((container.firstElementChild as HTMLElement).className).toContain("min-h-[42px]");
    expect(screen.queryByTestId("ideas-chips")).toBeNull();
  });

  it("centers Add an idea in an empty box on desktop and keeps chips top-aligned", () => {
    const { container, rerender } = render(<IdeasBox ideas={[]} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const empty = (container.firstElementChild as HTMLElement).className;
    expect(empty).toContain("lg:justify-center");
    expect(empty).toContain("lg:py-2.5");
    expect(empty).toContain("py-1.5");
    rerender(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const filled = (container.firstElementChild as HTMLElement).className;
    expect(filled).not.toContain("lg:justify-center");
    expect(filled).toContain("lg:py-2.5");
    expect(filled).toContain("py-1.5");
  });
});

describe("IdeasBox fits chips by their measured widths", () => {
  const RO = class { cb: (entries: unknown[]) => void; constructor(cb: (entries: unknown[]) => void) { this.cb = cb; } observe() { this.cb([]); } disconnect() {} };
  const SHORT = [idea("a", "Tate"), idea("b", "Eye"), idea("c", "Shard")];
  const measure = (chipWidths: number[]) => {
    vi.stubGlobal("ResizeObserver", RO);
    return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === "ideas-chips") return { width: 260, height: 26 } as DOMRect;
      const layer = this.parentElement;
      if (layer?.dataset.testid === "ideas-measure") {
        const i = Array.from(layer.children).indexOf(this);
        return { width: i === layer.children.length - 1 ? 45 : chipWidths[i], height: 26 } as DOMRect;
      }
      return { width: 0, height: 0 } as DOMRect;
    });
  };

  it("fits by the chips' real widths, not their estimates", () => {
    const spy = measure([100, 100, 100]);
    const { container } = render(<IdeasBox ideas={SHORT} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(container.querySelectorAll("[data-idea]")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "+1 more ideas" })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("a wide chip (an EyeOff or Surprise one) takes the room it really needs", () => {
    const spy = measure([200, 100, 100]);
    const { container } = render(<IdeasBox ideas={SHORT} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(container.querySelectorAll("[data-idea]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "+2 more ideas" })).toBeInTheDocument();
    spy.mockRestore();
  });

  it("the measuring copies are hidden, inert, and not chips", () => {
    render(<IdeasBox ideas={SHORT} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const layer = screen.getByTestId("ideas-measure");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer).toHaveAttribute("inert");
    expect(layer.querySelector("button, [data-idea]")).toBeNull();
    expect(layer.children).toHaveLength(SHORT.length + 1);
  });
});

describe("IdeasBox idea chips are larger on desktop", () => {
  it("a chip grows from lg and keeps its phone size", () => {
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const chip = screen.getByRole("button", { name: "Open Musée d'Orsay" });
    for (const c of ["lg:h-9", "lg:px-3.5", "lg:text-body", "lg:gap-2", "h-[26px]", "px-2.5", "text-meta"]) expect(chip.className).toContain(c);
    expect(chip.querySelector("span.truncate")?.className).toContain("lg:max-w-[16rem]");
    expect(chip.querySelector("span[aria-hidden='true']")?.className).toContain("lg:size-[11px]");
  });

  it("the chips row gains an 8px gap from lg and keeps 6px", () => {
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const row = screen.getByTestId("ideas-chips").className;
    expect(row).toContain("lg:gap-2");
    expect(row).toContain("gap-1.5");
  });

  describe("the rows that fit follow the real chip height and gap", () => {
    const RO = class { cb: (entries: unknown[]) => void; constructor(cb: (entries: unknown[]) => void) { this.cb = cb; } observe() { this.cb([]); } disconnect() {} };
    const THREE = [idea("a", "Tate"), idea("b", "Eye"), idea("c", "Shard")];
    const layout = (chipHeight: number, gap: number) => {
      vi.stubGlobal("ResizeObserver", RO);
      const real = window.getComputedStyle.bind(window);
      vi.spyOn(window, "getComputedStyle").mockImplementation((el: Element, pseudo?: string | null) => {
        const style = real(el, pseudo);
        return (el as HTMLElement).dataset?.testid === "ideas-chips" ? new Proxy(style, { get: (t, k) => (k === "rowGap" || k === "columnGap" ? `${gap}px` : Reflect.get(t, k).bind?.(t) ?? Reflect.get(t, k)) }) : style;
      });
      return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        if (this.dataset.testid === "ideas-chips") return { width: 260, height: 79 } as DOMRect;
        const layer = this.parentElement;
        if (layer?.dataset.testid === "ideas-measure") return { width: 100, height: chipHeight } as DOMRect;
        return { width: 0, height: 0 } as DOMRect;
      });
    };

    it("79px holds two rows of 26px chips with a 6px gap", () => {
      layout(26, 6);
      const { container } = render(<IdeasBox ideas={THREE} onOpen={vi.fn()} onAdd={vi.fn()} />);
      expect(container.querySelectorAll("[data-idea]")).toHaveLength(3);
      expect(screen.queryByRole("button", { name: /more ideas/ })).toBeNull();
    });

    it("79px holds only one row of 36px chips with an 8px gap", () => {
      layout(36, 8);
      const { container } = render(<IdeasBox ideas={THREE} onOpen={vi.fn()} onAdd={vi.fn()} />);
      expect(container.querySelectorAll("[data-idea]").length).toBeLessThan(3);
      expect(screen.getByRole("button", { name: /more ideas/ })).toBeInTheDocument();
    });
  });
});

describe("IdeasBox, Surprise ideas (CONTEXT.md Surprise)", () => {
  const VIEW = { plannerId: "cam", plannerName: "Cam", forIds: ["sam"], forNames: ["Sam"], youAreSurprised: false };

  it("the planner's idea chip carries the badge and opens", async () => {
    const onOpen = vi.fn();
    render(<IdeasBox ideas={[idea("i1", "Sky lounge", { surprise: VIEW })]} onOpen={onOpen} onAdd={vi.fn()} />);
    expect(screen.getByRole("img", { name: "Surprise for Sam" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open Sky lounge" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("a placeholder chip reads Surprise with its badge and is not a button", () => {
    render(<IdeasBox ideas={[idea("s1", "Surprise", { category: "OTHER", surprise: { ...VIEW, youAreSurprised: true } })]} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(within(screen.getByTestId("ideas-chips")).getByText("Surprise")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Surprise, planned by Cam" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Surprise" })).toBeNull();
  });

  it("the Add an idea card is full width at Item-row height, after the chips, and the only content of an empty box on desktop", async () => {
    const { unmount } = render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={vi.fn()} />);
    const card = screen.getByRole("button", { name: "Add an idea" });
    expect(card.className).toContain("w-full");
    expect(card.className).toContain("min-h-10");
    expect(card.className).not.toContain("h-[26px]");
    expect(screen.getByTestId("ideas-chips").compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    render(<IdeasBox ideas={[]} onOpen={vi.fn()} onAdd={vi.fn()} />);
    expect(screen.getByTestId("ideas-header").className).toContain("lg:hidden");
    expect(screen.getByRole("button", { name: "Add an idea" }).className).toContain("lg:flex");
  });

  it("an Add an idea card for desktop sits beside the phone's link, which is hidden at lg", async () => {
    const onAdd = vi.fn();
    render(<IdeasBox ideas={IDEAS} onOpen={vi.fn()} onAdd={onAdd} />);
    expect(screen.getByRole("button", { name: "+ Add an idea" }).className).toContain("lg:hidden");
    const card = screen.getByRole("button", { name: "Add an idea" });
    expect(card.className).toContain("border-dashed");
    const box = card.closest("[class*='rounded-md']") as HTMLElement;
    expect(box.className).toContain("border-dashed");
    expect(box.className).toContain("lg:border-solid");
    await userEvent.click(card);
    expect(onAdd).toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPortal } from "react-dom";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useWrappedPlayer } from "./player-context";
import { WrappedPlayer } from "./wrapped-player";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/trips/t1/wrapped",
  useSearchParams: () => new URLSearchParams(),
}));

const WIDTH = 400;
let now = 0;

function Slide({ n, children }: { n: number; children?: React.ReactNode }) {
  const { index, total, readOnly, goTo, close } = useWrappedPlayer();
  return (
    <article className="tw" data-testid={`slide-${n}`}>
      <p>{`${index}/${total}${readOnly ? " read only" : ""}`}</p>
      <button type="button" onClick={() => goTo(0)}>{`restart ${n}`}</button>
      <button type="button" onClick={close}>{`close ${n}`}</button>
      <ul data-wrapped-scroll data-testid={`list-${n}`} />
      {children}
    </article>
  );
}

const slideCount = (n: number) => Array.from({ length: n }, (_, i) => <Slide key={i} n={i + 1} />);

function renderPlayer(slides: React.ReactNode[] = slideCount(3), readOnly?: boolean) {
  return render(<WrappedPlayer slides={slides} closeHref="/trips/t1" readOnly={readOnly} />);
}

const current = () => document.querySelector("[data-current] .tw")?.getAttribute("data-testid");
const slide = (n: number) => screen.getByTestId(`slide-${n}`);
const stage = () => document.querySelector(".tw-player")!;

function drag(
  target: Element,
  from: [number, number],
  to: [number, number],
  { ms = 1000, end = "up" }: { ms?: number; end?: "up" | "cancel" } = {},
) {
  const at = ([clientX, clientY]: [number, number]) => ({ pointerId: 1, button: 0, clientX, clientY });
  fireEvent.pointerDown(target, at(from));
  now += ms;
  fireEvent.pointerMove(target, at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]));
  fireEvent.pointerMove(target, at(to));
  if (end === "up") fireEvent.pointerUp(target, at(to));
  else fireEvent.pointerCancel(target, at(to));
}

function tap(target: Element, x: number) {
  const at = { pointerId: 1, button: 0, clientX: x, clientY: 300 };
  fireEvent.pointerDown(target, at);
  fireEvent.pointerUp(target, at);
}

beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, WIDTH, 800));
  Element.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  replace.mockReset();
});

describe("WrappedPlayer paging", () => {
  it("taps forward on the right and back on the left third", () => {
    renderPlayer();
    tap(slide(1), WIDTH * 0.8);
    expect(current()).toBe("slide-2");
    tap(slide(2), WIDTH * 0.4);
    expect(current()).toBe("slide-3");
    tap(slide(3), WIDTH * 0.1);
    expect(current()).toBe("slide-2");
  });

  it("stays put at either end", () => {
    renderPlayer(slideCount(1));
    tap(slide(1), WIDTH * 0.8);
    tap(slide(1), WIDTH * 0.1);
    expect(current()).toBe("slide-1");
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves taps on buttons, links and no-tap areas alone", () => {
    renderPlayer([
      <Slide key="1" n={1}>
        <a href="#x"><span>inside a link</span></a>
        <div data-no-tap>quiet</div>
      </Slide>,
      <Slide key="2" n={2} />,
    ]);
    tap(screen.getByText("restart 1"), WIDTH * 0.8);
    tap(screen.getByText("inside a link"), WIDTH * 0.8);
    tap(screen.getByText("quiet"), WIDTH * 0.8);
    expect(current()).toBe("slide-1");
  });

  it("ignores taps inside a sheet a card has opened", () => {
    renderPlayer([
      <Slide key="1" n={1}>{createPortal(<div role="dialog"><p>sheet</p></div>, document.body)}</Slide>,
      <Slide key="2" n={2} />,
    ]);
    tap(screen.getByText("sheet"), WIDTH * 0.8);
    fireEvent.click(screen.getByText("sheet"));
    drag(screen.getByText("sheet"), [200, 100], [200, 300]);
    expect(current()).toBe("slide-1");
    expect(replace).not.toHaveBeenCalled();
  });

  it("mounts only the previous, current and next slide, and only the current is reachable", () => {
    renderPlayer(slideCount(5));
    expect(document.querySelectorAll(".tw")).toHaveLength(2);
    tap(slide(1), WIDTH * 0.8);
    tap(slide(2), WIDTH * 0.8);
    expect([...document.querySelectorAll(".tw")].map((el) => el.getAttribute("data-testid"))).toEqual(["slide-2", "slide-3", "slide-4"]);
    expect(document.querySelectorAll(".tw-player-slide[inert]")).toHaveLength(2);
    expect(slide(3).closest("[inert]")).toBeNull();
  });

  it("gives every slide its own position, and goTo returns to the first", () => {
    renderPlayer(slideCount(3), true);
    expect(slide(1)).toHaveTextContent("0/3 read only");
    expect(slide(2)).toHaveTextContent("1/3 read only");
    tap(slide(1), WIDTH * 0.8);
    tap(slide(2), WIDTH * 0.8);
    fireEvent.click(screen.getByText("restart 3"));
    expect(current()).toBe("slide-1");
  });

  it("marks the current slide as entering for 500 ms, on every arrival", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderPlayer();
    expect(slide(1).parentElement).toHaveClass("is-entering");
    act(() => vi.advanceTimersByTime(500));
    expect(document.querySelector(".is-entering")).toBeNull();
    tap(slide(1), WIDTH * 0.8);
    expect(slide(2).parentElement).toHaveClass("is-entering");
    act(() => vi.advanceTimersByTime(100));
    tap(slide(2), WIDTH * 0.1);
    expect(slide(1).parentElement).toHaveClass("is-entering");
    act(() => vi.advanceTimersByTime(450));
    expect(slide(1).parentElement).toHaveClass("is-entering");
    act(() => vi.advanceTimersByTime(50));
    expect(document.querySelector(".is-entering")).toBeNull();
  });
});

describe("WrappedPlayer swipes", () => {
  it("changes card past a quarter of the width and springs back short of it", () => {
    renderPlayer();
    drag(slide(1), [300, 300], [210, 300]);
    expect(current()).toBe("slide-1");
    drag(slide(1), [300, 300], [190, 300]);
    expect(current()).toBe("slide-2");
    drag(slide(2), [100, 300], [210, 300]);
    expect(current()).toBe("slide-1");
  });

  it("changes card on a short fast flick", () => {
    renderPlayer();
    drag(slide(1), [300, 300], [250, 300], { ms: 60 });
    expect(current()).toBe("slide-2");
  });

  it("follows the finger, then lets go", () => {
    renderPlayer();
    const track = document.querySelector<HTMLElement>(".tw-player-track")!;
    const at = (clientX: number) => ({ pointerId: 1, button: 0, clientX, clientY: 300 });
    fireEvent.pointerDown(slide(1), at(300));
    fireEvent.pointerMove(slide(1), at(240));
    expect(track.style.getPropertyValue("--drag")).toBe("-60px");
    fireEvent.pointerCancel(slide(1), at(240));
    expect(track.style.getPropertyValue("--drag")).toBe("");
    expect(current()).toBe("slide-1");
  });

  it("does not page when the browser takes the gesture", () => {
    renderPlayer();
    drag(slide(1), [300, 300], [100, 300], { end: "cancel" });
    expect(current()).toBe("slide-1");
  });

  it("swallows the click that ends a drag", () => {
    renderPlayer();
    tap(slide(1), WIDTH * 0.8);
    drag(screen.getByText("close 2"), [300, 300], [290, 340]);
    fireEvent.click(screen.getByText("close 2"), { detail: 1 });
    fireEvent.click(stage(), { detail: 1 });
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("WrappedPlayer closing", () => {
  const closedTo = () => replace.mock.calls.map(([href]) => href);

  it("closes on a 200 px pull down, not a short one", () => {
    renderPlayer();
    drag(slide(1), [200, 100], [200, 200]);
    expect(closedTo()).toEqual([]);
    drag(slide(1), [200, 100], [205, 300]);
    expect(closedTo()).toEqual(["/trips/t1"]);
    expect(current()).toBe("slide-1");
  });

  it("closes from a scrolling list only when it is at the top", () => {
    renderPlayer();
    const list = screen.getByTestId("list-1");
    Object.defineProperty(list, "scrollTop", { value: 40, configurable: true });
    drag(list, [200, 100], [200, 300]);
    expect(closedTo()).toEqual([]);
    Object.defineProperty(list, "scrollTop", { value: 0, configurable: true });
    drag(list, [200, 100], [200, 300]);
    expect(closedTo()).toEqual(["/trips/t1"]);
  });

  it("closes from the black, and from a card's own close", () => {
    renderPlayer();
    fireEvent.click(slide(1));
    expect(closedTo()).toEqual([]);
    fireEvent.pointerDown(stage(), { pointerId: 1, button: 0, clientX: 600, clientY: 300 });
    fireEvent.pointerUp(stage(), { pointerId: 1, button: 0, clientX: 600, clientY: 300 });
    fireEvent.click(stage(), { detail: 1 });
    fireEvent.click(screen.getByText("close 1"));
    expect(closedTo()).toEqual(["/trips/t1", "/trips/t1"]);
  });
});

describe("WrappedPlayer presses that leave the card before they count as a drag", () => {
  const at = (clientX: number, pointerId = 1) => ({ pointerId, button: 0, clientX, clientY: 300 });

  it("ends the gesture when it is released on the black", () => {
    renderPlayer();
    const track = document.querySelector<HTMLElement>(".tw-player-track")!;
    fireEvent.pointerDown(slide(1), at(WIDTH - 4));
    fireEvent.pointerUp(stage(), at(WIDTH + 4));
    fireEvent.pointerMove(slide(1), at(250));
    expect(track.style.getPropertyValue("--drag")).toBe("");
    expect(current()).toBe("slide-1");
    fireEvent.pointerDown(slide(1), at(350, 2));
    fireEvent.pointerUp(slide(1), at(350, 2));
    expect(current()).toBe("slide-2");
  });

  it("ends the gesture when it is cancelled on the black", () => {
    renderPlayer();
    const track = document.querySelector<HTMLElement>(".tw-player-track")!;
    fireEvent.pointerDown(slide(1), at(WIDTH - 4));
    fireEvent.pointerCancel(stage(), at(WIDTH + 4));
    fireEvent.pointerMove(slide(1), at(250));
    expect(track.style.getPropertyValue("--drag")).toBe("");
  });

  it("does not close from a press that began on the card", () => {
    renderPlayer();
    fireEvent.pointerDown(slide(1), at(WIDTH - 4));
    fireEvent.pointerUp(stage(), at(WIDTH + 4));
    fireEvent.click(stage(), { detail: 1 });
    expect(replace).not.toHaveBeenCalled();
  });
});

it("stays on the last card when a refresh drops one", () => {
  const { rerender } = renderPlayer(slideCount(4));
  for (let i = 0; i < 3; i++) fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(current()).toBe("slide-4");
  rerender(<WrappedPlayer slides={slideCount(2)} closeHref="/trips/t1" />);
  expect(current()).toBe("slide-2");
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  expect(current()).toBe("slide-1");
});

describe("WrappedPlayer keyboard", () => {
  it("moves with the arrows and closes with Escape", () => {
    renderPlayer();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(current()).toBe("slide-2");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(current()).toBe("slide-1");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(replace.mock.calls[0][0]).toBe("/trips/t1");
  });

  it("leaves the arrows and Escape to an open dialog, wherever focus is", () => {
    const sheet = (open: boolean) => [
      <Slide key="1" n={1}>{open && createPortal(<div role="dialog" />, document.body)}</Slide>,
      <Slide key="2" n={2} />,
    ];
    const { rerender } = renderPlayer(sheet(true));
    for (const key of ["ArrowRight", "ArrowLeft", "Escape"]) fireEvent.keyDown(window, { key });
    expect(current()).toBe("slide-1");
    expect(replace).not.toHaveBeenCalled();
    rerender(<WrappedPlayer slides={sheet(false)} closeHref="/trips/t1" />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(current()).toBe("slide-2");
  });

  it("leaves browser shortcuts and handled keys alone", () => {
    renderPlayer();
    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    const handled = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    handled.preventDefault();
    act(() => void window.dispatchEvent(handled));
    expect(current()).toBe("slide-1");
    expect(replace).not.toHaveBeenCalled();
  });
});

it("locks page scroll only while mounted", () => {
  document.documentElement.style.overflow = "auto";
  const { unmount } = renderPlayer();
  expect(document.documentElement.style.overflow).toBe("hidden");
  unmount();
  expect(document.documentElement.style.overflow).toBe("auto");
  document.documentElement.style.overflow = "";
});

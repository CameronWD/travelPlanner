import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { BottomRow, Polaroid, TopRow, WrappedCard, WrappedPerson } from "@/lib/wrapped/types";
import { WrappedPlayerContext, type WrappedPlayer } from "../player-context";
import { AteBestCard } from "./ate-best-card";
import { BusiestCard } from "./busiest-card";
import { SnackBottomCard } from "./snack-bottom-card";
import { SnackJointCard } from "./snack-joint-card";
import { SnackTopCard } from "./snack-top-card";
import { SplitCard } from "./split-card";

afterEach(cleanup);

type Card<K extends WrappedCard["key"]> = Extract<WrappedCard, { key: K }>;

const sam: WrappedPerson = { id: "a", name: "Sam", initial: "S" };
const alex: WrappedPerson = { id: "b", name: "Alex", initial: "A" };
const jo: WrappedPerson = { id: "c", name: "Jo", initial: "J" };
const people = [sam, alex, jo];
const LONG = "Kaiserschmarrn with a very long name that goes on and on too";

const polaroid = (caption: string | null = null): Polaroid => ({ photo: null, tone: "sky", caption, alt: "Snack" });

function renderCard(node: React.ReactNode) {
  const player: WrappedPlayer = { index: 0, total: 5, readOnly: false, goTo: vi.fn(), close: vi.fn() };
  return render(<WrappedPlayerContext.Provider value={player}>{node}</WrappedPlayerContext.Provider>);
}

const body = (container: HTMLElement) => container.querySelector<HTMLElement>(".tw-body")!;
const texts = (container: HTMLElement, selector: string) =>
  [...body(container).querySelectorAll(selector)].map((el) => el.textContent);

describe("SnackJointCard", () => {
  const card: Card<"snack-joint"> = {
    key: "snack-joint",
    tone: "pink",
    name: LONG,
    polaroid: polaroid("Salzburg · Sun 13 Dec"),
    scores: [{ person: sam, score: 9.5 }, { person: alex, score: null }],
    foot: "The foot.",
  };

  it("shows the name, one box per score and the foot", () => {
    const { container } = renderCard(<SnackJointCard card={card} tripName="EU" people={people} />);
    expect(screen.getByText(LONG)).toHaveClass("tw-clamp2");
    expect(LONG).toHaveLength(60);
    expect(texts(container, ".tw-box__num")).toEqual(["9.5", "–"]);
    expect(screen.getByText("The foot.")).toBeInTheDocument();
    expect(screen.getByRole("article")).toHaveAttribute("aria-label", "Your joint favourite, card 1 of 5");
    expect(container.querySelector<HTMLElement>(".tw-box__num")!.style.fontSize).toBe("");
  });

  it("shrinks the numbers for three scores", () => {
    const scores = people.map((person) => ({ person, score: 8 }));
    const { container } = renderCard(<SnackJointCard card={{ ...card, scores }} tripName="EU" people={people} />);
    expect(container.querySelectorAll(".tw-box")).toHaveLength(3);
    expect(container.querySelector<HTMLElement>(".tw-box__num")!.style.fontSize).toBe("40px");
  });
});

describe("SnackTopCard", () => {
  const rows: TopRow[] = [1, 2, 3, 4, 5].map((n) => ({
    name: `Snack ${n}`,
    stopName: n === 5 ? null : "Paris",
    thumb: polaroid(),
    score: 9,
    otherLine: n === 5 ? null : `Sam gave it ${n}`,
  }));
  const card: Card<"snack-top"> = {
    key: "snack-top",
    tone: "ink",
    person: alex,
    personIndex: 1,
    kicker: "Alex’s top 5",
    headline: "Alex, harder to please.",
    rows,
    foot: "The foot.",
  };

  it("shows the kicker, headline and ranked rows", () => {
    const { container } = renderCard(<SnackTopCard card={card} tripName="EU" people={people} />);
    expect(screen.getByText("Alex’s top 5")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Alex, harder to please." })).toBeInTheDocument();
    expect(texts(container, ".tw-row__rank")).toEqual(["1", "2", "3", "4", "5"]);
    for (const n of [1, 2, 3, 4]) expect(screen.getByText(`Sam gave it ${n}`)).toBeInTheDocument();
    const last = body(container).querySelectorAll(".tw-row")[4];
    expect(last.querySelectorAll(".tw-row__sub")).toHaveLength(0);
    expect(body(container).querySelector(".tw-av--lg")).toHaveClass("tw-av--b");
  });
});

describe("SnackBottomCard", () => {
  const row: BottomRow = {
    name: "Trdelník",
    sub: "Alex: “regret”",
    thumb: polaroid(),
    scores: [{ person: alex, score: 3 }, { person: sam, score: null }],
  };
  const card: Card<"snack-bottom"> = { key: "snack-bottom", tone: "cream", rows: [row], foot: null };

  it("shows each sub and scores, and no foot when null", () => {
    const { container } = renderCard(<SnackBottomCard card={card} tripName="EU" people={people} />);
    expect(screen.getByText("Alex: “regret”")).toBeInTheDocument();
    expect(texts(container, ".tw-score > span")).toEqual(["A3", "S–"]);
    expect(body(container).querySelector(".tw-score .tw-av")).toHaveClass("tw-av--b");
    expect(body(container).querySelector(".tw-foot")).toBeNull();
  });

  it("shows the foot when given", () => {
    renderCard(<SnackBottomCard card={{ ...card, foot: "Sorry." }} tripName="EU" people={people} />);
    expect(screen.getByText("Sorry.")).toHaveClass("tw-foot");
  });
});

describe("SplitCard", () => {
  it("shows both scores and comments, and no quote for an empty one", () => {
    const card: Card<"split"> = {
      key: "split",
      tone: "leaf",
      name: "Glühwein",
      polaroid: polaroid(),
      sides: [
        { person: alex, score: 9, comment: "Christmas in a cup." },
        { person: sam, score: 4, comment: "" },
      ],
      foot: "5 points apart.",
    };
    const { container } = renderCard(<SplitCard card={card} tripName="EU" people={people} />);
    expect(texts(container, ".tw-box__num")).toEqual(["9", "4"]);
    expect(texts(container, ".tw-box__quote")).toEqual(["“Christmas in a cup.”"]);
    expect(body(container).querySelector(".tw-box__quote")).toHaveClass("tw-clamp3");
    expect(body(container).querySelector(".tw-box .tw-av")).toHaveClass("tw-av--b");
    expect(screen.getByText("5 points apart.")).toBeInTheDocument();
  });
});

describe("AteBestCard", () => {
  const card: Card<"ate-best"> = {
    key: "ate-best",
    tone: "pink",
    stopName: "Salzburg",
    line: "7 Snacks.",
    polaroids: [1, 2, 3, 4, 5, 6, 7].map((n) => polaroid(`Snack ${n}`)),
    tags: ["Munich 8.1", "Paris 7.9"],
  };

  it("shows at most six polaroids at the unmeasured width, and each tag", () => {
    const { container } = renderCard(<AteBestCard card={card} tripName="EU" people={people} />);
    const figures = container.querySelectorAll<HTMLElement>(".tw-scatter > figure");
    expect(figures).toHaveLength(6);
    expect(figures[1].style.getPropertyValue("--x")).toBe("188px");
    expect(figures[1].style.getPropertyValue("--w")).toBe("162px");
    expect(texts(container, ".tw-tag")).toEqual(["Munich 8.1", "Paris 7.9"]);
  });

  it("shrinks a long Stop name to fit", () => {
    renderCard(<AteBestCard card={{ ...card, stopName: "Strasbourg" }} tripName="EU" people={people} />);
    expect(screen.getByText("Strasbourg").style.fontSize).toBe("60px");
  });

  it("scales the positions to the measured width", () => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(private cb: () => void) {}
      observe() { this.cb(); }
      disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(177);
    const { container } = renderCard(<AteBestCard card={card} tripName="EU" people={people} />);
    const second = container.querySelectorAll<HTMLElement>(".tw-scatter > figure")[1];
    expect(second.style.getPropertyValue("--x")).toBe("94px");
    expect(second.style.getPropertyValue("--w")).toBe("81px");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the scatter area without polaroids", () => {
    const { container } = renderCard(<AteBestCard card={{ ...card, polaroids: [] }} tripName="EU" people={people} />);
    expect(container.querySelector(".tw-scatter")).toBeEmptyDOMElement();
  });
});

describe("BusiestCard", () => {
  const card: Card<"busiest"> = {
    key: "busiest",
    tone: "lilac",
    heading: "Friday 11 December. 9 things.",
    polaroids: [polaroid("Sam"), polaroid("Alex"), polaroid("Jo")],
    rows: [
      { time: "08:30", title: "Breakfast", category: "Food" },
      { time: null, title: "The Residenz", category: "Sights" },
    ],
    more: "+ 3 more",
  };

  it("shows each row, two polaroids and the more line", () => {
    const { container } = renderCard(<BusiestCard card={card} tripName="EU" people={people} />);
    expect(texts(container, ".tw-row")).toEqual(["08:30BreakfastFood", "The ResidenzSights"]);
    expect(container.querySelectorAll("figure")).toHaveLength(2);
    expect(screen.getByText("+ 3 more")).toBeInTheDocument();
  });

  it("omits the more line when null", () => {
    renderCard(<BusiestCard card={{ ...card, more: null }} tripName="EU" people={people} />);
    expect(screen.queryByText("+ 3 more")).toBeNull();
  });
});

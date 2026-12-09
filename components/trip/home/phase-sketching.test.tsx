import { describe, it, expect, vi, beforeEach } from "vitest";

// phase-sketching.tsx is a lightweight async server component that reads its
// plan rows through lib/sketch-reads (card 3.N); the query-shape assertions
// (fork-scoping, ordering, the Task-13 chapter skip) live in
// lib/sketch-reads.test.ts now. This file only asserts the component calls
// the reader with the right arguments and renders what it returns.

const { readSketchingPlanMock } = vi.hoisted(() => ({ readSketchingPlanMock: vi.fn() }));

vi.mock("@/lib/sketch-reads", () => ({ readSketchingPlan: readSketchingPlanMock }));
vi.mock("@/lib/trip-slug-read", () => ({ tripSlugFor: async (id: string) => id }));
vi.mock("@/components/ui/empty-state", () => ({ EmptyState: () => null }));
vi.mock("@/components/trip/chapter-chip", () => ({ ChapterChip: () => null }));
vi.mock("@/components/trip/home/quick-actions", () => ({ QuickActions: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("next/link", () => ({ useLinkStatus: () => ({ pending: false }), default: ({ children }: { children: React.ReactNode }) => children }));
// React import needed for JSX in mocks above
import React from "react";

const { PhaseSketching } = await import("./phase-sketching");

describe("PhaseSketching plan read", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readSketchingPlanMock.mockResolvedValue({
      stops: [{ id: "s1", name: "Rome", country: "Italy", nights: 3, chapterId: null, arriveDate: null }],
      chapters: [],
    });
  });

  it("reads the Sketching plan for this trip, chapters enabled by default", async () => {
    await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip" });
    expect(readSketchingPlanMock).toHaveBeenCalledWith("trip-1", true);
  });
});

describe("PhaseSketching chapter gating (Task 13)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readSketchingPlanMock.mockResolvedValue({
      stops: [{ id: "s1", name: "Rome", country: "Italy", nights: 3, chapterId: null, arriveDate: null }],
      chapters: [{ id: "c1", name: "Chapter One", colour: "sky" }],
    });
  });

  it("passes chaptersEnabled: false through to the reader", async () => {
    await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip", chaptersEnabled: false });
    expect(readSketchingPlanMock).toHaveBeenCalledWith("trip-1", false);
  });

  it("passes chaptersEnabled: true through to the reader", async () => {
    await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip", chaptersEnabled: true });
    expect(readSketchingPlanMock).toHaveBeenCalledWith("trip-1", true);
  });

  it("defaults to enabled when chaptersEnabled is omitted (pre-toggle call sites)", async () => {
    await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip" });
    expect(readSketchingPlanMock).toHaveBeenCalledWith("trip-1", true);
  });
});

// ---------------------------------------------------------------------------
// Playground kit restyle (Task 10b) — kit DHome.jsx / Home.jsx hero + Route card
// ---------------------------------------------------------------------------

const { renderToStaticMarkup } = await import("react-dom/server");
const { EmptyState } = await import("@/components/ui/empty-state");

function findEl(node: unknown, type: unknown): { props: Record<string, unknown> } | null {
  if (node == null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findEl(n, type);
      if (f) return f;
    }
    return null;
  }
  const el = node as { type?: unknown; props?: { children?: unknown } };
  if (el.type === type) return el as { props: Record<string, unknown> };
  return findEl(el.props?.children, type);
}

describe("PhaseSketching Playground kit restyle (Task 10b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readSketchingPlanMock.mockResolvedValue({
      stops: [
        { id: "s1", name: "Rome", country: "Italy", nights: 3, chapterId: null, arriveDate: null },
        { id: "s2", name: "Florence", country: "Italy", nights: 2, chapterId: null, arriveDate: null },
      ],
      chapters: [],
    });
  });

  it("renders the coral hero Card and a Route Card, headings in order", async () => {
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(
      (await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip" })) as Parameters<typeof renderToStaticMarkup>[0],
    );
    expect([...div.querySelectorAll("h2, h3")].map((h) => h.textContent)).toEqual(["Test Trip", "Route"]);
    const hero = div.querySelector("h2")!.closest("div.border-2")!;
    expect(hero.className).toMatch(/\bbg-coral\b/);
    expect(hero.className).toMatch(/\bshadow-hard-3\b/);
    expect(hero.textContent).toContain("Sketching");
    expect(hero.textContent).toContain("2 places · ~5 nights sketched");
    const route = div.querySelectorAll("h3")[0].closest("div.border-2")!;
    expect(route.className).toMatch(/\bshadow-hard-\d\b/);
    expect(route.textContent).toContain("Rome");
    expect(route.textContent).toContain("~3 nights");
    const row = route.querySelector("li")!;
    expect(row.className).toContain("grid");
    expect(row.querySelector("span.text-right")!.textContent).toBe("~3 nights");
    expect(div.innerHTML).not.toMatch(/rounded-2xl border border-border|shadow-soft/);
    expect(div.textContent).not.toMatch(/per person|each owes|split/i);
  });

  it("keeps 'Firm up →' the hero's primary (ink) button — the island re-scopes --primary-foreground", async () => {
    const { Button } = await import("@/components/ui/button");
    const tree = await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip" });
    const btn = findEl(tree, Button)!;
    expect((btn.props.children as { props: { children: string } }).props.children).toBe("Firm up →");
    expect(btn.props.variant ?? "primary").toBe("primary");
  });

  it("renders the kit 'Plan' empty treatment when there are no stops", async () => {
    readSketchingPlanMock.mockResolvedValue({ stops: [], chapters: [] });
    const tree = await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip" });
    const empty = findEl(tree, EmptyState);
    expect(empty).not.toBeNull();
    expect(empty!.props.title).toBe("No stops yet");
    expect(empty!.props.tone).toBe("teal");
  });

  it("the no-stops empty state's '+ Add a place' opens the add-Stop form (spec 2026-10-06 §F)", async () => {
    readSketchingPlanMock.mockResolvedValue({ stops: [], chapters: [] });
    const tree = await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip" });
    const empty = findEl(tree, EmptyState)!;
    const action = empty.props.action as { props: { children: { props: { href: string } } } };
    expect(action.props.children.props.href).toBe("/trips/trip-1/plan?add=stop");
  });
});

// ---------------------------------------------------------------------------
// Next steps slot
// ---------------------------------------------------------------------------

describe("PhaseSketching Next steps slot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readSketchingPlanMock.mockResolvedValue({
      stops: [{ id: "s1", name: "Rome", country: "Italy", nights: 3, chapterId: null, arriveDate: null }],
      chapters: [],
    });
  });

  const render = async (nextSteps?: React.ReactNode) => {
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(
      (await PhaseSketching({ tripId: "trip-1", tripName: "Test Trip", nextSteps })) as Parameters<typeof renderToStaticMarkup>[0],
    );
    return div;
  };

  it("places Next steps after the Route card and before quick actions", async () => {
    const div = await render(React.createElement("div", { "data-testid": "next-steps" }));
    const steps = div.querySelector('[data-testid="next-steps"]')!;
    const actionsRow = div.querySelector('[data-testid="sketching-actions-row"]')!;
    expect(Boolean(steps.compareDocumentPosition(actionsRow) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    const route = [...div.querySelectorAll("h3")].find((h) => h.textContent === "Route")!;
    expect(Boolean(route.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("leaves no empty grid cell when there are no Next steps", async () => {
    const div = await render(null);
    expect(div.querySelector("[data-home-aside]")).toBeNull();
  });

  it("still renders Next steps when the trip has no stops", async () => {
    readSketchingPlanMock.mockResolvedValue({ stops: [], chapters: [] });
    const div = await render(React.createElement("div", { "data-testid": "next-steps" }));
    const stack = div.querySelector('[data-testid="next-steps"]')!.parentElement!;
    expect(stack.className).toMatch(/\bflex-col\b/);
    expect(stack.className).toMatch(/\bgap-3\.5\b/);
  });
});

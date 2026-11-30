import { describe, expect, it, vi } from "vitest";
import { OVERLAYS, SUBMIT_LABELS, isSubmitLabel, normaliseApostrophes, parseName, openOverlay, type Step } from "./overlays";

describe("parseName", () => {
  it("returns literals untouched", () => expect(parseName("Add Stop", {})).toBe("Add Stop"));
  it("turns /…/ into a RegExp", () => {
    const r = parseName("/^Edit /", {});
    expect(r).toBeInstanceOf(RegExp);
    expect((r as RegExp).test("Edit Paris")).toBe(true);
  });
  it("substitutes {stop}", () => expect(parseName("Edit {stop}", { stop: "Vienna" })).toBe("Edit Vienna"));
  it("escapes substituted text inside a RegExp", () =>
    expect((parseName("/^Edit {stop}$/", { stop: "St. Anton (AT)" }) as RegExp).test("Edit St. Anton (AT)")).toBe(true));
});

/** Both click-like step shapes carry a `{role, name}` to check — used by the
 * OVERLAYS-wide assertions below so `clickInCard` gets the same coverage as
 * plain `click` steps. */
function clickLike(s: Step): { role: string; name: string } | undefined {
  if ("click" in s) return s.click;
  if ("clickInCard" in s) return s.clickInCard;
  return undefined;
}

describe("OVERLAYS", () => {
  it("matches a dialog's title whatever its capitalisation", () => {
    for (const o of OVERLAYS) {
      const name = o.expect.name && parseName(o.expect.name, {});
      if (name instanceof RegExp && /[a-z]/i.test(name.source)) expect(name.flags).toContain("i");
    }
  });

  it("has unique ids", () => expect(new Set(OVERLAYS.map((o) => o.id)).size).toBe(OVERLAYS.length));
  // A changed count is a prompt to re-read the list, not a contract.
  it("covers the 61 recipes last walked against the app", () => expect(OVERLAYS).toHaveLength(61));
  it("drops the recipes whose surface is gone: What-if plans (hidden) and the trips list's Trip actions", () => {
    const ids = OVERLAYS.map((o) => o.id);
    for (const gone of ["fork-switcher", "new-variant", "promote-fork", "trip-actions"]) expect(ids).not.toContain(gone);
  });
  it("only a step that says so may click inside an open dialog, and only on phones, where a sheet holds the next step", () => {
    const within = OVERLAYS.filter((o) => o.steps.some((s) => ("click" in s && s.click.within) || ("css" in s && s.within)));
    expect(within.map((o) => o.id).sort()).toEqual(
      [
        "feedback-phone",
        "feedback-reviews-phone",
        "stop-add-phone",
        "import-booking-phone",
        "stop-menu-phone",
        "card-actions-menu-phone",
        "cost-add",
        "schedule-item-phone",
        "item-add-phone",
        "chapter-add-phone",
        "to-pay-row-menu-phone",
        "wishlist-add-phone",
        "add-from-globe-phone",
        "checklist-edit-phone",
      ].sort(),
    );
    expect(within.every((o) => o.only === "phone")).toBe(true);
  });
  it("never clicks a submit/confirm/destructive label", () => {
    // Resolve through parseName first — a raw-name comparison misses a
    // RegExp trigger (e.g. /^Make .+ the real plan$/) that happens to also
    // match a SUBMIT_LABELS string ("Make this the real plan") even though
    // the two strings are literally different.
    for (const o of OVERLAYS)
      for (const s of o.steps) {
        const click = clickLike(s);
        if (!click) continue;
        const parsed = parseName(click.name, { stop: "X" });
        if (parsed instanceof RegExp) {
          for (const label of SUBMIT_LABELS) {
            expect(parsed.test(label), `${o.id}'s "${click.name}" matches SUBMIT_LABELS "${label}"`).toBe(false);
            expect(parsed.test(label.replace(/'/g, "\u2019")), `${o.id}'s "${click.name}" matches SUBMIT_LABELS "${label}" with a curly apostrophe`).toBe(false);
          }
        } else {
          expect(isSubmitLabel(parsed), `${o.id} clicks "${click.name}"`).toBe(false);
        }
      }
  });
  it("the never-click list matches a straight or curly apostrophe, and names the Reviews buttons", () => {
    expect(isSubmitLabel("Nothing to attach")).toBe(true);
    for (const l of ["Standard Review", "Deep Review", "Start Deep Review"]) expect(isSubmitLabel(l)).toBe(true);
    expect(normaliseApostrophes("\u2018a\u2019")).toBe("'a'");
  });
  it("every name parses", () => {
    for (const o of OVERLAYS) {
      for (const s of o.steps) {
        const click = clickLike(s);
        if (click) expect(() => parseName(click.name, { stop: "X" })).not.toThrow();
      }
      if (o.expect.name) expect(() => parseName(o.expect.name!, { stop: "X" })).not.toThrow();
    }
  });
  it("recipes using {stop} derive it first", () => {
    for (const o of OVERLAYS) {
      const idx = o.steps.findIndex((s) => clickLike(s)?.name.includes("{stop}"));
      if (idx >= 0) expect(o.steps.slice(0, idx).some((s) => "deriveStop" in s), o.id).toBe(true);
    }
  });
  it("save-template is width-aware: an optional tab click, then a clickInCard scoped to \"Packing\"", () => {
    const recipe = OVERLAYS.find((o) => o.id === "save-template")!;
    expect(recipe.steps).toEqual([
      { click: { role: "tab", name: "/Packing/", optional: true } },
      { clickInCard: { heading: "Packing", role: "button", name: "Save as template", exact: true } },
    ]);
  });
});

describe("command-palette recipe", () => {
  const recipe = () => OVERLAYS.find((o) => o.id === "command-palette")!;
  it("clicks the phone header's Search button, by its exact name", () => {
    const step = recipe().steps[0];
    if (!("click" in step)) throw new Error("expected a click step");
    expect(step.click).toEqual({ role: "button", name: "Search", exact: true });
  });
  it("is phone-only: from 1280px the sidebar's inline search field replaces the dialog", () =>
    expect(recipe().only).toBe("phone"));
});

describe("day add recipes", () => {
  const byId = (id: string) => OVERLAYS.find((o) => o.id === id)!;
  it("expects a menu on desktop and a sheet (dialog) on phones", () => {
    expect(byId("day-add-menu")).toMatchObject({ only: "desktop", expect: { role: "menu" } });
    expect(byId("day-add-sheet-phone")).toMatchObject({ only: "phone", expect: { role: "dialog" } });
  });
});

describe("recipes that differ by form", () => {
  const byId = (id: string) => OVERLAYS.find((o) => o.id === id)!;
  it.each([
    ["traveller-menu", "traveller-menu-phone"],
    ["hop-mode", "hop-mode-phone"],
    ["stop-add", "stop-add-phone"],
    ["import-booking", "import-booking-phone"],
    ["chapter-add", "chapter-add-phone"],
    ["wishlist-add", "wishlist-add-phone"],
    ["add-from-globe", "add-from-globe-phone"],
    ["checklist-edit", "checklist-edit-phone"],
    ["feedback", "feedback-phone"],
    ["feedback-reviews", "feedback-reviews-phone"],
    ["schedule-item", "schedule-item-phone"],
  ])("%s is desktop-only and %s is its phone pair", (desktop, phone) => {
    expect(byId(desktop).only).toBe("desktop");
    expect(byId(phone).only).toBe("phone");
  });
  it("a converted menu opens as a dialog on a phone and a menu on a desktop", () => {
    expect(byId("traveller-menu").expect.role).toBe("menu");
    expect(byId("traveller-menu-phone").expect).toEqual({ role: "dialog", name: "Account" });
    expect(byId("hop-mode").expect.role).toBe("menu");
    for (const [id, name] of [
      ["card-actions-menu-phone", "Card actions"],
      ["to-pay-row-menu-phone", "Cost actions"],
      ["checklist-move-phone", "Move to list"],
      ["apply-template-phone", "Packing templates"],
    ]) {
      expect(byId(id)).toMatchObject({ only: "phone", expect: { role: "dialog", name } });
    }
    expect(byId("hop-mode-phone").expect).toEqual({ role: "dialog", name: "How you travel this hop" });
  });
  it("no phone recipe asks for a menuitem, which a sheet does not have", () => {
    for (const o of OVERLAYS.filter((r) => r.only === "phone")) {
      expect(o.steps.some((s) => "click" in s && s.click.role === "menuitem")).toBe(false);
    }
  });
});

describe("recipes repaired after batch 2 (unverified against the app)", () => {
  const byId = (id: string) => OVERLAYS.find((o) => o.id === id)!;
  const firstClick = (id: string) => {
    const step = byId(id).steps[0];
    if (!("click" in step)) throw new Error(`${id} starts with no click`);
    return step.click;
  };
  it.each(["stop-add-phone", "import-booking-phone", "chapter-add-phone"])("%s opens the phone Plan's Add to the plan sheet first", (id) =>
    expect(firstClick(id)).toEqual({ role: "button", name: "Add to the plan", exact: true }));
  it.each(["hop-mode", "hop-mode-phone"])("%s matches a pill whose name leads with its own text", (id) =>
    expect((parseName(firstClick(id).name, {}) as RegExp).test("8 min walk. How this hop is travelled: Automatic")).toBe(true));
  it.each(["reminder-add", "reminder-edit"])("%s opens the phone Checklists' Reminders tab first", (id) => {
    expect(byId(id)).toMatchObject({ route: "/checklists", only: "phone" });
    expect(firstClick(id).role).toBe("tab");
  });
  it.each(["card-actions-menu-phone", "cost-add"])("%s expands a stay card in the Stop sheet's Stay tab", (id) =>
    expect(byId(id).steps.slice(1, 3)).toEqual([
      { click: { role: "radio", name: "/^Stay/", within: "dialog" } },
      { css: '[data-testid="accommodation-row"] > button[aria-expanded="false"]', within: "dialog" },
    ]));
});

describe("openOverlay", () => {
  it("reports a missing trigger as a gap instead of throwing", async () => {
    const empty = { count: vi.fn(async () => 0), first: vi.fn() };
    const page = { getByRole: vi.fn(() => empty), locator: vi.fn(() => ({ count: async () => 0 })) };
    const recipe = OVERLAYS.find((o) => o.id === "make-it-fit")!;
    await expect(openOverlay(page as never, recipe)).resolves.toEqual({ ok: false, reason: 'trigger not found: button "Make it fit"' });
  });

  it("turns a thrown click() error into a gap naming the step, instead of throwing", async () => {
    // A real Playwright actionability timeout's message carries a long
    // multi-line "Call log:" trace after the summary line — only the first
    // line should end up in the reason.
    interface FakeLocator {
      count: () => Promise<number>;
      first: () => FakeLocator;
      click: () => Promise<void>;
    }
    const target: FakeLocator = {
      count: vi.fn(async () => 1),
      first: vi.fn((): FakeLocator => target),
      click: vi.fn(async () => {
        throw new Error("locator.click: Timeout 5000ms exceeded.\nCall log:\n  - waiting for locator");
      }),
    };
    const page = {
      getByRole: vi.fn(() => target),
      locator: vi.fn(() => ({ count: vi.fn(async () => 0) })),
    };
    const recipe = OVERLAYS.find((o) => o.id === "make-it-fit")!;
    await expect(openOverlay(page as never, recipe)).resolves.toEqual({
      ok: false,
      reason: 'click button "Make it fit": locator.click: Timeout 5000ms exceeded.',
    });
  });

  // Final review: the call log's "… intercepts pointer events" line names the element that
  // actually got the click — the whole point of the gap — so it survives, ANSI-stripped.
  const throwingPage = (message: string) => {
    interface FakeLocator {
      count: () => Promise<number>;
      first: () => FakeLocator;
      click: () => Promise<void>;
    }
    const target: FakeLocator = {
      count: vi.fn(async () => 1),
      first: vi.fn((): FakeLocator => target),
      click: vi.fn(async () => {
        throw new Error(message);
      }),
    };
    return { getByRole: vi.fn(() => target), locator: vi.fn(() => ({ count: vi.fn(async () => 0) })) };
  };
  const dim = (line: string) => `\u001b[2m${line}\u001b[22m`;

  it("keeps the call-log line naming the element that intercepts the click", async () => {
    const message = [
      "locator.click: Timeout 5000ms exceeded.",
      "Call log:",
      dim(`  - waiting for getByRole('button', { name: 'Delete trip' }).first()`),
      dim(`    - locator resolved to <button type="button" class="inline-flex items-center gap-2">Delete trip</button>`),
      dim("  - attempting click action"),
      dim("    2 × waiting for element to be visible, enabled and stable"),
      dim("      - element is visible, enabled and stable"),
      dim("      - scrolling into view if needed"),
      dim("      - done scrolling"),
      dim(`      - <h3 class="text-base font-semibold">Danger zone</h3> from <div class="rounded-2xl border p-4">…</div> subtree intercepts pointer events`),
      dim("    - retrying click action"),
      dim("      - waiting 20ms"),
      dim(`      - <h3 class="text-base font-semibold">Danger zone</h3> from <div class="rounded-2xl border p-4">…</div> subtree intercepts pointer events`),
      "",
    ].join("\n");
    const recipe = OVERLAYS.find((o) => o.id === "make-it-fit")!;
    const result = await openOverlay(throwingPage(message) as never, recipe);
    expect(result).toEqual({
      ok: false,
      reason:
        'click button "Make it fit": locator.click: Timeout 5000ms exceeded. — ' +
        '<h3 class="text-base font-semibold">Danger zone</h3> from <div class="rounded-2xl border p-4">…</div> subtree intercepts pointer events',
    });
    expect((result as { reason: string }).reason).not.toMatch(/\u001b/);
  });

  it("caps the interceptor line at 200 characters", async () => {
    const longClass = "x".repeat(300);
    const message = `locator.click: Timeout 5000ms exceeded.\nCall log:\n${dim(`      - <div class="${longClass}">…</div> intercepts pointer events`)}`;
    const recipe = OVERLAYS.find((o) => o.id === "make-it-fit")!;
    const result = (await openOverlay(throwingPage(message) as never, recipe)) as { ok: false; reason: string };
    const [, interceptor] = result.reason.split(" — ");
    expect(interceptor.startsWith('<div class="xxx')).toBe(true);
    expect(interceptor.length).toBeLessThanOrEqual(200);
    expect(interceptor).not.toMatch(/\u001b|\[2m|\[22m/);
  });
});

// --------------------------------------------------------------------------
// click.optional / clickInCard — LA-018 harness fix, save-template recipe
// --------------------------------------------------------------------------

describe("openOverlay: click.optional and clickInCard", () => {
  interface FakeLocator {
    count: () => Promise<number>;
    first: () => FakeLocator;
    click: () => Promise<void>;
    locator: (selector: string) => FakeLocator;
    getByRole: (role: string, options?: { name?: unknown; exact?: boolean }) => FakeLocator;
    waitFor: () => Promise<void>;
  }

  /** A locator with `count`, whose `.getByRole(role, options)` (used to
   * scope into a Card) is answered by `onInner` — defaulting to "nothing
   * there". */
  function fakeLocator(count: number, onInner?: () => FakeLocator): FakeLocator {
    const self: FakeLocator = {
      count: vi.fn(async () => count),
      first: vi.fn(() => self),
      click: vi.fn(async () => {}),
      locator: vi.fn(() => fakeLocator(0)),
      getByRole: vi.fn(() => (onInner ? onInner() : fakeLocator(0))),
      waitFor: vi.fn(async () => {}),
    };
    return self;
  }

  const CARD_SELECTOR_PREFIX = "div:has(";

  /**
   * `tab`: count for `getByRole("tab", …)`. `card`: count for the
   * `div:has(…)` Card-heading selector; when it's >0, `cardButton` is the
   * count `.locator(...)` inside that Card returns. `fallbackButton`: count
   * for the unscoped `getByRole("button", …)` clickInCard falls back to.
   * `dialog`: count for the `[role=dialog]` "already open" guard (0 unless
   * a test says otherwise).
   */
  function fakePage(opts: { tab: number; card: number; cardButton?: number; fallbackButton?: number; dialog?: number }) {
    const dialogLocator = fakeLocator(opts.dialog ?? 0);
    const cardLocator = fakeLocator(opts.card, () => fakeLocator(opts.cardButton ?? 0));
    const page = {
      locator: vi.fn((selector: string) => (selector.startsWith(CARD_SELECTOR_PREFIX) ? cardLocator : dialogLocator)),
      getByRole: vi.fn((role: string) => (role === "tab" ? fakeLocator(opts.tab) : fakeLocator(opts.fallbackButton ?? 0))),
    };
    return { page, cardLocator };
  }

  const recipe = OVERLAYS.find((o) => o.id === "save-template")!;

  it("desktop shape: no tab (skipped, not a gap) — clickInCard finds the button scoped to the Packing card via getByRole", async () => {
    const { page, cardLocator } = fakePage({ tab: 0, card: 1, cardButton: 1 });
    await expect(openOverlay(page as never, recipe)).resolves.toEqual({ ok: true });
    // The unscoped fallback getByRole("button", …) must never have been used.
    expect(page.getByRole).not.toHaveBeenCalledWith("button", expect.anything());
    // The trigger inside the Card is found via Locator.getByRole, not a CSS
    // text selector on .locator() — :text-is() would match the shared
    // Button's inner label <span>, not the <button> itself (TC-08).
    expect(cardLocator.getByRole).toHaveBeenCalledWith("button", { name: "Save as template", exact: true });
    expect(cardLocator.locator).not.toHaveBeenCalled();
  });

  it("phone shape: the tab is clicked, then clickInCard falls back to an unscoped click (no Card exists)", async () => {
    const { page } = fakePage({ tab: 1, card: 0, fallbackButton: 1 });
    await expect(openOverlay(page as never, recipe)).resolves.toEqual({ ok: true });
    expect(page.getByRole).toHaveBeenCalledWith("tab", expect.objectContaining({ name: /Packing/ }));
  });

  it("reports the card-scoped trigger as a gap, naming the card, when the Card exists but the button doesn't", async () => {
    const { page } = fakePage({ tab: 0, card: 1, cardButton: 0 });
    await expect(openOverlay(page as never, recipe)).resolves.toEqual({
      ok: false,
      reason: 'trigger not found: button "Save as template" in card "Packing"',
    });
  });

  it("reports a plain gap (no \"in card\") when neither the tab nor the fallback button exist", async () => {
    const { page } = fakePage({ tab: 0, card: 0, fallbackButton: 0 });
    await expect(openOverlay(page as never, recipe)).resolves.toEqual({
      ok: false,
      reason: 'trigger not found: button "Save as template"',
    });
  });

  it("an optional click step never reports its own gap — a recipe whose only step is skipped still falls through to the final \"overlay did not open\" check", async () => {
    const optionalOnly: typeof recipe = {
      ...recipe,
      steps: [{ click: { role: "tab", name: "Packing", optional: true } }],
      expect: { role: "dialog", name: "Never opens" },
    };
    // The tab is absent (skipped, not a gap) and nothing ever opens the
    // dialog — the final `expect` wait times out, which is the gap that
    // must surface, not a false "trigger not found" from the optional step.
    const neverVisible = fakeLocator(0);
    neverVisible.waitFor = vi.fn(async () => {
      throw new Error("Timeout 5000ms exceeded.");
    });
    const page = {
      locator: vi.fn(() => fakeLocator(0)),
      getByRole: vi.fn((role: string) => (role === "tab" ? fakeLocator(0) : neverVisible)),
    };
    await expect(openOverlay(page as never, optionalOnly)).resolves.toEqual({
      ok: false,
      reason: 'overlay did not open: dialog "Never opens"',
    });
  });

  it("the dialog-already-open guard still applies before a clickInCard step", async () => {
    const clickInCardOnly: typeof recipe = { ...recipe, steps: [recipe.steps[1]] };
    const { page } = fakePage({ tab: 0, card: 1, cardButton: 1, dialog: 1 });
    await expect(openOverlay(page as never, clickInCardOnly)).resolves.toEqual({ ok: false, reason: "a dialog is already open" });
  });
});

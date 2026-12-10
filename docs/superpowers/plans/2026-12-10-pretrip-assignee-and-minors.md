# Pre-trip assignee filter and tools; three minors — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Pre-trip items be filtered by assignee and assigned through the Claude (MCP) tools; stop the empty-day Flag on past days; show Day ideas on a travel-only day in the Day view; tidy the skipped print row.

**Architecture:** The assignee column (`ChecklistItem.assignedToId`) and its app UI already exist. Task 1 makes the server actions refuse an assignee on non-PRETRIP items; Task 2 exposes it through the MCP read and write tools; Task 3 adds a client-only filter to `Checklist`. Tasks 4–6 are independent one-file fixes.

**Tech Stack:** Next.js (app router, server actions), React 19, Prisma, zod, MCP server SDK, Vitest + Testing Library.

**Spec:** `docs/specs/2026-12-10-pretrip-assignee-and-minors.md`

## Global Constraints

- Verification per task: `npx vitest related --run <changed source files>` + `npx tsc --noEmit` + `npx eslint <changed files>`. Never the full suite per task.
- Zero comments unless the WHY is non-obvious; no JSDoc.
- The commit that does Task 1 carries the trailer `Resolves-Feedback: cmx85oinc000u07jkrxzkmon1` (also Tasks 2 and 3).
- Copy is fixed: "Nothing assigned to <name>", "Nothing for Anyone", chip labels "All", Traveller display name (via `travellerName`), "Anyone"; print marker "· skipped"; MCP refusal "Packing items use whose, not assignedTo".
- Do not touch: `.vitest.gates.config.ts`, `AGENTS.md`, `designhandover/`.

## Review Focus

1. A filter is on, then the selected Traveller's last assigned item is reassigned → the chips must not vanish leaving the list filtered to nothing with no way back; if chip visibility goes false, the filter resets to All (Task 3 test).
2. Ticking an item while filtered keeps it in the filtered view (tick does not change assignee) and the progress bar moves (Task 3 test).
3. `update_checklist_item` with `assignedTo: null` on a PRETRIP item clears it, and is forwarded as `assignedToId: null` (not `""` and not omitted) (Task 2 test).
4. An empty-day Flag for *today* still fires while travelling (Task 4 test).
5. A day of only Transport with **no** day Stop (ideas.all empty) shows neither NearbyWishlist nor an empty ideas block (Task 5 test).

---

### Task 1: Server actions refuse an assignee on non-PRETRIP items

**Files:**
- Modify: `server/actions/checklists.ts` (`addChecklistItem` ~line 111, `updateChecklistItem` ~line 194)
- Test: `server/actions/checklists.test.ts`

**Interfaces:**
- Produces: `addChecklistItem` / `updateChecklistItem` return `formFail("Only Pre-trip items can be assigned.")` when a non-empty `assignedToId` is given for a `kind !== "PRETRIP"` item (add: `data.kind`; update: `item.kind`). Update with `assignedToId: null` on any kind is still allowed.

- [ ] **Step 1:** Add tests in the file's existing style: `"addChecklistItem refuses an assignee on a PACKING item"` (expects `success: false`, `db.checklistItem.create` not called) and `"updateChecklistItem refuses an assignee on a PACKING item"` (expects `success: false`, `db.checklistItem.update` not called); plus `"updateChecklistItem still assigns a PRETRIP item"` if no such test exists.
- [ ] **Step 2:** `npx vitest run server/actions/checklists.test.ts` → the two refusal tests FAIL.
- [ ] **Step 3:** Add the guard right after parsing, before the membership lookup, in both actions.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** Task-done verification; commit `fix(checklists): only a Pre-trip item can be assigned` with the `Resolves-Feedback` trailer.

---

### Task 2: MCP tools read and write a Pre-trip assignee

**Files:**
- Modify: `lib/mcp/reads/lists.ts` (`CHECKLIST_VIEW_SELECT`, `ChecklistRow`, `McpChecklistItem`, `toChecklistView`)
- Modify: `lib/mcp/tools/lists-write.ts` (`add_checklist_item`, `update_checklist_item`, the header comment block lines ~46-49 about `assignedToId`)
- Test: `lib/mcp/reads/lists.test.ts`, `lib/mcp/tools/lists-write.test.ts`

**Interfaces:**
- Consumes: Task 1's action-level refusal.
- Produces: `McpChecklistItem.assignedTo: { id: string; name: string } | null` — non-null only when `kind === "PRETRIP"` and assigned (name via `travellerName`). Select adds `assignedTo: { select: TRAVELLER_SELECT }`.
- Tool input `assignedTo`: on `add_checklist_item` `z.string().optional()`; on `update_checklist_item` `z.string().nullable().optional()`. Description: `"Pre-trip only: the Traveller's user id this task is assigned to (who will sort it). Omit for Anyone; on update, null hands it back to Anyone. Packing items use whose instead."`
- Forwarding: add → `assignedToId: assignedTo`; update → `assignedToId: assignedTo` (null passes through as null). Neither key sent when `assignedTo` is undefined.
- Refusal before calling the action: `assignedTo` given (non-null) with `kind !== "PRETRIP"` on add → tool returns the same refusal shape `runWrite` produces for `{ success: false, errors: { _: ["Packing items use whose, not assignedTo"] } }` (follow how `ONE_ABOUT` is returned). On update, the action's Task-1 refusal covers it (the tool doesn't know the kind).
- Tool descriptions: `add_checklist_item` gains "A Pre-trip task can be assigned to one Traveller with assignedTo." Remove the comment paragraph explaining why `assignedToId` is not exposed.

- [ ] **Step 1:** Tests:
  - reads: `"toChecklistView gives a PRETRIP item its assignee and a PACKING item none"` — `assignedTo` equals `{ id, name }` for PRETRIP; `null` for PACKING even if the row has one.
  - writes: `"add_checklist_item forwards assignedTo as assignedToId on a PRETRIP item"` → `toHaveBeenCalledWith(TRIP_ID, { kind: "PRETRIP", text: "Get eSIM", assignedToId: "u2" })`; `"add_checklist_item refuses assignedTo on a PACKING item"` → `addChecklistItem` not called, result text contains `Packing items use whose, not assignedTo`; `"update_checklist_item assignedTo null clears the assignee"` → `updateChecklistItem` called with `(ITEM_ID, { assignedToId: null })`; `"update_checklist_item without assignedTo leaves it out"` → called with `{ text: "x" }` only.
- [ ] **Step 2:** Run both test files → new tests FAIL.
- [ ] **Step 3:** Implement as in Interfaces. Check `checklistItemUpdateSchema.assignedToId` accepts `null` (it is `z.string()...` — if it rejects null, make it `.nullable()` so null maps to null; add that to the schema test if one exists in `lib/validations`).
- [ ] **Step 4:** Re-run → PASS. Also `npx vitest run lib/mcp` to catch snapshot/shape tests of `get_checklists`; update any that pin the old item shape to include `assignedTo`.
- [ ] **Step 5:** Task-done verification; commit `feat(mcp): read and set a Pre-trip item's assignee` with the trailer.

---

### Task 3: Pre-trip assignee filter

**Files:**
- Modify: `components/trip/checklist.tsx` (`Checklist`, `AddItemForm`)
- Test: `components/trip/checklist.test.tsx`

**Interfaces:**
- Filter state lives in `Checklist`: `type AssigneeFilter = "all" | "anyone" | string /* member id */`, `useState<AssigneeFilter>("all")`.
- Chips render only when `kind === "PRETRIP" && showAssignee && (members?.length ?? 0) >= 2 && items.some((i) => i.assignedTo)`. If that becomes false while filter ≠ "all", treat filter as "all" (derive, don't store).
- Chips: a `role="group"` with `aria-label="Filter by who it's assigned to"`, buttons with `aria-pressed`, order: All, each member (label `travellerName(member)` or the member's existing display field), Anyone. Style like existing small pills in the app (`rounded-full border-2 border-border` as the tab badges use); ≥44px touch target on coarse pointers like the row actions.
- Filtered list: member id → `i.assignedTo?.id === id`; "anyone" → `!i.assignedTo`. Apply to `shown` (after optimistic) for rendering and for `ChecklistProgress` (done/total of filtered).
- While filter ≠ "all": pass a prop that hides the reorder (up/down) controls in `ChecklistRow` (reuse an existing switch if `ChecklistRow` has one; else add `canReorder?: boolean`).
- `AddItemForm` gains `defaultAssigneeId?: string` — the member id when filtering by a person, else undefined; the assignee select's state follows it (`useEffect` or `key` remount on change — pick the key remount, simpler).
- Empty filtered result: instead of the Card, render `<p className="text-body font-semibold text-muted-foreground">` "Nothing assigned to <name>" or "Nothing for Anyone"; the progress bar is not shown then. The add form still shows.

- [ ] **Step 1:** Tests (two members Cam `u1`, Xanthia `u2`; items: one assigned u1, one assigned u2, one unassigned, one done assigned u2):
  - `"shows assignee filter chips only when a Pre-trip item is assigned and there are two Travellers"` — absent with one member; absent when no item is assigned; present otherwise.
  - `"filtering by a Traveller shows only their items and counts only them"` — click "Xanthia": only her 2 rows; progress text reflects 1 of 2.
  - `"Anyone shows only unassigned items"`.
  - `"reorder controls are hidden while filtered"`.
  - `"adding while filtered by a Traveller defaults the assignee to them"` — submit → `addChecklistItem` called with `assignedToId: "u2"`.
  - `"a filter matching nothing says so"` — rerender with u2's items unassigned... simpler: items where only u1 assigned, click Anyone with no unassigned → "Nothing for Anyone".
  - `"the filter falls back to All when no item is assigned any more"` — rerender with no assigned items: all rows shown, no chips.
  - `"ticking while filtered keeps the row and moves the progress"`.
- [ ] **Step 2:** `npx vitest run components/trip/checklist.test.tsx` → new tests FAIL.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** Task-done verification; commit `feat(checklists): filter the Pre-trip checklist by who it's assigned to` with the trailer.

---

### Task 4: The empty-day Flag skips days before the Trip's today

**Files:**
- Modify: `lib/flags.ts` (`flagEmptyDays` ~line 307, its call in `detectFlags` ~line 1578)
- Test: `lib/flags.test.ts`

**Interfaces:**
- `flagEmptyDays(stops, transports, accommodations, items, tripStart, tripEnd, homeTimezone?, today?: string | null): Flag[]` — when `today` is given, days `< today` produce no Flag. `detectFlags` passes its `today`.

- [ ] **Step 1:** Tests: `"flagEmptyDays raises nothing for a day before today"` (trip 2026-01-01..03, all empty, today 2026-01-02 → flags for 01-02 and 01-03 only); `"flagEmptyDays still flags an empty today"`; `"flagEmptyDays with no today flags every empty day"`.
- [ ] **Step 2:** Run → first FAILS.
- [ ] **Step 3:** Implement; start the walk at `max(tripStart, today)`.
- [ ] **Step 4:** Run → PASS; also `npx vitest run lib/flags` for the other flag test files.
- [ ] **Step 5:** Task-done verification; commit `fix(flags): a past day raises no empty-day Flag`.

---

### Task 5: A free-form day with entries shows Day ideas in the Day view

**Files:**
- Modify: `components/trip/day/day-plan-card.tsx` (~lines 86-96)
- Modify: `lib/day-view-model.ts`, `lib/day-view-loader.ts` — remove `allSkipped` (its only reader is the card) if nothing else reads it after the change
- Test: `components/trip/day/day-plan-card.test.tsx`

**Interfaces:**
- In the `hasEntries` branch: `freeForm` → no NearbyWishlist; Day ideas rows when `ideas.all.length > 0`. Not free-form → NearbyWishlist as today.

- [ ] **Step 1:** Replace the test `"a travel-only day (free-form, has entries, no Items) shows no ideas block"` with `"a travel-only day (free-form, has entries, no Items) shows the Day ideas and no Nearby Wishlist"`; add `"a free-form day with no Day ideas (no day Stop) shows neither block"` (`ideas.all: []` → no `day-ideas`, no `nearby`). Drop `allSkipped` from test data if the field is removed.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; remove `allSkipped` from model/loader/types if unused.
- [ ] **Step 4:** Run → PASS; `npx vitest related --run lib/day-view-model.ts lib/day-view-loader.ts components/trip/day/day-plan-card.tsx`.
- [ ] **Step 5:** Task-done verification; commit `fix(day): a travel-only day offers Day ideas, as Home does`.

---

### Task 6: Skipped print row reads "Title (10:00 – 11:00) · skipped"

**Files:**
- Modify: `app/(app)/trips/[tripId]/print/page.tsx` (~lines 493-497, 519-520)
- Test: `app/(app)/trips/[tripId]/print/page.test.tsx` (test at ~line 411)

**Interfaces:** timed: title span, then the `(10:00 – 11:00)` span when there's an end time, then `· skipped`. Untimed: title, then `· skipped`. Strike-through stays on the title only.

- [ ] **Step 1:** Update the test at ~411: give the timed item `endTime: "11:00"`; assert the text order `Colosseum`, `(10:00 – 11:00)`, `· skipped` (e.g. `/>Colosseum<\/span>.*\(10:00 – 11:00\).*· skipped/s`) and `/>Gelato crawl<\/span><span[^>]*>· skipped/`; assert `(skipped)` no longer appears.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Task-done verification; commit `fix(print): a skipped row reads its time, then · skipped`.

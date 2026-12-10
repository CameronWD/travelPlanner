# Pre-trip assignee filter and tools; three Skipped/Flag minors

Date: 2026-12-10
Glossary: CONTEXT.md **Checklist** (assigned to / Anyone), **Flag** (empty day), **Day ideas**.
Feedback: cmx85oinc000u07jkrxzkmon1 (section A).

## A — Pre-trip assignee

The app already stores `ChecklistItem.assignedToId`, edits it in the Pre-trip
add/edit dialogs ("Anyone" = null), and shows the assignee's avatar on a row.

- **A1 Filter chips** — All · one chip per Traveller (by name) · Anyone, above
  the Pre-trip progress bar. Shown only when the Trip has ≥2 Travellers and at
  least one Pre-trip item is assigned. A person's chip shows only items assigned
  to that person; Anyone shows only unassigned items. Default All; not
  remembered (client state only).
- **A2 While filtered** — the progress bar counts the filtered items; the Pre-trip
  tab badge and page header counts stay whole-list. Reorder (up/down) is hidden
  while any filter other than All is on. The add form's assignee defaults to the
  filtered person (All/Anyone → Anyone). A filter matching nothing shows one
  line: "Nothing assigned to <name>" / "Nothing for Anyone", not the empty state.
- **A3 Claude tools (MCP)** — `get_checklists` returns
  `assignedTo: { id, name } | null` on PRETRIP items only. `add_checklist_item`
  and `update_checklist_item` accept `assignedTo` (a Traveller's user id;
  `null` on update clears it). PRETRIP only: on any other kind it is refused
  with "Packing items use whose, not assignedTo"; the server actions
  (`addChecklistItem`, `updateChecklistItem`) refuse an assignee on a non-PRETRIP
  item too. Tool descriptions say Pre-trip items can be assigned. Remove the
  stale comment in lib/mcp/tools/lists-write.ts explaining its omission.
- **A4 (operator, after deploy)** — reassign the existing "Xanni: …" items to
  Xanthia through the Claude connection. No migration.

## B — Empty-day Flag skips past days

`flagEmptyDays` (lib/flags.ts) takes the Trip's today (already in
`detectFlags` input). Days strictly before it raise no empty-day Flag. Today and
later unchanged; with no `today` known, behaviour is unchanged.

## C — Travel-only day shows Day ideas in the Day view

components/trip/day/day-plan-card.tsx: the "all Skipped" branch generalises to
free-form (`isFreeFormDay`: no Items that count). A day with entries but no
counting Items — only Transport, only Skipped Items, or both — shows Day ideas
under the Timeline instead of NearbyWishlist, matching Home
(components/trip/home/phase-travelling.tsx). Day ideas still need a day Stop
(no Stop → no rows, and no NearbyWishlist either on a free-form day).

## D — Print row for a Skipped Item

app/(app)/trips/[tripId]/print/page.tsx: timed row reads
"Title (10:00 – 11:00) · skipped"; untimed "Title · skipped". Strike-through
stays.

## Out of scope

Other Flags on past days; remembering the filter; any data migration.

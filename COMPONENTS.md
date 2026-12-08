# TEEPEE — Shared UI Primitives Cookbook

This file is the source of truth for the shared primitives extracted during the
`refactor/shared-ui-primitives-and-composables` branch. It covers:

- [Catalog](#catalog) — every primitive, its home, and its one-line purpose
- [Recipes](#recipes) — step-by-step patterns for the most common tasks
- [When to extract](#when-to-extract) — the tuned rule-of-three
- [State tables](#state-tables) — rest, pressed, disabled, loading and focus for Button, Chip, Input and Card
- [Deliberately left duplicated](#deliberately-left-duplicated) — what was not unified, and why

See also: **`docs/adr/0026-shared-ui-conventions.md`** (extraction decisions) and
**`docs/adr/0027-unified-action-result.md`** (the unified result type).

---

## Catalog

| Primitive | File | Purpose |
|---|---|---|
| `ActionResult<T>` | `lib/action-result.ts` | Discriminated success/failure type for server actions. Generic `T` extends the success branch. |
| `ok()` / `ok(data)` | `lib/action-result.ts` | Build a success result, optionally with a payload. |
| `fail(errors)` | `lib/action-result.ts` | Build a failure result from a `FieldErrors` dict. |
| `flattenZodErrors(error)` | `lib/action-result.ts` | Flatten a `ZodError` to `FieldErrors`. Form-level errors appear under `"_"` only when present. |
| `validationResult(error)` | `lib/action-result.ts` | Convenience: `fail(flattenZodErrors(error))` in one call. |
| `useServerAction` | `components/ui/use-server-action.ts` | Wraps `useTransition` + `ActionResult` routing. Returns `{ run, isPending, errors, clearErrors }`. |
| `useEntityForm` | `components/ui/use-entity-form.ts` | Create/edit submit cycle built on `useServerAction`. Returns `{ errors, isPending, onSubmit }`. |
| `<FormDialog>` | `components/ui/form-dialog.tsx` | Dialog chrome with state-reset remount. Props: `open`, `onOpenChange`, `title`, `recordId?`. |
| `<RowActions>` | `components/ui/row-actions.tsx` | Edit (Pencil) / Delete (Trash2) ghost `icon-sm` icon-button pair (32px, 44px hit area). |
| `<SectionHeader>` | `components/ui/section-header.tsx` | Icon + `h3` heading + optional count + optional right-aligned action slot. |
| `createMapLoader<P>` | `components/ui/map-loader.tsx` | Factory: wraps a map component in `next/dynamic({ ssr:false })`. Returns a typed loader component. (ADR 0026 §1 says it wraps a Leaflet component; that is historical, the maps are Google now.) |
| `<GoogleMapFrame>` | `components/map/google-map-frame.tsx` | The one frame every map renders in: loads Google Maps, remounts on theme flip, lands on `fallback` when Google is unavailable. Pair with `<HtmlPin>`, `<MapPolyline>`, `useFitBounds`, `<MapUnavailable>`. |
| `useMapsAuthFailed()` | `components/map/maps-auth.ts` | `true` once Google has refused the key on this page (`gm_authFailure` fires once per load). Anything that loads Google reads it to land on its fallback. |
| `pinHex(category)` | `lib/map/pins.ts` | Category → map-pin hex from the hue ramp (`hueHex` in `lib/map/palette.ts`, light or dark), falling back to OTHER. |
| `useDeleteWithConfirm` | `components/ui/use-delete-with-confirm.ts` | Confirm-then-delete. Composes `useConfirm` + `useServerAction`. Returns `{ requestDelete, isPending, dialog }`. |
| `<InlineCostFields>` | `components/money/cost-fields/inline-cost-fields.tsx` | The inline Cost fields (cost amount, Settlement, Paid, paid amount, date paid) for the transport, accommodation and item form dialogs and the CostEditor; state from `useCostFields`. |
| `<AppLink>` | `components/navigation/app-link.tsx` | `next/link` that reports its navigation to the pending context (ADR 0063). Every in-app nav control uses it. Extra prop `pendingClassName`. |
| `useAppRouter` | `components/navigation/use-app-router.ts` | `useRouter` whose `push`/`replace` report to the pending context. Use instead of `useRouter` for programmatic navigation. |
| `useEffectivePathname` | `components/navigation/navigation-pending.tsx` | The pathname a nav control should light for: the tapped target while a navigation is in flight, else the real one. |
| `<NavigationProgress>` | `components/navigation/navigation-progress.tsx` | 2px top bar shown only after a navigation has been pending 300ms. Mounted once in `app/(app)/layout.tsx`. |
| `<ViewTransition>` | `components/ui/view-transition.tsx` | React `ViewTransition` with a passthrough fallback for the stable React vitest resolves. The one route-motion primitive. |
| `<Polaroid>` / `<CoverArt>` | `components/trips/polaroid.tsx`, `trip-cover.tsx` | White-frame Polaroid shell (`hero` / `small` / `mobile-hero`) and the art inside it — photo, else the route snapshot (a Google static map of the Trip's main cluster of Stops), else the passport stamp. `Polaroid` is one responsive instance: it wears the `mobile-hero` frame below `md` and the `hero` frame from `md`, not two separately-mounted sizes. |
| `<TripCarousel>` | `components/trips/trip-carousel.tsx` | Context provider for the trips-page carousel row: arrows (header), track, and dots all read the shared scroll/page state it computes. |
| `<TravelsMapCard>` | `components/trips/travels-map-card.tsx` | "Your travels" map card. Mounts one `TravelMap` variant chosen by a `matchMedia` gate (desktop keeps per-trip filter chips + Globe pill overlay; mobile is a single link to `/globe`). |
| `<TallyCard>` | `components/trips/tally-card.tsx` | Been/Planned segmented tally with `localStorage`-persisted mode; a segment with 0 countries is disabled, and the headline shows "—" when both sides are 0. |
| `<AppTabBar>` | `components/shell/app-tab-bar.tsx` | Phone tab bar (Trips / Globe / You) mounted on trips-level pages only; inside a Trip the top bar stays and `MobileTabBar` takes over instead. |
| `<BackToTripCard>` | `components/shell/back-to-trip-card.tsx` | "Back to / {name}" card on trips-level pages — body links to the trip's Home, chevron opens the trip switcher menu. |
| `<StatCard>` | `components/ui/stat-card.tsx` | Tone `Card` with a `.text-label` label, a big value (`text-page`, or the 56px `HERO_NUMBER` constant with `big`), an optional progress bar and a sub line. |
| `<Chip>` | `components/ui/chip.tsx` | Clickable pill: filters, votes, "+ add". A `<button>` with `aria-pressed` when `selected`. For static labels use `<Badge>`. States in "State tables". |
| `<Segmented>` / `<SegmentedItem>` | `components/ui/segmented.tsx` | Pill segmented control on Radix Toggle Group (arrow-key roving focus), `tone` picks the colour of the `on` segment. 32px items with a 44px coarse-pointer hit area. |
| `<ResponsiveMenu>` | `components/ui/responsive-menu.tsx` | One menu that is a dropdown on desktop and a bottom sheet on a phone, with focus handed back to the trigger on close. |
| `<EmptyState>` | `components/ui/empty-state.tsx` | Dashed frame, a tilted accent tile (icon or glyph), title, description and one action. |
| `<PageHeader>` | `components/ui/page-header.tsx` | The page's own header and its only `h1`: eyebrow, title, meta line, md+ `actions` and the phone's single `mobileAction`. |
| `<ErrorPanel>` | `components/ui/error-panel.tsx` | Full-panel error, offline, not-found and forbidden states with a preset icon, tone and copy; the first action is the primary one. Shows `digest` small so it can be quoted. |
| `<Dock>` | `components/ui/dock.tsx` | md+ left rail (96px): logo, optional `search`, nav items (`DockItem`, active item uses `bg-coral shadow-hard-1`) and bottom-pinned `children`. |
| `signOutNow()` / `<SignOutMenuItem>` / `<SignOutButton>` | `components/ui/sign-out-button.tsx` | Shared sign-out sequence (purge offline cache, then `signOut`) plus its two callers: a Radix `DropdownMenuItem` and a plain `<button>` for the phone account page, where a one-item menu doesn't make sense. |

---

## Recipes

### Add a create/edit form dialog

Use `<FormDialog>` for the shell and `useEntityForm` for the submit cycle. Place the
stateful form fields as a child — `FormDialog` remounts them automatically when the
dialog opens or `recordId` changes, so controlled state re-seeds from props.

**Reference:** `components/trip/stop-form-dialog.tsx`

```tsx
// Minimal pattern (adapt to your entity):
<FormDialog
  open={open}
  onOpenChange={onOpenChange}
  title={stop ? "Edit stop" : "Add stop"}
  recordId={stop?.id ?? null}
>
  <StopForm stop={stop} tripId={tripId} onClose={() => onOpenChange(false)} onSaved={onSaved} />
</FormDialog>
```

Inside the inner form component:

```tsx
const { errors, isPending, onSubmit } = useEntityForm({
  submit: async () => {
    const input = buildInput();          // read refs / state
    return stop
      ? updateStop(stop.id, input)       // returns ActionResult
      : createStop(tripId, input);
  },
  onClose,
  onSaved,
});

return (
  <form onSubmit={onSubmit}>
    <Field label="Name" error={(errors as FormErrors).name?.[0]}>
      <Input … />
    </Field>
    <Button type="submit" disabled={isPending}>Save</Button>
  </form>
);
```

Notes:
- Keep a local `interface FormErrors` as a cast lens over the generic return:
  `(errors as FormErrors).name?.[0]`. Do not access field keys directly on `errors`
  without a cast — the generic type is `FieldErrors` (index-sig), not typed to your
  specific fields.
- `submit` must be a pure `() => Promise<ActionResult>` — no `async` keyword
  needed if it delegates to an action that already returns a promise.
- If the form includes inline cost inputs, add `<InlineCostFields errors={errors} …/>`.
  Pass `errors` **unwrapped** — `InlineCostFields.errors` is `FieldErrors` directly.
  See `components/trip/transport-form-dialog.tsx` for a full example.

---

### Call a server action from a client component

Use `useServerAction` when you need to invoke a server action outside a form
(e.g. a button that triggers a mutation, a non-form flow).

**Reference:** `components/trip/add-from-globe-dialog.tsx`

```tsx
const save = useServerAction(addMarkerToWishlist, {
  onSuccess: () => { toast.success("Added"); onClose(); },
  onError: (errors) => { if (errors["_"]) toast.error(errors["_"][0]); },
});

<Button onClick={() => save.run(markerId)} disabled={save.isPending}>
  Add to wishlist
</Button>
```

`run` is stable (safe as an event-handler ref). `errors` is reset to `{}` before
each run. Call `save.clearErrors()` if you need to dismiss errors manually.

---

### Delete with confirmation

Use `useDeleteWithConfirm`. You must render the returned `dialog` somewhere in the
tree (it's an invisible confirm-dialog mount).

**Reference:** `components/trip/stops-manager.tsx`

```tsx
const { requestDelete, isPending, dialog } = useDeleteWithConfirm({
  action: deleteStop,
  buildConfirm: (stopId) => ({
    title: "Delete stop?",
    description: "This cannot be undone.",
    confirmLabel: "Delete",
  }),
  onDeleted: (stopId) => onStopDeleted(stopId),
});

return (
  <>
    {dialog}
    <Button
      variant="destructive"
      disabled={isPending}
      onClick={() => requestDelete(stopId)}
    >
      Delete
    </Button>
  </>
);
```

---

### Add a map

A map is a client component built on `GoogleMapFrame`. Give the frame a size
(a `className` height or a `style`; it is 0px tall otherwise), pass `dark` and a
`fallback`, and put pins and lines inside it as children.

**References:**
- `components/trip/route-map.tsx` — numbered pins, per-segment lines, fallback list
- `components/trip/wishlist-map.tsx` — category pins with selection
- `components/globe/globe-map.tsx` — click-to-drop-a-pin, InfoWindow actions

```tsx
<GoogleMapFrame dark={isDark} className="h-72" fallback={<MapUnavailable>{list}</MapUnavailable>}>
  <FitToPoints points={points} />
  {points.map((p) => (
    <HtmlPin key={p.id} position={p} html={pinHtml(p)} />
  ))}
</GoogleMapFrame>
```

`createMapLoader` still gives a map its `ssr:false` loader where a page needs
one (`*-map-loader.tsx`). Rules:

1. Pins are the existing `pinHtml(...)` strings mounted in an Advanced Marker
   by `HtmlPin`. Pin HTML is raw, so it interpolates only numbers, hex colours
   and fixed letters — never user text; names go in `title` or the popup
   (React children).
2. Never pass `tp-map` or `mapId`/`colorScheme` yourself — the frame owns them.
   Theme is the `dark` prop; a flip remounts the map.
3. Call `useFitBounds` from a component rendered **inside** the frame.
4. Memoise any `path` handed to `MapPolyline`.

Test it with `createGoogleMapsMock()` from `test/google-maps-mock.tsx`,
hoisted: `const mock = await vi.hoisted(async () => (await import("@/test/google-maps-mock")).createGoogleMapsMock());`
then `vi.mock("@vis.gl/react-google-maps", () => mock.module)` and
`beforeEach(() => mock.reset())`. Stub `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`
and `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` to render keyed; leave them empty to
exercise the fallback. Never load real Google Maps in jsdom.

---

### Edit / delete row buttons on a card

Use `<RowActions>`. It renders Pencil and Trash2 ghost icon buttons at `icon-sm` (32px, with a 44px hit area).
Omit `onEdit` or `onDelete` to hide that button.

**Reference:** `components/trip/transport-card.tsx`

```tsx
<RowActions
  onEdit={() => setEditing(true)}
  onDelete={() => requestDelete(transport.id)}
  editLabel="Edit transport"
  deleteLabel="Delete transport"
  disabled={isPending}
/>
```

> **Icon-button standard:** Button has two icon sizes, `icon` (44px) and `icon-sm`
> (32px visible, 44px hit area). `<RowActions>` uses `icon-sm`. See "Icon-button size
> standard" below and ADR 0029 §1 (amended).

---

### Section heading with icon and item count

Use `<SectionHeader>`. The `action` slot is right-aligned (e.g. an "Add" button).
Pass `count={undefined}` (or omit it) to suppress the count; `count={0}` renders "(0)".

**Reference:** `components/trip/packing-list.tsx` (title only; it has no icon, count or action). The wishlist board no longer uses it; its group headings are hand-built `.text-label` copies.

```tsx
<SectionHeader
  icon={<ListChecks className="size-4 text-muted-foreground" />}
  title="Wishlist"
  count={items.length}
  action={<AddItemButton tripId={tripId} />}
/>
```

---

## When to extract

Extract a shared primitive only when **both** conditions hold:

1. **Frequency:** there are ≥ 3 near-identical copies across the codebase, OR the
   candidate is pure plumbing with zero domain knowledge (framework glue, not business
   logic).
2. **Honest shape:** the extracted interface stays honest — no per-consumer flags,
   no opt-out escape hatches, no leaking domain specifics. If making the shape honest
   requires a flag for every third consumer, the copies are divergent by design and
   should stay separate.

**Stop early** when the variation between copies reflects genuine design differences
rather than incidental divergence. Document the non-extraction here.

`<RowActions>` and `<SectionHeader>` are explicitly **below** the numeric rule-of-three
(2 usages each) but were extracted as forward-templates because both are pure plumbing.
A future reviewer may choose to inline them if a third usage does not materialise.

---

## Finalized UI conventions

These conventions were established during the `refactor/ui-refinement-consistency-pass`
branch and are now the project standard. See **ADR 0029** for the authoritative record.

### Page widths

Pages use one of three shared widths, never an ad-hoc `max-w-*` on a page container:
`max-w-page-wide` (~1600px — the app shell caps content here; grids step 1 → 2 → 3 columns),
`max-w-reading` (`38em` — prose; `em`, not `ch`, so the cap scales with the text's own font-size —
put it on the element that carries the font-size class), `max-w-dialog` (480px — the centred dialog).
A prose or form page that would be a narrow island on a wide screen gets a **companion column** at
`lg` (a sticky table of contents, a release list, a second card column) rather than stretched text.
Component-internal caps (menus, popovers, chips, a page intro line such as Help's `max-w-[60ch]`
subtitle) are not page widths. One documented exception: the New trip page caps its two-column form
at `max-w-[64rem]`, since a form spread across `max-w-page-wide` loses the label→field reading line.
(ADR 0062)

Dialogs pick their centred width with `DialogContent size`: `md` (default, `max-w-dialog`), `lg`
(`max-w-dialog-lg`, 44rem — the two-column entity forms) or `full` (92vw × 92vh from `sm`,
edge-to-edge on a phone, its body stretched so one `flex-1` child fills it — the Plan's Route map).
The phone bottom sheet is the same for `md` and `lg`.

Below `lg` a companion-column page keeps its one-column **DOM order** (spec §3 "one column, as
today"); place the pieces into the `lg` columns explicitly (`lg:col-start-*` / `lg:row-start-*`, with
multi-item groups `contents lg:flex`), never by reordering the DOM or with `order-*` (which splits
visual from focus order). See Settings and New trip.

### Truncation

1. Wrap by default — names, titles, addresses, cost names, labels.
2. `line-clamp-2` only in dense grids/asides where rows must stay even, and only when the item links
   to a view with the full text. A hover `title` alone doesn't count (nothing on a phone).
3. Short fixed labels (status badges, currency codes, fork names, segmented tabs) never clip — give them room.
4. Single-line `truncate` only where the same text is fully visible nearby, and then with `title`.
IDs and URLs use `[overflow-wrap:anywhere]` so they wrap inside their card.

### Tap targets

Small controls keep their look and get `tap-target` — an invisible ≥44×44 `::before` on coarse
pointers. Where two targets sit closer than 44px apart, add spacing too. Prefer making a whole row the
target when the row has one action — and then give the row a real `pointer-coarse:min-h-11` instead of
`tap-target`: stacked full-width rows have no gap, so a centred 44px `::before` reaches into the row
above and steals its taps (the Plan day rows, I-1).

### Icon-button size standard

Button has two icon sizes, both with a 44px touch target (ADR 0029 §1, amended):

- `size="icon"`: 44×44 visible, `rounded-md`. The default. Use it for standalone icon buttons.
- `size="icon-sm"`: 32×32 visible, `rounded-md`, with an invisible `before:absolute before:-inset-1.5` box that extends the hit area to 44×44. Use it in dense rows; `<RowActions>` uses it.

No `className="size-8"`, `size-7` or `size-10` on an icon button. Where the icon-sized control is not a Button (a hand-built control, a Chip), use `tap-target`.

### Copy voice

| Context | Rule | Example |
|---|---|---|
| Action labels & dialog titles | **Title Case** | "Add Stop", "Edit Transport", "Delete Reminder" |
| Empty-state / help text | Sentence case + period | "No stops yet. Add one to get started." |

### Card treatment (single standard)

Use `<Card>` (`components/ui/card.tsx`). Its defaults are:
- Background: `bg-card` (`tone="white"`; other tones are accent islands or `hue-*` ramp fills)
- Shape: `rounded-lg` (20px), `border-2 border-border`; `radius="xl"` gives 24px
- Shadow: `shadow-hard-2` (`shadow` takes 0 to 4)
- Padding: none on `Card`; `CardHeader` is `p-4`, `CardContent` is `p-4 pt-0`, and call sites add their own (`p-3.5`, `p-4`)
- `interactive` adds `pressable cursor-pointer hover:shadow-hard-3`, which follows the lift rule (DESIGN-BRIEF §A5)

The earlier standard (`rounded-xl`, `shadow-soft`, `px-4 py-3`, `gap-2.5`) is the pre-Playground shell; `Card` replaced it, and ADR 0029 §3 carries an amendment saying so.

### Money tokens

| Token | Colour | Use |
|---|---|---|
| `text-success` / `bg-success` | Green | Under-estimate / positive delta |
| `text-over` / `bg-over` | Brick red (light `--over: 11 73% 42%` `#B8391D`, dark `--over: 13 73% 67%` `#E8866C`) | Over-estimate / negative delta |
| `text-warning` / `bg-warning` | Amber | Warning / caution state |

Use `text-over` (not `text-destructive`) when displaying an over-budget amount — `destructive`
is reserved for errors and destructive actions.

> **Open question:** `--over` and `--destructive` currently hold the same colour in both themes (`app/globals.css:111-114` light, `:241-244` dark), so the rule "over, not destructive" has no visible difference. The tokens stay separate so a future change is one line. Whether `--over` should be a louder, different colour is a design decision; the colour has not been changed.

### Mobile form-control font size

Every text-entry control is **16 px on a coarse pointer** — iOS Safari auto-zooms the page
when a focused control is smaller. One base-layer rule in `app/globals.css` (`@media (pointer: coarse)`)
re-points `--text-caption`, `--text-meta` and `--text-body` to 16px on `input`, `textarea` and `select`
and sets `font-size: max(16px, 1em)` on unclassed controls, so `Input`, `Textarea` and a raw `<input>`
need no per-control class. Fields at `text-title` and up keep their size. Guarded by
`components/ui/mobile-font-size.test.tsx`.

### Bottom overlay stack (mobile)

Everything that must clear the mobile trip tab bar computes its offset from
`--tp-tab-bar-h` (declared in `app/globals.css`, consumed by the tab bar itself,
the feedback FAB, the toast viewport, and the trip layout's bottom padding).
Never hand-tune a `5rem`-style clearance against the bar — change the variable
or compose `calc(var(--tp-tab-bar-h) + …)`.

---

## State tables

Each cell names the classes or tokens in the component source. Line numbers are in the file named in the heading. "Global focus ring" is the base-layer rule at `app/globals.css:889` (`outline: 3px solid hsl(var(--ring)); outline-offset: 3px` on `:focus-visible`, zero specificity through `:where`). "Press physics" is the `pressable` utility at `app/globals.css:603-609`: on hover (pointer devices) `translate(-1px, -1px)`, on `:active` `translate(2px, 2px)` plus `shadow-pressed`, both on `--dur-fast` with `--ease-pop`. "none" means the component has no such state.

### Button (`components/ui/button.tsx`)

| State | Classes |
|---|---|
| Rest | Base (line 15): `border-2 border-border font-extrabold`, `transition-[transform,box-shadow,background-color,color] duration-fast ease-pop`. By variant (lines 19-25): `primary` `pressable bg-primary text-primary-foreground shadow-pop shadow-pop-coral`; `secondary` `pressable bg-card text-foreground shadow-hard-1 hover:shadow-hard-2`; `accent` `pressable bg-coral text-on-accent shadow-hard-1 hover:shadow-hard-2`; `destructive` `pressable bg-destructive text-destructive-foreground shadow-hard-1`; `outline` `bg-transparent text-foreground hover:bg-muted`; `ghost` `border-transparent bg-transparent text-foreground hover:bg-muted`; `dashed` `border-dashed border-border-soft bg-transparent text-muted-foreground hover:border-border hover:text-foreground`. |
| Pressed | `primary`, `secondary`, `accent`, `destructive`: press physics from `pressable` (`:active:not(:disabled)`). `ghost`: `active:translate-x-0.5 active:translate-y-0.5` (line 23). `outline`, `dashed`: none. |
| Disabled | `disabled:pointer-events-none disabled:opacity-45` (line 15). As a child (`asChild`, which cannot take `disabled`), `loading` only: `pointer-events-none opacity-45` and `aria-disabled` (lines 83, 87). |
| Loading | `loading` sets the `disabled` attribute (line 86, not when `asChild`), `aria-busy` and `data-loading` (lines 88-89). A centred `Loader2 animate-spin` sits in `absolute inset-0 grid place-items-center` (lines 62-66) and the label wrapper takes `opacity-0` (line 73) so the button keeps its width and its accessible name. |
| Focus | Class `outline-none` is in the base string (line 15); the global focus ring is the intended ring. `outline-none` is a utility and the global rule is in the base layer, so the utility may suppress the ring on a Button. Not yet checked in a browser; see the open question below. |

Sizes (lines 28-32): `sm` `h-9 px-3.5 text-meta`, `md` `h-11 px-4.5 text-meta`, `lg` `h-13 px-5.5 text-body`, `icon` `size-11 rounded-md`, `icon-sm` `size-8 rounded-md before:absolute before:-inset-1.5` (the invisible 44px hit area).

### Chip (`components/ui/chip.tsx`)

| State | Classes |
|---|---|
| Rest | `inline-flex min-h-7 rounded-full border-2 border-border font-extrabold`, `transition-[transform,box-shadow] duration-fast ease-pop` (line 12). Tone `white` is `bg-card text-foreground`, the others `bg-<hue> text-on-accent` (`ink`: `bg-primary text-primary-foreground`). Sizes `s` and `m` are `text-caption`, `l` is `text-meta`. `dashed`: `border-dashed border-border-soft bg-transparent text-muted-foreground`. |
| Pressed | `selected` sets `aria-pressed` and `-translate-x-px -translate-y-px shadow-hard-1` (lines 40-41). There is no `:active` style, and a Chip does not use `pressable`. |
| Disabled | `disabled:opacity-45` (line 12). |
| Loading | none |
| Focus | Global focus ring (the Chip adds no outline class). With `touch`, `pointer-coarse:after:absolute pointer-coarse:after:-inset-2` grows the hit area to 44px (line 26). |

### Input (`components/ui/input.tsx`)

| State | Classes |
|---|---|
| Rest | Frame `rounded-md border-2 border-input bg-card` (`INPUT_FRAME_CLASS`, line 5); text `text-body font-semibold text-foreground` (`INPUT_TEXT_CLASS`, line 6); `flex w-full px-4 h-12`, or `h-14 text-title` for `inputSize="l"` (line 38); `placeholder:font-semibold placeholder:text-muted-foreground`; `transition-[transform,box-shadow] duration-fast ease-pop` (line 40). On a coarse pointer the field text is 16px (see "Mobile form-control font size"). |
| Pressed | none (the focus lift is the cue) |
| Disabled | `disabled:cursor-not-allowed disabled:opacity-45` (line 46). |
| Loading | none |
| Focus | `focus-visible:-translate-x-0.5 focus-visible:-translate-y-0.5 focus-visible:border-border focus-visible:shadow-hard-2 focus-visible:outline-[3px] focus-visible:outline-offset-0 focus-visible:outline-ring` (line 45). The lift and shadow are the cue; the ring hugs the border (offset 0). |
| Invalid | `aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive motion-safe:aria-[invalid=true]:tp-wiggle` (line 47). |

### Card (`components/ui/card.tsx`)

| State | Classes |
|---|---|
| Rest | `relative rounded-lg border-2 border-border text-card-foreground` (line 11), `tone="white"` `bg-card`, `shadow-hard-2` (default `shadow: 2`, lines 31 and 36). `dashed`: `border-dashed border-border-soft bg-transparent shadow-none`. |
| Pressed | `interactive` only: `pressable`, so press physics (`:active` `translate(2px, 2px)` and `shadow-pressed`). A static Card has none. |
| Disabled | none; a Card is not a control. Disable the Link or button inside it. |
| Loading | none; use `Skeleton` in place of the content. |
| Focus | none on the Card itself; a Link or button wrapping it takes the global focus ring. `interactive` adds `cursor-pointer hover:shadow-hard-3` (line 34), one step above the `hard-2` rest, per the lift rule. |

> **Open question (Button focus):** `outline-none` on Button and the global focus ring may cancel each other. Input, Textarea and Select set their own `focus-visible:outline-*` and are covered by `components/ui/focus-ring.test.tsx`; Button and Chip are not. Worth a browser check before relying on the "Focus" rows above.

---

## Deliberately left duplicated

These patterns were assessed and intentionally **not** unified. They are not gaps.

### Tier-C: did not meet the extraction bar

| Pattern | Consumer(s) | Reason not extracted |
|---|---|---|
| `useDisclosure` / `useFormDialog` | All dialog trigger sites | Trivial `useState(false)` + open/close callbacks. Abstracting adds a layer with no complexity benefit. |
| Soft date-order warning badges | `transport-form-dialog`, `accommodation-form-dialog` | 2 consumers, domain-specific logic (date comparison), no shared structure. |
| dnd-kit drag-reorder | `itinerary-manager` | Single consumer; ADR 0014/0021 logic is highly specific to the stop-reorder domain. |
| `CardCostSection` | Varies per card | Each card's cost display is over-fit to its own layout; a shared component would require too many flags. |
| Relative-time display | `activity-feed`, `reminder-card` | 2 consumers with different formatting granularity (seconds vs. days). |
| Card container shell (`CardShell`) | 8 card components | Historical (Task 19, pre-Playground): the card families then diverged too much for a shell without flags. `Card` now has `tone`, `radius`, `shadow`, `dashed` and `interactive` variants (`components/ui/card.tsx`), so a separate `CardShell` is not needed; hand-built copies should become `<Card>` calls (ADR 0084). |
| Action guard + revalidate wrapper | `server/actions/` | Revalidate path-sets are too divergent across actions; the only ≥3 shared set is file-local to `forks.ts`. Task 20 decision. |

### ActionResult outliers (left on their original shapes)

| Action file | Shape kept | Reason |
|---|---|---|
| `push.ts` | `{ ok: boolean }` | Calendar-push result: a boolean flag, no field errors possible; intentionally minimal. |
| `share.ts` | Raw partial returns | Share-link generation returns a URL or throws; field-error semantics don't apply. |
| `ai.ts` | `AiResult` | Multi-field AI result payload (suggestions array, model metadata) does not map to `ActionResult`'s success-branch extension without a large generic. Kept as a separate domain type. |
| `trips.ts`, `forks.ts`, `attachments.ts` | `{ error?: string }` | Use a plain error string, not field-keyed validation. Migrating requires restructuring their callers. Deferred. |

### Migration skips (shape divergence)

**`<RowActions>` not adopted at:**
- `accommodation-card` — icon size `size-9`
- `item-card` — icon size `size-7` with NoteThread component interleaved
- `stop-card` — NoteThread + MoreActionsMenu interleaved with row actions
- `cost-editor` — Pencil (edit) + X (cancel mode), not Pencil + Trash2; size `size-6`

**`<SectionHeader>` not adopted at:**
- `marker-list` — uses `text-xs uppercase` styling (different typographic treatment)
- itinerary chapter headers — interactive buttons with drag handle, chapter chip, dates, and chevron
- `countdown-hero` — vertical `span` + `p` pair, not a horizontal icon + heading row

**`useDeleteWithConfirm` not adopted at:**
- `chapters-manager` — chapter deletion needs error display (`conflicts` result) that the hook's interface cannot carry
- `wishlist-board`, `itinerary-manager` — deletion uses an undo-toast pattern, not a confirm dialog

### ~~Open visual-consistency follow-up~~ RESOLVED (ADR 0029, amended)

Icon buttons use Button's `icon` (44px) or `icon-sm` (32px, 44px hit area), and
`<RowActions>` uses `icon-sm`. See **ADR 0029** §1 for the record. This follow-up is closed.

### Minor technical notes

- `flattenZodErrors` emits `errors["_"]` **only when** the Zod schema produces
  form-level (non-field) errors. Callers must treat `errors["_"]` as possibly absent.
- `<SectionHeader count={0}>` renders the string `"(0)"`. Pass `count={undefined}`
  or omit the prop to suppress the count entirely.
- `<FormDialog>` key string is `` `${recordId ?? "new"}-open` `` (when open) /
  `"closed"` (when closed) (vs the old per-dialog `"${id}-${open}"` which embedded
  the literal "true"). Functionally equivalent remount behaviour; only snapshot tests
  asserting the exact key string would be affected (none exist).
- `scheduleItem` success branch: the original `XActionResult` alias carried
  `placedItemId?` on both branches (an intersection accident). The generic correctly
  places it on the success branch only — callers under a `success === true` guard
  are unaffected.

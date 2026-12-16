# On the road

Agreed with Cam on 2026-12-16, mid-trip. Three Feedback notes from the Christmas in
Europe 2026 Trip (all written on main) and one thing raised in the session.

- `cmxpzlyqr000108l0mmpll74o`: after a day has passed, stop warning about it (R1).
- `cmxpzmm3t000008l5wiby88te`: an easy way to add the things we wandered into (R2).
- `cmxpznu5l000108jtmw9x0el6`: seeing tomorrow means going into Days; Plan in the
  footer makes less sense on a trip (R3).
- No note: directions open Maps on coordinates, not the named place, so the result is
  hard to share (R4).

`cmxq03fk3000308l5041kmfal` (a "trip wrapped") is not part of this and stays open.

## R1. Nothing wholly past is Flagged

1. A **Flag** is not raised when everything it is about is before the Trip's own today
   (`tripTodayISO`): a day before today, a Stop whose depart date is before today, a
   leg whose arrival day is before today, a night before today.
2. A Flag about two things (a missing connection between two Stops, backtracking) is
   dropped only when both are wholly past.
3. Anything touching today or a later day is Flagged as now. A **Past** Trip raises none.
4. The rule lives in the flag engine, so every reader follows: the Day view, the
   Summary, Next steps, Reviews, the Claude connection.
5. The Day view's tight-connection warnings follow the same rule. On a day before today
   a **Hop** still shows its Travel time and way of travel; it carries no warning, no
   Mark fine prompt and no "marked fine" line.
6. When no today is supplied to the engine, nothing is dropped (as before).

## R2. Unplanned Items

### R2.1 The mark

1. An **Item** carries a stored yes/no, **Unplanned** (CONTEXT.md). Default no.
2. It is set only by adding the Item through the quick add (R2.2). The full Item form
   never sets it on create.
3. It stays set when the Item is edited (a time, a place, a photo added later).
4. The Item's edit form shows a checkbox, "Unplanned", only on an Item that is or was
   added Unplanned, so the mark can be taken off or put back. It does not appear when
   creating an Item through the full form.
5. An Unplanned Item is an Item in every other way: it counts toward its day, shows on
   the Day map when it has a place, and appears on Share links as any Item does.
6. An Unplanned Item raises no Flag and is left out of every Flag about its day (packed
   day, spread out, overlap, tight connection, closed, opening hours, late for slot).
7. In a day's plan its row carries a small tag reading "Unplanned".

### R2.2 The quick add

1. The Day view's add menu gains a row, "Something unplanned", second, directly under
   "Something to do". It is offered only when the day shown is today or earlier
   (the same test as "A snack"), on phone and wide screens alike.
2. The Today view's quick actions gain "Something unplanned" while the Trip is
   Travelling, adding to today.
3. It opens a small sheet titled "Something unplanned" with one field, labelled
   "What was it?", and a Save button. The field is the place search the Item form's
   Address field uses, ranked near the day's Stop.
4. Picking a suggestion saves an Item whose title is the place's name, with its address,
   point and place ID.
5. Saving without picking saves an Item with the typed text as its title and no place.
6. Either way the Item gets: the day shown, the Stop covering that day (none when the
   day has none), the default category, no time, Unplanned yes. It sits under
   **Any time**.
7. Empty or whitespace-only text cannot be saved. The title limit is the Item form's.

### R2.3 The Outbox

1. Every quick-add save is written to the **Outbox** first and sent when the app is
   open with a signal, exactly as a new Snack is (ADR 0082): a phone-chosen id in the
   `cuid()` shape, one idempotent server action, a repeat of the same id by the same
   author is success and is checked before any other refusal.
2. While it waits, the Item shows on that phone only, in two places: its day's plan in
   the Day view and, when its day is today, today's plan on the Today view. It sits
   under Any time with the Outbox's usual mark (sending, in queue, trying again soon,
   waiting for signal, couldn't send with the reason, needs app update).
3. While it waits it can only be discarded. It cannot be opened, edited, timed,
   Skipped or moved. It is not on the Day map, the Calendar, the Plan, any count, or
   any Share link, and other Travellers do not see it.
4. With no connection the place search offers nothing, so the Item is saved as a name.
5. Once sent it is an ordinary Item and the waiting row is replaced by the real one.
6. ADR 0082 is amended: a new Unplanned Item is a third carve-out, the only piece of a
   Plan in the Outbox, safe because a brand-new Item that only its author can see
   cannot conflict with anyone. ADR 0016 still refuses queued edits to plan state.

## R3. Looking ahead while Travelling

### R3.1 Coming up

1. The Today view gains a section, "Coming up", directly under Today's plan and above
   the Journal and Snacks.
2. It shows the next two days of the Trip after today: one when only one is left, and
   no section at all on the Trip's last day or when the Trip is not Travelling.
3. Each day is a compact card: the day's label ("Tomorrow" for the next day, otherwise
   the weekday and date), its **Day title** when it has one, the Stop (both on a
   Changeover day), the first timed thing with its time, and how many things are
   planned ("3 things", "1 thing", "Nothing planned yet"). Skipped Items are not counted.
4. Tapping a card opens that day's **Day view**.
5. A day that is wholly a **Surprise** to the viewer shows as a Surprise shows
   elsewhere and reveals nothing of its plan; a Surprise Item is never the "first
   timed thing" and is not counted for a viewer it is hidden from.

### R3.2 The phone footer

1. On a phone, while the Trip is **Travelling**, the footer is Home, Days, Money, More.
   Plan is a row in the More sheet, directly after the four rows promoted while
   Travelling (Files, Checklists, Journal, Snacks).
2. In every other Phase the footer is unchanged, and so is the wide-screen rail in
   every Phase.

## R4. Directions name the place

Applies to every directions link: from here (Now / next, the details sheet), back to
the stay, hop to hop on the Day map, and the day route.

1. **Google, place ID known.** The link carries the place ID
   (`origin_place_id`, `destination_place_id`) and, as the required text, the address
   when there is one, otherwise the name, otherwise the coordinates.
2. **Google, no place ID.** The text is the address when there is one, otherwise the
   coordinates, otherwise the name.
3. **Day route waypoints.** Google honours `waypoint_place_ids` only when every
   waypoint has one. When all do, each waypoint follows rule 1; otherwise every
   waypoint is its coordinates when it has them (else address, else name) and no
   waypoint IDs are sent.
4. **Apple.** The address when there is one, otherwise the coordinates, otherwise the
   name. Apple has no place ID.
5. Directions from here still send no origin.
6. The plain "open in Maps" links (`mapsUrl`, `appleMapsUrl`) are unchanged.

## Not in this

- Trip wrapped.
- A photo, a time or "where I'm standing" on the quick add.
- Editing a waiting Unplanned Item, or merging it into any surface beyond R2.3.2.
- Anything in the footer slot Plan leaves.

## Shipping

- One schema change: `Item.unplanned Boolean @default(false)`, a hand-written
  migration applied with `migrate deploy` (local `migrate dev` wants a reset).
- The Outbox's stored item shape gains a kind; existing stored items are unaffected.
- The help guide and a Release note describe R2 and R3.
- Commits carry `Resolves-Feedback:` trailers for the three notes; nothing is resolved
  until Cam confirms the deploy.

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
   (`tripTodayISO`). What "wholly past" means, by what the Flag is about:
   - **A day** (empty, overlap, packed, spread out, long driving day, tight connection,
     and every Flag about an Item that has a day): the day is before today.
   - **A Stop's stay** (very short stay, backtracking, a late-for-slot Item with no day):
     the Stop's depart date is before today. Backtracking is judged by its middle Stop.
   - **A Stop's nights** (no Accommodation, a coverage gap): no night of the stay is
     today or later, that is, the depart date is today or earlier. A coverage gap on a
     Stop the Travellers are still at counts only the uncovered nights from today on,
     and is not raised when none are left.
   - **A leg** (times that do not match Stop dates, a drive shorter than its Travel
     time, anything to book on a leg): its arrival day is before today (its departure
     day when it has no arrival time).
   - **A missing connection** between two Stops: the Stop it leads to was arrived at
     before today. The missing leg out from Home: the first Stop was arrived at before
     today. The missing leg home is dropped only by rule 2.
2. A **Past** Trip (its end date is before today) raises no Flag at all. Flags about the
   Trip as a whole (rough Stops, the Hard end date, the return leg) are dropped only so.
3. Anything touching today or a later day is Flagged as now.
4. The rule lives in the flag engine (`detectFlags`), so every reader follows: the Day
   view, the Summary, Next steps, Reviews, the Claude connection.
5. The Day view's and Today view's tight-connection warnings are built apart from the
   engine and follow the same rule. On a day before today a **Hop** still shows its
   Travel time and way of travel; it carries no warning, no Mark fine prompt and no
   "marked fine" line.
6. When no today is supplied to the engine, nothing is dropped (as before).

## R2. Unplanned Items

### R2.1 The mark

1. An **Item** carries a stored yes/no, **Unplanned** (CONTEXT.md). Default no.
2. It is set only by adding the Item through the quick add (R2.2). The full Item form
   never sets it on create.
3. It stays set when the Item is edited (a time, a place, a photo added later).
4. The Item's edit form shows a checkbox, "Unplanned", only on an Item that was added
   through the quick add (it has an added-by, R2.3.7), so the mark can be taken off or
   put back. It does not appear when creating an Item through the full form.
5. An Unplanned Item is an Item in every other way: it counts toward its day, shows on
   the Day map when it has a place, and appears on Share links as any Item does.
6. An Unplanned Item raises no Flag and is left out of every Flag about its day (packed
   day, spread out, overlap, closed, opening hours, late for slot, book-by). A hop with
   an Unplanned Item at either end raises no tight-connection Flag; the Hop itself still
   shows. It still counts for "empty day": a day with only Unplanned Items is not empty.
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
6. An Item records no author today, and the Outbox's repeat rule needs one. An Item
   gains an optional added-by (the Traveller's id), set only by the quick add. A send
   whose id already exists for the same Trip and the same added-by is success and
   writes nothing; an id that exists for anyone or anything else is refused, never
   overwritten.
7. The send refuses a day later than the Trip's today, a day outside the Trip, a Stop
   that is not the Trip's, and a Stop that is a Surprise for the sender. It does no
   server-side place lookup: the place is what the phone sent, or nothing.
8. ADR 0082 is amended: a new Unplanned Item is a third carve-out, the only piece of a
   Plan in the Outbox, safe because a brand-new Item that only its author can see
   cannot conflict with anyone. ADR 0016 still refuses queued edits to plan state.

## R3. Looking ahead while Travelling

Amended 2026-12-16 after Cam saw the screenshots: the "Coming up" cards on the Today
view (first built as R3.1) showed highlights, not the day. They are removed; tomorrow's
whole day is one tap away in the footer instead.

### R3.1 The phone footer while Travelling

Amended again the same day: five tabs were cramped ("Tomorrow" does not fit a fifth of
the bar), so Money moves into More as well.

1. On a phone, while the Trip is **Travelling**, the footer is **Today, Tomorrow, Days,
   More**, in that order.
2. **Today** is the Trip home (the **Today view**) under that label: same place, same
   slot, same icon.
3. **Tomorrow** opens the **Day view** of the day after the Trip's own today. The day
   after that is one swipe on, as the Day view already works.
4. **Tomorrow** is the lit tab while the Day view shows that day. **Days** is lit on
   every other day of the Day view, and still opens on today.
5. Plan and Money are rows in the More sheet, in that order, directly after the four
   rows promoted while Travelling (Files, Checklists, Journal, Snacks). More is the lit
   tab on either page. "Add a cost" stays a quick action on the Today view.
6. On the Trip's last day there is no tomorrow in the Trip, so there is no Tomorrow tab.
   Money takes the slot back: the footer is Today, Days, Money, More, and Money is not a
   row in the More sheet that day.
7. In every other Phase the footer is unchanged (Home, Plan, Days, Money, More), and so
   is the wide-screen rail in every Phase.

### R3.2 No Coming up section

1. The Today view has no "Coming up" section, and the Travelling home loads nothing for
   it.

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
   A `|` in any text sent as a Google waypoint is replaced by a space, since Google
   splits waypoints on it.
5. Directions from here still send no origin.
6. The plain "open in Maps" links (`mapsUrl`, `appleMapsUrl`) are unchanged.

## Not in this

- Trip wrapped.
- A photo, a time or "where I'm standing" on the quick add.
- Editing a waiting Unplanned Item, or merging it into any surface beyond R2.3.2.
- Anything in the footer slot Plan leaves.

## Shipping

- One schema change: `Item.unplanned Boolean @default(false)` and
  `Item.addedById String?` (a plain id, no relation), a hand-written
  migration applied with `migrate deploy` (local `migrate dev` wants a reset).
- The Outbox's stored item shape gains a kind; existing stored items are unaffected.
- The help guide and a Release note describe R2 and R3. The Release note reads: "On a trip: add something unplanned in one tap, jump to tomorrow from the bottom bar, and past days stop warning you."
- Commits carry `Resolves-Feedback:` trailers for the three notes; nothing is resolved
  until Cam confirms the deploy.

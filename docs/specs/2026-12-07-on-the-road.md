# On the road: Trip home, Activity, the Outbox and layout fixes

Agreed with Cam 2026-12-07, from the Feedback written in Munich on day 4 of
Christmas in Europe 2026. Every section names the notes it closes; the commit
that does the work carries `Resolves-Feedback: <id>` for each.

## A. Trip home while Travelling (the Today view)

### A1. Now / next is about today only — `cmxdfkp92000608k5etaj9g4w`

`lib/now-next.ts` currently falls through to the next departure at any distance
(a leg three days out became the lead card at 16:33 because the day's 16:15 bus
had passed). New rule, in order:

1. A Transport under way now.
2. The next timed thing today (an Item with no end time counts as passed at its
   start, as now; untimed Items are not candidates, as now).
3. Otherwise **"Nothing else scheduled"**: the card leads with the way back to
   tonight's stay (Back to stay / directions, Day map). If a departure leaves
   before tomorrow's first timed thing, the card names it on one line:
   "Tomorrow 06:51 · Munich → Strasbourg". With no stay tonight the card still
   reads "Nothing else scheduled", offering the Day map.

A departure further out is never the lead card. The Next-transport tile keeps
its existing today-or-tomorrow window, so a far leg shows nowhere on Trip home,
and it hides when Now / next already names the same leg (no leg shown twice).

### A2. Today's Journal & Snacks on Trip home — `cmxdfqb7t000208kzvp520s3o`, `cmxdfi3fx000408k56qwcnkux`

On the phone, where `TodaysSnacks` sits now, a block with:

- **Journal:** the day's polaroids side by side, compact (as the Share timeline
  lays them out), or "Add your photo of the day" when you have none. Tapping
  your polaroid or the add button opens the Journal editor in a sheet; tapping
  another Traveller's opens it to view. No trip to the Day view.
- **Snacks:** today's Snacks listed (as the Day view's Snacks card), with the
  existing "Add a snack" pill and "N waiting on you" link.

The desktop grid keeps its current `TodaysJournal`.

### A3. Tonight is lilac — `cmxdflfcx000008l09pnsuvks`

`TonightCompactCard` takes the lilac stay treatment the Day view's Tonight card
and stay cards use.

### A4. No Paid so far on the phone while Travelling — `cmxdfn5re000008kz0w1y7te3`

Removed from the phone Today view. Desktop keeps it. Planning and Past unchanged.

### A5. Trip home comes back quickly — `cmxdg19v3000308lbowb37qp4`

- `experimental.staleTimes.dynamic` 30 → 300 (ADR 0063 amended).
- The travelling Home paints the day line, Now / next and Tonight first; today's
  plan, Journal & Snacks, Next steps, ideas and the rest stream behind their own
  `<Suspense>` fallbacks (the weather card is the model). No new `loading.tsx`.
- The page currently awaits the phone and the desktop trees together before
  returning; both must stream, or the desktop await still blocks first paint.

## B. Mark all read answers at once — `cmxdfoi9c000108kz63h277e1`, `cmxdfth3e000308kzklnwc98h`

Optimistic: on tap the bell badge clears, unread dots clear, the button becomes
"All caught up ✓" (disabled); the action runs in the background. On failure the
unread state comes back with "Couldn't mark as read. Try again." The panel stays
open.

## C. The Outbox — `cmxdfjwrk000508k5s2qbdy56`, `cmxdfhcd0000308k5x24qm48v`

See CONTEXT.md **Outbox**.

- **Carries:** new Snacks (with photo and your Verdict), new Journal entries
  (photo and caption), and your Verdicts, new or changed, on any Snack.
- **Does not carry:** changing or deleting a Snack or Journal entry the server
  already has, or a sent entry's caption/photo. Those keep the "You're offline"
  refusal.
- **Saving** closes the sheet at once; the thing goes into the Outbox kept on
  the device (photos as the already-compressed blobs) and shows immediately on
  that phone with a "Sending…" / "Waiting for signal" chip. Other Travellers see
  nothing until it is sent.
- **Sending:** in order, whenever the app is open with a connection (on load, on
  `online`, and after each save); quiet retries with backoff. Never while the
  app is closed (no Background Sync on iPhone Safari). Each item carries a
  client-generated id so a retry after a lost reply never duplicates.
- **While waiting:** it can be edited (the same sheet edits the waiting copy;
  the latest version is sent) or deleted (confirm; it just leaves the Outbox).
- **Idempotent by id, no migration:** Snack, SnackVerdict, JournalEntry and
  Attachment ids are cuids; the phone generates them and the server accepts a
  well-formed client id. Each Outbox item is sent as **one** server action
  (photo upload + create + Verdict) and every step is idempotent on its id: a
  row that already exists with that id and the same author counts as success,
  checked **before** any other refusal (so a retry after a lost reply is never
  mistaken for "you already have an entry for that day"). A Verdict upsert is
  idempotent by nature (one per Traveller per Snack).
- **Keyed by user and trip:** the Outbox store is per signed-in user and trip;
  signing out keeps it but only that user sees or sends it.
- **Offline opening:** `_next/static` is cache-first in `public/sw.js` and the
  Snack sheet and Journal editor are not lazy-loaded, so they open from the
  saved copy offline. Keep them non-lazy.
- **Merged on the client:** server and saved-copy HTML never contain Outbox
  items, so every surface showing Snacks or Journal entries merges them in on
  the client: Trip home's block (A2), the Day view's Journal and Snacks cards,
  and `/snacks` (and `/journal`).
- **Refused by the server** (e.g. you already have an entry for that day, file
  too large, no longer a Traveller): stays, marked "Couldn't send" with the
  reason, with Try again and Discard. Nothing disappears silently.
- **Outbox line:** on the Today view, beside the saved-for-offline status:
  "2 waiting to send" / "1 couldn't send"; hidden when empty. Tapping opens a
  sheet listing the Outbox with Try again / Discard on failed ones.

### C1. The Journal is posted, not auto-uploaded

1. Picking a photo shows it as a preview on the polaroid; nothing is sent.
2. The caption box starts at 3 rows and grows (was a fixed 6 rows — most of the
   empty space in `cmxdfhcd`).
3. **Post** puts the entry in the Outbox; Cancel discards the draft (confirm if
   a caption was typed).
4. Editing a posted entry's caption: an explicit **Save**, enabled only when
   changed; status reads "Unsaved changes" until saved, then "Saved". No
   save-on-blur, and the textarea is not disabled while saving.

## D. Layout

- **Polaroids** — `cmxdfv063000108l0qgefz2r7`, `cmxdfzmsj000108lb7q573cbr`:
  Share timeline centres the group (one in the middle; two side by side,
  centred). In the app the Journal editor and the Day view's Journal card show
  polaroids centred, stacked, alternating tilt. Trip home's block is side by
  side (A2).
- **Feedback sheet** — `cmxdftuyo000408kz698r0i6n`: no safe-area bottom padding
  while the keyboard is open, so the composer sits on the keyboard.
- **Share Snack scoreboard sheet** — `cmxdg0dw5000208lbl390vs6p`: one scroll
  area padded once; the list runs to the sheet's bottom edge.
- **Share "How it's going" pile** — `cmxdfywq5000008lbx13zqs3s`: top card
  ~270px max, back cards offset about ±36px and tilted 8°, so a ~40px strip of
  each back card's photo shows; fits 375px without overflow.

## Screenshots for Cam before finishing

At 375px (memory: screenshots before going far): the A1 card at "Nothing else
scheduled" with a tomorrow departure, the A2 block (one and two polaroids), the
lilac Tonight, the Outbox line and sheet (waiting + couldn't send), the Journal
editor draft → Post, and the Share pile and centred timeline polaroid.

## Out of scope

Older notes `cmx9r9mha000008ig17fx4yt8` (tickets on legs) and
`cmx4fehl9000108jv7o8gqfmi` (gap ordering, Home end place, `homeBase` on
`update_trip`). Needs-review `cmx85oinc000u07jkrxzkmon1` is untouched until
Cam accepts it.

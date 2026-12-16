# 0082 — The Outbox writes new Snacks, Journal entries and Verdicts on the phone first

## Status
Accepted (2026-12-07). Widens ADR 0041's carve-out; ADR 0016 still holds for shared plan state.

## Context
Feedback `cmxdfjwrk000508k5s2qbdy56`: saving a Snack or a Journal entry
leaves the Traveller sitting there while it uploads, one at a time, and asks
for an offline queue so they upload when the phone next has a connection.
Travel connections are patchy, so the wait is often long or the save fails.

iPhone Safari has no Background Sync, so nothing can be sent while the app is
closed; sending can only happen while the app is open with a signal.

ADR 0041 made Feedback notes the app's only offline write because they are
append-only and conflict-free. A new Snack, a new Journal entry and a
Traveller's own Verdict share that shape: each is created by one Traveller,
owned by them, and touches nothing another Traveller can be editing at the same
time (a Verdict is one per Traveller per Snack).

## Decision
1. **New Snacks** (with photo and the author's Verdict), **new Journal
   entries** (photo and caption) and **Verdicts**, new or changed, are written
   to an on-device **Outbox** (IndexedDB, keyed by user and Trip) and sent in
   order whenever the app is open with a connection, retrying with backoff.
2. **One idempotent action per item, with phone-chosen ids.** The phone
   generates the Snack, Verdict, Journal entry and Attachment ids in the same
   shape as Prisma's `cuid()` (`/^c[a-z0-9]{24}$/`), so no migration is
   needed. Each Outbox item is sent as one server action.
3. **A repeat of the same id by the same author is success, checked before
   any other refusal.** A retry after a lost reply must never be mistaken for
   "you already have an entry for that day". A repeat carries the edits made
   while the item waited, and is applied as they are (amended 2026-12-07):
   - A Journal repeat applies the caption and Keep off Shares, and still
     succeeds ahead of every refusal.
   - A Snack repeat applies the name, where, Stop, photo and Verdict. So a
     Snack repeat can be refused by the same field, Verdict or photo checks as
     a first send.
   - **Online edits win over a stale repeat.** If the Snack, the author's
     Verdict on it, or the author's photo on it changed on the server after
     the Snack was created, the repeat changes nothing and succeeds. Everything
     the Outbox writes for a Snack is stamped with the Snack's creation time,
     so an online change shows up as a later timestamp.
4. **Edits and deletes of server-held records stay online-only.** Changing or
   deleting a Snack or Journal entry the server already has keeps the
   "You're offline" refusal.
5. A refused item stays in the Outbox, marked "Couldn't send" with the reason,
   until the Traveller tries again or discards it.

## Consequences
- Ids are client-chosen. The server validates each by shape and by ownership:
  an id that exists but belongs to another author or Trip is refused,
  never overwritten.
- Other Travellers see a thing only once it is sent; until then it shows only
  on the author's phone, marked as sending or waiting for signal. Every surface
  listing Snacks or Journal entries merges the waiting items in on the client.
- An item on a phone that is never opened online again is never sent, as for
  Feedback notes (ADR 0041).
- The send actions throw when storing a photo fails, rather than returning a
  reported refusal as ADR 0074 rule 3 asks: the phone reads a throw as "no
  signal" and retries, where a refusal would mark the item "Couldn't send".
  This departure is deliberate.
- A send whose item belongs to someone other than the signed-in user, or that
  arrives with nobody signed in, creates nothing and answers with the
  `wait-for-author` refusal code. The phone turns it into a retry, so the item
  waits for its author. It never redirects to sign-in: a redirect from a
  Server Action would navigate the page away in the middle of a background
  send.
- ADR 0016's refusal to queue edits to shared plan state still stands. This is
  a second carve-out for author-owned, append-only records, not a general
  offline-write capability.
- **Amended 2026-12-12 (spec `docs/specs/2026-12-12-stale-app.md`).** A send
  the server answers as an unrecognised action means the app on that phone is
  older than the deployment. That is not "no signal": the item keeps its place
  with no attempt counted, the Outbox stops sending until the app is updated,
  and the item says "Needs app update".

## Amendment (2026-12-14): photos are stored as bytes, apart from their items

The Outbox first stored each photo as a `Blob` inside its item's IndexedDB record. On iPhone Safari a Blob read out of IndexedDB and saved back under the same key can become unreadable once the page reloads (WebKit bugs 240216 and 235687), and the drain re-saved the whole item, photo included, on every try. A Snack whose first try failed lost its photo, retried for ever, and held up everything behind it.

1. **A photo is stored as raw bytes plus its type, in its own object store, keyed by the photo's id.** The item's record holds only the photo's id, name and type. A change to an item's status therefore never writes the photo again. Bytes are the workaround reported for these bugs (WebKit bug 198015); keeping them apart from the item also means a photo is read from storage once per app load rather than on every listing.
2. **A saved photo is read back before the save is called done.** If the stored bytes are not the photo's size, the save is undone and refused, so the form can say so while the Traveller still has the photo in hand.
3. **Records from before this amendment are converted when the app opens**, each photo that can still be read. One that cannot be read is marked "Couldn't send". One whose read gives up after 5 seconds is left exactly as stored and tried again at the next open, because a read cut short by the app going to the background is not proof the photo is gone.
4. **An item whose photo the phone cannot read is a refusal, not a retry** (extends decision 5). It is marked "Couldn't send" with that reason and the Outbox carries on to the next item. Every other thrown send still waits and holds the items behind it, so the Outbox still sends in order.
5. **The storage upgrade is one-way.** A deploy rolled back to code from before this amendment cannot open the Outbox on a phone that has already upgraded, so roll forward rather than back.

Not reproduced on an iPhone before shipping: the cause is inferred from the bug reports and from the one affected phone, where the only item ever tried was the only one broken.

## Amendment (2026-12-16): a new Unplanned Item is sent through the Outbox

Spec `docs/specs/2026-12-16-on-the-road.md` R2.3. The quick add saves an **Unplanned** Item, something the Travellers did without planning it, and it is saved on the road, where the signal is patchy.

1. **A new Unplanned Item is a third carve-out, and the only piece of a Plan in the Outbox.** It is sent as one idempotent action with a phone-chosen id, as a new Snack is.
2. **It is safe because it cannot conflict with anyone.** A brand-new Item that only its author can see touches nothing another Traveller can be editing.
3. **`Item.addedById` exists to make decision 3's repeat check possible.** An Item recorded no author before. A send whose id already exists for the same Trip and the same added-by is success and writes nothing, checked before any other refusal. An id that exists for anyone or anything else is refused, never overwritten.
4. **A waiting one can only be discarded.** It cannot be opened, edited, timed, Skipped or moved, and it shows only in its day's plan on that phone.
5. **ADR 0016 still refuses queued edits to plan state.** Only the creation of this one kind of Item is queued; every change to an Item the server has still needs a connection.
6. **The place is taken as the phone sent it, with no lookup on the server.** It is the place the Traveller picked, or nothing.
7. **A build from before this amendment cannot send an Unplanned item.** It assumes every item that is not a Verdict has a photo, so on such a build one Unplanned item holds up the items behind it until the app updates. As with the 2026-12-14 amendment, roll forward rather than back.

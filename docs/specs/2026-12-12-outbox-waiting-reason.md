# A waiting Outbox item says why its last try failed

Agreed 2026-12-12. A diagnostic change. It does not fix the cause it is meant
to find.

## Problem

Four **Snack**s with photos have waited on one iPhone for days, each showing
"Waiting for signal". The phone is signed in, online and on the current build
(deployed 2026-12-12). Its top item shows "Sending…" for about half a second
and returns to "Waiting for signal". Production logs show no send from that
phone reaching the server and no refused request.

The **Outbox** drain discards the reason for every thrown send
(`catch {}` in `lib/outbox/drain.ts`) and calls each one "Waiting for signal".
Nobody can see why the item is waiting: not the Traveller, not the operator.

On iOS a missing network and an unreadable stored photo both throw the same
`TypeError: Load failed`, so the error's own message cannot tell them apart.

## What changes

### The item keeps the reason

- A send that throws keeps a reason on the item, in its existing `error`
  field. The item stays "waiting" and retries on the same schedule as today.
- The reason is the thrown error's message, or its name when the message is
  empty, or "Unknown error" when there is neither. At most 200 characters.
- The reason is replaced by the next failed try and cleared when the item is
  sent. A stale-app answer does not set or clear it.
- Editing a waiting item keeps its reason (it already keeps `error`).

### The phone checks the photo

- When a send of an item with a photo throws, and the throw is not a
  stale-app answer and not the wait-for-author refusal, the phone tries to
  read the stored photo (its first and last bytes), and its small copy when
  there is one.
- If a read fails, the reason is "This phone can’t read the photo any more."
- If the reads succeed, the reason is the original error's.
- Each photo's check gives up after 3 seconds. A check that gives up is not a
  failed read: the reason stays the original error's, and the report says the
  check timed out.

### The Traveller sees it

- A waiting or sending item with a reason shows "Last try: {reason}" in small
  muted text:
  - on the waiting Snack card, under the chip;
  - in the Outbox sheet, under the item's title row.
- Not shown while the app is out of date: "Needs app update" is the whole
  story then.
- "Couldn't send" items are unchanged.
- The chip still says "Waiting for signal".

### The operator sees it

- The phone reports the failure to `POST /api/client-error`, best effort,
  never surfacing a failure of the report itself.
- One report per item per distinct reason per app load, so a retrying item
  does not report every try.
- `message`: `Outbox send failed: {reason}`.
- `stack` carries the details as plain lines: the reason first, then the
  item's kind, its attempt count, the original error's name and message, the
  photo's size and its small copy's size in bytes, whether each was readable,
  unreadable, check timed out or not checked, and `navigator.onLine`.
- A report that could not be sent is tried again at the item's next failed
  try.
- `route`: the page's pathname.
- No report for a stale-app answer.

## Glossary

The **Outbox** entry gains one clause: a thing that has tried to send and
failed says why under its mark.

## Out of scope

- Fixing whatever the reason turns out to be.
- Sending a Snack without its photo, or picking the photo again.
- Changing "Waiting for signal" to something truer when the reason is not
  signal.
- The Journal editor and the Trip home Journal tile (the Outbox sheet covers
  a waiting Journal entry).
- The Feedback note queue.

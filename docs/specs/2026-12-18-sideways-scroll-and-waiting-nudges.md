# Sideways scroll, and things waiting on you

Agreed with Cam on 2026-12-18. Three Feedback notes; two are built, one waits.

## 1. Trip home no longer slides sideways

Feedback `cmxsv0exn000008jvvwg8cup4`: "In mobile, seems I can move the page left and right when scrolling?"

The cause was not reproduced. Nothing on a Trip page clips sideways overflow, so one element past the right edge makes the whole page pannable. The likeliest element is a long unbroken file name on an attached ticket.

- S1. An attached file's name and the lead card's headline wrap inside their row, however long and unbroken the text is. A Transport's booking reference stays a one-line pill and is cut short with an ellipsis when it does not fit (Cam, on seeing a wrapped pill: "a bit weird").
- S2. The Trip's content area clips sideways overflow (`overflow-x: clip`, so sticky headers keep working).
- S3. The layout audit's Travelling fixture holds a file with a long unbroken name on today's plan, so the audit's existing sideways check covers this.
- S4. If the page still slides after the deploy, the cause is Safari zoom and a separate piece of work.

## 2. Things waiting on you are visible

Feedback `cmxsufdym000608jul6zbt0dn`: "I feel like I'm not seeing a notification for snacks I'm yet to rate? Or journal days I haven't done".

### What counts

- W1. **A Snack waiting on you**: any Snack on the Trip that you have given no Verdict (a score or Skipped), including one you added yourself.
- W2. **A Journal day to catch up**: any day of the Trip before the Trip's today on which you have no Journal entry. It never expires and has no skip: a day with no photo counts until something is posted for it. It carries on after the Trip ends, when every day of the Trip is before today.
- W3. Today does not count in the app. In the evening Digest it does, if today's Journal is still empty.
- W4. On the phone that holds it, a Verdict or Journal entry waiting in the Outbox counts as done.
- W5. Each Traveller sees only their own.
- W6. A Trip with no dates, or one that has not started, has nothing waiting in the Journal.

### Where it shows

- W7. The phone's More tab carries a dot when either count is above zero.
- W8. The Journal and Snacks rows carry the number, in the More sheet, on the More page and in the wide sidebar: "3 to catch up", "2 waiting on you".
- W9. On Today, the existing "N waiting on you" link stays, and Today's journal gains "N days to catch up" ("1 day to catch up"), linking to the Journal.
- W10. The evening Digest carries one line: "2 Snacks waiting on your Verdict · 3 Journal days to catch up", with only the half that applies, singular for one ("1 Snack waiting on your Verdict", "1 Journal day to catch up"). It is the last line, since it returns every night. It is sent only from the Trip's first day to its last.

### What it is not

- W11. No new push, nothing in the bell, no Next steps row, no "skip this day".

### Cost

- W12. The phone reads what is waiting with one small request per visit to a Trip and after each refresh, never as part of rendering a page. Today's render gains no read. The evening Digest gains one read per recipient while Travelling.

## 3. Apple Watch steps

Feedback `cmxt8gbj1000008lkrlvob67h`. Not built. A website cannot read Apple Health; Cam chose to wait for the Swift app over an iOS Shortcut or typing the number in. The note stays open.

## Paperwork

`CONTEXT.md` gains **Waiting on you**. ADR 0047 is amended: the Digest carries Snacks and the Journal. One Release note. No schema change.

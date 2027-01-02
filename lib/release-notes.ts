/**
 * **Release note**s — what TEEPEE tells a **Traveller** it has changed.
 *
 * See CONTEXT.md §"Feedback on the app itself" and ADR 0056. In short: one
 * line, in a Traveller's language, and only for a change a Traveller would
 * notice. Most of what ships earns no Release note at all — that discipline,
 * not `WHATS_NEW_CARD_LIMIT`, is what keeps **What's new** short.
 *
 * These live in code rather than the database so they deploy with the change
 * they describe, get reviewed in the same diff, and are present in the bundle
 * — which means What's new works offline, where a fetched document would not.
 */
export interface ReleaseNote {
  /**
   * ISO 8601 instant this note shipped.
   *
   * A full timestamp rather than a bare date, because read state is a
   * comparison against it: two releases on the same day must be
   * distinguishable, or dismissing the morning's would silently swallow the
   * afternoon's.
   */
  publishedAt: string;
  /** One line. No markdown, no line breaks. */
  text: string;
}

/** Newest first. Add new notes at the top. */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    publishedAt: "2027-01-02T14:41:00Z",
    text: "Trip wrapped: once a Trip is over, wrap it from its Home to get a look back you tap through together, made from your Journal and Snacks.",
  },
  {
    publishedAt: "2027-01-02T10:54:00Z",
    text: "On a phone, a file from the rest of a booking no longer has its name squeezed to one letter per line. Thanks Cam.",
  },
  {
    publishedAt: "2026-12-29T20:45:00Z",
    text: "A Journal caption can now run to 1500 characters, and the count sits under the box as you write.",
  },
  {
    publishedAt: "2026-12-21T18:20:00Z",
    text: "The Digest is gone: TEEPEE no longer sends anything to your phone. Reminders, payments due and what's waiting on you are on Home.",
  },
  {
    publishedAt: "2026-12-19T19:14:00Z",
    text: "Reviews, Booking import and suggested activities are gone. To have Claude check a plan or read a booking, use the Claude connection.",
  },
  {
    publishedAt: "2026-12-19T17:57:00Z",
    text: "Summary is gone. The plan and Budget cover what it showed, and every Flag is under See all in Next steps.",
  },
  {
    publishedAt: "2026-12-19T17:14:00Z",
    text: "Search, Print and What's around are gone, and the weather card is now one size on every screen.",
  },
  {
    publishedAt: "2026-12-18T12:00:00Z",
    text: "More now shows a dot when Snacks are waiting on your Verdict or Journal days need catching up, and the evening digest mentions them.",
  },
  {
    publishedAt: "2026-12-17T12:00:00Z",
    text: "Tomorrow has its own screen, laid out like Today, and a slow page now shows where you're headed while it loads.",
  },
  {
    publishedAt: "2026-12-16T22:10:00Z",
    text: "On a trip: add something unplanned in one tap, jump to tomorrow from the bottom bar, and past days stop warning you.",
  },
  {
    publishedAt: "2026-12-15T16:07:00Z",
    text: "Each Share link now says how many times it has been opened, and by how many visitors.",
  },
  {
    publishedAt: "2026-12-15T07:50:00Z",
    text: "Chapters are gone: a trip now reads as one plan, start to finish.",
  },
  {
    publishedAt: "2026-12-14T12:00:00Z",
    text: "A photo your phone can’t read is now caught when you pick it, not when you post. Thanks Cam.",
  },
  {
    publishedAt: "2026-12-14T11:01:00Z",
    text: "Your posted Journal entry now reads as posted, with an Edit button for the caption. Thanks Cam.",
  },
  {
    publishedAt: "2026-12-14T11:00:00Z",
    text: "The Outbox now says In queue or Trying again soon when you have signal, and has a Try now button. Thanks Cam.",
  },
  {
    publishedAt: "2026-12-14T09:31:00Z",
    text: "Shared links no longer put a New tag on Journal photos. Thanks Cam.",
  },
  {
    publishedAt: "2026-12-14T09:30:00Z",
    text: "The Outbox no longer gets stuck behind a photo your phone can't read: it says so, lets you pick it again, and sends the rest. Thanks Cam.",
  },
  {
    publishedAt: "2026-11-25T05:00:00Z",
    text: "Shared links have one route list, with Home at each end, and Stops that stay open when you open another.",
  },
  {
    publishedAt: "2026-11-25T02:52:00Z",
    text: "Shared links show travel with its duration and flight or train number, the legs from and back home, and arrival in your own time.",
  },
  {
    publishedAt: "2026-11-25T01:52:00Z",
    text: "Money: record a refund on anything you paid for, expected or received. A received refund comes off your spend.",
  },
  {
    publishedAt: "2026-11-25T01:51:00Z",
    text: "Deleting something you paid for now asks what happened to the money.",
  },
  {
    publishedAt: "2026-11-25T00:38:00Z",
    text: "A Transport can now hold its flight or train number, seat, gate and platform.",
  },
  {
    publishedAt: "2026-11-25T00:37:00Z",
    text: "The Plan shows travel as a proper row with arrival time and duration.",
  },
  {
    publishedAt: "2026-11-25T00:00:00Z",
    text: "Booking import: a booking printed in another language now lands on the right Stop. München finds Munich.",
  },
  {
    publishedAt: "2026-11-24T22:50:00Z",
    text: "Pages refresh when you reopen Teepee. Typing 12,50 now counts as twelve fifty, and Sign-in links last a day.",
  },
  {
    publishedAt: "2026-11-24T22:49:00Z",
    text: "Offline: tickets and today are saved first, and your edits are saved again a moment later. A slow tap falls back to the saved copy.",
  },
  {
    publishedAt: "2026-11-23T22:42:00Z",
    text: "Claude can file a trip's files onto things for you, one file onto several places at once. Thanks Cam.",
  },
  {
    publishedAt: "2026-11-23T22:41:00Z",
    text: "A thing to do and tonight's stay now show a paperclip when a file is attached.",
  },
  {
    publishedAt: "2026-11-23T22:40:00Z",
    text: "On a desktop the Day view's top row is gone: Share, the bell, the travellers and Add now sit beside the date.",
  },
  {
    publishedAt: "2026-11-20T05:50:00Z",
    text: "Teepee now notes which screens get opened, to see what is worth keeping. Privacy says exactly what it records.",
  },
  {
    publishedAt: "2026-11-20T01:52:00Z",
    text: "Deep Review asks before it starts. Trip pages hold still while they load, and small things are tidier all over.",
  },
  {
    publishedAt: "2026-11-19T23:50:00Z",
    text: "Dark theme reaches the side rail and tab bar. Dialogs share one footer, and the Day view keeps one pair of arrows.",
  },
  {
    publishedAt: "2026-11-19T22:20:00Z",
    text: "Warnings name days, Summary and Print agree on cost, and a shared trip shows Stop names in full on a phone.",
  },
  {
    publishedAt: "2026-11-19T11:39:00Z",
    text: 'Reminders have Got it instead of the bin, with Undo and Bring back. Swiping between days is quicker; "more to book" opens the whole list.',
  },
  {
    publishedAt: "2026-11-17T00:00:00Z",
    text: "Travelling: no signal opens your saved trip, tickets work offline, and Home leads with today. On a phone, tap a booking to read it first.",
  },
  {
    publishedAt: "2026-10-07T00:32:00Z",
    text: "Travelling: a new cost starts in the local currency, set to On the trip and already paid. Change any of it before saving.",
  },
  {
    publishedAt: "2026-10-07T00:31:00Z",
    text: "Plan: change a stop's nights with − and + right on the stop, and edit its place with the same search as adding one.",
  },
  {
    publishedAt: "2026-10-07T00:30:00Z",
    text: "Add a stop, a cost or a Wishlist idea from Home or Search and the form opens straight away; a flag takes you to what needs fixing.",
  },
  {
    publishedAt: "2026-10-07T00:29:00Z",
    text: "Share: send one of your trip's share links from the Share button in the trip header or from Search.",
  },
  {
    publishedAt: "2026-10-07T00:28:00Z",
    text: "Tap outside a form you've changed and it asks before closing; a save that fails now tells you and keeps what you typed.",
  },
  {
    publishedAt: "2026-10-07T00:27:00Z",
    text: "Votes, checklist ticks and calendar moves show the moment you make them.",
  },
  {
    publishedAt: "2026-10-07T00:26:00Z",
    text: "Saved for offline now refreshes every few hours instead of on every visit, and holds off on slow or data-saving connections.",
  },
  {
    publishedAt: "2026-10-07T00:25:00Z",
    text: "Summary: a departure shows the date in the place you leave from.",
  },
  {
    publishedAt: "2026-10-07T00:24:00Z",
    text: "Teepee is quicker: pages load in fewer steps, maps load only when on screen, and place search keeps up as you type.",
  },
  {
    publishedAt: "2026-10-06T03:11:00Z",
    text: "Feedback: answered notes now say what was done, and older ones tuck away behind Show resolved.",
  },
  {
    publishedAt: "2026-10-06T03:10:00Z",
    text: "Plan: with a flight home booked, the plan counts against that flight instead of a separate home-by date.",
  },
  {
    publishedAt: "2026-10-06T03:09:00Z",
    text: "Plan: hotel details open in a roomier view, and edit forms use the width of your screen.",
  },
  {
    publishedAt: "2026-10-06T03:08:00Z",
    text: "Wishlist: Schedule offers the days you're actually near that place.",
  },
  {
    publishedAt: "2026-10-06T03:07:00Z",
    text: "Plan: a journey with several legs reads top to bottom, like stops on a metro line.",
  },
  {
    publishedAt: "2026-10-06T03:06:00Z",
    text: "Plan: tap anywhere on a stop to open it.",
  },
  {
    publishedAt: "2026-10-06T03:05:00Z",
    text: "Trip home: portrait cover photos show in full on phones.",
  },
  {
    publishedAt: "2026-10-04T06:44:00Z",
    text: "Plan: every day of a stay is now listed in full. Fold away the ones you're done with.",
  },
  {
    publishedAt: "2026-10-04T06:43:00Z",
    text: "Plan: where you're staying sits beside your ideas, with check-in and check-out times.",
  },
  {
    publishedAt: "2026-10-04T06:42:00Z",
    text: "The route map opens almost full screen on a computer.",
  },
  {
    publishedAt: "2026-10-04T06:41:00Z",
    text: "Teepee is light-only for now while dark mode gets a rethink.",
  },
  {
    publishedAt: "2026-09-27T07:10:00Z",
    text: "Desktop now has one sidebar with your trips, search and sections. No more top bar.",
  },
  {
    publishedAt: "2026-09-27T07:09:00Z",
    text: "Search: just click and type. Results appear right under the box.",
  },
  {
    publishedAt: "2026-09-27T07:08:00Z",
    text: 'Name a day in your plan, like "Sintra day trip", and it shows everywhere that day does.',
  },
  {
    publishedAt: "2026-09-27T07:07:00Z",
    text: "Add a photo to any idea or thing to do, so you remember which cathedral you meant. Thanks Xanthia.",
  },
  {
    publishedAt: "2026-09-27T07:06:00Z",
    text: "Set your own profile photo and name in Account.",
  },
  {
    publishedAt: "2026-09-27T07:05:00Z",
    text: "The Journal opens on day one: one note and one photo each per day, and you can share it on a share link.",
  },
  {
    publishedAt: "2026-09-27T07:04:00Z",
    text: "Portrait trip photos now sit beside the trip details on desktop. Thanks Xanthia.",
  },
  {
    publishedAt: "2026-09-27T07:03:00Z",
    text: "The plan's side panel lists every stop. Click one to jump to it.",
  },
  {
    publishedAt: "2026-09-27T07:02:00Z",
    text: "Your travels: a map of every trip and some fun stats, on the trips page. Thanks Xanthia.",
  },
  {
    publishedAt: "2026-09-27T07:01:00Z",
    text: "A new desktop Home: countdown, shared pot, route map and what to sort out, at a glance.",
  },
  {
    publishedAt: "2026-09-21T12:00:00Z",
    text: "What's new: this. A short note here whenever something changes.",
  },
  {
    publishedAt: "2026-09-21T11:00:00Z",
    text: "Cover photos taken in portrait now fill the space instead of sitting in a grey box.",
  },
  {
    publishedAt: "2026-09-21T10:00:00Z",
    text: "In a browser, attachments now open in a new tab so you keep your place. Thanks Xanthia.",
  },
];

/**
 * How many Release notes the What's new card shows before deferring to the
 * full list. However large a release is, the interruption stays a fixed
 * small size.
 */
export const WHATS_NEW_CARD_LIMIT = 3;

/**
 * The Release notes a Traveller has not yet seen, newest first.
 *
 * `seenAt` is `User.whatsNewSeenAt` and is `null` for anyone who has never
 * dismissed the card. `null` means **caught up**, not "has seen nothing": it
 * falls back to when the account was created. Without that, shipping this
 * feature would have greeted both existing Travellers with the entire
 * backlog, and every future Traveller would meet the app's whole history on
 * their first sign-in — when none of it is new to them, it is simply how the
 * app is.
 */
export function unreadReleaseNotes(
  notes: ReleaseNote[],
  seenAt: Date | null,
  accountCreatedAt: Date,
): ReleaseNote[] {
  const boundary = (seenAt ?? accountCreatedAt).getTime();
  return notes.filter((n) => Date.parse(n.publishedAt) > boundary);
}

/** The calendar date a note shipped, for grouping a release under one heading. */
export function releaseNoteDate(note: ReleaseNote): string {
  return note.publishedAt.slice(0, 10);
}

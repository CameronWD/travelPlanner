# Part 3: native readiness

How far the code is from a native phone app. Read from source on `audit/health-2026-12`
on 8 December 2026. No app code changed.

The working assumption is a fully native app (SwiftUI on iOS, Kotlin/Compose on Android).
Where React Native or Expo would change the answer, a one-line **RN:** note says how.

Findings carry IDs (N-xx). Part 1's IDs (D-xx) and the 14 Oct architecture review's
cards (A–P, `docs/audits/2026-10-14-architecture-review.html`) are cited, not repeated.
The commands behind every number are in §6.

## Summary

| area | verdict |
|---|---|
| 1. API surface | **Not ready.** There is no app API. The 190 operations are Server Actions, and a native client cannot call those. `/api/mcp` reaches 69 of them (36%), but its auth, its output and its Activity label are all built for Claude. |
| 2. Logic location | **Mostly ready.** The rules sit in pure `lib/` modules: 352 of 509 non-test files import no React, Next, Prisma or DOM. Around them is a thin loader and action layer. The catch is that 156 of those pure modules also run in the browser. |
| 3. Web-only dependencies | **Partly ready.** Most have a direct native equivalent. Two do not: offline, which caches rendered HTML, and push, which is Web Push end to end down to the schema. Each needs a redesign. |
| 4. Spec readiness | **Not ready.** A SwiftUI developer working from `DESIGN-BRIEF.md` and `COMPONENTS.md` alone would build the pre-Playground app. The right tokens exist (`design_handoff/playground/tokens.json`), but neither doc points to them. |

## 1. API surface

### What counts as an operation

`grep -rl '"use server"' app lib server components` finds 78 files. Only 53 of them are
Server Action modules (the directive is their first statement). The other 25 mention the
phrase in a comment explaining why they are *not* one, or are tests. Those 25 are listed
in §6. Every one of the 53 modules is in `server/actions/`.

The 53 modules export **190 functions**. That count is an exact match, file by file, for
the allowlist in `lib/server-action-exports.test.ts`, which pins every export so that a new
action cannot go unreviewed. The three files that spell the directive with single quotes
are tests.

### How a native client could reach them

- **Server Actions.** Not at all. An action is a POST to the page URL with a `Next-Action`
  header holding a build-specific id. The id changes with each deploy and is not a public
  contract. 15 of the 53 files also throw Next control flow (`notFound()` in 14,
  `redirect()` in 1). Of the 53 files, 41 call `lib/revalidate` to refresh RSC caches that
  a native client does not have.
- **`/api/mcp`.** Yes for 69 operations, as a Claude connection (§1.4).
- **The other 14 `app/api` routes.** These are plumbing, not domain operations:
  - file serving: `attachments/[id]`, `avatars/[userId]`, `trips/[tripId]/cover`, `trips/[tripId]/route-snapshot`, `feedback-pictures/[id]`;
  - the ICS Calendar feed (`calendar/[token]`);
  - an FX quote (`fx`);
  - telemetry (`client-error`, `usage`);
  - auth (`auth/[...all]`, `auth-keepalive`);
  - the service worker's push re-subscribe (`push`);
  - two crons.

  Every authenticated one reads the session cookie through `requireUser()` or `auth()`.
- **Reads.** Most reads are not actions at all. 14 of the 33 `page.tsx` files import `db`
  directly (17 files if the 3 layouts that do are counted), and the rest go through 27 `lib/*-loader.ts` / `lib/*-reads.ts` modules called
  from RSC. A native client gets none of that. Its only read surface is the 21 read tools
  in MCP (§1.3).

**N-01 · No operation is reachable from a native client today, except through the Claude connection.**

### 1.1 Operations by domain

"→ —" means there is no MCP tool. A tool name with `*` reaches the same data by its own
query rather than by calling the action. The only case is `listMyTrips` ↔ `list_trips`
(`lib/mcp/tools/trips-read.ts:4`).

| domain | ops | via MCP | coverage |
|---|---:|---:|---:|
| Trip | 18 | 4 | 22% |
| Stop, Chapter, Day | 26 | 20 | 77% |
| Transport | 9 | 4 | 44% |
| Accommodation | 3 | 3 | 100% |
| Item | 18 | 12 | 67% |
| Cost | 11 | 8 | 73% |
| Attachment, Booking | 9 | 2 | 22% |
| Checklist, Reminder, Note | 16 | 14 | 88% |
| Journal, Snack, Verdict, Outbox | 11 | 0 | 0% |
| Fork | 7 | 0 | 0% |
| Review | 4 | 1 | 25% |
| Share link, Invite, Traveller | 9 | 0 | 0% |
| Globe | 5 | 0 | 0% |
| Activity | 1 | 0 | 0% |
| Account, Device, Calendar feed, Digest | 25 | 0 | 0% |
| Feedback note | 5 | 1 | 20% |
| Admin only | 13 | 0 | 0% |
| **all** | **190** | **69** | **36%** |

`listFeedbackNeedingReview` (`server/actions/feedback.ts:235-236`) is also Admin-only, so
14 operations are Admin-only in all. Against the **176 Traveller-facing operations**,
coverage is **69 / 176 = 39%**.

**Trip** (4 of 18 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/trips.ts` | 12 | createTrip → `create_trip`; deleteTrip → —; duplicateTrip → —; leaveTrip → —; removeTripMember → —; restoreTrip → —; setChaptersEnabled → —; setForksEnabled → —; setPackingListsOpen → —; setTripHardEndDate → `set_hard_end_date`; setWhatsAroundEnabled → —; updateTrip → `update_trip` |
| `server/actions/search.ts` | 2 | listMyTrips → `list_trips*`; searchTrip → — |
| `server/actions/cover.ts` | 3 | removeTripCover → —; setCoverFocal → —; setTripCover → — |
| `server/actions/last-trip.ts` | 1 | rememberLastTrip → — |

**Stop, Chapter, Day** (20 of 26 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/stops.ts` | 15 | createStop → `add_stop`; deleteStop → `make_it_fit_apply`, `delete_stop`; firmUpSegment → —; firmUpTrip → `firm_up_trip`; makeStopRough → `make_stop_rough`; moveStop → `move_stop`; previewStopDeletion → `delete_stop`; reorderStops → —; restoreStops → —; setStopDates → `set_stop_dates`; setStopLocalTravelMode → `set_local_travel_mode`; setStopNights → `make_it_fit_apply`, `set_stop_nights`; setStopNotes → `set_stop_notes`; toggleStopPin → `set_stop_pinned`; updateStop → `update_stop` |
| `server/actions/chapters.ts` | 6 | assignStopToChapter → `assign_stop_to_chapter`; createChapter → `add_chapter`; deleteChapter → —; reorderChapters → —; suggestChaptersFromCountries → —; updateChapter → `update_chapter` |
| `server/actions/day-titles.ts` | 1 | setDayTitle → `set_day_title` |
| `server/actions/surprise.ts` | 2 | revealSurprise → `reveal_surprise`; setSurprise → `set_surprise` |
| `server/actions/flag-dismissals.ts` | 2 | markFlagFine → `mark_flag_fine`; unmarkFlagFine → `unmark_flag_fine` |

**Transport** (4 of 9 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/transport.ts` | 6 | createTransport → `add_transport`; deleteTransport → `delete_transport`; reorderTransports → —; saveTransportWithLayover → —; setTransportArrival → —; updateTransport → `set_booking_state`, `update_transport` |
| `server/actions/hop-modes.ts` | 1 | setHopMode → `set_hop_mode` |
| `server/actions/drive-time.ts` | 1 | driveTimeForEnds → — |
| `server/actions/driving-settings.ts` | 1 | updateDrivingSettings → — |

**Accommodation** (3 of 3 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/accommodation.ts` | 3 | createAccommodation → `add_accommodation`; deleteAccommodation → `delete_accommodation`; updateAccommodation → `set_booking_state`, `update_accommodation` |

**Item** (12 of 18 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/items.ts` | 11 | addMarkerToWishlist → `add_marker_to_wishlist`; createItem → `add_thing_to_do`; deleteItem → `delete_thing_to_do`; placeIdeaAtStop → `place_idea_at_stop`; rescheduleItem → —; scheduleItem → `schedule_thing_to_do`; setOpeningHours → `set_opening_hours`; setTryList → `set_try_list`; tickTryEntry → `tick_try_entry`; unscheduleItem → `unschedule_thing_to_do`; updateItem → `set_booking_state`, `update_thing_to_do` |
| `server/actions/votes.ts` | 2 | clearVote → `clear_vote`; setVote → `set_vote` |
| `server/actions/item-photo.ts` | 2 | removeItemPhoto → —; setItemPhoto → — |
| `server/actions/venue-details.ts` | 1 | venueDetailsForPick → — |
| `server/actions/whats-around.ts` | 1 | whatsAround → — |
| `server/actions/ai.ts` | 1 | aiSuggestActivities → — |

**Cost** (8 of 11 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/costs.ts` | 8 | clearRefund → `remove_refund`; createCost → `add_cost`; deleteCost → `delete_cost`; markCostPaid → `mark_cost_paid`; markCostUnpaid → `mark_cost_unpaid`; markRefundReceived → `mark_refund_received`; recordRefund → `record_refund`; updateCost → `update_cost` |
| `server/actions/rates.ts` | 3 | clearManualRate → —; refreshRates → —; setManualRate → — |

**Attachment, Booking** (2 of 9 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/attachments.ts` | 5 | deleteAttachment → —; fileAttachment → `attach_file`; moveAttachment → —; setAttachmentTitle → —; uploadAttachment → — |
| `server/actions/booking-confirmation.ts` | 1 | setNothingToAttach → `set_nothing_to_attach` |
| `server/actions/booking-import.ts` | 3 | attachImportedBooking → —; confirmProposal → —; importBooking → — |

**Checklist, Reminder, Note** (14 of 16 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/checklists.ts` | 11 | addChecklistItem → `add_checklist_item`, `add_shopping_item`; applyTemplate → `apply_packing_template`; deleteChecklistItem → `delete_checklist_item`; deleteTemplate → —; listTemplates → `save_packing_template`, `get_checklists`; movePackingItem → —; reorderChecklistItem → `move_checklist_item`; saveAsTemplate → `save_packing_template`; setBuyState → `set_need_to_buy`; toggleChecklistItem → `tick_checklist_item`; updateChecklistItem → `update_checklist_item` |
| `server/actions/reminders.ts` | 3 | addReminder → `add_reminder`; deleteReminder → `delete_reminder`; updateReminder → `update_reminder` |
| `server/actions/notes.ts` | 2 | addNote → `add_note`; deleteNote → `delete_note` |

**Journal, Snack, Verdict, Outbox** (0 of 11 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/journal.ts` | 3 | deleteJournalEntry → —; saveJournalEntry → —; setJournalShareHidden → — |
| `server/actions/snacks.ts` | 5 | createSnack → —; deleteSnack → —; deleteVerdict → —; saveVerdict → —; updateSnack → — |
| `server/actions/outbox.ts` | 3 | sendOutboxJournal → —; sendOutboxSnack → —; sendOutboxVerdict → — |

**Fork** (0 of 7 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/forks.ts` | 7 | createFork → —; discardFork → —; getComparison → —; getPromotionPreview → —; moveFork → —; promoteFork → —; renameFork → — |

**Review** (1 of 4 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/reviews.ts` | 4 | applyFinding → —; dismissFinding → —; startReview → `review_trip`; undoFinding → — |

**Share link, Invite, Traveller** (0 of 9 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/share.ts` | 5 | createShareLink → —; listShareLinks → —; revokeShareLink → —; rotateShareLink → —; updateShareLink → — |
| `server/actions/invites.ts` | 2 | cancelInvite → —; inviteToTrip → — |
| `server/actions/traveller-details.ts` | 2 | saveTravellerDetails → —; saveTravelNumber → — |

**Globe** (0 of 5 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/globe.ts` | 5 | createMarker → —; deleteMarker → —; inviteToGlobe → —; reverseGeocodeAction → —; updateMarker → — |

**Activity** (0 of 1 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/activity.ts` | 1 | markAllRead → — |

**Account, Device, Calendar feed, Digest** (0 of 25 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/profile.ts` | 4 | removeProfilePhoto → —; setDisplayName → —; setProfilePhoto → —; setProfilePhotoFocal → — |
| `server/actions/devices.ts` | 3 | listDevices → —; reconcileDevice → —; removeDeviceById → — |
| `server/actions/push.ts` | 3 | healRotatedSubscription → —; subscribeToPush → —; unsubscribeFromPush → — |
| `server/actions/digest.ts` | 4 | getDigestSettings → —; listDigestSettingsForUser → —; sendTestDigest → —; setDigestEnabled → — |
| `server/actions/calendar-feed.ts` | 6 | createCalendarFeed → —; getCalendarFeed → —; revokeCalendarFeed → —; rotateCalendarFeed → —; updateCalendarFeedAlarms → —; updateCalendarFeedFilter → — |
| `server/actions/connected-apps.ts` | 2 | disconnectApp → —; listConnectedApps → — |
| `server/actions/release-notes.ts` | 1 | dismissWhatsNew → — |
| `server/actions/welcome.ts` | 1 | markWelcomeSeen → — |
| `server/actions/cron-health.ts` | 1 | getDispatcherHealth → — |

**Feedback note** (1 of 5 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/feedback.ts` | 5 | addFeedbackPicture → —; createFeedbackNote → `leave_feedback`; deleteFeedbackNote → —; listFeedbackNeedingReview → —; listFeedbackNotes → — |

**Admin only** (0 of 13 reachable through `/api/mcp`)

| file | ops | operation → `/api/mcp` tool |
|---|---:|---|
| `server/actions/access-requests.ts` | 4 | approveAccessRequest → —; dismissAccessRequest → —; listAccessRequests → —; revokeAllowedEmail → — |
| `server/actions/error-reports.ts` | 3 | clearAllErrorReports → —; clearErrorReport → —; listErrorReports → — |
| `server/actions/usage.ts` | 3 | listUsageOverview → —; readUsageTrip → —; setUsageRecording → — |
| `server/actions/review-permission.ts` | 2 | listReviewPermissions → —; setReviewPermission → — |
| `server/actions/people.ts` | 1 | listPeople → — |

### 1.2 What a native client could not do through MCP

Even if the Claude connection were opened to a native app, it would still lack these
(107 Traveller-facing operations):

- **The Outbox and everything around it.** Journal, Snack, Verdict, and the three Outbox
  sends: 0 of 11. These are the phone's busiest writes on the road (ADR 0082).
- **Every upload.** `uploadAttachment`, `setTripCover`, `setProfilePhoto`, `setItemPhoto`,
  `importBooking`, `addFeedbackPicture` and the Outbox sends take `FormData`
  (`booking-import`, `attachments`, `cover`, `feedback`, `profile`, `item-photo`,
  `outbox`). MCP's `attach_file` only files an Attachment that already exists
  (`lib/mcp/tools/attach-file.ts:3`).
- **Trip lifecycle beyond create and edit.** `deleteTrip`, `restoreTrip`, `duplicateTrip`,
  `leaveTrip`, `removeTripMember` and the feature toggles (`setChaptersEnabled`,
  `setForksEnabled`, `setPackingListsOpen`, `setWhatsAroundEnabled`). Also `searchTrip`
  and the cover.
- **Sharing and people.** Share links, Invites and Traveller details: 0 of 9.
- **Forks.** 0 of 7. This is deliberate: a Claude connection "works on the real plan
  only, never a Fork" (CONTEXT.md **Claude connection**).
- **The Globe.** 0 of 5 writes. `list_globe_markers` reads it.
- **The Account.** 0 of 25: profile, Devices, push, Digest, Calendar feed, Connected apps,
  What's new, welcome.
- **The plan editor's bulk moves.**
  - `reorderStops`, `restoreStops` (the undo), `previewStopDeletion` as its own call, `firmUpSegment`, `chapters.reorderChapters`, `deleteChapter`, `suggestChaptersFromCountries`.
  - `transport.reorderTransports`, `saveTransportWithLayover`, `setTransportArrival`.
  - `movePackingItem`, `deleteTemplate`.
  - `items.rescheduleItem`.
- **Review actions.** Applying, dismissing and undoing a Finding (`applyFinding`,
  `dismissFinding`, `undoFinding`).
- **Lookups that call paid APIs.** `driveTimeForEnds`, `venueDetailsForPick`,
  `whatsAround`, `aiSuggestActivities`, `refreshRates`, `reverseGeocodeAction`.

Seven operations are tied to the web platform and get **replaced**, not ported:

- `push.*` (3): Web Push subscriptions;
- `devices.*` (3): reconciles those subscriptions;
- `last-trip.rememberLastTrip`: a cookie, `next/headers`.

### 1.3 Reads

MCP has 21 read tools:

- `get_trip_plan`, `get_stop`, `get_item`, `get_transport`, `get_accommodation`, `get_day`;
- `get_wishlist`, `get_notes`, `get_reminders`, `get_checklists`, `get_activity`;
- `get_budget`, `get_flags`, `list_costs`, `list_attachments`, `get_attachment`;
- `list_globe_markers`, `list_trips`, `list_reviews`, `get_review`, `make_it_fit_preview`.

All are registered in `lib/mcp/server.ts:77-89`. Against the 33 screens:

| screen | read through MCP |
|---|---|
| Trips list, Plan, Day / Today, Money, Wishlist, Checklists, Files, Activity, Reviews, Globe | yes, roughly |
| Trip home, Calendar, Summary | partly. The plan and Flags are there. Next steps, weather, Public holidays and the countdown are not. |
| Journal, Snacks, Compare, Settings (Share links, Travellers, Calendar feed, Digest), Account, What's new, Admin | no |
| Print, Help, Share page, Landing, legal | web-only or static, so they need no API |

### 1.4 Could the MCP layer seed an app API?

**Partly.** There is a good spine, but the wrapper is not reusable as it stands.

**What carries over:**

- **The identity seam.** `requireUser()` asks `getActingTraveller()` before the cookie
  session (`lib/guards.ts:43-54`). A bearer token that resolves to a Traveller can
  therefore run every action and guard unchanged: `runAsTraveller`,
  `lib/mcp/acting-traveller.ts:22`. This is the part that would be hardest to retrofit,
  and it already exists.
- **One failure contract.** Every action returns `ActionResult`
  (`lib/action-result.ts:35`, architecture review card D).
- **PATCH-shaped updates** for the Claude connection (card L).
- **Opaque, revocable OAuth tokens.** better-auth's OAuth provider issues them, with
  PKCE public clients and dynamic client registration (`lib/auth/auth.ts:249-264`).
  A native app is a public PKCE client too.
- **Idempotent Outbox sends with client-chosen ids** (ADR 0082). This is already the
  shape a native offline queue needs.

**What does not carry over:**

- **Redirect URIs.** The token audience is `/api/mcp`, and redirect URIs must be `https`
  on `claude.ai`, `claude.com` or `anthropic.com`, or `http` loopback
  (`lib/mcp/redirect-allowlist.ts:14,37-38`). A `teepee://` custom scheme is refused. An
  https universal link would pass only if added to `MCP_REDIRECT_HOSTS`.
- **The Activity label.** Every write inside `runAsTraveller` is recorded as **via Claude**
  (`acting-traveller.ts:18,30`). A native app reusing the seam would mislabel the whole
  Activity feed.
- **The output format.** Tool output is text: `JSON.stringify` wrapped in an MCP text block
  (`lib/mcp/run-tool.ts:35-37`), with 0 `outputSchema`s across 90 tools. Inputs are typed
  (90 `inputSchema`s); outputs are not.
- **Error mapping.** Next control flow is unpicked by matching digest strings
  (`run-tool.ts:102-103`).
- **The vocabulary.** Tools are named and worded for a model (`lib/mcp/vocab.ts`,
  `WRITING_STYLE`), and one tool may fan out to several actions. `set_booking_state`, for
  example, calls `updateItem`, `updateTransport` or `updateAccommodation`.

**What auth needs.** The web is cookie-only: better-auth sessions of 120 days with a
5-minute cookie cache, and `nextCookies()` (`lib/auth/auth.ts:136,146-151,267`). Sign-in
is a magic link (`:228`) or Google (`:218`). For native, either:

- **(a)** Add better-auth's `bearer` plugin. It ships in the installed 1.7.25
  (`node_modules/better-auth/dist/plugins/bearer`) but is not enabled. This lets a session
  token travel in `Authorization`. `@better-auth/expo` is a separate package and is not
  installed.
- **(b)** Register the app as a first-party OAuth public client on the existing provider,
  with an https universal-link redirect and its own resource, not `/api/mcp`.

Either way:

- the magic link has to open the app through a universal link or app link;
- Google needs the native SDK's ID-token flow;
- `runAsTraveller` needs a source parameter, so Activity can say "via the app" or
  nothing.

**RN:** the same API is needed. Expo would make (a) easier through the Expo plugin and
`SecureStore`, but the actions are no more reachable from RN than from Swift.

**N-02 · The Claude connection is the only token-authenticated surface, and it is shaped for Claude.** Its identity seam is the asset to reuse. Its wrapper (text outputs, Claude-only redirects, the "via Claude" label) is not.

## 2. Logic location

### Counts

The 509 non-test `.ts`/`.tsx` files under `lib/` were classified by their imports:

- **Server-bound:** imports `@/lib/db`, `@prisma/*`, `next/*`, `better-auth/next-js`, `@vercel/*` or `@/server/actions`.
- **UI-bound:** imports `react` or `react-dom`, carries `"use client"`, or touches `window.`, `document.`, `navigator.`, `localStorage`, `sessionStorage` or `indexedDB`.
- **Pure:** neither.

| | direct imports | following `@/lib` imports transitively |
|---|---:|---:|
| pure | **352** (69%) | 321 (63%) |
| server-bound | 133 | 166 |
| UI-bound | 24 | 22 |

The split is an import heuristic. It calls a file pure when it imports none of the above,
so it also counts files that only run on the server: 15 import `server-only`, and about 23
in all once `node:*`, `better-auth`, `web-push` and the Anthropic SDK are counted (for
example `lib/push.ts`, `lib/storage.ts`, `lib/ai.ts`).

`lib/` is the leaf layer the architecture review wanted (card N). Only one file outside
`lib/mcp/` imports a server action: `lib/booking-import/confirm.ts`. The review counted 14.

### The pattern

Each domain is built the same way:

- a **pure rule module**: `lib/flags.ts`, `lib/trip-phase.ts`, `lib/make-it-fit.ts`, `lib/money/budget.ts`, `lib/firm-up.ts`, `lib/trip-projection.ts`, `lib/plan-order.ts`, `lib/checklists.ts`, `lib/booking-state.ts`, `lib/journal-window.ts`, `lib/tz.ts`, `lib/dates.ts`, all pure;
- a **Prisma-bound loader** next to it: `lib/money/budget-loader.ts`, `lib/trip-projection-reads.ts`, `lib/flags-loader.ts`, and so on;
- an **action** that does the access check, the transaction and the revalidation.

The big actions are mostly orchestration:

- `server/actions/stops.ts` is 1,596 lines, with 71 `db.`/`tx.` calls and 3 local helpers. Its date cascade runs under the plan lock (`applyStopDates`, `stops.ts:775`, ADR 0007), but the shift itself is imported.
- `transport.ts` is the exception, with 22 local functions in 847 lines.
- `forks.ts` holds the copy logic inline: 62 `db` calls, 0 local functions, 944 lines.

| domain | pure `lib` | server-bound `lib` | inline in actions | runs in the browser too |
|---|---:|---:|---|---|
| Trip, Phase | 5 | 4 | `trips.ts` 1,054 lines (duplicate, restore, membership) | `trip-phase` (3 client importers) |
| Stop, plan, Chapter | 25 | 6 | `stops.ts` transactions and locks | `plan/plan-model` (10), `make-it-fit` (2), `firm-up` (1) |
| Transport, Hop | 19 | 6 | `transport.ts`, 22 local helpers: **the most inline** | `transport` (6) |
| Accommodation | 4 | 0 | thin | — |
| Item, Wishlist, Vote | 22 | 5 | `items.ts` 1,240 lines, 6 local helpers | `categories` (11) |
| Cost, money | 23 | 5 | thin (`costs.ts` 468) | `money/money` (11), `money/cost-form-state` (6) |
| Checklist, Reminder, Note | 8 | 5 | thin | `reminder-about` (6) |
| Journal, Snack, Outbox | 14 | 7 | `outbox.ts` 7 local helpers (idempotency) | `snacks` (8), `outbox/*` (whole queue) |
| Flags, Review | 17 | 11 | `reviews.ts` 490 | `flags` (1) |
| Fork, Compare | 2 | 1 | **`forks.ts`: plan copy inline** | — |
| Share, Invite, access | 13 | 17 | thin | — |
| Day, Calendar, dates | 28 | 5 | — | `dates` (49), `tz` (10), `calendar-move` (1) |
| Globe | 10 | 2 | thin | — |
| Attachment, Booking | 33 | 15 | `attachments.ts` 613 | `image-compress` (10), `booking-state` (2) |

### Verdict

**Mostly ready for an API-first native app.** The rules can stay on the server behind an API with
little extraction. Forks and Transport are the two places where logic would need lifting
out of the action first.

**N-03 · 156 pure `lib` modules also run in the browser.** That is 156 of the 192 distinct
`@/lib` modules imported by the 392 `"use client"` files. The 18 server-bound ones are
type-only imports.

- Under React and RN they are an asset: the same TypeScript runs on the phone.
- Under Swift/Kotlin, every rule the phone computes for itself must either be
  reimplemented or be returned already computed by the API.

The ones that matter: the plan model, Phase, Make it fit, Flags, Snack scoring, date and
time-zone handling (`dates` has 49 client importers), money formatting, and calendar
moves. Timezone and date logic is the costliest to duplicate, and the one most likely to
drift between two languages.

**RN:** a large share of N-03 goes away, because `lib/` can be imported as-is.

## 3. Web-only dependencies

| dependency | where (evidence) | native equivalent (SwiftUI / Kotlin) | RN / Expo |
|---|---|---|---|
| **Service worker and offline read** (ADR 0016, 0043, 0077) | `public/sw.js` (989 lines; install / fetch / message / push handlers at `:387,484,517,872`), registered by `components/pwa-register.tsx:32`. Warmed by `components/offline-warmer.tsx`, mounted at `app/(app)/trips/[tripId]/layout.tsx:266` | No HTML to cache. A local store (SwiftData / Core Data; Room) holding the Trip read model, plus a sync that pulls it. Background refresh with `BGAppRefreshTask` / `WorkManager`. **This is a redesign, not a port (N-04).** | The same redesign. SQLite or WatermelonDB in place of Core Data. |
| **Outbox** (ADR 0082) | `lib/outbox/*` (7 modules, IndexedDB in `lib/outbox/idb-store.ts`), `components/outbox/*` (7), 15 importers. It drains on `online` (`components/outbox/outbox-provider.tsx:138,176`) | A persistent queue in the local store, drained by `URLSession` background uploads / `WorkManager`. Native **can** send while the app is closed, which Safari cannot (ADR 0082 Context). The server half (idempotent sends with client-chosen cuids) carries over. | Reuse `lib/outbox` logic with an SQLite store. Background sending needs `expo-background-task` or similar. |
| **Offline status UI** | `components/offline-banner.tsx`, `lib/offline-status.ts`, `use-online-status`, `visibilitychange` in 9 files | `NWPathMonitor` / `ConnectivityManager` | `@react-native-community/netinfo` |
| **Web Push** | `web-push` with VAPID (`lib/push.ts:110-114`), `PushManager.subscribe` (`components/account/push-subscribe.ts:88`), the SW `push` handler (`public/sw.js:872`), `app/api/push/route.ts`. The `PushSubscription` model is `endpoint` / `p256dh` / `auth` (`prisma/schema.prisma:1174-1181`) | APNs / FCM device tokens. **Schema and sender change (N-05).** Device labels and the timezone (ADR 0047, 0048) carry over. | `expo-notifications`: same server change. |
| **View transitions** | React `ViewTransition` in `components/ui/view-transition.tsx`, used by `components/trip/day/day-carousel.tsx:607` and `day-header.tsx`. 16 `::view-transition` pseudo-element selectors on 12 lines of `app/globals.css:875-916` (the 150ms day-change durations D-01 cites are the four at `:881-887`) | `matchedGeometryEffect` / `.transition`; Compose `AnimatedContent` / shared elements | Reanimated layout animations |
| **Motion** (ADR 0006) | `motion/react` in 32 files (34 imports). 45 `@keyframes` in `app/globals.css`. Two duration vocabularies (D-01) | SwiftUI `withAnimation` / springs; Compose `animate*AsState`. Needs **one** duration and easing table (D-01) | Reanimated / Moti |
| **Google Maps JS** (ADR 0076) | `@vis.gl/react-google-maps` in 11 files. `components/map/google-map-frame.tsx:77` (`APIProvider` + a Map ID). `google.maps` in 8 files. Static route images from `app/api/trips/[tripId]/route-snapshot` | Google Maps SDK for iOS / Android with the same Map ID (cloud styling is shared across platforms), or MapKit with its own styling. Pins and polylines get redrawn natively from `lib/map/palette.ts` and `lib/map/pins.ts` | `react-native-maps` (Google provider) |
| **Radix UI** | 10 `@radix-ui/*` packages, 15 importers, mostly under `components/ui/` (`dialog` 5, `dropdown-menu` 2, `toast` 2, …) | `.sheet` / `.presentationDetents`, `Menu`, `Picker`, `TabView`; Compose `ModalBottomSheet`, `DropdownMenu`. The 768px Sheet-versus-Dialog split (O-02) does not exist on a phone | Gorhom bottom sheet, the native menu libraries |
| **Command palette** (⌘K) | `components/command-palette.tsx`, `-mount.tsx:39,51` (keydown), `-trigger.tsx`, mounted in `app/(app)/layout.tsx` | `.searchable` plus Spotlight (`CoreSpotlight`) and App Intents. ⌘K matters only on iPad with a keyboard (`.keyboardShortcut`) | A search screen; no global keydown |
| **Print** | `app/(app)/trips/[tripId]/print/` (page, map image); `window.print()` at `print-button.tsx:14` | `UIPrintInteractionController` / `ImageRenderer` → PDF; Android `PrintManager`. Or link out to the web print page | `expo-print` |
| **Drag-and-drop reorder** | `@dnd-kit/*` in `components/plan/day-section.tsx`, `plan-dnd.ts`, `components/trip/itinerary-manager.tsx` | `List` `.onMove` / `.draggable`; Compose `LazyColumn` reorder | `react-native-draggable-flatlist` |
| **Install prompt, standalone** | `beforeinstallprompt` (1 file), standalone detection (`lib/standalone.ts`), install nudge (CONTEXT **Install nudge**) | Not needed: the app is installed | Not needed |
| **Image compression before upload** | `browser-image-compression`, imported lazily (`lib/image-compress.ts:27,54`); 10 client importers | `UIImage.jpegData` / `ImageIO` downscale; Android `Bitmap.compress` | `expo-image-manipulator` |
| **File pick, drop and paste** | `type="file"` in 9 files; drop handlers in 6 | `PhotosPicker`, `.fileImporter`, the share extension (booking import from Mail); Android photo picker | `expo-image-picker`, `expo-document-picker` |
| **Web Share, clipboard** | `navigator.share` (`components/trip/share-chooser.tsx:27`); `navigator.clipboard` in 6 files | `ShareLink` / `UIActivityViewController`; `UIPasteboard`; Android `Intent.ACTION_SEND`, `ClipboardManager` | RN `Share`, `expo-clipboard` |
| **Geolocation** | `components/trip/whats-around-sheet.tsx:97` | `CLLocationManager`; `FusedLocationProvider`. Needs a permission-string decision | `expo-location` |
| **Browser storage** | `localStorage` in 12 files, `sessionStorage` in 6 (UI prefs, feedback and usage queues, share last-visit) | `@AppStorage` / `UserDefaults`; `DataStore` | `AsyncStorage` / MMKV |
| **RSC refresh model** | `lib/revalidate` in 41 action files; `router.refresh()` in 14 component files; `useOptimistic` in 9 | Explicit cache invalidation from mutation responses, plus a per-Trip change stamp to poll or push. The warmer already uses one (`changeStamp={recent[0]?.id}`, `trips/[tripId]/layout.tsx:266`) | TanStack Query invalidation; same server need |
| **Responsive gates** | `matchMedia` in 27 files; breakpoints at 640, 768 and 1024 px (O-02) | Size classes / `WindowSizeClass`. Phone-only removes most of them | `useWindowDimensions` |
| **Magic-link sign-in** | `lib/auth/auth.ts:228`; the e-mail opens a web URL | Universal links / App Links into the app, or `ASWebAuthenticationSession` | Expo linking, same server change |

**N-04 · Offline read is a property of cached HTML, so a native app inherits none of it.**
ADR 0016 says plainly that "trip data is server-rendered into the page HTML ... no separate
data-sync layer is needed". The offline audit's coverage gaps (`docs/audits/2026-10-01-offline-audit.md`
§Gaps 4–5) were fixed by warming more *pages*. A native app needs the thing ADR 0016
avoided: a Trip read model it can store, and a sync.

The architecture review's card A ("One Trip read model behind the pages") is the same
seam from the other side. Building A makes N-04 a serialisation job.

**N-05 · Push is Web Push in the schema.** `PushSubscription` has no channel or token
column (`prisma/schema.prisma:1174-1181`), and `lib/push.ts` calls `web-push` directly. APNs
and FCM need a channel discriminator, a token, and a sender per channel. Digest and
Reminder dispatch go through the same path, so it touches the cron too.

## 4. Spec readiness

**Question:** could a SwiftUI developer build the tokens, type scale, spacing, category
colours and each primitive from `DESIGN-BRIEF.md` and `COMPONENTS.md` alone?

**No.** Part 1 already shows that both documents contradict the code:

- `DESIGN-BRIEF.md` §A3–A8 describes the pre-Playground system, wrong from its first
  table (D-12);
- `COMPONENTS.md` contradicts the code in seven places (D-13).

Those are not repeated here. What follows is what a native developer would *still* lack
once D-12 and D-13 were fixed.

| need | in the two docs | in the code / handoff | gap |
|---|---|---|---|
| Colour tokens, light and dark | Stale (D-12) | `app/globals.css` (338 custom properties); `design_handoff/playground/tokens.json`, in W3C design-token format, light and dark, 38 colour roles each | **Neither doc mentions `tokens.json`.** A grep for `tokens.json` and `design_handoff` in both returns nothing. It is the best native seed (Style Dictionary → Swift/Kotlin) and is invisible from the docs. |
| Category colours | §A7: **six** categories on Tailwind's palette | **Eight** categories (`lib/categories.ts:19-30`) on a nine-hue ramp (`lib/hues.ts:8`; `coral` is the hue no category uses), each with fill and text variants (`globals.css:127-129`…), plus the clash rule (polish decision M2) | `tokens.json` lacks the hue ramp: it has `coral`, `sun`, `teal` and `lilac` only, with no `sky`, `leaf`, `pink`, `indigo` or `stone`. The assignment rule ("keeps its colour across trips; a clash takes the next free one") is written down only in the polish decisions. |
| Type scale | §A4: wrong fonts and sizes | No scale exists (D-02). `tokens.json` has families only | A native app needs named text styles (Dynamic Type mapping). There is nothing to map yet. |
| Spacing | §A5: "Tailwind 4px scale" | `tokens.json` has `gutter` 18, `gutter-desktop` 32 and `hit` 44 only (D-03) | No spacing scale beyond three values. |
| Radius, border, shadow | Stale (D-12) | `tokens.json` has all three (radius sm–2xl and pill, border 2px, hard shadows) | Covered once the docs point at it. |
| Motion | §A6: "subtle Framer Motion". No durations or curves in either doc | `tokens.json` `duration` and `easing` (3 cubic-béziers); `lib/motion.ts` disagrees (D-01) | Which transitions use which curve (sheet open, day swipe, list stagger, vote "spring") appears nowhere outside code. |
| Primitive sizes | §A6 Button sizes are stale (D-12); icon-button standard contradicted (D-13) | `components/ui/button.tsx:28-34` | Not in either doc as a table. |
| Interaction states | §A6 asks the designer *for* "hover/active/focus/disabled" but specifies none. `pressed` appears 0 times in either doc; `loading` 0 times in `COMPONENTS.md` | In cva classes (`pressable`, `active:scale-.98`, `shadow-[5px…]` hover, D-01's caveat) | No state table for any primitive. Hover has no meaning on a phone. Pressed, disabled and loading are what a native build needs. |
| Safe areas, keyboard, sheets | Shell only (§A5); sheet heights unnamed (Part 1 §3: 85vh, 90dvh, 92vh) | `components/ui/sheet.tsx`, `dialog.tsx` | Detent heights and keyboard behaviour (polish O3) are not specified. |
| Iconography | "lucide-react" | `lib/category-icons.ts`, `lucide-react` | No SF Symbols / Material mapping. Lucide has no native SDK, so it means bundling SVGs or mapping each icon. |
| Screen anatomy | `DESIGN-BRIEF.md` Part C (C1–C11) | — | Usable as an inventory of *what data* each screen shows. Not checked line by line here; Part C was written before Playground, like Part A. |
| `COMPONENTS.md` as a whole | A cookbook for TS and React (hooks, `ActionResult`, `next/dynamic`) | — | It is a developer guide for this codebase, not a visual spec. 13 of its 28 catalogue rows are TypeScript functions or hooks, not visual components. |

**N-06 · The design spec a native developer would read is the wrong one, and the right one is not linked from it.**

## 5. Native-port risks, ranked

Each risk is tagged with a small step to take before the port starts.

| # | risk | evidence | de-risk before the port |
|---|---|---|---|
| 1 | **There is no app API.** 190 operations are Server Actions and the reads are RSC. A native client can reach 69 operations, and then only as a Claude connection. (N-01, N-02) | §1; `lib/server-action-exports.test.ts`; 14 of 33 pages importing `db` (17 with layouts) | Write the ADR that picks the API shape (REST or RPC over the existing action functions, reusing the `requireUser` seam). Generate the operation list from the allowlist test, so coverage stays measurable. |
| 2 | **Offline read depends on cached HTML.** A native app needs a stored Trip read model and a sync that do not exist yet. (N-04) | ADR 0016; `public/sw.js`; `offline-warmer.tsx` | Build card A (one Trip read model) as a serialisable payload, and have the warmer and Print consume it. The native store then has a shape. |
| 3 | **Auth is cookie-only, and the one token flow only admits Claude.** Sign-in is a magic link and Google. Activity labels all token writes "via Claude". | `lib/auth/auth.ts:146-151,218,228,267`; `redirect-allowlist.ts:14,37-38`; `acting-traveller.ts:18` | Spike the `bearer` plugin or a first-party OAuth client with a universal-link redirect. Add a source parameter to `runAsTraveller`. Check whether offering Google sign-in on iOS brings in Sign in with Apple (App Store guideline 4.8). |
| 4 | **Push is Web Push down to the schema.** (N-05) | `prisma/schema.prisma:1174-1181`; `lib/push.ts:110-114` | Add a `channel` column with `webpush` as the only value, and route `lib/push.ts` through a per-channel sender. That is one migration now, against a redesign later. |
| 5 | **Rules also run in the browser.** Under Swift/Kotlin they must be duplicated or served precomputed. Dates and time zones are the hardest. (N-03) | 156 pure `lib` modules imported by client components; `dates` 49, `plan/plan-model` 10, `snacks` 8, `trip-phase` 3 | List the derived fields the screens compute for themselves (Phase, Flags, make-it-fit, nights, local dates), and decide per field whether the API returns it. Pin each with a fixture both sides can test against. |
| 6 | **The design spec is wrong and incomplete.** (N-06, D-12, D-13, D-01, D-02, D-03) | §4 | Regenerate DESIGN-BRIEF §A from `globals.css`. Point both docs at `tokens.json`, and add the hue ramp, a type scale and one motion table to it. Write one state table (rest, pressed, disabled, loading, focus) for Button, Chip, Input and Card. |
| 7 | **Uploads exist only as `FormData` Server Actions**, compressed in the browser, and files are served through cookie-authenticated routes. | 7 action files take `FormData`; `lib/image-compress.ts:27`; `app/api/attachments/[id]`, `trips/[tripId]/cover` | Put one upload endpoint behind the same token seam (or signed upload URLs), and make the serve routes accept a bearer token. |
| 8 | **No change signal for a client that holds data.** Freshness is RSC revalidation plus `router.refresh()`. | `lib/revalidate` in 41 actions; `router.refresh` in 14 files | Expose the per-Trip change stamp the warmer already computes (`trips/[tripId]/layout.tsx:266`) as a cheap read. Native can then poll it or receive it by push. |
| 9 | **Forks and Transport keep logic inline in actions**, so an API over them is harder to keep thin. | `server/actions/forks.ts` (944 lines, 62 `db` calls, no helpers in `lib/` beyond `fork-plan.ts`); `transport.ts` (22 local helpers) | Lift the Fork copy into `lib/` next to card F ("One plan-graph copy for Fork and Duplicate"). Do it only when Fork is next touched. |
| 10 | **Maps are Google Maps JS with a Map ID**, plus server-rendered static route images. | 11 `@vis.gl` importers; `google-map-frame.tsx:77`; `app/api/trips/[tripId]/route-snapshot` | Confirm that the Map ID's cloud style is applied by the iOS and Android SDKs, and budget the SDK calls (polish decisions and usage note Google call counts). The pins and lines in `lib/map/palette.ts` port as data. |

Not ranked, because each has a direct native control and needs no decision now: Radix,
the command palette, Print, dnd-kit, view transitions, `motion`, Web Share, clipboard,
geolocation and browser storage (§3).

## 6. Reproduce

From the repo root on `audit/health-2026-12`. Scratch scripts live outside the repo.

```sh
# 78 files contain the phrase; 53 start with the directive
grep -rl '"use server"' app lib server components | wc -l
grep -rl '^"use server"' app lib server components | wc -l
grep -rl "'use server'" app lib server components          # 3, all tests

# 190 exported operations (matches lib/server-action-exports.test.ts ALLOWLIST)
for f in $(grep -rl '^"use server"' server/actions); do
  grep -oE '^export async function [A-Za-z0-9_]+' $f | awk '{print $4}'; done | wc -l

# 90 MCP tools: the line after each registerTool( holds the name
for f in lib/mcp/tools/*.ts; do case $f in *.test.ts) continue;; esac
  awk '/registerTool\(/{getline; print}' $f; done | grep -oE '"[a-z_]+"' | wc -l
```

The tool → action map splits each `lib/mcp/tools/*.ts` at `registerTool(` and records which
imported `@/server/actions/*` functions each chunk calls, directly or through a local
helper. Two indirect calls were found that way: `make_it_fit_apply` → `setStopNights` and
`deleteStop` through `applyMakeItFit`; `get_checklists` → `listTemplates` through
`loadChecklists`. 68 actions are called. `listMyTrips` ↔ `list_trips` was added by hand,
making 69.

`lib/` purity classifies each non-test `lib/**/*.ts(x)` by its import specifiers and the
DOM globals listed in §2. The transitive column follows `@/lib/…` imports to a fixed point.

Other counts:

```sh
grep -rl 'from "@/server/actions' lib | grep -v test                    # 12; 11 in lib/mcp
grep -l 'from "@/lib/revalidate"' server/actions/*.ts | grep -v test | wc -l   # 41
grep -l 'FormData' $(grep -rl '^"use server"' server/actions)           # 7
grep -rl 'from "@/lib/db"' app | grep -E 'page.tsx|layout.tsx' | wc -l  # 17
grep -rl '@vis.gl/react-google-maps' components app lib | grep -v test | wc -l  # 11
grep -rl 'from "motion' components app lib | grep -v test | wc -l       # 32
grep -c '@keyframes' app/globals.css                                     # 45
grep -rl '@radix-ui' components app | grep -v test | wc -l              # 15
grep -n 'tokens.json\|design_handoff' DESIGN-BRIEF.md COMPONENTS.md      # nothing
```

The 25 files that contain `"use server"` but are not action modules. Each says why in a comment, or is a test:

- **Comments:**
  - `app/api/attachments/[id]/route.ts`, `app/share/[token]/journal-photo/[attachmentId]/route.ts`, `app/share/[token]/traveller-photo/[userId]/route.ts`;
  - `lib/activity-record.ts`, `lib/attachment-copy.ts`, `lib/attachment-create.ts`, `lib/attachment-serve.ts`, `lib/chapters.ts`, `lib/feedback/view.ts`, `lib/fork-plan.ts`, `lib/item-attachment-cleanup.ts`, `lib/item-photo-copy.ts`, `lib/journal-window-loader.ts`, `lib/mcp/acting-traveller.ts`, `lib/money/cost-row.ts`, `lib/snack-loader.ts`;
  - `server/actions/copy-route-from-share.ts`, `server/actions/trip-window.ts`.
- **Tests:**
  - `components/trip/home/phase-travelling.test.tsx`;
  - `lib/client-zod.guard.test.ts`, `lib/item-photo-copy.test.ts`, `lib/server-action-exports.test.ts`;
  - `server/actions/attachments.test.ts`, `server/actions/item-photo.test.ts`, `server/actions/journal.test.ts`.
